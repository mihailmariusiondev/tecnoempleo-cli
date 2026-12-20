#!/usr/bin/env python3
"""Regenerate the README command block from native help."""
import argparse
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
START = "<!-- command-inventory:start -->"
END = "<!-- command-inventory:end -->"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if the README is stale")
    args = parser.parse_args()
    help_text = subprocess.check_output(
        [sys.executable, str(ROOT / "tecnoempleo"), "--help"], cwd=ROOT, text=True
    ).rstrip()
    readme = ROOT / "README.md"
    current = readme.read_text()
    block = f"{START}\n```text\n{help_text}\n```\n{END}"
    updated, count = re.subn(re.escape(START) + r".*?" + re.escape(END),
                             lambda _: block, current, flags=re.S)
    if count != 1:
        parser.exit(1, "README must contain one command inventory block\n")
    if updated != current:
        if args.check:
            parser.exit(1, "README command inventory is stale. Run scripts/command-inventory.py.\n")
        readme.write_text(updated)


if __name__ == "__main__":
    main()
