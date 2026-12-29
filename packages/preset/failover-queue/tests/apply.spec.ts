import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as Jsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { createUserMessage, LlmAdapter, LlmError, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import GoalService from '@deepseek-ai/dsh-goal'
import { expect, it, onTestFinished, vi } from 'vitest'
import * as Failover from '../src/index.ts'
import { canResumeWait } from '../src/recovery.ts'

const primary = { provider: 'primary', model: 'main' }
const backup = { provider: 'backup', model: 'second' }
const another = { provider: 'backup', model: 'third' }

class ScriptedAdapter extends LlmAdapter {
  readonly routes: string[] = []
  constructor(private readonly failures: string[]) { super() }

  async * stream({ provider, model }: GenerateOptions): AsyncIterable<StreamChunk> {
    this.routes.push(`${provider}/${model}`)
    const code = this.failures.shift()
    if (code === 'TRUNCATED') {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: 'partial' }
      return
    }
    if (code !== undefined) throw LlmError.fromFailure({ code, message: 'test failure' })
    yield { type: 'block-start', index: 0, blockType: 'text' }
    yield { type: 'text-delta', index: 0, text: 'ok' }
    yield { type: 'block-end', index: 0, block: { type: 'text', text: 'ok' } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  }
}

async function harness(failures: string[], config: Parameters<typeof Failover.Config>[0] = { enabled: true, queue: [backup, another] }) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx)
  await ctx.plugin(GoalService).await()
  const loop = await mountAgentLoopTestHarness(ctx)
  const adapter = new ScriptedAdapter(failures)
  ctx.llm.registerAdapter(['primary', 'backup'], adapter)
  await ctx.plugin(Failover, config).await()
  const agent = await loop.create(SessionId('test-failover'), primary)
  async function run() {
    agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
    await agent.whenIdle()
  }
  return { ctx, agent, routes: adapter.routes, run, loop }
}

it('delegates a successful attempt without consuming a fallback route', async () => {
  const { ctx, run, routes } = await harness([])
  const finishes: string[] = []
  ctx.on('agent/request-finish', ({ reason }, next) => {
    finishes.push(reason.kind)
    return next()
  })
  await run()
  expect(finishes).toEqual(['stop'])
  expect(routes).toEqual(['primary/main'])
})

it('logs each route, admits input once and returns to the primary on the next turn', async () => {
  const { agent, run, routes } = await harness(['SERVER', 'TIMEOUT'], { enabled: true, queue: [backup, another], cooldownSeconds: 0 })
  await run()
  expect(routes).toEqual(['primary/main', 'backup/second', 'backup/third'])
  const events = agent.session.snapshotEvents()
  expect(events.flatMap(e => e.type === 'request/header' ? [e.data.header.config.model] : [])).toEqual(['main', 'second', 'third'])
  expect(events.filter(e => e.type === 'user/message' && e.data.source.kind === 'user')).toHaveLength(1)
  expect(events.find(e => e.type === 'assistant/message')).toMatchObject({ data: { message: { source: another } } })
  expect(agent.model.current()).toEqual(primary)
  await run()
  expect(routes.at(-1)).toBe('primary/main')
})

it('preserves the next model explicitly selected while the fallback runs', async () => {
  const { ctx, agent, run } = await harness(['RATE_LIMIT'])
  ctx.on('llm/stream', (options, next) => {
    if (options.provider === 'backup') agent.model.select(another)
    return next()
  })
  await run()
  expect(agent.model.current()).toEqual(another)
})

it('stops at queue exhaustion and restores the original choice', async () => {
  const { run, routes, agent } = await harness(['TRANSPORT', 'SERVER'], { enabled: true, queue: [backup] })
  await run()
  expect(routes).toEqual(['primary/main', 'backup/second'])
  expect(agent.model.current()).toEqual(primary)
})

it('does not redirect auth failures, disabled or empty queues', async () => {
  for (const config of [{ queue: [backup] }, { enabled: true }, { enabled: true, queue: [backup] }]) {
    const { run, routes } = await harness([config.enabled && config.queue ? 'AUTH' : 'SERVER'], config)
    await run()
    expect(routes).toEqual(['primary/main'])
  }
})

it('respects cancellation during a fallback attempt', async () => {
  const { ctx, run, routes, agent } = await harness(['SERVER'])
  ctx.on('llm/stream', (options, next) => {
    if (options.provider === 'backup') agent.cancel({ kind: 'user' })
    return next()
  })
  await run()
  expect(routes).toEqual(['primary/main'])
  expect(agent.model.current()).toEqual(primary)
  expect(agent.session.snapshotEvents().find(e => e.type === 'turn/end')).toMatchObject({ data: { reason: { kind: 'aborted' } } })
})

it('prefers the same model and isolates explicit groups from the global list', async () => {
  const { run, routes } = await harness(['TRANSPORT'], { enabled: true, queue: [
    another, { ...backup, source: 'primary/main' }, { provider: 'backup', model: 'main', source: 'primary/main' },
  ] })
  await run()
  expect(routes).toEqual(['primary/main', 'backup/main'])
})

it('does not send to different models when only the same ID is authorized', async () => {
  const { run, routes } = await harness(['TRANSPORT'], { enabled: true, sameModelOnly: true, queue: [backup] })
  await run()
  expect(routes).toEqual(['primary/main'])
})

it('shares cooldown across two agents and restores the primary after expiry', async () => {
  const { loop, run, routes } = await harness(['SERVER'])
  await run()
  const agent = await loop.create(SessionId('another-agent'), primary)
  agent.followup(createUserMessage({ content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } }))
  await agent.whenIdle()
  expect(routes).toEqual(['primary/main', 'backup/second', 'backup/second'])
  const now = Date.now() + 61_000
  const spy = vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    await run()
    expect(routes.at(-1)).toBe('primary/main')
  } finally { spy.mockRestore() }
})

it('pins a healthy fallback to one Goal revision only', async () => {
  const { ctx, agent, run, routes } = await harness(['SERVER'], { enabled: true, cooldownSeconds: 0, queue: [backup] })
  const goal = ctx.goals.create(agent, { objective: 'test', maxGoalRounds: 3 })
  await run()
  await run()
  ctx.goals.complete(agent, goal)
  await run()
  expect(routes).toEqual(['primary/main', 'backup/second', 'backup/second', 'primary/main'])
})

it('flushes and retries the same failed Goal request without duplicating user input', async () => {
  const { ctx, agent, run, routes } = await harness(['TRANSPORT'], { enabled: true, recoveryMinutes: 2, cooldownSeconds: 0 })
  const goal = ctx.goals.create(agent, { objective: 'test' })
  const flush = vi.spyOn(ctx.sessions, 'flush')
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  try {
    const work = run()
    await vi.waitFor(() => { expect(flush).toHaveBeenCalled() })
    await vi.advanceTimersByTimeAsync(12_000)
    await work
    expect(routes).toEqual(['primary/main', 'primary/main'])
    expect(agent.session.snapshotEvents().filter(e => e.type === 'user/message' && e.data.source.kind === 'user')).toHaveLength(1)
    expect(ctx.goals.get(agent)).toMatchObject({ id: goal.id, phase: 'active', roundsStarted: 0 })
  } finally { vi.useRealTimers() }
})

it('never retries a manual cancellation during the network wait', async () => {
  const { ctx, agent, run, routes } = await harness(['TIMEOUT'], { enabled: true, recoveryMinutes: 2 })
  ctx.goals.create(agent, { objective: 'test' })
  const work = run()
  await vi.waitFor(() => { expect(agent.session.snapshotEvents().some(e => e.type === 'llm/retry')).toBe(true) })
  agent.cancel({ kind: 'user' })
  await work
  expect(routes).toEqual(['primary/main'])
})

it('blocks with a recoverable network reason when no route can be tried in time', async () => {
  const { ctx, agent, run } = await harness(['TIMEOUT'], { enabled: true, recoveryMinutes: 1, cooldownSeconds: 120 })
  ctx.goals.create(agent, { objective: 'test' })
  await run()
  const last = agent.session.snapshotEvents().find(e => e.type === 'turn/end')
  expect(ctx.goals.get(agent), JSON.stringify(last)).toMatchObject({ phase: 'blocked', blockedReason: { code: 'network-timeout' } })
})

it('only restores a current root wait, never a cancelled or expired one', async () => {
  const { ctx, agent, run } = await harness(['TRANSPORT'], { enabled: false, recoveryMinutes: 2 })
  const goal = ctx.goals.create(agent, { objective: 'original only' })
  const work = run()
  await vi.waitFor(() => { expect(canResumeWait(agent, goal, 2, agent.session.snapshotEvents())).toBe(true) })
  expect(canResumeWait(agent, { ...goal, revision: goal.revision + 1 }, 2, agent.session.snapshotEvents())).toBe(false)
  expect(canResumeWait(agent, goal, 0, agent.session.snapshotEvents())).toBe(false)
  agent.cancel({ kind: 'user' })
  await work
  expect(canResumeWait(agent, goal, 2, agent.session.snapshotEvents())).toBe(false)
})

it('executes short primary backoff before using a different route', async () => {
  const { run, agent, routes } = await harness(['TRANSPORT', 'TRANSPORT'], {
    enabled: true, queue: [backup], primaryRetries: 1,
  })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  try {
    const work = run()
    await vi.waitFor(() => { expect(agent.session.snapshotEvents().some(e => e.type === 'llm/retry')).toBe(true) })
    await vi.advanceTimersByTimeAsync(3000)
    await work
    expect(routes).toEqual(['primary/main', 'primary/main', 'backup/second'])
  } finally { vi.useRealTimers() }
})

it('skips narrower backup contexts instead of truncating or resending history', async () => {
  const { ctx, run, routes } = await harness(['SERVER'])
  vi.spyOn(ctx.llm, 'resolveModelInfo').mockImplementation(async (provider, id) => ({
    provider, id, name: id, context: { contextWindow: id === 'second' ? 1000 : 8000 },
  }))
  await run()
  expect(routes).toEqual(['primary/main', 'backup/third'])
})

it('retries a truncated stream without committing a partial answer', async () => {
  const { agent, run, routes } = await harness(['TRUNCATED'])
  await run()
  expect(routes).toEqual(['primary/main', 'backup/second'])
  const messages = agent.session.snapshotEvents().filter(e => e.type === 'assistant/message')
  expect(messages).toHaveLength(1)
  expect(messages[0]?.data.message.content).toEqual([{ type: 'text', text: 'ok' }])
})

it.each([true, false])('reopens an interrupted JSONL network checkpoint with resumeWait=%s', async (resumeWait) => {
  const source = await harness(['TRANSPORT'], { enabled: false, recoveryMinutes: 2 })
  const goal = source.ctx.goals.create(source.agent, { objective: 'original only' })
  const work = source.run()
  await vi.waitFor(() => { expect(canResumeWait(source.agent, goal, 2, source.agent.session.snapshotEvents())).toBe(true) })
  const snapshot = source.agent.session.snapshotEvents().slice()
  source.agent.cancel({ kind: 'user' })
  await work

  const root = await mkdtemp(join(tmpdir(), 'dsh-recovery-'))
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    await ctx.plugin(Jsonl, { root }).await()
    await ctx.plugin(Failover, { resumeWait, recoveryMinutes: 2 }).await()
    await ctx.plugin(GoalService).await()
    await mountAgentLoopTestHarness(ctx)
    const handle = await ctx.sessionPersistence.create(source.agent.session.header)
    await handle.append(snapshot)
    await handle.close()
    const { agent } = await ctx.agents.resume({ resumeSessionId: source.agent.id })
    await agent.whenIdle()
    const events = agent.session.snapshotEvents()
    expect(ctx.goals.get(agent), JSON.stringify(events.slice(-5).map(e => e.type))).toMatchObject({
      id: goal.id, activation: resumeWait ? 'armed' : 'disarmed', revision: goal.revision + Number(resumeWait),
    })
    expect(events.filter(e => e.type === 'user/message' && e.data.source.kind === 'user')).toHaveLength(1)
  } finally {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  }
})

it.each(['resume', 'pause', 'clear', 'auth', 'disabled'] as const)('checks a settled idle network failure once: %s', async (mode) => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  try {
    // EMPTY_RESPONSE is a failed model attempt outside normal route failover.
    const { ctx, agent, routes, run } = await harness([mode === 'auth' ? 'AUTH' : 'EMPTY_RESPONSE'], {
      recoveryMinutes: 30, watchdogEnabled: mode !== 'disabled', idleSeconds: 120,
    })
    const goal = ctx.goals.create(agent, { objective: 'test' })
    ctx.on('agent/error', () => { ctx.goals.disarm(agent) })
    const resume = vi.spyOn(ctx.goals, 'resume')
    await run()
    expect(ctx.goals.get(agent)?.activation).toBe('disarmed')
    if (mode === 'pause') ctx.goals.pause(agent, goal)
    if (mode === 'clear') ctx.goals.clear(agent, goal)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(resume).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(180_000)
    expect(resume).toHaveBeenCalledTimes(mode === 'resume' ? 1 : 0)
    expect(routes).toHaveLength(1)
    expect(agent.session.snapshotEvents().filter(e => e.type === 'user/message' && e.data.source.kind === 'user')).toHaveLength(1)
    await ctx.fiber.dispose()
  } finally {
    vi.useRealTimers()
  }
})
