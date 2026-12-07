import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../api";
import usePropertyTrippingBadgeCount, { trippingActionStatus } from "./usePropertyTrippingBadgeCount";

jest.mock("../api", () => ({ get: jest.fn() }));

test("maps only client and agent action statuses", () => {
  expect(trippingActionStatus("client")).toBe("pending_confirmation");
  expect(trippingActionStatus("agent")).toBe("reschedule_requested");
  expect(trippingActionStatus("admin")).toBe("");
});

test("loads the role-scoped pending proposal count and refreshes on updates", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.get.mockResolvedValueOnce({ data: [{ id: 1 }, { id: 2 }] }).mockResolvedValueOnce({ data: [{ id: 2 }] });
  const host = document.createElement("div");
  const root = createRoot(host);
  function Counter() { return <span>{usePropertyTrippingBadgeCount("client")}</span>; }
  await act(async () => root.render(<Counter />));
  expect(api.get).toHaveBeenCalledWith("property-trippings/?status=pending_confirmation");
  expect(host.textContent).toBe("2");
  await act(async () => window.dispatchEvent(new Event("analytics-updated")));
  expect(host.textContent).toBe("1");
  await act(async () => root.unmount());
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
