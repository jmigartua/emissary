#!/usr/bin/env python3
"""One JSON file with the same shape the Rust loader returns, for the browser mode of the frontend (the website demo
and the headless tests): python3 scripts/make_web_bundle.py <dataset data/ folder> <out.json> [--with-quotes <file>]
The private passages are added only with --with-quotes, for local tests; the website bundle never carries them."""
import json
import sys
from pathlib import Path


def objs(d, key):
    out = []
    for p in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            v = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        if key in v:
            out.append(v)
    return out


def opt(p):
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None


def main():
    data, out = Path(sys.argv[1]), Path(sys.argv[2])
    dp = opt(data / "datapackage.json")
    b = {"path": "web bundle", "bundled": True, "version": (dp or {}).get("version", "1.0.0"),
         "papers": objs(data / "papers", "id"), "instruments": objs(data / "instruments", "instrument_key"),
         "graph": opt(data / "graph.json"), "graph_v1": opt(data / "graph_v1.json"), "families": opt(data / "vocab" / "families.json"),
         "codebook": opt(data / "vocab" / "codebook.json"), "repairs": opt(data / "repairs.json"), "places": opt(data / "places.json"),
         "datapackage": dp, "quotes": None, "warnings": []}
    if "--with-quotes" in sys.argv:
        b["quotes"] = opt(Path(sys.argv[sys.argv.index("--with-quotes") + 1]))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(b, ensure_ascii=False), encoding="utf-8")
    print(f"make_web_bundle.py: {len(b['papers'])} records, {len(b['instruments'])} instruments, version {b['version']} -> {out}")


if __name__ == "__main__":
    main()
