#!/usr/bin/env python3
"""Build the mobile Firefox add-on and optionally the Chromium Lite extension."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import sys

from common import DEFAULT_DIST, MARKER, ROOT, SOURCE, archive, manifest_at, mobile_engine_files, reset_generated_dir, safe_dir, version


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--chrome", action="store_true")
    ap.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    args = ap.parse_args()
    try:
        dist = safe_dir(args.dist)
        src = SOURCE
        out = dist / "mobile"
        manifest = manifest_at(src)
        release = version(manifest)
        build = (src / "build.js").read_text(encoding="utf-8")
        if 'const BUILD = "desktop";' not in build:
            raise ValueError('build.js does not say const BUILD = "desktop";')

        keep = mobile_engine_files(src)
        # Locate supporting data next to each worker; include model-specific files
        # with the same name and licences/readmes from its directory.
        for f in list(keep):
            worker = Path(f)
            keep.update(
                p.relative_to(src).as_posix()
                for p in (src / worker.parent).iterdir()
                if p.is_file() and (p.name.upper().startswith(("LICENSE", "COPYING", "README"))
                                    or p == (src / worker).with_suffix(".wasm")
                                    or p == (src / worker).with_suffix(".data"))
            )
        keep.add("engine/COPYING.txt")

        def ignore(dirpath, names):
            rel = Path(dirpath).relative_to(src).as_posix()
            skipped = {".DS_Store", "Thumbs.db", MARKER}
            if rel == "engine" or rel.startswith("engine/"):
                for name in names:
                    path = f"{rel}/{name}"
                    if path not in keep and not any(p.startswith(path + "/") for p in keep):
                        skipped.add(name)
            return skipped

        named = set(manifest["background"]["scripts"]) | set(manifest["icons"].values())
        named.update(p for cs in manifest["content_scripts"] for p in cs["js"])
        missing = sorted(p for p in keep | named if not (src / p).is_file())
        if missing:
            raise ValueError("missing in the light build: " + ", ".join(missing))

        reset_generated_dir(out, dist=dist, kind="mobile")
        shutil.copytree(src, out, ignore=ignore)
        (out / MARKER).write_text("mobile", encoding="utf-8")
        (out / "build.js").write_text(build.replace('const BUILD = "desktop";', 'const BUILD = "mobile";'), encoding="utf-8")

        manifest["name"] = "StockCrab Lite"
        manifest["description"] = "The light StockCrab for phones: Stockfish move hints for chess.com and lichess.org."
        settings = manifest["browser_specific_settings"]
        settings["gecko"]["id"] = "stockcrab-lite@local"
        settings["gecko_android"] = {"strict_min_version": "142.0"}
        (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

        archive(out, dist / f"stockcrab-lite-{release}.xpi")
        if args.chrome:
            subprocess.run(
                [sys.executable, "-B", str(ROOT / "packaging/build_chrome.py"), "--src", str(out),
                 "--dist", str(dist), "--out", str(dist / "chrome-lite"), "--zip-name", "stockcrab-lite-chrome"],
                check=True,
            )
    except (OSError, KeyError, ValueError, subprocess.CalledProcessError) as exc:
        ap.error(getattr(exc, "stderr", None) or str(exc))


if __name__ == "__main__":
    main()
