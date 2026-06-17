#!/usr/bin/env python3
"""Print a single value from config.toml.

Usage: python3 scripts/toml-get.py <section> <key>
Example: python3 scripts/toml-get.py postgres user

Used by the Makefile to feed the postgres container's bootstrap credentials —
the one boundary that cannot read TOML (the official postgres image needs
POSTGRES_USER / POSTGRES_PASSWORD as environment variables).
"""

import sys
import tomllib
from pathlib import Path

CONFIG = Path(__file__).resolve().parent.parent / "config.toml"


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: toml-get.py <section> <key>", file=sys.stderr)
        return 2

    section, key = sys.argv[1], sys.argv[2]
    with CONFIG.open("rb") as fh:
        data = tomllib.load(fh)

    try:
        value = data[section][key]
    except KeyError:
        print(f"error: [{section}].{key} not found in {CONFIG}", file=sys.stderr)
        return 1

    print(value)
    return 0


if __name__ == "__main__":
    sys.exit(main())
