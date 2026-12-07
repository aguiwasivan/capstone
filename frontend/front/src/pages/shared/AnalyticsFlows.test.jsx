/* eslint testing-library/no-unnecessary-act: "off" -- Raw React createRoot requires explicit act; these tests do not use Testing Library. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import TopPerformingAgentsAnalytics, { agentLineColor, buildMonthlySalesChartData } from "./TopPerformingAgentsAnalytics";
import ReservationRequests, { groupReservationRequests } from "./ReservationRequests";

jest.mock("../../api", () => ({ get: jest.fn(), patch: jest.fn(), post: jest.fn() }));
jest.mock("../../hooks/useAnalyticsRefresh", () => () => 0);
jest.mock("recharts", () => {
  const Container = ({ children }) => <div>{children}</div>;
  const Empty = () => null;
  const Line = ({ connectNulls, name, stroke }) => <i data-chart-line={name} data-connect-nulls={String(connectNulls)} data-stroke={stroke} />;
  return { ResponsiveContainer: Container, BarChart: Container, LineChart: Container,
    CartesianGrid: Empty, Cell: Empty, XAxis: Empty, YAxis: Empty, Tooltip: Empty, Bar: Empty, Line, Legend: Empty };
});

let host;
let root;
beforeEach(() => {
  jest.clearAllMocks();
  global.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test("monthly agent sales share a timeline without fabricated values and keep stable colors", () => {
  const rows = buildMonthlySalesChartData([
    { month: "Mar 2026", month_key: "2026-03", user_id: 1, sales_amount: "300" },
    { month: "Jan 2026", month_key: "2026-01", user_id: 1, sales_amount: "100" },
    { month: "Feb 2026", month_key: "2026-02", user_id: 2, sales_amount: "200" },
    { month: "Feb 2026", month_key: "2026-02", user_id: 1, sales_amount: null },
  ]);
  expect(rows.map((row) => row.month_key)).toEqual(["2026-01", "2026-02", "2026-03"]);
  expect(rows[0]).toMatchObject({ agent_1: 100 });
  expect(rows[0]).not.toHaveProperty("agent_2");
  expect(rows[1]).toMatchObject({ agent_1: null, agent_2: 200 });
  expect(rows[2]).toMatchObject({ agent_1: 300 });
  expect(agentLineColor("Arnel Caparros")).toBe("#2563eb");
  expect(agentLineColor("John Allen Bonggay")).toBe("#dc2626");
  expect(agentLineColor("Tony Stark")).toBe("#7c3aed");
  expect(agentLineColor("Vince Quinto")).toBe("#15803d");
});

test("every monthly agent series spans null gaps and keeps its named color", async () => {
  const monthly = [
    { month: "Jan 2026", month_key: "2026-01", user_id: 1, name: "Arnel Caparros", sales_amount: "100" },
    { month: "Mar 2026", month_key: "2026-03", user_id: 1, name: "Arnel Caparros", sales_amount: "300" },
    { month: "Feb 2026", month_key: "2026-02", user_id: 2, name: "John Allen Bonggay", sales_amount: "200" },
  ];
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "subdivisions/" ? [] :
    url.startsWith("analytics/top-performing-agents/")
      ? { summary: {}, performance_data: [], monthly_sales_performance: monthly }
      : { summary: {}, agent_pipeline_forecasts: [] } }));

  await act(async () => root.render(<TopPerformingAgentsAnalytics embedded />));

  const lines = [...host.querySelectorAll("[data-chart-line]")];
  expect(lines).toHaveLength(2);
  expect(lines.every((line) => line.dataset.connectNulls === "true")).toBe(true);
  expect(lines.map((line) => line.dataset.stroke)).toEqual(["#2563eb", "#dc2626"]);
});

test("pipeline shows unassigned counts even before conversion history exists", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "subdivisions/" ? [] :
    url.startsWith("analytics/top-performing-agents/") ? { summary: {}, performance_data: [] } : {
      model_available: false, message: "No resolved outcomes yet.",
      summary: { total_active_approved_reservations: 2, unassigned_reservations: 2, total_projected_pipeline_value: null },
      agent_pipeline_forecasts: [{ agent_id: null, agent_name: "Unassigned", active_approved_reservations: 2,
        expected_converted_reservations: null, projected_sales_value: null, pipeline_label: "Insufficient history" }],
    } }));
  await act(async () => root.render(<TopPerformingAgentsAnalytics embedded />));
  expect(host.textContent).toContain("No resolved outcomes yet.");
  expect(host.textContent).toContain("2 unassigned");
  expect(host.textContent).toContain("Insufficient history");
  expect(host.querySelector(".agent-pipeline-forecast table").textContent).toContain("Unavailable");
});

test("reviewer assigns a reservation and sees the saved selection", async () => {
  const request = { id: 7, status: "approved", lot: { lot_number: 1 }, assigned_agent: null };
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "reservation-agents/" ? [{ id: 9, name: "Agent Nine" }] : [request] }));
  api.patch.mockResolvedValue({ data: { ...request, assigned_agent: 9, assigned_agent_name: "Agent Nine" } });
  await act(async () => root.render(<ReservationRequests />));
  const select = host.querySelector("select");
  await act(async () => {
    select.value = "9";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(api.patch).toHaveBeenCalledWith("reservation-requests/7/agent/", { assigned_agent: 9 });
  expect(host.querySelector("select").value).toBe("9");
  expect(host.textContent).toContain("Agent assignment updated.");
});

test("reservation requests are grouped with pending and reviewed newest first", () => {
  const requests = [
    { id: 1, status: "approved", reviewed_at: "2026-01-01T10:00:00Z" },
    { id: 2, status: "pending", created_at: "2026-01-02T10:00:00Z" },
    { id: 3, status: "declined", reviewed_at: "2026-01-03T10:00:00Z" },
    { id: 4, status: "pending", created_at: "2026-01-04T10:00:00Z" },
  ];

  const grouped = groupReservationRequests(requests);
  expect(grouped.pending.map(({ id }) => id)).toEqual([4, 2]);
  expect(grouped.reviewed.map(({ id }) => id)).toEqual([3, 1]);
});

test("an approved request immediately moves below the remaining pending requests", async () => {
  const older = { id: 11, status: "pending", created_at: "2026-01-01T10:00:00Z", lot: { lot_number: "11" } };
  const newer = { id: 12, status: "pending", created_at: "2026-01-02T10:00:00Z", lot: { lot_number: "12" } };
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "reservation-agents/" ? [] : [older, newer] }));
  api.post.mockResolvedValue({ data: { ...newer, status: "approved", reviewed_at: "2026-01-03T10:00:00Z" } });

  await act(async () => root.render(<ReservationRequests />));
  expect([...host.querySelectorAll(".request-card h2")].map((node) => node.textContent)).toEqual(["Lot, Lot 12", "Lot, Lot 11"]);

  await act(async () => host.querySelector(".request-accept-button").click());

  expect(api.post).toHaveBeenCalledWith("reservation-requests/12/approve/");
  expect([...host.querySelectorAll(".request-card h2")].map((node) => node.textContent)).toEqual(["Lot, Lot 11", "Lot, Lot 12"]);
  expect([...host.querySelectorAll(".request-group-heading")].map((node) => node.textContent)).toEqual(["Pending Requests", "Reviewed Requests"]);
});

test("approval displays the backend error instead of a misleading availability message", async () => {
  const request = { id: 31, status: "pending", created_at: "2026-02-01T10:00:00Z", lot: { lot_number: "31" } };
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "reservation-agents/" ? [] : [request] }));
  api.post.mockRejectedValue({ response: { data: { detail: "Only managers and brokers can approve reservation requests." } } });

  await act(async () => root.render(<ReservationRequests />));
  await act(async () => host.querySelector(".request-accept-button").click());

  expect(host.textContent).toContain("Only managers and brokers can approve reservation requests.");
  expect(host.textContent).not.toContain("lot may no longer be available");
  expect(host.querySelector(".request-accept-button").disabled).toBe(false);
});

test("a declined request immediately moves below the remaining pending requests", async () => {
  const older = { id: 21, status: "pending", created_at: "2026-02-01T10:00:00Z", lot: { lot_number: "21" } };
  const newer = { id: 22, status: "pending", created_at: "2026-02-02T10:00:00Z", lot: { lot_number: "22" } };
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "reservation-agents/" ? [] : [older, newer] }));
  api.post.mockResolvedValue({ data: { ...newer, status: "declined", reviewed_at: "2026-02-03T10:00:00Z" } });

  await act(async () => root.render(<ReservationRequests />));
  await act(async () => host.querySelector(".request-decline-button").click());
  const confirmButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Decline Request");
  await act(async () => confirmButton.click());

  expect(api.post).toHaveBeenCalledWith("reservation-requests/22/decline/");
  expect([...host.querySelectorAll(".request-card h2")].map((node) => node.textContent)).toEqual(["Lot, Lot 21", "Lot, Lot 22"]);
});


test("pipeline loads independently while agent summary is pending", async () => {
  api.get.mockImplementation((url) => url.startsWith("analytics/top-performing-agents/")
    ? new Promise(() => {}) : Promise.resolve({ data: url === "subdivisions/" ? [] : {
      summary: { total_active_approved_reservations: 1, unassigned_reservations: 1 },
      message: "Independent pipeline loaded", agent_pipeline_forecasts: [{ agent_id: null, agent_name: "Unassigned", active_approved_reservations: 1 }],
    } }));
  await act(async () => root.render(<TopPerformingAgentsAnalytics embedded />));
  expect(host.textContent).toContain("Loading agent performance...");
  expect(host.textContent).toContain("Independent pipeline loaded");
});

test("agent conversion charts stay together and only the commission chart is removed", async () => {
  api.get.mockImplementation((url) => Promise.resolve({ data: url === "subdivisions/" ? [] :
    url.startsWith("analytics/top-performing-agents/") ? { summary: {}, performance_data: [], commission_performance: [] } : {
      summary: {}, agent_pipeline_forecasts: [],
    } }));
  await act(async () => root.render(<TopPerformingAgentsAnalytics embedded />));
  const section = host.querySelector('[aria-label="Agent Sales Conversion Performance"]');
  expect(section.textContent).toContain("Reservations Handled vs Completed Sales per Agent");
  expect(section.textContent).toContain("Conversion Rate per Agent");
  expect(host.textContent).toContain("Monthly Sales Performance");
  expect(host.textContent).not.toContain("Agent Commission Performance");
  expect(host.textContent).toContain("Commission Earned");
});
