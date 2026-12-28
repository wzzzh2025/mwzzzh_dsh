# mwzzzh dsh — ROADMAP(阶段目标)

> 只定"到哪算这阶段完成"+ 挂哪些 track。track 现状看 `tracks/<t>/STATE.md`,待办看 `BACKLOG.md`。

## M1 可控基座 — 进行
- 目标：官方发布版源码可在本机独立编译、运行，并通过自研包叠加功能。
- track:`skill-manager`、`memory-protocol`
- 验收:
  1. 新版实例使用 3102 和独立用户目录，旧版 3101 保留原目录
  2. `ui-skill-manager` 能在 UI 里看到全部 skill、显示解析诊断、启停、创建、导入 ZIP
  3. 目标锚定可通过设置开关，旧记忆协议默认关闭
   4. 独立包优先，核心扩展有明确的合并复核点和回归测试。

## M2 上游跟随 — 进行
- 目标:建立可持续的 upstream 合并流程,能稳定吃掉官方后续版本。
- 验收：保留旧版备份，在独立分支合并官方标签，适配自研包，通过构建与隔离 Web 验证。

## M3 能力补齐 — 进行
- 目标:按需搬 xfdsh 其余能力(session timeline、上下文面板、故障转移队列、侧栏 Git)。不整包搬 better-sidebar。
- track:`xfdsh-port`
- 验收:每个能力独立可开关,剔除自更新;3102 上能点到时间轴、`/context`、failover 开关、Git 页。
