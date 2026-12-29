---
description: "目标锚定和压缩后恢复的通用设置。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-memory-protocol

[English](README.md) | 中文

## 摘要

通用设置中的目标锚定开关由宿主的 `memory-protocol` 插件提供。Web 组合默认开启目标锚定，原有的项目记忆协议保持关闭。

## 目录

- [使用本包](#use-this-package)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

打开设置 → 通用 → 目标锚定。可以选择加载完整技能、压缩后恢复目标、加强提醒和开放探索。完整技能位于 `$DSH_HOME/skills/goal-anchor/SKILL.md`。文件缺失或无效时使用内置简版规则。

## 模型体验

启用时，`local:goal-anchor` 提供任务规则，`local:goal-check` 按需提醒当前目标和约束。时间轴可向当前会话发送目标修正。关闭目标锚定会停止注入这两段内容。该功能不会自动续跑已停止的任务。

#### KV 缓存影响

开关会改组装后的系统提示词，下一次请求不能复用包含或省略该段落的前缀。

## 已知限制与延后工作

- **在宿主层，不是按预设。** 命名空间挂在 web-app 宿主上，这样没开会话也能在设置里看到开关。没组合这一行的 headless 和其他 profile 既没有段落也没有开关。
- **替换正文和顺序仍只能改补丁。** 宿主 schema 仍接受 `text` 和 `order`；这一行不改它们。
