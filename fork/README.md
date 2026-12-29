# Public source and personal profiles

English | [中文](README.zh.md)

## Local use

Use a trusted absolute DSH_HOME outside Git, source and release directories. Give each running instance its own writable home. Store skills under skills and optional UTF-8 text under policies. Restart the corresponding instance to reload changes.

| File | Scope |
| --- | --- |
| goal-anchor.md | Full goal guidance, preferred over skills/goal-anchor/SKILL.md |
| completion-review.md | Completion criteria including manual retries |
| blocker-review.md | Blocker criteria |

The limit is 8000 characters. Invalid or missing files fall back to built-in rules, with the legacy skill also tried for goal guidance. The selected text goes to the configured model. Keep secrets, certificates, logs, backups, work notes and MCP configuration separate. Copy an inactive profile into a new location and verify external tool paths and permissions before switching.

## Public export

Run from the repository root with Python 3.11 or later. Review new paths individually in public.json. The exporter overlays listed working files on a pinned official commit using an isolated index and object store. It exports no Git history. Choose a new absolute destination outside the checkout, using drive-qualified paths on Windows.

~~~sh
python fork/upgrade.py /tmp/dsh-source
python fork/upgrade.py /tmp/dsh-patches --patches-only
python -m unittest discover -s fork
python fork/guard.py staged
python fork/guard.py zip /tmp/portable.zip
~~~

With repository Lefthook installed, commits check staged bytes. Pushes check each branch delta, intermediate commits and messages. Direct tag pushes are blocked. List absolute profile directories in .git/private-homes.txt to detect renamed copies of skill and policy files. Update registered paths after moving profiles. Add personal identifiers one per line in .git/private-markers.txt without credentials. CI runs after upload. Review the actual diff and release manually as automated checks cannot identify all private information. Never publish old working directories or branches with private history.

## Upgrades

Fetch upstream with git fetch upstream. Alternatively, add --fetch to download a pinned official commit into temporary storage. Verify the full official commit ID and run python fork/upgrade.py /tmp/dsh-trial --target COMMIT. It checks plugin, goal, integration and distribution patches and stops on conflicts. A successful replay only establishes patch compatibility. Review upstream changes, install dependencies in the separate checkout, run type checks, plugin tests, builds and a smoke test using a disposable home. Verify the package before signing. After validation update the baseline in public.json on a new branch, regenerate and review the delta, then switch profiles separately. Replay does not publish, replace running applications or upgrade user databases.

Set DSH_SOURCE_ROOT to this checkout for the separate portable packaging project. Public packages disable remote access and clear relay and update addresses. Migrate private configuration, keys and backups separately.
