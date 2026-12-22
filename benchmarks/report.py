"""Summarize synthetic runs without sending anything to a model."""

import argparse
import json
from pathlib import Path
from statistics import median

from fixtures import CASES

HERE = Path(__file__).resolve().parent


def load(path):
    rows = json.loads(path.read_text(encoding="utf8"))
    by_name = {r["case"]: r for r in rows}
    if len(rows) != len(CASES) or by_name.keys() != CASES.keys():
        raise ValueError("Incomplete run: " + str(path))
    return [by_name[name] for name in CASES]


def summary(rows):
    return {
        "passed": sum(r["ok"] for r in rows),
        "total": len(rows),
        "seconds": round(sum(r["sec"] for r in rows), 3),
        "median_seconds": median(r["sec"] for r in rows),
        "median_first_tokens": median(r["first"] for r in rows),
        "calls": sum(len(r["calls"]) for r in rows),
        "errors": sum(r["errors"] for r in rows),
        "failed": [r["case"] for r in rows if not r["ok"]],
    }


def compare(paths):
    a, b = [load(p) for p in paths]
    print(f"A: {paths[0].name}    B: {paths[1].name}")
    print("Wall time including CLI and tools. One run each; negative delta is faster.")
    print(f"{'Fixture':<14} {'A, s':>8} {'B, s':>8} {'Delta':>9} {'Calls A/B':>11} {'Check A/B':>11}")
    print("-" * 66)
    for first, last in zip(a, b):
        calls = f"{len(first['calls'])}/{len(last['calls'])}"
        status = "/".join("ok" if r["ok"] else "FAIL" for r in (first, last))
        delta = f"{last['sec'] / first['sec'] - 1:+.1%}" if first["sec"] else "n/a"
        print(
            f"{first['case']:<14} {first['sec']:8.3f} {last['sec']:8.3f} {delta:>9} {calls:>11} {status:>11}"
        )
    print("-" * 66)
    for name, rows in zip("AB", (a, b)):
        s = summary(rows)
        print(
            f"{name}  {s['passed']}/{s['total']}  total {s['seconds']:.3f}s  median {s['median_seconds']:.3f}s"
            f"  calls {s['calls']}  tool errors {s['errors']}"
        )


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("paths", nargs="*", type=Path)
    cli.add_argument(
        "--table", action="store_true", help="Compare two JSON runs, defaulting to public BXD 1.0 and 1.1"
    )
    args = cli.parse_args()
    if args.table:
        if args.paths and len(args.paths) != 2:
            cli.error("Supply exactly two JSON files or no paths")
        compare(args.paths or [HERE / "public-profile.json", HERE / "public-win11.json"])
    else:
        for path in args.paths or sorted(HERE.glob("*.json")):
            print(path.name, summary(load(path)))


if __name__ == "__main__":
    main()
