import { useContext, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import { listBlueprintPolygons, listBlueprints } from "../../services/blueprintApi";
import { formatCurrency, lotStatusClass, normalizeLot } from "../../components/lot-blueprint/lotBlueprintUtils";
import "../../components/lot-blueprint/LotBlueprint.css";

const displayValue = (value) => value === null || value === undefined || value === "" ? "Not provided" : value;
const titleCase = (value) => String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function LotDetailsFrame() {
  const { blueprintId, lotId } = useParams();
  const { user } = useContext(AuthContext);
  const [lot, setLot] = useState(null), [blueprintName, setBlueprintName] = useState("");
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [requesting, setRequesting] = useState(false), [requestMessage, setRequestMessage] = useState("");
  const [activeImage, setActiveImage] = useState(null);
  const [failedImages, setFailedImages] = useState(() => new Set());
  const loadLot = async () => {
    setLoading(true); setError("");
    try {
      const [lotsResponse, blueprintsResponse] = await Promise.all([listBlueprintPolygons(blueprintId), listBlueprints()]);
      const blueprint = (blueprintsResponse.data || []).find((item) => String(item.id) === String(blueprintId));
      const record = (lotsResponse.data || []).find((item) => String(item.id) === String(lotId));
      if (!record) throw new Error("not-found");
      setBlueprintName(blueprint?.title || blueprint?.name || "Subdivision");
      setLot(normalizeLot(record, blueprint || { id: blueprintId }));
    } catch (loadError) { setError(loadError.response?.data?.detail || "This lot's details could not be loaded. It may no longer be available on this map."); }
    finally { setLoading(false); }
  };
  useEffect(() => { loadLot(); }, [blueprintId, lotId]); // eslint-disable-line react-hooks/exhaustive-deps
  const details = useMemo(() => lot ? [
    ["Lot Number", lot.lot_number], ["Block Number", lot.block_number], ["Subdivision", lot.subdivision || blueprintName],
    ["Lot Area", lot.area_sqm == null ? null : `${Number(lot.area_sqm).toLocaleString()} sqm`], ["Lot Price", lot.price == null ? null : formatCurrency(lot.price)],
    ["Location Zone", lot.location_zone === "unassigned" ? null : titleCase(lot.location_zone)], ["Location", lot.location_url],
    ["Property Type", lot.property_type ? titleCase(lot.property_type) : null], ["Street", lot.street],
  ] : [], [lot, blueprintName]);
  const requestTripping = async () => {
    setRequesting(true); setRequestMessage("");
    try {
      await api.post("property-trippings/", { lot_id: lot.id });
      setRequestMessage("Your property tripping request was submitted. We will notify you when an agent is assigned.");
    }
    catch (requestError) { setRequestMessage(requestError.response?.data?.detail || "Unable to send the tripping request."); }
    finally { setRequesting(false); }
  };
  if (loading) return <main className="lot-frame-state" role="status"><i aria-hidden="true" />Loading current property information...</main>;
  if (error) return <main className="lot-frame-state lot-frame-error" role="alert"><h1>Details unavailable</h1><p>{error}</p><button type="button" onClick={loadLot}>Try again</button></main>;
  const statusClass = lotStatusClass(lot.status), canReserve = String(user?.role).toLowerCase() === "client" && statusClass === "available";
  return <main className="lot-frame-page">
    <header className="lot-frame-hero"><div><p>{blueprintName || lot.subdivision}</p><h1>Block {displayValue(lot.block_number)}, Lot {displayValue(lot.lot_number)}</h1></div><span className={`lot-status-badge ${statusClass}`}>{titleCase(lot.status)}</span></header>
    <section className="lot-frame-gallery"><h2>Property Images</h2>{lot.images?.length ? <div className="lot-frame-gallery-grid">{lot.images.map((image, index) => <button type="button" key={image.id} disabled={!image.image_url || failedImages.has(image.id)} onClick={() => setActiveImage(index)}>{!image.image_url || failedImages.has(image.id) ? <span>Image unavailable</span> : <img src={image.image_url} alt={`Property view ${index + 1}`} loading="lazy" onError={() => setFailedImages((current) => new Set(current).add(image.id))} />}</button>)}</div> : <div className="lot-frame-no-images">No property images available.</div>}</section>
    <dl className="lot-frame-grid">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{displayValue(value)}</dd></div>)}</dl>
    {lot.description && <section className="lot-frame-description"><h2>Description</h2><p>{lot.description}</p></section>}
    {lot.location_url && <a className="lot-frame-location" href={lot.location_url} target="_blank" rel="noreferrer">View saved location</a>}
    <section className="lot-frame-reservation">{canReserve ? <button type="button" onClick={requestTripping} disabled={requesting}>{requesting ? "Sending request..." : "Request for Tripping"}</button> : <p>This lot is currently <strong>{titleCase(lot.status)}</strong> and cannot accept a new tripping request.</p>}{requestMessage && <p role="status">{requestMessage}</p>}</section>
    {activeImage !== null && <div className="lot-image-lightbox" role="dialog" aria-modal="true" aria-label="Property image preview" onClick={() => setActiveImage(null)}><button type="button" className="lightbox-close" onClick={() => setActiveImage(null)} aria-label="Close image preview">{"\u00d7"}</button>{lot.images.length > 1 && <button type="button" className="lightbox-prev" onClick={(event) => { event.stopPropagation(); setActiveImage((activeImage - 1 + lot.images.length) % lot.images.length); }} aria-label="Previous image">{"\u2039"}</button>}<img src={lot.images[activeImage].image_url} alt={`Property view ${activeImage + 1}`} onClick={(event) => event.stopPropagation()} onError={() => { setFailedImages((current) => new Set(current).add(lot.images[activeImage].id)); setActiveImage(null); }} />{lot.images.length > 1 && <button type="button" className="lightbox-next" onClick={(event) => { event.stopPropagation(); setActiveImage((activeImage + 1) % lot.images.length); }} aria-label="Next image">{"\u203a"}</button>}</div>}
  </main>;
}
