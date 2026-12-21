import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { posix } from "node:path";
import test from "node:test";
import { parse } from "acorn";
import { readProject } from "../project.mjs";

test("Pack entry points load the modules without circular imports", () => {
    const { files } = readProject();
    const seen = new Set();
    function visit(file, stack = []) {
        assert(!stack.includes(file), [...stack, file].join(" -> "));
        if (seen.has(file)) return;

        const script = files.get(file);
        assert(script, "Missing " + file);
        const { body } = parse(script.toString("utf8"), { sourceType: "module", ecmaVersion: "latest" });

        for (const node of body) {
            const spec = node.source?.value;
            if (!spec?.startsWith(".")) continue;

            const target = posix.join(posix.dirname(file), spec);
            visit(target, [...stack, file]);
        }
        seen.add(file);
    }
    visit("scripts/main.js");
    for (const name of files.keys()) {
        if (name.startsWith("scripts/modules/") && name.endsWith(".js")) assert(seen.has(name), "Disconnected module " + name);
    }
    visit("scripts/environment.js");
});

test("Existing import paths share the same state and register each handler once", async (t) => {
    const registrations = [];
    const spawns = [];
    const pending = [];
    const commands = [];
    const broadcast = [];
    function signals(phase) {
        return new Proxy(
            {},
            {
                get: (_, name) => ({
                    subscribe(fn) {
                        registrations.push(phase + "." + name);
                        if (name === "playerSpawn") spawns.push(fn);
                    },
                }),
            },
        );
    }
    const world = {
        beforeEvents: signals("before"),
        afterEvents: signals("after"),
        sendMessage: (text) => broadcast.push(text),
        getDimension: () => ({ runCommand: (cmd) => commands.push(cmd) }),
    };
    const system = {
        runInterval(fn, ticks) {
            registrations.push("interval " + ticks);
        },
        runTimeout(fn, ticks) {
            pending.push({ fn, ticks });
        },
    };
    globalThis.modulesFixture = { world, system };
    const hooks = registerHooks({
        resolve(name, ctx, next) {
            if (name === "@minecraft/server")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const {world,system}=globalThis.modulesFixture;export const BlockPermutation={},SignSide={}",
                };
            if (name === "@minecraft/server-ui")
                return { shortCircuit: true, url: "data:text/javascript,export class ActionFormData{};export class ModalFormData{}" };

            return next(name, ctx);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.modulesFixture;
    });
    await import("../../addon/bp/scripts/main.js");
    const api = await import("../../addon/bp/scripts/ui.js");
    const oldEnv = await import("../../addon/bp/scripts/environment.js");
    const oldList = await import("../../addon/bp/scripts/AUTOMOD_LIST.js");
    assert.equal(api.loadProtectedAreas, (await import("../../addon/bp/scripts/modules/areas/storage.js")).loadProtectedAreas);
    assert.equal(
        api.getProtectedAreaPermissionsAtLocation,
        (await import("../../addon/bp/scripts/modules/permissions/resolver.js")).getProtectedAreaPermissionsAtLocation,
    );
    assert.equal(
        oldEnv.createEnvironmentEvents,
        (await import("../../addon/bp/scripts/modules/permissions/environment/events.js")).createEnvironmentEvents,
    );
    assert.equal(oldList.AUTOMOD_LIST, (await import("../../addon/bp/scripts/modules/moderation/automod/list.js")).AUTOMOD_LIST);
    assert.deepEqual(registrations, [
        "after.worldLoad",
        "interval 4",
        "before.playerLeave",
        "interval 1",
        "after.playerSpawn",
        "interval 5",
        "after.playerSpawn",
        "before.playerInteractWithBlock",
        "before.playerPlaceBlock",
        "after.playerPlaceBlock",
        "before.playerBreakBlock",
        "before.entityHurt",
        "before.playerInteractWithEntity",
        "before.itemUse",
        "before.entityItemPickup",
    ]);

    // Synthetic entries exist only in this test process.
    const player = { name: "Fixture", sendMessage() {} };
    const entry = { name: "fixture", action: "ban", reason: "example" };
    oldList.AUTOMOD_LIST.push(entry);
    t.after(() => {
        oldList.AUTOMOD_LIST.pop();
    });
    for (const handler of spawns) handler({ player, initialSpawn: false });
    assert.equal(pending.length, 0);
    for (const handler of spawns) handler({ player, initialSpawn: true });
    assert.deepEqual(
        pending.map((job) => job.ticks),
        [20, 10],
    );
    for (const job of pending.splice(0)) job.fn();
    assert.equal(broadcast.length, 1);
    assert.equal(commands.length, 0);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].ticks, 20);
    pending[0].fn();
    assert.equal(commands.length, 1);
    assert.match(commands[0], /^kick "Fixture" .*example/);
});
