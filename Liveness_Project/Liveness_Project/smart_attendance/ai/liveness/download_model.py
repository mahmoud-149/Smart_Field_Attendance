"""
Downloads the MediaPipe face landmarker model (about 3.7 MB) once.

    python ai/liveness/download_model.py

It is saved to ai/liveness/models/face_landmarker.task
"""
import sys
import urllib.request
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from ai.liveness.landmarks import DEFAULT_MODEL_PATH, MODEL_URL


def main() -> None:
    DEFAULT_MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    if DEFAULT_MODEL_PATH.exists():
        print(f"Already downloaded: {DEFAULT_MODEL_PATH}")
        return
    print(f"Downloading {MODEL_URL} ...")
    tmp = DEFAULT_MODEL_PATH.with_suffix(".part")
    try:
        urllib.request.urlretrieve(MODEL_URL, tmp)
    except OSError as exc:                       # no internet, blocked site, ...
        tmp.unlink(missing_ok=True)
        raise SystemExit(f"ERROR: could not download the model ({exc}).\n"
                         f"Check your internet connection, or download the file by hand from\n  {MODEL_URL}\n"
                         f"and save it as\n  {DEFAULT_MODEL_PATH}") from None
    if tmp.stat().st_size < 1_000_000:
        tmp.unlink()
        raise SystemExit("Download looks wrong (file too small). Check your internet connection.")
    tmp.replace(DEFAULT_MODEL_PATH)
    print(f"Saved to {DEFAULT_MODEL_PATH}")


if __name__ == "__main__":
    main()
