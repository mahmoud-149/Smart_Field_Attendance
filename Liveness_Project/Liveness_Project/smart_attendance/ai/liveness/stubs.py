"""
stubs.py  --  task B1
=====================
A "stub" is a FAKE version of a function: same name, same inputs, same shape of
answer, but no real work inside (like a mannequin in a shop window).

Person A is building the real face-recognition functions. They will not be ready
before day 12, but your code needs to call them from day 1. So you call these
fakes now, and on day 12 (task S6 / B23) you swap them for A's real ones
(see face_api.py, which is the only place that decides which version is used).

The shape of every function here is defined in shared/contract.md.
"""
from __future__ import annotations

import os
from typing import List, NamedTuple, Optional, Sequence

import numpy as np

EMBEDDING_DIM = 512          # contract: embedding length
MODEL_VERSION = "stub-v0"    # contract: tag that says which model made the embedding
DEFAULT_THRESHOLD = 0.5      # contract: score >= threshold means "same person"


class VerifyResult(NamedTuple):
    """What verify() returns. A NamedTuple can be unpacked like a tuple:
        score, match = verify(a, b)
    or read by name:  result.score, result.match"""
    score: float
    match: bool


# The stub "decides" the match from this switch, not from the embeddings.
# Flip it to test both outcomes:   set_stub_match(False)
# or start the program with the environment variable STUB_MATCH=0
_forced_match = os.environ.get("STUB_MATCH", "1") != "0"


def set_stub_match(value: bool) -> None:
    """Switch the fake face match between True (same person) and False."""
    global _forced_match
    _forced_match = bool(value)


def get_embedding(frame: np.ndarray) -> Optional[List[float]]:
    """FAKE. The real one finds the face in `frame` (BGR image) and returns its
    512 numbers (float32, L2-normalised), or None if it finds no face."""
    rng = np.random.default_rng(12345)          # same fake numbers every time
    vector = rng.normal(size=EMBEDDING_DIM).astype(np.float32)
    vector /= np.linalg.norm(vector)
    return vector.tolist()


def verify(live_embedding: Sequence[float], enrolled_embedding: Sequence[float],
           threshold: float = DEFAULT_THRESHOLD) -> VerifyResult:
    """FAKE. The real one compares the two embeddings and returns a similarity
    score; match = (score >= threshold). The stub just returns the switch."""
    score = 0.90 if _forced_match else 0.10
    return VerifyResult(score=score, match=_forced_match)
