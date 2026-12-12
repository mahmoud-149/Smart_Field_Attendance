# Contract: Person A (face recognition)  <->  Person B (liveness + checks)

**STATUS: DRAFT v0.1, written by Person B. NOT AGREED YET.**

* **Task S1 (day 1):** sit with Person A, read every line, change what A disagrees with, then fill in section 9.
* **Task S3 (day 5):** FREEZE this file. Tell the **backend owner** and the **mobile developer** the final embedding format (section 3). After the freeze, a change needs everybody's agreement, because other people build on it.
* Lines marked **[AGREE]** are open decisions. They are my proposals, not facts.

---

## 1. Who gives what to whom

| B gives A | A gives B |
|---|---|
| a camera frame that already passed the liveness challenges (`best_frame`) | `get_embedding(frame)` |
| two embeddings to compare (live face vs enrolled face, and start vs end of a session) | `verify(live, enrolled)` |
| | `MODEL_VERSION` and `THRESHOLD` |

Until day 12 B uses fake versions of A's functions (`ai/liveness/stubs.py`). Same names, same shapes, so the swap on day 12 (task S6) changes nothing else.

## 2. The picture ("frame")

* Type: NumPy array, shape `(height, width, 3)`, `dtype=uint8`.
* Channel order: **BGR** (OpenCV default).
* Not mirrored. Full camera frame, not cropped.
* A finds and aligns the face inside `get_embedding`. **[AGREE]** (alternative: B crops/aligns using its landmarks and A gets a fixed-size crop.)

## 3. The embedding (this is what the backend and mobile developer must know)

* **512 numbers**, type **float32**, **L2-normalised** (vector length = 1.0, tolerance 0.001). **[AGREE]** (these are the example values from the task plan; A decides the real model's length.)
* In Python: a plain `list` of `float` (easy to put in JSON). **[AGREE]** (alternative: `numpy.float32` array.)
* **`model_version`**: a string such as `"arcface-r50-v1"`. It is stored next to every embedding.
  * Embeddings with different `model_version` are **never compared**.
  * Changing the model means every worker must be enrolled again. **[AGREE with the backend owner]**
* Storage on the server: raw `float32` little-endian bytes (512 x 4 = 2048 bytes) plus `model_version`. Over JSON: a list of 512 numbers. **[AGREE with the backend owner]**
* Privacy: only embeddings are stored. Camera pictures are not saved by B's code.

## 4. The functions A provides (module path: **[AGREE]**, for example `ai.recognition.face_api`)

### `get_embedding(frame) -> list[float] | None`
* Returns the embedding of the face in `frame`.
* Returns **`None`** if no face is found. It must **not** raise an error for "no face".
* If several faces are found, use the largest one. (B already makes sure there is exactly one face in `best_frame`.)
* Raises `ValueError` if `frame` has the wrong shape or type.

### `verify(live_embedding, enrolled_embedding) -> VerifyResult(score, match)`
* `score`: **cosine similarity**, from -1 to 1. For L2-normalised vectors it is the dot product. Higher means more similar.
* `match`: `True` if `score >= THRESHOLD`.
* Returns a named tuple, so both `score, match = verify(a, b)` and `result.match` work.

### `MODEL_VERSION: str`   and   `THRESHOLD: float`
* `THRESHOLD` is chosen by A from A's own error-rate measurements and reported in A's part of the project report.

## 5. Threshold format

* One number, same scale as `score` (cosine similarity).
* B also uses `verify(...).score` once per check-in to ask "is the person at the end of the challenges the same person as at the start?" (swap protection, `identity_min_similarity` in `config.py`). **[AGREE]** that the same score scale is OK for that, or give B a separate number.

## 6. Plugging A's code into B's code (task S6, day 12)

B's code never imports A's code directly. Everything goes through `ai/liveness/face_api.py`.

```
Windows (cmd):   set FACE_API_MODULE=ai.recognition.face_api
Mac / Linux:     export FACE_API_MODULE=ai.recognition.face_api
python ai/liveness/run_checkin.py --gps-trace ai/liveness/data/gps_traces/normal_walk.csv
```

The module must expose `get_embedding`, `verify` and `MODEL_VERSION`. If one is missing, B's code stops with a clear message.

## 7. What B provides to the others

* **Backend owner:** the attendance **record** (JSON, see `docs/port_spec.md` section 13) and the **flag** names that appear on the dashboard (`mock_location`, `liveness_failed`, `location_jump`, ...).
* **Mobile developer:** `docs/port_spec.md` (every function with pseudocode), `docs/mapping.md` (what changes on a phone), `docs/golden_vectors.json` (inputs with expected outputs to test the port).
* **A:** `LivenessResult.best_frame` (the frame to recognise) and the one-face guarantee.

## 8. Open decisions (copy them to the daily notes)

| # | Decision | Proposal | Agreed? |
|---|---|---|---|
| 1 | Embedding length and type | 512 x float32, L2-normalised | |
| 2 | Python type of an embedding | `list[float]` | |
| 3 | A detects/aligns the face, or B crops it | A does it | |
| 4 | Threshold value and who owns it | A owns `THRESHOLD`, cosine similarity | |
| 5 | `model_version` naming, re-enrolment rule | string, all workers re-enrol on a change | |
| 6 | Same score scale for the start-vs-end check | yes | |
| 7 | Time budget for `get_embedding` on the target phone | to be measured | |
| 8 | Module path of A's code | `ai.recognition.face_api` | |
| 9 | Meaning of the decision `fallback` | "save as UNVERIFIED and send to a supervisor for manual review" (B's working definition in `decision.py`) | |

## 9. Sign-off (task S3)

| Person | Role | Date | Agreed |
|---|---|---|---|
| | Person A | | |
| | Person B | | |
| | Backend owner | | |
| | Mobile developer | | |

## 10. Change log

| Version | Date | Change | By |
|---|---|---|---|
| 0.1 | | first draft | Person B |
