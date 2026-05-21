"""Generate the canonical set of test graphs.

Output: `../shared/test_graphs.json` (relative to the algorithms-py/ root).
Both the Python benchmark scripts and the JS web demo read from this single file.

Run from algorithms-py/:
    python -m scripts.generate_test_graphs
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.graph import Graph
from iafps.graphs import geometric_graph, grid_graph, random_sparse


def main() -> int:
    project_root = Path(__file__).resolve().parents[2]
    out_dir = project_root / "shared"
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / "test_graphs.json"

    graphs: list[Graph] = [
        random_sparse(10, 12, seed=1, name="tiny_sparse"),
        random_sparse(10, 35, seed=2, name="tiny_dense"),
        random_sparse(30, 50, seed=3, name="medium_sparse"),
        random_sparse(30, 200, seed=4, name="medium_dense"),
        grid_graph(5, 5, seed=5, name="grid_5x5"),
        geometric_graph(25, k_neighbors=4, seed=6, name="geometric_25"),
        random_sparse(100, 200, seed=7, name="large_sparse"),
    ]

    sources_targets = {
        "tiny_sparse":   ("0", "9"),
        "tiny_dense":    ("0", "9"),
        "medium_sparse": ("0", "29"),
        "medium_dense":  ("0", "29"),
        "grid_5x5":      ("0,0", "4,4"),
        "geometric_25":  ("0", "24"),
        "large_sparse":  ("0", "99"),
    }

    data = {"version": 1, "graphs": []}
    for g in graphs:
        src, tgt = sources_targets[g.name]
        gdict = g.to_dict()
        gdict["id"] = g.name
        gdict["display_name"] = f"{g.name} ({g.n} nodes, {g.m} edges)"
        gdict["source"] = src
        gdict["target"] = tgt
        data["graphs"].append(gdict)

    with out_file.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

    print(f"Wrote {out_file}")
    print(f"  {len(graphs)} graphs:")
    for g in graphs:
        print(f"    - {g.name:<18} {g.n:>4} nodes, {g.m:>4} edges")
    return 0


if __name__ == "__main__":
    sys.exit(main())
