---
description: "503/超时时，按配置队列切到下一档供应商/模型再试。"
kind: "package-reference"
---

# @deepseek-ai/dsh-failover-queue

[English](README.md) | 中文

## 摘要

宿主处理限流、服务端错误、超时和传输中断。关闭渠道切换时，已启用自动执行的 Goal 仍可等待原渠道恢复。

## 目录

- [使用本包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

打开**设置 → 通用 → 模型故障转移**。跨渠道切换默认关闭。开启后，`backup/model` 是全局候选，`primary/model -> backup/model` 给指定主渠道单独分组。命中分组时只使用组内备选。备用渠道会收到请求和会话上下文。

## 模型体验

优先使用同名模型。同一宿主中的会话共享冷却状态，同一版本的 Goal 可优先沿用成功的备用渠道。Web 宿主将 `primaryRetries` 设为 2，`fallbackRetries` 设为 1，`recoveryMinutes` 设为 30。最后一项设为 0 可关闭延长等待。没有备用渠道时，适配器的常规重试可以先执行。

#### KV 缓存影响

换供应商或模型会开始新的请求前缀；上一档的缓存用不上。

## 已知限制与延后工作

- Goal 在延长等待前保存进度，重试失败的模型请求。取消会终止等待。时限内没有可用渠道时，检查 `network-timeout` 原因后可手动恢复。
- `resumeWait` 默认关闭。开启后，重开原始主会话可从未过期的断线等待恢复，使用历史记录开始新一轮 Goal。存在未决调用、后续输入、主渠道或目标版本变更，或正常停止时，均不会自动恢复。
