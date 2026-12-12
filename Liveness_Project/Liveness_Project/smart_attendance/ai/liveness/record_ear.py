"""
record_ear.py  --  task B8   (record EAR while you blink, plot it, choose a first threshold)
============================================================================================
    python ai/liveness/record_ear.py --seconds 20

1. Sit normally in front of the webcam, in normal light.
2. Keep looking at the camera and blink naturally about 10 times in 20 seconds
   (do not move your head).
3. The program saves:
      ear_recording/ear_log.csv   every frame: time, right eye, left eye, average
      ear_recording/ear_plot.png  EAR over time  ->  THIS IS THE B8 DELIVERABLE
   and prints a suggested threshold. Put the number in config.py (ear_threshold).

Look at the plot: every blink is a sharp dip. The threshold line should sit
between the "open" level and the bottom of the dips.
"""
from __future__ import annotations

import argparse
import csv
import sys
import time
from dataclasses import replace
from pathlib import Path
from typing import Callable, List, Optional, Sequence, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import cv2

from ai.liveness.blink import BlinkDetector
from ai.liveness.camera_loop import draw_faces, open_camera, put_text, stream_faces
from ai.liveness.config import CONFIG
from ai.liveness.ear import ThresholdSuggestion, face_ear, suggest_threshold


def collect_ear(capture, provider, seconds: float, show: bool = True,
                clock: Callable[[], float] = time.monotonic
                ) -> Tuple[List[float], List[Optional[float]], List[Optional[float]], List[Optional[float]]]:
    """Record (times, right EAR, left EAR, average EAR). None where no face was found."""
    times, right, left, avg = [], [], [], []
    t_first = None
    for t, frame, faces in stream_faces(capture, provider, seconds, clock):
        t_first = t if t_first is None else t_first
        times.append(t - t_first)
        if len(faces) == 1:
            r, l, a = face_ear(faces[0].points_px)
        else:
            r = l = a = None
        right.append(r), left.append(l), avg.append(a)
        if show:
            display = cv2.flip(frame, 1)
            draw_faces(display, faces)
            put_text(display, f"Blink naturally ~10 times   {max(0.0, seconds - times[-1]):.0f}s left",
                     (20, 40), (0, 220, 255), 0.8, 2)
            put_text(display, "EAR " + ("-" if a is None else f"{a:.2f}"), (20, 75), (255, 255, 255), 0.8, 2)
            cv2.imshow("Record EAR (q to stop)", display)
            if cv2.waitKey(1) & 0xFF in (27, ord("q")):
                break
    return times, right, left, avg


def count_blinks(ears: Sequence[Optional[float]], threshold: float) -> int:
    """How many blinks the BlinkDetector finds in a recording, at a given threshold."""
    detector = BlinkDetector(replace(CONFIG, ear_threshold=threshold))
    for e in ears:
        detector.update(e)
    return detector.blink_count


def save_csv(path: Path, times, right, left, avg) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["time_s", "ear_right", "ear_left", "ear_avg"])
        for row in zip(times, right, left, avg):
            writer.writerow(["" if v is None else f"{v:.4f}" for v in row])


def save_plot(path: Path, times, ears, suggestion: ThresholdSuggestion, show: bool = False) -> None:
    import matplotlib
    if not show:
        matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    y = [float("nan") if e is None else e for e in ears]
    fig, ax = plt.subplots(figsize=(10, 4))
    ax.plot(times, y, linewidth=1.2, label="EAR (average of both eyes)")
    ax.axhline(CONFIG.ear_threshold, color="gray", linestyle=":", label=f"current config threshold {CONFIG.ear_threshold:.2f}")
    if suggestion.threshold is not None:
        ax.axhline(suggestion.threshold, color="red", linestyle="--", label=f"suggested threshold {suggestion.threshold:.2f}")
    ax.set_xlabel("time (s)")
    ax.set_ylabel("EAR")
    ax.set_title("Eye aspect ratio while blinking (each dip = one blink)")
    ax.legend(loc="lower right")
    ax.grid(alpha=0.3)
    fig.tight_layout()
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, dpi=150)
    if show:
        plt.show()
    plt.close(fig)


def main(argv: Optional[Sequence[str]] = None):
    p = argparse.ArgumentParser(description="Record EAR while blinking and suggest a threshold.")
    p.add_argument("--seconds", type=float, default=20.0)
    p.add_argument("--camera", type=int, default=0)
    p.add_argument("--out-dir", default="ear_recording")
    p.add_argument("--no-show", action="store_true", help="do not open the plot window")
    args = p.parse_args(argv)

    from ai.liveness.camera_loop import close_pipeline, open_pipeline
    provider, capture = open_pipeline(args.camera, max_faces=1)
    try:
        times, right, left, avg = collect_ear(capture, provider, args.seconds)
    finally:
        close_pipeline(provider, capture)

    out = Path(args.out_dir)
    save_csv(out / "ear_log.csv", times, right, left, avg)
    suggestion = suggest_threshold(avg)
    save_plot(out / "ear_plot.png", times, avg, suggestion, show=not args.no_show)
    print(suggestion.message)
    if suggestion.ok:
        print(f"Blinks found at that threshold: {count_blinks(avg, suggestion.threshold)} "
              f"(compare with how many times YOU really blinked)")
        print(f"-> put  ear_threshold = {suggestion.threshold:.2f}  in ai/liveness/config.py")
    print(f"Saved: {out / 'ear_plot.png'} and {out / 'ear_log.csv'}")
    return suggestion


if __name__ == "__main__":
    main()
