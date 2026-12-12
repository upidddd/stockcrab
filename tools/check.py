#!/usr/bin/env python3
"""Check extension scripts, declared assets and platform glue before packaging."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
EXT = ROOT / "src/stockcrab"
CHROME = ROOT / "platforms/chrome"
PROBLEMS = []


def need(path, why):
    if not path.is_file() or not path.stat().st_size:
        PROBLEMS.append(f"missing or empty {path.relative_to(ROOT).as_posix()} ({why})")


def check(node, path):
    result = subprocess.run([node, "--check", str(path)], capture_output=True, text=True)
    if result.returncode:
        lines = result.stderr.strip().splitlines()
        problem = next((line for line in lines if "SyntaxError:" in line), lines[0] if lines else "syntax error")
        PROBLEMS.append(f"{path.relative_to(ROOT).as_posix()}: {problem}")


def main():
    manifest = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))
    groups = [manifest["background"]["scripts"], *(cs["js"] for cs in manifest["content_scripts"])]
    scripts = {name for group in groups for name in group}
    for group in groups:
        if len(group) != len(set(group)):
            PROBLEMS.append("a script is listed twice in the same manifest group")
    for name in sorted(scripts | set(manifest["icons"].values()) | {"build.js", "assets/openings.json"}):
        need(EXT / name, "extension resource")
    for r in manifest.get("web_accessible_resources", []):
        for pattern in r["resources"]:
            if not any(file.is_file() for file in EXT.glob(pattern)):
                PROBLEMS.append(f"no files match extension resource: {pattern}")
    for folder in ("background", "content", "data"):
        for path in (EXT / folder).rglob("*.js"):
            name = path.relative_to(EXT).as_posix()
            if name not in scripts:
                PROBLEMS.append(f"{name} is not listed in manifest.json")

    models = (EXT / "background/engine/models.js").read_text(encoding="utf-8")
    entrypoints = [EXT / p for p in set(re.findall(r'file:\s*["\']([^"\']+)["\']', models))]
    if not entrypoints:
        PROBLEMS.append("no engine entrypoints found in models.js")
    for path in entrypoints:
        need(path, "engine worker")
    # Runtime assets used by workers (not loaded by the manifest).
    worker_assets = {
        "stockfish-19-single.js": ("stockfish-19-single.wasm",),
        "stockfish-19-lite-single.js": ("stockfish-19-lite-single.wasm",),
        "stockfish.js": ("stockfish.wasm",),
        "fairy-stockfish.js": ("fairy-stockfish.wasm", "fairy-stockfish.data"),
        "maia-uci.js": ("chess.js", "maia3_simplified.onnx", "ort.wasm.min.js",
                       "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"),
    }
    for path in entrypoints:
        for asset in worker_assets.get(path.name, ()):
            need(path.parent / asset, path.name)
    try:
        json.loads((EXT / "assets/openings.json").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        PROBLEMS.append(f"invalid opening book: {exc}")

    glue = [CHROME / p for p in ("browser-shim.js", "offscreen-shim.js", "service-worker.js", "page-fen.js")]
    for path in glue:
        need(path, "Chromium glue")
    node = shutil.which("node")
    if node:
        for path in sorted({EXT / name for name in scripts} | set(entrypoints + glue)):
            if path.is_file():
                check(node, path)
    else:
        PROBLEMS.append("Node.js is required to check JavaScript")

    if PROBLEMS:
        print("\n".join("PROBLEM: " + p for p in PROBLEMS))
        return 1
    print(f"ok: {manifest['name']} {manifest['version']}: {len(scripts)} manifest scripts, "
          f"{len(glue)} Chromium scripts, {len(entrypoints)} engine entrypoints, all resources present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
