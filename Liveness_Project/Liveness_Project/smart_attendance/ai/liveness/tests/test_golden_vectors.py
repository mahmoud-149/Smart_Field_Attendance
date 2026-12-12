"""The golden vectors in docs/golden_vectors.json must still be produced by the current code.
If this test fails after you changed the LOGIC of a function, regenerate the file:
    python ai/liveness/make_golden_vectors.py
(Changing only numbers in config.py does not break it: the file stores the config it was made with.)"""
import json
from pathlib import Path

from ai.liveness.make_golden_vectors import COMPUTE, build, dumps, verify

VECTORS = Path(__file__).resolve().parents[3] / "docs" / "golden_vectors.json"


def load():
    return json.loads(VECTORS.read_text(encoding="utf-8"))


def test_the_file_is_valid_json_with_every_section():
    v = load()
    assert set(COMPUTE) <= set(v) and "config" in v
    assert all(len(v[s]) > 0 for s in COMPUTE)


def test_every_stored_vector_is_still_reproduced_by_the_code():
    assert verify(load()) == []


def test_a_wrong_expected_value_would_be_noticed():
    v = load()
    v["blink_detector"][1]["expected"] = [999]
    assert verify(v) != []


def test_regenerating_gives_the_same_file_while_the_config_is_unchanged():
    from ai.liveness.config import Config
    stored = load()
    if stored["config"] != build()["config"]:
        return                                     # you tuned config.py: the stored file is allowed to differ
    assert dumps(build()) == VECTORS.read_text(encoding="utf-8")
