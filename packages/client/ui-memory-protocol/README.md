---
description: "General settings for goal anchoring and recovery after compaction."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-memory-protocol

English | [中文](README.zh.md)

## Summary

The Web profile enables goal anchoring through the Host memory-protocol plugin. Its separate project memory instructions are disabled by default.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Open Settings → General → Goal anchoring. Choose full skill loading, recovery after compaction, frequent reminders or open exploration. The Host reads `$DSH_HOME/skills/goal-anchor/SKILL.md` and uses compact rules if the file is missing or invalid.

## Model Experience

When enabled, `local:goal-anchor` supplies the task rules and `local:goal-check` adds reminders about the active goal and constraints. The timeline can submit corrections to the current session. Disabling anchoring omits both sections. Anchoring does not resume stopped tasks.

#### KV Cache effect

Toggling changes the assembled system prompt, so the next request cannot reuse a prefix that included or omitted this section.

## Known Limitations and Deferred Work

- **Host-level, not per preset.** The namespace lives on the web-app Host so Settings can expose it without an open session. Headless and other profiles that do not compose this row do not get the section or the switch.
- **Replacement text and order stay patch-only.** The Host schema still accepts `text` and `order`; this row does not edit them.
