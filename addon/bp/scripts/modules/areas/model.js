import { normalizeStoredPermissions, DEFAULT_NEW_AREA_PERMISSIONS } from "../permissions/definitions.js";
import { environmentRules } from "../permissions/environment/definitions.js";
import { parseCoordinates, formatCoordinates, normalizeDimensionId, getAreaBounds } from "./geometry.js";

export function createAreaId() {
    return `${Date.now().toString(36)}_${Math.floor(Math.random() * 999999999).toString(36)}`;
}

function normalizeArea(area) {
    if (!area || typeof area !== "object") return null;

    const pos1 = parseCoordinates(formatCoordinates(area.pos1 ?? {}), null);
    const pos2 = parseCoordinates(formatCoordinates(area.pos2 ?? {}), null);

    if (!pos1 || !pos2) return null;

    // Leave the original record shape intact unless a protection is on.
    let environment;
    if (area.environment) {
        for (const { key } of environmentRules) {
            if (area.environment[key] === true) (environment ??= {})[key] = true;
        }
    }

    return {
        id: typeof area.id === "string" && area.id.length > 0 ? area.id : createAreaId(),

        name: typeof area.name === "string" && area.name.length > 0 ? area.name : "Protected Area",

        dimensionId: normalizeDimensionId(area.dimensionId),

        pos1,
        pos2,

        enabled: area.enabled !== false,
        highlightEnabled: area.highlightEnabled === true,
        showChatWarning: area.showChatWarning === true,

        excludePlayersEnabled: area.excludePlayersEnabled === true,
        excludedPlayerSelector:
            typeof area.excludedPlayerSelector === "string" && area.excludedPlayerSelector.trim().length > 0
                ? area.excludedPlayerSelector.trim()
                : "@a[tag=!admin]",

        customRejectionMessage:
            typeof area.customRejectionMessage === "string" && area.customRejectionMessage.trim().length > 0
                ? area.customRejectionMessage.trim()
                : "§4you are not allowed to enter this area",

        permissions: normalizeStoredPermissions(area.permissions, DEFAULT_NEW_AREA_PERMISSIONS),
        ...(environment ? { environment } : {}),

        createdBy: typeof area.createdBy === "string" ? area.createdBy : "Unknown",

        createdAt: typeof area.createdAt === "number" ? area.createdAt : Date.now(),
    };
}

export function addRuntimeAreaData(area) {
    const normalized = normalizeArea(area);

    if (!normalized) return null;

    return Object.assign(normalized, { bounds: getAreaBounds(normalized) });
}

export function removeRuntimeAreaData(area) {
    const { ...savedArea } = area;

    return savedArea;
}
