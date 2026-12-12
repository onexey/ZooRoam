(() => {
  async function optimize(items, shops, rates) {
    const priceCurrencies = shops.map((entry) =>
      entry.prices.find((price) => price?.status === "available")?.currency ?? entry.tariff.currency
    );
    const toShippingCurrency = (cents, shopIndex) => Math.round(
      cents * rates[shops[shopIndex].tariff.currency] / rates[priceCurrencies[shopIndex]]
    );
    const choices = items.map((item, index) => shops.flatMap((entry, shopIndex) => {
      const price = entry.prices[index];
      if (price?.status !== "available") return [];
      if (!Number.isFinite(price.value) || price.value < 0 || price.currency !== priceCurrencies[shopIndex] ||
          !Number.isFinite(rates[price.currency]) || rates[price.currency] <= 0 ||
          !Number.isFinite(rates[entry.tariff.currency]) || rates[entry.tariff.currency] <= 0) {
        throw new Error("Invalid basket price or currency rate");
      }
      const cents = Math.round(price.value * 100) * item.quantity;
      if (!Number.isSafeInteger(cents)) throw new Error("Invalid basket price");
      return [{ shopIndex, cents, eur: cents / 100 / rates[price.currency] }];
    }).sort((a, b) => a.eur - b.eur));
    if (choices.some((list) => !list.length)) return { status: "not_found" };
    const order = choices.map((list, index) => ({ list, index }))
      .sort((a, b) => a.list.length - b.list.length);
    const lower = Array(order.length + 1).fill(0);
    for (let i = order.length - 1; i >= 0; i--) lower[i] = lower[i + 1] + order[i].list[0].eur;
    const remaining = Array.from({ length: order.length + 1 }, () => shops.map(() => 0));
    for (let depth = order.length - 1; depth >= 0; depth--) {
      remaining[depth] = [...remaining[depth + 1]];
      for (const choice of order[depth].list) remaining[depth][choice.shopIndex] += choice.cents;
    }
    const subtotals = shops.map(() => 0);
    const assigned = shops.map(() => []);
    let best;
    let nodes = 0;
    let exhausted = false;

    function evaluate() {
      const orders = [];
      let total = 0;
      for (let i = 0; i < shops.length; i++) {
        if (!assigned[i].length) continue;
        const entry = shops[i];
        const shipping = ZooRoamShipping.cost(entry.tariff, toShippingCurrency(subtotals[i], i));
        if (shipping === null) return;
        const indices = [...assigned[i]].sort((a, b) => a - b);
        const subtotalEUR = subtotals[i] / 100 / rates[priceCurrencies[i]];
        const shippingEUR = shipping / 100 / rates[entry.tariff.currency];
        const value = subtotalEUR + shippingEUR;
        total += value;
        orders.push({
          shop: entry.shop, items: indices,
          subtotal: subtotals[i] / 100, shipping: shipping / 100,
          currency: priceCurrencies[i], shippingCurrency: entry.tariff.currency,
          total: value, source: entry.tariff.source,
          links: indices.map((index) => entry.prices[index].url)
        });
      }
      if (!best || total < best.total - 1e-9 ||
          (Math.abs(total - best.total) < 1e-9 && orders.length < best.orders.length)) {
        best = { status: "available", total, orders };
      }
    }

    // Seed with complete single-shop orders before searching all line assignments.
    for (let i = 0; i < shops.length; i++) {
      const single = choices.map((list) => list.find((choice) => choice.shopIndex === i));
      if (single.some((choice) => !choice)) continue;
      subtotals[i] = single.reduce((sum, choice) => sum + choice.cents, 0);
      assigned[i] = items.map((_, index) => index);
      evaluate();
      subtotals[i] = 0;
      assigned[i] = [];
    }

    async function search(depth, subtotalEUR) {
      if (++nodes > 1_000_000) { exhausted = true; return; }
      if (nodes % 4096 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      let deliveryLower = 0;
      let possibleFirstDelivery = Infinity;
      let active = false;
      // Remaining lines may unlock lower delivery tiers; today's fee is not a safe lower bound.
      for (let i = 0; i < shops.length; i++) {
        const tariff = shops[i].tariff;
        const currentSubtotal = toShippingCurrency(subtotals[i], i);
        const maximum = Math.min(tariff.maximum, toShippingCurrency(subtotals[i] + remaining[depth][i], i));
        const fees = tariff.tiers.filter(([from], tier) =>
          from <= maximum && (tariff.tiers[tier + 1]?.[0] ?? Infinity) > Math.max(currentSubtotal, tariff.minimum)
        ).map(([, fee]) => fee);
        const rate = rates[tariff.currency];
        const fee = maximum < tariff.minimum || !Number.isFinite(rate) || rate <= 0 ?
          Infinity : Math.min(...fees) / 100 / rate;
        if (assigned[i].length) {
          active = true;
          deliveryLower += fee;
        } else {
          possibleFirstDelivery = Math.min(possibleFirstDelivery, fee);
        }
      }
      const bound = subtotalEUR + lower[depth] + (active ? deliveryLower : possibleFirstDelivery);
      if (!Number.isFinite(bound)) return;
      if (best && (bound > best.total + 1e-9 ||
          (best.orders.length === 1 && bound >= best.total - 1e-9))) return;
      if (depth === order.length) { evaluate(); return; }
      for (const choice of order[depth].list) {
        const i = choice.shopIndex;
        const next = subtotals[i] + choice.cents;
        if (!Number.isSafeInteger(next)) throw new Error("Invalid basket total");
        if (toShippingCurrency(next, i) > shops[i].tariff.maximum) continue;
        subtotals[i] = next;
        assigned[i].push(order[depth].index);
        await search(depth + 1, subtotalEUR + choice.eur);
        assigned[i].pop();
        subtotals[i] -= choice.cents;
        if (exhausted) return;
      }
    }
    await search(0, 0);
    // Never present a heuristic result as the lowest-cost plan.
    return exhausted ? { status: "too_complex" } : best || { status: "no_plan" };
  }

  globalThis.ZooRoamBasket = { optimize };
  if (typeof module !== "undefined") module.exports = { optimize };
})();
