# ZooRoam

A Chrome extension that automatically compares the active product variant across zooplus shops, matching EAN and pack count. It supports the international shop and [all country shops](https://www.zooplus.com/info/about/our-shops), including zoohit and both Swiss languages.

## Install

1. Open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked**.
2. Select this directory.
3. Open a product page. The collapsed pill shows the lowest price found so far; select **Expand** for the full comparison.

Use **Settings** in the comparison panel (or the extension's options page) to select shops and your shipping country. All shops are enabled by default. Turn on **Only compare shops with verified delivery to my shipping country** to automatically select shops with a known route, including on product pages. The shop list is grayed out in this mode; turn it off to restore your manual selection. Basket plans always require verified routes.

On the cart page, select your shipping country to find the lowest estimated total across one or more shops, including standard home delivery. Each basket line's full quantity stays in one shop. The plan accounts for minimum orders, delivery tiers and free-shipping thresholds; shops missing an item can still supply other lines. Without a shipping country, item subtotals are compared per shop; shops missing items show a partial subtotal and are not ranked. ZooRoam links to products but does not transfer the basket. Only standard basket items are supported.

Delivery tariffs were checked on **12 December 2026** and are hard-coded in `src/lib/shipping.js`, with links to each shop's published rates. Only verified shop-to-country routes with a known tariff are considered; unknown rates are not assumed. Hungarian home delivery uses the DPD/Express One/GLS rates: HUF 3,990 minimum, HUF 1,490 below 10,490, HUF 890 through 16,990, then free. The Slovenian shop's Croatia rate is €9.99; the published table shows no free-shipping threshold. For zooplus.fr delivery to Belgium, €3.99 is assumed to apply from the €9 minimum order until free delivery at €63; the published table does not specify the fee between €49 and €62.99. zooplus.com delivery to Romania uses the published RON minimum, fee tiers and thresholds, converted with ECB reference rates for comparison against EUR product prices. Estimates exclude weight and postcode surcharges, customs and conditional discounts. Check delivery, stock, quantities and final totals at checkout. Very complex baskets may require a smaller basket to calculate an exact plan.

Spain uses the detailed home-delivery tables rather than the general summary. The Canary Islands table gives no fee below €39, so those orders are not included in estimates.

Prices are the lowest available listed item prices in each shop's currency, including zooplus's click-to-apply discounts. Euro estimates use [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html); actual conversion costs and conditional discounts are not included. Product comparisons exclude shipping. Availability, delivery destinations and prices can change. Comparisons contact enabled shops as needed. The extension relies on zooplus's undocumented suggestion API and product-page data, which may change.

Prices are shared between product and basket comparisons for up to 10 minutes, or until all zooplus tabs are closed. Displayed prices do not update automatically; Refresh reuses any unexpired prices.

## Project layout

The root manifest loads extension code from `src/` and artwork from `icons/`. The scalable logo and wordmark are `icons/logo.svg` and `icons/wordmark.svg`. Tests are in `tests/`, and release scripts are in `scripts/`.

## Versioning

Versions use `YYYY.M.D.REVISION`, based on the UTC release date. The revision starts at `0` and increments for each release that day, or starts after the source manifest's revision when they share the same date.

Pushes to `main` (except documentation-only changes or commits containing `[skip release]`) and manual runs create a GitHub release and submit its ZIP to the Chrome Web Store for automatic publication after Google's review. If an earlier submission is still being reviewed, a scheduled run checks every two hours and submits the latest release when possible. Failed submissions are also retried on that schedule; check GitHub Actions and the Developer Dashboard for errors or rejections. Intermediate releases may be skipped while review is pending. GitHub may delay scheduled runs or disable them in inactive repositories.

`scripts/package.sh` builds the ZIP locally and sets its manifest version without changing the source manifest.

## Chrome Web Store setup

Google requires a one-time manual setup; its API cannot create the first item.

Before submission, follow [STORE-LISTING.md](STORE-LISTING.md) for copy-ready dashboard text, the privacy policy, and remaining review steps. The current extension does not implement a disclosure and consent step.

1. Register a [Chrome Web Store developer account](https://developer.chrome.com/docs/webstore/register), enable 2-step verification, and create the initial item in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/). Build the initial ZIP with `scripts/package.sh "$(node -p 'require("./manifest.json").version')"`. Complete the store listing and privacy details, including a screenshot and the published [privacy policy](PRIVACY.md).
2. Enable the Chrome Web Store API and create OAuth credentials and a refresh token for the item owner, following [Google's setup guide](https://developer.chrome.com/docs/webstore/using-api). Use the `https://www.googleapis.com/auth/chromewebstore` scope. An external OAuth app left in Testing issues refresh tokens that expire after seven days; configure production access for unattended releases.
3. Add these GitHub Actions repository secrets: `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID`, `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET`, and `CWS_REFRESH_TOKEN`. The publisher ID is in the dashboard's Publisher settings; the extension ID is on the item's Package tab.
4. Push the repository to GitHub with `main` as its default branch and enable Actions. Future eligible pushes release automatically. Google reviews submissions and may require action for rejected items or changed visibility settings.

## Test

Run `node --test` with Node.js. The tests use fixtures and do not require network access.

## Contributing

All changes, including documentation and configuration, must go through a pull request to `main`. See [AGENTS.md](AGENTS.md) for AI-agent instructions.

Dependabot checks weekly and opens a single PR that bumps all dependencies (currently GitHub Actions) to their latest versions, including major updates.

The `CI` workflow runs the test suite, including packaging validation, on every PR to `main` and merge-queue entry, without path filters.

To enforce this, create an active branch ruleset for `main` in **Settings > Rules > Rulesets**: enable **Require a pull request before merging** and **Require status checks to pass**, selecting `CI gate` after its first run. Leave the bypass list empty to apply these rules to administrators and automation too. The workflow alone does not block direct pushes.
