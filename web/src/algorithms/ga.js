// Genetic Algorithm — JS port of algorithms-py/iafps/ga.py.
//
// Same chromosome = path encoding, tournament selection, common-node crossover,
// subpath-rewire mutation, elitism. Same trace schema so the JS animation
// player handles it through the standard step dispatcher.

export const INF = Infinity;

export const DEFAULT_CONFIG = {
    population_size: 50,
    n_generations: 80,
    crossover_rate: 0.85,
    mutation_rate: 0.25,
    tournament_size: 3,
    elite_count: 2,
    sample_paths_per_gen: 10,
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
        const w = weights.get(path[i])?.get(path[i + 1]);
        if (w === undefined) return INF;
        total += w;
    }
    return total;
}

function randInt(lo, hi) {
    return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

function sample(arr, k) {
    // Reservoir-style; small k so this is cheap
    const n = arr.length;
    const taken = new Set();
    const result = [];
    while (result.length < k && taken.size < n) {
        const i = Math.floor(Math.random() * n);
        if (!taken.has(i)) {
            taken.add(i);
            result.push(arr[i]);
        }
    }
    return result;
}

export function ga(graph, source, target, userConfig = {}, recordTrace = false) {
    const config = { ...DEFAULT_CONFIG, ...userConfig };
    const adj = buildAdjacency(graph);
    if (!adj.has(source)) throw new Error(`source ${JSON.stringify(source)} not in graph`);
    if (!adj.has(target)) throw new Error(`target ${JSON.stringify(target)} not in graph`);

    const weights = buildWeights(graph);

    // ---- initial population ----
    let population = [];
    for (let i = 0; i < config.population_size; i++) {
        const p = randomPath(adj, source, target, config.init_max_attempts);
        if (p) population.push(p);
    }
    const trace = [];
    if (recordTrace) {
        trace.push({ type: "init", source, target, config });
    }
    if (population.length === 0) {
        if (recordTrace) {
            trace.push({ type: "done", best_path: null, best_length: INF });
        }
        return {
            best_length: INF,
            best_path: null,
            generations_run: 0,
            best_length_history: [],
            avg_length_history: [],
            trace,
        };
    }
    while (population.length < config.population_size) {
        const clone = population[Math.floor(Math.random() * population.length)].slice();
        population.push(clone);
    }

    let bestLength = INF;
    let bestPath = null;
    const bestHistory = [];
    const avgHistory = [];

    for (let gen = 0; gen <= config.n_generations; gen++) {
        const lengths = population.map((p) => pathLength(p, weights));

        for (let i = 0; i < population.length; i++) {
            if (lengths[i] < bestLength) {
                bestLength = lengths[i];
                bestPath = population[i].slice();
            }
        }

        const valid = lengths.filter((L) => L < INF);
        const avgLen = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : INF;
        bestHistory.push(bestLength);
        avgHistory.push(avgLen);

        if (recordTrace) {
            const ranked = population
                .map((p, i) => ({ path: p, length: lengths[i] }))
                .sort((a, b) => a.length - b.length);
            const sampleTop = ranked.slice(0, config.sample_paths_per_gen).filter(s => s.length < INF);
            const genBest = sampleTop[0] || null;
            trace.push({
                type: "generation",
                generation: gen,
                gen_best_path: genBest ? genBest.path.slice() : null,
                gen_best_length: genBest ? genBest.length : INF,
                best_length: bestLength,
                avg_length: avgLen,
                successful: valid.length,
                sample_paths: sampleTop.map((s) => ({ path: s.path.slice(), length: s.length })),
            });
        }

        if (gen === config.n_generations) break;

        // ---- breed ----
        const newPop = [];

        if (config.elite_count > 0) {
            const idx = lengths
                .map((L, i) => [L, i])
                .sort((a, b) => a[0] - b[0])
                .slice(0, config.elite_count)
                .map((x) => x[1]);
            for (const i of idx) newPop.push(population[i].slice());
        }

        while (newPop.length < config.population_size) {
            const p1 = tournamentSelect(population, lengths, config.tournament_size);
            const p2 = tournamentSelect(population, lengths, config.tournament_size);

            let child;
            if (Math.random() < config.crossover_rate) {
                child = crossover(p1, p2) || p1.slice();
            } else {
                child = p1.slice();
            }

            if (Math.random() < config.mutation_rate) {
                const mutated = mutate(child, adj, target);
                if (mutated) child = mutated;
            }
            newPop.push(child);
        }

        population = newPop.slice(0, config.population_size);
    }

    if (recordTrace) {
        trace.push({ type: "done", best_path: bestPath, best_length: bestLength });
    }

    return {
        best_length: bestLength,
        best_path: bestPath,
        generations_run: config.n_generations,
        best_length_history: bestHistory,
        avg_length_history: avgHistory,
        trace,
    };
}

function randomPath(adj, source, target, maxAttempts) {
    if (source === target) return [source];
    const nNodes = adj.size;
    const maxSteps = Math.max(2 * nNodes, 50);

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

function tournamentSelect(population, lengths, k) {
    const indices = sample(
        Array.from({ length: population.length }, (_, i) => i),
        Math.min(k, population.length)
    );
    let bestI = indices[0];
    for (const i of indices) {
        if (lengths[i] < lengths[bestI]) bestI = i;
    }
    return population[bestI];
}

function crossover(p1, p2) {
    if (p1.length < 3 || p2.length < 3) return null;
    const inner1 = new Set(p1.slice(1, -1));
    const common = [];
    for (const v of p2.slice(1, -1)) if (inner1.has(v)) common.push(v);
    if (common.length === 0) return null;

    const pivot = common[Math.floor(Math.random() * common.length)];
    const i1 = p1.indexOf(pivot);
    const i2 = p2.indexOf(pivot);
    const child = p1.slice(0, i1).concat(p2.slice(i2));

    if (new Set(child).size !== child.length) return null;
    return child;
}

function mutate(path, adj, target) {
    if (path.length < 3) return null;
    const cut = randInt(1, path.length - 2);
    const prefix = path.slice(0, cut + 1);
    const pivot = prefix[prefix.length - 1];
    if (pivot === target) return null;

    const forbidden = new Set(prefix.slice(0, -1));
    const nNodes = adj.size;
    const maxSteps = Math.max(2 * nNodes, 50);

    let current = pivot;
    const visited = new Set(forbidden);
    visited.add(current);
    const newTail = [current];

    for (let step = 0; step < maxSteps; step++) {
        const candidates = adj.get(current).filter(([v]) => !visited.has(v));
        if (candidates.length === 0) return null;
        const [next] = candidates[Math.floor(Math.random() * candidates.length)];
        newTail.push(next);
        visited.add(next);
        if (next === target) {
            return prefix.slice(0, -1).concat(newTail);
        }
        current = next;
    }
    return null;
}

// Wrappers matching the existing interface

export function shortestPathGA(graph, source, target, userConfig = {}) {
    const r = ga(graph, source, target, userConfig, false);
    return {
        distance: r.best_length,
        path: r.best_path,
        history: r.best_length_history,
    };
}

export function shortestPathGATraced(graph, source, target, userConfig = {}) {
    const r = ga(graph, source, target, userConfig, true);
    return {
        distance: r.best_length,
        path: r.best_path,
        trace: r.trace,
        history: r.best_length_history,
    };
}
