/* eslint testing-library/no-unnecessary-act: "off", testing-library/no-render-in-setup: "off" -- React DOM client tests require act; this file does not use Testing Library. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import Landing from "./Landing";

// CRA's Jest resolver predates React Router 7's export map. Keep these focused
// on page interactions and link destinations without changing the app router.
jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });

let host;
let root;
let scroll;
let originalMatchMedia;
let originalScroll;
let originalShowModal;
let originalClose;

beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  originalMatchMedia = window.matchMedia;
  originalScroll = Element.prototype.scrollIntoView;
  originalShowModal = HTMLDialogElement.prototype.showModal;
  originalClose = HTMLDialogElement.prototype.close;
  window.matchMedia = jest.fn(() => ({ matches: false }));
  scroll = jest.fn();
  Element.prototype.scrollIntoView = scroll;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => root.render(<Landing />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  window.matchMedia = originalMatchMedia;
  Element.prototype.scrollIntoView = originalScroll;
  HTMLDialogElement.prototype.showModal = originalShowModal;
  HTMLDialogElement.prototype.close = originalClose;
});

async function click(element) { await act(async () => element.click()); }
async function submit(form) {
  await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
}

test("featured properties show the three local house models and link to the portal", () => {
  const cards = [...host.querySelectorAll(".cf-property-card")];
  expect(cards.map(card => card.querySelector("h3").textContent)).toEqual(["Tristen", "Bernice", "Sophia"]);
  expect(cards.map(card => card.querySelector(".cf-property-type").textContent)).toEqual(["Single-storey House", "Two-storey House", "Single-storey House"]);
  expect(cards.map(card => card.querySelector(".cf-property-location").textContent)).toEqual([
    "Lucena City, Quezon, Philippines",
    "Tayabas City, Quezon, Philippines",
    "Sariaya, Quezon, Philippines",
  ]);
  expect(cards.map(card => card.querySelector("img").getAttribute("src"))).toEqual([
    "/images/tristen.jpg",
    "/images/bernicejpg.jpg",
    "/images/sophia.jpg",
  ]);
  cards.forEach(card => expect(card.textContent).toContain("Contact us for pricing"));
  expect(host.querySelector(".cf-listing-toolbar .cf-sample-label").textContent).toBe("House Models");
  expect(host.querySelector(".cf-listing-note").textContent).toContain("current model pricing and availability");
  expect(host.querySelector('a[href="/login"].cf-inline-link').textContent).toContain("Explore with CityFavor");
  expect(host.querySelector(".cf-search-panel")).toBeNull();
});

test("mobile menu supports Escape and restores focus; Get Started links keep the login route", async () => {
  const button = host.querySelector(".cf-menu-toggle");
  await click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(button.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(button);
  const links = [...host.querySelectorAll("a")].filter(link => link.textContent.includes("Get Started"));
  expect(links).toHaveLength(3);
  links.forEach(link => expect(link.getAttribute("href")).toBe("/login"));
});

test("details open the selected house model with local imagery and close cleanly", async () => {
  await click(host.querySelectorAll(".cf-details-button")[1]);
  const modal = host.querySelector("dialog");
  expect(modal.open).toBe(true);
  expect(modal.querySelector("h2").textContent).toBe("Bernice");
  expect(modal.querySelector("img").getAttribute("src")).toBe("/images/bernicejpg.jpg");
  expect(modal.textContent).toContain("Tayabas City, Quezon, Philippines");
  expect(modal.textContent).toContain("Contact us for pricing");
  await click(host.querySelector(".cf-dialog-close"));
  expect(modal.open).toBe(false);
});

test("contact requires valid input and does not claim an unconnected enquiry was sent", async () => {
  const form = host.querySelector(".cf-contact-form");
  expect(form.checkValidity()).toBe(false);
  form.elements.name.value = "Sample Client";
  form.elements.email.value = "invalid-email";
  form.elements.message.value = "I would like to learn about properties.";
  expect(form.checkValidity()).toBe(false);
  form.elements.email.value = "client@example.com";
  expect(form.checkValidity()).toBe(true);
  await submit(form);
  expect(host.querySelector(".cf-contact-status").textContent).toContain("has not been sent");
  expect(form.elements.message.value).toContain("learn about properties");
});

test("reduced motion does not arm reveal animations", async () => {
  const observers = [];
  const OriginalObserver = window.IntersectionObserver;
  window.IntersectionObserver = class {
    constructor() { this.observe = jest.fn(); this.unobserve = jest.fn(); this.disconnect = jest.fn(); observers.push(this); }
  };
  try {
    window.matchMedia.mockReturnValue({ matches: true });
    await act(async () => { root.unmount(); root = createRoot(host); root.render(<Landing />); });
    expect(observers).toHaveLength(2);
    expect(observers[0].observe).toHaveBeenCalled();
    expect(observers[1].observe).not.toHaveBeenCalled();
    expect(host.querySelector(".cf-reveal-ready")).toBeNull();
  } finally {
    if (OriginalObserver) window.IntersectionObserver = OriginalObserver;
    else delete window.IntersectionObserver;
  }
});
