/** Cancellable request waits recorded in the existing Session retry log. */
import { randomUUID } from 'node:crypto'
import type { Agent, RequestFinishPayload } from '@deepseek-ai/dsh-agent'
import { key } from './queue.ts'
import type { GoalView } from '@deepseek-ai/dsh-goal'
import type { LlmRetryEventData, RetryId } from '@deepseek-ai/dsh-llm-retry'
import type { SessionEvent } from '@deepseek-ai/dsh-session'

/** Read the current live Goal only when automatic execution is authorized. */
export function armedGoal(agent: Agent): GoalView | undefined {
  const goal = agent.ctx.get('goals')?.get(agent)
  if (goal?.phase === 'active' && goal.activation === 'armed') return goal
  return undefined
}

/** Compare the revision as well as the goal ID before retrying a waiting request. */
export function unchanged(agent: Agent, goal: GoalView): boolean {
  const current = armedGoal(agent)
  return current?.id === goal.id && current.revision === goal.revision
}

function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve(true)
    }, ms)
    function cancel() {
      clearTimeout(timer)
      resolve(false)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}

/** One retry chain per logical step. No tool or user message is reinserted. */
export class Recovery {
  private readonly id = randomUUID() as RetryId
  private count = 0
  private cycles = 0
  private started?: number

  constructor(private readonly primary: string) {}

  /** Keep a finite outage window across all the probe cycles of this step. */
  remaining(minutes: number): number {
    this.started ??= Date.now()
    return this.started + minutes * 60_000 - Date.now()
  }

  /** Bound probe frequency even when no provider supplies a retry delay. */
  nextProbe(): number {
    const delay = Math.min(120_000, 10_000 * 2 ** this.cycles)
    this.cycles += 1
    return delay + Math.floor(Math.random() * 1000)
  }

  /** Persist a retry before sleeping. Goal waits also flush the session to disk. */
  async wait(p: RequestFinishPayload, ms: number, signal: AbortSignal, goal?: GoalView, minutes = 0): Promise<boolean> {
    if (signal.aborted || p.reason.kind !== 'error') return false
    const { agent, turn, step } = p
    const retry = ++this.count
    const marker = { retryId: this.id, turn, step, retry }
    const data: LlmRetryEventData = {
      ...marker, provider: p.config.provider, mode: 'always',
      policyKey: goal
        ? JSON.stringify(['goal-recovery', agent.id, goal.id, goal.revision, Date.now() + this.remaining(minutes), this.primary])
        : 'failover-backoff',
      delayMs: Math.ceil(ms), failure: p.reason.failure,
    }
    agent.session.append('llm/retry', data)
    if (goal) await agent.ctx.sessions.flush(agent.session)
    if (!await sleep(ms, signal) || (goal && !unchanged(agent, goal))) return false
    agent.session.append('llm/retry-started', marker)
    return true
  }
}

/** Reopening is opt-in and only resumes an unexpired wait in the exact original root session.
 * @param agent - restored agent.
 * @param goal - current disarmed revision.
 * @param minutes - current maximum wait.
 * @param events - immutable log from this session.
 * @returns whether the last durable operation was an unfinished network wait.
 */
export function canResumeWait(agent: Agent, goal: GoalView, minutes: number, events: readonly SessionEvent[]): boolean {
  if (agent.session.header.delegationDepth || agent.session.header.parentSession || agent.session.inheritedEventCount) return false
  if (events.length !== agent.session.seq) return false
  // A restored JSONL session seals its interrupted step and turn before publishing.
  // Only skip these exact synthetic boundaries. A normal abort or any new input wins.
  const boundary = events.at(-1)
  const restored = boundary?.type === 'session/end-seed' && !boundary.data.inherited
  const last = events.at(restored ? -4 : -1)
  if (!last || last.type !== 'llm/retry' || !last.data.policyKey.startsWith('["goal-recovery",')) return false
  if (restored) {
    const step = events.at(-3)
    const turn = events.at(-2)
    if (step?.type !== 'step/end' || step.data.turn !== last.data.turn || step.data.step !== last.data.step
      || turn?.type !== 'turn/end' || turn.data.turn !== last.data.turn || turn.data.reason.kind !== 'interrupted'
      || step.time !== last.time || turn.time !== last.time) return false
  }
  let token: unknown
  try {
    token = JSON.parse(last.data.policyKey)
  } catch (error) {
    if (error instanceof SyntaxError) return false
    throw error
  }
  if (!Array.isArray(token) || token.length !== 6 || token[1] !== agent.id
    || token[2] !== goal.id || token[3] !== goal.revision) return false
  const selection = agent.model.current()
  if (!selection || key(selection) !== token[5]) return false
  const now = Date.now()
  if (!Number.isSafeInteger(token[4]) || now >= token[4] || last.time > now || now - last.time >= minutes * 60_000) return false
  return settledTools(events)
}

/** Do not start another autonomous round with an unresolved or uncertain tool outcome. */
export function settledTools(events: readonly SessionEvent[]): boolean {
  const pending = new Set<string>()
  const nested = new Set<string>()
  for (const event of events) {
    if (event.type === 'tool/result' && event.data.error?.code === 'TOOL_OUTCOME_UNKNOWN') return false
    const type: string = event.type
    if (type === 'tool/ptc-dispatch-start' || type === 'tool/ptc-dispatch') {
      const data: unknown = event.data
      if (!data || typeof data !== 'object' || !('subCallId' in data) || !('rootCallId' in data)) return false
      const id = JSON.stringify([data.rootCallId, data.subCallId])
      if (type === 'tool/ptc-dispatch-start') nested.add(id)
      else {
        if ('error' in data && data.error && typeof data.error === 'object' && 'code' in data.error
          && data.error.code === 'TOOL_OUTCOME_UNKNOWN') return false
        nested.delete(id)
      }
    }
    if (event.type === 'tool/call') pending.add(event.data.callId)
    if (event.type === 'tool/result') pending.delete(event.data.message.source.callId)
  }
  return pending.size === 0 && nested.size === 0
}
