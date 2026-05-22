// Particle Swarm Optimization — JS port of algorithms-py/iafps/pso.py.
//
// Same path-based discrete adaptation: each particle's position is a path,
// and at each path-construction step the next vertex is chosen by roulette
// over scores that combine heuristic + inertia + cognitive + social biases.
//
// Trace step types specific to PSO (in addition to "init"/"done"):
//   { type: "iteration_start", iteration }
//   { type: "swarm_iteration", iteration,
//         iter_best_path, iter_best_length,
//         best_length, avg_length, successful,
//         sample_paths: [{path, length}, ...] }

export const INF = Infinity;

export const DEFAULT_CONFIG = {
    n_particles: 30,
    n_iterations: 50,
    w: 0.5,
    c1: 1.5,
    c2: 1.5,
    heuristic_weight: 1.0,
    sample_paths_per_iter: 10,
    init_max_attempts: 20,
};

function buildAdjacency(graph) {
    const adj = new Map();
    for (const n of graph.nodes) adj.set(n.id, []);
    for (const e of graph.edges) {
        adj.get(e.source).push([e.target, e.weight]);
        if (!graph.directed) {
            adj.get(e.target).push([e.source, e.weight]);
        }
    }
    return adj;
}

function buildWeights(graph) {
    const w = new Map();
    const set = (u, v, val) => {
        if (!w.has(u)) w.set(u, new Map());
        w.get(u).set(v, val);
    };
    for (const e of graph.edges) {
        set(e.source, e.target, e.weight);
        if (!graph.directed) set(e.target, e.source, e.weight);
    }
    return w;
}

function pathLength(path, weights) {
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) {
        const wij = weights.get(path[i])?.get(path[i + 1]);
        if (wij === undefined) return INF;
        total += wij;
    }
    return total;
}

function nextMap(path) {
    const m = new Map();
    for (let i = 0; i < path.length - 1; i++) m.set(path[i], path[i + 1]);
    return m;
}

export function pso(graph, source, target, userConfig = {}, recordTrace = false) {
    const config = { ...DEFAULT_CONFIG, ...userConfig };
    const adj = buildAdjacency(graph);
    if (!adj.has(source)) throw new Error(`source ${JSON.stringify(source)} not in graph`);
    if (!adj.has(target)) throw new Error(`target ${JSON.stringify(target)} not in graph`);

    const weights = buildWeights(graph);
    const maxPathLength = graph.nodes.length;

    // ---- initialise ----
    const positions = [];
    for (let i = 0; i < config.n_particles; i++) {
        const p = randomWalk(adj, source, target, config.init_max_attempts, maxPathLength);
        if (p) positions.push(p);
    }
    const trace = [];
    if (recordTrace) {
        trace.push({ type: "init", source, target, config });
    }
    if (positions.length === 0) {
        if (recordTrace) {
            trace.push({ type: "done", best_path: null, best_length: INF });
        }
        return {
            best_length: INF,
            best_path: null,
            iterations_run: 0,
            best_length_history: [],
            avg_length_history: [],
            trace,
        };
    }
    while (positions.length < config.n_particles) {
        positions.push(positions[Math.floor(Math.random() * positions.length)].slice());
    }

    const pbest = positions.map((p) => p.slice());
    const pbestLength = positions.map((p) => pathLength(p, weights));

    let bestIdx = 0;
    for (let i = 1; i < pbestLength.length; i++) {
        if (pbestLength[i] < pbestLength[bestIdx]) bestIdx = i;
    }
    let gbest = pbest[bestIdx].slice();
    let gbestLength = pbestLength[bestIdx];

    const bestHistory = [];
    const avgHistory = [];

    for (let iteration = 0; iteration < config.n_iterations; iteration++) {
        if (recordTrace) {
            trace.push({ type: "iteration_start", iteration });
        }

        const newPositions = [];
        const newLengths = [];

        for (let i = 0; i < config.n_particles; i++) {
            const prevNext = nextMap(positions[i]);
            const pbestNext = nextMap(pbest[i]);
            const gbestNext = nextMap(gbest);

            let newPath = constructPSOPath(
                adj, source, target, maxPathLength,
                prevNext, pbestNext, gbestNext, config
            );
            if (newPath === null) {
                newPath = randomWalk(adj, source, target, config.init_max_attempts, maxPathLength);
            }
            if (newPath === null) {
                newPositions.push(positions[i].slice());
                newLengths.push(pathLength(positions[i], weights));
                continue;
            }

            const length = pathLength(newPath, weights);
            newPositions.push(newPath);
            newLengths.push(length);

            if (length < pbestLength[i]) {
                pbest[i] = newPath.slice();
                pbestLength[i] = length;
            }
            if (length < gbestLength) {
                gbest = newPath.slice();
                gbestLength = length;
            }
        }

        positions.splice(0, positions.length, ...newPositions);

        const valid = newLengths.filter((L) => L < INF);
        const avgLen = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : INF;
        bestHistory.push(gbestLength);
        avgHistory.push(avgLen);

        if (recordTrace) {
            const ranked = positions
                .map((p, i) => ({ path: p, length: newLengths[i] }))
                .sort((a, b) => a.length - b.length);
            const sample = ranked.slice(0, config.sample_paths_per_iter).filter(s => s.length < INF);
            const iterBest = sample[0] || null;
            trace.push({
                type: "swarm_iteration",
                iteration,
                iter_best_path: iterBest ? iterBest.path.slice() : null,
                iter_best_length: iterBest ? iterBest.length : INF,
                best_length: gbestLength,
                avg_length: avgLen,
                successful: valid.length,
                sample_paths: sample.map((s) => ({ path: s.path.slice(), length: s.length })),
            });
        }
    }

    if (recordTrace) {
        trace.push({ type: "done", best_path: gbest, best_length: gbestLength });
    }

    return {
        best_length: gbestLength,
        best_path: gbest,
        iterations_run: config.n_iterations,
        best_length_history: bestHistory,
        avg_length_history: avgHistory,
        trace,
    };
}

function randomWalk(adj, source, target, maxAttempts, maxPathLength) {
    if (source === target) return [source];
    const maxSteps = Math.max(2 * maxPathLength, 50);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const path = [source];
        const visited = new Set([source]);
        let current = source;
        for (let step = 0; step < maxSteps; step++) {
            const candidates = adj.get(current).filter(([v]) => !visited.has(v));
            if (candidates.length === 0) break;
            const [next] = candidates[Math.floor(Math.random() * candidates.length)];
            path.push(next);
            visited.add(next);
            if (next === target) return path;
            current = next;
        }
    }
    return null;
}

function constructPSOPath(
    adj, source, target, maxPathLength,
    prevNext, pbestNext, gbestNext, config
) {
    const path = [source];
    const visited = new Set([source]);
    let current = source;

    while (current !== target && path.length < maxPathLength) {
        const candidates = adj.get(current).filter(([v]) => !visited.has(v));
        if (candidates.length === 0) return null;

        const attractorPrev  = prevNext.get(current);
        const attractorPbest = pbestNext.get(current);
        const attractorGbest = gbestNext.get(current);

        const r1 = Math.random();
        const r2 = Math.random();

        const scores = [];
        for (const [v, weight] of candidates) {
            const eta = weight > 0 ? 1 / weight : 1e9;
            let score = config.heuristic_weight * eta;
            if (v === attractorPrev)  score += config.w;
            if (v === attractorPbest) score += config.c1 * r1;
            if (v === attractorGbest) score += config.c2 * r2;
            scores.push(Math.max(score, 1e-9));
        }

        const total = scores.reduce((a, b) => a + b, 0);
        const r = Math.random() * total;
        let cum = 0;
        let idx = candidates.length - 1;
        for (let i = 0; i < scores.length; i++) {
            cum += scores[i];
            if (r <= cum) { idx = i; break; }
        }

        const [next] = candidates[idx];
        path.push(next);
        visited.add(next);
        current = next;
    }

    return current === target ? path : null;
}

// Wrappers matching the existing interface

export function shortestPathPSO(graph, source, target, userConfig = {}) {
    const r = pso(graph, source, target, userConfig, false);
    return {
        distance: r.best_length,
        path: r.best_path,
        history: r.best_length_history,
    };
}

export function shortestPathPSOTraced(graph, source, target, userConfig = {}) {
    const r = pso(graph, source, target, userConfig, true);
    return {
        distance: r.best_length,
        path: r.best_path,
        trace: r.trace,
        history: r.best_length_history,
    };
}
