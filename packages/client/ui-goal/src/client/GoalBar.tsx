/**
 * Shows unfinished goals from the Session projection. Wait for live activation state before enabling
 * pause. Creation belongs to the optional /goal command.
 * @see [Use this package](../../README.md#use-this-package)
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { GoalActivation, GoalSnapshot } from '@deepseek-ai/dsh-goal/client'
import {
  IconCheckOutlineRegular, IconCloseOutlineRegular, IconEditOutlineRegular, IconGoalOutlineRegular,
  IconPauseOutlineRegular, IconPlayOutlineRegular, IconTrashOutlineRegular, InlineEditor, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { GoalActionResult, GoalBarActions, GoalBarInjected } from './slots.ts'
import type { GoalKey } from './locales.ts'
import css from './GoalBar.module.css'

export interface GoalBarProps extends GoalBarActions {
  /** Current goal snapshot; undefined = capability absent or loading, null = no goal set. */
  goal: GoalSnapshot | null | undefined
  /** Process-local continuation activation; absent while the live read is pending. */
  activation?: GoalActivation
}

/** Strip label keys per visible phase; complete goals render nothing. */
const PHASE_LABELS = {
  active: 'phase.active',
  paused: 'phase.paused',
  blocked: 'phase.blocked',
} as const satisfies Record<string, GoalKey>

/** Strip label for an active goal using its process-local activation. */
function activeLabel(activation: GoalActivation | undefined, t: TranslateNS<'goal'>): string {
  if (activation === 'disarmed') return t('phase.active.disarmed')
  return t(PHASE_LABELS.active)
}

export function GoalBar({ goal, activation, onEdit, onPause, onResume, onClear, onComplete, onRetryReview, t }: GoalBarProps & PropsLocale<'goal'>) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const reviewRef = useRef<symbol | undefined>(undefined)
  const [actionError, setActionError] = useState<string | null>(null)
  const [clearedGoalId, setClearedGoalId] = useState<GoalSnapshot['id'] | null>(null)
  const pendingRef = useRef<symbol | undefined>(undefined)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    setConfirming(false)
    setEditing(false)
    pendingRef.current = undefined
    reviewRef.current = undefined
    setReviewing(false)
    setPending(false)
    setActionError(null)
  }, [goal?.id, goal?.revision])

  useEffect(() => { setClearedGoalId(null) }, [goal?.id])

  // React state disables the controls on the next render; the ref closes the
  // same-render window so rapid clicks cannot submit the same CAS twice.
  const runAction = useCallback(async (action: () => Promise<GoalActionResult>, review = false): Promise<GoalActionResult | undefined> => {
    if (pendingRef.current || (review && reviewRef.current)) return undefined
    // A slow verifier must never lock the human out of completing or clearing a Goal.
    const owner = review ? reviewRef : pendingRef
    const setBusy = review ? setReviewing : setPending
    const ticket = Symbol()
    owner.current = ticket
    setBusy(true)
    setConfirming(false)
    setActionError(null)
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([action(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), review ? 105_000 : 15_000)
      })])
      if (owner.current !== ticket) return undefined
      if (!result.ok) setActionError(`${result.error.message} (${result.error.code})`)
      return result
    } catch {
      if (owner.current === ticket) setActionError(t('action.failed'))
      return undefined
    } finally {
      clearTimeout(timer)
      if (owner.current === ticket) {
        owner.current = undefined
        setBusy(false)
      }
    }
  }, [t])

  const handleEdit = useCallback(async () => {
    const trimmed = draft.trim()
    if (trimmed === '') return
    const result = await runAction(() => onEdit(trimmed))
    if (result?.ok) setEditing(false)
  }, [draft, onEdit, runAction])

  const handleClear = useCallback(async (clearedId: GoalSnapshot['id']) => {
    const result = await runAction(onClear)
    if (result?.ok) setClearedGoalId(clearedId)
  }, [onClear, runAction])

  const saveEdit = useCallback((): void => { void handleEdit() }, [handleEdit])
  const cancelEdit = useCallback((): void => { setEditing(false) }, [])

  // Loading, absent, and complete goals have no strip at all.
  if (goal === undefined || goal === null || goal.phase === 'complete' || goal.id === clearedGoalId) return null

  if (editing) {
    return (
      <div className={css.dock} data-goal-bar>
        <div className={`${css.bar} ${css.editBar}`}>
          <InlineEditor
            value={draft}
            label={t('objective.aria')}
            onChange={setDraft}
            onSave={saveEdit}
            onCancel={cancelEdit}
          />
          {actionError !== null && <span className={css.error} role="alert">{actionError}</span>}
          <div className={css.actions}>
            <Tooltip portal label={t('action.save')} side="bottom" delayMs={500}>
              <button
                type="button"
                className={css.iconBtn}
                onClick={() => { void handleEdit() }}
                disabled={pending || draft.trim() === ''}
                aria-label={t('action.save')}
              >
                <IconCheckOutlineRegular size={14} />
              </button>
            </Tooltip>
            <Tooltip portal label={t('action.cancel')} side="bottom" delayMs={500}>
              <button
                type="button"
                className={css.iconBtn}
                onClick={() => { setEditing(false) }}
                disabled={pending}
                aria-label={t('action.cancel')}
              >
                <IconCloseOutlineRegular size={14} />
              </button>
            </Tooltip>
          </div>
        </div>
      </div>
    )
  }

  const title = goal.phase === 'blocked' ? goal.blockedReason?.message : undefined
  const ref = { id: goal.id, revision: goal.revision }
  const canRetry = goal.phase === 'blocked' && ['review-pending', 'review-limit'].includes(goal.blockedReason?.code ?? '')
  const label = canRetry ? t('phase.review') : goal.phase === 'active' ? activeLabel(activation, t) : t(PHASE_LABELS[goal.phase])
  const resume = goal.phase !== 'active' || activation === 'disarmed'
  const toggleLabel = t(resume ? 'action.resume' : 'action.pause')
  return (
    <div className={css.dock} data-goal-bar>
      <div className={css.bar} title={title}>
        <span className={css.goalGlyph}><IconGoalOutlineRegular size={14} /></span>
        <span className={css.label}>{label}</span>
        <span className={css.objective}>{goal.objective}</span>
        {actionError !== null && <span className={css.error} role="alert">{actionError}</span>}
        <div className={css.actions}>
          {canRetry && !confirming && (
            <button type="button" className={css.textBtn} disabled={pending || reviewing} aria-busy={reviewing}
              onClick={() => { void runAction(() => onRetryReview(ref), true) }}>{t('action.retry')}</button>
          )}
          {confirming ? (
            <>
              <button type="button" className={css.textBtn} disabled={pending}
                onClick={() => { void runAction(() => onComplete(ref)) }}>{t('action.confirm')}</button>
              <button type="button" className={css.iconBtn} aria-label={t('action.back')}
                onClick={() => { setConfirming(false) }}><IconCloseOutlineRegular size={14} /></button>
            </>
          ) : (
            <Tooltip portal label={t('action.complete')} side="bottom" delayMs={500}>
              <button type="button" className={css.iconBtn} disabled={pending} aria-label={t('action.complete')}
                onClick={() => { setConfirming(true) }}><IconCheckOutlineRegular size={14} /></button>
            </Tooltip>
          )}
          <Tooltip portal label={t('action.edit')} side="bottom" delayMs={500}>
            <button
              type="button"
              className={css.iconBtn}
              disabled={pending}
              onClick={() => { setConfirming(false); setDraft(goal.objective); setEditing(true) }}
              aria-label={t('action.edit')}
            >
              <IconEditOutlineRegular size={14} />
            </button>
          </Tooltip>
          <Tooltip portal label={t('action.clear')} side="bottom" delayMs={500}>
            <button type="button" className={css.iconBtn} disabled={pending} onClick={() => { void handleClear(goal.id) }} aria-label={t('action.clear')}>
              <IconTrashOutlineRegular size={14} />
            </button>
          </Tooltip>
          {/* Until activation arrives, an active goal keeps a disabled pause so edit and clear stay in place. */}
          <Tooltip portal label={toggleLabel} side="bottom" delayMs={500}>
            <button
              type="button"
              className={css.iconBtn}
              disabled={pending || (!resume && activation === undefined)}
              onClick={() => { void runAction(resume ? onResume : onPause) }}
              aria-label={toggleLabel}
            >
              {resume ? <IconPlayOutlineRegular size={14} /> : <IconPauseOutlineRegular size={14} />}
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}

/** Full props of the dock entry: InputZone owner share + injected verbs/activation hook + the locale seat. */
export type GoalDockProps =
  import('@deepseek-ai/dsh-client-ui-slots/client').PropsRuntime<'conversation.input.dock'>
  & InjectFace<GoalBarInjected>
  & PropsLocale<'goal'>

/** Dock adapter: overlays process-local activation on the durable goal projection. */
export function GoalDock({
  useProjection, useGoalActivation, onEdit, onPause, onResume, onClear, onComplete, onRetryReview, t,
}: GoalDockProps) {
  const projection = useProjection('goal')
  const goal = projection === undefined || projection === null ? projection : projection.goal
  const goalId = goal?.id
  const revision = goal?.revision
  const activation = useGoalActivation(next => (
    next.id === goalId && next.revision === revision ? next.activation : undefined
  ))

  return (
    <GoalBar
      goal={goal}
      {...activation === undefined ? {} : { activation }}
      onEdit={onEdit}
      onPause={onPause}
      onResume={onResume}
      onClear={onClear}
      onComplete={onComplete}
      onRetryReview={onRetryReview}
      t={t}
    />
  )
}
