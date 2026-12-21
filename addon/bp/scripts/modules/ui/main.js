import { system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { PROTECTED_AREA_SETTINGS_ITEM_ID } from "../../config.js";
import { isAdmin } from "../permissions/bypass.js";
import { safeSendMessage } from "../utils/chat.js";
import { getMenuPlayerKey } from "../utils/player.js";
import { showNewProtectedAreaMenu } from "./areas/create.js";
import { createAreaManager } from "./areas/manager.js";
import { CUSTOM_UI_ACTION_GRID, customUiMainButton } from "./forms.js";
import { showGeneralSettingsMenu } from "./generalSettings.js";
import { showPlayerPermissionSettingsMenu } from "./playerPermissions.js";

const openMenuPlayers = new Set();

const showProtectedAreaManager = createAreaManager(showMainMenu);

export function isProtectedAreaSettingsItem(itemStack) {
    try {
        return itemStack?.typeId === PROTECTED_AREA_SETTINGS_ITEM_ID;
    } catch {
        return false;
    }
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
                    showNewProtectedAreaMenu(viewer, showMainMenu);
                    break;

                case 1:
                    showProtectedAreaManager(viewer);
                    break;

                case 2:
                    showPlayerPermissionSettingsMenu(viewer, showMainMenu);
                    break;

                case 3:
                    showGeneralSettingsMenu(viewer, showMainMenu);
                    break;
            }
        })
        .catch(() => {
            safeSendMessage(viewer, "§c<LilyPerm> Failed to open the menu.");
        });
}

export function openProtectedAreaSettingsMenu(player) {
    const key = getMenuPlayerKey(player);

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
