#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
version="${1:-$(scripts/calver.sh)}"

node - "$version" <<'NODE'
const version = process.argv[2];
const parts = version.split(".");
if (parts.length !== 4 || !parts.every((part) => /^(0|[1-9]\d*)$/.test(part) && Number(part) <= 65535) ||
    !/^\d{4}$/.test(parts[0])) {
  throw new Error("Invalid Chrome-compatible CalVer version");
}
const [year, month, day] = parts.map(Number);
const date = new Date(Date.UTC(year, month - 1, day));
if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
  throw new Error("Invalid CalVer date");
}
NODE

mkdir -p dist
zip_path="dist/zooroam-${version}.zip"
if [[ -e "$zip_path" ]]; then
  echo "error: $zip_path already exists" >&2
  exit 1
fi
staging="$(mktemp -d "$root/dist/staging.XXXXXXXX")"
files=(
  icons/icon16.png
  icons/icon32.png
  icons/icon48.png
  icons/icon128.png
  src/background/background.js
  src/content/content.js
  src/lib/basket.js
  src/lib/parser.js
  src/lib/shipping.js
  src/lib/shops.js
  src/options/options.css
  src/options/options.html
  src/options/options.js
)
cleanup() {
  rm -f -- "$staging/manifest.json" "${files[@]/#/$staging/}"
  for directory in icons src/background src/content src/lib src/options src; do
    if [[ -d "$staging/$directory" ]]; then rmdir "$staging/$directory"; fi
  done
  rmdir "$staging"
}
trap cleanup EXIT

mkdir -p "$staging/icons" "$staging/src/background" "$staging/src/content" "$staging/src/lib" "$staging/src/options"
for file in "${files[@]}"; do
  cp -- "$file" "$staging/$file"
done
node - "$version" "$staging/manifest.json" <<'NODE'
const fs = require("node:fs");
const manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
manifest.version = process.argv[2];
fs.writeFileSync(process.argv[3], `${JSON.stringify(manifest, null, 2)}\n`);
NODE

(cd "$staging" && zip -q "../zooroam-${version}.zip" manifest.json "${files[@]}")
echo "$zip_path"
