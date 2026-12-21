import { ModalFormData } from "@minecraft/server-ui";
import {
    getPlayerBlockPosition,
    getDimensionIndex,
    formatCoordinates,
    DIMENSION_LABELS,
    parseCoordinates,
    DIMENSION_IDS,
} from "../../areas/geometry.js";
import { findProtectedArea, updateProtectedArea } from "../../areas/manager.js";
import { normalizeStoredPermissions, DEFAULT_NEW_AREA_PERMISSIONS } from "../../permissions/definitions.js";
import { trackAreaEdit } from "../../permissions/movement/exclusions.js";
import { safeSendMessage } from "../../utils/chat.js";
import {
    CUSTOM_UI_MODAL_MEDIUM,
    textField,
    toggle,
    dropdown,
    addPermissionToggles,
    readPermissionsFromFormValues,
    menuReject,
} from "../forms.js";

export function showEditProtectedAreaMenu(viewer, areaId, navigation) {
    const { showProtectedAreaManager, showProtectedAreaOptions } = navigation;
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

    trackAreaEdit(form.show(viewer))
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
                    showEditProtectedAreaMenu(player, areaId, navigation);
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
