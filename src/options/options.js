(() => {
  const form = document.getElementById("settings");
  const countries = document.getElementById("countries");
  const save = document.getElementById("save");
  const status = document.getElementById("status");
  const shippingCountry = document.getElementById("shipping-country");
  const deliveryOnly = document.getElementById("delivery-only");
  const inputs = new Map();
  let disabled;
  let automatic = false;

  function manualSelection() {
    const next = new Set(disabled);
    for (const [domain, input] of inputs) {
      if (input.checked) next.delete(domain);
      else next.add(domain);
    }
    return next;
  }

  function updateSelection() {
    if (!disabled) return;
    if (deliveryOnly.checked) {
      if (!automatic) disabled = manualSelection();
      const eligible = new Set(shippingCountry.value ? ZooRoamShops.shops
        .filter((shop) => ZooRoamShipping.tariff(shop, shippingCountry.value)).map((shop) => shop.domain) : []);
      for (const [domain, input] of inputs) input.checked = eligible.has(domain);
    } else if (automatic) {
      for (const [domain, input] of inputs) input.checked = !disabled.has(domain);
    }
    automatic = deliveryOnly.checked;
    countries.disabled = automatic;
  }

  deliveryOnly.addEventListener("change", updateSelection);
  shippingCountry.addEventListener("change", updateSelection);

  for (const destination of [{ key: "", name: "Select your shipping country" }, ...ZooRoamShipping.countries]) {
    const option = document.createElement("option");
    option.value = destination.key;
    option.textContent = destination.name;
    shippingCountry.append(option);
  }
  for (const shop of ZooRoamShops.shops) {
    if (inputs.has(shop.domain)) continue;
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    const text = document.createElement("span");
    text.textContent = `${shop.name.replace(/ \([^)]*\)$/, "")} (${shop.domain})`;
    label.append(input, text);
    countries.append(label);
    inputs.set(shop.domain, input);
  }

  chrome.storage.local.get(["disabledDomains", "shippingCountry", "deliveryOnly"]).then((values) => {
    disabled = ZooRoamShops.disabledDomains(values.disabledDomains);
    shippingCountry.value = ZooRoamShipping.country(values.shippingCountry);
    deliveryOnly.checked = values.deliveryOnly === true;
    for (const [domain, input] of inputs) input.checked = !disabled.has(domain);
    updateSelection();
    save.disabled = false;
    shippingCountry.disabled = false;
    deliveryOnly.disabled = false;
    status.textContent = "";
  }).catch((error) => {
    console.error("ZooRoam country settings failed:", error);
    status.textContent = "Could not load settings. Reload this page to try again.";
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!disabled) {
      status.textContent = "Settings have not loaded.";
      return;
    }
    if (deliveryOnly.checked && !shippingCountry.value) {
      status.textContent = "Select a shipping country to limit comparisons to shops that deliver there.";
      return;
    }
    save.disabled = true;
    countries.disabled = true;
    shippingCountry.disabled = true;
    deliveryOnly.disabled = true;
    const next = deliveryOnly.checked ? new Set(disabled) : manualSelection();
    try {
      await chrome.storage.local.set({
        disabledDomains: Array.from(next), shippingCountry: ZooRoamShipping.country(shippingCountry.value),
        deliveryOnly: deliveryOnly.checked
      });
      disabled = next;
      status.textContent = "Settings saved.";
    } catch (error) {
      console.error("ZooRoam country settings failed:", error);
      status.textContent = "Could not save settings. Please try again.";
    } finally {
      save.disabled = false;
      updateSelection();
      shippingCountry.disabled = false;
      deliveryOnly.disabled = false;
    }
  });
})();
