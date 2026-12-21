import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const key = "lilyperm:simpleProtectedAreas";
const pos = (x, y = 64, z = 0) => ({ x, y, z });
const dimension = { id: "minecraft:overworld" };
const first = {
    id: "spawn",
    name: "Spawn",
    enabled: true,
    dimensionId: "overworld",
    pos1: pos(-30, 70, 2),
    pos2: pos(-32, 60, -1),
    permissions: { allowPressurePlates: false, allowBlockBreak: true },
    excludePlayersEnabled: true,
    excludedPlayerSelector: "@a[tag=ban]",
};
const defaults = [false, false, false, false, false];

function eventSignal() {
    const listeners = new Set();

    return {
        subscribe(fn) {
            assert(!listeners.has(fn));
            listeners.add(fn);

            return fn;
        },
        unsubscribe(fn) {
            assert(listeners.delete(fn));
        },
        fire(event) {
            for (const fn of listeners) fn(event);
        },
        count: () => listeners.size,
    };
}

async function setup(t, areas = [first]) {
    const state = { stored: JSON.stringify(areas), reads: 0, writes: 0, fail: false };
    const explosion = eventSignal();
    const entitySpawn = eventSignal();
    const worldLoad = eventSignal();
    const world = {
        afterEvents: { entitySpawn, worldLoad },
        beforeEvents: { explosion },
        getDynamicProperty(id) {
            state.reads++;

            return id === key ? state.stored : undefined;
        },
        setDynamicProperty(id, value) {
            assert.equal(id, key);
            if (state.fail) throw Error("Full");
            state.writes++;
            state.stored = value;
        },
    };
    const messages = [];
    const admin = {
        location: pos(1),
        dimension,
        id: "op",
        admin: true,
        hasTag(tag) {
            return this.admin && tag === "admin";
        },
        sendMessage(text) {
            messages.push(text);
        },
    };
    const answers = [];
    const forms = [];
    class Form {
        buttons = [];
        toggles = [];
        title(title) {
            this.name = title;

            return this;
        }
        body() {
            return this;
        }
        button(text) {
            this.buttons.push(text);

            return this;
        }
        textField() {
            return this;
        }
        dropdown() {
            return this;
        }
        toggle(text, options) {
            this.toggles.push({ text, ...options });

            return this;
        }
        async show() {
            forms.push(this);
            const next = answers.shift();

            return typeof next === "function" ? next() : (next ?? { canceled: true });
        }
    }
    const system = {
        run(fn) {
            fn();
        },
        runTimeout(fn) {
            fn();
        },
    };
    globalThis.environmentFixture = { Form, system, world };
    const hooks = registerHooks({
        resolve(name, context, next) {
            let code;
            // Isolate every module in this simulated world, including its subscriptions and caches.
            if (name.startsWith(".") && name.endsWith(".js")) return next(name + "?" + encodeURIComponent(t.name), context);
            if (name === "@minecraft/server") code = "export const {world,system}=globalThis.environmentFixture";
            else if (name === "@minecraft/server-ui")
                code = "const {Form}=globalThis.environmentFixture;export {Form as ActionFormData,Form as ModalFormData}";
            else return next(name, context);

            return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(code) + "#" + encodeURIComponent(t.name) };
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.environmentFixture;
    });
    const ui = await import("../../addon/bp/scripts/ui.js?" + encodeURIComponent(t.name));
    worldLoad.fire({});
    async function menu(index, button, response, extra = [], viewer = admin) {
        forms.length = 0;
        answers.push({ selection: 1 }, { selection: index }, { selection: button }, response, ...extra);
        ui.openProtectedAreaSettingsMenu(viewer);
        for (let i = 0; i < 24; i++) await Promise.resolve();
        assert.equal(answers.length, 0);
        assert.match(forms[2].buttons[button], [/Edit Area/, /Environment/, /Delete Area/][button]);

        return forms[3];
    }
    async function configure(values, index = 0) {
        return menu(index, 1, { formValues: values });
    }
    function blast(id, points, dim = dimension, cancel = false) {
        const blocks = points.map((location) => ({ location }));
        let reads = 0;
        let writes = 0;
        let result = blocks;
        const event = {
            dimension: dim,
            cancel,
            source: id ? { typeId: "minecraft:" + id, location: pos(99) } : undefined,
            getImpactedBlocks() {
                reads++;

                return blocks;
            },
            setImpactedBlocks(next) {
                writes++;
                result = next;
            },
        };
        explosion.fire(event);
        assert.equal(event.cancel, cancel);
        assert(writes <= 1);
        assert(result.every((block) => blocks.includes(block)));

        return { points: result.map((block) => block.location), reads, writes };
    }
    function spawn(id, location = pos(-31), cause = "Spawned", extra = {}) {
        let removed = 0;
        const entity = {
            typeId: id.includes(":") ? id : "minecraft:" + id,
            dimension,
            location,
            isValid: true,
            nameTag: "",
            getTags: () => [],
            getDynamicPropertyIds: () => [],
            hasComponent: () => false,
            getComponent: () => undefined,
            remove() {
                removed++;
            },
            ...extra,
        };
        entitySpawn.fire({ cause, entity });

        return removed;
    }

    return { state, explosion, entitySpawn, menu, configure, blast, spawn, admin, ui, messages, worldLoad };
}

test("Old worlds start with zero environment listeners and writes. Saving uses the classic five-toggle submenu", async (t) => {
    const f = await setup(t);
    assert.equal(f.explosion.count() + f.entitySpawn.count(), 0);
    const original = f.state.stored;
    const form = await f.configure(defaults);
    assert.match(form.name, /Environment/);
    assert.deepEqual(
        form.toggles.map((x) => x.defaultValue),
        defaults,
    );
    assert.equal(f.state.stored, original);
    assert.equal(f.state.writes, 0);
    await f.configure([true, false, false, false, false]);
    assert.equal(f.explosion.count(), 1);
    assert.equal(f.entitySpawn.count(), 0);
    const saved = JSON.parse(f.state.stored)[0];
    assert.deepEqual(saved.environment, { tnt: true });
    assert.equal(saved.permissions.allowPressurePlates, false);
    assert.equal(saved.excludePlayersEnabled, true);
    const checked = await f.configure([false, false, false, false, true]);
    assert.equal(checked.toggles[0].defaultValue, true);
    assert.equal(f.explosion.count(), 0);
    assert.equal(f.entitySpawn.count(), 1);
    await f.configure(defaults);
    assert.equal(f.entitySpawn.count(), 0);
    assert(!("environment" in JSON.parse(f.state.stored)[0]));
});

test("Cross-boundary TNT only filters protected blocks on the correct dimension and height", async (t) => {
    const f = await setup(t, [{ ...first, environment: { tnt: true } }]);
    const outside = [pos(-33), pos(-29), pos(-31, 59), pos(-31, 71), pos(-31, 64, -2), pos(-31, 64, 3)];
    const inside = [first.pos1, pos(-31), first.pos2];
    const mixed = [outside[0], ...inside, ...outside.slice(1)];
    assert.deepEqual(f.blast("tnt", mixed), { points: outside, reads: 1, writes: 1 });
    assert.deepEqual(f.blast("tnt_minecart", inside).points, []);
    assert.equal(f.blast("tnt", outside).writes, 0);
    assert.equal(f.blast("tnt", inside, { id: "minecraft:nether" }).reads, 0);
    assert.equal(f.blast("tnt", inside, dimension, true).reads, 0);
    for (const id of ["creeper", "ender_crystal", undefined]) assert.equal(f.blast(id, inside).reads, 0);
});

test("World load, overlapping areas, source-less explosions, huge regions and disabled areas", async (t) => {
    const f = await setup(t, [
        { ...first, environment: { mobBlasts: true } },
        { ...first, id: "large", pos1: pos(-30000000, 62, -100), pos2: pos(30000000, 66, 100), environment: { otherBlasts: true } },
        { ...first, id: "paused", enabled: false, environment: { tnt: true, animals: true } },
    ]);
    f.worldLoad.fire({});
    assert.equal(f.explosion.count(), 1);
    assert.equal(f.entitySpawn.count(), 0);
    for (const id of ["creeper", "ghast", "fireball", "wither", "wither_skull", "wither_skull_dangerous"]) {
        assert.deepEqual(f.blast(id, [pos(-31), pos(200)]).points, [pos(200)]);
    }
    assert.equal(f.blast("tnt", [pos(-31)]).reads, 0);
    for (const id of [undefined, "ender_crystal"]) assert.deepEqual(f.blast(id, [pos(-31), pos(200), pos(-31, 67)]).points, [pos(-31, 67)]);
});

test("Only selected Spawned mobs are removed. Other entities, pets and births survive", async (t) => {
    const f = await setup(t, [{ ...first, environment: { monsters: true } }]);

    for (const id of ["zombie", "creeper", "skeleton"]) assert.equal(f.spawn(id, pos(-29.1)), 1);
    assert.equal(f.spawn("zombie", pos(-32.01)), 0);
    assert.equal(f.spawn("zombie", pos(-31, 71)), 0);
    for (const cause of ["Born", "Loaded", "Event", "Transformed", "Unknown"]) assert.equal(f.spawn("zombie", pos(-31), cause), 0);
    for (const id of ["cow", "pig", "item", "villager_v2", "player", "cat", "wolf", "armor_stand", "wither", "pillager", "lily:zombie"])
        assert.equal(f.spawn(id), 0);
    await f.configure([false, false, false, false, true]);
    assert.equal(f.spawn("zombie"), 0);
    assert.equal(f.spawn("sheep"), 1);
    assert.equal(f.spawn("cow", pos(-31), "Born"), 0);
    for (const extra of [
        { isValid: false },
        { dimension: { id: "minecraft:the_end" } },
        { nameTag: "Pet" },
        { getTags: () => ["keep"] },
        { getDynamicPropertyIds: () => ["data"] },
        { hasComponent: () => true },
        { getComponent: () => ({ isLeashed: true }) },
        { getComponent: () => ({ getRiders: () => [{}] }) },
        {
            getTags() {
                throw Error("gone");
            },
        },
    ]) {
        assert.equal(f.spawn("pig", pos(-31), "Spawned", extra), 0);
    }
});

test("Ordinary edits, pause, re-enable, relocation and deletion resync the active listeners", async (t) => {
    const f = await setup(t, [{ ...first, environment: { monsters: true, tnt: true } }]);
    const edit = (enabled) =>
        f.menu(0, 0, { formValues: ["Moved", "10 60 0", false, "15 70 2", false, enabled, false, false, false, "", "", 1] });
    await edit(false);
    assert.equal(f.explosion.count() + f.entitySpawn.count(), 0);
    await edit(true);
    assert.equal(f.explosion.count() + f.entitySpawn.count(), 2);
    assert.equal(f.spawn("zombie"), 0);
    assert.equal(f.spawn("zombie", pos(12), "Spawned", { dimension: { id: "minecraft:nether" } }), 1);
    await f.menu(0, 2, { selection: 0 });
    assert.deepEqual(JSON.parse(f.state.stored), []);
    assert.equal(f.explosion.count() + f.entitySpawn.count(), 0);
});

test("Cancel, incomplete answers, lost admin access and rejected writes never turn rules on", async (t) => {
    const f = await setup(t);
    await f.menu(0, 1, { canceled: true });
    await f.configure([true]);
    await f.menu(0, 1, () => {
        f.admin.admin = false;

        return { formValues: defaults.map(() => true) };
    });
    f.admin.admin = true;
    f.state.fail = true;
    await f.configure(defaults.map(() => true));
    assert.equal(f.state.writes, 0);
    assert.equal(f.messages.length, 1);
    assert.equal(f.explosion.count() + f.entitySpawn.count(), 0);
    assert(!f.ui.loadProtectedAreas()[0].environment);
});

test("Unrelated spawn bursts skip coordinates and storage, unrelated blasts skip impacted blocks", async (t) => {
    const f = await setup(t, [{ ...first, environment: { monsters: true, mobBlasts: true } }]);
    const reads = f.state.reads;
    let locations = 0;
    const item = {
        typeId: "minecraft:item",
        get location() {
            locations++;

            return pos(-31);
        },
    };

    for (let i = 0; i < 10000; i++) f.entitySpawn.fire({ cause: "Spawned", entity: item });
    assert.equal(locations, 0);
    for (let i = 0; i < 500; i++) assert.equal(f.blast("tnt", [pos(-31)]).reads, 0);
    assert.equal(f.state.reads, reads);
    assert.equal(f.state.writes, 0);
});

test("A late answer from another admin cannot undo a new protection", async (t) => {
    const f = await setup(t);
    const other = { ...f.admin, id: "other" };
    let release;
    const pending = new Promise((resolve) => {
        release = resolve;
    });
    await f.menu(0, 1, () => pending, [], other);
    await f.configure([true, false, false, false, false]);
    release({ formValues: [false, true, true, true, true] });
    for (let i = 0; i < 24; i++) await Promise.resolve();
    assert.equal(f.state.writes, 1);
    assert.deepEqual(JSON.parse(f.state.stored)[0].environment, { tnt: true });
    assert.equal(f.entitySpawn.count(), 0);
    assert.equal(f.explosion.count(), 1);
});
