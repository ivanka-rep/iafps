"""Timing and metric collection for algorithm comparison.

Used by `scripts/run_baseline.py` (and later by the metaheuristic benchmark
notebooks) to wrap algorithm calls and produce a uniform `BenchmarkResult`.
"""
from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Callable

from .graph import Graph


@dataclass
class BenchmarkResult:
    algorithm: str
    graph_id: str
    source: str
    target: str
    distance: float
    path: list[str] | None
    elapsed_ms: float
    extra: dict = field(default_factory=dict)


def time_algorithm(
    algorithm_name: str,
    graph: Graph,
    graph_id: str,
    source: str,
    target: str,
    fn: Callable[[Graph, str, str], tuple[float, list[str] | None]],
    *,
    repeats: int = 1,
) -> BenchmarkResult:
    """Run `fn(graph, source, target)` `repeats` times and report mean wall time."""
    if repeats < 1:
        raise ValueError("repeats must be >= 1")
    distance: float = float("inf")
    path: list[str] | None = None
    elapsed_total = 0.0
    for _ in range(repeats):
        start = time.perf_counter()
        distance, path = fn(graph, source, target)
        elapsed_total += time.perf_counter() - start
    return BenchmarkResult(
        algorithm=algorithm_name,
        graph_id=graph_id,
        source=source,
        target=target,
        distance=distance,
        path=path,
        elapsed_ms=(elapsed_total / repeats) * 1000.0,
    )
