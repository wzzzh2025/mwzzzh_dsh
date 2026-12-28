# DeepSeek Harness

English | [中文](README.zh.md)

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://deepseek-harness.github.io/deepseek-harness/](https://deepseek-harness.github.io/deepseek-harness/)

<a id="mwzzzh-fork"></a>
## mwzzzh fork

This checkout of [mwzzzh_dsh](https://github.com/wzzzh2025/mwzzzh_dsh) is based on DeepSeek Harness `0.4.0-rc.1`. The Web profile loads 11 local packages. When merging upstream changes, review the Agent retry route, Chat turn navigation, and the Git status buffer used by the client build. Fork progress lives in `memory/`.

```sh
git clone https://github.com/wzzzh2025/mwzzzh_dsh.git
```

Keep `upstream` pointed at `deepseek-ai/deepseek-harness`. This fork does not ship xfdsh `plugin-updater`; that plugin would replace this tree from the network.

<a id="local-plugins"></a>
### Local plugins

| Capability | UI | Behavior |
|---|---|---|
| [Skill manager](packages/preset/skill-manager/README.md) | Settings → Skills | Inventory, parse diagnostics, create/import, recoverable trash under `$DSH_HOME/skills-manager/trash` |
| [Composer context chip](packages/client/ui-composer-context/README.md) | Input bar | Pins the current model's `contextWindow` (64K–1M); not a per-session override |
| [Goal anchoring](packages/client/ui-memory-protocol/README.md) | Settings → General | Track objectives, constraints and corrections across compaction |
| [Session timeline](packages/client/ui-session-timeline/README.md) | Session tab | Jump to a turn and submit a correction while preserving prior history |
| [Context dashboard](packages/client/ui-context-dashboard/README.md) | Session tab / `/context` | Occupancy, request composition, cumulative usage; not the length chip |
| [Failover queue](packages/preset/failover-queue/README.md) | Settings → General | Off by default; 503 / timeout / rate-limit switches to the next model |
| [Git sidebar](packages/preset/git-sidebar/README.md) | Right sidebar | `status` / `diff` / `commit` as an extra tab; does not steal Files or Terminal |

## Developer preview

DeepSeek Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI at `http://127.0.0.1:3080` by default and opens it in the default browser for a local launch. An SSH launch only prints the host URL because the SSH client or editor owns the local forwarded address. Pass `--no-open` to run the server without opening a browser. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

`pnpm run build` prepares the repository artifacts. `pnpm dsh web` uses those built artifacts without rebuilding.

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/4MrtZUhpxg">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## Citation

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
