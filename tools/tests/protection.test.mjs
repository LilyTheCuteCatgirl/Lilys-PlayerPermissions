import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

const areaKey = "lilyperm:simpleProtectedAreas";
const base = {
    enabled: true,
    dimensionId: "overworld",
    excludePlayersEnabled: true,
    excludedPlayerSelector: "@a[tag=!member,type=minecraft:player]",
    pos1: { x: -32, y: 60, z: 0 },
    pos2: { x: -30, y: 68, z: 2 },
    permissions: { disableBlockBreak: true, allowPvp: true, allowItemUse: false, allowPressurePlates: false },
};
const areas = [
    { ...base, id: "disabled", enabled: false },
    { ...base, id: "local", pos1: base.pos2, pos2: base.pos1, showChatWarning: true },
    {
        ...base,
        id: "large",
        pos1: { x: -30000000, y: 60, z: -30000000 },
        pos2: { x: 30000000, y: 68, z: 30000000 },
        excludedPlayerSelector: "@a[tag=blocked]",
        permissions: { allowBlockBreak: true, allowFire: true, allowPvp: false, allowLiquids: true, allowBlockPlace: true },
    },
    { ...base, id: "end", dimensionId: "minecraft:the_end", excludedPlayerSelector: "@a[unsupported=value]" },
];

test("Protection index and multiplayer events", async (t) => {
    const props = new Map([[areaKey, JSON.stringify(areas)]]);
    const players = [];
    const handlers = {};
    const timers = new Map();
    const tasks = [];
    const blocks = new Map();
    const answers = [];
    let reads = 0;
    let tagReads = 0;
    let propertyReads = 0;
    const dimension = {
        id: "minecraft:overworld",
        getBlock({ x, y, z }) {
            reads++;

            return blocks.get([x, y, z].join());
        },
    };
    const pos = (x, y = 64, z = 1) => ({ x, y, z });
    const makePlayer = (name) => ({
        id: name,
        name,
        typeId: "minecraft:player",
        dimension,
        location: pos(5),
        tags: new Set(),
        hasTag(tag) {
            tagReads++;

            return this.tags.has(tag);
        },
        teleport(location, options) {
            this.location = location;
            this.dimension = options.dimension;
        },
        sendMessage() {},
        playSound() {},
    });
    function block(location, typeId = "minecraft:stone") {
        const b = {
            location,
            dimension,
            typeId,
            permutation: { type: { id: typeId } },
            setPermutation(p) {
                this.typeId = p.type.id;
            },
            getComponent() {},
        };
        blocks.set([location.x, location.y, location.z].join(), b);

        return b;
    }
    const beforeEvents = new Proxy(
        {},
        {
            get: (_, key) => ({
                subscribe(fn) {
                    handlers[key] = fn;
                },
            }),
        },
    );
    const world = {
        beforeEvents,
        afterEvents: { playerSpawn: { subscribe() {} } },
        getPlayers: () => players,
        getDynamicProperty(key) {
            propertyReads++;

            return props.get(key);
        },
        setDynamicProperty: (key, value) => props.set(key, value),
    };
    const system = {
        runInterval: (fn, delay) => timers.set(delay, fn),
        run: (fn) => tasks.push({ fn, delay: 1 }),
        runTimeout: (fn, delay) => tasks.push({ fn, delay }),
    };
    function flush() {
        for (const { fn } of tasks.splice(0).sort((a, b) => a.delay - b.delay)) fn();
    }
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
        toggle() {
            return this;
        }
        dropdown() {
            return this;
        }
        textField() {
            return this;
        }
        async show() {
            return answers.shift() ?? { canceled: true };
        }
    }
    const BlockPermutation = {
        resolve(id) {
            if (!["minecraft:stone", "minecraft:air"].includes(id)) throw Error("Not a block");

            return { type: { id } };
        },
    };
    globalThis.fixture = { world, system, Form, BlockPermutation };
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name === "@minecraft/server")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const {world,system,BlockPermutation}=globalThis.fixture;export const SignSide={}",
                };
            if (name === "@minecraft/server-ui")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const ActionFormData=globalThis.fixture.Form,ModalFormData=globalThis.fixture.Form",
                };

            return next(name, context);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.fixture;
    });
    await import("../../addon/bp/scripts/main.js");
    const ui = await import("../../addon/bp/scripts/ui.js");
    const permissions = ui.getProtectedAreaPermissionsAtLocation;
    const exclusion = ui.getProtectedAreaExclusionAtLocation;
    const move = timers.get(1);
    const visitor = makePlayer("visitor");
    const admin = makePlayer("admin");
    admin.tags.add("admin");
    function interact(clicked, item, blockFace = "East") {
        const e = { player: visitor, block: clicked, blockFace, itemStack: item ? { typeId: "minecraft:" + item } : undefined };
        handlers.playerInteractWithBlock(e);

        return !!e.cancel;
    }
    async function menu(selection, formValues) {
        answers.push({ selection }, { formValues });
        ui.openProtectedAreaSettingsMenu(admin);
        flush();
        for (let i = 0; i < 5; i++) await Promise.resolve();
        flush();
        assert.equal(answers.length, 0);
    }
    await t.test("Negative cells, reversed corners, wide areas, legacy keys and live tags", () => {
        const loc = pos(-32);
        visitor.tags.add("blocked");
        assert.equal(exclusion(visitor, dimension, loc).areaId, "local");
        const values = permissions(visitor, dimension, loc);
        assert.equal(values.allowBlockBreak, false);
        assert.equal(values.allowPvp, false);
        assert.equal(values.showChatWarning, true);
        assert.equal(permissions(visitor, dimension, pos(-32.01)).allowBlockBreak, true);
        assert.equal(permissions(visitor, dimension, pos(-29.01)).allowBlockBreak, false);
        assert.equal(permissions(visitor, dimension, pos(-32, 69)).allowBlockBreak, true);
        visitor.tags.add("member");
        assert.equal(exclusion(visitor, dimension, loc).areaId, "large");
        assert.equal(exclusion(visitor, { id: "the_end" }, loc), undefined);
        visitor.tags.add("admin");
        assert.equal(exclusion(visitor, dimension, loc), undefined);
        assert.equal(permissions(visitor, dimension, loc).allowPvp, true);
        visitor.tags.clear();
    });
    await t.test("Precise last safe positions stay separate and are rechecked every tick", () => {
        const other = makePlayer("other");
        players.push(visitor, other);
        visitor.location = pos(-33.875);
        other.location = pos(6.75);
        move();
        visitor.location.x = -33.125;
        move();
        visitor.location = pos(-32);
        other.location = pos(-31);
        other.tags.add("member");
        move();
        assert.deepEqual(visitor.location, pos(-33.125));
        assert.deepEqual(other.location, pos(-31));
        other.tags.clear();
        move();
        assert.equal(other.location.x, -32.35);
        players.length = 0;
        flush();
    });
    await t.test("No irrelevant fire scans or tag reads for distant exclusion checks", () => {
        players.push(...Array.from({ length: 40 }, (_, i) => makePlayer("player" + i)));
        for (const p of players) p.location = pos(123, 120);
        tagReads = 0;
        const before = propertyReads;

        for (let i = 0; i < 100; i++) move();
        assert.equal(tagReads, 0);
        assert.equal(propertyReads, before);
        players.length = 0;
        reads = 0;
        const far = block(pos(120));

        for (let i = 0; i < 50; i++) assert.equal(interact(far), false);
        assert.equal(reads, 0);
    });
    await t.test("All faces remain protected across a cell edge, including delayed fire restoration", () => {
        const center = block(pos(-33));
        const fire = block(pos(-32), "minecraft:soul_fire");
        reads = 0;
        assert(interact(center));
        assert.equal(reads, 7);
        assert.deepEqual(
            tasks
                .filter((job) => job.delay >= 4)
                .map((job) => job.delay)
                .filter((delay) => delay <= 8),
            [4, 5, 8],
        );
        fire.typeId = "minecraft:air";
        flush();
        assert.equal(fire.typeId, "minecraft:soul_fire");
        for (const [face, outside, inside] of [
            ["West", pos(-29), pos(-30)],
            ["Up", pos(-31, 59), pos(-31, 60)],
            ["Down", pos(-31, 69), pos(-31, 68)],
            ["North", pos(-31, 64, 3), pos(-31, 64, 2)],
            ["South", pos(-31, 64, -1), pos(-31, 64, 0)],
        ]) {
            blocks.clear();
            const candle = block(inside, "minecraft:red_candle");
            assert(interact(block(outside), undefined, face), face);
            candle.typeId = "minecraft:air";
            flush();
            assert.equal(candle.typeId, "minecraft:red_candle");
        }
        blocks.clear();
        for (const item of ["flint_and_steel", "water_bucket", "cow_spawn_egg", "stone"]) {
            assert(interact(center, item), item);
            flush();
        }
    });
    await t.test("Admin saves refresh geometry, globals and bypass immediately without storing the index", async () => {
        await menu(0, ["New", "128 60 0", false, "129 70 5", false, true, false, true, true, "@a[name=Visitor]", "Stop", 0]);
        const saved = JSON.parse(props.get(areaKey));
        assert.equal(saved.length, areas.length + 1);
        assert.equal(saved[1].permissions.allowPressurePlates, false);
        assert.deepEqual(Object.keys(saved.at(-1)).sort(), Object.keys(saved[1]).sort());
        assert.equal(exclusion(visitor, dimension, pos(128)).areaName, "New");
        assert.equal(permissions(visitor, dimension, pos(128)).allowBlockBreak, false);
        assert.equal(permissions(visitor, dimension, pos(799)).allowBlockBreak, true);
        await menu(2, [false, ...Array(17).fill(true)]);
        assert.equal(permissions(visitor, dimension, pos(799)).allowBlockBreak, false);
        assert.equal(permissions(admin, dimension, pos(799)).allowBlockBreak, true);
        await menu(3, [false, false, false, "20000"]);
        assert.equal(permissions(admin, dimension, pos(799)).allowBlockBreak, false);
        assert.equal(exclusion(admin, dimension, pos(-32)).areaId, "local");
    });
});
