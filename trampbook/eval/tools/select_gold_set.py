#!/usr/bin/env python3
"""Build stratified 28-board gold manifest from classified-boards.json."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
CL_PATH = REPO / "classified-boards.json"
OUT = REPO / "eval" / "gold" / "manifest.json"
DRAFT = REPO / "eval" / "gold" / "manifest.draft.md"

# Stratified seed locals (platform verified at write-time against classified-boards)
# Adjustments from plan seeds when catalog platform disagrees.
SELECTION = [
    # UnionActive easy (public job-ish pages)
    {"localNumber": 6, "bucket": "UnionActive_easy", "role": "train", "note": "Dispatch procedures UA"},
    {"localNumber": 8, "bucket": "UnionActive_easy", "role": "train", "note": "Referral UA"},
    {"localNumber": 44, "bucket": "UnionActive_easy", "role": "train", "note": "Employment Opportunities UA"},
    {"localNumber": 57, "bucket": "UnionActive_easy", "role": "holdout", "note": "jobcalls_view.cfm holdout"},
    # UnionActive harder / sparse / private_view style
    {"localNumber": 14, "bucket": "UnionActive_hard", "role": "train", "note": "private_view_page — auth detection probe"},
    {"localNumber": 73, "bucket": "UnionActive_hard", "role": "train", "note": "private_view Dispatch/Jobs"},
    # WorkingSystems
    {"localNumber": 77, "bucket": "WorkingSystems", "role": "train", "note": "public contentonly=T canonical"},
    {"localNumber": 80, "bucket": "WorkingSystems", "role": "train", "note": "semi_public workeropenjobs"},
    {"localNumber": 84, "bucket": "WorkingSystems", "role": "holdout", "note": "WS holdout Atlanta"},
    {"localNumber": 400, "bucket": "WorkingSystems", "role": "train", "note": "WS semi_public"},
    # WSI JobRef (semi_public — include for parser fairness; flag competitively_scored)
    {"localNumber": 5, "bucket": "WSI_JobRef", "role": "train", "note": "jobrefisapi Pittsburgh"},
    {"localNumber": 25, "bucket": "WSI_JobRef", "role": "train", "note": "jobref.dll Long Island"},
    {"localNumber": 34, "bucket": "WSI_JobRef", "role": "holdout", "note": "WSI holdout Bartonville"},
    # Custom/WordPress
    {"localNumber": 48, "bucket": "Custom_WordPress", "role": "train", "note": "dispatchers-report"},
    {"localNumber": 111, "bucket": "Custom_WordPress", "role": "train", "note": "ibew111 dispatch"},
    {"localNumber": 226, "bucket": "Custom_WordPress", "role": "holdout", "note": "jobsandresigns holdout"},
    # Custom/Static
    {"localNumber": 20, "bucket": "Custom_Static", "role": "train", "note": "ibew20 job-calls"},
    {"localNumber": 66, "bucket": "Custom_Static", "role": "train", "note": "ibew66 jobcalls"},
    {"localNumber": 146, "bucket": "Custom_Static", "role": "holdout", "note": "ibew146 holdout"},
    # Unknown/Custom + known-job sites from adjacent families used as unknowns
    {"localNumber": 3, "bucket": "Unknown_Custom", "role": "train", "note": "Local 3 portal — may be empty/auth"},
    {"localNumber": 9, "bucket": "Unknown_Custom", "role": "train", "note": "ibew9 unknown layout"},
    {"localNumber": 429, "bucket": "Unknown_Custom", "role": "train", "note": "viewJobs custom"},
    {"localNumber": 141, "bucket": "Unknown_Custom", "role": "train", "note": "WordPress/Webflow opencallouts (bucketed unknown/custom layout family)"},
    # UnionWorx SPA
    {"localNumber": 295, "bucket": "UnionWorx", "role": "train", "note": "unionworx SPA job-calls"},
    {"localNumber": 553, "bucket": "UnionWorx", "role": "holdout", "note": "unionworx holdout"},
    # Google Sheets
    {"localNumber": 379, "bucket": "Google_Sheets", "role": "train", "note": "public_readonly sheet"},
    # Empty-board controls — boards that often have zero open calls / policy-only
    # Preference: real catalog public boards used as empty-controls; annotate after freeze.
    {"localNumber": 13, "bucket": "Empty_control", "role": "train", "note": "referral policy page — expect empty job listings"},
    {"localNumber": 176, "bucket": "Empty_control", "role": "train", "note": "referral system page — expect empty job listings"},
]


def main() -> None:
    boards = json.loads(CL_PATH.read_text(encoding="utf-8"))
    idx = {int(b["localNumber"]): b for b in boards}

    missing = [s["localNumber"] for s in SELECTION if s["localNumber"] not in idx]
    if missing:
        raise SystemExit(f"Locals not in classified-boards.json: {missing}")

    if len(SELECTION) != 28:
        raise SystemExit(f"Expected 28 seeds, got {len(SELECTION)}")

    out_boards = []
    bucket_counts: dict[str, int] = {}
    for seed in SELECTION:
        b = idx[seed["localNumber"]]
        access = b.get("access") or "unknown"
        # Competitive scoring rule
        auth_walled = access in (
            "members_only",
            "login_required",
            "login_required_for_full",
        ) or "private_view_page" in (b.get("jobBoardUrl") or "")
        competitively_scored = (not auth_walled) and access not in ("members_only",)

        entry = {
            "localNumber": int(b["localNumber"]),
            "city": b.get("city") or "",
            "state": b.get("state") or "",
            "jobBoardUrl": b.get("jobBoardUrl") or "",
            "platform": b.get("platform") or "",
            "siteType": b.get("siteType") or "",
            "access": access,
            "scrapeMethod": b.get("scrapeMethod") or "",
            "renderMethod": b.get("renderMethod") or "",
            "notes_catalog": b.get("notes") or "",
            "bucket": seed["bucket"],
            "role": seed["role"],  # train | holdout
            "gold_note": seed["note"],
            "authWalled_expected": auth_walled,
            "competitively_scored": competitively_scored,
            "html_path": f"eval/gold/html/{b['localNumber']}.html",
            "labels_path": f"eval/gold/labels/{b['localNumber']}.jsonl",
            "meta_path": f"eval/gold/meta/{b['localNumber']}.json",
            "label_status": "pending",  # pending | draft | reviewed | frozen
            "html_status": "pending",
        }
        out_boards.append(entry)
        bucket_counts[seed["bucket"]] = bucket_counts.get(seed["bucket"], 0) + 1

    holdout = [b["localNumber"] for b in out_boards if b["role"] == "holdout"]
    manifest = {
        "version": "v2026-07-22",
        "frozen_at": None,  # set when HTML+labels Gatekeeper-freezes
        "created_at": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "workspace": str(REPO),
        "source_catalog": "classified-boards.json",
        "source_catalog_alt": "ibew-job-boards-catalog.json",
        "target_size": 28,
        "actual_size": len(out_boards),
        "bucket_counts": bucket_counts,
        "holdout_locals": holdout,
        "label_convention": {
            "lane": "A",
            "schema": "shared/jobListingSchema.ts",
            "empty_text": "",
            "empty_number": 0,
            "empty_boolean": False,
            "timezone": "America/New_York",
            "forbidden_sentinels": ["null", "N/A", "TBD", "Unknown"],
        },
        "scoring_rules": {
            "exclude_from_competitive_if_authWalled": True,
            "exclude_ibew_national_as_per_local_source": True,
            "modes": ["frozen_html", "live"],
        },
        "boards": out_boards,
        "status": "draft_selection",  # draft_selection → html_frozen → labels_draft → labels_reviewed → frozen
        "criteria_hash": None,
    }

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# Gold set draft",
        "",
        f"Created: {manifest['created_at']}",
        f"Size: {manifest['actual_size']}",
        f"Holdout: {holdout}",
        "",
        "| Local | Bucket | Role | Platform | Access | URL |",
        "|------:|--------|------|----------|--------|-----|",
    ]
    for b in out_boards:
        lines.append(
            f"| {b['localNumber']} | {b['bucket']} | {b['role']} | {b['platform']} | {b['access']} | `{b['jobBoardUrl'][:70]}` |"
        )
    DRAFT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {OUT} ({len(out_boards)} boards)")
    print(f"Buckets: {bucket_counts}")
    print(f"Holdout: {holdout}")


if __name__ == "__main__":
    main()
