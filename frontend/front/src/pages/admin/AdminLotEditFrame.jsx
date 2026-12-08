import { useContext, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import { listBlueprintPolygons } from "../../services/blueprintApi";
import { normalizeLot } from "../../components/lot-blueprint/lotBlueprintUtils";
import PropertyImagesEditor from "../../components/lot-blueprint/PropertyImagesEditor";
import { LOCATION_ZONES } from "../shared/lotDemandUtils";
import "../../components/lot-blueprint/LotBlueprint.css";

const blank = { block_number: "", lot_number: "", area_sqm: "", price: "", status: "available", location_zone: "unassigned", location_url: "", property_type: "", street: "" };

export default function AdminLotEditFrame() {
  const { blueprintId, lotId } = useParams();
  const { user } = useContext(AuthContext);
  const [lot, setLot] = useState(null), [form, setForm] = useState(blank);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const load = async () => {
    setLoading(true); setMessage(null);
    try {
      const response = await listBlueprintPolygons(blueprintId);
      const record = (response.data || []).find((item) => String(item.id) === String(lotId));
      if (!record) throw new Error("not-found");
      const normalized = normalizeLot(record, { id: blueprintId });
      setLot(normalized);
      setForm(Object.fromEntries(Object.keys(blank).map((key) => [key, normalized[key] ?? blank[key]])));
    } catch (error) { setMessage({ type: "error", text: error.response?.data?.detail || "This lot could not be loaded." }); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [blueprintId, lotId]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const save = async (event) => {
    event.preventDefault();
    if (saving || String(user?.role).toLowerCase() !== "admin") return;
    setSaving(true); setMessage(null);
    try {
      const payload = { ...form, area_sqm: form.area_sqm === "" ? null : Number(form.area_sqm), price: form.price === "" ? null : Number(form.price) };
      const response = await api.patch(`lots/${lotId}/`, payload);
      const updated = normalizeLot(response.data, { id: blueprintId });
      setLot(updated); setForm(Object.fromEntries(Object.keys(blank).map((key) => [key, updated[key] ?? blank[key]])));
      setMessage({ type: "success", text: "Lot details saved successfully." });
      window.parent.postMessage({ type: "cityfavor:lot-updated", lot: response.data }, window.location.origin);
    } catch (error) {
      const detail = error.response?.data;
      setMessage({ type: "error", text: typeof detail?.detail === "string" ? detail.detail : detail ? JSON.stringify(detail) : "Unable to save lot details." });
    } finally { setSaving(false); }
  };
  const cancel = () => window.parent.postMessage({ type: "cityfavor:close-lot-editor" }, window.location.origin);
  if (loading) return <main className="lot-frame-state" role="status"><i aria-hidden="true" />Loading editable lot details...</main>;
  if (!lot) return <main className="lot-frame-state lot-frame-error" role="alert"><h1>Editor unavailable</h1><p>{message?.text}</p><button type="button" onClick={load}>Try again</button></main>;
  return <main className="admin-lot-edit-page">
    <header className="admin-lot-edit-heading"><p>Subdivision Property</p><h1>Block {lot.block_number || "—"}, Lot {lot.lot_number || "—"}</h1><span>Polygon coordinates remain unchanged.</span></header>
    <form className="admin-lot-edit-form" onSubmit={save}>
      <div className="admin-lot-edit-grid">
        <label>Block Number<input value={form.block_number} onChange={(event) => change("block_number", event.target.value)} /></label>
        <label>Lot Number<input value={form.lot_number} onChange={(event) => change("lot_number", event.target.value)} /></label>
        <label>Area/SQM<input type="number" min="0" step="0.01" value={form.area_sqm} onChange={(event) => change("area_sqm", event.target.value)} /></label>
        <label>Price<input type="number" min="0" step="0.01" value={form.price} onChange={(event) => change("price", event.target.value)} /></label>
        <label>Status<select value={form.status} onChange={(event) => change("status", event.target.value)}><option value="available">Available</option><option value="pending">Pending</option><option value="reserved">Reserved</option><option value="sold">Sold</option><option value="open_space">Open Space</option></select></label>
        <label>Location Zone<select value={form.location_zone} onChange={(event) => change("location_zone", event.target.value)}>{LOCATION_ZONES.map((zone) => <option key={zone.value} value={zone.value}>{zone.label}</option>)}</select></label>
        <label className="admin-lot-edit-wide">Location<input value={form.location_url} onChange={(event) => change("location_url", event.target.value)} placeholder="Google Maps link or address" /></label>
        <fieldset className="property-type-fieldset admin-lot-edit-wide"><legend>Property Type</legend><label><input type="radio" name="admin-property-type" value="vacant_lot" checked={form.property_type === "vacant_lot"} onChange={(event) => change("property_type", event.target.value)} /> Vacant Lot</label><label><input type="radio" name="admin-property-type" value="house" checked={form.property_type === "house"} onChange={(event) => change("property_type", event.target.value)} /> House</label></fieldset>
        <label className="admin-lot-edit-wide">Street<input value={form.street} onChange={(event) => change("street", event.target.value)} placeholder="Street name (optional)" /></label>
      </div>
      <PropertyImagesEditor lot={lot} onImagesChange={(images) => setLot((current) => ({ ...current, images }))} />
      {message && <p className={`admin-lot-edit-message ${message.type}`} role={message.type === "error" ? "alert" : "status"}>{message.text}</p>}
      <div className="admin-lot-edit-actions"><button type="submit" disabled={saving}>{saving ? "Saving Changes..." : "Save Changes"}</button><button type="button" className="secondary" onClick={cancel} disabled={saving}>Cancel</button></div>
    </form>
  </main>;
}
