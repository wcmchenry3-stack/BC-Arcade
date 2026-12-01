"""Structure checks for .github/workflows/nightly-infra-retry.yml (#4119)."""

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ROOT / ".github" / "workflows"
TEXT = (WORKFLOWS / "nightly-infra-retry.yml").read_text()
WF = yaml.safe_load(TEXT)
NIGHTLY = yaml.safe_load((WORKFLOWS / "nightly.yml").read_text())
JOB = WF["jobs"]["retry"]


def test_trigger_is_workflow_run_of_the_nightly():
    on = WF[True]  # PyYAML parses the key `on` as True
    assert list(on) == ["workflow_run"]
    assert on["workflow_run"]["workflows"] == [NIGHTLY["name"]]
    assert on["workflow_run"]["types"] == ["completed"]


def test_permissions_are_minimal():
    assert WF["permissions"] == {}
    assert JOB["permissions"] == {"actions": "write", "contents": "read"}
    assert list(WF["jobs"]) == ["retry"]


def test_guard_checks_conclusion_attempt_and_branch():
    cond = " ".join(JOB["if"].split())
    assert "github.event.workflow_run.conclusion == 'failure'" in cond
    assert "github.event.workflow_run.run_attempt == 1" in cond
    assert "github.event.workflow_run.head_branch == github.event.repository.default_branch" in cond
    assert JOB["timeout-minutes"] == 5
    assert JOB["runs-on"] == "ubuntu-latest"


def test_checkout_is_default_branch_not_the_triggering_sha():
    checkout = next(
        s for s in JOB["steps"] if str(s.get("uses", "")).startswith("actions/checkout")
    )
    assert "ref" not in checkout["with"]
    assert checkout["with"]["persist-credentials"] is False
    assert checkout["with"]["sparse-checkout"] == "tools/nightly"
    assert "head_sha" not in TEXT


def test_no_secrets_and_no_expressions_in_run_bodies():
    assert "secrets." not in TEXT
    for step in JOB["steps"]:
        assert "${{" not in step.get("run", ""), step.get("name")


def test_rerun_only_when_decided():
    step = next(s for s in JOB["steps"] if "rerun-failed-jobs" in s.get("run", ""))
    assert step["if"] == "steps.decide.outputs.retry == 'true'"
