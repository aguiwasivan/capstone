import { useEffect, useState } from "react";
import { X } from "lucide-react";
import "./LotBlueprint.css";

export default function LotDetailsModal({ blueprintId, lotId, onClose }) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKeyDown); };
  }, [onClose]);
  const src = `/client/lot-details/${encodeURIComponent(blueprintId)}/${encodeURIComponent(lotId)}`;
  return <div className="lot-iframe-modal" role="dialog" aria-modal="true" aria-label="Lot details" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <div className="lot-iframe-dialog">
      <div className="lot-iframe-header"><div><span>CityFavor Realty</span><h2>Property Details</h2></div><button type="button" className="lot-iframe-close" onClick={onClose} aria-label="Close lot details"><X aria-hidden="true" /></button></div>
      <div className="lot-iframe-body">
        {loading && <div className="lot-iframe-loading" role="status"><i aria-hidden="true" />Loading latest lot details...</div>}
        <iframe key={src} src={src} title="Selected lot details" onLoad={() => setLoading(false)} className={loading ? "is-loading" : ""} />
        <noscript>Lot details require JavaScript. Please enable it and try again.</noscript>
      </div>
    </div>
  </div>;
}
