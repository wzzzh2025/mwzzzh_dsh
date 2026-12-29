---
description: "General Settings row for the model failover queue."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-failover-queue

English | [中文](README.zh.md)

## Summary

The General Settings row configures model routes, retry limits and active Goal recovery in the host `failover-queue` namespace.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Open **Settings → General → Model failover**. Select configured models or enter `primary/model -> backup/model` per line. A standalone `backup/model` applies to sources without their own group. Enable switching only for providers you trust with the conversation.

## Model Experience

You can restrict destinations to matching model IDs, retain a working fallback for the Goal and set retry counts and cooldown. The Goal recovery timer runs independently of switching. Automatic recovery when reopening the session is opt-in.

#### KV Cache effect

A failover starts a new request prefix on the next route.

## Known Limitations and Deferred Work

- **Host-level, not per preset.** The namespace lives on the web-app Host so Settings can expose it without an open session.
