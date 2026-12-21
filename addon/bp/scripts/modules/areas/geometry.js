export const DIMENSION_IDS = ["overworld", "nether", "the_end"];
export const DIMENSION_LABELS = ["Overworld", "Nether", "The End"];

export function normalizeDimensionId(dimensionOrId) {
    const id = typeof dimensionOrId === "string" ? dimensionOrId : dimensionOrId?.id;

    switch (id) {
        case "minecraft:nether":
        case "nether":
            return "nether";

        case "minecraft:the_end":
        case "the_end":
            return "the_end";

        case "minecraft:overworld":
        case "overworld":
        default:
            return "overworld";
    }
}

export function getDimensionIndex(dimensionId) {
    const normalized = normalizeDimensionId(dimensionId);
    const index = DIMENSION_IDS.indexOf(normalized);

    return index === -1 ? 0 : index;
}

export function parseCoordinates(text, fallback = null) {
    const parts = String(text ?? "")
        .trim()
        .split(/[,\s]+/g)
        .filter(Boolean)
        .slice(0, 3)
        .map((value) => Number(value));

    if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) {
        return fallback;
    }

    return {
        x: Math.floor(parts[0]),
        y: Math.floor(parts[1]),
        z: Math.floor(parts[2]),
    };
}

export function formatCoordinates(pos) {
    return `${Math.floor(pos.x)} ${Math.floor(pos.y)} ${Math.floor(pos.z)}`;
}

export function getPlayerBlockPosition(player) {
    const location = player.location;

    return {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };
}

export function getAreaBounds(area) {
    return {
        minX: Math.min(area.pos1.x, area.pos2.x),
        maxX: Math.max(area.pos1.x, area.pos2.x),
        minY: Math.min(area.pos1.y, area.pos2.y),
        maxY: Math.max(area.pos1.y, area.pos2.y),
        minZ: Math.min(area.pos1.z, area.pos2.z),
        maxZ: Math.max(area.pos1.z, area.pos2.z),
    };
}

export function getAdjacentBlockLocation(location, blockFace) {
    const face = String(blockFace ?? "").toLowerCase();

    const nextLocation = {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };

    if (face.includes("up")) {
        nextLocation.y += 1;
    } else if (face.includes("down")) {
        nextLocation.y -= 1;
    } else if (face.includes("north")) {
        nextLocation.z -= 1;
    } else if (face.includes("south")) {
        nextLocation.z += 1;
    } else if (face.includes("east")) {
        nextLocation.x += 1;
    } else if (face.includes("west")) {
        nextLocation.x -= 1;
    }

    return nextLocation;
}

export function cloneBlockLocation(location) {
    return {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };
}
