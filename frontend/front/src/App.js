// src/App.js
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import { AuthProvider, AuthContext } from "./context/AuthContext";
import { lazy, Suspense, useContext } from "react";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ProtectedRoute from "./components/ProtectedRoutes";
import RoleLayout from "./components/RoleLayout";

import ClientLayout from "./pages/clients/ClientLayout";

import AccessDenied from "./pages/shared/AccessDenied";
const Dashboard = lazy(() => import("./pages/admin/Dashboard"));
const Notifications = lazy(() => import("./pages/admin/Notifications"));
const Settings = lazy(() => import("./pages/admin/Settings"));
const Users = lazy(() => import("./pages/admin/Users"));
const AdminLotEditFrame = lazy(() => import("./pages/admin/AdminLotEditFrame"));
const Properties = lazy(() => import("./pages/clients/Properties"));
const Reservations = lazy(() => import("./pages/clients/Reservations"));
const LotDetailsFrame = lazy(() => import("./pages/clients/LotDetailsFrame"));
const Profile = lazy(() => import("./pages/clients/Profile"));
const ManagerDashboard = lazy(() => import("./pages/manager/Dashboard"));
const BrokerDashboard = lazy(() => import("./pages/broker/Dashboard"));
const ReservationRequests = lazy(() => import("./pages/shared/ReservationRequests"));
const ReservationAnalytics = lazy(() => import("./pages/shared/ReservationAnalytics"));
const TopPerformingAgentsAnalytics = lazy(() => import("./pages/shared/TopPerformingAgentsAnalytics"));
const AnalyticsDashboard = lazy(() => import("./pages/shared/AnalyticsDashboard"));
const SalesTransactions = lazy(() => import("./pages/shared/SalesTransactions"));
const ApprovedReservations = lazy(() => import("./pages/shared/ApprovedReservations"));
const AgentDashboard = lazy(() => import("./pages/agents/Dashboard"));
const PropertyTrippings = lazy(() => import("./pages/shared/PropertyTrippings"));
const Reports = lazy(() => import("./pages/admin/Reports"));

function ReportsRoute() {
  return (
    <Suspense fallback={<div className="role-dashboard"><p role="status">Loading sales reports...</p></div>}>
      <Reports />
    </Suspense>
  );
}

function RoleAccess({ user, allowedRoles, children }) {
  const userRole = String(user?.role || "").toLowerCase();
  const normalizedAllowedRoles = allowedRoles.map((role) => role.toLowerCase());

  if (!normalizedAllowedRoles.includes(userRole)) {
    return <AccessDenied />;
  }

  return children;
}

function AppRoutes() {
  const { user } = useContext(AuthContext);

  return (
    <Suspense fallback={<div className="role-dashboard"><p role="status">Loading page...</p></div>}><Routes>
      {/* PUBLIC ROUTES */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/client/lot-details/:blueprintId/:lotId" element={<ProtectedRoute user={user} role="client"><LotDetailsFrame /></ProtectedRoute>} />
      <Route path="/admin/lot-edit/:blueprintId/:lotId" element={<ProtectedRoute user={user} role="admin"><AdminLotEditFrame /></ProtectedRoute>} />

      {/* ================= ADMIN ================= */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute user={user} role="admin">
            <RoleLayout roleName="Admin" basePath="/admin" />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="users" element={<Users />} />
        <Route path="properties" element={<Properties />} />
        <Route path="blueprints" element={<Navigate to="/admin/properties" replace />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="approved-reservations" element={<ApprovedReservations />} />
        <Route path="sales" element={<SalesTransactions />} />
        <Route path="trippings" element={<PropertyTrippings />} />
        <Route path="reports" element={<ReportsRoute />} />
        <Route path="analytics-dashboard" element={<AnalyticsDashboard />} />
        <Route path="reservation-analytics" element={<ReservationAnalytics />} />
        <Route path="top-performing-agents" element={<TopPerformingAgentsAnalytics />} />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      {/* ================= CLIENT ================= */}
      <Route
        path="/client"
        element={
          <ProtectedRoute user={user} role="client">
            <ClientLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/client/lot" replace />} />
        <Route path="dashboard" element={<Navigate to="/client/lot" replace />} />
        <Route path="lot" element={<Properties />} />
        <Route path="blueprint" element={<Navigate to="/client/lot" replace />} />
        <Route path="reservations" element={<Reservations />} />
        <Route path="trippings" element={<PropertyTrippings />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      {/* ================= OTHER ROLES ================= */}
      <Route
        path="/manager"
        element={
          <ProtectedRoute user={user} role="manager">
            <RoleLayout roleName="Manager" basePath="/manager" />
          </ProtectedRoute>
        }
      >
        <Route index element={<ManagerDashboard />} />
        <Route path="dashboard" element={<ManagerDashboard />} />
        <Route path="properties" element={<Properties />} />
        <Route path="sales" element={<SalesTransactions />} />
        <Route path="requests" element={<ReservationRequests reviewerRole="Manager" />} />
        <Route path="trippings" element={<PropertyTrippings />} />
        <Route path="notifications" element={<Notifications />} />
        <Route
          path="reports"
          element={
            <RoleAccess user={user} allowedRoles={["admin", "manager"]}>
              <ReportsRoute />
            </RoleAccess>
          }
        />
        <Route
          path="analytics-dashboard"
          element={
            <RoleAccess user={user} allowedRoles={["admin", "manager"]}>
              <AnalyticsDashboard />
            </RoleAccess>
          }
        />
        <Route
          path="reservation-analytics"
          element={
            <RoleAccess user={user} allowedRoles={["admin", "manager"]}>
              <ReservationAnalytics />
            </RoleAccess>
          }
        />
        <Route
          path="top-performing-agents"
          element={
            <RoleAccess user={user} allowedRoles={["admin", "manager"]}>
              <TopPerformingAgentsAnalytics />
            </RoleAccess>
          }
        />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route
        path="/broker"
        element={
          <ProtectedRoute user={user} role="broker">
            <RoleLayout roleName="Broker" basePath="/broker" />
          </ProtectedRoute>
        }
      >
        <Route index element={<BrokerDashboard />} />
        <Route path="dashboard" element={<BrokerDashboard />} />
        <Route path="properties" element={<Properties />} />
        <Route path="sales" element={<SalesTransactions />} />
        <Route path="requests" element={<ReservationRequests reviewerRole="Broker" />} />
        <Route path="trippings" element={<PropertyTrippings />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="reports" element={<AccessDenied />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route
        path="/agent"
        element={
          <ProtectedRoute user={user} role="agent">
            <RoleLayout roleName="Agent" basePath="/agent" />
          </ProtectedRoute>
        }
      >
        <Route index element={<AgentDashboard />} />
        <Route path="dashboard" element={<AgentDashboard />} />
        <Route path="properties" element={<Properties />} />
        <Route path="sales" element={<SalesTransactions />} />
        <Route path="requests" element={<ReservationRequests reviewerRole="Agent" canReview={false} />} />
        <Route path="trippings" element={<PropertyTrippings />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="reports" element={<AccessDenied />} />
        <Route path="profile" element={<Profile />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes></Suspense>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
