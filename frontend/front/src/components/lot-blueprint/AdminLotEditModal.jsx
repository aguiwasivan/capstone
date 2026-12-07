import { useEffect, useState } from "react";
import { X } from "lucide-react";
import "./LotBlueprint.css";

export default function AdminLotEditModal({ blueprintId, lotId, onClose, onSaved }) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => event.key === "Escape" && onClose();
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "cityfavor:close-lot-editor") { onClose(); return; }
      if (event.data?.type !== "cityfavor:lot-updated") return;
      if (String(event.data.lot?.id) === String(lotId)) onSaved(event.data.lot);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [lotId, onClose, onSaved]);
  const src = `/admin/lot-edit/${encodeURIComponent(blueprintId)}/${encodeURIComponent(lotId)}`;
  return <div className="lot-iframe-modal" role="dialog" aria-modal="true" aria-label="Edit lot" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="lot-iframe-dialog admin-lot-iframe-dialog">
      <div className="lot-iframe-header"><div><span>CityFavor Realty</span><h2>Edit Property</h2></div><button type="button" className="lot-iframe-close" onClick={onClose} aria-label="Close lot editor"><X aria-hidden="true" /></button></div>
      <div className="lot-iframe-body">{loading && <div className="lot-iframe-loading" role="status"><i aria-hidden="true" />Loading lot editor...</div>}<iframe key={src} src={src} title="Edit selected lot" onLoad={() => setLoading(false)} className={loading ? "is-loading" : ""} /></div>
    </div>
  </div>;
}
