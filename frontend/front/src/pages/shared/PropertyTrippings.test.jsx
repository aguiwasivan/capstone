import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import PropertyTrippings, { getAgentProposalCounts, getAgentProposalRows } from "./PropertyTrippings";

jest.mock("../../api", () => ({ get: jest.fn(), patch: jest.fn() }));
let host; let root;
beforeEach(() => { jest.clearAllMocks(); global.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });
const trip = { id: 8, reservation: null, client_name: "Client One", assigned_agent_name: "Agent One", subdivision: "Green Hills", block_number: "B1", lot_number: 7, property_price: "120000.00", proposed_date: "2027-01-10", proposed_time: "10:30:00", meeting_location: "Main gate", instructions: "Bring ID", created_at: "2026-12-08T00:00:00Z", status: "pending_confirmation", history: [] };

test("client can accept or decline the proposed schedule", async () => {
  api.get.mockResolvedValue({ data: [trip] }); api.patch.mockResolvedValue({ data: { ...trip, status: "confirmed" } });
  await act(async () => root.render(<AuthContext.Provider value={{ user: { id: 4, role: "client" } }}><PropertyTrippings /></AuthContext.Provider>));
  expect(host.textContent).toContain("Waiting for Client Response");
  const accept = [...host.querySelectorAll("button")].find((button) => button.textContent === "Accept Schedule");
  await act(async () => accept.click());
  expect(api.patch).toHaveBeenCalledWith("property-trippings/8/", { action: "confirm" });
});

test("agent sees requests needing schedules before accepted requests", async () => {
  const rows = [{ ...trip, id: 1, status: "requested", proposed_date: null }, { ...trip, id: 2, status: "declined" }, { ...trip, id: 3, status: "confirmed" }, { ...trip, id: 4, status: "pending_confirmation" }];
  expect(getAgentProposalRows(rows).map((row) => row.status)).toEqual(["requested", "declined", "confirmed", "pending_confirmation"]);
  expect(getAgentProposalCounts(rows)).toEqual({ all: 4, requested: 2, accepted: 1, waiting: 1 });
  api.get.mockResolvedValue({ data: rows });
  await act(async () => root.render(<AuthContext.Provider value={{ user: { id: 2, role: "agent" } }}><PropertyTrippings /></AuthContext.Provider>));
  expect(host.textContent).toContain("Needs Schedule"); expect(host.textContent).toContain("Request Reservation");
  expect(host.querySelector(".tripping-page-agent")).not.toBeNull();
  expect(host.querySelector(".tripping-card-identity h2").textContent).toContain("Green Hills");
  expect(host.querySelector(".tripping-schedule time")).not.toBeNull();
  expect(host.textContent).toContain("Client One");
  expect(host.textContent).toContain("Agent One");
  expect(host.textContent).toContain("120000.00");
  expect(host.textContent).toContain("Main gate");
  expect(host.textContent).toContain("Bring ID");
});
