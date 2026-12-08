import { useCallback, useEffect, useState } from "react";
import api from "../../api";
import { NOTIFICATIONS_UPDATED } from "../../hooks/useNotificationUnreadCount";
import { PageHeader } from "../../components/ui/UI";
import "./Notifications.css";

const REFRESH_INTERVAL_MS = 30_000;
const NOTIFICATION_FILTERS = [
  { id: "all", label: "All" },
  { id: "reservation", label: "Reservation Approval" },
  { id: "property_tripping", label: "Property Tripping" },
];

function formatDateTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatSchedule(date, time) {
  if (!date || !time) return "";
  const value = new Date(`${date}T${time}`);
  if (Number.isNaN(value.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(value);
}

function statusLabel(value) {
  return String(value || "").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function distinctEventTime(value, createdAt) {
  if (!value) return "";
  const eventTime = new Date(value).getTime();
  const notificationTime = new Date(createdAt).getTime();
  if (Number.isFinite(eventTime) && Number.isFinite(notificationTime) && Math.abs(eventTime - notificationTime) < 60_000) return "";
  return formatDateTime(value);
}

export function notificationDetailRows(notification) {
  const details = notification?.details || {};
  const property = [details.subdivision, details.block_number && `Block ${details.block_number}`, details.lot_number != null && `Lot ${details.lot_number}`].filter(Boolean).join(", ");
  if (notification?.notification_type === "property_tripping") return [
    ["Name", details.client_name],
    ["Subdivision and Details", property],
    ["Date and Time", formatSchedule(details.proposed_date, details.proposed_time)],
    ["Assigned Agent", details.assigned_agent_name],
    ["Status", statusLabel(details.status), details.status],
  ].filter(([, value]) => value);
  if (notification?.notification_type === "reservation") return [
    ["Client Name", details.client_name],
    ["Subdivision and Details", property],
    ["Broker Name", details.broker_name],
    ["Reservation Status", statusLabel(details.reservation_status), details.reservation_status],
    ["Date and Time", distinctEventTime(details.reviewed_at, notification.created_at)],
  ].filter(([, value]) => value);
  return [];
}

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [activeFilter, setActiveFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    return api.get("notifications/")
      .then(({ data }) => { setNotifications(data || []); setError(""); })
      .catch(() => setError("Unable to load notifications."))
      .finally(() => { if (!silent) setLoading(false); });
  }, []);

  useEffect(() => {
    loadNotifications();
    const refresh = () => loadNotifications({ silent: true });
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [loadNotifications]);

  const markAsRead = async (notification) => {
    if (notification.is_read) return;
    try {
      const { data } = await api.patch(`notifications/${notification.id}/read/`);
      setNotifications((current) => current.map((item) => (item.id === data.id ? data : item)));
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED));
    } catch {
      setError("Unable to mark this notification as read.");
    }
  };

  const categoryCounts = notifications.reduce((counts, notification) => {
    counts.all += 1;
    if (notification.notification_type === "reservation") counts.reservation += 1;
    if (notification.notification_type === "property_tripping") counts.property_tripping += 1;
    return counts;
  }, { all: 0, reservation: 0, property_tripping: 0 });
  const filteredNotifications = activeFilter === "all"
    ? notifications
    : notifications.filter((notification) => notification.notification_type === activeFilter);
  const activeFilterLabel = NOTIFICATION_FILTERS.find(({ id }) => id === activeFilter)?.label || "Notifications";

  return (
    <div className="role-dashboard notifications-page">
      <PageHeader title="Notifications" subtitle="Review reservation, property tripping, and account activity updates." />
      <div className="notification-filters" role="group" aria-label="Filter notifications by category">
        {NOTIFICATION_FILTERS.map(({ id, label }) => (
          <button
            type="button"
            className={`notification-filter${activeFilter === id ? " active" : ""}`}
            aria-pressed={activeFilter === id}
            key={id}
            onClick={() => setActiveFilter(id)}
          >
            <span>{label}</span><span className="notification-filter-count">{categoryCounts[id]}</span>
          </button>
        ))}
      </div>
      {error && <p className="notifications-alert" role="alert">{error}</p>}
      {loading ? (
        <section className="role-panel notifications-state" role="status">Loading notifications...</section>
      ) : notifications.length === 0 ? (
        <section className="role-panel notifications-state"><h2>No notifications yet</h2><p>Reservation and property activity updates will appear here.</p></section>
      ) : filteredNotifications.length === 0 ? (
        <section className="role-panel notifications-state"><h2>No {activeFilterLabel.toLowerCase()} notifications</h2><p>Notifications in this category will appear here when available.</p></section>
      ) : (
        <section className="notifications-list" aria-label="Notifications">
          {filteredNotifications.map((notification) => {
            const details = notificationDetailRows(notification);
            return (
            <article className={`notification-card${notification.is_read ? "" : " unread"}`} key={notification.id}>
              {!notification.is_read && <span className="notification-status" aria-label="Unread" />}
              <div className="notification-content">
                <div className="notification-heading">
                  <strong className="notification-title">{notification.title}</strong>
                  {!notification.is_read && <button type="button" className="notification-read-button" onClick={() => markAsRead(notification)}>Mark as read</button>}
                </div>
                {details.length ? <dl className="notification-details">{details.map(([label, value, status]) => <div key={label}><dt>{label}:</dt><dd className={status ? `notification-detail-status status-${status}` : ""}>{value}</dd></div>)}</dl> : <p className="notification-message">{notification.message}</p>}
                <time dateTime={notification.created_at}>{formatDateTime(notification.created_at)}</time>
              </div>
            </article>
          );})}
        </section>
      )}
    </div>
  );
}
