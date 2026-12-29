"""Validate the portable Windows distribution before replacement, signing or extraction."""
import json
import hashlib
import re
import stat
import zipfile
from guard import require, safe_path

ROOT = frozenset("""
control.ps1 portable.json README.txt remap.cjs migrate.cjs update.cjs update.pub tray.ps1 version.json
manager.exe backup.exe 启动便携版.bat 从原版复制数据.bat 检查签名更新.bat 检查运行状态.bat 打开设备管理.bat
启动新版连接.bat 停止新版连接.bat 加密备份.bat 恢复到新目录.bat 启动系统托盘.bat
runtime/layout.json runtime/layout.cjs runtime/node.exe runtime/LICENSE-DSH
""".split())
BUNDLED = {
    "dsh-agent-preset/skills/dsh-doc",
    "dsh-agent-preset/skills/dsh-upgrade-plugin",
    "dsh-experimental-inspector/skills/inspector-trace",
    "dsh-skill-office/assets/office",
    "dsh-sandbox-windows-acl/assets/diagnose-windows-sandbox-acl",
}
PACKAGE = re.compile(r"runtime/pkgs/[0-9]+/node_modules/((?:@[^/]+/)?[^/]+)/(.+)")
LOCAL = re.compile(r"(^|/)(?:\.env(?:\..*)?|\.credentials.*|\.ssh|\.dsh|restored-[^/]+|private|backups?|policies|"
                   r"memory/[^/]+\.md|connector\.json|portable\.json)(/|$)|"
                   r"\.(?:pdb|pass|pfx|jks|key|p12|pem|keystore|sqlite.*|db|zip|7z|tar|tgz|rar|apk|gz|bak)$", re.I)


def allowed(path):
    if path in ROOT:
        return True
    match = PACKAGE.fullmatch(path)
    if not match or LOCAL.search(path):
        return False
    package, tail = match.groups()
    if package + "/" + tail in {
        "@deepseek-ai/dsh-creation-recommendations/skills/personalized-pages.md",
        "@deepseek-ai/dsh-plugin-recommendations/skills/official-plugins.md",
    }:
        return True
    if tail.lower().endswith("skill.md") or (package.startswith("@deepseek-ai/") and
                                             ("/skills/" in "/" + tail.lower() or tail.startswith("assets/office/"))):
        return package.startswith("@deepseek-ai/") and any(
            path.startswith(match.group(0).split("node_modules/")[0] + "node_modules/@deepseek-ai/" + skill + "/")
            for skill in BUNDLED)
    return True


# Four immutable LibreOffice factory templates are ZIP containers themselves.
TEMPLATES = {
    "mytexts.bau": "2e023fe9e38cb8a8d3ecba51cccb4ae0f7294ac0a931fba976e4b465b8aedf81",
    "biblio.odb": "c3dd4e9008be33cdede3abf822e9b748a201704adf95aad92ab894dd98b3fe85",
    "evolocal.odb": "c72f8fd2b0e8f2b90e967a4cc29ae2f6333901a25862d69a81fc47fe44a444df",
    "standard.sop": "4380b66c64a243b4c4769797603f534b512c334772f9cd1c6e82ee870ef1fdf3",
}


def archive(scan, file):
    seen = set()
    dirs = set()
    with zipfile.ZipFile(file) as z:
        require(sum(item.file_size for item in z.infolist()) <= 3 * 1024**3, "Archive too large")
        for item in z.infolist():
            name = item.filename
            key = name.casefold()
            require(item.orig_filename == name and safe_path(name), "Unsafe archive path")
            require(key not in seen and key not in dirs, "Archive name collision")
            parents = key.split("/")[:-1]
            for index in range(1, len(parents) + 1):
                folder = "/".join(parents[:index])
                require(folder not in seen, "Archive prefix collision")
                dirs.add(folder)
            seen.add(key)
            require(stat.S_IFMT(item.external_attr >> 16) in (0, stat.S_IFREG)
                    and not item.flag_bits & 1 and item.file_size <= 256 * 1024**2, "Unsafe entry")
            require(allowed(name), "Unexpected distribution file")
            raw = z.read(item)
            if raw.startswith((b"PK\x03\x04", b"\x1f\x8b", b"7z\xbc\xaf")):
                require("/@deepseek-ai/libreoffice-kit-win32-x64/program/" in name and
                        TEMPLATES.get(name.split("/")[-1]) == hashlib.sha256(raw).hexdigest(), "Nested archive")
            scan.content(name, raw)
        require(ROOT.issubset(z.namelist()), "Incomplete distribution")
        config = json.loads(z.read("portable.json").decode("utf-8-sig"))
        require(set(config) == {"Remote", "Relay", "UpdateFeed", "Home", "Temp", "PKI", "Data", "Port", "Panel"}
                and type(config["Port"]) is int and 1024 <= config["Port"] <= 65535
                and re.fullmatch(r"127\.0\.0\.1:[0-9]{4,5}", config["Panel"]), "Unexpected portable settings")
        require(config.get("Remote") is False and config.get("Relay") == "" and config.get("UpdateFeed") == ""
                and config.get("Home") == "data" and config.get("PKI") == "private/pki"
                and config.get("Data") == "private/state" and config.get("Temp") == "temp", "Non-public defaults")
