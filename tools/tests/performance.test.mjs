import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const pos = (x, y = 64, z = 2) => ({ x, y, z });
const area = {
    id: "test",
    dimensionId: "overworld",
    highlightEnabled: true,
    pos1: pos(-16, 60, 0),
    pos2: pos(15, 77, 7),
    permissions: { allowFire: true },
};

test("Multiplayer work limits and live protection changes", async (t) => {
    const timers = new Map();
    const events = {};
    const queued = [];
    const cooldowns = [];
    const particles = [];
    const players = [];
    const dimensions = {};
    let loaded = true;
    let rejectWrites = false;
    let playerQueries = 0;
    let chunkQueries = 0;
    let commandCalls = 0;

    for (const id of ["overworld", "nether"]) {
        dimensions[id] = {
            id: "minecraft:" + id,
            isChunkLoaded() {
                chunkQueries++;

                return loaded;
            },
            spawnParticle(effect, location) {
                particles.push({ id, effect, ...location });
            },
            runCommand() {
                commandCalls++;
            },
        };
    }
    function makePlayer(name) {
        return {
            name,
            typeId: "minecraft:player",
            location: pos(21.75),
            dimension: dimensions.overworld,
            sounds: 0,
            messages: 0,
            admin: false,
            hasTag(tag) {
                return this.admin && tag === "admin";
            },
            teleport(target) {
                this.location = target;
            },
            sendMessage() {
                this.messages++;
            },
            playSound() {
                this.sounds++;
            },
        };
    }
    const signals = new Proxy(
        {},
        {
            get: (_, key) => ({
                subscribe(fn) {
                    events[key] = fn;
                },
            }),
        },
    );
    const world = {
        afterEvents: signals,
        beforeEvents: signals,
        getPlayers() {
            playerQueries++;

            return players;
        },
        getDimension: (id) => dimensions[id],
        getDynamicProperty() {},
        setDynamicProperty() {
            if (rejectWrites) throw Error("Rejected");
        },
    };
    const system = {
        runInterval(fn, ticks) {
            timers.set(ticks, fn);
        },
        run: (fn) => queued.push(fn),
        runTimeout: (fn, delay) => cooldowns.push({ fn, delay }),
    };
    globalThis.perfWorld = { world, system };
    const hooks = registerHooks({
        resolve(spec, ctx, next) {
            if (spec === "@minecraft/server")
                return {
                    shortCircuit: true,
                    url: "data:text/javascript,export const {world,system}=globalThis.perfWorld;export const SignSide={},BlockPermutation={resolve(){}}",
                };

            return next(spec, ctx);
        },
    });
    t.after(() => {
        hooks.deregister();
        delete globalThis.perfWorld;
    });
    const { saveProtectedAreas } = await import("../../addon/bp/scripts/modules/areas/storage.js");
    const { saveGeneralSettings } = await import("../../addon/bp/scripts/modules/settings/general.js");
    const { savePlayerPermissionSettings } = await import("../../addon/bp/scripts/modules/settings/permissions.js");
    const { registerProtectedAreaHighlights } = await import("../../addon/bp/scripts/modules/areas/highlights.js");
    const { registerPlayerExclusionProtection, trackAreaEdit } =
        await import("../../addon/bp/scripts/modules/permissions/movement/exclusions.js");
    const { registerItemPickup } = await import("../../addon/bp/scripts/modules/permissions/items/pickup.js");
    const { registerBlockInteractions } = await import("../../addon/bp/scripts/modules/permissions/blocks/interactions.js");
    registerProtectedAreaHighlights();
    registerPlayerExclusionProtection();
    registerItemPickup();
    registerBlockInteractions(
        () => false,
        () => {},
    );
    const move = timers.get(1);
    function draw(count = 10) {
        particles.length = 0;
        let peak = 0;

        for (let i = 0; i < count; i++) {
            const start = particles.length;
            timers.get(4)();
            peak = Math.max(peak, particles.length - start);
        }

        return peak;
    }
    function flush() {
        for (const fn of queued.splice(0)) fn();
    }

    await t.test("32 x 18 x 8 outline keeps all eight corners, deduplicates overlaps and spreads work across 40 ticks", () => {
        saveProtectedAreas([area, { ...area, id: "overlap" }, { ...area, id: "disabled", enabled: false, dimensionId: "nether" }]);
        assert.equal(draw(), 12);
        assert.equal(particles.length, 112);
        const coords = new Set(particles.map(({ x, y, z }) => [x, y, z].join()));
        assert.equal(coords.size, 112);
        for (const x of [-16, 16]) for (const y of [60, 78]) for (const z of [0, 8]) assert(coords.has([x, y, z].join()));
        for (const { id, effect, x, y, z } of particles) {
            assert.equal(id, "overworld");
            assert.equal(effect, "minecraft:villager_happy");
            assert([[-16, 16].includes(x), [60, 78].includes(y), [0, 8].includes(z)].filter(Boolean).length >= 2);
        }
        assert(chunkQueries <= 30);
        assert.equal(playerQueries, 0);
    });

    await t.test("Loaded chunks, toggles, separate dimensions, rejected writes and deletion are reflected in the next batch", () => {
        saveProtectedAreas([area, { ...area, id: "nether", dimensionId: "nether" }]);
        loaded = false;
        assert.equal(draw(), 0);
        assert.equal(commandCalls, 0);
        loaded = true;
        draw();
        assert.equal(particles.length, 224);
        assert.equal(particles.filter((p) => p.id === "nether").length, 112);
        saveGeneralSettings({ showAreaHighlights: false });
        const before = chunkQueries;
        assert.equal(draw(), 0);
        assert.equal(chunkQueries, before);
        saveGeneralSettings({ showAreaHighlights: true });
        rejectWrites = true;
        assert.throws(() => saveProtectedAreas([]), /Rejected/);
        rejectWrites = false;
        draw();
        assert.equal(particles.length, 224);
        saveProtectedAreas([]);
        assert.equal(draw(), 0);
    });

    await t.test("Many simultaneous outlines share a fixed budget without starving the final area", () => {
        const areas = Array.from({ length: 12 }, (_, i) => ({
            ...area,
            id: String(i),
            pos1: pos(64 * i, 0, 0),
            pos2: pos(64 * i + 31, 31, 31),
        }));
        saveProtectedAreas(areas);
        assert.equal(draw(47), 48);
        assert.equal(particles.length, 12 * 188);
        assert(particles.some(({ x, y, z }) => x === 736 && y === 32 && z === 32));
    });

    await t.test(
        "40 players need no exclusion scans when off. Concurrent editors and live activation preserve exact return coordinates",
        async () => {
            saveProtectedAreas([area]);
            players.push(...Array.from({ length: 40 }, (_, i) => makePlayer("P" + i)));
            playerQueries = 0;
            for (let i = 0; i < 600; i++) move();
            assert.equal(playerQueries, 0);
            const a = Promise.withResolvers();
            const b = Promise.withResolvers();
            const editA = trackAreaEdit(a.promise);
            const editB = trackAreaEdit(b.promise);
            a.reject(Error("closed"));
            await assert.rejects(editA, /closed/);
            const player = players[0];
            player.location = pos(16.125);
            move();
            assert.equal(playerQueries, 1);
            player.location.x = 15;
            b.resolve({});
            await editB;
            saveProtectedAreas([{ ...area, excludePlayersEnabled: true }]);
            move();
            assert.deepEqual(player.location, pos(16.125));
            player.admin = true;
            player.location = pos(15);
            move();
            assert.equal(player.location.x, 15);
            player.admin = false;
            move();
            assert.equal(player.location.x, 16.35);
            saveProtectedAreas([area]);
            const before = playerQueries;
            move();
            assert.equal(playerQueries, before);
            flush();
        },
    );

    await t.test("Reconnect snapshots taken while exclusions are off never bypass a new exclusion", () => {
        const p = makePlayer("returning");
        events.playerLeave({ player: p });
        const next = makePlayer(p.name);
        next.location = pos(8);
        players.splice(0, players.length, next);
        saveProtectedAreas([{ ...area, excludePlayersEnabled: true }]);
        move();
        assert.deepEqual(next.location, pos(21.75));
        events.playerLeave({ player: next });
        next.location = pos(0);
        next.dimension = dimensions.nether;
        saveProtectedAreas([{ ...area, dimensionId: "nether", excludePlayersEnabled: true }]);
        move();
        assert.notEqual(next.location.x, 21.75);
        assert.equal(next.dimension.id, "minecraft:nether");
        flush();
    });

    await t.test("Unrestricted pickups skip item reads. All blocked pickups cancel immediately with one pending warning per player", () => {
        saveProtectedAreas([area]);
        const a = makePlayer("A");
        const b = makePlayer("B");
        let reads = 0;
        function pickup(player) {
            const event = {
                entity: player,
                get item() {
                    reads++;

                    return {
                        location: pos(1),
                        dimension: dimensions.overworld,
                        getComponent: () => ({ itemStack: { typeId: "minecraft:stone" } }),
                    };
                },
            };
            events.entityItemPickup(event);

            return !!event.cancel;
        }
        for (let i = 0; i < 100; i++) assert(!pickup(a));
        assert.equal(reads, 0);
        savePlayerPermissionSettings({ allowItemPickup: false });
        assert(pickup(a));
        savePlayerPermissionSettings({ allowItemPickup: true });
        saveProtectedAreas([area, { ...area, id: "deny", showChatWarning: true, permissions: { allowItemPickup: false } }]);
        for (let i = 0; i < 100; i++) assert(pickup(a));
        assert(pickup(b));
        assert.equal(queued.length, 2);
        flush();
        assert.deepEqual([a.sounds, a.messages, b.sounds, b.messages], [1, 1, 1, 1]);
        assert(pickup(a));
        flush();
        assert.deepEqual([a.sounds, a.messages], [2, 1]);
        for (const job of cooldowns.splice(0)) {
            assert.equal(job.delay, 40);
            job.fn();
        }
        assert(pickup(a));
        flush();
        assert.equal(a.messages, 2);
        a.admin = true;
        assert(!pickup(a));
        saveProtectedAreas([area]);
        assert(!pickup(b));
    });

    await t.test("An edge interaction reads its native inputs once and checks the adjacent block", () => {
        let stacks = 0;
        let dimensionsRead = 0;
        let locations = 0;
        const event = {
            player: makePlayer("visitor"),
            blockFace: "East",
            get itemStack() {
                stacks++;

                return { typeId: "minecraft:tnt" };
            },
            block: {
                typeId: "minecraft:stone",
                get dimension() {
                    dimensionsRead++;

                    return dimensions.overworld;
                },
                get location() {
                    locations++;

                    return pos(-17);
                },
            },
        };
        events.playerInteractWithBlock(event);
        assert.equal(event.cancel, true);
        assert.deepEqual([stacks, dimensionsRead, locations], [1, 1, 1]);
    });
});
