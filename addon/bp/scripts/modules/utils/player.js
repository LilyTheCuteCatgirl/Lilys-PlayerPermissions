// Cooldowns and return locations use the historical name key.

export function getPlayerKey(player) {
    try {
        return String(player.name ?? "unknown").toLowerCase();
    } catch {
        return "unknown";
    }
}

// Form locks use the stable player ID when available.

export function getMenuPlayerKey(player) {
    try {
        return player.id ?? player.name;
    } catch {
        return player.name;
    }
}
