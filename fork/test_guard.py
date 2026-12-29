"""Offline integration tests. All Git writes go into throwaway repositories."""
from contextlib import redirect_stderr
import io
import hashlib
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile
import guard
import release
import upgrade


class Gate(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(self.temp.name)
        self.enterContext(patch.dict(os.environ, {k: v for k, v in os.environ.items()
                                                  if not k.startswith("GIT_")}, clear=True))
        guard.git("init", "-q")
        guard.git("config", "user.name", "Fixture")
        guard.git("config", "user.email", "test@example.org")
        guard.git("config", "commit.gpgsign", "false")
        guard.git("config", "core.hooksPath", ".git/no-hooks")
        self.file = Path("README.md")
        self.base = self.commit("initial")
        self.enterContext(patch.object(guard, "BASE", self.base))
        self.enterContext(redirect_stderr(io.StringIO()))
        self.scan = guard.Scan()
        self.secret = "sk-" + "x" * 36

    def commit(self, value, message="change"):
        self.file.write_text(value, encoding="utf8")
        guard.git("add", "--", str(self.file))
        guard.git("commit", "-qm", message)
        return guard.git("rev-parse", "HEAD").decode().strip()

    def test_index_not_worktree(self):
        self.file.write_text(self.secret)
        guard.git("add", "README.md")
        self.file.write_text("safe")
        self.scan.changes(guard.diff("--cached"))
        self.assertEqual(self.scan.failures["token"], 1)

    def test_forced_unknown_file(self):
        Path("memory").mkdir()
        Path("memory/note.md").write_text("private")
        guard.git("add", "-f", "memory/note.md")
        self.scan.changes(guard.diff("--cached"))
        self.assertEqual(self.scan.failures["unlisted-file"], 1)

    def test_multiple_refs_and_intermediate_commit(self):
        first = self.commit("safe")
        self.commit(self.secret)
        last = self.commit("clean")
        guard.push(self.scan, [f"x {first} refs/heads/main {self.base}", f"y {last} refs/heads/new {guard.ZERO}"])
        self.assertEqual(self.scan.failures["token"], 1)

    def test_message_and_tags(self):
        tip = self.commit("safe", self.secret)
        guard.push(self.scan, [f"x {tip} refs/heads/main {self.base}"])
        self.assertEqual(self.scan.failures["token"], 1)
        with self.assertRaises(ValueError):
            guard.push(self.scan, [f"x {tip} refs/tags/x {guard.ZERO}"])
        with self.assertRaises(ValueError):
            guard.push(self.scan, [])

    def test_clean_and_delete(self):
        tip = self.commit("safe")
        guard.push(self.scan, [f"x {tip} refs/heads/main {self.base}", f"x {guard.ZERO} refs/heads/old {tip}"])
        self.assertFalse(self.scan.failures)

    def test_local_markers_and_utf16(self):
        self.scan.documents.add(hashlib.sha256(b"confidential document").digest())
        self.scan.content("README.md", b"confidential document\r\n")
        self.scan.markers.add(b"sample-local-value")
        self.scan.content("path", "sample-local-value".encode("utf-16"))
        self.scan.content("path", ("-----BEGIN " + "PRIVATE KEY-----\n" + "Z" * 20).encode())
        self.assertEqual(self.scan.failures, {"local-identifier": 1, "private-key": 1, "profile-document": 1})

    def test_upgrade_isolated_replay_and_conflict(self):
        self.enterContext(patch.object(upgrade, "BASE", self.base))
        self.enterContext(patch.object(upgrade, "HERE", Path.cwd() / "fork"))
        self.enterContext(patch.object(upgrade, "ALLOWED", {"README.md"}))
        self.enterContext(patch.object(upgrade, "PLAN", {"groups": {"integration": ["README.md"]}}))
        other = Path("official.txt")
        other.write_text("from upstream")
        guard.git("add", "official.txt")
        guard.git("commit", "-qm", "new official file")
        compatible = guard.git("rev-parse", "HEAD").decode().strip()
        conflict = self.commit("new official content")
        guard.git("update-ref", "refs/remotes/upstream/test", conflict)
        self.file.write_text("local customization")
        Path("private.md").write_text("profile")
        before = guard.git("write-tree")
        with tempfile.TemporaryDirectory() as dest:
            trial = Path(dest) / "trial"
            upgrade.export(compatible, trial)
            self.assertEqual((trial / self.file).read_text(), "local customization")
            self.assertTrue((trial / other).exists())
            self.assertFalse((trial / "private.md").exists())
            with self.assertRaisesRegex(ValueError, "Conflict"):
                upgrade.export(conflict, Path(dest) / "conflict")
            self.assertFalse((Path(dest) / "conflict").exists())
            with self.assertRaisesRegex(ValueError, "Destination"):
                upgrade.export(compatible, trial)
        self.assertEqual(before, guard.git("write-tree"))

    def test_distribution(self):
        prefix = "runtime/pkgs/1/node_modules/@deepseek-ai/dsh/"
        for bad in ("../file", "C:/file", "private/key", "runtime/nul.txt", "foo/./bar", "a:b"):
            self.assertFalse(guard.safe_path(bad) and release.allowed(bad))
        for bad in ("skills/hidden/SKILL.md", "policies/goal-anchor.md", "keys/user.p12", ".env", "private/a", "copy.zip"):
            self.assertFalse(release.allowed(prefix + bad))
        self.assertTrue(release.allowed(prefix + "lib/index.js"))
        for names in (["manager.exe", "MANAGER.exe"], ["../file"], ["control.ps1"]):
            with zipfile.ZipFile("test.zip", "w") as z:
                for name in names:
                    z.writestr(name, b"safe")
            with self.assertRaises(ValueError):
                release.archive(self.scan, Path("test.zip"))


if __name__ == "__main__":
    unittest.main()
