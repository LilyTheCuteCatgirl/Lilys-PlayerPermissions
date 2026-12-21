import { addRuntimeAreaData } from "./model.js";
import { loadProtectedAreas, saveProtectedAreas } from "./storage.js";

export function findProtectedArea(areaId) {
    const areas = loadProtectedAreas();

    return areas.find((area) => area.id === areaId);
}

export function addProtectedArea(area) {
    const areas = loadProtectedAreas();
    const normalized = addRuntimeAreaData(area);

    if (!normalized) return false;

    saveProtectedAreas([...areas, normalized]);

    return true;
}

export function updateProtectedArea(areaId, changes) {
    const areas = loadProtectedAreas();
    const index = areas.findIndex((area) => area.id === areaId);

    if (index === -1) return false;

    const normalized = addRuntimeAreaData({
        ...areas[index],
        ...changes,
    });

    if (!normalized) return false;

    const next = areas.slice();
    next[index] = normalized;
    saveProtectedAreas(next);

    return true;
}

export function deleteProtectedArea(areaId) {
    const areas = loadProtectedAreas();
    const nextAreas = areas.filter((area) => area.id !== areaId);

    if (nextAreas.length === areas.length) return false;

    saveProtectedAreas(nextAreas);

    return true;
}
