#!/usr/bin/env bash
set -euo pipefail

base="$(date -u +%Y.%-m.%-d)"
tags="$(git tag --list "v${base}.*")"
manifest_version="$(node -p 'require("./manifest.json").version')"
node - "$base" "$manifest_version" <<'NODE'
const base = process.argv[2].split(".").map(Number);
const source = process.argv[3].split(".").map(Number);
for (let i = 0; i < 3; i++) {
  if (source[i] < base[i]) break;
  if (source[i] > base[i]) throw new Error("Source manifest date is later than the UTC release date");
}
NODE
highest=-1
if [[ "$manifest_version" == "$base."* ]]; then
  revision="${manifest_version#"$base."}"
  if [[ "$revision" =~ ^(0|[1-9][0-9]*)$ ]] && ((${#revision} <= 5 && revision <= 65535)); then
    highest="$revision"
  fi
fi
while IFS= read -r tag; do
  revision="${tag#"v${base}."}"
  if [[ "$revision" =~ ^(0|[1-9][0-9]*)$ ]] &&
      ((${#revision} <= 5 && revision <= 65535 && revision > highest)); then
    highest="$revision"
  fi
done <<< "$tags"

if ((highest == 65535)); then
  echo "error: no Chrome-compatible revisions remain for $base" >&2
  exit 1
fi
echo "${base}.$((highest + 1))"
