export function safeGetEntityTypeId(entity) {
    try {
        return entity?.typeId;
    } catch {
        return undefined;
    }
}

export function isDisplayEntity(typeId) {
    return typeId === "minecraft:item_frame" || typeId === "minecraft:glow_item_frame" || typeId === "minecraft:armor_stand";
}

export function isPlayerEntity(typeId) {
    return typeId === "minecraft:player";
}
