(() => {
  function packCount(description) {
    const match = description.match(/\b(\d+)\s*[x×хχ]\s*(?=\d)/i);
    return match ? Number(match[1]) : 1;
  }

  function extractArray(text, start) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
      } else if (char === '"') {
        inString = true;
      } else if (char === "[" || char === "{") {
        depth++;
      } else if (char === "]" || char === "}") {
        depth--;
        if (depth === 0) return JSON.parse(text.slice(start, i + 1));
      }
    }
    throw new Error("Incomplete articleVariants data");
  }

  function parseVariants(scriptContents) {
    let stream = "";
    for (const script of scriptContents) {
      const match = script.trim().match(/^self\.__next_f\.push\(([\s\S]*)\);?$/);
      if (!match) continue;
      let payload;
      try {
        payload = JSON.parse(match[1]);
      } catch {
        throw new Error("Invalid product data");
      }
      if (Array.isArray(payload) && typeof payload[1] === "string") {
        stream += payload[1];
      }
    }

    const variants = [];
    const marker = /"articleVariants"\s*:\s*\[/g;
    let match;
    while ((match = marker.exec(stream)) !== null) {
      const start = marker.lastIndex - 1;
      const entries = extractArray(stream, start);
      if (!Array.isArray(entries)) throw new Error("Invalid articleVariants data");
      variants.push(...entries);
    }
    if (!variants.length) throw new Error("Product variants could not be found");
    return variants;
  }

  function scriptsFromHtml(html) {
    return Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), (match) => match[1]);
  }

  function findVariants(variants, predicate) {
    return variants.filter((variant) =>
      Number.isSafeInteger(variant.variantId) &&
      typeof variant.description === "string" &&
      typeof variant.ean === "string" &&
      /^\d{8,14}$/.test(variant.ean) &&
      predicate(variant)
    );
  }

  function findVariant(variants, predicate) {
    const matches = findVariants(variants, predicate);
    if (!matches.length) return null;
    const keys = new Set(matches.map((variant) => `${variant.variantId}:${variant.ean}:${packCount(variant.description)}`));
    if (keys.size > 1) throw new Error("Ambiguous product variant");
    return matches[0];
  }

  const parser = { packCount, parseVariants, scriptsFromHtml, findVariant, findVariants };
  globalThis.ZooRoamParser = parser;
  if (typeof module !== "undefined") module.exports = parser;
})();
