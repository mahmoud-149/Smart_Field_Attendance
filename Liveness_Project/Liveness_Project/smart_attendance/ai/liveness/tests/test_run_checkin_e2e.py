"""End-to-end tests (task S7/B25 logic part): GPS trace -> checks -> liveness -> face match -> decision -> saved record.
Uses the SIMULATED user and Person A's STUBS. The real-webcam end-to-end test is a manual step (docs/bug_list.md)."""
import random
from pathlib import Path

import pytest

from ai.liveness import face_api, stubs
from ai.liveness.camera_loop import run_simulated
from ai.liveness.clock_checks import ClockAnchor
from ai.liveness.liveness_session import LivenessSession
from ai.liveness.movement_checks import load_gps_trace
from ai.liveness.records import load_records
from ai.liveness.run_checkin import ClockInputs, DEFAULT_SITES, load_sites, main, perform_checkin
from ai.liveness.synthetic import SimulatedUser

TRACES = Path(__file__).resolve().parents[1] / "data" / "gps_traces"
SITES = load_sites(DEFAULT_SITES)
NOW, MONO = 1_800_000_000.0, 5000.0
OK_CLOCK = ClockInputs(NOW, MONO, server_time_s=NOW)
ENROLLED = stubs.get_embedding(None)


@pytest.fixture(autouse=True)
def reset_stub_switch():
    stubs.set_stub_match(True)
    yield
    stubs.set_stub_match(True)


def simulated_runner(*behaviors):
    """Attempt N uses behaviors[N-1] (the last one repeats). Also counts the calls."""
    calls = []

    def runner(attempt):
        calls.append(attempt)
        behavior = behaviors[min(attempt, len(behaviors)) - 1]
        session = LivenessSession(rng=random.Random(attempt))
        return run_simulated(session, SimulatedUser(behavior, seed=attempt))

    runner.calls = calls
    return runner


def forbidden_runner(attempt):
    raise AssertionError("the worker must NOT be asked to do the challenges in this situation")


def checkin(trace, runner, clock=OK_CLOCK, tmp=None, **kw):
    return perform_checkin(worker_id="W001", sites=SITES, fixes=load_gps_trace(TRACES / trace),
                           clock_inputs=clock, liveness_runner=runner, enrolled_embedding=ENROLLED,
                           records_path=tmp, log=lambda *_: None, **kw)


# ---------------- the happy path ----------------
def test_normal_walk_inside_the_site_with_a_cooperative_user_is_allowed(tmp_path):
    out = tmp_path / "records.jsonl"
    rec = checkin("normal_walk.csv", simulated_runner("good"), tmp=out)
    assert rec["decision"] == "allow" and rec["verified"] is True and rec["attempts"] == 1
    assert rec["site_id"] == "SITE-A" and rec["reasons"] == [] and rec["flags"] == []
    assert rec["liveness"]["passed"] and len(rec["liveness"]["challenges"]) == 2
    assert rec["face_match"]["match"] is True and rec["face_match"]["model_version"] == face_api.MODEL_VERSION
    assert rec["gps"]["is_mock"] is False and rec["geofence"]["status"] == "inside"
    saved = load_records(out)
    assert len(saved) == 1 and saved[0]["record_id"] == rec["record_id"]


def test_the_record_never_contains_a_picture_or_an_embedding(tmp_path):
    rec = checkin("normal_walk.csv", simulated_runner("good"), tmp=tmp_path / "r.jsonl")
    text = str(rec)
    assert "best_frame" not in text and "embedding" not in text.replace("enrolled_embedding", "")


# ---------------- stops BEFORE the challenges ----------------
def test_outside_the_site_is_blocked_without_asking_for_liveness():
    rec = checkin("outside_site.csv", forbidden_runner)
    assert rec["decision"] == "block" and rec["reasons"] == ["outside_geofence"] and rec["liveness"] is None
    assert rec["site_id"] is None and rec["verified"] is False


def test_mock_location_is_blocked_and_flagged_without_liveness():
    rec = checkin("mock_flag.csv", forbidden_runner)
    assert rec["decision"] == "block" and "mock_location" in rec["flags"] and rec["gps"]["is_mock"] is True


def test_a_gps_jump_goes_to_manual_review_with_the_flag():
    rec = checkin("jump_50km.csv", forbidden_runner)
    assert rec["decision"] == "fallback" and "location_jump" in rec["flags"] and rec["verified"] is False


@pytest.mark.parametrize("trace,flag", [("frozen_location.csv", "frozen_location"),
                                        ("impossible_speed.csv", "impossible_speed"),
                                        ("perfect_accuracy.csv", "perfect_accuracy")])
def test_every_bad_gps_pattern_ends_in_manual_review(trace, flag):
    rec = checkin(trace, forbidden_runner)
    assert rec["decision"] == "fallback" and flag in rec["flags"]


def test_weak_gps_is_retried_until_the_limit_then_falls_back():
    rec = checkin("weak_gps.csv", forbidden_runner)
    assert rec["decision"] == "fallback" and rec["attempts"] == 3
    assert "weak_gps" in rec["flags"] and "retry_limit_reached" in rec["reasons"]


# ---------------- clock tampering ----------------
def test_device_clock_one_hour_wrong_while_online_is_flagged():
    rec = checkin("normal_walk.csv", forbidden_runner, clock=ClockInputs(NOW + 3600, MONO, server_time_s=NOW))
    assert rec["decision"] == "fallback" and "clock_skew" in rec["flags"] and rec["clock"]["skew_s"] == 3600


def test_device_clock_changed_while_offline_is_flagged():
    anchor = ClockAnchor(NOW - 300, NOW - 300, MONO - 300)
    clock = ClockInputs(NOW + 7200, MONO, None, anchor)
    rec = checkin("normal_walk.csv", forbidden_runner, clock=clock)
    assert rec["decision"] == "fallback" and "clock_skew" in rec["flags"] and rec["clock"]["source"] == "anchor"


def test_offline_with_an_untouched_clock_is_allowed():
    anchor = ClockAnchor(NOW - 300, NOW - 300, MONO - 300)
    rec = checkin("normal_walk.csv", simulated_runner("good"), clock=ClockInputs(NOW, MONO, None, anchor))
    assert rec["decision"] == "allow" and rec["clock"]["verified"] is True


def test_unverifiable_clock_does_not_block_but_is_recorded_as_unverified():
    rec = checkin("normal_walk.csv", simulated_runner("good"), clock=ClockInputs(NOW, MONO))
    assert rec["decision"] == "allow" and rec["clock"]["verified"] is False


# ---------------- liveness and face match failures ----------------
def test_a_static_photo_is_retried_then_falls_back_and_every_failure_is_flagged():
    runner = simulated_runner("static_photo")
    rec = checkin("normal_walk.csv", runner)
    assert runner.calls == [1, 2, 3]
    assert rec["decision"] == "fallback" and rec["attempts"] == 3 and rec["verified"] is False
    assert "liveness_failed" in rec["flags"] and "retry_limit_reached" in rec["reasons"]
    assert rec["liveness"]["passed"] is False and rec["face_match"] is None


def test_failing_once_then_succeeding_is_allowed_on_the_second_attempt():
    runner = simulated_runner("static_photo", "good")
    rec = checkin("normal_walk.csv", runner)
    assert rec["decision"] == "allow" and rec["attempts"] == 2 and runner.calls == [1, 2]


def test_a_second_person_in_view_fails_liveness():
    rec = checkin("normal_walk.csv", simulated_runner("two_faces"))
    assert rec["decision"] == "fallback" and rec["liveness"]["failure_reason"] == "multiple_faces"


def test_liveness_passes_but_the_face_does_not_match():
    stubs.set_stub_match(False)
    rec = checkin("normal_walk.csv", simulated_runner("good"))
    assert rec["decision"] == "fallback" and rec["attempts"] == 3
    assert rec["liveness"]["passed"] is True and rec["face_match"]["match"] is False
    assert "face_mismatch" in rec["flags"] and "liveness_failed" not in rec["flags"]


def test_recognition_finding_no_face_counts_as_no_match(monkeypatch):
    monkeypatch.setattr(face_api, "_get_embedding", lambda frame: None)
    rec = checkin("normal_walk.csv", simulated_runner("good"))
    assert rec["decision"] == "fallback" and rec["face_match"]["match"] is False


# ---------------- misc ----------------
def test_an_empty_gps_trace_is_an_error():
    with pytest.raises(ValueError):
        perform_checkin(worker_id="W", sites=SITES, fixes=[], clock_inputs=OK_CLOCK,
                        liveness_runner=forbidden_runner, enrolled_embedding=ENROLLED, log=lambda *_: None)


def test_records_are_appended_one_line_per_checkin(tmp_path):
    out = tmp_path / "r.jsonl"
    checkin("normal_walk.csv", simulated_runner("good"), tmp=out)
    checkin("outside_site.csv", forbidden_runner, tmp=out)
    assert [r["decision"] for r in load_records(out)] == ["allow", "block"]


def test_demo_sites_file_loads():
    assert [s.site_id for s in SITES] == ["SITE-A", "SITE-B"] and all(s.active for s in SITES)


# ---------------- the command line ----------------
def test_command_line_simulation_end_to_end(tmp_path, capsys):
    out = tmp_path / "cli.jsonl"
    rec = main(["--gps-trace", str(TRACES / "normal_walk.csv"), "--simulate", "good", "--seed", "3",
                "--out", str(out)])
    assert rec["decision"] == "allow" and len(load_records(out)) == 1
    assert "CHECK-IN RESULT" in capsys.readouterr().out


def test_command_line_stub_match_false_and_clock_offset(tmp_path):
    rec = main(["--gps-trace", str(TRACES / "normal_walk.csv"), "--simulate", "good", "--seed", "3",
                "--stub-match", "false", "--out", str(tmp_path / "a.jsonl")])
    assert rec["decision"] == "fallback" and "face_mismatch" in rec["flags"]
    stubs.set_stub_match(True)
    rec2 = main(["--gps-trace", str(TRACES / "normal_walk.csv"), "--simulate", "good",
                 "--device-clock-offset-s", "3600", "--out", str(tmp_path / "b.jsonl")])
    assert "clock_skew" in rec2["flags"]
    rec3 = main(["--gps-trace", str(TRACES / "normal_walk.csv"), "--simulate", "good", "--offline",
                 "--device-clock-offset-s", "3600", "--out", str(tmp_path / "c.jsonl")])
    assert "clock_skew" in rec3["flags"] and rec3["clock"]["source"] == "anchor"
