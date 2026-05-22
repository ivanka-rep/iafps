// Ant Colony Optimization — JS port of algorithms-py/iafps/aco.py.
//
// Same Ant-System-with-elitism algorithm and the same trace schema, so the JS
// animation player can replay it without algorithm-specific knowledge beyond
// the step `type` field.
//
// Trace step types specific to ACO (in addition to "init"/"done"):
//   { type: "iteration_start", iteration }
//   { type: "ant_path",        path, length }                       // iteration-best ant
//   { type: "best_updated",    iteration, path, length }            // new global best
//   { type: "iteration_end",   iteration, best_length, avg_length,
//                              successful_ants, pheromones: [
//                                 { from_node, to_node, tau }, ... ] }

export const INF = Infinity;

export const DEFAULT_CONFIG = {
    n_ants: 30,
    n_iterations: 50,
    alpha: 1.0,
    beta: 3.0,
    rho: 0.10,
    Q: 1.0,
    tau_0: 1.0,
    elitist: true,
    elitist_weight: 2.0,
    max_path_length: null,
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

// Pheromone trail — nested Map keyed by [from][to] so node ids can contain
// any characters (commas in "0,0" grid ids, user-defined labels, etc.).
function makeTau() {
    return new Map();
}
function getTau(tau, u, v) {
    return tau.get(u)?.get(v);
}
function setTau(tau, u, v, val) {
    let inner = tau.get(u);
    if (!inner) {
        inner = new Map();
        tau.set(u, inner);
    }
    inner.set(v, val);
}
function hasTau(tau, u, v) {
    return tau.has(u) && tau.get(u).has(v);
}
function* iterTau(tau) {
    for (const [u, inner] of tau) {
        for (const [v, val] of inner) {
            yield [u, v, val];
        }
    }
}

export function aco(graph, source, target, userConfig = {}, recordTrace = false) {
    const config = { ...DEFAULT_CONFIG, ...userConfig };
    const adj = buildAdjacency(graph);

    if (!adj.has(source)) throw new Error(`source ${JSON.stringify(source)} not in graph`);
    if (!adj.has(target)) throw new Error(`target ${JSON.stringify(target)} not in graph`);

    const tau = makeTau();
    for (const u of graph.nodes.map(n => n.id)) {
        for (const [v] of adj.get(u)) {
            setTau(tau, u, v, config.tau_0);
        }
    }

    const maxPathLength = config.max_path_length ?? graph.nodes.length;

    let bestLength = INF;
    let bestPath = null;
    const bestHistory = [];
    const avgHistory = [];
    const successHistory = [];
    const trace = [];

    if (recordTrace) {
        trace.push({ type: "init", source, target, config });
    }

    for (let iteration = 0; iteration < config.n_iterations; iteration++) {
        if (recordTrace) {
            trace.push({ type: "iteration_start", iteration });
        }

        const antPaths = [];
        const antLengths = [];
        let iterBestLength = INF;
        let iterBestPath = null;

        for (let antIdx = 0; antIdx < config.n_ants; antIdx++) {
            const { path, length } = constructAntPath(adj, source, target, tau, config, maxPathLength);
            if (path) {
                antPaths.push(path);
                antLengths.push(length);
                if (length < iterBestLength) {
                    iterBestLength = length;
                    iterBestPath = path;
                }
            }
        }

        if (recordTrace && iterBestPath) {
            trace.push({ type: "ant_path", path: iterBestPath, length: iterBestLength });
        }

        if (iterBestLength < bestLength) {
            bestLength = iterBestLength;
            bestPath = iterBestPath;
            if (recordTrace) {
                trace.push({ type: "best_updated", iteration, path: bestPath, length: bestLength });
            }
        }

        // Evaporation
        for (const [u, v, val] of iterTau(tau)) {
            setTau(tau, u, v, val * (1.0 - config.rho));
        }

        // Deposit
        for (let i = 0; i < antPaths.length; i++) {
            const path = antPaths[i];
            const length = antLengths[i];
            const deposit = config.Q / length;
            for (let j = 0; j < path.length - 1; j++) {
                const u = path[j];
                const v = path[j + 1];
                setTau(tau, u, v, (getTau(tau, u, v) ?? 0) + deposit);
                if (!graph.directed && hasTau(tau, v, u)) {
                    setTau(tau, v, u, getTau(tau, v, u) + deposit);
                }
            }
        }

        // Elitist reinforcement
        if (config.elitist && bestPath && bestPath.length > 1) {
            const extra = config.elitist_weight * (config.Q / bestLength);
            for (let j = 0; j < bestPath.length - 1; j++) {
                const u = bestPath[j];
                const v = bestPath[j + 1];
                setTau(tau, u, v, (getTau(tau, u, v) ?? 0) + extra);
                if (!graph.directed && hasTau(tau, v, u)) {
                    setTau(tau, v, u, getTau(tau, v, u) + extra);
                }
            }
        }

        const avgLen = antLengths.length
            ? antLengths.reduce((a, b) => a + b, 0) / antLengths.length
            : INF;
        bestHistory.push(bestLength);
        avgHistory.push(avgLen);
        successHistory.push(antPaths.length);

        if (recordTrace) {
            const pheromones = [];
            const seen = new Set();
            for (const [u, v, val] of iterTau(tau)) {
                const canon = graph.directed
                    ? `${u}|${v}`
                    : (u < v ? `${u}|${v}` : `${v}|${u}`);
                if (seen.has(canon)) continue;
                seen.add(canon);
                pheromones.push({ from_node: u, to_node: v, tau: val });
            }
            trace.push({
                type: "iteration_end",
                iteration,
                best_length: bestLength,
                avg_length: avgLen,
                successful_ants: antPaths.length,
                pheromones,
            });
        }
    }

    if (recordTrace) {
        trace.push({ type: "done", best_path: bestPath, best_length: bestLength });
    }

    return {
        best_length: bestLength,
        best_path: bestPath,
        iterations_run: config.n_iterations,
        best_length_history: bestHistory,
        avg_length_history: avgHistory,
        successful_ants_history: successHistory,
        trace,
    };
}

function constructAntPath(adj, source, target, tau, config, maxPathLength) {
    const path = [source];
    const visited = new Set([source]);
    let current = source;
    let length = 0;

    while (current !== target && path.length < maxPathLength) {
        const candidates = [];
        const scores = [];

        for (const [v, w] of adj.get(current)) {
            if (visited.has(v)) continue;
            const eta = w > 0 ? 1 / w : 1e9;
            const tauVal = getTau(tau, current, v) ?? config.tau_0;
            const score = Math.pow(tauVal, config.alpha) * Math.pow(eta, config.beta);
            candidates.push([v, w]);
            scores.push(score);
        }

        if (candidates.length === 0) {
            return { path: null, length: INF };
        }

        const total = scores.reduce((a, b) => a + b, 0);
        let idx;
        if (total <= 0) {
            idx = Math.floor(Math.random() * candidates.length);
        } else {
            const r = Math.random() * total;
            let cum = 0;
            idx = candidates.length - 1;
            for (let i = 0; i < scores.length; i++) {
                cum += scores[i];
                if (r <= cum) {
                    idx = i;
                    break;
                }
            }
        }

        const [nextV, w] = candidates[idx];
        path.push(nextV);
        visited.add(nextV);
        length += w;
        current = nextV;
    }

    return current === target ? { path, length } : { path: null, length: INF };
}

// Convenience wrappers matching the Dijkstra interface used by main.js.

export function shortestPathACO(graph, source, target, userConfig = {}) {
    const result = aco(graph, source, target, userConfig, /*recordTrace*/ false);
    return {
        distance: result.best_length,
        path: result.best_path,
        history: result.best_length_history,
    };
}

export function shortestPathACOTraced(graph, source, target, userConfig = {}) {
    const result = aco(graph, source, target, userConfig, /*recordTrace*/ true);
    return {
        distance: result.best_length,
        path: result.best_path,
        trace: result.trace,
        history: result.best_length_history,
    };
}
