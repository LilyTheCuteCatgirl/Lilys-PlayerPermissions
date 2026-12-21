import { vanilla, TNT, MOB, OTHER, BLASTS } from "./definitions.js";

const mobBlasts = vanilla(
    "creeper ghast fireball small_fireball wither wither_skull wither_skull_dangerous ender_dragon dragon_fireball breeze breeze_wind_charge_projectile",
);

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

export function createExplosionHandler(indexFor, blocked) {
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

    return onExplosion;
}
