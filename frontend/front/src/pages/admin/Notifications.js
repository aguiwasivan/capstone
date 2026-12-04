import { useCallback, useEffect, useState } from "react";
import api from "../../api";
import { NOTIFICATIONS_UPDATED } from "../../hooks/useNotificationUnreadCount";
import { PageHeader } from "../../components/ui/UI";
import "./Notifications.css";

const REFRESH_INTERVAL_MS = 30_000;

function formatDateTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function Notifications() {
  const [notifications, setNotifications] = useState([]);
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

  return (
    <div className="role-dashboard notifications-page">
      <PageHeader title="Notifications" subtitle="Review broker-approved lot reservations." />
      {error && <p className="notifications-alert" role="alert">{error}</p>}
      {loading ? (
        <section className="role-panel notifications-state" role="status">Loading notifications...</section>
      ) : notifications.length === 0 ? (
        <section className="role-panel notifications-state"><h2>No notifications yet</h2><p>Broker reservation approvals will appear here.</p></section>
      ) : (
        <section className="notifications-list" aria-label="Notifications">
          {notifications.map((notification) => (
            <article className={`role-panel notification-card${notification.is_read ? "" : " unread"}`} key={notification.id}>
              <span className="notification-status" aria-hidden="true" />
              <div className="notification-content">
                <strong>{notification.title}</strong>
                <p>{notification.message}</p>
                <time dateTime={notification.created_at}>{formatDateTime(notification.created_at)}</time>
              </div>
              {!notification.is_read && <button type="button" className="notification-read-button" onClick={() => markAsRead(notification)}>Mark as read</button>}
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
