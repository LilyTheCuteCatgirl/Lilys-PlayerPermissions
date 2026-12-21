// The masks are runtime-only. Worlds store just the enabled options by name.
export const TNT = 1;
export const MOB = 2;
export const OTHER = 4;
export const MONSTERS = 8;
export const ANIMALS = 16;
export const BLASTS = TNT | MOB | OTHER;
export const SPAWNS = MONSTERS | ANIMALS;

export const environmentRules = [
    { key: "tnt", bit: TNT, label: "Protect blocks from TNT", tooltip: "TNT and TNT minecarts. Blasts can still hurt entities." },
    {
        key: "mobBlasts",
        bit: MOB,
        label: "Protect blocks from mob blasts",
        tooltip: "Creepers, ghasts, withers and their explosive projectiles. Other mob behavior is unchanged.",
    },
    {
        key: "otherBlasts",
        bit: OTHER,
        label: "Protect blocks from other blasts",
        tooltip: "Includes unknown sources. Enable all three protections for every reported blast.",
    },
    {
        key: "monsters",
        bit: MONSTERS,
        label: "Block common monster spawns",
        tooltip: "Removes newly spawned vanilla monsters such as zombies, creepers and skeletons. Can include eggs and summons.",
    },
    {
        key: "animals",
        bit: ANIMALS,
        label: "Block common animal spawns",
        tooltip: "Removes new wild and farm animals such as cows, sheep and pigs. Can include eggs and summons. Breeding is allowed.",
    },
];

export function environmentMask(settings) {
    if (!settings) return 0;

    let mask = 0;

    for (const { key, bit } of environmentRules) if (settings[key] === true) mask |= bit;

    return mask;
}

export function vanilla(names) {
    return new Set(names.split(" ").map((name) => "minecraft:" + name));
}
