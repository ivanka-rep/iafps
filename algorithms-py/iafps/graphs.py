"""Test-graph generators.

Used by `scripts/generate_test_graphs.py` to build the canonical set of graphs
shared between the Python and JS modules.

All generators are deterministic given a seed.
"""
from __future__ import annotations

import math
import random

from .graph import Graph


def random_sparse(
    n: int,
    m: int,
    *,
    seed: int = 42,
    max_weight: int = 100,
    name: str = "",
) -> Graph:
    """Connected undirected graph with `n` nodes and ~`m` edges.

    Connectivity is guaranteed by first building a random spanning tree, then
    adding `m - (n-1)` extra random edges (no duplicates).
    """
    if m < n - 1:
        raise ValueError(f"m={m} too small to connect {n} nodes (need at least {n - 1})")

    rng = random.Random(seed)
    nodes = [str(i) for i in range(n)]

    perm = list(nodes)
    rng.shuffle(perm)
    edges: list[tuple[str, str, float]] = []
    edge_set: set[tuple[str, str]] = set()

    for i in range(1, n):
        u = perm[i]
        v = perm[rng.randrange(i)]
        w = rng.randint(1, max_weight)
        key = (u, v) if u < v else (v, u)
        edges.append((u, v, float(w)))
        edge_set.add(key)

    max_possible = n * (n - 1) // 2
    target_m = min(m, max_possible)
    while len(edges) < target_m:
        u, v = rng.sample(nodes, 2)
        key = (u, v) if u < v else (v, u)
        if key in edge_set:
            continue
        w = rng.randint(1, max_weight)
        edges.append((u, v, float(w)))
        edge_set.add(key)

    return Graph(nodes=nodes, edges=edges, directed=False, name=name)


def grid_graph(
    rows: int,
    cols: int,
    *,
    weight_min: int = 1,
    weight_max: int = 10,
    seed: int = 7,
    name: str = "",
) -> Graph:
    """Rectangular grid; each cell connected to its axis-aligned neighbors."""
    rng = random.Random(seed)
    nodes = [f"{r},{c}" for r in range(rows) for c in range(cols)]
    edges: list[tuple[str, str, float]] = []
    positions: dict[str, tuple[float, float]] = {}
    for r in range(rows):
        for c in range(cols):
            positions[f"{r},{c}"] = (c * 80.0, r * 80.0)
            if c + 1 < cols:
                edges.append((f"{r},{c}", f"{r},{c+1}", float(rng.randint(weight_min, weight_max))))
            if r + 1 < rows:
                edges.append((f"{r},{c}", f"{r+1},{c}", float(rng.randint(weight_min, weight_max))))
    return Graph(nodes=nodes, edges=edges, directed=False, positions=positions, name=name)


def geometric_graph(
    n: int,
    *,
    k_neighbors: int = 4,
    area: tuple[float, float] = (600.0, 450.0),
    seed: int = 13,
    name: str = "",
) -> Graph:
    """Nodes placed uniformly in a plane; each connected to k nearest neighbors.

    Edge weight = Euclidean distance (rounded to 2 decimals). If the resulting
    graph is disconnected, components are linked by the shortest bridging edge
    until the graph is connected (rare for k >= 4).
    """
    rng = random.Random(seed)
    width, height = area
    nodes = [str(i) for i in range(n)]
    positions: dict[str, tuple[float, float]] = {
        nid: (rng.uniform(20.0, width - 20.0), rng.uniform(20.0, height - 20.0))
        for nid in nodes
    }

    edge_set: set[tuple[str, str]] = set()
    edges: list[tuple[str, str, float]] = []
    for u in nodes:
        ux, uy = positions[u]
        dists: list[tuple[float, str]] = []
        for v in nodes:
            if v == u:
                continue
            vx, vy = positions[v]
            dists.append((math.hypot(vx - ux, vy - uy), v))
        dists.sort()
        for d, v in dists[:k_neighbors]:
            key = (u, v) if u < v else (v, u)
            if key not in edge_set:
                edges.append((u, v, round(d, 2)))
                edge_set.add(key)

    g = Graph(nodes=nodes, edges=edges, directed=False, positions=positions, name=name)

    while not g.is_connected():
        comps = _components(g)
        # Connect component 0 to its closest other component
        a = comps[0]
        best: tuple[float, str, str, int] | None = None
        for b_idx in range(1, len(comps)):
            for u in a:
                ux, uy = positions[u]
                for v in comps[b_idx]:
                    vx, vy = positions[v]
                    d = math.hypot(vx - ux, vy - uy)
                    if best is None or d < best[0]:
                        best = (d, u, v, b_idx)
        assert best is not None
        d, u, v, _ = best
        key = (u, v) if u < v else (v, u)
        if key not in edge_set:
            edges.append((u, v, round(d, 2)))
            edge_set.add(key)
        g = Graph(nodes=nodes, edges=edges, directed=False, positions=positions, name=name)

    return g


def _components(g: Graph) -> list[set[str]]:
    """Connected components as a list of node-id sets."""
    adj = g.adj
    seen: set[str] = set()
    comps: list[set[str]] = []
    for start in g.nodes:
        if start in seen:
            continue
        comp: set[str] = {start}
        stack = [start]
        while stack:
            u = stack.pop()
            for v, _ in adj[u]:
                if v not in comp:
                    comp.add(v)
                    stack.append(v)
        seen |= comp
        comps.append(comp)
    return comps
