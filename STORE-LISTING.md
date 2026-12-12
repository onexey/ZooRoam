# Chrome Web Store submission

Use the text below for the Developer Dashboard. Review it against the current extension and Google's policies before submitting.

## Store listing

**Category:** Shopping  
**Language:** English

**Short description:**

> Compare zooplus prices and find the lowest basket total, including delivery.

**Detailed description:**

> ZooRoam compares matching product prices across zooplus and zoohit country shops, so you can find a better price for your pet supplies.
>
> On supported product pages, ZooRoam looks for the selected variant across shops and matches by product EAN and pack count. See the lowest item price found and links to matching products; product comparisons do not include delivery. Choose shops manually in Settings, or choose a shipping country and turn on delivery-only mode to automatically select shops with a verified delivery route there.
>
> On supported cart pages, choose your shipping country to compare complete shopping plans across shops with verified delivery rates. ZooRoam assigns each basket line, with its full quantity, to a shop and estimates the lowest combined item and standard-delivery cost. Plans account for minimum orders, shipping tiers and free-delivery thresholds, and link to matching products. Your basket is not transferred. Only standard basket items are supported.
>
> Basket delivery estimates use published rates packaged with the extension. Unknown delivery routes are excluded. Weight and postcode surcharges, customs, and conditional discounts are not included. Currency conversions use European Central Bank reference rates. Availability, delivery destinations, prices, and final shipping charges may change; confirm your order total at checkout.
>
> ZooRoam reads product and cart information to perform comparisons, requests matching products from the selected shops, and stores your shop selections, shipping country, and delivery-only preference locally. A temporary price cache helps avoid repeated requests. See the privacy policy for details.

**Store icon:** `icons/icon128.png`  
**Screenshots:** Upload `screenshots/01-collapsed.png`, `screenshots/02-comparison.png`, and the updated `screenshots/03-settings.png`. They are 1280×800 pixels. Regenerate the settings image after changing its controls with `swift scripts/render-settings-screenshot.swift`.

**Homepage URL:**

```text
https://github.com/onexey/ZooRoam
```

**Support URL:**

```text
https://github.com/onexey/ZooRoam/issues
```

## Privacy tab

**Single purpose:**

> Compare matching zooplus product prices and complete basket totals, including estimated delivery, across selected country shops.

**Storage permission justification:**

> ZooRoam stores enabled shops, the shipping country, and the delivery-only preference locally. It temporarily caches product matches and prices in session storage to avoid repeating comparison requests.

**Host permission justification:**

> ZooRoam accesses supported zooplus and zoohit country shops to read the selected product or current basket and look up matching products and prices in enabled shops. It accesses the European Central Bank website to obtain exchange rates for price comparison.

**Remote code:** No. The extension executes only packaged code. It fetches product and exchange-rate data but does not execute it as code.

**Data usage:** ZooRoam processes website content and information about supported product and cart pages. Review the dashboard's data-category definitions and select all applicable categories, including website content and web browsing activity where applicable. Review each certification against the actual data practices; do not certify compliance without verifying it.

**Privacy policy URL:** Publish `PRIVACY.md` to the public repository first, then use:

```text
https://github.com/onexey/ZooRoam/blob/main/PRIVACY.md
```

## Distribution and review

Choose the intended visibility and regions in the Distribution tab. For a public launch, select **Public** and the regions where you want the extension available.

Reviewer test instructions, if useful:

> Open a product page on a supported zooplus shop and select a variant. ZooRoam appears at the bottom right and compares enabled shops. Expand the panel to see results and use Settings to change enabled countries. Add standard items to the shop's basket and open its cart page to compare plans with estimated product and delivery costs. Matching products, prices, availability and delivery estimates depend on the shops.

> To test delivery filtering, open Settings, select a shipping country, and enable “Only compare shops with verified delivery to my shipping country.” The shop list should gray out and automatically show shops with verified routes. Product comparisons should query only those shops. Turn the option off to restore manual shop selection. On the cart page, verify that the plan includes estimated shipping with item prices. The basket is not transferred.

## Before submitting

1. Review the privacy policy and dashboard answers, and publish the policy at the URL above.
2. Address Google's [prominent disclosure and consent requirements](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq). ZooRoam currently starts reading product or cart data automatically and does not provide an in-extension consent step; the text in this document does not implement one.
3. Test the unpacked extension in Chrome on real product and cart pages, including country settings. Confirm the screenshots still match the extension.
4. Register and set up the developer account, including the one-time registration fee, verified contact email, and 2-step verification. Upload the initial ZIP and complete the dashboard's listing, privacy, and distribution tabs.
5. Update the detailed description and screenshots in the Chrome Web Store Developer Dashboard; package releases do not update listing content. Review the listing, privacy, and distribution tabs and submit the changes for Google's review.
6. To automate later releases, configure the GitHub secrets and Chrome Web Store API as described in the [README](README.md#chrome-web-store-setup). The API cannot create the first item.
