import React from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../api";
import NotificationDropdown from "./NotificationDropdown";
import { getRoleNavigation } from "./navigationConfig";

jest.mock("react-router-dom", () => ({
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });

jest.mock("../api", () => ({
  get: jest.fn(),
  patch: jest.fn(),
}));

let host;
let root;

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  jest.clearAllMocks();
  api.get.mockImplementation((url) => Promise.resolve({
    data: url === "notifications/unread-count/" ? { count: 1 } : [{
      id: 7,
      title: "Reservation approved",
      message: "Your reservation is ready.",
      created_at: "2026-12-09T02:00:00Z",
      is_read: false,
    }],
  }));
  api.patch.mockResolvedValue({ data: { id: 7, title: "Reservation approved", message: "Your reservation is ready.", created_at: "2026-12-09T02:00:00Z", is_read: true } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
});

test("role navigation uses standardized sections without sidebar notifications", () => {
  const admin = getRoleNavigation("admin", "/admin");
  const manager = getRoleNavigation("manager", "/manager");
  const dashboardOnlyLabels = ["Analytics Overview", "Reservation Analytics", "Agent Performance"];
  expect(admin.map(({ label }) => label)).toEqual(expect.arrayContaining([
    "Dashboard", "Lot Visualization", "Property Trippings", "Approved Reservations",
    "Sales Transactions", "Reports", "Users", "Profile", "Settings",
  ]));
  expect(admin.some(({ label }) => label === "Notifications")).toBe(false);
  expect(admin.filter(({ section }) => section === "Reports").map(({ label }) => label)).toEqual(["Reports"]);
  expect(manager.filter(({ section }) => section === "Reports").map(({ label }) => label)).toEqual(["Reports"]);
  expect(admin.some(({ label }) => dashboardOnlyLabels.includes(label))).toBe(false);
  expect(manager.some(({ label }) => dashboardOnlyLabels.includes(label))).toBe(false);
  expect(getRoleNavigation("broker", "/broker").some(({ label }) => label === "Reports")).toBe(false);
  expect(getRoleNavigation("client", "/client").map(({ section }) => section)).toEqual(expect.arrayContaining(["Explore Properties", "My Property Activity", "My Account"]));
});

test("header notification dropdown loads, marks read, and links to the role page", async () => {
  await act(async () => root.render(<NotificationDropdown role="Manager" />));
  await act(async () => host.querySelector(".header-notification-trigger").click());
  expect(host.textContent).toContain("Reservation approved");
  expect(host.querySelector(".notification-dropdown-all").getAttribute("href")).toBe("/manager/notifications");
  await act(async () => host.querySelector(".notification-dropdown-item > button").click());
  expect(api.patch).toHaveBeenCalledWith("notifications/7/read/");
  await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
  expect(host.querySelector(".notification-dropdown")).toBeNull();
});
