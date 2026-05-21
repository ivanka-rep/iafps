"""Run Dijkstra on every graph in shared/test_graphs.json and print results.

Run from algorithms-py/:
    python -m scripts.run_baseline
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.benchmark import time_algorithm
from iafps.dijkstra import shortest_path
from iafps.graph import Graph


def main() -> int:
    project_root = Path(__file__).resolve().parents[2]
    graphs_file = project_root / "shared" / "test_graphs.json"
    if not graphs_file.exists():
        print(f"ERROR: {graphs_file} not found.")
        print("Run first: python -m scripts.generate_test_graphs")
        return 1

    with graphs_file.open(encoding="utf-8") as f:
        data = json.load(f)

    print(f"{'Graph':<18} {'src -> tgt':<14} {'distance':>10} {'hops':>5} {'time (ms)':>10}")
    print("-" * 64)

    for gdata in data["graphs"]:
        g = Graph.from_dict(gdata)
        src = gdata["source"]
        tgt = gdata["target"]
        result = time_algorithm(
            "Dijkstra", g, gdata["id"], src, tgt, shortest_path, repeats=5
        )
        hops = len(result.path) - 1 if result.path else "-"
        arrow = f"{src} -> {tgt}"
        print(
            f"{gdata['id']:<18} "
            f"{arrow:<14} "
            f"{result.distance:>10.2f} "
            f"{str(hops):>5} "
            f"{result.elapsed_ms:>10.4f}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
