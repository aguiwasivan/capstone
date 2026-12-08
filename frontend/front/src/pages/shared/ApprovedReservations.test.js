import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import ApprovedReservations, { filterApprovedReservations } from "./ApprovedReservations";

jest.mock("../../api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const reservation = {
  id: 17,
  status: "approved",
  client_full_name: "Maria Santos",
  created_at: "2026-12-01T00:00:00Z",
  moved_to_sales_at: null,
  lot: { subdivision_name: "St. Jude Village", block: "B", lot_number: "12", area: 120 },
};

test("approved reservation search covers client and property fields", () => {
  for (const query of ["maria", "st. jude", "b", "12"]) {
    expect(filterApprovedReservations([reservation], query)).toEqual([reservation]);
  }
  expect(filterApprovedReservations([reservation], "not found")).toEqual([]);
});

test("confirmation moves a reservation through the backend and reloads the list", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.get.mockResolvedValue({ data: [reservation] });
  api.post.mockResolvedValue({ data: { ...reservation, moved_to_sales_at: "2026-12-09T00:00:00Z" } });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  await act(async () => root.render(<ApprovedReservations />));
  expect(api.get).toHaveBeenCalledWith("approved-reservations/?state=pending");
  await act(async () => host.querySelector(".approved-move-button").click());
  expect(host.querySelector('[role="dialog"]')).not.toBeNull();
  await act(async () => {
    const buttons = [...host.querySelectorAll('[role="dialog"] button')];
    buttons.find((button) => button.textContent === "Move to Sales").click();
  });
  expect(api.post).toHaveBeenCalledWith("approved-reservations/17/move-to-sales/");
  expect(host.textContent).toContain("Reservation moved to Sales");

  await act(async () => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test("backend move errors are shown to the administrator", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.get.mockResolvedValue({ data: [reservation] });
  api.post.mockRejectedValue({ response: { data: { detail: "This reservation has already been moved to Sales." } } });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  await act(async () => root.render(<ApprovedReservations />));
  await act(async () => host.querySelector(".approved-move-button").click());
  await act(async () => {
    const buttons = [...host.querySelectorAll('[role="dialog"] button')];
    buttons.find((button) => button.textContent === "Move to Sales").click();
  });
  expect(host.textContent).toContain("already been moved to Sales");

  await act(async () => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
