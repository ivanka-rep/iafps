"""Ant Colony Optimization for the shortest-path problem.

This is the Ant System variant with optional elitist reinforcement:
each iteration, every ant constructs a path from source to target by stochastic
state transitions; ants then evaporate global pheromone and deposit new
pheromone proportional to 1/L (shorter paths get more reward). With elitism,
the best-so-far path receives extra reinforcement each iteration, which yields
faster convergence at the cost of slightly higher risk of premature lock-in.

Transition probability from u to candidate v:

    P(v | u) ∝ τ(u,v)^α  ·  η(u,v)^β,    η(u,v) = 1 / w(u,v)

Standard parameter ranges (literature):
    α (pheromone)  : 0.5 – 2
    β (heuristic)  : 2 – 5
    ρ (evaporation): 0.05 – 0.5
    Q (deposit)    : 1
    n_ants ≈ |V|, n_iterations ≈ 50–200

The same step-trace schema as the Dijkstra module is used for animation, with
additional event types specific to ACO (`iteration_start`, `ant_path`,
`best_updated`, `iteration_end`). The JS animation player handles them.
"""
from __future__ import annotations

import random
from dataclasses import asdict, dataclass, field

from .graph import Graph

INF = float("inf")


@dataclass
class ACOConfig:
    n_ants: int = 30
    n_iterations: int = 50
    alpha: float = 1.0
    beta: float = 3.0
    rho: float = 0.10
    Q: float = 1.0
    tau_0: float = 1.0
    elitist: bool = True
    elitist_weight: float = 2.0
    max_path_length: int | None = None
    seed: int | None = 42


@dataclass
class ACOResult:
    best_length: float
    best_path: list[str] | None
    iterations_run: int
    best_length_history: list[float]
    avg_length_history: list[float]
    successful_ants_history: list[int]
    trace: list[dict] = field(default_factory=list)


def aco(
    graph: Graph,
    source: str,
    target: str,
    config: ACOConfig | None = None,
    *,
    record_trace: bool = False,
) -> ACOResult:
    """Run Ant System (with optional elitism) to find a short path source→target."""
    if config is None:
        config = ACOConfig()

    adj = graph.adj
    if source not in adj:
        raise ValueError(f"source {source!r} is not in the graph")
    if target not in adj:
        raise ValueError(f"target {target!r} is not in the graph")

    rng = random.Random(config.seed)

    # Pheromone trail keyed by directed edge. Undirected graphs already have both
    # directions in `adj`, so iterating over adjacency populates both entries.
    tau: dict[tuple[str, str], float] = {}
    for u in graph.nodes:
        for v, _ in adj[u]:
            tau[(u, v)] = config.tau_0

    max_path_length = config.max_path_length or graph.n

    best_length: float = INF
    best_path: list[str] | None = None
    best_history: list[float] = []
    avg_history: list[float] = []
    success_history: list[int] = []
    trace: list[dict] = []

    if record_trace:
        trace.append({
            "type": "init",
            "source": source,
            "target": target,
            "config": asdict(config),
        })

    for iteration in range(config.n_iterations):
        if record_trace:
            trace.append({"type": "iteration_start", "iteration": iteration})

        ant_paths: list[list[str]] = []
        ant_lengths: list[float] = []
        iter_best_length: float = INF
        iter_best_path: list[str] | None = None

        for _ant in range(config.n_ants):
            path, length = _construct_ant_path(
                adj, source, target, tau, config, rng, max_path_length
            )
            if path is not None:
                ant_paths.append(path)
                ant_lengths.append(length)
                if length < iter_best_length:
                    iter_best_length = length
                    iter_best_path = path

        if record_trace and iter_best_path is not None:
            trace.append({
                "type": "ant_path",
                "path": iter_best_path,
                "length": iter_best_length,
            })

        if iter_best_length < best_length:
            best_length = iter_best_length
            best_path = iter_best_path
            if record_trace:
                trace.append({
                    "type": "best_updated",
                    "iteration": iteration,
                    "path": best_path,
                    "length": best_length,
                })

        # Evaporation
        for edge_key in tau:
            tau[edge_key] *= (1.0 - config.rho)

        # Deposit from each successful ant
        for path, length in zip(ant_paths, ant_lengths):
            deposit = config.Q / length
            for i in range(len(path) - 1):
                u, v = path[i], path[i + 1]
                tau[(u, v)] = tau.get((u, v), 0.0) + deposit
                if not graph.directed and (v, u) in tau:
                    tau[(v, u)] += deposit

        # Elitist reinforcement of global best
        if config.elitist and best_path is not None and len(best_path) > 1:
            extra = config.elitist_weight * (config.Q / best_length)
            for i in range(len(best_path) - 1):
                u, v = best_path[i], best_path[i + 1]
                tau[(u, v)] = tau.get((u, v), 0.0) + extra
                if not graph.directed and (v, u) in tau:
                    tau[(v, u)] += extra

        avg_len = sum(ant_lengths) / len(ant_lengths) if ant_lengths else INF
        best_history.append(best_length)
        avg_history.append(avg_len)
        success_history.append(len(ant_paths))

        if record_trace:
            # Canonicalised pheromone snapshot — one entry per undirected edge
            pheromones = []
            seen: set[tuple[str, str]] = set()
            for (u, v), val in tau.items():
                key = (u, v) if graph.directed else tuple(sorted([u, v]))
                if key in seen:
                    continue
                seen.add(key)
                pheromones.append({"from_node": u, "to_node": v, "tau": val})
            trace.append({
                "type": "iteration_end",
                "iteration": iteration,
                "best_length": best_length,
                "avg_length": avg_len,
                "successful_ants": len(ant_paths),
                "pheromones": pheromones,
            })

    if record_trace:
        trace.append({
            "type": "done",
            "best_path": best_path,
            "best_length": best_length,
        })

    return ACOResult(
        best_length=best_length,
        best_path=best_path,
        iterations_run=config.n_iterations,
        best_length_history=best_history,
        avg_length_history=avg_history,
        successful_ants_history=success_history,
        trace=trace,
    )


def shortest_path_aco(
    graph: Graph,
    source: str,
    target: str,
    config: ACOConfig | None = None,
) -> tuple[float, list[str] | None]:
    """Same return shape as `dijkstra.shortest_path` — useful for the benchmark harness."""
    result = aco(graph, source, target, config)
    return result.best_length, result.best_path


def shortest_path_aco_traced(
    graph: Graph,
    source: str,
    target: str,
    config: ACOConfig | None = None,
) -> tuple[float, list[str] | None, list[dict]]:
    """Same plus trace, for the animation player."""
    result = aco(graph, source, target, config, record_trace=True)
    return result.best_length, result.best_path, result.trace


def _construct_ant_path(
    adj: dict[str, list[tuple[str, float]]],
    source: str,
    target: str,
    tau: dict[tuple[str, str], float],
    config: ACOConfig,
    rng: random.Random,
    max_path_length: int,
) -> tuple[list[str] | None, float]:
    """Single ant traverses graph until it reaches `target` or runs out of moves."""
    path = [source]
    visited = {source}
    current = source
    length = 0.0

    while current != target and len(path) < max_path_length:
        candidates: list[tuple[str, float]] = []  # (neighbor, weight)
        scores: list[float] = []

        for v, w in adj[current]:
            if v in visited:
                continue
            eta = (1.0 / w) if w > 0 else 1e9
            tau_val = tau.get((current, v), config.tau_0)
            score = (tau_val ** config.alpha) * (eta ** config.beta)
            candidates.append((v, w))
            scores.append(score)

        if not candidates:
            return None, INF

        total = sum(scores)
        if total <= 0:
            idx = rng.randrange(len(candidates))
        else:
            r = rng.random() * total
            cum = 0.0
            idx = len(candidates) - 1
            for i, s in enumerate(scores):
                cum += s
                if r <= cum:
                    idx = i
                    break

        next_v, w = candidates[idx]
        path.append(next_v)
        visited.add(next_v)
        length += w
        current = next_v

    return (path, length) if current == target else (None, INF)
