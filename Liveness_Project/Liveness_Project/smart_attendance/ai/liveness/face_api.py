"""
face_api.py  --  the ONE place where Person A's functions enter your code
=========================================================================
Everything else in ai/liveness imports get_embedding / verify from HERE.

* Default: the fakes from stubs.py are used.
* Day 12 (task S6 / B23): when Person A delivers the real module, tell this
  file where it is with ONE environment variable, no code change:

      Windows (cmd):   set FACE_API_MODULE=ai.recognition.face_api
      Mac / Linux:     export FACE_API_MODULE=ai.recognition.face_api

  That module must expose:  get_embedding(frame), verify(live, enrolled),
  and MODEL_VERSION   (exactly as written in shared/contract.md).
"""
from __future__ import annotations

import importlib
import os
from typing import Optional, Sequence

from ai.liveness.stubs import VerifyResult

_module_name = os.environ.get("FACE_API_MODULE", "").strip()

if _module_name:
    _mod = importlib.import_module(_module_name)
    _missing = [n for n in ("get_embedding", "verify", "MODEL_VERSION") if not hasattr(_mod, n)]
    if _missing:
        raise ImportError(f"{_module_name} is missing {_missing}; see shared/contract.md")
    _get_embedding, _verify, MODEL_VERSION = _mod.get_embedding, _mod.verify, _mod.MODEL_VERSION
    USING_STUBS = False
else:
    from ai.liveness import stubs as _stubs
    _get_embedding, _verify, MODEL_VERSION = _stubs.get_embedding, _stubs.verify, _stubs.MODEL_VERSION
    USING_STUBS = True


def get_embedding(frame) -> Optional[Sequence[float]]:
    """Embedding of the face in `frame`, or None if no face was found."""
    return _get_embedding(frame)


def verify(live_embedding: Sequence[float], enrolled_embedding: Sequence[float]) -> VerifyResult:
    """Compare two embeddings. Always returns a VerifyResult(score, match), even
    if the real function returns a plain tuple or an object with .score/.match."""
    out = _verify(live_embedding, enrolled_embedding)
    if hasattr(out, "score") and hasattr(out, "match"):
        return VerifyResult(float(out.score), bool(out.match))
    score, match = out
    return VerifyResult(float(score), bool(match))
