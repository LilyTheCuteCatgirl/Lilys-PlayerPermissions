import { world } from "@minecraft/server";
import { hasProtectedAreas, getAreaPermissionsForEntity } from "../resolver.js";
import { cancelProtectedAction } from "../warnings.js";
import { safeGetEntityTypeId, isPlayerEntity, isDisplayEntity } from "./identification.js";

export function registerEntityDamage() {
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
}
