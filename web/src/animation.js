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
        case "init":
            // mark the source so the user can spot the starting point
            cy.getElementById(step.node).addClass("source-anim");
            break;

        case "visit":
            // current node becomes "visited"; previous current loses focus
            cy.nodes(".current").removeClass("current").addClass("visited");
            cy.getElementById(step.node).addClass("current");
            break;

        case "relax": {
            // flash the edge briefly to indicate distance update
            const eA = cy.getElementById(`${step.from_node}-${step.to_node}`);
            const eB = cy.getElementById(`${step.to_node}-${step.from_node}`);
            const edges = eA.length ? eA : eB;
            edges.addClass("relaxed");
            // also gently fade older relaxations
            setTimeout(() => edges.removeClass("relaxed"), 250 / state.speed);
            break;
        }

        case "done":
            cy.nodes(".current").removeClass("current").addClass("visited");
            break;

        default:
            // unknown step type — ignore silently so future algorithms can extend
            break;
    }
}

function resetClasses(cy) {
    cy.elements().removeClass("visited current relaxed source-anim");
}

function clampSpeed(s) {
    const x = Number(s);
    if (!Number.isFinite(x) || x <= 0) return 1;
    return Math.min(8, Math.max(0.1, x));
}
