#!/usr/bin/env python3
"""
Crawl4AI Extraction Script — Phase 2 of Missing Locals Enrichment Pipeline

Reads Tavily search result URLs (or raw URL list), crawls each target page with
Crawl4AI's headless browser, and applies schema-driven extraction strategies
(union_hall_page, ibew_org_chapter_page, jatc_page) configured in
shared/extraction_config.json.  Produces structured ExtractionResult records as
JSONL.

Usage:
  python scrapers/crawl4ai_extract.py [OPTIONS]

Inputs:
  shared/extraction_config.json   — Crawler config, extraction strategies, field patterns
  output/tavily_search_results.jsonl  — SearchResultCandidate[] (default input)
  OR --urls-path <file>           — Direct URL list (one per line)

Output:
  output/crawl4ai_extraction_results.jsonl — ExtractionResult[] (one per line)

Env:
  CRAWL4AI_MAX_CONCURRENT  — Max concurrent crawls (default: 3)
  CRAWL4AI_RATE_LIMIT_MS   — Delay between URL submissions (default: 2000)
"""

import argparse
import asyncio
import json
import os
import re
import sys
import time
from datetime import datetime, timezone, timedelta
from fnmatch import fnmatch
from pathlib import Path
from typing import Optional

# ── Project root ──────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
SHARED_DIR = PROJECT_ROOT / "shared"
OUTPUT_DIR = PROJECT_ROOT / "output"

EASTERN = timezone(timedelta(hours=-4))  # EDT


# ═══════════════════════════════════════════════════════════════════════════
# Helpers
# ═══════════════════════════════════════════════════════════════════════════

def load_json(path: Path) -> dict | list:
    """Load a JSON file, returning empty dict/list on failure."""
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError) as e:
        print(f"[WARN] Could not load {path}: {e}", file=sys.stderr)
        return {} if path.suffix == ".json" else []


def save_jsonl(path: Path, records: list[dict], mode: str = "a"):
    """Write records to a JSONL file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, mode, encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False, sort_keys=True) + "\n")


def now_eastern() -> str:
    """Return ISO-8601 timestamp in Eastern timezone."""
    return datetime.now(EASTERN).isoformat()


def choose_strategy(url: str, extraction_config: dict) -> str | None:
    """Pick the best extraction strategy for a URL.

    Returns the strategy key, or None if no strategy matches.
    """
    strategies = extraction_config.get("extraction_strategies", {})
    url_lower = url.lower()

    # Match in order: most specific first
    for strategy_key, strategy_def in strategies.items():
        patterns = strategy_def.get("url_patterns", [])
        for pat in patterns:
            # fnmatch glob-style matching
            if fnmatch(url_lower, pat):
                return strategy_key
            # Also check if the pattern appears anywhere in the URL
            if pat.strip("*") and pat.strip("*") in url_lower:
                return strategy_key
    # Default: try union_hall_page (most generic)
    return None


def build_extraction_result(
    local_number: int,
    source_url: str,
    raw_html: str,
    markdown: str,
    fit_markdown: str,
    extracted: dict[str, str],
    confidence: str,
    strategy: str | None,
    links: list[dict],
    metadata: dict | None,
) -> dict:
    """Build an ExtractionResult dict matching the TS ExtractionResult type."""
    return {
        "localNumber": local_number,
        "source_url": source_url,
        "raw_markdown": markdown[:15000],
        "fit_markdown": fit_markdown or "",
        "extracted_fields": {k: v for k, v in extracted.items() if v},
        "strategy_used": strategy or "default",
        "links_found": [
            l.get("href", "") for l in (links or []) if l.get("href")
        ],
        "confidence": confidence,
        "crawled_at": now_eastern(),
        "status_code": (metadata or {}).get("status_code"),
        "error": (metadata or {}).get("error"),
    }


# ═══════════════════════════════════════════════════════════════════════════
# Extraction Engine
# ═══════════════════════════════════════════════════════════════════════════

def extract_patterns(
    text: str,
    patterns: dict[str, dict],
    strategy_fields: list[str] | None = None,
) -> dict[str, str]:
    """Apply regex + semantic extraction patterns to text.

    Args:
        text: The page text (markdown or HTML) to extract from.
        patterns: Field extraction patterns from extraction_config.json
        strategy_fields: If set, only extract these fields. Otherwise all.

    Returns:
        Dict of field_name → extracted_value.
    """
    results: dict[str, str] = {}

    for field_name, field_def in patterns.items():
        if strategy_fields and field_name not in strategy_fields:
            continue

        value = _extract_field(text, field_name, field_def)
        if value:
            results[field_name] = value

    return results


def _extract_field(text: str, field_name: str, field_def: dict) -> str:
    """Extract a single field from text using its pattern definition."""
    method = field_def.get("extraction_method", "regex")

    if method == "regex" or field_def.get("regex"):
        return _extract_regex(text, field_def)

    elif method == "semantic" or field_def.get("indicators"):
        return _extract_semantic(text, field_def)

    elif method == "phone_with_context":
        return _extract_phone_with_context(text, field_def)

    elif method == "detect_homepage" or field_def.get("link_follow_strategy") == "detect_homepage":
        # This needs link data, handled separately
        return ""

    elif method == "discover_jobs_subpage" or field_def.get("link_follow_strategy") == "discover_jobs_subpage":
        # This needs link data, handled separately
        return ""

    return ""


def _extract_regex(text: str, field_def: dict) -> str:
    """Extract using regex pattern, with context filtering.

    Filter rules:
    - Exclude matches inside URLs (http://, https://, urls containing /)
    - Exclude matches inside image filenames (.webp, .png, .jpg, .jpeg, .gif)
    - Prefer matches near context keywords
    - Respect exclude_patterns and max_per_page
    """
    pattern_str = field_def.get("regex", "")
    if not pattern_str:
        return ""

    try:
        # Add word boundaries to prevent matching substrings of longer digit sequences
        bounded_pattern = rf"\b{pattern_str}\b"
        compiled = re.compile(bounded_pattern, re.IGNORECASE | re.MULTILINE)
    except re.error as e:
        print(f"    [WARN] Bad regex for {field_def}: {e}", file=sys.stderr)
        return ""

    matches = compiled.findall(text)
    if not matches:
        return ""

    context_keywords = field_def.get("context_keywords", [])
    exclude_patterns = field_def.get("exclude_patterns", [])
    # Additional noise patterns: URLs and image filenames
    noise_patterns = [
        r"https?://[^\s]*\d{10}",     # Phone-like digits in URLs
        r"\d{10,}.*\.(?:webp|png|jpg|jpeg|gif|svg|css|js)",  # Image/vendor filenames
        r"_\d{10,}[_.]",               # Underscore-prefixed digit sequences
    ]

    valid_matches: list[str] = []
    for m in matches[:20]:
        candidate = m if isinstance(m, str) else m[0] if isinstance(m, tuple) else str(m)
        candidate = candidate.strip()

        # Exclude matches matching exclude patterns
        if any(re.search(ep, candidate, re.IGNORECASE) for ep in exclude_patterns):
            continue

        # Exclude if the candidate appears inside a URL context
        idx = text.lower().find(candidate.lower())
        if idx >= 0:
            window_before = text[max(0, idx - 50):idx].lower()
            # If preceded by URL-like patterns, skip
            if any(pat in window_before for pat in ["http", "/", ".webp", ".png", ".jpg", ".jpeg", ".gif", "_o.", "_n."]):
                continue

        valid_matches.append(candidate)

    # If we have context keywords, prefer matches near them
    if context_keywords and len(valid_matches) > 1:
        scored: list[tuple[str, int]] = []
        for vm in valid_matches:
            idx = text.lower().find(vm.lower())
            if idx < 0:
                continue
            # Check 200 chars before match
            window = text[max(0, idx - 200):idx].lower()
            adj_keywords = sum(1 for kw in context_keywords if kw.lower() in window)
            scored.append((vm, adj_keywords))
        scored.sort(key=lambda x: x[1], reverse=True)
        valid_matches = [s[0] for s in scored]

    max_per = field_def.get("max_per_page", 3)
    return ", ".join(valid_matches[:max_per]) if valid_matches else ""


def _extract_semantic(text: str, field_def: dict) -> str:
    """Extract by finding indicator-surrounded context passages.

    Scans text for indicator keywords and returns surrounding excerpts.
    Strips markdown images/links from excerpts for cleaner output.
    """
    indicators = field_def.get("indicators", [])
    max_chars = field_def.get("max_excerpt_chars", 500)

    text_lower = text.lower()
    excerpts: list[str] = []
    found_positions: set[int] = set()

    for indicator in indicators:
        ind_lower = indicator.lower()
        pos = 0
        while True:
            idx = text_lower.find(ind_lower, pos)
            if idx < 0:
                break
            # Avoid duplicate captures
            if any(abs(idx - fp) < 100 for fp in found_positions):
                pos = idx + len(ind_lower)
                continue

            start = max(0, idx - 50)
            end = min(len(text), idx + max_chars)
            excerpt = text[start:end].strip()

            # Strip markdown images: ![alt](url)
            excerpt = re.sub(r'!\[.*?\]\(.*?\)', '', excerpt)
            # Strip markdown links (keep text): [text](url)
            excerpt = re.sub(r'\[([^\]]*)\]\([^)]+\)', r'\1', excerpt)

            # Break at sentence boundaries for cleaner output
            if "\n" in excerpt:
                lines = [l.strip() for l in excerpt.split("\n") if l.strip()]
                excerpt = " ".join(lines)

            excerpts.append(excerpt)
            found_positions.add(idx)
            pos = idx + len(ind_lower)

            if len(excerpts) >= 3:
                break

    # Deduplicate and join
    seen = set()
    unique = []
    for ex in excerpts:
        normalized = re.sub(r"\s+", " ", ex).lower()[:100]
        if normalized not in seen:
            seen.add(normalized)
            unique.append(ex)
        if len(unique) >= 2:
            break

    if not unique:
        return ""

    return " || ".join(unique)[:max_chars * 2]


def _extract_phone_with_context(text: str, field_def: dict) -> str:
    """Extract phone numbers that appear near context indicators."""
    indicators = field_def.get("indicators", [])
    phone_regex = field_def.get("regex", r"\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}")

    try:
        phone_pattern = re.compile(phone_regex, re.IGNORECASE)
    except re.error:
        return ""

    text_lower = text.lower()
    phones = phone_pattern.findall(text)

    # Score each phone by proximity to indicators
    scored: list[tuple[str, int]] = []
    for phone in phones:
        phone_str = phone if isinstance(phone, str) else phone[0]
        idx = text.lower().find(phone_str.lower())
        if idx < 0:
            continue
        window = text_lower[max(0, idx - 300):idx + 300]
        score = sum(1 for ind in indicators if ind.lower() in window)
        scored.append((phone_str, score))

    if not scored:
        return ""

    # Return the phone with highest context score
    scored.sort(key=lambda x: x[1], reverse=True)
    return scored[0][0]


# ═══════════════════════════════════════════════════════════════════════════
# Quality Gates
# ═══════════════════════════════════════════════════════════════════════════

def check_quality_gates(
    markdown: str,
    result: dict,  # CrawlResult-like
    quality_gates: dict,
) -> tuple[bool, str]:
    """Apply quality gates from extraction config.

    Returns (passed, reason_if_failed).
    """
    gates = quality_gates

    # Word count threshold
    min_words = gates.get("min_word_count", 10)
    word_count = len(markdown.split())
    if word_count < min_words:
        return False, f"insufficient_content: {word_count} words (min {min_words})"

    # Check for blocked / login redirects
    if gates.get("flag_if_redirect_to_login"):
        text_lower = markdown.lower()
        login_indicators = ["log in", "sign in", "members only", "member login",
                            "access denied", "please log"]
        if any(li in text_lower for li in login_indicators) and word_count < 200:
            return False, "login_redirect_detected"

    if gates.get("flag_if_403_or_blocked"):
        status = getattr(result, "status_code", None) if result is not None else None
        if status and status in (403, 401):
            return False, f"http_{status}"
        text_lower = markdown.lower()
        if "403 forbidden" in text_lower or "access denied" in text_lower:
            return False, "blocked_page"

    if gates.get("flag_if_empty_board"):
        text_lower = markdown.lower()
        if any(phrase in text_lower for phrase in ["no jobs available", "no current job calls",
                                                     "no open positions", "no openings"]):
            return True, "empty_board_flagged"  # Flagged but still valid

    return True, "ok"


# ═══════════════════════════════════════════════════════════════════════════
# Crawl4AI Integration
# ═══════════════════════════════════════════════════════════════════════════

async def crawl_page(
    url: str,
    browser_config: dict,
    run_config: dict,
    semaphore: asyncio.Semaphore,
) -> dict:
    """Crawl a single URL with Crawl4AI.

    Uses a two-attempt cascade: first tries the configured wait_for (with
    capped timeout), then falls back to no-wait on timeouts.  This handles
    the known wait_for=\"networkidle\" 45-second hang without burning time.

    Returns a dict with keys: success, markdown, fit_markdown, html, links,
    status_code, error, metadata.
    """
    try:
        from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig, CacheMode
    except ImportError as e:
        return {
            "success": False,
            "error": f"crawl4ai import error: {e}",
            "markdown": "", "fit_markdown": "", "html": "",
            "links": [], "status_code": None, "metadata": {},
        }

    async with semaphore:
        bc = BrowserConfig(
            headless=browser_config.get("headless", True),
            text_mode=browser_config.get("text_mode", True),
            user_agent=browser_config.get(
                "user_agent",
                "IBEWJobBoardBot/1.0 (research agent for IBEW tramp workbook)",
            ),
            verbose=False,
        )

        base_timeout = run_config.get("page_timeout", 45000)
        primary_wait = run_config.get("wait_for", "")
        run_delay = run_config.get("delay_before_return_html", 1000)

        # Two-attempt cascade: primary → no-wait fallback
        strategies = [
            (primary_wait, min(base_timeout, 12000)),
            ("", min(base_timeout, 8000)),
        ]

        for attempt, (wait_strategy, page_timeout) in enumerate(strategies):
            try:
                rc_kwargs = {
                    "cache_mode": CacheMode.BYPASS,
                    "page_timeout": page_timeout,
                    "word_count_threshold": run_config.get("word_count_threshold", 10),
                    "wait_for": wait_strategy,
                    "only_text": True,
                }
                # Don't pass magic=False unless explicitly set (avoids 0.9.x warnings)
                if run_config.get("magic") is not None:
                    rc_kwargs["magic"] = run_config["magic"]

                rc = CrawlerRunConfig(**rc_kwargs)

                try:
                    async with AsyncWebCrawler(config=bc) as crawler:
                        result = await crawler.arun(url=url, config=rc)
                except Exception as e:
                    err_str = str(e).lower()
                    is_timeout = "timeout" in err_str or "wait condition failed" in err_str
                    if is_timeout and attempt < len(strategies) - 1:
                        next_name = strategies[attempt + 1][0]
                        print(f"    retrying with wait_for={next_name!r}...", flush=True)
                        continue
                    return {
                        "success": False,
                        "error": str(e)[:500],
                        "markdown": "", "fit_markdown": "", "html": "",
                        "links": [], "status_code": None,
                        "metadata": {"error": str(e)[:500]},
                    }

                if not result or not result.success:
                    err_msg = getattr(result, "error_message", "crawl failed") if result else "no result"
                    err_str = str(err_msg).lower()
                    is_wait_failure = "wait condition failed" in err_str or "timeout" in err_str
                    if is_wait_failure and attempt < len(strategies) - 1:
                        next_name = strategies[attempt + 1][0]
                        print(f"    retrying with wait_for={next_name!r}...", flush=True)
                        continue
                    return {
                        "success": False,
                        "error": str(err_msg)[:500],
                        "markdown": "", "fit_markdown": "", "html": "",
                        "links": [], "status_code": None,
                        "metadata": {"error": str(err_msg)[:500], "status_code": getattr(result, "status_code", None)},
                    }

                markdown = (result.markdown or "") if hasattr(result, "markdown") else ""
                fit_md = (result.fit_markdown or "") if hasattr(result, "fit_markdown") else ""
                html = result.html or ""
                links = result.links.get("internal", []) + result.links.get("external", []) if hasattr(result, "links") and result.links else []
                status = result.status_code if hasattr(result, "status_code") else None
                error = result.error_message if hasattr(result, "error_message") else None

                return {
                    "success": result.success if hasattr(result, "success") else bool(markdown),
                    "markdown": markdown,
                    "fit_markdown": fit_md,
                    "html": html,
                    "links": links,
                    "status_code": status,
                    "error": error,
                    "metadata": {"status_code": status, "error": error},
                }

            except Exception as e:
                err_str = str(e).lower()
                is_timeout = "timeout" in err_str or "wait condition failed" in err_str
                if is_timeout and attempt < len(strategies) - 1:
                    next_name = strategies[attempt + 1][0]
                    print(f"    retrying with wait_for={next_name!r}...", flush=True)
                    continue
                return {
                    "success": False,
                    "error": str(e)[:500],
                    "markdown": "", "fit_markdown": "", "html": "",
                    "links": [], "status_code": None,
                    "metadata": {"error": str(e)[:500]},
                }

    # All strategies exhausted
    return {
        "success": False,
        "error": "all crawl attempts failed",
        "markdown": "", "fit_markdown": "", "html": "",
        "links": [], "status_code": None, "metadata": {},
    }


# ═══════════════════════════════════════════════════════════════════════════
# Main Pipeline
# ═══════════════════════════════════════════════════════════════════════════

async def run_extraction_pipeline(
    urls: list[dict],  # [{url, localNumber, ...}] or just [{url}, ...]
    extraction_config: dict,
    output_path: Path,
    max_concurrent: int = 3,
    rate_limit_ms: int = 2000,
    batch_size: int = 10,
    resume: bool = False,
    max_pages: Optional[int] = None,
) -> dict:
    """Execute Crawl4AI extraction for each URL.

    Returns stats: {pages_crawled, pages_failed, fields_extracted, quality_gate_failures}
    """
    crawler_cfg = extraction_config.get("crawler_config", {})
    browser_cfg = crawler_cfg.get("browser_config", {})
    run_cfg = crawler_cfg.get("run_config", {})
    strategies = extraction_config.get("extraction_strategies", {})
    field_patterns = extraction_config.get("field_extraction_patterns", {})
    quality_gates = extraction_config.get("quality_gates", {})

    # Resume support: skip already crawled URLs
    crawled_urls: set[str] = set()
    if resume and output_path.exists():
        with open(output_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    crawled_urls.add(rec.get("source_url", ""))
                except json.JSONDecodeError:
                    pass
        print(f"[INFO] Resume mode: {len(crawled_urls)} URLs already crawled")

    # Deduplicate URLs
    seen_urls: set[str] = set()
    deduped: list[dict] = []
    for entry in urls:
        url = entry.get("url", entry.get("source_url", ""))
        if not url or url in seen_urls or url in crawled_urls:
            continue
        seen_urls.add(url)
        deduped.append(entry)

    if max_pages:
        deduped = deduped[:max_pages]

    print(f"[INFO] {len(deduped)} unique URLs to crawl "
          f"(concurrent={max_concurrent}, rate={rate_limit_ms}ms)")

    semaphore = asyncio.Semaphore(max_concurrent)
    stats = {
        "pages_crawled": 0,
        "pages_failed": 0,
        "fields_extracted": 0,
        "quality_gate_failures": 0,
        "started_at": now_eastern(),
    }

    batch: list[dict] = []
    errors: list[dict] = []

    # Process URLs in batches to avoid overwhelming the event loop
    for batch_start in range(0, len(deduped), max_concurrent * 2):
        batch_slice = deduped[batch_start:batch_start + max_concurrent * 2]
        tasks = []

        for entry in batch_slice:
            url = entry.get("url", entry.get("source_url", ""))
            local_num = entry.get("localNumber", entry.get("local_number", 0))
            task = crawl_page(url, browser_cfg, run_cfg, semaphore)
            tasks.append((entry, url, local_num, task))

        # Gather concurrently
        results = await asyncio.gather(
            *[t[3] for t in tasks],
            return_exceptions=True,
        )

        for (entry, url, local_num, _), crawl_result in zip(tasks, results):
            if isinstance(crawl_result, Exception):
                stats["pages_failed"] += 1
                errors.append({
                    "url": url,
                    "localNumber": local_num,
                    "error": str(crawl_result)[:500],
                    "timestamp": now_eastern(),
                })
                continue

            if not crawl_result["success"]:
                stats["pages_failed"] += 1
                errors.append({
                    "url": url,
                    "localNumber": local_num,
                    "error": crawl_result.get("error", "unknown_error"),
                    "status_code": crawl_result.get("status_code"),
                    "timestamp": now_eastern(),
                })
                continue

            # Quality gates
            markdown = crawl_result["markdown"]
            gate_passed, gate_reason = check_quality_gates(
                markdown, crawl_result, quality_gates,
            )
            if not gate_passed:
                stats["quality_gate_failures"] += 1
                print(f"  [GATE] {gate_reason} — {url[:80]}")
                continue

            # Strategy classification
            strategy_key = choose_strategy(url, extraction_config)

            # Determine target fields
            target_fields: list[str] | None = None
            if strategy_key and strategy_key in strategies:
                strat_def = strategies[strategy_key]
                # Collect all target_fields from target_sections
                target_fields = []
                for section in strat_def.get("target_sections", []):
                    target_fields.extend(section.get("target_fields", []))
                if not target_fields:
                    target_fields = strat_def.get("target_fields")

            # Extract fields
            extracted = extract_patterns(markdown, field_patterns, target_fields)

            # Build result
            record = build_extraction_result(
                local_number=local_num,
                source_url=url,
                raw_html=crawl_result["html"],
                markdown=markdown,
                fit_markdown=crawl_result.get("fit_markdown", ""),
                extracted=extracted,
                confidence=_assess_confidence(url, strategy_key, extracted),
                strategy=strategy_key,
                links=crawl_result.get("links", []),
                metadata=crawl_result.get("metadata"),
            )

            if extracted:
                stats["fields_extracted"] += len(extracted)

            batch.append(record)
            stats["pages_crawled"] += 1

            if len(extracted) > 0:
                print(f"  [OK] Local {local_num} — {len(extracted)} fields "
                      f"({', '.join(extracted.keys())}) — {url[:80]}")
            else:
                print(f"  [OK] Local {local_num} — no fields extracted — {url[:80]}")

            # Rate limiting
            await asyncio.sleep(rate_limit_ms / 1000.0)

        # Flush batch
        if len(batch) >= batch_size:
            save_jsonl(output_path, batch)
            print(f"  [FLUSH] {len(batch)} records written")
            batch = []

    # Final flush
    if batch:
        save_jsonl(output_path, batch)
        print(f"  [FLUSH] {len(batch)} final records written")

    # Save error log
    if errors:
        errors_path = output_path.parent / f"{output_path.stem}_errors.jsonl"
        save_jsonl(errors_path, errors)
        print(f"[INFO] {len(errors)} errors saved to {errors_path}")

    stats["ended_at"] = now_eastern()
    return stats


def _assess_confidence(url: str, strategy_key: str | None,
                       extracted: dict[str, str]) -> str:
    """Determine confidence level for extraction results."""
    url_lower = url.lower()

    # Official IBEW hall = high
    if any(d in url_lower for d in ["ibew.org/union", "ibewlocal", "ibew.org/local"]):
        return "high"

    # IBEW national page = medium
    if "ibew.org" in url_lower:
        return "medium"

    # JATC = medium (per schema config)
    if strategy_key == "jatc_page":
        return "medium"

    # Union hosting platforms = medium
    if any(d in url_lower for d in ["unionactive.com", "unionservices.com",
                                      "workingsystems.com"]):
        return "medium"

    # Few fields extracted = lower confidence
    if len(extracted) < 2:
        return "low"

    return "medium"


# ═══════════════════════════════════════════════════════════════════════════
# URL Input Sources
# ═══════════════════════════════════════════════════════════════════════════

def load_urls_from_tavily_results(path: Path) -> list[dict]:
    """Load URLs from tavily_search_results.jsonl."""
    entries: list[dict] = []
    if not path.exists():
        print(f"[WARN] Tavily results not found: {path}", file=sys.stderr)
        return entries

    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                entries.append({
                    "url": rec.get("url", ""),
                    "localNumber": rec.get("localNumber", 0),
                    "title": rec.get("title", ""),
                    "score": rec.get("score", 0),
                    "domain_category": rec.get("domain_category", ""),
                })
            except json.JSONDecodeError:
                pass

    # Sort by score descending (best URLs first)
    entries.sort(key=lambda e: e.get("score", 0), reverse=True)
    return entries


def load_urls_from_text(path: Path) -> list[dict]:
    """Load URLs from a plain text file (one per line)."""
    entries: list[dict] = []
    if not path.exists():
        print(f"[WARN] URLs file not found: {path}", file=sys.stderr)
        return entries

    with open(path, "r", encoding="utf-8") as f:
        for line_no, line in enumerate(f, 1):
            url = line.strip()
            if not url or url.startswith("#"):
                continue
            entries.append({
                "url": url,
                "localNumber": 0,  # Unknown from plain text
                "title": "",
                "score": 0,
            })

    return entries


# ═══════════════════════════════════════════════════════════════════════════
# CLI
# ═══════════════════════════════════════════════════════════════════════════

def main():
    parser = argparse.ArgumentParser(
        description="Crawl4AI extraction script for IBEW missing locals enrichment"
    )
    parser.add_argument(
        "--extraction-config", type=str,
        default=str(SHARED_DIR / "extraction_config.json"),
        help="Path to extraction_config.json",
    )
    parser.add_argument(
        "--input", type=str,
        default=str(OUTPUT_DIR / "tavily_search_results.jsonl"),
        help="Path to tavily_search_results.jsonl (input URLs)",
    )
    parser.add_argument(
        "--urls-path", type=str, default=None,
        help="Alternative: plain text file with one URL per line",
    )
    parser.add_argument(
        "--output", type=str,
        default=str(OUTPUT_DIR / "crawl4ai_extraction_results.jsonl"),
        help="Path to output JSONL file",
    )
    parser.add_argument(
        "--max-concurrent", type=int,
        default=int(os.environ.get("CRAWL4AI_MAX_CONCURRENT", "3")),
        help="Max concurrent crawls (default: 3)",
    )
    parser.add_argument(
        "--rate-limit", type=int,
        default=int(os.environ.get("CRAWL4AI_RATE_LIMIT_MS", "2000")),
        help="Delay between URL submissions in ms (default: 2000)",
    )
    parser.add_argument(
        "--batch-size", type=int, default=10,
        help="Results per flush (default: 10)",
    )
    parser.add_argument(
        "--max-pages", type=int, default=None,
        help="Max pages to crawl (default: all)",
    )
    parser.add_argument(
        "--resume", action="store_true",
        help="Skip URLs already present in output file",
    )
    parser.add_argument(
        "--dry-run", action="store_true",
        help="Show plan without executing crawls",
    )
    args = parser.parse_args()

    # ── Load extraction config ──────────────────────────────────────────
    extraction_config = load_json(Path(args.extraction_config))
    if not extraction_config:
        print(f"[FATAL] Could not load extraction config: {args.extraction_config}",
              file=sys.stderr)
        sys.exit(1)

    # ── Load input URLs ─────────────────────────────────────────────────
    if args.urls_path:
        urls = load_urls_from_text(Path(args.urls_path))
    else:
        urls = load_urls_from_tavily_results(Path(args.input))

    if not urls:
        print("[FATAL] No URLs to crawl. Run tavily_search.py first or provide --urls-path.",
              file=sys.stderr)
        sys.exit(1)

    # ── Summary ─────────────────────────────────────────────────────────
    total_urls = min(len(urls), args.max_pages or len(urls))
    print(f"\n{'='*60}")
    print(f"Crawl4AI Extraction Plan:")
    print(f"  URLs to crawl:       {len(urls)}")
    print(f"  Max pages:           {args.max_pages or 'all'}")
    print(f"  Max concurrent:      {args.max_concurrent}")
    print(f"  Rate limit:          {args.rate_limit}ms")
    print(f"  Output:              {args.output}")
    print(f"  Resume:              {args.resume}")
    print(f"  Config strategies:   {list(extraction_config.get('extraction_strategies', {}).keys())}")
    est_runtime = (total_urls / args.max_concurrent) * (args.rate_limit / 1000 + 10)
    print(f"  Est. runtime:        ~{est_runtime:.0f}s")
    print(f"{'='*60}\n")

    if args.dry_run:
        print("Sample URLs to crawl:")
        for u in urls[:10]:
            strat = choose_strategy(u["url"], extraction_config)
            print(f"  [{strat or 'default'}] Local {u.get('localNumber', '?')}: {u['url'][:100]}")
        print(f"\n[Dry run complete — no pages crawled]")
        return

    # ── Run extraction ──────────────────────────────────────────────────
    start_time = time.time()

    stats = asyncio.run(run_extraction_pipeline(
        urls=urls,
        extraction_config=extraction_config,
        output_path=Path(args.output),
        max_concurrent=args.max_concurrent,
        rate_limit_ms=args.rate_limit,
        batch_size=args.batch_size,
        resume=args.resume,
        max_pages=args.max_pages,
    ))

    elapsed = time.time() - start_time

    # ── Report ──────────────────────────────────────────────────────────
    print(f"\n{'='*60}")
    print(f"Extraction Complete ({elapsed:.1f}s)")
    print(f"  Pages crawled:          {stats['pages_crawled']}")
    print(f"  Pages failed:           {stats['pages_failed']}")
    print(f"  Fields extracted:       {stats['fields_extracted']}")
    print(f"  Quality gate failures:  {stats['quality_gate_failures']}")
    print(f"  Output:                 {args.output}")
    print(f"{'='*60}")


if __name__ == "__main__":
    main()