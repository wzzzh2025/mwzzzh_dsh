/**
 * Protect model streams and rearm interrupted root Goals. A quiet tool or a
 * missing browser connection is never evidence of a failed model request.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelStreamGuard } from '@deepseek-ai/dsh-agent'
import type { GoalView } from '@deepseek-ai/dsh-goal'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type { Config } from './index.ts'
import { isFailoverCode, key } from './queue.ts'
import { armedGoal, settledTools } from './recovery.ts'

/** A timeout closes only the adapter request. Await its shutdown before permitting another attempt. */
export function monitorStream(timeoutMs: number): ModelStreamGuard {
  return async function* (parent, open) {
    const controller = new AbortController()
    const signal = timeoutMs ? AbortSignal.any([parent, controller.signal]) : parent
    let timer: ReturnType<typeof setTimeout> | undefined
    let finished = false
    try {
      if (timeoutMs) {
        timer = setTimeout(() => controller.abort(), timeoutMs)
        timer.unref()
      }
      parent.throwIfAborted()
      const stream = open(signal)
      // Opening the stream invokes synchronous hooks that may cancel the turn.
      parent.throwIfAborted()
      for await (const chunk of stream) {
        parent.throwIfAborted()
        if (controller.signal.aborted) break
        if (chunk.type === 'finish') {
          finished = true
          clearTimeout(timer)
        } else timer?.refresh()
        yield chunk
      }
    } catch (error) {
      if (!controller.signal.aborted || parent.aborted) throw error
    } finally {
      clearTimeout(timer)
    }
    parent.throwIfAborted()
    if (finished) return
    const failure = controller.signal.aborted
      ? { code: 'TIMEOUT', message: 'No model stream activity within the configured timeout.' }
      : { code: 'TRANSPORT', message: 'Model stream ended before its finish frame.' }
    yield { type: 'finish', reason: { kind: 'error', failure } }
  }
}

interface ActiveRequest {
  agent: Agent
  goal: GoalView
  turn: number
  step: number
  route: string
}

interface Ticket extends ActiveRequest {
  offset: number
  earliest: number
  started: number
  attempts: number
  checking: boolean
}

/** Restrict late recovery to explicit transient model failures. Never retry arbitrary turn errors. */
export function transientEnd(event: SessionEvent): boolean {
  if (event.type !== 'turn/end' || event.data.reason.kind !== 'error') return false
  const { code, message } = event.data.reason.error
  if (isFailoverCode(code) || code === 'EMPTY_RESPONSE') return true
  return (code === 'PI_AI_ERROR' || code === 'UNKNOWN')
    && /^(?:Error: )?(?:ECONNRESET|ETIMEDOUT|socket hang up|fetch failed|服务暂时不可用，请稍后重试。)(?:$|\s*\(request_id[^)]*\)$)/i.test(message)
}

/** One timer for the host. A ticket is valid for exactly one terminal event and one Goal revision. */
export function installWatchdog(ctx: Context, config: Config): void {
  const active = new WeakMap<Session, ActiveRequest>()
  const pending = new Map<Agent, Ticket>()
  const chain = new WeakMap<Agent, { started: number; attempts: number }>()
  const enabled = () => config.watchdogEnabled.get() && config.recoveryMinutes.get() > 0
  function forget(agent: Agent) {
    active.delete(agent.session)
    pending.delete(agent)
    chain.delete(agent)
  }
  ctx.on('agent/disposed', ({ agent }) => { forget(agent) })
  ctx.on('agent/paused', ({ agent }) => { forget(agent) })
  ctx.on('agent/inbox/inserted', ({ agent, message }) => {
    if (message.source.kind !== 'goal') forget(agent)
  })
  ctx.on('goal/changed', ({ agent }) => { forget(agent) })
  ctx.on('agent/step-route', ({ agent, turn, step, selection }, next) => {
    const session = agent.session
    pending.delete(agent)
    active.delete(session)
    if (enabled() && !session.header.delegationDepth && !session.header.parentSession && !session.inheritedEventCount) {
      const goal = armedGoal(agent)
      if (goal) active.set(session, { agent, goal, turn, step, route: key(selection) })
    }
    return next()
  })
  ctx.on('session/event', (session, event) => {
    if (event.type !== 'turn/end') return
    const request = active.get(session)
    if (!request) return
    active.delete(session)
    const { agent } = request
    if (!enabled() || request.turn !== event.data.turn || event.data.reason.kind !== 'error' || !transientEnd(event)) {
      chain.delete(agent)
      return
    }
    const { started, attempts } = chain.get(agent) ?? { started: event.time, attempts: 0 }
    pending.set(agent, {
      ...request, offset: event.seq + 1, started, attempts, checking: false,
      earliest: event.time + Math.max(config.idleSeconds.get() * 1000, event.data.reason.error.providerRetryAfterMs ?? 0),
    })
  })

  function eligible(ticket: Ticket): boolean {
    const { agent, goal, offset } = ticket
    if (pending.get(agent) !== ticket || !enabled() || agent.ctx.get('agents')?.get(agent.id) !== agent
      || agent.status !== 'idle' || agent.session.seq !== offset || agent.inbox.nextTurn.length || agent.inbox.nextStep.length) return false
    const current = agent.ctx.get('goals')?.get(agent)
    const model = agent.model.current()
    return current?.id === goal.id && current.revision === goal.revision && current.phase === 'active'
      && current.activation === 'disarmed' && current.roundsStarted < current.maxGoalRounds
      && !!model && key(model) === ticket.route
  }

  async function check(ticket: Ticket) {
    const { agent, goal } = ticket
    try {
      if (!eligible(ticket)) return
      const events = await agent.session.readEvents()
      if (!eligible(ticket) || events.length !== ticket.offset || !settledTools(events)) return
      const last = events.at(-1)
      if (!last || !transientEnd(last)) return
      // Unknown exceptions may originate outside the adapter. Require a recorded failed model attempt.
      const attempt = events.findLast(e => e.type === 'assistant/attempt' || e.type === 'assistant/message')
      if (attempt?.type !== 'assistant/attempt' || attempt.data.turn !== ticket.turn || attempt.data.step !== ticket.step) return
      const goals = agent.ctx.get('goals')
      if (!goals) return
      const ref = { id: goal.id, revision: goal.revision }
      if (Date.now() >= ticket.started + config.recoveryMinutes.get() * 60_000
        || ticket.attempts >= config.maxRecoveries.get()) {
        goals.block(agent, ref, { code: 'network-timeout', message: 'Automatic recovery stopped. Check the connection and resume the goal.' })
        return
      }
      // The existing driver owns the budget, checkpoint, descendants and next prompt.
      goals.resume(agent, ref)
      chain.set(agent, { started: ticket.started, attempts: ticket.attempts + 1 })
      ctx.logger.info('Goal watchdog resumed an interrupted turn (attempt %d)', ticket.attempts + 1)
    } catch (error) {
      ctx.logger.warn('Goal watchdog could not resume (%s)', error instanceof Error ? error.name : 'unknown')
    } finally {
      if (pending.get(agent) === ticket) pending.delete(agent)
    }
  }

  ctx.effect(() => {
    const timer = setInterval(() => {
      for (const ticket of pending.values()) {
        if (!enabled()) { forget(ticket.agent); continue }
        if (ticket.checking || Date.now() < Math.min(ticket.earliest, ticket.started + config.recoveryMinutes.get() * 60_000)) continue
        ticket.checking = true
        void check(ticket)
      }
    }, 60_000)
    timer.unref()
    return () => {
      clearInterval(timer)
      pending.clear()
    }
  }, 'failover-queue: watch idle network failures')
}
