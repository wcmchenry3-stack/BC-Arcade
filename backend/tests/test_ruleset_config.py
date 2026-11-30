"""Guards for the repository ruleset file (#3447).

Does NOT require DATABASE_URL: parses config files directly.

Every required status check in .github/rulesets/protect-main-dev.json must map
to a job in .github/workflows/ that exists on every PR into main and dev.

Not validated: the inner job names after " / " (they live in the org's reusable
workflows) and job-level `if:` conditions (a skipped job counts as passing).
"""

from __future__ import annotations

import fnmatch
import json
import pathlib
import re

import pytest
import yaml

REPO_ROOT = pathlib.Path(__file__).parent.parent.parent
RULESET = REPO_ROOT / ".github" / "rulesets" / "protect-main-dev.json"
CODEOWNERS = REPO_ROOT / ".github" / "CODEOWNERS"
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
SEP = " / "


def _ruleset() -> dict:
    return json.loads(RULESET.read_text(encoding="utf-8"))


def _required_contexts() -> list[str]:
    for rule in _ruleset()["rules"]:
        if rule["type"] == "required_status_checks":
            return [c["context"] for c in rule["parameters"]["required_status_checks"]]
    raise AssertionError("ruleset has no required_status_checks rule")


def _pr_jobs() -> dict[str, list[tuple[str, str, dict]]]:
    """Map job id and job name -> [(workflow file, job id, job dict), ...].

    Only workflows that run on every PR into main and dev: a pull_request trigger
    without paths/paths-ignore/branches-ignore, covering main and dev, whose
    activity types (when set) include synchronize or ready_for_review.
    """
    found: dict[str, list[tuple[str, str, dict]]] = {}
    for path in sorted(WORKFLOWS.glob("*.yml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        on = data.get(True, data.get("on")) or {}
        if not isinstance(on, dict) or "pull_request" not in on:
            continue
        pr = on["pull_request"] or {}
        if any(k in pr for k in ("paths", "paths-ignore", "branches-ignore")):
            continue
        branches = pr.get("branches")
        if branches is not None and not {"main", "dev"} <= set(branches):
            continue
        types = pr.get("types")
        if types is not None and not {"synchronize", "ready_for_review"} & set(types):
            continue
        for job_id, job in data["jobs"].items():
            entry = (path.name, job_id, job)
            keys = {job_id}
            if isinstance(job.get("name"), str):
                keys.add(job["name"])
            for key in keys:
                found.setdefault(key, []).append(entry)
    return found


def test_ruleset_is_valid_and_targets_main_and_dev():
    rs = _ruleset()
    assert rs["target"] == "branch"
    assert rs["enforcement"] == "active"
    assert rs["conditions"]["ref_name"]["include"] == ["refs/heads/main", "refs/heads/dev"]
    types = {r["type"] for r in rs["rules"]}
    assert {"deletion", "non_fast_forward", "pull_request", "required_status_checks"} <= types


def test_required_contexts_are_unique_and_nonempty():
    contexts = _required_contexts()
    assert contexts
    assert len(contexts) == len(set(contexts))


@pytest.mark.parametrize("context", _required_contexts())
def test_required_check_maps_to_always_on_pr_job(context: str):
    jobs = _pr_jobs()
    lead = context.split(SEP, 1)[0]
    matches = jobs.get(lead, [])
    assert matches, f"{context!r}: no job id or name {lead!r} in an always-on PR workflow"
    assert len(matches) == 1, f"{context!r} is ambiguous: {lead!r} matches {matches!r}"
    _, job_id, job = matches[0]
    assert job.get("continue-on-error") is not True, f"{context!r} is continue-on-error"
    if SEP in context:
        assert "uses" in job, f"{context!r} has an inner name but {job_id!r} has no uses:"
    else:
        assert (
            "uses" not in job
        ), f"{context!r} has no inner name but {job_id!r} uses a reusable workflow"


def test_bypass_actors_are_repository_roles_via_pull_request():
    actors = _ruleset()["bypass_actors"]
    # Only the built-in Repository admin role (id 5) may bypass.
    assert {a["actor_id"] for a in actors} == {5}
    for actor in actors:
        assert actor["actor_type"] == "RepositoryRole"
        assert actor["bypass_mode"] == "pull_request"


def test_codeowners_has_default_owner():
    lines = [
        ln.split()
        for ln in CODEOWNERS.read_text(encoding="utf-8").splitlines()
        if ln.strip() and not ln.lstrip().startswith("#")
    ]
    assert any(parts[0] == "*" and len(parts) >= 2 for parts in lines)
    assert all(owner.startswith("@") for parts in lines for owner in parts[1:])


# --- protect-nightly-tags.json (#4068) ---------------------------------------------------------

NIGHTLY_TAGS_RULESET = REPO_ROOT / ".github" / "rulesets" / "protect-nightly-tags.json"
GITHUB_ACTIONS_APP_ID = 15368  # the "GitHub Actions" GitHub App (github-actions[bot])
REPO_ADMIN_ROLE_ID = 5


def _nightly_tags() -> dict:
    return json.loads(NIGHTLY_TAGS_RULESET.read_text(encoding="utf-8"))


def test_nightly_tag_ruleset_targets_nightly_tags():
    rs = _nightly_tags()
    assert rs["target"] == "tag"
    assert rs["enforcement"] == "active"
    assert rs["conditions"]["ref_name"]["include"] == ["refs/tags/nightly/*"]


def test_nightly_tag_ruleset_blocks_creation_update_and_deletion():
    types = {r["type"] for r in _nightly_tags()["rules"]}
    assert {"creation", "update", "deletion"} <= types


def test_nightly_tag_ruleset_bypass_is_actions_and_admins_only():
    actors = {(a["actor_type"], a["actor_id"]): a for a in _nightly_tags()["bypass_actors"]}
    assert set(actors) == {
        ("Integration", GITHUB_ACTIONS_APP_ID),
        ("RepositoryRole", REPO_ADMIN_ROLE_ID),
    }
    assert all(a["bypass_mode"] == "always" for a in actors.values())


def test_nightly_workflow_moves_the_protected_tag():
    # Every tag ref nightly.yml pushes must match the ruleset's include patterns and
    # none of its exclude patterns.
    text = (WORKFLOWS / "nightly.yml").read_text(encoding="utf-8")
    refs = set(re.findall(r"git push\b[^\n]*?(refs/tags/[\w./-]+)", text))
    assert refs, "nightly.yml pushes no tag ref"
    cond = _nightly_tags()["conditions"]["ref_name"]
    for ref in refs:
        assert any(fnmatch.fnmatchcase(ref, p) for p in cond["include"]), ref
        assert not any(fnmatch.fnmatchcase(ref, p) for p in cond["exclude"]), ref
