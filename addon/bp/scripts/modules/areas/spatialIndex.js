import { PERMISSION_DEFINITIONS } from "../permissions/definitions.js";
import { environmentMask } from "../permissions/environment/definitions.js";
import { compileSelector } from "./selectors.js";

// Index only X/Z. Exact checks below still include Y and both boundary
// blocks. A one-block margin includes fire on the other side of a cell edge.
const CELL_SIZE = 32;
const MAX_CELLS_PER_AREA = 64;
const MAX_MERGED_CELLS = 32;

export function createAreaIndex() {
    return { all: [], wide: [], cells: new Map(), merged: new Map(), hasExclusions: false, restrictsFire: false, environment: 0 };
}

export function indexArea(index, area) {
    index.lastCell = undefined;
    index.merged.clear();
    const bounds = area.bounds;
    const entry = {
        area,
        order: index.all.length,
        environment: environmentMask(area.environment),
        denied: PERMISSION_DEFINITIONS.filter(({ key }) => !area.permissions[key]).map(({ key }) => key),
        matches: area.excludePlayersEnabled ? compileSelector(area.excludedPlayerSelector) : undefined,
    };
    index.all.push(entry);
    index.environment |= entry.environment;
    if (entry.matches) index.hasExclusions = true;
    if (!area.permissions.allowFire) index.restrictsFire = true;

    const minX = Math.floor((bounds.minX - 1) / CELL_SIZE);
    const maxX = Math.floor((bounds.maxX + 1) / CELL_SIZE);
    const minZ = Math.floor((bounds.minZ - 1) / CELL_SIZE);
    const maxZ = Math.floor((bounds.maxZ + 1) / CELL_SIZE);
    const count = (maxX - minX + 1) * (maxZ - minZ + 1);

    // Never allocate a world-sized grid or loop over unsafe coordinates.
    if (count > MAX_CELLS_PER_AREA || ![minX, maxX, minZ, maxZ].every(Number.isSafeInteger)) {
        index.wide.push(entry);

        return;
    }

    for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
            const key = x + "," + z;
            let cell = index.cells.get(key);
            if (!cell) {
                cell = [];
                index.cells.set(key, cell);
            }
            cell.push(entry);
        }
    }
}

export function areasAt(index, x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return index.all;
    if (!index.cells.size) return index.wide;

    // A blast usually touches many blocks in the same cell. Reuse its
    // candidate list only. Callers still check each exact XYZ and live rule.
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const last = index.lastCell;
    if (last && last.x === cx && last.z === cz) return last.entries;

    const entries = cellEntries(index, cx + "," + cz);
    const cache = (index.lastCell ??= {});
    cache.x = cx;
    cache.z = cz;
    cache.entries = entries;

    return entries;
}

function cellEntries(index, key) {
    const local = index.cells.get(key);
    if (!local) return index.wide;
    if (!index.wide.length) return local;

    // First matching exclusion wins. Keep saved order across the two lists.
    // Cache geometry only, never a player's permissions or selector result.
    let combined = index.merged.get(key);
    if (!combined) {
        combined = local.concat(index.wide).sort((a, b) => a.order - b.order);
        if (index.merged.size >= MAX_MERGED_CELLS) index.merged.delete(index.merged.keys().next().value);
        index.merged.set(key, combined);
    }

    return combined;
}
