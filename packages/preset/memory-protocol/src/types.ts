import type { SessionProjectionSummaryExcluded } from '@deepseek-ai/dsh-session-projection/types'

/** Bounded read-only task previews, omitted from the session list. */
export interface AnchorPreview {
  original: string
  recent: string[]
  goal: string
  explicit: boolean
  paused?: boolean | undefined
  ended?: boolean | undefined
  restrictions?: string[] | undefined
  sourceSeq?: number | undefined
  tasks?: string[] | undefined
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    localGoalAnchor: SessionProjectionSummaryExcluded<AnchorPreview>
  }
}
