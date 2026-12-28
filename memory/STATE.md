# mwzzzh dsh — 项目状态

## 当前版本

- [实测] 独立工作树基于官方候选版 `dsh-v0.4.0-rc.1`（`a27af8b2726e`），分支 `upgrade/mwzzzh-0.4.0-rc.1`。日常启动和隔离目录见 `ENV.md`。
- [实测] Web 组合加载 4 个服务端包和 7 个客户端包。目标锚定默认开启，旧记忆协议和模型故障转移默认关闭。
- [实测] 2026-12-27，完整构建 12 项、类型检查 5 项、定向测试 33 个文件 440 项全部通过。Windows Computer Use 辅助程序与动画已编译，未做桌面控制实测。
- [实测] `apps/web/tests/local-plugins.e2e.ts` 用模拟模型、合成会话、临时工作区和 Chrome 通过回归。另用启动脚本的命令加 `--no-open` 验证 3102 端口，登录后首页 HTTP 200，随后关闭测试进程。
- [实测] 扩展界面测试首轮运行 930 个文件，913 个通过。修正品牌快照、菜单顺序、模型目录模拟响应和新版样式后，复测 17 个初次失败文件及侧栏快照，188 项通过。剩余 1 项在 Windows 上创建文件符号链接时返回 EPERM，见 `packages/client/ui-deliverables/tests/present-open.host.spec.ts:161`。未更改系统权限或跳过该测试。
- [实测] 本机 `mcpManager.list()` 显示 4 个服务已连接，4 个按需目录共 102 项。`/_skill-manager/scan` 与文件系统提供方均识别原有 4 个技能和 8 个 MobileRE 技能。没有对真实样本执行工具调用。

## 调度看板

| Track | 状态 | 证据与焦点 |
|---|---|---|
| [upstream-sync](tracks/upstream-sync/STATE.md) | active | 0.4.0-rc.1 本地移植与回退位置 |
| [skill-manager](tracks/skill-manager/STATE.md) | active | 技能扫描和新建入口 |
| [composer-context](tracks/composer-context/STATE.md) | verified | 128K → 256K 写入并回显 |
| [memory-protocol](tracks/memory-protocol/STATE.md) | active | 目标锚定复用插件入口，旧记忆协议保持关闭 |
| [xfdsh-port](tracks/xfdsh-port/STATE.md) | active | 时间轴、仪表盘、后备队列、Git 状态 |

构建与运行见 `ENV.md`，待办见 `BACKLOG.md`，阶段目标见 `ROADMAP.md`，历史决定及其适用版本见 `DECISIONS.md`。本地功能优先独立包，不引入 `plugin-updater`。
