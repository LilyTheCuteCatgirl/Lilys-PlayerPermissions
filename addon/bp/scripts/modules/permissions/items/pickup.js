import { world } from "@minecraft/server";
import { safeGetEntityTypeId } from "../entities/identification.js";
import { hasProtectedAreas, getAreaPermissionsForEntity } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetItemStackFromItemEntity, safeGetItemTypeId } from "./identification.js";

export function registerItemPickup() {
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
}
