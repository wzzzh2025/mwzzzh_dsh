---
description: "模型故障转移队列的通用设置行。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-failover-queue

[English](README.md) | 中文

## 摘要

通用设置中的模型故障转移选项配置宿主 `failover-queue` 的路由、重试次数和 Goal 断线恢复。

## 目录

- [使用本包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

进入**设置 → 通用 → 模型故障转移**。可选择已有模型，或每行填写 `primary/model -> backup/model`。单独一条 `backup/model` 适用于未设置分组的主渠道。只为可信渠道开启切换，备用渠道会收到会话上下文。

## 模型体验

可限制只切换到相同模型 ID、在当前目标内沿用可用的备用渠道、设置重试次数与冷却时间。Goal 断线恢复时限独立于切换开关。重开会话时自动续跑需另行开启。

#### KV 缓存影响

故障转移会在下一档路由上开始新的请求前缀。

## 已知限制与延后工作

- **挂在宿主，不按 preset。** 命名空间在 web-app 宿主上，这样设置页不用开会话也能看到。
