import { world } from "@minecraft/server";
import { getPlaceableTypeIdFromItem } from "../items/identification.js";
import { hasProtectedAreas, getAreaPermissionsForBlock } from "../resolver.js";
import { cancelProtectedAction, warnDeniedAction } from "../warnings.js";
import { isActionableBlock, getTypeIdFromPermutation, safeGetBlockTypeId } from "./identification.js";

// A replaceable target can receive the TNT itself instead of the block
// beside its clicked face. Do not extend this check to solid support blocks.
export const TNT_REPLACEABLE_TARGETS = new Set([
    "minecraft:air",
    "minecraft:short_grass",
    "minecraft:tall_grass",
    "minecraft:short_dry_grass",
    "minecraft:tall_dry_grass",
    "minecraft:fern",
    "minecraft:large_fern",
]);

export function looksLikePlacementAttempt(event, clickedBlockTypeId) {
    const itemPlaceTypeId = getPlaceableTypeIdFromItem(event.itemStack);
    if (!itemPlaceTypeId) return false;

    if (event.player?.isSneaking) return true;

    return !isActionableBlock(event.block, clickedBlockTypeId);
}

export function registerBlockPlacement() {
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

    // Stable @minecraft/server 2.8.0 only reports the exact placement after
    // the fact. Check the actual block even if no interaction reached us.
    // Never schedule a later removal that could erase a different player's work.
    world.afterEvents.playerPlaceBlock?.subscribe(
        ({ block, player }) => {
            if (!player || safeGetBlockTypeId(block) !== "minecraft:tnt" || !hasProtectedAreas()) return;

            const permissions = getAreaPermissionsForBlock(player, block);
            if (permissions.allowBlockPlace) return;

            block.setType("minecraft:air");
            warnDeniedAction(player, permissions);
        },
        { blockTypes: ["minecraft:tnt"] },
    );
}
