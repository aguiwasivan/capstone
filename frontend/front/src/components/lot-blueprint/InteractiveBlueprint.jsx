import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Eye, FilePlus2, PencilLine, Send, Trash2 } from "lucide-react";
import api from "../../api";
import { AuthContext } from "../../context/AuthContext";
import {
  saveBlueprintCorrections,
  deleteBlueprint,
  listBlueprintPolygons,
  listBlueprints,
  publishBlueprint,
  uploadBlueprint,
} from "../../services/blueprintApi";
import BlueprintEditor from "./BlueprintEditor";
import BlueprintViewer from "./BlueprintViewer";
import LotDetailsPanel from "./LotDetailsPanel";
import LotFilterBar from "./LotFilterBar";
import LotDetailsModal from "./LotDetailsModal";
import AdminLotEditModal from "./AdminLotEditModal";
import AvailableLotsDirectory from "./AvailableLotsDirectory";
import {
  canManageLots,
  coordinatesToApiPoints,
  lotStatusClass,
  normalizeBlueprint,
  normalizeLot,
} from "./lotBlueprintUtils";
import "./LotBlueprint.css";
import useAnalyticsRefresh from "../../hooks/useAnalyticsRefresh";

const emptyFilters = {
  block: "",
  lot: "",
  status: "all",
  locationZone: "all",
  areaRange: "all",
  priceRange: "all",
};

export function buildNumericRanges(values, maximumRangeCount = 4) {
  const uniqueValues = [...new Set(values
    .filter((value) => value !== null && value !== undefined && value !== "")
    .map(Number)
    .filter(Number.isFinite))]
    .sort((left, right) => left - right);

  if (!uniqueValues.length || maximumRangeCount < 1) return [];
  const rangeCount = Math.min(maximumRangeCount, uniqueValues.length);

  return Array.from({ length: rangeCount }, (_, index) => {
    const startIndex = Math.floor((index * uniqueValues.length) / rangeCount);
    const endIndex = Math.floor(((index + 1) * uniqueValues.length) / rangeCount) - 1;
    const min = uniqueValues[startIndex];
    const max = uniqueValues[endIndex];
    return { id: `${min}:${max}`, min, max };
  });
}

function valueMatchesRange(value, rangeId) {
  if (!rangeId || rangeId === "all") return true;
  if (value === null || value === undefined || value === "") return false;
  const numericValue = Number(value);
  const [min, max] = rangeId.split(":").map(Number);
  return Number.isFinite(numericValue) && Number.isFinite(min) && Number.isFinite(max)
    && numericValue >= min && numericValue <= max;
}

export function lotMatchesFilters(lot, filters) {
  const blockMatch = String(lot.block_number || "").toLowerCase().includes(filters.block.trim().toLowerCase());
  const lotMatch = String(lot.lot_number || "").toLowerCase().includes(filters.lot.trim().toLowerCase());
  const statusMatch = filters.status === "all" || lot.status === filters.status;
  const locationZone = lot.location_zone || "unassigned";
  const zoneMatch = filters.locationZone === "all" || locationZone === filters.locationZone;
  const areaMatch = valueMatchesRange(lot.area_sqm, filters.areaRange);
  const priceMatch = valueMatchesRange(lot.price, filters.priceRange);
  return blockMatch && lotMatch && statusMatch && zoneMatch && areaMatch && priceMatch;
}

function percentage(value, total) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

function sumPrices(items) {
  return items.reduce((sum, lot) => sum + Number(lot.price || 0), 0);
}

function formatPeso(value) {
  return Number(value || 0).toLocaleString("en-US", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  });
}

export default function InteractiveBlueprint({ mode = "auto" }) {
  const refreshVersion = useAnalyticsRefresh();
  const viewports = useRef({});
  const loadedLotVersions = useRef(new Map());
  const { user } = useContext(AuthContext);
  const role = user?.role || "agent";
  const isAdminMode = mode === "admin" || (mode === "auto" && canManageLots(role));
  const [blueprints, setBlueprints] = useState([]);
  const [selectedBlueprintId, setSelectedBlueprintId] = useState(() => sessionStorage.getItem("selectedBlueprintId") || "");
  const [lotsByBlueprint, setLotsByBlueprint] = useState({});
  const [selectedLotRef, setSelectedLot] = useState(null);
  const baseline = useRef(null);
  const editor = useRef(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [isEditMode, setIsEditMode] = useState(false);
  const [detailsLot, setDetailsLot] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [lotsError, setLotsError] = useState("");
  const [lotsLoading, setLotsLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [isRequesting, setIsRequesting] = useState(false);
  const [isUploadingBlueprint, setIsUploadingBlueprint] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [uploadPhase, setUploadPhase] = useState('uploading');
  const [uploadError, setUploadError] = useState(false);
  const uploadInFlight = useRef(false);
  const [requestMessage, setRequestMessage] = useState("");
  const [recentLots, setRecentLots] = useState([]);
  const [modalLotId, setModalLotId] = useState(null);
  const [adminEditLotId, setAdminEditLotId] = useState(null);

  const selectedBlueprint = useMemo(
    () => blueprints.find((blueprint) => String(blueprint.id) === String(selectedBlueprintId)) || blueprints[0] || null,
    [blueprints, selectedBlueprintId]
  );

  const lots = useMemo(
    () => (selectedBlueprint?.id ? lotsByBlueprint[selectedBlueprint.id] || [] : []),
    [lotsByBlueprint, selectedBlueprint?.id]
  );

  const areaRanges = useMemo(() => buildNumericRanges(lots.map((lot) => lot.area_sqm)), [lots]);
  const priceRanges = useMemo(() => buildNumericRanges(lots.map((lot) => lot.price)), [lots]);

  const selectedLot = lots.find((lot) => lot.id === selectedLotRef?.id) || null;
  const stagedDirty = baseline.current !== null && JSON.stringify(lots) !== JSON.stringify(baseline.current);
  const dirty = stagedDirty || draftDirty;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const discardCorrections = () => {
    if (saving) return false;
    if (dirty && !window.confirm("Discard unsaved corrections?")) return false;
    if (baseline.current) setCurrentLots(baseline.current);
    baseline.current = null;
    setDraftDirty(false);
    setEditorVersion((value) => value + 1);
    return true;
  };

  const enterCorrectionMode = (lot = null) => {
    baseline.current = lots;
    setDetailsLot(lot);
    setIsEditMode(true);
    setMessage("");
  };

  const saveCorrections = async () => {
    if (saving || !selectedBlueprint) return;
    const currentLots = editor.current ? editor.current.flush() : lots;
    if (!currentLots) return;
    const original = baseline.current || [];
    const fields = ["lot_number", "block_number", "category", "location_zone", "status", "description", "area_sqm", "price", "location_url", "street", "property_type", "coordinates"];
    const updates = [], creates = [];
    for (const lot of currentLots) {
      const previous = original.find((item) => item.id === lot.id);
      const changes = {};
      for (const field of fields) {
        if (!previous || JSON.stringify(previous[field]) !== JSON.stringify(lot[field])) {
          changes[field] = field === "coordinates" ? coordinatesToApiPoints(lot[field], selectedBlueprint.width, selectedBlueprint.height) : lot[field];
        }
      }
      if (!previous) creates.push({ id: lot.id, ...changes });
      else if (Object.keys(changes).length) updates.push({ id: lot.id, ...changes });
    }
    const deletes = original.filter((lot) => !currentLots.some((item) => item.id === lot.id)).map((lot) => lot.id);
    if (!updates.length && !creates.length && !deletes.length) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await saveBlueprintCorrections(selectedBlueprint.id, { updates, creates, deletes });
      const saved = response.data.map((lot) => normalizeLot(lot, selectedBlueprint));
      setCurrentLots(saved);
      baseline.current = saved;
      setDraftDirty(false);
      setDetailsLot(null);
      setEditorVersion((value) => value + 1);
      setMessage("Corrections saved successfully.");
    } catch (error) {
      const detail = error.response?.data;
      setMessage(`Unable to save corrections. Your edits are preserved. ${detail ? JSON.stringify(detail) : "Check your connection and try again."}`);
    } finally { setSaving(false); }
  };

  useEffect(() => {
    if (selectedBlueprint?.id) sessionStorage.setItem("selectedBlueprintId", String(selectedBlueprint.id));
  }, [selectedBlueprint?.id]);

  useEffect(() => {
    setFilters(emptyFilters);
  }, [selectedBlueprint?.id]);

  const filteredLots = useMemo(() => {
    return lots.filter((lot) => lotMatchesFilters(lot, filters));
  }, [filters, lots]);
  const filteredLotIds = useMemo(() => new Set(filteredLots.map((lot) => lot.id)), [filteredLots]);
  const filtersActive = filters.block.trim() || filters.lot.trim() || filters.status !== "all"
    || filters.locationZone !== "all" || filters.areaRange !== "all" || filters.priceRange !== "all";

  const dashboardStats = useMemo(() => {
    const totalLots = lots.filter((lot) => lot.status !== "open_space").length;
    const availableLots = lots.filter((lot) => lot.status === "available");
    const pendingLots = lots.filter((lot) => lot.status === "pending");
    const reservedLots = lots.filter((lot) => lot.status === "reserved");
    const soldLots = lots.filter((lot) => lot.status === "sold");

    return [
      { label: "Total Lots", value: totalLots.toLocaleString(), meta: "Excludes open spaces; entire subdivision" },
      { label: "Available Lots", value: availableLots.length.toLocaleString(), meta: `${percentage(availableLots.length, totalLots)}% of total` },
      { label: "Pending Lots", value: pendingLots.length.toLocaleString(), meta: `${percentage(pendingLots.length, totalLots)}% of total` },
      { label: "Reserved Lots", value: reservedLots.length.toLocaleString(), meta: `${percentage(reservedLots.length, totalLots)}% of total` },
      { label: "Sold Lots", value: soldLots.length.toLocaleString(), meta: `${percentage(soldLots.length, totalLots)}% of total` },
      { label: "Occupancy Rate", value: `${percentage(reservedLots.length + soldLots.length, totalLots)}%`, meta: "Reserved + sold" },
      { label: "Total Inventory Value", value: formatPeso(sumPrices(availableLots)), meta: "Available lot prices" },
    ];
  }, [lots]);

  const selectLot = useCallback((lot) => {
    setSelectedLot(lot);
    if (!lot) return;
    if (!isAdminMode && role === "client" && lot.status !== "open_space") setModalLotId(lot.id);
    setRecentLots((current) => [
      lot,
      ...current.filter((item) => item.id !== lot.id),
    ].slice(0, 6));
  }, [isAdminMode, role]);

  const setCurrentLots = (nextLots) => {
    setLotsByBlueprint((current) => ({
      ...current,
      ...(selectedBlueprint?.id ? { [selectedBlueprint.id]: nextLots } : {}),
    }));
  };

  useEffect(() => {
    if (isEditMode) return;
    let isMounted = true;

    const loadBlueprints = async () => {
      setIsLoading(true);
      setLoadError("");
      try {
        const response = await listBlueprints();
        const nextBlueprints = response.data?.length
          ? response.data.map(normalizeBlueprint)
          : [];
        const nextLots = {};

        nextBlueprints.forEach((blueprint) => {
          nextLots[blueprint.id] = blueprint.lots?.length ? blueprint.lots : [];
        });

        if (!isMounted) return;

        setBlueprints(nextBlueprints);
        setLotsByBlueprint((current) => ({ ...current, ...nextLots }));
        setSelectedBlueprintId((current) => nextBlueprints.some((item) => String(item.id) === String(current)) ? current : nextBlueprints[0]?.id || "");
      } catch {
        if (isMounted) {
          setLoadError("Unable to load blueprints. Inventory statistics are unavailable.");
          setBlueprints([]);
          setLotsByBlueprint({});
          setSelectedBlueprintId("");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadBlueprints();

    return () => {
      isMounted = false;
    };
  }, [refreshVersion, isEditMode]);

  useEffect(() => {
    if (!selectedBlueprint?.id || isEditMode) return;
    if (loadedLotVersions.current.get(selectedBlueprint.id) === refreshVersion) return;

    let isMounted = true;

    const loadLots = async () => {
      setLotsLoading(true);
      setLotsError("");
      try {
        const response = await listBlueprintPolygons(selectedBlueprint.id);
        if (!isMounted) return;
        setLotsByBlueprint((current) => ({
          ...current,
          [selectedBlueprint.id]: response.data.map((lot) => normalizeLot(lot, selectedBlueprint)),
        }));
        loadedLotVersions.current.set(selectedBlueprint.id, refreshVersion);
      } catch {
        if (isMounted) {
          setLotsError("Unable to refresh lot records. Displayed map data may be outdated.");
          setLotsByBlueprint((current) => ({
            ...current,
            [selectedBlueprint.id]: current[selectedBlueprint.id] || [],
          }));
        }
      } finally {
        if (isMounted) setLotsLoading(false);
      }
    };

    loadLots();
    return () => {
      isMounted = false;
    };
  }, [selectedBlueprint?.id, selectedBlueprint, isEditMode, refreshVersion]);

  const handleImageSelected = async (file) => {
    if (uploadInFlight.current) return;
    if (!discardCorrections()) return;
    setIsEditMode(false);
    const formData = new FormData();
    formData.append("title", file.name.replace(/\.[^.]+$/, "") || "Subdivision Blueprint");
    formData.append("image", file);

    uploadInFlight.current = true;
    setUploadProgress(null);
    setUploadPhase('uploading');
    setUploadError(false);
    setIsUploadingBlueprint(true);
    setMessage("Uploading blueprint and detecting lot polygons...");

    try {
      const response = await uploadBlueprint(formData, ({ loaded, total }) => {
        if (!total || total <= 0) return;
        const percent = Math.min(100, Math.max(0, Math.round((loaded / total) * 100)));
        setUploadProgress(percent);
        if (loaded >= total) setUploadPhase('processing');
      });
      const blueprint = normalizeBlueprint(response.data);
      const detectedLots = (response.data.lots || response.data.blueprint_lots || []).map((lot) =>
        normalizeLot(lot, blueprint)
      );

      setBlueprints((current) => [blueprint, ...current.filter((item) => item.id !== blueprint.id)]);
      setLotsByBlueprint((current) => ({ ...current, [blueprint.id]: detectedLots }));
      setSelectedBlueprintId(blueprint.id);
      selectLot(null);
      setMessage(
        detectedLots.length
          ? `${detectedLots.length} lot polygon${detectedLots.length === 1 ? "" : "s"} detected. Review and edit before publishing.`
          : "Blueprint uploaded, but no lot polygons were confidently detected. Use admin edit mode to add polygons manually."
      );
    } catch (error) {
      setUploadError(true);
      setMessage(error.response?.data?.detail || "Unable to upload and process this blueprint.");
    } finally {
      uploadInFlight.current = false;
      setIsUploadingBlueprint(false);
    }
  };

  const removeSelectedBlueprint = async () => {
    if (!discardCorrections()) return;
    setIsEditMode(false);
    if (!selectedBlueprint?.id) {
      setMessage("No blueprint selected.");
      return;
    }

    const shouldRemove = window.confirm(`Remove ${selectedBlueprint.name}? This will also remove its lot polygons.`);
    if (!shouldRemove) return;

    const blueprintId = selectedBlueprint.id;
    const nextBlueprints = blueprints.filter((blueprint) => blueprint.id !== blueprintId);
    const fallbackBlueprint = nextBlueprints[0] || null;

    setBlueprints(nextBlueprints);
    setLotsByBlueprint((current) => {
      const nextLots = { ...current };
      delete nextLots[blueprintId];
      return nextLots;
    });
    setSelectedBlueprintId(fallbackBlueprint?.id || "");
    selectLot(null);

    try {
      if (!String(blueprintId).startsWith("local-")) {
        await deleteBlueprint(blueprintId);
      }
      setMessage("Blueprint removed.");
    } catch (error) {
      setBlueprints(blueprints);
      setLotsByBlueprint(lotsByBlueprint);
      setSelectedBlueprintId(blueprintId);
      setMessage(error.response?.data?.detail || "Unable to remove blueprint. Server records are unchanged.");
    }
  };

  const saveLot = (payload) => {
    const lot = { ...normalizeLot(payload, selectedBlueprint), coordinates: payload.coordinates, id: crypto.randomUUID(), is_local: true };
    setLotsByBlueprint((current) => ({ ...current, [selectedBlueprint.id]: [...(current[selectedBlueprint.id] || []), lot] }));
    selectLot(lot);
    return lot;
  };

  const updateLot = (lotId, payload) => {
    setLotsByBlueprint((current) => ({ ...current, [selectedBlueprint.id]: current[selectedBlueprint.id].map((lot) => lot.id === lotId ? { ...lot, ...payload } : lot) }));
  };

  const updateLotImages = (lotId, images) => {
    const apply = (items) => items.map((lot) => lot.id === lotId ? { ...lot, images } : lot);
    setLotsByBlueprint((current) => ({ ...current, [selectedBlueprint.id]: apply(current[selectedBlueprint.id] || []) }));
    if (baseline.current) baseline.current = apply(baseline.current);
  };

  const deleteLot = (lotId) => {
    setLotsByBlueprint((current) => ({ ...current, [selectedBlueprint.id]: current[selectedBlueprint.id].filter((lot) => lot.id !== lotId) }));
  };

  const updateStatus = (lotId, status) => {
    const lot = lots.find((item) => item.id === lotId);
    if (!lot) return;
    updateLot(lotId, { status });
  };

  const applyAdminLotUpdate = (rawLot) => {
    const updated = normalizeLot(rawLot, selectedBlueprint);
    setCurrentLots(lots.map((lot) => lot.id === updated.id ? updated : lot));
    setSelectedLot(updated);
    setRecentLots((current) => current.map((lot) => lot.id === updated.id ? updated : lot));
  };

  const requestReservation = async (lot) => {
    setIsRequesting(true);
    setRequestMessage("");

    try {
      await api.post("property-trippings/", { lot_id: lot.id });
      setRequestMessage("Property tripping request submitted. We will notify you when an agent is assigned.");
    } catch (error) {
      setRequestMessage(error.response?.data?.detail || "Unable to send the tripping request.");
    } finally {
      setIsRequesting(false);
    }
  };

  const publishSelectedBlueprint = async () => {
    if (!selectedBlueprint?.id) {
      setMessage("Upload and review a blueprint before publishing.");
      return;
    }

    try {
      const response = await publishBlueprint(selectedBlueprint.id);
      const published = normalizeBlueprint(response.data);
      setBlueprints((current) => current.map((blueprint) => (blueprint.id === published.id ? published : blueprint)));
      setLotsByBlueprint((current) => ({
        ...current,
        [published.id]: (response.data.lots || response.data.blueprint_lots || []).map((lot) => normalizeLot(lot, published)),
      }));
      setMessage("Blueprint published. Public viewers will now see the admin-approved polygons.");
    } catch (error) {
      setMessage(error.response?.data?.detail || "Unable to publish this blueprint.");
    }
  };

  return (
    <main className="interactive-blueprint-page" aria-busy={isUploadingBlueprint}>
      {modalLotId && selectedBlueprint?.id && <LotDetailsModal blueprintId={selectedBlueprint.id} lotId={modalLotId} onClose={() => setModalLotId(null)} />}
      {adminEditLotId && selectedBlueprint?.id && <AdminLotEditModal blueprintId={selectedBlueprint.id} lotId={adminEditLotId} onClose={() => setAdminEditLotId(null)} onSaved={applyAdminLotUpdate} />}
      {isUploadingBlueprint && (
        <div className="blueprint-upload-overlay" role="status" aria-live="polite">
          <div className="blueprint-upload-card">
            <span className="blueprint-upload-spinner" aria-hidden="true" />
            <p>{uploadPhase === 'uploading' ? 'Uploading subdivision blueprint...' : 'Processing blueprint...'}</p>
            {uploadPhase === 'uploading' && uploadProgress !== null && (
              <div className="blueprint-upload-progress">
                <progress aria-label="Blueprint upload progress" max="100" value={uploadProgress} />
                <span>{uploadProgress}% uploaded</span>
              </div>
            )}
            <small>Please keep this page open.</small>
          </div>
        </div>
      )}
      <section className="blueprint-page-header">
        <div className="blueprint-heading">
          <div className="blueprint-title-row">
            <h1>Interactive Blueprint</h1>
            {selectedBlueprint?.status && (
              <span className="blueprint-status-pill">{selectedBlueprint.status}</span>
            )}
          </div>
          <p>View and manage subdivision lots.</p>
        </div>
        <div className="blueprint-header-actions">
          <div className="blueprint-selection-row">
            <label className="blueprint-subdivision-control">
              Subdivision
              <select value={selectedBlueprintId} disabled={saving} onChange={(event) => { if (discardCorrections()) { setIsEditMode(false); setSelectedLot(null); setRecentLots([]); setSelectedBlueprintId(event.target.value); } }}>
                {!blueprints.length && <option value="">No blueprint uploaded</option>}
                {blueprints.map((blueprint) => (
                  <option key={blueprint.id} value={blueprint.id}>{blueprint.name}</option>
                ))}
              </select>
            </label>
            {isAdminMode && (
              <label className="blueprint-file-control">
                <FilePlus2 size={16} aria-hidden="true" />
                {isUploadingBlueprint ? "Processing..." : "Add Blueprint"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingBlueprint || saving}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) handleImageSelected(file);
                  }}
                />
              </label>
            )}
          </div>
          {isAdminMode && (
            <div className="blueprint-action-toolbar" role="group" aria-label="Blueprint actions">
              <div className="blueprint-primary-actions">
                <button type="button" className="edit-mode-button" disabled={saving || lotsLoading || isLoading} onClick={() => { if (isEditMode) { if (discardCorrections()) setIsEditMode(false); } else enterCorrectionMode(); }}>
                  {isEditMode ? <Eye size={16} aria-hidden="true" /> : <PencilLine size={16} aria-hidden="true" />}
                  {isEditMode ? "Preview" : "Correction Mode"}
                </button>
                {isEditMode && <button type="button" className={`save-corrections-button ${dirty ? "has-changes" : ""}`} disabled={!dirty || saving} onClick={saveCorrections}>{saving ? "Saving..." : "Save Corrections"}</button>}
                {dirty && <span role="status">Unsaved Changes</span>}
                <button type="button" className="blueprint-publish-button" disabled={dirty || saving} onClick={publishSelectedBlueprint}>
                  <Send size={16} aria-hidden="true" />Publish
                </button>
              </div>
              <button type="button" className="remove-blueprint-button" onClick={removeSelectedBlueprint} disabled={!selectedBlueprint?.id || saving}>
                <Trash2 size={16} aria-hidden="true" />Remove Blueprint
              </button>
            </div>
          )}
        </div>
      </section>

      <LotFilterBar
        filters={filters}
        areaRanges={areaRanges}
        priceRanges={priceRanges}
        onChange={setFilters}
        onReset={() => setFilters(emptyFilters)}
      />

      {selectedBlueprint && !lotsLoading && filtersActive && filteredLots.length === 0 && (
        <p className="blueprint-filter-empty" role="status">No lots match the selected filters.</p>
      )}

      {message && <p className="blueprint-message" role={uploadError ? "alert" : "status"}>{message}</p>}
      {isLoading && <p className="blueprint-message">Loading blueprints...</p>}
      {(loadError || lotsError) && <p className="blueprint-message" role="alert">{loadError || lotsError}</p>}

      {selectedBlueprint && !isLoading && !lotsLoading && !loadError && !lotsError && (
        <section className="blueprint-stats-grid" aria-label="Subdivision statistics">
          {dashboardStats.map((stat) => (
            <article key={stat.label} className="blueprint-stat-card">
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <small>{stat.meta}</small>
            </article>
          ))}
        </section>
      )}

      {!selectedBlueprint && !isLoading && !loadError && (
        <section className="empty-blueprint-state">
          <p className="lot-panel-eyebrow">No Blueprint Uploaded</p>
          <h2>Upload a subdivision blueprint to begin.</h2>
          {isAdminMode ? (
            <label className="blueprint-file-control">
              {isUploadingBlueprint ? "Detecting Lots..." : "Upload Blueprint"}
              <input
                type="file"
                accept="image/*"
                disabled={isUploadingBlueprint || saving}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) handleImageSelected(file);
                }}
              />
            </label>
          ) : (
            <p>No interactive subdivision map is available yet.</p>
          )}
        </section>
      )}

      {selectedBlueprint && isEditMode && isAdminMode ? (
        <>
        <fieldset disabled={saving} className="correction-workspace">
        <BlueprintEditor
          correctionRef={editor}
          onDirtyChange={setDraftDirty}
          initialLot={detailsLot}
          key={`${selectedBlueprint.id}-${editorVersion}`} 
          initialViewport={viewports.current[selectedBlueprint.id]}
          onViewportChange={(viewport) => { viewports.current[selectedBlueprint.id] = viewport; }}
          blueprint={selectedBlueprint}
          lots={lots}
          visibleLotIds={filteredLotIds}
          selectedLot={selectedLot}
          onSelectLot={selectLot}
          onSaveLot={saveLot}
          onUpdateLot={updateLot}
          onDeleteLot={deleteLot}
          onStatusChange={updateStatus}
          onImagesChange={updateLotImages}
          onImageSelected={handleImageSelected}
          isUploadingBlueprint={isUploadingBlueprint}
        />
        </fieldset>
        <LotDetailsPanel lot={selectedLot} role={role} />
        </>
      ) : selectedBlueprint ? (
        <>
          <section className="blueprint-gis-workspace">
            <BlueprintViewer
              key={selectedBlueprint.id}
              initialViewport={viewports.current[selectedBlueprint.id]}
              onViewportChange={(viewport) => { viewports.current[selectedBlueprint.id] = viewport; }}
              blueprint={selectedBlueprint}
              lots={filteredLots}
              selectedLot={selectedLot}
              onSelectLot={selectLot}
              showOpenSpaces
              panMode
            />

            <LotDetailsPanel
              onEditDetails={isAdminMode ? () => setAdminEditLotId(selectedLot?.id) : undefined}
              editLabel="Edit Lot"
              lot={selectedLot}
              role={role}
              isRequesting={isRequesting}
              requestMessage={requestMessage}
              onRequestReservation={requestReservation}
            />
          </section>

          <AvailableLotsDirectory refreshVersion={refreshVersion} />

          <section className="recent-lots-panel">
            <div className="recent-lots-heading">
              <p className="lot-panel-eyebrow">Recently Selected Lots</p>
              <h3>Quick Jump</h3>
            </div>
            <div className="recent-lots-list">
              {recentLots.length ? recentLots.map((recent) => lots.find((lot) => lot.id === recent.id)).filter(Boolean).map((lot) => (
                <article key={lot.id} className="recent-lot-card">
                  <strong>B{lot.block_number || "-"} L{lot.lot_number || "-"}</strong>
                  <span>{Number(lot.area_sqm || 0).toLocaleString()} sqm</span>
                  <span className={`lot-status-badge ${lotStatusClass(lot.status)}`}>{lot.status}</span>
                  <button type="button" onClick={() => selectLot(lot)}>Jump</button>
                </article>
              )) : <p className="lot-panel-muted">Select a polygon to build a quick access list.</p>}
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
