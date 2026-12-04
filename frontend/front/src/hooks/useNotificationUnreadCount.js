import { useCallback, useEffect, useState } from "react";
import api from "../api";

export const NOTIFICATIONS_UPDATED = "cityfavor-notifications-updated";
const REFRESH_INTERVAL_MS = 30_000;

export default function useNotificationUnreadCount(enabled = true) {
  const [unreadCount, setUnreadCount] = useState(0);
  const refresh = useCallback(() => {
    if (!enabled) return;
    api.get("notifications/")
      .then(({ data }) => setUnreadCount((data || []).filter((item) => !item.is_read).length))
      .catch(() => setUnreadCount(0));
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;
    refresh();
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener(NOTIFICATIONS_UPDATED, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(NOTIFICATIONS_UPDATED, refresh);
    };
  }, [enabled, refresh]);

  return unreadCount;
}
