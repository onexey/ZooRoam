(() => {
  const shops = [
    { key: "com", domain: "zooplus.com", name: "International", siteId: 2, locale: "en-GB" },
    { key: "at", domain: "zooplus.at", name: "Austria", siteId: 33, locale: "de-AT" },
    { key: "be", domain: "zooplus.be", name: "Belgium", siteId: 14, locale: "fr-BE" },
    { key: "bg", domain: "zooplus.bg", name: "Bulgaria", siteId: 30, locale: "bg-BG" },
    { key: "hr", domain: "zooplus.hr", name: "Croatia", siteId: 29, locale: "hr-HR" },
    { key: "cz", domain: "zoohit.cz", name: "Czech Republic", siteId: 16, locale: "cs-CZ" },
    { key: "dk", domain: "zooplus.dk", name: "Denmark", siteId: 21, locale: "da-DK" },
    { key: "fi", domain: "zooplus.fi", name: "Finland", siteId: 18, locale: "fi-FI" },
    { key: "fr", domain: "zooplus.fr", name: "France", siteId: 4, locale: "fr-FR" },
    { key: "de", domain: "zooplus.de", name: "Germany", siteId: 1, locale: "de-DE" },
    { key: "gr", domain: "zooplus.gr", name: "Greece", siteId: 32, locale: "el-GR" },
    { key: "hu", domain: "zooplus.hu", name: "Hungary", siteId: 22, locale: "hu-HU" },
    { key: "ie", domain: "zooplus.ie", name: "Ireland", siteId: 11, locale: "en-IE" },
    { key: "it", domain: "zooplus.it", name: "Italy", siteId: 12, locale: "it-IT" },
    { key: "nl", domain: "zooplus.nl", name: "Netherlands", siteId: 7, locale: "nl-NL" },
    { key: "no", domain: "zooplus.no", name: "Norway", siteId: 31, locale: "nb-NO" },
    { key: "pl", domain: "zooplus.pl", name: "Poland", siteId: 8, locale: "pl-PL" },
    { key: "pt", domain: "zooplus.pt", name: "Portugal", siteId: 28, locale: "pt-PT" },
    { key: "ro", domain: "zooplus.ro", name: "Romania", siteId: 24, locale: "ro-RO" },
    { key: "sk", domain: "zoohit.sk", name: "Slovakia", siteId: 19, locale: "sk-SK" },
    { key: "si", domain: "zoohit.si", name: "Slovenia", siteId: 23, locale: "sl-SI" },
    { key: "es", domain: "zooplus.es", name: "Spain", siteId: 15, locale: "es-ES" },
    { key: "se", domain: "zooplus.se", name: "Sweden", siteId: 26, locale: "sv-SE" },
    { key: "ch-de", domain: "zooplus.ch", name: "Switzerland (German)", siteId: 25, locale: "de-CH" },
    { key: "ch-fr", domain: "zooplus.ch", name: "Switzerland (French)", siteId: 25, locale: "fr-CH", prefix: "/fr" },
    { key: "uk", domain: "zooplus.co.uk", name: "United Kingdom", siteId: 3, locale: "en-GB" }
  ];

  function shopForUrl(url) {
    return shops.find((shop) =>
      url.origin === `https://www.${shop.domain}` &&
      url.pathname.startsWith(`${shop.prefix || ""}/shop/`)
    );
  }

  function shopForCartUrl(url) {
    return shops.find((shop) =>
      url.origin === `https://www.${shop.domain}` &&
      new RegExp(`^${shop.prefix || ""}/checkout/cart/?$`).test(url.pathname)
    );
  }

  function disabledDomains(value) {
    if (value === undefined) return new Set();
    if (!Array.isArray(value) || value.some((domain) => typeof domain !== "string")) {
      throw new Error("Invalid country settings");
    }
    return new Set(value);
  }

  const config = { shops, shopForUrl, shopForCartUrl, disabledDomains };
  globalThis.ZooRoamShops = config;
  if (typeof module !== "undefined") module.exports = config;
})();
