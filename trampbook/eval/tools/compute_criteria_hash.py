#!/usr/bin/env python3
"""Compute frozen criteria_hash for the IBEW scraper bake-off.

Hash inputs (stable order, master plan §1.6):
  1. eval/rubric.md
  2. eval/gold/manifest.json
  3. scripts/enrichment/EXTRACTION_SCHEMA.md
  4. shared/jobListingSchema.ts

Usage (from repo root):
  python eval/tools/compute_criteria_hash.py
  python eval/tools/compute_criteria_hash.py --check   # verify existing hash matches
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

HASH_FILES = [
    Path("eval/rubric.md"),
    Path("eval/gold/manifest.json"),
    Path("scripts/enrichment/EXTRACTION_SCHEMA.md"),
    Path("shared/jobListingSchema.ts"),
]

OUT_HASH = Path("eval/criteria_hash.txt")
OUT_META = Path("eval/criteria_hash_meta.json")


def file_blob(rel: Path) -> bytes:
    abs_path = REPO_ROOT / rel
    if not abs_path.is_file():
        raise FileNotFoundError(f"Missing hash input: {rel}")
    data = abs_path.read_bytes()
    # Normalize newlines to LF so Windows CRLF does not thrash the freeze token
    data = data.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    header = f"FILE:{rel.as_posix()}\nLEN:{len(data)}\n".encode("utf-8")
    return header + data + b"\n"


def compute() -> tuple[str, dict]:
    h = hashlib.sha256()
    parts = []
    for rel in HASH_FILES:
        blob = file_blob(rel)
        h.update(blob)
        parts.append(
            {
                "path": rel.as_posix(),
                "bytes": len(blob),
                "sha256_alone": hashlib.sha256(
                    (REPO_ROOT / rel)
                    .read_bytes()
                    .replace(b"\r\n", b"\n")
                    .replace(b"\r", b"\n")
                ).hexdigest(),
            }
        )
    digest = h.hexdigest()
    token = f"sha256:{digest}"
    meta = {
        "criteria_hash": token,
        "algorithm": "sha256",
        "newline_normalization": "LF",
        "computed_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "files": parts,
        "repo_root": str(REPO_ROOT),
    }
    return token, meta


def write(token: str, meta: dict) -> None:
    (REPO_ROOT / OUT_HASH).write_text(token + "\n", encoding="utf-8")
    (REPO_ROOT / OUT_META).write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--check",
        action="store_true",
        help="Exit 0 only if eval/criteria_hash.txt matches recomputed hash",
    )
    ap.add_argument(
        "--json",
        action="store_true",
        help="Print meta JSON to stdout",
    )
    args = ap.parse_args()

    try:
        token, meta = compute()
    except FileNotFoundError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2

    if args.check:
        path = REPO_ROOT / OUT_HASH
        if not path.is_file():
            print("ERROR: criteria_hash.txt missing", file=sys.stderr)
            return 1
        existing = path.read_text(encoding="utf-8").strip()
        if existing != token:
            print(f"MISMATCH\n  file: {existing}\n  now:  {token}", file=sys.stderr)
            return 1
        print(f"OK {token}")
        return 0

    write(token, meta)
    print(token)
    if args.json:
        print(json.dumps(meta, indent=2))
    print(f"Wrote {OUT_HASH.as_posix()} and {OUT_META.as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
