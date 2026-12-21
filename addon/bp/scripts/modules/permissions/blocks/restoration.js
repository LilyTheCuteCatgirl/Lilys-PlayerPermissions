import { SignSide, system, BlockPermutation } from "@minecraft/server";
import { cloneBlockLocation } from "../../areas/geometry.js";
import { warnDeniedAction } from "../warnings.js";

function cloneItemStack(itemStack) {
    if (!itemStack) return undefined;

    try {
        return itemStack.clone();
    } catch {
        return itemStack;
    }
}

function getBlockInventorySnapshot(block) {
    try {
        const inventoryComponent = block.getComponent("minecraft:inventory");
        const container = inventoryComponent?.container;

        if (!container) return undefined;

        const items = [];

        for (let slot = 0; slot < container.size; slot++) {
            items[slot] = cloneItemStack(container.getItem(slot));
        }

        return {
            size: container.size,
            items,
        };
    } catch {
        return undefined;
    }
}

function restoreBlockInventorySnapshot(block, inventorySnapshot) {
    if (!inventorySnapshot) return;

    try {
        const inventoryComponent = block.getComponent("minecraft:inventory");
        const container = inventoryComponent?.container;

        if (!container) return;

        const size = Math.min(container.size, inventorySnapshot.size);

        for (let slot = 0; slot < size; slot++) {
            container.setItem(slot, inventorySnapshot.items[slot]);
        }
    } catch {}
}

function getSignTextSafely(signComponent, side) {
    try {
        return signComponent.getText(side);
    } catch {
        return undefined;
    }
}

function getSignRawTextSafely(signComponent, side) {
    try {
        return signComponent.getRawText(side);
    } catch {
        return undefined;
    }
}

function getSignDyeColorSafely(signComponent, side) {
    try {
        return signComponent.getTextDyeColor(side);
    } catch {
        return undefined;
    }
}

function getBlockSignSnapshot(block) {
    try {
        const signComponent = block.getComponent("minecraft:sign");

        if (!signComponent) return undefined;

        return {
            frontText: getSignTextSafely(signComponent, SignSide.Front),
            backText: getSignTextSafely(signComponent, SignSide.Back),

            frontRawText: getSignRawTextSafely(signComponent, SignSide.Front),
            backRawText: getSignRawTextSafely(signComponent, SignSide.Back),

            frontDyeColor: getSignDyeColorSafely(signComponent, SignSide.Front),
            backDyeColor: getSignDyeColorSafely(signComponent, SignSide.Back),

            isWaxed: signComponent.isWaxed === true,
        };
    } catch {
        return undefined;
    }
}

function restoreSignSide(signComponent, side, text, rawText, dyeColor) {
    try {
        if (typeof text === "string") {
            signComponent.setText(text, side);
        } else if (rawText) {
            signComponent.setText(rawText, side);
        }
    } catch {}

    try {
        if (dyeColor !== undefined) {
            signComponent.setTextDyeColor(dyeColor, side);
        }
    } catch {}
}

function restoreBlockSignSnapshot(block, signSnapshot) {
    if (!signSnapshot) return;

    try {
        const signComponent = block.getComponent("minecraft:sign");

        if (!signComponent) return;

        restoreSignSide(signComponent, SignSide.Front, signSnapshot.frontText, signSnapshot.frontRawText, signSnapshot.frontDyeColor);

        restoreSignSide(signComponent, SignSide.Back, signSnapshot.backText, signSnapshot.backRawText, signSnapshot.backDyeColor);

        try {
            signComponent.setWaxed(signSnapshot.isWaxed === true);
        } catch {}
    } catch {}
}

export function getProtectedBlockSnapshot(block) {
    if (!block) return undefined;

    try {
        return {
            dimension: block.dimension,
            location: {
                x: block.location.x,
                y: block.location.y,
                z: block.location.z,
            },
            typeId: block.typeId,
            permutation: block.permutation,
            inventory: getBlockInventorySnapshot(block),
            sign: getBlockSignSnapshot(block),
        };
    } catch {
        return undefined;
    }
}

export function restoreProtectedBlockSnapshot(snapshot) {
    if (!snapshot) return;

    // Wait a tick so Minecraft finishes cancelling/restoring the block first.
    system.runTimeout(() => {
        try {
            const block = snapshot.dimension.getBlock(snapshot.location);

            if (!block) return;

            // Restore block states/facing/etc first.
            try {
                if (snapshot.permutation) {
                    block.setPermutation(snapshot.permutation);
                }
            } catch {}

            // Then restore block-entity data.
            restoreBlockInventorySnapshot(block, snapshot.inventory);
            restoreBlockSignSnapshot(block, snapshot.sign);
        } catch {}
    }, 1);
}

export function getBlockSafely(dimension, location) {
    try {
        return dimension.getBlock(location);
    } catch {
        return undefined;
    }
}

export function setBlockToAir(block) {
    try {
        block.setPermutation(BlockPermutation.resolve("minecraft:air"));
    } catch {}
}

export function restoreBlockPermutation(blockSnapshot) {
    if (!blockSnapshot) return;

    try {
        const block = getBlockSafely(blockSnapshot.dimension, blockSnapshot.location);
        if (!block) return;

        block.setPermutation(blockSnapshot.permutation);
    } catch {}
}

export function getSmallBlockSnapshot(block) {
    try {
        return {
            dimension: block.dimension,
            location: cloneBlockLocation(block.location),
            typeId: block.typeId,
            permutation: block.permutation,
        };
    } catch {
        return undefined;
    }
}

function getPlayerSpawnPointSnapshot(player) {
    try {
        const spawnPoint = player.getSpawnPoint();

        if (!spawnPoint) return undefined;

        return {
            dimension: spawnPoint.dimension,
            x: spawnPoint.x,
            y: spawnPoint.y,
            z: spawnPoint.z,
        };
    } catch {
        return undefined;
    }
}

function restorePlayerSpawnPoint(player, spawnPointSnapshot) {
    for (const delay of [1, 2, 5]) {
        system.runTimeout(() => {
            try {
                if (spawnPointSnapshot) {
                    player.setSpawnPoint(spawnPointSnapshot);
                } else {
                    player.setSpawnPoint(undefined);
                }
            } catch {}
        }, delay);
    }
}

export function cancelBedProtectedAction(event, player, permissions) {
    const oldSpawnPoint = getPlayerSpawnPointSnapshot(player);

    event.cancel = true;
    warnDeniedAction(player, permissions);

    restorePlayerSpawnPoint(player, oldSpawnPoint);
}
