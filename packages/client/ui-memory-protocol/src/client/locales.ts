/** Locale bundles for the memory-protocol General row. */

/** Locale keys the row renders. */
export type MemoryProtocolLocaleKey = 'title' | 'description' | 'error' | 'goalAnchor' | 'goalAnchorHint' | 'anchorFull' | 'anchorFullHint' | 'anchorRestore' | 'anchorRestoreHint' | 'anchorFrequent' | 'anchorFrequentHint' | 'anchorExplore' | 'anchorExploreHint'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  title: '记忆协议',
  goalAnchor: '目标锚定',
  goalAnchorHint: '发送“新任务：…”切换锚点，发送“清除锚点”重置。',
  anchorFull: '始终加载完整技能',
  anchorFullHint: '从 DSH 用户目录加载 goal-anchor。关闭后按任务特征和步骤数切换。',
  anchorRestore: '压缩后恢复目标',
  anchorRestoreHint: '从本会话恢复目标和最近的补充要求。',
  anchorFrequent: '加强提醒',
  anchorFrequentHint: '每 4 步检查一次目标，关闭时每 10 步检查。检查不会中断任务。',
  anchorExplore: '开放探索',
  anchorExploreHint: '允许先调查多条合理路径，再比较证据并收敛。',

  description: '让 Agent 动手前先读 memory/。关掉只影响提示词，不改磁盘上的文件',
  error: '保存失败，请重试',
} satisfies Record<MemoryProtocolLocaleKey, string>

/** English dictionary, checked complete against the zh key set. */
export const en: Record<MemoryProtocolLocaleKey, string> = {
  title: 'Memory protocol',
  goalAnchor: 'Goal anchoring',
  goalAnchorHint: 'Send “New task: …” to replace the anchor or “Clear anchor” to reset it.',
  anchorFull: 'Always load the full skill',
  anchorFullHint: 'Use goal-anchor from this profile. Turn off for automatic selection.',
  anchorRestore: 'Restore after compaction',
  anchorRestoreHint: 'Recover the objective and recent instructions.',
  anchorFrequent: 'Frequent reminders',
  anchorFrequentHint: 'Check every 4 steps instead of 10. Checks never interrupt the task.',
  anchorExplore: 'Open exploration',
  anchorExploreHint: 'Compare plausible paths before narrowing the investigation.',

  description: 'Ask the agent to read memory/ before acting. Turning this off changes only what the model is told, not the files on disk.',
  error: 'Could not save. Please try again.',
}
