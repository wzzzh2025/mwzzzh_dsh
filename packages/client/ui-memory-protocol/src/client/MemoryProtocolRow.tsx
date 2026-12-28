/** General Settings control for the memory-protocol prompt section. */
import { useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ConfigFormSnapshot } from '@deepseek-ai/dsh-client-ui-settings/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MemoryProtocolSettings } from './types.ts'
import css from './MemoryProtocolRow.module.css'

/** Accepted setting and ordered mutation supplied by the settings owner. */
export interface MemoryProtocolRowInjected {
  hooks: { memoryProtocol: ObservableSnapshot<ConfigFormSnapshot<MemoryProtocolSettings>> }
  setEnabled(enabled: boolean, field?: keyof MemoryProtocolSettings): Promise<void>
}

/** Full component props. */
export type MemoryProtocolRowProps =
  PropsRuntime<'settings.general.item'>
  & PropsLocale<'settings.memoryProtocol'>
  & InjectFace<MemoryProtocolRowInjected>

/**
 * Render the memory-protocol toggle.
 * @param props - accepted preference, writer and localized copy.
 * @returns the General Settings row.
 */
export function MemoryProtocolRow({ useMemoryProtocol, setEnabled, t }: MemoryProtocolRowProps) {
  const snapshot = useMemoryProtocol(value => value)
  const fields = ['goalAnchor', 'anchorFull', 'anchorRestore', 'anchorFrequent', 'anchorExplore', 'enabled'] as const
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const locked = busy || snapshot.status !== 'ready' || !snapshot.writable
  return <>{fields.map(field => {
    if (field === 'enabled' && snapshot.value?.goalAnchor !== undefined) return null
    const title = t(field === 'enabled' ? 'title' : field)
    const enabled = snapshot.value?.[field] ?? !['anchorFrequent', 'anchorExplore'].includes(field)
    const blocked = field !== 'enabled' && field !== 'goalAnchor' && snapshot.value?.goalAnchor === false
    return <div key={field} className={css.row}>
    <div>
      <div className={css.title}>{title}</div>
      <div className={css.description}>{t(field === 'enabled' ? 'description' : `${field}Hint`)}</div>
      {failed && field === fields[0] && <div role="alert">{t('error')}</div>}
    </div>
    <Switch checked={enabled} disabled={locked || blocked} label={title}
      onChange={(next) => {
        setFailed(false)
        setBusy(true)
        void (field === 'enabled' ? setEnabled(next) : setEnabled(next, field)).catch(() => { setFailed(true) }).finally(() => { setBusy(false) })
      }} />
  </div>
  })}</>
}
