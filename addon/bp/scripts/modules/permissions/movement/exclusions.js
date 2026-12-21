import { system, world } from "@minecraft/server";
import { getPlayerKey } from "../../utils/player.js";
import { getProtectedAreaExclusionAtLocation, hasProtectedAreas, hasPlayerExclusions } from "../resolver.js";
import { warnDeniedAction } from "../warnings.js";

let playerExclusionProtectionStarted = false;
let openAreaEditors = 0;
const lastAllowedPlayerLocations = new Map();

// An admin can switch on the first exclusion from either area form.
// Track return points during that window, including concurrent edits.
export function trackAreaEdit(response) {
    openAreaEditors++;

    return response.finally(() => {
        openAreaEditors--;
    });
}

function rememberAllowedLocation(key, dimension, location) {
    if (!location) return;

    const last = lastAllowedPlayerLocations.get(key);
    if (last) {
        last.dimension = dimension;
        last.location.x = location.x;
        last.location.y = location.y;
        last.location.z = location.z;

        return;
    }
    // Store one precise return point per player name, never a Player object.
    lastAllowedPlayerLocations.set(key, {
        dimension,
        location: { x: location.x, y: location.y, z: location.z },
    });
}

function isSameDimension(a, b) {
    try {
        return a?.id === b?.id;
    } catch {
        return false;
    }
}

function getNearestLocationOutsideBounds(location, bounds) {
    const x = location.x;
    const y = location.y;
    const z = location.z;

    // Strict comparisons preserve the old stable tie order: -X, +X, -Z, +Z.
    let nearest = Math.abs(x - bounds.minX);
    let targetX = bounds.minX - 0.35;
    let targetZ = z;
    const right = Math.abs(x - (bounds.maxX + 1));
    if (right < nearest) {
        nearest = right;
        targetX = bounds.maxX + 1.35;
    }

    const back = Math.abs(z - bounds.minZ);
    if (back < nearest) {
        nearest = back;
        targetX = x;
        targetZ = bounds.minZ - 0.35;
    }
    if (Math.abs(z - (bounds.maxZ + 1)) < nearest) {
        targetX = x;
        targetZ = bounds.maxZ + 1.35;
    }

    return { x: targetX, y, z: targetZ };
}

function getSafeTeleportLocationForExcludedPlayer(player, exclusion, key, dimension, location) {
    const lastAllowed = lastAllowedPlayerLocations.get(key);

    if (
        lastAllowed &&
        isSameDimension(lastAllowed.dimension, dimension) &&
        !getProtectedAreaExclusionAtLocation(player, lastAllowed.dimension, lastAllowed.location)
    ) {
        return lastAllowed;
    }

    return {
        dimension,
        location: getNearestLocationOutsideBounds(location, exclusion.bounds),
    };
}

function pushPlayerOutOfExcludedArea(player, exclusion, key, dimension, location) {
    warnDeniedAction(
        player,
        {
            showChatWarning: true,
        },
        exclusion.customRejectionMessage ?? "§4you are not allowed to enter this area",
    );

    const safeTarget = getSafeTeleportLocationForExcludedPlayer(player, exclusion, key, dimension, location);

    try {
        // Never hand the mutable cached vector to a teleport.
        player.teleport(
            { ...safeTarget.location },
            {
                dimension: safeTarget.dimension,
            },
        );
    } catch {}
}

export function registerPlayerExclusionProtection() {
    if (playerExclusionProtectionStarted) return;

    playerExclusionProtectionStarted = true;

    // Keep a return point for reconnects even when the regular scan sleeps.
    world.beforeEvents.playerLeave?.subscribe(({ player }) => {
        try {
            if (hasPlayerExclusions() || !hasProtectedAreas()) return;
            rememberAllowedLocation(getPlayerKey(player), player.dimension, player.location);
        } catch {
            // A player may already be invalid during disconnect.
        }
    });

    system.runInterval(() => {
        let checkExclusions = true;
        try {
            checkExclusions = hasPlayerExclusions();
            if (!checkExclusions && (!openAreaEditors || !hasProtectedAreas())) return;
        } catch {
            // As before, try each live exclusion check if loading failed.
        }

        for (const player of world.getPlayers()) {
            const key = getPlayerKey(player);
            const dimension = player.dimension;
            const location = player.location;
            const exclusion = checkExclusions && getProtectedAreaExclusionAtLocation(player, dimension, location);
            if (exclusion) pushPlayerOutOfExcludedArea(player, exclusion, key, dimension, location);
            else rememberAllowedLocation(key, dimension, location);
        }
    }, 1);
}
