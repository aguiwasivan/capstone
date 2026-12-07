import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import useAnalyticsRefresh from "../../hooks/useAnalyticsRefresh";
import "./PropertyTrippings.css";

const STATUS_LABELS = {
  pending_confirmation: "Waiting for Client Response", confirmed: "Accepted",
  reschedule_requested: "Reschedule Requested", completed: "Completed", cancelled: "Cancelled",
};
const AGENT_STATUS_RANK = {
  confirmed: 0, completed: 1, cancelled: 2, pending_confirmation: 3, reschedule_requested: 4,
};
export const getAgentProposalCounts = (rows) => ({
  all: rows.length,
  accepted: rows.filter((row) => row.status === "confirmed").length,
  waiting: rows.filter((row) => row.status === "pending_confirmation").length,
});
export const getAgentProposalRows = (rows, filter = "all") => rows
  .filter((row) => filter === "all" || (filter === "accepted" ? row.status === "confirmed" : row.status === "pending_confirmation"))
  .sort((left, right) => {
    const statusDifference = (AGENT_STATUS_RANK[left.status] ?? 2) - (AGENT_STATUS_RANK[right.status] ?? 2);
    if (statusDifference) return statusDifference;
    return `${left.proposed_date || ""}T${left.proposed_time || ""}`.localeCompare(`${right.proposed_date || ""}T${right.proposed_time || ""}`);
  });
const emptyProposal = { reservation: "", proposed_date: "", proposed_time: "", meeting_location: "", instructions: "" };
const errorText = (error) => error?.response?.data?.detail || "The property tripping request could not be saved.";

export default function PropertyTrippings() {
  const { user } = useContext(AuthContext);
  const role = String(user?.role || "").toLowerCase();
  const [rows, setRows] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [proposal, setProposal] = useState(emptyProposal);
  const [agentFilter, setAgentFilter] = useState("all");
  const [drafts, setDrafts] = useState({});
  const [filters, setFilters] = useState({ status: "", date: "", subdivision: "", agent: "" });
  const [filterOptions, setFilterOptions] = useState({ subdivisions: [], agents: [] });
  const [state, setState] = useState({ loading: true, busy: false, error: "", message: "" });
  const refreshVersion = useAnalyticsRefresh();

  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: "" }));
    try {
      const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
      const monitor = ["admin", "manager", "broker"].includes(role);
      const [trippings, reservationResponse, subdivisionsResponse, agentsResponse] = await Promise.all([
        api.get(`property-trippings/${params.size ? `?${params}` : ""}`),
        role === "agent" ? api.get("reservation-requests/") : Promise.resolve({ data: [] }),
        monitor ? api.get("subdivisions/") : Promise.resolve({ data: [] }),
        monitor ? api.get("reservation-agents/") : Promise.resolve({ data: [] }),
      ]);
      setRows(trippings.data);
      setReservations(reservationResponse.data.filter((item) => item.status === "approved" && item.assigned_agent === user.id && !trippings.data.some((trip) => trip.reservation === item.id)));
      setFilterOptions({ subdivisions: subdivisionsResponse.data, agents: agentsResponse.data });
      setState((current) => ({ ...current, loading: false }));
    } catch (error) {
      setState((current) => ({ ...current, loading: false, error: errorText(error) }));
    }
  }, [filters, role, user?.id]);
  useEffect(() => { load(); }, [load, refreshVersion]);

  const updateProposal = (event) => setProposal((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateDraft = (id, name, value) => setDrafts((current) => ({ ...current, [id]: { ...current[id], [name]: value } }));
  const run = async (operation, success) => {
    setState((current) => ({ ...current, busy: true, error: "", message: "" }));
    try { await operation(); setState((current) => ({ ...current, busy: false, message: success })); await load(); }
    catch (error) { setState((current) => ({ ...current, busy: false, error: errorText(error) })); }
  };
  const submitProposal = (event) => {
    event.preventDefault();
    run(() => api.post("property-trippings/", { ...proposal, reservation: Number(proposal.reservation) }), "Schedule sent to the client for confirmation.");
    setProposal(emptyProposal);
  };
  const action = (row, name, payload = {}) => run(
    () => api.patch(`property-trippings/${row.id}/`, { action: name, ...payload }),
    name === "confirm" ? "Property tripping confirmed." : name === "request_reschedule" ? "Reschedule request sent." : name === "complete" ? "Property visit marked completed." : name === "cancel" ? "Appointment cancelled." : "Revised schedule sent to the client.",
  );
  const upcoming = useMemo(() => rows.filter((row) => !["completed", "cancelled"].includes(row.status)), [rows]);
  const agentCounts = useMemo(() => getAgentProposalCounts(rows), [rows]);
  const visibleRows = useMemo(() => role === "agent" ? getAgentProposalRows(rows, agentFilter) : rows, [agentFilter, role, rows]);

  return <div className="tripping-page">
    <header className="tripping-heading"><div><p className="tripping-eyebrow">Property visits</p><h1>Property Tripping Schedules</h1><p>Agent proposals require client confirmation before becoming final.</p></div><strong>{upcoming.length} upcoming</strong></header>
    {state.error && <p className="tripping-alert error" role="alert">{state.error}</p>}
    {state.message && <p className="tripping-alert success" role="status">{state.message}</p>}

    {role === "agent" && <form className="tripping-panel tripping-form" onSubmit={submitProposal}>
      <h2>Propose a property tripping schedule</h2>
      <label>Approved reservation<select name="reservation" required value={proposal.reservation} onChange={updateProposal}><option value="">Select client and property</option>{reservations.map((row) => <option key={row.id} value={row.id}>{row.client_username} — {row.lot?.subdivision_name || "Subdivision"}, {row.lot?.block}, Lot {row.lot?.lot_number}</option>)}</select></label>
      <label>Proposed date<input name="proposed_date" type="date" required value={proposal.proposed_date} onChange={updateProposal} /></label>
      <label>Proposed time<input name="proposed_time" type="time" required value={proposal.proposed_time} onChange={updateProposal} /></label>
      <label className="wide">Meeting location<input name="meeting_location" required value={proposal.meeting_location} onChange={updateProposal} /></label>
      <label className="wide">Additional instructions<textarea name="instructions" value={proposal.instructions} onChange={updateProposal} /></label>
      <button disabled={state.busy || !reservations.length}>Send proposal</button>
      {!reservations.length && <p className="wide tripping-note">No approved assigned reservations are currently awaiting a schedule.</p>}
    </form>}

    {["admin", "manager", "broker"].includes(role) && <section className="tripping-panel tripping-filters" aria-label="Schedule filters"><label>Status<select value={filters.status} onChange={(event) => setFilters((current) => ({ ...current, status: event.target.value }))}><option value="">All statuses</option>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Date<input type="date" value={filters.date} onChange={(event) => setFilters((current) => ({ ...current, date: event.target.value }))} /></label><label>Subdivision<select value={filters.subdivision} onChange={(event) => setFilters((current) => ({ ...current, subdivision: event.target.value }))}><option value="">All subdivisions</option>{filterOptions.subdivisions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><label>Assigned agent<select value={filters.agent} onChange={(event) => setFilters((current) => ({ ...current, agent: event.target.value }))}><option value="">All agents</option>{filterOptions.agents.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label></section>}

    {role === "agent" && <nav className="tripping-agent-filters" aria-label="Proposal status filters">
      {[["all", "All"], ["accepted", "Accepted"], ["waiting", "Waiting for Client Response"]].map(([value, label]) => <button type="button" key={value} className={agentFilter === value ? "active" : ""} aria-pressed={agentFilter === value} onClick={() => setAgentFilter(value)}>{label}<span>{agentCounts[value]}</span></button>)}
    </nav>}

    {state.loading ? <p role="status">Loading property tripping schedules...</p> : !visibleRows.length ? <section className="tripping-panel"><p>No property tripping schedules match this view.</p></section> : <div className="tripping-list">{visibleRows.map((row) => {
      const draft = drafts[row.id] || {};
      return <article className="tripping-card" key={row.id}>
        <div className="tripping-card-head"><div><span className={`tripping-status ${row.status}`}>{STATUS_LABELS[row.status] || row.status}</span><h2>{row.subdivision || "Subdivision"} · {row.block_number}, Lot {row.lot_number}</h2></div><time>{new Date(`${row.proposed_date}T${row.proposed_time}`).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</time></div>
        <div className="tripping-details"><p><b>Client</b>{row.client_name}</p><p><b>Assigned agent</b>{row.assigned_agent_name}</p><p><b>Meeting location</b>{row.meeting_location}</p><p><b>Instructions</b>{row.instructions || "None"}</p></div>
        {row.status === "reschedule_requested" && <p className="tripping-request">Client preference: {row.preferred_date} at {row.preferred_time}. {row.reschedule_reason}</p>}
        {role === "client" && ["pending_confirmation", "confirmed"].includes(row.status) && <div className="tripping-action-box"><button onClick={() => action(row, "confirm")} disabled={state.busy || row.status === "confirmed"}>Confirm schedule</button><input type="date" aria-label="Preferred date" value={draft.preferred_date || ""} onChange={(event) => updateDraft(row.id, "preferred_date", event.target.value)} /><input type="time" aria-label="Preferred time" value={draft.preferred_time || ""} onChange={(event) => updateDraft(row.id, "preferred_time", event.target.value)} /><input aria-label="Reschedule reason" placeholder="Reason (optional)" value={draft.reschedule_reason || ""} onChange={(event) => updateDraft(row.id, "reschedule_reason", event.target.value)} /><button className="secondary" disabled={state.busy || !draft.preferred_date || !draft.preferred_time} onClick={() => action(row, "request_reschedule", draft)}>Request reschedule</button></div>}
        {role === "agent" && row.status === "reschedule_requested" && <div className="tripping-action-box"><input type="date" aria-label="Revised date" value={draft.proposed_date || ""} onChange={(event) => updateDraft(row.id, "proposed_date", event.target.value)} /><input type="time" aria-label="Revised time" value={draft.proposed_time || ""} onChange={(event) => updateDraft(row.id, "proposed_time", event.target.value)} /><input aria-label="Revised meeting location" placeholder="Meeting location" value={draft.meeting_location || row.meeting_location} onChange={(event) => updateDraft(row.id, "meeting_location", event.target.value)} /><input aria-label="Revised instructions" placeholder="Instructions" value={draft.instructions || ""} onChange={(event) => updateDraft(row.id, "instructions", event.target.value)} /><button disabled={state.busy || !draft.proposed_date || !draft.proposed_time} onClick={() => action(row, "revise", { ...draft, meeting_location: draft.meeting_location || row.meeting_location })}>Send revised proposal</button></div>}
        <div className="tripping-actions">{role === "agent" && row.status === "confirmed" && <button onClick={() => action(row, "complete")} disabled={state.busy}>Mark completed</button>}{(["agent", "client", "admin"].includes(role) && !["completed", "cancelled"].includes(row.status)) && <button className="danger" onClick={() => action(row, "cancel")} disabled={state.busy}>Cancel appointment</button>}</div>
        {!!row.history?.length && <details><summary>Schedule history ({row.history.length})</summary><ol>{row.history.map((entry) => <li key={entry.id}>{new Date(entry.created_at).toLocaleString()} — {entry.action.replaceAll("_", " ")} by {entry.changed_by_name || "System"}</li>)}</ol></details>}
      </article>;
    })}</div>}
  </div>;
}
