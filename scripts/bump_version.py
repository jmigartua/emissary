#!/usr/bin/env python3
"""Set the app version in every place that carries it, from one command:  python3 scripts/bump_version.py 0.7.0
Writes src-tauri/Cargo.toml, src-tauri/tauri.conf.json, APP_VERSION in src/main.js, and the download links and
footer of website/index.html and docs/index.html. Prints what it changed; changes nothing it cannot find."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def sub(path, pattern, repl, flags=0):
    p = ROOT / path
    if not p.exists():
        print(f"  skip {path} (absent)")
        return
    t = p.read_text(encoding="utf-8")
    t2, n = re.subn(pattern, repl, t, flags=flags)
    if n:
        p.write_text(t2, encoding="utf-8")
    print(f"  {path}: {n} change(s)")


def main():
    v = sys.argv[1]
    assert re.fullmatch(r"\d+\.\d+\.\d+", v), "version as X.Y.Z"
    sub("src-tauri/Cargo.toml", r'(?m)^version = "[^"]+"', f'version = "{v}"', 0)
    p = ROOT / "src-tauri/tauri.conf.json"
    c = json.loads(p.read_text(encoding="utf-8")); c["version"] = v
    p.write_text(json.dumps(c, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"); print("  src-tauri/tauri.conf.json: version set")
    sub("src/main.js", r'const APP_VERSION = "[^"]+"', f'const APP_VERSION = "{v}"')
    for site in ("website/index.html", "docs/index.html"):
        sub(site, r"v\d+\.\d+\.\d+/Emissary_\d+\.\d+\.\d+", f"v{v}/Emissary_{v}")
        sub(site, r"Emissary_\d+\.\d+\.\d+_", f"Emissary_{v}_")
        sub(site, r"Emissary v\d+\.\d+\.\d+", f"Emissary v{v}")
    print(f"bump_version.py: {v}")


if __name__ == "__main__":
    main()
