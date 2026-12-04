import { act } from "react";
import { createRoot } from "react-dom/client";
import InteractiveBlueprint, { buildNumericRanges, lotMatchesFilters } from "./InteractiveBlueprint";
import { AuthContext } from "../../context/AuthContext";
import * as api from "../../services/blueprintApi";

jest.mock("../../services/blueprintApi");
jest.mock("../../hooks/useAnalyticsRefresh", () => () => 0);
jest.mock("./BlueprintViewer", () => ({ children }) => <div>{children}</div>);

let host, root;
const points = [[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]];
const records = [1, 2].map((id) => ({
  id: String(id),
  lot_number: String(id),
  block_number: "A",
  status: "available",
  location_zone: id === 1 ? "front" : "rear",
  area_sqm: id === 1 ? 60 : 140,
  price: id === 1 ? 120000 : 450000,
  coordinates: points,
  description: "",
  category: "Inner",
}));
const click = async (text) => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === text).click());
const status = async (value) => act(async () => {
  const select = host.querySelector(".editor-form select");
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});
beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  sessionStorage.clear();
  api.listBlueprints.mockResolvedValue({ data: [{ id: "map", title: "Map", lots: records }] });
  api.listBlueprintPolygons.mockResolvedValue({ data: records });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<AuthContext.Provider value={{ user: { role: "admin" } }}><InteractiveBlueprint /></AuthContext.Provider>));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });

test('location zones combine with block, lot and status filters', () => {
  const lot = { block_number: 'B', lot_number: '12', status: 'reserved', location_zone: 'central', area_sqm: 95, price: 250000 };
  const base = { block: '', lot: '', status: 'all', locationZone: 'all', areaRange: 'all', priceRange: 'all' };
  expect(lotMatchesFilters(lot, base)).toBe(true);
  expect(lotMatchesFilters(lot, { ...base, block: 'b', lot: '12', status: 'reserved', locationZone: 'central' })).toBe(true);
  for (const locationZone of ['front', 'rear', 'unassigned']) {
    expect(lotMatchesFilters(lot, { ...base, locationZone })).toBe(false);
  }
  expect(lotMatchesFilters({ ...lot, location_zone: undefined }, { ...base, locationZone: 'unassigned' })).toBe(true);
  expect(lotMatchesFilters(lot, { ...base, block: 'x' })).toBe(false);
  expect(lotMatchesFilters(lot, { ...base, lot: '99' })).toBe(false);
  expect(lotMatchesFilters(lot, { ...base, status: 'sold' })).toBe(false);
  expect(lotMatchesFilters(lot, { ...base, areaRange: '90:100', priceRange: '200000:300000' })).toBe(true);
  expect(lotMatchesFilters(lot, { ...base, areaRange: '50:70' })).toBe(false);
  expect(lotMatchesFilters(lot, { ...base, priceRange: '300001:500000' })).toBe(false);
  expect(lotMatchesFilters({ ...lot, area_sqm: null }, { ...base, areaRange: '90:100' })).toBe(false);
});

test('numeric ranges are derived from subdivision values and are non-overlapping', () => {
  expect(buildNumericRanges([null, '', 60, 80, 80, 100, 140, 200])).toEqual([
    { id: '60:60', min: 60, max: 60 },
    { id: '80:80', min: 80, max: 80 },
    { id: '100:100', min: 100, max: 100 },
    { id: '140:200', min: 140, max: 200 },
  ]);
});

test("successful blueprint and polygon requests finish loading", () => {
  expect(api.listBlueprints).toHaveBeenCalled();
  expect(api.listBlueprintPolygons).toHaveBeenCalledWith("map");
  expect(host.textContent).not.toContain("Loading blueprints...");
  expect([...host.querySelectorAll("button")].find((button) => button.textContent === "Correction Mode").disabled).toBe(false);
});

test("stages multiple lots and saves current form in one request, then refreshes details", async () => {
  await click("Correction Mode");
  await click("BA L1");
  await status("reserved");
  await click("BA L2");
  await status("pending");
  expect(api.saveBlueprintCorrections).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Unsaved Changes");
  api.saveBlueprintCorrections.mockResolvedValue({ data: records.map((lot, index) => ({ ...lot, status: index ? "pending" : "reserved" })) });
  await click("Save Corrections");
  expect(api.saveBlueprintCorrections).toHaveBeenCalledWith("map", { updates: [{ id: "1", status: "reserved" }, { id: "2", status: "pending" }], creates: [], deletes: [] });
  expect(host.textContent).toContain("Corrections saved successfully.");
  expect(host.textContent).not.toContain("Unsaved Changes");
  expect(host.querySelector(".lot-details-panel").textContent).toContain("pending");
});

test("failed batch retains edits and warns before discarding", async () => {
  await click("Correction Mode");
  await click("BA L1");
  await status("sold");
  api.saveBlueprintCorrections.mockRejectedValue(new Error("offline"));
  await click("Save Corrections");
  expect(host.textContent).toContain("Your edits are preserved");
  expect(host.textContent).toContain("Unsaved Changes");
  expect(host.textContent).not.toContain("Corrections saved successfully");
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(false);
  await click("Preview");
  expect(confirm).toHaveBeenCalled();
  expect(host.querySelector(".blueprint-editor")).not.toBeNull();
  api.saveBlueprintCorrections.mockResolvedValue({ data: [{ ...records[0], status: "sold" }, records[1]] });
  await click("Save Corrections");
  expect(api.saveBlueprintCorrections).toHaveBeenLastCalledWith("map", { updates: [{ id: "1", status: "sold" }], creates: [], deletes: [] });
  confirm.mockRestore();
});

test('upload overlay shows real progress until the server completes', async () => {
  let resolveUpload;
  api.uploadBlueprint.mockImplementation(() => new Promise((resolve) => { resolveUpload = resolve; }));
  const input = host.querySelector('.blueprint-header-actions input[type="file"]');
  const file = new File(['blueprint'], 'cotta.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  expect(host.textContent).toContain('Uploading subdivision blueprint...');
  expect(input.disabled).toBe(true);
  const progress = api.uploadBlueprint.mock.calls[0][1];
  await act(async () => progress({ loaded: 50, total: 100 }));
  expect(host.querySelector('progress').value).toBe(50);
  await act(async () => progress({ loaded: 100, total: 100 }));
  expect(host.textContent).toContain('Processing blueprint...');
  expect(host.querySelector('.blueprint-upload-overlay')).not.toBeNull();
  await act(async () => resolveUpload({ data: { id: 'new-map', title: 'Cotta', lots: [] } }));
  expect(host.querySelector('.blueprint-upload-overlay')).toBeNull();
  expect(input.disabled).toBe(false);
});

test('failed upload removes overlay, shows error, and permits retry', async () => {
  api.uploadBlueprint.mockRejectedValue({ response: { data: { detail: 'Upload failed. Please retry.' } } });
  const input = host.querySelector('.blueprint-header-actions input[type="file"]');
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], 'map.png', { type: 'image/png' })] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
  expect(host.querySelector('.blueprint-upload-overlay')).toBeNull();
  expect(host.querySelector('[role="alert"]').textContent).toContain('Upload failed. Please retry.');
  expect(input.disabled).toBe(false);
});

test('header separates blueprint selection from action controls', () => {
  const header = host.querySelector('.blueprint-page-header');
  expect(header.querySelector('h1').textContent).toBe('Interactive Blueprint');
  expect(header.textContent).not.toContain('Interactive Lot Visualization');
  expect(header.querySelector('.blueprint-title-row .blueprint-status-pill')).not.toBeNull();
  expect(header.querySelector('.blueprint-selection-row select')).not.toBeNull();
  expect(header.querySelector('.blueprint-selection-row input[type="file"]')).not.toBeNull();
  expect(header.querySelector('.blueprint-action-toolbar .edit-mode-button')).not.toBeNull();
  expect(header.querySelector('.blueprint-action-toolbar .blueprint-publish-button')).not.toBeNull();
  expect(header.querySelector('.blueprint-action-toolbar .remove-blueprint-button')).not.toBeNull();
});

test('lot filters combine status, zone, area and price with reset', async () => {
  const filters = host.querySelector('.lot-filter-bar');
  expect([...filters.querySelectorAll('label > span:first-child')].map((label) => label.textContent)).toEqual([
    'Block', 'Lot', 'Status', 'Location Zone', 'Lot Area Range (sqm)', 'Price Range (PHP)',
  ]);
  expect(filters.querySelector('input[placeholder="Search phase"]')).toBeNull();
  expect(filters.querySelector('.lot-filter-header h2').textContent.trim()).toBe('Filter Lots');
  expect(filters.querySelector('button').textContent.trim()).toBe('Reset Filters');
  const [status, zone, area, price] = filters.querySelectorAll('select');
  expect([...area.options].map((option) => option.textContent)).toEqual(['All Areas', '60 sqm', '140 sqm']);
  expect([...price.options].map((option) => option.textContent)).toEqual(['All Prices', '₱120,000', '₱450,000']);
  await act(async () => { status.value = 'sold'; status.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(status.value).toBe('sold');
  await act(async () => { zone.value = 'front'; zone.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(zone.value).toBe('front');
  await act(async () => { area.value = '60:60'; area.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => { price.value = '120000:120000'; price.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(host.textContent).toContain('No lots match the selected filters.');
  await act(async () => filters.querySelector('button').click());
  expect(status.value).toBe('all');
  expect(zone.value).toBe('all');
  expect(area.value).toBe('all');
  expect(price.value).toBe('all');
  expect(host.textContent).not.toContain('No lots match the selected filters.');
});

test('zone filter applies in correction mode without removing hidden lots from the draft', async () => {
  const filters = host.querySelector('.lot-filter-bar');
  const zone = filters.querySelectorAll('select')[1];
  await act(async () => { zone.value = 'front'; zone.dispatchEvent(new Event('change', { bubbles: true })); });
  await click('Correction Mode');
  expect(host.querySelectorAll('.editor-lot-row')).toHaveLength(1);
  expect(host.querySelector('.editor-lot-row').textContent).toContain('BA L1');
  expect(host.querySelectorAll('.blueprint-draw-layer .lot-polygon')).toHaveLength(2);
  expect(host.querySelectorAll('.blueprint-draw-layer .lot-filtered-out')).toHaveLength(1);
});
