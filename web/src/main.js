// Entry point — loads graphs, wires UI controls, dispatches algorithm runs.

import { loadGraphs } from "./graph-loader.js";
import { renderGraph, highlightPath, clearHighlight, getCy } from "./graph-view.js";
import { shortestPath, shortestPathTraced } from "./algorithms/dijkstra.js";
import * as anim from "./animation.js";

// Algorithm registry. Each entry exposes both an instant runner and (optionally)
// a traced runner used by the animation player.
const ALGORITHMS = {
    dijkstra: {
        run:    shortestPath,
        traced: shortestPathTraced,
    },
};

let graphs = [];
let currentGraph = null;
let els = null;

async function init() {
    els = {
        graphSelect:     document.getElementById("graph-select"),
        sourceSelect:    document.getElementById("source-select"),
        targetSelect:    document.getElementById("target-select"),
        algorithmSelect: document.getElementById("algorithm-select"),
        runBtn:          document.getElementById("run-btn"),
        animateBtn:      document.getElementById("animate-btn"),
        pauseBtn:        document.getElementById("pause-btn"),
        resetBtn:        document.getElementById("reset-btn"),
        speedSlider:     document.getElementById("speed-slider"),
        speedDisplay:    document.getElementById("speed-display"),
        resultText:      document.getElementById("result-text"),
        graphMeta:       document.getElementById("graph-meta"),
        animStatus:      document.getElementById("anim-status"),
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

    els.graphSelect.addEventListener("change", () => switchGraph(els.graphSelect.value));
    els.runBtn.addEventListener("click", runInstant);
    els.animateBtn.addEventListener("click", runAnimated);
    els.pauseBtn.addEventListener("click", togglePause);
    els.resetBtn.addEventListener("click", resetAll);
    els.speedSlider.addEventListener("input", () => {
        const s = parseFloat(els.speedSlider.value);
        els.speedDisplay.textContent = `${s}×`;
        anim.setSpeed(s);
    });

    switchGraph(graphs[0].id);
}

function switchGraph(graphId) {
    currentGraph = graphs.find(g => g.id === graphId);
    if (!currentGraph) return;

    anim.stop();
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
    els.animStatus.textContent = "—";
    setPauseEnabled(false);
}

function runInstant() {
    if (!currentGraph) return;
    anim.stop();
    clearHighlight();

    const algoKey = els.algorithmSelect.value;
    const source = els.sourceSelect.value;
    const target = els.targetSelect.value;

    const impl = ALGORITHMS[algoKey];
    if (!impl) {
        els.resultText.textContent = `Алгоритм "${algoKey}" пока не реализован.`;
        return;
    }

    const t0 = performance.now();
    const result = impl.run(currentGraph, source, target);
    const elapsedMs = performance.now() - t0;

    renderResult(result, algoKey, source, target, elapsedMs, /*animated*/ false);
}

function runAnimated() {
    if (!currentGraph) return;
    anim.stop();
    clearHighlight();

    const algoKey = els.algorithmSelect.value;
    const source = els.sourceSelect.value;
    const target = els.targetSelect.value;

    const impl = ALGORITHMS[algoKey];
    if (!impl || !impl.traced) {
        els.resultText.textContent = `Анимация для "${algoKey}" пока не доступна.`;
        return;
    }

    const t0 = performance.now();
    const result = impl.traced(currentGraph, source, target);
    const elapsedMs = performance.now() - t0;

    els.animStatus.textContent = `Шагов в трассе: ${result.trace.length}`;
    setPauseEnabled(true);

    anim.play(getCy(), result.trace, {
        speed: parseFloat(els.speedSlider.value),
        onStep: (step, idx, total) => {
            els.animStatus.textContent = `Шаг ${idx + 1}/${total}: ${describeStep(step)}`;
        },
        onDone: () => {
            setPauseEnabled(false);
            els.animStatus.textContent = `Готово. Шагов: ${result.trace.length}`;
            if (result.path) {
                highlightPath(result.path, source, target);
            }
            renderResult(result, algoKey, source, target, elapsedMs, /*animated*/ true);
        },
    });
}

function togglePause() {
    if (anim.isPaused()) {
        anim.resume();
        els.pauseBtn.textContent = "⏸ Пауза";
    } else if (anim.isPlaying()) {
        anim.pause();
        els.pauseBtn.textContent = "▶ Продолжить";
    }
}

function resetAll() {
    anim.stop();
    clearHighlight();
    els.resultText.textContent = "—";
    els.animStatus.textContent = "—";
    setPauseEnabled(false);
}

function setPauseEnabled(enabled) {
    els.pauseBtn.disabled = !enabled;
    if (!enabled) {
        els.pauseBtn.textContent = "⏸ Пауза";
    }
}

function describeStep(step) {
    switch (step.type) {
        case "init":  return `init (${step.node})`;
        case "visit": return `visit ${step.node} (d=${formatDistance(step.distance)})`;
        case "relax": return `relax ${step.from_node}→${step.to_node} (d=${formatDistance(step.new_distance)})`;
        case "done":  return "done";
        default:      return step.type;
    }
}

function renderResult(result, algoKey, source, target, elapsedMs, animated) {
    if (result.path === null) {
        els.resultText.textContent =
            `Путь от ${source} до ${target} не существует.\n` +
            `Время: ${elapsedMs.toFixed(3)} мс`;
        return;
    }

    if (!animated) {
        highlightPath(result.path, source, target);
    }

    const hops = result.path.length - 1;
    const modeLabel = animated ? " (анимация)" : "";
    els.resultText.textContent =
        `Алгоритм:    ${algoKey}${modeLabel}\n` +
        `Длина пути:  ${formatDistance(result.distance)}\n` +
        `Число рёбер: ${hops}\n` +
        `Время:       ${elapsedMs.toFixed(3)} мс\n` +
        `\nПуть:\n  ${result.path.join(" → ")}`;
}

function formatDistance(d) {
    if (Number.isInteger(d)) return String(d);
    return d.toFixed(2);
}

init();
