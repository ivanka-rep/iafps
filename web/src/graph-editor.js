// graph-editor.js — interactive editing of the active cytoscape graph.
//
// Modes:
//   "view"      — default; no editing actions on click
//   "add-node"  — click empty background to add a node
//   "add-edge"  — click two nodes in sequence to connect them
//   "delete"    — click any node or edge to remove it
//
// Always-on:
//   double-click an edge to edit its weight
//
// The editor mutates the same `graph` object it was attached to, so save/load
// and dropdowns in main.js automatically see the changes.

let _cy = null;
let _graph = null;
let _onChange = null;
let _mode = "view";
let _pendingSource = null;
let _nodeCounter = 0;

let _tapHandler = null;
let _dblHandler = null;

/** Bind the editor to a freshly-rendered cytoscape instance and graph data.
 *  Safe to call repeatedly — previous handlers are removed first. */
export function attach(cy, graphRef, onChange) {
    detach();
    _cy = cy;
    _graph = graphRef;
    _onChange = onChange || (() => {});
    _mode = "view";
    _pendingSource = null;
    _nodeCounter = computeNextNodeId(graphRef);

    _tapHandler = (event) => onTap(event);
    _dblHandler = (event) => onEdgeDoubleTap(event);
    cy.on("tap", _tapHandler);
    cy.on("dbltap", "edge", _dblHandler);
}

/** Remove all editor event handlers. Safe to call multiple times. */
export function detach() {
    if (_cy) {
        if (_tapHandler) _cy.off("tap", _tapHandler);
        if (_dblHandler) _cy.off("dbltap", "edge", _dblHandler);
    }
    _cy = null;
    _graph = null;
    _tapHandler = null;
    _dblHandler = null;
    _pendingSource = null;
}

export function setMode(mode) {
    if (!["view", "add-node", "add-edge", "delete"].includes(mode)) {
        throw new Error(`Unknown editor mode: ${mode}`);
    }
    cancelPendingEdge();
    _mode = mode;
}

export function getMode() {
    return _mode;
}

// ---- event dispatch ----

function onTap(event) {
    if (!_cy || !_graph) return;
    const target = event.target;
    const isBackground = target === _cy;

    switch (_mode) {
        case "view":
            // no-op
            break;
        case "add-node":
            if (isBackground) addNodeAt(event.position);
            break;
        case "add-edge":
            if (isBackground) {
                cancelPendingEdge();
            } else if (target.isNode()) {
                handleEdgeNodeClick(target);
            }
            break;
        case "delete":
            if (!isBackground) deleteElement(target);
            break;
    }
}

function onEdgeDoubleTap(event) {
    if (!_cy || !_graph) return;
    const edge = event.target;
    if (!edge.isEdge()) return;

    const u = edge.source().id();
    const v = edge.target().id();
    const oldW = edge.data("weight");
    const input = window.prompt(`Новый вес ребра ${u}—${v}:`, String(oldW));
    if (input === null) return;
    const w = parseFloat(input);
    if (!Number.isFinite(w)) {
        alert("Неверный вес. Введите число.");
        return;
    }

    edge.data("weight", w);
    edge.data("label", formatWeight(w));
    const e = _graph.edges.find(
        (e) =>
            (e.source === u && e.target === v) ||
            (!_graph.directed && e.source === v && e.target === u)
    );
    if (e) e.weight = w;
    _onChange();
}

// ---- operations ----

function addNodeAt(position) {
    let id;
    do {
        id = String(_nodeCounter++);
    } while (_graph.nodes.some((n) => n.id === id));

    _graph.nodes.push({ id, x: position.x, y: position.y });
    _cy.add({
        data: { id, label: id },
        position: { x: position.x, y: position.y },
    });
    _onChange();
}

function handleEdgeNodeClick(node) {
    const id = node.id();

    if (_pendingSource === null) {
        _pendingSource = id;
        node.addClass("pending-source");
        return;
    }
    if (_pendingSource === id) {
        cancelPendingEdge();
        return;
    }

    const source = _pendingSource;
    const target = id;

    const exists = _graph.edges.some(
        (e) =>
            (e.source === source && e.target === target) ||
            (!_graph.directed && e.source === target && e.target === source)
    );
    if (exists) {
        alert(`Ребро ${source}—${target} уже существует.`);
        cancelPendingEdge();
        return;
    }

    const input = window.prompt(`Вес ребра ${source}—${target}:`, "1");
    cancelPendingEdge();
    if (input === null) return;
    const w = parseFloat(input);
    if (!Number.isFinite(w)) {
        alert("Неверный вес. Введите число.");
        return;
    }

    _graph.edges.push({ source, target, weight: w });
    _cy.add({
        data: {
            id: `${source}-${target}`,
            source,
            target,
            weight: w,
            label: formatWeight(w),
        },
        classes: _graph.directed ? "directed" : "",
    });
    _onChange();
}

function deleteElement(el) {
    if (el.isNode()) {
        const id = el.id();
        el.connectedEdges().remove();
        el.remove();
        _graph.nodes = _graph.nodes.filter((n) => n.id !== id);
        _graph.edges = _graph.edges.filter(
            (e) => e.source !== id && e.target !== id
        );
        if (_graph.source === id) {
            _graph.source = _graph.nodes[0]?.id ?? "";
        }
        if (_graph.target === id) {
            _graph.target = _graph.nodes[_graph.nodes.length - 1]?.id ?? "";
        }
    } else if (el.isEdge()) {
        const u = el.source().id();
        const v = el.target().id();
        el.remove();
        _graph.edges = _graph.edges.filter(
            (e) =>
                !(
                    (e.source === u && e.target === v) ||
                    (!_graph.directed && e.source === v && e.target === u)
                )
        );
    }
    _onChange();
}

function cancelPendingEdge() {
    if (_pendingSource !== null && _cy) {
        _cy.getElementById(_pendingSource).removeClass("pending-source");
    }
    _pendingSource = null;
}

// ---- serialization ----

/** Construct a fresh empty graph object. */
export function makeEmptyGraph(id = "custom", displayName = "Пустой граф") {
    return {
        id,
        display_name: displayName,
        directed: false,
        nodes: [],
        edges: [],
        source: "",
        target: "",
    };
}

/** Serialize the currently-attached graph to JSON.
 *  Captures the *visual* positions from cytoscape so the round-trip preserves layout. */
export function exportGraphJSON(graph, cy) {
    const cyRef = cy || _cy;
    const nodes = graph.nodes.map((n) => {
        if (cyRef) {
            const cn = cyRef.getElementById(n.id);
            if (cn && cn.length > 0) {
                const pos = cn.position();
                return { ...n, x: pos.x, y: pos.y };
            }
        }
        return { ...n };
    });
    const data = {
        version: 1,
        graphs: [
            {
                id: graph.id || "custom",
                display_name: graph.display_name || graph.id || "Custom graph",
                directed: !!graph.directed,
                source: graph.source || nodes[0]?.id || "",
                target: graph.target || nodes[nodes.length - 1]?.id || "",
                nodes,
                edges: graph.edges.map((e) => ({ ...e })),
            },
        ],
    };
    return JSON.stringify(data, null, 2);
}

/** Parse a JSON string into a graph object. Accepts either the multi-graph
 *  format (with "graphs" array) or a single graph at the top level. */
export function importGraphJSON(jsonStr) {
    const data = JSON.parse(jsonStr);
    let g;
    if (data.graphs && Array.isArray(data.graphs) && data.graphs.length > 0) {
        g = data.graphs[0];
    } else if (data.nodes && data.edges) {
        g = data;
    } else {
        throw new Error("Не похоже на граф (ожидается поле 'graphs' или 'nodes'/'edges').");
    }
    // sanity checks
    if (!Array.isArray(g.nodes) || !Array.isArray(g.edges)) {
        throw new Error("Поля 'nodes' и 'edges' должны быть массивами.");
    }
    for (const e of g.edges) {
        if (!e.source || !e.target || typeof e.weight !== "number") {
            throw new Error("Каждое ребро должно иметь source, target, weight (число).");
        }
    }
    return g;
}

// ---- helpers ----

function computeNextNodeId(graph) {
    let max = -1;
    for (const n of graph.nodes) {
        const num = parseInt(n.id, 10);
        if (!Number.isNaN(num) && num > max) max = num;
    }
    return max + 1;
}

function formatWeight(w) {
    if (Number.isInteger(w)) return String(w);
    return w.toFixed(2);
}
