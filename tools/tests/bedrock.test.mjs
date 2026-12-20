import { after, before, test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { validate } from "../validate.mjs";

const origin = { x: 1, y: 65, z: 1 };
const area = {
    id: "spawn",
    name: "Spawn",
    dimensionId: "overworld",
    enabled: true,
    pos1: { x: 0, y: 50, z: 0 },
    pos2: { x: 5, y: 80, z: 5 },
    permissions: { allowBlockBreak: false, allowPvp: false, allowPressurePlates: false },
};
const properties = new Map([
    ["lilyperm:simpleProtectedAreas", JSON.stringify([area])],
    ["lilyperm:simpleGeneralSettings", JSON.stringify({ worldBorderEnabled: true, worldBorderRadius: 40 })],
]);
const callbacks = new Map();
const timers = [];
const scheduled = [];
const forms = [];
const commands = [];
let hooks;
let records;
let reads = 0;

function signal(key) {
    return {
        subscribe(fn) {
            const list = callbacks.get(key) ?? [];
            list.push(fn);
            callbacks.set(key, list);
        },
    };
}
function emit(name, fields) {
    const event = { cancel: false, ...fields };
    assert(callbacks.has(name), name);
    for (const fn of callbacks.get(name)) fn(event);

    return event.cancel;
}

const dimension = {
    id: "minecraft:overworld",
    getBlock() {
        reads++;
    },
    runCommand(value) {
        commands.push(value);
    },
    spawnParticle() {},
};
function player(id, admin = false) {
    return {
        id,
        name: id,
        typeId: "minecraft:player",
        hasTag: (tag) => admin && tag === "admin",
        dimension,
        location: { ...origin },
        sendMessage() {},
        playSound() {},
        getRotation: () => ({ x: 0, y: 0 }),
        teleport(pos) {
            this.location = pos;
        },
    };
}
const member = player("member");
const admin = player("operator", true);
const players = [member, admin];
const world = {
    beforeEvents: Object.fromEntries(
        [
            "playerInteractWithBlock",
            "playerPlaceBlock",
            "playerBreakBlock",
            "entityHurt",
            "playerInteractWithEntity",
            "itemUse",
            "entityItemPickup",
        ].map((name) => [name, signal(name)]),
    ),
    afterEvents: { playerSpawn: signal("playerSpawn") },
    getPlayers: () => players,
    getDynamicProperty: (key) => properties.get(key),
    getDimension: () => dimension,
};
const system = {
    runInterval(fn, every) {
        timers.push({ fn, every });
    },
    run(fn) {
        scheduled.push(fn);
    },
    runTimeout(fn) {
        scheduled.push(fn);
    },
};
class Form {
    title() {
        return this;
    }
    body() {
        return this;
    }
    button() {
        return this;
    }
    async show(viewer) {
        forms.push(viewer);

        return { canceled: true };
    }
}

function flush() {
    for (let i = 0; i < 10 && scheduled.length; i++) {
        for (const fn of scheduled.splice(0)) fn();
    }
    assert.equal(scheduled.length, 0);
}

before(async () => {
    globalThis.permissionsFixture = { world, system, Form };
    const modules = new Map([
        ["@minecraft/server", "export const {world,system}=globalThis.permissionsFixture; export const BlockPermutation={},SignSide={}"],
        ["@minecraft/server-ui", "const {Form}=globalThis.permissionsFixture; export {Form as ActionFormData, Form as ModalFormData}"],
    ]);
    hooks = registerHooks({
        resolve(name, context, next) {
            if (!modules.has(name)) return next(name, context);

            return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(modules.get(name)) };
        },
    });
    await import("../../addon/bp/scripts/main.js");
    records = (await import("../../addon/bp/scripts/AUTOMOD_LIST.js")).AUTOMOD_LIST;
});
after(() => {
    hooks?.deregister();
    delete globalThis.permissionsFixture;
});

test("The public pack has only the two Bedrock API dependencies", () => {
    const { manifest } = validate();
    assert.deepEqual(manifest.dependencies.map((dep) => dep.module_name).sort(), ["@minecraft/server", "@minecraft/server-ui"]);
});

test("Public moderation list is empty and joining never triggers moderation commands", () => {
    assert.equal(records.length, 0, "Remove private records before publishing");
    emit("playerSpawn", { player: member, initialSpawn: true });
    flush();
    assert.equal(commands.length, 0);
});

test("The settings item opens a menu only for an admin", () => {
    const itemStack = { typeId: "lilyperm:protected_area_settings" };

    for (const source of players) {
        emit("itemUse", { source, itemStack });
        flush();
    }
    assert.deepEqual(forms, [admin]);
});

test("Spawn protection honors the area bounds and admin bypass", () => {
    const block = { dimension, typeId: "minecraft:stone", location: origin };
    assert(emit("playerBreakBlock", { player: member, block }));
    assert(!emit("playerBreakBlock", { player: admin, block }));
    assert(!emit("playerBreakBlock", { player: member, block: { ...block, location: { ...origin, x: 6 } } }));
    assert(emit("entityHurt", { hurtEntity: admin, damageSource: { damagingEntity: member } }));
});

test("World border applies without polling blocks under players", () => {
    const beforeReads = reads;
    const visitor = player("visitor");
    visitor.location.x = 100;
    players.push(visitor);
    try {
        for (let tick = 1; tick <= 40; tick++) {
            for (const timer of timers) if (tick % timer.every === 0) timer.fn();
        }
        assert.equal(visitor.location.x, 39.65);
        assert.equal(reads, beforeReads);
    } finally {
        players.pop();
    }
});
