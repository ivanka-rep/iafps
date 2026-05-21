"""Compare ACO against the Dijkstra optimum on every test graph.

For each graph: runs Dijkstra (exact baseline) and ACO with default config,
then reports the gap as `(ACO_length - Dijkstra_length) / Dijkstra_length`.

Run from algorithms-py/:
    python -m scripts.run_aco
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.aco import ACOConfig, aco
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

    cfg = ACOConfig(
        n_ants=30,
        n_iterations=50,
        alpha=1.0,
        beta=3.0,
        rho=0.10,
        Q=1.0,
        tau_0=1.0,
        elitist=True,
        elitist_weight=2.0,
        seed=42,
    )

    print(
        f"ACO config: n_ants={cfg.n_ants}, n_iter={cfg.n_iterations}, "
        f"alpha={cfg.alpha}, beta={cfg.beta}, rho={cfg.rho}, elitist={cfg.elitist}"
    )
    print()
    print(
        f"{'Graph':<18} {'Dijkstra':>10} {'ACO':>10} "
        f"{'Gap %':>8} {'Hops':>5} {'Time (ms)':>11}"
    )
    print("-" * 70)

    rows = []
    for gdata in data["graphs"]:
        g = Graph.from_dict(gdata)
        src = gdata["source"]
        tgt = gdata["target"]

        opt_dist, _ = shortest_path(g, src, tgt)

        t0 = time.perf_counter()
        result = aco(g, src, tgt, cfg)
        elapsed = (time.perf_counter() - t0) * 1000.0

        if result.best_path is None:
            print(
                f"{gdata['id']:<18} {opt_dist:>10.2f} {'FAIL':>10} "
                f"{'-':>8} {'-':>5} {elapsed:>11.2f}"
            )
            rows.append((gdata["id"], opt_dist, None, None, None, elapsed))
            continue

        gap = (result.best_length - opt_dist) / opt_dist * 100 if opt_dist > 0 else 0
        hops = len(result.best_path) - 1
        print(
            f"{gdata['id']:<18} {opt_dist:>10.2f} {result.best_length:>10.2f} "
            f"{gap:>+8.2f} {hops:>5} {elapsed:>11.2f}"
        )
        rows.append((gdata["id"], opt_dist, result.best_length, gap, hops, elapsed))

    # Summary
    successful = [r for r in rows if r[2] is not None]
    if successful:
        avg_gap = sum(r[3] for r in successful) / len(successful)
        max_gap = max(r[3] for r in successful)
        total_time = sum(r[5] for r in successful)
        print("-" * 70)
        print(f"Average gap: {avg_gap:+.2f}%   Max gap: {max_gap:+.2f}%   Total time: {total_time:.0f} ms")

    return 0


if __name__ == "__main__":
    sys.exit(main())
