import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import PropertyTrippings, { getAgentProposalCounts, getAgentProposalRows } from "./PropertyTrippings";

jest.mock("../../api", () => ({ get: jest.fn(), post: jest.fn(), patch: jest.fn() }));

let host;
let root;
beforeEach(() => {
  jest.clearAllMocks();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); delete global.IS_REACT_ACT_ENVIRONMENT; });

const trip = { id: 8, reservation: 3, client_name: "Client One", assigned_agent_name: "Agent One",
  subdivision: "Green Hills", block_number: "B1", lot_number: 7, proposed_date: "2027-01-10",
  proposed_time: "10:30:00", meeting_location: "Main gate", instructions: "Bring ID",
  status: "pending_confirmation", history: [] };

test("client can view and confirm an agent proposal", async () => {
  api.get.mockResolvedValue({ data: [trip] });
  api.patch.mockResolvedValue({ data: { ...trip, status: "confirmed" } });
  await act(async () => root.render(<AuthContext.Provider value={{ user: { id: 4, role: "client" } }}><PropertyTrippings /></AuthContext.Provider>));
  expect(host.textContent).toContain("Green Hills");
  expect(host.textContent).toContain("Waiting for Client Response");
  const confirm = [...host.querySelectorAll("button")].find((button) => button.textContent === "Confirm schedule");
  await act(async () => confirm.click());
  expect(api.patch).toHaveBeenCalledWith("property-trippings/8/", { action: "confirm" });
});

test("agent proposal filters use existing statuses and sort unresolved proposals last", async () => {
  const rows = [
    { ...trip, id: 1, subdivision: "Waiting", status: "pending_confirmation" },
    { ...trip, id: 2, subdivision: "Reschedule", status: "reschedule_requested" },
    { ...trip, id: 3, subdivision: "Accepted", status: "confirmed" },
    { ...trip, id: 4, subdivision: "Completed", status: "completed" },
  ];
  expect(getAgentProposalRows(rows).map((row) => row.status)).toEqual(["confirmed", "completed", "pending_confirmation", "reschedule_requested"]);
  expect(getAgentProposalRows(rows, "accepted").map((row) => row.id)).toEqual([3]);
  expect(getAgentProposalRows(rows, "waiting").map((row) => row.id)).toEqual([1]);
  expect(getAgentProposalCounts(rows)).toEqual({ all: 4, accepted: 1, waiting: 1 });

  api.get.mockImplementation((url) => Promise.resolve({ data: url.startsWith("property-trippings/") ? rows : [] }));
  await act(async () => root.render(<AuthContext.Provider value={{ user: { id: 2, role: "agent" } }}><PropertyTrippings /></AuthContext.Provider>));
  const headings = () => [...host.querySelectorAll(".tripping-card h2")].map((node) => node.textContent);
  expect(headings()[0]).toContain("Accepted");
  expect(headings().at(-1)).toContain("Reschedule");
  const acceptedFilter = [...host.querySelectorAll(".tripping-agent-filters button")].find((button) => button.textContent.includes("Accepted"));
  await act(async () => acceptedFilter.click());
  expect(headings()).toHaveLength(1);
  expect(headings()[0]).toContain("Accepted");
  expect(host.textContent).not.toContain("Reschedule Requested");
});

test("assigned agent only receives approved unscheduled reservations in proposal selector", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url.startsWith("property-trippings/") ? [] : [
    { id: 3, status: "approved", assigned_agent: 2, client_username: "Client One", lot: { subdivision_name: "Green Hills", block: "B1", lot_number: 7 } },
    { id: 4, status: "pending", assigned_agent: 2, client_username: "Client Two", lot: {} },
  ] }));
  await act(async () => root.render(<AuthContext.Provider value={{ user: { id: 2, role: "agent" } }}><PropertyTrippings /></AuthContext.Provider>));
  expect(host.querySelectorAll("select option")).toHaveLength(2);
  expect(host.textContent).toContain("Client One");
  expect(host.textContent).not.toContain("Client Two");
});
