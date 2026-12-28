/** Simplified Chinese settings copy. */
export const zh = {
  title: '模型故障转移',
  description: '遇到超时、断流、限流或服务端错误时重试。只添加你信任的渠道，备用渠道会收到当前请求和会话上下文。',
  queue: '后备路由（每行一条 provider/model）',
  hint: '用 主渠道/模型 -> 后备渠道/模型 指定分组。匹配分组时只使用组内渠道，同名模型优先。留空可只恢复原渠道。',
  error: '未能保存，请检查配置后重试。',
  invalid: '路由格式有误，请检查每行的渠道和模型名称。',
  sameModelOnly: '仅切换到相同模型 ID',
  stickyGoal: '当前目标优先沿用可用的备用渠道',
  primaryRetries: '主渠道重试次数',
  fallbackRetries: '备用渠道重试次数',
  cooldownSeconds: '初始冷却秒数',
  recoveryMinutes: '目标断线恢复时限（分钟）',
  recoveryHint: '设为 0 关闭自动恢复。关闭渠道切换仍可在原渠道恢复。等待期间会保存进度，可随时停止。',
  resumeWait: '重新打开原会话时自动续跑尚未超时的断线等待',
  source: '选择主渠道',
  backup: '选择备用渠道',
  add: '加入后备组',
  candidates: '从已配置模型中添加',
}

/** Settings dictionary keys. */
export type FailoverQueueLocaleKey = keyof typeof zh

/** English settings copy. */
export const en: Record<FailoverQueueLocaleKey, string> = {
  title: 'Model failover',
  description: 'Retry after timeouts, connection drops, rate limits or server errors. Only add trusted routes. They receive the request and conversation context.',
  queue: 'Fallback routes (one provider/model per line)',
  hint: 'Use primary/model -> backup/model for a dedicated group. A matching group replaces global routes. Matching model IDs come first. Leave blank for primary-only recovery.',
  error: 'Could not save. Check the settings and try again.',
  invalid: 'Check the provider and model on each line.',
  sameModelOnly: 'Only use matching model IDs',
  stickyGoal: 'Keep the working fallback for this goal',
  primaryRetries: 'Primary retries',
  fallbackRetries: 'Fallback retries',
  cooldownSeconds: 'Initial cooldown in seconds',
  recoveryMinutes: 'Goal recovery limit in minutes',
  recoveryHint: 'Set to zero to disable recovery. With switching off, recovery uses the original route. You can cancel the wait.',
  resumeWait: 'Resume unexpired network waits when reopening the original session',
  source: 'Choose a primary route',
  backup: 'Choose a fallback route',
  add: 'Add to group',
  candidates: 'Add configured models',
}
