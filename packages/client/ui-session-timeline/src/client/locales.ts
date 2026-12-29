/** Locale bundles for the read-only session timeline view. */

/** Locale keys the view renders. */
export type TimelineLocaleKey =
  | 'view'
  | 'objective' | 'candidate' | 'recent' | 'branch' | 'adjust'
  | 'edit' | 'send' | 'cancel' | 'hint' | 'failed' | 'prefix' | 'queued' | 'paused' | 'ended' | 'constraints'
  | 'empty'
  | 'turn'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  view: '时间轴',
  edit: '编辑目标', send: '发送修正', cancel: '取消', prefix: '修正目标：',
  hint: '将作为一条聊天消息发送，可能调用模型。当前任务运行时排入下一轮。', failed: '发送失败，修改已保留。', queued: '已提交到当前会话',
  paused: '目标提醒已暂停', ended: '上个目标已结束', constraints: '约束与修正节选',
  objective: '指定目标', candidate: '目标候选', recent: '最近补充', branch: '执行中的待办',
  adjust: '回到聊天，发送“新任务：…”切换目标，或发送“重新锚定”复查当前方向。',
  empty: '这个会话还没有轮次。',
  turn: '第 {turn} 轮',
} satisfies Record<TimelineLocaleKey, string>

/** English dictionary, checked complete against the zh key set. */
export const en: Record<TimelineLocaleKey, string> = {
  view: 'Timeline',
  edit: 'Edit objective', send: 'Send correction', cancel: 'Cancel', prefix: 'Revise objective: ',
  hint: 'Sends a chat message and may call the model. Queued for the next turn if busy.', failed: 'Could not send. Your edits are preserved.', queued: 'Submitted to this session',
  paused: 'Reminders paused', ended: 'Previous objective closed', constraints: 'Constraints and corrections',
  objective: 'Explicit objective', candidate: 'Possible objective', recent: 'Recent input', branch: 'In progress',
  adjust: 'In Chat, send “New task: …” to switch objectives or ask to refocus.',
  empty: 'This session has no turns yet.',
  turn: 'Turn {turn}',
}
