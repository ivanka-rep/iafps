"""Graph data structure with JSON serialization.

The same JSON schema is used by both the Python module (algorithms-py) and the
JavaScript demo (web/), so both sides operate on identical graph instances.

JSON shape (one graph):
    {
        "id":           "tiny_sparse",
        "display_name": "tiny_sparse (10 nodes, 12 edges)",
        "directed":     false,
        "source":       "0",
        "target":       "9",
        "nodes":        [{"id": "0", "x": 12.3, "y": 45.6}, ...],
        "edges":        [{"source": "0", "target": "1", "weight": 5.0}, ...]
    }
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class Graph:
    nodes: list[str]
    edges: list[tuple[str, str, float]]
    directed: bool = False
    positions: dict[str, tuple[float, float]] | None = None
    name: str = ""

    @property
    def n(self) -> int:
        return len(self.nodes)

    @property
    def m(self) -> int:
        return len(self.edges)

    @property
    def adj(self) -> dict[str, list[tuple[str, float]]]:
        a: dict[str, list[tuple[str, float]]] = {n: [] for n in self.nodes}
        for u, v, w in self.edges:
            a[u].append((v, w))
            if not self.directed:
                a[v].append((u, w))
        return a

    def is_connected(self) -> bool:
        if not self.nodes:
            return True
        seen: set[str] = {self.nodes[0]}
        stack = [self.nodes[0]]
        adj = self.adj
        while stack:
            u = stack.pop()
            for v, _ in adj[u]:
                if v not in seen:
                    seen.add(v)
                    stack.append(v)
        return len(seen) == len(self.nodes)

    def to_dict(self) -> dict:
        node_dicts = []
        for n in self.nodes:
            d = {"id": n}
            if self.positions and n in self.positions:
                x, y = self.positions[n]
                d["x"] = x
                d["y"] = y
            node_dicts.append(d)
        return {
            "directed": self.directed,
            "nodes": node_dicts,
            "edges": [{"source": u, "target": v, "weight": w} for u, v, w in self.edges],
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Graph":
        nodes = [n["id"] for n in d["nodes"]]
        edges = [(e["source"], e["target"], float(e["weight"])) for e in d["edges"]]
        positions: dict[str, tuple[float, float]] = {}
        for n in d["nodes"]:
            if "x" in n and "y" in n:
                positions[n["id"]] = (float(n["x"]), float(n["y"]))
        return cls(
            nodes=nodes,
            edges=edges,
            directed=bool(d.get("directed", False)),
            positions=positions or None,
            name=d.get("id", d.get("name", "")),
        )
