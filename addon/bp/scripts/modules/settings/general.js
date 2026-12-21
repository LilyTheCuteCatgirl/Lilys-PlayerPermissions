import { world } from "@minecraft/server";
import { safeJsonParse } from "../storage/json.js";

const GENERAL_SETTINGS_PROPERTY = "lilyperm:simpleGeneralSettings";

let generalSettingsCache;

export function normalizeWorldBorderRadius(value) {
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

export function saveGeneralSettings(settings) {
    generalSettingsCache = normalizeGeneralSettings(settings);

    world.setDynamicProperty(GENERAL_SETTINGS_PROPERTY, JSON.stringify(generalSettingsCache));
}
