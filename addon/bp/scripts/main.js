import { world, system } from "@minecraft/server";
import { registerCheaterList } from "./AUTOMOD_LIST.js";
import { registerProtectedAreaHighlights } from "./modules/areas/highlights.js";
import { registerBlockBreaking } from "./modules/permissions/blocks/breaking.js";
import { registerBlockInteractions } from "./modules/permissions/blocks/interactions.js";
import { registerBlockPlacement } from "./modules/permissions/blocks/placing.js";
import { registerEntityDamage } from "./modules/permissions/entities/damage.js";
import { registerEntityInteractions } from "./modules/permissions/entities/interactions.js";
import { registerItemPickup } from "./modules/permissions/items/pickup.js";
import { registerItemUse } from "./modules/permissions/items/usage.js";
import { registerPlayerExclusionProtection } from "./modules/permissions/movement/exclusions.js";
import { registerWorldBorderProtection } from "./modules/permissions/movement/worldBorder.js";
import { isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu } from "./ui.js";

registerProtectedAreaHighlights();
registerPlayerExclusionProtection();
registerCheaterList();
registerWorldBorderProtection();

/**
 * Small startup message.
 */
world.afterEvents.playerSpawn.subscribe((ev) => {
    if (!ev.initialSpawn) return;

    system.runTimeout(() => {
        try {
            ev.player.sendMessage(
                "§d§l<lily's Player Permissions v1.3.0> Scripts have loaded! \n" +
                    "§bDiscord: §9https://discord.gg/mVJmmAuQeX \n" +
                    "§rremember to use the Protected Area Settings item!",
            );
        } catch {}
    }, 10);
});

registerBlockInteractions(isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu);
registerBlockPlacement();
registerBlockBreaking();
registerEntityDamage();
registerEntityInteractions();
registerItemUse(isProtectedAreaSettingsItem, openProtectedAreaSettingsMenu);
registerItemPickup();
