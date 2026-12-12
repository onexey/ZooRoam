const test = require("node:test");
const assert = require("node:assert/strict");
const { shops } = require("../src/lib/shops.js");
const shipping = require("../src/lib/shipping.js");
const { optimize } = require("../src/lib/basket.js");

const items = (count, quantity = 1) => Array.from({ length: count }, () => ({ quantity }));
const entry = (key, values, { currency = "EUR", minimum = 0, fee = 0, freeFrom, maximum = Infinity } = {}) => ({
  shop: shops.find((shop) => shop.key === key),
  tariff: { currency, minimum: minimum * 100, maximum: maximum * 100,
    tiers: [[minimum * 100, fee * 100], ...(freeFrom ? [[freeFrom * 100, 0]] : [])] },
  prices: values.map((value) => value === null ? { status: "not_found" } :
    { status: "available", value, currency, url: `https://www.${shops.find((shop) => shop.key === key).domain}/shop/p/1` })
});

test("delivery tiers use native order subtotals and verified destination routes", () => {
  const nl = shops.find((shop) => shop.key === "nl");
  const de = shops.find((shop) => shop.key === "de");
  const com = shops.find((shop) => shop.key === "com");
  const tariff = shipping.tariff(nl, "nl");
  assert.equal(shipping.cost(tariff, 899), null);
  assert.equal(shipping.cost(tariff, 900), 499);
  assert.equal(shipping.cost(tariff, 1899), 499);
  assert.equal(shipping.cost(tariff, 1900), 299);
  assert.equal(shipping.cost(tariff, 2900), 299);
  assert.equal(shipping.cost(tariff, 2901), 0);
  assert.equal(shipping.tariff(de, "nl"), null);
  const frBe = shipping.tariff(shops.find((shop) => shop.key === "fr"), "be");
  assert.equal(shipping.cost(frBe, 899), null);
  assert.equal(shipping.cost(frBe, 4899), 399);
  assert.equal(shipping.cost(frBe, 4900), 399);
  assert.equal(shipping.cost(frBe, 6299), 399);
  assert.equal(shipping.cost(frBe, 6300), 0);
  assert.equal(shipping.tariff(com, "uk"), null);
  assert.equal(shipping.cost(shipping.tariff(com, "nl"), 4899), 599);
  assert.equal(shipping.cost(shipping.tariff(com, "nl"), 4900), 0);
  assert.equal(shipping.cost(shipping.tariff(com, "dk"), 100000), 799);
  assert.equal(shipping.cost(shipping.tariff(de, "de"), 190001), null);
  assert.throws(() => shipping.country("com"), /Invalid shipping country/);
});

test("Hungarian domestic delivery uses standard home-delivery fees in HUF", () => {
  const hu = shops.find((shop) => shop.key === "hu");
  const tariff = shipping.tariff(hu, "hu");
  assert.equal(tariff.currency, "HUF");
  assert.equal(shipping.cost(tariff, 398999), null);
  assert.equal(shipping.cost(tariff, 399000), 149000);
  assert.equal(shipping.cost(tariff, 1048999), 149000);
  assert.equal(shipping.cost(tariff, 1049000), 89000);
  assert.equal(shipping.cost(tariff, 1699000), 89000);
  assert.equal(shipping.cost(tariff, 1699100), 0);
});

test("the Finnish shop uses a higher free-delivery threshold for the Baltic countries", () => {
  const fi = shops.find((shop) => shop.key === "fi");
  for (const destination of ["ee", "lv", "lt"]) {
    const tariff = shipping.tariff(fi, destination);
    assert.equal(shipping.cost(tariff, 1899), null, destination);
    assert.equal(shipping.cost(tariff, 1900), 499, destination);
    assert.equal(shipping.cost(tariff, 6899), 499, destination);
    assert.equal(shipping.cost(tariff, 6900), 0, destination);
  }
  assert.equal(shipping.cost(shipping.tariff(fi, "fi"), 4900), 0);
  assert.equal(shipping.tariff(fi, "se"), null);
});

test("the Italian shop charges a flat delivery fee to Switzerland", () => {
  const it = shops.find((shop) => shop.key === "it");
  const tariff = shipping.tariff(it, "ch");
  assert.equal(tariff.currency, "EUR");
  assert.equal(shipping.cost(tariff, 899), null);
  assert.equal(shipping.cost(tariff, 900), 999);
  assert.equal(shipping.cost(tariff, 5000), 999);
  assert.equal(shipping.cost(shipping.tariff(it, "it"), 5000), 0);
});

test("the Spanish shop uses separate home-delivery tiers for each island destination", () => {
  const es = shops.find((shop) => shop.key === "es");
  const balearic = shipping.tariff(es, "es-ib");
  assert.equal(shipping.cost(balearic, 1499), null);
  assert.equal(shipping.cost(balearic, 1500), 599);
  assert.equal(shipping.cost(balearic, 4899), 599);
  assert.equal(shipping.cost(balearic, 4900), 0);
  assert.equal(shipping.cost(shipping.tariff(es, "es"), 4899), 199);

  const canary = shipping.tariff(es, "es-cn");
  assert.equal(shipping.cost(canary, 3899), null);
  assert.equal(shipping.cost(canary, 3900), 999);
  assert.equal(shipping.cost(canary, 7899), 999);
  assert.equal(shipping.cost(canary, 7900), 699);
  assert.equal(shipping.cost(canary, 9899), 699);
  assert.equal(shipping.cost(canary, 9900), 0);
});

test("the Slovenian shop charges a flat delivery fee to Croatia", () => {
  const si = shops.find((shop) => shop.key === "si");
  const tariff = shipping.tariff(si, "hr");
  assert.equal(shipping.cost(tariff, 1499), null);
  assert.equal(shipping.cost(tariff, 1500), 999);
  assert.equal(shipping.cost(tariff, 10000), 999);
});

test("the German shop uses destination-specific shipping fees and order limits", () => {
  const de = shops.find((shop) => shop.key === "de");
  for (const [destination, fee, freeFrom] of [
    ["de", 299, 3900], ["at", 499, 4900], ["lu", 299, 4900],
    ["be", 799], ["ch", 1999], ["dk", 1299], ["ee", 1099], ["es", 599],
    ["es-ib", 799], ["hr", 1099], ["it", 1099], ["li", 1299],
    ["lt", 1099], ["lv", 1099], ["si", 599]
  ]) {
    const tariff = shipping.tariff(de, destination);
    assert.equal(shipping.cost(tariff, 1199), null, destination);
    assert.equal(shipping.cost(tariff, 1200), fee, destination);
    assert.equal(shipping.cost(tariff, freeFrom ? freeFrom - 1 : 6300), fee, destination);
    if (freeFrom) assert.equal(shipping.cost(tariff, freeFrom), 0, destination);
  }
  const austria = shipping.tariff(de, "at");
  assert.equal(shipping.cost(austria, 190000), 0);
  assert.equal(shipping.cost(austria, 190001), null);
});

test("ten basket lines group into the cheapest batches including one delivery fee per shop", async () => {
  const a = [10, 10, 10, 10, 10, 20, 20, 20, 20, 20];
  const b = [20, 20, 20, 20, 20, 10, 10, 10, 10, 10];
  const result = await optimize(items(10), [entry("de", a, { fee: 5 }), entry("fr", b, { fee: 5 })], { EUR: 1 });
  assert.equal(result.total, 110);
  assert.equal(result.orders.length, 2);
  assert.deepEqual(result.orders[0].items, [0, 1, 2, 3, 4]);
  assert.deepEqual(result.orders[1].items, [5, 6, 7, 8, 9]);
  assert.ok(result.orders.every((order) => order.shipping === 5 && order.subtotal === 50));
});

test("moving a non-cheapest line can unlock free shipping and beat greedy item assignment", async () => {
  const result = await optimize(items(2), [
    entry("de", [5, 10], { fee: 10, freeFrom: 15 }),
    entry("fr", [6, 2], { fee: 10, freeFrom: 8 })
  ], { EUR: 1 });
  assert.equal(result.total, 8);
  assert.equal(result.orders.length, 1);
  assert.equal(result.orders[0].shop.key, "fr");
});

test("native-currency minimums, quantity and free-shipping thresholds apply before EUR conversion", async () => {
  const result = await optimize(items(2, 2), [
    entry("cz", [125, 125], { currency: "CZK", minimum: 299, fee: 79, freeFrom: 500 }),
    entry("de", [6, 6], { fee: 3 })
  ], { EUR: 1, CZK: 25 });
  assert.equal(result.total, 20);
  assert.equal(result.orders[0].subtotal, 500);
  assert.equal(result.orders[0].shipping, 0);
  assert.deepEqual(result.orders[0].items, [0, 1]);
});

test("plans honor partial availability, order limits and zero-priced lines", async () => {
  assert.equal((await optimize(items(2), [
    entry("de", [5, null], { minimum: 10 }), entry("fr", [null, 5], { minimum: 10 })
  ], { EUR: 1 })).status, "no_plan");
  assert.equal((await optimize(items(2), [entry("de", [5, null])], { EUR: 1 })).status, "not_found");
  const split = await optimize(items(2), [entry("de", [10, 10], { maximum: 10 }), entry("fr", [10, 10])], { EUR: 1 });
  assert.equal(split.total, 20);
  assert.equal(split.orders.length, 1);
  assert.equal(split.orders[0].shop.key, "fr");
  const limited = await optimize(items(2), [
    entry("de", [10, 10], { maximum: 10 }), entry("fr", [10, 10], { maximum: 10 })
  ], { EUR: 1 });
  assert.equal(limited.total, 20);
  assert.equal(limited.orders.length, 2);
  const free = await optimize(items(2), [entry("de", [0, 0], { fee: 3 })], { EUR: 1 });
  assert.equal(free.total, 3);
  assert.deepEqual(free.orders[0].items, [0, 1]);
  await assert.rejects(optimize(items(1), [entry("cz", [100], { currency: "CZK" })], { EUR: 1 }), /currency rate/);
  const missingCurrency = await optimize(items(1), [
    entry("cz", [null], { currency: "CZK" }), entry("de", [10], { fee: 3 })
  ], { EUR: 1 });
  assert.equal(missingCurrency.total, 13);
});

test("Romanian international shipping converts EUR subtotals to RON before applying fees", async () => {
  const com = entry("com", [20]);
  com.tariff = shipping.tariff(com.shop, "ro");
  const rates = { EUR: 1, RON: 5 };
  const result = await optimize(items(1), [com], rates);
  assert.equal(result.status, "available");
  assert.equal(result.total, 21.98);
  assert.equal(result.orders[0].subtotal, 20);
  assert.equal(result.orders[0].currency, "EUR");
  assert.equal(result.orders[0].shipping, 9.9);
  assert.equal(result.orders[0].shippingCurrency, "RON");

  for (const [price, expectedFee] of [[9.79, null], [9.8, 12.9], [19.8, 9.9], [39.8, 0]]) {
    const priced = entry("com", [price]);
    priced.tariff = com.tariff;
    const plan = await optimize(items(1), [priced], rates);
    if (expectedFee === null) assert.equal(plan.status, "no_plan");
    else assert.equal(plan.orders[0].shipping, expectedFee);
  }
});

test("France-to-Belgium delivery uses the assumed fee below the free-shipping threshold", async () => {
  const gap = entry("fr", [30, 30], { minimum: 9, fee: 3.99 });
  gap.tariff = shipping.tariff(gap.shop, "be");
  const result = await optimize(items(2), [gap], { EUR: 1 });
  assert.equal(result.status, "available");
  assert.ok(Math.abs(result.total - 63.99) < 1e-9);
  assert.deepEqual(result.orders.map((order) => order.shop.key), ["fr"]);
});

test("large equal-price baskets keep one order without enumerating every partition", async () => {
  const result = await optimize(items(50), [
    entry("de", Array(50).fill(1), { fee: 5, freeFrom: 100 }),
    entry("fr", Array(50).fill(1), { fee: 5, freeFrom: 100 })
  ], { EUR: 1 });
  assert.equal(result.total, 55);
  assert.equal(result.orders.length, 1);
  assert.equal(result.orders[0].items.length, 50);
});

test("exact optimizer agrees with exhaustive assignments for varied tiers and missing items", async () => {
  let seed = 1234;
  const random = (max) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % max; };
  for (let trial = 0; trial < 50; trial++) {
    const basket = items(5);
    const entries = ["de", "fr", "nl"].map((key) => entry(key,
      basket.map(() => random(5) === 0 ? null : random(15) + 1),
      { minimum: 5, fee: random(5), freeFrom: random(20) + 10 }));
    let expected = Infinity;
    const assignment = [];
    function enumerate(index) {
      if (index < basket.length) {
        for (let shop = 0; shop < entries.length; shop++) {
          if (entries[shop].prices[index].status !== "available") continue;
          assignment[index] = shop;
          enumerate(index + 1);
        }
        return;
      }
      let total = 0;
      for (let shop = 0; shop < entries.length; shop++) {
        const indices = assignment.flatMap((chosen, i) => chosen === shop ? [i] : []);
        if (!indices.length) continue;
        const subtotal = indices.reduce((sum, i) => sum + entries[shop].prices[i].value * 100, 0);
        const fee = shipping.cost(entries[shop].tariff, subtotal);
        if (fee === null) return;
        total += (subtotal + fee) / 100;
      }
      expected = Math.min(expected, total);
    }
    enumerate(0);
    const actual = await optimize(basket, entries, { EUR: 1 });
    if (expected === Infinity) assert.ok(["not_found", "no_plan"].includes(actual.status));
    else assert.ok(Math.abs(actual.total - expected) < 1e-9, `trial ${trial}: ${actual.total} != ${expected}`);
  }
});
