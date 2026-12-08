import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import useAnalyticsRefresh from "../../hooks/useAnalyticsRefresh";
import "./PropertyTrippings.css";

const STATUS_LABELS = { pending_assignment: "Pending Agent Assignment", requested: "Tripping Requested", pending_confirmation: "Waiting for Client Response", confirmed: "Schedule Accepted", declined: "Schedule Declined", completed: "Completed", cancelled: "Cancelled" };
const STATUS_RANK = { pending_assignment: 0, requested: 1, declined: 2, confirmed: 3, pending_confirmation: 4, completed: 5, cancelled: 6 };
export const getAgentProposalCounts = (rows) => ({ all: rows.length, requested: rows.filter((row) => ["requested", "declined"].includes(row.status)).length, accepted: rows.filter((row) => row.status === "confirmed").length, waiting: rows.filter((row) => row.status === "pending_confirmation").length });
export const getAgentProposalRows = (rows, filter = "all") => rows.filter((row) => filter === "all" || (filter === "requested" ? ["requested", "declined"].includes(row.status) : filter === "accepted" ? row.status === "confirmed" : row.status === "pending_confirmation")).sort((a, b) => (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9));
const errorText = (error) => error?.response?.data?.detail || "The property tripping request could not be saved.";

export default function PropertyTrippings() {
  const { user } = useContext(AuthContext);
  const role = String(user?.role || "").toLowerCase();
  const [rows, setRows] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [agentFilter, setAgentFilter] = useState("all");
  const [filters, setFilters] = useState({ status: "", date: "", subdivision: "", agent: "" });
  const [options, setOptions] = useState({ subdivisions: [], agents: [] });
  const [state, setState] = useState({ loading: true, busy: false, error: "", message: "" });
  const refreshVersion = useAnalyticsRefresh();

  const loadTrippings = useCallback(async () => {
    setState((value) => ({ ...value, loading: true, error: "" }));
    try {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      const trippings = await api.get(`property-trippings/${params.size ? `?${params}` : ""}`);
      setRows(trippings.data || []);
      setState((value) => ({ ...value, loading: false }));
    } catch (error) { setState((value) => ({ ...value, loading: false, error: errorText(error) })); }
  }, [filters]);
  const loadOptions = useCallback(async () => {
    if (!["admin", "manager", "broker"].includes(role)) return;
    try {
      const [subdivisions, agents] = await Promise.all([
        api.get("subdivisions/"),
        api.get("reservation-agents/"),
      ]);
      setOptions({ subdivisions: subdivisions.data || [], agents: agents.data || [] });
    } catch (error) {
      setState((value) => ({ ...value, error: errorText(error) }));
    }
  }, [role]);
  useEffect(() => { loadTrippings(); }, [loadTrippings, refreshVersion]);
  useEffect(() => { loadOptions(); }, [loadOptions]);
  const updateDraft = (id, name, value) => setDrafts((current) => ({ ...current, [id]: { ...current[id], [name]: value } }));
  const action = async (row, name, payload = {}) => {
    setState((value) => ({ ...value, busy: true, error: "", message: "" }));
    try {
      await api.patch(`property-trippings/${row.id}/`, { action: name, ...payload });
      const messages = { assign_agent: "Agent assignment saved.", schedule: "Schedule sent to the client.", revise: "Revised schedule sent to the client.", confirm: "Schedule accepted.", decline: "Schedule declined.", request_reservation: "Reservation request sent to the broker.", complete: "Property visit marked completed.", cancel: "Tripping request cancelled." };
      setState((value) => ({ ...value, busy: false, message: messages[name] })); await loadTrippings();
    } catch (error) { setState((value) => ({ ...value, busy: false, error: errorText(error) })); }
  };
  const counts = useMemo(() => getAgentProposalCounts(rows), [rows]);
  const visibleRows = useMemo(() => role === "agent" ? getAgentProposalRows(rows, agentFilter) : rows, [rows, role, agentFilter]);

  return <div className={`tripping-page tripping-page-${role || "user"}`}>
    <header className="tripping-heading"><div><p className="tripping-eyebrow">Property visits</p><h1>Property Tripping Requests</h1><p>Clients request a visit, agents propose a schedule, and accepted schedules can proceed to broker reservation review.</p></div><strong>{rows.filter((row) => !["completed", "cancelled"].includes(row.status)).length} active</strong></header>
    {state.error && <p className="tripping-alert error" role="alert">{state.error}</p>}{state.message && <p className="tripping-alert success" role="status">{state.message}</p>}
    {["admin", "manager", "broker"].includes(role) && <section className="tripping-panel tripping-filters" aria-label="Schedule filters"><label>Status<select value={filters.status} onChange={(e) => setFilters((v) => ({ ...v, status: e.target.value }))}><option value="">All statuses</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label><label>Date<input type="date" value={filters.date} onChange={(e) => setFilters((v) => ({ ...v, date: e.target.value }))} /></label><label>Subdivision<select value={filters.subdivision} onChange={(e) => setFilters((v) => ({ ...v, subdivision: e.target.value }))}><option value="">All subdivisions</option>{options.subdivisions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Assigned agent<select value={filters.agent} onChange={(e) => setFilters((v) => ({ ...v, agent: e.target.value }))}><option value="">All agents</option>{options.agents.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></section>}
    {role === "agent" && <nav className="tripping-agent-filters" aria-label="Request filters">{[["all", "All"], ["requested", "Needs Schedule"], ["accepted", "Accepted"], ["waiting", "Waiting for Client Response"]].map(([value, label]) => <button type="button" key={value} className={agentFilter === value ? "active" : ""} onClick={() => setAgentFilter(value)}>{label}<span>{counts[value]}</span></button>)}</nav>}
    {state.loading ? <p role="status">Loading property tripping requests...</p> : !visibleRows.length ? <section className="tripping-panel"><p>No property tripping requests match this view.</p></section> : <div className="tripping-list">{visibleRows.map((row) => {
      const draft = drafts[row.id] || {}; const needsSchedule = role === "agent" && ["requested", "declined"].includes(row.status);
      const canAssign = ["admin", "manager"].includes(role) && ["pending_assignment", "requested", "declined"].includes(row.status) && !row.reservation;
      return <article className="tripping-card" key={row.id}>
        <div className="tripping-card-head"><div className="tripping-card-identity"><h2>{row.subdivision || "Subdivision"} · {row.block_number}, Lot {row.lot_number}</h2><span className={`tripping-status ${row.status}`}>{STATUS_LABELS[row.status] || row.status}</span></div>{row.proposed_date && <div className="tripping-schedule"><span>Scheduled</span><time>{new Date(`${row.proposed_date}T${row.proposed_time}`).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time></div>}</div>
        <div className="tripping-details"><p><b>Client</b>{row.client_name}</p><p><b>Assigned agent</b>{row.assigned_agent_name || "Not assigned"}</p><p><b>Property price</b>{row.property_price || "Not set"}</p><p><b>Requested</b>{new Date(row.created_at).toLocaleString()}</p>{row.meeting_location && <p><b>Meeting location</b>{row.meeting_location}</p>}<p><b>Instructions</b>{row.instructions || "None"}</p></div>
        {canAssign && <div className="tripping-action-box"><label>Assign agent<select aria-label={`Agent for request ${row.id}`} value={draft.assigned_agent ?? row.assigned_agent ?? ""} onChange={(e) => updateDraft(row.id, "assigned_agent", e.target.value)}><option value="">Select an available agent</option>{options.agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label><button disabled={state.busy || !(draft.assigned_agent ?? row.assigned_agent)} onClick={() => action(row, "assign_agent", { assigned_agent: Number(draft.assigned_agent ?? row.assigned_agent) })}>{row.assigned_agent ? "Reassign agent" : "Assign agent"}</button></div>}
        {row.status === "declined" && row.reschedule_reason && <p className="tripping-request">Client reason: {row.reschedule_reason}</p>}
        {needsSchedule && <div className="tripping-action-box"><input type="date" aria-label="Proposed date" value={draft.proposed_date || ""} onChange={(e) => updateDraft(row.id, "proposed_date", e.target.value)} /><input type="time" aria-label="Proposed time" value={draft.proposed_time || ""} onChange={(e) => updateDraft(row.id, "proposed_time", e.target.value)} /><input aria-label="Meeting location" placeholder="Meeting location" value={draft.meeting_location || ""} onChange={(e) => updateDraft(row.id, "meeting_location", e.target.value)} /><input aria-label="Instructions" placeholder="Instructions" value={draft.instructions || ""} onChange={(e) => updateDraft(row.id, "instructions", e.target.value)} /><button disabled={state.busy || !draft.proposed_date || !draft.proposed_time || !draft.meeting_location} onClick={() => action(row, row.status === "declined" ? "revise" : "schedule", draft)}>Send schedule</button></div>}
        {role === "client" && row.status === "pending_confirmation" && <div className="tripping-action-box"><button disabled={state.busy} onClick={() => action(row, "confirm")}>Accept Schedule</button><input aria-label="Decline reason" placeholder="Reason (optional)" value={draft.reschedule_reason || ""} onChange={(e) => updateDraft(row.id, "reschedule_reason", e.target.value)} /><button className="secondary" disabled={state.busy} onClick={() => action(row, "decline", { reschedule_reason: draft.reschedule_reason || "" })}>Decline Schedule</button></div>}
        <div className="tripping-actions">{role === "agent" && row.status === "confirmed" && !row.reservation && <button disabled={state.busy} onClick={() => action(row, "request_reservation")}>Request Reservation</button>}{role === "agent" && row.status === "confirmed" && <button className="secondary" disabled={state.busy} onClick={() => action(row, "complete")}>Mark completed</button>}{["agent", "client", "admin"].includes(role) && !row.reservation && !["completed", "cancelled"].includes(row.status) && <button className="danger" disabled={state.busy} onClick={() => action(row, "cancel")}>Cancel</button>}</div>
        {row.reservation && <p className="tripping-note">Reservation request #{row.reservation} has been forwarded for broker review.</p>}
        {!!row.history?.length && <details><summary>Schedule history ({row.history.length})</summary><ol>{row.history.map((entry) => <li key={entry.id}>{new Date(entry.created_at).toLocaleString()} — {entry.action.replaceAll("_", " ")} by {entry.changed_by_name || "System"}</li>)}</ol></details>}
      </article>;
    })}</div>}
  </div>;
}
