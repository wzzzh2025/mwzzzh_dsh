"""Public boundary. Run from a checkout with Python 3.11+. Diagnostics never print matched text."""
import argparse
import hashlib
from collections import Counter
from pathlib import Path, PureWindowsPath
import json
import re
import subprocess
import sys
import zipfile

HERE = Path(__file__).resolve().parent
PLAN = json.loads((HERE / "public.json").read_text("utf8"))
BASE = PLAN["base"]
ALLOWED = frozenset(path for group in PLAN["groups"].values() for path in group)
ZERO = "0" * 40
LEGACY = "687f282e8625c6b8d11ff58211a90524be2e4317"
PRIVATE = re.compile(r"(^|/)(?:memory|policies|private|backups?|\.ssh|\.dsh|restored-[^/]+)(/|$)|"
                     r"^(?:data|skills|profiles|sessions|out)/|(^|/)(?:skill\.md|\.env(?:\..*)?|\.credentials.*|"
                     r"cordis\.local\.yml|portable\.json)$|\.(?:jks|key|p12|pfx|pass|keystore|pem|sqlite.*|db|zip|apk|7z|tar|tgz)$", re.I)
PATTERNS = {
    "private-key": rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\r\n]+[a-z0-9+/=]{10}",
    "token": rb"(?<![a-z0-9_-])(?:(?:gh[pousr]_|github_pat_|sk-(?:proj-)?)[A-Za-z0-9_-]{24,}|AKIA[A-Z0-9]{16}\b)|[?&]token=[A-Za-z0-9_-]{30,}",
    "credential": rb"""(?:api[_-]?key|access[_-]?token|password|client[_-]?secret)["']?\s*[:=]\s*["'][a-z0-9_./+=-]{16,}["']""",
    "local-notes": b"LOCAL-ONLY" + rb" SECTION:",
    "user-path": rb"""(?<![a-z])[a-z]:[\\/]+(?:users[\\/]+(?!public\b|example\b|user\b|default\b|x\b|\.\.\.)[^\\/\s"']+[\\/]+|[^\\/\s"']+[\\/]+tools[\\/]+)""",
    "private-skill": rb"\bmwzzzh-(?:mobile|android|ida|garlic|hook|trace|reverse|dex|unicorn|vmp|xdec)\b",
    "relay": rb"(?<![0-9.])(?!(?:127\.0\.0\.1|0\.0\.0\.0):)(?:[0-9]{1,3}\.){3}[0-9]{1,3}:2444[34]\b",
}
HINTS = {
    "token": (b"gh", b"sk-", b"akia", b"token="),
    "credential": (b"apikey", b"api_key", b"api-key", b"access", b"password", b"client"),
    "user-path": (b"users", b"tools"),
    "local-notes": (b"local-only",),
    "relay": (b":2444",),
    "private-key": (b"private key",),
    "private-skill": (b"mwzzzh-",),
}
# Exact placeholder matches in shipped dependency documentation and string constants.
EXAMPLES = {
    "2eb6c6020c2290c8d9020b570bd9d6ef7577109b2d51c2510b61674ca782ee18",
    "3c7fe9c11bfb9c424167938cc3fc93b319774f3bdf1e75dd3327fd53aad2b8f0",
    "67f3239c3dfa3adaf3994cd1367dae7e4b623ad558f822eb265ad4e26f10e54e",
    "3c3e3e40c87d9f61933597162d3ca68613499f68fd9233bfa6f323fcdfc9d779",
    "74813f0e2b4e127651a6c1cc07a484afad28479227a76a07ff4305789c10520e",
    "a87fa29d6b476cca067b884d27bcf209d4ffb855989f101940dcc6a2f8ecd5f5",
    "b3c41ffb96dacd0addab66387a070e7fc8982b5fdbab183a51a6bc93f5f1d6b7",
}
RULES = [(label, re.compile(pattern.lower())) for label, pattern in PATTERNS.items()]


def git(*args, data=None, env=None):
    return subprocess.run(["git", "--no-replace-objects", *args], input=data, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True, env=env).stdout


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def safe_path(path):
    parts = path.split("/")
    return bool(path) and not re.search(r'[\\:\x00-\x1f<>|"?*]', path) and all(
        item not in ("", ".", "..") and item.rstrip(" .") == item
        and item.lower() != ".git" and not PureWindowsPath(item).is_reserved() for item in parts)


class Scan:
    def __init__(self):
        self.failures = Counter()
        self.checked = 0
        self.markers = set()
        self.documents = set()
        homes = HERE.parent / ".git" / "private-homes.txt"
        if homes.exists():
            for line in homes.read_text("utf8").splitlines():
                if not line.strip():
                    continue
                root = Path(line.strip())
                require(root.is_absolute() and root.is_dir(), "Missing registered profile")
                for candidate in [*root.glob("skills/*/SKILL.md"), *root.glob("policies/*.md")]:
                    if candidate.is_symlink() or not candidate.is_file() or candidate.stat().st_size > 4_000_000:
                        continue
                    if candidate.parent.name.startswith("mwzzzh-"):
                        self.markers.add(candidate.parent.name.lower().encode())
                    body = candidate.read_bytes().replace(b"\r\n", b"\n").strip()
                    if len(body) >= 20:
                        self.documents.add(hashlib.sha256(body).digest())
        # A local list of private identifiers never travels with a checkout.
        marker_file = HERE.parent / ".git" / "private-markers.txt"
        if marker_file.exists():
            self.markers.update(s.strip().lower().encode() for s in marker_file.read_text("utf8").splitlines() if s.strip())

    def fail(self, reason, path):
        self.failures[reason] += 1
        if sum(self.failures.values()) <= 15:
            label = path if path in ALLOWED else "[redacted]"
            print(f"Blocked {reason} in {label}", file=sys.stderr)

    def content(self, path, raw):
        self.checked += 1
        if raw.startswith((b'\xff\xfe', b'\xfe\xff')):
            raw = raw.decode('utf-16').encode()
        elif b'\x00' in raw and len(raw) < 4_000_000:
            raw = raw.replace(b'\0', b'')
        if self.documents and len(raw) <= 4_000_000:
            if hashlib.sha256(raw.replace(b"\r\n", b"\n").strip()).digest() in self.documents:
                self.fail("profile-document", path)
        lower = raw.lower()
        for label, pattern in RULES:
            if any(word in lower for word in HINTS[label]) and any(
                    hashlib.sha256(match[0]).hexdigest() not in EXAMPLES for match in pattern.finditer(lower)):
                self.fail(label, path)
        if self.markers:
            if any(marker in lower for marker in self.markers):
                self.fail("local-identifier", path)

    def finish(self):
        print("Checked", self.checked, "objects. Findings", dict(self.failures))
        require(not self.failures, "Public boundary failed")

    def changes(self, rows):
        requests = {}
        for mode, oid, path in rows:
            if mode == "000000":
                continue
            if path not in ALLOWED or not safe_path(path) or PRIVATE.search(path):
                self.fail("unlisted-file", path)
                continue
            if mode not in ("100644", "100755"):
                self.fail("indirect-file", path)
                continue
            requests[oid] = path
        self.blobs(requests)

    def blobs(self, requests):
        if not requests:
            return
        with subprocess.Popen(["git", "--no-replace-objects", "cat-file", "--batch"],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
            try:
                for oid, path in requests.items():
                    proc.stdin.write(oid.encode() + b"\n")
                    proc.stdin.flush()
                    obj, kind, size = proc.stdout.readline().split()
                    require(obj.decode() == oid and kind in (b'blob', b'commit'), "Unknown Git object")
                    require(int(size) <= 256 * 1024**2, "Oversize Git object")
                    data = proc.stdout.read(int(size))
                    require(proc.stdout.read(1) == b"\n", "Incomplete Git object")
                    self.content(path, data)
            finally:
                proc.stdin.close()
        require(proc.returncode == 0, "Git object lookup failed")


def diff(*args):
    raw = git("diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--raw", "--no-abbrev", "-z", *args, "--")
    fields = iter(raw.split(b"\0")[:-1])
    for header in fields:
        _, mode, _, oid, status = header.decode().split()
        path = next(fields).decode()
        require(status in ("A", "D", "M", "T"), "Unexpected Git change")
        yield mode, oid, path


def check_commits(scan, tip, exclusions, baseline=None):
    baseline = baseline or BASE
    require(re.fullmatch("[a-f0-9]{40}", tip) and git("cat-file", "-t", tip).strip() == b"commit", "Only branch commits supported")
    # Validate the entire delivered delta, even when the destination already exists.
    scan.changes(diff(baseline, tip))
    revisions = git("rev-list", tip, "--not", baseline, *exclusions).decode().splitlines()
    require(len(revisions) <= 1000, "Review the new upstream baseline first")
    for rev in revisions:
        parent = git("rev-parse", "--verify", rev + "^1").decode().strip()
        scan.changes(diff(parent, rev))
        scan.blobs({rev: "commit"})


def push(scan, lines, baseline=None):
    require(lines, "Missing pre-push ref input")
    for line in lines:
        _, tip, dest, old = line.split()
        require(re.fullmatch("[a-f0-9]{40}", old), "Invalid destination")
        if tip == ZERO:
            continue
        require(dest.startswith("refs/heads/"), "Only reviewed branches may be published")
        scan.content("branch", dest.encode())
        check_commits(scan, tip, [] if old == ZERO else [old], baseline)


def audit(scan, refs):
    # Inspect historical blobs and metadata, including files removed from today's tree.
    objects = git("rev-list", "--objects", *refs).splitlines()
    ids = {}
    private_paths = set()
    for row in objects:
        oid, _, path = row.partition(b" ")
        name = path.decode("utf8", errors="replace")
        if name.startswith(("memory/", "private/", "policies/", "skills/")):
            private_paths.add(name)
        ids[oid.decode()] = name
    print("Historical local paths", len(private_paths), flush=True)
    types = git("cat-file", "--batch-check=%(objectname) %(objecttype)", data=("\n".join(ids) + "\n").encode())
    todo = {}
    for row in types.decode().splitlines():
        oid, kind = row.split()
        require(kind in ("blob", "commit", "tree", "tag"), "Incomplete history")
        if kind in ("blob", "commit"):
            todo[oid] = ids[oid]
    scan.blobs(todo)


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("command", choices=["staged", "push", "ci", "audit", "zip"])
    cli.add_argument("args", nargs="*")
    cli.add_argument("--legacy", action="store_true", help="Check the earlier official baseline on a legacy checkout")
    args = cli.parse_args()
    scan = Scan()
    if args.command == "staged":
        scan.changes(diff("--cached"))
    elif args.command == "push":
        push(scan, sys.stdin.read().splitlines(), LEGACY if args.legacy else BASE)
    elif args.command == "ci":
        check_commits(scan, git("rev-parse", "HEAD").decode().strip(), args.args)
    elif args.command == "audit":
        require(args.args, "Specify refs")
        audit(scan, args.args)
    else:
        from release import archive
        archive(scan, Path(args.args[0]))
    scan.finish()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, zipfile.BadZipFile, IndexError) as error:
        sys.exit("Guard failed: " + (str(error) if type(error) is ValueError else type(error).__name__))
