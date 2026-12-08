const group = {
  main: "Main",
  property: "Property Management",
  sales: "Reservations & Sales",
  analytics: "Reports",
  users: "User Management",
  account: "Account",
};

const navigation = {
  admin: [
    ["Dashboard", "dashboard", group.main, "LayoutDashboard"],
    ["Lot Visualization", "properties", group.property, "Map"],
    ["Property Trippings", "trippings", group.property, "CalendarSearch"],
    ["Approved Reservations", "approved-reservations", group.sales, "BadgeCheck"],
    ["Sales Transactions", "sales", group.sales, "BadgeDollarSign"],
    ["Reports", "reports", group.analytics, "FileBarChart"],
    ["Users", "users", group.users, "Users"],
    ["Profile", "profile", group.account, "UserCog"],
    ["Settings", "settings", group.account, "Settings"],
  ],
  manager: [
    ["Dashboard", "dashboard", group.main, "LayoutDashboard"],
    ["Lot Visualization", "properties", group.property, "Map"],
    ["Property Trippings", "trippings", group.property, "CalendarSearch"],
    ["Reservation Requests", "requests", group.sales, "ClipboardCheck"],
    ["Sales Transactions", "sales", group.sales, "BadgeDollarSign"],
    ["Reports", "reports", group.analytics, "FileBarChart"],
    ["Profile", "profile", group.account, "User"],
  ],
  broker: [
    ["Dashboard", "dashboard", group.main, "LayoutDashboard"],
    ["Lot Visualization", "properties", group.property, "Map"],
    ["Property Trippings", "trippings", group.property, "CalendarSearch"],
    ["Reservation Requests", "requests", group.sales, "ClipboardCheck"],
    ["Sales Transactions", "sales", group.sales, "BadgeDollarSign"],
    ["Profile", "profile", group.account, "User"],
  ],
  agent: [
    ["Dashboard", "dashboard", group.main, "LayoutDashboard"],
    ["Lot Visualization", "properties", group.property, "Map"],
    ["Property Trippings", "trippings", group.property, "CalendarSearch", true],
    ["Reservation Requests", "requests", group.sales, "ClipboardCheck"],
    ["Sales Transactions", "sales", group.sales, "BadgeDollarSign"],
    ["Profile", "profile", group.account, "User"],
  ],
  client: [
    ["Lot Visualization", "lot", "Explore Properties", "Map"],
    ["Property Trippings", "trippings", "My Property Activity", "CalendarSearch", true],
    ["My Reservations", "reservations", "My Property Activity", "ClipboardCheck"],
    ["Profile", "profile", "My Account", "User"],
  ],
};

export function getRoleNavigation(role, basePath = `/${String(role || "").toLowerCase()}`) {
  return (navigation[String(role || "").toLowerCase()] || []).map(
    ([label, path, section, icon, showTrippingBadge = false]) => ({
      label,
      to: `${basePath}/${path}`,
      section,
      icon,
      showTrippingBadge,
    }),
  );
}

export function notificationPath(role) {
  return `/${String(role || "").toLowerCase()}/notifications`;
}
