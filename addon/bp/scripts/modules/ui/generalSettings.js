import { ModalFormData } from "@minecraft/server-ui";
import { loadGeneralSettings, normalizeWorldBorderRadius, saveGeneralSettings } from "../settings/general.js";
import { safeSendMessage } from "../utils/chat.js";
import { CUSTOM_UI_MODAL_MEDIUM, toggle, textField } from "./forms.js";

export function showGeneralSettingsMenu(viewer, showMainMenu) {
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
