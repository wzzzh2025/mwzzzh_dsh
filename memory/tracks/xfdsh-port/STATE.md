# track: xfdsh-port(只读时间轴 / 上下文仪表盘 / failover / 侧栏 Git)

> 目标:把 xfdsh 里值得要、且不改 DSH 核心的能力做成独立包。不搬 plugin-updater、不整包搬 better-sidebar。
> 待办 `[xfdsh-port]` 在 `../../BACKLOG.md`。

## 现状
- [实测] 时间轴 `loadThrough(seq)` 后发出 `turn` 定位请求，由 Chat 导航（`packages/client/ui-session-timeline/src/client/TimelineView.tsx:44`）。
- [实测] **上下文仪表盘** `ui-context-dashboard`:页签 `id=context` order=20 + `/context`。读官方 `contextPressure` / `contextBreakdown` / `tokenUsage`。不是 Composer 长度芯片。
- [实测] **故障转移**位于设置 → 通用。跨渠道和重开自动恢复默认关闭。Web 原渠道 Goal 断线等待默认为 30 分钟，主备短重试次数分别为 2 和 1。支持分组、同模型限制、冷却及当前目标沿用备用渠道。见 packages/bundle/web-app/cordis.patch.yml:618-625 和 packages/preset/failover-queue/src/index.ts:139-244。
- [实测] packages/preset/failover-queue/tests/apply.spec.ts:234 在临时 JSONL 后端重开模拟异常退出的会话。packages/preset/failover-queue/src/recovery.ts:86 只跳过精确匹配的系统修复记录。未连接真实中转。
- [实测] **侧栏 Git** `git-sidebar` + `ui-sidebar-git`:`/_git` status/diff/commit;`kind: git` `priority: extension`。不抢文件/终端槽。不写 `user.name`/`user.email`。
- [实测] `apps/web/tests/local-plugins.e2e.ts:44` 覆盖仪表盘、时间轴跳转、设置队列和临时 Git 文件列表。

## 焦点
真实 Web 使用隔离工作区，Agent 故障注入见 `packages/preset/failover-queue/tests/apply.spec.ts`。

## 关键文件
- `packages/client/ui-session-timeline/`
- `packages/client/ui-context-dashboard/`
- `packages/preset/failover-queue/` + `packages/client/ui-failover-queue/`
- `packages/preset/git-sidebar/` + `packages/client/ui-sidebar-git/`
- 挂载:`packages/bundle/web-app/cordis.patch.yml` + `package.json`
