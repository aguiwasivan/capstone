import { useContext, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  BadgeDollarSign,
  CalendarSearch,
  ChartNoAxesCombined,
  ChartSpline,
  ClipboardCheck,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Settings,
  Trophy,
  User,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { AuthContext } from "../context/AuthContext";
import usePropertyTrippingBadgeCount from "../hooks/usePropertyTrippingBadgeCount";
import { getRoleNavigation } from "./navigationConfig";
import WorkspaceHeader from "./WorkspaceHeader";
import "./RoleLayout.css";

const icons = {
  BadgeCheck,
  BadgeDollarSign,
  CalendarSearch,
  ChartNoAxesCombined,
  ChartSpline,
  ClipboardCheck,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Settings,
  Trophy,
  User,
  UserCog,
  Users,
  X,
};

export function SidebarIcon({ name }) {
  const Icon = icons[name];
  return Icon ? <Icon className="role-sidebar-icon" aria-hidden="true" /> : null;
}

export default function RoleLayout({ roleName, basePath, links: suppliedLinks }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { user, logout } = useContext(AuthContext);
  const role = String(roleName || user?.role || "").toLowerCase();
  const links = useMemo(
    () => suppliedLinks || getRoleNavigation(role, basePath),
    [basePath, role, suppliedLinks],
  );
  const trippingActionCount = usePropertyTrippingBadgeCount(
    links.some((link) => link.showTrippingBadge) ? role : "",
  );
  const displayName = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || user?.username || roleName;
  const activeLink = [...links]
    .sort((left, right) => right.to.length - left.to.length)
    .find((link) =>
      location.pathname === link.to ||
      location.pathname.startsWith(`${link.to}/`) ||
      (location.pathname === basePath && link.to === `${basePath}/dashboard`)
    );
  const pageLabel = location.pathname === `${basePath}/notifications` ? "Notifications" : activeLink?.label;

  const handleLogout = () => {
    setIsSidebarOpen(false);
    logout();
    navigate("/login", { replace: true });
  };

  useEffect(() => setIsSidebarOpen(false), [location.pathname]);

  return (
    <div className={`role-layout${isSidebarOpen ? " sidebar-open" : ""}`}>
      <button
        type="button"
        className="role-sidebar-toggle"
        aria-label={isSidebarOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={isSidebarOpen}
        onClick={() => setIsSidebarOpen((open) => !open)}
      >
        <SidebarIcon name={isSidebarOpen ? "X" : "Menu"} />
      </button>
      <button type="button" className="role-sidebar-backdrop" aria-label="Close navigation" onClick={() => setIsSidebarOpen(false)} />

      <aside className="role-sidebar" aria-label={`${roleName} sidebar`}>
        <div className="role-sidebar-body">
          <div className="role-sidebar-top">
            <div className="role-sidebar-header">
              <span className="role-logo-mark"><img src={`${process.env.PUBLIC_URL}/cityfavor-mark.svg`} alt="" /></span>
              <div><h2>CityFavor</h2><p>{roleName} {role === "client" ? "Portal" : "Panel"}</p></div>
            </div>
            <div className="role-user-card">
              <span className="role-user-avatar">{displayName.charAt(0).toUpperCase()}</span>
              <div><strong>{displayName}</strong><small>{user?.email || `${roleName} account`}</small></div>
            </div>
          </div>

          <nav className="role-sidebar-nav" aria-label={`${roleName} navigation`}>
            {links.map((link, index) => {
              const showSection = link.section && link.section !== links[index - 1]?.section;
              return (
                <div key={link.to} className="role-sidebar-nav-item">
                  {showSection && <span className="role-sidebar-group">{link.section}</span>}
                  <NavLink
                    to={link.to}
                    className={({ isActive }) => {
                      const dashboardAtIndex = location.pathname === basePath && link.to === `${basePath}/dashboard`;
                      return `role-sidebar-link${isActive || dashboardAtIndex ? " active" : ""}`;
                    }}
                  >
                    <SidebarIcon name={link.icon} />
                    <span>{link.label}</span>
                    {link.showTrippingBadge && trippingActionCount > 0 && (
                      <b className="role-sidebar-badge tripping" aria-label={`${trippingActionCount} property tripping proposals require action`}>
                        {trippingActionCount > 99 ? "99+" : trippingActionCount}
                      </b>
                    )}
                  </NavLink>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="role-sidebar-footer">
          <button type="button" className="role-logout-button" onClick={handleLogout}>
            <SidebarIcon name="LogOut" /><span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="role-workspace">
        <WorkspaceHeader roleName={roleName} pageLabel={pageLabel} />
        <main className="role-main-content"><Outlet /></main>
      </div>
    </div>
  );
}
