import { world } from "@minecraft/server";
import { safeGetEntityTypeId } from "../entities/identification.js";
import { loadProtectedAreas, anyPickupRestrictions } from "../../areas/storage.js";
import { loadPlayerPermissionSettings } from "../../settings/permissions.js";
import { getAreaPermissionsForEntity } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetItemStackFromItemEntity, safeGetItemTypeId } from "./identification.js";

export function registerItemPickup() {
    /**
     * Item pickup.
     */
    world.beforeEvents.entityItemPickup?.subscribe((event) => {
        const entity = event.entity;

        if (safeGetEntityTypeId(entity) !== "minecraft:player") return;
        loadProtectedAreas();
        if (!anyPickupRestrictions && loadPlayerPermissionSettings().allowItemPickup) return;

        const player = entity;
        const item = event.item;
        const itemStack = safeGetItemStackFromItemEntity(item);
        const itemTypeId = safeGetItemTypeId(itemStack);

        if (!itemTypeId) return;

        const permissions = getAreaPermissionsForEntity(player, item);

        if (!permissions.allowItemPickup) {
            cancelProtectedAction(event, player, permissions);
        }
    });
}
