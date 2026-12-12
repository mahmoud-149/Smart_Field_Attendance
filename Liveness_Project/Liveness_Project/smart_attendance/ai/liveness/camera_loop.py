"""
camera_loop.py  --  camera helpers shared by the webcam tools
=============================================================
  open_camera()      opens the webcam
  stream_faces()     yields (time, frame, faces) for every camera frame
  draw_faces()       draws the landmarks on a picture
  run_live()         runs a LivenessSession on the real camera, with a window
  run_simulated()    runs a LivenessSession on a SimulatedUser (no camera, no window)

Keys in the window:  q or ESC = quit.
The picture is shown MIRRORED (like a mirror / selfie camera) so that turning
left on the screen is the same as turning left in real life. The detection
itself always uses the original, un-mirrored frame.
"""
from __future__ import annotations

import time
from typing import Callable, Iterator, List, Optional, Sequence, Tuple

import cv2
import numpy as np

from ai.liveness.ear import LEFT_EYE, RIGHT_EYE
from ai.liveness.head_turn import LEFT_CHEEK, NOSE_TIP, RIGHT_CHEEK
from ai.liveness.landmarks import FaceObservation
from ai.liveness.liveness_session import LivenessResult, LivenessSession, SessionStatus
from ai.liveness.synthetic import SimulatedUser

GREEN, RED, YELLOW, WHITE, BLUE = (0, 220, 0), (0, 0, 230), (0, 220, 255), (255, 255, 255), (255, 120, 0)


def open_camera(index: int = 0):
    capture = cv2.VideoCapture(index)
    if not capture.isOpened():
        raise RuntimeError(f"Cannot open camera {index}. Close other apps that use the camera, "
                           f"or try --camera 1.")
    return capture


def open_pipeline(camera_index: int = 0, max_faces: int = 2):
    """Open the MediaPipe model AND the camera. On a problem (model file missing, camera busy)
    stop with ONE clear message instead of a long error. Returns (provider, capture)."""
    from ai.liveness.landmarks import FaceLandmarkProvider
    provider = None
    try:
        provider = FaceLandmarkProvider(max_faces=max_faces)
        capture = open_camera(camera_index)
    except (FileNotFoundError, RuntimeError) as exc:
        if provider is not None:
            provider.close()
        raise SystemExit(f"ERROR: {exc}") from None
    return provider, capture


def close_pipeline(provider, capture) -> None:
    """Release the camera, the model and any window (safe to call more than once)."""
    if capture is not None:
        capture.release()
    if provider is not None:
        provider.close()
    try:
        cv2.destroyAllWindows()
    except cv2.error:
        pass                                   # a headless OpenCV build has no windows


def stream_faces(capture, provider, max_seconds: Optional[float] = None,
                 clock: Callable[[], float] = time.monotonic
                 ) -> Iterator[Tuple[float, np.ndarray, List[FaceObservation]]]:
    """Read frames from the camera and find the faces in each one."""
    t_start = clock()
    while True:
        ok, frame = capture.read()
        if not ok:
            return
        t = clock()
        if max_seconds is not None and t - t_start > max_seconds:
            return
        yield t, frame, provider.process(frame, t)


def put_text(img, text: str, org: Tuple[int, int], color=WHITE, scale: float = 0.6, thickness: int = 1) -> None:
    """Text with a dark outline so it is readable on any background."""
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), thickness + 2, cv2.LINE_AA)
    cv2.putText(img, text, org, cv2.FONT_HERSHEY_SIMPLEX, scale, color, thickness, cv2.LINE_AA)


def draw_faces(display: np.ndarray, faces: Sequence[FaceObservation], mirror: bool = True) -> None:
    """Draw all landmarks (green), the eye points (yellow) and nose/cheeks (blue)."""
    w = display.shape[1]

    def px(x: float) -> int:
        return int(w - 1 - x) if mirror else int(x)

    for face in faces:
        for x, y in face.points_px:
            cv2.circle(display, (px(x), int(y)), 1, GREEN, -1)
        for group, color in ((RIGHT_EYE, YELLOW), (LEFT_EYE, YELLOW),
                             ((NOSE_TIP, RIGHT_CHEEK, LEFT_CHEEK), BLUE)):
            for idx in group:
                x, y = face.points_px[idx]
                cv2.circle(display, (px(x), int(y)), 3, color, -1)


def draw_status(display: np.ndarray, status: SessionStatus, fps: float) -> None:
    h = display.shape[0]
    if status.done:
        text, color = ("PASSED", GREEN) if status.passed else (f"FAILED: {status.failure_reason}", RED)
        put_text(display, text, (20, 50), color, 1.0, 2)
    else:
        put_text(display, status.instruction, (20, 50), YELLOW, 1.0, 2)
        put_text(display, f"time left: {status.remaining_s:.1f} s   (challenge {status.challenge_index + 1})",
                 (20, 85), WHITE, 0.6)
    ear = "-" if status.ear is None else f"{status.ear:.2f}"
    yaw = "-" if status.yaw_ratio is None else f"{status.yaw_ratio:.2f}"
    put_text(display, f"EAR {ear}   yaw {yaw}   faces {status.face_count}   FPS {fps:.0f}",
             (20, h - 20), WHITE, 0.6)


def run_live(session: LivenessSession, provider, capture, show: bool = True,
             max_seconds: float = 60.0, window_name: str = "Liveness check",
             clock: Callable[[], float] = time.monotonic,
             result_hold_ms: int = 1500) -> Tuple[LivenessResult, float]:
    """Run one liveness session on a camera. Returns (result, average FPS)."""
    t_start = clock()
    session.start(t_start)
    status = session.status(t_start)
    frames = 0
    for t, frame, faces in stream_faces(capture, provider, max_seconds, clock):
        status = session.step(t, frame, faces)
        frames += 1
        fps = frames / max(t - t_start, 1e-6)
        if show:
            display = cv2.flip(frame, 1)
            draw_faces(display, faces)
            draw_status(display, status, fps)
            cv2.imshow(window_name, display)
            if cv2.waitKey(1) & 0xFF in (27, ord("q")):
                session.abort(t, "user_quit")
                status = session.status(t)
        if status.done:
            break
    t_end = clock()
    if not status.done:
        session.abort(t_end, "session_timeout" if t_end - t_start >= max_seconds else "camera_read_failed")
        status = session.status(t_end)
    fps = frames / max(t_end - t_start, 1e-6)
    if show and frames:
        display = cv2.flip(frame, 1)
        draw_status(display, status, fps)
        cv2.imshow(window_name, display)
        cv2.waitKey(result_hold_ms)
    return session.result, fps


def run_simulated(session: LivenessSession, user: SimulatedUser, fps: float = 30.0,
                  max_seconds: float = 30.0) -> LivenessResult:
    """Run one liveness session with a SimulatedUser, in virtual time (instant)."""
    dt = 1.0 / fps
    t = 0.0
    session.start(t)
    frame = np.zeros((user.frame_h, user.frame_w, 3), dtype=np.uint8)
    while True:
        status = session.status(t)
        faces = user.faces_at(t, status.challenge)
        status = session.step(t, frame, faces)
        if status.done:
            return session.result
        if t >= max_seconds:
            session.abort(t, "session_timeout")
            return session.result
        t += dt
