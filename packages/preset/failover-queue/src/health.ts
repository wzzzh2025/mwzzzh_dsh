/** Transient route health shared by the agents of one host. */
import type { Agent, ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-llm'
import { key, type QueueEntry } from './queue.ts'

interface Outage {
  failures: number
  until: number
  probe?: Agent
}

/** Only one agent tests a route as it leaves cooldown. */
export class RouteHealth {
  private readonly outages = new Map<string, Outage>()

  /** Record an exhausted route. Concurrent failures share one cooldown. */
  fail(route: QueueEntry, seconds: number, retryAfter = 0): void {
    if (seconds === 0 && !retryAfter) return
    const now = Date.now()
    const previous = this.outages.get(key(route))
    if (previous && previous.until > now) {
      previous.until = Math.max(previous.until, now + retryAfter)
      return
    }
    const failures = Math.min((previous?.failures ?? 0) + 1, 10)
    const delay = Math.max(retryAfter, Math.min(600_000, seconds * 1000 * 2 ** (failures - 1)))
    this.outages.set(key(route), { failures, until: now + delay })
  }

  /** Forget a recovered route. */
  success(route: QueueEntry): void {
    this.outages.delete(key(route))
  }

  /** Free abandoned probes on cancellation or teardown. */
  release(agent: Agent): void {
    for (const state of this.outages.values()) {
      if (state.probe === agent) delete state.probe
    }
  }

  /** Milliseconds until an eligible probe. */
  delay(route: QueueEntry): number {
    const state = this.outages.get(key(route))
    if (!state) return 0
    if (state.probe) return Math.max(1000, state.until - Date.now())
    return Math.max(0, state.until - Date.now())
  }

  /** Reserve the first compatible destination, rechecking after each asynchronous lookup. */
  async choose(agent: Agent, source: Readonly<ModelSelection>, routes: readonly QueueEntry[], signal: AbortSignal) {
    for (const route of routes) {
      if (this.delay(route)) continue
      let selection: Readonly<ModelSelection> = source
      if (key(route) !== key(source)) {
        try {
          const llm = agent.ctx.llm
          const from = await llm.resolveModelInfo(source.provider, source.model, signal)
          const to = await llm.resolveModelInfo(route.provider, route.model, signal)
          signal.throwIfAborted()
          if (from.context && (!to.context || to.context.contextWindow < from.context.contextWindow)) continue
          if (from.inputModalities?.some(input => to.inputModalities && !to.inputModalities.includes(input))) continue
          const reasoningEffort = source.reasoningEffort
          if (reasoningEffort && !to.reasoning?.efforts.some(effort => effort.id === reasoningEffort)) continue
          selection = { provider: route.provider, model: route.model, ...reasoningEffort ? { reasoningEffort } : {} }
        } catch (error) {
          signal.throwIfAborted()
          agent.ctx.logger.warn('failover: could not verify backup model (%s)', error instanceof Error ? error.name : 'unknown')
          continue
        }
      }
      if (this.delay(route)) continue
      const state = this.outages.get(key(route))
      if (state) state.probe = agent
      return selection
    }
    return undefined
  }
}
