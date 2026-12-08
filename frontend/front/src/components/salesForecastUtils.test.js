import { forecastRows, forecastSummary, monthLabel, peso, salesValue } from "./salesForecastUtils";

test("keeps API zeros without fabricating missing calendar rows", () => {
  const input = [{ period: "2026-04", actual: null, random_forest: "250" },
    { period: "2026-01", actual: "0.00" }, { period: "2026-03", actual: "" }];
  const result = forecastRows(input);
  expect(result.map((row) => row.actual)).toEqual([0, null, null]);
  expect(result.map((row) => row.forecastLine)).toEqual([0, null, 250]);
  expect(input[0]).not.toHaveProperty("forecastLine");
  [null, undefined, "", "  ", "broken", Infinity, false].forEach((value) => expect(salesValue(value)).toBeNull());
});

test("bridges the visual forecast line from the latest actual across missing months", () => {
  const rows = forecastRows([
    { period: "2026-11", actual: "100" },
    { period: "2027-01", random_forest: "125" },
  ]);
  expect(rows.map((row) => row.period)).toEqual(["2026-11", "2027-01"]);
  expect(rows[0]).toMatchObject({ actual: 100, random_forest: null, forecastLine: 100 });
  expect(rows[1]).toMatchObject({ actual: null, random_forest: 125, forecastLine: 125 });
});
test("only bridges adjacent actual to forecast without inventing an actual forecast-month sale", () => {
  const rows = forecastRows([{ period: "2025-12", actual: "100", is_month_to_date: true }, { period: "2026-01", random_forest: "125" }]);
  expect(rows[0]).toMatchObject({ actual: 100, random_forest: null, forecastLine: 100, isMonthToDate: true });
  expect(rows[1]).toMatchObject({ actual: null, random_forest: 125, forecastLine: 125 });
  expect(forecastSummary(rows, { next_month_predicted_sales: "125" }).difference).toBe(25);
});

test("preserves all six chronologically ordered API forecast months", () => {
  const input = [
    { period: "2026-12", actual: "900" },
    ...["2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06"]
      .map((period, index) => ({ period, actual: null, random_forest: String(1000 + index * 100) })),
  ];
  const rows = forecastRows(input);
  expect(rows.filter((row) => row.random_forest !== null).map((row) => row.period)).toEqual([
    "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06",
  ]);
  expect(rows.map((row) => row.forecastLine)).toEqual([900, 1000, 1100, 1200, 1300, 1400, 1500]);
});

test("preserves sparse actual nulls while retaining every recorded point", () => {
  const rows = forecastRows([
    { period: "2026-01", actual: "100" },
    { period: "2026-02", actual: null },
    { period: "2026-03", actual: "300" },
    { period: "2026-04", actual: null },
    { period: "2026-06", actual: "600" },
  ]);
  expect(rows.map((row) => row.actual)).toEqual([100, null, 300, null, 600]);
});
test("zero baseline and unavailable forecast never produce Infinity or a fake percentage", () => {
  const rows = forecastRows([{ period: "2026-01", actual: "0" }]);
  expect(forecastSummary(rows, { next_month_predicted_sales: "100" }).difference).toBeNull();
  expect(forecastSummary(rows, {}).predicted).toBeNull();
  expect(forecastSummary([], {}).latest).toBeUndefined();
});
test("month and peso labels stay readable and preserve zero", () => {
  expect(monthLabel("2026-01")).toBe("Jan 2026");
  expect(monthLabel("2026-12")).toBe("Dec 2026");
  expect(peso(0)).toContain("₱0");
  expect(peso(1250000, true)).toContain("₱1.3M");
  expect(peso(null)).toBe("Unavailable");
});
