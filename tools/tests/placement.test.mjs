import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

const pos = (x, y = 65, z = 2) => ({ x, y, z });
const area = {
    id: "edge",
    dimensionId: "overworld",
    pos1: pos(-30, 70, 4),
    pos2: pos(-32, 60, 0),
    permissions: { allowBlockPlace: false, allowFire: true },
};
const dimension = { id: "minecraft:overworld" };
const member = { name: "Visitor", hasTag: () => false };
const admin = { name: "Operator", hasTag: (tag) => tag === "admin" };

function block(location, typeId = "minecraft:tnt", dim = dimension) {
    return {
        location,
        dimension: dim,
        typeId,
        getComponent() {},
        setType(id) {
            this.typeId = id;
        },
    };
}

test("TNT placement with the stable 2.8.0 events", async (t) => {
    const before = {};
    const after = {};
    const signal = (map, name) => ({
        subscribe(fn, options) {
            assert(!map[name]);
            map[name] = { fn, options };
        },
    });
    const beforeEvents = {};

    // 2.8.0 exposes playerPlaceBlock only after placement.
    for (const name of [
        "playerInteractWithBlock",
        "playerBreakBlock",
        "entityHurt",
        "playerInteractWithEntity",
        "itemUse",
        "entityItemPickup",
    ]) {
        beforeEvents[name] = signal(before, name);
    }
    const afterEvents = { playerPlaceBlock: signal(after, "playerPlaceBlock"), playerSpawn: { subscribe() {} } };
    const stored = JSON.stringify([
        area,
        { ...area, id: "overlap", permissions: { allowBlockPlace: true, allowFire: true } },
        { ...area, id: "disabled", enabled: false, pos2: pos(-40, 60, 0) },
    ]);
    let reads = 0;
    const world = {
        beforeEvents,
        afterEvents,
        getDynamicProperty(key) {
            reads++;
            if (key === "lilyperm:simpleProtectedAreas") return stored;
        },
    };
    const system = {
        runInterval() {},
        run() {
            assert.fail("Unexpected deferred work");
        },
        runTimeout() {
            assert.fail("Unexpected timer");
        },
    };
    const BlockPermutation = {
        resolve(id) {
            return { type: { id } };
        },
    };
    globalThis.edgeFixture = { world, system, BlockPermutation };
    const hooks = registerHooks({
        resolve(name, context, next) {
            if (name === "@minecraft/server")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const {world,system,BlockPermutation}=globalThis.edgeFixture;export const SignSide={}",
                };
            if (name === "@minecraft/server-ui")
                return { shortCircuit: true, url: "data:text/javascript,export class ActionFormData{};export class ModalFormData{}" };

            return next(name, context);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.edgeFixture;
    });
    await import("../../addon/bp/scripts/main.js");

    function click(location, face, type = "minecraft:stone", player = member, first = true) {
        const e = {
            player,
            block: block(location, type),
            blockFace: face,
            itemStack: { typeId: "minecraft:tnt" },
            isFirstEvent: first,
            cancel: false,
        };
        before.playerInteractWithBlock.fn(e);

        return e.cancel;
    }
    function place(location, player = member, dim = dimension, type = "minecraft:tnt") {
        const target = block(location, type, dim);
        after.playerPlaceBlock.fn({ player, block: target, dimension: dim });

        return target.typeId;
    }
    const faces = [
        ["East", pos(-33), pos(-32), "West"],
        ["West", pos(-29), pos(-30), "East"],
        ["Up", pos(-31, 59), pos(-31, 60), "Down"],
        ["Down", pos(-31, 71), pos(-31, 70), "Up"],
        ["South", pos(-31, 65, -1), pos(-31, 65, 0), "North"],
        ["North", pos(-31, 65, 5), pos(-31, 65, 4), "South"],
    ];
    await t.test("All faces block inbound placements and still allow building out from a solid edge", () => {
        for (const [direction, outside, inside, opposite] of faces) {
            assert(click(outside, direction), direction);
            assert(!click(inside, opposite), opposite);
        }
    });
    await t.test("An outward click on a replaceable boundary cell can replace that very cell", () => {
        for (const type of ["minecraft:air", "minecraft:short_grass", "minecraft:fern"]) {
            assert(click(pos(-32), "West", type), type);
            assert(!click(pos(-32), "West", type, admin));
        }
    });
    await t.test("An unexpected server placement is checked independently of the interaction prediction", () => {
        assert.deepEqual(after.playerPlaceBlock?.options?.blockTypes, ["minecraft:tnt"]);
        assert(!click(pos(-33), "West", "minecraft:chest"));
        for (const [, outside, inside] of faces) {
            assert.equal(place(inside), "minecraft:air");
            assert.equal(place(outside), "minecraft:tnt");
        }
        assert.equal(place(pos(-32), admin), "minecraft:tnt");
        assert.equal(place(pos(-32), member, { id: "minecraft:nether" }), "minecraft:tnt");
        assert.equal(place(pos(-32), member, dimension, "minecraft:chest"), "minecraft:chest");
    });
    await t.test("Repeated inputs and mixed players have independent decisions without storage polling", () => {
        click(pos(-33), "East");
        const oldReads = reads;

        for (let i = 0; i < 300; i++) {
            assert(click(pos(-33), "East", "minecraft:stone", member, i % 2 === 0));
            assert.equal(place(pos(-32)), "minecraft:air");
            assert.equal(place(pos(-32), admin), "minecraft:tnt");
        }
        assert.equal(reads, oldReads);
    });
});
