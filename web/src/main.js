// Entry point — loads graphs, wires UI controls, dispatches algorithm runs.

import { loadGraphs } from "./graph-loader.js";
import { renderGraph, highlightPath, clearHighlight, getCy } from "./graph-view.js";
import { shortestPath, shortestPathTraced } from "./algorithms/dijkstra.js";
import { shortestPathACO, shortestPathACOTraced } from "./algorithms/aco.js";
import { shortestPathGA, shortestPathGATraced } from "./algorithms/ga.js";
import * as anim from "./animation.js";
import * as editor from "./graph-editor.js";

// Algorithm registry. Each entry exposes both an instant runner and (optionally)
// a traced runner used by the animation player.
const ALGORITHMS = {
    dijkstra: {
        run:    shortestPath,
        traced: shortestPathTraced,
    },
    aco: {
        run:    shortestPathACO,
        traced: shortestPathACOTraced,
    },
    ga: {
        run:    shortestPathGA,
        traced: shortestPathGATraced,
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

        // editor / file controls
        newBtn:       document.getElementById("new-btn"),
        saveBtn:      document.getElementById("save-btn"),
        loadBtn:      document.getElementById("load-btn"),
        fileInput:    document.getElementById("file-input"),
        viewBtn:      document.getElementById("view-btn"),
        addNodeBtn:   document.getElementById("add-node-btn"),
        addEdgeBtn:   document.getElementById("add-edge-btn"),
        deleteBtn:    document.getElementById("delete-btn"),
        editHint:     document.getElementById("edit-hint"),
        graphContainer: document.getElementById("graph-container"),

        // ACO param controls
        acoParamsSection: document.getElementById("aco-params"),
        acoAlpha:    document.getElementById("aco-alpha"),
        acoBeta:     document.getElementById("aco-beta"),
        acoRho:      document.getElementById("aco-rho"),
        acoNAnts:    document.getElementById("aco-n-ants"),
        acoNIter:    document.getElementById("aco-n-iter"),
        acoElitist:  document.getElementById("aco-elitist"),
        acoResetBtn: document.getElementById("aco-reset-btn"),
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
        addGraphOption(g);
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

    els.newBtn.addEventListener("click", newEmptyGraph);
    els.saveBtn.addEventListener("click", saveCurrentGraph);
    els.loadBtn.addEventListener("click", () => els.fileInput.click());
    els.fileInput.addEventListener("change", onFileSelected);

    els.viewBtn.addEventListener("click",     () => setEditorMode("view"));
    els.addNodeBtn.addEventListener("click",  () => setEditorMode("add-node"));
    els.addEdgeBtn.addEventListener("click",  () => setEditorMode("add-edge"));
    els.deleteBtn.addEventListener("click",   () => setEditorMode("delete"));

    setupACOParamSliders();
    els.algorithmSelect.addEventListener("change", updateAlgoVisibility);
    updateAlgoVisibility();

    switchGraph(graphs[0].id);
}

// ---- ACO parameter controls ----

const ACO_DEFAULTS = {
    alpha: 1.0,
    beta: 3.0,
    rho: 0.10,
    n_ants: 30,
    n_iterations: 50,
    elitist: true,
};

// [slider element key, display element id, decimals to show]
const ACO_SLIDERS = [
    ["acoAlpha",  "aco-alpha-val",  1],
    ["acoBeta",   "aco-beta-val",   1],
    ["acoRho",    "aco-rho-val",    2],
    ["acoNAnts",  "aco-n-ants-val", 0],
    ["acoNIter",  "aco-n-iter-val", 0],
];

function setupACOParamSliders() {
    for (const [elKey, valId, decimals] of ACO_SLIDERS) {
        const slider = els[elKey];
        const valEl = document.getElementById(valId);
        const update = () => {
            const v = parseFloat(slider.value);
            valEl.textContent = decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals);
        };
        slider.addEventListener("input", update);
        update();
    }
    els.acoResetBtn.addEventListener("click", resetACOParams);
}

function resetACOParams() {
    els.acoAlpha.value   = ACO_DEFAULTS.alpha;
    els.acoBeta.value    = ACO_DEFAULTS.beta;
    els.acoRho.value     = ACO_DEFAULTS.rho;
    els.acoNAnts.value   = ACO_DEFAULTS.n_ants;
    els.acoNIter.value   = ACO_DEFAULTS.n_iterations;
    els.acoElitist.checked = ACO_DEFAULTS.elitist;
    for (const [elKey] of ACO_SLIDERS) {
        els[elKey].dispatchEvent(new Event("input"));
    }
}

function getACOConfig() {
    return {
        alpha:        parseFloat(els.acoAlpha.value),
        beta:         parseFloat(els.acoBeta.value),
        rho:          parseFloat(els.acoRho.value),
        n_ants:       parseInt(els.acoNAnts.value, 10),
        n_iterations: parseInt(els.acoNIter.value, 10),
        elitist:      els.acoElitist.checked,
    };
}

function updateAlgoVisibility() {
    const algo = els.algorithmSelect.value;
    els.acoParamsSection.hidden = algo !== "aco";
}

// ---- graph selection / rendering ----

function switchGraph(graphId) {
    currentGraph = graphs.find(g => g.id === graphId);
    if (!currentGraph) return;

    anim.stop();
    editor.detach();
    renderGraph(currentGraph);
    editor.attach(getCy(), currentGraph, onGraphMutated);
    setEditorMode("view");

    refreshSourceTargetDropdowns(/*keepSelection*/ false);
    refreshMeta();
    els.resultText.textContent = "—";
    els.animStatus.textContent = "—";
    setPauseEnabled(false);
}

function onGraphMutated() {
    refreshSourceTargetDropdowns(/*keepSelection*/ true);
    refreshMeta();
}

function refreshSourceTargetDropdowns(keepSelection) {
    const prevSource = keepSelection ? els.sourceSelect.value : null;
    const prevTarget = keepSelection ? els.targetSelect.value : null;

    els.sourceSelect.innerHTML = "";
    els.targetSelect.innerHTML = "";
    for (const node of currentGraph.nodes) {
        els.sourceSelect.appendChild(new Option(node.id, node.id));
        els.targetSelect.appendChild(new Option(node.id, node.id));
    }

    const ids = currentGraph.nodes.map(n => n.id);
    const fallbackSource = currentGraph.source || ids[0] || "";
    const fallbackTarget = currentGraph.target || ids[ids.length - 1] || "";

    els.sourceSelect.value = ids.includes(prevSource) ? prevSource : fallbackSource;
    els.targetSelect.value = ids.includes(prevTarget) ? prevTarget : fallbackTarget;
}

function refreshMeta() {
    const nNodes = currentGraph.nodes.length;
    const nEdges = currentGraph.edges.length;
    const dirLabel = currentGraph.directed ? "ориентированный" : "неориентированный";
    els.graphMeta.textContent = `${nNodes} вершин · ${nEdges} рёбер · ${dirLabel}`;
}

function addGraphOption(g) {
    const opt = document.createElement("option");
    opt.value = g.id;
    opt.textContent = g.display_name || g.id;
    els.graphSelect.appendChild(opt);
}

// ---- editor controls ----

function setEditorMode(mode) {
    editor.setMode(mode);

    els.viewBtn.classList.toggle("active",     mode === "view");
    els.addNodeBtn.classList.toggle("active",  mode === "add-node");
    els.addEdgeBtn.classList.toggle("active",  mode === "add-edge");
    els.deleteBtn.classList.toggle("active",   mode === "delete");

    els.graphContainer.classList.remove(
        "mode-add-node", "mode-add-edge", "mode-delete"
    );
    if (mode !== "view") els.graphContainer.classList.add(`mode-${mode}`);

    const hints = {
        "view":     "Дважды кликни по ребру — изменить вес",
        "add-node": "Клик по пустому месту — добавить вершину",
        "add-edge": "Кликни две вершины подряд — соединить ребром",
        "delete":   "Кликни по элементу — удалить (рёбра удаляются вместе с вершиной)",
    };
    els.editHint.textContent = hints[mode];
}

// ---- file actions ----

function newEmptyGraph() {
    // Unique id like custom, custom-2, custom-3, ...
    let id = "custom";
    let n = 1;
    while (graphs.some(g => g.id === id)) {
        n += 1;
        id = `custom-${n}`;
    }
    const g = editor.makeEmptyGraph(id, `Пустой граф (${id})`);
    graphs.push(g);
    addGraphOption(g);
    els.graphSelect.value = g.id;
    switchGraph(g.id);
    setEditorMode("add-node");
}

function saveCurrentGraph() {
    if (!currentGraph) return;
    const json = editor.exportGraphJSON(currentGraph, getCy());
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentGraph.id || "graph"}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function onFileSelected() {
    const file = els.fileInput.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const g = editor.importGraphJSON(e.target.result);
            // Ensure id is unique within the dropdown
            const baseId = g.id || "loaded";
            let id = baseId;
            let n = 1;
            while (graphs.some(x => x.id === id)) {
                n += 1;
                id = `${baseId}-${n}`;
            }
            g.id = id;
            if (!g.display_name) g.display_name = `Загружено (${id})`;

            graphs.push(g);
            addGraphOption(g);
            els.graphSelect.value = g.id;
            switchGraph(g.id);
        } catch (err) {
            alert(`Не удалось загрузить файл: ${err.message}`);
            console.error(err);
        }
    };
    reader.onerror = () => alert("Не удалось прочитать файл.");
    reader.readAsText(file);

    // reset value so the same file can be picked again later
    els.fileInput.value = "";
}

// ---- algorithm runners ----

function runInstant() {
    if (!hasRunnableGraph()) return;
    setEditorMode("view");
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

    const algoConfig = algoKey === "aco" ? getACOConfig() : undefined;

    const t0 = performance.now();
    const result = impl.run(currentGraph, source, target, algoConfig);
    const elapsedMs = performance.now() - t0;

    renderResult(result, algoKey, source, target, elapsedMs, /*animated*/ false);
}

function runAnimated() {
    if (!hasRunnableGraph()) return;
    setEditorMode("view");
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

    const algoConfig = algoKey === "aco" ? getACOConfig() : undefined;

    const t0 = performance.now();
    const result = impl.traced(currentGraph, source, target, algoConfig);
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

function hasRunnableGraph() {
    if (!currentGraph || currentGraph.nodes.length === 0) {
        els.resultText.textContent = "Граф пустой — сначала добавь вершины и рёбра.";
        return false;
    }
    if (!els.sourceSelect.value || !els.targetSelect.value) {
        els.resultText.textContent = "Выбери стартовую и конечную вершины.";
        return false;
    }
    return true;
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
        case "init":            return `init (${step.node ?? step.source})`;
        case "visit":           return `visit ${step.node} (d=${formatDistance(step.distance)})`;
        case "relax":           return `relax ${step.from_node}→${step.to_node} (d=${formatDistance(step.new_distance)})`;
        case "done":            return "done";
        case "iteration_start": return `iteration ${step.iteration}`;
        case "ant_path":        return `best ant L=${formatDistance(step.length)} (${step.path.length - 1} hops)`;
        case "best_updated":    return `★ new best L=${formatDistance(step.length)} at iter ${step.iteration}`;
        case "iteration_end":   return `iter ${step.iteration} done — best=${formatDistance(step.best_length)}, avg=${formatDistance(step.avg_length)}`;
        case "generation":      return `gen ${step.generation}: best=${formatDistance(step.best_length)}, gen=${formatDistance(step.gen_best_length)}, avg=${formatDistance(step.avg_length)}`;
        default:                return step.type;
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
    let text = `Алгоритм:    ${algoKey}${modeLabel}\n`;
    if (algoKey === "aco") {
        const c = getACOConfig();
        text +=
            `Параметры:   α=${c.alpha}, β=${c.beta}, ρ=${c.rho.toFixed(2)}, ` +
            `${c.n_ants} ants × ${c.n_iterations} iter` +
            (c.elitist ? ", элитизм" : "") + "\n";
    }
    text +=
        `Длина пути:  ${formatDistance(result.distance)}\n` +
        `Число рёбер: ${hops}\n` +
        `Время:       ${elapsedMs.toFixed(3)} мс\n` +
        `\nПуть:\n  ${result.path.join(" → ")}`;
    els.resultText.textContent = text;
}

function formatDistance(d) {
    if (Number.isInteger(d)) return String(d);
    return d.toFixed(2);
}

init();
