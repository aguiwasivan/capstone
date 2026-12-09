import { useEffect, useState } from "react";
import api from "../../api";

const SEARCH_DEBOUNCE_MS = 350;
const SEARCH_FILTERS = {
  all: { label: "All Fields", placeholder: "Search block, lot, sqm, or price..." },
  block: { label: "Block", placeholder: "Enter an exact block number..." },
  lot_number: { label: "Lot Number", placeholder: "Enter an exact lot number..." },
  area: { label: "Area (SQM)", placeholder: "Enter an exact area in sqm..." },
  price: { label: "Selling Price", placeholder: "Enter an exact selling price..." },
};

function peso(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return "Unavailable";
  return new Intl.NumberFormat("en-PH", {
    style: "currency", currency: "PHP", currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(numeric);
}

export default function AvailableLotsDirectory({ refreshVersion = 0 }) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [subdivisionId, setSubdivisionId] = useState("");
  const [searchField, setSearchField] = useState("all");
  const [page, setPage] = useState(1);
  const [payload, setPayload] = useState({ results: [], subdivisions: [], count: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const activeSearchField = debouncedSearch ? searchField : "all";

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get("lots/", {
      params: {
        available: true,
        subdivision_id: subdivisionId || undefined,
        search: debouncedSearch || undefined,
        search_field: activeSearchField !== "all" ? activeSearchField : undefined,
        page,
        page_size: 25,
      },
      signal: controller.signal,
    }).then(({ data }) => {
      setPayload(data);
      if (data.page && data.page !== page) setPage(data.page);
    }).catch((requestError) => {
      if (requestError.code !== "ERR_CANCELED") {
        setError(requestError.response?.data?.detail || "Unable to load available lots.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [activeSearchField, debouncedSearch, page, refreshVersion, subdivisionId]);

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setSubdivisionId("");
    setSearchField("all");
    setPage(1);
  };

  return <section className="available-lots-directory" aria-labelledby="available-lots-title">
    <div className="available-lots-heading">
      <div><p className="lot-panel-eyebrow">Current Inventory</p><h2 id="available-lots-title">Available Lots</h2>
        <p>Lots currently eligible for reservation, synchronized with the database.</p></div>
      <span>{payload.count || 0} available</span>
    </div>
    <div className="available-lots-filters">
      <label>Subdivision
        <select value={subdivisionId} onChange={(event) => { setSubdivisionId(event.target.value); setPage(1); }}>
          <option value="">All Subdivisions</option>
          {(payload.subdivisions || []).map((subdivision) => <option key={subdivision.id} value={subdivision.id}>{subdivision.name}</option>)}
        </select>
      </label>
      <label>Filter By
        <select value={searchField} onChange={(event) => { setSearchField(event.target.value); setPage(1); }}>
          {Object.entries(SEARCH_FILTERS).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
        </select>
      </label>
      <label className="available-lots-search">Search
        <input value={search} inputMode={searchField === "all" ? "search" : "decimal"} placeholder={SEARCH_FILTERS[searchField].placeholder} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
      </label>
      <button type="button" onClick={clearFilters} disabled={!search && !subdivisionId && searchField === "all"}>Clear filters</button>
    </div>
    {error && <p className="available-lots-message error" role="alert">{error}</p>}
    {loading && <p className="available-lots-message" role="status">Loading available lots...</p>}
    {!loading && !error && !(payload.results || []).length && <div className="available-lots-empty" role="status"><span aria-hidden="true">&#x2315;</span><div><strong>No matching available lots</strong><p>Try adjusting your subdivision, filter type, or search value.</p></div></div>}
    {!error && (payload.results || []).length > 0 && <div className="available-lots-table-wrap">
      <table>
        <caption className="sr-only">Available lots from the CityFavor database</caption>
        <thead><tr><th>Subdivision</th><th>Block</th><th>Lot Number</th><th>Area (sqm)</th><th>Selling Price</th><th>Status</th></tr></thead>
        <tbody>{payload.results.map((lot) => <tr key={lot.id}>
          <td data-label="Subdivision">{lot.subdivision_name || "Unassigned"}</td>
          <td data-label="Block">{lot.block}</td>
          <td data-label="Lot Number">{lot.lot_number}</td>
          <td data-label="Area (sqm)">{Number(lot.area).toLocaleString("en-PH")}</td>
          <td data-label="Selling Price">{peso(lot.price)}</td>
          <td data-label="Status"><span className="available-lot-status">Available</span></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {!error && payload.total_pages > 1 && <nav className="available-lots-pagination" aria-label="Available lots pages">
      <button type="button" disabled={!payload.previous || loading} onClick={() => setPage(payload.previous)}>Previous</button>
      <span>Page {payload.page} of {payload.total_pages}</span>
      <button type="button" disabled={!payload.next || loading} onClick={() => setPage(payload.next)}>Next</button>
    </nav>}
  </section>;
}
