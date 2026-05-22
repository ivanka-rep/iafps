// Animation player — replays an algorithm step-trace on the cytoscape graph.
//
// Trace shape: array of step objects produced by the algorithm (see dijkstra.js).
// The player owns a single in-flight animation; calling `play` again cancels
// the previous run.

const STEP_INTERVAL_MS = 450; // base interval per step (at speed = 1×)

const state = {
    cy: null,
    trace: [],
    idx: 0,
    timerId: null,
    speed: 1,
    paused: false,
    onStep: null,
    onDone: null,
};

/**
 * Start (or restart) animated playback of a trace.
 * @param {object} cy            — cytoscape instance
 * @param {object[]} trace       — array of step objects
 * @param {object} [opts]
 * @param {number} [opts.speed]  — playback speed multiplier (1× by default)
 * @param {(step, idx, total) => void} [opts.onStep]
 * @param {() => void} [opts.onDone]
 */
export function play(cy, trace, opts = {}) {
    stop();
    state.cy = cy;
    state.trace = trace;
    state.idx = 0;
    state.speed = clampSpeed(opts.speed ?? 1);
    state.paused = false;
    state.onStep = opts.onStep ?? null;
    state.onDone = opts.onDone ?? null;

    resetClasses(cy);
    schedule();
}

/** Pause playback. No-op if not currently playing. */
export function pause() {
    if (!state.timerId) return;
    clearTimeout(state.timerId);
    state.timerId = null;
    state.paused = true;
}

/** Resume playback after a pause. */
export function resume() {
    if (!state.paused) return;
    state.paused = false;
    schedule();
}

/** Stop playback and forget the current trace. Does NOT clear visited classes. */
export function stop() {
    if (state.timerId) {
        clearTimeout(state.timerId);
        state.timerId = null;
    }
    state.paused = false;
    state.trace = [];
    state.idx = 0;
}

/** Clear all animation-related classes from the current graph. */
export function clear() {
    if (state.cy) resetClasses(state.cy);
}

/** Change playback speed mid-animation. */
export function setSpeed(speed) {
    state.speed = clampSpeed(speed);
}

export function isPlaying() {
    return state.timerId !== null;
}

export function isPaused() {
    return state.paused;
}

// ---- internals ----

function schedule() {
    const interval = STEP_INTERVAL_MS / state.speed;
    state.timerId = setTimeout(tick, interval);
}

function tick() {
    state.timerId = null;
    if (state.idx >= state.trace.length) {
        if (state.onDone) state.onDone();
        return;
    }
    const step = state.trace[state.idx];
    applyStep(state.cy, step);
    if (state.onStep) state.onStep(step, state.idx, state.trace.length);
    state.idx += 1;

    if (state.idx < state.trace.length && !state.paused) {
        schedule();
    } else if (state.idx >= state.trace.length) {
        if (state.onDone) state.onDone();
    }
}

function applyStep(cy, step) {
    switch (step.type) {
        // ---- common ----
        case "init":
            if (step.node) cy.getElementById(step.node).addClass("source-anim");
            if (step.source) cy.getElementById(step.source).addClass("source-anim");
            if (step.target) cy.getElementById(step.target).addClass("target-anim");
            break;

        case "done":
            cy.nodes(".current").removeClass("current").addClass("visited");
            cy.elements().removeClass(
                "ant-trail pop-edge gen-best swarm-particle swarm-best"
            );
            // Reset inline edge styles set by pheromone visualization so the
            // final .path overlay can apply cleanly.
            cy.edges().forEach((e) => e.removeStyle());
            break;

        // ---- Dijkstra ----
        case "visit":
            cy.nodes(".current").removeClass("current").addClass("visited");
            cy.getElementById(step.node).addClass("current");
            break;

        case "relax": {
            const eA = cy.getElementById(`${step.from_node}-${step.to_node}`);
            const eB = cy.getElementById(`${step.to_node}-${step.from_node}`);
            const edges = eA.length ? eA : eB;
            edges.addClass("relaxed");
            setTimeout(() => edges.removeClass("relaxed"), 250 / state.speed);
            break;
        }

        // ---- ACO ----
        case "iteration_start":
            // No visual; the status label tracks iteration count.
            break;

        case "ant_path": {
            // Flash the iteration-best ant trail briefly.
            cy.elements(".ant-trail").removeClass("ant-trail");
            const edges = [];
            for (let i = 0; i < step.path.length - 1; i++) {
                const u = step.path[i];
                const v = step.path[i + 1];
                const eA = cy.getElementById(`${u}-${v}`);
                const eB = cy.getElementById(`${v}-${u}`);
                const e = eA.length ? eA : eB;
                if (e.length) edges.push(e);
            }
            edges.forEach((e) => e.addClass("ant-trail"));
            setTimeout(() => {
                edges.forEach((e) => e.removeClass("ant-trail"));
            }, 350 / state.speed);
            break;
        }

        case "best_updated":
            // No bespoke visual yet — could pulse the new best path later.
            break;

        case "iteration_end": {
            // Update edge widths and colors to reflect pheromone concentration.
            // The visualization is normalized by the iteration's maximum.
            const taus = step.pheromones.map((p) => p.tau);
            const maxTau = Math.max(...taus, 1e-9);
            for (const p of step.pheromones) {
                const norm = Math.min(1, p.tau / maxTau);
                const eA = cy.getElementById(`${p.from_node}-${p.to_node}`);
                const eB = cy.getElementById(`${p.to_node}-${p.from_node}`);
                const edge = eA.length ? eA : eB;
                if (edge.length === 0) continue;
                edge.style({
                    "width": 1 + norm * 6,
                    "line-color": pheromoneColor(norm),
                });
            }
            break;
        }

        // ---- GA & PSO (population-based) ----
        case "generation":
        case "swarm_iteration": {
            // Pick the right class pair so PSO and GA are visually distinct.
            const isSwarm = step.type === "swarm_iteration";
            const sampleClass = isSwarm ? "swarm-particle" : "pop-edge";
            const bestClass   = isSwarm ? "swarm-best"     : "gen-best";

            // Clear previous iteration's overlay (both palettes — safe)
            cy.elements().removeClass("pop-edge gen-best swarm-particle swarm-best");
            cy.edges().forEach((e) => e.removeStyle());

            // Translucent overlay for every sampled individual / particle
            if (step.sample_paths) {
                for (const sample of step.sample_paths) {
                    for (let i = 0; i < sample.path.length - 1; i++) {
                        const u = sample.path[i];
                        const v = sample.path[i + 1];
                        const eA = cy.getElementById(`${u}-${v}`);
                        const eB = cy.getElementById(`${v}-${u}`);
                        const e = eA.length ? eA : eB;
                        if (e.length) e.addClass(sampleClass);
                    }
                }
            }
            // Brighter trace for the iteration's best individual / particle
            const bestPath = step.gen_best_path || step.iter_best_path;
            if (bestPath) {
                for (let i = 0; i < bestPath.length - 1; i++) {
                    const u = bestPath[i];
                    const v = bestPath[i + 1];
                    const eA = cy.getElementById(`${u}-${v}`);
                    const eB = cy.getElementById(`${v}-${u}`);
                    const e = eA.length ? eA : eB;
                    if (e.length) e.addClass(bestClass);
                }
            }
            break;
        }

        default:
            // unknown step type — ignore silently so future algorithms can extend
            break;
    }
}

function pheromoneColor(t) {
    // Map normalized pheromone level [0,1] to a purple→orange gradient.
    const r = Math.round(155 + (245 - 155) * t);
    const g = Math.round( 89 + (176 -  89) * t);
    const b = Math.round(182 + ( 65 - 182) * t);
    return `rgb(${r}, ${g}, ${b})`;
}

function resetClasses(cy) {
    cy.elements().removeClass(
        "visited current relaxed source-anim target-anim " +
        "ant-trail pop-edge gen-best swarm-particle swarm-best"
    );
    cy.edges().forEach((e) => e.removeStyle());
}

function clampSpeed(s) {
    const x = Number(s);
    if (!Number.isFinite(x) || x <= 0) return 1;
    return Math.min(8, Math.max(0.1, x));
}
