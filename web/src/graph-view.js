// Cytoscape.js wrapper — renders a graph and highlights an algorithm's path.

let cy = null;

const STYLE = [
    {
        selector: "node",
        style: {
            "background-color": "#3498db",
            "label": "data(label)",
            "color": "#fff",
            "text-valign": "center",
            "text-halign": "center",
            "font-size": "11px",
            "font-weight": "600",
            "width": 28,
            "height": 28,
            "border-width": 1,
            "border-color": "#2980b9",
        },
    },
    {
        selector: "edge",
        style: {
            "width": 2,
            "line-color": "#b0b9c2",
            "label": "data(label)",
            "font-size": "10px",
            "color": "#5a6470",
            "text-background-color": "#fff",
            "text-background-opacity": 0.85,
            "text-background-padding": "2px",
            "text-background-shape": "roundrectangle",
            "curve-style": "bezier",
            "target-arrow-shape": "none",
        },
    },
    {
        selector: "edge.directed",
        style: {
            "target-arrow-shape": "triangle",
            "target-arrow-color": "#b0b9c2",
        },
    },
    {
        selector: ".path",
        style: {
            "line-color": "#e74c3c",
            "width": 4,
            "target-arrow-color": "#e74c3c",
        },
    },
    {
        selector: ".path-node",
        style: {
            "background-color": "#e74c3c",
            "border-color": "#c0392b",
        },
    },
    {
        selector: ".source",
        style: {
            "background-color": "#27ae60",
            "border-color": "#1e8449",
            "width": 38,
            "height": 38,
        },
    },
    {
        selector: ".target",
        style: {
            "background-color": "#f39c12",
            "border-color": "#b9770e",
            "width": 38,
            "height": 38,
        },
    },

    // ---- animation classes (used by animation.js) ----
    {
        selector: ".visited",
        style: {
            "background-color": "#aed6f1",
            "border-color": "#5dade2",
        },
    },
    {
        selector: ".current",
        style: {
            "background-color": "#f4d03f",
            "border-color": "#b7950b",
            "width": 36,
            "height": 36,
        },
    },
    {
        selector: ".source-anim",
        style: {
            "border-width": 3,
            "border-color": "#1e8449",
        },
    },
    {
        selector: ".target-anim",
        style: {
            "border-width": 3,
            "border-color": "#b9770e",
        },
    },
    {
        selector: ".ant-trail",
        style: {
            "line-color": "#f1c40f",
            "width": 5,
            "transition-property": "line-color, width",
            "transition-duration": "100ms",
        },
    },
    {
        selector: ".pop-edge",
        style: {
            "line-color": "#1abc9c",
            "width": 2,
            "opacity": 0.35,
        },
    },
    {
        selector: ".gen-best",
        style: {
            "line-color": "#16a085",
            "width": 5,
            "opacity": 1,
        },
    },
    {
        selector: ".swarm-particle",
        style: {
            "line-color": "#5dade2",
            "width": 2,
            "opacity": 0.35,
        },
    },
    {
        selector: ".swarm-best",
        style: {
            "line-color": "#1f618d",
            "width": 5,
            "opacity": 1,
        },
    },
    {
        selector: ".relaxed",
        style: {
            "line-color": "#f5b041",
            "width": 4,
            "transition-property": "line-color, width",
            "transition-duration": "150ms",
        },
    },

    // ---- editor classes ----
    {
        selector: ".pending-source",
        style: {
            "background-color": "#9b59b6",
            "border-color": "#6c3483",
            "border-width": 3,
        },
    },
];

/**
 * Replace the current graph with the given one.
 * @param {object} graph — entry from test_graphs.json
 */
export function renderGraph(graph) {
    const container = document.getElementById("graph-container");
    if (cy) {
        cy.destroy();
        cy = null;
    }

    const elements = [];
    const hasPositions = graph.nodes.every(
        n => typeof n.x === "number" && typeof n.y === "number"
    );

    for (const node of graph.nodes) {
        const el = {
            data: { id: node.id, label: node.id },
        };
        if (hasPositions) {
            el.position = { x: node.x, y: node.y };
        }
        elements.push(el);
    }
    for (const edge of graph.edges) {
        elements.push({
            data: {
                id: `${edge.source}-${edge.target}`,
                source: edge.source,
                target: edge.target,
                weight: edge.weight,
                label: formatWeight(edge.weight),
            },
            classes: graph.directed ? "directed" : "",
        });
    }

    cy = cytoscape({
        container,
        elements,
        style: STYLE,
        layout: hasPositions
            ? { name: "preset", fit: true, padding: 30 }
            : { name: "cose", animate: false, fit: true, padding: 30 },
        wheelSensitivity: 0.2,
    });

    // After layout settles, persist positions back into the graph object so
    // subsequent edits and round-trips through save/load preserve them.
    cy.one("layoutstop", () => {
        for (const cyNode of cy.nodes()) {
            const node = graph.nodes.find((n) => n.id === cyNode.id());
            if (node) {
                const pos = cyNode.position();
                node.x = pos.x;
                node.y = pos.y;
            }
        }
    });

    return cy;
}

/**
 * Highlight the computed path on the current graph.
 * @param {string[]|null} path
 * @param {string} source
 * @param {string} target
 */
export function highlightPath(path, source, target) {
    if (!cy) return;
    cy.elements().removeClass("path path-node source target");
    if (!path) return;

    cy.getElementById(source).addClass("source");
    cy.getElementById(target).addClass("target");

    for (let i = 1; i < path.length; i++) {
        const u = path[i - 1];
        const v = path[i];
        // edges may be stored as "u-v" or "v-u" in undirected graphs
        cy.getElementById(`${u}-${v}`).addClass("path");
        cy.getElementById(`${v}-${u}`).addClass("path");
        if (i < path.length - 1) {
            cy.getElementById(v).addClass("path-node");
        }
    }
}

export function clearHighlight() {
    if (!cy) return;
    cy.elements().removeClass(
        "path path-node source target visited current relaxed source-anim"
    );
}

/** Access the underlying cytoscape instance (e.g. for animation). */
export function getCy() {
    return cy;
}

function formatWeight(w) {
    if (Number.isInteger(w)) return String(w);
    return w.toFixed(2);
}
