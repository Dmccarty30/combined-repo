#!/usr/bin/env python3
"""
Bulk enrich IBEW locals via Tavily search/extract + optional Crawl4AI.

Usage (git-bash):
  export PATH="/c/Users/david/AppData/Roaming/uv/tools/tavily-cli/Scripts:/c/Users/david/.local/bin:$PATH"
  unset PYTHONPATH
  set -a; source /c/Users/david/AppData/Local/hermes/profiles/tank-top-tony/.env; set +a
  python scripts/enrichment/bulk_enrich.py --worklist scripts/enrichment/agent1_worklist.json --out scripts/enrichment/agent1_results.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = Path(__file__).parent / "bulk_raw"
RAW_DIR.mkdir(parents=True, exist_ok=True)

PRIORITY_KEYS = [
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
    "address",
    "email",
    "phone",
    "city",
    "state",
]


def run_tvly(args: list[str], timeout: int = 90) -> dict | list | None:
    env = os.environ.copy()
    # Ensure isolated tool path
    tool = r"C:\Users\david\AppData\Roaming\uv\tools\tavily-cli\Scripts"
    env["PATH"] = tool + os.pathsep + env.get("PATH", "")
    env.pop("PYTHONPATH", None)
    cmd = ["tvly", *args, "--json"]
    try:
        p = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
            encoding="utf-8",
            errors="replace",
        )
    except subprocess.TimeoutExpired:
        return None
    out = (p.stdout or "").strip()
    if not out:
        return None
    # stdout may contain only JSON
    try:
        return json.loads(out)
    except json.JSONDecodeError:
        # try last JSON object
        m = re.search(r"(\{[\s\S]*\}|\[[\s\S]*\])\s*$", out)
        if m:
            try:
                return json.loads(m.group(1))
            except json.JSONDecodeError:
                return None
        return None


def save_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False), encoding="utf-8")


def norm_url(u: str) -> str:
    u = (u or "").strip()
    if not u:
        return ""
    if u.startswith("//"):
        u = "https:" + u
    if u.startswith("www."):
        u = "https://" + u
    return u.split()[0].rstrip(".,);]")


def domain_of(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
        return host[4:] if host.startswith("www.") else host
    except Exception:
        return ""


def is_probable_local_site(url: str, ln: int) -> bool:
    d = domain_of(url)
    if not d:
        return False
    bad = (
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
        "ibew.org",
        "youtube.com",
        "google.com",
        "dragup.org",
        "linemancentral.com",
        "trampherebro.com",
    )
    if any(b in d for b in bad):
        return False
    s = str(ln)
    return (
        s in d
        or "ibew" in d
        or "lu" + s in d
        or d.startswith("local")
        or "union" in d
    )


BOOK_KW = re.compile(
    r"book\s*sign|sign\s*the\s*books|out[\s-]*of[\s-]*work|letter of introduction|\bLOI\b|travel letter|hiring hall|register",
    re.I,
)
RESIGN_KW = re.compile(r"re-?sign|reregist|re-regist|update.*(book|list)|monthly update", re.I)
JOB_KW = re.compile(r"job\s*(call|board|line|posting)|open\s*calls|available\s*(jobs|calls)|dispatch|bid", re.I)
REF_KW = re.compile(r"referral|dispatch\s*procedure|hiring\s*hall\s*rules", re.I)
DATE_KW = re.compile(
    r"\b(\d{1,2}(?:st|nd|rd|th)?\s*[-–to]+\s*\d{1,2}(?:st|nd|rd|th)?)\b|"
    r"every\s*30\s*cal(?:e|a)nder\s*days|"
    r"quarterly|"
    r"(?:first|1st)\s+\d+\s+working\s+days|"
    r"(?:jan|april|july|oct)[a-z]*",
    re.I,
)
PHONE_RE = re.compile(r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}(?:\s*(?:ext\.?|x)\s*\d+)?", re.I)
EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.I)
URL_RE = re.compile(r"https?://[^\s\)\"\'<>]+", re.I)


def snip_around(text: str, pattern: re.Pattern, window: int = 280) -> list[str]:
    out = []
    for m in pattern.finditer(text or ""):
        a = max(0, m.start() - window)
        b = min(len(text), m.end() + window)
        out.append(re.sub(r"\s+", " ", text[a:b]).strip())
        if len(out) >= 6:
            break
    return out


def pick_job_url(base: str, links: list[str], texts: list[str]) -> str:
    cands = []
    for u in links:
        lu = u.lower()
        if any(
            k in lu
            for k in (
                "job",
                "dispatch",
                "call",
                "open",
                "available",
                "workingsystems",
                "unionworx",
            )
        ):
            cands.append(u)
    for t in texts:
        for u in URL_RE.findall(t):
            lu = u.lower()
            if any(k in lu for k in ("job", "dispatch", "call", "open", "available")):
                cands.append(u)
    # prefer same domain
    bd = domain_of(base)
    same = [c for c in cands if bd and bd in domain_of(c)]
    pool = same or cands
    return pool[0] if pool else ""


def pick_resign_url(base: str, links: list[str], texts: list[str]) -> str:
    cands = []
    for u in links:
        lu = u.lower()
        if any(k in lu for k in ("resign", "re-sign", "reregist", "out-of-work", "outofwork", "books", "referral")):
            cands.append(u)
    for t in texts:
        for u in URL_RE.findall(t):
            lu = u.lower()
            if any(k in lu for k in ("resign", "re-sign", "books", "referral", "outofwork")):
                cands.append(u)
    bd = domain_of(base)
    same = [c for c in cands if bd and bd in domain_of(c)]
    pool = same or cands
    return pool[0] if pool else ""


def extract_from_corpus(loc: dict, pages: list[dict]) -> dict:
    """Heuristic field extraction from concatenated page texts + links."""
    missing = set(loc.get("missing") or [])
    updates: dict[str, str] = {}
    sources: list[str] = []
    notes: list[str] = []

    all_text = []
    all_links: list[str] = []
    base = loc.get("website_url") or ""

    for pg in pages:
        url = pg.get("url") or ""
        text = pg.get("content") or ""
        if url:
            sources.append(url)
        if text:
            all_text.append(f"\n\n### SOURCE {url}\n{text}")
        for u in pg.get("links") or []:
            all_links.append(norm_url(u))
        for u in URL_RE.findall(text):
            all_links.append(norm_url(u))

    corpus = "\n".join(all_text)
    # de-dupe links preserve order
    seen = set()
    links = []
    for u in all_links:
        if u and u not in seen:
            seen.add(u)
            links.append(u)

    book_snips = snip_around(corpus, BOOK_KW)
    resign_snips = snip_around(corpus, RESIGN_KW)
    job_snips = snip_around(corpus, JOB_KW)
    ref_snips = snip_around(corpus, REF_KW)

    if "website" in missing and base:
        updates["website"] = base if base.startswith("http") else "https://" + base.lstrip("/")

    if "jobBoard" in missing:
        ju = pick_job_url(base, links, job_snips + book_snips)
        if ju:
            updates["jobBoard"] = ju
        elif job_snips and base:
            # fallback homepage if clearly has job content
            updates["jobBoard"] = base

    if "signResignInfo" in missing:
        ru = pick_resign_url(base, links, resign_snips + book_snips)
        if ru:
            updates["signResignInfo"] = ru
        elif resign_snips:
            updates["signResignInfo"] = resign_snips[0][:500]

    if "referralPolicies" in missing:
        ru = pick_resign_url(base, links, ref_snips)
        # prefer explicit referral urls
        ref_links = [
            u
            for u in links
            if any(k in u.lower() for k in ("referral", "hiring", "dispatch", "policy"))
        ]
        bd = domain_of(base)
        ref_links = [u for u in ref_links if not bd or bd in domain_of(u)] or ref_links
        if ref_links:
            updates["referralPolicies"] = ref_links[0]
        elif ref_snips:
            updates["referralPolicies"] = ref_snips[0][:500]

    if "bookSignReq" in missing and book_snips:
        # compress best snippet
        best = max(book_snips, key=len)
        # Prefer shorter actionable
        best = best[:700]
        updates["bookSignReq"] = best

    if "signBook2" in missing:
        b2 = [s for s in book_snips if re.search(r"book\s*2|book\s*ii|traveler", s, re.I)]
        if b2:
            updates["signBook2"] = b2[0][:700]

    if "resignProcedure" in missing and resign_snips:
        updates["resignProcedure"] = resign_snips[0][:700]

    if "resignDates" in missing:
        # search resign context for date windows
        for s in resign_snips + book_snips:
            m = DATE_KW.search(s)
            if m:
                # broaden a bit
                frag = s[max(0, m.start() - 40) : m.end() + 80]
                frag = re.sub(r"\s+", " ", frag).strip()
                updates["resignDates"] = frag[:200]
                break
        if "resignDates" not in updates:
            for m in DATE_KW.finditer(corpus):
                nearby = corpus[max(0, m.start() - 80) : m.end() + 80]
                if re.search(r"resign|re-sign|book|out of work|update", nearby, re.I):
                    updates["resignDates"] = re.sub(r"\s+", " ", m.group(0)).strip()
                    break

    if "dispatchInfo" in missing:
        # emails with dispatch/refer/hiring
        emails = EMAIL_RE.findall(corpus)
        disp_emails = [
            e
            for e in emails
            if re.search(r"dispatch|refer|hiring|hall|books|resign", e, re.I)
        ]
        phones = PHONE_RE.findall(corpus)
        parts = []
        if disp_emails:
            parts.append(disp_emails[0])
        # phone near dispatch word
        for s in snip_around(corpus, re.compile(r"dispatch", re.I), 120)[:3]:
            ph = PHONE_RE.search(s)
            if ph:
                parts.append(ph.group(0))
                break
        if parts:
            updates["dispatchInfo"] = " / ".join(dict.fromkeys(parts))

    if "jobLine" in missing:
        for s in snip_around(corpus, re.compile(r"job\s*line|call[\s-]*out\s*line|recording", re.I), 100):
            ph = PHONE_RE.search(s)
            if ph:
                updates["jobLine"] = ph.group(0)
                break

    if "outsideAgreements" in missing:
        oa = [
            u
            for u in links
            if re.search(r"outside|agreement|cba|07a|neca", u, re.I)
            and u.lower().endswith((".pdf",))
        ]
        if oa:
            updates["outsideAgreements"] = oa[0]
        else:
            oa2 = [
                u
                for u in links
                if re.search(r"outside|agreement|cba", u, re.I)
            ]
            if oa2:
                updates["outsideAgreements"] = oa2[0]

    # contact if missing
    if "email" in missing:
        emails = EMAIL_RE.findall(corpus)
        good = [e for e in emails if not re.search(r"example|sentry|wixpress|godaddy", e, re.I)]
        if good:
            updates["email"] = good[0]
    if "phone" in missing:
        ph = PHONE_RE.search(corpus)
        if ph:
            updates["phone"] = ph.group(0)

    # only keep keys that were missing
    updates = {k: v for k, v in updates.items() if k in missing and v and str(v).strip()}
    conf = "high" if len(updates) >= 3 else ("medium" if updates else "low")
    if not pages:
        notes.append("no page content")
    return {
        "localNumber": int(loc["localNumber"]),
        "updates": updates,
        "sources": sources[:12],
        "confidence": conf,
        "notes": "; ".join(notes) if notes else "",
    }


def discover_website(loc: dict) -> str:
    ln = loc["localNumber"]
    city = loc.get("city") or ""
    state = loc.get("state") or ""
    q = f"IBEW Local {ln} {city} {state} official website hall"
    data = run_tvly(["search", q, "--depth", "basic", "--max-results", "5"])
    save_json(RAW_DIR / f"search_web_{ln}.json", data or {})
    if not data:
        return ""
    for r in data.get("results") or []:
        u = norm_url(r.get("url") or "")
        if is_probable_local_site(u, ln):
            return u
    return ""


def search_procedures(loc: dict, website: str) -> list[str]:
    ln = loc["localNumber"]
    urls: list[str] = []
    if website:
        urls.append(website)
        d = domain_of(website)
        queries = [
            f"site:{d} (resign OR re-sign OR books OR referral OR dispatch OR \"out of work\" OR \"job calls\")",
            f"IBEW Local {ln} sign books OR resign OR referral OR job board",
        ]
    else:
        queries = [
            f"IBEW Local {ln} {loc.get('city','')} sign books resign referral job board dispatch",
        ]
    for q in queries:
        data = run_tvly(["search", q, "--depth", "basic", "--max-results", "6"])
        time.sleep(0.35)
        if not data:
            continue
        save_json(RAW_DIR / f"search_proc_{ln}_{abs(hash(q))%10**8}.json", data)
        for r in data.get("results") or []:
            u = norm_url(r.get("url") or "")
            if not u:
                continue
            if website and domain_of(website) and domain_of(website) in domain_of(u):
                urls.append(u)
            elif is_probable_local_site(u, ln) or any(
                k in u.lower()
                for k in ("resign", "book", "referral", "job", "dispatch", "outofwork")
            ):
                urls.append(u)
    # unique
    seen = set()
    out = []
    for u in urls:
        if u not in seen:
            seen.add(u)
            out.append(u)
    return out[:8]


def extract_urls(urls: list[str], ln: int) -> list[dict]:
    if not urls:
        return []
    # tavily extract up to ~10 urls
    data = run_tvly(["extract", *urls], timeout=120)
    save_json(RAW_DIR / f"extract_{ln}.json", data or {})
    pages = []
    if not data:
        return pages
    for r in data.get("results") or []:
        content = r.get("raw_content") or r.get("content") or ""
        url = r.get("url") or ""
        if content:
            pages.append({"url": url, "content": content[:20000], "links": URL_RE.findall(content)})
    # failed_results ignored
    return pages


def crawl4ai_fallback(url: str, ln: int) -> list[dict]:
    """Optional crawl4ai if tavily extract thin."""
    py = r"C:\Users\david\AppData\Local\hermes\hermes-agent\venv\Scripts\python.exe"
    code = f"""
import asyncio, json
from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
async def main():
    browser = BrowserConfig(headless=True, text_mode=True)
    conf = CrawlerRunConfig(cache_mode=CacheMode.BYPASS, page_timeout=40000, word_count_threshold=5)
    async with AsyncWebCrawler(config=browser) as c:
        r = await c.arun({url!r}, config=conf)
        md = r.markdown.raw_markdown if hasattr(r.markdown,'raw_markdown') else str(r.markdown or '')
        links=[]
        if r.links:
            for k in ('internal','external'):
                for item in (r.links.get(k) or []):
                    href = item.get('href') if isinstance(item, dict) else item
                    if href: links.append(href)
        print(json.dumps({{"ok": bool(r.success), "url": r.url, "content": (md or '')[:18000], "links": links[:80]}}))
asyncio.run(main())
"""
    try:
        p = subprocess.run(
            [py, "-c", code],
            capture_output=True,
            text=True,
            timeout=90,
            encoding="utf-8",
            errors="replace",
        )
        out = (p.stdout or "").strip()
        if not out:
            return []
        # last json line
        line = out.splitlines()[-1]
        obj = json.loads(line)
        save_json(RAW_DIR / f"crawl4ai_{ln}.json", obj)
        if obj.get("content"):
            return [{"url": obj.get("url") or url, "content": obj["content"], "links": obj.get("links") or []}]
    except Exception as e:
        save_json(RAW_DIR / f"crawl4ai_{ln}_err.json", {"error": str(e)})
    return []


def process_local(loc: dict, use_crawl4ai: bool = True) -> dict:
    ln = int(loc["localNumber"])
    print(f"\n=== LU {ln} missing={loc.get('missing')} ===", flush=True)
    website = loc.get("website_url") or ""
    if not website and "website" in (loc.get("missing") or []):
        website = discover_website(loc)
        time.sleep(0.3)
        if website:
            loc = {**loc, "website_url": website}
            print(f"  discovered website: {website}", flush=True)

    urls = search_procedures(loc, website)
    print(f"  candidate urls: {len(urls)}", flush=True)
    pages = extract_urls(urls, ln)
    print(f"  extracted pages: {len(pages)}", flush=True)

    if use_crawl4ai and website and (not pages or sum(len(p.get("content") or "") for p in pages) < 400):
        print(f"  crawl4ai fallback: {website}", flush=True)
        pages = pages + crawl4ai_fallback(website, ln)

    result = extract_from_corpus(loc, pages)
    # if we discovered website and field missing, ensure set
    if website and "website" in set(loc.get("missing") or []) and "website" not in result["updates"]:
        result["updates"]["website"] = website
        if result["confidence"] == "low" and result["updates"]:
            result["confidence"] = "medium"
    print(
        f"  -> filled {list(result['updates'].keys())} conf={result['confidence']}",
        flush=True,
    )
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--worklist", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--offset", type=int, default=0)
    ap.add_argument("--no-crawl4ai", action="store_true")
    ap.add_argument("--only", type=str, default="", help="comma-separated local numbers")
    args = ap.parse_args()

    if not os.environ.get("TAVILY_API_KEY"):
        # try source from env file manually
        envp = Path(r"C:/Users/david/AppData/Local/hermes/profiles/tank-top-tony/.env")
        if envp.exists():
            for line in envp.read_text(encoding="utf-8", errors="replace").splitlines():
                if line.startswith("TAVILY_API_KEY="):
                    os.environ["TAVILY_API_KEY"] = line.split("=", 1)[1].strip().strip('"').strip("'")

    wl = json.loads(Path(args.worklist).read_text(encoding="utf-8"))
    locals_list = wl["locals"] if isinstance(wl, dict) else wl
    if args.only:
        want = {int(x) for x in args.only.split(",") if x.strip()}
        locals_list = [x for x in locals_list if int(x["localNumber"]) in want]
    locals_list = locals_list[args.offset :]
    if args.limit:
        locals_list = locals_list[: args.limit]

    results = []
    out_path = Path(args.out)
    for i, loc in enumerate(locals_list):
        try:
            results.append(process_local(loc, use_crawl4ai=not args.no_crawl4ai))
        except Exception as e:
            results.append(
                {
                    "localNumber": int(loc["localNumber"]),
                    "updates": {},
                    "sources": [],
                    "confidence": "low",
                    "notes": f"error: {e}",
                }
            )
        # checkpoint
        if (i + 1) % 3 == 0:
            save_json(out_path, results)
            print(f"checkpoint {i+1}/{len(locals_list)} -> {out_path}", flush=True)
        time.sleep(0.25)

    save_json(out_path, results)
    filled = sum(1 for r in results if r.get("updates"))
    print(f"\nDONE {len(results)} locals, {filled} with updates -> {out_path}")


if __name__ == "__main__":
    main()
