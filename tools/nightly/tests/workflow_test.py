"""Structure checks for .github/workflows/nightly.yml and what it calls (#4054).

Parses the workflow files (no Actions run): the pinned SHA, the gate wiring, the tag-on-green
condition, the summary's needs, the called workflows' `nightly` input and concurrency groups,
and the one Playwright full-suite list."""

import json
import re
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[3]
WORKFLOWS = ROOT / ".github" / "workflows"
NIGHTLY = yaml.safe_load((WORKFLOWS / "nightly.yml").read_text())
JOBS = NIGHTLY["jobs"]
BOOKKEEPING = {"gate", "tag-last-green", "summary"}
HEAVY = sorted(set(JOBS) - BOOKKEEPING)
CALLED_LOCAL = {
    "mobile-smoke-android.yml",
    "mobile-smoke-ios.yml",
    "cascade-sim-gate.yml",
    "hearts-sim-gate.yml",
    "yacht-sim-gate.yml",
    "perf.yml",
}


def load(name):
    return yaml.safe_load((WORKFLOWS / name).read_text())


def required_contexts():
    rules = json.loads((ROOT / ".github/rulesets/protect-main-dev.json").read_text())["rules"]
    rule = next(r for r in rules if r["type"] == "required_status_checks")
    return [c["context"] for c in rule["parameters"]["required_status_checks"]]


def test_trigger_concurrency_and_permissions():
    on = NIGHTLY[True]
    assert on["workflow_dispatch"]["inputs"]["force"]["default"] is False
    # The late fallback (#4056); the Render cron dispatches the real run at 08:00 UTC.
    assert on["schedule"] == [{"cron": "37 8 * * *"}]
    assert NIGHTLY["concurrency"] == {"group": "nightly-dev", "cancel-in-progress": False}
    assert NIGHTLY["permissions"] == {"contents": "read"}
    writers = [j for j, job in JOBS.items() if "write" in (job.get("permissions") or {}).values()]
    # Maestro's callers grant pull-requests: write only because comment-media declares it.
    assert sorted(writers) == ["maestro-android", "maestro-ios", "tag-last-green"]
    assert JOBS["tag-last-green"]["permissions"] == {"contents": "write"}
    for job in ("maestro-android", "maestro-ios"):
        assert JOBS[job]["permissions"] == {"contents": "read", "pull-requests": "write"}


def test_expected_heavy_jobs():
    assert (
        sorted(
            [
                "playwright-full",
                "maestro-android",
                "maestro-ios",
                "cascade-sim",
                "hearts-sim",
                "yacht-sim",
                "ios-build",
                "android-build",
                "android-release-smoke-forced",
                "perf",
            ]
        )
        == HEAVY
    )


@pytest.mark.parametrize("job", HEAVY)
def test_heavy_jobs_need_the_gate(job):
    assert JOBS[job]["needs"] == "gate"
    assert JOBS[job]["if"] == "needs.gate.outputs.run == 'true'"


def test_every_checkout_pins_the_run_sha():
    text = (WORKFLOWS / "nightly.yml").read_text()
    assert not re.search(r"^\s*ref: dev\b", text, flags=re.MULTILINE)
    for job_id, job in JOBS.items():
        for step in job.get("steps", []):
            if str(step.get("uses", "")).startswith("actions/checkout"):
                assert step["with"]["ref"] == "${{ github.sha }}", job_id


def test_local_reusables_get_nightly_true():
    for job_id, job in JOBS.items():
        uses = job.get("uses", "")
        if uses.startswith("./.github/workflows/"):
            assert Path(uses).name in CALLED_LOCAL, job_id
            assert job["with"]["nightly"] is True, job_id
    called = {Path(j["uses"]).name for j in JOBS.values() if j.get("uses", "").startswith("./")}
    assert called == CALLED_LOCAL


def test_local_reusables_get_no_secrets():
    """Security review (#4064): none of the local workflows reads a secret, so the nightly
    passes them none. A callee that starts needing one gets it by name, not `inherit`."""
    for job_id, job in JOBS.items():
        if job.get("uses", "").startswith("./"):
            assert "secrets" not in job, job_id
    for name in CALLED_LOCAL:
        assert "secrets." not in (WORKFLOWS / name).read_text(), name


@pytest.mark.parametrize("job", ["ios-build", "android-build"])
def test_org_build_checks_match_ci(job):
    ci = load("ci.yml")["jobs"][f"{job}-check"]
    assert JOBS[job]["uses"] == ci["uses"]
    assert JOBS[job]["with"] == ci["with"]
    # #4068: only the one secret the callee declares, never `inherit`.
    assert JOBS[job]["secrets"] == {"EXPO_PUBLIC_API_URL": "${{ secrets.EXPO_PUBLIC_API_URL }}"}
    assert JOBS[job]["secrets"] == ci["secrets"]


def test_tag_moves_only_when_every_heavy_job_succeeded():
    tag = JOBS["tag-last-green"]
    assert sorted(tag["needs"]) == sorted(["gate", *HEAVY])
    cond = tag["if"]
    for clause in (
        "!cancelled()",
        "needs.gate.outputs.run == 'true'",
        "github.ref == format('refs/heads/{0}', github.event.repository.default_branch)",
        "!contains(needs.*.result, 'failure')",
        "!contains(needs.*.result, 'cancelled')",
        "!contains(needs.*.result, 'skipped')",
    ):
        assert clause in cond
    run = "\n".join(s.get("run", "") for s in tag["steps"])
    assert 'git tag -f nightly/last-green "$SHA"' in run
    assert "git push -f origin refs/tags/nightly/last-green" in run


def test_summary_always_runs_after_everything():
    summary = JOBS["summary"]
    assert summary["if"] == "always()"
    assert sorted(summary["needs"]) == sorted(set(JOBS) - {"summary"})
    assert summary["permissions"] == {"contents": "read", "actions": "read"}
    run = "\n".join(s.get("run", "") for s in summary["steps"])
    assert "tools/nightly/report.py" in run


def test_gate_runs_the_script():
    run = "\n".join(s.get("run", "") for s in JOBS["gate"]["steps"])
    assert "tools/nightly/gate.py" in run
    assert "git/ref/tags/nightly/last-green" in run
    assert set(JOBS["gate"]["outputs"]) == {
        "run",
        "reason",
        "last_green",
        "trigger_missed",
        "duplicate",
    }


def test_no_nightly_job_reuses_a_required_check_name():
    leads = {c.split(" / ", 1)[0] for c in required_contexts()}
    for job_id, job in JOBS.items():
        assert job_id not in leads, job_id
        assert job.get("name") not in leads, job_id


def test_artifacts_from_nightly_jobs_keep_7_days():
    for job in JOBS.values():
        for step in job.get("steps", []):
            if str(step.get("uses", "")).startswith("actions/upload-artifact"):
                assert step["with"]["retention-days"] == 7


@pytest.mark.parametrize("name", sorted(CALLED_LOCAL))
def test_called_workflow_has_nightly_input_and_keeps_other_triggers(name):
    data = load(name)
    on = data[True]
    nightly = on["workflow_call"]["inputs"]["nightly"]
    assert nightly == {
        "description": nightly["description"],
        "type": "boolean",
        "required": False,
        "default": False,
    }
    # #4059: the nightly owns the schedule; the old per-workflow crons are gone.
    assert "workflow_dispatch" in on
    assert "schedule" not in on


@pytest.mark.parametrize("name", ["zap-scan.yml", "security.yml"])
def test_unrelated_weekly_scans_keep_their_schedule(name):
    assert load(name)[True]["schedule"], name


@pytest.mark.parametrize("name", sorted(CALLED_LOCAL - {"perf.yml"}))
def test_called_workflow_concurrency_is_separate_for_the_nightly(name):
    group = load(name)["concurrency"]["group"]
    prefix = "${{ inputs.nightly && format('nightly-{0}-', github.run_id) || '' }}"
    assert group.startswith(prefix), group


def test_perf_has_no_concurrency_group():
    assert "concurrency" not in load("perf.yml")


@pytest.mark.parametrize("name", sorted(CALLED_LOCAL))
def test_called_workflow_artifacts_are_7_days_for_the_nightly(name):
    text = (WORKFLOWS / name).read_text()
    for line in re.findall(r"(?:retention-days|artifact-retention-days): .*", text):
        value = line.split(":", 1)[1].split("#", 1)[0].strip()
        # Maestro's results artifact is already 7 days for every run.
        assert value == "7" or value.startswith("${{ inputs.nightly && 7 ||"), (name, line)


def test_playwright_full_suite_list_matches_the_config():
    listed = (ROOT / "e2e/full-suite-projects.txt").read_text()
    projects = " ".join(ln for ln in listed.splitlines() if not ln.startswith("#")).split()
    config = (ROOT / "e2e/playwright.config.ts").read_text()
    names = re.findall(r'^\s+name: "([^"]+)",$', config, flags=re.MULTILINE)
    assert names, "no project names found in playwright.config.ts"
    assert sorted(projects) == sorted(names)
    assert len(projects) == len(set(projects))


def test_ci_and_nightly_read_the_same_full_suite_list():
    scope = next(
        s for s in load("ci.yml")["jobs"]["detect-e2e-scope"]["steps"] if s.get("id") == "scope"
    )
    assert "e2e/full-suite-projects.txt" in scope["run"]
    run = "\n".join(s.get("run", "") for s in JOBS["playwright-full"]["steps"])
    assert "full-suite-projects.txt" in run


def test_android_release_smoke_keeps_its_ci_job_and_shares_the_action():
    job = load("ci.yml")["jobs"]["android-release-smoke"]
    assert "name" not in job  # the required context is the job id
    assert job["if"] == "github.event_name == 'pull_request'"
    assert job["needs"] == ["test-python", "test-frontend", "detect-native-changes"]
    assert job["timeout-minutes"] == 30
    action_steps = [
        s for s in job["steps"] if s.get("uses") == "./.github/actions/android-release-smoke"
    ]
    assert len(action_steps) == 1
    assert action_steps[0]["if"] == "steps.changes.outputs.should_run == 'true'"
    forced = JOBS["android-release-smoke-forced"]["steps"]
    action = [s for s in forced if s.get("uses") == "./.github/actions/android-release-smoke"]
    assert len(action) == 1 and "if" not in action[0]


def test_composite_action_sets_working_directory_on_every_run_step():
    action = yaml.safe_load((ROOT / ".github/actions/android-release-smoke/action.yml").read_text())
    assert action["runs"]["using"] == "composite"
    for step in action["runs"]["steps"]:
        if "run" in step:
            assert step["shell"] == "bash"
            assert step["working-directory"] == "frontend"


def test_android_release_smoke_builds_only_on_native_android_changes():
    """#4058: native outputs, not package.json / the lockfile, decide the build."""
    job = load("ci.yml")["jobs"]["android-release-smoke"]
    step = next(s for s in job["steps"] if s.get("id") == "changes")
    env = step["env"]
    assert "needs.detect-native-changes.outputs.has_native_android" in env["HAS_NATIVE_ANDROID"]
    assert (
        "needs.detect-native-changes.outputs.android_files_changed" in env["ANDROID_FILES_CHANGED"]
    )
    assert step["env"]["BASE_REF"] == "${{ github.base_ref }}"
    assert '[ "$BASE_REF" = "main" ]' in step["run"]  # release PRs always build
    assert "git diff --name-only HEAD^1 HEAD" in step["run"]
    assert "package.json" not in step["run"]
    assert "package-lock" not in step["run"]
    # the composite action's own path still triggers a build
    assert ".github/actions/android-release-smoke/" in step["run"].replace("\\.", ".")
    # the job starts on every PR (no path filter, no native-output `if`)
    assert job["if"] == "github.event_name == 'pull_request'"


def test_cascade_sim_gate_plays_20_seeds_on_prs_and_100_otherwise():
    """#4058: PRs play a reduced, informational seed count; nightly/dispatch keep 100."""
    run = next(
        s["run"]
        for s in load("cascade-sim-gate.yml")["jobs"]["gate"]["steps"]
        if "simulate-cascade" in s.get("run", "")
    )
    assert re.search(r'"\$EVENT_NAME" = "pull_request"[^\n]*--seeds 20\)', run)
    assert "--capstone-seeds" not in run
    # a given seeds input still wins; blank keeps the harness default (100)
    assert '--seeds "$SEEDS_INPUT"' in run
    assert "--seeds 100" not in run


SCRIPT = ROOT / "scripts" / "is-android-native-package.sh"


def _native(tmp_path, name, files=(), dirs=()):
    pkg = tmp_path / "node_modules" / name
    pkg.mkdir(parents=True)
    for d in dirs:
        (pkg / d).mkdir(parents=True)
    for f in files:
        (pkg / f).parent.mkdir(parents=True, exist_ok=True)
        (pkg / f).write_text("x")
    return subprocess.run([str(SCRIPT), name, str(pkg)], check=False).returncode == 0


def test_android_detection_finds_deep_kotlin_sources(tmp_path):
    kt = "android/src/main/java/expo/modules/audio/AudioModule.kt"
    assert _native(tmp_path, "expo-audio", files=[kt])


def test_android_detection_finds_react_android_dir(tmp_path):
    assert _native(tmp_path, "some-rn-fork", dirs=["ReactAndroid"])


def test_android_detection_treats_react_native_and_expo_as_native_by_name(tmp_path):
    assert _native(tmp_path, "react-native")
    assert _native(tmp_path, "expo")


def test_android_detection_ignores_pure_js_packages(tmp_path):
    assert not _native(tmp_path, "lodash-like", files=["index.js", "lib/a.ts"])
    # an android/ dir with no sources, or sources only under build/ or node_modules/
    assert not _native(tmp_path, "assets-only", files=["android/README.md"])
    assert not _native(tmp_path, "built", files=["android/build/gen/A.java"])
    assert not _native(tmp_path, "vendored", files=["android/node_modules/x/B.kt"])
    assert not _native(tmp_path, "missing-dir-pkg")


def test_ci_uses_the_android_detection_script():
    steps = load("ci.yml")["jobs"]["detect-native-changes"]["steps"]
    run = next(s for s in steps if s.get("id") == "detect")["run"]
    assert "./scripts/is-android-native-package.sh" in run


# ---- Fallback schedule (#4056) and report email (#4055) ---------------------------------------


def run_text(job):
    return "\n".join(s.get("run", "") for s in JOBS[job]["steps"])


def test_gate_can_read_the_runs_api_and_dedupes_only_the_schedule_event():
    assert JOBS["gate"]["permissions"] == {"contents": "read", "actions": "read"}
    run = run_text("gate")
    assert "actions/workflows/nightly.yml/runs" in run
    assert "created=>=${SINCE}" in run
    assert "-f event=workflow_dispatch" in run
    assert '-f branch="$DEFAULT_BRANCH"' in run and '--branch "$DEFAULT_BRANCH"' in run
    assert "head_branch" in run
    assert "{id, created_at, event, head_branch}" in run
    assert "date -u -d '20 hours ago'" in run
    assert '[ "$EVENT" = "schedule" ]' in run
    assert "--runs runs.json" in run and '--run-id "$RUN_ID"' in run
    decide = next(s for s in JOBS["gate"]["steps"] if s.get("id") == "decide")
    assert decide["env"]["EVENT"] == "${{ github.event_name }}"
    assert decide["env"]["RUN_ID"] == "${{ github.run_id }}"


def test_summary_sends_the_email_last_after_the_summary_is_written():
    steps = JOBS["summary"]["steps"]
    names = [s.get("name") for s in steps]
    assert names.index("Write the run summary") < names.index("Upload the report")
    assert names.index("Upload the report") < names.index("Build and send the report email")
    assert names[-1] == "Build and send the report email"
    send = steps[-1]
    assert "send_email.py" in send["run"] and "--email-out" in send["run"]
    # A deduped fallback run is a no-op and sends nothing; a cancelled run sends nothing.
    assert send["if"] == "${{ !cancelled() && needs.gate.outputs.duplicate != 'true' }}"
    assert "continue-on-error" not in send  # a send failure must fail the job


def test_email_secrets_and_variable_are_referenced_by_name_in_env_only():
    text = (WORKFLOWS / "nightly.yml").read_text()
    assert sorted(set(re.findall(r"secrets\.([A-Za-z_]+)", text))) == [
        "EXPO_PUBLIC_API_URL",  # the two build-check calls (#4068)
        "NIGHTLY_HEARTBEAT_URL",
        "RESEND_API_KEY",
    ]
    assert re.findall(r"vars\.([A-Za-z_]+)", text) == ["NIGHTLY_REPORT_TO"]
    heartbeat = next(s for s in JOBS["summary"]["steps"] if s.get("name") == "Heartbeat")
    assert heartbeat["env"] == {"NIGHTLY_HEARTBEAT_URL": "${{ secrets.NIGHTLY_HEARTBEAT_URL }}"}
    assert 'if [ -n "$NIGHTLY_HEARTBEAT_URL" ]' in heartbeat["run"]  # unset: skip silently
    for job in JOBS.values():
        for step in job.get("steps", []):
            assert "secrets." not in step.get("run", "")
            assert "vars." not in step.get("run", "")


@pytest.mark.parametrize("job", ["gate", "summary"])
def test_no_expression_is_interpolated_into_a_run_body(job):
    for step in JOBS[job]["steps"]:
        assert "${{" not in step.get("run", ""), (job, step.get("name"))


def test_email_payload_comes_from_report_py_and_the_to_address_from_the_variable():
    send = JOBS["summary"]["steps"][-1]
    assert send["env"]["NIGHTLY_REPORT_TO"] == "${{ vars.NIGHTLY_REPORT_TO }}"
    assert send["env"]["RESEND_API_KEY"] == "${{ secrets.RESEND_API_KEY }}"
    assert send["env"]["TRIGGER_MISSED"] == "${{ needs.gate.outputs.trigger_missed }}"
    assert '--to "$NIGHTLY_REPORT_TO"' in send["run"]


def test_sharded_pytest_keeps_the_pyproject_coverage_bar():
    """#4061: the org reusable's merged-coverage gate defaults to 80, so ci.yml must pass
    pyproject.toml's --cov-fail-under or sharding silently lowers the bar."""
    addopts = (ROOT / "backend" / "pyproject.toml").read_text()
    bar = int(re.search(r"--cov-fail-under=(\d+)", addopts).group(1))
    job = load("ci.yml")["jobs"]["test-python"]
    assert job["with"]["shard-count"] >= 1
    assert job["with"]["coverage-threshold"] == bar


# --- ci.yml: no full Playwright run on push to dev (#4060) ---------------------------------


def _eval_if(cond, event_name, ref):
    """Evaluate the one `if:` shape ci.yml uses for the Playwright jobs."""
    expr = cond.strip()
    assert expr.startswith("${{") and expr.endswith("}}")
    expr = expr[3:-2].strip()
    py = (
        expr.replace("&&", " and ")
        .replace("||", " or ")
        .replace("!(", "not (")
        .replace("github.event_name", repr(event_name))
        .replace("github.ref", repr(ref))
    )
    return eval(py, {"__builtins__": {}})  # trusted repo file, no builtins


CI_JOBS = load("ci.yml")["jobs"]


@pytest.mark.parametrize("job", ["detect-e2e-scope", "e2e"])
@pytest.mark.parametrize(
    "event,ref,runs",
    [
        ("push", "refs/heads/dev", False),
        ("push", "refs/heads/main", True),
        ("pull_request", "refs/pull/1/merge", True),
        ("workflow_dispatch", "refs/heads/dev", True),
    ],
)
def test_playwright_jobs_skip_only_on_push_to_dev(job, event, ref, runs):
    assert _eval_if(CI_JOBS[job]["if"], event, ref) is runs


def test_playwright_required_check_name_and_dependencies_unchanged():
    assert CI_JOBS["e2e"]["name"] == "Playwright E2E"
    assert "Playwright E2E" in required_contexts()
    assert "detect-e2e-scope" in CI_JOBS["e2e"]["needs"]
    # No job may need e2e: a skipped e2e on push to dev would skip it too.
    for name, job in CI_JOBS.items():
        needs = job.get("needs") or []
        needs = [needs] if isinstance(needs, str) else needs
        assert "e2e" not in needs, name


def test_pr_scope_logic_unchanged_full_on_main_selective_on_dev():
    run = next(s for s in CI_JOBS["detect-e2e-scope"]["steps"] if s.get("id") == "scope")["run"]
    assert '"${{ github.base_ref }}" == "main"' in run  # main PRs: full suite
    assert "selective: $projects" in run  # dev PRs: selective
    assert 'github.event_name }}" == "push"' in run  # push to main still full


def test_ci_concurrency_still_cancels_superseded_pr_runs():
    conc = load("ci.yml")["concurrency"]
    assert conc["cancel-in-progress"] == "${{ github.ref != 'refs/heads/main' }}"
