import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2, Upload, X } from "lucide-react";
import { deleteBlueprintLotImage, uploadBlueprintLotImages } from "../../services/blueprintApi";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxSize = 8 * 1024 * 1024;

export default function PropertyImagesEditor({ lot, onImagesChange }) {
  const [files, setFiles] = useState([]), [error, setError] = useState("");
  const [uploading, setUploading] = useState(false), [progress, setProgress] = useState(0);
  const [notice, setNotice] = useState("");
  const [activeIndex, setActiveIndex] = useState(null);
  const previews = useMemo(() => files.map((file) => ({ file, url: URL.createObjectURL(file) })), [files]);
  const galleryItems = useMemo(() => [
    ...(lot.images || []).map((image) => ({ id: `saved-${image.id}`, url: image.image_url, alt: "Saved property", saved: image })),
    ...previews.map(({ file, url }, index) => ({ id: `new-${file.name}-${index}`, url, alt: `Preview of ${file.name}`, previewIndex: index })),
  ], [lot.images, previews]);
  useEffect(() => () => previews.forEach(({ url }) => URL.revokeObjectURL(url)), [previews]);
  const selectFiles = (selected) => {
    setError(""); setNotice("");
    const next = [...selected];
    const invalid = next.find((file) => !allowedTypes.has(file.type) || file.size > maxSize);
    if (invalid) { setError(`${invalid.name} must be a JPG, PNG, or WEBP image no larger than 8 MB.`); return; }
    setFiles((current) => [...current, ...next]);
  };
  const upload = async () => {
    if (!files.length) return;
    setUploading(true); setError(""); setProgress(0);
    try {
      const response = await uploadBlueprintLotImages(lot.id, files, (event) => {
        if (event.total) setProgress(Math.round((event.loaded / event.total) * 100));
      });
      onImagesChange([...(lot.images || []), ...(response.data || [])]);
      setFiles([]);
      setNotice(`${(response.data || []).length} image${(response.data || []).length === 1 ? "" : "s"} uploaded successfully.`);
    } catch (uploadError) { setError(uploadError.response?.data?.detail || "Property images could not be uploaded."); }
    finally { setUploading(false); }
  };
  const removeSaved = async (image) => {
    if (!window.confirm("Delete this property image? This cannot be undone.")) return;
    setError(""); setNotice("");
    try { await deleteBlueprintLotImage(lot.id, image.id); onImagesChange((lot.images || []).filter((item) => item.id !== image.id)); setNotice("Property image deleted."); }
    catch (deleteError) { setError(deleteError.response?.data?.detail || "The property image could not be deleted."); }
  };
  return <fieldset className="property-images-editor" disabled={uploading}>
    <div className="property-images-heading"><div><strong>Property Images</strong><p>Manage the photos clients see for this property.</p></div><span>{(lot.images || []).length} uploaded</span></div>
    {galleryItems.length > 0 && <div className="property-image-grid">{galleryItems.map((item, index) => <figure key={item.id} className={item.saved ? "" : "is-new"}>
      <button type="button" className="property-image-preview" onClick={() => setActiveIndex(index)} aria-label={`Preview ${item.alt}`}><img src={item.url} alt={item.alt} /></button>
      <button type="button" className="property-image-delete" onClick={() => item.saved ? removeSaved(item.saved) : setFiles((current) => current.filter((_, fileIndex) => fileIndex !== item.previewIndex))} aria-label={item.saved ? "Delete property image" : "Remove selected image"}><Trash2 size={15} aria-hidden="true" /></button>
      {!item.saved && <span className="property-image-new-badge">New</span>}
    </figure>)}</div>}
    <label className="property-image-dropzone"><Upload size={22} aria-hidden="true" /><strong>Add Images</strong><span>Select multiple photos from your device</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { selectFiles(event.target.files); event.target.value = ""; }} /></label>
    <div className="property-image-help"><span>JPG, PNG, or WEBP · Maximum 8 MB per image</span><span>New uploads will be added to existing property images.</span></div>
    <div className="property-image-actions"><span>{files.length ? `${files.length} image${files.length === 1 ? "" : "s"} selected` : "No new images selected"}</span><button type="button" onClick={upload} disabled={!files.length || uploading}>{uploading ? `Uploading ${progress}%` : "Upload Images"}</button></div>
    {uploading && <progress max="100" value={progress} aria-label="Property image upload progress" />}
    {notice && <p className="property-image-notice" role="status">{notice}</p>}
    {error && <p className="property-image-error" role="alert">{error}</p>}
    {activeIndex !== null && galleryItems[activeIndex] && <div className="property-editor-lightbox" role="dialog" aria-modal="true" aria-label="Property image preview" onClick={() => setActiveIndex(null)}><button type="button" className="property-editor-lightbox-close" onClick={() => setActiveIndex(null)} aria-label="Close image preview"><X aria-hidden="true" /></button>{galleryItems.length > 1 && <button type="button" className="property-editor-lightbox-prev" onClick={(event) => { event.stopPropagation(); setActiveIndex((activeIndex - 1 + galleryItems.length) % galleryItems.length); }} aria-label="Previous image"><ChevronLeft aria-hidden="true" /></button>}<img src={galleryItems[activeIndex].url} alt={galleryItems[activeIndex].alt} onClick={(event) => event.stopPropagation()} />{galleryItems.length > 1 && <button type="button" className="property-editor-lightbox-next" onClick={(event) => { event.stopPropagation(); setActiveIndex((activeIndex + 1) % galleryItems.length); }} aria-label="Next image"><ChevronRight aria-hidden="true" /></button>}</div>}
  </fieldset>;
}
