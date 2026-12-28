# track: memory-protocol(记忆协议注入 + 可开关)

> 目标为维护会话目标、约束和纠正记录，保留项目自己的记忆约定。
> 待办 `[memory-protocol]` 在 `../../BACKLOG.md`。

## 现状
- [实测] Web 组合重新使用原插件包承载目标锚定。旧记忆协议保持 enabled=false，不再默认要求读取 memory/。见 packages/bundle/web-app/cordis.patch.yml:611 中 memory-protocol。
- [实测] packages/preset/memory-protocol/src/anchor.ts:85、146 使用会话事件恢复任务，用户配置在设置 → 通用。完整技能从 DSH_HOME/skills/goal-anchor/SKILL.md 加载，缺失时使用简版。
- [实测] anchor.ts:85 的 localGoalAnchor 版本 4 保留简短目标、消息序号、最近 3 条补充和最多 6 条约束节选。时间轴编辑用当前会话的 queue 发送“修正目标”，不修改聊天历史。验证见 packages/preset/memory-protocol/tests/index.spec.ts、packages/client/ui-session-timeline/tests/view.client.spec.tsx 和 apps/web/tests/local-plugins.e2e.ts。
- [实测] 自研锚定只提醒。src/progress.ts:47、86 对相关步骤按 5、10、15 分级。非空待办全部完成后在下一次组装提示时提醒交付复核。tests/progress.spec.ts:31、49、66、83、93 覆盖重置、等待、隐私和交付。原生 Goal 仍负责自动续跑。
- [实测] Web 标准、Cordis、PTC 预设启用原生 Goal 复核。packages/goal/tool-goal/src/index.ts:219 续轮时提示剩余工作，第 284 行注册 goal_checkpoint，第 389 行处理终态申请。packages/goal/tool-goal/src/review.ts:115、189、224 从会话恢复验收条件、待办、嵌套依赖和证据节选，执行规则检查和同模型只读复核。复核会产生额外模型调用。
- [实测] packages/preset/failover-queue/tests/goal.integration.spec.ts:78-142 用模拟响应覆盖进度后继续、分支回归、过早阻塞、合理阻塞、多次无进展及复核断线。packages/goal/tool-goal/tests/review.spec.ts:24 覆盖修正、待办和 PTC 嵌套记录。
- [实测] packages/preset/failover-queue/tests/goal.integration.spec.ts:144 验证复核期间的用户补充使旧结论失效。apps/web/tests/local-plugins.e2e.ts:40、81 验证标准会话加载检查点及恢复设置。隔离测试结果见 .git/port/gr-checked-tests.log、gr-final-web.log、gr-checked-lint.log、gr-final-build.log。相关测试 820 通过，1 项在 Windows 跳过，浏览器 1 通过，构建 12/12。
- [待验] 日常模型对依赖分支、中途换题和验收证据的判断效果。
