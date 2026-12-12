"""
records.py  --  save the result of a check-in
=============================================
One check-in outcome = one line of JSON in a .jsonl file ("JSON lines"):
easy to read, easy to append to, easy to load again.

Privacy: a record NEVER contains a camera picture or an embedding. Only the
numbers needed to audit the decision.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Union


def save_record(path: Union[str, Path], record: Dict) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


def load_records(path: Union[str, Path]) -> List[Dict]:
    path = Path(path)
    if not path.exists():
        return []
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]
