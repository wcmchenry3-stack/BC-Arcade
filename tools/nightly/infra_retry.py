#!/usr/bin/env python3
"""Decide whether a red nightly run should be re-run once because of runner capacity (#4119).

Usage (from the repo root, as .github/workflows/nightly-infra-retry.yml runs it):

    python3 tools/nightly/infra_retry.py --conclusion failure --run-attempt 1 \\
        --head-branch dev --default-branch dev --jobs jobs.json

``jobs.json`` is a JSON list of job objects: the ``jobs`` array of
``GET /repos/{owner}/{repo}/actions/runs/{id}/attempts/{attempt}/jobs``.

Prints ``key=value`` lines for ``$GITHUB_OUTPUT`` and nothing else on stdout:

- ``retry``: ``true`` or ``false``.
- ``reason``: one line saying why.

Retry only when all of these hold:

1. the run's conclusion is ``failure``;
2. it is attempt 1 (the loop guard: a re-run is never re-run);
3. it ran on the default branch;
4. at least one job ended ``failure``, ``cancelled`` or ``timed_out``;
5. EVERY such job never acquired a runner: ``cancelled``, no runner id or name, and no steps.
   That is how GitHub reports a job it never gave a (macOS) runner. Any failed or cancelled job
   that got a runner or ran a step is a real failure and is not retried.

Skipped, successful and neutral jobs are ignored. Stdlib only.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

BAD_CONCLUSIONS = frozenset({"failure", "cancelled", "timed_out"})


def never_got_runner(job: dict) -> bool:
    """True for a job GitHub cancelled before assigning it a runner or running a step."""
    return (
        job.get("conclusion") == "cancelled"
        and not job.get("runner_id")
        and not job.get("runner_name")
        and not job.get("steps")
    )


def decide(
    conclusion: str,
    run_attempt: int,
    head_branch: str,
    default_branch: str,
    jobs: list[dict],
) -> tuple[bool, str]:
    """Apply the rules in the module docstring. Returns ``(retry, reason)``."""
    if conclusion != "failure":
        return False, f"run conclusion is {conclusion or 'unknown'}, not failure"
    if run_attempt != 1:
        return False, f"run attempt {run_attempt}: only attempt 1 is retried"
    if not default_branch or head_branch != default_branch:
        return False, f"branch {head_branch or 'unknown'} is not the default branch"
    bad = [j for j in jobs if isinstance(j, dict) and j.get("conclusion") in BAD_CONCLUSIONS]
    if not bad:
        return False, "no failed, cancelled or timed-out job found"
    real = [j for j in bad if not never_got_runner(j)]
    if real:
        names = ", ".join(str(j.get("name") or "?") for j in real)
        return False, f"real failure, not retried: {names}"
    names = ", ".join(str(j.get("name") or "?") for j in bad)
    return True, f"only jobs that never got a runner failed: {names}"


def outputs(retry: bool, reason: str) -> list[str]:
    reason = " ".join(reason.split())  # one line: safe for $GITHUB_OUTPUT
    return [f"retry={'true' if retry else 'false'}", f"reason={reason}"]


def _load_jobs(path: str) -> list[dict]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise TypeError("jobs file must hold a JSON list")
    return [item for item in data if isinstance(item, dict)]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--conclusion", required=True)
    parser.add_argument("--run-attempt", required=True, type=int)
    parser.add_argument("--head-branch", required=True)
    parser.add_argument("--default-branch", required=True)
    parser.add_argument("--jobs", required=True, help="JSON list of the run's jobs")
    args = parser.parse_args(argv)
    try:
        jobs = _load_jobs(args.jobs)
    except (OSError, ValueError, TypeError) as exc:
        # Fail closed: an unreadable jobs list never triggers a re-run.
        print("\n".join(outputs(False, f"jobs unreadable: {exc}")))
        return 0
    retry, reason = decide(
        args.conclusion, args.run_attempt, args.head_branch, args.default_branch, jobs
    )
    print("\n".join(outputs(retry, reason)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
