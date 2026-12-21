import { vanilla, MONSTERS, ANIMALS } from "../environment/definitions.js";

// Intentionally narrow. Never remove arbitrary add-on entities, villagers,
// bosses, raid mobs, pets or bucketable fish based on a broad family match.
const monsters = vanilla(
    "zombie husk drowned skeleton stray bogged parched spider cave_spider creeper slime magma_cube phantom silverfish endermite enderman blaze ghast wither_skeleton guardian hoglin zoglin",
);
const animals = vanilla("cow pig sheep chicken rabbit mooshroom armadillo bat fox goat squid glow_squid");

export function createSpawnHandler(indexFor, blocked, activeRules) {
    /** @param {import("@minecraft/server").EntitySpawnAfterEvent} event */
    function onSpawn(event) {
        // EntityInitializationCause.Spawned excludes Born, Transformed, Loaded
        // and Event. Bedrock does not reliably distinguish eggs or commands.
        if (event.cause !== "Spawned") return;

        const entity = event.entity;
        try {
            const id = entity.typeId;
            const bit = monsters.has(id) ? MONSTERS : animals.has(id) ? ANIMALS : 0;
            if (!(bit & activeRules())) return;

            const index = indexFor(entity.dimension);
            if (!(index?.environment & bit)) return;

            const { x, y, z } = entity.location;
            if (!blocked(index, bit, Math.floor(x), Math.floor(y), Math.floor(z))) return;
            if (!entity.isValid || entity.nameTag || entity.getTags().length || entity.getDynamicPropertyIds().length) return;
            if (entity.hasComponent("minecraft:is_tamed") || entity.hasComponent("minecraft:is_saddled")) return;
            if (entity.getComponent("minecraft:leashable")?.isLeashed || entity.getComponent("minecraft:rideable")?.getRiders().length)
                return;

            entity.remove();
        } catch {
            // Other packs can remove an entity first. Leave uncertain cases alone.
        }
    }

    return onSpawn;
}
