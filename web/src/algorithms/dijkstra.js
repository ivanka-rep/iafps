// Dijkstra's algorithm — JS port of algorithms-py/iafps/dijkstra.py.
// Operates on the same graph JSON shape used by the Python module.
//
// Trace step shapes (identical to the Python side, so a trace from either
// language can be replayed by the same JS animation player):
//   { type: "init",  node: "S" }
//   { type: "visit", node: "U", distance: 7 }
//   { type: "relax", from_node: "U", to_node: "V", new_distance: 12 }
//   { type: "done" }

export const INF = Infinity;

/**
 * Build adjacency list from graph JSON.
 * @param {{nodes: Array<{id:string}>, edges: Array<{source:string,target:string,weight:number}>, directed?: boolean}} graph
 * @returns {Map<string, Array<[string, number]>>}
 */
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

/**
 * Single-source shortest paths.
 * Naive O(V^2) selection — fine for the demo's small graphs; a binary heap
 * upgrade is on the week-3 backlog.
 *
 * @param {object} graph
 * @param {string} source
 * @returns {{dist: Map<string, number>, prev: Map<string, string|null>}}
 */
export function dijkstra(graph, source) {
    const nodeIds = graph.nodes.map(n => n.id);
    if (!nodeIds.includes(source)) {
        throw new Error(`source ${JSON.stringify(source)} is not a node in the graph`);
    }
    const adj = buildAdjacency(graph);

    const dist = new Map();
    const prev = new Map();
    for (const id of nodeIds) {
        dist.set(id, INF);
        prev.set(id, null);
    }
    dist.set(source, 0);

    const visited = new Set();
    while (visited.size < nodeIds.length) {
        let u = null;
        let best = INF;
        for (const id of nodeIds) {
            if (!visited.has(id) && dist.get(id) < best) {
                best = dist.get(id);
                u = id;
            }
        }
        if (u === null) break; // all remaining are unreachable
        visited.add(u);
        for (const [v, w] of adj.get(u)) {
            const nd = dist.get(u) + w;
            if (nd < dist.get(v)) {
                dist.set(v, nd);
                prev.set(v, u);
            }
        }
    }

    return { dist, prev };
}

/**
 * Reconstruct path from prev chain.
 * @param {Map<string,string|null>} prev
 * @param {string} target
 * @returns {string[]}
 */
export function reconstructPath(prev, target) {
    const path = [target];
    while (prev.get(path[path.length - 1]) !== null) {
        path.push(prev.get(path[path.length - 1]));
    }
    return path.reverse();
}

/**
 * Shortest path between two nodes.
 * @returns {{distance: number, path: string[]|null, history: number[]}}
 *   `history` is a one-element array containing the optimal distance, so the
 *   convergence chart can render Dijkstra as a horizontal reference line.
 */
export function shortestPath(graph, source, target) {
    const { dist, prev } = dijkstra(graph, source);
    if (dist.get(target) === INF) {
        return { distance: INF, path: null, history: [] };
    }
    const d = dist.get(target);
    return { distance: d, path: reconstructPath(prev, target), history: [d] };
}

/**
 * Single-source shortest paths with a step trace.
 * @returns {{dist: Map<string,number>, prev: Map<string,string|null>, trace: object[]}}
 */
export function dijkstraTraced(graph, source) {
    const nodeIds = graph.nodes.map(n => n.id);
    if (!nodeIds.includes(source)) {
        throw new Error(`source ${JSON.stringify(source)} is not a node in the graph`);
    }
    const adj = buildAdjacency(graph);

    const dist = new Map();
    const prev = new Map();
    for (const id of nodeIds) {
        dist.set(id, INF);
        prev.set(id, null);
    }
    dist.set(source, 0);

    const trace = [{ type: "init", node: source }];
    const visited = new Set();

    while (visited.size < nodeIds.length) {
        let u = null;
        let best = INF;
        for (const id of nodeIds) {
            if (!visited.has(id) && dist.get(id) < best) {
                best = dist.get(id);
                u = id;
            }
        }
        if (u === null) break;
        visited.add(u);
        trace.push({ type: "visit", node: u, distance: dist.get(u) });
        for (const [v, w] of adj.get(u)) {
            const nd = dist.get(u) + w;
            if (nd < dist.get(v)) {
                dist.set(v, nd);
                prev.set(v, u);
                trace.push({
                    type: "relax",
                    from_node: u,
                    to_node: v,
                    new_distance: nd,
                });
            }
        }
    }
    trace.push({ type: "done" });

    return { dist, prev, trace };
}

/**
 * Shortest path between two nodes, plus the step trace.
 * @returns {{distance: number, path: string[]|null, trace: object[], history: number[]}}
 */
export function shortestPathTraced(graph, source, target) {
    const { dist, prev, trace } = dijkstraTraced(graph, source);
    if (dist.get(target) === INF) {
        return { distance: INF, path: null, trace, history: [] };
    }
    const d = dist.get(target);
    return {
        distance: d,
        path: reconstructPath(prev, target),
        trace,
        history: [d],
    };
}
