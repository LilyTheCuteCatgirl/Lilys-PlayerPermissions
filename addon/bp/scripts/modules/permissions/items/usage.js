import { world } from "@minecraft/server";
import { safeGetEntityTypeId } from "../entities/identification.js";
import { hasProtectedAreas, getAreaPermissionsForPlayer } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetItemTypeId, isSpawnEggItem, isBucketItem, isFireItem } from "./identification.js";

export function registerItemUse(isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu) {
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
}
