export function safeJsonParse(value, fallback = null) {
    try {
        if (typeof value !== "string") return fallback;

        return JSON.parse(value);
    } catch {
        return fallback;
    }
}
