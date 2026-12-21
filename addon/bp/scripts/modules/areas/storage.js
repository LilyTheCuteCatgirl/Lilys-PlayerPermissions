import { world } from "@minecraft/server";
import { createEnvironmentEvents } from "../permissions/environment/events.js";
import { safeJsonParse } from "../storage/json.js";
import { addRuntimeAreaData, removeRuntimeAreaData } from "./model.js";
import { createAreaIndex, indexArea, areasAt } from "./spatialIndex.js";

const PROTECTED_AREAS_PROPERTY = "lilyperm:simpleProtectedAreas";

let protectedAreasCache;
export let protectedAreasByDimensionCache;
export let highlightedAreas;
export let anyPlayerExclusions;
export let anyPickupRestrictions;

function rebuildProtectedAreaIndex() {
    protectedAreasByDimensionCache = {
        overworld: createAreaIndex(),
        nether: createAreaIndex(),
        the_end: createAreaIndex(),
    };
    highlightedAreas = [];
    anyPlayerExclusions = false;
    anyPickupRestrictions = false;

    for (const area of protectedAreasCache) {
        if (!area.enabled) continue;
        if (area.excludePlayersEnabled) anyPlayerExclusions = true;
        if (!area.permissions.allowItemPickup) anyPickupRestrictions = true;
        if (area.highlightEnabled) highlightedAreas.push(area);
        indexArea(protectedAreasByDimensionCache[area.dimensionId], area);
    }
}

export function loadProtectedAreas() {
    if (protectedAreasCache) return protectedAreasCache;

    const raw = safeJsonParse(world.getDynamicProperty(PROTECTED_AREAS_PROPERTY), []);

    protectedAreasCache = Array.isArray(raw) ? raw.map(addRuntimeAreaData).filter(Boolean) : [];

    rebuildProtectedAreaIndex();

    return protectedAreasCache;
}

const syncEnvironment = createEnvironmentEvents(
    (dimension) => protectedAreasByDimensionCache[dimension.id.replace(/^minecraft:/, "")],
    areasAt,
);

function refreshEnvironment() {
    loadProtectedAreas();
    const { overworld, nether, the_end } = protectedAreasByDimensionCache;
    syncEnvironment(overworld.environment | nether.environment | the_end.environment);
}

world.afterEvents.worldLoad?.subscribe(refreshEnvironment);

export function saveProtectedAreas(areas) {
    // Bedrock can reject an oversized property. Publish only a successful write.
    const next = areas.map(addRuntimeAreaData).filter(Boolean);
    world.setDynamicProperty(PROTECTED_AREAS_PROPERTY, JSON.stringify(next.map(removeRuntimeAreaData)));
    protectedAreasCache = next;
    rebuildProtectedAreaIndex();
    refreshEnvironment();
}
