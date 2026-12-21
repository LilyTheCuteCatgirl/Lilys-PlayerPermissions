import { ModalFormData } from "@minecraft/server-ui";
import { loadPlayerPermissionSettings, savePlayerPermissionSettings } from "../settings/permissions.js";
import { safeSendMessage } from "../utils/chat.js";
import { CUSTOM_UI_MODAL_MEDIUM, addPermissionToggles, readPermissionsFromFormValues } from "./forms.js";

export function showPlayerPermissionSettingsMenu(viewer, showMainMenu, error) {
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
