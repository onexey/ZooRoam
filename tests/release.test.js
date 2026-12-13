const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const { randomInt } = require("node:crypto");
const { posix: path } = require("node:path");

function calver(tags, date = "2026.12.10") {
  const command = `
    date() { printf '%s\\n' '${date}'; }
    git() { printf '%s\\n' ${tags.map((tag) => `'${tag}'`).join(" ")}; }
    export -f date git
    exec scripts/calver.sh
  `;
  return execFileSync("bash", ["-c", command], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

test("chooses the next CalVer revision from matching tags, including gaps", () => {
  assert.equal(calver([]), "2026.12.10.1");
  assert.equal(calver(["v2026.12.10.0", "v2026.12.10.3", "v2026.12.10.02", "v2026.12.9.9"]), "2026.12.10.4");
  assert.throws(() => calver(["v2026.12.10.65535"]), /Command failed/);
  assert.throws(() => calver([], "2026.12.9"), /Command failed/);
});

test("packages only extension files with the release version", () => {
  const hadDist = fs.existsSync("dist");
  let version;
  let zip;
  do {
    version = `2026.12.10.${randomInt(1, 65536)}`;
    zip = `dist/zooroam-${version}.zip`;
  } while (fs.existsSync(zip));
  const sourceManifest = fs.readFileSync("manifest.json", "utf8");
  try {
    const output = execFileSync("scripts/package.sh", [version], { encoding: "utf8" }).trim();
    assert.equal(output, zip);
    const entries = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n").sort();
    const readEntry = (file) => execFileSync("unzip", ["-p", zip, file], { encoding: "utf8" });
    const assertPackaged = (file, referrer) => {
      assert.ok(entries.includes(file), `${referrer} references missing ZIP entry: ${file}`);
    };
    const assertRelativeEntry = (referrer, ref) => {
      assertPackaged(path.normalize(path.join(path.dirname(referrer), ref)), referrer);
    };

    const manifest = JSON.parse(readEntry("manifest.json"));
    assert.equal(manifest.version, version);
    const worker = manifest.background.service_worker;
    const optionsPage = manifest.options_ui.page;
    for (const file of [worker, optionsPage, ...manifest.content_scripts.flatMap(({ js = [], css = [] }) => [...js, ...css])]) {
      assertPackaged(file, "manifest.json");
    }
    for (const [, args] of readEntry(worker).matchAll(/\bimportScripts\(([^)]+)\)/g)) {
      for (const [, , ref] of args.matchAll(/(["'])([^"']+)\1/g)) assertRelativeEntry(worker, ref);
    }
    for (const [, , ref] of readEntry(optionsPage).matchAll(/<(?:script|link)\b[^>]*\s(?:src|href)=(["'])([^"']+)\1/g)) {
      assertRelativeEntry(optionsPage, ref);
    }

    assert.deepEqual(entries, [
      "icons/icon128.png", "icons/icon16.png", "icons/icon32.png", "icons/icon48.png",
      "manifest.json", "src/background/background.js",
      "src/content/content.js", "src/lib/basket.js", "src/lib/parser.js", "src/lib/shipping.js", "src/lib/shops.js",
      "src/options/options.css", "src/options/options.html", "src/options/options.js"
    ]);
    for (const [size, file] of Object.entries(manifest.icons)) {
      assertPackaged(file, "manifest.json");
      const image = execFileSync("unzip", ["-p", zip, file]);
      assert.equal(image.readUInt32BE(16), Number(size));
      assert.equal(image.readUInt32BE(20), Number(size));
    }
    assert.equal(fs.readFileSync("manifest.json", "utf8"), sourceManifest);
  } finally {
    if (fs.existsSync(zip)) fs.unlinkSync(zip);
    if (!hadDist && fs.existsSync("dist") && fs.readdirSync("dist").length === 0) fs.rmdirSync("dist");
  }
});

test("rejects malformed or invalid Chrome CalVer versions", () => {
  for (const version of ["2026.01.10.0", "2026.2.30.0", "2026.12.10.65536"]) {
    assert.throws(() => execFileSync("scripts/package.sh", [version], { stdio: "pipe" }));
  }
});
