import { ActionFormData } from "@minecraft/server-ui";
import { findProtectedArea, deleteProtectedArea } from "../../areas/manager.js";
import { loadProtectedAreas } from "../../areas/storage.js";
import { safeSendMessage } from "../../utils/chat.js";
import { CUSTOM_UI_ACTION_MEDIUM, customUiMainButton } from "../forms.js";

export function showDeleteProtectedAreaMenu(viewer, areaId, { showMainMenu, showProtectedAreaManager, showProtectedAreaOptions }) {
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
