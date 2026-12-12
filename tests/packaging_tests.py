"""Smoke-test all built packages and guard against accidental output deletion."""
import argparse
from html.parser import HTMLParser
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src" / "stockcrab"
MANIFEST = json.loads((SOURCE / "manifest.json").read_text(encoding="utf-8"))
DIST = ROOT / "dist"


class Scripts(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.paths.append(dict(attrs).get("src"))


class PackagingTests(unittest.TestCase):
    def test_manifests_assets_and_load_order_for_all_four_packages(self):
        version = MANIFEST["version"]
        engine_files = {
            "engine/stockfish-19-lite-single.wasm",
            "engine/stockfish-19-lite-single.js",
            "engine/stockfish-19-asm.js",
            "engine/stockcrab/stockcrab.js",
        }
        for chrome in (False, True):
            for mobile in (False, True):
                basename = "stockcrab" + ("-lite" if mobile else "") + ("-chrome" if chrome else "")
                suffix = "zip" if chrome else "xpi"
                with self.subTest(package=basename), ZipFile(DIST / f"{basename}-{version}.{suffix}") as archive:
                    self.assertIsNone(archive.testzip())
                    names = set(archive.namelist())
                    manifest = json.loads(archive.read("manifest.json"))
                    self.assertEqual(manifest["version"], version)
                    self.assertEqual(manifest["name"], "StockCrab Lite" if mobile else "StockCrab")
                    self.assertNotIn(".stockcrab-build", names)
                    self.assertTrue(engine_files <= names)
                    self.assertEqual("engine/stockfish-19-single.wasm" in names, not mobile)
                    self.assertEqual("engine/maia/maia3_simplified.onnx" in names, not mobile)
                    self.assertIn(b'const BUILD = "mobile";' if mobile else b'const BUILD = "desktop";',
                                  archive.read("build.js"))
                    self.assertTrue(set(manifest["icons"].values()) <= names)
                    self.assertTrue(all(p in names for cs in manifest["content_scripts"] for p in cs["js"]))
                    if chrome:
                        self.assertNotIn("browser_specific_settings", manifest)
                        self.assertIn("offscreen", manifest["permissions"])
                        self.assertIn(manifest["background"]["service_worker"], names)
                        parser = Scripts()
                        parser.feed(archive.read("chrome/offscreen.html").decode("utf-8"))
                        self.assertEqual(parser.paths, ["../chrome/offscreen-shim.js"] +
                                         [f"../{p}" for p in MANIFEST["background"]["scripts"]])
                        self.assertTrue(all(p[3:] in names for p in parser.paths))
                        self.assertEqual(manifest["content_scripts"][-1]["world"], "MAIN")
                        self.assertEqual(manifest["content_scripts"][0]["js"],
                                         ["chrome/browser-shim.js"] + MANIFEST["content_scripts"][0]["js"])
                    else:
                        self.assertEqual(manifest["background"]["scripts"], MANIFEST["background"]["scripts"])
                        self.assertTrue(set(manifest["background"]["scripts"]) <= names)
                        self.assertEqual(manifest["browser_specific_settings"]["gecko"]["id"],
                                         "stockcrab-lite@local" if mobile else MANIFEST["browser_specific_settings"]["gecko"]["id"])

    def test_chrome_refuses_unrecognized_existing_output(self):
        with tempfile.TemporaryDirectory() as directory:
            dist = Path(directory).resolve()
            out = dist / "chrome"
            out.mkdir()
            sentinel = out / "preserve.txt"
            sentinel.write_text("preserve", encoding="utf-8")
            result = subprocess.run(
                [sys.executable, "-B", str(ROOT / "packaging/build_chrome.py"), "--dist", str(dist), "--no-zip"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("refusing to remove unrecognized output", result.stderr)
            self.assertEqual(sentinel.read_text(encoding="utf-8"), "preserve")

    def test_chrome_refuses_source_as_output(self):
        with tempfile.TemporaryDirectory() as directory:
            dist = Path(directory).resolve()
            fixture = dist / "example"
            fixture.mkdir()
            (fixture / "manifest.json").write_text("{}", encoding="utf-8")
            result = subprocess.run(
                [sys.executable, "-B", str(ROOT / "packaging/build_chrome.py"), "--dist", str(dist),
                 "--src", str(fixture), "--out", str(fixture), "--no-zip"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("output overlaps source", result.stderr)
            self.assertTrue((fixture / "manifest.json").is_file())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, default=DIST)
    args, test_args = parser.parse_known_args()
    DIST = args.dist.resolve()
    unittest.main(argv=[sys.argv[0], *test_args])
