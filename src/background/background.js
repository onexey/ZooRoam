importScripts("../lib/shops.js", "../lib/parser.js", "../lib/shipping.js", "../lib/basket.js");

const cachePrefix = "zooroam-cache:";
const cacheLifetime = 10 * 60 * 1000;
const shopPatterns = [...new Set(ZooRoamShops.shops.map((shop) => `https://www.${shop.domain}/*`))];
const inFlight = new Map();
let cacheEpoch = 0;
let cacheLock = Promise.resolve();
let lastPrune = 0;

function withCacheLock(action) {
  const task = cacheLock.then(action);
  cacheLock = task.catch((error) => console.error("ZooRoam cache failed:", error));
  return task;
}

async function cached(key, load, shouldCache, refresh = false) {
  key = cachePrefix + key;
  if (!refresh && inFlight.has(key)) return inFlight.get(key);
  const epoch = cacheEpoch;
  const task = (async () => {
    if (!refresh) {
      try {
        const entry = await withCacheLock(async () => {
          const values = await chrome.storage.session.get(key);
          const found = values[key];
          if (found && found.expiresAt > Date.now()) return found;
          if (found) await chrome.storage.session.remove(key);
        });
        if (entry && epoch === cacheEpoch) return entry.value;
      } catch (error) {
        console.error("ZooRoam cache read failed:", error);
      }
    }
    const result = await load();
    const cacheable = shouldCache(result);
    if (cacheable || refresh) {
      try {
        await withCacheLock(async () => {
          if (epoch === cacheEpoch && inFlight.get(key) === task) {
            if (!cacheable) {
              await chrome.storage.session.remove(key);
              return;
            }
            const now = Date.now();
            if (now - lastPrune >= 60_000) {
              const values = await chrome.storage.session.get(null);
              const expired = Object.keys(values).filter((name) =>
                name.startsWith(cachePrefix) && values[name]?.expiresAt <= now
              );
              if (expired.length) await chrome.storage.session.remove(expired);
              lastPrune = now;
            }
            await chrome.storage.session.set({ [key]: { expiresAt: Date.now() + cacheLifetime, value: result } });
          }
        });
      } catch (error) {
        console.error("ZooRoam cache write failed:", error);
      }
    }
    return result;
  })();
  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    if (inFlight.get(key) === task) inFlight.delete(key);
  }
}

chrome.tabs.onRemoved.addListener(() => {
  withCacheLock(async () => {
    const tabs = await chrome.tabs.query({ url: shopPatterns });
    if (tabs.length) return;
    cacheEpoch++;
    inFlight.clear();
    const values = await chrome.storage.session.get(null);
    const keys = Object.keys(values).filter((key) => key.startsWith(cachePrefix));
    if (keys.length) await chrome.storage.session.remove(keys);
  }).catch((error) => console.error("ZooRoam cache cleanup failed:", error));
});

async function fetchOk(url, refresh) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(15000), cache: refresh ? "reload" : "default"
  });
  if (!response.ok) throw new Error(`Shop request failed (${response.status})`);
  return response;
}

async function fetchVariant(shop, ean, pack, refresh) {
  const origin = `https://www.${shop.domain}`;
  const search = new URL(`/hopps-suggest/api/v1/sites/${shop.siteId}/${shop.locale}/suggestions`, origin);
  search.searchParams.set("q", ean);
  const suggestions = await (await fetchOk(search, refresh)).json();
  if (!Array.isArray(suggestions.products)) throw new Error("Invalid suggestion response");

  let best;
  let found = false;
  let currency;
  for (const { path, shopIdentifier } of suggestions.products) {
    if (typeof path !== "string" || !path.startsWith("/") || /[?#\\]/.test(path) ||
        !/^\d+$/.test(String(shopIdentifier))) {
      throw new Error("Invalid product in suggestion response");
    }
    const productUrl = new URL(path, origin);
    if (ZooRoamShops.shopForUrl(productUrl)?.key !== shop.key) {
      throw new Error("Invalid product path");
    }
    const response = await fetchOk(productUrl, refresh);
    const finalUrl = new URL(response.url);
    if (ZooRoamShops.shopForUrl(finalUrl)?.key !== shop.key) {
      throw new Error("Invalid product redirect");
    }
    const variants = ZooRoamParser.parseVariants(ZooRoamParser.scriptsFromHtml(await response.text()));
    const matches = ZooRoamParser.findVariants(variants, (variant) =>
      variant.ean === ean && ZooRoamParser.packCount(variant.description) === pack
    );
    for (const match of matches) {
      found = true;
      if (!Array.isArray(match.offers)) throw new Error("Missing offer data");
      const variantUrl = new URL(finalUrl.origin + finalUrl.pathname);
      variantUrl.searchParams.set("activeVariant", `${shopIdentifier}.${match.variantId}`);
      for (const offer of match.offers) {
        if (typeof offer.available !== "boolean") throw new Error("Missing offer availability");
        if (!offer.available) continue;
        // ABD is zooplus's click-to-apply discount, available to every shopper.
        const abd = Array.isArray(offer.price?.discounts) ?
          offer.price.discounts.find((discount) => discount?.type === "ABD") : undefined;
        const price = Number.isFinite(abd?.discountedPriceRaw) && abd.discountedPriceRaw >= 0 &&
          typeof abd.discountedPriceLabel === "string" && abd.discountedPriceLabel ?
          { value: abd.discountedPriceRaw, label: abd.discountedPriceLabel } : offer.price?.currentPrice;
        const offerCurrency = offer.price?.currency;
        if (!Number.isFinite(price?.value) || price.value < 0 ||
            typeof price.label !== "string" || !price.label ||
            typeof offerCurrency !== "string" || !/^[A-Z]{3}$/.test(offerCurrency)) {
          throw new Error("Missing offer price");
        }
        if (currency && currency !== offerCurrency) throw new Error("Mixed currencies in shop offers");
        currency = offerCurrency;
        if (!best || price.value < best.value) {
          best = { status: "available", value: price.value, label: price.label, currency, url: variantUrl.href };
        }
      }
    }
  }
  if (best) return best;
  return { status: found ? "out_of_stock" : "not_found" };
}

function lookupVariant(shop, ean, pack, refresh) {
  return cached(`price:${shop.key}:${ean}:${pack}`, () => fetchVariant(shop, ean, pack, refresh),
    (result) => result.status === "available", refresh);
}

function lookupCartItem(shop, sku, refresh) {
  return cached(`variant:${shop.key}:${sku}`, () => fetchCartItem(shop, sku, refresh),
    (result) => result.status === "ok", refresh);
}

async function fetchCartItem(shop, sku, refresh) {
  const match = sku.match(/^(\d+)\.(\d+)$/);
  if (!match || !Number.isSafeInteger(Number(match[2]))) throw new Error("Invalid cart item SKU");
  const url = new URL(`${shop.prefix || ""}/shop/p/${match[1]}`, `https://www.${shop.domain}`);
  const response = await fetchOk(url, refresh);
  if (ZooRoamShops.shopForUrl(new URL(response.url))?.key !== shop.key) throw new Error("Invalid product redirect");
  const variants = ZooRoamParser.parseVariants(ZooRoamParser.scriptsFromHtml(await response.text()));
  const variant = ZooRoamParser.findVariant(variants, (item) => item.variantId === Number(match[2]));
  if (!variant) throw new Error("Cart item variant could not be found");
  return { status: "ok", ean: variant.ean, pack: ZooRoamParser.packCount(variant.description) };
}

async function lookupBasket(shop, items, refresh) {
  let total = 0;
  let currency;
  const links = [];
  const prices = new Map();
  for (const item of items) {
    const key = `${item.ean}:${item.pack}`;
    const result = prices.get(key) ?? await lookupVariant(shop, item.ean, item.pack, refresh);
    if (result.status !== "available") return { status: result.status };
    prices.set(key, result);
    if (currency && currency !== result.currency) throw new Error("Mixed currencies in basket");
    currency = result.currency;
    total += result.value * item.quantity;
    if (!Number.isFinite(total) || total > Number.MAX_SAFE_INTEGER / 100) throw new Error("Invalid basket total");
    links.push(result.url);
  }
  const value = Math.round(total * 100) / 100;
  const label = new Intl.NumberFormat(shop.locale, { style: "currency", currency }).format(value);
  return { status: "available", value, currency, label, url: links[0], links };
}

async function planBasket(items, refresh) {
  const settings = await chrome.storage.local.get(["disabledDomains", "shippingCountry"]);
  const destination = ZooRoamShipping.country(settings.shippingCountry);
  if (!destination) return { status: "country_required" };
  const disabled = ZooRoamShops.disabledDomains(settings.disabledDomains);
  const enabled = ZooRoamShops.shops.filter((shop) => !disabled.has(shop.domain));
  const entries = enabled.flatMap((shop) => {
    const tariff = ZooRoamShipping.tariff(shop, destination);
    return tariff ? [{ shop, tariff }] : [];
  });
  if (!entries.length) return { status: "no_routes" };
  const rates = await getRates(refresh);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
    while (next < entries.length) {
      const entry = entries[next++];
      entry.prices = [];
      const prices = new Map();
      for (const item of items) {
        try {
          const key = `${item.ean}:${item.pack}`;
          const price = prices.get(key) ?? await lookupVariant(entry.shop, item.ean, item.pack, refresh);
          prices.set(key, price);
          entry.prices.push(price);
        } catch (error) {
          console.error("ZooRoam basket item lookup failed:", error);
          entry.prices.push({ status: "error" });
        }
      }
    }
  }));
  const result = await ZooRoamBasket.optimize(items, entries, rates.rates);
  return {
    ...result, destination, date: rates.date, checkedOn: ZooRoamShipping.checkedOn,
    excluded: enabled.length - entries.length,
    failed: entries.filter((entry) => entry.prices.some((price) => price.status === "error")).length
  };
}

let rateCache;
let ratesInFlight;
async function getRates(refresh) {
  if (!refresh) {
    if (ratesInFlight) return ratesInFlight;
    if (rateCache && Date.now() - rateCache.fetchedAt < 12 * 60 * 60 * 1000) return rateCache.result;
  }
  const task = fetchRates(refresh);
  ratesInFlight = task;
  try {
    const result = await task;
    if (ratesInFlight === task) rateCache = { fetchedAt: Date.now(), result };
    return result;
  } finally {
    if (ratesInFlight === task) ratesInFlight = undefined;
  }
}

async function fetchRates(refresh) {
  const xml = await (await fetchOk("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", refresh)).text();
  const date = xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/);
  const rates = { EUR: 1 };
  for (const match of xml.matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]\s*\/>/g)) {
    const rate = Number(match[2]);
    if (!Number.isFinite(rate) || rate <= 0) throw new Error("Invalid exchange rate");
    rates[match[1]] = rate;
  }
  if (!date || Object.keys(rates).length < 2) throw new Error("Invalid exchange rate response");
  return { status: "ok", date: date[1], rates };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!["lookupVariant", "lookupCartItem", "lookupBasket", "planBasket", "rememberVariant", "getRates", "openSettings"].includes(message?.type)) return;
  let senderUrl;
  try {
    senderUrl = new URL(sender.url);
  } catch {
    sendResponse({ status: "error", message: "Invalid request origin" });
    return;
  }
  const source = ZooRoamShops.shopForUrl(senderUrl) || ZooRoamShops.shopForCartUrl(senderUrl);
  if (!source) {
    sendResponse({ status: "error", message: "Invalid request origin" });
    return;
  }
  if (message.type === "openSettings") {
    chrome.runtime.openOptionsPage().then(() => sendResponse({ status: "ok" })).catch((error) => {
      console.error("ZooRoam settings failed:", error);
      sendResponse({ status: "error", message: "Could not open settings" });
    });
    return true;
  }
  const refresh = message.refresh === true;
  if (message.type === "getRates") {
    getRates(refresh).then(sendResponse).catch((error) => {
      console.error("ZooRoam exchange rates failed:", error);
      sendResponse({ status: "error", message: "Exchange rates unavailable" });
    });
    return true;
  }
  if (message.type === "rememberVariant") {
    const productId = senderUrl.pathname.replace(/\/+$/, "").split("/").pop();
    const selectedSku = senderUrl.searchParams.get("activeVariant");
    if (!ZooRoamShops.shopForUrl(senderUrl) || typeof message.sku !== "string" ||
        !/^\d{1,15}\.\d{1,8}$/.test(message.sku) ||
        message.sku.split(".")[0] !== productId || (selectedSku && selectedSku !== message.sku) ||
        typeof message.ean !== "string" || !/^\d{8,14}$/.test(message.ean) ||
        !Number.isSafeInteger(message.pack) || message.pack < 1) {
      sendResponse({ status: "error", message: "Invalid product variant" });
      return;
    }
    cached(`variant:${source.key}:${message.sku}`,
      async () => ({ status: "ok", ean: message.ean, pack: message.pack }), () => true)
      .then(() => sendResponse({ status: "ok" }))
      .catch((error) => {
        console.error("ZooRoam variant cache failed:", error);
        sendResponse({ status: "error", message: "Could not cache product variant" });
      });
    return true;
  }
  if (message.type === "lookupCartItem") {
    if (!ZooRoamShops.shopForCartUrl(senderUrl) || typeof message.sku !== "string" ||
        !/^\d{1,15}\.\d{1,8}$/.test(message.sku)) {
      sendResponse({ status: "error", message: "Invalid cart item request" });
      return;
    }
    lookupCartItem(source, message.sku, refresh).then(sendResponse).catch((error) => {
      console.error("ZooRoam cart item lookup failed:", error);
      sendResponse({ status: "error", message: "Could not read cart item" });
    });
    return true;
  }
  const target = ZooRoamShops.shops.find((shop) => shop.key === message.target);
  const validItem = (item) => typeof item?.ean === "string" && /^\d{8,14}$/.test(item.ean) &&
    Number.isSafeInteger(item.pack) && item.pack > 0;
  if (message.type === "planBasket") {
    if (!ZooRoamShops.shopForCartUrl(senderUrl) || !Array.isArray(message.items) || !message.items.length ||
        !message.items.every((item) => validItem(item) && Number.isSafeInteger(item.quantity) && item.quantity > 0)) {
      sendResponse({ status: "error", message: "Invalid basket request" });
      return;
    }
    planBasket(message.items, refresh).then(sendResponse).catch((error) => {
      console.error("ZooRoam basket plan failed:", error);
      sendResponse({ status: "error", message: "Could not calculate the shopping plan. Check prices and exchange rates, then try Refresh." });
    });
    return true;
  }
  const basket = message.type === "lookupBasket";
  if (!target || (basket ?
    !ZooRoamShops.shopForCartUrl(senderUrl) || !Array.isArray(message.items) || !message.items.length ||
      !message.items.every((item) => validItem(item) && Number.isSafeInteger(item.quantity) && item.quantity > 0) :
    !validItem(message))) {
    sendResponse({ status: "error", message: "Invalid variant request" });
    return;
  }
  (basket ? lookupBasket(target, message.items, refresh) : lookupVariant(target, message.ean, message.pack, refresh))
    .then(sendResponse)
    .catch((error) => {
      console.error("ZooRoam lookup failed:", error);
      sendResponse({ status: "error", message: "Could not look up this product. Please try again." });
    });
  return true;
});
