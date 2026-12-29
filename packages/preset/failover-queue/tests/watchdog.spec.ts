import { expect, it, vi } from 'vitest'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { settledTools } from '../src/recovery.ts'
import { monitorStream, transientEnd } from '../src/watchdog.ts'

it('times out only the stalled adapter, resetting on data and awaiting shutdown', async () => {
  vi.useFakeTimers()
  try {
    const turn = new AbortController()
    const stopped = vi.fn()
    const stream = monitorStream(300_000)(turn.signal, async function* (signal): AsyncIterable<StreamChunk> {
      await new Promise(resolve => setTimeout(resolve, 200_000))
      yield { type: 'block-start', index: 0, blockType: 'text' }
      await new Promise<void>(resolve => signal.addEventListener('abort', () => { resolve() }, { once: true }))
      stopped()
    })
    const result = (async () => {
      const chunks: StreamChunk[] = []
      for await (const chunk of stream) chunks.push(chunk)
      return chunks
    })()
    await vi.advanceTimersByTimeAsync(499_999)
    expect(stopped).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(stopped).toHaveBeenCalledOnce()
    expect((await result).at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'error', failure: { code: 'TIMEOUT' } } })
    expect(turn.signal.aborted).toBe(false)
  } finally { vi.useRealTimers() }
})

it('rejects ambiguous errors and unfinished calls including nested programs', () => {
  const events = (rows: unknown[]) => rows as SessionEvent[]
  const end = (code: string, message: string) => ({ type: 'turn/end', data: { reason: { kind: 'error', error: { code, message } } } }) as SessionEvent
  expect(transientEnd(end('PI_AI_ERROR', '服务暂时不可用，请稍后重试。 (request_id: test)'))).toBe(true)
  expect(transientEnd(end('PI_AI_ERROR', 'invalid token'))).toBe(false)
  expect(transientEnd(end('AUTH', 'socket hang up'))).toBe(false)
  const nested = { rootCallId: 'program', subCallId: 'one' }
  const start = { type: 'tool/ptc-dispatch-start', data: nested }
  expect(settledTools(events([start]))).toBe(false)
  expect(settledTools(events([start, { type: 'tool/ptc-dispatch', data: nested }]))).toBe(true)
  expect(settledTools(events([{ type: 'tool/result', data: { error: { code: 'TOOL_OUTCOME_UNKNOWN' } } }]))).toBe(false)
})
