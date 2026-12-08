import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import Notifications, { notificationDetailRows } from "./Notifications";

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
  expect(host.querySelector(".notification-read-button").closest(".notification-heading")).not.toBeNull();

  await act(async () => host.querySelector(".notification-read-button").click());
  expect(api.patch).toHaveBeenCalledWith("notifications/4/read/");
  expect(host.querySelector(".notification-card").classList.contains("unread")).toBe(false);
});

test("renders property tripping notifications as structured full-name details", async () => {
  api.get.mockResolvedValue({ data: [{
    id: 9, title: "Property tripping confirmed", message: "Legacy compatible message", is_read: false,
    created_at: "2026-12-07T08:00:00Z", notification_type: "property_tripping",
    details: { client_name: "Ivan Raymond Aguiwas", subdivision: "ST. JUDE-4B", block_number: "3", lot_number: 48,
      proposed_date: "2026-12-09", proposed_time: "13:30:00", assigned_agent_name: "Arnel Caparros", status: "confirmed" },
  }] });
  await act(async () => root.render(<Notifications />));
  const fields = [...host.querySelectorAll(".notification-details div")].map((row) => row.textContent);
  expect(fields).toEqual(expect.arrayContaining([
    "Name:Ivan Raymond Aguiwas", "Subdivision and Details:ST. JUDE-4B, Block 3, Lot 48",
    expect.stringContaining("Date and Time:"), "Assigned Agent:Arnel Caparros", "Status:Confirmed",
  ]));
  expect(host.textContent).not.toContain("Legacy compatible message");
  expect(host.querySelector(".notification-status").getAttribute("aria-label")).toBe("Unread");
  expect(host.querySelector(".notification-read-button").closest(".notification-details")).toBeNull();
});

test("does not repeat a reservation event time that matches its notification timestamp", () => {
  const rows = notificationDetailRows({
    notification_type: "reservation", created_at: "2026-12-06T22:27:10Z",
    details: { client_name: "A Very Long Client Name That Wraps By Words", subdivision: "Cotta", block_number: "3",
      lot_number: 20, broker_name: "Imari Calado", reservation_status: "approved", reviewed_at: "2026-12-06T22:27:10Z" },
  });
  expect(rows.some(([label]) => label === "Date and Time")).toBe(false);
  expect(rows.find(([label]) => label === "Client Name")[1]).toContain("Very Long Client Name");
});

test("filters notifications by API category and shows synchronized category counts", async () => {
  api.get.mockResolvedValue({ data: [
    { id: 12, title: "Property Tripping Confirmed", message: "Confirmed", notification_type: "property_tripping", details: {}, is_read: true, created_at: "2026-12-07T10:00:00Z" },
    { id: 11, title: "Reservation Approved", message: "Approved", notification_type: "reservation", details: {}, is_read: true, created_at: "2026-12-07T09:00:00Z" },
    { id: 10, title: "Account Updated", message: "Updated", notification_type: "general", details: {}, is_read: true, created_at: "2026-12-07T08:00:00Z" },
  ] });

  await act(async () => root.render(<Notifications />));
  const filters = [...host.querySelectorAll(".notification-filter")];
  expect(filters.map((button) => button.textContent)).toEqual([
    "All3", "Reservation Approval1", "Property Tripping1",
  ]);
  expect([...host.querySelectorAll(".notification-title")].map((title) => title.textContent)).toEqual([
    "Property Tripping Confirmed", "Reservation Approved", "Account Updated",
  ]);

  await act(async () => filters.find((button) => button.textContent.includes("Property Tripping")).click());
  expect([...host.querySelectorAll(".notification-title")].map((title) => title.textContent)).toEqual(["Property Tripping Confirmed"]);
  expect(api.get).toHaveBeenCalledTimes(1);

  await act(async () => filters.find((button) => button.textContent.includes("Reservation Approval")).click());
  expect([...host.querySelectorAll(".notification-title")].map((title) => title.textContent)).toEqual(["Reservation Approved"]);
});

test("shows a category-specific empty state", async () => {
  api.get.mockResolvedValue({ data: [
    { id: 20, title: "Account Updated", message: "Updated", notification_type: "general", details: {}, is_read: true, created_at: "2026-12-07T08:00:00Z" },
  ] });
  await act(async () => root.render(<Notifications />));
  const reservationFilter = [...host.querySelectorAll(".notification-filter")]
    .find((button) => button.textContent.includes("Reservation Approval"));
  await act(async () => reservationFilter.click());
  expect(host.textContent).toContain("No reservation approval notifications");
  expect(host.querySelector(".notification-card")).toBeNull();
});
