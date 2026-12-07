import { useCallback, useEffect, useState } from "react";
import api from "../api";
import { ANALYTICS_UPDATED } from "../utils/analyticsRefresh";

const REFRESH_INTERVAL_MS = 30_000;

export const trippingActionStatus = (role) => {
  const normalizedRole = String(role || "").toLowerCase();
  if (normalizedRole === "client") return "pending_confirmation";
  if (normalizedRole === "agent") return "reschedule_requested";
  return "";
};

export default function usePropertyTrippingBadgeCount(role) {
  const status = trippingActionStatus(role);
  const [count, setCount] = useState(0);
  const refresh = useCallback(() => {
    if (!status) {
      setCount(0);
      return;
    }
    api.get(`property-trippings/?status=${status}`)
      .then(({ data }) => setCount(Array.isArray(data) ? data.length : 0))
      .catch(() => setCount(0));
  }, [status]);

  useEffect(() => {
    if (!status) return undefined;
    refresh();
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    window.addEventListener("focus", refresh);
    window.addEventListener(ANALYTICS_UPDATED, refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(ANALYTICS_UPDATED, refresh);
    };
  }, [refresh, status]);

  return count;
}
