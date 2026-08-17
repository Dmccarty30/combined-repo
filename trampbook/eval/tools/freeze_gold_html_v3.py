#!/usr/bin/env python3
"""Freeze new gold boards from v3 manifest. Re-fetch boards missing HTML."""
import json
import ssl
import sys
import time
import hashlib
from datetime import datetime, timezone
from pathlib import Path
import urllib.request

REPO = Path(__file__).resolve().parents[2]
MANIFEST = REPO / "eval/gold/manifest.json"
HTML_DIR = REPO / "eval/gold/html"
META_DIR = REPO / "eval/gold/meta"
FREEZE_META = REPO / "eval/gold/html_freeze_meta.json"
UA = "IBEW-TrampGuide-GoldFreeze/1.0"
TIMEOUT = 30


def freeze_one(url: str, local: int) -> dict:
    ctx_s = ssl.create_default_context()
    ctx_i = ssl._create_unverified_context()
    last_err = None
    for ctx, insecure in ((ctx_s, False), (ctx_i, True)):
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml"}
            )
            t0 = time.time()
            with urllib.request.urlopen(req, timeout=TIMEOUT, context=ctx) as resp:
                status = resp.status
                body = resp.read()
                ms = int((time.time() - t0) * 1000)
                return {
                    "ok": status == 200,
                    "status": status,
                    "bytes": len(body),
                    "ms": ms,
                    "ssl_insecure": insecure,
                    "sha256": hashlib.sha256(body).hexdigest(),
                    "body": body,
                    "err": None,
                }
        except Exception as e:
            last_err = f"{type(e).__name__}:{e}"
            continue
    return {"ok": False, "err": last_err, "body": b"", "status": 0, "bytes": 0, "ssl_insecure": False, "ms": 0, "sha256": ""}


def main():
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    HTML_DIR.mkdir(parents=True, exist_ok=True)
    META_DIR.mkdir(parents=True, exist_ok=True)

    existing = {int(p.stem) for p in HTML_DIR.glob("*.html")}
    to_fetch = [b for b in manifest["boards"] if b["localNumber"] not in existing]
    print(f"have {len(existing)} existing; need {len(to_fetch)} fresh fetch", flush=True)

    results = {}
    ok = fail = 0
    for b in to_fetch:
        n = b["localNumber"]
        url = b["jobBoardUrl"]
        print(f"[fetch L{n}] {url[:80]} ...", flush=True)
        r = freeze_one(url, n)
        html_path = HTML_DIR / f"{n}.html"
        meta = {
            "localNumber": n,
            "fetch_url": url,
            "fetched_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
            "ok": r["ok"],
            "status": r["status"],
            "bytes": r["bytes"],
            "ms": r["ms"],
            "sha256": r["sha256"],
            "ssl_insecure": r["ssl_insecure"],
            "error": r["err"],
        }
        if r["ok"]:
            html_path.write_bytes(r["body"])
            ok += 1
            print(f"  OK status={r['status']} B={r['bytes']} ms={r['ms']} ssl={r['ssl_insecure']}", flush=True)
        else:
            fail += 1
            print(f"  FAIL: {r['err']}", flush=True)
        (META_DIR / f"{n}.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
        results[str(n)] = meta
        time.sleep(0.8)

    # Merge into html_freeze_meta.json (additive)
    existing_meta = {}
    if FREEZE_META.exists():
        data = json.loads(FREEZE_META.read_text(encoding="utf-8"))
        existing_meta = data.get("boards", {})
    for k, v in results.items():
        existing_meta[str(k)] = {
            "html_status": "frozen_insecure" if v.get("ssl_insecure") else ("frozen" if v["ok"] else "error"),
            "html_sha256": v["sha256"],
            "html_bytes": v["bytes"],
            "html_http_status": v["status"],
            "ssl_insecure": v["ssl_insecure"],
            "error": v["error"],
            "fetched_at": v["fetched_at"],
            "fetch_url": v["fetch_url"],
            "ok": v["ok"],
        }

    frozen_n = sum(1 for v in existing_meta.values() if v.get("html_status", "").startswith("frozen"))
    meta_payload = {
        "updated_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "boards": existing_meta,
        "summary": {
            "total": len(existing_meta),
            "frozen": frozen_n,
            "frozen_insecure": sum(1 for v in existing_meta.values() if v.get("html_status") == "frozen_insecure"),
            "error": sum(1 for v in existing_meta.values() if v.get("html_status") == "error"),
        },
    }
    FREEZE_META.write_text(json.dumps(meta_payload, indent=2) + "\n", encoding="utf-8")

    print(f"\nDone ok={ok} fail={fail} total_frozen={frozen_n}/{len(existing_meta)}")
    print(f"Wrote {FREEZE_META}")
    return 0 if fail == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
