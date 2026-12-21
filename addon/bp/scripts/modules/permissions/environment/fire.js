import { system } from "@minecraft/server";
import { cloneBlockLocation, getAdjacentBlockLocation } from "../../areas/geometry.js";
import { safeGetBlockTypeId } from "../blocks/identification.js";
import { getBlockSafely, getSmallBlockSnapshot, restoreBlockPermutation, setBlockToAir } from "../blocks/restoration.js";
import { mayRestrictNearbyFire, getProtectedAreaPermissionsAtLocation } from "../resolver.js";
import { warnDeniedAction } from "../warnings.js";

export function isFireBlock(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId === "minecraft:fire" || typeId === "minecraft:soul_fire" || typeId.includes("candle") || typeId.includes("campfire"))
    );
}

function getNeighborLocations(location) {
    const base = cloneBlockLocation(location);

    return [
        base,
        { x: base.x, y: base.y + 1, z: base.z },
        { x: base.x, y: base.y - 1, z: base.z },
        { x: base.x + 1, y: base.y, z: base.z },
        { x: base.x - 1, y: base.y, z: base.z },
        { x: base.x, y: base.y, z: base.z + 1 },
        { x: base.x, y: base.y, z: base.z - 1 },
    ];
}

export function getNearbyFireSnapshots(block) {
    const { dimension, location } = block;
    if (!mayRestrictNearbyFire(dimension, location)) return [];

    const snapshots = [];

    // The clicked face is always the center or one of the six neighbors.
    for (const position of getNeighborLocations(location)) {
        const nearbyBlock = getBlockSafely(dimension, position);
        const typeId = safeGetBlockTypeId(nearbyBlock);

        if (!nearbyBlock || !isFireBlock(typeId)) continue;

        const snapshot = getSmallBlockSnapshot(nearbyBlock);

        if (snapshot) {
            snapshots.push(snapshot);
        }
    }

    return snapshots;
}

function restoreFireSnapshots(fireSnapshots) {
    if (!Array.isArray(fireSnapshots) || fireSnapshots.length === 0) return;

    for (const delay of [1, 2, 3, 4, 5, 8]) {
        system.runTimeout(() => {
            for (const snapshot of fireSnapshots) {
                restoreBlockPermutation(snapshot);
            }
        }, delay);
    }
}

export function getBlockedFirePermissions(player, fireSnapshots) {
    for (const snapshot of fireSnapshots) {
        const permissions = getProtectedAreaPermissionsAtLocation(player, snapshot.dimension, snapshot.location);
        if (!permissions.allowFire) return permissions;
    }

    return undefined;
}

function removeFireAtLocation(dimension, location) {
    const block = getBlockSafely(dimension, location);
    const typeId = safeGetBlockTypeId(block);

    if (!block || !isFireBlock(typeId)) return;

    setBlockToAir(block);
}

function cleanupBlockedFireAction(clickedSnapshot, blockFace) {
    if (!clickedSnapshot) return;

    const adjacentLocation = getAdjacentBlockLocation(clickedSnapshot.location, blockFace);

    // Run more than once because fire placement/extinguishing can apply after the before-event.
    for (const delay of [1, 2, 3]) {
        system.runTimeout(() => {
            // Restore candles/campfires/fire if their lit/extinguished state changed.
            restoreBlockPermutation(clickedSnapshot);

            // Remove fire that got placed beside the clicked block.
            removeFireAtLocation(clickedSnapshot.dimension, adjacentLocation);
        }, delay);
    }
}

export function cancelFireProtectedAction(event, player, permissions, block, blockFace, fireSnapshots) {
    const clickedSnapshot = getSmallBlockSnapshot(block);

    event.cancel = true;
    warnDeniedAction(player, permissions);
    cleanupBlockedFireAction(clickedSnapshot, blockFace);
    restoreFireSnapshots(fireSnapshots);

    if (clickedSnapshot && isFireBlock(clickedSnapshot.typeId)) {
        restoreFireSnapshots([clickedSnapshot]);
    }
}
