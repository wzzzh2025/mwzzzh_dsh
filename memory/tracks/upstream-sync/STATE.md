# upstream-sync — 0.4.0-rc.1

## 基线与范围

- 2026-12-27 通过 [官方发布记录](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1)、Git 远端和 npm 分发标签核实。GitHub 于 2026-12-26 UTC 发布候选版，`master` 与 `dsh-v0.4.0-rc.1` 都指向 `a27af8b2726eccfcbdbffc1c79b5100248bb81bc`。npm 的 `next` 指向该版本，`latest` 指向 `0.3.0-rc.5`。
- 当前目录是独立浅克隆，`upstream` 指向官方仓库。原目录 `../dsh` 保留上一次未提交的合并现场。以原目录的 `dsh-v0.3.0-rc.4`（`22a53e17f6`）对照其工作树，另纳入尚未跟踪的 `anchor.ts` 和 `types.ts`。排除旧快捷方式，依赖锁以新版本为基准生成。
- 当前分支为 `upgrade/mwzzzh-0.4.0-rc.1`。本地修改尚未提交或推送。恢复旧版可直接使用原目录的启动脚本，切勿把两个版本的用户目录互相链接。

## 本地补丁

同级 `mwzzzh-dsh-0.4.0-rc.1.patch` 保存相对官方标签的本地改动。只对干净的同版本源码使用。先运行 `git apply --check ../mwzzzh-dsh-0.4.0-rc.1.patch`，检查通过后再用 `git apply ../mwzzzh-dsh-0.4.0-rc.1.patch`。补丁不包含用户目录和编译产物，当前工作树已经包含这些更改。

## 下次升级优先复核

- `packages/bundle/web-app/cordis.patch.yml`、同目录依赖、根 tsconfig、`pnpm-lock.yaml` 和 11 个独立包。技能管理与 Git 侧栏使用 `webserver/tsconfig.host.json`。
- `agent/request-finish` 处理全部请求结果，故障转移只处理指定错误。检查 `packages/core/agent/src/runtime-types.ts`、`packages/core/agent-loop/src/agent.ts` 和 `packages/preset/failover-queue`，保留取消、`beforeResend` 和手动选择模型的优先级。
- `ui-conversation`、`ui-chat` 与 `ui-session-timeline` 对接轮次跳转。目标锚定的完整规则需放在对应用户目录，压缩回归使用 `CompactionId`。
- 本地品牌、`scripts/client-build-environment.ts` 的 Git 状态缓冲区、构建及隔离验证见 `../../ENV.md` 和 `../../STATE.md`。
