// Preserve existing imports. Implementation lives under modules/.
export { PROTECTED_AREA_SETTINGS_ITEM_ID } from "./config.js";
export { loadPlayerPermissionSettings } from "./modules/settings/permissions.js";
export {
    hasPlayerExclusions,
    getProtectedAreaExclusionAtLocation,
    hasProtectedAreas,
    mayRestrictNearbyFire,
    getProtectedAreaPermissionsAtLocation,
} from "./modules/permissions/resolver.js";
export { getWorldBorderSettings, loadGeneralSettings } from "./modules/settings/general.js";
export { loadProtectedAreas } from "./modules/areas/storage.js";
export { isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu } from "./modules/ui/main.js";
export { registerProtectedAreaHighlights } from "./modules/areas/highlights.js";
