"""
summarize_trials.py  --  builds the report tables from the trial CSV files (B19, B17, B26)
=========================================================================================
    python ai/liveness/summarize_trials.py trials/*.csv --out docs/results_tables.md

Real people (attack = none)
    pass rate  = how often a real person got through   (higher is better)
    BPCER      = 1 - pass rate: real people wrongly rejected (ISO/IEC 30107-3 term)
Attacks (attack != none)
    APCER      = how often the attack FOOLED the system (lower is better)
Each rate comes with a 95 % Wilson confidence interval. With few attempts the
interval is wide: that is honest, and it belongs in the report.

Rows marked simulated=1 (dry runs with --simulate) are IGNORED unless you pass
--include-simulated, because simulations are not evidence.
"""
from __future__ import annotations

import argparse
import csv
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))


def wilson_interval(successes: int, n: int, z: float = 1.96) -> Tuple[float, float]:
    """95 % confidence interval for a proportion (works well for small n)."""
    if n == 0:
        return 0.0, 0.0
    p = successes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return max(0.0, centre - half), min(1.0, centre + half)


def load_rows(paths: Iterable[Path], include_simulated: bool = False) -> List[Dict]:
    rows: List[Dict] = []
    for path in paths:
        with open(path, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                if row.get("simulated", "0") == "1" and not include_simulated:
                    continue
                rows.append(row)
    return rows


def _pct(x: float) -> str:
    return f"{100 * x:.0f}%"


def _rate_cells(successes: int, n: int) -> Tuple[str, str]:
    lo, hi = wilson_interval(successes, n)
    rate = successes / n if n else 0.0
    return _pct(rate), f"{_pct(lo)} to {_pct(hi)}"


def summarize(rows: Sequence[Dict]) -> str:
    real = [r for r in rows if r["attack"] == "none"]
    attacks = [r for r in rows if r["attack"] != "none"]
    out: List[str] = []

    out.append("## Real people (bona fide attempts)\n")
    if not real:
        out.append("_No real-person attempts logged yet._\n")
    else:
        by_cond: Dict[str, List[Dict]] = defaultdict(list)
        for r in real:
            by_cond[r["condition"]].append(r)
        out.append("| Condition | Attempts | Passed | Pass rate | 95% CI | BPCER (wrongly rejected) |")
        out.append("|---|---|---|---|---|---|")
        for cond, rs in sorted(by_cond.items()):
            n, ok = len(rs), sum(int(r["passed"]) for r in rs)
            rate, ci = _rate_cells(ok, n)
            out.append(f"| {cond} | {n} | {ok} | {rate} | {ci} | {_pct(1 - ok / n)} |")
        n, ok = len(real), sum(int(r["passed"]) for r in real)
        rate, ci = _rate_cells(ok, n)
        out.append(f"| **All conditions** | {n} | {ok} | {rate} | {ci} | {_pct(1 - ok / n)} |\n")

        by_person: Dict[str, List[Dict]] = defaultdict(list)
        for r in real:
            by_person[r["participant"]].append(r)
        out.append("### Pass rate per person\n")
        out.append("| Participant | Attempts | Passed | Pass rate |")
        out.append("|---|---|---|---|")
        for person, rs in sorted(by_person.items()):
            ok = sum(int(r["passed"]) for r in rs)
            out.append(f"| {person} | {len(rs)} | {ok} | {_pct(ok / len(rs))} |")
        out.append("")

        reasons = Counter(r["failure_reason"] for r in real if int(r["passed"]) == 0)
        if reasons:
            out.append("### Why real people failed\n")
            out.append("| Failure reason | Count |")
            out.append("|---|---|")
            for reason, count in reasons.most_common():
                out.append(f"| {reason or '(none given)'} | {count} |")
            out.append("")

    out.append("## Attacks (presentation attacks)\n")
    if not attacks:
        out.append("_No attack attempts logged yet._\n")
    else:
        by_attack: Dict[str, List[Dict]] = defaultdict(list)
        for r in attacks:
            by_attack[r["attack"]].append(r)
        out.append("| Attack | Attempts | Fooled the system | APCER | 95% CI |")
        out.append("|---|---|---|---|---|")
        for attack, rs in sorted(by_attack.items()):
            n, fooled = len(rs), sum(int(r["passed"]) for r in rs)
            rate, ci = _rate_cells(fooled, n)
            out.append(f"| {attack} | {n} | {fooled} | {rate} | {ci} |")
        out.append("")
        out.append("_APCER = share of attack attempts accepted as a real person. Lower is better._\n")
    return "\n".join(out)


def main(argv: Optional[Sequence[str]] = None) -> str:
    p = argparse.ArgumentParser(description="Summarize trial CSV files into Markdown tables.")
    p.add_argument("csv_files", nargs="+", type=Path)
    p.add_argument("--out", type=Path, help="also save the tables to this file")
    p.add_argument("--include-simulated", action="store_true")
    args = p.parse_args(argv)
    text = summarize(load_rows(args.csv_files, args.include_simulated))
    print(text)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(text, encoding="utf-8")
        print(f"(saved to {args.out})")
    return text


if __name__ == "__main__":
    main()
