#!/usr/bin/env python3
"""Probe catalog boards for listing-density signals (OpenJob, employer, JobPosting).

Writes eval/cache/probe/catalog_signal.json ranked per platform.
Does not rewrite the gold set — selection is a separate step.
"""
from __future__ import annotations

import json
import re
import ssl
import time
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse

REPO = Path(__file__).resolve().parents[2]
CATALOG = REPO / "classified-boards.json"
OUT = REPO / "eval" / "cache" / "probe" / "catalog_signal.json"
UA = "IBEW-TrampGuide-CatalogProbe/1.0"
TIMEOUT = 20
DELAY = 0.8

# Prefer listing-ish URLs; skip national directory / facebook / actionnetwork turbo noise
SKIP_PLATFORMS = {
    "IBEW National",
    "Facebook",
    "ActionNetwork",
    "NepConnect",
}
PRIORITY_URL_RE = re.compile(
    r"jobcalls?|openjobs?|workeropenjobs|jobref|job-call|jobsand|opencall|"
    r"dispatchers-report|/dispatch|employment|jobline",
    re.I,
)


def ensure_contentonly(url: str) -> str:
    if "workingsystems.com" not in url.lower() and "workeropenjobs" not in url.lower():
        return url
    if "contentonly=" in url.lower():
        return url
    p = urlparse(url)
    q = dict(parse_qsl(p.query, keep_blank_values=True))
    q["contentonly"] = "T"
    # Prefer canonical path if only query action
    path = p.path or "/"
    if "workeropenjobs" not in path.lower() and "requestedaction" in {k.lower() for k in q}:
        # leave as-is with contentonly
        pass
    elif "workeropenjobs" not in path.lower() and p.netloc.endswith("workingsystems.com"):
        if path in ("", "/"):
            path = "/workeropenjobs"
    new = p._replace(path=path, query=urlencode(q))
    return urlunparse(new)


def fetch(url: str) -> tuple[int, bytes, str | None, bool]:
    ctx_s = ssl.create_default_context()
    ctx_i = ssl._create_unverified_context()
    last_err = None
    for ctx, insecure in ((ctx_s, False), (ctx_i, True)):
        try:
            req = urllib.request.Request(
                url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml"}
            )
            with urllib.request.urlopen(req, timeout=TIMEOUT, context=ctx) as resp:
                return resp.status, resp.read(), None, insecure
        except Exception as e:
            last_err = f"{type(e).__name__}:{e}"
    return 0, b"", last_err, False


def score_html(html: bytes) -> dict:
    text = html.decode("utf-8", errors="replace")
    low = text.lower()
    openjob = len(re.findall(r"new\s+OpenJob\s*\(", text, re.I))
    jobposting = len(re.findall(r'"@type"\s*:\s*"JobPosting"', text, re.I))
    employer = low.count("employer")
    job_class = low.count("job class")
    positions = low.count("positions")
    login = len(re.findall(r"log\s*in|member login|password", low))
    tables = low.count("<table")
    no_calls = len(re.findall(r"no (?:job )?calls|no open jobs|currently no", low))
    # crude listing score
    score = openjob * 20 + jobposting * 15 + min(employer, 40) + min(job_class, 20) + min(positions, 20)
    if login > 50 and openjob == 0 and employer < 5:
        score -= 30
    return {
        "bytes": len(html),
        "openjob": openjob,
        "jobposting_jsonld": jobposting,
        "employer": employer,
        "job_class": job_class,
        "positions": positions,
        "login": login,
        "tables": tables,
        "no_calls": no_calls,
        "score": score,
        "title": (
            m.group(1).strip()
            if (m := re.search(r"<title>([^<]+)", text, re.I))
            else ""
        ),
    }


def main() -> None:
    boards = json.loads(CATALOG.read_text(encoding="utf-8"))
    # Probe priority: listing-ish URLs first within scrapable platforms
    candidates = []
    for b in boards:
        plat = str(b.get("platform") or "")
        if plat in SKIP_PLATFORMS:
            continue
        url = str(b.get("jobBoardUrl") or "")
        if not url.startswith("http"):
            continue
        access = str(b.get("access") or "")
        if access in ("members_only", "login_required"):
            continue
        priority = 1 if PRIORITY_URL_RE.search(url) else 0
        if "workingsystems" in url.lower() or "workeropenjobs" in url.lower():
            priority = 2
            url = ensure_contentonly(url)
        candidates.append((priority, int(b.get("localNumber") or 0), url, plat, access, b))

    candidates.sort(key=lambda x: (-x[0], x[1]))
    # Cap: all priority>=1, plus hangllers; max ~90 to keep runtime reasonable
    high = [c for c in candidates if c[0] >= 1]
    rest = [c for c in candidates if c[0] == 0][:25]
    to_probe = high + rest
    print(f"probing {len(to_probe)} boards (high={len(high)} rest={len(rest)})", flush=True)

    results = []
    for i, (pri, loc, url, plat, access, _b) in enumerate(to_probe, 1):
        print(f"[{i}/{len(to_probe)}] L{loc} {plat[:16]} ...", flush=True)
        status, body, err, insecure = fetch(url)
        sig = score_html(body) if body else {
            "bytes": 0, "openjob": 0, "jobposting_jsonld": 0, "employer": 0,
            "job_class": 0, "positions": 0, "login": 0, "tables": 0, "no_calls": 0,
            "score": -100, "title": "",
        }
        rec = {
            "localNumber": loc,
            "platform": plat,
            "access": access,
            "url": url,
            "priority": pri,
            "status": status,
            "error": err,
            "ssl_insecure": insecure,
            **sig,
        }
        results.append(rec)
        print(
            f"  score={sig.get('score')} oj={sig.get('openjob')} emp={sig.get('employer')} "
            f"jp={sig.get('jobposting_jsonld')} B={sig.get('bytes')} {sig.get('title','')[:40]!r}",
            flush=True,
        )
        time.sleep(DELAY)

    by_plat: dict[str, list] = defaultdict(list)
    for r in results:
        by_plat[r["platform"]].append(r)
    for p in by_plat:
        by_plat[p].sort(key=lambda x: (-x["score"], -x["openjob"], -x["bytes"]))

    ranked = sorted(results, key=lambda x: (-x["score"], -x["openjob"], -x["bytes"]))
    payload = {
        "probed_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "total_probed": len(results),
        "with_positive_score": sum(1 for r in results if r["score"] > 0),
        "with_openjob": sum(1 for r in results if r["openjob"] > 0),
        "with_jobposting": sum(1 for r in results if r["jobposting_jsonld"] > 0),
        "top_20": ranked[:20],
        "by_platform_top": {p: rows[:8] for p, rows in by_plat.items()},
        "results": results,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print("\n=== TOP 20 ===")
    for r in ranked[:20]:
        print(
            f"L{r['localNumber']:>4} s={r['score']:4} oj={r['openjob']:3} "
            f"emp={r['employer']:3} jp={r['jobposting_jsonld']} {r['platform'][:14]:14} {r['url'][:65]}"
        )
    print(f"\nwrote {OUT}")


if __name__ == "__main__":
    main()
