"""Tests for stubs.py (B1) and face_api.py (the swap point for Person A's real code, S6)."""
import importlib
import textwrap

import numpy as np
import pytest

from ai.liveness import face_api, stubs


@pytest.fixture(autouse=True)
def restore():
    stubs.set_stub_match(True)
    yield
    stubs.set_stub_match(True)
    importlib.reload(face_api)


def test_stub_embedding_has_the_contract_shape():
    e = stubs.get_embedding(None)
    assert isinstance(e, list) and len(e) == stubs.EMBEDDING_DIM == 512
    assert all(isinstance(x, float) for x in e)
    assert np.linalg.norm(e) == pytest.approx(1.0, abs=1e-3)       # L2-normalised


def test_stub_embedding_is_the_same_every_time():
    assert stubs.get_embedding(None) == stubs.get_embedding(object())


def test_stub_verify_can_be_switched_both_ways():
    e = stubs.get_embedding(None)
    stubs.set_stub_match(True)
    score, match = stubs.verify(e, e)
    assert match is True and score > 0.5
    stubs.set_stub_match(False)
    result = stubs.verify(e, e)
    assert result.match is False and result.score < 0.5            # named access works too


def test_face_api_uses_the_stubs_by_default():
    assert face_api.USING_STUBS and face_api.MODEL_VERSION == stubs.MODEL_VERSION


def test_face_api_normalises_the_verify_result():
    e = face_api.get_embedding(None)
    r = face_api.verify(e, e)
    assert (r.score, r.match) == (0.9, True)


def _write_real_module(tmp_path, name, body):
    (tmp_path / f"{name}.py").write_text(textwrap.dedent(body))


def test_face_api_can_be_pointed_at_person_a_real_module(tmp_path, monkeypatch):
    _write_real_module(tmp_path, "fake_real_api", """
        MODEL_VERSION = "arcface-test-1"
        def get_embedding(frame):
            return [0.5, 0.5]
        def verify(live, enrolled):
            return (0.77, True)          # a plain tuple is allowed
    """)
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.setenv("FACE_API_MODULE", "fake_real_api")
    importlib.reload(face_api)
    assert not face_api.USING_STUBS and face_api.MODEL_VERSION == "arcface-test-1"
    assert face_api.get_embedding(None) == [0.5, 0.5]
    r = face_api.verify([1], [1])
    assert (r.score, r.match) == (0.77, True) and hasattr(r, "score")


def test_a_real_module_whose_verify_returns_an_object_is_also_accepted(tmp_path, monkeypatch):
    _write_real_module(tmp_path, "fake_real_api2", """
        from types import SimpleNamespace
        MODEL_VERSION = "v2"
        def get_embedding(frame): return None
        def verify(a, b): return SimpleNamespace(score=0.3, match=False)
    """)
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.setenv("FACE_API_MODULE", "fake_real_api2")
    importlib.reload(face_api)
    assert face_api.verify([1], [1]) == (0.3, False) and face_api.get_embedding(None) is None


def test_a_real_module_missing_a_function_is_rejected_loudly(tmp_path, monkeypatch):
    _write_real_module(tmp_path, "broken_api", "MODEL_VERSION = 'x'\ndef get_embedding(f): return None\n")
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.setenv("FACE_API_MODULE", "broken_api")
    with pytest.raises(ImportError, match="verify"):
        importlib.reload(face_api)
