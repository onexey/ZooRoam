const fs = require("node:fs");

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_URL = "https://chromewebstore.googleapis.com";

function compareVersions(left, right) {
  const valid = /^\d+(?:\.\d+){0,3}$/;
  if (!valid.test(left) || !valid.test(right)) throw new Error("Invalid extension version in store status");
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let i = 0; i < 4; i++) {
    const difference = (a[i] || 0) - (b[i] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

async function publish({ config, version, zip, fetchImpl = fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), log = console.log }) {
  for (const key of ["publisherId", "extensionId", "clientId", "clientSecret", "refreshToken"]) {
    if (!config[key]) throw new Error(`Missing Chrome Web Store configuration: ${key}`);
  }
  compareVersions(version, version);
  const item = `publishers/${encodeURIComponent(config.publisherId)}/items/${encodeURIComponent(config.extensionId)}`;
  let accessToken;

  async function request(url, options, label, retry = false) {
    for (let attempt = 0; attempt < (retry ? 3 : 1); attempt++) {
      let response;
      try {
        response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(30000) });
      } catch {
        if (retry && attempt < 2) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        throw new Error(`${label}: network request failed or timed out`);
      }
      if (!response.ok) {
        if (retry && (response.status === 429 || response.status >= 500) && attempt < 2) {
          await sleep(1000 * (attempt + 1));
          continue;
        }
        let detail = "";
        try {
          const body = await response.json();
          detail = typeof body.error === "string" ? body.error : body.error?.message || "";
        } catch {
          // An HTTP status is still useful if the server returned a non-JSON error.
        }
        if (typeof detail !== "string") detail = "";
        for (const secret of [config.clientId, config.clientSecret, config.refreshToken, accessToken]) {
          if (secret) detail = detail.split(secret).join("[redacted]");
        }
        detail = detail.replace(/[\r\n]/g, " ").slice(0, 300);
        throw new Error(`${label}: HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
      }
      try {
        return await response.json();
      } catch {
        throw new Error(`${label}: invalid JSON response`);
      }
    }
  }

  const token = await request(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token"
    })
  }, "OAuth token refresh", true);
  if (typeof token.access_token !== "string" || !token.access_token) throw new Error("OAuth token refresh: missing access token");
  accessToken = token.access_token;
  const headers = { Authorization: `Bearer ${accessToken}` };
  const fetchStatus = () => request(`${API_URL}/v2/${item}:fetchStatus`, { headers }, "Fetch item status", true);
  const submit = async () => {
    const result = await request(`${API_URL}/v2/${item}:publish`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ publishType: "DEFAULT_PUBLISH" })
    }, "Submit for review");
    if (!["PENDING_REVIEW", "PUBLISHED", "PUBLISHED_TO_TESTERS"].includes(result.state)) {
      throw new Error(`Unexpected submission state: ${result.state || "(missing)"}`);
    }
    if (result.warningInfo?.warnings?.length) log("Chrome Web Store returned warnings; check the Developer Dashboard.");
    if (result.state === "PUBLISHED_TO_TESTERS") log("The item is published to trusted testers, not publicly.");
    return result.state;
  };
  const status = await fetchStatus();
  if (status.takenDown) throw new Error("The item has been taken down; check the Developer Dashboard");
  if (status.warned) log("Chrome Web Store reports a policy warning; check the Developer Dashboard.");

  const published = status.publishedItemRevisionStatus;
  if (published) {
    const versions = (published.distributionChannels || []).map((channel) => channel.crxVersion).filter(Boolean);
    if (!versions.length) throw new Error("Published item status has no package version");
    if (versions.some((current) => compareVersions(current, version) >= 0)) {
      log(`Version ${version} or newer is already published.`);
      return "published";
    }
  }

  const submitted = status.submittedItemRevisionStatus;
  if (submitted) {
    if (submitted.state === "PENDING_REVIEW") {
      log("A submission is pending review; the latest release will be retried later.");
      return "deferred";
    }
    if (submitted.state === "STAGED") {
      await submit();
      log("Submitted the staged version for publishing; the latest release will be checked again later.");
      return "deferred";
    }
    if (submitted.state === "REJECTED") {
      const versions = (submitted.distributionChannels || []).map((channel) => channel.crxVersion).filter(Boolean);
      if (!versions.length || versions.some((current) => compareVersions(current, version) === 0)) {
        throw new Error("The submission was rejected; check the Developer Dashboard before releasing a new version");
      }
    } else if (!["CANCELLED", "PUBLISHED", "PUBLISHED_TO_TESTERS"].includes(submitted.state)) {
      throw new Error(`Unexpected submitted item state: ${submitted.state || "(missing)"}`);
    }
  }
  if (status.lastAsyncUploadState === "IN_PROGRESS") {
    log("A previous package upload is still processing; the latest release will be retried later.");
    return "deferred";
  }

  const uploaded = await request(`${API_URL}/upload/v2/${item}:upload`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/zip" },
    body: zip
  }, "Package upload");
  if (uploaded.uploadState === "SUCCEEDED" && !uploaded.crxVersion) {
    throw new Error("Package upload: missing package version");
  }
  if (uploaded.crxVersion && compareVersions(uploaded.crxVersion, version) !== 0) {
    throw new Error("Uploaded package version does not match the release version");
  }
  let uploadState = uploaded.uploadState;
  for (let attempt = 0; uploadState === "IN_PROGRESS" && attempt < 12; attempt++) {
    await sleep(5000);
    uploadState = (await fetchStatus()).lastAsyncUploadState;
  }
  if (uploadState !== "SUCCEEDED") throw new Error(`Package upload did not succeed: ${uploadState || "(missing state)"}`);

  const state = await submit();
  log(`Version ${version}: ${state}.`);
  return state;
}

if (require.main === module) {
  const [, , zipPath, version] = process.argv;
  if (!zipPath || !version) {
    console.error("Usage: node scripts/publish-cws.js <zip> <version>");
    process.exitCode = 1;
  } else {
    const config = {
      publisherId: process.env.CWS_PUBLISHER_ID,
      extensionId: process.env.CWS_EXTENSION_ID,
      clientId: process.env.CWS_CLIENT_ID,
      clientSecret: process.env.CWS_CLIENT_SECRET,
      refreshToken: process.env.CWS_REFRESH_TOKEN
    };
    Promise.resolve().then(() => publish({ config, version, zip: fs.readFileSync(zipPath) }))
      .catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
      });
  }
}

module.exports = { publish };
