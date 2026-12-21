const VANILLA_CONTAINER_BLOCK_IDS = new Set([
    "minecraft:chest",
    "minecraft:trapped_chest",
    "minecraft:ender_chest",
    "minecraft:barrel",

    "minecraft:shulker_box",
    "minecraft:undyed_shulker_box",
    "minecraft:white_shulker_box",
    "minecraft:orange_shulker_box",
    "minecraft:magenta_shulker_box",
    "minecraft:light_blue_shulker_box",
    "minecraft:yellow_shulker_box",
    "minecraft:lime_shulker_box",
    "minecraft:pink_shulker_box",
    "minecraft:gray_shulker_box",
    "minecraft:light_gray_shulker_box",
    "minecraft:cyan_shulker_box",
    "minecraft:purple_shulker_box",
    "minecraft:blue_shulker_box",
    "minecraft:brown_shulker_box",
    "minecraft:green_shulker_box",
    "minecraft:red_shulker_box",
    "minecraft:black_shulker_box",

    "minecraft:furnace",
    "minecraft:blast_furnace",
    "minecraft:smoker",
    "minecraft:brewing_stand",
    "minecraft:dispenser",
    "minecraft:dropper",
    "minecraft:hopper",

    "minecraft:crafter",
    "minecraft:decorated_pot",
    "minecraft:chiseled_bookshelf",
    "minecraft:lectern",
    "minecraft:beacon",
    "minecraft:jukebox",
]);

export function isLiquidBlock(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId === "minecraft:water" ||
            typeId === "minecraft:flowing_water" ||
            typeId === "minecraft:lava" ||
            typeId === "minecraft:flowing_lava" ||
            typeId === "minecraft:powder_snow")
    );
}

export function safeGetBlockTypeId(block) {
    try {
        return block?.typeId;
    } catch {
        return undefined;
    }
}

function safeBlockHasInventory(block) {
    try {
        return block?.hasComponent?.("minecraft:inventory") === true;
    } catch {
        return false;
    }
}

export function isTrapdoor(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:trapdoor" || typeId.endsWith("_trapdoor"));
}

export function isDoor(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_door") && !isTrapdoor(typeId);
}

export function isGate(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:fence_gate" || typeId.endsWith("_fence_gate"));
}

export function isButton(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_button");
}

export function isLever(typeId) {
    return typeId === "minecraft:lever";
}

function isRepeater(typeId) {
    return typeId === "minecraft:repeater" || typeId === "minecraft:unpowered_repeater" || typeId === "minecraft:powered_repeater";
}

function isComparator(typeId) {
    return typeId === "minecraft:comparator" || typeId === "minecraft:unpowered_comparator" || typeId === "minecraft:powered_comparator";
}

export function isBed(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:bed" || typeId.endsWith("_bed"));
}

function isFlowerPot(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:flower_pot" || typeId.includes("flower_pot") || typeId.includes("potted"));
}

export function isSign(typeId) {
    return (
        typeof typeId === "string" &&
        (typeId.endsWith("_sign") ||
            typeId.endsWith("_wall_sign") ||
            typeId.endsWith("_hanging_sign") ||
            typeId.endsWith("_wall_hanging_sign"))
    );
}

export function isContainer(block, typeId) {
    return (
        isBed(typeId) ||
        VANILLA_CONTAINER_BLOCK_IDS.has(typeId) ||
        (typeof typeId === "string" && typeId.endsWith("_shulker_box")) ||
        safeBlockHasInventory(block)
    );
}

export function isDecorationBlock(typeId) {
    return (
        isFlowerPot(typeId) ||
        typeId === "minecraft:decorated_pot" ||
        typeId === "minecraft:chiseled_bookshelf" ||
        typeId === "minecraft:jukebox" ||
        typeId === "minecraft:beacon"
    );
}

export function isActionableBlock(block, typeId) {
    return (
        isTrapdoor(typeId) ||
        isDoor(typeId) ||
        isGate(typeId) ||
        isButton(typeId) ||
        isLever(typeId) ||
        isRepeater(typeId) ||
        isComparator(typeId) ||
        isSign(typeId) ||
        isDecorationBlock(typeId) ||
        isContainer(block, typeId) ||
        // Keep the existing item-use and placement classification on clicks.
        // Walking on the block is handled entirely by Minecraft.
        (typeof typeId === "string" && typeId.includes("pressure_plate"))
    );
}

export function getTypeIdFromPermutation(permutation) {
    try {
        return permutation?.type?.id;
    } catch {
        return undefined;
    }
}
