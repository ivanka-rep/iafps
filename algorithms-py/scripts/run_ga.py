"""Compare GA against the Dijkstra optimum on every test graph.

Run from algorithms-py/:
    python -m scripts.run_ga
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.dijkstra import shortest_path
from iafps.ga import GAConfig, ga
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

    cfg = GAConfig(
        population_size=50,
        n_generations=80,
        crossover_rate=0.85,
        mutation_rate=0.25,
        tournament_size=3,
        elite_count=2,
        seed=42,
    )

    print(
        f"GA config: pop={cfg.population_size}, gens={cfg.n_generations}, "
        f"crossover={cfg.crossover_rate}, mutation={cfg.mutation_rate}, "
        f"tournament_k={cfg.tournament_size}, elite={cfg.elite_count}"
    )
    print()
    print(
        f"{'Graph':<18} {'Dijkstra':>10} {'GA':>10} "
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
        result = ga(g, src, tgt, cfg)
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

    successful = [r for r in rows if r[2] is not None]
    if successful:
        avg_gap = sum(r[3] for r in successful) / len(successful)
        max_gap = max(r[3] for r in successful)
        total_time = sum(r[5] for r in successful)
        print("-" * 70)
        print(
            f"Average gap: {avg_gap:+.2f}%   Max gap: {max_gap:+.2f}%   "
            f"Total time: {total_time:.0f} ms"
        )

    return 0


if __name__ == "__main__":
    sys.exit(main())
