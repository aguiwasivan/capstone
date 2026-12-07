import api from "../api";

export function listBlueprints() {
  return api.get("blueprints/");
}

export function uploadBlueprint(formData, onUploadProgress) {
  return api.post("blueprints/upload/", formData, { onUploadProgress });
}

export function publishBlueprint(blueprintId) {
  return api.post(`blueprints/${blueprintId}/publish/`);
}

export function listBlueprintPolygons(blueprintId) {
  return api.get(`blueprints/${blueprintId}/lots/`);
}

export function createBlueprintPolygon(blueprintId, payload) {
  return api.post(`blueprints/${blueprintId}/lots/`, payload);
}

export function updateBlueprintPolygon(lotId, payload) {
  return api.patch(`lots/${lotId}/`, payload);
}

export function deleteBlueprintPolygon(lotId) {
  return api.delete(`lots/${lotId}/`);
}

export function deleteBlueprint(blueprintId) {
  return api.delete(`blueprints/${blueprintId}/`);
}

export function saveBlueprintCorrections(blueprintId, payload) {
  return api.patch(`blueprints/${blueprintId}/lots/`, payload);
}

export function uploadBlueprintLotImages(lotId, files, onUploadProgress) {
  const data = new FormData();
  files.forEach((file) => data.append("images", file));
  return api.post(`lots/${lotId}/images/`, data, { onUploadProgress });
}

export function deleteBlueprintLotImage(lotId, imageId) {
  return api.delete(`lots/${lotId}/images/${imageId}/`);
}
