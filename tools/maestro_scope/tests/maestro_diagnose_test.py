"""pytest suite for e2e/maestro/diagnose.py (#4106): the Star Swarm `drag-debug-starswarm` line
(`drag #N a:.. mv:.. ...`) must be printed under "drag debug lines at failure:" for both
Maestro layouts (1.39: hierarchy in the failed step's error; 2.x: a HIERARCHY artifact file).
"""

import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
MAESTRO = ROOT / "e2e" / "maestro"

spec = importlib.util.spec_from_file_location("diagnose", MAESTRO / "diagnose.py")
diagnose = importlib.util.module_from_spec(spec)
sys.modules["diagnose"] = diagnose
spec.loader.exec_module(diagnose)

DRAG_LINE = "drag #3 a:180 s:2.89 mv:12 lastTx:385 end:529 ok:1 fin:0 x:313"


def tree():
    return {
        "attributes": {},
        "children": [
            {
                "attributes": {
                    "resource-id": "starswarm-debug-shipx",
                    "text": "ship-x: 313",
                    "bounds": "[0,0][100,20]",
                },
                "children": [],
            },
            {
                "attributes": {
                    "resource-id": "drag-debug-starswarm",
                    "text": DRAG_LINE,
                    "bounds": "[0,20][600,40]",
                },
                "children": [],
            },
        ],
    }


def failed_entry(error):
    return {
        "command": {
            "assertConditionCommand": {"condition": {"visible": {"text": "ship-x"}}}
        },
        "metadata": {"status": "FAILED", "error": error},
    }


def run(root, capsys):
    diagnose.report(str(root))
    return capsys.readouterr().out


def drag_section(out):
    return out.split("drag debug lines at failure:")[1].split("elements of interest")[0]


def test_maestro_139_hierarchy_in_error(tmp_path, capsys):
    d = tmp_path / "starswarm"
    d.mkdir()
    entries = [failed_entry({"message": "Assertion failed", "hierarchyRoot": tree()})]
    (d / "commands-(edge-drag).json").write_text(json.dumps(entries))
    section = drag_section(run(tmp_path, capsys))
    assert "drag-debug-starswarm" in section
    assert DRAG_LINE in section
    assert "(none)" not in section


def test_maestro_2x_hierarchy_artifact(tmp_path, capsys):
    d = tmp_path / "starswarm" / "edge-drag"
    d.mkdir(parents=True)
    (d / "hierarchy-1.json").write_text(json.dumps(tree()))
    entry = failed_entry({"message": "Assertion failed"})
    entry["metadata"]["artifacts"] = [{"type": "HIERARCHY", "path": "hierarchy-1.json"}]
    (d / "commands.json").write_text(json.dumps([entry]))
    section = drag_section(run(tmp_path, capsys))
    assert "drag-debug-starswarm" in section
    assert DRAG_LINE in section
    assert "(none)" not in section


def test_line_matched_by_text_alone(tmp_path, capsys):
    """iOS can drop the resource-id: the `drag #` text is still priority output."""
    root = tree()
    del root["children"][1]["attributes"]["resource-id"]
    d = tmp_path / "starswarm"
    d.mkdir()
    entries = [failed_entry({"message": "x", "hierarchyRoot": root})]
    (d / "commands-(edge-drag).json").write_text(json.dumps(entries))
    assert DRAG_LINE in drag_section(run(tmp_path, capsys))


GATE_TEXT = "System gesture gate timed out"
GATE_LINE = (
    "2026-11-30 10:15:02.123 Df GamingApp[1234:abcd] [com.apple.UIKit:Gesture] "
    "System gesture gate timed out"
)


def _failed_flow(tmp_path, log_text):
    d = tmp_path / "starswarm" / "edge-drag"
    d.mkdir(parents=True)
    entry = failed_entry({"message": "Assertion failed", "hierarchyRoot": tree()})
    (d / "commands.json").write_text(json.dumps([entry]))
    if log_text is not None:
        (d / "logs").mkdir()
        (d / "logs" / "device-simulator.log").write_text(log_text)


def test_gate_timeout_lines_printed_with_timestamps_capped(tmp_path, capsys):
    """#4113: the gate-timeout lines of the failed flow's device-simulator.log, capped."""
    noise = "2026-11-30 10:15:01.000 Df GamingApp[1234:abcd] unrelated line\n"
    lines = "".join(
        f"2026-11-30 10:15:0{i}.123 Df GamingApp[1] {GATE_TEXT}\n" for i in range(7)
    )
    _failed_flow(tmp_path, noise + lines)
    out = run(tmp_path, capsys)
    assert out.count(GATE_TEXT) == diagnose.GATE_MAX + 1  # the 5 lines and the header
    # The last 5 (nearest the failure) are shown; the first 2 are not.
    assert "10:15:06.123" in out and "10:15:02.123" in out
    assert "10:15:01.123" not in out and "10:15:00.123" not in out
    assert "unrelated line" not in out
    assert "(7, last 5)" in out


def test_no_gate_timeout_prints_nothing_extra(tmp_path, capsys):
    _failed_flow(tmp_path, "2026-11-30 10:15:01.000 Df GamingApp[1] unrelated line\n")
    assert "System gesture gate" not in run(tmp_path, capsys)


def test_log_beside_commands_json_is_not_read(tmp_path, capsys):
    """The real layout is <flow>/logs/device-simulator.log; a log elsewhere prints nothing."""
    _failed_flow(tmp_path, None)
    flow = tmp_path / "starswarm" / "edge-drag"
    (flow / "device-simulator.log").write_text(GATE_LINE + "\n")
    assert "System gesture gate" not in run(tmp_path, capsys)


def test_missing_simulator_log_prints_nothing_extra(tmp_path, capsys):
    _failed_flow(tmp_path, None)
    out = run(tmp_path, capsys)
    assert "System gesture gate" not in out
    assert "drag debug lines at failure:" in out
