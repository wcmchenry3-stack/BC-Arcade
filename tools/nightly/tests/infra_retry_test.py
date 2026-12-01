"""pytest suite for tools/nightly/infra_retry.py (#4119): re-run a night that lost its runner."""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parent / "infra_retry.py"
_spec = importlib.util.spec_from_file_location("nightly_infra_retry", SCRIPT)
infra_retry = importlib.util.module_from_spec(_spec)
sys.modules["nightly_infra_retry"] = infra_retry
_spec.loader.exec_module(infra_retry)

NO_RUNNER = {
    "name": "maestro-ios / Maestro iOS smoke",
    "status": "completed",
    "conclusion": "cancelled",
    "runner_id": 0,
    "runner_name": "",
    "runner_group_name": "",
    "steps": [],
    "labels": ["macos-26"],
}
OK = {"name": "gate", "conclusion": "success", "runner_id": 7, "runner_name": "GH 7", "steps": [{}]}
SKIPPED = {"name": "perf / Load test", "conclusion": "skipped", "steps": []}
REAL_FAIL = {"name": "cascade-sim", "conclusion": "failure", "runner_id": 9, "runner_name": "GH 9"}
CANCELLED_WITH_RUNNER = {**NO_RUNNER, "runner_id": 12, "runner_name": "GH 12"}
CANCELLED_WITH_STEPS = {**NO_RUNNER, "steps": [{"name": "Set up job"}]}


def decide(jobs, conclusion="failure", attempt=1, head="dev", default="dev"):
    return infra_retry.decide(conclusion, attempt, head, default, jobs)


def test_real_run_that_never_got_a_runner_retries():
    retry, reason = decide([OK, NO_RUNNER, SKIPPED])
    assert retry
    assert "Maestro iOS smoke" in reason


def test_missing_runner_and_steps_keys_retry():
    job = {"name": "x", "conclusion": "cancelled", "runner_id": None, "runner_name": None}
    assert decide([job])[0]


@pytest.mark.parametrize("bad", [REAL_FAIL, CANCELLED_WITH_RUNNER, CANCELLED_WITH_STEPS])
def test_real_failure_alone_does_not_retry(bad):
    assert not decide([OK, bad])[0]


@pytest.mark.parametrize("bad", [REAL_FAIL, CANCELLED_WITH_RUNNER, CANCELLED_WITH_STEPS])
def test_real_failure_mixed_with_unacquired_job_does_not_retry(bad):
    retry, reason = decide([NO_RUNNER, bad])
    assert not retry
    assert "real failure" in reason


def test_timed_out_job_is_a_real_failure():
    assert not decide([NO_RUNNER, {"name": "t", "conclusion": "timed_out"}])[0]


def test_success_run_does_not_retry():
    assert not decide([OK, SKIPPED], conclusion="success")[0]


def test_attempt_two_does_not_retry():
    assert not decide([NO_RUNNER], attempt=2)[0]


def test_non_default_branch_does_not_retry():
    assert not decide([NO_RUNNER], head="feat/x")[0]


def test_empty_default_branch_does_not_retry():
    assert not decide([NO_RUNNER], head="", default="")[0]


def test_failure_with_no_failed_jobs_does_not_retry():
    retry, reason = decide([OK, SKIPPED])
    assert not retry
    assert "no failed" in reason


def test_skipped_and_neutral_jobs_are_ignored():
    neutral = {"name": "n", "conclusion": "neutral"}
    assert decide([SKIPPED, neutral, NO_RUNNER, OK])[0]


def test_outputs_are_single_line():
    lines = infra_retry.outputs(True, "a\nb  c")
    assert lines == ["retry=true", "reason=a b c"]


def run_cli(tmp_path, jobs, *extra):
    path = tmp_path / "jobs.json"
    path.write_text(json.dumps(jobs) if not isinstance(jobs, str) else jobs)
    args = ["--conclusion", "failure", "--run-attempt", "1", "--head-branch", "dev"]
    args += ["--default-branch", "dev", "--jobs", str(path), *extra]
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args], capture_output=True, text=True, check=True
    )


def test_cli_output_format_retry(tmp_path):
    out = run_cli(tmp_path, [OK, NO_RUNNER]).stdout.splitlines()
    assert len(out) == 2
    assert out[0] == "retry=true"
    assert out[1].startswith("reason=")


def test_cli_output_format_no_retry(tmp_path):
    out = run_cli(tmp_path, [REAL_FAIL]).stdout.splitlines()
    assert out[0] == "retry=false"
    assert len(out) == 2


def test_cli_unreadable_jobs_fails_closed(tmp_path):
    out = run_cli(tmp_path, "not json").stdout.splitlines()
    assert out[0] == "retry=false"
    assert "unreadable" in out[1]


# The full attempt-1 job list of the incident run (#4119), trimmed to the fields the rule reads.
INCIDENT_JOBS = HERE / "fixtures" / "run_46603238637_jobs.json"


def test_incident_run_job_list_retries_through_the_cli():
    out = subprocess.run(
        [
            sys.executable,
            str(SCRIPT),
            "--conclusion",
            "failure",
            "--run-attempt",
            "1",
            "--head-branch",
            "dev",
            "--default-branch",
            "dev",
            "--jobs",
            str(INCIDENT_JOBS),
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.splitlines()
    assert out[0] == "retry=true"
    assert (
        out[1] == "reason=only jobs that never got a runner failed: maestro-ios / Maestro iOS smoke"
    )


def test_incident_run_with_one_real_failure_does_not_retry():
    jobs = json.loads(INCIDENT_JOBS.read_text())
    sim = next(j for j in jobs if j["name"].startswith("cascade-sim"))
    sim["conclusion"] = "failure"
    retry, reason = decide(jobs)
    assert not retry
    assert "cascade-sim" in reason
