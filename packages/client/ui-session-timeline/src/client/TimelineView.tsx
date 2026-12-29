/** Read-only turn list: click loads that turn and switches back to Chat. */

import { useState } from 'react'
import type {} from '@deepseek-ai/dsh-memory-protocol/types'
import type { SessionSeq } from '@deepseek-ai/dsh-session/types'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TimelineLocaleKey } from './locales.ts'
import css from './TimelineView.module.css'

/** Jump loader supplied by the session binding. */
export interface TimelineViewInjected {
  /**
   * Page history back through `seq` so the Chat view can paint that turn.
   * @param seq - `turn/start` sequence to cover.
   */
  jump(seq: SessionSeq): Promise<void>
  revise(text: string): Promise<boolean>
}

/** Props the renderer binds for this conversation view. */
export type TimelineViewProps =
  PropsRuntime<'conversation.view'>
  & PropsLocale<'session.timeline'>
  & InjectFace<TimelineViewInjected>

/**
 * Render the whole-log turn outline as a jump list.
 * @param props - outline projection, jump loader, view switch, and copy.
 * @returns the timeline view.
 */
export function TimelineView({
  useProjection, jump, revise, openView, t,
}: TimelineViewProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [status, setStatus] = useState<'ready' | 'sending' | 'failed' | 'queued'>('ready')
  const turns = useProjection('turnOutline') ?? []
  const anchor = useProjection('localGoalAnchor')
  const objective = anchor?.goal || anchor?.original || anchor?.recent[0]
  return (
    <div className={css.view}>
      <h2 className={css.heading}>{t('view')}</h2>
      {anchor?.ended && <p className={css.empty}>{t('ended')}</p>}
      {anchor && objective && <details className={css.anchor}>
        <summary>{t(anchor.goal || anchor.explicit ? 'objective' : 'candidate')}</summary>
        {anchor.paused && <strong>{t('paused')}</strong>}
        <p>{objective}</p>
        {!!anchor.restrictions?.length && <>
          <strong>{t('constraints')}</strong>
          <p>{anchor.restrictions.join('\n')}</p>
        </>}
        {anchor.recent.some(text => text !== objective) && <>
          <strong>{t('recent')}</strong>
          <p>{anchor.recent.filter(text => text !== objective).join('\n')}</p>
        </>}
        {!!anchor.tasks?.length && <>
          <strong>{t('branch')}</strong>
          <p>{anchor.tasks.join('\n')}</p>
        </>}
        <span className={css.response}>{t('adjust')}</span>
        {!anchor.goal && <div className={css.controls}>
          {draft === null ? <button type="button" onClick={() => {
            setStatus('ready')
            setDraft(objective.includes('…[节选]…') ? '' : objective)
          }}>{t('edit')}</button> : <>
            <textarea aria-label={t('edit')} rows={3} value={draft} disabled={status === 'sending'}
              onChange={event => setDraft(event.currentTarget.value)} />
            <small>{t('hint')}</small>
            <button type="button" disabled={!draft.trim() || status === 'sending'} onClick={() => {
              setStatus('sending')
              void revise(t('prefix') + draft.trim()).then((ok) => {
                if (ok) setDraft(null)
                setStatus(ok ? 'queued' : 'failed')
              }).catch(() => setStatus('failed'))
            }}>{t('send')}</button>
            <button type="button" disabled={status === 'sending'} onClick={() => {
              setStatus('ready')
              setDraft(null)
            }}>{t('cancel')}</button>
          </>}
          {status === 'failed' && <span role="alert">{t('failed')}</span>}
          {status === 'queued' && <span role="status">{t('queued')}</span>}
        </div>}
      </details>}
      {turns.length === 0 && <p className={css.empty}>{t('empty')}</p>}
      <ul className={css.list}>
        {turns.map(entry => (
          <li key={entry.seq}>
            <button
              type="button"
              className={css.row}
              onClick={() => {
                void jump(entry.seq).then(() => {
                  openView('chat', { kind: 'turn', turn: entry.turn })
                })
              }}
            >
              <span className={css.turn}>{t('turn', { turn: entry.turn })}</span>
              {entry.prompt.length > 0 && <span className={css.prompt}>{entry.prompt}</span>}
              {entry.response.length > 0 && <span className={css.response}>{entry.response}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Read-only session timeline copy. */
    'session.timeline': TimelineLocaleKey
  }
}
