import { system } from "@minecraft/server";
import { CHAT_WARNING_COOLDOWN_TICKS } from "../../config.js";
import { getPlayerKey } from "../utils/player.js";

const chatWarningPlayersOnCooldown = new Set();

export function warnDeniedAction(player, permissions, customMessage) {
    if (!permissions?.showChatWarning) return;

    const key = getPlayerKey(player);
    const canSendChatMessage = !chatWarningPlayersOnCooldown.has(key);

    if (canSendChatMessage) {
        chatWarningPlayersOnCooldown.add(key);

        system.runTimeout(() => {
            chatWarningPlayersOnCooldown.delete(key);
        }, CHAT_WARNING_COOLDOWN_TICKS);
    }

    system.run(() => {
        try {
            player.playSound("note.bass", { volume: 0.5 });
        } catch {}

        if (!canSendChatMessage) return;

        try {
            player.sendMessage(String(customMessage ?? "§4you are not allowed to do that in this area"));
        } catch {}
    });
}

export function cancelProtectedAction(event, player, permissions) {
    event.cancel = true;
    warnDeniedAction(player, permissions);
}
