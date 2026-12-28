import { createToolResultMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { acceptUser, anchorProjection, reminder } from '../src/anchor.ts'
import { recordTodos } from '../src/progress.ts'

function replay() {
  let state = acceptUser(anchorProjection.init(), '核对演示清单')
  let seq = 0
  const base = () => ({ time: 0, seq: SessionSeq(++seq) })
  const at = { turn: 1, step: 1 }
  function apply(event: SessionEvent) { state = anchorProjection.apply(state, event) }
  return {
    call(name: string, value: string, isError = false, args = 'private-input') {
      const callId = ToolCallId('call-' + String(seq))
      apply({ ...base(), type: 'tool/call', data: { ...at, callId, name, arguments: args } })
      const message = createToolResultMessage({ callId, content: [{ type: 'text', text: value }], isError })
      apply({ ...base(), type: 'tool/result', data: { ...at, message }, surfaceOp: 'append' })
    },
    end() {
      apply({ ...base(), type: 'step/end', data: { ...at } })
      at.step++
    },
    restore() { state = anchorProjection.stateSchema.parse(JSON.parse(JSON.stringify(state))) },
    say(text: string) { state = acceptUser(state, text) },
    read: () => state,
    hint: () => reminder(state, 10, true),
  }
}

it('counts completed steps once and clears a warning on fresh evidence', () => {
  const a = replay()
  for (let i = 1; i <= 16; i++) {
    a.call('demo', 'sensitive error', true)
    a.call('other', 'another failure', true)
    a.end()
    if (i === 4) a.restore()
    const level = Math.min(3, Math.floor(i / 5))
    if (level) expect(a.hint()).toContain('进展复核 ' + String(level))
    else expect(a.hint()).not.toContain('进展复核')
  }
  a.call('demo', 'ok')
  a.call('demo', 'failed', true)
  a.end()
  expect(a.hint()).not.toContain('进展复核')
  expect(a.read().progress?.quiet).toBe(0)
})

it('recognizes alternating repeats, excludes waiting and resets on explicit replacement', () => {
  const a = replay()
  for (let i = 0; i < 7; i++) {
    a.call('read', String(i % 2))
    a.end()
    a.call('job_output', 'still running')
    a.end()
  }
  expect(a.read().progress?.quiet).toBe(5)
  a.say('先暂停')
  expect(a.hint()).toBe('')
  a.say('恢复任务')
  expect(a.read().progress?.quiet).toBe(0)
  a.say('新任务：读新清单')
  expect(a.read().progress).toBeUndefined()
})

it('excludes successful job waits, counts failed waits and accepts separate batches', () => {
  const a = replay()
  for (let i = 0; i < 18; i++) {
    a.call('job_output', 'still running')
    a.end()
    a.call('read', 'ok', false, String(i))
    a.end()
  }
  expect(a.read().progress?.quiet).toBe(0)
  expect(a.read().progress?.seen).toHaveLength(16)
  for (let i = 0; i < 5; i++) {
    a.call('wait_agent', 'failed', true)
    a.end()
  }
  expect(a.hint()).toContain('进展复核 1')
})

it('keeps tool digests private and never retains raw arguments or result text', () => {
  const a = replay()
  a.call('read', 'private-result'.repeat(40000))
  a.end()
  const saved = JSON.stringify(a.read())
  expect(saved).not.toContain('private-')
  expect(saved.length).toBeLessThan(1000)
  expect(anchorProjection.wire.view(a.read())).not.toHaveProperty('progress')
})

it('retains a warning on an identical list and reminds before delivery only for a nonempty finished list', () => {
  const a = replay()
  for (let i = 0; i < 6; i++) { a.call('get_goal', 'same'); a.end() }
  const pending = [{ status: 'pending' }]
  const item = recordTodos(recordTodos(a.read().progress, pending), pending)
  expect(item.quiet).toBe(6)
  const done = recordTodos(item, [{ status: 'completed' }])
  expect(done.quiet).toBe(0)
  expect(reminder({ ...a.read(), progress: done }, 10, true)).toContain('交付复核')
  expect(reminder({ ...a.read(), progress: recordTodos(done, []) }, 10, true)).not.toContain('交付复核')
})
