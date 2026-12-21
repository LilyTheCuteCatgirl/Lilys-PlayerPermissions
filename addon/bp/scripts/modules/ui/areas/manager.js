import { ActionFormData } from "@minecraft/server-ui";
import { getAreaBounds } from "../../areas/geometry.js";
import { findProtectedArea } from "../../areas/manager.js";
import { loadProtectedAreas } from "../../areas/storage.js";
import { safeSendMessage } from "../../utils/chat.js";
import { menuReject, CUSTOM_UI_ACTION_MEDIUM, customUiMainButton, getPermissionSummary } from "../forms.js";
import { showDeleteProtectedAreaMenu } from "./delete.js";
import { showEditProtectedAreaMenu } from "./edit.js";
import { showEnvironmentMenu } from "./environment.js";

function getAreaListButtonText(area) {
    const status = area.enabled ? "§2Enabled" : "§cDisabled";
    const highlight = area.highlightEnabled ? "§dHighlighted" : "§8No Highlight";
    const warning = area.showChatWarning ? "§6Warning" : "§8No Warning";

    return `§f${area.name}\n` + `§8${area.dimensionId} | ${status} | ${highlight} | ${warning}`;
}

export function createAreaManager(showMainMenu) {
    const navigation = { showMainMenu, showProtectedAreaManager, showProtectedAreaOptions };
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
                        showEditProtectedAreaMenu(viewer, areaId, navigation);
                        break;

                    case 1:
                        showEnvironmentMenu(viewer, areaId, navigation);
                        break;

                    case 2:
                        showDeleteProtectedAreaMenu(viewer, areaId, navigation);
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

    return showProtectedAreaManager;
}
