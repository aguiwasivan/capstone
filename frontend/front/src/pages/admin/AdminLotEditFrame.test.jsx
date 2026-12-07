import { act } from "react";
import { createRoot } from "react-dom/client";
import { AuthContext } from "../../context/AuthContext";
import AdminLotEditFrame from "./AdminLotEditFrame";
import api from "../../api";
import * as blueprintApi from "../../services/blueprintApi";

jest.mock("../../api", () => ({ patch: jest.fn() }));
jest.mock("../../services/blueprintApi");
jest.mock("react-router-dom", () => ({ useParams: () => ({ blueprintId: "map-id", lotId: "lot-id" }) }), { virtual: true });

test("admin iframe updates lot metadata without sending polygon coordinates", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const record = { id: "lot-id", block_number: "A", lot_number: "4", area_sqm: 100, price: 500000, status: "available", location_zone: "front", property_type: "vacant_lot", street: "Old Street", coordinates: [[1, 1], [2, 1], [2, 2]], images: [] };
  blueprintApi.listBlueprintPolygons.mockResolvedValue({ data: [record] });
  api.patch.mockResolvedValue({ data: { ...record, street: "New Street", property_type: "house" } });
  const postMessage = jest.spyOn(window.parent, "postMessage");
  const host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<AuthContext.Provider value={{ user: { role: "admin" } }}><AdminLotEditFrame /></AuthContext.Provider>));
    expect(host.textContent).not.toContain("Frontage");
    expect(host.textContent).not.toContain("Depth");
    const street = host.querySelector('input[placeholder="Street name (optional)"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(street, "New Street");
      street.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => host.querySelector('input[value="house"]').click());
    await act(async () => host.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(api.patch).toHaveBeenCalledWith("lots/lot-id/", expect.objectContaining({ street: "New Street", property_type: "house" }));
    expect(api.patch.mock.calls[0][1]).not.toHaveProperty("coordinates");
    expect(host.textContent).toContain("Lot details saved successfully.");
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "cityfavor:lot-updated" }), window.location.origin);
  } finally { postMessage.mockRestore(); await act(async () => root.unmount()); delete global.IS_REACT_ACT_ENVIRONMENT; }
});
