"""
landmarks.py  --  wraps MediaPipe so the rest of the code never touches it
==========================================================================
MediaPipe finds a face in an image and returns "landmarks": 478 numbered points
(corners of the eyes, tip of the nose, edge of the cheeks, ...). Every point
has an x and y between 0 and 1 (a fraction of the image width / height).
We convert them to PIXELS so that distances are measured correctly.

MediaPipe API note (task B2: "check the current documentation"):
    The old API  mp.solutions.face_mesh  was REMOVED in current MediaPipe
    (checked on version 0.10.33). The current one is the Tasks API,
    mp.tasks.vision.FaceLandmarker, which needs a separate model file
    (face_landmarker.task, ~3.7 MB). Download it once with:
        python ai/liveness/download_model.py
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import List, Optional, Tuple

import numpy as np

MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_landmarker/"
             "face_landmarker/float16/1/face_landmarker.task")
DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / "models" / "face_landmarker.task"


@dataclass
class FaceObservation:
    """One detected face in one frame."""
    points_px: np.ndarray   # shape (N, 2): landmark positions in pixels (x, y)
    frame_w: int
    frame_h: int

    @property
    def bbox(self) -> Tuple[float, float, float, float]:
        """Bounding box (x, y, width, height) of all landmarks, in pixels."""
        xs, ys = self.points_px[:, 0], self.points_px[:, 1]
        x0, y0 = float(xs.min()), float(ys.min())
        return x0, y0, float(xs.max()) - x0, float(ys.max()) - y0

    @property
    def width(self) -> float:
        return self.bbox[2]

    @property
    def center(self) -> Tuple[float, float]:
        x, y, w, h = self.bbox
        return x + w / 2, y + h / 2


class FaceLandmarkProvider:
    """Finds faces (up to `max_faces`, we need >1 to notice a second person)."""

    def __init__(self, model_path: Optional[str] = None, max_faces: int = 2,
                 min_confidence: float = 0.5):
        # Imported here so that the rest of the project (and the tests) work
        # even on a computer where MediaPipe is not installed yet.
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision

        path = Path(model_path or os.environ.get("FACE_LANDMARKER_MODEL") or DEFAULT_MODEL_PATH)
        if not path.exists():
            raise FileNotFoundError(
                f"Model file not found: {path}\n"
                f"Run:  python ai/liveness/download_model.py\n"
                f"(or download {MODEL_URL} and put it at that path)")
        options = vision.FaceLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(path)),
            running_mode=vision.RunningMode.VIDEO,   # video mode = tracks faces between frames
            num_faces=max_faces,
            min_face_detection_confidence=min_confidence,
            min_face_presence_confidence=min_confidence,
            min_tracking_confidence=min_confidence,
        )
        self._mp = mp
        self._landmarker = vision.FaceLandmarker.create_from_options(options)
        self._last_ts_ms = -1

    def process(self, frame_bgr: np.ndarray, t_s: float) -> List[FaceObservation]:
        """frame_bgr: an OpenCV image (H x W x 3, uint8). t_s: time in seconds."""
        h, w = frame_bgr.shape[:2]
        rgb = np.ascontiguousarray(frame_bgr[:, :, ::-1])      # OpenCV is BGR, MediaPipe wants RGB
        mp_image = self._mp.Image(image_format=self._mp.ImageFormat.SRGB, data=rgb)
        ts_ms = max(int(t_s * 1000), self._last_ts_ms + 1)     # timestamps must strictly increase
        self._last_ts_ms = ts_ms
        result = self._landmarker.detect_for_video(mp_image, ts_ms)
        faces: List[FaceObservation] = []
        for landmarks in result.face_landmarks:
            pts = np.array([[p.x * w, p.y * h] for p in landmarks], dtype=np.float32)
            faces.append(FaceObservation(pts, w, h))
        return faces

    def close(self) -> None:
        self._landmarker.close()
