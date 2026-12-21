import { ModalFormData } from "@minecraft/server-ui";
import { findProtectedArea, updateProtectedArea } from "../../areas/manager.js";
import { isAdmin } from "../../permissions/bypass.js";
import { environmentRules, environmentMask } from "../../permissions/environment/definitions.js";
import { safeSendMessage } from "../../utils/chat.js";
import { CUSTOM_UI_MODAL_MEDIUM } from "../forms.js";

export async function showEnvironmentMenu(viewer, areaId, { showProtectedAreaManager, showProtectedAreaOptions }) {
    if (!isAdmin(viewer)) return;

    const area = findProtectedArea(areaId);
    if (!area) return showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");

    try {
        const form = new ModalFormData().title(CUSTOM_UI_MODAL_MEDIUM + "Environment | " + area.name);

        for (const { key, label, tooltip } of environmentRules) {
            form.toggle(label, { defaultValue: area.environment?.[key] === true, tooltip });
        }
        const { canceled, formValues } = await form.show(viewer);
        if (!isAdmin(viewer) || canceled) return;

        const current = findProtectedArea(areaId);
        if (!current) return showProtectedAreaManager(viewer, "§cThat protected area no longer exists.");
        if (JSON.stringify(current) !== JSON.stringify(area)) {
            return showProtectedAreaOptions(viewer, areaId, "§eArea changed. Review it before saving again.");
        }

        const environment = {};

        for (const [i, rule] of environmentRules.entries()) {
            if (typeof formValues?.[i] !== "boolean")
                return showProtectedAreaOptions(viewer, areaId, "§cIncomplete form. No changes saved.");
            if (formValues[i]) environment[rule.key] = true;
        }
        if (environmentMask(current.environment) !== environmentMask(environment)) {
            if (!updateProtectedArea(areaId, { environment })) return showProtectedAreaManager(viewer, "§cArea unavailable.");
        }
        showProtectedAreaOptions(viewer, areaId, current.enabled ? "§2Environment settings saved." : "§eSettings saved. Area is disabled.");
    } catch {
        safeSendMessage(viewer, "§c<LilyPerm> Could not save environment settings. Check the area and available storage.");
    }
}
