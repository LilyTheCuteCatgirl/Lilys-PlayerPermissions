import { ADMIN_TAG } from "../../config.js";

export function isAdmin(player) {
    try {
        return player?.hasTag?.(ADMIN_TAG) === true;
    } catch {
        return false;
    }
}

export function playerHasTagSafe(player, tag) {
    try {
        return player?.hasTag?.(tag) === true;
    } catch {
        return false;
    }
}
