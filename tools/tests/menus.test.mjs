import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

// Recorded from e81186a. Compare every call to the two classic form builders,
// including formatting codes, icon paths, default values and dropdown order.
const expected = JSON.parse(readFileSync(new URL("./fixtures/classicMenus.json", import.meta.url), "utf8"));

test("Classic forms, navigation and cancel behavior stay compatible with 1.3.0", async (t) => {
    const area = {
        id: "test",
        name: "Spawn",
        dimensionId: "overworld",
        createdAt: 100,
        pos1: { x: 4, y: 65, z: -5 },
        pos2: { x: -1, y: 64, z: 8 },
        showChatWarning: true,
        excludePlayersEnabled: true,
        excludedPlayerSelector: "@a[tag=!member]",
        customRejectionMessage: "Members only",
        permissions: { allowButtons: false, allowBlockBreak: true, allowPressurePlates: false },
        environment: { tnt: true, monsters: true },
    };
    const props = new Map([["lilyperm:simpleProtectedAreas", JSON.stringify([area])]]);
    const writes = [];
    const forms = [];
    const responses = [];
    const messages = [];
    const admin = {
        id: "test-op",
        name: "Tester",
        location: { x: 0.3, y: 61.5, z: -2.6 },
        dimension: { id: "minecraft:nether" },
        hasTag: (tag) => tag === "admin",
        sendMessage: (msg) => messages.push(msg),
        playSound() {},
    };
    class Form {
        calls = [];
        async show(viewer) {
            assert.equal(viewer, admin);
            forms.push([this.kind, ...this.calls]);

            return responses.shift() ?? { canceled: true };
        }
    }
    for (const key of ["title", "body", "button", "toggle", "dropdown", "textField"]) {
        Form.prototype[key] = function (...args) {
            this.calls.push([key, ...args]);

            return this;
        };
    }
    class ActionFormData extends Form {
        kind = "action";
    }
    class ModalFormData extends Form {
        kind = "modal";
    }
    const world = {
        afterEvents: { worldLoad: { subscribe() {} }, entitySpawn: { subscribe() {}, unsubscribe() {} } },
        beforeEvents: { explosion: { subscribe() {}, unsubscribe() {} } },
        getDynamicProperty: (id) => props.get(id),
        setDynamicProperty(id, value) {
            writes.push(id);
            props.set(id, value);
        },
    };
    const system = { run: (fn) => fn(), runTimeout: (fn) => fn() };
    globalThis.menuFixture = { world, system, ActionFormData, ModalFormData };
    const hooks = registerHooks({
        resolve(spec, ctx, next) {
            if (spec === "@minecraft/server")
                return { shortCircuit: true, url: "data:text/javascript,export const {world,system}=globalThis.menuFixture" };
            if (spec === "@minecraft/server-ui")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const {ActionFormData,ModalFormData}=globalThis.menuFixture",
                };

            return next(spec, ctx);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.menuFixture;
    });
    const ui = await import("../../addon/bp/scripts/ui.js");
    async function route(...steps) {
        forms.length = 0;
        responses.push(...steps.map((step) => (typeof step === "number" ? { selection: step } : step)));
        ui.openProtectedAreaSettingsMenu(admin);
        for (let i = 0; i < 32; i++) await Promise.resolve();
        assert.equal(responses.length, 0);
        assert.equal(forms.length, steps.length + 1);
        assert.deepEqual(messages, []);

        return forms.slice();
    }
    const [main, manager, options, edit] = await route(1, 0, 0);
    const snapshots = {
        main,
        manager,
        options,
        edit,
        create: (await route(0)).at(-1),
        environment: (await route(1, 0, 1)).at(-1),
        remove: (await route(1, 0, 2)).at(-1),
        permissions: (await route(2)).at(-1),
        general: (await route(3)).at(-1),
    };
    assert.deepEqual(snapshots, expected);
    assert.deepEqual((await route(1, 0, 2, 1)).at(-1), options);
    assert.deepEqual((await route(1, 0, 3)).at(-1), manager);
    const invalid = { formValues: ["Bad", "xyz", false, "0 1 2", false] };
    assert.deepEqual((await route(0, invalid)).at(-1), snapshots.create);
    assert.deepEqual((await route(1, 0, 0, invalid)).at(-1), edit);
    assert.deepEqual(writes, []);
    const returned = await route(1, 0, 2, 0);
    assert.deepEqual(writes, ["lilyperm:simpleProtectedAreas"]);
    assert.equal(props.get(writes[0]), "[]");
    assert.equal(returned.at(-1)[1][1], main[1][1]);
    assert.match(returned.at(-1)[2][1], /Deleted protected area/);
});
