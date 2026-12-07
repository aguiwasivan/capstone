import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import SalesTransactions, {
  eligibleReservations,
  filterReservations,
  approvingBrokerName,
  reservationFormPatch,
  reservationClientName,
  reservationPropertyLabel,
} from "./SalesTransactions";

jest.mock("../../api", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));
jest.mock("../../hooks/useAnalyticsRefresh", () => () => 0);

const approvedReservation = {
  id: 17,
  status: "approved",
  client: 9,
  client_username: "client.maria",
  client_full_name: "Maria Santos",
  assigned_agent: 4,
  reviewed_by: 6,
  reviewed_by_username: "broker.ana",
  reviewed_by_full_name: "Ana Broker",
  reviewed_by_role: "broker",
  lot: {
    id: 31,
    block: "B",
    lot_number: "12",
    subdivision_name: "St. Jude Village 4-B",
    price: "2450000.00",
  },
};

test("eligible reservations exclude non-approved and already converted records", () => {
  const reservations = [
    approvedReservation,
    { ...approvedReservation, id: 18, status: "pending" },
    { ...approvedReservation, id: 19, status: "declined" },
    { ...approvedReservation, id: 20, status: "approved" },
  ];
  expect(eligibleReservations(reservations, [{ reservation: 20 }])).toEqual([approvedReservation]);
});

test("reservation search covers full name, username, and property relationship fields", () => {
  expect(reservationPropertyLabel(approvedReservation)).toBe("Block B, Lot 12 — St. Jude Village 4-B");
  expect(reservationClientName(approvedReservation)).toBe("Maria Santos");
  expect(reservationClientName({ client_username: "fallback.user" })).toBe("fallback.user");
  for (const query of ["maria santos", "client.maria", "block b", "12", "st. jude"]) {
    expect(filterReservations([approvedReservation], query)).toEqual([approvedReservation]);
  }
  expect(filterReservations([approvedReservation], "rear zone")).toEqual([]);
});

test("selecting a reservation populates linked IDs, subdivision, agent, and valid lot price", () => {
  const current = { agent: "", project: "Old value", total_contract_price: "100" };
  expect(reservationFormPatch(approvedReservation, current)).toEqual({
    ...current,
    reservation: "17",
    agent: "4",
    client: 9,
    lot: 31,
    project: "St. Jude Village 4-B",
    total_contract_price: "2450000.00",
  });

  expect(reservationFormPatch({ ...approvedReservation, lot: { ...approvedReservation.lot, price: null } }, current).total_contract_price).toBe("");
});

test("approving broker comes only from a broker reservation reviewer", () => {
  expect(approvingBrokerName(approvedReservation)).toBe("Ana Broker");
  expect(approvingBrokerName({
    ...approvedReservation,
    reviewed_by_role: "manager",
    reviewed_by_full_name: "Manager One",
  })).toBe("No approving broker recorded");
  expect(approvingBrokerName(null)).toBe("No approving broker recorded");
});

test("searchable reservation picker renders structured details and populates the sales form", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.get.mockImplementation((url) => {
    if (url === "reservation-requests/") return Promise.resolve({ data: [approvedReservation] });
    if (url === "users/") return Promise.resolve({ data: [] });
    return Promise.resolve({ data: [] });
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  await act(async () => root.render(
    <AuthContext.Provider value={{ user: { id: 1, role: "admin" } }}>
      <SalesTransactions />
    </AuthContext.Provider>
  ));

  const picker = host.querySelector('[role="combobox"]');
  await act(async () => picker.dispatchEvent(new FocusEvent("focusin", { bubbles: true })));
  const options = [...host.querySelectorAll('[role="option"]')];
  expect(options[0].textContent).toContain("No linked reservation");
  expect(options[1].querySelector("strong").textContent).toBe("Maria Santos");
  expect(options[1].querySelector("small").textContent).toBe("Block B, Lot 12 — St. Jude Village 4-B");

  await act(async () => options[1].click());
  expect(host.querySelector('input[name="project"]').value).toBe("St. Jude Village 4-B");
  expect(host.querySelector('input[name="total_contract_price"]').value).toBe("2450000.00");
  expect(host.querySelector(".reservation-summary-card").textContent).toContain("Maria Santos");
  expect(host.querySelector(".sales-readonly-value").textContent).toBe("Ana Broker");
  expect(host.querySelector('select[name="broker"]')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();

  await act(async () => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
