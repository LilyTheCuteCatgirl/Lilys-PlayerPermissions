export function safeSendMessage(player, message) {
    try {
        player?.sendMessage?.(message);
    } catch {}
}

export function safePlaySound(player, soundId) {
    try {
        player?.playSound?.(soundId);
    } catch {}
}
