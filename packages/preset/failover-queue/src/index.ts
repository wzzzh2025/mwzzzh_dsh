/** Authorized routes, shared cooldowns and bounded network recovery for active Goals.
 * @module @deepseek-ai/dsh-failover-queue
 */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { Agent, ModelSelection, RequestFinishAction, RequestFinishPayload } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-settings'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { GoalView } from '@deepseek-ai/dsh-goal'
import { RouteHealth } from './health.ts'
import { armedGoal, canResumeWait, Recovery, unchanged } from './recovery.ts'
import { isFailoverCode, key, routesFor, type QueueEntry } from './queue.ts'

export type { QueueEntry } from './queue.ts'
export {
  FAILOVER_CODES, formatQueueText, isFailoverCode, parseQueue, parseQueueText,
} from './queue.ts'

export const name = 'failover-queue'

/** Recovery and route choices take effect on the next request. */
export interface Config {
  enabled: Volatile<boolean>
  queue: Volatile<QueueEntry[]>
  sameModelOnly: Volatile<boolean>
  primaryRetries: Volatile<number>
  fallbackRetries: Volatile<number>
  cooldownSeconds: Volatile<number>
  stickyGoal: Volatile<boolean>
  recoveryMinutes: Volatile<number>
  resumeWait: Volatile<boolean>
}

/** Disabled until the user opts in. An empty queue never sends data to other providers. */
export const Config = z.object({
  enabled: z.boolean().default(false).volatile(),
  queue: z.array(z.object({
    provider: z.string().required(),
    model: z.string().required(),
    source: z.string(),
  })).default([]).volatile(),
  sameModelOnly: z.boolean().default(false).volatile(),
  primaryRetries: z.number().step(1).min(0).max(5).default(0).volatile(),
  fallbackRetries: z.number().step(1).min(0).max(5).default(0).volatile(),
  cooldownSeconds: z.number().step(1).min(0).max(600).default(60).volatile(),
  stickyGoal: z.boolean().default(true).volatile(),
  resumeWait: z.boolean().default(false).volatile(),
  recoveryMinutes: z.number().step(1).min(0).max(120).default(0).volatile(),
})

interface Attempt {
  primary: Readonly<ModelSelection>
  current: Readonly<ModelSelection>
  turn: number
  step: number
  tried: Set<string>
  retries: number
  recovery: Recovery
}

interface Pinned {
  primary: Readonly<ModelSelection>
  route: Readonly<ModelSelection>
  goal: GoalView
}

function candidates(config: Config, primary: Readonly<ModelSelection>) {
  return routesFor(primary, config.enabled.get() ? config.queue.get() : [], config.sameModelOnly.get())
}

function backoff(retry: number) {
  const delay = Math.min(30_000, 2000 * 2 ** retry)
  return Math.floor(delay * (0.8 + Math.random() * 0.4))
}

/**
 * Select routes before assembly and recover transient errors before the Goal driver disarms.
 * @param ctx - host context shared by parent and child agents.
 * @param config - explicit provider authorizations and limits.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'failover-queue.settings')
  })
  const health = new RouteHealth()
  const attempts = new WeakMap<Agent, Attempt>()
  const pinned = new WeakMap<Agent, Pinned>()
  const lifetime = new AbortController()
  ctx.effect(() => () => { lifetime.abort() }, 'failover-queue: cancel waits')

  ctx.on('agent/created', ({ agent, source, signal }) => {
    if (source !== 'resume' || signal?.aborted || !config.resumeWait.get() || !config.recoveryMinutes.get()) return
    // Wait for the creation listeners, including the default disarm, to settle.
    void agent.whenIdle().then(async () => {
      const events = await agent.session.readEvents()
      if (lifetime.signal.aborted || signal?.aborted || !config.resumeWait.get() || agent.status !== 'idle'
        || agent.ctx.get('agents')?.get(agent.id) !== agent) return
      const goals = agent.ctx.get('goals')
      const goal = goals?.get(agent)
      if (!goals || !goal || goal.phase !== 'active' || goal.activation !== 'disarmed'
        || goal.roundsStarted >= goal.maxGoalRounds || agent.inbox.nextTurn.length || agent.inbox.nextStep.length
        || !canResumeWait(agent, goal, config.recoveryMinutes.get(), events)) return
      goals.resume(agent, { id: goal.id, revision: goal.revision })
    }).catch((error: unknown) => {
      if (!lifetime.signal.aborted) ctx.logger.warn('failover: could not resume wait (%s)', error instanceof Error ? error.name : 'unknown')
    })
  })

  // A proxy can end an HTTP stream cleanly without the terminal model frame.
  // Restrict the check to the monitored loop request and preserve explicit stops.
  const monitored = new WeakSet<AbortSignal>()
  ctx.on('llm/stream', (options, next) => {
    const stream = next()
    return options.sessionId && options.signal && monitored.has(options.signal)
      ? checkedStream(stream, options.signal) : stream
  })
  async function* checkedStream(stream: AsyncIterable<StreamChunk>, signal: AbortSignal): AsyncIterable<StreamChunk> {
    let finished = false
    for await (const chunk of stream) {
      if (chunk.type === 'finish') finished = true
      yield chunk
    }
    if (!finished && !signal.aborted) {
      yield { type: 'finish', reason: { kind: 'error', failure: { code: 'TRANSPORT', message: 'Model stream ended before its finish frame.' } } }
    }
  }

  ctx.on('agent/status', ({ agent, status }) => {
    if (status !== 'idle') return
    attempts.delete(agent)
    health.release(agent)
  })
  ctx.on('agent/disposed', ({ agent }) => {
    health.release(agent)
    pinned.delete(agent)
    attempts.delete(agent)
  })

  ctx.on('agent/step-route', async ({ agent, turn, step, signal }, next) => {
    const preferred = await next()
    const previous = attempts.get(agent)
    const sameTurn = previous && previous.turn === turn && key(previous.current) === key(preferred)
      && previous.current.reasoningEffort === preferred.reasoningEffort
    const primary = sameTurn ? previous.primary : preferred
    if (!config.enabled.get() && (!config.recoveryMinutes.get() || !armedGoal(agent))) {
      monitored.delete(signal)
      pinned.delete(agent)
      attempts.delete(agent)
      return primary
    }
    monitored.add(signal)
    const routes = candidates(config, primary)
    const pin = pinned.get(agent)
    if (pin && (!config.stickyGoal.get() || !unchanged(agent, pin.goal)
      || key(primary) !== key(pin.primary) || primary.reasoningEffort !== pin.primary.reasoningEffort)) {
      pinned.delete(agent)
    }
    const sticky = pinned.get(agent)?.route
    if (sticky) routes.sort((a, b) => Number(key(b) === key(sticky)) - Number(key(a) === key(sticky)))
    const candidate = await health.choose(agent, primary, routes, signal)
    const current = candidate && candidates(config, primary).some(row => key(row) === key(candidate)) ? candidate : primary
    attempts.set(agent, { primary, current, turn, step, tried: new Set(), retries: 0, recovery: new Recovery(key(primary)) })
    return current
  })

  function success(agent: Agent, state: Attempt) {
    health.success(state.current)
    const goal = armedGoal(agent)
    if (!goal || !config.stickyGoal.get() || key(state.current) === key(state.primary)) {
      pinned.delete(agent)
      return
    }
    pinned.set(agent, { primary: state.primary, goal, route: state.current })
  }

  async function recover(p: RequestFinishPayload, state: Attempt, goal: GoalView | undefined): Promise<RequestFinishAction> {
    if (p.reason.kind !== 'error') return
    const { agent } = p
    const signal = AbortSignal.any([lifetime.signal, p.signal])
    const canRun = () => !signal.aborted && (config.enabled.get() || (goal && config.recoveryMinutes.get() > 0))
      && (!goal || unchanged(agent, goal))
    if (!canRun()) return
    const retryAfter = p.reason.failure.providerRetryAfterMs ?? 0
    const isPrimary = key(state.primary) === key(state.current)
    const limit = isPrimary ? config.primaryRetries.get() : config.fallbackRetries.get()
    if (state.retries < limit && retryAfter <= 30_000 && p.reason.failure.code !== 'RATE_LIMIT') {
      const ms = Math.max(retryAfter, backoff(state.retries++))
      if (!await state.recovery.wait(p, ms, signal)) return
      if (!canRun()) return
      if (!candidates(config, state.primary).some(route => key(route) === key(state.current))) return
      return { kind: 'retry' }
    }

    state.tried.add(key(state.current))
    health.fail(state.current, config.cooldownSeconds.get(), retryAfter)
    health.release(agent)
    for (;;) {
      if (!canRun()) return
      const routes = candidates(config, state.primary)
      const options = routes.filter(row => !state.tried.has(key(row)))
      const selection = await health.choose(agent, state.primary, options, signal)
      if (!canRun()) return
      if (selection) {
        if (!candidates(config, state.primary).some(row => key(row) === key(selection))) return
        state.retries = 0
        state.current = selection
        ctx.logger.info('failover: retrying request on %s', key(selection))
        return { kind: 'retry', selection }
      }
      if (!goal || config.recoveryMinutes.get() === 0) return
      const remaining = state.recovery.remaining(config.recoveryMinutes.get())
      const earliest = Math.min(...routes.map(route => health.delay(route)))
      const delay = Math.max(state.recovery.nextProbe(), earliest)
      if (remaining <= 0 || earliest >= remaining) {
        agent.ctx.get('goals')?.block(agent, { id: goal.id, revision: goal.revision }, {
          code: 'network-timeout', message: 'No model route recovered within the configured time. Check connectivity and resume the goal.',
        })
        await agent.ctx.sessions.flush(agent.session)
        return
      }
      ctx.logger.info('failover: waiting %d seconds for Goal recovery', Math.ceil(delay / 1000))
      if (!await state.recovery.wait(p, Math.min(delay, remaining), signal, goal, config.recoveryMinutes.get())) return
      if (state.recovery.remaining(config.recoveryMinutes.get()) > 0) state.tried.clear()
    }
  }

  ctx.effect(() => ctx.on('agent/request-finish', async (payload, next): Promise<RequestFinishAction> => {
    const { agent, reason, turn, step } = payload
    const state = attempts.get(agent)
    if (!state || state.turn !== turn || state.step !== step || payload.signal.aborted) return next()
    if (reason.kind !== 'error' && reason.kind !== 'aborted') {
      success(agent, state)
      return next()
    }
    if (reason.kind !== 'error' || !isFailoverCode(reason.failure.code)) return next()
    const goal = armedGoal(agent)
    if (candidates(config, state.primary).length === 1) {
      if (!goal || !config.recoveryMinutes.get()) return next()
      if (payload.retryPolicy?.mode === 'normal') {
        const local = await next()
        if (local || !unchanged(agent, goal)) return local
      }
    }
    return recover(payload, state, goal)
  }, { prepend: true }), 'failover-queue: request-finish')
}
