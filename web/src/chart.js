// Lightweight multi-series line chart drawn on a <canvas>. No external libs.
//
// API:
//   init(canvasEl)                                       — bind to a canvas
//   setSeries(name, color, data, { dashed })             — add/replace a line
//   setBandSeries(name, color, {min, avg, max})          — add/replace a band
//   clearSeries(name)                                    — remove one series
//   clear()                                              — remove everything
//
// Conventions:
//   - A line series with length 1 is rendered as a horizontal reference line
//     spanning the full x-axis (used for Dijkstra's exact optimum).
//   - A band series renders a translucent fill between `min` and `max` arrays
//     plus a solid line at `avg`. Used by multi-run statistics to show the
//     min/avg/max corridor of N independent runs of a metaheuristic.

let canvas = null;
let ctx = null;
const series = new Map();
// Series shape:
//   line: { type: "line", color, data: number[], dashed: boolean }
//   band: { type: "band", color, data: { min: number[], avg: number[], max: number[] } }

export function init(canvasEl) {
    canvas = canvasEl;
    ctx = canvas.getContext("2d");
    window.addEventListener("resize", redraw);
    // Redraw when the canvas itself changes size (sidebar collapse/expand,
    // container reflow, etc.) — window resize alone isn't enough.
    if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => redraw());
        ro.observe(canvas);
    }
    redraw();
}

export function setSeries(name, color, data, opts = {}) {
    series.set(name, {
        type: "line",
        color,
        data: Array.from(data),
        dashed: !!opts.dashed,
    });
    redraw();
}

export function setBandSeries(name, color, bandData) {
    if (!bandData || !bandData.min || !bandData.avg || !bandData.max) {
        throw new Error("setBandSeries: bandData must have min/avg/max arrays");
    }
    series.set(name, {
        type: "band",
        color,
        data: {
            min: Array.from(bandData.min),
            avg: Array.from(bandData.avg),
            max: Array.from(bandData.max),
        },
    });
    redraw();
}

export function clearSeries(name) {
    series.delete(name);
    redraw();
}

export function clear() {
    series.clear();
    redraw();
}

// ---- drawing ----

function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
    return { w: rect.width, h: rect.height };
}

function redraw() {
    if (!ctx) return;
    const { w, h } = resizeCanvas();

    // Background
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);

    if (series.size === 0) {
        drawPlaceholder(w, h);
        return;
    }

    // Compute data extents (across both line and band series)
    let maxX = 1;
    let minY = Infinity;
    let maxY = -Infinity;
    const updateY = (y) => {
        if (Number.isFinite(y)) {
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    };
    for (const s of series.values()) {
        if (s.type === "band") {
            const len = s.data.avg.length;
            if (len - 1 > maxX) maxX = len - 1;
            for (const y of s.data.min) updateY(y);
            for (const y of s.data.max) updateY(y);
            for (const y of s.data.avg) updateY(y);
        } else {
            if (s.data.length - 1 > maxX) maxX = s.data.length - 1;
            for (const y of s.data) updateY(y);
        }
    }
    if (!Number.isFinite(minY)) {
        drawPlaceholder(w, h);
        return;
    }
    if (minY === maxY) {
        minY -= 1;
        maxY += 1;
    }

    // Margins (room for axis labels)
    const pad = { l: 38, r: 8, t: 8, b: 20 };
    const plotW = Math.max(1, w - pad.l - pad.r);
    const plotH = Math.max(1, h - pad.t - pad.b);

    const xCoord = (x) => pad.l + (x / Math.max(1, maxX)) * plotW;
    const yCoord = (y) =>
        pad.t + plotH - ((y - minY) / Math.max(1e-9, maxY - minY)) * plotH;

    // Grid + axis labels
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillStyle = "#7a8694";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";

    const ySteps = 4;
    for (let i = 0; i <= ySteps; i++) {
        const t = i / ySteps;
        const yVal = minY + (maxY - minY) * t;
        const yPos = pad.t + plotH - t * plotH;
        ctx.strokeStyle = "#eef1f4";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad.l, yPos);
        ctx.lineTo(pad.l + plotW, yPos);
        ctx.stroke();
        ctx.fillText(formatTick(yVal), pad.l - 4, yPos);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const xSteps = 4;
    for (let i = 0; i <= xSteps; i++) {
        const t = i / xSteps;
        const xVal = Math.round(maxX * t);
        const xPos = pad.l + t * plotW;
        ctx.fillText(String(xVal), xPos, pad.t + plotH + 4);
    }

    // Axes
    ctx.strokeStyle = "#c4cad1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + plotH);
    ctx.lineTo(pad.l + plotW, pad.t + plotH);
    ctx.stroke();

    // Draw bands first (filled areas) so the line series sit on top.
    for (const s of series.values()) {
        if (s.type !== "band") continue;
        const { min, max, avg } = s.data;
        const n = avg.length;
        if (n === 0) continue;

        // Fill polygon: min[0..n] going forward, max[n..0] going back.
        ctx.fillStyle = hexToRgba(s.color, 0.18);
        ctx.beginPath();
        ctx.moveTo(xCoord(0), yCoord(max[0]));
        for (let i = 1; i < n; i++) ctx.lineTo(xCoord(i), yCoord(max[i]));
        for (let i = n - 1; i >= 0; i--) ctx.lineTo(xCoord(i), yCoord(min[i]));
        ctx.closePath();
        ctx.fill();

        // Solid avg line on top of the fill
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const x = xCoord(i);
            const y = yCoord(avg[i]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
    }

    // Line series — multi-point lines first, single-point (Dijkstra ref line) last.
    const lineNames = [];
    for (const name of series.keys()) {
        const s = series.get(name);
        if (s.type === "line" && s.data.length > 1) lineNames.push(name);
    }
    for (const name of series.keys()) {
        const s = series.get(name);
        if (s.type === "line" && s.data.length === 1) lineNames.push(name);
    }

    for (const name of lineNames) {
        const s = series.get(name);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2;
        ctx.setLineDash(s.dashed ? [4, 4] : []);
        ctx.beginPath();
        if (s.data.length === 1) {
            // Horizontal reference line across the full x-axis (Dijkstra)
            const y = yCoord(s.data[0]);
            ctx.moveTo(pad.l, y);
            ctx.lineTo(pad.l + plotW, y);
        } else {
            for (let i = 0; i < s.data.length; i++) {
                const x = xCoord(i);
                const y = yCoord(s.data[i]);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
        }
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Legend
    let lx = pad.l + 6;
    let ly = pad.t + 4;
    ctx.font = "10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (const [name, s] of series.entries()) {
        if (s.type === "band") {
            // Filled rectangle (band) with a darker line on top
            ctx.fillStyle = hexToRgba(s.color, 0.3);
            ctx.fillRect(lx, ly + 2, 14, 6);
            ctx.fillStyle = s.color;
            ctx.fillRect(lx, ly + 4, 14, 2);
        } else {
            ctx.fillStyle = s.color;
            ctx.fillRect(lx, ly + 3, 14, 3);
        }
        ctx.fillStyle = "#3b4654";
        ctx.fillText(name, lx + 18, ly);
        ly += 12;
    }
}

function drawPlaceholder(w, h) {
    ctx.fillStyle = "#a4adb7";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Запусти алгоритм — кривая появится здесь", w / 2, h / 2);
}

function formatTick(v) {
    if (Math.abs(v) >= 1000) return v.toFixed(0);
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 10) return v.toFixed(1);
    return v.toFixed(2);
}

function hexToRgba(hex, alpha) {
    const m = hex.replace("#", "").match(/.{2}/g);
    if (!m || m.length !== 3) return hex;
    const [r, g, b] = m.map((s) => parseInt(s, 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
