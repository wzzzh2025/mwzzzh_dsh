/** General Settings control for the model failover queue. */

import { useCallback, useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { FailoverQueueSettings } from './types.ts'
import { formatQueueText, parseQueueText } from './queue.ts'
import css from './FailoverQueueRow.module.css'

/** Accepted setting and ordered mutations supplied by the settings owner. */
export interface FailoverQueueRowInjected {
  hooks: { failoverQueue: ObservableSnapshot<ConfigFormSnapshot<FailoverQueueSettings>> }
  available(): string[]
  setOption(field: Exclude<keyof FailoverQueueSettings, 'enabled' | 'queue'>, value: number | boolean): Promise<boolean>
  setEnabled(enabled: boolean): Promise<void>
  setQueue(text: string): Promise<void>
}

/** Full component props. */
export type FailoverQueueRowProps =
  PropsRuntime<'settings.general.item'>
  & PropsLocale<'settings.failoverQueue'>
  & InjectFace<FailoverQueueRowInjected>

/**
 * Render the failover toggle and queue editor.
 * @param props - accepted preference, writers and localized copy.
 * @returns the General Settings row.
 */
export function FailoverQueueRow({ useFailoverQueue, setEnabled, setQueue, setOption, available, t }: FailoverQueueRowProps) {
  const snapshot = useFailoverQueue(value => value)
  const enabled = snapshot.value?.enabled === true
  const queueText = formatQueueText(snapshot.value?.queue ?? [])
  const [draft, setDraft] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const locked = busy || snapshot.status !== 'ready' || !snapshot.writable
  const text = draft ?? queueText
  const [source, setSource] = useState('')
  const [backup, setBackup] = useState('')
  const options = enabled ? available() : []
  const model = source.slice(source.indexOf('/') + 1)
  const candidates = options.filter(item => item !== source && (!snapshot.value?.sameModelOnly || item.endsWith('/' + model)))
    .sort((a, b) => Number(b.endsWith('/' + model)) - Number(a.endsWith('/' + model)))
  const invalid = parseQueueText(text).length !== text.split('\n').filter(line => line.trim()).length
  const save = useCallback((change: Promise<boolean | void>, reset = false) => {
    setBusy(true)
    setFailed(false)
    void change.then((ok) => {
      if (ok === false) setFailed(true)
      else if (reset) setDraft(undefined)
    }).catch(() => { setFailed(true) }).finally(() => { setBusy(false) })
  }, [])
  const toggleEnabled = useCallback((next: boolean) => { save(setEnabled(next)) }, [save, setEnabled])
  const toggleWatchdog = useCallback((next: boolean) => { save(setOption('watchdogEnabled', next)) }, [save, setOption])
  const toggleResume = useCallback((next: boolean) => { save(setOption('resumeWait', next)) }, [save, setOption])
  const toggleMatching = useCallback((next: boolean) => { save(setOption('sameModelOnly', next)) }, [save, setOption])
  const toggleSticky = useCallback((next: boolean) => { save(setOption('stickyGoal', next)) }, [save, setOption])
  return <div className={css.row}>
    <div className={css.copy}>
      <div className={css.title}>{t('title')}</div>
      <div className={css.description}>{t('description')}</div>
      {failed && <div role="alert">{t('error')}</div>}
      {enabled && <>
        <label className={css.field}>
          <span>{t('queue')}</span>
          <textarea className={css.textarea} rows={3} value={text} disabled={locked} aria-invalid={invalid}
            onChange={(event) => { setDraft(event.target.value) }}
            onBlur={() => {
              if (draft !== undefined && !invalid) save(setQueue(draft), true)
            }} />
        </label>
        {invalid && <div role="alert">{t('invalid')}</div>}
        <div className={css.description}>{t('hint')}</div>
        {options.length > 1 && <details className={css.group}>
          <summary>{t('candidates')}</summary>
          <div className={css.grid}>
            <select aria-label={t('source')} value={source} disabled={locked}
              onChange={(event) => { setSource(event.target.value); setBackup('') }}>
              <option value="">{t('source')}</option>
              {options.map(route => <option key={route} value={route}>{route}</option>)}
            </select>
            <select aria-label={t('backup')} value={backup} disabled={locked || !source}
              onChange={(event) => { setBackup(event.target.value) }}>
              <option value="">{t('backup')}</option>
              {candidates.map(route => <option key={route} value={route}>{route}</option>)}
            </select>
          </div>
          <button type="button" disabled={locked || invalid || !source || !candidates.includes(backup)}
            onClick={() => {
              const saved = formatQueueText(parseQueueText(text))
              const lines = new Set(saved ? saved.split('\n') : [])
              lines.add(source + ' -> ' + backup)
              const updated = [...lines].join('\n')
              setDraft(updated)
              save(setQueue(updated), true)
            }}>{t('add')}</button>
        </details>}
        {(['sameModelOnly', 'stickyGoal'] as const).map(field =>
          <div key={field} className={css.toggle}>
            {t(field)}
            <Switch label={t(field)} checked={snapshot.value?.[field] ?? (field === 'stickyGoal')} disabled={locked}
              onChange={field === 'stickyGoal' ? toggleSticky : toggleMatching} />
          </div>)}
        <div className={css.grid}>
          {([['primaryRetries', 0, 5], ['fallbackRetries', 0, 5], ['cooldownSeconds', 60, 600]] as const)
            .map(([field, fallback, max]) => {
              const value = snapshot.value?.[field] ?? fallback
              return <label key={field} className={css.field}>
                {t(field)}
                <input type="number" key={value} min={0} max={max} step={1} defaultValue={value} disabled={locked}
                  onBlur={(event) => {
                    const input = event.currentTarget
                    if (!Number.isInteger(input.valueAsNumber) || !input.validity.valid) input.value = String(value)
                    else if (input.valueAsNumber !== value) save(setOption(field, input.valueAsNumber))
                  }} />
              </label>
            })}
        </div>
      </>}
      <label className={css.field}>
        {t('recoveryMinutes')}
        <input className={css.textarea} type="number" key={snapshot.value?.recoveryMinutes ?? 0}
          min={0} max={120} step={1} defaultValue={snapshot.value?.recoveryMinutes ?? 0} disabled={locked}
          onBlur={(event) => {
            const input = event.currentTarget
            const current = snapshot.value?.recoveryMinutes ?? 0
            if (!Number.isInteger(input.valueAsNumber) || !input.validity.valid) input.value = String(current)
            else if (input.valueAsNumber !== current) save(setOption('recoveryMinutes', input.valueAsNumber))
          }} />
      </label>
      <div className={css.description}>{t('recoveryHint')}</div>
      {!!snapshot.value?.recoveryMinutes && <>
        <div className={css.toggle}>
          {t('watchdogEnabled')}
          <Switch label={t('watchdogEnabled')} disabled={locked} checked={snapshot.value.watchdogEnabled !== false}
            onChange={toggleWatchdog} />
        </div>
        {snapshot.value.watchdogEnabled !== false && <>
          <div className={css.description}>{t('watchdogHint')}</div>
          <div className={css.grid}>
            {([['idleSeconds', 120, 30, 600], ['maxRecoveries', 5, 1, 10], ['streamTimeoutSeconds', 300, 30, 1800]] as const)
              .map(([field, fallback, min, max]) => {
                const value = snapshot.value?.[field] ?? fallback
                return <label key={field} className={css.field}>
                  {t(field)}
                  <input type="number" key={value} min={min} max={max} step={1} defaultValue={value} disabled={locked}
                    onBlur={(event) => {
                      const input = event.currentTarget
                      if (!Number.isInteger(input.valueAsNumber) || !input.validity.valid) input.value = String(value)
                      else if (input.valueAsNumber !== value) save(setOption(field, input.valueAsNumber))
                    }} />
                </label>
              })}
          </div>
        </>}
      </>}
      {!!snapshot.value?.recoveryMinutes && <div className={css.toggle}>
        {t('resumeWait')}
        <Switch label={t('resumeWait')} disabled={locked} checked={snapshot.value.resumeWait === true}
          onChange={toggleResume} />
      </div>}
    </div>
    <Switch checked={enabled} disabled={locked} label={t('title')} onChange={toggleEnabled} />
  </div>
}
