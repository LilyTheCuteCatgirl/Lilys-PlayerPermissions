import { world } from "@minecraft/server";
import { getAdjacentBlockLocation } from "../../areas/geometry.js";
import { getNearbyFireSnapshots, getBlockedFirePermissions, cancelFireProtectedAction, isFireBlock } from "../environment/fire.js";
import { safeGetItemTypeId, isBucketItem, isFireItem, isSpawnEggItem } from "../items/identification.js";
import { hasProtectedAreas, getProtectedAreaPermissionsAtLocation } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import {
    isContainer,
    isTrapdoor,
    isGate,
    isDoor,
    isButton,
    isLever,
    isSign,
    isDecorationBlock,
    isActionableBlock,
    safeGetBlockTypeId,
    isBed,
    isLiquidBlock,
} from "./identification.js";
import { TNT_REPLACEABLE_TARGETS, looksLikePlacementAttempt } from "./placing.js";
import { cancelBedProtectedAction } from "./restoration.js";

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

function shouldCancelItemUseOnBlock(permissions, block, itemStack, clickedBlockTypeId) {
    if (permissions.allowItemUse) return false;
    if (!itemStack) return false;

    // Do not make item-use blocking accidentally block buttons, levers, doors, chests, etc.
    // This mainly catches shovel paths, hoe farmland, bone meal on blocks, etc.
    return !isActionableBlock(block, clickedBlockTypeId);
}

export function registerBlockInteractions(isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu) {
    /**
     * Block interaction, protected area item UI, placement backup, and item-on-block use.
     */
    world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
        const player = event.player;
        const block = event.block;
        const clickedBlockTypeId = safeGetBlockTypeId(block);

        if (!player || !block || !clickedBlockTypeId) return;

        const itemStack = event.itemStack;
        if (isProtectedAreaSettingsItem(itemStack)) {
            event.cancel = true;
            openProtectedAreaSettingsMenu(player);

            return;
        }

        if (!hasProtectedAreas()) return;

        const { dimension, location } = block;
        const fireSnapshots = getNearbyFireSnapshots(dimension, location);
        const nearbyFireBlocked = getBlockedFirePermissions(player, fireSnapshots);
        if (nearbyFireBlocked) {
            cancelFireProtectedAction(event, player, nearbyFireBlocked, block, event.blockFace, fireSnapshots);

            return;
        }

        // Only reuse decisions inside this synchronous interaction. The next
        // event rechecks live tags, rules, dimensions and both block positions.
        const permissions = getProtectedAreaPermissionsAtLocation(player, dimension, location);
        if (isBed(clickedBlockTypeId) && !permissions.allowContainers) {
            cancelBedProtectedAction(event, player, permissions);

            return;
        }

        const itemTypeId = safeGetItemTypeId(itemStack);
        let adjacent;
        function adjacentPermissions() {
            if (!adjacent) {
                const target = getAdjacentBlockLocation(location, event.blockFace);
                adjacent = getProtectedAreaPermissionsAtLocation(player, dimension, target);
            }

            return adjacent;
        }

        if (isBucketItem(itemTypeId) || isLiquidBlock(clickedBlockTypeId)) {
            const check = !permissions.allowLiquids ? permissions : adjacentPermissions();
            if (!check.allowLiquids) {
                cancelProtectedAction(event, player, check);

                return;
            }
        }

        if (isFireItem(itemTypeId) || isFireBlock(clickedBlockTypeId)) {
            const check = !permissions.allowFire ? permissions : adjacentPermissions();
            if (!check.allowFire) {
                cancelFireProtectedAction(event, player, check, block, event.blockFace, fireSnapshots);

                return;
            }
        }

        if (isSpawnEggItem(itemTypeId)) {
            const check = !permissions.allowItemUse ? permissions : adjacentPermissions();
            if (!check.allowItemUse) {
                cancelProtectedAction(event, player, check);

                return;
            }
        }

        if (itemTypeId === "minecraft:tnt" && !permissions.allowBlockPlace && TNT_REPLACEABLE_TARGETS.has(clickedBlockTypeId)) {
            cancelProtectedAction(event, player, permissions);

            return;
        }

        if (looksLikePlacementAttempt(player, block, clickedBlockTypeId, itemTypeId)) {
            const placementPermissions = adjacentPermissions();
            if (!placementPermissions.allowBlockPlace) cancelProtectedAction(event, player, placementPermissions);

            return;
        }

        if (shouldCancelItemUseOnBlock(permissions, block, itemStack, clickedBlockTypeId)) {
            cancelProtectedAction(event, player, permissions);

            return;
        }

        if (shouldCancelBlockInteraction(permissions, block, clickedBlockTypeId)) {
            cancelProtectedAction(event, player, permissions);
        }
    });
}
