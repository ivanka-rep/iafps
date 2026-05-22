"""Genetic Algorithm for the shortest-path problem.

Encoding
--------
A chromosome is a simple path source → target encoded as a list of node ids
with no repetitions (no cycles).

Operators
---------
Initial population : random walks from source to target (with retry on dead-end)
Fitness            : path length; lower is better (selection minimises)
Selection          : k-tournament (k=3 by default)
Crossover          : single-point splice at a node common to both parents
                     (prefix of P1 up to pivot + suffix of P2 from pivot)
Mutation           : pick a random middle index, regenerate the tail via a
                     random walk that avoids the prefix
Elitism            : top-k individuals carried over unchanged each generation

Trace schema (consumed by the JS animation player)
-------------------------------------------------
{ "type": "init",        "source": ..., "target": ..., "config": {...} }
{ "type": "generation",  "generation": g, "gen_best_path": [...],
                         "gen_best_length": L, "best_length": global_L,
                         "avg_length": L_avg, "successful": k,
                         "sample_paths": [{path, length}, ...] }
{ "type": "done",        "best_path": [...], "best_length": L }
"""
from __future__ import annotations

import random
from dataclasses import asdict, dataclass, field

from .graph import Graph

INF = float("inf")


@dataclass
class GAConfig:
    population_size: int = 50
    n_generations: int = 80
    crossover_rate: float = 0.85
    mutation_rate: float = 0.25
    tournament_size: int = 3
    elite_count: int = 2
    sample_paths_per_gen: int = 10
    init_max_attempts: int = 20
    seed: int | None = 42


@dataclass
class GAResult:
    best_length: float
    best_path: list[str] | None
    generations_run: int
    best_length_history: list[float]
    avg_length_history: list[float]
    trace: list[dict] = field(default_factory=list)


def ga(
    graph: Graph,
    source: str,
    target: str,
    config: GAConfig | None = None,
    *,
    record_trace: bool = False,
) -> GAResult:
    """Run the GA. Returns the best path found (may be the optimum or just close)."""
    if config is None:
        config = GAConfig()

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

    # ---- initial population ----
    population: list[list[str]] = []
    for _ in range(config.population_size):
        p = _random_path(adj, source, target, rng, config.init_max_attempts)
        if p is not None:
            population.append(p)
    if not population:
        # No random walk reached target — algorithm cannot proceed.
        return GAResult(
            best_length=INF,
            best_path=None,
            generations_run=0,
            best_length_history=[],
            avg_length_history=[],
            trace=[{"type": "init", "source": source, "target": target,
                    "config": asdict(config)},
                   {"type": "done", "best_path": None, "best_length": INF}]
                  if record_trace else [],
        )
    # If random walks were sparse, pad by cloning.
    while len(population) < config.population_size:
        population.append(list(rng.choice(population)))

    best_length: float = INF
    best_path: list[str] | None = None
    best_history: list[float] = []
    avg_history: list[float] = []

    trace: list[dict] = []
    if record_trace:
        trace.append({
            "type": "init",
            "source": source,
            "target": target,
            "config": asdict(config),
        })

    for gen in range(config.n_generations + 1):
        # ---- evaluate ----
        lengths = [path_length(p) for p in population]

        for p, L in zip(population, lengths):
            if L < best_length:
                best_length = L
                best_path = list(p)

        valid = [L for L in lengths if L < INF]
        avg_len = sum(valid) / len(valid) if valid else INF
        best_history.append(best_length)
        avg_history.append(avg_len)

        if record_trace:
            sorted_pop = sorted(zip(population, lengths), key=lambda pl: pl[1])
            sample = sorted_pop[: config.sample_paths_per_gen]
            gen_best_path, gen_best_length = sample[0] if sample else (None, INF)
            trace.append({
                "type": "generation",
                "generation": gen,
                "gen_best_path": list(gen_best_path) if gen_best_path else None,
                "gen_best_length": gen_best_length,
                "best_length": best_length,
                "avg_length": avg_len,
                "successful": len(valid),
                "sample_paths": [
                    {"path": list(p), "length": L} for p, L in sample if L < INF
                ],
            })

        if gen == config.n_generations:
            break

        # ---- breed next generation ----
        new_pop: list[list[str]] = []

        # Elitism
        if config.elite_count > 0:
            elite_idx = sorted(range(len(population)), key=lambda i: lengths[i])
            for i in elite_idx[: config.elite_count]:
                new_pop.append(list(population[i]))

        while len(new_pop) < config.population_size:
            p1 = _tournament_select(population, lengths, config.tournament_size, rng)
            p2 = _tournament_select(population, lengths, config.tournament_size, rng)

            if rng.random() < config.crossover_rate:
                child = _crossover(p1, p2, rng) or list(p1)
            else:
                child = list(p1)

            if rng.random() < config.mutation_rate:
                mutated = _mutate(child, adj, target, rng)
                if mutated is not None:
                    child = mutated

            new_pop.append(child)

        population = new_pop[: config.population_size]

    if record_trace:
        trace.append({
            "type": "done",
            "best_path": best_path,
            "best_length": best_length,
        })

    return GAResult(
        best_length=best_length,
        best_path=best_path,
        generations_run=config.n_generations,
        best_length_history=best_history,
        avg_length_history=avg_history,
        trace=trace,
    )


def shortest_path_ga(
    graph: Graph,
    source: str,
    target: str,
    config: GAConfig | None = None,
) -> tuple[float, list[str] | None]:
    """Dijkstra-compatible return shape (distance, path)."""
    r = ga(graph, source, target, config)
    return r.best_length, r.best_path


def shortest_path_ga_traced(
    graph: Graph,
    source: str,
    target: str,
    config: GAConfig | None = None,
) -> tuple[float, list[str] | None, list[dict]]:
    r = ga(graph, source, target, config, record_trace=True)
    return r.best_length, r.best_path, r.trace


# ============================================================
# Internals
# ============================================================

def _random_path(
    adj: dict[str, list[tuple[str, float]]],
    source: str,
    target: str,
    rng: random.Random,
    max_attempts: int,
) -> list[str] | None:
    """Random walk that backs off and retries when it dead-ends."""
    if source == target:
        return [source]

    n_nodes = len(adj)
    max_steps = max(2 * n_nodes, 50)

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


def _tournament_select(
    population: list[list[str]],
    lengths: list[float],
    k: int,
    rng: random.Random,
) -> list[str]:
    """Pick k random individuals, return the one with the lowest length."""
    k = min(k, len(population))
    indices = rng.sample(range(len(population)), k)
    best_i = min(indices, key=lambda i: lengths[i])
    return population[best_i]


def _crossover(p1: list[str], p2: list[str], rng: random.Random) -> list[str] | None:
    """Single-point splice at a node common to both parents (excluding endpoints).

    Returns None if there is no shared intermediate node, or if splicing would
    create a cycle (a non-pivot node would appear in both halves).
    """
    if len(p1) < 3 or len(p2) < 3:
        return None
    common = set(p1[1:-1]) & set(p2[1:-1])
    if not common:
        return None

    pivot = rng.choice(list(common))
    i1 = p1.index(pivot)
    i2 = p2.index(pivot)

    child = p1[:i1] + p2[i2:]
    if len(set(child)) != len(child):
        return None
    return child


def _mutate(
    path: list[str],
    adj: dict[str, list[tuple[str, float]]],
    target: str,
    rng: random.Random,
) -> list[str] | None:
    """Cut at a random middle index, regenerate the tail via a random walk."""
    if len(path) < 3:
        return None

    cut = rng.randint(1, len(path) - 2)
    prefix = path[: cut + 1]
    forbidden = set(prefix[:-1])  # everything before the cut node, can't revisit

    pivot = prefix[-1]
    if pivot == target:
        return None

    n_nodes = len(adj)
    max_steps = max(2 * n_nodes, 50)

    # One attempt is enough for mutation — failures fall back to the original
    current = pivot
    visited = set(forbidden) | {current}
    new_tail = [current]
    for _ in range(max_steps):
        candidates = [v for v, _ in adj[current] if v not in visited]
        if not candidates:
            return None
        nxt = rng.choice(candidates)
        new_tail.append(nxt)
        visited.add(nxt)
        if nxt == target:
            return prefix[:-1] + new_tail
        current = nxt
    return None
