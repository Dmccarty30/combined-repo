#!/usr/bin/env python3
"""
Aggregation & Validation Script — Phase 3 of Missing Locals Enrichment Pipeline

Reads Crawl4AI extraction results (JSONL), aggregates per-local, cleans
duplicates, validates data quality, and outputs structured JSON + CSV.

Usage:
  python scrapers/aggregate_results.py [OPTIONS]

Inputs:
  output/crawl4ai_extraction_results.jsonl — ExtractionResult[] (one per line)

Outputs:
  output/enriched_locals.json   — Aggregated, deduplicated per-local records
  output/enriched_locals.csv    — Flat CSV for analysis
  output/validation_report.txt  — Quality metrics and issues found
"""

import argparse
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Optional

# ── Project root ──────────────────────────────────────────────────────────
PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUTPUT_DIR = PROJECT_ROOT / "output"


def load_jsonl(path: Path) -> list[dict]:
    """Load JSONL records from a file."""
    records = []
    if not path.exists():
        print(f"[WARN] No input file: {path}", file=sys.stderr)
        return records
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                records.append(json.loads(line))
            except json.JSONDecodeError as e:
                print(f"[WARN] Skipping malformed line in {path}: {e}", file=sys.stderr)
    return records


def aggregate_per_local(records: list[dict]) -> dict[int, dict]:
    """Merge extraction records per local number.

    Resolution rules:
    - Prefer higher confidence (high > medium > low)
    - Merge unique fields (different pages reveal different info)
    - For conflicting fields, keep longest / most informative value
    - Skip localNumber=0 (artifacts/unknown)
    """
    CONFIDENCE_ORDER = {"high": 3, "medium": 2, "low": 1}

    by_local: dict[int, list[dict]] = defaultdict(list)
    for r in records:
        ln = r.get("localNumber", 0)
        if ln == 0:
            continue
        by_local[ln].append(r)

    aggregated: dict[int, dict] = {}
    for ln, recs in sorted(by_local.items()):
        # Collect URLs that produced results
        source_urls = list(set(r["source_url"] for r in recs))

        # Merge fields: per-field best value + unique additions
        field_sources: dict[str, list[tuple[str, int, str]]] = defaultdict(list)
        # (value, confidence_rank, source_url)

        for r in recs:
            conf_rank = CONFIDENCE_ORDER.get(r.get("confidence", "medium"), 2)
            for field, value in r.get("extracted_fields", {}).items():
                if value and value.strip():
                    field_sources[field].append((value.strip(), conf_rank, r["source_url"]))

        merged_fields: dict[str, str] = {}
        for field, candidates in field_sources.items():
            # Sort by confidence desc, then by length desc (more detail)
            candidates.sort(key=lambda x: (x[1], len(x[0])), reverse=True)
            best_value, best_conf, best_url = candidates[0]

            # Also collect unique info from other candidates
            if len(candidates) > 1:
                # For phone/email — collect unique values
                if field in ("phone", "email", "jobLine"):
                    unique_vals = []
                    seen = set()
                    for v, _, _ in candidates:
                        if v not in seen:
                            seen.add(v)
                            unique_vals.append(v)
                    best_value = ", ".join(unique_vals[:3])

            merged_fields[field] = best_value

        aggregated[ln] = {
            "localNumber": ln,
            "source_urls": source_urls,
            "num_pages_crawled": len(recs),
            "num_fields_extracted": len(merged_fields),
            "fields": merged_fields,
            "best_confidence": max(
                CONFIDENCE_ORDER.get(r.get("confidence", "medium"), 2) for r in recs
            ),
        }

    return aggregated


def clean_data(aggregated: dict[int, dict]) -> dict[int, dict]:
    """Clean and filter aggregated records.

    - Remove obviously bad data (test values, placeholder text)
    - Flag low-quality entries for review
    - Normalize phone number formatting
    """
    BAD_PATTERNS = [
        "lorem ipsum", "placeholder", "test@", "example.com",
        "xxx-xxx-xxxx", "555-", "n/a", "none",
    ]

    cleaned: dict[int, dict] = {}
    for ln, entry in aggregated.items():
        fields = entry["fields"]
        clean_fields = {}

        for field, value in fields.items():
            value_lower = value.lower()

            # Skip obviously bad values
            if any(bp in value_lower for bp in BAD_PATTERNS):
                continue

            # Basic phone cleanup
            if field in ("phone", "jobLine") and value:
                # Strip leading "1-" if present
                value = value.removeprefix("1-").removeprefix("1 ")
                # Normalize spacing
                value = " ".join(value.split())

            # Skip very short values (likely noise)
            if len(value.strip()) < 2:
                continue

            clean_fields[field] = value

        cleaned[ln] = {
            **entry,
            "fields": clean_fields,
            "num_fields_extracted": len(clean_fields),
        }

    return cleaned


def validate(aggregated: dict[int, dict]) -> dict:
    """Validate aggregated data and produce quality metrics.

    Returns a validation report dict.
    """
    report = {
        "total_locals_enriched": len(aggregated),
        "total_fields_extracted": sum(e["num_fields_extracted"] for e in aggregated.values()),
        "per_field_coverage": {},
        "locals_with_phone": 0,
        "locals_with_email": 0,
        "locals_with_address": 0,
        "locals_with_jobLine": 0,
        "locals_with_bookSignReq": 0,
        "locals_with_resignDates": 0,
        "completeness_score": 0.0,
        "issues": [],
        "warnings": [],
    }

    all_fields = [
        "phone", "email", "address", "jobLine", "jobBoard",
        "bookSignReq", "signBook2", "resignDates", "resignProcedure",
        "referralPolicies", "website", "city", "state",
        "unionHallName", "classifications", "dispatchInfo",
        "outsideAgreements", "signResignInfo",
    ]

    field_counts = defaultdict(int)
    for ln, entry in aggregated.items():
        for field in entry["fields"]:
            field_counts[field] += 1
            if field == "phone":
                report["locals_with_phone"] += 1
            elif field == "email":
                report["locals_with_email"] += 1
            elif field == "address":
                report["locals_with_address"] += 1
            elif field == "jobLine":
                report["locals_with_jobLine"] += 1
            elif field == "bookSignReq":
                report["locals_with_bookSignReq"] += 1
            elif field == "resignDates":
                report["locals_with_resignDates"] += 1

        # Warnings
        if entry["num_fields_extracted"] < 3:
            report["warnings"].append(
                f"Local {ln}: only {entry['num_fields_extracted']} fields extracted "
                f"(potential extraction failure or low-content page)"
            )

        if entry["best_confidence"] < 2:  # low only
            report["warnings"].append(
                f"Local {ln}: all results are low confidence"
            )

    # Per-field coverage against total locals
    total_locals = max(len(aggregated), 1)
    for field in all_fields:
        count = field_counts.get(field, 0)
        report["per_field_coverage"][field] = {
            "count": count,
            "pct": round(count / total_locals * 100, 1),
        }

    # Completeness score: fraction of high-priority fields present
    critical = ["phone", "email", "address", "jobLine", "bookSignReq", "resignDates"]
    present = sum(1 for f in critical if field_counts.get(f, 0) > 0)
    report["completeness_score"] = round(present / len(critical) * 100, 1)

    return report


def export_json(aggregated: dict[int, dict], path: Path):
    """Export aggregated records as JSON."""
    records = sorted(aggregated.values(), key=lambda e: e["localNumber"])
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(records, f, indent=2, ensure_ascii=False)
    print(f"[OUTPUT] {len(records)} locals → {path}")


def export_csv(aggregated: dict[int, dict], path: Path):
    """Export aggregated records as CSV."""
    records = sorted(aggregated.values(), key=lambda e: e["localNumber"])

    # Collect all field names across all locals
    all_field_names = set()
    for r in records:
        all_field_names.update(r["fields"].keys())
    ordered_fields = sorted(all_field_names)

    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        headers = [
            "localNumber", "num_pages_crawled", "num_fields_extracted",
            "best_confidence", *ordered_fields,
        ]
        writer.writerow(headers)

        for r in records:
            row = [
                r["localNumber"],
                r["num_pages_crawled"],
                r["num_fields_extracted"],
                {3: "high", 2: "medium", 1: "low"}.get(r["best_confidence"], "unknown"),
            ]
            for f in ordered_fields:
                row.append(r["fields"].get(f, ""))
            writer.writerow(row)

    print(f"[OUTPUT] {len(records)} locals → {path}")


def export_report(report: dict, path: Path):
    """Write validation report as text."""
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = []
    lines.append("=" * 60)
    lines.append("ENRICHMENT PIPELINE VALIDATION REPORT")
    lines.append("=" * 60)
    lines.append(f"")
    lines.append(f"Locals enriched:       {report['total_locals_enriched']}")
    lines.append(f"Total fields extracted:{report['total_fields_extracted']}")
    lines.append(f"Completeness score:    {report['completeness_score']}%")
    lines.append(f"")
    lines.append(f"Critical field coverage:")
    lines.append(f"  Phone:          {report['locals_with_phone']}/{report['total_locals_enriched']}")
    lines.append(f"  Email:          {report['locals_with_email']}/{report['total_locals_enriched']}")
    lines.append(f"  Address:        {report['locals_with_address']}/{report['total_locals_enriched']}")
    lines.append(f"  Job Line:       {report['locals_with_jobLine']}/{report['total_locals_enriched']}")
    lines.append(f"  Book Sign Req:  {report['locals_with_bookSignReq']}/{report['total_locals_enriched']}")
    lines.append(f"  Resign Dates:   {report['locals_with_resignDates']}/{report['total_locals_enriched']}")
    lines.append(f"")
    lines.append(f"Field coverage detail:")
    for field, info in sorted(report["per_field_coverage"].items()):
        bar = "█" * int(info["pct"] / 10) + "░" * (10 - int(info["pct"] / 10))
        lines.append(f"  {field:<22} {bar} {info['count']:>3} ({info['pct']:>5.1f}%)")

    if report["issues"]:
        lines.append(f"\nIssues ({len(report['issues'])}):")
        for issue in report["issues"]:
            lines.append(f"  ⛔ {issue}")

    if report["warnings"]:
        lines.append(f"\nWarnings ({len(report['warnings'])}):")
        for warn in report["warnings"]:
            lines.append(f"  ⚠️  {warn}")

    lines.append("")
    lines.append("=" * 60)

    text = "\n".join(lines)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)

    print(text)
    print(f"[OUTPUT] Validation report → {path}")


# ── CLI ────────────────────────────────────────────────────────────────────


def main():
    parser = argparse.ArgumentParser(
        description="Aggregate and validate Crawl4AI extraction results"
    )
    parser.add_argument(
        "--input", type=str,
        default=str(OUTPUT_DIR / "crawl4ai_extraction_results.jsonl"),
        help="Path to crawl4ai extraction results JSONL",
    )
    parser.add_argument(
        "--json-output", type=str,
        default=str(OUTPUT_DIR / "enriched_locals.json"),
        help="Path for aggregated JSON output",
    )
    parser.add_argument(
        "--csv-output", type=str,
        default=str(OUTPUT_DIR / "enriched_locals.csv"),
        help="Path for aggregated CSV output",
    )
    parser.add_argument(
        "--report", type=str,
        default=str(OUTPUT_DIR / "validation_report.txt"),
        help="Path for validation report",
    )
    parser.add_argument(
        "--max-records", type=int, default=None,
        help="Max extraction records to process (default: all)",
    )
    args = parser.parse_args()

    # ── Load ───────────────────────────────────────────────────────────
    records = load_jsonl(Path(args.input))
    if not records:
        print("[FATAL] No extraction records found", file=sys.stderr)
        sys.exit(1)

    if args.max_records:
        records = records[:args.max_records]

    print(f"\n[INFO] Loaded {len(records)} extraction records")
    print(f"  Records with localNumber=0: {sum(1 for r in records if r.get('localNumber', 0) == 0)}")
    print(f"  Unique source URLs: {len(set(r['source_url'] for r in records))}")

    # ── Aggregate ─────────────────────────────────────────────────────
    aggregated = aggregate_per_local(records)
    print(f"\n[INFO] Aggregated into {len(aggregated)} locals")

    # ── Clean ──────────────────────────────────────────────────────────
    cleaned = clean_data(aggregated)
    removed = len(aggregated) - len(cleaned)
    if removed:
        print(f"[INFO] Removed {removed} low-quality locals during cleaning")

    # ── Validate ───────────────────────────────────────────────────────
    report = validate(cleaned)

    # ── Export ─────────────────────────────────────────────────────────
    export_json(cleaned, Path(args.json_output))
    export_csv(cleaned, Path(args.csv_output))
    export_report(report, Path(args.report))

    print(f"\nDone. Pipeline summary: Tavily → Crawl4AI → Aggregate → Validate.")


if __name__ == "__main__":
    main()
