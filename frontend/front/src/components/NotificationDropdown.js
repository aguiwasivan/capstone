import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, LoaderCircle } from "lucide-react";
import { Link } from "react-router-dom";
import api from "../api";
import useNotificationUnreadCount, { NOTIFICATIONS_UPDATED } from "../hooks/useNotificationUnreadCount";
import { notificationPath } from "./navigationConfig";

function formatTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export default function NotificationDropdown({ role }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef(null);
  const unreadCount = useNotificationUnreadCount(true);

  const loadNotifications = useCallback(() => {
    setLoading(true);
    setError("");
    return api.get("notifications/")
      .then(({ data }) => setNotifications((data || []).slice(0, 6)))
      .catch(() => setError("Unable to load notifications."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (open) loadNotifications();
  }, [open, loadNotifications]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const markAsRead = async (notification) => {
    if (notification.is_read) return;
    try {
      const { data } = await api.patch(`notifications/${notification.id}/read/`);
      setNotifications((items) => items.map((item) => item.id === data.id ? data : item));
      window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED));
    } catch {
      setError("Unable to mark this notification as read.");
    }
  };

  return (
    <div className="header-notifications" ref={rootRef}>
      <button
        type="button"
        className="header-notification-trigger"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" />
        {unreadCount > 0 && <span className="header-notification-badge">{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>

      {open && (
        <section className="notification-dropdown" role="dialog" aria-label="Recent notifications">
          <div className="notification-dropdown-heading">
            <div><strong>Notifications</strong><span>{unreadCount ? `${unreadCount} unread` : "You're all caught up"}</span></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close notifications">×</button>
          </div>
          <div className="notification-dropdown-list">
            {loading && <div className="notification-dropdown-state" role="status"><LoaderCircle className="notification-spinner" /> Loading...</div>}
            {!loading && error && <p className="notification-dropdown-error" role="alert">{error}</p>}
            {!loading && !error && notifications.length === 0 && <p className="notification-dropdown-state">No notifications yet.</p>}
            {!loading && notifications.map((notification) => (
              <article className={`notification-dropdown-item${notification.is_read ? "" : " unread"}`} key={notification.id}>
                <button type="button" onClick={() => markAsRead(notification)} aria-label={notification.is_read ? "Notification read" : "Mark notification as read"}>
                  <span className="notification-dropdown-copy">
                    <strong>{notification.title}</strong>
                    <span>{notification.message}</span>
                    <time dateTime={notification.created_at}>{formatTimestamp(notification.created_at)}</time>
                  </span>
                  {notification.is_read ? <Check aria-hidden="true" /> : <i aria-label="Unread" />}
                </button>
              </article>
            ))}
          </div>
          <Link className="notification-dropdown-all" to={notificationPath(role)} onClick={() => setOpen(false)}>View All Notifications</Link>
        </section>
      )}
    </div>
  );
}
