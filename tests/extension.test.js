const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const nodePath = require("node:path");
const parser = require("../src/lib/parser.js");
const shops = require("../src/lib/shops.js");
const shipping = require("../src/lib/shipping.js");
const basket = require("../src/lib/basket.js");
const manifest = require("../manifest.json");

const root = nodePath.resolve(__dirname, "..");

const offer = (value, currency = "EUR", available = true) => ({
  available, price: { currency, currentPrice: { value, label: `${value} ${currency}` } }
});
const english = [
  { variantId: 13, description: "3kg", ean: "3182550725507", offers: [offer(32)] },
  { variantId: 11, description: "12kg", ean: "3182550725514", offers: [offer(58)] },
  { variantId: 12, description: "Economy Pack: 2 x 12kg", ean: "3182550725514", offers: [offer(114)] }
];
const path = "/shop/hunde/hundefutter_trockenfutter/royal_canin_breed/breed_adult/197316";
const message = (target, ean = "3182550725514", pack = 1) => ({ type: "lookupVariant", target, ean, pack });

function scriptsFor(variants) {
  const data = `1:${JSON.stringify({ articleVariants: variants })}\n`;
  const midpoint = Math.floor(data.length / 2);
  return [data.slice(0, midpoint), data.slice(midpoint)].map((chunk) =>
    `self.__next_f.push(${JSON.stringify([1, chunk])})`
  );
}

function worker(options = {}) {
  const calls = [];
  const cacheModes = [];
  let listener;
  let onRemoved;
  const cache = options.cache ?? {};
  const tabs = options.tabs ?? { count: 1 };
  const clock = options.clock ?? { now: Date.now() };
  const context = {
    URL, AbortSignal, Date: class extends Date { static now() { return clock.now; } },
    ZooRoamParser: parser, ZooRoamShops: shops, ZooRoamShipping: shipping, ZooRoamBasket: basket,
    setTimeout,
    importScripts(...files) {
      for (const file of files) {
        const resource = nodePath.resolve(root, nodePath.dirname(manifest.background.service_worker), file);
        assert.ok(fs.existsSync(resource), file);
        vm.runInNewContext(fs.readFileSync(resource, "utf8"), context);
      }
    },
    console: { error() {} },
    fetch: async (url, { cache }) => {
      calls.push(String(url));
      cacheModes.push(cache);
      if (options.waitForFetch) await options.waitForFetch(url);
      if (options.fetchError) throw new Error("offline");
      if (String(url).includes("ecb.europa.eu")) {
        return { ok: true, text: async () => options.xml ?? "<Cube time='2026-12-09'><Cube currency='CZK' rate='25.0'/></Cube>" };
      }
      if (String(url).includes("/suggestions?")) {
        return { ok: true, json: async () => options.suggestions ?? { products: [{ path, shopIdentifier: 197316 }] } };
      }
      const variants = options.shopVariants?.[new URL(url).hostname] ??
        options.pages?.[new URL(url).pathname] ?? options.variants ?? english;
      return {
        ok: true, url: options.redirect ?? String(url),
        text: async () => scriptsFor(variants).map((s) => `<script>${s}</script>`).join("")
      };
    },
    chrome: {
      runtime: {
        onMessage: { addListener(fn) { listener = fn; } },
        openOptionsPage: async () => { if (options.optionsError) throw new Error("Cannot open options"); }
      },
      tabs: {
        onRemoved: { addListener(fn) { onRemoved = fn; } },
        query: async () => Array.from({ length: tabs.count }, () => ({}))
      },
      storage: { local: { get: async () => options.settings ?? {} }, session: {
        get: async (key) => key === null ? { ...cache } : { [key]: cache[key] },
        set: async (values) => Object.assign(cache, values),
        remove: async (keys) => { for (const key of [keys].flat()) delete cache[key]; }
      } }
    }
  };
  vm.runInNewContext(fs.readFileSync(nodePath.join(root, manifest.background.service_worker), "utf8"), context);
  const send = (request, sender = "https://www.zooplus.com/shop/example/207893") =>
    new Promise((resolve) => listener(request, { url: sender }, resolve));
  return { calls, cacheModes, send, closeTab: () => onRemoved(), cache, tabs, clock };
}

test("manifest permissions and content scripts cover every configured shop", () => {
  for (const shop of shops.shops) {
    assert.ok(manifest.host_permissions.includes(`https://www.${shop.domain}/*`), shop.key);
    assert.ok(manifest.content_scripts[0].matches.includes(`https://www.${shop.domain}${shop.prefix || ""}/shop/*`), shop.key);
    assert.ok(manifest.content_scripts[1].matches.includes(`https://www.${shop.domain}${shop.prefix || ""}/checkout/cart*`), shop.key);
    assert.equal(shops.shopForUrl(new URL(`https://www.${shop.domain}${shop.prefix || ""}/shop/p/123`)).key, shop.key);
    assert.equal(shops.shopForCartUrl(new URL(`https://www.${shop.domain}${shop.prefix || ""}/checkout/cart`)).key, shop.key);
  }
});

test("extension resources resolve from the manifest and options page", () => {
  const resources = [
    manifest.background.service_worker,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...manifest.content_scripts.flatMap((script) => script.js)
  ];
  for (const resource of resources) assert.ok(fs.existsSync(nodePath.join(root, resource)), resource);

  const optionsPath = nodePath.join(root, manifest.options_ui.page);
  const optionsHtml = fs.readFileSync(optionsPath, "utf8");
  for (const [, resource] of optionsHtml.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(fs.existsSync(nodePath.resolve(nodePath.dirname(optionsPath), resource)), resource);
  }
  worker();
});

test("parses streamed variants and localized multipacks", () => {
  const variants = [...english, { variantId: 20, ean: "12345678", description: '2 х 1 "кг"' }];
  const html = scriptsFor(variants).map((script) => `<script>${script}</script>`).join("");
  assert.deepEqual(parser.parseVariants(parser.scriptsFromHtml(html)), variants);
  assert.equal(parser.packCount(variants[3].description), 2);
  assert.equal(parser.packCount("12 kg"), 1);
  assert.throws(() => parser.parseVariants([]), /could not be found/);
});

test("resolves the documented examples with their actual prices", async () => {
  for (const variant of english) {
    const service = worker();
    const result = await service.send(message("de", variant.ean, parser.packCount(variant.description)));
    assert.equal(result.status, "available");
    assert.equal(result.value, variant.offers[0].price.currentPrice.value);
    assert.equal(result.url, `https://www.zooplus.de${path}?activeVariant=197316.${variant.variantId}`);
    assert.match(service.calls[0], /sites\/1\/de-DE\/suggestions/);
  }
});

test("uses the click-to-apply ABD price but ignores subscription discounts", async () => {
  const discounted = offer(11.99);
  discounted.price.discounts = [
    { type: "ABD", discountedPriceRaw: 11.39, discountedPriceLabel: "11,39 €" },
    { type: "AUTOSHIPMENT", discountedPriceRaw: 10.19, discountedPriceLabel: "10,19 €" }
  ];
  const subscriptionOnly = offer(8.49);
  subscriptionOnly.price.discounts = [{ type: "AUTOSHIPMENT", discountedPriceRaw: 7.22, discountedPriceLabel: "7,22 €" }];
  for (const [entry, value, label] of [[discounted, 11.39, "11,39 €"], [subscriptionOnly, 8.49, "8.49 EUR"]]) {
    const result = await worker({ variants: [{ ...english[1], offers: [entry] }] }).send(message("de"));
    assert.equal(result.value, value);
    assert.equal(result.label, label);
  }
});

test("selects the lowest available item offer across matching products", async () => {
  const service = worker({
    suggestions: { products: [
      { path: "/shop/multipack/999", shopIdentifier: 999 },
      { path: "/shop/single/888", shopIdentifier: 888 },
      { path: "/shop/single/777", shopIdentifier: 777 }
    ] },
    pages: {
      "/shop/multipack/999": [{ variantId: 7, ean: "3182550725514", description: "2 х 12 кг", offers: [offer(10)] }],
      "/shop/single/888": [{ variantId: 42, ean: "3182550725514", description: "12 кг", offers: [offer(1, "EUR", false), offer(90)] }],
      "/shop/single/777": [{ variantId: 9, ean: "3182550725514", description: "12 кг", offers: [offer(80)] }]
    }
  });
  const result = await service.send(message("bg"));
  assert.equal(result.status, "available");
  assert.equal(result.value, 80);
  assert.equal(result.url, "https://www.zooplus.bg/shop/single/777?activeVariant=777.9");
});

test("compares duplicate variants with the same EAN and pack on one product page", async () => {
  const service = worker({ variants: [
    { variantId: 10, ean: "3182550725514", description: "12kg", offers: [offer(58)] },
    { variantId: 14, ean: "3182550725514", description: "12kg", offers: [offer(54)] }
  ] });
  const result = await service.send(message("fr"));
  assert.equal(result.value, 54);
  assert.equal(result.url, `https://www.zooplus.fr${path}?activeVariant=197316.14`);
});

test("supports Swiss French source and destination paths", async () => {
  const service = worker({
    suggestions: { products: [{ path: "/fr/shop/p/55", shopIdentifier: 55 }] },
    variants: [{ variantId: 6, description: "2 x 12 kg", ean: "3182550725514", offers: [offer(30, "CHF")] }]
  });
  const result = await service.send(message("ch-fr", "3182550725514", 2), "https://www.zooplus.ch/shop/p/55");
  assert.equal(result.status, "available");
  assert.equal(result.currency, "CHF");
  assert.match(service.calls[0], /sites\/25\/fr-CH\/suggestions/);
  assert.equal(result.url, "https://www.zooplus.ch/fr/shop/p/55?activeVariant=55.6");
});

test("resolves cart SKUs and compares the entire basket with quantities", async () => {
  const service = worker();
  const sender = "https://www.zooplus.com/checkout/cart";
  const item = await service.send({ type: "lookupCartItem", sku: "207893.12" }, sender);
  assert.equal(item.status, "ok");
  assert.equal(item.ean, "3182550725514");
  assert.equal(item.pack, 2);
  const result = await service.send({
    type: "lookupBasket", target: "de", items: [
      { ean: "3182550725514", pack: 1, quantity: 2 },
      { ean: "3182550725514", pack: 2, quantity: 3 }
    ]
  }, sender);
  assert.equal(result.status, "available");
  assert.equal(result.value, 458);
  assert.equal(result.links.length, 2);
  assert.match(result.links[0], /197316\.11$/);
  assert.match(result.links[1], /197316\.12$/);
  assert.ok(service.calls.every((url) => !url.includes("/checkout/")));
});

test("reports partial baskets and rejects invalid basket comparisons", async () => {
  const service = worker({ variants: [english[1]] });
  const sender = "https://www.zooplus.com/checkout/cart";
  const request = { type: "lookupBasket", target: "de", items: [
    { ean: "3182550725514", pack: 1, quantity: 2 },
    { ean: "3182550725514", pack: 2, quantity: 1 }
  ] };
  const partial = await service.send(request, sender);
  assert.equal(partial.status, "partial");
  assert.equal(partial.value, 116);
  assert.equal(JSON.stringify(partial.items), "[0]");
  assert.equal(partial.count, 2);
  assert.equal((await service.send({ ...request, items: [request.items[1]] }, sender)).status, "not_found");
  assert.equal((await service.send({ ...request, items: [{ ean: "3182550725514", pack: 1, quantity: 0 }] }, sender)).status, "error");
  assert.equal((await service.send(request)).status, "error");
  assert.equal((await service.send({ type: "lookupCartItem", sku: "../../x" }, sender)).status, "error");
});

test("distinguishes no match, unavailable stock, and missing prices", async () => {
  const noMatch = worker({ suggestions: { products: [] } });
  assert.equal((await noMatch.send(message("de"))).status, "not_found");
  const outOfStock = worker({ variants: [{ ...english[1], offers: [offer(10, "EUR", false)] }] });
  assert.equal((await outOfStock.send(message("de"))).status, "out_of_stock");
  const badPrice = worker({ variants: [{ ...english[1], offers: [{ available: true }] }] });
  assert.equal((await badPrice.send(message("de"))).status, "error");
});

test("rejects untrusted requests, product paths, and redirects", async () => {
  for (const [request, sender] of [
    [message("de", "123&x=1")], [message("de", "12345678", 0)],
    [message("https://evil.example")], [message("de"), "https://evil.example/shop/x"],
    [{ type: "getRates" }, "https://evil.example/shop/x"]
  ]) {
    const service = worker();
    assert.equal((await service.send(request, sender)).status, "error");
    assert.equal(service.calls.length, 0);
  }
  for (const options of [
    { suggestions: { products: [{ path: "/shop/../../other", shopIdentifier: 123 }] } },
    { suggestions: { products: [{ path: "//evil.example/shop/p/1", shopIdentifier: 123 }] } },
    { redirect: "https://evil.example/shop/p/123" }
  ]) {
    assert.equal((await worker(options).send(message("de"))).status, "error");
  }
});

test("reads and caches ECB reference rates and reports failures", async () => {
  const service = worker();
  const result = await service.send({ type: "getRates" });
  assert.equal(result.date, "2026-12-09");
  assert.equal(result.rates.EUR, 1);
  assert.equal(result.rates.CZK, 25);
  await service.send({ type: "getRates" });
  assert.equal(service.calls.length, 1);
  for (const options of [{ fetchError: true }, { xml: "<Cube/>" }]) {
    assert.equal((await worker(options).send({ type: "getRates" })).status, "error");
  }
});

test("shares cached prices and cart variant mappings across worker restarts", async () => {
  const cache = {};
  const service = worker({ cache });
  const cart = "https://www.zooplus.com/checkout/cart";
  assert.equal((await service.send({ type: "lookupCartItem", sku: "207893.11" }, cart)).status, "ok");
  assert.equal((await service.send(message("de"))).status, "available");
  const calls = service.calls.length;
  const restarted = worker({ cache });
  const item = await restarted.send({ type: "lookupCartItem", sku: "207893.11" }, cart);
  assert.equal(item.ean, "3182550725514");
  const basket = await restarted.send({ type: "lookupBasket", target: "de", items: [
    { ean: item.ean, pack: item.pack, quantity: 2 }
  ] }, cart);
  assert.equal(basket.value, 116);
  assert.equal(restarted.calls.length, 0);
  assert.ok(calls > 0);
});

test("expires cached prices after ten minutes without extending their lifetime", async () => {
  const clock = { now: 1_000_000 };
  const service = worker({ clock });
  await service.send(message("de"));
  clock.now += 599_999;
  await service.send(message("de"));
  assert.equal(service.calls.length, 2);
  clock.now++;
  await service.send(message("de"));
  assert.equal(service.calls.length, 4);
});

test("refresh bypasses both caches, replaces prices, and removes prices no longer available", async () => {
  const options = {};
  const service = worker(options);
  const request = message("de");
  assert.equal((await service.send(request)).value, 58);
  options.variants = [{ ...english[1], offers: [offer(63)] }];
  assert.equal((await service.send({ ...request, refresh: true })).value, 63);
  assert.deepEqual(service.cacheModes, ["default", "default", "reload", "reload"]);
  assert.equal((await service.send(request)).value, 63);
  assert.equal(service.calls.length, 4);

  options.suggestions = { products: [] };
  assert.equal((await service.send({ ...request, refresh: true })).status, "not_found");
  assert.equal((await service.send(request)).status, "not_found");
  assert.equal(service.calls.length, 6);
});

test("a refresh does not wait for an older lookup or let it overwrite the refreshed cache", async () => {
  let release;
  const options = { waitForFetch: (url) => {
    if (!release && !String(url).includes("/suggestions?")) return new Promise((resolve) => { release = resolve; });
  } };
  const service = worker(options);
  const request = message("de");
  const pending = service.send(request);
  await new Promise(setImmediate);
  options.variants = [{ ...english[1], offers: [offer(63)] }];
  assert.equal((await service.send({ ...request, refresh: true })).value, 63);
  options.variants = english;
  release();
  assert.equal((await pending).value, 58);
  assert.equal((await service.send(request)).value, 63);
  assert.equal(service.calls.length, 4);
});

test("refresh updates basket item mappings, basket prices, and exchange rates", async () => {
  const options = {};
  const service = worker(options);
  const sender = "https://www.zooplus.com/checkout/cart";
  const item = { type: "lookupCartItem", sku: "207893.11" };
  const basket = { type: "lookupBasket", target: "de", items: [
    { ean: english[1].ean, pack: 1, quantity: 2 }
  ] };
  const rates = { type: "getRates" };
  assert.equal((await service.send(item, sender)).ean, english[1].ean);
  assert.equal((await service.send(basket, sender)).value, 116);
  assert.equal((await service.send(rates, sender)).rates.CZK, 25);

  options.pages = { "/shop/p/207893": [{ ...english[1], ean: english[0].ean }] };
  options.variants = [{ ...english[1], offers: [offer(63)] }];
  options.xml = "<Cube time='2026-12-10'><Cube currency='CZK' rate='24.0'/></Cube>";
  assert.equal((await service.send({ ...item, refresh: true }, sender)).ean, english[0].ean);
  assert.equal((await service.send({ ...basket, refresh: true }, sender)).value, 126);
  assert.equal((await service.send({ ...rates, refresh: true }, sender)).rates.CZK, 24);
  assert.deepEqual(service.cacheModes.slice(4), ["reload", "reload", "reload", "reload"]);
  assert.equal((await service.send(item, sender)).ean, english[0].ean);
  assert.equal((await service.send(basket, sender)).value, 126);
  assert.equal((await service.send(rates, sender)).rates.CZK, 24);
  assert.equal(service.calls.length, 8);
});

test("reuses basket item prices on a later product comparison", async () => {
  const service = worker();
  const basket = await service.send({ type: "lookupBasket", target: "de", items: [
    { ean: "3182550725514", pack: 1, quantity: 2 }
  ] }, "https://www.zooplus.com/checkout/cart");
  assert.equal(basket.status, "available");
  assert.equal((await service.send(message("de"))).status, "available");
  assert.equal(service.calls.length, 2);
});

test("prunes expired cache entries without touching other session data", async () => {
  const cache = {
    "zooroam-cache:price:old": { expiresAt: 1, value: {} },
    "other-data": { expiresAt: 1 }
  };
  const service = worker({ cache, clock: { now: 1_000_000 } });
  await service.send(message("de"));
  assert.equal(cache["zooroam-cache:price:old"], undefined);
  assert.deepEqual(cache["other-data"], { expiresAt: 1 });
});

test("clears cached values only when the last supported shop tab closes", async () => {
  const tabs = { count: 2 };
  const service = worker({ tabs });
  await service.send(message("de"));
  tabs.count = 1;
  service.closeTab();
  await new Promise(setImmediate);
  await service.send(message("de"));
  assert.equal(service.calls.length, 2);
  tabs.count = 0;
  service.closeTab();
  await new Promise(setImmediate);
  assert.equal(Object.keys(service.cache).length, 0);
  tabs.count = 1;
  await service.send(message("de"));
  assert.equal(service.calls.length, 4);
});

test("coalesces concurrent lookups and never caches failures", async () => {
  const service = worker();
  const [first, second] = await Promise.all([service.send(message("de")), service.send(message("de"))]);
  assert.equal(first.status, "available");
  assert.equal(second.status, "available");
  assert.equal(service.calls.length, 2);
  const absent = worker({ suggestions: { products: [] } });
  await absent.send(message("de"));
  await absent.send(message("de"));
  assert.equal(absent.calls.length, 2);
});

test("does not restore an in-flight result after the last shop tab closes", async () => {
  const tabs = { count: 1 };
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const service = worker({ tabs, waitForFetch: () => wait });
  const pending = service.send(message("de"));
  await new Promise(setImmediate);
  tabs.count = 0;
  service.closeTab();
  await new Promise(setImmediate);
  release();
  await pending;
  assert.equal(Object.keys(service.cache).length, 0);
  tabs.count = 1;
  await service.send(message("de"));
  assert.equal(service.calls.length, 4);
});

function contentHarness(sendMessage, initialSettings = {}, options = {}) {
  const elements = [];
  let tick;
  let onChanged;
  const createElement = (tag) => {
    const element = {
      tag, style: {}, isConnected: false, children: [], textContent: "", attributes: {},
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      remove() { this.isConnected = false; },
      attachShadow() { return createElement("shadow"); },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; delete this[name]; },
      addEventListener(_name, fn) { this.click = fn; }
    };
    elements.push(element);
    return element;
  };
  const productData = { textContent: JSON.stringify({ product: { product_id: 207893 }, defaultVariant: { sku: "207893.11" } }) };
  const document = {
    createElement, getElementById: (id) => id === "productDataLayer" ? productData :
      id === "checkout-frontend" && options.cart ? {} : null,
    scripts: scriptsFor(english).map((textContent) => ({ textContent })),
    body: { append(element) { element.isConnected = true; } }
  };
  const location = {
    href: options.cart ? "https://www.zooplus.com/checkout/cart" : "https://www.zooplus.com/shop/example/207893",
    reload: () => { location.reloaded = true; }
  };
  const context = {
    document, location, URL, Intl, ZooRoamParser: parser, ZooRoamShops: shops, ZooRoamShipping: shipping,
    console: { error() {} }, setInterval(fn) { tick = fn; },
    MutationObserver: class { observe() {} },
    setTimeout, clearTimeout,
    fetch: async () => {
      await options.waitForCart;
      return { ok: true, json: async () => ({ cart: { articles: options.articles } }) };
    },
    chrome: {
      runtime: { sendMessage },
      storage: {
        local: { get: async () => initialSettings },
        onChanged: { addListener(fn) { onChanged = fn; } }
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(nodePath.join(root, "src/content/content.js"), "utf8"), context);
  return {
    elements, location, tick: () => tick(),
    changeDisabled: (domains) => onChanged({ disabledDomains: { newValue: domains } }, "local"),
    changeCountry: (country) => onChanged({ shippingCountry: { newValue: country } }, "local"),
    changeDeliveryOnly: (enabled) => onChanged({ deliveryOnly: { newValue: enabled } }, "local")
  };
}

test("automatically loads, ranks converted prices, and updates when the variant changes", async () => {
  const sent = [];
  const send = async (request) => {
    sent.push(request);
    if (request.type === "getRates") return { status: "ok", date: "2026-12-09", rates: { EUR: 1, CZK: 25 } };
    if (request.target === "cz") return { status: "available", value: 1000, label: "1 000 Kč", currency: "CZK", url: "https://www.zoohit.cz/shop/p/1" };
    if (request.target === "de") return { status: "available", value: 50, label: "50 €", currency: "EUR", url: "https://www.zooplus.de/shop/p/1" };
    return { status: "not_found" };
  };
  const ui = contentHarness(send);
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  assert.equal(sent.filter((request) => request.type === "lookupVariant").length, shops.shops.length);
  const rows = ui.elements.find((element) => element.className === "rows");
  assert.equal(rows.children[0].children[1].textContent, "Czech Republic");
  assert.match(rows.children[0].children[2].textContent, /40\.00/);
  assert.equal(rows.children[0].children[2].children[0].textContent, "1 000 Kč (CZK)");
  assert.match(rows.children[0].className, /best/);
  ui.location.href += "?activeVariant=207893.12";
  ui.tick();
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  const lookups = sent.filter((request) => request.type === "lookupVariant");
  assert.equal(lookups.length, shops.shops.length * 2);
  assert.ok(lookups.slice(shops.shops.length).every((request) => request.pack === 2));
  ui.tick();
  assert.equal(sent.length, shops.shops.length * 2 + 2);
});

test("the product Refresh button requests fresh prices and rates without a variant change", async () => {
  const sent = [];
  const ui = contentHarness(async (request) => {
    sent.push(request);
    return request.type === "getRates" ?
      { status: "ok", date: "2026-12-09", rates: { EUR: 1 } } : { status: "not_found" };
  }, { disabledDomains: shops.shops.filter((shop) => shop.key !== "de").map((shop) => shop.domain) });
  await new Promise(setImmediate);
  assert.ok(sent.every((request) => !request.refresh));
  sent.length = 0;
  ui.elements.find((element) => element.textContent === "Refresh").click();
  await new Promise(setImmediate);
  assert.deepEqual(sent.map((request) => request.type), ["getRates", "lookupVariant"]);
  assert.ok(sent.every((request) => request.refresh === true));
});

test("ignores stale lookups and limits concurrent requests during variant changes", async () => {
  const pending = [];
  const send = (request) => request.type === "getRates" ?
    Promise.resolve({ status: "ok", date: "2026-12-09", rates: { EUR: 1 } }) :
    new Promise((resolve) => pending.push({ request, resolve }));
  const ui = contentHarness(send);
  await new Promise(setImmediate);
  assert.equal(pending.length, 4);
  ui.location.href += "?activeVariant=207893.12";
  ui.tick();
  assert.equal(pending.length, 4);
  pending[0].resolve({ status: "not_found" });
  await new Promise(setImmediate);
  assert.equal(pending.length, 5);
  assert.equal(pending[4].request.pack, 2);
  const rows = ui.elements.find((element) => element.className === "rows");
  assert.equal(rows.children[0].children[2].textContent, "Looking up...");
});

test("starts collapsed and shows the cheapest price so far with an independent product link", async () => {
  const pending = [];
  const ui = contentHarness((request) => request.type === "getRates" ?
    Promise.resolve({ status: "ok", date: "2026-12-09", rates: { EUR: 1 } }) :
    new Promise((resolve) => pending.push({ request, resolve })));
  const comparison = ui.elements.find((element) => element.className === "comparison");
  const toggle = ui.elements.find((element) => element.className === "toggle");
  const best = ui.elements.find((element) => element.className === "best-link");
  assert.equal(comparison.hidden, true);
  assert.equal(toggle.attributes["aria-expanded"], "false");
  assert.equal(best.hidden, true);
  toggle.click();
  assert.equal(comparison.hidden, false);
  assert.equal(toggle.attributes["aria-expanded"], "true");
  assert.match(toggle.textContent, /Collapse/);
  toggle.click();
  assert.equal(comparison.hidden, true);
  assert.match(toggle.textContent, /Expand/);
  await new Promise(setImmediate);
  pending[0].resolve({ status: "available", value: 50, label: "50 €", currency: "EUR", url: "https://www.zooplus.com/shop/p/1" });
  await new Promise(setImmediate);
  assert.equal(best.hidden, false);
  assert.equal(best.href, "https://www.zooplus.com/shop/p/1");
  assert.equal(best.children[0].textContent, "International ·");
  assert.match(best.children[1].textContent, /50\.00/);
  pending[1].resolve({ status: "available", value: 40, label: "40 €", currency: "EUR", url: "https://www.zooplus.at/shop/p/2" });
  await new Promise(setImmediate);
  assert.equal(best.href, "https://www.zooplus.at/shop/p/2");
  assert.equal(best.children[0].textContent, "Austria ·");
  assert.match(best.children[1].textContent, /40\.00/);
  assert.equal(comparison.hidden, true);
  ui.location.href += "?activeVariant=207893.12";
  ui.tick();
  assert.equal(best.hidden, true);
  assert.equal(best.href, undefined);
});

test("shows original prices without ranking if exchange rates fail", async () => {
  const ui = contentHarness(async (request) => {
    if (request.type === "getRates") return { status: "error" };
    if (request.target === "cz") {
      return { status: "available", value: 1000, label: "1 000 Kč", currency: "CZK", url: "https://www.zoohit.cz/shop/p/1" };
    }
    return { status: "not_found" };
  });
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  const rows = ui.elements.find((element) => element.className === "rows");
  const cz = rows.children.find((row) => row.children[1].textContent === "Czech Republic");
  assert.equal(cz.children[2].textContent, "1 000 Kč (CZK)");
  assert.ok(!cz.className.includes("best"));
  const foot = ui.elements.find((element) => element.className === "foot");
  assert.match(foot.textContent, /not ranked/);
  assert.equal(ui.elements.find((element) => element.className === "best-link").hidden, true);
  assert.equal(ui.elements.find((element) => element.className === "pill-message").textContent, "Rates unavailable");
});

test("disabled countries are excluded, including both Swiss languages, and changes apply immediately", async () => {
  const sent = [];
  const ui = contentHarness(async (request) => {
    sent.push(request);
    return request.type === "getRates" ?
      { status: "ok", date: "2026-12-09", rates: { EUR: 1 } } : { status: "not_found" };
  }, { disabledDomains: ["zooplus.de", "zooplus.ch"] });
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  let lookups = sent.filter((request) => request.type === "lookupVariant");
  assert.equal(lookups.length, shops.shops.length - 3);
  assert.ok(lookups.every((request) => !["de", "ch-de", "ch-fr"].includes(request.target)));
  const rows = ui.elements.find((element) => element.className === "rows");
  assert.equal(rows.children.length, shops.shops.length - 3);
  sent.length = 0;
  ui.changeDisabled(shops.shops.map((shop) => shop.domain));
  await new Promise(setImmediate);
  assert.equal(rows.children.length, 0);
  assert.equal(sent.length, 0);
  assert.equal(ui.elements.find((element) => element.className === "status").textContent, "No shops enabled.");
  assert.equal(ui.elements.find((element) => element.className === "pill-message").textContent, "No shops enabled");
  ui.changeDisabled(["zooplus.ch"]);
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  lookups = sent.filter((request) => request.type === "lookupVariant");
  assert.equal(lookups.length, shops.shops.length - 2);
  assert.ok(lookups.some((request) => request.target === "de"));
});

test("product lookups follow the opt-in delivery filter and update with the destination", async () => {
  const sent = [];
  const ui = contentHarness(async (request) => {
    sent.push(request);
    return request.type === "getRates" ?
      { status: "ok", date: "2026-12-09", rates: { EUR: 1 } } : { status: "not_found" };
  }, { shippingCountry: "be", disabledDomains: ["zooplus.de"] });
  const targets = () => sent.filter((request) => request.type === "lookupVariant").map((request) => request.target).sort();

  await new Promise(setImmediate);
  assert.equal(targets().length, shops.shops.length - 1);

  sent.length = 0;
  ui.changeDeliveryOnly(true);
  await new Promise(setImmediate);
  assert.deepEqual(targets(), ["be", "com", "de", "fr", "nl"]);

  sent.length = 0;
  ui.changeCountry("ch");
  await new Promise(setImmediate);
  assert.deepEqual(targets(), ["ch-de", "ch-fr", "com", "de", "it"]);

  sent.length = 0;
  ui.changeDeliveryOnly(false);
  await new Promise(setImmediate);
  assert.equal(targets().length, shops.shops.length - 1);
});

test("delivery-only comparisons require a destination even when manual shops are selected", async () => {
  for (const cart of [false, true]) {
    const sent = [];
    const ui = contentHarness(async (request) => { sent.push(request); }, {
      deliveryOnly: true,
      disabledDomains: shops.shops.filter((shop) => shop.key !== "at").map((shop) => shop.domain)
    }, { cart, articles: [{ shopId: "207893.11", quantity: 1, type: "Standard" }] });
    const pill = ui.elements.find((element) => element.className === "pill-message");
    await new Promise(setImmediate);
    assert.equal(pill.textContent, "Shipping country needed");
    assert.deepEqual(sent, []);
  }
});

test("settings changes discard pending work for disabled shops", async () => {
  const pending = [];
  const ui = contentHarness((request) => request.type === "getRates" ?
    Promise.resolve({ status: "ok", date: "2026-12-09", rates: { EUR: 1 } }) :
    new Promise((resolve) => pending.push({ request, resolve })));
  await new Promise(setImmediate);
  assert.equal(pending.length, 4);
  ui.changeDisabled(shops.shops.map((shop) => shop.domain));
  pending[0].resolve({ status: "not_found" });
  await new Promise(setImmediate);
  assert.equal(pending.length, 4);
  assert.equal(ui.elements.find((element) => element.className === "rows").children.length, 0);
  assert.equal(ui.elements.find((element) => element.className === "status").textContent, "No shops enabled.");
});

test("opens settings from a shop page and reports failures", async () => {
  assert.equal((await worker().send({ type: "openSettings" })).status, "ok");
  assert.equal((await worker({ optionsError: true }).send({ type: "openSettings" })).status, "error");
  assert.equal((await worker().send({ type: "openSettings" }, "https://evil.example/shop/x")).status, "error");
});

test("compares enabled shops on cart pages and updates basket quantities", async () => {
  const sent = [];
  const articles = [{ shopId: "207893.11", quantity: 2, type: "Standard" }];
  const options = { cart: true, articles };
  const ui = contentHarness(async (request) => {
    sent.push(request);
    if (request.type === "getRates") return { status: "ok", date: "2026-12-09", rates: { EUR: 1 } };
    if (request.type === "lookupCartItem") return { status: "ok", ean: "3182550725514", pack: 1 };
    if (request.type === "lookupBasket" && request.target === "de") {
      return { status: "available", value: 58 * request.items[0].quantity, currency: "EUR", label: "116 €",
        url: "https://www.zooplus.de/shop/p/197316", links: ["https://www.zooplus.de/shop/p/197316"] };
    }
    if (request.type === "lookupBasket" && request.target === "fr") {
      return { status: "partial", value: 10, currency: "EUR", label: "10,00 €", url: "https://www.zooplus.fr/shop/p/1",
        links: ["https://www.zooplus.fr/shop/p/1"], items: [0], count: request.items.length };
    }
    return { status: "not_found" };
  }, { disabledDomains: ["zooplus.ch"] }, options);
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  let lookups = sent.filter((request) => request.type === "lookupBasket");
  assert.equal(lookups.length, shops.shops.length - 2);
  assert.ok(lookups.every((request) => request.items[0].quantity === 2));
  assert.ok(lookups.every((request) => !["ch-de", "ch-fr"].includes(request.target)));
  assert.equal(ui.elements.find((element) => element.className === "pill-country").textContent, "Germany ·");
  assert.match(ui.elements.find((element) => element.className === "pill-price").textContent, /116\.00/);
  assert.match(ui.elements.find((element) => element.className === "foot").textContent, /delivery is unknown/);
  const rows = ui.elements.find((element) => element.className === "rows");
  assert.match(rows.children[0].className, /best/);
  const france = rows.children.find((row) => row.children[1].textContent === "France");
  assert.equal(france.children[2].textContent, "10,00 € · 1/1 items");
  articles[0].quantity = 3;
  ui.tick();
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  lookups = sent.filter((request) => request.type === "lookupBasket");
  assert.equal(lookups.length, (shops.shops.length - 2) * 2);
  assert.ok(lookups.slice(shops.shops.length - 2).every((request) => request.items[0].quantity === 3));
  assert.ok(sent.every((request) => !request.refresh));
  sent.length = 0;
  let finishCartRead;
  options.waitForCart = new Promise((resolve) => { finishCartRead = resolve; });
  ui.elements.find((element) => element.textContent === "Refresh").click();
  ui.tick();
  finishCartRead();
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  assert.deepEqual([...new Set(sent.map((request) => request.type))], ["lookupCartItem", "getRates", "lookupBasket"]);
  assert.equal(sent.filter((request) => request.type === "lookupBasket").length, shops.shops.length - 2);
  assert.ok(sent.every((request) => request.refresh === true));
});

test("empty or unsupported cart items do not produce a misleading comparison", async () => {
  for (const [articles, expected] of [
    [[], "Basket is empty"],
    [[{ shopId: "207893.11", quantity: 1, type: "Bonus", bonusArticle: true }], "Basket unavailable"]
  ]) {
    const sent = [];
    const ui = contentHarness(async (request) => { sent.push(request); return { status: "ok" }; },
      {}, { cart: true, articles });
    for (let i = 0; i < 3; i++) await new Promise(setImmediate);
    assert.equal(ui.elements.find((element) => element.className === "pill-message").textContent, expected);
    assert.equal(sent.length, 0);
  }
});

test("invalidated basket connections stop requests and offer a browser page reload", async () => {
  for (const stage of ["lookupCartItem", "planBasket"]) {
    for (const synchronous of [true, false]) {
      const sent = [];
      const ui = contentHarness((request) => {
        sent.push(request);
        if (request.type === stage) {
          const error = new Error("Extension context invalidated.");
          if (synchronous) throw error;
          return Promise.reject(error);
        }
        return Promise.resolve({ status: "ok", ean: "3182550725514", pack: 1 });
      }, { shippingCountry: "be" }, {
        cart: true, articles: [{ shopId: "207893.11", quantity: 1, type: "Standard" }]
      });
      for (let i = 0; i < 3; i++) await new Promise(setImmediate);
      assert.equal(ui.elements.find((element) => element.className === "pill-message").textContent, "Reload this page");
      assert.match(ui.elements.find((element) => element.className === "foot").textContent, /Reload this browser page/);
      const count = sent.length;
      ui.tick();
      ui.changeCountry("nl");
      await new Promise(setImmediate);
      assert.equal(sent.length, count);
      ui.elements.find((element) => element.textContent === "Reload page").click();
      assert.equal(ui.location.reloaded, true);
    }
  }
});

test("ignores an old basket resolution after quantities change", async () => {
  const pending = [];
  const requests = [];
  const articles = [{ shopId: "207893.11", quantity: 1, type: "Standard" }];
  const ui = contentHarness((request) => {
    requests.push(request);
    if (request.type === "lookupCartItem") return new Promise((resolve) => pending.push(resolve));
    if (request.type === "getRates") return Promise.resolve({ status: "ok", date: "2026-12-09", rates: { EUR: 1 } });
    return Promise.resolve({ status: "not_found" });
  }, {}, { cart: true, articles });
  await new Promise(setImmediate);
  assert.equal(pending.length, 1);
  articles[0].quantity = 3;
  ui.tick();
  await new Promise(setImmediate);
  assert.equal(pending.length, 2);
  pending[1]({ status: "ok", ean: "3182550725514", pack: 1 });
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  pending[0]({ status: "ok", ean: "3182550725514", pack: 1 });
  await new Promise(setImmediate);
  const comparisons = requests.filter((request) => request.type === "lookupBasket");
  assert.equal(comparisons.length, shops.shops.length);
  assert.ok(comparisons.every((request) => request.items[0].quantity === 3));
});

test("settings page saves selected countries and delivery filtering and groups Swiss languages", async () => {
  const nodes = {};
  const makeElement = () => ({
    children: [], append(...children) { this.children.push(...children); },
    addEventListener(name, fn) { this[name] = fn; }
  });
  for (const id of ["settings", "countries", "save", "status", "shipping-country", "delivery-only"]) nodes[id] = makeElement();
  let stored;
  const context = {
    ZooRoamShops: shops, ZooRoamShipping: shipping, console,
    document: { getElementById: (id) => nodes[id], createElement: makeElement },
    chrome: { storage: { local: {
      get: async () => ({ disabledDomains: ["zooplus.de"] }),
      set: async (value) => { stored = value; }
    } } }
  };
  vm.runInNewContext(fs.readFileSync(nodePath.join(root, "src/options/options.js"), "utf8"), context);
  await new Promise(setImmediate);
  const labels = nodes.countries.children;
  assert.equal(labels.length, new Set(shops.shops.map((shop) => shop.domain)).size);
  const germany = labels.find((label) => label.children[1].textContent.includes("zooplus.de"));
  const switzerland = labels.filter((label) => label.children[1].textContent.includes("zooplus.ch"));
  assert.equal(germany.children[0].checked, false);
  assert.equal(switzerland.length, 1);
  switzerland[0].children[0].checked = false;
  assert.equal(nodes["shipping-country"].value, "");
  assert.equal(nodes["delivery-only"].checked, false);
  nodes["delivery-only"].checked = true;
  nodes["delivery-only"].change();
  await nodes.settings.submit({ preventDefault() {} });
  assert.equal(stored, undefined);
  assert.match(nodes.status.textContent, /Select a shipping country/);

  nodes["shipping-country"].value = "nl";
  nodes["shipping-country"].change();
  assert.equal(nodes.countries.disabled, true);
  assert.deepEqual(labels.filter((label) => label.children[0].checked)
    .map((label) => label.children[1].textContent.match(/\(([^)]+)\)$/)[1]).sort(), ["zooplus.com", "zooplus.nl"]);
  await nodes.settings.submit({ preventDefault() {} });
  assert.deepEqual(Array.from(stored.disabledDomains), ["zooplus.de", "zooplus.ch"]);
  assert.equal(stored.shippingCountry, "nl");
  assert.equal(stored.deliveryOnly, true);
  assert.equal(nodes.status.textContent, "Settings saved.");
  assert.equal(nodes.countries.disabled, true);
  nodes["shipping-country"].value = "be";
  nodes["shipping-country"].change();
  assert.equal(germany.children[0].checked, true);
  nodes["delivery-only"].checked = false;
  nodes["delivery-only"].change();
  assert.equal(nodes.countries.disabled, false);
  assert.equal(germany.children[0].checked, false);
  assert.equal(switzerland[0].children[0].checked, false);
});

test("automatic basket plans ignore manual exclusions but query only verified routes", async () => {
  const service = worker({ settings: {
    shippingCountry: "nl", deliveryOnly: true,
    disabledDomains: shops.shops.map((shop) => shop.domain)
  } });
  const result = await service.send({
    type: "planBasket", items: [{ ean: english[1].ean, pack: 1, quantity: 1 }]
  }, "https://www.zooplus.com/checkout/cart");
  assert.equal(result.status, "available");
  assert.ok(service.calls.some((url) => new URL(url).hostname === "www.zooplus.nl"));
  assert.ok(service.calls.every((url) => ["www.ecb.europa.eu", "www.zooplus.nl", "www.zooplus.com"]
    .includes(new URL(url).hostname)));
});

test("shopping plans use partial shop matches, quantities and delivery, not per-item cheapest prices", async () => {
  const settings = { shippingCountry: "nl",
    disabledDomains: shops.shops.filter((shop) => !["com", "nl"].includes(shop.key)).map((shop) => shop.domain) };
  const variants = (first, second) => [
    { ...english[0], offers: [offer(first)] }, { ...english[1], offers: [offer(second)] }
  ];
  const service = worker({ settings, shopVariants: {
    "www.zooplus.com": variants(20, 60), "www.zooplus.nl": variants(22, 10)
  } });
  const request = { type: "planBasket", items: [
    { ean: english[0].ean, pack: 1, quantity: 1 }, { ean: english[1].ean, pack: 1, quantity: 2 }
  ] };
  const sender = "https://www.zooplus.com/checkout/cart";
  const together = await service.send(request, sender);
  // Saving EUR 2 on the first item loses against EUR 5.99 + EUR 2.99 delivery.
  assert.equal(together.status, "available");
  assert.equal(together.total, 42);
  assert.equal(together.orders.length, 1);
  assert.equal(together.orders[0].shop.key, "nl");
  assert.deepEqual(Array.from(together.orders[0].items), [0, 1]);
  const split = await worker({ settings, shopVariants: {
    "www.zooplus.com": [{ ...english[0], offers: [offer(20)] }],
    "www.zooplus.nl": [{ ...english[1], offers: [offer(20)] }]
  } }).send(request, sender);
  assert.equal(split.status, "available");
  assert.equal(split.orders.length, 2);
  assert.ok(Math.abs(split.total - 65.99) < 1e-9);
  assert.equal(split.orders.find((order) => order.shop.key === "nl").subtotal, 40);
  assert.equal(split.orders.find((order) => order.shop.key === "com").shipping, 5.99);
});

test("shopping plans exclude unknown routes and expose missing countries, rates, items and invalid requests", async () => {
  const request = { type: "planBasket", items: [{ ean: english[1].ean, pack: 1, quantity: 1 }] };
  const sender = "https://www.zooplus.com/checkout/cart";
  assert.equal((await worker().send(request, sender)).status, "country_required");
  assert.equal((await worker().send(request)).status, "error");
  assert.equal((await worker().send({ ...request, items: [{ ...request.items[0], quantity: 0 }] }, sender)).status, "error");
  assert.equal((await worker({ settings: { shippingCountry: "unknown" } }).send(request, sender)).status, "error");
  const settings = { shippingCountry: "nl",
    disabledDomains: shops.shops.filter((shop) => shop.key !== "de").map((shop) => shop.domain) };
  const noRoutes = worker({ settings });
  assert.equal((await noRoutes.send(request, sender)).status, "no_routes");
  assert.equal(noRoutes.calls.length, 0);
  settings.disabledDomains = shops.shops.filter((shop) => shop.key !== "nl").map((shop) => shop.domain);
  assert.equal((await worker({ settings, xml: "<Cube/>" }).send(request, sender)).status, "error");
  assert.equal((await worker({ settings, suggestions: { products: [] } }).send(request, sender)).status, "not_found");
  const failed = await worker({ settings, variants: [{ ...english[1], offers: [{ available: true }] }] }).send(request, sender);
  assert.equal(failed.status, "not_found");
  assert.equal(failed.failed, 1);
});

test("basket plans refresh cached prices and ignore disabled shops", async () => {
  const settings = { shippingCountry: "de",
    disabledDomains: shops.shops.filter((shop) => shop.key !== "de").map((shop) => shop.domain) };
  const variants = [{ ...english[1], offers: [offer(20)] }];
  const service = worker({ settings, variants });
  const sender = "https://www.zooplus.com/checkout/cart";
  const request = { type: "planBasket", items: [{ ean: english[1].ean, pack: 1, quantity: 1 }] };
  const first = await service.send(request, sender);
  assert.ok(Math.abs(first.total - 22.99) < 1e-9);
  assert.equal(first.orders.length, 1);
  assert.equal(first.orders[0].shop.key, "de");
  variants[0].offers[0] = offer(40);
  assert.ok(Math.abs((await service.send(request, sender)).total - 22.99) < 1e-9);
  assert.equal((await service.send({ ...request, refresh: true }, sender)).total, 40);
  assert.equal((await service.send(request, sender)).total, 40);
  assert.ok(service.calls.filter((url) => !url.includes("ecb")).every((url) => new URL(url).hostname === "www.zooplus.de"));
});

test("international Romanian plans combine EUR product prices with RON delivery", async () => {
  const settings = { shippingCountry: "ro",
    disabledDomains: shops.shops.filter((shop) => shop.key !== "com").map((shop) => shop.domain) };
  const service = worker({
    settings,
    xml: "<Cube time='2026-12-09'><Cube currency='RON' rate='5.0'/></Cube>",
    variants: [{ ...english[1], offers: [offer(20)] }]
  });
  const result = await service.send({
    type: "planBasket", items: [{ ean: english[1].ean, pack: 1, quantity: 1 }]
  }, "https://www.zooplus.com/checkout/cart");
  assert.equal(result.status, "available");
  assert.equal(result.orders[0].shop.key, "com");
  assert.equal(result.orders[0].currency, "EUR");
  assert.equal(result.orders[0].shippingCurrency, "RON");
  assert.equal(result.orders[0].shipping, 9.9);
  assert.equal(result.total, 21.98);
});

test("cart UI shows a grouped delivery plan and discards stale plans on country changes", async () => {
  const articles = [{ shopId: "207893.11", quantity: 2, type: "Standard" }];
  const pending = [];
  const ui = contentHarness((request) => {
    if (request.type === "lookupCartItem") return Promise.resolve({ status: "ok", ean: english[1].ean, pack: 1 });
    assert.equal(request.type, "planBasket");
    return new Promise((resolve) => pending.push(resolve));
  }, { shippingCountry: "nl" }, { cart: true, articles });
  await new Promise(setImmediate);
  const plan = (destination, key) => {
    const shop = shops.shops.find((shop) => shop.key === key);
    return { status: "available", destination, checkedOn: "2026-12-12", date: "2026-12-09",
      total: 26.99, excluded: 24, failed: 1, orders: [
        { shop, items: [0], links: [`https://www.${shop.domain}/shop/p/1`],
          subtotal: 24, shipping: 2.99, currency: "EUR", total: 26.99,
          source: `https://www.${shop.domain}/info/about/shippingcosts` }
      ] };
  };
  pending[0](plan("nl", "nl"));
  await new Promise(setImmediate);
  const rows = ui.elements.find((element) => element.className === "rows");
  assert.match(rows.children[0].children[0].children[0].textContent, /Items.*24[.,]00.*delivery.*2[.,]99/);
  assert.equal(rows.children[0].children[2].children[0].textContent, "Item 1 × 2");
  assert.match(ui.elements.find((element) => element.className === "pill-price").textContent, /26\.99/);
  assert.match(ui.elements.find((element) => element.className === "foot").textContent, /1 shop lookups failed/);
  ui.changeCountry("de");
  assert.equal(ui.elements.find((element) => element.className === "best-link").hidden, true);
  await new Promise(setImmediate);
  assert.equal(rows.children.length, 0);
  ui.changeCountry("fr");
  await new Promise(setImmediate);
  pending[1](plan("de", "de"));
  await new Promise(setImmediate);
  assert.equal(rows.children.length, 0);
  pending[2](plan("fr", "fr"));
  await new Promise(setImmediate);
  assert.equal(rows.children[0].children[0].textContent, "France");
});

test("cart UI formats product and delivery amounts in their respective currencies", async () => {
  const shop = shops.shops.find((item) => item.key === "com");
  const ui = contentHarness(async (request) => request.type === "lookupCartItem" ?
    { status: "ok", ean: english[1].ean, pack: 1 } : {
      status: "available", destination: "ro", checkedOn: "2026-12-12", date: "2026-12-09",
      total: 22.58, orders: [{
        shop, items: [0], links: ["https://www.zooplus.com/shop/p/1"],
        subtotal: 20, currency: "EUR", shipping: 12.9, shippingCurrency: "RON",
        total: 22.58, source: "https://www.zooplus.com/info/about/shippingcosts"
      }]
    }, { shippingCountry: "ro" }, {
      cart: true, articles: [{ shopId: "207893.11", quantity: 1, type: "Standard" }]
    });
  for (let i = 0; i < 10; i++) await new Promise(setImmediate);
  const rows = ui.elements.find((element) => element.className === "rows");
  const detail = rows.children[0].children[0].children[0].textContent;
  assert.match(detail, /€20\.00/);
  assert.match(detail, /RON/);
  assert.match(detail, /12\.90/);
});

test("cart UI does not display incomplete or failed shopping plans as a lowest total", async () => {
  for (const result of [{ status: "not_found" }, { status: "no_plan" }, { status: "too_complex" },
    { status: "error", message: "Exchange rates unavailable" }]) {
    const ui = contentHarness(async (request) => request.type === "lookupCartItem" ?
      { status: "ok", ean: english[1].ean, pack: 1 } : result,
    { shippingCountry: "nl" }, { cart: true, articles: [{ shopId: "207893.11", quantity: 1, type: "Standard" }] });
    await new Promise(setImmediate);
    assert.equal(ui.elements.find((element) => element.className === "best-link").hidden, true);
    assert.equal(ui.elements.find((element) => element.className === "rows").children.length, 0);
    assert.ok(ui.elements.find((element) => element.className === "foot").textContent);
  }
});
