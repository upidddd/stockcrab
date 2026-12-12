#!/usr/bin/env python3
"""Pack the Firefox extension into an XPI archive."""
import argparse
from pathlib import Path

from common import DEFAULT_DIST, SOURCE, archive, manifest_at, safe_dir, version


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--dist", type=Path, default=DEFAULT_DIST)
    args = ap.parse_args()
    try:
        dist = safe_dir(args.dist)
        archive(SOURCE, dist / f"stockcrab-{version(manifest_at(SOURCE))}.xpi")
    except (OSError, KeyError, ValueError) as exc:
        ap.error(str(exc))


if __name__ == "__main__":
    main()
