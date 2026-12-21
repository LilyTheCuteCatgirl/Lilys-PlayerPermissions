import { playerHasTagSafe } from "../permissions/bypass.js";

function normalizeSelectorValue(value) {
    return String(value ?? "")
        .trim()
        .replace(/^["']|["']$/g, "");
}

function splitSelectorArguments(argumentsText) {
    return String(argumentsText ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
}

// Parse selector syntax when an area changes. Always read live player tags
// and names during enforcement, even if the player has not moved.
function compileSelectorArgument(argument) {
    const equalsIndex = argument.indexOf("=");
    if (equalsIndex === -1) return () => false;

    const key = argument.slice(0, equalsIndex).trim().toLowerCase();
    let value = normalizeSelectorValue(argument.slice(equalsIndex + 1));
    const inverted = value.startsWith("!");
    if (inverted) value = value.slice(1);

    switch (key) {
        case "tag":
            return (player) => playerHasTagSafe(player, value) !== inverted;
        case "name": {
            const target = value.toLowerCase();

            return (player) => (String(player?.name ?? "").toLowerCase() === target) !== inverted;
        }
        case "type": {
            const isPlayer = value === "player" || value === "minecraft:player";

            return () => isPlayer !== inverted;
        }
        default:
            return () => false;
    }
}

export function compileSelector(selector) {
    if (!selector) return () => false;
    if (!selector.startsWith("@")) {
        const target = selector.toLowerCase();

        return (player) => String(player?.name ?? "").toLowerCase() === target;
    }
    if (selector === "@a") return () => true;

    const match = selector.match(/^@a\[(.*)\]$/i);
    if (!match) return () => false;

    const tests = splitSelectorArguments(match[1]).map(compileSelectorArgument);

    return (player) => {
        for (const test of tests) if (!test(player)) return false;

        return true;
    };
}
