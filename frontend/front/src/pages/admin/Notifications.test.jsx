import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import Notifications from "./Notifications";

jest.mock("../../api", () => ({ get: jest.fn(), patch: jest.fn() }));

let host;
let root;

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  api.get.mockResolvedValue({ data: [{
    id: 4,
    title: "Reservation Approved",
    message: "Broker Imari Calado approved the reservation of Ivan Aguiwas for Block 1, Lot 13 — ST. JUDE-4B on Dec 05, 2026 at 08:00 AM UTC.",
    is_read: false,
    created_at: "2026-12-05T08:00:00Z",
  }] });
  api.patch.mockResolvedValue({ data: {
    id: 4,
    title: "Reservation Approved",
    message: "Broker Imari Calado approved the reservation of Ivan Aguiwas for Block 1, Lot 13 — ST. JUDE-4B on Dec 05, 2026 at 08:00 AM UTC.",
    is_read: true,
    created_at: "2026-12-05T08:00:00Z",
  } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  jest.clearAllMocks();
});

test("shows broker approval details and marks the notification as read", async () => {
  await act(async () => root.render(<Notifications />));
  await act(async () => Promise.resolve());
  expect(api.get).toHaveBeenCalledWith("notifications/");
  expect(host.textContent).toContain("Reservation Approved");
  expect(host.textContent).toContain("Imari Calado");
  expect(host.textContent).toContain("Ivan Aguiwas");
  expect(host.textContent).toContain("ST. JUDE-4B");

  await act(async () => host.querySelector(".notification-read-button").click());
  expect(api.patch).toHaveBeenCalledWith("notifications/4/read/");
  expect(host.querySelector(".notification-card").classList.contains("unread")).toBe(false);
});
