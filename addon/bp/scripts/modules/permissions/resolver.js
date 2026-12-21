import { normalizeDimensionId } from "../areas/geometry.js";
import { areasAt } from "../areas/spatialIndex.js";
import { loadProtectedAreas, anyPlayerExclusions, protectedAreasByDimensionCache } from "../areas/storage.js";
import { loadGeneralSettings } from "../settings/general.js";
import { loadPlayerPermissionSettings, globalRestrictions, activeGlobalPermissions } from "../settings/permissions.js";
import { isAdmin } from "./bypass.js";
import { ALLOW_ALL_PERMISSIONS } from "./definitions.js";

export function hasPlayerExclusions() {
    loadProtectedAreas();

    return anyPlayerExclusions;
}

export function getProtectedAreaExclusionAtLocation(player, dimension, location) {
    if (!player || !dimension || !location || !hasPlayerExclusions()) return undefined;

    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    if (!index.hasExclusions) return undefined;

    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);
    const candidates = areasAt(index, x, z);
    let checkedBypass = false;

    for (const { area, matches } of candidates) {
        if (!matches) continue;

        const bounds = area.bounds;
        if (!(x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY && z >= bounds.minZ && z <= bounds.maxZ))
            continue;

        if (!checkedBypass) {
            if (loadGeneralSettings().adminsBypassProtectedAreas && isAdmin(player)) return undefined;
            checkedBypass = true;
        }
        if (!matches(player)) continue;

        return {
            areaId: area.id,
            areaName: area.name,
            bounds,
            showChatWarning: area.showChatWarning === true,
            selector: area.excludedPlayerSelector,
            customRejectionMessage: area.customRejectionMessage ?? "§4you are not allowed to enter this area",
        };
    }

    return undefined;
}

export function hasProtectedAreas() {
    if (loadProtectedAreas().length > 0) return true;
    loadPlayerPermissionSettings();

    return globalRestrictions;
}

// A conservative bounds check. If any of the seven positions could deny
// fire, the interaction still takes all original block snapshots.
export function mayRestrictNearbyFire(dimension, location) {
    if (!loadPlayerPermissionSettings().allowFire || !dimension || !location) return true;
    loadProtectedAreas();
    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    if (!index.restrictsFire) return false;

    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);

    for (const { area } of areasAt(index, x, z)) {
        if (area.permissions.allowFire) continue;

        const b = area.bounds;
        if (x + 1 < b.minX || x - 1 > b.maxX || y + 1 < b.minY || y - 1 > b.maxY || z + 1 < b.minZ || z - 1 > b.maxZ) continue;

        return true;
    }

    return false;
}

export function getProtectedAreaPermissionsAtLocation(player, dimension, location) {
    const globalPermissions = loadPlayerPermissionSettings();

    if (!player || !dimension || !location) {
        return {
            ...globalPermissions,
            showChatWarning: false,
        };
    }

    loadProtectedAreas();
    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    const permissions = { ...activeGlobalPermissions, showChatWarning: false };
    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);

    // If global rules allow everything, bypass only matters after an
    // exact hit. Check the live tag at most once for this query.
    const bypass = loadGeneralSettings().adminsBypassProtectedAreas;
    if (globalRestrictions && bypass && isAdmin(player)) return { ...ALLOW_ALL_PERMISSIONS, showChatWarning: false };

    let checkBypass = !globalRestrictions && bypass;

    for (const { area, denied } of areasAt(index, x, z)) {
        const bounds = area.bounds;
        if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY || z < bounds.minZ || z > bounds.maxZ) continue;
        if (checkBypass) {
            if (isAdmin(player)) return permissions;
            checkBypass = false;
        }
        if (area.showChatWarning) permissions.showChatWarning = true;
        // A global or overlapping denial always wins.
        for (const key of denied) permissions[key] = false;
    }

    return permissions;
}

export function getAreaPermissionsForBlock(player, block) {
    return getProtectedAreaPermissionsAtLocation(player, block?.dimension, block?.location);
}

export function getAreaPermissionsForEntity(player, entity) {
    return getProtectedAreaPermissionsAtLocation(player, entity?.dimension, entity?.location);
}

export function getAreaPermissionsForPlayer(player) {
    return getProtectedAreaPermissionsAtLocation(player, player?.dimension, player?.location);
}
