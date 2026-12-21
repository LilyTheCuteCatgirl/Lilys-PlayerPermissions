import { world, system } from "@minecraft/server";
import { AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE, AREA_HIGHLIGHT_PARTICLE, AREA_HIGHLIGHT_INTERVAL_TICKS } from "../../config.js";
import { loadGeneralSettings } from "../settings/general.js";
import { normalizeDimensionId, getAreaBounds } from "./geometry.js";
import { loadProtectedAreas, highlightedAreas } from "./storage.js";

let protectedAreaHighlightLoopStarted = false;

function getDimensionByShortId(dimensionId) {
    try {
        return world.getDimension(normalizeDimensionId(dimensionId));
    } catch {
        return undefined;
    }
}

function getHighlightStep(bounds) {
    const sizeX = Math.max(1, bounds.maxX - bounds.minX + 1);
    const sizeY = Math.max(1, bounds.maxY - bounds.minY + 1);
    const sizeZ = Math.max(1, bounds.maxZ - bounds.minZ + 1);

    const longestEdge = Math.max(sizeX, sizeY, sizeZ);

    return Math.max(1, Math.ceil(longestEdge / AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE));
}

function spawnAreaHighlightParticle(dimension, x, y, z) {
    const location = {
        x,
        y,
        z,
    };

    try {
        dimension.spawnParticle(AREA_HIGHLIGHT_PARTICLE, location);

        return;
    } catch {}

    try {
        dimension.runCommand(`particle ${AREA_HIGHLIGHT_PARTICLE} ${location.x} ${location.y} ${location.z}`);
    } catch {}
}

function drawParticleLine(dimension, from, to, step) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;

    const distance = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));

    const points = Math.max(1, Math.ceil(distance / step));

    for (let i = 0; i <= points; i++) {
        const t = i / points;

        spawnAreaHighlightParticle(dimension, from.x + dx * t, from.y + dy * t, from.z + dz * t);
    }
}

function drawHighlightedArea(area) {
    if (!area.enabled || !area.highlightEnabled) return;

    const dimension = getDimensionByShortId(area.dimensionId);
    if (!dimension) return;

    const bounds = area.bounds ?? getAreaBounds(area);
    const step = getHighlightStep(bounds);

    // WorldEdit-style outer cuboid corners.
    // max + 1 means the outline goes around the outside edge of the selected blocks.
    const minX = bounds.minX;
    const minY = bounds.minY;
    const minZ = bounds.minZ;

    const maxX = bounds.maxX + 1;
    const maxY = bounds.maxY + 1;
    const maxZ = bounds.maxZ + 1;

    const corners = {
        aaa: { x: minX, y: minY, z: minZ },
        baa: { x: maxX, y: minY, z: minZ },
        aba: { x: minX, y: maxY, z: minZ },
        bba: { x: maxX, y: maxY, z: minZ },

        aab: { x: minX, y: minY, z: maxZ },
        bab: { x: maxX, y: minY, z: maxZ },
        abb: { x: minX, y: maxY, z: maxZ },
        bbb: { x: maxX, y: maxY, z: maxZ },
    };

    // Bottom square.
    drawParticleLine(dimension, corners.aaa, corners.baa, step);
    drawParticleLine(dimension, corners.baa, corners.bab, step);
    drawParticleLine(dimension, corners.bab, corners.aab, step);
    drawParticleLine(dimension, corners.aab, corners.aaa, step);

    // Top square.
    drawParticleLine(dimension, corners.aba, corners.bba, step);
    drawParticleLine(dimension, corners.bba, corners.bbb, step);
    drawParticleLine(dimension, corners.bbb, corners.abb, step);
    drawParticleLine(dimension, corners.abb, corners.aba, step);

    // Vertical edges.
    drawParticleLine(dimension, corners.aaa, corners.aba, step);
    drawParticleLine(dimension, corners.baa, corners.bba, step);
    drawParticleLine(dimension, corners.aab, corners.abb, step);
    drawParticleLine(dimension, corners.bab, corners.bbb, step);
}

export function registerProtectedAreaHighlights() {
    if (protectedAreaHighlightLoopStarted) return;

    protectedAreaHighlightLoopStarted = true;

    system.runInterval(() => {
        const settings = loadGeneralSettings();

        if (!settings.showAreaHighlights) return;

        loadProtectedAreas();
        for (const area of highlightedAreas) drawHighlightedArea(area);
    }, AREA_HIGHLIGHT_INTERVAL_TICKS);
}
