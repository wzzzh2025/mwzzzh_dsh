# mwzzzh dsh — 0.4.0-rc.1 Windows 环境

## 日常启动

在已构建的目录中双击 `启动DSH.bat`。浏览器连接 `127.0.0.1:3102`，用户目录为 `%LOCALAPPDATA%\mwzzzh-dsh-040rc1-user`。保持命令窗口开启，按 Ctrl+C 停止。启动链接包含临时登录信息，不要保存到仓库。





## 长任务和中转恢复

在 Web 中创建原生 Goal 后，自动续轮会带回验收条件、未完成的待办和依赖返回点。标准、Cordis、PTC 预设启用 `reviewGoals`。申请完成或阻塞时，先检查提交材料，再用本轮模型单独复核，会消耗额外额度。看到 `review-limit` 时，请检查缺少的证据或修正要求后再恢复。普通聊天仍可以只使用目标锚定。

打开**设置 → 通用 → 模型故障转移**。Goal 断线恢复时限默认为 30 分钟，设为 0 可关闭延长等待。跨渠道切换和重开原会话自动恢复各自默认关闭。需要跨渠道时，选择已配置的主备模型，或按 `主渠道/模型 -> 备用渠道/模型` 每行填写一条。单独写 `备用渠道/模型` 会对没有单独分组的主渠道生效。备用渠道会收到会话上下文，请仅选择可信渠道。若只允许换中转，打开**仅切换到相同模型 ID**。

断线等待超出时限或时限内没有可用渠道时会显示 `network-timeout`，网络恢复后可手动恢复 Goal。重开自动恢复仅适用于异常退出前已写入的延长等待，要求原会话、主渠道和目标版本匹配，且没有未决工具调用。用户暂停或取消后不会自动重启任务。

## 重新构建

使用 Node 24.22.3、pnpm 11.28.5 和 .NET 10 SDK。以下 PowerShell 命令在新版仓库根目录运行。此机 SDK 位于本地 Git 目录，已安装 .NET 10 SDK 的机器可省略该环境设置。若 npm 工具缓存缺失，首次运行去掉 `--offline`。

```powershell
function Invoke-DshPnpm { npm.cmd exec --offline --registry=https://registry.npmjs.org --package=node@24.22.3 --package=pnpm@11.28.5 -- pnpm @args }
if (Test-Path .git\port\dotnet\dotnet.exe) {
  $env:DOTNET_ROOT = Join-Path (Get-Location) '.git\port\dotnet'
  $env:PATH = "$env:DOTNET_ROOT;$env:PATH"
  $env:DOTNET_CLI_HOME = Join-Path (Get-Location) '.git\port\dotnet-home'
  $env:NUGET_PACKAGES = Join-Path (Get-Location) '.git\port\nuget'
}
Invoke-DshPnpm install --frozen-lockfile --registry=https://registry.npmjs.org
Invoke-DshPnpm run build
Invoke-DshPnpm run typecheck
```

## 隔离回归

使用测试目录、系统 Chrome 和合成会话，无需真实模型密钥。测试报告保存在本机 `.git/port/`（`rebuilt.log`、`types3.log`、`unit2.log`、`web_final.log`、`gui_changed.log`、`recheck.log`）。

```powershell
$env:DSH_SNAPSHOT = 'replay'
$env:LOCAL_CHROME = '1'
$env:DSH_HOME = Join-Path (Get-Location) '.git\port\test-home'
Invoke-DshPnpm exec vitest run --maxWorkers=6 packages/preset/failover-queue packages/preset/memory-protocol packages/preset/git-sidebar packages/preset/skill-manager packages/client/ui-composer-context packages/client/ui-context-dashboard packages/client/ui-failover-queue packages/client/ui-memory-protocol packages/client/ui-session-timeline packages/client/ui-sidebar-git packages/client/ui-skill-manager packages/client/ui-chat/tests/chat-view.client.spec.tsx packages/llm/llm-retry/tests/retry.spec.ts packages/core/agent-loop/tests/agent.spec.ts packages/core/agent-loop/tests/cancel.spec.ts packages/core/agent-loop/tests/request-finish.spec.ts
Invoke-DshPnpm run test:web:built apps/web/tests/local-plugins.e2e.ts
```
