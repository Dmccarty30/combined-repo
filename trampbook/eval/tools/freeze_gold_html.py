#!/usr/bin/env python3
"""Fetch + freeze gold board HTML snapshots.

Uses plain HTTP first (requests). Boards that need JS can be re-fetched later
via crawl4ai/Playwright without changing the freeze path contract.

Usage:
  python eval/tools/freeze_gold_html.py
  python eval/tools/freeze_gold_html.py --locals 77,84
  python eval/tools/freeze_gold_html.py --force
"""

from __future__ import annotations

import argparse
import hashlib
import json
import ssl
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
MANIFEST = REPO / "eval" / "gold" / "manifest.json"
HTML_DIR = REPO / "eval" / "gold" / "html"
META_DIR = REPO / "eval" / "gold" / "meta"

UA = "IBEWJobBoardBot/1.0 (+gold-freeze; research; contact: tramp-workbook)"
TIMEOUT = 45
DELAY_S = 1.6


def fetch(url: str, insecure: bool = False) -> tuple[int, dict, bytes, str, bool]:
    """Return status, headers, body, final_url, used_insecure."""
    ctx = ssl._create_unverified_context() if insecure else ssl.create_default_context()
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT, context=ctx) as resp:
            body = resp.read()
            headers = {k.lower(): v for k, v in resp.headers.items()}
            final = resp.geturl()
            return resp.status, headers, body, final, insecure
    except urllib.error.HTTPError as e:
        body = e.read() if e.fp else b""
        headers = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
        return int(e.code), headers, body, url, insecure
    except Exception as e:
        # Auto-retry once with SSL verify disabled on cert errors (expired hall certs)
        msg = str(e).lower()
        if (not insecure) and ("ssl" in msg or "certificate" in msg):
            return fetch(url, insecure=True)
        raise RuntimeError(str(e)) from e


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--locals", default="", help="Comma locals subset")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--delay", type=float, default=DELAY_S)
    ap.add_argument(
        "--insecure",
        action="store_true",
        help="Disable TLS verify for all boards (also auto-retries on cert errors)",
    )
    args = ap.parse_args()

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    boards = manifest["boards"]
    if args.locals.strip():
        want = {int(x) for x in args.locals.split(",") if x.strip()}
        boards = [b for b in boards if b["localNumber"] in want]

    HTML_DIR.mkdir(parents=True, exist_ok=True)
    META_DIR.mkdir(parents=True, exist_ok=True)
    freeze_meta_path = REPO / "eval" / "gold" / "html_freeze_meta.json"
    freeze_meta = {
        "updated_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "boards": {},
    }
    if freeze_meta_path.is_file():
        try:
            freeze_meta = json.loads(freeze_meta_path.read_text(encoding="utf-8"))
            freeze_meta.setdefault("boards", {})
        except Exception:
            pass

    ok = fail = skip = 0
    for i, b in enumerate(boards):
        local = b["localNumber"]
        url = b["jobBoardUrl"]
        html_path = REPO / b["html_path"]
        meta_path = REPO / b["meta_path"]

        if html_path.is_file() and html_path.stat().st_size > 200 and not args.force:
            # keep prior freeze
            print(f"[skip] {local} already frozen ({html_path.stat().st_size} B)")
            skip += 1
            continue

        # WorkingSystems polish
        fetch_url = url
        if "workingsystems.com" in url and "contentonly=" not in url.lower():
            join = "&" if "?" in url else "?"
            fetch_url = url + join + "contentonly=T"

        print(f"[{i+1}/{len(boards)}] L{local} ← {fetch_url[:90]}")
        t0 = time.time()
        meta = {
            "localNumber": local,
            "source_url": url,
            "fetch_url": fetch_url,
            "fetched_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
            "ok": False,
            "status": None,
            "final_url": None,
            "content_type": None,
            "bytes": 0,
            "sha256": None,
            "error": None,
            "elapsed_ms": None,
            "auth_signals": [],
            "ssl_insecure": False,
            "ua": UA,
        }
        try:
            status, headers, body, final, used_insecure = fetch(
                fetch_url, insecure=args.insecure
            )
            elapsed = int((time.time() - t0) * 1000)
            text_probe = body[:8000].decode("utf-8", errors="replace").lower()
            auth_signals = []
            for needle in (
                "login",
                "sign in",
                "member login",
                "password",
                "not authorized",
                "access denied",
                "please log in",
                "username",
            ):
                if needle in text_probe:
                    auth_signals.append(needle)

            meta.update(
                {
                    "ok": 200 <= status < 400 and len(body) > 200,
                    "status": status,
                    "final_url": final,
                    "content_type": headers.get("content-type"),
                    "bytes": len(body),
                    "sha256": hashlib.sha256(body).hexdigest(),
                    "elapsed_ms": elapsed,
                    "auth_signals": auth_signals,
                    "ssl_insecure": used_insecure,
                    "ssl_warning": (
                        "cert_expired_or_invalid_proceeded_with_warning"
                        if used_insecure
                        else None
                    ),
                }
            )
            # Always write body for forensic freeze even on soft fail
            html_path.write_bytes(body)
            flag = "INSECURE" if used_insecure else "OK"
            if meta["ok"]:
                ok += 1
                print(f"  {flag} status={status} bytes={len(body)} ms={elapsed}")
            else:
                fail += 1
                print(f"  WEAK status={status} bytes={len(body)} ms={elapsed}")
        except Exception as e:
            meta["error"] = str(e)
            meta["elapsed_ms"] = int((time.time() - t0) * 1000)
            fail += 1
            print(f"  FAIL {e}")

        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

        # Mutable freeze status lives OUTSIDE criteria-hashed manifest
        freeze_meta["boards"][str(local)] = {
            "html_status": (
                "frozen_insecure"
                if meta.get("ok") and meta.get("ssl_insecure")
                else ("frozen" if meta.get("ok") else ("error" if meta.get("error") else "weak"))
            ),
            "html_sha256": meta.get("sha256"),
            "html_bytes": meta.get("bytes"),
            "html_http_status": meta.get("status"),
            "auth_signals_observed": meta.get("auth_signals") or [],
            "ssl_insecure": meta.get("ssl_insecure", False),
            "ssl_warning": meta.get("ssl_warning"),
            "error": meta.get("error"),
            "fetched_at": meta.get("fetched_at"),
            "fetch_url": meta.get("fetch_url"),
        }

        time.sleep(max(0.0, args.delay))

    freeze_meta["updated_at"] = datetime.now(timezone.utc).astimezone().isoformat(
        timespec="seconds"
    )
    freeze_meta["last_run"] = {"ok": ok, "fail": fail, "skip": skip}
    freeze_meta_path.write_text(json.dumps(freeze_meta, indent=2) + "\n", encoding="utf-8")

    # Selection-only stabilisation of manifest (no runtime sha fields)
    full = json.loads(MANIFEST.read_text(encoding="utf-8"))
    # Drop any previously-written mutable keys from boards
    mutable_keys = {
        "html_status",
        "html_sha256",
        "html_bytes",
        "html_http_status",
        "auth_signals_observed",
    }
    for b in full["boards"]:
        for k in list(b.keys()):
            if k in mutable_keys:
                del b[k]
    full.pop("html_freeze_summary", None)

    frozen_n = sum(
        1
        for v in freeze_meta.get("boards", {}).values()
        if str(v.get("html_status", "")).startswith("frozen")
    )
    full["status"] = "html_frozen" if frozen_n >= 24 else full.get("status", "draft_selection")
    full["html_freeze_meta_path"] = "eval/gold/html_freeze_meta.json"
    full["html_frozen_count_note"] = (
        f"{frozen_n}/{len(full['boards'])} boards frozen — details in html_freeze_meta.json "
        "(excluded from criteria_hash)"
    )
    MANIFEST.write_text(json.dumps(full, indent=2) + "\n", encoding="utf-8")
    print(f"\nDone ok={ok} fail={fail} skip={skip} total_frozen={frozen_n}/28")
    print(f"Wrote {freeze_meta_path}")
    return 0 if fail == 0 or ok > 0 or skip > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
