import { BlockPermutation } from "@minecraft/server";

const placeableItemCache = new Map();

function isSignItem(typeId) {
    return typeof typeId === "string" && (typeId.endsWith("_sign") || typeId.endsWith("_hanging_sign"));
}

export function isBucketItem(typeId) {
    return typeof typeId === "string" && (typeId === "minecraft:bucket" || typeId.endsWith("_bucket"));
}

export function isFireItem(typeId) {
    return typeId === "minecraft:flint_and_steel" || typeId === "minecraft:fire_charge";
}

export function isSpawnEggItem(typeId) {
    return typeof typeId === "string" && typeId.endsWith("_spawn_egg");
}

export function safeGetItemTypeId(itemStack) {
    try {
        return itemStack?.typeId;
    } catch {
        return undefined;
    }
}

export function safeGetItemStackFromItemEntity(itemEntity) {
    try {
        return itemEntity?.getComponent?.("minecraft:item")?.itemStack;
    } catch {
        return undefined;
    }
}

function isItemProbablyPlaceableBlock(itemStack) {
    const itemId = safeGetItemTypeId(itemStack);
    if (!itemId) return false;

    // Some item IDs do not cleanly resolve as block permutations,
    // but still place blocks/entities into the world.
    if (isSignItem(itemId)) return true;

    if (placeableItemCache.has(itemId)) {
        return placeableItemCache.get(itemId);
    }

    try {
        BlockPermutation.resolve(itemId);
        placeableItemCache.set(itemId, true);

        return true;
    } catch {
        placeableItemCache.set(itemId, false);

        return false;
    }
}

export function getPlaceableTypeIdFromItem(itemStack) {
    const itemId = safeGetItemTypeId(itemStack);
    if (!itemId) return undefined;

    return isItemProbablyPlaceableBlock(itemStack) ? itemId : undefined;
}
