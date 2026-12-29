"""Create a reviewed patch series or replay it on a locally fetched official commit."""
import argparse
import hashlib
import json
import os
import re
from contextlib import contextmanager
from pathlib import Path
import subprocess
import sys
import tempfile
from guard import ALLOWED, BASE, HERE, PLAN, Scan, diff, git, require, safe_path


def checked_paths():
    rows = [name for group in PLAN["groups"].values() for name in group]
    require(len(rows) == len(ALLOWED), "Repeated public path")
    for path in rows:
        require(safe_path(path), "Unsafe source path")
        file = Path(path)
        require(file.is_file() and file.resolve() == Path.cwd() / file, "Missing or indirect public file")
    return rows


@contextmanager
def scratch_environment():
    original = os.environ.copy()
    try:
        yield
    finally:
        for key in ("GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"):
            if key in original:
                os.environ[key] = original[key]
            else:
                os.environ.pop(key, None)


def export(target, output, patches_only=False, fetch=False):
    require(Path.cwd() == HERE.parent, "Run at the repository root")
    require(not output.exists() and not output.is_symlink(), "Destination must be new")
    require(output.is_absolute() and not output.resolve().is_relative_to(Path.cwd()), "Choose a directory outside the repository")
    require(re.fullmatch("[0-9a-f]{40}", target), "Pin a full official commit ID")
    require(git("cat-file", "-t", BASE).strip() == b"commit", "Fetch the pinned upstream commit first")
    rows = checked_paths()
    output.parent.mkdir(parents=True, exist_ok=True)
    # No writes to the user's index, refs, working tree or object database.
    with scratch_environment(), tempfile.TemporaryDirectory(dir=output.parent, prefix=".dsh-stage-") as stage:
        tmp = Path(stage)
        obj = tmp / "objects"
        obj.mkdir()
        old_objects = git("rev-parse", "--path-format=absolute", "--git-path", "objects").decode().strip()
        if fetch:
            upstream = tmp / "upstream.git"
            git("init", "--bare", str(upstream))
            git("--git-dir=" + str(upstream), "fetch", "--no-tags", "--depth=1",
                "https://github.com/deepseek-ai/deepseek-harness.git", target)
            old_objects += os.pathsep + str(upstream / "objects")
        elif target != BASE:
            require(git("for-each-ref", "--contains=" + target, "--format=%(refname)", "refs/remotes/upstream/"),
                    "Target must be an upstream commit. Use --fetch to retrieve a pinned version")
        os.environ.update(GIT_INDEX_FILE=str(tmp / "index"), GIT_OBJECT_DIRECTORY=str(obj),
                          GIT_ALTERNATE_OBJECT_DIRECTORIES=old_objects)
        commit = git("rev-parse", "--verify", "--end-of-options", target + "^{commit}").decode().strip()
        require(commit == target, "Expected a commit, not a tag object")
        roots = set(git("ls-tree", "--name-only", commit).decode().splitlines())
        require(not roots.intersection({"private", "profiles", "skills", "policies", "memory", "data"}),
                "Unexpected personal tree in target")
        series = tmp / "patches"
        series.mkdir()
        git("read-tree", BASE)
        git("--literal-pathspecs", "add", "--pathspec-from-file=-", "--pathspec-file-nul",
            data=b"\0".join(path.encode() for path in rows))
        scan = Scan()
        scan.changes(diff("--cached", BASE))
        scan.finish()
        manifest = {"base": BASE, "target": commit, "patches": {}}
        patches = []
        for number, (group, paths) in enumerate(PLAN["groups"].items(), 1):
            require(group in ("plugins", "goal", "integration", "distribution"), "Unknown patch group")
            patch = git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--cached",
                        "--binary", "--full-index", BASE, "--", *paths)
            if not patch:
                continue
            name = f"{number:02}-{group}.patch"
            (series / name).write_bytes(patch)
            manifest["patches"][name] = hashlib.sha256(patch).hexdigest()
            patches.append((name, patch))
        (series / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf8")
        git("read-tree", commit)
        for name, patch in patches:
            try:
                git("apply", "--cached", "--whitespace=nowarn", "-", data=patch)
            except subprocess.CalledProcessError as error:
                # Emit reviewed filenames only, never raw patch hunks.
                hits = [path for path in rows if path.encode() in error.stderr]
                raise ValueError("Conflict in " + name + " " + ", ".join(hits)) from None
        scan = Scan()
        scan.changes(diff("--cached", commit))
        scan.finish()
        if not patches_only:
            dest = tmp / "source"
            dest.mkdir()
            git("-c", "core.symlinks=false", "checkout-index", "--all", "--prefix=" + dest.as_posix() + "/")
            dest.rename(output)
        else:
            series.rename(output)
        print("Ready", commit, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--target", default=BASE, help="Full official commit ID")
    parser.add_argument("--patches-only", action="store_true")
    parser.add_argument("--fetch", action="store_true", help="Fetch the pinned official target into a temporary repository")
    args = parser.parse_args()
    try:
        export(args.target, args.output, args.patches_only, args.fetch)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit("Export stopped: " + (str(error) if type(error) is ValueError else type(error).__name__))
