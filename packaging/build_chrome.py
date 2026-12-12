#!/usr/bin/env python3
"""Generate the Chromium manifest, offscreen page and optional ZIP from the Firefox source."""
import argparse
from html import escape
import json
from pathlib import Path
import re
import shutil

from common import DEFAULT_DIST, MARKER, ROOT, SOURCE, archive, manifest_at, reset_generated_dir, safe_dir, version

PLATFORM = ROOT / "platforms" / "chrome"
GLUE = ("browser-shim.js", "offscreen-shim.js", "service-worker.js", "page-fen.js")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--test-origin", action="append", default=[], help="Extra match pattern for local tests; disables ZIP")
    ap.add_argument("--no-zip", action="store_true")
    ap.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    ap.add_argument("--src", type=Path, default=SOURCE)
    ap.add_argument("--out", type=Path, help="Unpacked output directory inside --dist")
    ap.add_argument("--zip-name", default="stockcrab-chrome")
    args = ap.parse_args()
    try:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", args.zip_name):
            raise ValueError("--zip-name must contain only letters, digits, underscores or hyphens")
        src = args.src.resolve()
        dist = safe_dir(args.dist)
        out = safe_dir(args.out or dist / "chrome", within=dist, sources=(SOURCE, src))
        ff = manifest_at(src)
        release = version(ff)

        offscreen = ["chrome/offscreen-shim.js", *ff["background"]["scripts"]]
        scripts = []
        chess_com = []
        for cs in ff["content_scripts"]:
            patterns = cs["matches"] + args.test_origin
            scripts.append({**cs, "js": ["chrome/browser-shim.js", *cs["js"]], "matches": patterns})
            chess_com.extend(m for m in cs["matches"] if "chess.com" in m)
        scripts.append({"js": ["chrome/page-fen.js"], "matches": list(dict.fromkeys(chess_com + args.test_origin)), "world": "MAIN"})
        manifest = {
            "manifest_version": 3,
            "name": ff["name"],
            "version": ff["version"],
            "description": ff["description"],
            "homepage_url": ff.get("homepage_url"),
            "icons": ff["icons"],
            "minimum_chrome_version": "116",
            "background": {"service_worker": "chrome/service-worker.js"},
            "permissions": sorted(set(ff.get("permissions", []) + ["offscreen"])),
            "content_security_policy": ff["content_security_policy"],
            "content_scripts": scripts,
        }
        if ff.get("web_accessible_resources"):
            manifest["web_accessible_resources"] = [{**r, "matches": r["matches"] + args.test_origin} for r in ff["web_accessible_resources"]]
        manifest = {k: v for k, v in manifest.items() if v is not None}

        # Check the source and platform files before replacing an old generated build.
        glue_paths = {f"chrome/{f}": PLATFORM / f for f in GLUE}
        paths = [*manifest["icons"].values(), *offscreen, *glue_paths, *(p for cs in scripts for p in cs["js"])]
        missing = sorted({p for p in paths if not glue_paths.get(p, src / p).is_file()})
        if missing:
            raise ValueError("missing in the Chrome build: " + ", ".join(missing))
        reset_generated_dir(out, dist=dist, kind="chrome")
        shutil.copytree(src, out, ignore=shutil.ignore_patterns("manifest.json", ".DS_Store", "Thumbs.db", MARKER))
        (out / MARKER).write_text("chrome", encoding="utf-8")
        (out / "chrome").mkdir(exist_ok=True)
        for name, path in glue_paths.items():
            shutil.copyfile(path, out / name)
        tags = "\n".join(f'<script src="../{escape(p, quote=True)}"></script>' for p in offscreen)
        (out / "chrome/offscreen.html").write_text(
            f'<!doctype html>\n<meta charset="utf-8">\n<title>StockCrab engine</title>\n{tags}\n', encoding="utf-8")
        (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        print(f"{out}  (Chrome: chrome://extensions -> Developer mode -> Load unpacked)")
        if not args.no_zip and not args.test_origin:
            archive(out, dist / f"{args.zip_name}-{release}.zip")
    except (OSError, KeyError, ValueError) as exc:
        ap.error(str(exc))


if __name__ == "__main__":
    main()
