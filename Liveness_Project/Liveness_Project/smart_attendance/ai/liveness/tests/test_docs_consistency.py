"""The documentation must stay in step with the code: nothing is silently missing."""
import re
from dataclasses import fields
from pathlib import Path

from ai.liveness import challenge, clock_checks, decision, movement_checks
from ai.liveness.config import Config

ROOT = Path(__file__).resolve().parents[3]
DOCS = ROOT / "docs"


def text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def test_every_threshold_is_listed_on_the_mapping_page():
    page = text(DOCS / "mapping.md")
    missing = [f.name for f in fields(Config) if f"`{f.name}`" not in page]
    assert not missing, f"add these thresholds to docs/mapping.md section 4: {missing}"


def test_every_threshold_used_by_the_logic_is_named_in_the_port_spec():
    page = text(DOCS / "port_spec.md")
    missing = [f.name for f in fields(Config) if f.name != "min_fps" and f"`{f.name}`" not in page]
    assert not missing, f"name these thresholds in docs/port_spec.md: {missing}"


def test_the_vocabulary_in_the_port_spec_matches_the_code():
    page = text(DOCS / "port_spec.md")
    words = [decision.ALLOW, decision.BLOCK, decision.RETRY, decision.FALLBACK,
             decision.REASON_MOCK, decision.REASON_OUTSIDE, decision.REASON_WEAK_GPS, decision.REASON_MOVEMENT,
             decision.REASON_CLOCK, decision.REASON_LIVENESS, decision.REASON_MATCH, decision.REASON_LIMIT,
             decision.FLAG_MOCK, decision.FLAG_LIVENESS, decision.FLAG_WEAK_GPS, decision.FLAG_MISMATCH,
             movement_checks.FLAG_LOCATION_JUMP, movement_checks.FLAG_IMPOSSIBLE_SPEED,
             movement_checks.FLAG_FROZEN_LOCATION, movement_checks.FLAG_PERFECT_ACCURACY, clock_checks.FLAG_CLOCK_SKEW,
             challenge.BLINK, challenge.TURN_LEFT, challenge.TURN_RIGHT,
             "inside", "outside", "weak_gps",
             "multiple_faces", "face_lost", "face_jump", "face_size_jump", "identity_changed", "identity_unverifiable",
             "no_usable_frame", "user_quit", "session_timeout", "camera_read_failed", "timeout:", "wrong_direction:",
             "server", "anchor", "reboot", "none"]
    missing = [w for w in words if f"`{w}`" not in page and w not in page]
    assert not missing, f"missing from docs/port_spec.md section 0: {missing}"


def test_every_python_file_is_in_the_readme_folder_map():
    readme = text(ROOT / "README.md")
    missing = [p.name for p in (ROOT / "ai" / "liveness").glob("*.py") if p.name != "__init__.py" and p.name not in readme]
    assert not missing, f"add these files to the README folder map: {missing}"


def test_every_task_has_a_line_in_the_status_table():
    page = text(DOCS / "TASK_STATUS.md")
    ids = [f"B{n}" for n in range(1, 28)] + [f"S{n}" for n in range(1, 9)]
    missing = [i for i in ids if not re.search(rf"\|\s*{i}\s*\|", page)]
    assert not missing, f"missing from docs/TASK_STATUS.md: {missing}"


def test_no_leftover_placeholders_in_the_documents():
    for p in list(DOCS.glob("*.md")) + [ROOT / "README.md"]:
        assert "@@" not in text(p), f"unreplaced placeholder in {p.name}"
