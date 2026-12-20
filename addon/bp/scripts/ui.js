import { system, world } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

// Custom UI compatibility codes.
// These do NOT create the UI by themselves; they only tell an active custom UI resource pack
// to render matching ActionFormData / ModalFormData screens with its custom layout.
const CUSTOM_UI_ACTION_GRID = "§a§n§d§e§x§d§b§_§g§r§i§d§_§m§e§n§u§r";
const CUSTOM_UI_ACTION_MEDIUM = "§a§n§d§e§x§d§b§_§m§e§d§i§u§m§_§l§o§n§g§_§f§o§r§m§r";
const CUSTOM_UI_MODAL_MEDIUM = "§a§n§d§e§x§d§b§_§m§e§d§i§u§m§_§l§o§n§g§_§f§o§r§m§r";
const CUSTOM_UI_BUTTON_MAIN = "§a§n§d§e§x§d§b§_§m§o§r";

function customUiMainButton(text) {
    return CUSTOM_UI_BUTTON_MAIN + text;
}

export const PROTECTED_AREA_SETTINGS_ITEM_ID = "lilyperm:protected_area_settings";

const PROTECTED_AREAS_PROPERTY = "lilyperm:simpleProtectedAreas";
const GENERAL_SETTINGS_PROPERTY = "lilyperm:simpleGeneralSettings";
const PLAYER_PERMISSION_SETTINGS_PROPERTY = "lilyperm:playerPermissionSettings";

const ADMIN_TAG = "admin";

const AREA_HIGHLIGHT_PARTICLE = "minecraft:villager_happy";
const AREA_HIGHLIGHT_INTERVAL_TICKS = 20;
const AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE = 32;

const DIMENSION_IDS = ["overworld", "nether", "the_end"];
const DIMENSION_LABELS = ["Overworld", "Nether", "The End"];

let protectedAreaHighlightLoopStarted = false;
let protectedAreasCache;
let protectedAreasByDimensionCache;
let generalSettingsCache;
let playerPermissionSettingsCache = undefined;

const openMenuPlayers = new Set();

const PERMISSION_DEFINITIONS = [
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
const ALLOW_ALL_PERMISSIONS = createPermissionObject(true);

const DEFAULT_NEW_AREA_PERMISSIONS = Object.fromEntries(
    PERMISSION_DEFINITIONS.map((definition) => [definition.key, definition.defaultValue]),
);

function textField(form, label, placeholder, defaultValue = "") {
    return form.textField(label, placeholder, {
        defaultValue: String(defaultValue ?? ""),
    });
}

function dropdown(form, label, items, defaultValueIndex = 0) {
    return form.dropdown(label, items, {
        defaultValueIndex,
    });
}

function toggle(form, label, defaultValue = false) {
    return form.toggle(label, {
        defaultValue: Boolean(defaultValue),
    });
}

function safeJsonParse(value, fallback = null) {
    try {
        if (typeof value !== "string") return fallback;

        return JSON.parse(value);
    } catch {
        return fallback;
    }
}

function safeSendMessage(player, message) {
    try {
        player?.sendMessage?.(message);
    } catch {}
}

function safePlaySound(player, soundId) {
    try {
        player?.playSound?.(soundId);
    } catch {}
}

function isAdmin(player) {
    try {
        return player?.hasTag?.(ADMIN_TAG) === true;
    } catch {
        return false;
    }
}

function getPlayerKey(player) {
    try {
        return player.id ?? player.name;
    } catch {
        return player.name;
    }
}

function createAreaId() {
    return `${Date.now().toString(36)}_${Math.floor(Math.random() * 999999999).toString(36)}`;
}

function normalizeDimensionId(dimensionOrId) {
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

function areAllPermissionsAllowed(permissions) {
    const cleanPermissions = normalizePermissions(permissions, ALLOW_ALL_PERMISSIONS);

    for (const definition of PERMISSION_DEFINITIONS) {
        if (!cleanPermissions[definition.key]) {
            return false;
        }
    }

    return true;
}

export function loadPlayerPermissionSettings() {
    if (playerPermissionSettingsCache) return playerPermissionSettingsCache;

    const raw = safeJsonParse(world.getDynamicProperty(PLAYER_PERMISSION_SETTINGS_PROPERTY), null);

    playerPermissionSettingsCache = normalizeStoredPermissions(raw?.permissions ?? raw, ALLOW_ALL_PERMISSIONS);

    return playerPermissionSettingsCache;
}

function savePlayerPermissionSettings(permissions) {
    playerPermissionSettingsCache = normalizeStoredPermissions(permissions, ALLOW_ALL_PERMISSIONS);

    world.setDynamicProperty(
        PLAYER_PERMISSION_SETTINGS_PROPERTY,
        JSON.stringify({
            permissions: playerPermissionSettingsCache,
        }),
    );
}

function getDimensionIndex(dimensionId) {
    const normalized = normalizeDimensionId(dimensionId);
    const index = DIMENSION_IDS.indexOf(normalized);

    return index === -1 ? 0 : index;
}

function parseCoordinates(text, fallback = null) {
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

function formatCoordinates(pos) {
    return `${Math.floor(pos.x)} ${Math.floor(pos.y)} ${Math.floor(pos.z)}`;
}

function getPlayerBlockPosition(player) {
    const location = player.location;

    return {
        x: Math.floor(location.x),
        y: Math.floor(location.y),
        z: Math.floor(location.z),
    };
}

function getAreaBounds(area) {
    return {
        minX: Math.min(area.pos1.x, area.pos2.x),
        maxX: Math.max(area.pos1.x, area.pos2.x),
        minY: Math.min(area.pos1.y, area.pos2.y),
        maxY: Math.max(area.pos1.y, area.pos2.y),
        minZ: Math.min(area.pos1.z, area.pos2.z),
        maxZ: Math.max(area.pos1.z, area.pos2.z),
    };
}

function normalizePermissions(permissions, fallback = ALLOW_ALL_PERMISSIONS) {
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
function normalizeStoredPermissions(permissions, fallback) {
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

function addPermissionToggles(form, permissions) {
    for (const definition of PERMISSION_DEFINITIONS) {
        toggle(form, `§cAllow ${definition.label}`, permissions[definition.key]);
    }
}

function readPermissionsFromFormValues(formValues, startIndex, fallback = ALLOW_ALL_PERMISSIONS) {
    const permissions = {};

    for (let i = 0; i < PERMISSION_DEFINITIONS.length; i++) {
        const definition = PERMISSION_DEFINITIONS[i];

        permissions[definition.key] = Boolean(formValues[startIndex + i] ?? fallback[definition.key]);
    }

    return normalizeStoredPermissions(permissions, fallback);
}

function getPermissionSummary(permissions) {
    const cleanPermissions = normalizePermissions(permissions, ALLOW_ALL_PERMISSIONS);
    const blockedLabels = [];

    for (const definition of PERMISSION_DEFINITIONS) {
        if (!cleanPermissions[definition.key]) {
            blockedLabels.push(definition.label);
        }
    }

    if (blockedLabels.length === 0) {
        return "§2Everything allowed";
    }

    return `§c§lNot allowed:\n§r§f- ${blockedLabels.join("\n§f- ")}`;
}

function normalizeArea(area) {
    if (!area || typeof area !== "object") return null;

    const pos1 = parseCoordinates(formatCoordinates(area.pos1 ?? {}), null);
    const pos2 = parseCoordinates(formatCoordinates(area.pos2 ?? {}), null);

    if (!pos1 || !pos2) return null;

    return {
        id: typeof area.id === "string" && area.id.length > 0 ? area.id : createAreaId(),

        name: typeof area.name === "string" && area.name.length > 0 ? area.name : "Protected Area",

        dimensionId: normalizeDimensionId(area.dimensionId),

        pos1,
        pos2,

        enabled: area.enabled !== false,
        highlightEnabled: area.highlightEnabled === true,
        showChatWarning: area.showChatWarning === true,

        excludePlayersEnabled: area.excludePlayersEnabled === true,
        excludedPlayerSelector:
            typeof area.excludedPlayerSelector === "string" && area.excludedPlayerSelector.trim().length > 0
                ? area.excludedPlayerSelector.trim()
                : "@a[tag=!admin]",

        customRejectionMessage:
            typeof area.customRejectionMessage === "string" && area.customRejectionMessage.trim().length > 0
                ? area.customRejectionMessage.trim()
                : "§4you are not allowed to enter this area",

        permissions: normalizeStoredPermissions(area.permissions, DEFAULT_NEW_AREA_PERMISSIONS),

        createdBy: typeof area.createdBy === "string" ? area.createdBy : "Unknown",

        createdAt: typeof area.createdAt === "number" ? area.createdAt : Date.now(),
    };
}

function playerHasTagSafe(player, tag) {
    try {
        return player?.hasTag?.(tag) === true;
    } catch {
        return false;
    }
}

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

function doesPlayerMatchSelectorArgument(player, argument) {
    const equalsIndex = argument.indexOf("=");

    if (equalsIndex === -1) return false;

    const key = argument.slice(0, equalsIndex).trim().toLowerCase();
    let value = normalizeSelectorValue(argument.slice(equalsIndex + 1));

    const inverted = value.startsWith("!");
    if (inverted) value = value.slice(1);

    switch (key) {
        case "tag": {
            const hasTag = playerHasTagSafe(player, value);

            return inverted ? !hasTag : hasTag;
        }

        case "name": {
            const playerName = String(player?.name ?? "").toLowerCase();
            const targetName = value.toLowerCase();
            const matchesName = playerName === targetName;

            return inverted ? !matchesName : matchesName;
        }

        case "type": {
            const isPlayer = value === "player" || value === "minecraft:player";

            return inverted ? !isPlayer : isPlayer;
        }

        default:
            // Unsupported selector arguments fail safely.
            return false;
    }
}

export function getProtectedAreaExclusionAtLocation(player, dimension, location) {
    if (!player || !dimension || !location) return undefined;

    const settings = loadGeneralSettings();

    if (isAdmin(player) && settings.adminsBypassProtectedAreas) {
        return undefined;
    }

    const dimensionId = normalizeDimensionId(dimension);
    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);

    const areas = typeof getProtectedAreasForDimension === "function" ? getProtectedAreasForDimension(dimension) : loadProtectedAreas();

    for (const area of areas) {
        if (!area.enabled) continue;
        if (!area.excludePlayersEnabled) continue;
        if (normalizeDimensionId(area.dimensionId) !== dimensionId) continue;

        const bounds = area.bounds ?? getAreaBounds(area);

        const inside = x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY && z >= bounds.minZ && z <= bounds.maxZ;

        if (!inside) continue;

        if (!doesPlayerMatchAreaSelector(player, area.excludedPlayerSelector)) {
            continue;
        }

        return {
            areaId: area.id,
            areaName: area.name,
            bounds,
            showChatWarning: area.showChatWarning === true,
            selector: area.excludedPlayerSelector,
            customRejectionMessage: area.customRejectionMessage ?? "§4you are not allowed to enter this area",
        };
    }

    return undefined;
}

function doesPlayerMatchAreaSelector(player, selector) {
    const cleanSelector = String(selector ?? "").trim();

    if (!cleanSelector) return false;

    // Exact player name fallback.
    if (!cleanSelector.startsWith("@")) {
        return String(player?.name ?? "").toLowerCase() === cleanSelector.toLowerCase();
    }

    if (cleanSelector === "@a") return true;

    const match = cleanSelector.match(/^@a\[(.*)\]$/i);

    if (!match) return false;

    const argumentsList = splitSelectorArguments(match[1]);

    if (argumentsList.length === 0) return true;

    for (const argument of argumentsList) {
        if (!doesPlayerMatchSelectorArgument(player, argument)) {
            return false;
        }
    }

    return true;
}

function normalizeWorldBorderRadius(value) {
    const radius = Math.floor(Number(value));

    if (!Number.isFinite(radius)) return 20000;

    return Math.max(1, radius);
}

function normalizeGeneralSettings(settings) {
    if (!settings || typeof settings !== "object") {
        return {
            adminsBypassProtectedAreas: true,
            showAreaHighlights: true,
            worldBorderEnabled: false,
            worldBorderRadius: 20000,
        };
    }

    return {
        adminsBypassProtectedAreas: settings.adminsBypassProtectedAreas !== false,
        showAreaHighlights: settings.showAreaHighlights !== false,
        worldBorderEnabled: settings.worldBorderEnabled === true,
        worldBorderRadius: normalizeWorldBorderRadius(settings.worldBorderRadius ?? 20000),
    };
}

export function getWorldBorderSettings() {
    const settings = loadGeneralSettings();

    return {
        enabled: settings.worldBorderEnabled === true,
        radius: normalizeWorldBorderRadius(settings.worldBorderRadius),
    };
}

export function loadGeneralSettings() {
    if (generalSettingsCache) return generalSettingsCache;

    const raw = safeJsonParse(world.getDynamicProperty(GENERAL_SETTINGS_PROPERTY), null);

    generalSettingsCache = normalizeGeneralSettings(raw);

    return generalSettingsCache;
}

function saveGeneralSettings(settings) {
    generalSettingsCache = normalizeGeneralSettings(settings);

    world.setDynamicProperty(GENERAL_SETTINGS_PROPERTY, JSON.stringify(generalSettingsCache));
}

function addRuntimeAreaData(area) {
    const normalized = normalizeArea(area);

    if (!normalized) return null;

    normalized.bounds = getAreaBounds(normalized);

    return normalized;
}

function removeRuntimeAreaData(area) {
    const { ...savedArea } = area;

    return savedArea;
}

function rebuildProtectedAreaIndex() {
    protectedAreasByDimensionCache = {
        overworld: [],
        nether: [],
        the_end: [],
    };

    for (const area of protectedAreasCache ?? []) {
        if (!area.enabled) continue;

        const dimensionId = normalizeDimensionId(area.dimensionId);

        if (!protectedAreasByDimensionCache[dimensionId]) {
            protectedAreasByDimensionCache[dimensionId] = [];
        }

        protectedAreasByDimensionCache[dimensionId].push(area);
    }
}

export function loadProtectedAreas() {
    if (protectedAreasCache) return protectedAreasCache;

    const raw = safeJsonParse(world.getDynamicProperty(PROTECTED_AREAS_PROPERTY), []);

    protectedAreasCache = Array.isArray(raw) ? raw.map(addRuntimeAreaData).filter(Boolean) : [];

    rebuildProtectedAreaIndex();

    return protectedAreasCache;
}

function saveProtectedAreas(areas) {
    protectedAreasCache = areas.map(addRuntimeAreaData).filter(Boolean);

    rebuildProtectedAreaIndex();

    world.setDynamicProperty(PROTECTED_AREAS_PROPERTY, JSON.stringify(protectedAreasCache.map(removeRuntimeAreaData)));
}

function getProtectedAreasForDimension(dimension) {
    loadProtectedAreas();

    const dimensionId = normalizeDimensionId(dimension);

    return protectedAreasByDimensionCache?.[dimensionId] ?? [];
}

export function hasProtectedAreas() {
    return loadProtectedAreas().length > 0 || !areAllPermissionsAllowed(loadPlayerPermissionSettings());
}

function findProtectedArea(areaId) {
    const areas = loadProtectedAreas();

    return areas.find((area) => area.id === areaId);
}

function addProtectedArea(area) {
    const areas = loadProtectedAreas();
    const normalized = addRuntimeAreaData(area);

    if (!normalized) return false;

    areas.push(normalized);
    saveProtectedAreas(areas);

    return true;
}

function updateProtectedArea(areaId, changes) {
    const areas = loadProtectedAreas();
    const index = areas.findIndex((area) => area.id === areaId);

    if (index === -1) return false;

    const normalized = addRuntimeAreaData({
        ...areas[index],
        ...changes,
    });

    if (!normalized) return false;

    areas[index] = normalized;
    saveProtectedAreas(areas);

    return true;
}

function deleteProtectedArea(areaId) {
    const areas = loadProtectedAreas();
    const nextAreas = areas.filter((area) => area.id !== areaId);

    if (nextAreas.length === areas.length) return false;

    saveProtectedAreas(nextAreas);

    return true;
}

function showPlayerPermissionSettingsMenu(viewer, error) {
    const currentPermissions = loadPlayerPermissionSettings();

    const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + "Player Permission Settings");

    addPermissionToggles(form, currentPermissions);

    form.show(viewer)
        .then(({ formValues, canceled }) => {
            if (canceled) return;

            const permissions = readPermissionsFromFormValues(formValues, 0, currentPermissions);

            savePlayerPermissionSettings(permissions);

            showMainMenu(viewer, error ?? "§aPlayer permission settings saved.\n\n" + "§7These settings affect everyone in the world.");
        })
        .catch(() => {
            safeSendMessage(viewer, "§c[LilyPerm] Failed to open player permission settings.");
        });
}

export function getProtectedAreaPermissionsAtLocation(player, dimension, location) {
    const globalPermissions = loadPlayerPermissionSettings();

    if (!player || !dimension || !location) {
        return {
            ...globalPermissions,
            showChatWarning: false,
        };
    }

    const settings = loadGeneralSettings();

    const adminBypassEnabled = isAdmin(player) && settings.adminsBypassProtectedAreas;

    const mergedPermissions = adminBypassEnabled
        ? normalizePermissions(ALLOW_ALL_PERMISSIONS, ALLOW_ALL_PERMISSIONS)
        : normalizePermissions(globalPermissions, ALLOW_ALL_PERMISSIONS);

    let showChatWarning = false;

    const shouldSkipProtectedAreas = adminBypassEnabled;

    if (!shouldSkipProtectedAreas) {
        const areas = typeof getProtectedAreasForDimension === "function" ? getProtectedAreasForDimension(dimension) : loadProtectedAreas();

        const x = Math.floor(location.x);
        const y = Math.floor(location.y);
        const z = Math.floor(location.z);

        for (const area of areas) {
            if (!area.enabled) continue;

            const bounds = area.bounds ?? getAreaBounds(area);

            if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY || z < bounds.minZ || z > bounds.maxZ) {
                continue;
            }

            if (area.showChatWarning) {
                showChatWarning = true;
            }

            const areaPermissions = normalizePermissions(area.permissions, ALLOW_ALL_PERMISSIONS);

            for (const definition of PERMISSION_DEFINITIONS) {
                // Most restrictive wins:
                // if global OR area says false, the final permission is false.
                if (!areaPermissions[definition.key]) {
                    mergedPermissions[definition.key] = false;
                }
            }
        }
    }

    return {
        ...mergedPermissions,
        showChatWarning,
    };
}

export function isProtectedAreaSettingsItem(itemStack) {
    try {
        return itemStack?.typeId === PROTECTED_AREA_SETTINGS_ITEM_ID;
    } catch {
        return false;
    }
}

function menuReject(viewer, reason, nextMenu) {
    safePlaySound(viewer, "note.bass");
    nextMenu(viewer, reason);
}

function showMainMenu(viewer, error) {
    if (!isAdmin(viewer)) {
        safeSendMessage(viewer, "§c<LilyPerm> You need the §fadmin§c tag to use protected area settings. (/tag @s add admin)");

        return;
    }

    const form = new ActionFormData()
        .title(CUSTOM_UI_ACTION_GRID + "§d§lLily's Protected Area Settings")
        .body(error ?? "§f§lCreate and manage protected areas.")
        .button(customUiMainButton("§2§lNew Protected Area"), "textures/ui/book_addtextpage_default")
        .button(customUiMainButton("§b§lManage \n§b§lProtected Areas"), "textures/ui/icon_book_writable")
        .button(customUiMainButton("§bPlayer Permission Settings"), "textures/ui/permissions_member_star")
        .button(customUiMainButton("§e§lGeneral Settings"), "textures/ui/icon_setting");

    form.show(viewer)
        .then(({ selection, canceled }) => {
            if (canceled) return;

            switch (selection) {
                case 0:
                    showNewProtectedAreaMenu(viewer);
                    break;

                case 1:
                    showProtectedAreaManager(viewer);
                    break;

                case 2:
                    showPlayerPermissionSettingsMenu(viewer);
                    break;

                case 3:
                    showGeneralSettingsMenu(viewer);
                    break;
            }
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to open the menu.");
        });
}

function showGeneralSettingsMenu(viewer) {
    const settings = loadGeneralSettings();

    const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + "General Settings");

    toggle(form, "Admins bypass protected areas", settings.adminsBypassProtectedAreas);
    toggle(form, "Show area highlights", settings.showAreaHighlights);
    toggle(form, "Toggle World Border", settings.worldBorderEnabled);

    textField(form, "World Border Distance", "Example: 20000", String(settings.worldBorderRadius ?? 20000));

    form.show(viewer)
        .then(({ formValues, canceled }) => {
            if (canceled) return;

            const worldBorderRadius = normalizeWorldBorderRadius(formValues[3]);

            saveGeneralSettings({
                adminsBypassProtectedAreas: Boolean(formValues[0]),
                showAreaHighlights: Boolean(formValues[1]),
                worldBorderEnabled: Boolean(formValues[2]),
                worldBorderRadius,
            });

            showMainMenu(
                viewer,
                "§aGeneral settings saved.\n\n" +
                    `§7Admins bypass protected areas: §f${formValues[0] ? "On" : "Off"}\n` +
                    `§7Show area highlights: §f${formValues[1] ? "On" : "Off"}\n` +
                    `§7World border: §f${formValues[2] ? "On" : "Off"}\n` +
                    `§7World border distance: §f${worldBorderRadius}`,
            );
        })
        .catch(() => {
            safeSendMessage(viewer, "§c[LilyPerm] Failed to open general settings.");
        });
}

function showNewProtectedAreaMenu(viewer) {
    const pos = getPlayerBlockPosition(viewer);
    const dimensionIndex = getDimensionIndex(viewer.dimension);
    const defaultPermissions = normalizePermissions({}, DEFAULT_NEW_AREA_PERMISSIONS);

    const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + "New Protected Area");

    textField(form, "Area Name", "Example: Spawn", "");
    textField(form, "First Position", "X Y Z", formatCoordinates(pos));
    toggle(form, "Set First Position To Me", false);
    textField(form, "Second Position", "X Y Z", formatCoordinates(pos));
    toggle(form, "Set Second Position To Me", false);

    toggle(form, "Area Enabled", true);
    toggle(form, "Highlight Protected Area", true);
    toggle(form, "Show Chat Warning", true);
    toggle(form, "Exclude Players in the feild bellow", false);
    textField(form, "Excluded Player :", "Example: @a[tag=!admin]", "");
    textField(form, "Custom Rejection Message", "Message shown when rejected", "§4you are not allowed to enter this area");

    dropdown(form, "Dimension", DIMENSION_LABELS, dimensionIndex);

    addPermissionToggles(form, defaultPermissions);

    form.show(viewer)
        .then(({ formValues, canceled }) => {
            if (canceled) return;

            const currentPos = getPlayerBlockPosition(viewer);

            const name = String(formValues[0] ?? "").trim() || "Protected Area";

            const pos1 = formValues[2] ? currentPos : parseCoordinates(formValues[1], null);

            const pos2 = formValues[4] ? currentPos : parseCoordinates(formValues[3], null);

            const enabled = Boolean(formValues[5]);
            const highlightEnabled = Boolean(formValues[6]);
            const showChatWarning = Boolean(formValues[7]);
            const excludePlayersEnabled = Boolean(formValues[8]);
            const excludedPlayerSelector = String(formValues[9] ?? "").trim() || "@a[tag=!admin]";
            const customRejectionMessage = String(formValues[10] ?? "").trim() || "§4you are not allowed to enter this area";
            const dimensionId = DIMENSION_IDS[formValues[11]] ?? "overworld";

            const permissions = readPermissionsFromFormValues(formValues, 12, defaultPermissions);

            if (!pos1 || !pos2) {
                menuReject(viewer, "§cInvalid coordinates. Use format: X Y Z", showNewProtectedAreaMenu);

                return;
            }

            addProtectedArea({
                id: createAreaId(),
                name,
                dimensionId,
                pos1,
                pos2,
                enabled,
                highlightEnabled,
                showChatWarning,
                excludePlayersEnabled,
                excludedPlayerSelector,
                customRejectionMessage,
                permissions,
                createdBy: viewer.name,
                createdAt: Date.now(),
            });

            showMainMenu(viewer, `§2Created protected area: §f${name}`);
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to create protected area.");
        });
}

function getAreaListButtonText(area) {
    const status = area.enabled ? "§2Enabled" : "§cDisabled";
    const highlight = area.highlightEnabled ? "§dHighlighted" : "§8No Highlight";
    const warning = area.showChatWarning ? "§6Warning" : "§8No Warning";

    return `§f${area.name}\n` + `§8${area.dimensionId} | ${status} | ${highlight} | ${warning}`;
}

function showProtectedAreaManager(viewer, error) {
    const areas = loadProtectedAreas();

    if (areas.length === 0) {
        menuReject(viewer, "§cNo protected areas exist yet.", showMainMenu);

        return;
    }

    const form = new ActionFormData()
        .title(CUSTOM_UI_ACTION_MEDIUM + "Protected Area Manager")
        .body(error ?? "§f§lSelect a protected area to edit or delete.");

    for (const area of areas) {
        form.button(customUiMainButton(getAreaListButtonText(area)), "textures/ui/icon_map");
    }

    form.show(viewer)
        .then(({ selection, canceled }) => {
            if (canceled) return;

            const area = areas[selection];
            if (!area) return;

            showProtectedAreaOptions(viewer, area.id);
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to open protected area manager.");
        });
}

function showProtectedAreaOptions(viewer, areaId, error) {
    const area = findProtectedArea(areaId);

    if (!area) {
        showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");

        return;
    }

    const bounds = getAreaBounds(area);

    const body =
        error ??
        `§fName: §f${area.name}\n` +
            `§fEnabled: §f${area.enabled ? "On" : "Off"}\n` +
            `§fHighlight: §f${area.highlightEnabled ? "On" : "Off"}\n` +
            `§fChat Warning: §f${area.showChatWarning ? "On" : "Off"}\n` +
            `§fDimension: §f${area.dimensionId}\n` +
            `§fBounds: §8${bounds.minX} ${bounds.minY} ${bounds.minZ} -> ${bounds.maxX} ${bounds.maxY} ${bounds.maxZ}\n\n` +
            `§7Exclude Players: §f${area.excludePlayersEnabled ? "On" : "Off"}\n` +
            `§7Exclude Selector: §f${area.excludedPlayerSelector ?? "@a[tag=!admin]"}\n` +
            `§7Reject Message: §f${area.customRejectionMessage ?? "§4you are not allowed to enter this area"}\n` +
            getPermissionSummary(area.permissions);

    const form = new ActionFormData();

    form.title(CUSTOM_UI_ACTION_MEDIUM + area.name);
    form.body(body);
    form.button(customUiMainButton("§eEdit Area"), "textures/ui/icon_book_writable");
    form.button(customUiMainButton("§4§lDelete Area"), "textures/ui/trash");
    form.button(customUiMainButton("§f§lBack"), "textures/ui/arrow_left");

    form.show(viewer)
        .then(({ selection, canceled }) => {
            if (canceled) return;

            switch (selection) {
                case 0:
                    showEditProtectedAreaMenu(viewer, areaId);
                    break;

                case 1:
                    showDeleteProtectedAreaMenu(viewer, areaId);
                    break;

                case 2:
                    showProtectedAreaManager(viewer);
                    break;
            }
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to open area options.");
        });
}

function showEditProtectedAreaMenu(viewer, areaId) {
    const area = findProtectedArea(areaId);

    if (!area) {
        showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");

        return;
    }

    const currentPos = getPlayerBlockPosition(viewer);
    const dimensionIndex = getDimensionIndex(area.dimensionId);
    const currentPermissions = normalizeStoredPermissions(area.permissions, DEFAULT_NEW_AREA_PERMISSIONS);

    const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + `Edit: ${area.name}`);

    textField(form, "Area Name", "Example: Spawn", area.name);
    textField(form, "First Position", "X Y Z", formatCoordinates(area.pos1));
    toggle(form, "Set First Position To Me", false);
    textField(form, "Second Position", "X Y Z", formatCoordinates(area.pos2));
    toggle(form, "Set Second Position To Me", false);

    toggle(form, "Area Enabled", area.enabled);
    toggle(form, "Highlight Protected Area", area.highlightEnabled);
    toggle(form, "Show Chat Warning", area.showChatWarning);
    toggle(form, "Exclude Players", area.excludePlayersEnabled);
    textField(form, "Excluded Player Selector", "Example: @a[tag=!admin]", area.excludedPlayerSelector ?? "@a[tag=!admin]");
    textField(
        form,
        "Custom Rejection Message",
        "Message shown when rejected",
        area.customRejectionMessage ?? "§4you are not allowed to enter this area",
    );

    dropdown(form, "Dimension", DIMENSION_LABELS, dimensionIndex);

    addPermissionToggles(form, currentPermissions);

    form.show(viewer)
        .then(({ formValues, canceled }) => {
            if (canceled) return;

            const name = String(formValues[0] ?? "").trim() || "Protected Area";

            const pos1 = formValues[2] ? currentPos : parseCoordinates(formValues[1], null);

            const pos2 = formValues[4] ? currentPos : parseCoordinates(formValues[3], null);

            const enabled = Boolean(formValues[5]);
            const highlightEnabled = Boolean(formValues[6]);
            const showChatWarning = Boolean(formValues[7]);
            const excludePlayersEnabled = Boolean(formValues[8]);
            const excludedPlayerSelector = String(formValues[9] ?? "").trim() || "@a[tag=!admin]";
            const customRejectionMessage = String(formValues[10] ?? "").trim() || "§4you are not allowed to enter this area";
            const dimensionId = DIMENSION_IDS[formValues[11]] ?? area.dimensionId;

            const permissions = readPermissionsFromFormValues(formValues, 12, currentPermissions);

            if (!pos1 || !pos2) {
                menuReject(viewer, "§cInvalid coordinates. Use format: X Y Z", (player, message) => {
                    showEditProtectedAreaMenu(player, areaId, message);
                });

                return;
            }

            updateProtectedArea(areaId, {
                name,
                pos1,
                pos2,
                dimensionId,
                enabled,
                highlightEnabled,
                showChatWarning,
                excludePlayersEnabled,
                excludedPlayerSelector,
                customRejectionMessage,
                permissions,
            });

            showProtectedAreaOptions(viewer, areaId, "§2Protected area updated.");
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to edit protected area.");
        });
}

function showDeleteProtectedAreaMenu(viewer, areaId) {
    const area = findProtectedArea(areaId);

    if (!area) {
        showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");

        return;
    }

    const form = new ActionFormData()
        .title(CUSTOM_UI_ACTION_MEDIUM + "§4§lDelete Protected Area")
        .body("§cConfirm deletion of your area:\n\n" + `§f${area.name}\n\n` + "§f§lThis action can't be undone.")
        .button(customUiMainButton("§4§lConfirm Delete"), "textures/ui/trash")
        .button(customUiMainButton("§f§lBack"), "textures/ui/arrow_left");

    form.show(viewer)
        .then(({ selection, canceled }) => {
            if (canceled) return;

            switch (selection) {
                case 0:
                    deleteProtectedArea(areaId);

                    if (loadProtectedAreas().length === 0) {
                        showMainMenu(viewer, `§2Deleted protected area: §f${area.name}`);
                    } else {
                        showProtectedAreaManager(viewer, `§2Deleted protected area: §f${area.name}`);
                    }

                    break;

                case 1:
                    showProtectedAreaOptions(viewer, areaId);
                    break;
            }
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to delete protected area.");
        });
}

function getDimensionByShortId(dimensionId) {
    try {
        return world.getDimension(normalizeDimensionId(dimensionId));
    } catch {
        return undefined;
    }
}

function getHighlightStep(bounds) {
    const sizeX = Math.max(1, bounds.maxX - bounds.minX + 1);
    const sizeY = Math.max(1, bounds.maxY - bounds.minY + 1);
    const sizeZ = Math.max(1, bounds.maxZ - bounds.minZ + 1);

    const longestEdge = Math.max(sizeX, sizeY, sizeZ);

    return Math.max(1, Math.ceil(longestEdge / AREA_HIGHLIGHT_MAX_POINTS_PER_EDGE));
}

function spawnAreaHighlightParticle(dimension, x, y, z) {
    const location = {
        x,
        y,
        z,
    };

    try {
        dimension.spawnParticle(AREA_HIGHLIGHT_PARTICLE, location);

        return;
    } catch {}

    try {
        dimension.runCommand(`particle ${AREA_HIGHLIGHT_PARTICLE} ${location.x} ${location.y} ${location.z}`);
    } catch {}
}

function drawParticleLine(dimension, from, to, step) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;

    const distance = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));

    const points = Math.max(1, Math.ceil(distance / step));

    for (let i = 0; i <= points; i++) {
        const t = i / points;

        spawnAreaHighlightParticle(dimension, from.x + dx * t, from.y + dy * t, from.z + dz * t);
    }
}

function drawHighlightedArea(area) {
    if (!area.enabled || !area.highlightEnabled) return;

    const dimension = getDimensionByShortId(area.dimensionId);
    if (!dimension) return;

    const bounds = area.bounds ?? getAreaBounds(area);
    const step = getHighlightStep(bounds);

    // WorldEdit-style outer cuboid corners.
    // max + 1 means the outline goes around the outside edge of the selected blocks.
    const minX = bounds.minX;
    const minY = bounds.minY;
    const minZ = bounds.minZ;

    const maxX = bounds.maxX + 1;
    const maxY = bounds.maxY + 1;
    const maxZ = bounds.maxZ + 1;

    const corners = {
        aaa: { x: minX, y: minY, z: minZ },
        baa: { x: maxX, y: minY, z: minZ },
        aba: { x: minX, y: maxY, z: minZ },
        bba: { x: maxX, y: maxY, z: minZ },

        aab: { x: minX, y: minY, z: maxZ },
        bab: { x: maxX, y: minY, z: maxZ },
        abb: { x: minX, y: maxY, z: maxZ },
        bbb: { x: maxX, y: maxY, z: maxZ },
    };

    // Bottom square.
    drawParticleLine(dimension, corners.aaa, corners.baa, step);
    drawParticleLine(dimension, corners.baa, corners.bab, step);
    drawParticleLine(dimension, corners.bab, corners.aab, step);
    drawParticleLine(dimension, corners.aab, corners.aaa, step);

    // Top square.
    drawParticleLine(dimension, corners.aba, corners.bba, step);
    drawParticleLine(dimension, corners.bba, corners.bbb, step);
    drawParticleLine(dimension, corners.bbb, corners.abb, step);
    drawParticleLine(dimension, corners.abb, corners.aba, step);

    // Vertical edges.
    drawParticleLine(dimension, corners.aaa, corners.aba, step);
    drawParticleLine(dimension, corners.baa, corners.bba, step);
    drawParticleLine(dimension, corners.aab, corners.abb, step);
    drawParticleLine(dimension, corners.bab, corners.bbb, step);
}

export function registerProtectedAreaHighlights() {
    if (protectedAreaHighlightLoopStarted) return;

    protectedAreaHighlightLoopStarted = true;

    system.runInterval(() => {
        const settings = loadGeneralSettings();

        if (!settings.showAreaHighlights) return;

        const areas = loadProtectedAreas();

        for (const area of areas) {
            drawHighlightedArea(area);
        }
    }, AREA_HIGHLIGHT_INTERVAL_TICKS);
}

export function openProtectedAreaSettingsMenu(player) {
    const key = getPlayerKey(player);

    if (openMenuPlayers.has(key)) return;

    openMenuPlayers.add(key);

    system.run(() => {
        try {
            showMainMenu(player);
        } catch {
            safeSendMessage(player, "§c<LilyPerm> Could not open protected area settings.");
        } finally {
            system.runTimeout(() => {
                openMenuPlayers.delete(key);
            }, 10);
        }
    });
}
