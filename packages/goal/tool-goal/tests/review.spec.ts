import type { GoalView } from '@deepseek-ai/dsh-goal/types'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { preflight, progress, reviewState } from '../src/review.ts'

const goal = { id: 'current', objective: 'Deliver the report' } as GoalView
const create = { type: 'goal/change', data: { operation: 'create', goal } }
const human = (text: string) => ({ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text }] } })
const todo = (status: string) => ({ type: 'todo/write', data: { todos: [{ status, content: 'verify report' }] } })

function checkpoint(action: string, detail: string, returnTo = '', isError = false) {
  return [
    { type: 'tool/call', data: { callId: action, name: 'goal_checkpoint' } },
    { type: 'tool/result', data: { message: {
      source: { callId: action }, isError, content: [{ type: 'text', text: JSON.stringify({ action, detail, returnTo }) }],
    } } },
  ]
}

// Isolate the event fold from registry execution. Integration coverage drives real agents.
function state(events: unknown[], active?: { callId: string; rootCallId: string }) {
  return reviewState(events as SessionEvent[], goal, active)
}

it('excludes a prior conversation and retains human corrections across a budget change', () => {
  const result = state([
    human('unrelated'), { type: 'turn/end' }, human('original'), create,
    ...checkpoint('plan', 'Report\nVerify'), human('include the appendix'),
    { type: 'goal/change', data: { operation: 'edit', goal: { ...goal, maxGoalRounds: 30 } } },
  ])
  expect(result.requests).toEqual(['original', 'include the appendix'])
  expect(result.criteria).toEqual(['Report', 'Verify'])
  expect(state([human('unrelated'), { type: 'turn/end' }, create]).requests).toEqual([goal.objective])
})

it('requires every criterion even after all todos are checked and ignores rejected checkpoints', () => {
  const entries = [create, ...checkpoint('plan', 'Report\nVerify'), ...checkpoint('plan', 'rejected', '', true)]
  expect(() => { preflight(state([...entries, todo('pending')]), false, '1=written\n2=verified', '') }).toThrow(/unfinished/)
  expect(() => { preflight(state([...entries, todo('in_progress')]), false, '1=written\n2=verified', '') }).toThrow(/unfinished/)
  const done = state([...entries, todo('completed')])
  expect(() => { preflight(done, false, '1=written', '') }).toThrow(/Missing 2/)
  expect(() => { preflight(done, false, '', '') }).toThrow(/Missing 1 Report, 2 Verify/)
  expect(done.criteria).toHaveLength(2)
  expect(done.evidence).toEqual([])
})

it('requires a return from each nested dependency before the parent can finish', () => {
  const entries = [create, ...checkpoint('plan', 'Report'), ...checkpoint('enter', 'data', 'write report'),
    ...checkpoint('enter', 'format', 'parse data'), ...checkpoint('return', 'CSV')]
  const inner = state(entries)
  expect(inner.findings).toEqual(['CSV → parse data'])
  expect(() => { preflight(inner, false, '1=written', '') }).toThrow(/dependency/)
  const outer = state([...entries, ...checkpoint('return', 'three rows')])
  expect(progress(outer)).toContain('three rows → write report')
  expect(outer.branches).toEqual([])
})

it('tracks nested PTC receipts, pending work and review failures under the enclosing program', () => {
  const rootCallId = 'program'
  const root = { type: 'tool/call', data: { callId: rootCallId, name: 'run_code' } }
  const receipt = { rootCallId, subCallId: 'plan', name: 'goal_checkpoint', isError: false,
    content: [{ type: 'text', text: JSON.stringify({ action: 'plan', detail: 'Report' }) }] }
  const entries = [root, create, { type: 'tool/ptc-dispatch', data: receipt },
    { type: 'tool/ptc-dispatch', data: { rootCallId, subCallId: 'previous', name: 'update_goal', isError: true, error: { code: 'GOAL_REVIEW_REQUIRED' } } },
    { type: 'tool/ptc-dispatch', data: { rootCallId, subCallId: 'gap', name: 'update_goal', isError: true, error: { code: 'GOAL_REVIEW_GAP' } } },
    { type: 'tool/ptc-dispatch-start', data: { rootCallId, subCallId: 'update', name: 'update_goal' } }]
  const active = { rootCallId, callId: 'update' }
  expect(state(entries, active)).toMatchObject({ criteria: ['Report'], unsuccessful: 1, pendingCalls: 0 })
  const work = state([...entries, { type: 'tool/ptc-dispatch-start', data: { rootCallId, subCallId: 'other', name: 'work' } }], active)
  expect(() => { preflight(work, false, '1=ready', '') }).toThrow(/outstanding/)
})
