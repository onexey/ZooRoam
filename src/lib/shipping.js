(() => {
  const checkedOn = "2026-12-12";
  const countries = ZooRoamShops.shops.filter((shop) => !["com", "ch-fr"].includes(shop.key))
    .map((shop) => ({
      key: shop.key === "ch-de" ? "ch" : shop.key,
      name: shop.key === "es" ? "Spain (mainland)" : shop.name.replace(/ \([^)]*\)$/, "")
    }))
    .concat([
      { key: "es-ib", name: "Balearic Islands (Spain)" },
      { key: "es-cn", name: "Canary Islands (Spain)" },
      { key: "ee", name: "Estonia" }, { key: "lv", name: "Latvia" },
      { key: "lt", name: "Lithuania" }, { key: "lu", name: "Luxembourg" },
      { key: "li", name: "Liechtenstein" }, { key: "ni", name: "Northern Ireland" }
    ]).sort((a, b) => a.name.localeCompare(b.name));

  function country(value) {
    if (value === undefined || value === "") return "";
    if (!countries.some((item) => item.key === value)) throw new Error("Invalid shipping country");
    return value;
  }

  // Amounts are in the tariff's native currency, not converted EUR.
  // Each tier is [inclusive lower order value, standard home-delivery fee].
  // Sources: https://www.<shop domain>/info/about/shippingcosts
  // Poland redirects to /info/about/shipping.
  const domestic = {
    at: ["EUR", 12, [[12, 2.99], [39, 0]], 1900],
    be: ["EUR", 15, [[15, 2.99], [29, 0.99], [49, 0]]],
    bg: ["EUR", 15, [[15, 2.49], [29, 1.99], [49, 0]], 1942.91],
    hr: ["EUR", 10, [[10, 3.49], [44, 0]]],
    cz: ["CZK", 299, [[299, 79], [599, 59], [800, 0]]],
    dk: ["DKK", 199, [[199, 49], [499, 0]]],
    fi: ["EUR", 19, [[19, 4.99], [49, 0]]],
    // Minimum/maximum: https://support.zooplus.fr/fr/support/solutions/articles/76000050234-y-a-t-il-un-montant-minimum-et-maximum-pour-commander-
    fr: ["EUR", 15, [[15, 4.99], [39.01, 1.99], [59, 0]], 1900],
    de: ["EUR", 12, [[12, 2.99], [39, 0]], 1900],
    gr: ["EUR", 29, [[29, 5.99], [49, 3.99], [79, 0]]],
    ie: ["EUR", 19, [[19, 4.99], [49, 0]]],
    hu: ["HUF", 3990, [[3990, 1490], [10490, 890], [16991, 0]]],
    it: ["EUR", 9, [[9, 4.99], [29, 2.99], [49.01, 0]]],
    nl: ["EUR", 9, [[9, 4.99], [19, 2.99], [29.01, 0]]],
    no: ["NOK", 299, [[299, 99], [599, 0]]],
    pl: ["PLN", 8, [[8, 15], [79, 8], [99, 0]]],
    pt: ["EUR", 19, [[19, 4.99], [39, 3.99], [49, 0]]],
    ro: ["RON", 49, [[49, 12.90], [99, 9.90], [199, 0]]],
    sk: ["EUR", 5, [[5, 3.99], [49, 0]]],
    si: ["EUR", 15, [[15, 3.99], [39, 0]]],
    es: ["EUR", 15, [[15, 3.99], [29, 1.99], [49, 0]]],
    se: ["SEK", 229, [[229, 59], [599, 0]]],
    ch: ["CHF", 19, [[19, 4.90], [69, 0]], 1900],
    uk: ["GBP", 10, [[10, 2.99], [29, 1.99], [39, 0]]]
  };
  // International-shop destination table, not national shops' domestic tariffs.
  const international = {
    ee: [4.99, 69], be: [4.99, 49], hr: [6.99, 69], cz: [6.99, 69],
    dk: [7.99], fi: [7.99], fr: [4.99, 49], de: [4.99, 49],
    at: [4.99, 49], gr: [5.99, 79], hu: [6.99, 99], ie: [6.99, 99],
    it: [6.99, 99], lv: [4.99, 49], lt: [4.99, 69], lu: [4.99, 49],
    nl: [5.99, 49], ni: [5.99, 59], pl: [4.99, 49], sk: [6.99, 69],
    si: [4.99, 49], es: [6.99, 69], se: [7.99], ch: [9.99]
  };
  const germanInternational = {
    at: [4.99, 49, 1900], be: [7.99], ch: [19.99], dk: [12.99],
    ee: [10.99], es: [5.99], "es-ib": [7.99], hr: [10.99],
    it: [10.99], li: [12.99], lt: [10.99], lu: [2.99, 49],
    lv: [10.99], si: [5.99]
  };

  function tariff(shop, destination) {
    country(destination);
    let data;
    if (shop.key === "com" && destination === "ro") {
      data = ["RON", 49, [[49, 12.90], [99, 9.90], [199, 0]]];
    } else if (shop.key === "com" && international[destination]) {
      const [fee, freeFrom] = international[destination];
      data = ["EUR", 19, [[19, fee], ...(freeFrom ? [[freeFrom, 0]] : [])]];
    } else if (shop.key.replace(/^ch-(de|fr)$/, "ch") === destination) {
      data = domestic[destination];
    } else if (shop.key === "de" && germanInternational[destination]) {
      const [fee, freeFrom, maximum] = germanInternational[destination];
      data = ["EUR", 12, [[12, fee], ...(freeFrom ? [[freeFrom, 0]] : [])], maximum];
    } else if (shop.key === "nl" && destination === "be") {
      data = domestic.nl;
    } else if (shop.key === "fr" && destination === "be") {
      // Assume the published €3.99 fee applies until free delivery starts at €63.
      data = ["EUR", 9, [[9, 3.99], [63, 0]]];
    } else if (shop.key === "it" && destination === "ch") {
      data = ["EUR", 9, [[9, 9.99]]];
    } else if (shop.key === "es" && destination === "es-ib") {
      data = ["EUR", 15, [[15, 5.99], [49, 0]]];
    } else if (shop.key === "es" && destination === "es-cn") {
      // The shop states a €15 minimum but only publishes fees from €39.
      data = ["EUR", 39, [[39, 9.99], [79, 6.99], [99, 0]]];
    } else if (shop.key === "si" && destination === "hr") {
      data = ["EUR", 15, [[15, 9.99]]];
    } else if (shop.key === "fi" && ["ee", "lv", "lt"].includes(destination)) {
      data = ["EUR", 19, [[19, 4.99], [69, 0]]];
    } else if (shop.key.startsWith("ch-") && destination === "li") {
      data = domestic.ch;
    } else if (shop.key === "cz" && destination === "sk") {
      data = ["CZK", 299, [[299, 129]]];
    } else if (shop.key === "sk" && destination === "cz") {
      data = ["EUR", 5, [[5, 4.99]]];
    } else if (shop.key === "ie" && destination === "ni") {
      data = ["EUR", 19, [[19, 7.99]]];
    }
    if (!data) return null;
    const [currency, minimum, tiers, maximum] = data;
    return {
      currency, minimum: Math.round(minimum * 100),
      maximum: maximum === undefined ? Infinity : Math.round(maximum * 100),
      tiers: tiers.map(([from, fee]) => [Math.round(from * 100), fee === null ? null : Math.round(fee * 100)]),
      source: `https://www.${shop.domain}/info/about/${shop.key === "pl" ? "shipping" : "shippingcosts"}`
    };
  }

  function cost(tariff, subtotal) {
    if (!Number.isSafeInteger(subtotal) || subtotal < 0) throw new Error("Invalid order subtotal");
    if (subtotal < tariff.minimum || subtotal > tariff.maximum) return null;
    return tariff.tiers.findLast(([from]) => subtotal >= from)[1];
  }

  const shipping = { checkedOn, countries, country, tariff, cost };
  globalThis.ZooRoamShipping = shipping;
  if (typeof module !== "undefined") module.exports = shipping;
})();
