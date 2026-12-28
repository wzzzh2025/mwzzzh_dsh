/** Bounded, advisory progress signals derived from committed events of one session. */
import { createHash } from 'node:crypto'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { z } from 'zod'

const pendingLimit = 32
const historyLimit = 16
const signature = z.string().length(32)
export const progressSchema = z.object({
  quiet: z.number().int().min(0).max(15),
  seen: z.array(signature).max(historyLimit),
  pending: z.array(z.object({ id: signature, input: signature, kind: z.enum(['wait', 'control', 'work']) })).max(pendingLimit),
  outcome: z.enum(['idle', 'repeat', 'changed']),
  done: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
})
type Progress = z.infer<typeof progressSchema>
const empty = (): Progress => ({ quiet: 0, seen: [], pending: [], outcome: 'idle', done: 0, remaining: 0 })

// Keep only short digests. Limit work per field even on unbounded tool payloads.
function sample(value: string): string {
  return value.length <= 2048 ? value : String(value.length) + ':' + value.slice(0, 1024) + value.slice(-1024)
}
function stamp(...fields: string[]): string {
  return createHash('sha256').update(JSON.stringify(fields.map(sample))).digest('hex').slice(0, 32)
}

/** Rewriting the same list is not an advance. Preserve active subtasks on resume. */
export function recordTodos(value: Progress | undefined, todos: readonly { status: string }[]): Progress {
  const state = value ?? empty()
  const done = todos.filter(t => t.status === 'completed').length
  const remaining = todos.length - done
  const changed = done > state.done || remaining < state.remaining
  return {
    ...state, done, remaining,
    quiet: changed ? 0 : state.quiet,
    outcome: changed ? 'changed' : state.outcome,
  }
}

export function resetWindow(value: Progress | undefined): Progress | undefined {
  if (!value) return
  return { ...empty(), done: value.done, remaining: value.remaining }
}

/** One completed model step counts at most once. Successful new observations win over parallel failures. */
export function observe(value: Progress | undefined, event: SessionEvent): Progress | undefined {
  if (event.type === 'tool/call') {
    const { name, arguments: args, callId } = event.data
    const wait = /^(?:job_output|job_list|wait_agent|terminal_read|sleep|wait|ask_user_question)$/.test(name)
    const state = value ?? empty()
    if (state.pending.length >= pendingLimit) return { ...state, outcome: 'changed' }
    const control = name === 'todo_write' || name === 'get_goal' || name === 'update_goal'
    let kind: 'wait' | 'control' | 'work' = 'work'
    if (wait) kind = 'wait'
    if (control) kind = 'control'
    const call = { id: stamp(callId), input: stamp(name, args), kind }
    return { ...state, pending: [...state.pending, call] }
  }
  if (!value) return
  if (event.type === 'tool/result') {
    const message = event.data.message
    const id = stamp(message.source.callId)
    const call = value.pending.find(c => c.id === id)
    if (!call) return value
    const pending = value.pending.filter(c => c !== call)
    if (!message.isError && call.kind === 'wait') return { ...value, pending }
    if (!message.isError && call.kind === 'work') {
      const blocks = message.content.slice(0, 4).map(b => b.type === 'text' ? sample(b.text) : b.type)
      const result = stamp(call.input, ...blocks)
      if (!value.seen.includes(result)) {
        const seen = [...value.seen.slice(1 - historyLimit), result]
        return { ...value, seen, pending, outcome: 'changed', quiet: 0 }
      }
    }
    return { ...value, pending, outcome: value.outcome === 'changed' ? 'changed' : 'repeat' }
  }
  if (event.type === 'step/end') {
    const quiet = value.outcome === 'repeat' ? Math.min(15, value.quiet + 1) : value.quiet
    return { ...value, pending: [], outcome: 'idle', quiet }
  }
  return value
}

/** No changes to execution permissions, phase, activation, or round budgets. */
export function progressHint(value: Progress | undefined): string {
  if (!value) return ''
  let hint = ''
  if (value.quiet >= 15) hint = '进展复核 3。归纳已核实的证据、具体阻碍、剩余可行工作与返回点。仍有可行工作就继续。'
  else if (value.quiet >= 10) hint = '进展复核 2。核对当前分支与原目标的关系，指出证据缺口，避免重复同一操作。'
  else if (value.quiet >= 5) hint = '进展复核 1。最近多步没有观察到新结果或待办推进。确认当前步骤能带来什么新证据。'
  if (value.done > 0 && !value.remaining) {
    hint += '\n交付复核。逐项核对用户最新修正、交付物、证据位置与未决项。待办全部勾选仍须验证最终结果。'
  }
  return hint.trim()
}
