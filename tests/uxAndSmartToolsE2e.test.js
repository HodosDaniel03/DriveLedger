/**
 * DriveLedger UX & Smart Buyer Tools End-to-End DOM Verification Suite
 *
 * Mounts the real <App /> (and providers) into a Node mock DOM to verify:
 * 1. Cross-tab odometer & price sync via GarageContext between TCO, Risk Matrix, and PPI Checklist
 * 2. Custom vehicle creation via GarageContext & resolution across calculators without 404
 * 3. UnitContext keeps 'US' default while exposing suggestedRegion for Europe/* timezones
 * 4. Multi-code OBD correlation UI & savings badge on /obd-estimator
 * 5. 3-way Vehicle Comparator & Category Winners strip on /compare
 * 6. All 5 Smart Buyer Tools routes mounting cleanly with unique <title> and canonical links
 * 7. CommandPaletteDialog rendering as native <dialog closedby="any"> without role="dialog" or aria-modal
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transpileJsx } from '../scripts/jsx-loader.mjs';
import {
  VENDOR_REACT_JS,
  VENDOR_REACT_DOM_CLIENT_JS,
  VENDOR_ROUTER_JS,
  VENDOR_LUCIDE_JS,
} from '../scripts/server-and-build.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class MockTextNode {
  constructor(text) {
    this.nodeType = 3;
    this.nodeValue = String(text);
    this.parentNode = null;
  }
  get textContent() {
    return this.nodeValue;
  }
  set textContent(v) {
    this.nodeValue = String(v);
  }
  toHtml() {
    return this.nodeValue;
  }
}

class MockDocumentFragment {
  constructor() {
    this.nodeType = 11;
    this.childNodes = [];
  }
  appendChild(node) {
    if (!node) return node;
    if (node.nodeType === 11) {
      for (const c of [...node.childNodes]) this.appendChild(c);
      node.childNodes = [];
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }
  removeChild(node) {
    const idx = this.childNodes.indexOf(node);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  toHtml() {
    return this.childNodes.map((c) => c.toHtml()).join('');
  }
}

class MockElement {
  constructor(tagName, namespaceURI = 'http://www.w3.org/1999/xhtml') {
    this.nodeType = 1;
    this.tagName = String(tagName).toUpperCase();
    this.namespaceURI = namespaceURI;
    this.parentNode = null;
    this.childNodes = [];
    this._attrs = new Map();
    this._listeners = new Map();
    this.style = {};
    this.checked = false;
    this._value = '';
    this._innerHTML = null;
    this.open = false;
    this.classList = {
      _set: new Set(),
      add: (...t) => t.forEach((x) => this.classList._set.add(x)),
      remove: (...t) => t.forEach((x) => this.classList._set.delete(x)),
      contains: (x) => this.classList._set.has(x),
    };
  }
  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === rootContainer || cur === headElement || cur === globalThis.document.body) {
        return true;
      }
      cur = cur.parentNode;
    }
    return false;
  }
  get id() {
    return this._attrs.get('id') || '';
  }
  set id(v) {
    this.setAttribute('id', v);
  }
  get className() {
    return this._attrs.get('class') || '';
  }
  set className(v) {
    this.setAttribute('class', v);
  }
  get value() {
    return this._value;
  }
  set value(v) {
    this._value = String(v);
  }
  get innerHTML() {
    if (this._innerHTML !== null) return this._innerHTML;
    return this.childNodes.map((c) => c.toHtml()).join('');
  }
  set innerHTML(v) {
    this._innerHTML = String(v);
    this.childNodes = [];
  }
  get attributes() {
    return Array.from(this._attrs.entries()).map(([name, value]) => ({ name, value }));
  }
  setAttribute(name, value) {
    this._attrs.set(name, String(value));
    if (name === 'value') this._value = String(value);
  }
  getAttribute(name) {
    return this._attrs.has(name) ? this._attrs.get(name) : null;
  }
  hasAttribute(name) {
    return this._attrs.has(name);
  }
  removeAttribute(name) {
    this._attrs.delete(name);
  }
  appendChild(node) {
    if (!node) return node;
    if (node.nodeType === 11) {
      for (const c of [...node.childNodes]) this.appendChild(c);
      node.childNodes = [];
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    this.childNodes.push(node);
    this._innerHTML = null;
    return node;
  }
  append(...nodes) {
    for (const n of nodes) {
      this.appendChild(typeof n === 'string' ? new MockTextNode(n) : n);
    }
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  removeChild(node) {
    const idx = this.childNodes.indexOf(node);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      node.parentNode = null;
    }
    return node;
  }
  replaceChild(newNode, oldNode) {
    const idx = this.childNodes.indexOf(oldNode);
    if (idx !== -1) {
      if (newNode.parentNode) newNode.parentNode.removeChild(newNode);
      newNode.parentNode = this;
      oldNode.parentNode = null;
      this.childNodes[idx] = newNode;
    }
    return oldNode;
  }
  replaceChildren(...nodes) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    this._innerHTML = null;
    for (const n of nodes) this.appendChild(n);
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }
  showModal() {
    this.open = true;
    this.setAttribute('open', '');
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.removeAttribute('open');
    this.dispatchEvent({ type: 'close' });
  }
  addEventListener(evt, fn) {
    if (!this._listeners.has(evt)) this._listeners.set(evt, []);
    this._listeners.get(evt).push(fn);
  }
  removeEventListener(evt, fn) {
    const list = this._listeners.get(evt);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx !== -1) list.splice(idx, 1);
  }
  dispatchEvent(eventObj) {
    const fns = this._listeners.get(eventObj.type) || [];
    const e = {
      target: this,
      currentTarget: this,
      preventDefault() {},
      stopPropagation() {},
      ...eventObj,
    };
    for (const fn of fns) fn(e);
  }
  focus() {
    globalThis.document.activeElement = this;
  }
  scrollIntoView() {}
  getBoundingClientRect() {
    return { left: 100, right: 600, top: 100, bottom: 500, width: 500, height: 400 };
  }
  get textContent() {
    if (this._innerHTML !== null) return this._innerHTML.replace(/<[^>]+>/g, '');
    return this.childNodes.map((c) => c.textContent).join('');
  }
  querySelectorAll(predicate) {
    const results = [];
    const fn =
      typeof predicate === 'function'
        ? predicate
        : (el) => {
            if (predicate === '[role="tabpanel"]') return el.getAttribute('role') === 'tabpanel';
            if (predicate === '[data-hub-panel]') return el.hasAttribute('data-hub-panel');
            return false;
          };
    const visit = (node) => {
      if (node.nodeType === 1) {
        if (fn(node)) results.push(node);
        for (const c of node.childNodes) visit(c);
      }
    };
    visit(this);
    return results;
  }
  getElementById(id) {
    return this.querySelectorAll((el) => el.id === id)[0] || null;
  }
  toHtml() {
    const tag = this.tagName.toLowerCase();
    const attrStr = Array.from(this._attrs.entries())
      .map(([k, v]) => `${k}="${v}"`)
      .join(' ');
    const inner =
      this._innerHTML !== null
        ? this._innerHTML
        : this.childNodes.map((c) => c.toHtml()).join('');
    return `<${tag}${attrStr ? ' ' + attrStr : ''}>${inner}</${tag}>`;
  }
}

class MockHTMLDialogElement extends MockElement {}
globalThis.HTMLDialogElement = MockHTMLDialogElement;

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k),
};

const rootContainer = new MockElement('div');
rootContainer.id = 'root';

const headElement = new MockElement('head');
headElement.querySelector = (selector) => {
  if (typeof selector === 'string' && selector.startsWith('meta[')) {
    const m = selector.match(/meta\[([a-zA-Z0-9_-]+)="([^"]+)"\]/);
    if (m) {
      return (
        headElement.childNodes.find(
          (c) => c.tagName === 'META' && c.getAttribute(m[1]) === m[2]
        ) || null
      );
    }
  }
  if (typeof selector === 'string' && selector.startsWith('link[')) {
    const m = selector.match(/link\[rel="([^"]+)"\](?:\[hreflang="([^"]+)"\])?/);
    if (m) {
      return (
        headElement.childNodes.find(
          (c) =>
            c.tagName === 'LINK' &&
            c.getAttribute('rel') === m[1] &&
            (!m[2] || c.getAttribute('hreflang') === m[2])
        ) || null
      );
    }
  }
  return null;
};

globalThis.document = {
  documentElement: new MockElement('html'),
  head: headElement,
  body: new MockElement('body'),
  activeElement: null,
  title: '',
  createElement: (tag) =>
    String(tag).toLowerCase() === 'dialog'
      ? new MockHTMLDialogElement('dialog')
      : new MockElement(tag),
  createElementNS: (ns, tag) => new MockElement(tag, ns),
  createTextNode: (text) => new MockTextNode(text),
  createDocumentFragment: () => new MockDocumentFragment(),
  getElementById: (id) =>
    id === 'root' ? rootContainer : rootContainer.getElementById(id),
};

const windowListeners = new Map();
globalThis.window = {
  location: { pathname: '/', search: '', hash: '', href: 'http://localhost:5173/' },
  history: {
    replaceState(_s, _t, url) {
      const u = new URL(url, 'http://localhost:5173');
      globalThis.window.location.pathname = u.pathname;
      globalThis.window.location.search = u.search;
      globalThis.window.location.hash = u.hash;
      globalThis.window.location.href = u.href;
    },
    pushState(_s, _t, url) {
      const u = new URL(url, 'http://localhost:5173');
      globalThis.window.location.pathname = u.pathname;
      globalThis.window.location.search = u.search;
      globalThis.window.location.hash = u.hash;
      globalThis.window.location.href = u.href;
    },
  },
  addEventListener(evt, fn) {
    if (!windowListeners.has(evt)) windowListeners.set(evt, []);
    windowListeners.get(evt).push(fn);
  },
  removeEventListener(evt, fn) {
    const list = windowListeners.get(evt);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx !== -1) list.splice(idx, 1);
  },
  dispatchEvent(e) {
    const evtObj = {
      preventDefault() {},
      stopPropagation() {},
      ...e,
    };
    const list = [...(windowListeners.get(evtObj.type) || [])];
    for (const fn of list) fn(evtObj);
  },
  scrollTo() {},
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (['react', 'react-dom/client', 'react-router-dom', 'lucide-react'].includes(specifier)) {
      return { shortCircuit: true, url: `virtual-vendor://${specifier}` };
    }
    if (specifier.endsWith('.css')) {
      return { shortCircuit: true, url: `virtual-css://${specifier}` };
    }
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file://')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      for (const candidate of [base, `${base}.jsx`, `${base}.js`, `${base}.json`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { shortCircuit: true, url: pathToFileURL(candidate).href };
        }
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'virtual-vendor://react') {
      return { shortCircuit: true, format: 'module', source: VENDOR_REACT_JS };
    }
    if (url === 'virtual-vendor://react-dom/client') {
      return { shortCircuit: true, format: 'module', source: VENDOR_REACT_DOM_CLIENT_JS };
    }
    if (url === 'virtual-vendor://react-router-dom') {
      return { shortCircuit: true, format: 'module', source: VENDOR_ROUTER_JS };
    }
    if (url === 'virtual-vendor://lucide-react') {
      return { shortCircuit: true, format: 'module', source: VENDOR_LUCIDE_JS };
    }
    if (url.startsWith('virtual-css://')) {
      return { shortCircuit: true, format: 'module', source: 'export default {};' };
    }
    if (url.endsWith('.jsx') && url.startsWith('file://')) {
      const src = fs.readFileSync(fileURLToPath(url), 'utf8');
      return { shortCircuit: true, format: 'module', source: transpileJsx(src) };
    }
    if (url.endsWith('.json') && url.startsWith('file://')) {
      const raw = fs.readFileSync(fileURLToPath(url), 'utf8');
      return { shortCircuit: true, format: 'module', source: `export default ${raw};` };
    }
    return nextLoad(url, context);
  },
});

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { BrowserRouter } = await import('react-router-dom');
const { default: App } = await import('../src/App.jsx');
const { UnitProvider, useUnits, detectSuggestedRegion } = await import('../src/context/UnitContext.jsx');
const { GarageProvider, useGarage, GARAGE_STORAGE_KEY } = await import('../src/context/GarageContext.jsx');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let rootInstance = null;
let mountSeq = 0;

async function mountRoute(pathname, search = '') {
  if (rootInstance) {
    rootInstance.render(null);
  }
  headElement.childNodes = [];
  rootContainer.childNodes = [];
  globalThis.document.title = '';
  globalThis.window.location.pathname = pathname;
  globalThis.window.location.search = search;
  globalThis.window.location.hash = '';
  globalThis.window.location.href = `http://localhost:5173${pathname}${search}`;
  rootInstance = createRoot(rootContainer);
  rootInstance.render(
    React.createElement(BrowserRouter, { key: `mount-${++mountSeq}` }, React.createElement(App))
  );
  await sleep(110);
}

test('UX-E2E-1: Cross-tab odometer & price sync via GarageContext between TCO, Risk Matrix, and PPI Checklist', async () => {
  storageMap.clear();
  await mountRoute('/tco/vw-golf-20-tdi');

  const tcoPriceInput = rootContainer.getElementById('input-purchase-price');
  const tcoOdoInput = rootContainer.getElementById('input-odometer');
  assert.ok(tcoPriceInput && tcoOdoInput, 'TCO inputs must render');

  // Update purchase price & odometer in TCO Calculator
  tcoPriceInput.value = '21400';
  tcoPriceInput.dispatchEvent({ type: 'change' });
  tcoOdoInput.value = '88500';
  tcoOdoInput.dispatchEvent({ type: 'change' });
  await sleep(60);

  // Navigate to Risk Matrix via Navbar tab
  const riskTab = rootContainer.getElementById('tab-risk');
  assert.ok(riskTab, 'Navbar #tab-risk must exist');
  riskTab.dispatchEvent({ type: 'click' });
  await sleep(80);

  const riskOdoInput = rootContainer.getElementById('risk-odometer-input');
  assert.ok(riskOdoInput, 'Risk Matrix #risk-odometer-input must render');
  assert.equal(
    String(riskOdoInput.value).replace(/,/g, ''),
    '88500',
    `Expected synced odometer 88500 on Risk Matrix, got ${riskOdoInput.value}`
  );

  // Update odometer in Risk Matrix and navigate to PPI Checklist
  riskOdoInput.value = '93200';
  riskOdoInput.dispatchEvent({ type: 'change' });
  await sleep(60);

  await mountRoute('/checklist/vw-golf-20-tdi');
  const ppiAskingPrice = rootContainer.getElementById('ppi-asking-price');
  const ppiOdoInput = rootContainer.getElementById('ppi-odometer-input');
  assert.ok(ppiAskingPrice && ppiOdoInput, 'PPI inputs must render');
  assert.equal(
    String(ppiAskingPrice.value).replace(/,/g, ''),
    '21400',
    `Expected synced price 21400 on PPI Checklist, got ${ppiAskingPrice.value}`
  );
  assert.equal(
    String(ppiOdoInput.value).replace(/,/g, ''),
    '93200',
    `Expected synced odometer 93200 on PPI Checklist, got ${ppiOdoInput.value}`
  );
});

test('UX-E2E-2: Custom vehicle creation via GarageContext & seamless resolution across calculators without 404', async () => {
  storageMap.clear();

  let capturedGarage = null;
  function GarageProbe() {
    capturedGarage = useGarage();
    return null;
  }

  if (rootInstance) rootInstance.render(null);
  rootContainer.childNodes = [];
  rootInstance = createRoot(rootContainer);
  rootInstance.render(
    React.createElement(
      UnitProvider,
      null,
      React.createElement(GarageProvider, null, React.createElement(GarageProbe))
    )
  );
  await sleep(50);

  const created = capturedGarage.addCustomVehicle({
    brand: 'Mazda',
    modelName: 'Mazda3 Skyactiv-G',
    year: 2021,
    powertrainType: 'ICE_PETROL',
    bodyType: 'hatchback',
    purchasePriceUsd: 19500,
    defaultOdometerMiles: 41200,
    mpgUs: 33,
    powerHp: 186,
  });
  await sleep(50);

  assert.ok(created && created.id.startsWith('custom-'), 'addCustomVehicle must create custom- ID');
  const rawStored = storageMap.get(GARAGE_STORAGE_KEY);
  assert.ok(rawStored && rawStored.includes(created.id), 'Custom vehicle must persist to localStorage');

  // Verify custom vehicle resolves across TCO, Risk Matrix, Checklist, Quote Checker, and Compare without 404
  for (const routePath of [
    `/tco/${created.id}`,
    `/risk-matrix/${created.id}`,
    `/checklist/${created.id}`,
    `/quote-checker`,
  ]) {
    await mountRoute(routePath, routePath === '/quote-checker' ? `?tab=quote&preset=${created.id}` : '');
    const notFound = rootContainer.querySelectorAll(
      (el) => el.getAttribute('data-testid') === 'not-found-view'
    );
    assert.equal(notFound.length, 0, `${routePath} with custom vehicle must NOT render 404`);
    assert.ok(
      rootContainer.toHtml().includes('Mazda3 Skyactiv-G'),
      `${routePath} must display custom vehicle Mazda3 Skyactiv-G`
    );
  }

  // Navigating to /compare with custom vehicle as Vehicle A and built-in Vehicle B stays valid (no 404)
  await mountRoute('/compare', `?tab=compare&preset=${created.id}&presetB=toyota-camry-hybrid`);
  assert.equal(
    rootContainer.querySelectorAll((el) => el.getAttribute('data-testid') === 'not-found-view').length,
    0,
    '/compare with custom vehicle must NOT render 404'
  );
  assert.ok(rootContainer.toHtml().includes('Mazda3'), '/compare must render custom vehicle');
});

test('UX-E2E-3: UnitContext stays US default while exposing suggestedRegion for Europe/* timezones', async () => {
  storageMap.clear();
  const originalDateTimeFormat = Intl.DateTimeFormat;

  try {
    // Mock Europe/Berlin -> suggestedRegion: 'EU', default region remains 'US'
    Intl.DateTimeFormat = function MockDtf() {
      return {
        resolvedOptions: () => ({ timeZone: 'Europe/Berlin' }),
      };
    };
    assert.equal(detectSuggestedRegion(), 'EU', 'Europe/Berlin must suggest EU');

    let unitCtx = null;
    function UnitProbe() {
      unitCtx = useUnits();
      return null;
    }

    if (rootInstance) rootInstance.render(null);
    rootContainer.childNodes = [];
    rootInstance = createRoot(rootContainer);
    rootInstance.render(React.createElement(UnitProvider, null, React.createElement(UnitProbe)));
    await sleep(50);

    assert.equal(unitCtx.region, 'US', 'Initial region must remain US');
    assert.equal(unitCtx.suggestedRegion, 'EU', 'suggestedRegion must be EU for Europe/Berlin');

    // Verify Navbar renders the non-intrusive region suggestion bar on /
    await mountRoute('/');
    const suggestionBar = rootContainer.querySelectorAll(
      (el) => el.getAttribute('data-testid') === 'region-suggestion-bar'
    )[0];
    assert.ok(suggestionBar, 'Navbar must render data-testid="region-suggestion-bar" for Europe/Berlin');
    assert.ok(suggestionBar.textContent.includes('EU'), 'Suggestion bar must mention EU');

    // Mock Europe/London -> suggestedRegion: 'UK', default region remains 'US'
    storageMap.clear();
    Intl.DateTimeFormat = function MockDtfUk() {
      return {
        resolvedOptions: () => ({ timeZone: 'Europe/London' }),
      };
    };
    assert.equal(detectSuggestedRegion(), 'UK', 'Europe/London must suggest UK');

    if (rootInstance) rootInstance.render(null);
    rootContainer.childNodes = [];
    rootInstance = createRoot(rootContainer);
    rootInstance.render(React.createElement(UnitProvider, null, React.createElement(UnitProbe)));
    await sleep(50);
    assert.equal(unitCtx.region, 'US', 'Initial region must remain US for Europe/London');
    assert.equal(unitCtx.suggestedRegion, 'UK', 'suggestedRegion must be UK for Europe/London');

    unitCtx.acceptSuggestedRegion();
    await sleep(40);
    assert.equal(unitCtx.region, 'UK', 'acceptSuggestedRegion must switch active region to UK');
    assert.equal(unitCtx.suggestedRegion, null, 'acceptSuggestedRegion must clear suggestedRegion');
  } finally {
    Intl.DateTimeFormat = originalDateTimeFormat;
  }
});

test('UX-E2E-4: Multi-code OBD correlation UI & savings badge on /obd-estimator', async () => {
  storageMap.clear();
  await mountRoute('/obd/vw-golf-20-tdi/p2002');

  const panel = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'obd-multi-code-panel'
  )[0];
  assert.ok(panel, 'ObdEstimator must render data-testid="obd-multi-code-panel"');

  const coSelect = rootContainer.getElementById('obd-co-code-select');
  assert.ok(coSelect, 'Must render #obd-co-code-select');

  const options = coSelect.querySelectorAll((el) => el.tagName === 'OPTION' && Boolean(el.value));
  assert.ok(options.length >= 1, 'Co-occurring code dropdown must contain compatible codes');

  coSelect.value = options[0].value;
  coSelect.dispatchEvent({ type: 'change' });
  await sleep(60);

  const resultBox = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'obd-multi-code-result'
  )[0];
  assert.ok(resultBox, 'Adding a co-occurring code must render data-testid="obd-multi-code-result"');

  const savingsBadge = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'obd-overlap-savings-badge'
  )[0];
  assert.ok(savingsBadge, 'Multi-code result must render data-testid="obd-overlap-savings-badge"');
  assert.ok(
    savingsBadge.textContent.includes('Saves '),
    `Savings badge must display overlap savings, got: ${savingsBadge.textContent}`
  );
});

test('UX-E2E-5: 3-way Vehicle Comparator & Category Winners strip on /compare', async () => {
  storageMap.clear();
  await mountRoute('/compare');

  const winnersStrip = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'comparator-category-winners'
  )[0];
  assert.ok(winnersStrip, '/compare must render data-testid="comparator-category-winners"');
  assert.ok(winnersStrip.textContent.includes('Lowest 5-Yr TCO'));
  assert.ok(winnersStrip.textContent.includes('Highest Reliability Score'));

  const addThirdBtn = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'comparator-add-third-btn'
  )[0];
  assert.ok(addThirdBtn, '/compare must render data-testid="comparator-add-third-btn"');
  addThirdBtn.dispatchEvent({ type: 'click' });
  await sleep(60);

  const selectC = rootContainer.getElementById('comparator-select-c');
  assert.ok(selectC, 'Clicking + Add 3rd Vehicle must render #comparator-select-c');
  selectC.value = 'ford-focus-ecoblue';
  selectC.dispatchEvent({ type: 'change' });
  await sleep(80);

  const html = rootContainer.toHtml();
  assert.ok(html.includes('VEHICLE C'), '3-way mode must render VEHICLE C controls');
  assert.ok(html.includes('Ford Focus'), '3-way mode must compute and display Vehicle C summary');

  const removeThirdBtn = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'comparator-remove-third-btn'
  )[0];
  assert.ok(removeThirdBtn, '3-way mode must expose Remove 3rd vehicle button');
});

test('UX-E2E-6: All 5 Smart Buyer Tools routes mount cleanly with unique <title> and canonical URLs', async () => {
  storageMap.clear();
  const routes = [
    { path: '/quote-checker', tab: 'quote', titlePart: 'Workshop Quote Fairness Checker' },
    { path: '/budget-matcher', tab: 'budget', titlePart: 'Monthly Budget & Commute Car Matcher' },
    { path: '/deal-analyzer', tab: 'deal', titlePart: 'Used Car Listing Deal Score' },
    { path: '/vin-lookup', tab: 'vin', titlePart: 'Free 17-Char VIN Decoder' },
    { path: '/service-log', tab: 'servicelog', titlePart: 'Digital Service Log' },
  ];

  const seenTitles = new Set();

  for (const r of routes) {
    await mountRoute(r.path);
    const notFound = rootContainer.querySelectorAll(
      (el) => el.getAttribute('data-testid') === 'not-found-view'
    );
    assert.equal(notFound.length, 0, `${r.path} must NOT render 404`);

    assert.ok(
      globalThis.document.title.includes(r.titlePart),
      `${r.path} title mismatch: ${globalThis.document.title}`
    );
    assert.ok(!seenTitles.has(globalThis.document.title), `Duplicate title on ${r.path}`);
    seenTitles.add(globalThis.document.title);

    const canonical = headElement.querySelector('link[rel="canonical"]');
    assert.equal(
      canonical?.getAttribute('href'),
      `https://mydriveledger.com${r.path}`,
      `Canonical mismatch on ${r.path}`
    );

    const activeTabBtn = rootContainer.getElementById(`smart-tool-tab-${r.tab}`);
    assert.ok(
      activeTabBtn?.hasAttribute('aria-selected') &&
        (activeTabBtn?.getAttribute('tabIndex') === '0' ||
          activeTabBtn?.getAttribute('tabindex') === '0'),
      `#smart-tool-tab-${r.tab} must be selected on ${r.path}`
    );

    const activePanel = rootContainer.getElementById(`smart-tool-panel-${r.tab}`);
    assert.ok(activePanel, `#smart-tool-panel-${r.tab} must exist`);
    assert.equal(
      activePanel.hasAttribute('hidden'),
      false,
      `Active panel #smart-tool-panel-${r.tab} must not be hidden`
    );

    // Ensure zero Hungarian accented characters in rendered HTML
    assert.equal(
      /[\u00e1\u00e9\u00ed\u00f3\u00f6\u0151\u00fa\u00fc\u0171\u00c1\u00c9\u00cd\u00d3\u00d6\u0150\u00da\u00dc\u0170]/.test(
        rootContainer.toHtml()
      ),
      false,
      `Found non-English accented character on ${r.path}`
    );
  }
});

test('UX-E2E-7: CommandPaletteDialog renders as native <dialog closedby="any"> without role="dialog" or aria-modal', async () => {
  storageMap.clear();
  await mountRoute('/');

  // Closed initially
  assert.equal(
    rootContainer.querySelectorAll((el) => el.getAttribute('data-testid') === 'command-palette-dialog').length,
    0,
    'CommandPaletteDialog should not render when closed'
  );

  // Open via Navbar trigger button
  const triggerBtn = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'navbar-command-palette-trigger'
  )[0];
  assert.ok(triggerBtn, 'Navbar must render command palette trigger button');
  triggerBtn.dispatchEvent({ type: 'click' });
  await sleep(60);

  const dialog = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'command-palette-dialog'
  )[0];
  assert.ok(dialog, 'CommandPaletteDialog must open on trigger click');
  assert.equal(dialog.tagName, 'DIALOG', 'Must render native <dialog>');
  assert.equal(dialog.getAttribute('closedby'), 'any', 'Must set closedby="any"');
  assert.equal(dialog.getAttribute('role'), null, 'Must NOT set redundant role="dialog"');
  assert.equal(dialog.getAttribute('aria-modal'), null, 'Must NOT set manual aria-modal');
  assert.equal(dialog.open, true, 'Must open natively via showModal()');

  const searchInput = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'command-palette-input'
  )[0];
  assert.ok(searchInput, 'Must render search input');
  assert.equal(searchInput.getAttribute('type'), 'search');

  // Filter for "Quote" and click the matching tool item to navigate to /quote-checker
  searchInput.value = 'Quote';
  searchInput.dispatchEvent({ type: 'input' });
  await sleep(50);

  const firstToolBtn = dialog.querySelectorAll(
    (el) => el.tagName === 'BUTTON' && el.hasAttribute('data-palette-index')
  )[0];
  assert.ok(firstToolBtn, 'Must show filtered result button');
  firstToolBtn.dispatchEvent({ type: 'click' });
  await sleep(80);

  assert.equal(
    globalThis.window.location.pathname,
    '/quote-checker',
    'Selecting Workshop Quote Checker from palette must navigate to /quote-checker'
  );
  assert.equal(
    rootContainer.querySelectorAll((el) => el.getAttribute('data-testid') === 'command-palette-dialog').length,
    0,
    'CommandPaletteDialog must close after selection'
  );

  // Verify global Ctrl+K / Cmd+K toggles CommandPaletteDialog open
  globalThis.window.dispatchEvent({ type: 'keydown', ctrlKey: true, key: 'k' });
  await sleep(60);
  const reopenedDialog = rootContainer.querySelectorAll(
    (el) => el.getAttribute('data-testid') === 'command-palette-dialog'
  )[0];
  assert.ok(reopenedDialog && reopenedDialog.open, 'Ctrl+K must open CommandPaletteDialog');
});
