// Entry point — loads graphs, wires UI controls, dispatches algorithm runs.

import { loadGraphs } from "./graph-loader.js";
import { renderGraph, highlightPath, clearHighlight } from "./graph-view.js";
import { shortestPath } from "./algorithms/dijkstra.js";

const ALGORITHMS = {
    dijkstra: shortestPath,
};

let graphs = [];
let currentGraph = null;

async function init() {
    const els = {
        graphSelect:     document.getElementById("graph-select"),
        sourceSelect:    document.getElementById("source-select"),
        targetSelect:    document.getElementById("target-select"),
        algorithmSelect: document.getElementById("algorithm-select"),
        runBtn:          document.getElementById("run-btn"),
        resetBtn:        document.getElementById("reset-btn"),
        resultText:      document.getElementById("result-text"),
        graphMeta:       document.getElementById("graph-meta"),
    };

    try {
        graphs = await loadGraphs();
    } catch (e) {
        els.resultText.textContent = `❌ ${e.message}`;
        console.error(e);
        return;
    }

    if (graphs.length === 0) {
        els.resultText.textContent = "Тест-графы не найдены. Сгенерируй: python -m scripts.generate_test_graphs";
        return;
    }

    for (const g of graphs) {
        const opt = document.createElement("option");
        opt.value = g.id;
        opt.textContent = g.display_name || g.id;
        els.graphSelect.appendChild(opt);
    }

    els.graphSelect.addEventListener("change", () => switchGraph(els.graphSelect.value, els));
    els.runBtn.addEventListener("click", () => runCurrent(els));
    els.resetBtn.addEventListener("click", () => {
        clearHighlight();
        els.resultText.textContent = "—";
    });

    switchGraph(graphs[0].id, els);
}

function switchGraph(graphId, els) {
    currentGraph = graphs.find(g => g.id === graphId);
    if (!currentGraph) return;

    renderGraph(currentGraph);

    els.sourceSelect.innerHTML = "";
    els.targetSelect.innerHTML = "";
    for (const node of currentGraph.nodes) {
        els.sourceSelect.appendChild(new Option(node.id, node.id));
        els.targetSelect.appendChild(new Option(node.id, node.id));
    }
    els.sourceSelect.value = currentGraph.source || currentGraph.nodes[0].id;
    els.targetSelect.value = currentGraph.target || currentGraph.nodes[currentGraph.nodes.length - 1].id;

    const nNodes = currentGraph.nodes.length;
    const nEdges = currentGraph.edges.length;
    const dirLabel = currentGraph.directed ? "ориентированный" : "неориентированный";
    els.graphMeta.textContent = `${nNodes} вершин · ${nEdges} рёбер · ${dirLabel}`;

    els.resultText.textContent = "—";
}

function runCurrent(els) {
    if (!currentGraph) return;
    const algoKey = els.algorithmSelect.value;
    const source = els.sourceSelect.value;
    const target = els.targetSelect.value;

    const fn = ALGORITHMS[algoKey];
    if (!fn) {
        els.resultText.textContent = `Алгоритм "${algoKey}" пока не реализован.`;
        return;
    }

    const t0 = performance.now();
    const result = fn(currentGraph, source, target);
    const elapsedMs = performance.now() - t0;

    if (result.path === null) {
        clearHighlight();
        els.resultText.textContent =
            `Путь от ${source} до ${target} не существует.\n` +
            `Время: ${elapsedMs.toFixed(3)} мс`;
        return;
    }

    highlightPath(result.path, source, target);
    const hops = result.path.length - 1;
    els.resultText.textContent =
        `Алгоритм: ${algoKey}\n` +
        `Длина пути: ${formatDistance(result.distance)}\n` +
        `Число рёбер: ${hops}\n` +
        `Время:       ${elapsedMs.toFixed(3)} мс\n` +
        `\nПуть:\n  ${result.path.join(" → ")}`;
}

function formatDistance(d) {
    if (Number.isInteger(d)) return String(d);
    return d.toFixed(2);
}

init();
