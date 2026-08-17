#!/usr/bin/env python3
"""
Tavily Search Script — Phase 1 of Missing Locals Enrichment Pipeline

Reads search_config.json query templates and a worklist of IBEW locals
with missing fields, executes Tavily searches via the `tvly` CLI, scores and
filters results, and outputs SearchResultCandidate records as JSONL.

Usage:
  python scrapers/tavily_search.py [OPTIONS]

Inputs:
  shared/search_config.json   — Query templates, domain filters, scoring rules
  shared/worklist.json         — MissingLocalsWorklistEntry[] (auto-generated if missing)

Output:
  output/tavily_search_results.jsonl — SearchResultCandidate[] (one per line)

Env:
  TAVILY_API_KEY   — Optional; tvly works without auth (rate-limited)
  TVLY_BIN          — Path to tvly executable (default: auto-detect)
"""

import json
import os
import subprocess
import sys
import time
import argparse
import re
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Optional

# ── Project root ──────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = PROJECT_ROOT / "shared"
OUTPUT_DIR = PROJECT_ROOT / "output"

# ── Constants ─────────────────────────────────────────────────────────────
TVLY_BIN_DEFAULT = os.path.expandvars(
    r"%LOCALAPPDATA%\..\Roaming\uv\tools\tavily-cli\Scripts\tvly.exe"
)

EASTERN = timezone(timedelta(hours=-4))  # EDT (America/New_York)


# ── Helpers ────────────────────────────────────────────────────────────────


def find_tvly() -> str:
    """Locate the tvly executable."""
    candidates = [
        os.environ.get("TVLY_BIN", ""),
        str(Path.home() / "AppData" / "Roaming" / "uv" / "tools" / "tavily-cli" / "Scripts" / "tvly.exe"),
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    # Fall back to PATH
    return "tvly"


def tvly_search(
    query: str,
    depth: str = "basic",
    max_results: int = 5,
    include_domains: Optional[list[str]] = None,
    exclude_domains: Optional[list[str]] = None,
    tvly_bin: Optional[str] = None,
    timeout: int = 30,
) -> dict:
    """Execute a single Tavily search via the tvly CLI.

    Returns the parsed JSON response, or {"error": ..., "results": []} on failure.
    """
    if tvly_bin is None:
        tvly_bin = find_tvly()

    cmd = [
        tvly_bin, "search", query,
        "--depth", depth,
        "--max-results", str(max_results),
        "--json",
    ]
    if include_domains:
        cmd += ["--include-domains", ",".join(include_domains)]
    if exclude_domains:
        cmd += ["--exclude-domains", ",".join(exclude_domains)]

    env = os.environ.copy()
    env.pop("PYTHONPATH", None)  # Prevent conflicts per SOP

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
        )
        if result.returncode != 0:
            return {"error": result.stderr.strip(), "results": []}
        return json.loads(result.stdout)
    except subprocess.TimeoutExpired:
        return {"error": "timeout", "results": []}
    except json.JSONDecodeError as e:
        return {"error": str(e), "results": []}
    except Exception as e:
        return {"error": str(e), "results": []}


def load_json(path: Path) -> dict | list:
    """Load a JSON file, returning empty dict/list on failure."""
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        print(f"[WARN] Could not load {path}: {e}", file=sys.stderr)
        return {} if path.suffix == ".json" else []


def save_jsonl(path: Path, records: list[dict]):
    """Append records to a JSONL file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False, sort_keys=True) + "\n")


# ── Domain classification ──────────────────────────────────────────────────


def classify_domain(url: str) -> str:
    """Classify a URL's domain category for SearchResultCandidate.domain_category."""
    url_lower = url.lower()
    if "jatc" in url_lower or "training" in url_lower:
        return "jatc"
    if "ibew.org" in url_lower and ("union" in url_lower or "local" in url_lower):
        return "ibew_national"
    if "ibew" in url_lower:
        return "hall"
    if any(kw in url_lower for kw in ["unionactive", "unionservices", "workingsystems", "appello"]):
        return "contractor"
    return "other"


def is_official_domain(url: str, domain_filters: dict) -> bool:
    """Check if a URL matches official IBEW domain patterns."""
    from fnmatch import fnmatch

    url_lower = url.lower()
    for pattern in domain_filters.get("official_domains", []):
        # Extract domain from URL for matching
        domain = url_lower.split("//")[-1].split("/")[0].split("?")[0]
        if fnmatch(domain, pattern):
            return True
    return False


# ── Result scoring ─────────────────────────────────────────────────────────


def score_result(
    result: dict,
    query_label: str,
    config: dict,
) -> float:
    """Score a Tavily result using the search_config.json scoring rules.

    Base score = Tavily's relevance score (0-1).
    Boosts applied for official domains and snippet keyword matches.
    """
    scoring = config.get("result_scoring", {})
    base_score = result.get("score", 0.5)
    url = result.get("url", "")
    snippet = (result.get("content", "") or "").lower()

    # Official domain boost
    if is_official_domain(url, config.get("domain_filters", {})):
        base_score *= scoring.get("official_domain_boost", 3.0)

    # ibew.org specific boost
    if "ibew.org" in url.lower():
        base_score *= scoring.get("ibew_org_boost", 2.0)

    # Snippet keyword boosts
    weights = scoring.get("snippet_keyword_weights", {})
    for keyword, weight in weights.items():
        if keyword.lower() in snippet:
            base_score *= weight

    return round(min(base_score, 10.0), 4)  # Cap at 10.0


def filter_result(url: str, domain_filters: dict) -> bool:
    """Return True if the URL should be KEPT (not excluded)."""
    from fnmatch import fnmatch

    url_lower = url.lower()

    # Check exclude domains
    for pattern in domain_filters.get("exclude_domains", []):
        domain = url_lower.split("//")[-1].split("/")[0].split("?")[0]
        if fnmatch(domain, pattern) or pattern in domain:
            return False

    # Check exclude URL patterns
    for pattern in domain_filters.get("exclude_patterns", []):
        if fnmatch(url_lower, pattern):
            return False

    return True


# ── Worklist generation ────────────────────────────────────────────────────


def build_worklist(
    catalog_path: Path,
    known_locals_path: Path,
    worklist_path: Path,
    search_config: dict,
    max_locals: Optional[int] = None,
) -> list[dict]:
    """Build a worklist of MissingLocalsWorklistEntry records.

    Merges classified-boards.json and locals-with-jobboards.json,
    identifies missing fields per local, and assigns priority tiers.
    """
    catalog = load_json(catalog_path)
    known = load_json(known_locals_path)

    if not isinstance(catalog, list):
        catalog = []
    if not isinstance(known, list):
        known = []

    # Merge: catalog has classification data, known has website
    known_by_num: dict[int, dict] = {}
    for k in known:
        known_by_num[k["localNumber"]] = k

    # All possible enrichment fields (from schema)
    all_enrichment_fields = [
        "city", "state", "website", "jobBoard", "phone", "email",
        "address", "bookSignReq", "signBook2", "resignDates",
        "resignProcedure", "referralPolicies", "jobLine",
        "dispatchInfo", "signResignInfo", "outsideAgreements",
        "classifications", "unionHallName",
    ]

    critical_fields = {"city", "state", "website", "jobBoard", "phone", "email"}

    worklist = []
    seen = set()

    for entry in catalog:
        ln = entry.get("localNumber")
        if ln is None or ln in seen:
            continue
        seen.add(ln)

        known_data = known_by_num.get(ln, {})

        # Determine what's known
        known_fields = {
            "city": known_data.get("city", entry.get("city", "")),
            "state": known_data.get("state", entry.get("state", "")),
            "website": known_data.get("website", ""),
            "jobBoardUrl": entry.get("jobBoardUrl", ""),
            "phone": known_data.get("phone", ""),
            "email": known_data.get("email", ""),
        }

        # Determine missing fields
        missing = []
        for field in all_enrichment_fields:
            if field in ("city", "state"):
                if not known_fields.get(field):
                    missing.append(field)
            elif field == "website":
                if not known_fields.get("website"):
                    missing.append(field)
            elif field == "jobBoard":
                if not known_fields.get("jobBoardUrl"):
                    missing.append(field)
            elif field in ("phone", "email"):
                if not known_fields.get(field):
                    missing.append(field)
            else:
                # All other fields are unknown from catalog data
                missing.append(field)

        # Priority tier
        if any(f in critical_fields for f in missing):
            priority_tier = "critical"
        elif any(f in missing for f in ["address", "bookSignReq", "signBook2", "resignDates", "resignProcedure", "referralPolicies", "jobLine"]):
            priority_tier = "important"
        else:
            priority_tier = "optional"

        worklist.append({
            "localNumber": ln,
            "city": known_fields["city"],
            "state": known_fields["state"],
            "website": known_fields["website"],
            "phone": known_fields["phone"],
            "email": known_fields["email"],
            "jobBoardUrl": known_fields["jobBoardUrl"],
            "missing": missing,
            "priority_tier": priority_tier,
        })

    # Also add locals from known that are NOT in the catalog
    for ln, kd in known_by_num.items():
        if ln in seen:
            continue
        seen.add(ln)

        known_fields = {
            "city": kd.get("city", ""),
            "state": kd.get("state", ""),
            "website": kd.get("website", ""),
            "jobBoardUrl": kd.get("jobBoardUrl", ""),
            "phone": kd.get("phone", ""),
            "email": kd.get("email", ""),
        }

        missing = []
        for field in all_enrichment_fields:
            if field in ("city", "state"):
                if not known_fields.get(field):
                    missing.append(field)
            elif field == "website":
                if not known_fields.get("website"):
                    missing.append(field)
            elif field == "jobBoard":
                if not known_fields.get("jobBoardUrl"):
                    missing.append(field)
            elif field in ("phone", "email"):
                if not known_fields.get(field):
                    missing.append(field)
            else:
                missing.append(field)

        priority_tier = "critical" if any(f in critical_fields for f in missing) else "important"

        worklist.append({
            "localNumber": ln,
            "city": known_fields["city"],
            "state": known_fields["state"],
            "website": known_fields["website"],
            "phone": known_fields["phone"],
            "email": known_fields["email"],
            "jobBoardUrl": known_fields["jobBoardUrl"],
            "missing": missing,
            "priority_tier": priority_tier,
        })

    # Sort: critical first, then by local number
    tier_order = {"critical": 0, "important": 1, "optional": 2}
    worklist.sort(key=lambda w: (tier_order.get(w["priority_tier"], 9), w["localNumber"]))

    if max_locals:
        worklist = worklist[:max_locals]

    # Save worklist
    worklist_path.parent.mkdir(parents=True, exist_ok=True)
    with open(worklist_path, "w", encoding="utf-8") as f:
        json.dump(worklist, f, indent=2, ensure_ascii=False, sort_keys=True)

    print(f"[INFO] Worklist: {len(worklist)} locals saved to {worklist_path}")
    tiers = {}
    for w in worklist:
        tiers[w["priority_tier"]] = tiers.get(w["priority_tier"], 0) + 1
    for tier, count in sorted(tiers.items()):
        print(f"  {tier}: {count}")

    return worklist


# ── Query template expansion ──────────────────────────────────────────────


def expand_query(template: str, entry: dict) -> str:
    """Expand {localNumber}, {city}, {state}, {website} placeholders."""
    query = template.replace("{localNumber}", str(entry["localNumber"]))
    query = query.replace("{city}", entry.get("city", ""))
    query = query.replace("{state}", entry.get("state", ""))
    query = query.replace("{website}", entry.get("website", ""))
    # Clean up double spaces
    query = re.sub(r"\s+", " ", query).strip()
    return query


def select_queries(entry: dict, query_templates: list[dict], max_priority: int = 1) -> list[dict]:
    """Select which query templates to run for a given worklist entry.

    Only runs queries whose target_fields intersect with the entry's missing fields,
    and whose priority <= max_priority. Skips site-specific queries when no website.
    """
    missing_set = set(entry.get("missing", []))
    selected = []
    for qt in query_templates:
        # Skip if requires website but none available
        if qt.get("requires_website") and not entry.get("website"):
            continue
        # Skip if priority higher than max
        if qt.get("priority", 1) > max_priority:
            continue
        # Run if any target field is in the missing set
        targets = set(qt.get("target_fields", []))
        if targets & missing_set:
            selected.append(qt)
    return selected


# ── Main search loop ──────────────────────────────────────────────────────


def run_searches(
    worklist: list[dict],
    search_config: dict,
    output_path: Path,
    tvly_bin: str,
    max_priority: int = 1,
    rate_limit_ms: int = 2000,
    batch_size: int = 10,
    resume: bool = False,
) -> dict:
    """Execute Tavily searches for each worklist entry.

    Returns stats: {locals_searched, queries_run, results_found, errors}
    """
    query_templates = search_config.get("query_templates", [])
    domain_filters = search_config.get("domain_filters", {})
    min_score = search_config.get("result_scoring", {}).get("min_score_threshold", 0.3)

    # Track already-searched locals for resume
    searched_locals = set()
    if resume and output_path.exists():
        with open(output_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    searched_locals.add(rec.get("localNumber"))
                except json.JSONDecodeError:
                    pass
        print(f"[INFO] Resume mode: {len(searched_locals)} locals already searched")

    stats = {"locals_searched": 0, "queries_run": 0, "results_found": 0, "errors": 0}
    batch = []

    for i, entry in enumerate(worklist):
        ln = entry["localNumber"]
        if ln in searched_locals:
            continue

        queries = select_queries(entry, query_templates, max_priority)
        if not queries:
            continue

        print(f"\n[{i+1}/{len(worklist)}] Local {ln} — {entry['city']}, {entry['state']} "
              f"({len(queries)} queries, tier={entry['priority_tier']})")

        for qt in queries:
            query_str = expand_query(qt["template"], entry)
            print(f"  [{qt['label']}] {query_str[:100]}...", end=" ", flush=True)

            response = tvly_search(
                query=query_str,
                depth=qt.get("depth", "basic"),
                max_results=qt.get("max_results", 5),
                include_domains=qt.get("include_domains") or None,
                exclude_domains=qt.get("exclude_domains") or None,
                tvly_bin=tvly_bin,
            )
            stats["queries_run"] += 1

            if "error" in response and response["error"]:
                print(f"ERR: {response['error'][:80]}")
                stats["errors"] += 1
            else:
                results = response.get("results", [])
                kept = 0
                for r in results:
                    url = r.get("url", "")
                    if not filter_result(url, domain_filters):
                        continue
                    scored = score_result(r, qt["label"], search_config)
                    if scored < min_score:
                        continue

                    candidate = {
                        "localNumber": ln,
                        "query_used": query_str,
                        "url": url,
                        "title": r.get("title", ""),
                        "snippet": r.get("content", ""),
                        "score": scored,
                        "is_official": is_official_domain(url, domain_filters),
                        "domain_category": classify_domain(url),
                    }
                    batch.append(candidate)
                    kept += 1
                    stats["results_found"] += 1

                print(f"{len(results)} results, {kept} kept")

            # Rate limiting
            time.sleep(rate_limit_ms / 1000.0)

        stats["locals_searched"] += 1

        # Flush batch periodically
        if len(batch) >= batch_size:
            save_jsonl(output_path, batch)
            print(f"  [FLUSH] {len(batch)} candidates written")
            batch = []

    # Final flush
    if batch:
        save_jsonl(output_path, batch)
        print(f"  [FLUSH] {len(batch)} final candidates written")

    return stats


# ── CLI ────────────────────────────────────────────────────────────────────


def main():
    parser = argparse.ArgumentParser(
        description="Tavily search script for IBEW missing locals enrichment"
    )
    parser.add_argument(
        "--max-locals", type=int, default=None,
        help="Max locals to search (default: all)"
    )
    parser.add_argument(
        "--max-priority", type=int, default=1,
        help="Max query priority to run (1=critical, 2=important, 3=optional)"
    )
    parser.add_argument(
        "--rate-limit", type=int, default=2000,
        help="Delay between queries in ms (default: 2000)"
    )
    parser.add_argument(
        "--batch-size", type=int, default=10,
        help="Results per flush (default: 10)"
    )
    parser.add_argument(
        "--resume", action="store_true",
        help="Skip locals already present in output file"
    )
    parser.add_argument(
        "--tvly-bin", type=str, default=None,
        help="Path to tvly executable"
    )
    parser.add_argument(
        "--catalog", type=str, default=str(PROJECT_ROOT / "classified-boards.json"),
        help="Path to classified-boards.json"
    )
    parser.add_argument(
        "--known-locals", type=str, default=str(PROJECT_ROOT / "locals-with-jobboards.json"),
        help="Path to locals-with-jobboards.json"
    )
    parser.add_argument(
        "--search-config", type=str, default=str(SHARED_DIR / "search_config.json"),
        help="Path to search_config.json"
    )
    parser.add_argument(
        "--worklist", type=str, default=str(SHARED_DIR / "worklist.json"),
        help="Path to save/load worklist"
    )
    parser.add_argument(
        "--output", type=str, default=str(OUTPUT_DIR / "tavily_search_results.jsonl"),
        help="Path to output JSONL file"
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Generate worklist only, no searches"
    )
    args = parser.parse_args()

    # ── Load config ────────────────────────────────────────────────────
    search_config = load_json(Path(args.search_config))
    if not search_config:
        print(f"[FATAL] Could not load search config: {args.search_config}", file=sys.stderr)
        sys.exit(1)

    # ── Build worklist ─────────────────────────────────────────────────
    worklist_path = Path(args.worklist)
    if args.max_locals and worklist_path.exists():
        # Regenerate if max_locals differs from saved
        existing = load_json(worklist_path)
        if isinstance(existing, list) and len(existing) != args.max_locals:
            print(f"[INFO] Regenerating worklist (max_locals={args.max_locals})")
            worklist_path.unlink()
    if worklist_path.exists() and not args.resume and not args.max_locals:
        print(f"[INFO] Using existing worklist: {worklist_path}")
        worklist = load_json(worklist_path)
        if not isinstance(worklist, list):
            worklist = []
    else:
        worklist = build_worklist(
            catalog_path=Path(args.catalog),
            known_locals_path=Path(args.known_locals),
            worklist_path=worklist_path,
            search_config=search_config,
            max_locals=args.max_locals,
        )

    if not worklist:
        print("[FATAL] Empty worklist", file=sys.stderr)
        sys.exit(1)

    # ── Summary ────────────────────────────────────────────────────────
    print(f"\n{'='*60}")
    print(f"Search Plan:")
    print(f"  Locals to search: {len(worklist)}")
    print(f"  Max query priority: {args.max_priority}")
    print(f"  Rate limit: {args.rate_limit}ms")
    print(f"  Output: {args.output}")
    print(f"  Dry run: {args.dry_run}")
    print(f"{'='*60}\n")

    if args.dry_run:
        # Show sample queries
        if worklist:
            sample = worklist[0]
            query_templates = search_config.get("query_templates", [])
            queries = select_queries(sample, query_templates, args.max_priority)
            print(f"Sample: Local {sample['localNumber']} ({sample['city']}, {sample['state']})")
            for qt in queries:
                print(f"  [{qt['label']}] {expand_query(qt['template'], sample)}")
        print("\n[Dry run complete — no searches executed]")
        return

    # ── Run searches ───────────────────────────────────────────────────
    tvly_bin = args.tvly_bin or find_tvly()
    print(f"[INFO] Using tvly: {tvly_bin}")

    start_time = time.time()
    stats = run_searches(
        worklist=worklist,
        search_config=search_config,
        output_path=Path(args.output),
        tvly_bin=tvly_bin,
        max_priority=args.max_priority,
        rate_limit_ms=args.rate_limit,
        batch_size=args.batch_size,
        resume=args.resume,
    )
    elapsed = time.time() - start_time

    # ── Report ─────────────────────────────────────────────────────────
    print(f"\n{'='*60}")
    print(f"Search Complete ({elapsed:.1f}s)")
    print(f"  Locals searched: {stats['locals_searched']}")
    print(f"  Queries run:     {stats['queries_run']}")
    print(f"  Results found:   {stats['results_found']}")
    print(f"  Errors:          {stats['errors']}")
    print(f"  Output:          {args.output}")
    print(f"{'='*60}")


if __name__ == "__main__":
    main()