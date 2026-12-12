"""Tests for camera_loop.py, liveness_webcam.py and record_ear.py using a FAKE camera and a FAKE face finder
(no webcam, no window). They prove the wiring works; the real webcam run is a manual step."""
import random

import numpy as np
import pytest

from ai.liveness.camera_loop import draw_faces, draw_status, run_live, run_simulated, stream_faces
from ai.liveness.config import with_overrides
from ai.liveness.liveness_session import LivenessSession
from ai.liveness.liveness_webcam import run_preview
from ai.liveness.record_ear import collect_ear, count_blinks, save_csv, save_plot
from ai.liveness.ear import suggest_threshold
from ai.liveness.synthetic import SimulatedUser, make_face

FPS = 30.0


class FakeClock:
    def __init__(self, step=1 / FPS):
        self.t, self.step = -step, step

    def __call__(self):
        self.t += self.step
        return self.t


class FakeCapture:
    def __init__(self, n_frames):
        self.n, self.released = n_frames, False

    def read(self):
        if self.n <= 0:
            return False, None
        self.n -= 1
        return True, np.zeros((480, 640, 3), dtype=np.uint8)

    def release(self):
        self.released = True


class ScriptedProvider:
    """Returns the same faces on every frame."""
    def __init__(self, faces):
        self.faces, self.calls = faces, 0

    def process(self, frame, t):
        self.calls += 1
        return list(self.faces)


class ReactiveProvider:
    """A SimulatedUser that looks at the session's current instruction, like a real person would."""
    def __init__(self, session, user):
        self.session, self.user = session, user

    def process(self, frame, t):
        return self.user.faces_at(t, self.session.status(t).challenge)


# ---------------- stream_faces ----------------
def test_stream_faces_yields_every_frame_and_stops_when_the_camera_stops():
    provider = ScriptedProvider([make_face()])
    items = list(stream_faces(FakeCapture(10), provider, clock=FakeClock()))
    assert len(items) == 10 and provider.calls == 10
    assert all(len(faces) == 1 for _, _, faces in items)


def test_stream_faces_respects_the_time_limit():
    items = list(stream_faces(FakeCapture(1000), ScriptedProvider([]), max_seconds=1.0, clock=FakeClock()))
    assert 25 <= len(items) <= 35


# ---------------- run_live (the real-camera loop, with fakes) ----------------
def test_run_live_passes_with_a_cooperative_simulated_person():
    session = LivenessSession(rng=random.Random(3))
    provider = ReactiveProvider(session, SimulatedUser("good", seed=3))
    result, fps = run_live(session, provider, FakeCapture(2000), show=False, max_seconds=30, clock=FakeClock())
    assert result.passed and fps == pytest.approx(FPS, rel=0.1)


def test_run_live_fails_on_a_static_photo():
    session = LivenessSession(rng=random.Random(3))
    provider = ReactiveProvider(session, SimulatedUser("static_photo"))
    result, _ = run_live(session, provider, FakeCapture(2000), show=False, max_seconds=30, clock=FakeClock())
    assert not result.passed and result.failure_reason.startswith("timeout:")


def test_run_live_reports_session_timeout():
    session = LivenessSession(rng=random.Random(3))
    provider = ReactiveProvider(session, SimulatedUser("static_photo"))
    result, _ = run_live(session, provider, FakeCapture(2000), show=False, max_seconds=2.0, clock=FakeClock())
    assert not result.passed and result.failure_reason == "session_timeout"


def test_run_live_reports_a_camera_that_stops():
    session = LivenessSession(rng=random.Random(3))
    result, _ = run_live(session, ScriptedProvider([make_face()]), FakeCapture(15), show=False,
                         max_seconds=30, clock=FakeClock())
    assert not result.passed and result.failure_reason == "camera_read_failed"


# ---------------- run_simulated ----------------
def test_run_simulated_has_a_session_time_limit():
    cfg = with_overrides(challenge_timeout_s=100.0)
    session = LivenessSession(cfg, rng=random.Random(1))
    result = run_simulated(session, SimulatedUser("static_photo"), max_seconds=2.0)
    assert result.failure_reason == "session_timeout"


# ---------------- drawing (must not crash and must change pixels) ----------------
def test_drawing_changes_the_picture():
    img = np.zeros((480, 640, 3), dtype=np.uint8)
    draw_faces(img, [make_face()])
    assert img.any()
    img2 = np.zeros((480, 640, 3), dtype=np.uint8)
    session = LivenessSession(rng=random.Random(1))
    session.start(0.0)
    draw_status(img2, session.status(0.0), 30.0)
    assert img2.any()
    session.abort(1.0, "user_quit")
    draw_status(img2, session.status(1.0), 30.0)


# ---------------- liveness_webcam.run_preview (task B7) ----------------
def test_preview_reports_frames_fps_and_faces():
    stats = run_preview(FakeCapture(90), ScriptedProvider([make_face()]), show=False, clock=FakeClock())
    assert stats.frames == 90 and stats.frames_with_face == 90
    assert stats.fps == pytest.approx(FPS, rel=0.05) and stats.fps_ok


def test_preview_flags_a_low_frame_rate():
    stats = run_preview(FakeCapture(30), ScriptedProvider([]), show=False, clock=FakeClock(step=1 / 8.0))
    assert stats.fps == pytest.approx(8.0, rel=0.05) and not stats.fps_ok and stats.frames_with_face == 0


# ---------------- record_ear (task B8) ----------------
def blink_provider(blink_frames):
    """Provider whose eyes are closed on the listed frame numbers."""
    class P:
        n = -1

        def process(self, frame, t):
            self.n += 1
            return [make_face(eye_open=0.0 if self.n in blink_frames else 1.0)]
    return P()


def test_collect_ear_records_one_value_per_frame_and_the_blinks_show_up():
    closed = set()
    for start in range(20, 580, 56):            # ten blinks of 5 frames
        closed.update(range(start, start + 5))
    times, right, left, avg = collect_ear(FakeCapture(600), blink_provider(closed), seconds=30, show=False,
                                          clock=FakeClock())
    assert len(times) == len(avg) == 600 and min(avg) == pytest.approx(0.0) and max(avg) == pytest.approx(0.30)
    s = suggest_threshold(avg)
    assert s.ok and count_blinks(avg, s.threshold) == len(range(20, 580, 56))


def test_collect_ear_records_none_when_there_is_no_single_face():
    class NoFace:
        def process(self, frame, t):
            return []
    _, _, _, avg = collect_ear(FakeCapture(10), NoFace(), seconds=5, show=False, clock=FakeClock())
    assert avg == [None] * 10


def test_csv_and_plot_files_are_written(tmp_path):
    avg = [0.30] * 50 + [0.05] * 5 + [0.30] * 50 + [None] * 3
    times = [i / FPS for i in range(len(avg))]
    save_csv(tmp_path / "ear_log.csv", times, avg, avg, avg)
    s = suggest_threshold(avg)
    save_plot(tmp_path / "plot" / "ear_plot.png", times, avg, s, show=False)
    assert (tmp_path / "ear_log.csv").read_text().splitlines()[0] == "time_s,ear_right,ear_left,ear_avg"
    png = (tmp_path / "plot" / "ear_plot.png").read_bytes()
    assert png[:8] == b"\x89PNG\r\n\x1a\n" and len(png) > 5000


# ---------------- friendly start-up problems (no long tracebacks for a beginner) ----------------
def test_open_pipeline_explains_a_missing_model(monkeypatch):
    import ai.liveness.landmarks as landmarks
    from ai.liveness.camera_loop import open_pipeline

    def no_model(*a, **k):
        raise FileNotFoundError("Model file not found: x\nRun:  python ai/liveness/download_model.py")

    monkeypatch.setattr(landmarks, "FaceLandmarkProvider", no_model)
    with pytest.raises(SystemExit, match="download_model.py"):
        open_pipeline(0)


def test_open_pipeline_releases_the_model_when_the_camera_cannot_be_opened(monkeypatch):
    import ai.liveness.camera_loop as camera_loop
    import ai.liveness.landmarks as landmarks

    class FakeProvider:
        closed = False

        def __init__(self, *a, **k):
            pass

        def close(self):
            FakeProvider.closed = True

    def busy_camera(index):
        raise RuntimeError("Cannot open camera 0. Close other apps that use the camera")

    monkeypatch.setattr(landmarks, "FaceLandmarkProvider", FakeProvider)
    monkeypatch.setattr(camera_loop, "open_camera", busy_camera)
    with pytest.raises(SystemExit, match="Cannot open camera"):
        camera_loop.open_pipeline(0)
    assert FakeProvider.closed


def test_close_pipeline_is_safe_with_nothing_open():
    from ai.liveness.camera_loop import close_pipeline
    close_pipeline(None, None)
    cap = FakeCapture(0)

    class P:
        closed = False

        def close(self):
            P.closed = True

    close_pipeline(P(), cap)
    assert cap.released and P.closed
