/* End-to-end smoke test: boot the real app.js against a jsdom-hosted
 * index.html, stub fetch to serve a tiny cards.json, and exercise the main
 * user flows (grid render → search → click → modal).
 *
 * JSDOM does not execute <script type="module"> tags, so we can't let it
 * bootstrap app.js on its own. Instead we set up the window globals the
 * module expects, then `await import("../assets/app.js")` to run the real
 * code inside the Node process with jsdom as its DOM. Because the module
 * graph is cached, every assertion happens in one test against one app
 * instance — tests 2/3/... here are assertion steps within a single flow.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const fixture = {
  crypt: [
    {
      name: "Alice Example",
      clan: "Brujah",
      count: 2,
      img: "images/crypt/alice.webp",
      capacity: 5,
      group: "4",
      disciplines: ["cel", "pot"],
      text: "Test crypt card.",
    },
    {
      name: "Bob Sample",
      clan: "Ventrue",
      count: 1,
      img: "images/crypt/bob.webp",
      capacity: 3,
      group: "4",
      disciplines: ["dom"],
      text: "Another crypt.",
    },
  ],
  library: [
    {
      name: "Govern the Unaligned",
      rarity: "Common",
      count: 3,
      img: "images/library-common/govern.webp",
      type: "Action",
      clans: ["Tremere"],
      disciplines: ["dom"],
      text: "[dom] Test text.",
      draft: false,
      draft_text: "",
    },
  ],
};

// Load index.html as the document, but strip the module <script> so jsdom
// doesn't try to fetch it (we'll run the real script via dynamic import).
// styles.css is inlined so getComputedStyle sees the real display rules
// (jsdom has no layout, but it does run the cascade).
const css = readFileSync(resolve(ROOT, "assets/styles.css"), "utf8");
const html = readFileSync(resolve(ROOT, "index.html"), "utf8")
  .replace(/<script\s+type="module"[^>]*><\/script>/i, "")
  .replace("</head>", `<style>${css}</style></head>`);
const dom = new JSDOM(html, { url: "http://localhost/", pretendToBeVisual: true });

// Some Node 24+ globals (navigator, location) are read-only getters on the
// module globalThis, so we use defineProperty with configurable:true to
// replace them with jsdom's counterparts.
function expose(name, value) {
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
}
expose("window", dom.window);
expose("document", dom.window.document);
expose("location", dom.window.location);
expose("history", dom.window.history);
expose("navigator", dom.window.navigator);
expose("Image", dom.window.Image);
expose("Event", dom.window.Event);
expose("HTMLElement", dom.window.HTMLElement);
// jsdom has no matchMedia; report a desktop viewport.
dom.window.matchMedia = (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} });
expose("requestAnimationFrame", dom.window.requestAnimationFrame?.bind(dom.window) ?? ((cb) => setTimeout(cb, 0)));
expose("fetch", async (url) => {
  if (url === "data/cards.json") {
    return {
      ok: true,
      status: 200,
      json: async () => fixture,
    };
  }
  return { ok: false, status: 404, json: async () => ({}) };
});

await import("../assets/app.js");
// Let the top-level `fetch().then(render)` chain settle.
await new Promise((r) => setTimeout(r, 60));

test("DOM smoke: grid renders the fixture", () => {
  const cards = document.querySelectorAll(".card");
  assert.equal(cards.length, 3, "expected 2 crypt + 1 library");
});

test("DOM smoke: summary reports crypt / library totals", () => {
  const summary = document.getElementById("summary").textContent;
  assert.match(summary, /2 crypt \+ 1 library cards · 6 copies/);
});

test("DOM smoke: card <img> srcset uses width descriptors + sizes", () => {
  const img = document.querySelector(".card img");
  const srcset = img.getAttribute("srcset") || "";
  assert.match(srcset, /-thumb\.webp 320w/);
  assert.match(srcset, /[^b]\.webp 358w/);
  assert.ok(img.getAttribute("sizes"), "sizes is required with w descriptors");
});

test("DOM smoke: grid items are listitem wrappers around real buttons", () => {
  const cells = document.querySelectorAll('#grid > [role="listitem"]');
  assert.equal(cells.length, 3);
  for (const cell of cells) {
    const btn = cell.firstElementChild;
    assert.equal(btn.tagName, "BUTTON");
    assert.equal(btn.hasAttribute("role"), false, "button must keep its implicit role");
  }
});

test("DOM smoke: clicking a card opens the modal with its name", async () => {
  document.querySelector(".card").click();
  await new Promise((r) => setTimeout(r, 30));
  const modal = document.getElementById("modal");
  assert.equal(modal.hidden, false);
  assert.ok(document.getElementById("modal-name").textContent.length > 0);
  // Close for subsequent tests
  document.getElementById("modal-close").click();
  await new Promise((r) => setTimeout(r, 200));
});

test("DOM smoke: the open modal is displayed and focused before .open lands", async () => {
  const modal = document.getElementById("modal");
  document.querySelector(".card").click();
  // Synchronously, before the requestAnimationFrame that adds .open.
  assert.equal(modal.classList.contains("open"), false);
  assert.notEqual(window.getComputedStyle(modal).display, "none", "modal must be displayed to take focus");
  assert.equal(document.activeElement, document.getElementById("modal-close"));
  // jsdom has neither navigator.share nor navigator.clipboard.
  const share = document.getElementById("modal-share");
  assert.equal(share.hidden, true);
  assert.equal(window.getComputedStyle(share).display, "none", "hidden share button must not render");
  document.getElementById("modal-close").click();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(window.getComputedStyle(modal).display, "none");
});

test("DOM smoke: search input narrows the grid (debounced)", async () => {
  const q = document.getElementById("q");
  q.value = "Govern";
  q.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  const cards = document.querySelectorAll(".card");
  assert.equal(cards.length, 1, "only the Govern library card should match");
  assert.match(cards[0].textContent, /Govern the Unaligned/);
});

test("DOM smoke: clearing the search restores all cards", async () => {
  const q = document.getElementById("q");
  q.value = "";
  q.dispatchEvent(new window.Event("input", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(document.querySelectorAll(".card").length, 3);
});

test("DOM smoke: modal keyboard nav — Escape closes, ArrowRight/Left step", async () => {
  // Open the first card.
  const cards = document.querySelectorAll(".card");
  cards[0].click();
  await new Promise((r) => setTimeout(r, 30));
  const modal = document.getElementById("modal");
  assert.equal(modal.hidden, false);
  const firstName = document.getElementById("modal-name").textContent;

  // ArrowRight steps forward; the modal title must change.
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  await new Promise((r) => setTimeout(r, 30));
  const secondName = document.getElementById("modal-name").textContent;
  assert.notEqual(secondName, firstName, "ArrowRight should advance to the next card");

  // ArrowLeft steps back to the original.
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(document.getElementById("modal-name").textContent, firstName, "ArrowLeft should restore the first card");

  // Escape dismisses the modal.
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(modal.hidden, true, "Escape should hide the modal");
});

test("DOM smoke: kind toggle filters out crypt cards", async () => {
  document.querySelector('[data-kind="crypt"]').click();
  await new Promise((r) => setTimeout(r, 30));
  const labels = [...document.querySelectorAll(".card")].map((c) => c.textContent);
  assert.equal(labels.length, 1);
  assert.match(labels[0], /Govern the Unaligned/);
  // Restore
  document.querySelector('[data-kind="crypt"]').click();
  await new Promise((r) => setTimeout(r, 30));
});

test("DOM smoke: the Crypt off chip also clears the library type filter", async () => {
  const cb = document.getElementById("cb-type");
  cb.querySelector(".combobox-btn").click();
  cb.querySelector('.combobox-option[data-value="Action"]').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(document.querySelectorAll(".card").length, 1, "a type filter turns crypt off");
  document.querySelector('#active-filters [data-rm="kind:crypt"]').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(document.querySelector('#active-filters [data-rm="type"]'), null, "type filter cleared");
  assert.equal(document.querySelectorAll(".card").length, 3);
  assert.equal(document.querySelector('[data-kind="crypt"]').getAttribute("aria-pressed"), "true");
});

test("DOM smoke: a hashchange to a card name opens its modal", async () => {
  const modal = document.getElementById("modal");
  assert.equal(modal.hidden, true);
  location.hash = "#" + encodeURIComponent("Bob Sample");
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(modal.hidden, false, "hashchange should open the card");
  assert.equal(document.getElementById("modal-name").textContent, "Bob Sample");
  document.getElementById("modal-close").click();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(modal.hidden, true);
});

test("DOM smoke: Escape in a combobox inside the drawer closes only the combobox", async () => {
  // jsdom has no matchMedia, so open the mobile drawer by its class directly.
  const drawer = document.getElementById("controls-advanced");
  drawer.classList.add("open");
  const cb = document.getElementById("cb-clan");
  cb.querySelector(".combobox-btn").click();
  assert.ok(cb.classList.contains("open"));
  const input = cb.querySelector(".combobox-search input");
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(cb.classList.contains("open"), false, "Escape closes the combobox");
  assert.ok(drawer.classList.contains("open"), "the drawer stays open");
  // A second Escape, with no combobox open, closes the drawer.
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(drawer.classList.contains("open"), false);
});
