import { world } from "@minecraft/server";
import { createSpawnHandler } from "../entities/spawning.js";
import { BLASTS, SPAWNS } from "./definitions.js";
import { createExplosionHandler } from "./explosions.js";

// The same dimension and cell indexes as player protection. A blast can
// cross a boundary even when its source is well outside the protected area.
export function createEnvironmentEvents(indexFor, areasAt) {
    let active = 0;

    function blocked(index, bit, x, y, z) {
        for (const entry of areasAt(index, x, z)) {
            if (!(entry.environment & bit)) continue;

            const b = entry.area.bounds;
            if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ) return true;
        }

        return false;
    }

    const onExplosion = createExplosionHandler(indexFor, blocked);
    const onSpawn = createSpawnHandler(indexFor, blocked, () => active);

    // Only reconcile subscriptions at world load and after successful area
    // writes. The first index read may happen in a read-only before event.
    return function sync(mask) {
        if (!!(mask & BLASTS) !== !!(active & BLASTS)) {
            if (mask & BLASTS) world.beforeEvents.explosion.subscribe(onExplosion);
            else world.beforeEvents.explosion.unsubscribe(onExplosion);
        }
        if (!!(mask & SPAWNS) !== !!(active & SPAWNS)) {
            if (mask & SPAWNS) world.afterEvents.entitySpawn.subscribe(onSpawn);
            else world.afterEvents.entitySpawn.unsubscribe(onSpawn);
        }
        active = mask;
    };
}
