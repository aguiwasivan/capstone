import api from "../api";

const CACHE_TTL_MS = 30_000;
const readCache = new Map();
const cacheKey = (url) => `${localStorage.getItem("access") || "anonymous"}:${url}`;
function cachedGet(url) {
  const key = cacheKey(url);
  const cached = readCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const promise = api.get(url).catch((error) => { readCache.delete(key); throw error; });
  readCache.set(key, { expires: Date.now() + CACHE_TTL_MS, promise });
  return promise;
}
export function invalidateBlueprintCache() { readCache.clear(); }

export function listBlueprints() {
  return cachedGet("blueprints/?compact=true");
}

export function uploadBlueprint(formData, onUploadProgress) {
  invalidateBlueprintCache();
  return api.post("blueprints/upload/", formData, { onUploadProgress });
}

export function publishBlueprint(blueprintId) {
  invalidateBlueprintCache();
  return api.post(`blueprints/${blueprintId}/publish/`);
}

export function listBlueprintPolygons(blueprintId) {
  return cachedGet(`blueprints/${blueprintId}/lots/`);
}

export function createBlueprintPolygon(blueprintId, payload) {
  invalidateBlueprintCache();
  return api.post(`blueprints/${blueprintId}/lots/`, payload);
}

export function updateBlueprintPolygon(lotId, payload) {
  invalidateBlueprintCache();
  return api.patch(`lots/${lotId}/`, payload);
}

export function deleteBlueprintPolygon(lotId) {
  invalidateBlueprintCache();
  return api.delete(`lots/${lotId}/`);
}

export function deleteBlueprint(blueprintId) {
  invalidateBlueprintCache();
  return api.delete(`blueprints/${blueprintId}/`);
}

export function saveBlueprintCorrections(blueprintId, payload) {
  invalidateBlueprintCache();
  return api.patch(`blueprints/${blueprintId}/lots/`, payload);
}

export function uploadBlueprintLotImages(lotId, files, onUploadProgress) {
  invalidateBlueprintCache();
  const data = new FormData();
  files.forEach((file) => data.append("images", file));
  return api.post(`lots/${lotId}/images/`, data, { onUploadProgress });
}

export function deleteBlueprintLotImage(lotId, imageId) {
  invalidateBlueprintCache();
  return api.delete(`lots/${lotId}/images/${imageId}/`);
}
