---
description: "On 503/timeout, retry the next provider/model in a configured queue."
kind: "package-reference"
---

# @deepseek-ai/dsh-failover-queue

English | [中文](README.zh.md)

## Summary

The host retries `RATE_LIMIT`, `SERVER`, `TIMEOUT` and `TRANSPORT` errors. It can wait for an active Goal to recover on the original route even with provider switching off.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Open **Settings → General → Model failover**. Switching is off by default. Adding `backup/model` authorizes a global route once switching is on. A rule such as `primary/model -> backup/model` replaces global rules for that source. The destination receives the request and conversation context.

## Model Experience

Matching model IDs have priority. Agents share route cooldowns in one host. A working fallback can stay preferred within the same Goal revision. The Web host sets `primaryRetries` to 2, `fallbackRetries` to 1 and `recoveryMinutes` to 30. Set the latter to 0 to disable extended waits. When no backup is authorized, normal adapter retries can run first.

#### KV Cache effect

Switching provider or model starts a new request prefix; the previous route's cache does not apply.

## Known Limitations and Deferred Work

- A running Goal records the wait and retries the failed request. Cancellation ends the wait. When no route can recover within the window, inspect `network-timeout` and resume manually.
- `resumeWait` is off by default. Reopening the original root session can rearm an unexpired interrupted wait on its original primary. Pending tools, later input, a changed route or revision, and ordinary stops prevent automatic resumption. A new Goal round uses the recorded history.
