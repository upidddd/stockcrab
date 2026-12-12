"""Shared paths, output guards, archive creation and engine discovery."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "stockcrab"
DEFAULT_DIST = ROOT / "dist"
MARKER = ".stockcrab-build"


def manifest_at(source):
    return json.loads((source / "manifest.json").read_text(encoding="utf-8"))


def version(manifest):
    release = manifest["version"]
    if not re.fullmatch(r"\d+(?:\.\d+){1,3}", release):
        raise ValueError("invalid version in source manifest")
    return release


def safe_dir(path, *, within=None, sources=(SOURCE,)):
    raw = Path(path).absolute()
    target = raw.resolve()
    # Refuse symlinks and junctions, including an aliased parent.
    if raw != target:
        raise ValueError(f"output must be a direct path, not an alias: {raw}")
    if within is not None and not target.is_relative_to(within):
        raise ValueError(f"output must be inside --dist: {target}")
    for source in sources:
        source = Path(source).resolve()
        if target.is_relative_to(source) or source.is_relative_to(target):
            raise ValueError(f"output overlaps source: {target}")
    return target


def reset_generated_dir(path, *, dist, kind):
    # Refuse unrecognized existing directories, including other builds.
    path = safe_dir(path, within=dist)
    if path == dist:
        raise ValueError("build directory cannot be --dist itself")
    if path.exists():
        # Replacements are permitted only in this checkout or in the system scratch tree.
        scratch = Path(tempfile.gettempdir()).resolve()
        if not any(path != base and path.is_relative_to(base) for base in (ROOT, scratch)):
            raise ValueError(f"refusing to replace an output outside the checkout or system temp: {path}")
        marker = path / MARKER
        if not path.is_dir():
            raise ValueError(f"build output is not a directory: {path}")
        if not marker.is_symlink() and marker.is_file() and marker.read_text(encoding="utf-8") == kind:
            pass
        elif legacy_build(path, kind):
            pass
        else:
            raise ValueError(f"refusing to remove unrecognized output: {path}")
        shutil.rmtree(path)
    return path


def legacy_build(path, kind):
    # Previous StockCrab releases did not create a build marker.
    # Only recognize our fixed output directory names and packaging fingerprints.
    try:
        manifest = manifest_at(path)
        if kind == "chrome":
            return (path.name in {"chrome", "chrome-lite"}
                    and manifest["name"] in {"StockCrab", "StockCrab Lite"}
                    and manifest["background"]["service_worker"] == "chrome/service-worker.js"
                    and (path / "chrome/offscreen.html").is_file())
        return (kind == "mobile" and path.name == "mobile"
                and manifest["browser_specific_settings"]["gecko"]["id"] == "stockcrab-lite@local"
                and 'const BUILD = "mobile";' in (path / "build.js").read_text(encoding="utf-8"))
    except (OSError, ValueError, KeyError, TypeError):
        return False


def archive(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_symlink() or target.resolve() != target:
        raise ValueError(f"refusing to overwrite aliased archive: {target}")
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for path in sorted(source.rglob("*")):
            if path.is_file() and path.name not in {".DS_Store", "Thumbs.db", MARKER}:
                z.write(path, path.relative_to(source).as_posix())
    print(f"{target}  {target.stat().st_size / 1e6:.1f} MB")


def mobile_engine_files(source):
    # Read the registry as JavaScript so formatting and property order do not matter.
    node = shutil.which("node")
    if not node:
        raise ValueError("Node.js is required to discover the mobile engine registry")
    script = """
const fs = require("node:fs"), vm = require("node:vm");
const ctx = vm.createContext({ BUILD: "mobile" });
const source = fs.readFileSync(process.argv[1], "utf8");
const files = vm.runInContext(source + "\\nObject.values(MODELS).map(model => model.file);", ctx);
process.stdout.write(JSON.stringify(files));
"""
    result = subprocess.run([node, "-e", script, str(source / "background/engine/models.js")],
                            capture_output=True, encoding="utf-8", check=True)
    engines = set(json.loads(result.stdout))
    if not engines:
        raise ValueError("the mobile engine registry is empty")
    for entry in engines:
        if not re.fullmatch(r"engine/(?:[A-Za-z0-9_.-]+/)*[A-Za-z0-9_.-]+\.js", entry) or ".." in Path(entry).parts:
            raise ValueError(f"invalid engine file: {entry}")
        if not (source / entry).is_file():
            raise ValueError(f"mobile engine is missing: {entry}")
    return engines
