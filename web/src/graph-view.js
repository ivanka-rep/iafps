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
    cy.elements().removeClass("path path-node source target");
}

function formatWeight(w) {
    if (Number.isInteger(w)) return String(w);
    return w.toFixed(2);
}
