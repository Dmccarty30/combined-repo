#!/usr/bin/env python3
"""Sanitize bulk enrichment results and merge into locals_data.json (empty-only)."""
from __future__ import annotations

import json
import re
import shutil
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

BASE = Path(__file__).resolve().parent
SRC_PATH = BASE.parents[1] / "client" / "public" / "locals_data.json"

ALLOWED = {
    "state",
    "city",
    "address",
    "email",
    "phone",
    "website",
    "bookSignReq",
    "signBook2",
    "dispatchInfo",
    "signResignInfo",
    "resignDates",
    "resignProcedure",
    "referralPolicies",
    "outsideAgreements",
    "jobBoard",
    "jobLine",
}

NOISE_PAT = re.compile(
    r"(calls for |jw for |regular call|dayshift|overtime is double|"
    r"book \d+ please call and bid|people requested|start date\s*:|"
    r"all job calls are filled|union meeting 1st|resume, please update|"
    r"standing calls\s*dispatch hours)",
    re.I,
)


def load_results(path: Path) -> list:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data
    return data.get("results", [])


def is_empty(val) -> bool:
    return val is None or (isinstance(val, str) and not str(val).strip())


def domain(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def origin(url: str) -> str:
    try:
        parsed = urlparse(url)
        if not parsed.scheme or not parsed.netloc:
            return url
        return f"{parsed.scheme}://{parsed.netloc}"
    except Exception:
        return url


def looks_noisy(text: str) -> bool:
    if not text:
        return True
    t = text.strip()
    if len(t) < 12:
        return True
    if t.count("*") >= 4:
        return True
    if NOISE_PAT.search(t):
        return True
    if t[0].islower() and not t.startswith("http"):
        return True
    if re.match(r"^[eE]ardy |^eady |^RD\*|^calls that", t):
        return True
    if re.search(r"classification\s*:|people requested", t, re.I):
        return True
    return False


def website_ok(ln: int, url: str) -> bool:
    if not url or not url.startswith("http"):
        return False
    d = domain(url)
    if not d:
        return False
    bad_hosts = {
        "facebook.com",
        "linkedin.com",
        "yelp.com",
        "reddit.com",
        "wikipedia.org",
        "zoominfo.com",
        "unionfacts.com",
        "causeiq.com",
        "salary.com",
        "indeed.com",
        "mapquest.com",
        "youtube.com",
        "google.com",
        "ibew.org",
        "dragup.org",
        "linemancentral.com",
        "trampherebro.com",
        "visualvisitor.com",
        "unionlocator.com",
        "electricaltrainingalliance.org",
    }
    if any(b in d for b in bad_hosts):
        return False
    nums = [int(x) for x in re.findall(r"\d+", d)]
    if nums and ln not in nums:
        if "district" in d or "neca" in d or "jatc" in d or "eta" in d:
            return False
        if any(n != ln and n > 9 for n in nums):
            return False
    return True


def clean_url_field(ln: int, key: str, url: str) -> str:
    url = (url or "").strip()
    if not url:
        return ""
    if url.startswith("www."):
        url = "https://" + url
    url = url.rstrip(".,);]'\"")
    if key == "website":
        if not website_ok(ln, url):
            return ""
        path = urlparse(url).path.lower()
        if any(
            p in path
            for p in (
                "/contact",
                "/join",
                "/feature",
                "/available",
                "/login",
                "/membership",
            )
        ):
            url = origin(url)
        return url
    if key in ("jobBoard", "signResignInfo", "referralPolicies", "outsideAgreements"):
        if url.startswith("http"):
            d = domain(url)
            nums = [int(x) for x in re.findall(r"\d+", d)]
            if (
                nums
                and ln not in nums
                and any(n != ln and n > 20 for n in nums)
                and "ibew" in d
                and str(ln) not in url
            ):
                return ""
            return url
        if looks_noisy(url) and key != "outsideAgreements":
            return ""
        return url[:800]
    return url


def clean_text(key: str, text: str) -> str:
    t = re.sub(r"\s+", " ", (text or "").strip())
    if key in ("bookSignReq", "signBook2", "resignProcedure", "signResignInfo"):
        if looks_noisy(t) and not t.startswith("http"):
            return ""
        return t[:700]
    if key == "resignDates":
        if looks_noisy(t) and not re.search(r"\d", t):
            return ""
        return t[:200]
    if key == "dispatchInfo":
        if looks_noisy(t) and not re.search(r"@|\d{3}", t):
            return ""
        return t[:300]
    if key == "jobLine":
        m = re.search(
            r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?",
            t,
            re.I,
        )
        if m:
            return m.group(0)
        return t[:80] if re.search(r"\d{3}", t) else ""
    return t


def sanitize_row(row: dict, priority: int) -> dict:
    ln = int(row["localNumber"])
    updates = {}
    for key, val in (row.get("updates") or {}).items():
        if key not in ALLOWED or val is None:
            continue
        val = str(val).strip()
        if not val:
            continue
        if key in (
            "website",
            "jobBoard",
            "signResignInfo",
            "referralPolicies",
            "outsideAgreements",
        ) or val.startswith("http"):
            cleaned = clean_url_field(ln, key, val)
        else:
            cleaned = clean_text(key, val)
            if key in ("bookSignReq", "signBook2", "resignProcedure") and not cleaned:
                continue
        if cleaned:
            updates[key] = cleaned
    return {
        "localNumber": ln,
        "updates": updates,
        "confidence": row.get("confidence"),
        "sources": row.get("sources") or [],
        "notes": row.get("notes") or "",
        "priority": priority,
    }


def fill_rates(data: list[dict], fields: list[str]) -> dict[str, int]:
    return {
        field: sum(1 for item in data if str(item.get(field) or "").strip())
        for field in fields
    }


def main() -> None:
    disk_before = json.loads(SRC_PATH.read_text(encoding="utf-8"))
    before_copy = json.loads(json.dumps(disk_before))
    by = {int(item["localNumber"]): item for item in disk_before}

    rows = []
    parent_path = BASE / "parent_results.json"
    agent1_path = BASE / "agent1_results.json"
    agent2_path = BASE / "agent2_results.json"
    if parent_path.exists():
        rows.extend(sanitize_row(r, 100) for r in load_results(parent_path))
    if agent1_path.exists():
        rows.extend(sanitize_row(r, 50) for r in load_results(agent1_path))
    if agent2_path.exists():
        rows.extend(sanitize_row(r, 50) for r in load_results(agent2_path))
    rows.sort(key=lambda r: -r["priority"])

    filled = 0
    skipped_nonempty = 0
    field_counts: Counter[str] = Counter()
    locals_touched: set[int] = set()
    audit: list[dict] = []
    empty_after_san = 0

    for row in rows:
        ln = row["localNumber"]
        if ln not in by:
            continue
        if not row["updates"]:
            empty_after_san += 1
            continue
        target = by[ln]
        applied = {}
        for key, val in row["updates"].items():
            if not is_empty(target.get(key)):
                skipped_nonempty += 1
                continue
            target[key] = val
            applied[key] = val
            filled += 1
            field_counts[key] += 1
            locals_touched.add(ln)
        if applied:
            audit.append(
                {
                    "localNumber": ln,
                    "applied": applied,
                    "confidence": row["confidence"],
                    "sources": row["sources"][:5],
                    "notes": row["notes"],
                }
            )

    # Quality fix: known city typo
    if str(by.get(852, {}).get("city", "")).upper() == "CORNITH":
        by[852]["city"] = "CORINTH"
        audit.append(
            {
                "localNumber": 852,
                "applied": {"city": "CORINTH"},
                "confidence": "high",
                "sources": ["typo-fix"],
                "notes": "CORNITH->CORINTH",
            }
        )
        locals_touched.add(852)

    fields_list = [
        "address",
        "email",
        "phone",
        "website",
        "bookSignReq",
        "signBook2",
        "dispatchInfo",
        "signResignInfo",
        "resignDates",
        "resignProcedure",
        "referralPolicies",
        "outsideAgreements",
        "jobBoard",
        "jobLine",
    ]
    before_rates = fill_rates(before_copy, fields_list)
    after_rates = fill_rates(disk_before, fields_list)

    summary = {
        "filled_fields": filled,
        "skipped_nonempty": skipped_nonempty,
        "empty_after_sanitize_rows": empty_after_san,
        "locals_touched_count": len(locals_touched),
        "locals_touched": sorted(locals_touched),
        "field_counts": dict(field_counts),
        "fill_rates_before": before_rates,
        "fill_rates_after": after_rates,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    print(json.dumps(summary, indent=2))
    print("\nFill rates before -> after:")
    for field in fields_list:
        b_val = before_rates[field]
        a_val = after_rates[field]
        if a_val != b_val:
            print(f"  {field:20s} {b_val:3d} -> {a_val:3d}  (+{a_val - b_val})")
        else:
            print(f"  {field:20s} {b_val:3d} (unchanged)")

    audit_path = BASE / "merge_audit.json"
    audit_path.write_text(
        json.dumps({"summary": summary, "changes": audit}, indent=2),
        encoding="utf-8",
    )

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup = BASE / f"locals_data.backup.{stamp}.json"
    shutil.copy2(SRC_PATH, backup)
    SRC_PATH.write_text(
        json.dumps(disk_before, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(f"\nbackup -> {backup}")
    print(f"wrote  -> {SRC_PATH}")
    print(f"audit  -> {audit_path}")
    print(f"change events: {len(audit)}")


if __name__ == "__main__":
    main()
