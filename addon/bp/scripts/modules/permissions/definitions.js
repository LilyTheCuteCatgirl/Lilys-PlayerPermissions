export const PERMISSION_DEFINITIONS = [
    {
        key: "allowBlockBreak",
        oldKey: "disableBlockBreak",
        label: "block breaking",
        defaultValue: false,
    },
    {
        key: "allowBlockPlace",
        oldKey: "disableBlockPlace",
        label: "block placing",
        defaultValue: false,
    },
    {
        key: "allowContainers",
        oldKey: "disableContainers",
        label: "container opening / chests",
        defaultValue: false,
    },
    {
        key: "allowTrapdoors",
        oldKey: "disableTrapdoors",
        label: "trapdoors flipping",
        defaultValue: false,
    },
    {
        key: "allowFenceGates",
        oldKey: "disableFenceGates",
        label: "fence gates opening/closing",
        defaultValue: false,
    },
    {
        key: "allowDoors",
        oldKey: "disableDoors",
        label: "doors opening/closing",
        defaultValue: false,
    },
    {
        key: "allowButtons",
        oldKey: "disableButtons",
        label: "button pressing",
        defaultValue: true,
    },
    {
        key: "allowLevers",
        oldKey: "disableLevers",
        label: "levers flipping",
        defaultValue: true,
    },
    {
        key: "allowSigns",
        oldKey: "disableSigns",
        label: "signs editing",
        defaultValue: false,
    },
    {
        key: "allowDecorations",
        oldKey: "disableDecorations",
        label: "decoration blocks/pots item taking ",
        defaultValue: false,
    },
    {
        key: "allowDisplays",
        oldKey: "disableDisplays",
        label: "item frames/armor stands item taking",
        defaultValue: false,
    },
    {
        key: "allowEntityDamage",
        oldKey: "disableEntityDamage",
        label: "entity damage",
        defaultValue: false,
    },
    {
        key: "allowEntityInteract",
        oldKey: "disableEntityInteract",
        label: "entity interaction (e.g. right click)",
        defaultValue: true,
    },
    {
        key: "allowItemUse",
        oldKey: "disableItemUse",
        label: "item use (e.g. right click)",
        defaultValue: true,
    },
    {
        key: "allowItemPickup",
        oldKey: "disableItemPickup",
        label: "item pickup",
        defaultValue: true,
    },
    {
        key: "allowLiquids",
        oldKey: "disableLiquids",
        label: "liquids / buckets",
        defaultValue: false,
    },
    {
        key: "allowFire",
        oldKey: "disableFire",
        label: "fire / candles / campfires",
        defaultValue: false,
    },
    {
        key: "allowPvp",
        oldKey: "disablePvp",
        label: "PvP / player damage",
        defaultValue: false,
    },
];

function createPermissionObject(defaultValue = true) {
    const permissions = {};

    for (const definition of PERMISSION_DEFINITIONS) {
        permissions[definition.key] = defaultValue;
    }

    return permissions;
}

// Outside protected areas, everything should be allowed.
export const ALLOW_ALL_PERMISSIONS = createPermissionObject(true);

export const DEFAULT_NEW_AREA_PERMISSIONS = Object.fromEntries(
    PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition.defaultValue]),
);

export function normalizePermissions(permissions, fallback = ALLOW_ALL_PERMISSIONS) {
    const cleanPermissions = {};

    for (const definition of PERMISSION_DEFINITIONS) {
        if (typeof permissions?.[definition.key] === "boolean") {
            cleanPermissions[definition.key] = permissions[definition.key];
            continue;
        }

        // Migration from the older simple version:
        // disableBlockBreak: true becomes allowBlockBreak: false.
        if (definition.oldKey && typeof permissions?.[definition.oldKey] === "boolean") {
            cleanPermissions[definition.key] = !permissions[definition.oldKey];
            continue;
        }

        cleanPermissions[definition.key] = Boolean(fallback?.[definition.key] ?? true);
    }

    return cleanPermissions;
}

// Retain the old saved value for worlds that roll back. It has no toggle,
// summary entry, or effect on the active rules.
export function normalizeStoredPermissions(permissions, fallback) {
    const stored = normalizePermissions(permissions, fallback);

    if (typeof permissions?.allowPressurePlates === "boolean") {
        stored.allowPressurePlates = permissions.allowPressurePlates;
    } else if (typeof permissions?.disablePressurePlates === "boolean") {
        stored.allowPressurePlates = !permissions.disablePressurePlates;
    } else {
        stored.allowPressurePlates = fallback?.allowPressurePlates ?? true;
    }

    return stored;
}
