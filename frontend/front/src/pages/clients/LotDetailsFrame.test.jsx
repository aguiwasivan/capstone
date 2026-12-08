import { act } from "react";
import { createRoot } from "react-dom/client";
import { AuthContext } from "../../context/AuthContext";
import LotDetailsFrame from "./LotDetailsFrame";
import * as blueprintApi from "../../services/blueprintApi";
import api from "../../api";

jest.mock("../../services/blueprintApi");
jest.mock("../../api", () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock("react-router-dom", () => ({ useParams: () => ({ blueprintId: "map", lotId: "lot-id" }) }), { virtual: true });

beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue({ data: [] });
});

test("client details omit frontage and depth and provide an image lightbox", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  blueprintApi.listBlueprints.mockResolvedValue({ data: [{ id: "map", title: "Cotta" }] });
  blueprintApi.listBlueprintPolygons.mockResolvedValue({ data: [{
    id: "lot-id", block_number: "A", lot_number: "2", area_sqm: 100, price: 500000,
    status: "reserved", location_zone: "front", location_url: "https://maps.example.test",
    property_type: "house", street: "Acacia Street", frontage: "10m", depth: "20m",
    images: [{ id: 1, image_url: "https://signed.example.test/one.webp" }, { id: 2, image_url: "https://signed.example.test/two.webp" }],
  }] });
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<AuthContext.Provider value={{ user: { role: "client" } }}><LotDetailsFrame /></AuthContext.Provider>));
    expect(host.textContent).not.toContain("Frontage");
    expect(host.textContent).not.toContain("Depth");
    expect(host.textContent).toContain("Acacia Street");
    expect(host.textContent).toContain("Reserved");
    expect(host.querySelectorAll(".lot-frame-gallery-grid img")).toHaveLength(2);
    await act(async () => host.querySelector(".lot-frame-gallery-grid button").click());
    expect(host.querySelector(".lot-image-lightbox")).not.toBeNull();
    expect(host.querySelector(".lot-image-lightbox img").src).toContain("one.webp");
    await act(async () => host.querySelector(".lightbox-next").click());
    expect(host.querySelector(".lot-image-lightbox img").src).toContain("two.webp");
  } finally { await act(async () => root.unmount()); delete global.IS_REACT_ACT_ENVIRONMENT; }
});

test("available lot modal creates a tripping request without creating a reservation", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  blueprintApi.listBlueprints.mockResolvedValue({ data: [{ id: "map", title: "Cotta" }] });
  blueprintApi.listBlueprintPolygons.mockResolvedValue({ data: [{ id: "lot-id", block_number: "A", lot_number: "2", status: "available", area_sqm: 100 }] });
  api.post.mockResolvedValue({ data: { id: 17, status: "requested" } });
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<AuthContext.Provider value={{ user: { role: "client" } }}><LotDetailsFrame /></AuthContext.Provider>));
    expect(host.querySelector(".lot-frame-reservation select")).toBeNull();
    const button = [...host.querySelectorAll("button")].find((item) => item.textContent === "Request for Tripping");
    await act(async () => button.click());
    expect(api.post).toHaveBeenCalledWith("property-trippings/", { lot_id: "lot-id" });
    expect(api.post).not.toHaveBeenCalledWith("reservation-requests/", expect.anything());
    expect(host.textContent).toContain("submitted");
  } finally { await act(async () => root.unmount()); delete global.IS_REACT_ACT_ENVIRONMENT; }
});
