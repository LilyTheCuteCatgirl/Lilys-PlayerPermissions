import { world, system } from "@minecraft/server";
import {
    AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE,
    AREA_HIGHLIGHT_PARTICLE,
    AREA_HIGHLIGHT_INTERVAL_TICKS,
    AREA_HIGHLIGHT_BATCH_TICKS,
    AREA_HIGHLIGHT_BATCH_LIMIT,
} from "../../config.js";
import { loadGeneralSettings } from "../settings/general.js";
import { loadProtectedAreas, highlightedAreas } from "./storage.js";

let protectedAreaHighlightLoopStarted = false;

// Keep the exact outer corners, including the far face of the last block.
// Interior points are spaced about two blocks apart on ordinary edges.
function outline(bounds, add) {
    const xs = [bounds.minX, bounds.maxX + 1];
    const ys = [bounds.minY, bounds.maxY + 1];
    const zs = [bounds.minZ, bounds.maxZ + 1];

    for (const x of xs) for (const y of ys) for (const z of zs) add(x, y, z);

    function interior([start, end], draw) {
        const segments = Math.min(AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE, Math.ceil((end - start) / 2));

        for (let i = 1; i < segments; i++) draw(start + (end - start) * (i / segments));
    }

    for (const x of xs) for (const y of ys) interior(zs, (z) => add(x, y, z));
    for (const x of xs) for (const z of zs) interior(ys, (y) => add(x, y, z));
    for (const y of ys) for (const z of zs) interior(xs, (x) => add(x, y, z));
}

function buildOutlinePlan(areas) {
    const points = [];
    const seen = new Set();

    for (const { bounds, dimensionId } of areas) {
        outline(bounds, (x, y, z) => {
            const key = dimensionId + ":" + x + "," + y + "," + z;
            if (seen.has(key)) return;
            seen.add(key);
            const chunk = dimensionId + ":" + Math.floor(x / 16) + "," + Math.floor(z / 16);
            points.push({ dimensionId, chunk, location: { x, y, z } });
        });
    }

    // Interleave points from all outlines. Extra areas lengthen the refresh
    // cycle instead of queuing an unbounded burst or starving the last area.
    const batches = Math.max(
        Math.ceil(AREA_HIGHLIGHT_INTERVAL_TICKS / AREA_HIGHLIGHT_BATCH_TICKS),
        Math.ceil(points.length / AREA_HIGHLIGHT_BATCH_LIMIT),
    );

    return { areas, points, batches, phase: 0 };
}

function drawBatch(plan) {
    const dimensions = new Map();
    const loaded = new Map();

    for (let i = plan.phase; i < plan.points.length; i += plan.batches) {
        const { dimensionId, chunk, location } = plan.points[i];
        try {
            if (!dimensions.has(dimensionId)) dimensions.set(dimensionId, world.getDimension(dimensionId));

            const dimension = dimensions.get(dimensionId);
            // Never retain load status between batches or force a chunk load.
            if (!loaded.has(chunk)) loaded.set(chunk, dimension.isChunkLoaded?.(location) !== false);
            if (!loaded.get(chunk)) continue;
            dimension.spawnParticle(AREA_HIGHLIGHT_PARTICLE, location);
        } catch {
            // A chunk can unload while drawing. Retry only on the next pass.
        }
    }
    plan.phase = (plan.phase + 1) % plan.batches;
}

export function registerProtectedAreaHighlights() {
    if (protectedAreaHighlightLoopStarted) return;
    protectedAreaHighlightLoopStarted = true;
    let plan;

    system.runInterval(() => {
        if (!loadGeneralSettings().showAreaHighlights) {
            plan = undefined;

            return;
        }
        loadProtectedAreas();
        // Storage replaces the list only on load or after a successful save.
        if (plan?.areas !== highlightedAreas) plan = buildOutlinePlan(highlightedAreas);
        if (plan.points.length) drawBatch(plan);
    }, AREA_HIGHLIGHT_BATCH_TICKS);
}
