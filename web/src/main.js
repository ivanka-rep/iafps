// Entry point — loads graphs, wires UI controls, dispatches algorithm runs.

import { loadGraphs } from "./graph-loader.js";
import { renderGraph, highlightPath, clearHighlight, getCy } from "./graph-view.js";
import { shortestPath, shortestPathTraced } from "./algorithms/dijkstra.js";
import { shortestPathACO, shortestPathACOTraced } from "./algorithms/aco.js";
import { shortestPathGA, shortestPathGATraced } from "./algorithms/ga.js";
import { shortestPathPSO, shortestPathPSOTraced } from "./algorithms/pso.js";
import * as anim from "./animation.js";
import * as editor from "./graph-editor.js";
import * as chart from "./chart.js";

// Colors for the convergence chart — match each algorithm's main visual hue
// (Dijkstra=red dashed for the optimum line, others saturated solid).
const CHART_COLORS = {
    dijkstra: "#e74c3c",
    aco:      "#e67e22",
    ga:       "#16a085",
    pso:      "#2980b9",
};
const CHART_LABELS = {
    dijkstra: "Dijkstra (оптимум)",
    aco:      "ACO",
    ga:       "GA",
    pso:      "PSO",
};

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
    pso: {
        run:    shortestPathPSO,
        traced: shortestPathPSOTraced,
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

        // GA param controls
        gaParamsSection: document.getElementById("ga-params"),
        gaPop:        document.getElementById("ga-pop"),
        gaGens:       document.getElementById("ga-gens"),
        gaCrossover:  document.getElementById("ga-crossover"),
        gaMutation:   document.getElementById("ga-mutation"),
        gaTournament: document.getElementById("ga-tournament"),
        gaElite:      document.getElementById("ga-elite"),
        gaResetBtn:   document.getElementById("ga-reset-btn"),

        // PSO param controls
        psoParamsSection: document.getElementById("pso-params"),
        psoNParticles: document.getElementById("pso-n-particles"),
        psoNIter:      document.getElementById("pso-n-iter"),
        psoW:          document.getElementById("pso-w"),
        psoC1:         document.getElementById("pso-c1"),
        psoC2:         document.getElementById("pso-c2"),
        psoHeuristic:  document.getElementById("pso-heuristic"),
        psoResetBtn:   document.getElementById("pso-reset-btn"),

        // Chart
        chartCanvas:   document.getElementById("convergence-chart"),
        chartClearBtn: document.getElementById("chart-clear-btn"),

        // Right (analytics) sidebar
        rightSidebar:       document.getElementById("right-sidebar"),
        rightSidebarToggle: document.getElementById("right-sidebar-toggle"),

        // Multi-run controls
        nRunsSlider:  document.getElementById("n-runs"),
        nRunsVal:     document.getElementById("n-runs-val"),
        runAllBtn:    document.getElementById("run-all-btn"),
        runAllStatus: document.getElementById("run-all-status"),
    };

    chart.init(els.chartCanvas);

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

    bindParamSliders(ACO_SLIDERS, els.acoResetBtn, resetACOParams);
    bindParamSliders(GA_SLIDERS,  els.gaResetBtn,  resetGAParams);
    bindParamSliders(PSO_SLIDERS, els.psoResetBtn, resetPSOParams);
    els.algorithmSelect.addEventListener("change", updateAlgoVisibility);
    updateAlgoVisibility();

    els.chartClearBtn.addEventListener("click", () => chart.clear());
    els.rightSidebarToggle.addEventListener("click", toggleRightSidebar);

    els.nRunsSlider.addEventListener("input", () => {
        els.nRunsVal.textContent = els.nRunsSlider.value;
    });
    els.runAllBtn.addEventListener("click", runAllAlgorithms);

    switchGraph(graphs[0].id);
}

// ---- shared helpers for algorithm parameter panels ----

/**
 * Hook up a list of range sliders to their value-display spans, and bind a
 * reset button that restores defaults via the supplied callback.
 *
 * @param {Array<[string, string, number]>} sliders  — [elKey, valSpanId, decimals]
 * @param {HTMLButtonElement} resetBtn               — reset button
 * @param {() => void} resetFn                       — restores defaults + re-runs displays
 */
function bindParamSliders(sliders, resetBtn, resetFn) {
    for (const [elKey, valId, decimals] of sliders) {
        const slider = els[elKey];
        const valEl = document.getElementById(valId);
        const update = () => {
            const v = parseFloat(slider.value);
            valEl.textContent = decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals);
        };
        slider.addEventListener("input", update);
        update();
    }
    resetBtn.addEventListener("click", resetFn);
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

// ---- GA parameter controls ----

const GA_DEFAULTS = {
    population_size: 50,
    n_generations: 80,
    crossover_rate: 0.85,
    mutation_rate: 0.25,
    tournament_size: 3,
    elite_count: 2,
};

const GA_SLIDERS = [
    ["gaPop",        "ga-pop-val",        0],
    ["gaGens",       "ga-gens-val",       0],
    ["gaCrossover",  "ga-crossover-val",  2],
    ["gaMutation",   "ga-mutation-val",   2],
    ["gaTournament", "ga-tournament-val", 0],
    ["gaElite",      "ga-elite-val",      0],
];

function resetGAParams() {
    els.gaPop.value        = GA_DEFAULTS.population_size;
    els.gaGens.value       = GA_DEFAULTS.n_generations;
    els.gaCrossover.value  = GA_DEFAULTS.crossover_rate;
    els.gaMutation.value   = GA_DEFAULTS.mutation_rate;
    els.gaTournament.value = GA_DEFAULTS.tournament_size;
    els.gaElite.value      = GA_DEFAULTS.elite_count;
    for (const [elKey] of GA_SLIDERS) {
        els[elKey].dispatchEvent(new Event("input"));
    }
}

function getGAConfig() {
    return {
        population_size: parseInt(els.gaPop.value, 10),
        n_generations:   parseInt(els.gaGens.value, 10),
        crossover_rate:  parseFloat(els.gaCrossover.value),
        mutation_rate:   parseFloat(els.gaMutation.value),
        tournament_size: parseInt(els.gaTournament.value, 10),
        elite_count:     parseInt(els.gaElite.value, 10),
    };
}

// ---- PSO parameter controls ----

const PSO_DEFAULTS = {
    n_particles: 30,
    n_iterations: 50,
    w: 0.5,
    c1: 1.5,
    c2: 1.5,
    heuristic_weight: 1.0,
};

const PSO_SLIDERS = [
    ["psoNParticles", "pso-n-particles-val", 0],
    ["psoNIter",      "pso-n-iter-val",      0],
    ["psoW",          "pso-w-val",           2],
    ["psoC1",         "pso-c1-val",          2],
    ["psoC2",         "pso-c2-val",          2],
    ["psoHeuristic",  "pso-heuristic-val",   2],
];

function resetPSOParams() {
    els.psoNParticles.value = PSO_DEFAULTS.n_particles;
    els.psoNIter.value      = PSO_DEFAULTS.n_iterations;
    els.psoW.value          = PSO_DEFAULTS.w;
    els.psoC1.value         = PSO_DEFAULTS.c1;
    els.psoC2.value         = PSO_DEFAULTS.c2;
    els.psoHeuristic.value  = PSO_DEFAULTS.heuristic_weight;
    for (const [elKey] of PSO_SLIDERS) {
        els[elKey].dispatchEvent(new Event("input"));
    }
}

function getPSOConfig() {
    return {
        n_particles:      parseInt(els.psoNParticles.value, 10),
        n_iterations:     parseInt(els.psoNIter.value, 10),
        w:                parseFloat(els.psoW.value),
        c1:               parseFloat(els.psoC1.value),
        c2:               parseFloat(els.psoC2.value),
        heuristic_weight: parseFloat(els.psoHeuristic.value),
    };
}

// ---- convergence chart ----

/** Push the algorithm's best-length history to the chart as a labelled series. */
function pushToChart(algoKey, result) {
    if (!result || !result.history || result.history.length === 0) return;
    const label = CHART_LABELS[algoKey] || algoKey;
    const color = CHART_COLORS[algoKey] || "#666";
    chart.setSeries(label, color, result.history, { dashed: algoKey === "dijkstra" });
}

// ---- multi-run / run-all ----

const METAHEURISTICS = ["aco", "ga", "pso"];

/** Yield to the event loop so the UI can repaint between heavy runs. */
function yieldUI() {
    return new Promise((r) => setTimeout(r, 0));
}

async function runAllAlgorithms() {
    if (!hasRunnableGraph()) return;

    setEditorMode("view");
    anim.stop();
    clearHighlight();

    const source = els.sourceSelect.value;
    const target = els.targetSelect.value;
    const N = parseInt(els.nRunsSlider.value, 10);

    els.runAllBtn.disabled = true;
    els.runAllStatus.textContent = `Подготовка...`;
    await yieldUI();

    // Drop earlier metaheuristic series so they don't linger when N changes.
    for (const algoKey of METAHEURISTICS) {
        chart.clearSeries(CHART_LABELS[algoKey]);
    }

    const summaries = {};

    // Dijkstra baseline (exact, single run)
    els.runAllStatus.textContent = `Dijkstra...`;
    await yieldUI();
    const t0 = performance.now();
    const dijkstraResult = ALGORITHMS.dijkstra.run(currentGraph, source, target);
    const dijkstraMs = performance.now() - t0;
    pushToChart("dijkstra", dijkstraResult);
    summaries.dijkstra = {
        distance: dijkstraResult.distance,
        path: dijkstraResult.path,
        elapsedMs: dijkstraMs,
    };

    // Each metaheuristic: run N times, push line (N=1) or band (N>1).
    let i = 0;
    for (const algoKey of METAHEURISTICS) {
        i += 1;
        els.runAllStatus.textContent = `${algoKey.toUpperCase()} (${i}/3, N=${N})...`;
        await yieldUI();

        const config = configFor(algoKey);
        const histories = [];
        const distances = [];

        const tStart = performance.now();
        for (let k = 0; k < N; k++) {
            const r = ALGORITHMS[algoKey].run(currentGraph, source, target, config);
            if (r.path !== null && r.history && r.history.length > 0) {
                histories.push(r.history);
                distances.push(r.distance);
            }
        }
        const elapsedMs = performance.now() - tStart;

        if (histories.length === 0) {
            summaries[algoKey] = { failed: true, elapsedMs };
            continue;
        }

        if (N === 1 || histories.length === 1) {
            chart.setSeries(
                CHART_LABELS[algoKey],
                CHART_COLORS[algoKey],
                histories[0]
            );
        } else {
            const stats = aggregateHistories(histories);
            chart.setBandSeries(
                `${CHART_LABELS[algoKey]} (N=${histories.length})`,
                CHART_COLORS[algoKey],
                stats
            );
            // Drop the plain line label so we don't double-up the legend.
            chart.clearSeries(CHART_LABELS[algoKey]);
        }

        summaries[algoKey] = {
            distances,
            minDist: Math.min(...distances),
            avgDist: distances.reduce((a, b) => a + b, 0) / distances.length,
            maxDist: Math.max(...distances),
            successful: histories.length,
            attempted: N,
            elapsedMs,
        };
    }

    els.runAllStatus.textContent = `Готово (${N} прогон${pluralize(N)} × 3 алгоритма)`;
    els.runAllBtn.disabled = false;
    renderMultiRunSummary(summaries, source, target, N);
}

function pluralize(n) {
    if (n % 10 === 1 && n % 100 !== 11) return "";
    if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return "а";
    return "ов";
}

/** Combine N histories into per-step min/avg/max arrays. */
function aggregateHistories(histories) {
    if (histories.length === 0) return { min: [], avg: [], max: [] };
    // All runs of the same config produce the same-length history, but be
    // defensive in case a stuck run terminated early.
    const len = Math.max(...histories.map((h) => h.length));
    const min = new Array(len).fill(Infinity);
    const max = new Array(len).fill(-Infinity);
    const sum = new Array(len).fill(0);
    const cnt = new Array(len).fill(0);

    for (const h of histories) {
        const last = h[h.length - 1];
        for (let i = 0; i < len; i++) {
            // Pad shorter histories with their final value so the band doesn't
            // dive to zero on early termination.
            const v = i < h.length ? h[i] : last;
            if (Number.isFinite(v)) {
                if (v < min[i]) min[i] = v;
                if (v > max[i]) max[i] = v;
                sum[i] += v;
                cnt[i] += 1;
            }
        }
    }
    const avg = sum.map((s, i) => (cnt[i] > 0 ? s / cnt[i] : 0));
    return { min, avg, max };
}

function renderMultiRunSummary(summaries, source, target, N) {
    const optimum = summaries.dijkstra?.distance;
    const lines = [];
    lines.push(`Run-all от ${source} до ${target}, N=${N}`);
    if (optimum !== undefined && Number.isFinite(optimum)) {
        lines.push(
            `Dijkstra: ${formatDistance(optimum)} (${summaries.dijkstra.elapsedMs.toFixed(1)} мс)`
        );
    }
    lines.push("");

    for (const algoKey of METAHEURISTICS) {
        const s = summaries[algoKey];
        if (!s || s.failed) {
            lines.push(`${algoKey.toUpperCase().padEnd(4)} FAIL`);
            continue;
        }
        const gap =
            optimum > 0 ? ((s.avgDist - optimum) / optimum) * 100 : 0;
        const gapStr = `${gap >= 0 ? "+" : ""}${gap.toFixed(2)}%`;
        if (N === 1 || s.successful === 1) {
            lines.push(
                `${algoKey.toUpperCase().padEnd(4)} ` +
                `dist=${formatDistance(s.avgDist)} ` +
                `gap=${gapStr} ` +
                `(${s.elapsedMs.toFixed(0)} мс)`
            );
        } else {
            const spread = s.maxDist - s.minDist;
            lines.push(
                `${algoKey.toUpperCase().padEnd(4)} ` +
                `min=${formatDistance(s.minDist)} ` +
                `avg=${formatDistance(s.avgDist)} ` +
                `max=${formatDistance(s.maxDist)} ` +
                `(spread ${formatDistance(spread)}, gap ${gapStr}, ` +
                `${s.elapsedMs.toFixed(0)} мс)`
            );
        }
    }
    els.resultText.textContent = lines.join("\n");
}

// ---- right sidebar toggle ----

function toggleRightSidebar() {
    const collapsed = els.rightSidebar.classList.toggle("collapsed");
    els.rightSidebarToggle.textContent = collapsed ? "←" : "→";
    els.rightSidebarToggle.title = collapsed ? "Развернуть панель" : "Свернуть панель";

    // The graph container grows or shrinks as the sidebar slides — wait for
    // the CSS transition to finish, then ask cytoscape to recompute its
    // viewport so nothing gets clipped.
    setTimeout(() => {
        const cy = getCy();
        if (cy) cy.resize();
    }, 280);
}

// ---- algorithm-section visibility ----

function updateAlgoVisibility() {
    const algo = els.algorithmSelect.value;
    els.acoParamsSection.hidden = algo !== "aco";
    els.gaParamsSection.hidden  = algo !== "ga";
    els.psoParamsSection.hidden = algo !== "pso";
}

/** Resolve the parameter object to pass to an algorithm runner for the given key. */
function configFor(algoKey) {
    if (algoKey === "aco") return getACOConfig();
    if (algoKey === "ga")  return getGAConfig();
    if (algoKey === "pso") return getPSOConfig();
    return undefined;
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
    els.runAllStatus.textContent = "—";
    setPauseEnabled(false);
    // Lengths from one graph aren't comparable to another's — drop curves.
    chart.clear();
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

    const algoConfig = configFor(algoKey);

    const t0 = performance.now();
    const result = impl.run(currentGraph, source, target, algoConfig);
    const elapsedMs = performance.now() - t0;

    pushToChart(algoKey, result);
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

    const algoConfig = configFor(algoKey);

    const t0 = performance.now();
    const result = impl.traced(currentGraph, source, target, algoConfig);
    const elapsedMs = performance.now() - t0;

    pushToChart(algoKey, result);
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
        case "swarm_iteration": return `iter ${step.iteration}: best=${formatDistance(step.best_length)}, iter=${formatDistance(step.iter_best_length)}, avg=${formatDistance(step.avg_length)}`;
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
    } else if (algoKey === "ga") {
        const c = getGAConfig();
        text +=
            `Параметры:   pop=${c.population_size}, gens=${c.n_generations}, ` +
            `crossover=${c.crossover_rate.toFixed(2)}, mutation=${c.mutation_rate.toFixed(2)}, ` +
            `tournament=${c.tournament_size}, elite=${c.elite_count}\n`;
    } else if (algoKey === "pso") {
        const c = getPSOConfig();
        text +=
            `Параметры:   ${c.n_particles} частиц × ${c.n_iterations} iter, ` +
            `w=${c.w.toFixed(2)}, c1=${c.c1.toFixed(2)}, c2=${c.c2.toFixed(2)}, ` +
            `η×${c.heuristic_weight.toFixed(2)}\n`;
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
