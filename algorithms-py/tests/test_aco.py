"""Tests for the ACO module. Runs under pytest or as a plain script."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from iafps.aco import (
    ACOConfig,
    aco,
    shortest_path_aco,
    shortest_path_aco_traced,
)
from iafps.dijkstra import shortest_path
from iafps.graph import Graph
from iafps.graphs import random_sparse


def _triangle() -> Graph:
    return Graph(
        nodes=["A", "B", "C"],
        edges=[("A", "B", 5.0), ("B", "C", 3.0), ("A", "C", 10.0)],
    )


def test_finds_optimum_on_triangle():
    g = _triangle()
    result = aco(g, "A", "C", ACOConfig(n_ants=10, n_iterations=20, seed=1))
    assert result.best_length == 8.0, result.best_length
    assert result.best_path == ["A", "B", "C"], result.best_path


def test_returns_valid_path():
    """Every consecutive pair in the returned path must be an edge of the graph."""
    g = random_sparse(20, 30, seed=10)
    result = aco(g, "0", "19", ACOConfig(n_ants=20, n_iterations=30, seed=1))
    assert result.best_path is not None
    assert result.best_path[0] == "0"
    assert result.best_path[-1] == "19"

    edge_set: set[tuple[str, str]] = set()
    for u, v, _ in g.edges:
        edge_set.add((u, v))
        edge_set.add((v, u))
    for i in range(len(result.best_path) - 1):
        u, v = result.best_path[i], result.best_path[i + 1]
        assert (u, v) in edge_set, (u, v)


def test_reported_length_matches_path_sum():
    g = random_sparse(20, 30, seed=10)
    result = aco(g, "0", "19", ACOConfig(n_ants=20, n_iterations=30, seed=1))
    weights: dict[tuple[str, str], float] = {}
    for u, v, w in g.edges:
        weights[(u, v)] = w
        weights[(v, u)] = w
    summed = sum(
        weights[(result.best_path[i], result.best_path[i + 1])]
        for i in range(len(result.best_path) - 1)
    )
    assert abs(summed - result.best_length) < 1e-9, (summed, result.best_length)


def test_deterministic_with_seed():
    g = random_sparse(20, 30, seed=10)
    cfg = ACOConfig(n_ants=15, n_iterations=20, seed=42)
    r1 = aco(g, "0", "19", cfg)
    r2 = aco(g, "0", "19", cfg)
    assert r1.best_length == r2.best_length
    assert r1.best_path == r2.best_path


def test_best_history_non_increasing():
    """Elitism guarantees the global best never gets worse across iterations."""
    g = random_sparse(20, 30, seed=10)
    result = aco(g, "0", "19", ACOConfig(n_ants=20, n_iterations=30, seed=1))
    hist = result.best_length_history
    for i in range(1, len(hist)):
        assert hist[i] <= hist[i - 1], (i, hist[i], hist[i - 1])


def test_close_to_optimum_on_small_graphs():
    """With reasonable params, ACO should be within a few percent of Dijkstra on
    small graphs. This guards against algorithmic regressions."""
    g = random_sparse(15, 25, seed=20)
    opt_dist, _ = shortest_path(g, "0", "14")
    result = aco(g, "0", "14", ACOConfig(n_ants=30, n_iterations=50, seed=1))
    assert result.best_path is not None
    gap = (result.best_length - opt_dist) / opt_dist
    assert gap < 0.20, (result.best_length, opt_dist, gap)


def test_compatible_interface():
    g = _triangle()
    dist, path = shortest_path_aco(g, "A", "C", ACOConfig(n_iterations=10, n_ants=5, seed=1))
    assert dist == 8.0
    assert path == ["A", "B", "C"]


def test_trace_structure():
    g = _triangle()
    _, _, trace = shortest_path_aco_traced(
        g, "A", "C", ACOConfig(n_iterations=5, n_ants=5, seed=1)
    )
    assert trace[0]["type"] == "init"
    assert trace[-1]["type"] == "done"
    types = [s["type"] for s in trace]
    assert "iteration_start" in types
    assert "iteration_end" in types
    # Pheromone snapshot at iteration_end should have entries for every edge
    iter_end = next(s for s in trace if s["type"] == "iteration_end")
    assert len(iter_end["pheromones"]) == len(g.edges)


def test_unreachable_target():
    """Two disconnected components — ACO must report no path found."""
    g = Graph(
        nodes=["A", "B", "C"],
        edges=[("A", "B", 1.0)],  # C is isolated
    )
    result = aco(g, "A", "C", ACOConfig(n_iterations=5, n_ants=5, seed=1))
    assert result.best_path is None
    assert result.best_length == float("inf")


def _run_all():
    test_finds_optimum_on_triangle()
    test_returns_valid_path()
    test_reported_length_matches_path_sum()
    test_deterministic_with_seed()
    test_best_history_non_increasing()
    test_close_to_optimum_on_small_graphs()
    test_compatible_interface()
    test_trace_structure()
    test_unreachable_target()
    print("All ACO tests passed.")


if __name__ == "__main__":
    _run_all()
