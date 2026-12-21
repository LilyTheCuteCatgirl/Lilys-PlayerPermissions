import { ModalFormData } from "@minecraft/server-ui";
import {
    getPlayerBlockPosition,
    getDimensionIndex,
    formatCoordinates,
    DIMENSION_LABELS,
    parseCoordinates,
    DIMENSION_IDS,
} from "../../areas/geometry.js";
import { addProtectedArea } from "../../areas/manager.js";
import { createAreaId } from "../../areas/model.js";
import { normalizePermissions, DEFAULT_NEW_AREA_PERMISSIONS } from "../../permissions/definitions.js";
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

export function showNewProtectedAreaMenu(viewer, showMainMenu) {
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

    trackAreaEdit(form.show(viewer))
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
                menuReject(viewer, "§cInvalid coordinates. Use format: X Y Z", () => showNewProtectedAreaMenu(viewer, showMainMenu));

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
