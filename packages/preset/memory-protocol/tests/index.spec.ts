import { CompactionId } from '@deepseek-ai/dsh-compaction'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionId, SessionSeq } from '@deepseek-ai/dsh-session'
import { acceptUser, reminder } from '../src/anchor.ts'
import { Context } from '@deepseek-ai/cordis'
import { createUnpublishedSession, MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { describe, expect, it } from 'vitest'
import * as MemoryProtocol from '@deepseek-ai/dsh-memory-protocol'
import { MEMORY_PROTOCOL_SECTION } from '@deepseek-ai/dsh-memory-protocol'

async function harness(config?: Parameters<typeof MemoryProtocol.Config>[0]): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(MemoryProtocol, config)
  return ctx
}

describe('memory-protocol', () => {
  it('registers the protocol section by default', async () => {
    const ctx = await harness()
    try {
      const assembly = await ctx.systemPrompt.assemble()
      expect(assembly.sections.find(section => section.name === MEMORY_PROTOCOL_SECTION)?.text)
        .toContain('memory/README.md')
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('drops the section when enabled is false', async () => {
    const ctx = await harness({ enabled: false })
    try {
      const assembly = await ctx.systemPrompt.assemble()
      expect(assembly.sections.find(section => section.name === MEMORY_PROTOCOL_SECTION)).toBeUndefined()
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('drops the section when replacement text is empty', async () => {
    const ctx = await harness({ text: '   ' })
    try {
      const assembly = await ctx.systemPrompt.assemble()
      expect(assembly.sections.find(section => section.name === MEMORY_PROTOCOL_SECTION)).toBeUndefined()
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('uses replacement text when provided', async () => {
    const ctx = await harness({ text: 'Read memory/ first.' })
    try {
      const assembly = await ctx.systemPrompt.assemble()
      expect(assembly.sections.find(section => section.name === MEMORY_PROTOCOL_SECTION)?.text)
        .toBe('Read memory/ first.')
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

it('keeps a branch question subordinate, restores, switches and clears', () => {
  const start = { original: '', goal: '', recent: [], steps: 0, explicit: false, compacted: false }
  const a = acceptUser(start, '分析导出漏行')
  const b = acceptUser(a, '分页是什么意思？')
  expect(reminder(b, 10, true)).toBe('')
  expect(reminder({ ...b, steps: 10 }, 10, true)).toContain(a.original)
  expect(reminder({ ...b, compacted: true }, 10, false)).toBe('')
  expect(reminder({ ...b, compacted: true }, 10, true)).toContain('分页')
  const next = acceptUser(b, '新任务：写使用说明')
  expect(reminder(next, 10, true)).not.toContain('漏行')
  expect(acceptUser(next, '清除锚点')).toEqual(start)
})

it('assembles a literal user reminder only in the originating session', async () => {
  const ctx = await harness({ enabled: false })
  try {
    const session = await createUnpublishedSession(ctx, { id: SessionId('anchor') })
    const other = await createUnpublishedSession(ctx, { id: SessionId('other') })
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: '新任务：研究 {{foo}}' }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    const first = await ctx.systemPrompt.assemble({ session })
    expect(first.sections.some(s => s.name === 'local:goal-anchor' && s.text.length > 20)).toBe(true)
    expect(first.contexts.find(c => c.name === 'local:goal-check')?.text).toContain('{{foo}}')
    expect(JSON.stringify((await ctx.systemPrompt.assemble({ session: other })).contexts)).not.toContain('foo')
  } finally {
    await ctx.fiber.dispose()
  }
})

it('reintroduces the user request after compaction, with no memory protocol', async () => {
  const ctx = await harness({ enabled: false })
  try {
    const session = await createUnpublishedSession(ctx, { id: SessionId('compressed') })
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: '调查导出漏行' }], source: { kind: 'user' },
    }), { surfaceOp: 'append' })
    session.append('compaction/summary', {
      compactionId: CompactionId('compact'), summary: [], shadowedRange: { start: SessionSeq(0), end: SessionSeq(0) },
      shadowedSeqs: [], shadowedTokenCount: 0, provider: 'mock', model: 'mock',
    })
    const result = await ctx.systemPrompt.assemble({ session })
    expect(result.contexts.find(c => c.name === 'local:goal-check')?.text).toContain('导出漏行')
    expect(result.sections.some(s => s.name === MEMORY_PROTOCOL_SECTION)).toBe(false)
  } finally {
    await ctx.fiber.dispose()
  }
})

const initial = { original: '', goal: '', recent: [] as string[], steps: 0, explicit: false, compacted: false }
it.each([
  [['查漏行', '分析一下分页为什么会重复'], '查漏行'],
  [['帮我研究缓存', '我刚才说错了，改成研究分页', '先看第一页', '再看第二页', '继续', '重新锚定'], '研究分页'],
  [['你好', '查漏行', '是不是应该改成看缓存？'], '查漏行'],
  [['查漏行', '任务已完成', '看下字体'], '看下字体'],
] as const)('retains the right objective for %j', (messages, expected) => {
  expect([...messages].reduce(acceptUser, initial).original).toBe(expected)
})
it('retains qualifications after refocusing and unrelated follow-ups', () => {
  const s = ['帮我研究缓存', '回到主线，今后只检查分页', '第一步', '第二步', '第三步', '继续'].reduce(acceptUser, initial)
  expect(reminder(s, 10, true)).toContain('今后只检查分页')
})
it('keeps restrictions inside a large request and avoids unbounded prompt growth', () => {
  const text = '检查导出。' + '甲'.repeat(7000) + '不得改动源文件。' + '乙'.repeat(7000)
  const msg = reminder({ ...acceptUser(initial, text), compacted: true }, 10, true)
  expect(msg).toContain('不得改动源文件')
  expect(msg.length).toBeLessThan(7000)
})
it('suspends reminders without erasing the objective', () => {
  const paused = ['查漏行', '暂停当前任务'].reduce(acceptUser, initial)
  expect(reminder({ ...paused, steps: 10 }, 10, true)).toBe('')
  expect(reminder(acceptUser(paused, '继续原任务'), 10, true)).toContain('查漏行')
})

it('keeps restrictions on edit but starts fresh when switching tasks', () => {
  const s = ['查漏行', '不要改动文件', '修正目标：检查分页'].reduce(acceptUser, initial)
  expect(s.original).toBe('检查分页')
  expect(reminder(s, 10, true)).toContain('不要改动文件')
  expect(reminder(acceptUser(s, '新任务：检查字体'), 10, true)).not.toContain('文件')
})
