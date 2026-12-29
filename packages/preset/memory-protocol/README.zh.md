---
description: "配置和排查本地目标提醒、进展复核和项目记忆指令。"
kind: "package-reference"
---

# @deepseek-ai/dsh-memory-protocol

[English](README.md) | 中文

## 概述

长会话中可以持续核对目标、修正和正在执行的待办。多次得到相同结果时，模型会收到复核提醒。全部待办勾选后，还会提示核对交付物。提醒会占用提示词空间，调度和权限保持原样。

## 目录

- [使用本包](#use-this-package)
- [实现机制](#understand-the-implementation)
- [相关资料](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延后工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

团队在本地分支的 Web 宿主中加入了自研的 `goal-anchor`。[宿主配置](../../bundle/web-app/cordis.patch.yml)单独启用目标提醒，项目记忆指令有独立开关。

```yaml
- id: memory-protocol
  name: '@deepseek-ai/dsh-memory-protocol'
  config:
    enabled: false
    goalAnchor: true
```

在[插件设置](../../../docs/config-catalog.zh.md#deepseek-aidsh-memory-protocol)中将 `goalAnchor` 设为 `false` 可关闭两部分目标提示。明确暂停会使当前任务的进展提醒静默。新目标会清除提醒中的旧任务记录。自动续跑由 DSH 原生 Goal 控制。

-----

<a id="understand-the-implementation"></a>
## 实现机制

<details>
<summary>会话状态和进展复核</summary>

[会话投影](src/anchor.ts)根据会话事件重建第 4 版 `localGoalAnchor`。[进展统计](src/progress.ts)对每个已结束的步骤最多计数一次。工具报错、相同输入得到相同结果和无进展的控制调用都计入提醒。新的结果或待办数量反映出进展时，即使并行调用中有失败也会清零。成功等待不改变计数。

统计模块最多比对最近 16 条摘要，每步最多跟踪 32 次调用。它采样结果的前四个内容块，长文本只取首尾。客户端预览不含这些摘要。[回归测试](tests/progress.spec.ts)覆盖重复操作、等待、待办完成和隐私。

</details>

-----

<a id="further-exploration"></a>
## 相关资料

- [Goal](../../goal/goal/README.zh.md) 控制续跑。
- [会话投影](../../session/session-projection/README.zh.md)根据事件恢复状态。
- [技能加载](../../skill/skill/README.zh.md)提供任务说明。

-----

<a id="model-experience"></a>
## 模型体验

### 项目记忆指令

#### 模型看到的内容

`enabled` 开启时，`local:memory-protocol` 提供配置中的 `text`。文本为空时省略该段。团队 Web 配置关闭了这部分提示。

##### 默认指令

```markdown
This project may keep its progress truth in a `memory/` directory. If the project root contains `memory/README.md`, treat that directory as authoritative for progress before acting: read `memory/README.md`, then `memory/STATE.md` (the scheduling board), then the `memory/tracks/<track>/STATE.md` for whichever track you pick. Before changing source code, state what you will change, why, and the impact, then wait for confirmation. Write conclusions back into `memory/` only: rewrite STATE/BACKLOG/ROADMAP, append to DECISIONS, and tag every claim as [实测] (with a file:line or commit pointer), [结论] (a durable decision), or [待验] (an unverified guess, which must never reach DECISIONS). If the project has no `memory/` directory, ignore this paragraph.
```

#### Token 影响

启用后每次组装提示词会加入一份文本。

#### KV 缓存影响

文本、顺序与开关保持不变时可以复用这部分前缀。

### 目标指令

#### 模型看到的内容

启用 `goalAnchor` 后，启动时优先使用 DSH_HOME/policies/goal-anchor.md，其次使用 DSH_HOME/skills/goal-anchor/SKILL.md 正文，最后回退到简版规则。请使用绝对路径的个人目录。策略限 8000 个字符，会发送给当前模型，请勿写入凭据。

##### 简版指令

```markdown
围绕用户当前交付和明确约束。区分示例、假设与需求。允许充分研究必要依赖，未知关联先验证，取得结论后回归。临时提问保留主线，明确换题时放下旧任务。交付前逐项验收。
```

#### Token 影响

技能正文最多为 8,000 个 JavaScript 字符串代码单元。可选的探索指令增加一句话。

#### KV 缓存影响

切换完整版和简版或更改探索开关会替换这部分提示词。

### 会话提醒

#### 模型看到的内容

存在活动任务时，`local:goal-check` 可以包含目标、限制、最近消息和执行中待办。累计 5、10、15 个计数步骤时，模型会收到相应等级的进展提醒。非空待办全部完成时，下一次组装提示词会追加交付复核。

##### 进展与交付指令

```markdown
进展复核 1。最近多步没有观察到新结果或待办推进。确认当前步骤能带来什么新证据。
进展复核 2。核对当前分支与原目标的关系，指出证据缺口，避免重复同一操作。
进展复核 3。归纳已核实的证据、具体阻碍、剩余可行工作与返回点。仍有可行工作就继续。
交付复核。逐项核对用户最新修正、交付物、证据位置与未决项。待办全部勾选仍须验证最终结果。
```

#### Token 影响

一次提醒最多包含一个进展等级和一条交付复核。每次组装时会替换上一条提醒。

#### KV 缓存影响

目标、节选、提醒等级或待办发生变化时，从变化处开始的前缀可能无法复用。

## 已知限制与延后工作

<a id="known-limitations-and-deferred-work"></a>

收到提醒后应先复查实际证据。

- **采样可能误判进度。** 长结果中间的变化可能被忽略，变化的时间戳也可能掩盖重复操作。
- **交付复核依赖下一次提示词组装。** 最后一项待办更新后直接结束会话时，可能没有机会显示提醒。提醒无法强制验收。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作背景</summary>

无。

</details>
