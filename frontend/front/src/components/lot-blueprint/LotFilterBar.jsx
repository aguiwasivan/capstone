import { Filter, RotateCcw, Search } from "lucide-react";
import "./LotBlueprint.css";

function formatArea(value) {
  return `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })} sqm`;
}

function formatPrice(value) {
  return Number(value).toLocaleString("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  });
}

function rangeLabel(range, formatter) {
  return range.min === range.max
    ? formatter(range.min)
    : `${formatter(range.min)}–${formatter(range.max)}`;
}

export default function LotFilterBar({ filters, onChange, onReset, areaRanges = [], priceRanges = [] }) {
  const updateFilter = (field, value) => {
    onChange({ ...filters, [field]: value });
  };

  return (
    <section className="lot-filter-bar" aria-label="Lot filters">
      <header className="lot-filter-header">
        <h2><Filter size={17} aria-hidden="true" />Filter Lots</h2>
        <button type="button" className="lot-filter-reset" onClick={onReset}>
          <RotateCcw size={14} aria-hidden="true" />Reset Filters
        </button>
      </header>
      <div className="lot-filter-grid">
        <label>
          <span>Block</span>
          <span className="lot-filter-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={filters.block}
              onChange={(event) => updateFilter("block", event.target.value)}
              placeholder="Search block"
            />
          </span>
        </label>
        <label>
          <span>Lot</span>
          <span className="lot-filter-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={filters.lot}
              onChange={(event) => updateFilter("lot", event.target.value)}
              placeholder="Search lot"
            />
          </span>
        </label>
        <label>
          <span>Status</span>
          <select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
            <option value="all">All Status</option>
            <option value="available">Available</option>
            <option value="pending">Pending</option>
            <option value="reserved">Reserved</option>
            <option value="sold">Sold</option>
            <option value="open_space">Open Space</option>
          </select>
        </label>
        <label>
          <span>Location Zone</span>
          <select value={filters.locationZone} onChange={(event) => updateFilter("locationZone", event.target.value)}>
            <option value="all">All Zones</option>
            <option value="front">Front</option>
            <option value="central">Central</option>
            <option value="rear">Rear</option>
            <option value="unassigned">Unassigned</option>
          </select>
        </label>
        <label>
          <span>Lot Area Range (sqm)</span>
          <select value={filters.areaRange} onChange={(event) => updateFilter("areaRange", event.target.value)}>
            <option value="all">All Areas</option>
            {areaRanges.map((range) => (
              <option key={range.id} value={range.id}>{rangeLabel(range, formatArea)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Price Range (PHP)</span>
          <select value={filters.priceRange} onChange={(event) => updateFilter("priceRange", event.target.value)}>
            <option value="all">All Prices</option>
            {priceRanges.map((range) => (
              <option key={range.id} value={range.id}>{rangeLabel(range, formatPrice)}</option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
