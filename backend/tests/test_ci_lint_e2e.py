"""Static guards for the e2e Python lint (#4066).

`e2e/maestro/*.py` is linted by the `lint-python-e2e` CI job (the same org reusable workflow
as `lint-python-tools`). These checks parse the config files directly; no database needed.

Tests:
  test_lint_python_e2e_job_matches_tools_job — same reusable workflow, draft guard and pin
  test_lint_python_e2e_job_does_not_inherit_secrets — the reusable declares no secrets
  test_e2e_pyproject_mirrors_tools_lint_config — black + ruff sections only, same rules
  test_e2e_shebang_scripts_are_executable — EXE001: shebang implies executable bit
"""

from __future__ import annotations

import os
import pathlib
import tomllib

import yaml

REPO_ROOT = pathlib.Path(__file__).parent.parent.parent
CI_YML = REPO_ROOT / ".github" / "workflows" / "ci.yml"
E2E_PYPROJECT = REPO_ROOT / "e2e" / "pyproject.toml"
TOOLS_PYPROJECT = REPO_ROOT / "tools" / "pyproject.toml"
E2E_MAESTRO = REPO_ROOT / "e2e" / "maestro"


def _ci_jobs() -> dict:
    return yaml.safe_load(CI_YML.read_text(encoding="utf-8"))["jobs"]


def test_lint_python_e2e_job_matches_tools_job():
    jobs = _ci_jobs()
    assert "lint-python-e2e" in jobs, "lint-python-e2e job missing from ci.yml"
    e2e, tools = jobs["lint-python-e2e"], jobs["lint-python-tools"]
    reusable = "wcmchenry3-stack/.github/.github/workflows/called-lint-python.yml@main"
    assert e2e["uses"] == reusable
    assert tools["uses"] == reusable
    assert e2e["with"]["working-directory"] == "e2e"
    assert str(e2e["with"]["ruff-version"]) == "0.17.5"
    assert e2e["if"] == tools["if"], "draft-skip guard must match lint-python-tools"


def test_lint_python_e2e_job_does_not_inherit_secrets():
    # The org reusable declares no secrets; `secrets: inherit` is removed by #4068.
    assert "secrets" not in _ci_jobs()["lint-python-e2e"]


def test_e2e_pyproject_mirrors_tools_lint_config():
    e2e = tomllib.loads(E2E_PYPROJECT.read_text(encoding="utf-8"))
    tools = tomllib.loads(TOOLS_PYPROJECT.read_text(encoding="utf-8"))
    assert e2e["tool"]["black"] == tools["tool"]["black"] == {"line-length": 100}
    assert e2e["tool"]["ruff"] == {"extend": "../backend/pyproject.toml"}
    assert set(e2e["tool"]) == {"black", "ruff"}, "only lint sections are copied"


def test_e2e_shebang_scripts_are_executable():
    scripts = sorted(E2E_MAESTRO.glob("*.py"))
    assert scripts, "no e2e/maestro/*.py scripts found"
    for script in scripts:
        has_shebang = script.read_text(encoding="utf-8").startswith("#!")
        if has_shebang:
            assert os.access(script, os.X_OK), f"{script.name} has a shebang but is not executable"
