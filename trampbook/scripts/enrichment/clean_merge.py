#!/usr/bin/env python3
"""Rebuild locals_data.json from pre-merge backup + high-trust curated fills.

Only applies:
  1) Hand-verified curated fields for shell locals
  2) Clean absolute URLs from bulk results (strict domain checks)
  3) Clean phone/email dispatch/jobLine when parseable
"""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

BASE = Path(__file__).resolve().parent
SRC = BASE.parents[1] / "client" / "public" / "locals_data.json"

PLACEHOLDER = {"", "ADD LOCAL INFO", "N/A", "NONE", "TBD"}
PHONE_RE = re.compile(
    r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}(?:\s*(?:ext\.?|x|#)\s*\d+)?",
    re.I,
)
EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
ASSET_RE = re.compile(r"\.(png|jpg|jpeg|gif|svg|webp)(\?|$)", re.I)

BAD_HOST_FRAGMENTS = {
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
    "aflcio.org",
    "ibewyes.org",
    "electricaltrainingalliance.org",
    "unionlocator.com",
    "visualvisitor.com",
}

PLATFORMS = (
    "workingsystems",
    "unionworx",
    "formstack",
    "unionactive",
    "jotform",
    "docs.google",
)

CURATED = {
    683: {
        "state": "OHIO",
        "city": "COLUMBUS",
        "address": "939 Goodale Blvd\nSuite 100\nColumbus, OH 43212",
        "email": "hiringhall@ibew683.org",
        "phone": "(614) 294-4786",
        "website": "https://www.ibew683.org",
        "bookSignReq": (
            "Email basic info / travel letters to hiringhall@ibew683.org. "
            "Member portal (username=last name, password=card number) to pay dues and re-sign books."
        ),
        "dispatchInfo": "hiringhall@ibew683.org / (614) 294-4786",
        "signResignInfo": "https://www.ibew683.org — member login required to re-sign books",
        "jobBoard": "https://www.ibew683.org/available_calls",
        "jobLine": "(614) 294-4786",
    },
    917: {
        "state": "MISSISSIPPI",
        "city": "MERIDIAN",
        "address": "1620 Hwy 39 N\nMeridian, MS 39301\nPO Box 308\nMarion, MS 39342",
        "email": "office@ibew917.com",
        "phone": "(601) 483-0486",
        "website": "https://www.ibew917.net",
        "bookSignReq": (
            "Contact dispatcher / member login. Non-members who wish to bid: contact dispatcher "
            "at (601) 483-0486. Book 2 calls listed on Available Jobs — call and bid on jobline."
        ),
        "dispatchInfo": "(601) 483-0486 — David Henley, Business Manager",
        "jobBoard": "https://www.ibew917.net/AvailableJobs",
        "jobLine": "(601) 483-0486 ext. 2",
    },
    738: {
        "website": "https://ibewlocal738.org",
        "dispatchInfo": "(903) 753-7646",
        "bookSignReq": "UTILITY / OUTSIDE — contact hall for referral ((903) 753-7646).",
    },
    676: {
        "website": "https://ibewlocal676.com",
        "dispatchInfo": "(850) 477-8767",
    },
    852: {
        "city": "CORINTH",
        "dispatchInfo": "(662) 286-2897",
        "bookSignReq": "CONTACT HALL — (662) 286-2897. Limited public web procedure.",
    },
    1525: {
        "dispatchInfo": "(402) 334-1880 / ibew1525@aol.com",
        "bookSignReq": "CONTACT HALL — phone/email. No public website found.",
    },
    2286: {
        "dispatchInfo": "(409) 840-4806",
        "bookSignReq": "CONTACT HALL — utility/outside local. Public website not found.",
    },
    1925: {
        "bookSignReq": "CONTACT HALL — (731) 587-3457 / ibew1925@frontiernet.net.",
    },
    1516: {
        "bookSignReq": (
            "UNION WORX APP / contact hall (870) 932-2114 / ibew1516@outlook.com. "
            "No dedicated public website found."
        ),
    },
    # Verified bulk hits
    146: {
        "signResignInfo": "https://ibew146.com/re-sign/",
        "jobBoard": "https://ibew146.com/job-calls/job-call/",
    },
}


def is_empty(val) -> bool:
    if val is None:
        return True
    s = str(val).strip()
    return not s or s.upper() in PLACEHOLDER


def domain_of(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def origin_of(url: str) -> str:
    p = urlparse(url)
    return f"{p.scheme}://{p.netloc}"


def website_ok(ln: int, url: str) -> bool:
    if not url.startswith("http"):
        return False
    if "privacy" in url.lower():
        return False
    if ASSET_RE.search(url):
        return False
    d = domain_of(url)
    if not d or any(b in d for b in BAD_HOST_FRAGMENTS):
        return False
    nums = [int(x) for x in re.findall(r"\d+", d)]
    if nums and ln not in nums:
        if str(ln) in url:
            return True
        if "district" in d:
            return False
        if any(n != ln and n > 9 for n in nums):
            return False
    return True


def clean_url(ln: int, key: str, raw: str, current_website: str = "") -> str:
    url = (raw or "").strip().rstrip(".,);'\"\\")
    if not url.startswith("http"):
        return ""
    if "privacy" in url.lower():
        return ""
    if ASSET_RE.search(url):
        return ""

    d = domain_of(url)
    nums = [int(x) for x in re.findall(r"\d+", d)]
    platform = any(p in d for p in PLATFORMS)

    # Wrong local number on secondary IBEW domains
    if nums and ln not in nums and any(n != ln and n > 20 for n in nums):
        if str(ln) not in url and not platform:
            return ""

    if key == "website":
        if not website_ok(ln, url):
            return ""
        path = urlparse(url).path.lower()
        if any(x in path for x in ("/contact", "/join", "/feature", "/membership", "/login", "/available")):
            url = origin_of(url)
        return url

    # jobBoard / resign / referral / outside
    if platform or website_ok(ln, url) or str(ln) in url:
        return url
    # same domain as known website
    if current_website:
        web = current_website if current_website.startswith("http") else "https://" + current_website
        if domain_of(web) and domain_of(web) == d:
            return url
    # path keywords on non-mismatched hosts
    if any(k in url.lower() for k in ("job", "resign", "referral", "dispatch", "book", "out-of-work", "outofwork", "open")):
        if not (nums and ln not in nums and any(n != ln and n > 20 for n in nums) and not platform):
            if not any(b in d for b in BAD_HOST_FRAGMENTS):
                return url
    return ""


def rates(data: list[dict], fields: list[str]) -> dict[str, int]:
    return {f: sum(1 for x in data if not is_empty(x.get(f))) for f in fields}


def main() -> None:
    backups = sorted(BASE.glob("locals_data.backup.*.json"))
    if not backups:
        raise SystemExit("No pre-merge backup found")
    backup = backups[-1]
    print("baseline:", backup)

    data = json.loads(backup.read_text(encoding="utf-8"))
    before = json.loads(backup.read_text(encoding="utf-8"))
    by = {int(x["localNumber"]): x for x in data}
    applied: dict[str, int] = {}

    def set_field(ln: int, key: str, val: str, force: bool = False) -> None:
        target = by[ln]
        cur = target.get(key)
        if force or is_empty(cur) or str(cur).strip().upper() in PLACEHOLDER:
            target[key] = val
            applied[key] = applied.get(key, 0) + 1

    # curated
    for ln, upd in CURATED.items():
        for key, val in upd.items():
            force = key in ("state", "city") and str(by[ln].get(key, "")).strip().upper() in PLACEHOLDER | {
                "CORNITH"
            }
            if key == "city" and str(by[ln].get("city", "")).upper() == "CORNITH":
                force = True
            set_field(ln, key, val, force=force)

    # bulk clean URLs/phones only
    bulk: list[dict] = []
    for name in ("agent1_results.json", "agent2_results.json"):
        p = BASE / name
        if p.exists():
            payload = json.loads(p.read_text(encoding="utf-8"))
            bulk.extend(payload if isinstance(payload, list) else payload.get("results", []))

    url_fields = ("website", "jobBoard", "signResignInfo", "referralPolicies", "outsideAgreements")
    for row in bulk:
        ln = int(row["localNumber"])
        if ln not in by:
            continue
        target = by[ln]
        upd = row.get("updates") or {}
        web_now = str(target.get("website") or "")
        for key in url_fields:
            if not is_empty(target.get(key)):
                continue
            cleaned = clean_url(ln, key, str(upd.get(key) or ""), current_website=web_now)
            if cleaned:
                target[key] = cleaned
                applied[key] = applied.get(key, 0) + 1
                if key == "website":
                    web_now = cleaned
        if is_empty(target.get("jobLine")) and upd.get("jobLine"):
            m = PHONE_RE.search(str(upd["jobLine"]))
            if m:
                target["jobLine"] = m.group(0)
                applied["jobLine"] = applied.get("jobLine", 0) + 1
        if is_empty(target.get("dispatchInfo")) and upd.get("dispatchInfo"):
            raw = str(upd["dispatchInfo"])
            emails = [
                e
                for e in EMAIL_RE.findall(raw)
                if str(ln) in e
                or any(
                    tok in e.lower()
                    for tok in ("dispatch", "refer", "hiring", "hall", "resign", "office", "info", "admin")
                )
            ]
            phones = PHONE_RE.findall(raw)
            parts = []
            if emails:
                parts.append(emails[0])
            if phones:
                parts.append(phones[0])
            if parts:
                target["dispatchInfo"] = " / ".join(parts)
                applied["dispatchInfo"] = applied.get("dispatchInfo", 0) + 1

    fields = [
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
    br = rates(before, fields)
    ar = rates(data, fields)
    print("Fill rates baseline -> cleaned:")
    for f in fields:
        if ar[f] != br[f]:
            print(f"  {f:20s} {br[f]:3d} -> {ar[f]:3d} (+{ar[f]-br[f]})")
        else:
            print(f"  {f:20s} {br[f]:3d}")
    print("applied field increments:", applied)

    SRC.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    summary = {
        "baseline": str(backup),
        "applied": applied,
        "before": br,
        "after": ar,
        "timestamp": datetime.utcnow().isoformat() + "Z",
    }
    (BASE / "clean_merge_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("wrote", SRC)

    # spot check
    for ln in (683, 917, 676, 738, 852, 146, 9, 80, 2286, 1525, 164, 222):
        x = by[ln]
        print(f"\nLU{ln} {x.get('city')}, {x.get('state')}")
        for k in fields:
            v = str(x.get(k) or "").strip()
            if v:
                print(f"  {k}: {v[:120]}")

if __name__ == "__main__":
    main()
