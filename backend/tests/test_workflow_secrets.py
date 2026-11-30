"""Workflow secret hygiene (#4068): no blanket `secrets: inherit`.

Does NOT require DATABASE_URL: parses workflow files directly. A reusable workflow
receives only the secrets it needs, passed by name.
"""

from __future__ import annotations

import pathlib

import yaml

WORKFLOWS = pathlib.Path(__file__).parent.parent.parent / ".github" / "workflows"

# call site (workflow file, job id) -> why it still inherits. Only for a callee that reads a
# secret it does not declare under workflow_call.secrets (an explicit map is then rejected);
# fix the callee in wcmchenry3-stack/.github and remove the entry.
INHERIT_EXCEPTIONS = {
    ("ci.yml", "backend-health"): "callee reads undeclared BACKEND_HEALTH_PROBE_TOKEN",
}

EXPO_ONLY = {"EXPO_PUBLIC_API_URL": "${{ secrets.EXPO_PUBLIC_API_URL }}"}


def _call_sites():
    for path in sorted(WORKFLOWS.glob("*.yml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        for job_id, job in data["jobs"].items():
            if "uses" in job:
                yield path.name, job_id, job


def test_no_secrets_inherit_outside_documented_exceptions():
    offenders = {
        (f, j)
        for f, j, job in _call_sites()
        if job.get("secrets") == "inherit" and (f, j) not in INHERIT_EXCEPTIONS
    }
    assert not offenders, f"secrets: inherit at {sorted(offenders)}"


def test_inherit_exceptions_are_still_needed():
    live = {(f, j) for f, j, job in _call_sites() if job.get("secrets") == "inherit"}
    assert set(INHERIT_EXCEPTIONS) == live


def test_build_checks_pass_only_expo_public_api_url():
    seen = 0
    for f, j, job in _call_sites():
        if (
            job["uses"]
            .split("/")[-1]
            .startswith(("called-ios-build-check", "called-android-build-check"))
        ):
            seen += 1
            assert job.get("secrets") == EXPO_ONLY, f"{f}:{j}"
    assert seen == 4  # ci.yml and nightly.yml, iOS and Android


def test_test_python_passes_only_its_declared_secrets():
    jobs = [job for _, _, job in _call_sites() if "called-test-python" in job["uses"]]
    assert jobs
    for job in jobs:
        assert set(job["secrets"]) == {"DATABASE_URL", "JWT_PRIVATE_KEY", "JWT_PUBLIC_KEY"}


def test_secretless_callees_get_no_secrets():
    for f, j, job in _call_sites():
        if any(n in job["uses"] for n in ("called-lint-", "called-cve-", "called-secret-scan")):
            assert "secrets" not in job, f"{f}:{j}"
