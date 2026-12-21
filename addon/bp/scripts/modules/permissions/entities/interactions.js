import { world } from "@minecraft/server";
import { hasProtectedAreas, getAreaPermissionsForEntity } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetEntityTypeId, isDisplayEntity } from "./identification.js";

export function registerEntityInteractions() {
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
}
