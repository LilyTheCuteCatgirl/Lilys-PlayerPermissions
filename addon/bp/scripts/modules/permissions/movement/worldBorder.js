import { system, world } from "@minecraft/server";
import { WORLD_BORDER_MESSAGE_COOLDOWN_TICKS, WORLD_BORDER_SAFE_MARGIN, WORLD_BORDER_CHECK_INTERVAL_TICKS } from "../../../config.js";
import { getWorldBorderSettings } from "../../settings/general.js";
import { getPlayerKey } from "../../utils/player.js";

let worldBorderProtectionStarted = false;

const worldBorderMessageCooldownPlayers = new Set();

function warnWorldBorder(player) {
    const key = getPlayerKey(player);

    if (worldBorderMessageCooldownPlayers.has(key)) return;

    worldBorderMessageCooldownPlayers.add(key);

    system.runTimeout(() => {
        worldBorderMessageCooldownPlayers.delete(key);
    }, WORLD_BORDER_MESSAGE_COOLDOWN_TICKS);

    try {
        player.sendMessage("§4You cannot cross the world border.");
    } catch {}

    try {
        player.playSound("note.bass", { volume: 0.5 });
    } catch {}
}

function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function getOutsideLocation(player, radius) {
    try {
        const location = player.location;
        if (location.x < -radius || location.x > radius || location.z < -radius || location.z > radius) return location;
    } catch {}

    return undefined;
}

function getClosestWorldBorderSafeLocation(location, radius) {
    const min = -radius + WORLD_BORDER_SAFE_MARGIN;
    const max = radius - WORLD_BORDER_SAFE_MARGIN;

    return {
        x: clampNumber(location.x, min, max),
        y: location.y,
        z: clampNumber(location.z, min, max),
    };
}

function pushPlayerInsideWorldBorder(player, location, radius) {
    warnWorldBorder(player);

    const safeLocation = getClosestWorldBorderSafeLocation(location, radius);

    try {
        player.teleport(safeLocation, {
            dimension: player.dimension,
            rotation: player.getRotation(),
        });
    } catch {
        try {
            player.teleport(safeLocation, {
                dimension: player.dimension,
            });
        } catch {}
    }
}

export function registerWorldBorderProtection() {
    if (worldBorderProtectionStarted) return;

    worldBorderProtectionStarted = true;

    system.runInterval(() => {
        const borderSettings = getWorldBorderSettings();

        if (!borderSettings.enabled) return;

        for (const player of world.getPlayers()) {
            const location = getOutsideLocation(player, borderSettings.radius);
            if (location) pushPlayerInsideWorldBorder(player, location, borderSettings.radius);
        }
    }, WORLD_BORDER_CHECK_INTERVAL_TICKS);
}
