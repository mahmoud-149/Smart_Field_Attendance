"""Tests for trial_runner.py, summarize_trials.py and records.py.
The numbers in these tests are made-up TEST DATA, they are not results of any real experiment."""
import csv

import pytest

from ai.liveness.records import load_records, save_record
from ai.liveness.summarize_trials import load_rows, main as summarize_main, summarize, wilson_interval
from ai.liveness.trial_runner import FIELDS, main as trial_main


def row(participant="P01", condition="normal", attack="none", passed=1, reason="", simulated=0):
    return {"timestamp_utc": "2026-12-09T10:00:00+00:00", "participant": participant, "condition": condition,
            "attack": attack, "attempt": 1, "challenges": "blink+turn_left", "passed": passed,
            "failure_reason": reason, "duration_s": 3.0, "avg_fps": 28.0, "simulated": simulated, "notes": ""}


def write_csv(path, rows):
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)


# ---------------- Wilson interval ----------------
def test_wilson_interval_matches_known_values():
    lo, hi = wilson_interval(8, 10)
    assert lo == pytest.approx(0.490, abs=0.002) and hi == pytest.approx(0.943, abs=0.002)
    lo, hi = wilson_interval(0, 10)
    assert lo == 0.0 and hi == pytest.approx(0.278, abs=0.002)
    assert wilson_interval(0, 0) == (0.0, 0.0)
    lo, hi = wilson_interval(10, 10)
    assert hi == 1.0 and lo == pytest.approx(0.722, abs=0.002)


def test_more_attempts_give_a_narrower_interval():
    narrow = wilson_interval(80, 100)
    wide = wilson_interval(8, 10)
    assert (narrow[1] - narrow[0]) < (wide[1] - wide[0])


# ---------------- the trial runner (simulated dry run) ----------------
def test_simulated_trial_run_writes_one_row_per_attempt(tmp_path):
    out = tmp_path / "t.csv"
    rows = trial_main(["--participant", "P01", "--condition", "normal", "--attempts", "4", "--simulate", "good",
                       "--out", str(out)])
    assert len(rows) == 4
    with open(out, newline="") as f:
        saved = list(csv.DictReader(f))
    assert list(saved[0].keys()) == FIELDS and len(saved) == 4
    assert all(r["simulated"] == "1" and r["passed"] == "1" and r["attack"] == "none" for r in saved)


def test_simulated_static_photo_rows_record_the_failure_reason(tmp_path):
    out = tmp_path / "t.csv"
    trial_main(["--participant", "ME", "--attack", "printed_photo", "--attempts", "3", "--simulate", "static_photo",
                "--out", str(out)])
    with open(out, newline="") as f:
        saved = list(csv.DictReader(f))
    assert all(r["passed"] == "0" and r["failure_reason"].startswith("timeout:") for r in saved)


def test_the_header_is_written_only_once_when_appending(tmp_path):
    out = tmp_path / "t.csv"
    for _ in range(2):
        trial_main(["--participant", "P01", "--attempts", "2", "--simulate", "good", "--out", str(out)])
    assert out.read_text().count("timestamp_utc") == 1


# ---------------- the summarizer ----------------
def test_simulated_rows_are_ignored_unless_asked(tmp_path):
    p = tmp_path / "a.csv"
    write_csv(p, [row(simulated=1)] * 5)
    assert load_rows([p]) == [] and len(load_rows([p], include_simulated=True)) == 5
    assert "No real-person attempts logged yet" in summarize(load_rows([p]))


def test_pass_rate_bpcer_and_interval_for_real_people():
    rows = [row(passed=1)] * 8 + [row(passed=0, reason="timeout:blink")] * 2
    text = summarize(rows)
    assert "| normal | 10 | 8 | 80% | 49% to 94% | 20% |" in text
    assert "timeout:blink | 2" in text


def test_conditions_and_participants_are_separated():
    rows = ([row("P01", "normal", passed=1)] * 5 + [row("P02", "dim_light", passed=1)] * 3 +
            [row("P02", "dim_light", passed=0, reason="timeout:turn_left")] * 2)
    text = summarize(rows)
    assert "| normal | 5 | 5 | 100% |" in text and "| dim_light | 5 | 3 | 60% |" in text
    assert "| P01 | 5 | 5 | 100% |" in text and "| P02 | 5 | 3 | 60% |" in text
    assert "**All conditions** | 10 | 8 | 80%" in text


def test_attack_table_uses_apcer_where_passed_means_the_attack_worked():
    rows = ([row(attack="printed_photo", passed=0, reason="timeout:blink")] * 10 +
            [row(attack="replay_video", passed=1)] * 3 + [row(attack="replay_video", passed=0)] * 7)
    text = summarize(rows)
    assert "| printed_photo | 10 | 0 | 0% | 0% to 28% |" in text
    assert "| replay_video | 10 | 3 | 30% |" in text and "APCER" in text


def test_real_people_and_attacks_do_not_mix():
    text = summarize([row(passed=1), row(attack="printed_photo", passed=0)])
    assert "| **All conditions** | 1 | 1 | 100%" in text and "| printed_photo | 1 | 0 | 0%" in text


def test_command_line_saves_the_tables(tmp_path):
    p = tmp_path / "a.csv"
    write_csv(p, [row()] * 3)
    out = tmp_path / "docs" / "tables.md"
    summarize_main([str(p), "--out", str(out)])
    assert "## Real people" in out.read_text()


# ---------------- records ----------------
def test_records_round_trip_and_missing_file(tmp_path):
    p = tmp_path / "sub" / "r.jsonl"
    assert load_records(p) == []
    save_record(p, {"a": 1, "name": "علي"})
    save_record(p, {"a": 2})
    assert load_records(p) == [{"a": 1, "name": "علي"}, {"a": 2}]
