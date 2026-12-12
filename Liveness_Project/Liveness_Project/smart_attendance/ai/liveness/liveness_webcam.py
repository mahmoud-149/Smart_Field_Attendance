"""
liveness_webcam.py  --  task B7   (webcam + MediaPipe, draw the landmarks, check the FPS)
=========================================================================================
    python ai/liveness/liveness_webcam.py

Opens the webcam, finds your face with MediaPipe, draws the landmarks on it and
shows, live:   EAR (how open your eyes are),  yaw (where your nose is between
the cheeks),  and the FPS (frames per second).

Why the FPS matters: a blink lasts only about 0.1 to 0.4 seconds. If the
program processes too few frames per second it can miss a blink completely.
The program prints a verdict at the end (limit: config.min_fps).

First time only:   python ai/liveness/download_model.py
Quit: press q or ESC (or use --seconds 20 to stop by itself).

Quick manual checks to do once (they confirm the maths on YOUR face):
  * look straight   -> yaw about 0.50, EAR about 0.25 to 0.35
  * close your eyes -> EAR drops close to 0
  * turn your head to YOUR LEFT  -> yaw goes UP (above 0.5)
  * turn your head to YOUR RIGHT -> yaw goes DOWN (below 0.5)
"""
from __future__ import annotations

import argparse
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Optional, Sequence

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import cv2

from ai.liveness.camera_loop import draw_faces, open_camera, put_text, stream_faces
from ai.liveness.config import CONFIG, Config
from ai.liveness.ear import face_ear
from ai.liveness.head_turn import yaw_ratio


@dataclass(frozen=True)
class WebcamStats:
    frames: int
    frames_with_face: int
    seconds: float
    fps: float
    fps_ok: bool


def run_preview(capture, provider, show: bool = True, seconds: Optional[float] = None,
                cfg: Config = CONFIG, clock: Callable[[], float] = time.monotonic) -> WebcamStats:
    frames = with_face = 0
    t_first = t_last = 0.0
    for t, frame, faces in stream_faces(capture, provider, seconds, clock):
        if frames == 0:
            t_first = t
        t_last = t
        frames += 1
        if faces:
            with_face += 1
        if show:
            display = cv2.flip(frame, 1)               # mirror, like a selfie camera
            draw_faces(display, faces)
            fps_now = (frames - 1) / max(t - t_first, 1e-6) if frames > 1 else 0.0
            lines = [f"FPS {fps_now:.0f}   faces {len(faces)}"]
            if faces:
                _, _, ear = face_ear(faces[0].points_px)
                lines.append(f"EAR {ear:.2f}   yaw {yaw_ratio(faces[0].points_px, cfg.mirror_input):.2f}")
            for i, text in enumerate(lines):
                put_text(display, text, (20, 35 + 30 * i), (0, 220, 255), 0.8, 2)
            cv2.imshow("Liveness webcam (q to quit)", display)
            if cv2.waitKey(1) & 0xFF in (27, ord("q")):
                break
    elapsed = t_last - t_first
    fps = (frames - 1) / elapsed if frames > 1 and elapsed > 0 else 0.0
    return WebcamStats(frames, with_face, elapsed, fps, fps >= cfg.min_fps)


def main(argv: Optional[Sequence[str]] = None) -> WebcamStats:
    p = argparse.ArgumentParser(description="Webcam + MediaPipe landmark preview.")
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--seconds", type=float, default=None, help="stop automatically after N seconds")
    args = p.parse_args(argv)

    from ai.liveness.camera_loop import close_pipeline, open_pipeline
    provider, capture = open_pipeline(args.camera)
    try:
        stats = run_preview(capture, provider, show=True, seconds=args.seconds)
    finally:
        close_pipeline(provider, capture)

    print(f"Frames: {stats.frames}   with a face: {stats.frames_with_face}   "
          f"time: {stats.seconds:.1f} s   average FPS: {stats.fps:.1f}")
    if stats.fps_ok:
        print(f"FPS is OK (limit {CONFIG.min_fps:.0f}).")
    else:
        print(f"FPS is LOW (limit {CONFIG.min_fps:.0f}): blinks can be missed. Close other programs, "
              f"improve the lighting (dark rooms slow some cameras), or lower the camera resolution.")
    return stats


if __name__ == "__main__":
    main()
