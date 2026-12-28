---
description: "Host skill inventory with parse diagnostics and lifecycle routes for the Web Settings page."
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-manager

English | [中文](README.zh.md)

## Summary

This host plugin scans skill roots and reports which candidates load or get skipped and why. It can disable, restore, create, import, or move skill bundles into recoverable trash under `$DSH_HOME/skills-manager/trash`. Only an authenticated owner can call the `/_skill-manager` routes.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## Use this package

Mount the row on the host plane (`web-app/cordis.patch.yml`). The Settings page in `@deepseek-ai/dsh-client-ui-skill-manager` reads `GET /_skill-manager/scan`. `POST /delete` moves a bundle into trash; `GET /trash`, `POST /trash-restore`, and `POST /trash-delete` recover or purge it. Mutating routes take a root `source` label, never an arbitrary path.

## Model Experience

None; this package is a host inventory and does not register model-facing tools or prompts.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- **Project roots follow the process working directory** when the Settings page has no workspace binding; pass `?cwd=` or set `projectRoot` to pin them.
