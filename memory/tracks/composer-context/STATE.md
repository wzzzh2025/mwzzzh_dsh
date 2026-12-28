# track: composer-context(Composer 旁上下文上限档)

> 目标:输入框旁能选 64K/128K/256K/512K/1M/默认,写入当前模型全局 `contextWindow`。
> 自研独立包,不改 DSH 核心。待办 `[composer-context]` 在 `../../BACKLOG.md`。

## 现状
- [实测] client:`packages/client/ui-composer-context/`,挂 `conversation.input.right` `id=context-cap` order=100。
- [实测] 写入走 `remote.settings.mutate`(models[] 或 `modelOverrides`),和设置 → 模型同一字段。不是会话级。
- [实测] 14 项测试通过；Chrome 选择 256K，服务端同一模型的 `contextWindow` 从 128000 变为 256000（`apps/web/tests/local-plugins.e2e.ts:51`）。

## 焦点
显式列表缺少会话模型时隐藏芯片，避免提交无效设置。

## 关键文件
- client:`packages/client/ui-composer-context/src/client/{index,ContextCapSelect,store,settings}.ts`
- 挂载:`packages/bundle/web-app/cordis.patch.yml` + `package.json`
