const DEFAULT_DOMAIN = [0, 1];

function finiteSalesValues(rows, dataKeys) {
  return (rows || []).flatMap((row) => (dataKeys || []).flatMap((key) => {
    const rawValue = row?.[key];
    if (rawValue == null || rawValue === '') return [];
    const value = Number(rawValue);
    return Number.isFinite(value) && value >= 0 ? [value] : [];
  }));
}

// A square-root scale keeps zero anchored at the baseline while making small,
// valid sales visible when an older outlier is many times larger.
export function buildSalesYAxis(rows, dataKeys) {
  const values = finiteSalesValues(rows, dataKeys);
  const maximum = Math.max(0, ...values);
  if (maximum === 0) return { scale: 'linear', domain: DEFAULT_DOMAIN };
  const positive = values.filter((value) => value > 0);
  const minimumPositive = Math.min(...positive);
  const hasWideRange = positive.length > 1 && maximum / minimumPositive >= 20;
  return { scale: hasWideRange ? 'sqrt' : 'linear', domain: [0, maximum * 1.05] };
}
