"""Particle Swarm Optimization for the shortest-path problem.

Adaptation to discrete graphs
-----------------------------
Standard PSO operates on continuous positions in R^n. For graph paths we
use a path-based discrete adaptation: each particle's "position" is a
source→target path, and its "velocity" is implicit, encoded as biases
applied at each step of path reconstruction.

In each iteration every particle rebuilds its path step by step. When
choosing the next vertex v from current u, the candidate score combines

    score(v) =  heuristic_weight  * η(u,v)
             +  w  * 1[v == prev_position_next_after(u)]      (inertia)
             +  c1 * r1 * 1[v == pbest_next_after(u)]         (cognitive)
             +  c2 * r2 * 1[v == gbest_next_after(u)]         (social)

with η(u,v) = 1/weight(u,v), r1, r2 ~ U(0,1). The indicator terms check
whether v matches the next node taken at u in the previous position,
the particle's personal best, or the swarm's global best.

The next vertex is sampled via roulette wheel. If a particle gets stuck
(no unvisited neighbors), it restarts from a fresh random walk to keep
diversity in the swarm.

Reference encodings considered (and the reason for choosing this one):
  - Probability-matrix encoding: cleaner formalism but burns memory on
    dense graphs and tends to lose the "particle as candidate solution"
    intuition that makes PSO compelling to visualise.
  - Random-key (permutation) encoding: needs an extra decode step that
    can produce invalid paths, requiring repair logic.
  - Path-based with operator velocity (this module): preserves the
    "particle = candidate path" semantics, keeps the animation simple,
    and slots into the same visual pipeline used by GA.
"""
from __future__ import annotations

import random
from dataclasses import asdict, dataclass, field

from .graph import Graph

INF = float("inf")


@dataclass
class PSOConfig:
    n_particles: int = 30
    n_iterations: int = 50
    w: float = 0.5                  # inertia weight
    c1: float = 1.5                 # cognitive coefficient (pull toward pbest)
    c2: float = 1.5                 # social coefficient    (pull toward gbest)
    heuristic_weight: float = 1.0   # multiplier on η(u,v) = 1/weight
    sample_paths_per_iter: int = 10
    init_max_attempts: int = 20
    seed: int | None = 42


@dataclass
class PSOResult:
    best_length: float
    best_path: list[str] | None
    iterations_run: int
    best_length_history: list[float]
    avg_length_history: list[float]
    trace: list[dict] = field(default_factory=list)


def pso(
    graph: Graph,
    source: str,
    target: str,
    config: PSOConfig | None = None,
    *,
    record_trace: bool = False,
) -> PSOResult:
    """Run discrete PSO. Returns the best path found across the whole swarm."""
    if config is None:
        config = PSOConfig()

    adj = graph.adj
    if source not in adj:
        raise ValueError(f"source {source!r} is not in the graph")
    if target not in adj:
        raise ValueError(f"target {target!r} is not in the graph")

    rng = random.Random(config.seed)

    # Pre-compute weight lookup for fast fitness evaluation.
    weights: dict[tuple[str, str], float] = {}
    for u, v, w in graph.edges:
        weights[(u, v)] = w
        if not graph.directed:
            weights[(v, u)] = w

    def path_length(path: list[str]) -> float:
        try:
            return sum(weights[(path[i], path[i + 1])] for i in range(len(path) - 1))
        except KeyError:
            return INF

    max_path_length = graph.n

    # ---- initialise particles via random walks ----
    positions: list[list[str]] = []
    for _ in range(config.n_particles):
        p = _random_walk(adj, source, target, rng, config.init_max_attempts, max_path_length)
        if p is not None:
            positions.append(p)

    trace: list[dict] = []
    if record_trace:
        trace.append({
            "type": "init",
            "source": source,
            "target": target,
            "config": asdict(config),
        })

    if not positions:
        # No particle could initialise — the target is unreachable from source.
        if record_trace:
            trace.append({"type": "done", "best_path": None, "best_length": INF})
        return PSOResult(
            best_length=INF,
            best_path=None,
            iterations_run=0,
            best_length_history=[],
            avg_length_history=[],
            trace=trace,
        )

    while len(positions) < config.n_particles:
        positions.append(list(rng.choice(positions)))

    pbest: list[list[str]] = [list(p) for p in positions]
    pbest_length: list[float] = [path_length(p) for p in positions]

    best_idx = min(range(len(pbest_length)), key=lambda i: pbest_length[i])
    gbest: list[str] = list(pbest[best_idx])
    gbest_length: float = pbest_length[best_idx]

    best_history: list[float] = []
    avg_history: list[float] = []

    for iteration in range(config.n_iterations):
        if record_trace:
            trace.append({"type": "iteration_start", "iteration": iteration})

        new_positions: list[list[str]] = []
        new_lengths: list[float] = []

        for i in range(config.n_particles):
            prev_next = _next_map(positions[i])
            pbest_next = _next_map(pbest[i])
            gbest_next = _next_map(gbest)

            new_path = _construct_pso_path(
                adj, source, target, rng, max_path_length,
                prev_next, pbest_next, gbest_next, config,
            )
            if new_path is None:
                # Stuck — fall back to a fresh random walk to maintain diversity
                new_path = _random_walk(
                    adj, source, target, rng,
                    config.init_max_attempts, max_path_length,
                )

            if new_path is None:
                # Truly unable to find any path — keep the previous position
                new_positions.append(list(positions[i]))
                new_lengths.append(path_length(positions[i]))
                continue

            length = path_length(new_path)
            new_positions.append(new_path)
            new_lengths.append(length)

            if length < pbest_length[i]:
                pbest[i] = list(new_path)
                pbest_length[i] = length
            if length < gbest_length:
                gbest = list(new_path)
                gbest_length = length

        positions = new_positions

        valid = [L for L in new_lengths if L < INF]
        avg_len = sum(valid) / len(valid) if valid else INF
        best_history.append(gbest_length)
        avg_history.append(avg_len)

        if record_trace:
            ranked = sorted(
                zip(positions, new_lengths), key=lambda pl: pl[1]
            )
            sample = ranked[: config.sample_paths_per_iter]
            iter_best_path, iter_best_length = sample[0] if sample else (None, INF)
            trace.append({
                "type": "swarm_iteration",
                "iteration": iteration,
                "iter_best_path": list(iter_best_path) if iter_best_path else None,
                "iter_best_length": iter_best_length,
                "best_length": gbest_length,
                "avg_length": avg_len,
                "successful": len(valid),
                "sample_paths": [
                    {"path": list(p), "length": L} for p, L in sample if L < INF
                ],
            })

    if record_trace:
        trace.append({
            "type": "done",
            "best_path": gbest,
            "best_length": gbest_length,
        })

    return PSOResult(
        best_length=gbest_length,
        best_path=gbest,
        iterations_run=config.n_iterations,
        best_length_history=best_history,
        avg_length_history=avg_history,
        trace=trace,
    )


def shortest_path_pso(
    graph: Graph,
    source: str,
    target: str,
    config: PSOConfig | None = None,
) -> tuple[float, list[str] | None]:
    r = pso(graph, source, target, config)
    return r.best_length, r.best_path


def shortest_path_pso_traced(
    graph: Graph,
    source: str,
    target: str,
    config: PSOConfig | None = None,
) -> tuple[float, list[str] | None, list[dict]]:
    r = pso(graph, source, target, config, record_trace=True)
    return r.best_length, r.best_path, r.trace


# ============================================================
# Internals
# ============================================================

def _next_map(path: list[str]) -> dict[str, str]:
    """`{node: next_node_in_path}` for fast lookup of attractor transitions."""
    return {path[i]: path[i + 1] for i in range(len(path) - 1)}


def _random_walk(
    adj: dict[str, list[tuple[str, float]]],
    source: str,
    target: str,
    rng: random.Random,
    max_attempts: int,
    max_path_length: int,
) -> list[str] | None:
    """Random walk that backs off and retries when it dead-ends."""
    if source == target:
        return [source]
    max_steps = max(2 * max_path_length, 50)
    for _ in range(max_attempts):
        path = [source]
        visited = {source}
        current = source
        for _ in range(max_steps):
            candidates = [v for v, _ in adj[current] if v not in visited]
            if not candidates:
                break
            nxt = rng.choice(candidates)
            path.append(nxt)
            visited.add(nxt)
            if nxt == target:
                return path
            current = nxt
    return None


def _construct_pso_path(
    adj: dict[str, list[tuple[str, float]]],
    source: str,
    target: str,
    rng: random.Random,
    max_path_length: int,
    prev_next: dict[str, str],
    pbest_next: dict[str, str],
    gbest_next: dict[str, str],
    config: PSOConfig,
) -> list[str] | None:
    """Step-by-step path construction biased by inertia + cognitive + social."""
    path = [source]
    visited = {source}
    current = source

    while current != target and len(path) < max_path_length:
        candidates: list[tuple[str, float]] = [
            (v, w) for v, w in adj[current] if v not in visited
        ]
        if not candidates:
            return None

        attractor_prev = prev_next.get(current)
        attractor_pbest = pbest_next.get(current)
        attractor_gbest = gbest_next.get(current)

        r1 = rng.random()
        r2 = rng.random()

        scores: list[float] = []
        for v, weight in candidates:
            eta = (1.0 / weight) if weight > 0 else 1e9
            score = config.heuristic_weight * eta
            if v == attractor_prev:
                score += config.w
            if v == attractor_pbest:
                score += config.c1 * r1
            if v == attractor_gbest:
                score += config.c2 * r2
            scores.append(max(score, 1e-9))

        total = sum(scores)
        r = rng.random() * total
        cum = 0.0
        idx = len(candidates) - 1
        for i, s in enumerate(scores):
            cum += s
            if r <= cum:
                idx = i
                break

        nxt, _ = candidates[idx]
        path.append(nxt)
        visited.add(nxt)
        current = nxt

    return path if current == target else None
