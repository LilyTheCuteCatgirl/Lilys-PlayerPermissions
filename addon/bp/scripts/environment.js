import { world } from "@minecraft/server";

// The masks are runtime-only. Worlds store just the enabled options by name.
const TNT = 1;
const MOB = 2;
const OTHER = 4;
const MONSTERS = 8;
const ANIMALS = 16;
const BLASTS = TNT | MOB | OTHER;
const SPAWNS = MONSTERS | ANIMALS;

export const environmentRules = [
    { key: "tnt", bit: TNT, label: "Protect blocks from TNT", tooltip: "TNT and TNT minecarts. Blasts can still hurt entities." },
    {
        key: "mobBlasts",
        bit: MOB,
        label: "Protect blocks from mob blasts",
        tooltip: "Creepers, ghasts, withers and their explosive projectiles. Other mob behavior is unchanged.",
    },
    {
        key: "otherBlasts",
        bit: OTHER,
        label: "Protect blocks from other blasts",
        tooltip: "Includes unknown sources. Enable all three protections for every reported blast.",
    },
    {
        key: "monsters",
        bit: MONSTERS,
        label: "Block common monster spawns",
        tooltip: "Removes newly spawned vanilla monsters such as zombies, creepers and skeletons. Can include eggs and summons.",
    },
    {
        key: "animals",
        bit: ANIMALS,
        label: "Block common animal spawns",
        tooltip: "Removes new wild and farm animals such as cows, sheep and pigs. Can include eggs and summons. Breeding is allowed.",
    },
];

export function environmentMask(settings) {
    if (!settings) return 0;

    let mask = 0;

    for (const { key, bit } of environmentRules) if (settings[key] === true) mask |= bit;

    return mask;
}

function vanilla(names) {
    return new Set(names.split(" ").map((name) => "minecraft:" + name));
}

const mobBlasts = vanilla(
    "creeper ghast fireball small_fireball wither wither_skull wither_skull_dangerous ender_dragon dragon_fireball breeze breeze_wind_charge_projectile",
);

// Intentionally narrow. Never remove arbitrary add-on entities, villagers,
// bosses, raid mobs, pets or bucketable fish based on a broad family match.
const monsters = vanilla(
    "zombie husk drowned skeleton stray bogged parched spider cave_spider creeper slime magma_cube phantom silverfish endermite enderman blaze ghast wither_skeleton guardian hoglin zoglin",
);
const animals = vanilla("cow pig sheep chicken rabbit mooshroom armadillo bat fox goat squid glow_squid");

function sourceRule(event) {
    try {
        const id = event.source?.typeId;
        if (id === "minecraft:tnt" || id === "minecraft:tnt_minecart") return TNT;
        if (mobBlasts.has(id)) return MOB;
    } catch {
        // The source can already be invalid. Never guess that it was TNT.
    }

    return OTHER;
}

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

    /** @param {import("@minecraft/server").ExplosionBeforeEvent} event */
    function onExplosion(event) {
        if (event.cancel) return;

        const index = indexFor(event.dimension);
        if (!(index?.environment & BLASTS)) return;

        const bit = sourceRule(event);
        if (!(index.environment & bit)) return;

        const blocks = event.getImpactedBlocks();
        let kept;

        for (let i = 0; i < blocks.length; i++) {
            const block = blocks[i];
            const { x, y, z } = block.location;
            if (blocked(index, bit, x, y, z)) {
                kept ??= blocks.slice(0, i);
            } else if (kept) {
                kept.push(block);
            }
        }
        // Keep entity damage, knockback and every unprotected block intact.
        if (kept) event.setImpactedBlocks(kept);
    }

    /** @param {import("@minecraft/server").EntitySpawnAfterEvent} event */
    function onSpawn(event) {
        // EntityInitializationCause.Spawned excludes Born, Transformed, Loaded
        // and Event. Bedrock does not reliably distinguish eggs or commands.
        if (event.cause !== "Spawned") return;

        const entity = event.entity;
        try {
            const id = entity.typeId;
            const bit = monsters.has(id) ? MONSTERS : animals.has(id) ? ANIMALS : 0;
            if (!(bit & active)) return;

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
