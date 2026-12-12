# Chrome Web Store submission

Use the text below for the Developer Dashboard. Review it against the current extension and Google's policies before submitting.

## Store listing

**Category:** Shopping  
**Language:** English

**Detailed description:**

> ZooRoam compares matching product prices across zooplus and zoohit country shops, so you can find a better price for your pet supplies.
>
> On a supported product page, ZooRoam automatically looks for the selected variant in each enabled shop. It matches product EAN and pack count, shows the lowest price found so far, and links to the product. Expand the panel to compare all results. Choose which countries to include in Settings.
>
> On a supported cart page, choose your shipping country in Settings to find the lowest estimated shopping plan across enabled shops with verified delivery tariffs. The plan groups items into orders and includes standard delivery, minimum orders and free-shipping thresholds. It links to matching products but does not transfer your basket. Only standard basket items are supported.
>
> Product prices exclude delivery. Basket delivery estimates use hard-coded published rates and exclude weight, postcode surcharges, customs and conditional discounts. Currency conversions use European Central Bank reference rates. Availability, delivery destinations, and prices can change; check the final price and delivery options at checkout.
>
> ZooRoam reads product and cart information to perform comparisons, requests matching products from enabled shops, and saves country preferences and a temporary price cache locally. See the privacy policy for details.

**Store icon:** `icons/icon128.png`  
**Screenshots:** Upload one or more images from `screenshots/`. They are 1280×800 pixels.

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

> Compare matching zooplus product and basket item prices across selected country shops.

**Storage permission justification:**

> ZooRoam stores the user's country selections locally and temporarily caches product matches and prices in session storage to avoid repeating comparison requests.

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

> Open a product page on a supported zooplus shop and select a variant. ZooRoam appears at the bottom right and compares enabled shops. Expand the panel to see results and use Settings to change enabled countries. Add standard items to the shop's basket and open its cart page to compare basket subtotals. Matching products, prices, and availability depend on the shop.

## Before submitting

1. Review the privacy policy and dashboard answers, and publish the policy at the URL above.
2. Address Google's [prominent disclosure and consent requirements](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq). ZooRoam currently starts reading product or cart data automatically and does not provide an in-extension consent step; the text in this document does not implement one.
3. Test the unpacked extension in Chrome on real product and cart pages, including country settings. Confirm the screenshots still match the extension.
4. Register and set up the developer account, including the one-time registration fee, verified contact email, and 2-step verification. Upload the initial ZIP and complete the dashboard's listing, privacy, and distribution tabs. Google reviews the submission.
5. To automate later releases, configure the GitHub secrets and Chrome Web Store API as described in the [README](README.md#chrome-web-store-setup). The API cannot create the first item.
