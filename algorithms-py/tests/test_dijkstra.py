"""Unit tests for Dijkstra. Runs as `pytest tests/` or as a plain script."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.dijkstra import (
    INF,
    dijkstra,
    dijkstra_traced,
    shortest_path,
    shortest_path_traced,
)
from iafps.graph import Graph
from iafps.graphs import grid_graph, random_sparse


def test_triangle():
    g = Graph(
        nodes=["A", "B", "C"],
        edges=[("A", "B", 5.0), ("B", "C", 3.0), ("A", "C", 10.0)],
    )
    dist, path = shortest_path(g, "A", "C")
    assert dist == 8.0, dist
    assert path == ["A", "B", "C"], path


def test_single_node():
    g = Graph(nodes=["X"], edges=[])
    dist, path = shortest_path(g, "X", "X")
    assert dist == 0.0
    assert path == ["X"]


def test_unreachable():
    g = Graph(nodes=["A", "B", "C"], edges=[("A", "B", 1.0)])
    dist, path = shortest_path(g, "A", "C")
    assert dist == INF, dist
    assert path is None, path


def test_directed():
    g = Graph(
        nodes=["A", "B", "C"],
        edges=[("A", "B", 1.0), ("B", "C", 1.0)],
        directed=True,
    )
    dist, _ = shortest_path(g, "A", "C")
    assert dist == 2.0
    dist, path = shortest_path(g, "C", "A")
    assert dist == INF
    assert path is None


def test_grid_unit_weights():
    g = grid_graph(3, 3, weight_min=1, weight_max=1, seed=1)
    dist, path = shortest_path(g, "0,0", "2,2")
    # 4 unit-weight hops on a 3x3 grid
    assert dist == 4.0, dist
    assert path is not None and len(path) == 5


def test_random_sparse_connected():
    g = random_sparse(20, 25, seed=999)
    assert g.is_connected()
    dist, path = shortest_path(g, g.nodes[0], g.nodes[-1])
    assert dist < INF
    assert path is not None and path[0] == g.nodes[0] and path[-1] == g.nodes[-1]


def test_dist_matches_path_sum():
    """The reported distance equals the sum of edge weights along the path."""
    g = random_sparse(20, 25, seed=42)
    dist, path = shortest_path(g, "0", "19")
    assert path is not None
    weight_lookup: dict[tuple[str, str], float] = {}
    for u, v, w in g.edges:
        weight_lookup[(u, v)] = w
        weight_lookup[(v, u)] = w
    summed = sum(weight_lookup[(path[i], path[i + 1])] for i in range(len(path) - 1))
    assert abs(summed - dist) < 1e-9, (summed, dist)


def test_traced_shape():
    """Trace begins with init, ends with done, and produces the correct result."""
    g = Graph(
        nodes=["A", "B", "C"],
        edges=[("A", "B", 5.0), ("B", "C", 3.0), ("A", "C", 10.0)],
    )
    dist, path, trace = shortest_path_traced(g, "A", "C")
    assert dist == 8.0
    assert path == ["A", "B", "C"]

    assert trace[0] == {"type": "init", "node": "A"}, trace[0]
    assert trace[-1] == {"type": "done"}, trace[-1]
    types = [step["type"] for step in trace]
    assert "visit" in types
    assert "relax" in types


def test_traced_visit_distances_match():
    """Each `visit` step reports the final shortest distance to that node."""
    g = random_sparse(15, 25, seed=11)
    dist, _, trace = dijkstra_traced(g, "0")
    for step in trace:
        if step["type"] == "visit":
            assert step["distance"] == dist[step["node"]], step


def test_traced_relax_implies_dist_decrease():
    """Every relax step records a strictly better distance than what was there."""
    g = random_sparse(15, 25, seed=12)
    _, _, trace = dijkstra_traced(g, "0")
    seen_best: dict[str, float] = {}
    for step in trace:
        if step["type"] == "relax":
            v = step["to_node"]
            new_d = step["new_distance"]
            prior = seen_best.get(v, INF)
            assert new_d < prior, (step, prior)
            seen_best[v] = new_d


def _run_all():
    test_triangle()
    test_single_node()
    test_unreachable()
    test_directed()
    test_grid_unit_weights()
    test_random_sparse_connected()
    test_dist_matches_path_sum()
    test_traced_shape()
    test_traced_visit_distances_match()
    test_traced_relax_implies_dist_decrease()
    print("All Dijkstra tests passed.")


if __name__ == "__main__":
    _run_all()
