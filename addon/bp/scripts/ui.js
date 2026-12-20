import { system, world } from "@minecraft/server";
import { createEnvironmentEvents, environmentMask, environmentRules } from "./environment.js";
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
let highlightedAreas;
let anyPlayerExclusions;
let activeGlobalPermissions;
let globalRestrictions;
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

function cachePlayerPermissions(permissions) {
    playerPermissionSettingsCache = normalizeStoredPermissions(permissions, ALLOW_ALL_PERMISSIONS);
    // Keep legacy fields in storage only. The live permission object is never
    // handed to an event handler directly.
    activeGlobalPermissions = normalizePermissions(playerPermissionSettingsCache);
    globalRestrictions = PERMISSION_DEFINITIONS.some(({ key }) => !activeGlobalPermissions[key]);
}

export function loadPlayerPermissionSettings() {
    if (playerPermissionSettingsCache) return playerPermissionSettingsCache;

    const raw = safeJsonParse(world.getDynamicProperty(PLAYER_PERMISSION_SETTINGS_PROPERTY), null);

    cachePlayerPermissions(raw?.permissions ?? raw);

    return playerPermissionSettingsCache;
}

function savePlayerPermissionSettings(permissions) {
    cachePlayerPermissions(permissions);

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

    // Leave the original record shape intact unless a protection is on.
    let environment;
    if (area.environment) {
        for (const { key } of environmentRules) {
            if (area.environment[key] === true) (environment ??= {})[key] = true;
        }
    }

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
        ...(environment ? { environment } : {}),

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

function compileSelector(selector) {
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

export function hasPlayerExclusions() {
    loadProtectedAreas();

    return anyPlayerExclusions;
}

export function getProtectedAreaExclusionAtLocation(player, dimension, location) {
    if (!player || !dimension || !location || !hasPlayerExclusions()) return undefined;

    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    if (!index.hasExclusions) return undefined;

    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);
    const candidates = areasAt(index, x, z);
    let checkedBypass = false;

    for (const { area, matches } of candidates) {
        if (!matches) continue;

        const bounds = area.bounds;
        if (!(x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY && z >= bounds.minZ && z <= bounds.maxZ))
            continue;

        if (!checkedBypass) {
            if (loadGeneralSettings().adminsBypassProtectedAreas && isAdmin(player)) return undefined;
            checkedBypass = true;
        }
        if (!matches(player)) continue;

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

    return Object.assign(normalized, { bounds: getAreaBounds(normalized) });
}

function removeRuntimeAreaData(area) {
    const { ...savedArea } = area;

    return savedArea;
}

// Index only X/Z. Exact checks below still include Y and both boundary
// blocks. A one-block margin includes fire on the other side of a cell edge.
const CELL_SIZE = 32;
const MAX_CELLS_PER_AREA = 64;
const MAX_MERGED_CELLS = 32;

function createAreaIndex() {
    return { all: [], wide: [], cells: new Map(), merged: new Map(), hasExclusions: false, restrictsFire: false, environment: 0 };
}

function indexArea(index, area) {
    const bounds = area.bounds;
    const entry = {
        area,
        order: index.all.length,
        environment: environmentMask(area.environment),
        denied: PERMISSION_DEFINITIONS.filter(({ key }) => !area.permissions[key]).map(({ key }) => key),
        matches: area.excludePlayersEnabled ? compileSelector(area.excludedPlayerSelector) : undefined,
    };
    index.all.push(entry);
    index.environment |= entry.environment;
    if (entry.matches) index.hasExclusions = true;
    if (!area.permissions.allowFire) index.restrictsFire = true;

    const minX = Math.floor((bounds.minX - 1) / CELL_SIZE);
    const maxX = Math.floor((bounds.maxX + 1) / CELL_SIZE);
    const minZ = Math.floor((bounds.minZ - 1) / CELL_SIZE);
    const maxZ = Math.floor((bounds.maxZ + 1) / CELL_SIZE);
    const count = (maxX - minX + 1) * (maxZ - minZ + 1);

    // Never allocate a world-sized grid or loop over unsafe coordinates.
    if (count > MAX_CELLS_PER_AREA || ![minX, maxX, minZ, maxZ].every(Number.isSafeInteger)) {
        index.wide.push(entry);

        return;
    }

    for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
            const key = x + "," + z;
            let cell = index.cells.get(key);
            if (!cell) {
                cell = [];
                index.cells.set(key, cell);
            }
            cell.push(entry);
        }
    }
}

function areasAt(index, x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return index.all;
    if (!index.cells.size) return index.wide;

    const key = Math.floor(x / CELL_SIZE) + "," + Math.floor(z / CELL_SIZE);
    const local = index.cells.get(key);
    if (!local) return index.wide;
    if (!index.wide.length) return local;

    // First matching exclusion wins. Keep saved order across the two lists.
    // Cache geometry only, never a player's permissions or selector result.
    let combined = index.merged.get(key);
    if (!combined) {
        combined = local.concat(index.wide).sort((a, b) => a.order - b.order);
        if (index.merged.size >= MAX_MERGED_CELLS) index.merged.delete(index.merged.keys().next().value);
        index.merged.set(key, combined);
    }

    return combined;
}

function rebuildProtectedAreaIndex() {
    protectedAreasByDimensionCache = {
        overworld: createAreaIndex(),
        nether: createAreaIndex(),
        the_end: createAreaIndex(),
    };
    highlightedAreas = [];
    anyPlayerExclusions = false;

    for (const area of protectedAreasCache) {
        if (!area.enabled) continue;
        if (area.excludePlayersEnabled) anyPlayerExclusions = true;
        if (area.highlightEnabled) highlightedAreas.push(area);
        indexArea(protectedAreasByDimensionCache[area.dimensionId], area);
    }
}

export function loadProtectedAreas() {
    if (protectedAreasCache) return protectedAreasCache;

    const raw = safeJsonParse(world.getDynamicProperty(PROTECTED_AREAS_PROPERTY), []);

    protectedAreasCache = Array.isArray(raw) ? raw.map(addRuntimeAreaData).filter(Boolean) : [];

    rebuildProtectedAreaIndex();

    return protectedAreasCache;
}

const syncEnvironment = createEnvironmentEvents(
    (dimension) => protectedAreasByDimensionCache[dimension.id.replace(/^minecraft:/, "")],
    areasAt,
);

function refreshEnvironment() {
    loadProtectedAreas();
    const { overworld, nether, the_end } = protectedAreasByDimensionCache;
    syncEnvironment(overworld.environment | nether.environment | the_end.environment);
}

world.afterEvents.worldLoad?.subscribe(refreshEnvironment);

function saveProtectedAreas(areas) {
    // Bedrock can reject an oversized property. Publish only a successful write.
    const next = areas.map(addRuntimeAreaData).filter(Boolean);
    world.setDynamicProperty(PROTECTED_AREAS_PROPERTY, JSON.stringify(next.map(removeRuntimeAreaData)));
    protectedAreasCache = next;
    rebuildProtectedAreaIndex();
    refreshEnvironment();
}

export function hasProtectedAreas() {
    if (loadProtectedAreas().length > 0) return true;
    loadPlayerPermissionSettings();

    return globalRestrictions;
}

// A conservative bounds check. If any of the seven positions could deny
// fire, the interaction still takes all original block snapshots.
export function mayRestrictNearbyFire(dimension, location) {
    if (!loadPlayerPermissionSettings().allowFire || !dimension || !location) return true;
    loadProtectedAreas();
    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    if (!index.restrictsFire) return false;

    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);

    for (const { area } of areasAt(index, x, z)) {
        if (area.permissions.allowFire) continue;

        const b = area.bounds;
        if (x + 1 < b.minX || x - 1 > b.maxX || y + 1 < b.minY || y - 1 > b.maxY || z + 1 < b.minZ || z - 1 > b.maxZ) continue;

        return true;
    }

    return false;
}

function findProtectedArea(areaId) {
    const areas = loadProtectedAreas();

    return areas.find((area) => area.id === areaId);
}

function addProtectedArea(area) {
    const areas = loadProtectedAreas();
    const normalized = addRuntimeAreaData(area);

    if (!normalized) return false;

    saveProtectedAreas([...areas, normalized]);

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

    const next = areas.slice();
    next[index] = normalized;
    saveProtectedAreas(next);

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

    loadProtectedAreas();
    const index = protectedAreasByDimensionCache[normalizeDimensionId(dimension)];
    const permissions = { ...activeGlobalPermissions, showChatWarning: false };
    const x = Math.floor(location.x);
    const y = Math.floor(location.y);
    const z = Math.floor(location.z);

    // If global rules allow everything, bypass only matters after an
    // exact hit. Check the live tag at most once for this query.
    const bypass = loadGeneralSettings().adminsBypassProtectedAreas;
    if (globalRestrictions && bypass && isAdmin(player)) return { ...ALLOW_ALL_PERMISSIONS, showChatWarning: false };

    let checkBypass = !globalRestrictions && bypass;

    for (const { area, denied } of areasAt(index, x, z)) {
        const bounds = area.bounds;
        if (x < bounds.minX || x > bounds.maxX || y < bounds.minY || y > bounds.maxY || z < bounds.minZ || z > bounds.maxZ) continue;
        if (checkBypass) {
            if (isAdmin(player)) return permissions;
            checkBypass = false;
        }
        if (area.showChatWarning) permissions.showChatWarning = true;
        // A global or overlapping denial always wins.
        for (const key of denied) permissions[key] = false;
    }

    return permissions;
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
            const dimensionId = DIMENSION_IDS[String(formValues[11])] ?? "overworld";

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
    form.button(customUiMainButton("§bEnvironment"), "textures/ui/icon_recipe_nature");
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
                    showEnvironmentMenu(viewer, areaId);
                    break;

                case 2:
                    showDeleteProtectedAreaMenu(viewer, areaId);
                    break;

                case 3:
                    showProtectedAreaManager(viewer);
                    break;
            }
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to open area options.");
        });
}

async function showEnvironmentMenu(viewer, areaId) {
    if (!isAdmin(viewer)) return;

    const area = findProtectedArea(areaId);
    if (!area) return showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");

    try {
        const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + "Environment | " + area.name);

        for (const { key, label, tooltip } of environmentRules) {
            form.toggle(label, { defaultValue: area.environment?.[key] === true, tooltip });
        }
        const { canceled, formValues } = await form.show(viewer);
        if (!isAdmin(viewer) || canceled) return;

        const current = findProtectedArea(areaId);
        if (!current) return showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");
        if (JSON.stringify(current) !== JSON.stringify(area)) {
            return showProtectedAreaOptions(viewer, areaId, "§eArea changed. Review it before saving again.");
        }

        const environment = {};

        for (const [i, rule] of environmentRules.entries()) {
            if (typeof formValues?.[i] !== "boolean")
                return showProtectedAreaOptions(viewer, areaId, "§cIncomplete form. No changes saved.");
            if (formValues[i]) environment[rule.key] = true;
        }
        if (environmentMask(current.environment) !== environmentMask(environment)) {
            if (!updateProtectedArea(areaId, { environment })) return showProtectedAreaManager(viewer, "§cArea unavailable.");
        }
        showProtectedAreaOptions(viewer, areaId, current.enabled ? "§2Environment settings saved." : "§eSettings saved. Area is disabled.");
    } catch {
        safeSendMessage(viewer, "§c<LilyPerm> Could not save environment settings. Check the area and available storage.");
    }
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
            const dimensionId = DIMENSION_IDS[String(formValues[11])] ?? area.dimensionId;

            const permissions = readPermissionsFromFormValues(formValues, 12, currentPermissions);

            if (!pos1 || !pos2) {
                menuReject(viewer, "§cInvalid coordinates. Use format: X Y Z", (player) => {
                    showEditProtectedAreaMenu(player, areaId);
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

        loadProtectedAreas();
        for (const area of highlightedAreas) drawHighlightedArea(area);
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
