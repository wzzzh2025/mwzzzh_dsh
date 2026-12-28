---
description: "Navigate turns and review or correct the current objective."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-session-timeline

English | [中文](README.zh.md)

## Summary

The timeline lists started turns from the Host `turnOutline` projection. Selecting a row loads history through its `turn/start` sequence and opens Chat with a `turn` focus request. Chat navigates to that turn without changing session history.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Open a session and select the **Timeline** tab (`id: timeline`, `order: 15`). The list is empty until the first `turn/start` lands.

## Model Experience

Selecting a turn navigates the transcript. Sending a correction queues it as a user message in the current session. Cancelling the edit leaves the objective unchanged.

#### KV Cache effect

Navigation sends no model request. A submitted correction enters subsequent requests like any other user message.

## Known Limitations and Deferred Work

- Both navigation and corrections preserve prior session history.
