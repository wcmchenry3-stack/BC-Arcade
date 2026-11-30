"""Print bounded failure context from Maestro debug output to the job log.

Usage: python3 e2e/maestro/diagnose.py [<debug-root>]   (default: maestro-debug)

The smoke workflows run `maestro test --debug-output maestro-debug/<dir>
--flatten-debug-output ...` per flow directory, so each directory gets one
maestro.log plus one commands-(<flow>).json per flow (TestDebugReporter at
v1.39.13). Maestro 2.x (the iOS leg) instead writes <dir>/<flow>/commands.json
with each step's view hierarchy in a separate file listed in the step's
`artifacts`; both layouts are read. Artifacts can't always be fetched, so on
failure this prints, for every flow with a failed command:

  - the failed command and its error message;
  - every drag debug overlay line (`drag-debug-*`, `drag-check:`, `drag #`), uncapped; this
    includes Star Swarm's `drag-debug-starswarm` line (`drag #N a:.. mv:.. end:.. ok:..`, what
    the pan gesture received, #4106; format in game/starswarm/dragProbe.ts);
  - the elements in the failure-time view hierarchy whose resource-id or text
    matches IDS_OF_INTEREST / TEXT_OF_INTEREST, with their bounds (to calibrate
    the drag flows' percentage coordinates and see which labels Maestro
    actually sees);
  - once per run, the first MAX_ELEMENTS labelled elements of the first failure's
    hierarchy, unfiltered (shows an unexpected screen, e.g. a system alert or the
    dev-client launcher);
  - the last GATE_MAX lines (nearest the failure) of the flow's device-simulator.log that mention UIKit's
    "System gesture gate timed out" (#4113), with their timestamps: the touch is held after
    that line and then delivered in one burst (the overlay's `hold=` / `dur=`);
  - the last LOG_TAIL lines of that directory's maestro.log.

Total output is capped at MAX_LINES lines.
"""

import glob
import json
import os
import re
import sys
import uuid
from collections import deque

MAX_LINES = 300
LOG_TAIL = 40
GATE_MAX = 5
GATE_TEXT = "System gesture gate timed out"
MAX_ELEMENTS = 120
IDS_OF_INTEREST = re.compile(
    r"^(freecell-|solitaire-|hearts-hand-card-|score-row-|yacht-|game-tile-|nav-back|drag-debug-)"
)
# Matched anywhere in text + accessibilityText (iOS puts labels there, not in resource-id).
TEXT_OF_INTEREST = re.compile(
    r"Tableau column|Your hand|BC Arcade|Load embedded bundle|game-tile-|Development|Fetch"
    r"|Reload|Allow|Don[’']t Allow|\bOK\b|drag-check:|drag #"
)


class Out:
    def __init__(self) -> None:
        self.lines = 0

    def __call__(self, text: str = "") -> None:
        if self.lines >= MAX_LINES:
            return
        for line in text.splitlines() or [""]:
            if self.lines == MAX_LINES - 1:
                print("... (output capped)")
                self.lines = MAX_LINES
                return
            print(line[:300])
            self.lines += 1


def _command_name(command: dict) -> str:
    for key, value in command.items():
        if value is not None:
            return key
    return "unknown"


def _error_message(error) -> str:
    if isinstance(error, dict):
        return str(error.get("message") or error.get("localizedMessage") or error)[:300]
    return str(error)[:300]


# Always printed, before MAX_ELEMENTS applies: the drag debug overlay's result
# (`drag-check: ...`) and sequence (`drag #N`) lines (#3532). A board's own
# elements can otherwise fill the cap first and hide which check failed.
PRIORITY_IDS = re.compile(r"^drag-debug-")
PRIORITY_TEXT = re.compile(r"drag-check:|drag #")


def _walk_priority(node, found: list, depth: int = 0) -> None:
    if not isinstance(node, dict) or depth > 200:
        return
    attrs = node.get("attributes") or {}
    rid = attrs.get("resource-id") or ""
    text = attrs.get("text") or ""
    a11y = attrs.get("accessibilityText") or ""
    if PRIORITY_IDS.match(rid) or PRIORITY_TEXT.search(text + " " + a11y):
        found.append(
            f"    {rid or '-'} bounds={attrs.get('bounds')} text={text!r} a11y={a11y!r}"
        )
    for child in node.get("children") or []:
        _walk_priority(child, found, depth + 1)


def _walk(node, found: list, unfiltered: bool = False) -> None:
    if not isinstance(node, dict) or len(found) >= MAX_ELEMENTS:
        return
    attrs = node.get("attributes") or {}
    rid = attrs.get("resource-id") or ""
    text = attrs.get("text") or ""
    a11y = attrs.get("accessibilityText") or ""
    if (
        (unfiltered and (rid or text or a11y))
        or IDS_OF_INTEREST.match(rid)
        or TEXT_OF_INTEREST.search(text + " " + a11y)
    ):
        found.append(
            f"    {rid or '-'} bounds={attrs.get('bounds')} text={text!r} a11y={a11y!r}"
        )
    for child in node.get("children") or []:
        _walk(child, found, unfiltered)


def _hierarchy(meta: dict, commands_path: str):
    """Where the failure-time hierarchy is, by Maestro version.

    1.39.13 never fills `metadata.hierarchy` (TestSuiteInteractor.onCommandFailed
    only sets status/duration/error), but the serialized error is the
    MaestroException, whose `hierarchyRoot` (AssertionFailure, ElementNotFound)
    is the screen at failure. 2.x lists the hierarchy as a step artifact file.
    """
    if meta.get("hierarchy"):
        return meta["hierarchy"]
    error = meta.get("error")
    if isinstance(error, dict) and isinstance(error.get("hierarchyRoot"), dict):
        return error["hierarchyRoot"]
    for artifact in meta.get("artifacts") or []:
        if "HIERARCHY" in str(artifact.get("type", "")).upper() and artifact.get(
            "path"
        ):
            try:
                with open(
                    os.path.join(os.path.dirname(commands_path), artifact["path"])
                ) as f:
                    return json.load(f)
            except (OSError, ValueError):
                return None
    return None


def _report_entry(out: "Out", entry: dict, path: str, state: dict) -> None:
    meta = entry.get("metadata")
    meta = meta if isinstance(meta, dict) else {}
    command = entry.get("command")
    command = command if isinstance(command, dict) else {}
    name = _command_name(command)
    out(f"  FAILED {name}: {json.dumps(command.get(name), default=str)[:250]}")
    out(f"  error: {_error_message(meta.get('error'))}")
    hierarchy = _hierarchy(meta, path)
    priority: list = []
    _walk_priority(hierarchy, priority)
    out("  drag debug lines at failure:")
    for line in priority or ["    (none)"]:
        out(line)
    found: list = []
    _walk(hierarchy, found)
    if found:
        out("  elements of interest at failure:")
        for line in found:
            out(line)
    if hierarchy and not state["dumped_unfiltered"]:
        state["dumped_unfiltered"] = True
        everything: list = []
        _walk(hierarchy, everything, unfiltered=True)
        out(
            f"  first {MAX_ELEMENTS} labelled elements at failure (unfiltered, once per run):"
        )
        for line in everything:
            out(line)


def _gate_timeouts(out: "Out", path: str) -> None:
    """Print the flow's gate-timeout lines (#4113); the log is in logs/ beside commands.json."""
    log = os.path.join(os.path.dirname(path), "logs", "device-simulator.log")
    hits: deque = deque(maxlen=GATE_MAX)
    total = 0
    try:
        with open(log, errors="replace") as f:
            for line in f:
                if GATE_TEXT in line:
                    total += 1
                    hits.append(line.rstrip())
    except OSError:
        return
    if not total:
        return
    out(f"  {GATE_TEXT} in device-simulator.log ({total}, last {len(hits)}):")
    for line in hits:
        out("    " + line[:300])


def _is_failed(entry) -> bool:
    if not isinstance(entry, dict):
        return False
    meta = entry.get("metadata")
    return isinstance(meta, dict) and meta.get("status") == "FAILED"


def report(root: str) -> None:
    """Everything printed here comes from untrusted app/log data: never crash on its shape."""
    out = Out()
    commands_files = sorted(
        glob.glob(os.path.join(root, "*", "commands-*.json"))
        + glob.glob(os.path.join(root, "*", "*", "commands.json"))
    )
    failed_dirs = set()
    state = {"dumped_unfiltered": False}
    for path in commands_files:
        try:
            with open(path) as f:
                entries = json.load(f)
        except (OSError, ValueError) as exc:
            out(f"## {path}: unreadable ({exc})")
            continue
        if not isinstance(entries, list):
            out(
                f"## {path}: unexpected shape ({type(entries).__name__}, not a list); skipped"
            )
            continue
        failed = [e for e in entries if _is_failed(e)]
        if not failed:
            continue
        failed_dirs.add(
            os.path.join(root, os.path.relpath(path, root).split(os.sep)[0])
        )
        out(f"## {os.path.relpath(path, root)}")
        _gate_timeouts(out, path)
        for entry in failed:
            try:
                _report_entry(out, entry, path, state)
            except Exception as exc:  # noqa: BLE001 - keep printing the rest
                out(f"  (skipped a malformed entry: {type(exc).__name__}: {exc})")
    for directory in sorted(failed_dirs):
        log = os.path.join(directory, "maestro.log")
        if os.path.exists(log):
            out(f"## tail of {os.path.relpath(log, root)}")
            with open(log, errors="replace") as f:
                for line in f.readlines()[-LOG_TAIL:]:
                    out("  " + line.rstrip())
    if not failed_dirs:
        out(
            f"No failed commands found under {root}/ (a parse error leaves no commands file)."
        )


def main(root: str) -> None:
    # Everything below echoes app and log text. Suspend GitHub workflow-command
    # processing so a line starting with `::` (e.g. `::set-output`, `::error`)
    # can't act as a command; the random token is the only way to resume it.
    token = uuid.uuid4().hex
    print(f"::stop-commands::{token}", flush=True)
    try:
        report(root)
    finally:
        print(f"::{token}::", flush=True)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "maestro-debug")
