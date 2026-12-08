import api from "../api";
import { invalidateBlueprintCache, listBlueprintPolygons, listBlueprints, publishBlueprint } from "./blueprintApi";

jest.mock("../api", () => ({ get: jest.fn(), post: jest.fn() }));

beforeEach(() => { jest.clearAllMocks(); localStorage.clear(); invalidateBlueprintCache(); });

test("coalesces and briefly caches identical blueprint reads per authenticated session", async () => {
  localStorage.setItem("access", "session-a");
  api.get.mockResolvedValue({ data: [] });
  const first = listBlueprints();
  const second = listBlueprints();
  expect(first).toBe(second);
  await Promise.all([first, second]);
  await listBlueprintPolygons("map-1");
  await listBlueprintPolygons("map-1");
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(api.get).toHaveBeenCalledWith("blueprints/?compact=true");
});

test("mutations invalidate cached blueprint reads", async () => {
  api.get.mockResolvedValue({ data: [] }); api.post.mockResolvedValue({ data: {} });
  await listBlueprints();
  await publishBlueprint("map-1");
  await listBlueprints();
  expect(api.get).toHaveBeenCalledTimes(2);
});
