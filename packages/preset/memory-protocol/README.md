---
description: "Configure and troubleshoot local goal reminders, progress checks and project memory instructions."
kind: "package-reference"
---

# @deepseek-ai/dsh-memory-protocol

English | [中文](README.zh.md)

## Summary

Keep the current objective, corrections and active tasks visible during long sessions. Review repeated tool results and check the deliverables when the final task is marked complete. Reminders consume prompt space and leave scheduling and permissions unchanged.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

This fork adds `goal-anchor` to the Web host. The [host configuration](../../bundle/web-app/cordis.patch.yml) enables reminders independently of the optional project memory instructions.

```yaml
- id: memory-protocol
  name: '@deepseek-ai/dsh-memory-protocol'
  config:
    enabled: false
    goalAnchor: true
```

Set `goalAnchor` to `false` in the [plugin settings](../../../docs/config-catalog.md#deepseek-aidsh-memory-protocol) to hide both goal sections. Explicitly pausing a task suppresses its progress reminders. A new objective clears the previous task history in the reminder. Native Goal controls automatic continuation.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Session state and progress checks</summary>

[The session projection](src/anchor.ts) reconstructs `localGoalAnchor` version 4 from session events. [The progress tracker](src/progress.ts) counts each completed step at most once. Errors, repeated results for the same input and control calls without progress count toward the next reminder. A new result or progress in the task counts resets the counter, even if a parallel call fails. Successful waits leave it unchanged.

The tracker compares up to 16 recent signatures and tracks up to 32 calls per step. It samples the first four result blocks and the ends of long text. The client preview omits these signatures. [Regression tests](tests/progress.spec.ts) cover repeated work, waiting, task completion and privacy.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Goal](../../goal/goal/README.md) controls continuation.
- [Session projection](../../session/session-projection/README.md) derives state from events.
- [Skill loading](../../skill/skill/README.md) exposes task instructions.

-----

<a id="model-experience"></a>
## Model Experience

### Project memory instructions

#### What the model sees

When `enabled` is true, `local:memory-protocol` supplies the configured `text`. Empty text suppresses the section. The team Web profile disables this section.

##### Default instructions

```markdown
This project may keep its progress truth in a `memory/` directory. If the project root contains `memory/README.md`, treat that directory as authoritative for progress before acting: read `memory/README.md`, then `memory/STATE.md` (the scheduling board), then the `memory/tracks/<track>/STATE.md` for whichever track you pick. Before changing source code, state what you will change, why, and the impact, then wait for confirmation. Write conclusions back into `memory/` only: rewrite STATE/BACKLOG/ROADMAP, append to DECISIONS, and tag every claim as [实测] (with a file:line or commit pointer), [结论] (a durable decision), or [待验] (an unverified guess, which must never reach DECISIONS). If the project has no `memory/` directory, ignore this paragraph.
```

#### Token effect

The section adds its text once per prompt when enabled.

#### KV Cache effect

The prefix stays stable until the text, order or switch changes.

### Goal instructions

#### What the model sees

With `goalAnchor` enabled, startup prefers DSH_HOME/policies/goal-anchor.md, then the body of DSH_HOME/skills/goal-anchor/SKILL.md, then the built-in compact rules. Use an absolute profile path. The model receives the selected text (up to 8000 characters). Keep credentials out.

##### Short instructions

```markdown
围绕用户当前交付和明确约束。区分示例、假设与需求。允许充分研究必要依赖，未知关联先验证，取得结论后回归。临时提问保留主线，明确换题时放下旧任务。交付前逐项验收。
```

#### Token effect

The skill body is limited to 8,000 JavaScript string units. The optional exploration instruction adds one sentence.

#### KV Cache effect

Changing between full and short instructions or toggling exploration replaces this part of the prompt.

### Session reminders

#### What the model sees

For an active task, `local:goal-check` can include the objective, restrictions, recent messages and active tasks. At 5, 10 and 15 counted steps the model receives the corresponding progress reminder. A nonempty list with every item completed adds the delivery reminder on the next prompt assembly.

##### Progress and delivery instructions

```markdown
进展复核 1。最近多步没有观察到新结果或待办推进。确认当前步骤能带来什么新证据。
进展复核 2。核对当前分支与原目标的关系，指出证据缺口，避免重复同一操作。
进展复核 3。归纳已核实的证据、具体阻碍、剩余可行工作与返回点。仍有可行工作就继续。
交付复核。逐项核对用户最新修正、交付物、证据位置与未决项。待办全部勾选仍须验证最终结果。
```

#### Token effect

A reminder includes at most one progress level and one delivery check. Each assembly replaces the previous reminder.

#### KV Cache effect

A change in the objective, excerpts, counter level or task list can invalidate prefix reuse from the changed text onward.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Review the underlying evidence before acting on these signals.

- **Sampling can miss progress.** Changes in the middle of a long result may look like repeats. Varying timestamps may hide a loop.
- **Delivery checks require another prompt.** A session that ends immediately after the final task update can finish without a reminder. The check cannot enforce an outcome.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
