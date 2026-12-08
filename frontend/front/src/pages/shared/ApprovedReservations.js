import "../../components/RoleDashboard.css";
import "./ApprovedReservations.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../api";
import {
  ConfirmModal,
  EmptyState,
  FilterBar,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  Toast,
} from "../../components/ui/UI";

export function approvedReservationSearchText(reservation) {
  const lot = reservation?.lot || {};
  return [
    reservation?.client_full_name,
    lot.subdivision_name,
    lot.subdivision,
    lot.block,
    lot.block_number,
    lot.lot_number,
  ].filter(Boolean).join(" ").toLowerCase();
}

export function filterApprovedReservations(reservations, search) {
  const query = String(search || "").trim().toLowerCase();
  if (!query) return reservations;
  return reservations.filter((reservation) => approvedReservationSearchText(reservation).includes(query));
}

function formatDate(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-PH", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

export default function ApprovedReservations() {
  const [reservations, setReservations] = useState([]);
  const [stateFilter, setStateFilter] = useState("pending");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [moving, setMoving] = useState(null);
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState(null);

  const loadReservations = useCallback(() => {
    setLoading(true);
    return api.get(`approved-reservations/?state=${stateFilter}`)
      .then((response) => setReservations(response.data))
      .catch(() => {
        setReservations([]);
        setToast({ type: "error", message: "Unable to load approved reservations." });
      })
      .finally(() => setLoading(false));
  }, [stateFilter]);

  useEffect(() => { loadReservations(); }, [loadReservations]);

  const visibleReservations = useMemo(
    () => filterApprovedReservations(reservations, search),
    [reservations, search]
  );

  const moveToSales = async () => {
    if (!selected || moving) return;
    const reservation = selected;
    setMoving(reservation.id);
    setSelected(null);
    try {
      await api.post(`approved-reservations/${reservation.id}/move-to-sales/`);
      setToast({ type: "success", message: "Reservation moved to Sales and is now available in the sales form." });
      await loadReservations();
    } catch (error) {
      setToast({
        type: "error",
        message: error.response?.data?.detail || "Unable to move this reservation to Sales.",
      });
    } finally {
      setMoving(null);
    }
  };

  return (
    <div className="role-dashboard approved-reservations-page">
      <PageHeader
        title="Approved Reservations"
        subtitle="Review approved reservations and explicitly make them eligible for sales recording."
      />
      <Toast type={toast?.type} message={toast?.message} onClose={() => setToast(null)} />

      <FilterBar>
        <label>
          <span>Search</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Client, subdivision, block, or lot"
          />
        </label>
        <label>
          <span>View</span>
          <select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)}>
            <option value="pending">Awaiting transfer</option>
            <option value="moved">Moved to Sales</option>
          </select>
        </label>
      </FilterBar>

      {loading ? (
        <LoadingSpinner label="Loading approved reservations..." />
      ) : visibleReservations.length === 0 ? (
        <EmptyState
          title="No approved reservations found"
          message={search ? "Try a different client, subdivision, block, or lot." : "There are no reservations in this workflow stage."}
        />
      ) : (
        <section className="role-panel approved-reservations-table-wrap">
          <table className="approved-reservations-table">
            <thead>
              <tr>
                <th>Client</th><th>Subdivision</th><th>Block</th><th>Lot</th>
                <th>Area</th><th>Reservation date</th><th>Status</th><th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleReservations.map((reservation) => {
                const lot = reservation.lot || {};
                return (
                  <tr key={reservation.id}>
                    <td><strong>{reservation.client_full_name || "-"}</strong></td>
                    <td>{lot.subdivision_name || lot.subdivision || "-"}</td>
                    <td>{lot.block || lot.block_number || "-"}</td>
                    <td>{lot.lot_number || "-"}</td>
                    <td>{lot.area ? `${lot.area} sqm` : "-"}</td>
                    <td>{formatDate(reservation.created_at)}</td>
                    <td><StatusBadge status={reservation.status} /></td>
                    <td>
                      {reservation.moved_to_sales_at ? (
                        <span className="approved-moved-label">Moved</span>
                      ) : (
                        <button
                          type="button"
                          className="approved-move-button"
                          disabled={moving === reservation.id}
                          onClick={() => setSelected(reservation)}
                        >
                          {moving === reservation.id ? "Moving..." : "Move to Sales"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <ConfirmModal
        open={Boolean(selected)}
        title="Move reservation to Sales?"
        message={selected ? `${selected.client_full_name || "This client"}'s approved reservation will become available in the sales recording dropdown.` : ""}
        confirmLabel="Move to Sales"
        tone="primary"
        onConfirm={moveToSales}
        onCancel={() => setSelected(null)}
      />
    </div>
  );
}
