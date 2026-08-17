#!/usr/bin/env python3
"""Seed swarm queue + status after P0 bootstrap."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
READY = REPO / "swarm" / "queue" / "ready"
STATUS = REPO / "swarm" / "status" / "swarm_status.json"
HASH_PATH = REPO / "eval" / "criteria_hash.txt"


def now() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def task(
    task_id: str,
    type_: str,
    priority: str,
    gate: str,
    depends_on: list[str],
    inputs: dict,
    outputs_expected: list[str],
    assignee_role: str,
    timebox_min: int,
    parallelizable: bool,
    objective: str,
) -> dict:
    return {
        "task_id": task_id,
        "type": type_,
        "priority": priority,
        "gate": gate,
        "depends_on": depends_on,
        "inputs": inputs,
        "outputs_expected": outputs_expected,
        "attempt": 0,
        "max_attempts": 3,
        "status": "ready",
        "assignee_role": assignee_role,
        "timebox_min": timebox_min,
        "parallelizable": parallelizable,
        "objective": objective,
        "enqueued_at": now(),
    }


def main() -> None:
    READY.mkdir(parents=True, exist_ok=True)
    criteria_hash = (
        HASH_PATH.read_text(encoding="utf-8").strip()
        if HASH_PATH.is_file()
        else "sha256:MISSING"
    )

    tasks = [
        task(
            "P0.9-label-unionactive-easy",
            "gold_label",
            "P0",
            "G_gold_ready",
            ["P0.11"],
            {
                "locals": [6, 8, 44, 57],
                "mode": "frozen_html",
                "criteria_hash": criteria_hash,
                "adapter_hint": "unionactive",
            },
            [
                "eval/gold/labels/6.jsonl",
                "eval/gold/labels/8.jsonl",
                "eval/gold/labels/44.jsonl",
                "eval/gold/labels/57.jsonl",
            ],
            "Gold Curator",
            90,
            True,
            "Draft Lane A gold labels for UnionActive easy boards from frozen HTML (OpenJob parse + human/agent review).",
        ),
        task(
            "P0.9-label-workingsystems",
            "gold_label",
            "P0",
            "G_gold_ready",
            ["P0.11"],
            {
                "locals": [77, 80, 84, 400],
                "mode": "frozen_html",
                "criteria_hash": criteria_hash,
                "adapter_hint": "workingsystems",
            },
            [
                "eval/gold/labels/77.jsonl",
                "eval/gold/labels/80.jsonl",
                "eval/gold/labels/84.jsonl",
                "eval/gold/labels/400.jsonl",
            ],
            "Gold Curator",
            90,
            True,
            "Draft gold labels for WorkingSystems boards from frozen HTML.",
        ),
        task(
            "P0.9-label-empty-controls",
            "gold_label",
            "P0",
            "G_gold_ready",
            ["P0.11"],
            {
                "locals": [13, 176],
                "mode": "frozen_html",
                "criteria_hash": criteria_hash,
                "expect_empty": True,
            },
            [
                "eval/gold/labels/13.jsonl",
                "eval/gold/labels/176.jsonl",
                "eval/gold/meta/13.json",
                "eval/gold/meta/176.json",
            ],
            "Gold Curator",
            30,
            True,
            "Confirm empty-control boards (referral-only): 0 listings, empty_board=true, no fabrications.",
        ),
        task(
            "P0.10-second-pass-review",
            "gold_label",
            "P0",
            "G_gold_ready",
            ["P0.9-label-unionactive-easy", "P0.9-label-workingsystems", "P0.9-label-empty-controls"],
            {"sample_pct": 20, "criteria_hash": criteria_hash},
            ["eval/gold/review_checklist.md", "eval/gold/manifest_runtime.json"],
            "Referee",
            120,
            False,
            "Second-pass CRITICAL field review + holdout integrity check before G_gold_ready.",
        ),
        task(
            "P1.1-baseline-harness",
            "baseline_build",
            "P0",
            "G_baseline_harness",
            ["P0.11"],
            {
                "criteria_hash": criteria_hash,
                "entry": "eval/tools/run_baseline_adapters.ts",
                "modes": ["frozen_html", "live"],
            },
            [
                "eval/tools/run_baseline_adapters.ts",
                "eval/runs/baseline/harness_smoke/listings.jsonl",
                "eval/runs/baseline/harness_smoke/metrics.json",
            ],
            "Baseline Runner",
            120,
            False,
            "Implement run_baseline_adapters.ts CLI: load catalog, frozen HTML mode, unit adapters, validate JSONL.",
        ),
        task(
            "P1.1b-env-ts-toolchain",
            "env_bootstrap",
            "P0",
            "G_env",
            [],
            {
                "note": "pnpm broken on host; use npm/npx; add scrapers/** to tsconfig or tsx-only path",
                "criteria_hash": criteria_hash,
            },
            [
                "eval/reports/env_check.json",
                "eval/reports/ts_smoke.json",
            ],
            "Baseline Runner",
            45,
            True,
            "Restore TS toolchain: npm/npx tsx smoke on shared schema + scrapers/catalog + adapters/base; document pnpm deviation.",
        ),
        task(
            "P1.4-baseline-frozen-unionactive",
            "baseline_run",
            "P0",
            "G_baseline_complete",
            ["P1.1-baseline-harness"],
            {
                "unit": "unionactive",
                "mode": "frozen_html",
                "gold_manifest": "eval/gold/manifest.json",
                "criteria_hash": criteria_hash,
            },
            [
                "eval/runs/baseline/unionactive/<run_id>/listings.jsonl",
                "eval/runs/baseline/unionactive/<run_id>/metrics.json",
                "eval/runs/baseline/unionactive/<run_id>/grade.json",
            ],
            "Baseline Runner",
            60,
            True,
            "Frozen-html baseline run for UnionActive gold boards.",
        ),
        task(
            "P1.4-baseline-frozen-workingsystems",
            "baseline_run",
            "P0",
            "G_baseline_complete",
            ["P1.1-baseline-harness"],
            {
                "unit": "workingsystems",
                "mode": "frozen_html",
                "gold_manifest": "eval/gold/manifest.json",
                "criteria_hash": criteria_hash,
            },
            [
                "eval/runs/baseline/workingsystems/<run_id>/listings.jsonl",
                "eval/runs/baseline/workingsystems/<run_id>/metrics.json",
                "eval/runs/baseline/workingsystems/<run_id>/grade.json",
            ],
            "Baseline Runner",
            60,
            True,
            "Frozen-html baseline run for WorkingSystems gold boards.",
        ),
        task(
            "P1.4-baseline-frozen-wsijobref",
            "baseline_run",
            "P0",
            "G_baseline_complete",
            ["P1.1-baseline-harness"],
            {
                "unit": "wsijobref",
                "mode": "frozen_html",
                "gold_manifest": "eval/gold/manifest.json",
                "criteria_hash": criteria_hash,
            },
            [
                "eval/runs/baseline/wsijobref/<run_id>/listings.jsonl",
                "eval/runs/baseline/wsijobref/<run_id>/metrics.json",
            ],
            "Baseline Runner",
            45,
            True,
            "Frozen-html baseline for WSI JobRef (semi_public; parse fairness).",
        ),
        task(
            "P1.4-baseline-frozen-generic-static-wp",
            "baseline_run",
            "P0",
            "G_baseline_complete",
            ["P1.1-baseline-harness"],
            {
                "unit": "generic",
                "mode": "frozen_html",
                "buckets": ["Custom_Static", "Custom_WordPress", "Unknown_Custom", "Empty_control"],
                "criteria_hash": criteria_hash,
            },
            ["eval/runs/baseline/generic/<run_id>/listings.jsonl"],
            "Baseline Runner",
            90,
            True,
            "Frozen-html baseline generic/static/wordpress/unknown + empty controls.",
        ),
        task(
            "P1.7-baseline-monolith-shim",
            "baseline_run",
            "P1",
            "G_baseline_complete",
            ["P1.1-baseline-harness"],
            {
                "unit": "monolith",
                "engine": "server/jobCallsScraper.ts",
                "mode": "frozen_html",
                "criteria_hash": criteria_hash,
            },
            [
                "eval/tools/run_monolith_shim.ts",
                "eval/runs/baseline/monolith/<run_id>/listings.jsonl",
            ],
            "Baseline Runner",
            120,
            False,
            "Normalization shim: JobCall → NormalizedJobListing; gold frozen run.",
        ),
        task(
            "P1.9-score-baseline-leaderboard",
            "grade",
            "P0",
            "G_baseline_complete",
            [
                "P1.4-baseline-frozen-unionactive",
                "P1.4-baseline-frozen-workingsystems",
                "P1.4-baseline-frozen-wsijobref",
                "P1.4-baseline-frozen-generic-static-wp",
            ],
            {"criteria_hash": criteria_hash, "scorer": "eval/tools/score_rubric.py"},
            [
                "eval/reports/leaderboard_baseline.json",
                "eval/tools/score_rubric.py",
                "eval/tools/validate_jsonl.py",
            ],
            "Grader",
            90,
            False,
            "Implement scorers and produce baseline leaderboard under frozen criteria_hash.",
        ),
        task(
            "P2-H0-hybrid-core-scaffold",
            "hybrid_build",
            "P0",
            "G_hybrid_built",
            ["P0.11"],
            {
                "criteria_hash": criteria_hash,
                "python": r"C:\Users\david\.venv\Scripts\python.exe",
                "ref": r"C:\Users\david\IBEW_Tramp_Guide\scripts\hybrid_pipeline.py",
            },
            [
                "scripts/hybrid/core/config.py",
                "scripts/hybrid/core/map.py",
                "scripts/hybrid/core/identify.py",
                "scripts/hybrid/core/extract.py",
                "scripts/hybrid/core/normalize.py",
                "scripts/hybrid/normalize/to_normalized_job_listing.py",
            ],
            "Hybrid Builder",
            180,
            True,
            "Scaffold hybrid core: Map→Identify→Extract; Lane A normalize (no Lane C N/A sentinels).",
        ),
        task(
            "P2-H2-profiles-primary",
            "hybrid_build",
            "P0",
            "G_hybrid_built",
            ["P2-H0-hybrid-core-scaffold"],
            {
                "profiles": [
                    "unionactive_table",
                    "workingsystems",
                    "wsijobref",
                    "generic",
                    "google_sheets",
                ],
                "criteria_hash": criteria_hash,
            },
            [
                "scripts/hybrid/profiles/unionactive_table.json",
                "scripts/hybrid/profiles/workingsystems.json",
                "scripts/hybrid/profiles/wsijobref.json",
                "scripts/hybrid/profiles/generic.json",
                "scripts/hybrid/profiles/google_sheets.json",
            ],
            "Hybrid Builder",
            180,
            True,
            "Build primary CSS extraction profiles for gold platform families.",
        ),
        task(
            "GK-G_env-review",
            "gate_review",
            "P0",
            "G_env",
            ["P1.1b-env-ts-toolchain"],
            {
                "evidence": [
                    "eval/reports/env_check.json",
                    "eval/reports/ts_smoke.json",
                ]
            },
            ["eval/reports/gate_report.json", "swarm/status/swarm_status.json"],
            "Gatekeeper",
            30,
            False,
            "Gatekeeper-only: PASS/FAIL G_env with documented deviations (crawl4ai .venv, pnpm).",
        ),
        task(
            "GK-G_criteria_frozen-review",
            "gate_review",
            "P0",
            "G_criteria_frozen",
            [],
            {
                "evidence": [
                    "eval/rubric.md",
                    "eval/criteria_hash.txt",
                    "eval/CRITERIA_SOURCES.md",
                    "eval/gold/manifest.json",
                ],
                "criteria_hash": criteria_hash,
            },
            ["eval/reports/gate_report.json"],
            "Gatekeeper",
            20,
            False,
            "Gatekeeper-only: confirm criteria_hash stable and lane conflict doc signed.",
        ),
    ]

    for t in tasks:
        path = READY / f"{t['task_id']}.json"
        path.write_text(json.dumps(t, indent=2) + "\n", encoding="utf-8")
        print(f"ready: {path.name}")

    # Mark completed P0 scaffolding tasks in status (implemented this session)
    status = {
        "updated_at": now(),
        "phase": "P0",
        "criteria_hash": criteria_hash,
        "workspace": str(REPO),
        "gates": {
            "G_env": {
                "status": "IN_PROGRESS",
                "evidence": ["eval/reports/env_check.json"],
                "blockers": [
                    "pnpm broken (use npm/npx)",
                    "pnpm run check/test not verified this session",
                    "crawl4ai lives in .venv not hermes-agent venv",
                ],
            },
            "G_criteria_frozen": {
                "status": "IN_PROGRESS",
                "evidence": [
                    "eval/rubric.md",
                    "eval/criteria_hash.txt",
                    "eval/CRITERIA_SOURCES.md",
                    "eval/gold/manifest.json",
                ],
                "note": "artifacts ready; Gatekeeper must flip PASS",
            },
            "G_gold_ready": {
                "status": "IN_PROGRESS",
                "evidence": [
                    "eval/gold/manifest.json",
                    "eval/gold/html/",
                    "eval/gold/html_freeze_meta.json",
                ],
                "blockers": ["labels pending for most boards", "second-pass review not done"],
            },
            "G_baseline_harness": {"status": "PENDING"},
            "G_baseline_complete": {"status": "PENDING"},
            "G_hybrid_built": {"status": "PENDING"},
            "G_hybrid_eval_complete": {"status": "PENDING"},
            "G_compare_complete": {"status": "PENDING"},
            "G_winners_verified": {"status": "PENDING"},
            "G_docs_updated": {"status": "PENDING"},
            "G_release_ready": {"status": "PENDING"},
        },
        "completed_tasks": [
            {
                "task_id": "P0.1",
                "objective": "Scaffold eval/swarm/scripts/hybrid/output trees",
                "at": now(),
            },
            {
                "task_id": "P0.2",
                "objective": "Write eval/rubric.md from §3",
                "at": now(),
            },
            {
                "task_id": "P0.3",
                "objective": "CRITERIA_SOURCES.md",
                "at": now(),
            },
            {
                "task_id": "P0.4",
                "objective": "compute_criteria_hash.py + freeze token",
                "at": now(),
            },
            {
                "task_id": "P0.5",
                "objective": "env_check.json (partial)",
                "at": now(),
            },
            {
                "task_id": "P0.7",
                "objective": "Select 28 gold boards",
                "at": now(),
            },
            {
                "task_id": "P0.8",
                "objective": "Freeze 28/28 gold HTML snapshots",
                "at": now(),
            },
            {
                "task_id": "P0.11-partial",
                "objective": "Selection freeze + criteria_hash (labels still open)",
                "at": now(),
            },
        ],
        "ready_queue_count": len(tasks),
        "notes": [
            "Builders ≠ Graders ≠ Gatekeeper",
            "Lane A empty-string sentinels; wage NOT in dedup key",
            "Hybrid method mandatory for replacements",
        ],
    }
    STATUS.parent.mkdir(parents=True, exist_ok=True)
    STATUS.write_text(json.dumps(status, indent=2) + "\n", encoding="utf-8")
    print(f"status: {STATUS} ready_tasks={len(tasks)}")


if __name__ == "__main__":
    main()
