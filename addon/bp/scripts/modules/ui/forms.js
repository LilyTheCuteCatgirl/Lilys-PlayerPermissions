import {
    PERMISSION_DEFINITIONS,
    ALLOW_ALL_PERMISSIONS,
    normalizeStoredPermissions,
    normalizePermissions,
} from "../permissions/definitions.js";
import { safePlaySound } from "../utils/chat.js";

// Custom UI compatibility codes.
// These do NOT create the UI by themselves; they only tell an active custom UI resource pack
// to render matching ActionFormData / ModalFormData screens with its custom layout.
export const CUSTOM_UI_ACTION_GRID = "§a§n§d§e§x§d§b§_§g§r§i§d§_§m§e§n§u§r";
export const CUSTOM_UI_ACTION_MEDIUM = "§a§n§d§e§x§d§b§_§m§e§d§i§u§m§_§l§o§n§g§_§f§o§r§m§r";
export const CUSTOM_UI_MODAL_MEDIUM = "§a§n§d§e§x§d§b§_§m§e§d§i§u§m§_§l§o§n§g§_§f§o§r§m§r";
const CUSTOM_UI_BUTTON_MAIN = "§a§n§d§e§x§d§b§_§m§o§r";

export function customUiMainButton(text) {
    return CUSTOM_UI_BUTTON_MAIN + text;
}

export function textField(form, label, placeholder, defaultValue = "") {
    return form.textField(label, placeholder, {
        defaultValue: String(defaultValue ?? ""),
    });
}

export function dropdown(form, label, items, defaultValueIndex = 0) {
    return form.dropdown(label, items, {
        defaultValueIndex,
    });
}

export function toggle(form, label, defaultValue = false) {
    return form.toggle(label, {
        defaultValue: Boolean(defaultValue),
    });
}

export function addPermissionToggles(form, permissions) {
    for (const definition of PERMISSION_DEFINITIONS) {
        toggle(form, `§cAllow ${definition.label}`, permissions[definition.key]);
    }
}

export function readPermissionsFromFormValues(formValues, startIndex, fallback = ALLOW_ALL_PERMISSIONS) {
    const permissions = {};

    for (let i = 0; i < PERMISSION_DEFINITIONS.length; i++) {
        const definition = PERMISSION_DEFINITIONS[i];

        permissions[definition.key] = Boolean(formValues[startIndex + i] ?? fallback[definition.key]);
    }

    return normalizeStoredPermissions(permissions, fallback);
}

export function getPermissionSummary(permissions) {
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

export function menuReject(viewer, reason, nextMenu) {
    safePlaySound(viewer, "note.bass");
    nextMenu(viewer, reason);
}
