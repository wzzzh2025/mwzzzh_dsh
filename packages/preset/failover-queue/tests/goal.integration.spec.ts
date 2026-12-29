/** Read-only model doubles drive the real tool registry and Goal scheduler. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import GoalService from '@deepseek-ai/dsh-goal'
import * as driver from '@deepseek-ai/dsh-goal-round-driver'
import * as tools from '@deepseek-ai/dsh-tool-goal'
import { LlmAdapter, LlmError, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import { expect, it, onTestFinished, vi } from 'vitest'
import * as Failover from '../src/index.ts'

type Reply = string | { name: string; args: Record<string, unknown> }

class Simulation extends LlmAdapter {
  readonly calls: GenerateOptions[] = []
  readonly reviews: GenerateOptions[] = []
  readonly script: Reply[] = []
  readonly verdicts: string[] = []
  ref = {}
  onFirstReview?: () => void
  override async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const review = options.system?.startsWith('You are an independent') === true
    const list = review ? this.reviews : this.calls
    list.push(options)
    if (review && list.length === 1) this.onFirstReview?.()
    const entry = review ? this.verdicts.shift() : this.script.shift()
    if (entry === undefined) throw LlmError.fromFailure({ code: 'AUTH', message: 'no remaining script' })
    if (entry === 'network-drop') throw LlmError.fromFailure({ code: 'TRANSPORT', message: 'simulated disconnect' })
    if (typeof entry === 'string') {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: entry } }
    } else {
      const args = entry.name === 'update_goal' ? { ...entry.args, ...this.ref } : entry.args
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'block-end', index: 0, block: {
        type: 'tool-call', name: entry.name, id: ToolCallId('call-' + String(list.length)), arguments: JSON.stringify(args),
      } }
    }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

const plan = { name: 'goal_checkpoint', args: { action: 'plan', detail: 'Explain the finding' } }
const complete = { name: 'update_goal', args: { action: 'complete', report: '1=Two plus two is four, verified by counting.' } }
const accept = '{"decision":"accept","reason":"verified"}'

function useProfileCriteria() {
  const home = mkdtempSync(join(tmpdir(), 'review-rules-'))
  vi.stubEnv('DSH_HOME', home)
  onTestFinished(() => {
    vi.unstubAllEnvs()
    rmSync(home, { recursive: true, force: true })
  })
  mkdirSync(join(home, 'policies'))
  for (const name of ['completion-review', 'blocker-review']) {
    writeFileSync(join(home, 'policies', name + '.md'), 'fixture-' + name)
  }
}

async function scenario(script: Reply[], verdicts: string[], expected = 'complete', correction?: string) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(GoalService).await()
  const loop = await mountAgentLoopTestHarness(ctx)
  await ctx.plugin(driver).await()
  await ctx.plugin(tools, { reviewGoals: true }).await()
  await ctx.plugin(Failover, { enabled: true, queue: [{ provider: 'second', model: 'mock' }] }).await()
  const adapter = new Simulation()
  adapter.script.push(...script)
  adapter.verdicts.push(...verdicts)
  ctx.llm.registerAdapter(['first', 'second'], adapter)
  const agent = await loop.create(SessionId('goal-test'), { provider: 'first', model: 'mock' })
  const goal = ctx.goals.create(agent, { objective: 'Explain 2+2', maxGoalRounds: 6 })
  if (correction) adapter.onFirstReview = () => {
    agent.steer(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: correction }] }))
  }
  adapter.ref = { goal_id: goal.id, revision: goal.revision }
  await vi.waitFor(() => {
    expect(adapter.calls.length).toBeGreaterThan(0)
    expect(agent.status).toBe('idle')
    const events = agent.session.snapshotEvents()
    const errors = events.flatMap(e => e.type === 'tool/result' && e.data.message.isError ? [e.data.message.content] : [])
    expect(ctx.goals.get(agent)?.phase, JSON.stringify([errors, events.flatMap(e => e.type === 'turn/end' ? [e.data.reason] : [])])).toBe(expected)
  }, { timeout: 2400 })
  const results = agent.session.snapshotEvents().flatMap(e => e.type === 'tool/result' ? [e.data] : [])
  return { ctx, agent, adapter, results, phase: ctx.goals.get(agent)?.phase, rounds: ctx.goals.get(agent)?.roundsStarted }
}

it('continues after a progress-only response and requires evidence plus an independent decision', async () => {
  const { adapter, results, rounds } = await scenario([
    'I can continue', complete, plan, complete, complete, 'Delivered',
  ], ['{"decision":"continue","reason":"verify the answer"}', accept])
  expect(rounds).toBe(2)
  expect(results.filter(r => r.message.isError)).toHaveLength(2)
  expect(adapter.reviews).toHaveLength(2)
  expect(adapter.reviews[0]?.tools).toEqual([])
  expect(adapter.reviews[0]?.messages).toHaveLength(1)
})

it('restores the parent after a dependency and switches channels without replaying successful calls', async () => {
  const { adapter, results } = await scenario([
    plan, { name: 'goal_checkpoint', args: { action: 'enter', detail: 'check arithmetic', return_to: 'finish explanation' } },
    'network-drop', complete, { name: 'goal_checkpoint', args: { action: 'return', detail: '2+2=4' } }, complete, 'Delivered',
  ], [accept])
  expect(results.filter(r => r.message.isError)).toHaveLength(1)
  expect(adapter.calls.map(c => c.provider)).toEqual(['first', 'first', 'first', 'second', 'second', 'second', 'second'])
  expect(JSON.stringify(adapter.reviews[0]?.messages)).toContain('finish explanation')
})

it('rejects a premature blocker and accepts the work after a successful alternative', async () => {
  const { results } = await scenario([plan, { name: 'update_goal', args: {
    action: 'blocked', blocked_reason: 'one approach failed',
  } }, complete, 'Delivered'], [accept])
  expect(results.filter(r => r.message.isError)).toHaveLength(1)
})

it('rejects an unsupported blocker after the round threshold and asks the reviewer to check alternatives', async () => {
  useProfileCriteria()
  const { adapter, results } = await scenario([plan, 'progress', 'progress', { name: 'update_goal', args: {
    action: 'blocked', blocked_reason: 'a path failed', report: 'checked one path', alternatives: 'another path is available',
  } }, complete, 'Delivered'], ['{"decision":"continue","reason":"check the other path"}', accept])
  expect(adapter.reviews).toHaveLength(2)
  expect(adapter.reviews[0]?.system).toContain('fixture-blocker-review')
  expect(adapter.reviews[0]?.system).not.toContain('fixture-completion-review')
  expect(adapter.reviews[1]?.system).toContain('fixture-completion-review')
  expect(adapter.reviews[1]?.system).not.toContain('fixture-blocker-review')
  expect(results.filter(row => row.message.isError)).toHaveLength(1)
})

it('keeps a genuine external blocker visible instead of continuing indefinitely', async () => {
  const { phase, rounds } = await scenario([plan, 'progress', 'progress', { name: 'update_goal', args: {
    action: 'blocked', blocked_reason: 'missing required input', report: 'requested item is absent', alternatives: 'no authorized source remains',
  } }, 'Needs input'], [accept], 'blocked')
  expect(phase).toBe('blocked')
  expect(rounds).toBe(3)
})

it('never accepts a malformed reviewer answer or a missing evidence line', async () => {
  const { adapter, results } = await scenario([
    plan, { name: 'update_goal', args: { action: 'complete', report: 'done' } }, complete, 'Delivered',
  ], ['not a decision', accept])
  expect(adapter.reviews).toHaveLength(2)
  expect(results.filter(row => row.message.isError)).toHaveLength(1)
})

it('holds a malformed verdict and rechecks only the report without another work round', async () => {
  useProfileCriteria()
  const { ctx, agent, adapter } = await scenario([plan, complete, 'Delivered'], ['invalid', '{}'], 'blocked')
  const held = ctx.goals.get(agent)
  if (!held) throw new Error('missing goal')
  expect(held.blockedReason?.code).toBe('review-pending')
  adapter.verdicts.push(accept)
  const verified = await ctx.goals.retryReview(agent, { id: held.id, revision: held.revision })
  expect(verified.phase).toBe('complete')
  expect(adapter.reviews).toHaveLength(3)
  expect(adapter.reviews.every(request => request.system?.includes('fixture-completion-review'))).toBe(true)
  expect(adapter.calls).toHaveLength(3)
})

it('stops repeated failed reviews and preserves the unfinished goal', async () => {
  const { adapter, phase } = await scenario([plan, complete, complete, complete, complete, 'Needs review'],
    Array.from({ length: 3 }, () => '{"decision":"continue","reason":"evidence missing"}'), 'blocked')
  expect(phase).toBe('blocked')
  expect(adapter.reviews).toHaveLength(3)
})

it('retries a disconnected review with the actual route and no repeated work', async () => {
  const { adapter, results } = await scenario([plan, 'network-drop', complete, 'Delivered'], ['network-drop', accept])
  expect(adapter.reviews.map(option => option.provider)).toEqual(['second', 'second'])
  expect(results).toHaveLength(2)
  expect(results.every(row => !row.message.isError)).toBe(true)
})

it('discards an acceptance if the user adds a requirement during the review', async () => {
  const { adapter, results } = await scenario([plan, complete, complete, 'Delivered'], [accept, accept],
    'complete', 'Include a counting example')
  expect(results.filter(row => row.message.isError)).toHaveLength(1)
  expect(adapter.reviews).toHaveLength(2)
  expect(JSON.stringify(adapter.reviews[1]?.messages)).toContain('Include a counting example')
})
