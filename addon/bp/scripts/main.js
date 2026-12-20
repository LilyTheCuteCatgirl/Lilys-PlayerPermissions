import { world, system, BlockPermutation, SignSide } from "@minecraft/server";
import { registerCheaterList } from "./AUTOMOD_LIST.js";
import {
    openProtectedAreaSettingsMenu,
    isProtectedAreaSettingsItem,
    getProtectedAreaPermissionsAtLocation,
    getProtectedAreaExclusionAtLocation,
    getWorldBorderSettings,
    registerProtectedAreaHighlights,
    hasProtectedAreas,
} from "./ui.js";

let worldBorderProtectionStarted = false;

const WORLD_BORDER_CHECK_INTERVAL_TICKS = 5;
const WORLD_BORDER_SAFE_MARGIN = 0.35;
const worldBorderMessageCooldownPlayers = new Set();
const WORLD_BORDER_MESSAGE_COOLDOWN_TICKS = 40;

let playerExclusionProtectionStarted = false;
const lastAllowedPlayerLocations = new Map();

registerProtectedAreaHighlights();
registerPlayerExclusionProtection();
registerCheaterList();
registerWorldBorderProtection();

const placeableItemCache = new Map();

const VANILLA_CONTAINER_BLOCK_IDS = new Set([
    "minecraft:chest",
    "minecraft:trapped_chest",
    "minecraft:ender_chest",
    "minecraft:barrel",

    "minecraft:shulker_box",
    "minecraft:undyed_shulker_box",
    "minecraft:white_shulker_box",
    "minecraft:orange_shulker_box",
    "minecraft:magenta_shulker_box",
    "minecraft:light_blue_shulker_box",
    "minecraft:yellow_shulker_box",
    "minecraft:lime_shulker_box",
    "minecraft:pink_shulker_box",
    "minecraft:gray_shulker_box",
    "minecraft:light_gray_shulker_box",
    "minecraft:cyan_shulker_box",
    "minecraft:purple_shulker_box",
    "minecraft:blue_shulker_box",
    "minecraft:brown_shulker_box",
    "minecraft:green_shulker_box",
    "minecraft:red_shulker_box",
    "minecraft:black_shulker_box",

    "minecraft:furnace",
    "minecraft:blast_furnace",
    "minecraft:smoker",
    "minecraft:brewing_stand",
    "minecraft:dispenser",
    "minecraft:dropper",
    "minecraft:hopper",

    "minecraft:crafter",
    "minecraft:decorated_pot",
    "minecraft:chiseled_bookshelf",
    "minecraft:lectern",
    "minecraft:beacon",
    "minecraft:jukebox",
]);

function warnWorldBorder(player) {
    const key = getPlayerKey(player);

    if (worldBorderMessageCooldownPlayers.has(key)) return;

    worldBorderMessageCooldownPlayers.add(key);

    system.runTimeout(() => {
        worldBorderMessageCooldownPlayers.delete(key);
    }, WORLD_BORDER_MESSAGE_COOLDOWN_TICKS);

    try {
        player.sendMessage("§4You cannot cross the world border.");
    } catch {}

    try {
        player.playSound("note.bass", { volume: 0.5 });
    } catch {}
}

function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function isPlayerOutsideWorldBorder(player, borderSettings) {
    try {
        const radius = borderSettings.radius;
        const location = player.location;

        return location.x < -radius || location.x > radius || location.z < -radius || location.z > radius;
    } catch {
        return false;
    }
}

function getClosestWorldBorderSafeLocation(player, borderSettings) {
    const radius = borderSettings.radius;
    const location = player.location;
    const min = -radius + WORLD_BORDER_SAFE_MARGIN;
    const max = radius - WORLD_BORDER_SAFE_MARGIN;

    return {
        x: clampNumber(location.x, min, max),
        y: location.y,
        z: clampNumber(location.z, min, max),
    };
}

function pushPlayerInsideWorldBorder(player, borderSettings) {
    warnWorldBorder(player);

    const safeLocation = getClosestWorldBorderSafeLocation(player, borderSettings);

    try {
        player.teleport(safeLocation, {
            dimension: player.dimension,
            rotation: player.getRotation(),
        });
    } catch {
        try {
            player.teleport(safeLocation, {
                dimension: player.dimension,
            });
        } catch {}
    }
}

function registerWorldBorderProtection() {
    if (worldBorderProtectionStarted) return;

    worldBorderProtectionStarted = true;

    system.runInterval(() => {
        const borderSettings = getWorldBorderSettings();

        if (!borderSettings.enabled) return;

        for (const player of world.getPlayers()) {
            if (!isPlayerOutsideWorldBorder(player, borderSettings)) continue;

            pushPlayerInsideWorldBorder(player, borderSettings);
        }
    }, WORLD_BORDER_CHECK_INTERVAL_TICKS);
}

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

function getProtectedBlockSnapshot(block) {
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

function restoreProtectedBlockSnapshot(snapshot) {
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

const CHAT_WARNING_COOLDOWN_TICKS = 40; // 4 ticks = 0.2 seconds
const chatWarningPlayersOnCooldown = new Set();

function getPlayerKey(player) {
    try {
        return String(player.name ?? "unknown").toLowerCase();
    } catch {
        return "unknown";
    }
}

function warnDeniedAction(player, permissions, customMessage) {
    if (!permissions?.showChatWarning) return;

    const key = getPlayerKey(player);
    const canSendChatMessage = !chatWarningPlayersOnCooldown.has(key);

    if (canSendChatMessage) {
        chatWarningPlayersOnCooldown.add(key);

        system.runTimeout(() => {
            chatWarningPlayersOnCooldown.delete(key);
        }, CHAT_WARNING_COOLDOWN_TICKS);
    }

    system.run(() => {
        try {
            player.playSound("note.bass", { volume: 0.5 });
        } catch {}

        if (!canSendChatMessage) return;

        try {
            player.sendMessage(String(customMessage ?? "§4you are not allowed to do that in this area"));
        } catch {}
    });
}

function clonePlayerLocationSnapshot(dimension, location) {
    try {
        return {
            dimension,
            location: { x: location.x, y: location.y, z: location.z },
        };
    } catch {
        return undefined;
    }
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

    const exits = [
        {
            distance: Math.abs(x - bounds.minX),
            location: { x: bounds.minX - 0.35, y, z },
        },
        {
            distance: Math.abs(x - (bounds.maxX + 1)),
            location: { x: bounds.maxX + 1.35, y, z },
        },
        {
            distance: Math.abs(z - bounds.minZ),
            location: { x, y, z: bounds.minZ - 0.35 },
        },
        {
            distance: Math.abs(z - (bounds.maxZ + 1)),
            location: { x, y, z: bounds.maxZ + 1.35 },
        },
    ];

    exits.sort((a, b) => a.distance - b.distance);

    return exits[0].location;
}

function getSafeTeleportLocationForExcludedPlayer(player, exclusion) {
    const key = getPlayerKey(player);
    const lastAllowed = lastAllowedPlayerLocations.get(key);

    if (
        lastAllowed &&
        isSameDimension(lastAllowed.dimension, player.dimension) &&
        !getProtectedAreaExclusionAtLocation(player, lastAllowed.dimension, lastAllowed.location)
    ) {
        return lastAllowed;
    }

    return {
        dimension: player.dimension,
        location: getNearestLocationOutsideBounds(player.location, exclusion.bounds),
    };
}

function pushPlayerOutOfExcludedArea(player, exclusion) {
    warnDeniedAction(
        player,
        {
            showChatWarning: true,
        },
        exclusion.customRejectionMessage ?? "§4you are not allowed to enter this area",
    );

    const safeTarget = getSafeTeleportLocationForExcludedPlayer(player, exclusion);

    try {
        player.teleport(safeTarget.location, {
            dimension: safeTarget.dimension,
        });
    } catch {}
}

function registerPlayerExclusionProtection() {
    if (playerExclusionProtectionStarted) return;

    playerExclusionProtectionStarted = true;

    system.runInterval(() => {
        try {
            if (!hasProtectedAreas()) return;
        } catch {}

        for (const player of world.getPlayers()) {
            const key = getPlayerKey(player);

            // Snapshot exactly the position checked this tick, before any teleport.
            const dimension = player.dimension;
            const location = player.location;
            const exclusion = getProtectedAreaExclusionAtLocation(player, dimension, location);

            if (!exclusion) {
                const snapshot = clonePlayerLocationSnapshot(dimension, location);

                if (snapshot) {
                    lastAllowedPlayerLocations.set(key, snapshot);
                }

                continue;
            }

            pushPlayerOutOfExcludedArea(player, exclusion);
        }
    }, 1);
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

function getNearbyFireSnapshots(block, blockFace) {
    if (!block) return [];

    const snapshots = [];
    const seen = new Set();

    const locations = [...getNeighborLocations(block.location), getAdjacentBlockLocation(block.location, blockFace)];

    for (const location of locations) {
        const key = `${location.x} ${location.y} ${location.z}`;

        if (seen.has(key)) continue;
        seen.add(key);

        const nearbyBlock = getBlockSafely(block.dimension, location);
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

function getBlockedFirePermissionsNearBlock(player, block, blockFace) {
    if (!block) return undefined;

    const fireSnapshots = getNearbyFireSnapshots(block, blockFace);

    for (const snapshot of fireSnapshots) {
        const permissions = getProtectedAreaPermissionsAtLocation(player, snapshot.dimension, snapshot.location);

        if (!permissions.allowFire) {
            return {
                permissions,
                fireSnapshots,
            };
        }
    }

    return undefined;
}

function cancelProtectedAction(event, player, permissions) {
    event.cancel = true;
    warnDeniedAction(player, permissions);
}

function isSignItem(typeId) {
    return typeof typeId === "string" && (typeId.endsWith("_sign") || typeId.endsWith("_hanging_sign"));
}

function isBucketItem(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:bucket" || typeId.endsWith("_bucket"));
}

function isLiquidBlock(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId === "minecraft:water" ||
            typeId === "minecraft:flowing_water" ||
            typeId === "minecraft:lava" ||
            typeId === "minecraft:flowing_lava" ||
            typeId === "minecraft:powder_snow")
    );
}

function isFireItem(typeId) {
    return typeId === "minecraft:flint_and_steel" || typeId === "minecraft:fire_charge";
}

function isFireBlock(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId === "minecraft:fire" || typeId === "minecraft:soul_fire" || typeId.includes("candle") || typeId.includes("campfire"))
    );
}

function isSpawnEggItem(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_spawn_egg");
}

function getAdjacentBlockLocation(location, blockFace) {
    const face = String(blockFace ?? "").toLowerCase();

    const nextLocation = {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };

    if (face.includes("up")) {
        nextLocation.y += 1;
    } else if (face.includes("down")) {
        nextLocation.y -= 1;
    } else if (face.includes("north")) {
        nextLocation.z -= 1;
    } else if (face.includes("south")) {
        nextLocation.z += 1;
    } else if (face.includes("east")) {
        nextLocation.x += 1;
    } else if (face.includes("west")) {
        nextLocation.x -= 1;
    }

    return nextLocation;
}

function getPlacementPermissionsFromInteractEvent(player, event) {
    const block = event.block;

    if (!block) {
        return getAreaPermissionsForPlayer(player);
    }

    const placedLocation = getAdjacentBlockLocation(block.location, event.blockFace);

    return getProtectedAreaPermissionsAtLocation(player, block.dimension, placedLocation);
}

function safeGetBlockTypeId(block) {
    try {
        return block?.typeId;
    } catch {
        return undefined;
    }
}

function safeGetEntityTypeId(entity) {
    try {
        return entity?.typeId;
    } catch {
        return undefined;
    }
}

function safeGetItemTypeId(itemStack) {
    try {
        return itemStack?.typeId;
    } catch {
        return undefined;
    }
}

function safeGetItemStackFromItemEntity(itemEntity) {
    try {
        return itemEntity?.getComponent?.("minecraft:item")?.itemStack;
    } catch {
        return undefined;
    }
}

function safeBlockHasInventory(block) {
    try {
        return block?.hasComponent?.("minecraft:inventory") === true;
    } catch {
        return false;
    }
}

function isTrapdoor(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:trapdoor" || typeId.endsWith("_trapdoor"));
}

function isDoor(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_door") && !isTrapdoor(typeId);
}

function isGate(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:fence_gate" || typeId.endsWith("_fence_gate"));
}

function isButton(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_button");
}

function isLever(typeId) {
    return typeId === "minecraft:lever";
}

function isRepeater(typeId) {
    return typeId === "minecraft:repeater" || typeId === "minecraft:unpowered_repeater" || typeId === "minecraft:powered_repeater";
}

function isComparator(typeId) {
    return typeId === "minecraft:comparator" || typeId === "minecraft:unpowered_comparator" || typeId === "minecraft:powered_comparator";
}

function isBed(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:bed" || typeId.endsWith("_bed"));
}

function isFlowerPot(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:flower_pot" || typeId.includes("flower_pot") || typeId.includes("potted"));
}

function isSign(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId.endsWith("_sign") ||
            typeId.endsWith("_wall_sign") ||
            typeId.endsWith("_hanging_sign") ||
            typeId.endsWith("_wall_hanging_sign"))
    );
}

function isDisplayEntity(typeId) {
    return typeId === "minecraft:item_frame" || typeId === "minecraft:glow_item_frame" || typeId === "minecraft:armor_stand";
}

function isContainer(block, typeId) {
    return (
        isBed(typeId) ||
        VANILLA_CONTAINER_BLOCK_IDS.has(typeId) ||
        (typeof typeId === "string" && typeId.endsWith("_shulker_box")) ||
        safeBlockHasInventory(block)
    );
}

function isDecorationBlock(typeId) {
    return (
        isFlowerPot(typeId) ||
        typeId === "minecraft:decorated_pot" ||
        typeId === "minecraft:chiseled_bookshelf" ||
        typeId === "minecraft:jukebox" ||
        typeId === "minecraft:beacon"
    );
}

function isActionableBlock(block, typeId) {
    return (
        isTrapdoor(typeId) ||
        isDoor(typeId) ||
        isGate(typeId) ||
        isButton(typeId) ||
        isLever(typeId) ||
        isRepeater(typeId) ||
        isComparator(typeId) ||
        isSign(typeId) ||
        isDecorationBlock(typeId) ||
        isContainer(block, typeId) ||
        // Keep the existing item-use and placement classification on clicks.
        // Walking on the block is handled entirely by Minecraft.
        (typeof typeId === "string" && typeId.includes("pressure_plate"))
    );
}

function getTypeIdFromPermutation(permutation) {
    try {
        return permutation?.type?.id;
    } catch {
        return undefined;
    }
}

function cloneBlockLocation(location) {
    return {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };
}

function getBlockSafely(dimension, location) {
    try {
        return dimension.getBlock(location);
    } catch {
        return undefined;
    }
}

function setBlockToAir(block) {
    try {
        block.setPermutation(BlockPermutation.resolve("minecraft:air"));
    } catch {}
}

function restoreBlockPermutation(blockSnapshot) {
    if (!blockSnapshot) return;

    try {
        const block = getBlockSafely(blockSnapshot.dimension, blockSnapshot.location);
        if (!block) return;

        block.setPermutation(blockSnapshot.permutation);
    } catch {}
}

function getSmallBlockSnapshot(block) {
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

function removeFireAtLocation(dimension, location) {
    const block = getBlockSafely(dimension, location);
    const typeId = safeGetBlockTypeId(block);

    if (!block || !isFireBlock(typeId)) return;

    setBlockToAir(block);
}

function cleanupBlockedFireAction(block, blockFace) {
    const clickedSnapshot = getSmallBlockSnapshot(block);

    if (!clickedSnapshot) return;

    const adjacentLocation = getAdjacentBlockLocation(block.location, blockFace);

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

function cancelFireProtectedAction(event, player, permissions, block, blockFace, extraFireSnapshots = []) {
    const clickedSnapshot = getSmallBlockSnapshot(block);
    const nearbyFireSnapshots = getNearbyFireSnapshots(block, blockFace);

    event.cancel = true;
    warnDeniedAction(player, permissions);

    cleanupBlockedFireAction(block, blockFace);

    restoreFireSnapshots([...nearbyFireSnapshots, ...extraFireSnapshots]);

    if (clickedSnapshot && isFireBlock(clickedSnapshot.typeId)) {
        restoreFireSnapshots([clickedSnapshot]);
    }
}

function isItemProbablyPlaceableBlock(itemStack) {
    const itemId = safeGetItemTypeId(itemStack);
    if (!itemId) return false;

    // Some item IDs do not cleanly resolve as block permutations,
    // but still place blocks/entities into the world.
    if (isSignItem(itemId)) return true;

    if (placeableItemCache.has(itemId)) {
        return placeableItemCache.get(itemId);
    }

    try {
        BlockPermutation.resolve(itemId);
        placeableItemCache.set(itemId, true);

        return true;
    } catch {
        placeableItemCache.set(itemId, false);

        return false;
    }
}

function getPermissionsAtAdjacentBlock(player, block, blockFace) {
    if (!block) {
        return getAreaPermissionsForPlayer(player);
    }

    const placedLocation = getAdjacentBlockLocation(block.location, blockFace);

    return getProtectedAreaPermissionsAtLocation(player, block.dimension, placedLocation);
}

function shouldCancelLiquidInteraction(player, event, clickedBlockTypeId) {
    const itemTypeId = safeGetItemTypeId(event.itemStack);

    if (!isBucketItem(itemTypeId) && !isLiquidBlock(clickedBlockTypeId)) {
        return undefined;
    }

    const clickedPermissions = getAreaPermissionsForBlock(player, event.block);
    const adjacentPermissions = getPermissionsAtAdjacentBlock(player, event.block, event.blockFace);

    if (!clickedPermissions.allowLiquids) return clickedPermissions;
    if (!adjacentPermissions.allowLiquids) return adjacentPermissions;

    return undefined;
}

function isPlayerEntity(typeId) {
    return typeId === "minecraft:player";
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

function cancelBedProtectedAction(event, player, permissions) {
    const oldSpawnPoint = getPlayerSpawnPointSnapshot(player);

    event.cancel = true;
    warnDeniedAction(player, permissions);

    restorePlayerSpawnPoint(player, oldSpawnPoint);
}

function shouldCancelFireInteraction(player, event, clickedBlockTypeId) {
    const itemTypeId = safeGetItemTypeId(event.itemStack);

    const isTryingToExtinguishFire = isFireBlock(clickedBlockTypeId);
    const isTryingToUseFireItem = isFireItem(itemTypeId);

    if (!isTryingToExtinguishFire && !isTryingToUseFireItem) {
        return undefined;
    }

    const clickedPermissions = getAreaPermissionsForBlock(player, event.block);
    const adjacentPermissions = getPermissionsAtAdjacentBlock(player, event.block, event.blockFace);

    if (!clickedPermissions.allowFire) return clickedPermissions;
    if (!adjacentPermissions.allowFire) return adjacentPermissions;

    return undefined;
}

function getPlaceableTypeIdFromItem(itemStack) {
    const itemId = safeGetItemTypeId(itemStack);
    if (!itemId) return undefined;

    return isItemProbablyPlaceableBlock(itemStack) ? itemId : undefined;
}

function looksLikePlacementAttempt(event, clickedBlockTypeId) {
    const itemPlaceTypeId = getPlaceableTypeIdFromItem(event.itemStack);
    if (!itemPlaceTypeId) return false;

    if (event.player?.isSneaking) return true;

    return !isActionableBlock(event.block, clickedBlockTypeId);
}

function getAreaPermissionsForBlock(player, block) {
    return getProtectedAreaPermissionsAtLocation(player, block?.dimension, block?.location);
}

function getAreaPermissionsForEntity(player, entity) {
    return getProtectedAreaPermissionsAtLocation(player, entity?.dimension, entity?.location);
}

function getAreaPermissionsForPlayer(player) {
    return getProtectedAreaPermissionsAtLocation(player, player?.dimension, player?.location);
}

function shouldCancelBlockInteraction(permissions, block, typeId) {
    if (!permissions.allowContainers && isContainer(block, typeId)) return true;
    if (!permissions.allowTrapdoors && isTrapdoor(typeId)) return true;
    if (!permissions.allowFenceGates && isGate(typeId)) return true;
    if (!permissions.allowDoors && isDoor(typeId)) return true;
    if (!permissions.allowButtons && isButton(typeId)) return true;
    if (!permissions.allowLevers && isLever(typeId)) return true;
    if (!permissions.allowSigns && isSign(typeId)) return true;
    if (!permissions.allowDecorations && isDecorationBlock(typeId)) return true;

    return false;
}

function shouldCancelItemUseOnBlock(permissions, event, clickedBlockTypeId) {
    if (permissions.allowItemUse) return false;
    if (!event.itemStack) return false;

    // Do not make item-use blocking accidentally block buttons, levers, doors, chests, etc.
    // This mainly catches shovel paths, hoe farmland, bone meal on blocks, etc.
    return !isActionableBlock(event.block, clickedBlockTypeId);
}

/**
 * Small startup message.
 */
world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;

    system.runTimeout(() => {
        try {
            ev.player.sendMessage(
                "§d§l<lily's Player Permissions v1.3.0> Scripts have loaded! \n" +
                    "§bDiscord: §9https://discord.gg/mVJmmAuQeX \n" +
                    "§rremember to use the Protected Area Settings item!",
            );
        } catch {}
    }, 10);
});

/**
 * Block interaction, protected area item UI, placement backup, and item-on-block use.
 */
world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const player = event.player;
    const block = event.block;
    const clickedBlockTypeId = safeGetBlockTypeId(block);

    if (!player || !block || !clickedBlockTypeId) return;

    if (isProtectedAreaSettingsItem(event.itemStack)) {
        event.cancel = true;
        openProtectedAreaSettingsMenu(player);

        return;
    }

    if (!hasProtectedAreas()) return;

    const nearbyFireBlocked = getBlockedFirePermissionsNearBlock(player, block, event.blockFace);

    if (nearbyFireBlocked) {
        cancelFireProtectedAction(event, player, nearbyFireBlocked.permissions, block, event.blockFace, nearbyFireBlocked.fireSnapshots);

        return;
    }

    const bedPermissions = getAreaPermissionsForBlock(player, block);

    if (isBed(clickedBlockTypeId) && !bedPermissions.allowContainers) {
        cancelBedProtectedAction(event, player, bedPermissions);

        return;
    }

    const liquidBlockedPermissions = shouldCancelLiquidInteraction(player, event, clickedBlockTypeId);

    if (liquidBlockedPermissions) {
        cancelProtectedAction(event, player, liquidBlockedPermissions);

        return;
    }

    const fireBlockedPermissions = shouldCancelFireInteraction(player, event, clickedBlockTypeId);

    if (fireBlockedPermissions) {
        cancelFireProtectedAction(event, player, fireBlockedPermissions, block, event.blockFace);

        return;
    }

    const itemTypeId = safeGetItemTypeId(event.itemStack);

    // Spawn eggs are treated as item-use.
    // Check clicked block + adjacent placement location for border cases.
    if (isSpawnEggItem(itemTypeId)) {
        const clickedPermissions = getAreaPermissionsForBlock(player, block);
        const adjacentPermissions = getPlacementPermissionsFromInteractEvent(player, event);

        if (!clickedPermissions.allowItemUse) {
            cancelProtectedAction(event, player, clickedPermissions);

            return;
        }

        if (!adjacentPermissions.allowItemUse) {
            cancelProtectedAction(event, player, adjacentPermissions);

            return;
        }
    }

    const permissions = getAreaPermissionsForBlock(player, block);
    const placementAttempt = looksLikePlacementAttempt(event, clickedBlockTypeId);

    if (placementAttempt) {
        const placementPermissions = getPlacementPermissionsFromInteractEvent(player, event);

        if (!placementPermissions.allowBlockPlace) {
            cancelProtectedAction(event, player, placementPermissions);

            return;
        }

        return;
    }

    if (shouldCancelItemUseOnBlock(permissions, event, clickedBlockTypeId)) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (shouldCancelBlockInteraction(permissions, block, clickedBlockTypeId)) {
        cancelProtectedAction(event, player, permissions);
    }
});

/**
 * Block placing.
 */
world.beforeEvents.playerPlaceBlock?.subscribe((event) => {
    const player = event.player;
    const placeTypeId = getTypeIdFromPermutation(event.permutationToPlace);

    if (!player || !placeTypeId) return;
    if (!hasProtectedAreas()) return;

    const permissions = getAreaPermissionsForBlock(player, event.block);

    if (!permissions.allowBlockPlace) {
        cancelProtectedAction(event, player, permissions);
    }
});

/**
 * Block breaking.
 */
world.beforeEvents.playerBreakBlock.subscribe((event) => {
    const player = event.player;
    const block = event.block;
    const typeId = safeGetBlockTypeId(block);

    if (!player || !block || !typeId) return;
    if (!hasProtectedAreas()) return;

    const permissions = getAreaPermissionsForBlock(player, block);

    // Putting out fire can come through as breaking the fire block.
    if (!permissions.allowFire && isFireBlock(typeId)) {
        const blockSnapshot = getProtectedBlockSnapshot(block);

        cancelProtectedAction(event, player, permissions);
        restoreProtectedBlockSnapshot(blockSnapshot);

        return;
    }

    if (!permissions.allowBlockBreak) {
        const blockSnapshot = getProtectedBlockSnapshot(block);

        cancelProtectedAction(event, player, permissions);
        restoreProtectedBlockSnapshot(blockSnapshot);
    }
});

/**
 * Entity damage.
 */
world.beforeEvents.entityHurt?.subscribe((event) => {
    const hurtEntity = event.hurtEntity;
    const damagingEntity = event.damageSource?.damagingEntity;

    if (!hurtEntity || !damagingEntity) return;
    if (safeGetEntityTypeId(damagingEntity) !== "minecraft:player") return;
    if (!hasProtectedAreas()) return;

    const player = damagingEntity;
    const hurtEntityTypeId = safeGetEntityTypeId(hurtEntity);

    if (!hurtEntityTypeId) return;

    const permissions = getAreaPermissionsForEntity(player, hurtEntity);

    // PvP is separate from normal entity damage.
    if (isPlayerEntity(hurtEntityTypeId)) {
        if (!permissions.allowPvp) {
            cancelProtectedAction(event, player, permissions);
        }

        return;
    }

    if (!permissions.allowDisplays && isDisplayEntity(hurtEntityTypeId)) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (!permissions.allowEntityDamage) {
        cancelProtectedAction(event, player, permissions);
    }
});

/**
 * Entity interaction.
 */
world.beforeEvents.playerInteractWithEntity?.subscribe((event) => {
    const player = event.player;
    const target = event.target;
    const targetTypeId = safeGetEntityTypeId(target);

    if (!player || !target || !targetTypeId) return;
    if (!hasProtectedAreas()) return;

    const permissions = getAreaPermissionsForEntity(player, target);

    if (!permissions.allowDisplays && isDisplayEntity(targetTypeId)) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (!permissions.allowEntityInteract) {
        cancelProtectedAction(event, player, permissions);
    }
});

/**
 * Item use in air / general item use.
 */
world.beforeEvents.itemUse.subscribe((event) => {
    const player = event.source;
    const itemStack = event.itemStack;

    if (!player || !itemStack) return;
    if (safeGetEntityTypeId(player) !== "minecraft:player") return;

    if (isProtectedAreaSettingsItem(itemStack)) {
        event.cancel = true;
        openProtectedAreaSettingsMenu(player);

        return;
    }

    if (!hasProtectedAreas()) return;

    const permissions = getAreaPermissionsForPlayer(player);
    const itemTypeId = safeGetItemTypeId(itemStack);

    if (isSpawnEggItem(itemTypeId) && !permissions.allowItemUse) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (isBucketItem(itemTypeId) && !permissions.allowLiquids) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (isFireItem(itemTypeId) && !permissions.allowFire) {
        cancelProtectedAction(event, player, permissions);

        return;
    }

    if (!permissions.allowItemUse) {
        cancelProtectedAction(event, player, permissions);
    }
});

/**
 * Item pickup.
 */
world.beforeEvents.entityItemPickup?.subscribe((event) => {
    const entity = event.entity;

    if (safeGetEntityTypeId(entity) !== "minecraft:player") return;
    if (!hasProtectedAreas()) return;

    const player = entity;
    const itemStack = safeGetItemStackFromItemEntity(event.item);
    const itemTypeId = safeGetItemTypeId(itemStack);

    if (!itemTypeId) return;

    const permissions = getAreaPermissionsForEntity(player, event.item);

    if (!permissions.allowItemPickup) {
        cancelProtectedAction(event, player, permissions);
    }
});
