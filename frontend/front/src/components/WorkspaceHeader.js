import NotificationDropdown from "./NotificationDropdown";

export default function WorkspaceHeader({ roleName, pageLabel }) {
  return (
    <header className="workspace-header">
      <div>
        <span>{roleName} workspace</span>
        <strong>{pageLabel || "CityFavor Realty"}</strong>
      </div>
      <NotificationDropdown role={roleName} />
    </header>
  );
}
