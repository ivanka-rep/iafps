"""Dijkstra's algorithm — baseline for exact shortest path.

Used by the metaheuristics (ACO, GA, PSO) as a ground-truth reference: they will
be evaluated by how close their result is to Dijkstra's optimum.
"""
from __future__ import annotations

from heapq import heappop, heappush

from .graph import Graph

INF = float("inf")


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
