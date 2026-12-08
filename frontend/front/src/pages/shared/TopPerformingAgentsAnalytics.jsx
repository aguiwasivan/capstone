import useAnalyticsRefresh from "../../hooks/useAnalyticsRefresh";
import "../../components/RoleDashboard.css";
import "./TopPerformingAgentsAnalytics.css";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import useAnalyticsGet from "../../hooks/useAnalyticsGet";
import AnalyticsSkeleton from "./AnalyticsSkeleton";
import { peso } from "../../components/salesForecastUtils";
import { buildSalesYAxis } from "../../utils/salesChartScale";

const emptyFilters = {
  start_date: "",
  end_date: "",
  year: "",
  subdivision_id: "",
  user_id: "",
  reservation_status: "",
  sales_status: "",
};
const sortableColumns = [
  ["total_sales_amount", "Sales Amount"],
  ["completed_sales", "Completed Sales"],
  ["reservations_handled", "Reservations Handled"],
  ["conversion_rate", "Conversion Rate"],
  ["commission_earned", "Commission Earned"],
];
const pipelineStatusClass = {
  "High Potential": "high",
  "Moderate Potential": "moderate",
  "Needs Follow-Up": "follow-up",
};

function buildQuery(filters) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params.toString();
}
function titleCase(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatCurrency(value) {
  if (value == null) return "Unavailable";
  return `PHP ${Number(value || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatPercent(value) {
  if (value == null) return "Unavailable";
  return `${Number(value || 0).toFixed(2)}%`;
}

export default function TopPerformingAgentsAnalytics({ embedded = false }) {
  const refreshVersion = useAnalyticsRefresh();
  const [filters, setFilters] = useState(emptyFilters);
  const [analytics, setAnalytics] = useState(null);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [detailState, setDetailState] = useState({ loading: false, error: "", transactions: [] });
  const [pipelineForecast, setPipelineForecast] = useState(null);
  const [isLoadingPipeline, setIsLoadingPipeline] = useState(true);
  const [pipelineError, setPipelineError] = useState("");
  const [subdivisions, setSubdivisions] = useState([]);
  const [subdivisionError, setSubdivisionError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [sortKey, setSortKey] = useState("total_sales_amount");
  const [sortDirection, setSortDirection] = useState("desc");
  const [retryVersion, setRetryVersion] = useState(0);
  const [pipelineRetryVersion, setPipelineRetryVersion] = useState(0);

  const get = useAnalyticsGet(`${refreshVersion}:${retryVersion}`);
  const getPipeline = useAnalyticsGet(`${refreshVersion}:${pipelineRetryVersion}`);

  const query = useMemo(() => buildQuery(filters), [filters]);
  const summary = analytics?.summary || {};
  const performanceData = useMemo(() => analytics?.performance_data || [], [analytics]);
  const conversionCountRows = performanceData;
  const topConversionPerformers = useMemo(() => analytics?.top_conversion_performers || [], [analytics]);
  const monthlySalesPerformance = useMemo(() => analytics?.monthly_sales_performance || [], [analytics]);
  const pipelineRows = useMemo(() => pipelineForecast?.agent_pipeline_forecasts || [], [pipelineForecast]);
  const validPipelineChartRows = useMemo(
    () => pipelineRows.filter((row) => Number(row.projected_sales_value || 0) > 0),
    [pipelineRows]
  );
  const pipelineSummary = pipelineForecast?.summary || {};
  const predictedTopAgent = pipelineSummary.predicted_top_agent || {};
  const hasPipelineData = pipelineRows.length > 0;
  const hasPipelineCommission = pipelineRows.some((row) => row.projected_commission !== null && row.projected_commission !== undefined);
  const userOptions = analytics?.agent_options || [];
  const sortedRows = useMemo(() => {
    return [...performanceData].sort((left, right) => {
      const leftValue = Number(left[sortKey] || 0);
      const rightValue = Number(right[sortKey] || 0);
      const direction = sortDirection === "asc" ? 1 : -1;
      return (leftValue - rightValue) * direction;
    });
  }, [performanceData, sortDirection, sortKey]);
  const monthlyChartData = useMemo(
    () => buildMonthlySalesChartData(monthlySalesPerformance),
    [monthlySalesPerformance]
  );
  const monthlyLineNames = useMemo(
    () => Array.from(new Map(monthlySalesPerformance.map((item) => [item.user_id, { id: item.user_id, name: item.name }])).values()).slice(0, 6),
    [monthlySalesPerformance]
  );
  const monthlySalesAxis = useMemo(
    () => buildSalesYAxis(monthlyChartData, monthlyLineNames.map((person) => `agent_${person.id}`)),
    [monthlyChartData, monthlyLineNames]
  );
  const hasData =
    performanceData.some((item) => item.total_sales_amount || item.reservations_handled || item.completed_sales) ||
    monthlySalesPerformance.length;

  useEffect(() => {
    if (!selectedAgent) return undefined;
    let active = true;
    setDetailState({ loading: true, error: "", transactions: [] });
    const params = new URLSearchParams(query);
    params.set("user_id", selectedAgent.user_id);
    params.set("details", "1");
    get(`analytics/top-performing-agents/?${params.toString()}`)
      .then(({ data }) => { if (active) setDetailState({ loading: false, error: "", transactions: data.transactions || [] }); })
      .catch(() => { if (active) setDetailState({ loading: false, error: "Unable to load sales details.", transactions: [] }); });
    return () => { active = false; };
  }, [selectedAgent, query, get]);

  useEffect(() => {
    let active = true;
    get("subdivisions/", { params: { compact: "true" } }).then((res) => {
      if (active) { setSubdivisions(res.data); setSubdivisionError(""); }
    }).catch(() => { if (active) setSubdivisionError("Subdivision filters could not be loaded."); });
    return () => { active = false; };
  }, [get]);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setError("");

    get(`analytics/top-performing-agents/${query ? `?${query}` : ""}`)
      .then((res) => {
        if (!isMounted) return;
        setAnalytics(res.data);
      })
      .catch((apiError) => {
        if (!isMounted) return;
        setAnalytics(null);
        setError(apiError.response?.data?.detail || "Unable to load top performing agents analytics.");
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [query, get]);

  useEffect(() => {
    let isMounted = true;
    setIsLoadingPipeline(true);
    setPipelineError("");

    getPipeline(`analytics/agent-sales-pipeline-forecast/${query ? `?${query}` : ""}`)
      .then((res) => {
        if (!isMounted) return;
        setPipelineForecast(res.data);
      })
      .catch((apiError) => {
        if (!isMounted) return;
        setPipelineForecast(null);
        setPipelineError(
          apiError.response?.data?.detail ||
          apiError.response?.data?.message ||
          "Agent sales pipeline forecast is unavailable right now."
        );
      })
      .finally(() => {
        if (isMounted) setIsLoadingPipeline(false);
      });

    return () => {
      isMounted = false;
    };
  }, [query, getPipeline]);

  const updateFilter = (event) => {
    const { name, value } = event.target;
    setSelectedAgent(null);
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const resetFilters = () => {
    setSelectedAgent(null);
    setFilters(emptyFilters);
  };

  const changeSort = (nextSortKey) => {
    if (nextSortKey === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextSortKey);
      setSortDirection("desc");
    }
  };

  return (
    <div className="role-dashboard top-agents-analytics">
      {!embedded && (
        <div className="role-dashboard-header">
          <div>
            <h1>Top Performing Agents Analytics</h1>
            <p>Compare agent sales volume, handled reservations, commissions, and conversion performance.</p>
          </div>
        </div>
      )}

      <section className="role-panel performance-filter-panel" aria-label="Top performing agents filters">
        <div className="performance-filter-grid">
          <label>
            Start Date
            <input name="start_date" type="date" value={filters.start_date} onChange={updateFilter} />
          </label>
          <label>
            End Date
            <input name="end_date" type="date" value={filters.end_date} onChange={updateFilter} />
          </label>
          <label>
            Year
            <input name="year" type="number" min="2000" max="2100" value={filters.year} onChange={updateFilter} placeholder="All years" />
          </label>
          <label>
            Subdivision
            <select name="subdivision_id" value={filters.subdivision_id} onChange={updateFilter}>
              <option value="">All subdivisions</option>
              {subdivisions.map((subdivision) => (
                <option key={subdivision.id} value={subdivision.id}>{subdivision.name}</option>
              ))}
            </select>
          </label>
          <label>
            Agent
            <select name="user_id" value={filters.user_id} onChange={updateFilter}>
              <option value="">All agents</option>
              {userOptions.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Reservation Status
            <select name="reservation_status" value={filters.reservation_status} onChange={updateFilter}>
              <option value="">All reservation statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="declined">Declined</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label>
            Sales Status
            <select name="sales_status" value={filters.sales_status} onChange={updateFilter}>
              <option value="">Completed sales</option>
            </select>
          </label>
          <button type="button" onClick={resetFilters}>Reset Filters</button>
        </div>
      </section>

      {subdivisionError && <p role="alert">{subdivisionError}</p>}
      {error && <div className="analytics-section-error" role="alert"><p>{error}</p><button className="analytics-retry-button" type="button" onClick={() => setRetryVersion((value) => value + 1)}>Retry agent performance</button></div>}
      {isLoading && <AnalyticsSkeleton label="Loading agent performance..." cards={5} charts={3} />}
      {!isLoading && !error && !hasData && (
        <p className="performance-state">No performance activity found for the selected filters.</p>
      )}

      {!isLoading && !error && analytics && <div className="analytics-section-content">
      <p className="performance-state">{analytics.data_limitation_message}</p>
      <p>Date boundaries use {analytics.time_zone || "the server timezone"}; sales filters use sale dates. Agent totals exclude transactions without a recorded agent; reports include all authorized transactions.</p>
      <div className="role-stat-grid performance-summary-grid">
        <section className="role-stat-card"><p>Active Agents</p><strong>{summary.total_agents || 0}</strong><span>Available agent accounts</span></section>
        <section className="role-stat-card"><p>Agent Sales Amount</p><strong>{formatCurrency(summary.total_sales_amount)}</strong><span>Generated by agents</span></section>
        <section className="role-stat-card"><p>Agent Reservations</p><strong>{summary.total_reservations_handled ?? "Unavailable"}</strong><span>Handled by agents</span></section>
        <section className="role-stat-card"><p>Agent Completed Sales</p><strong>{summary.total_completed_sales || 0}</strong><span>Recorded agent transactions</span></section>
        <section className="role-stat-card"><p>Agent Conversion Rate</p><strong>{formatPercent(summary.overall_conversion_rate)}</strong><span>Sales per handled reservation</span></section>
      </div>

      <section className="role-panel top-performer-card">
        <div>
          <p className="performance-eyebrow">Top Performing Agent</p>
          <h2>{summary.top_performer?.name || "No top performing agent yet"}</h2>
          <p>
            Ranked by highest sales amount, then completed sales.
          </p>
        </div>
        {summary.top_performer && (
          <div className="top-performer-metrics">
            <span>Agent</span>
            <strong>{formatCurrency(summary.top_performer.sales_amount)}</strong>
            <small>{summary.top_performer.completed_sales} sales | {formatPercent(summary.top_performer.conversion_rate)}</small>
          </div>
        )}
      </section>

      <section className="performance-chart-grid">
        <article className="role-panel performance-chart-card">
          <div className="performance-chart-heading">
            <h2>Completed Sales by Agent</h2>
            <p>Recorded completed transactions, including agents with no sales.</p>
          </div>
          <div style={{ overflowX: "auto" }}>
            <div className="performance-chart" style={{ minWidth: Math.max(450, performanceData.length * 100) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={performanceData} margin={{ bottom: 30 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={65} tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} label={{ value: "Completed sales", angle: -90, position: "insideLeft" }} />
                  <Tooltip formatter={(value) => [value, "Completed sales"]} />
                  <Bar isAnimationActive={false} dataKey="completed_sales" name="Completed sales" radius={[6, 6, 0, 0]}>
                    {performanceData.map((row, index) => <Cell key={row.user_id} fill={index % 2 ? "#4d9c67" : "#15803d"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </article>

        <section className="agent-conversion-section" aria-label="Agent Sales Conversion Performance">
          <header><h2>Agent Sales Conversion Performance</h2><p>Assigned reservation counts, recorded sales, and reservation conversion rates.</p></header>
          <div className="agent-conversion-grid">
        <article className="role-panel performance-chart-card">
          <div className="performance-chart-heading">
            <h2>Reservations Handled vs Completed Sales per Agent</h2>
            <p>Assigned reservations and recorded completed sales for each agent.</p>
          </div>
          <div className="performance-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={conversionCountRows}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar isAnimationActive={false} dataKey="reservations_handled" name="Reservations" fill="#2563eb" radius={[6, 6, 0, 0]} />
                <Bar isAnimationActive={false} dataKey="completed_sales" name="Completed Sales" fill="#15803D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="role-panel performance-chart-card">
          <div className="performance-chart-heading">
            <h2>Conversion Rate per Agent</h2>
            <p>Percentage of assigned reservations that resulted in a completed sale. Direct sales are excluded from this rate.</p>
          </div>
          <div className="performance-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topConversionPerformers}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tickFormatter={(value) => `${value}%`} />
                <Tooltip formatter={(value) => formatPercent(value)} />
                <Bar isAnimationActive={false} dataKey="conversion_rate" name="Conversion Rate" fill="#7c3aed" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

          </div>
        </section>

        <article className="role-panel performance-chart-card">
          <div className="performance-chart-heading">
            <h2>Monthly Sales Performance</h2>
            <p>Monthly sales amount by agent.</p>
          </div>
          <div className="performance-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyChartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis scale={monthlySalesAxis.scale} domain={monthlySalesAxis.domain} tickFormatter={(value) => peso(value, true)} />
                <Tooltip formatter={(value) => peso(value)} />
                <Legend />
                {monthlyLineNames.map((person, index) => (
                  <Line
                    isAnimationActive={false}
                    key={person.id}
                    type="monotone"
                    dataKey={`agent_${person.id}`}
                    name={`${person.name} (#${person.id})`}
                    stroke={agentLineColor(person.name, index)}
                    strokeWidth={3}
                    dot={{ r: 4, strokeWidth: 2 }}
                    connectNulls={true}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>


      </section>

      <section className="role-panel properties-panel performance-table-panel">
        <div className="properties-panel-header">
          <div>
            <h2>Performance Ranking</h2>
            <p>Sortable agent details. Rank remains the overall sales rank when sorting another column.</p>
          </div>
          <div className="performance-sort-controls">
            {sortableColumns.map(([key, label]) => (
              <button key={key} type="button" className={sortKey === key ? "active" : ""} onClick={() => changeSort(key)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="properties-table-wrap">
          <table className="properties-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Name</th>
                <th>Sales Amount</th>
                <th>Reservations</th>
                <th>Completed Sales</th>
                <th>Conversion</th>
                <th>Commission Earned</th>
                <th>Pending Commission</th>
                <th>Status</th><th>Sales details</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => (
                <tr key={`${row.role}-${row.user_id}`}>
                  <td>{row.rank}</td>
                  <td>{row.name}</td>
                  <td>{formatCurrency(row.total_sales_amount)}</td>
                  <td>{row.reservations_handled ?? "Unavailable"}</td>
                  <td>{row.completed_sales}</td>
                  <td>{formatPercent(row.conversion_rate)}</td>
                  <td>{formatCurrency(row.commission_earned)}</td>
                  <td>{formatCurrency(row.pending_commission)}</td>
                  <td><span className={`performance-status ${row.status}`}>{titleCase(row.status)}</span></td>
                  <td><button type="button" aria-expanded={selectedAgent?.user_id === row.user_id} onClick={() => setSelectedAgent(selectedAgent?.user_id === row.user_id ? null : row)}>View Details</button></td>
                </tr>
              ))}
              {!sortedRows.length && (
                <tr>
                  <td colSpan="10">No top performing agent rows found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {selectedAgent && <section className="role-panel" aria-label="Agent sales details">
          <h2>Sales details: {selectedAgent.name}</h2>
          <button type="button" onClick={() => setSelectedAgent(null)}>Close details</button>
          {detailState.loading && <p role="status">Loading sales details...</p>}
          {detailState.error && <p role="alert">{detailState.error}</p>}
          {!detailState.loading && !detailState.error && <div className="properties-table-wrap"><table className="properties-table">
            <thead><tr><th>Agent</th><th>Manager</th><th>Broker</th><th>Buyer</th><th>Property</th><th>Lot area (sqm)</th><th>Selling price</th><th>Sale date</th><th>Status</th></tr></thead>
            <tbody>{detailState.transactions.map((sale) => <tr key={sale.id}>
              <td>{sale.agent_name || "—"}</td><td>{sale.manager_name || "—"}</td><td>{sale.broker_name || "—"}</td><td>{sale.client_name || "—"}</td>
              <td>{[sale.subdivision_name || sale.project, sale.block_number && `Block ${sale.block_number}`, sale.lot_number && `Lot ${sale.lot_number}`].filter(Boolean).join(", ") || "—"}</td>
              <td>{sale.lot_area ?? "—"}</td><td>{formatCurrency(sale.total_contract_price)}</td><td>{sale.sale_date}</td><td>{sale.transaction_status}</td>
            </tr>)}{!detailState.transactions.length && <tr><td colSpan="9">No completed sales for this agent and the selected filters.</td></tr>}</tbody>
          </table></div>}
        </section>}
      </section>
      </div>}
      <section className="role-panel">
        <section className="agent-pipeline-forecast" aria-label="Agent sales pipeline forecast">
          <div className="performance-chart-heading">
            <h2>Agent Sales Pipeline Forecast</h2>
            <p>Projected sales potential based on active approved reservations and conversion probability.</p>
          </div>

          {isLoadingPipeline ? (
            <AnalyticsSkeleton label="Loading agent sales pipeline forecast..." cards={4} charts={1} />
          ) : pipelineError ? (
            <div className="analytics-section-error" role="alert"><p>{pipelineError}</p><button className="analytics-retry-button" type="button" onClick={() => setPipelineRetryVersion((value) => value + 1)}>Retry pipeline forecast</button></div>
          ) : !hasPipelineData ? (
            <p className="performance-state">No active approved reservations match these filters.</p>
          ) : (
            <>
              <p className="agent-pipeline-note">{pipelineForecast?.message}</p>
              <div className="role-stat-grid agent-pipeline-summary-grid">
                <section className="role-stat-card">
                  <p>Predicted Top Agent</p>
                  <strong>{predictedTopAgent.agent_name || "-"}</strong>
                  <span>Highest projected pipeline</span>
                </section>
                <section className="role-stat-card">
                  <p>Projected Sales Value</p>
                  <strong>{formatCurrency(pipelineSummary.total_projected_pipeline_value)}</strong>
                  <span>Weighted by conversion probability</span>
                </section>
                <section className="role-stat-card">
                  <p>Expected Conversions</p>
                  <strong>{predictedTopAgent.expected_converted_reservations == null ? "Unavailable" : Number(predictedTopAgent.expected_converted_reservations).toFixed(2)}</strong>
                  <span>Predicted top agent</span>
                </section>
                <section className="role-stat-card">
                  <p>Active Approved Reservations</p>
                  <strong>{pipelineSummary.total_active_approved_reservations || 0}</strong>
                  <span>{pipelineSummary.unassigned_reservations || 0} unassigned; assign from Reservation Requests</span>
                </section>
                {hasPipelineCommission && (
                  <section className="role-stat-card">
                    <p>Projected Commission</p>
                    <strong>{formatCurrency(predictedTopAgent.projected_commission)}</strong>
                    <span>When commission data is available</span>
                  </section>
                )}
              </div>

              <article className="role-panel performance-chart-card agent-pipeline-chart-card">
                <div className="performance-chart-heading">
                  <h2>Projected Sales Value per Agent</h2>
                  <p>Agents with valid active approved reservation pipeline data.</p>
                </div>
                <div className="performance-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={validPipelineChartRows}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="agent_name" tick={{ fontSize: 11 }} />
                      <YAxis tickFormatter={(value) => `PHP ${Number(value || 0).toLocaleString("en-PH")}`} />
                      <Tooltip formatter={(value) => formatCurrency(value)} />
                      <Bar isAnimationActive={false} dataKey="projected_sales_value" name="Projected Sales Value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>

              <div className="properties-table-wrap">
                <table className="properties-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Agent</th>
                      <th>Approved Reservations</th>
                      <th>Expected Conversions</th>
                      <th>Projected Sales Value</th>
                      {hasPipelineCommission && <th>Projected Commission</th>}
                      <th>Pipeline Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pipelineRows.map((row) => (
                      <tr key={row.agent_id ?? "unassigned"}>
                        <td>{row.rank}</td>
                        <td>{row.agent_name}</td>
                        <td>{row.active_approved_reservations}</td>
                        <td>{row.expected_converted_reservations == null ? "Unavailable" : Number(row.expected_converted_reservations).toFixed(2)}</td>
                        <td>{formatCurrency(row.projected_sales_value)}</td>
                        {hasPipelineCommission && (
                          <td>
                            {row.projected_commission === null || row.projected_commission === undefined
                              ? "-"
                              : formatCurrency(row.projected_commission)}
                          </td>
                        )}
                        <td>
                          <span className={`pipeline-status ${pipelineStatusClass[row.pipeline_label] || "moderate"}`}>
                            {row.pipeline_label || "Moderate Potential"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="agent-pipeline-note">
                This forecast is a decision-support tool based on active approved reservations and predicted conversion probabilities. It does not guarantee completed sales.
              </p>
            </>
          )}
        </section>
      </section>
    </div>
  );
}
const NAMED_AGENT_COLORS = new Map([
  ["arnel caparros", "#2563eb"],
  ["john allen bonggay", "#dc2626"],
  ["tony stark", "#7c3aed"],
  ["vince quinto", "#15803d"],
]);
const FALLBACK_AGENT_COLORS = ["#f59e0b", "#0f766e", "#0369a1", "#be123c", "#6d28d9", "#047857"];

export function agentLineColor(name, fallbackIndex = 0) {
  return NAMED_AGENT_COLORS.get(String(name || "").trim().toLowerCase())
    || FALLBACK_AGENT_COLORS[fallbackIndex % FALLBACK_AGENT_COLORS.length];
}

export function buildMonthlySalesChartData(monthlySalesPerformance = []) {
  const rowsByMonth = new Map();
  monthlySalesPerformance.forEach((item) => {
    if (!item?.month || !item?.month_key || item.user_id == null) return;
    if (!rowsByMonth.has(item.month_key)) {
      rowsByMonth.set(item.month_key, { month: item.month, month_key: item.month_key });
    }
    const amount = Number(item.sales_amount);
    // Preserve missing values as gaps; connectNulls spans them visually without
    // presenting a fabricated zero-sales observation.
    rowsByMonth.get(item.month_key)[`agent_${item.user_id}`] =
      item.sales_amount == null || item.sales_amount === "" || !Number.isFinite(amount) ? null : amount;
  });
  return [...rowsByMonth.values()].sort((left, right) => String(left.month_key).localeCompare(String(right.month_key)));
}
