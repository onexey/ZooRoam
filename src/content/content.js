(() => {
  const host = document.createElement("div");
  host.id = "zooroam-extension";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;width:min(380px,calc(100vw - 32px))";
  const root = host.attachShadow({ mode: "closed" });
  const cartMode = Boolean(ZooRoamShops.shopForCartUrl(new URL(location.href)));
  const style = document.createElement("style");
  style.textContent = `
    :host { color: #17241d; font: 14px/1.35 system-ui, sans-serif; }
    * { box-sizing: border-box; }
    .panel { background: #fff; border: 1px solid #dfe8e1; border-radius: 16px; box-shadow: 0 8px 32px #102e1c33; overflow: hidden; }
    [hidden] { display: none !important; }
    .header { padding: 12px; display: flex; align-items: center; gap: 10px; }
    .brand { color: #227344; font-size: 16px; font-weight: 750; }
    .pill-content { flex: 1; min-width: 0; }
    .pill-caption, .pill-message { color: #65756a; font-size: 11px; }
    .best-link { display: flex; align-items: center; gap: 4px; color: #176637; font-weight: 700; text-decoration: none; }
    .best-link:hover { text-decoration: underline; }
    .pill-country { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pill-price { flex: none; white-space: nowrap; }
    .toggle { flex: none; white-space: nowrap; }
    .toolbar { padding: 0 16px 10px; display: flex; justify-content: space-between; gap: 8px; align-items: center; }
    .status { color: #65756a; font-size: 12px; }
    button { font: inherit; border: 1px solid #d6e5d9; border-radius: 8px; background: #f5faf6; color: #226b40; padding: 4px 8px; cursor: pointer; }
    .rows { max-height: min(52vh, 500px); overflow-y: auto; border-top: 1px solid #eef2ef; }
    .row { display: flex; align-items: center; gap: 10px; min-height: 49px; padding: 8px 16px; border-bottom: 1px solid #f0f3f1; }
    .row.basket { flex-wrap: wrap; }
    .cart-links { width: 100%; display: flex; flex-wrap: wrap; gap: 6px; }
    .row .cart-links a { width: auto; height: auto; padding: 3px 7px; border-radius: 6px; font-size: 11px; }
    .row.best { background: #eef9f1; }
    .code { width: 34px; padding: 4px 2px; border-radius: 6px; background: #edf2ee; color: #4a6251; font-size: 11px; font-weight: 750; text-align: center; }
    .name { flex: 1; min-width: 0; font-weight: 650; }
    .name small { display: block; color: #748278; font-size: 11px; font-weight: 400; }
    .price { text-align: right; white-space: nowrap; font-weight: 700; }
    .price small { display: block; color: #748278; font-size: 11px; font-weight: 400; }
    .muted { color: #748278; font-size: 12px; font-weight: 400; }
    .row a { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: #227344; color: white; text-decoration: none; font-size: 20px; }
    .row a:hover { background: #16522e; }
    .foot { color: #748278; font-size: 11px; padding: 10px 16px 12px; }
  `;
  const panel = document.createElement("div");
  panel.className = "panel";
  const header = document.createElement("div");
  header.className = "header";
  const brand = document.createElement("span");
  brand.className = "brand";
  brand.textContent = "ZooRoam";
  const pillContent = document.createElement("div");
  pillContent.className = "pill-content";
  pillContent.setAttribute("aria-live", "polite");
  const pillCaption = document.createElement("div");
  pillCaption.className = "pill-caption";
  pillCaption.textContent = cartMode ? "Lowest subtotal so far" : "Lowest so far";
  pillCaption.hidden = true;
  const pillMessage = document.createElement("span");
  pillMessage.className = "pill-message";
  pillMessage.textContent = "Loading settings...";
  const bestLink = document.createElement("a");
  bestLink.className = "best-link";
  bestLink.target = "_blank";
  bestLink.rel = "noopener noreferrer";
  bestLink.hidden = true;
  const pillCountry = document.createElement("span");
  pillCountry.className = "pill-country";
  const pillPrice = document.createElement("span");
  pillPrice.className = "pill-price";
  bestLink.append(pillCountry, pillPrice);
  pillContent.append(pillCaption, pillMessage, bestLink);
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "toggle";
  toggle.textContent = "Expand ▾";
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "zooroam-comparison");
  header.append(brand, pillContent, toggle);
  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  const status = document.createElement("span");
  status.className = "status";
  status.setAttribute("role", "status");
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "Refresh";
  const settings = document.createElement("button");
  settings.type = "button";
  settings.textContent = "Settings";
  toolbar.append(status, refresh, settings);
  const rows = document.createElement("div");
  rows.className = "rows";
  const foot = document.createElement("div");
  foot.className = "foot";
  const comparison = document.createElement("div");
  comparison.id = "zooroam-comparison";
  comparison.className = "comparison";
  comparison.hidden = true;
  comparison.append(toolbar, rows, foot);
  panel.append(header, comparison);
  root.append(style, panel);

  toggle.addEventListener("click", () => {
    comparison.hidden = !comparison.hidden;
    toggle.textContent = comparison.hidden ? "Expand ▾" : "Collapse ▴";
    toggle.setAttribute("aria-expanded", String(!comparison.hidden));
  });

  let generation = 0;
  let snapshot;
  let failedScripts;
  let queue = [];
  let running = 0;
  let results = [];
  let rates;
  let ratesFailed = false;
  let sourceKey;
  let disabled;
  let shippingCountry = "";
  let deliveryOnly = false;
  let settingsVersion = 0;
  let cartReadId = 0;
  let refreshReadId;
  let contextInvalidated = false;

  function invalidateContext(error) {
    if (!/Extension context invalidated/i.test(error?.message)) return false;
    if (!contextInvalidated) {
      contextInvalidated = true;
      generation++;
      cartReadId++;
      settingsVersion++;
      queue = [];
      console.error("ZooRoam extension connection lost:", error);
      status.textContent = "Extension connection lost. Reload this page.";
      showPillMessage("Reload this page");
      rows.replaceChildren();
      foot.textContent = "The extension was reloaded or updated. Reload this browser page to reconnect.";
      refresh.textContent = "Reload page";
      settings.disabled = true;
    }
    return true;
  }

  async function sendMessage(request) {
    try {
      return await chrome.runtime.sendMessage(request);
    } catch (error) {
      invalidateContext(error);
      throw error;
    }
  }
  const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

  function showPillMessage(message) {
    pillCaption.hidden = true;
    bestLink.hidden = true;
    bestLink.removeAttribute("href");
    pillMessage.hidden = false;
    pillMessage.textContent = message;
  }

  function render() {
    const finished = results.filter((item) => item.result).length;
    status.textContent = `Compared ${finished} of ${results.length} shops`;
    const missingRate = results.some(({ result }) =>
      result?.status === "available" && rates && !rates.rates[result.currency]
    );
    const canRank = rates && !missingRate;
    foot.textContent = ratesFailed ? "Exchange rates unavailable; prices are not ranked." :
      missingRate ? "A currency rate is unavailable; prices are not ranked." :
      rates ? `EUR estimates: ECB ${rates.date}.` : "Loading exchange rates...";
    foot.textContent += cartMode ?
      " Set your shipping country in Settings for a plan including delivery. Item subtotal only; delivery is unknown, discounts excluded. Check stock and quantity at checkout. Basket is not transferred." :
      " Item prices only; shipping and conditional discounts excluded.";
    foot.textContent += " Prices cached up to 10 minutes.";
    const sorted = [...results];
    if (canRank) {
      sorted.sort((a, b) => {
        const price = (item) => item.result?.status === "available" ?
          item.result.value / rates.rates[item.result.currency] : Infinity;
        return price(a) - price(b);
      });
    }
    const best = canRank && sorted.find((item) => item.result?.status === "available");
    if (best) {
      const { shop, result } = best;
      const value = `${result.currency === "EUR" ? "" : "≈ "}${euro.format(result.value / rates.rates[result.currency])}`;
      pillCountry.textContent = `${shop.name} ·`;
      pillPrice.textContent = value;
      bestLink.href = result.url;
      bestLink.setAttribute("aria-label", cartMode ?
        `Open the first matching item in ${shop.name}; basket is not transferred. Lowest subtotal so far ${value}` :
        `Open ${shop.name} product, lowest so far ${value}`);
      bestLink.title = cartMode ? "Open the first matching item; basket is not transferred" : `Open ${shop.name} product`;
      pillMessage.hidden = true;
      pillCaption.hidden = false;
      bestLink.hidden = false;
    } else {
      showPillMessage(ratesFailed ? "Rates unavailable" :
        missingRate ? "Currency rate unavailable" :
        finished < results.length || !rates ? "Comparing prices..." : "No price available");
    }
    rows.replaceChildren();
    let bestShown = false;
    for (const { shop, result } of sorted) {
      const row = document.createElement("div");
      row.className = cartMode ? "row basket" : "row";
      const code = document.createElement("span");
      code.className = "code";
      code.textContent = shop.key === "com" ? "INT" : shop.key.slice(0, 2).toUpperCase();
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = shop.name;
      const sub = document.createElement("small");
      sub.textContent = shop.key === sourceKey ? `${shop.domain} · current` : shop.domain;
      name.append(sub);
      const price = document.createElement("span");
      price.className = "price";
      if (result?.status === "available") {
        if (canRank) {
          price.textContent = `${result.currency === "EUR" ? "" : "≈ "}${euro.format(result.value / rates.rates[result.currency])}`;
          if (finished === results.length && !bestShown) {
            row.className += " best";
            bestShown = true;
            sub.textContent += " · lowest found";
          }
          if (result.currency !== "EUR") {
            const original = document.createElement("small");
            original.textContent = `${result.label} (${result.currency})`;
            price.append(original);
          }
        } else {
          price.textContent = `${result.label} (${result.currency})`;
        }
        row.append(code, name, price);
        const links = cartMode ? result.links : [result.url];
        const linksContainer = cartMode ? document.createElement("div") : row;
        if (cartMode) linksContainer.className = "cart-links";
        links.forEach((url, index) => {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.setAttribute("aria-label", cartMode ? `Open item ${index + 1} in ${shop.name}` : `Open ${shop.name} product`);
          link.textContent = cartMode ? `Item ${index + 1}` : "›";
          linksContainer.append(link);
        });
        if (cartMode) row.append(linksContainer);
      } else if (result?.status === "partial") {
        price.className += " muted";
        price.textContent = `${result.label} · ${result.items.length}/${result.count} items`;
        row.append(code, name, price);
        const linksContainer = document.createElement("div");
        linksContainer.className = "cart-links";
        result.links.forEach((url, position) => {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.setAttribute("aria-label", `Open item ${result.items[position] + 1} in ${shop.name}`);
          link.textContent = `Item ${result.items[position] + 1}`;
          linksContainer.append(link);
        });
        row.append(linksContainer);
      } else {
        price.className += " muted";
        price.textContent = !result ? "Looking up..." :
          result.status === "not_found" ? (cartMode ? "Missing item" : "No match") :
          result.status === "out_of_stock" ? "Out of stock" : "Lookup failed";
        row.append(code, name, price);
      }
      rows.append(row);
    }
  }

  function pump() {
    while (running < 4 && queue.length) {
      const job = queue.shift();
      running++;
      const request = cartMode ?
        { type: "lookupBasket", target: job.item.shop.key, items: job.items } :
        { type: "lookupVariant", target: job.item.shop.key, ean: job.ean, pack: job.pack };
      sendMessage({ ...request, refresh: job.refresh }).then((result) => {
        if (job.generation !== generation) return;
        if (result?.status === "available") {
          const links = cartMode ? result.links : [result.url];
          if (!Array.isArray(links) || !links.length || links.some((link) =>
            ZooRoamShops.shopForUrl(new URL(link))?.key !== job.item.shop.key
          ) || result.url !== links[0]) throw new Error("Invalid product link");
        }
        if (result?.status === "partial" && (!cartMode || !Array.isArray(result.links) || !result.links.length ||
            !Array.isArray(result.items) || result.items.length !== result.links.length ||
            result.count !== job.items.length || result.items.some((index) => !Number.isSafeInteger(index) || !job.items[index]) ||
            result.links.some((link) => ZooRoamShops.shopForUrl(new URL(link))?.key !== job.item.shop.key))) {
          throw new Error("Invalid partial basket");
        }
        job.item.result = result || { status: "error" };
        render();
      }).catch((error) => {
        if (job.generation !== generation) return;
        console.error("ZooRoam shop lookup failed:", error);
        job.item.result = { status: "error" };
        render();
      }).finally(() => {
        running--;
        pump();
      });
    }
  }

  function comparisonShops() {
    const enabled = ZooRoamShops.shops.filter((shop) => deliveryOnly || !disabled.has(shop.domain));
    if (!enabled.length) return noComparison("No shops enabled", "Choose countries in Settings.");
    if (!deliveryOnly) return enabled;
    if (!shippingCountry) {
      return noComparison("Shipping country needed", "Select your shipping country in Settings.");
    }
    const eligible = enabled.filter((shop) => ZooRoamShipping.tariff(shop, shippingCountry));
    return eligible.length ? eligible :
      noComparison("No delivery routes", "No enabled shops have verified delivery rates for this country.");
  }

  function noComparison(message, detail) {
    status.textContent = `${message}.`;
    showPillMessage(message);
    rows.replaceChildren();
    foot.textContent = detail;
    return [];
  }

  function compare(variant, refresh) {
    const current = ++generation;
    pillCaption.textContent = cartMode ? "Lowest subtotal so far" : "Lowest so far";
    queue = [];
    rates = undefined;
    ratesFailed = false;
    results = comparisonShops().map((shop) => ({ shop }));
    if (!results.length) return;
    render();
    sendMessage({ type: "getRates", refresh }).then((response) => {
      if (current !== generation) return;
      if (response?.status !== "ok") throw new Error("Exchange rates unavailable");
      rates = response;
      render();
    }).catch((error) => {
      if (current !== generation) return;
      console.error("ZooRoam exchange rates failed:", error);
      ratesFailed = true;
      render();
    });
    queue = results.map((item) => cartMode ?
      { item, items: variant, generation: current, refresh } :
      { item, ean: variant.ean, pack: ZooRoamParser.packCount(variant.description), generation: current, refresh }
    );
    pump();
  }

  async function compareBasket(items, refresh) {
    const current = ++generation;
    queue = [];
    rows.replaceChildren();
    status.textContent = "Calculating shopping plan...";
    showPillMessage("Calculating shopping plan...");
    foot.textContent = "Comparing item assignments and standard delivery costs.";
    try {
      const result = await sendMessage({ type: "planBasket", items, refresh });
      if (current !== generation) return;
      if (result?.status === "error") throw new Error(result.message || "Basket plan failed");
      const messages = {
        country_required: "Select your shipping country in Settings.",
        no_routes: "No enabled shops have verified delivery rates for this country.",
        not_found: "Some basket items are unavailable on verified delivery routes.",
        no_plan: "No complete plan meets the shops' minimum and maximum order values.",
        too_complex: "This basket is too complex to calculate an exact plan. Try a smaller basket."
      };
      if (result?.status !== "available") {
        if (!messages[result?.status]) throw new Error("Invalid basket plan");
        status.textContent = messages[result.status];
        showPillMessage("No shopping plan");
        foot.textContent = messages[result.status];
        if (result.failed) foot.textContent += ` ${result.failed} shop lookups failed; try Refresh.`;
        return;
      }
      if (!Array.isArray(result.orders) || !result.orders.length || !Number.isFinite(result.total)) {
        throw new Error("Invalid basket plan");
      }
      const covered = new Set();
      for (const order of result.orders) {
        if (!Array.isArray(order.items) || !order.items.length || !Array.isArray(order.links) ||
            order.links.length !== order.items.length || order.links.some((url) =>
              ZooRoamShops.shopForUrl(new URL(url))?.key !== order.shop.key
            ) || order.items.some((index) => !Number.isSafeInteger(index) || !items[index] || covered.has(index))) {
          throw new Error("Invalid shopping plan items");
        }
        order.items.forEach((index) => covered.add(index));
      }
      if (covered.size !== items.length) throw new Error("Incomplete shopping plan");
      const country = ZooRoamShipping.countries.find((item) => item.key === result.destination);
      status.textContent = `${result.orders.length} order${result.orders.length === 1 ? "" : "s"} to ${country.name}`;
      pillCaption.textContent = "Lowest total estimate";
      pillCaption.hidden = false;
      pillMessage.hidden = true;
      bestLink.hidden = false;
      bestLink.href = result.orders[0].links[0];
      bestLink.title = "Expand for all orders; basket is not transferred";
      bestLink.setAttribute("aria-label", `Open first item; expand for the shopping plan. Estimated total ${euro.format(result.total)}`);
      pillCountry.textContent = result.orders.length === 1 ? `${result.orders[0].shop.name} ·` : `${result.orders.length} shops ·`;
      pillPrice.textContent = `≈ ${euro.format(result.total)}`;
      foot.textContent = `Lowest estimate among verified routes. Delivery rates checked ${result.checkedOn}; ECB ${result.date}. Weight, postcode surcharges, customs and conditional discounts excluded. Confirm stock, quantities and final totals at checkout. Basket is not transferred. Prices cached up to 10 minutes.`;
      if (result.excluded) foot.textContent += ` ${result.excluded} shops excluded: no verified route tariff.`;
      if (result.failed) foot.textContent += ` ${result.failed} shop lookups failed; try Refresh.`;
      for (const order of result.orders) {
        const row = document.createElement("div");
        row.className = "row basket best";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = order.shop.name;
        const detail = document.createElement("small");
        const native = new Intl.NumberFormat(order.shop.locale, { style: "currency", currency: order.currency });
        const shipping = new Intl.NumberFormat(order.shop.locale, {
          style: "currency", currency: order.shippingCurrency ?? order.currency
        });
        detail.textContent = `Items ${native.format(order.subtotal)} + delivery ${shipping.format(order.shipping)}`;
        name.append(detail);
        const price = document.createElement("span");
        price.className = "price";
        price.textContent = `≈ ${euro.format(order.total)}`;
        const links = document.createElement("div");
        links.className = "cart-links";
        order.items.forEach((index, position) => {
          const link = document.createElement("a");
          link.href = order.links[position];
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = `Item ${index + 1} × ${items[index].quantity}`;
          link.setAttribute("aria-label", `Buy item ${index + 1}, quantity ${items[index].quantity}, in ${order.shop.name}`);
          links.append(link);
        });
        const source = document.createElement("a");
        source.href = order.source;
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        source.textContent = "Delivery rates";
        links.append(source);
        row.append(name, price, links);
        rows.append(row);
      }
    } catch (error) {
      if (current === generation) {
        cartError(error);
        foot.textContent = error.message;
      }
    }
  }

  function cartError(error) {
    generation++;
    queue = [];
    console.error("ZooRoam basket comparison failed:", error);
    status.textContent = "Could not compare this basket.";
    showPillMessage("Basket unavailable");
    rows.replaceChildren();
    foot.textContent = "Check that the basket contains standard items, then try Refresh.";
  }

  async function updateCart(force, refresh) {
    const source = ZooRoamShops.shopForCartUrl(new URL(location.href));
    if (!source) {
      if (host.isConnected) host.remove();
      generation++;
      cartReadId++;
      queue = [];
      snapshot = undefined;
      return;
    }
    if (!host.isConnected) document.body.append(host);
    if (!disabled) return;
    if (!comparisonShops().length) {
      generation++;
      cartReadId++;
      queue = [];
      snapshot = undefined;
      return;
    }
    if (!force && refreshReadId === cartReadId) return;
    const readId = ++cartReadId;
    if (refresh) refreshReadId = readId;
    let articles;
    try {
      const response = await fetch("/semiprotected/api/checkout/state-api/v2/get", {
        credentials: "same-origin", cache: "no-store"
      });
      if (!response.ok) throw new Error(`Checkout request failed (${response.status})`);
      const state = await response.json();
      if (!Array.isArray(state.cart?.articles)) throw new Error("Missing basket articles");
      articles = state.cart.articles.map((article) => ({
        sku: article.shopId, quantity: article.quantity, type: article.type,
        free: article.free || article.freeSample || article.bonusArticle || article.loyaltyManagementArticle
      }));
    } catch (error) {
      if (readId === cartReadId) {
        snapshot = undefined;
        cartError(error);
      }
      return;
    } finally {
      if (refreshReadId === readId) refreshReadId = undefined;
    }
    if (readId !== cartReadId || !disabled) return;
    const key = JSON.stringify(articles);
    if (!force && snapshot === key) return;
    snapshot = key;
    sourceKey = source.key;
    const current = ++generation;
    queue = [];
    rows.replaceChildren();
    if (!articles.length) {
      status.textContent = "Basket is empty.";
      showPillMessage("Basket is empty");
      foot.textContent = "Add items to compare shops.";
      return;
    }
    status.textContent = "Reading basket...";
    showPillMessage("Reading basket...");
    foot.textContent = "Item subtotal only; delivery is unknown and discounts are excluded.";
    try {
      const items = [];
      for (const article of articles) {
        if (article.type !== "Standard" || article.free || typeof article.sku !== "string" ||
            !/^\d{1,15}\.\d{1,8}$/.test(article.sku) ||
            !Number.isSafeInteger(article.quantity) || article.quantity < 1) {
          throw new Error("Unsupported basket item");
        }
        const result = await sendMessage({ type: "lookupCartItem", sku: article.sku, refresh });
        if (current !== generation) return;
        if (result?.status !== "ok") throw new Error("Could not resolve basket item");
        items.push({ ean: result.ean, pack: result.pack, quantity: article.quantity });
      }
      if (current === generation) {
        if (shippingCountry) compareBasket(items, refresh);
        else compare(items, refresh);
      }
    } catch (error) {
      if (current === generation) cartError(error);
    }
  }

  function update({ refresh = false, force = refresh } = {}) {
    if (contextInvalidated) return;
    if (cartMode) {
      updateCart(force, refresh);
      return;
    }
    const element = document.getElementById("productDataLayer");
    const source = ZooRoamShops.shopForUrl(new URL(location.href));
    if (!element || !source) {
      if (host.isConnected) host.remove();
      if (snapshot !== undefined) {
        generation++;
        queue = [];
        snapshot = undefined;
      }
      return;
    }
    if (!host.isConnected) document.body.append(host);
    if (!disabled) return;
    const key = `${location.href}\n${element.textContent}`;
    if (!force && snapshot === key && (failedScripts === undefined || failedScripts === document.scripts.length)) return;
    snapshot = key;
    sourceKey = source.key;
    try {
      const data = JSON.parse(element.textContent);
      const sku = new URL(location.href).searchParams.get("activeVariant") ?? data.defaultVariant?.sku;
      const match = typeof sku === "string" && sku.match(/^(\d+)\.(\d+)$/);
      if (!match || String(data.product?.product_id) !== match[1]) throw new Error("Active variant could not be determined");
      const variants = ZooRoamParser.parseVariants(Array.from(document.scripts, (script) => script.textContent));
      const variant = ZooRoamParser.findVariant(variants, (item) => item.variantId === Number(match[2]));
      if (!variant) throw new Error("Active variant data could not be found");
      failedScripts = undefined;
      compare(variant, refresh);
    } catch (error) {
      generation++;
      queue = [];
      failedScripts = document.scripts.length;
      console.error("ZooRoam:", error);
      status.textContent = "Could not read the selected variant.";
      showPillMessage("Variant unavailable");
      rows.replaceChildren();
      foot.textContent = "Try refreshing the comparison.";
    }
  }

  function settingsError(error) {
    if (invalidateContext(error)) return;
    generation++;
    cartReadId++;
    queue = [];
    disabled = undefined;
    console.error("ZooRoam country settings failed:", error);
    status.textContent = "Could not load country settings.";
    showPillMessage("Settings unavailable");
    rows.replaceChildren();
    foot.textContent = "Try Refresh or open Settings.";
  }

  function loadSettings(refresh = false) {
    if (contextInvalidated) return;
    const version = ++settingsVersion;
    Promise.resolve().then(() => chrome.storage.local.get(["disabledDomains", "shippingCountry", "deliveryOnly"])).then((values) => {
      if (version !== settingsVersion) return;
      disabled = ZooRoamShops.disabledDomains(values.disabledDomains);
      shippingCountry = ZooRoamShipping.country(values.shippingCountry);
      deliveryOnly = values.deliveryOnly === true;
      update({ force: true, refresh });
    }).catch((error) => {
      if (version === settingsVersion) settingsError(error);
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (contextInvalidated) return;
    if (area !== "local" || (!changes.disabledDomains && !changes.shippingCountry && !changes.deliveryOnly)) return;
    if (!disabled) {
      loadSettings();
      return;
    }
    settingsVersion++;
    try {
      if (changes.disabledDomains) disabled = ZooRoamShops.disabledDomains(changes.disabledDomains.newValue);
      if (changes.shippingCountry) shippingCountry = ZooRoamShipping.country(changes.shippingCountry.newValue);
      if (changes.deliveryOnly) deliveryOnly = changes.deliveryOnly.newValue === true;
      if (cartMode) {
        generation++;
        queue = [];
        rows.replaceChildren();
        status.textContent = "Updating settings...";
        showPillMessage("Updating settings...");
      }
      update({ force: true });
    } catch (error) {
      settingsError(error);
    }
  });
  refresh.addEventListener("click", () => {
    if (contextInvalidated) location.reload();
    else if (disabled) update({ refresh: true });
    else loadSettings(true);
  });
  settings.addEventListener("click", () => {
    if (contextInvalidated) return;
    sendMessage({ type: "openSettings" }).then((response) => {
      if (response?.status !== "ok") throw new Error("Could not open settings");
    }).catch((error) => {
      if (contextInvalidated) return;
      console.error("ZooRoam:", error);
      status.textContent = "Could not open settings.";
    });
  });
  status.textContent = "Loading settings...";
  update();
  loadSettings();
  if (cartMode) {
    const checkout = document.getElementById("checkout-frontend");
    if (checkout) {
      let timer;
      new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(update, 600);
      }).observe(checkout, { childList: true, subtree: true, characterData: true });
    }
    setInterval(update, 30000);
  } else {
    setInterval(update, 1000);
  }
})();
