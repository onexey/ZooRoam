# ZooRoam privacy policy

ZooRoam compares prices across zooplus shops. This policy describes how the extension handles data for that purpose.

## Data used

On supported zooplus product pages, ZooRoam reads the page URL and product information, including the selected variant, product identifier, EAN, pack size, availability, and price. On supported cart pages, it requests the current checkout state from the same zooplus shop and uses item identifiers, quantities, and item types to compare the basket. The checkout response may contain additional information; ZooRoam selects the fields needed for the comparison.

ZooRoam stores your enabled-shop preferences and shipping country locally. The shipping country is used locally to calculate shopping plans with packaged delivery tariffs; it is not sent to shops or the ECB. It temporarily caches product identifiers, matching variants, prices, and links in Chrome's session storage to reduce repeat requests.

## Data sharing

To find matching products, ZooRoam sends product EANs to enabled zooplus or zoohit shops and requests their product pages over HTTPS. The shops receive ordinary connection information, such as your IP address. The cart-state request is made to the shop you are visiting and uses your existing same-site session. ZooRoam also requests European Central Bank exchange rates over HTTPS; the ECB receives ordinary connection information, but not your basket.

These third parties handle requests under their own privacy policies. ZooRoam does not send comparison data to a ZooRoam-operated server, sell user data, or use it for advertising.

## Retention and control

Country preferences remain in local extension storage until you change them or remove the extension. Cached product and price data is reused for at most 10 minutes; expired entries can remain in session storage until later cleanup. ZooRoam clears its cache when all supported zooplus and zoohit tabs close. Chrome also clears session storage when the extension is removed or reloaded, or the browser restarts.

You can disable countries in ZooRoam's settings or remove the extension to delete its local storage. ZooRoam does not transfer or modify your cart.

## Limited use

ZooRoam's use and transfer of information will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including its Limited Use requirements.

## Contact

For privacy questions, [open an issue](https://github.com/onexey/ZooRoam/issues). Issues are public; do not include sensitive information.
