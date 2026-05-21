"""Dijkstra's algorithm — baseline for exact shortest path.

Used by the metaheuristics (ACO, GA, PSO) as a ground-truth reference: they will
be evaluated by how close their result is to Dijkstra's optimum.

`dijkstra_traced` additionally produces a step-by-step trace consumed by the JS
animation player. The trace schema is shared with future metaheuristic
implementations so the same player can animate any algorithm.

Trace step shapes (`type` field discriminates):
    {"type": "init",  "node": "S"}
    {"type": "visit", "node": "U", "distance": 7.0}
    {"type": "relax", "from_node": "U", "to_node": "V", "new_distance": 12.0}
    {"type": "done"}
"""
from __future__ import annotations

from heapq import heappop, heappush

from .graph import Graph

INF = float("inf")

TraceStep = dict  # see module docstring for shape


def dijkstra(graph: Graph, source: str) -> tuple[dict[str, float], dict[str, str | None]]:
    """Single-source shortest paths.

    Returns (dist, prev): dist[v] is the shortest distance from source to v
    (INF if unreachable); prev[v] is the predecessor of v on that path (None for
    source itself or unreachable nodes).
    """
    if source not in graph.adj:
        raise ValueError(f"source {source!r} is not a node in the graph")

    adj = graph.adj
    dist: dict[str, float] = {n: INF for n in graph.nodes}
    prev: dict[str, str | None] = {n: None for n in graph.nodes}
    dist[source] = 0.0

    pq: list[tuple[float, str]] = [(0.0, source)]
    while pq:
        d, u = heappop(pq)
        if d > dist[u]:
            continue
        for v, w in adj[u]:
            nd = d + w
            if nd < dist[v]:
                dist[v] = nd
                prev[v] = u
                heappush(pq, (nd, v))
    return dist, prev


def reconstruct_path(prev: dict[str, str | None], target: str) -> list[str]:
    """Walk the prev chain from target back to the source."""
    path = [target]
    while prev[path[-1]] is not None:
        path.append(prev[path[-1]])
    path.reverse()
    return path


def shortest_path(graph: Graph, source: str, target: str) -> tuple[float, list[str] | None]:
    """Shortest path between two nodes.

    Returns (distance, path) or (INF, None) if target is unreachable from source.
    """
    dist, prev = dijkstra(graph, source)
    if dist[target] == INF:
        return INF, None
    return dist[target], reconstruct_path(prev, target)


def dijkstra_traced(
    graph: Graph, source: str
) -> tuple[dict[str, float], dict[str, str | None], list[TraceStep]]:
    """Same as `dijkstra` but also returns an ordered step trace for animation.

    The trace records every meaningful event in the algorithm: extraction of the
    next node (`visit`), and every successful relaxation (`relax`). Stale heap
    entries are skipped silently and do not appear in the trace.
    """
    if source not in graph.adj:
        raise ValueError(f"source {source!r} is not a node in the graph")

    adj = graph.adj
    dist: dict[str, float] = {n: INF for n in graph.nodes}
    prev: dict[str, str | None] = {n: None for n in graph.nodes}
    dist[source] = 0.0

    trace: list[TraceStep] = [{"type": "init", "node": source}]

    pq: list[tuple[float, str]] = [(0.0, source)]
    while pq:
        d, u = heappop(pq)
        if d > dist[u]:
            continue
        trace.append({"type": "visit", "node": u, "distance": d})
        for v, w in adj[u]:
            nd = d + w
            if nd < dist[v]:
                dist[v] = nd
                prev[v] = u
                heappush(pq, (nd, v))
                trace.append(
                    {
                        "type": "relax",
                        "from_node": u,
                        "to_node": v,
                        "new_distance": nd,
                    }
                )
    trace.append({"type": "done"})
    return dist, prev, trace


def shortest_path_traced(
    graph: Graph, source: str, target: str
) -> tuple[float, list[str] | None, list[TraceStep]]:
    """Like `shortest_path` but also returns the step trace."""
    dist, prev, trace = dijkstra_traced(graph, source)
    if dist[target] == INF:
        return INF, None, trace
    return dist[target], reconstruct_path(prev, target), trace
