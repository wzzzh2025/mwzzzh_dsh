---
description: "在会话时间轴定位轮次，查看和修正目标。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-session-timeline

[English](README.md) | 中文

## 摘要

时间轴通过宿主的 `turnOutline` 投影列出已开始的轮次。选择一行会加载历史记录至该轮的 `turn/start` 事件，并带着 `turn` 定位请求打开对话。对话视图跳转到该轮，不修改会话历史。

## 目录

- [使用本包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

打开会话，选择**时间轴**页签（`id: timeline`，`order: 15`）。在第一条 `turn/start` 落地前列表是空的。

## 模型体验

选择轮次只会定位聊天记录。确认发送目标修正时，时间轴把修正文本排入当前会话的用户消息队列。取消编辑会保留原目标。

#### KV 缓存影响

浏览记录不会发送模型请求。已发送的目标修正与其他用户消息一样进入后续请求。

## 已知限制与延后工作

- 跳转和目标修正都保留原会话记录。
