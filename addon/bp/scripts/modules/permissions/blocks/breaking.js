import { world } from "@minecraft/server";
import { isFireBlock } from "../environment/fire.js";
import { hasProtectedAreas, getAreaPermissionsForBlock } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetBlockTypeId } from "./identification.js";
import { getProtectedBlockSnapshot, restoreProtectedBlockSnapshot } from "./restoration.js";

export function registerBlockBreaking() {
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
}
