import { world } from "@minecraft/server";
import {
    normalizeStoredPermissions,
    ALLOW_ALL_PERMISSIONS,
    normalizePermissions,
    PERMISSION_DEFINITIONS,
} from "../permissions/definitions.js";
import { safeJsonParse } from "../storage/json.js";

const PLAYER_PERMISSION_SETTINGS_PROPERTY = "lilyperm:playerPermissionSettings";

export let activeGlobalPermissions;
export let globalRestrictions;

let playerPermissionSettingsCache = undefined;

function cachePlayerPermissions(permissions) {
    playerPermissionSettingsCache = normalizeStoredPermissions(permissions, ALLOW_ALL_PERMISSIONS);
    // Keep legacy fields in storage only. The live permission object is never
    // handed to an event handler directly.
    activeGlobalPermissions = normalizePermissions(playerPermissionSettingsCache);
    globalRestrictions = PERMISSION_DEFINITIONS.some(({ key }) => !activeGlobalPermissions[key]);
}

export function loadPlayerPermissionSettings() {
    if (playerPermissionSettingsCache) return playerPermissionSettingsCache;

    const raw = safeJsonParse(world.getDynamicProperty(PLAYER_PERMISSION_SETTINGS_PROPERTY), null);

    cachePlayerPermissions(raw?.permissions ?? raw);

    return playerPermissionSettingsCache;
}

export function savePlayerPermissionSettings(permissions) {
    cachePlayerPermissions(permissions);

    world.setDynamicProperty(
        PLAYER_PERMISSION_SETTINGS_PROPERTY,
        JSON.stringify({
            permissions: playerPermissionSettingsCache,
        }),
    );
}
