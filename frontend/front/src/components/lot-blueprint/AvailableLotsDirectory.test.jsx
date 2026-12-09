import { act } from "react";
import { createRoot } from "react-dom/client";
import api from "../../api";
import AvailableLotsDirectory from "./AvailableLotsDirectory";

jest.mock("../../api");

const response = {
  count: 1, page: 1, page_size: 25, total_pages: 1, next: null, previous: null,
  subdivisions: [{ id: 1, name: "Cotta" }, { id: 2, name: "ST. JUDE-4B" }],
  results: [{ id: 10, subdivision: 1, subdivision_name: "Cotta", block: "3", lot_number: 48, area: 120, price: "1200000.00", status: "available" }],
};

let host, root;
const setInput = (input, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  api.get.mockResolvedValue({ data: response });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<AvailableLotsDirectory />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  jest.clearAllMocks();
  delete global.IS_REACT_ACT_ENVIRONMENT;
});

test("renders database lots and subdivision options", () => {
  expect(host.textContent).toContain("₱1,200,000.00");
  expect([...host.querySelectorAll("option")].map((option) => option.textContent)).toEqual([
    "All Subdivisions", "Cotta", "ST. JUDE-4B", "All Fields", "Block", "Lot Number", "Area (SQM)", "Selling Price",
  ]);
  expect(host.querySelector(".available-lot-status").textContent).toBe("Available");
});

test("combines subdivision filtering with debounced global search", async () => {
  const select = host.querySelector("select"), input = host.querySelector("input");
  await act(async () => {
    select.value = "2";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    setInput(input, "Block 3");
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 400)));
  expect(api.get).toHaveBeenLastCalledWith("lots/", expect.objectContaining({
    params: expect.objectContaining({ available: true, subdivision_id: "2", search: "Block 3" }),
  }));
});


test("sends the selected field and updates the search placeholder", async () => {
  const selects = host.querySelectorAll("select"), input = host.querySelector("input");
  await act(async () => {
    selects[1].value = "price";
    selects[1].dispatchEvent(new Event("change", { bubbles: true }));
    setInput(input, "170,000");
  });
  expect(input.placeholder).toBe("Enter an exact selling price...");
  await act(async () => new Promise((resolve) => setTimeout(resolve, 400)));
  expect(api.get).toHaveBeenLastCalledWith("lots/", expect.objectContaining({
    params: expect.objectContaining({ search: "170,000", search_field: "price" }),
  }));
});

test("shows empty state and clears filters", async () => {
  api.get.mockResolvedValue({ data: { ...response, count: 0, results: [] } });
  await act(async () => root.render(<AvailableLotsDirectory refreshVersion={1} />));
  expect(host.textContent).toContain("No matching available lots");
  const input = host.querySelector("input");
  await act(async () => {
    setInput(input, "none");
  });
  const clear = [...host.querySelectorAll("button")].find((button) => button.textContent === "Clear filters");
  await act(async () => clear.click());
  expect(input.value).toBe("");
  expect(host.querySelectorAll("select")[1].value).toBe("all");
});

test("refresh version reloads synchronized availability", async () => {
  const calls = api.get.mock.calls.length;
  await act(async () => root.render(<AvailableLotsDirectory refreshVersion={2} />));
  expect(api.get.mock.calls.length).toBeGreaterThan(calls);
});
