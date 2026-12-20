import { world, system } from "@minecraft/server";

export const AUTOMOD_LIST = [];

const SUPPORT_LINK = "https://discord.gg/mVJmmAuQeX";

const CHEATER_ACTIONS = {
    BAN: "ban",
    KICK: "kick",
    WARN: "warn",
};

function normalizePlayerName(name) {
    return String(name ?? "")
        .trim()
        .toLowerCase();
}

function getCheaterEntriesForPlayer(player) {
    const playerName = normalizePlayerName(player?.name);

    if (!playerName) return [];

    return AUTOMOD_LIST.filter((entry) => {
        return normalizePlayerName(entry.name) === playerName;
    });
}

function quoteCommandString(value) {
    return `"${String(value ?? "")
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')}"`;
}

function runServerCommand(command) {
    try {
        world.getDimension("overworld").runCommand(command);

        return true;
    } catch {
        return false;
    }
}

function safeBroadcast(message) {
    try {
        world.sendMessage(message);

        return;
    } catch {}

    try {
        for (const player of world.getPlayers()) {
            player.sendMessage(message);
        }
    } catch {}
}

function kickPlayer(player, reason) {
    const playerName = String(player?.name ?? "");
    if (!playerName) return;

    runServerCommand(`kick ${quoteCommandString(playerName)} ${quoteCommandString(reason)}`);
}

function getBanKickMessage(entry) {
    return `you are banned for "${entry.reason}"\n` + "if you think this is an error contact support\n" + SUPPORT_LINK;
}

function getEntryAction(entry) {
    return String(entry?.action ?? "")
        .trim()
        .toLowerCase();
}

function getEntriesByAction(entries, action) {
    return entries.filter((entry) => getEntryAction(entry) === action);
}

function formatReasons(entries) {
    if (!entries.length) return '"none"';

    return entries.map((entry) => `"${entry.reason}"`).join(", ");
}

function formatRecordsSummary(playerName, warnEntries, kickEntries) {
    const hasWarns = warnEntries.length > 0;
    const hasKicks = kickEntries.length > 0;

    if (hasWarns && hasKicks) {
        return (
            `§c${playerName} has : ` +
            `§cwarns ${warnEntries.length}, reason: ${formatReasons(warnEntries)}, ` +
            `§4kicks ${kickEntries.length}, reason: ${formatReasons(kickEntries)}` +
            "§r"
        );
    }

    if (hasWarns) {
        return `§c${playerName} has : ` + `warns ${warnEntries.length}, reason: ${formatReasons(warnEntries)}` + "§r";
    }

    if (hasKicks) {
        return `§4${playerName}: was kicked ${kickEntries.length}, ` + `reason: ${formatReasons(kickEntries)}` + "§r";
    }

    return "";
}

function handleBannedPlayer(player, banEntry) {
    const playerName = String(player?.name ?? banEntry?.name ?? "Unknown");
    const reason = String(banEntry?.reason ?? "listed in the cheater database");

    safeBroadcast(`§4§l<BanList>§r §c${playerName} was denied entry to this world.\n` + `§7Reason: §f${reason}`);

    const message = getBanKickMessage(banEntry);

    system.runTimeout(() => {
        kickPlayer(player, message);
    }, 20);
}

function handleRecordedPlayer(player, entries) {
    const playerName = String(player?.name ?? entries[0]?.name ?? "Unknown");

    const warnEntries = getEntriesByAction(entries, CHEATER_ACTIONS.WARN);
    const kickEntries = getEntriesByAction(entries, CHEATER_ACTIONS.KICK);

    const summary = formatRecordsSummary(playerName, warnEntries, kickEntries);

    if (summary) {
        safeBroadcast(summary);
    }
}

function handleCheaterListJoin(player) {
    const entries = getCheaterEntriesForPlayer(player);

    if (entries.length === 0) return;

    const banEntries = getEntriesByAction(entries, CHEATER_ACTIONS.BAN);

    if (banEntries.length > 0) {
        handleBannedPlayer(player, banEntries[0]);

        return;
    }

    handleRecordedPlayer(player, entries);
}

export function registerCheaterList() {
    world.afterEvents.playerSpawn.subscribe((event) => {
        if (!event.initialSpawn) return;

        system.runTimeout(() => {
            handleCheaterListJoin(event.player);
        }, 20);
    });
}
