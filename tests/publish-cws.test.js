const test = require("node:test");
const assert = require("node:assert/strict");
const { publish } = require("../scripts/publish-cws");

const config = {
  publisherId: "publisher",
  extensionId: "extension",
  clientId: "client",
  clientSecret: "secret",
  refreshToken: "refresh"
};
const version = "2026.12.10.1";
const zip = Buffer.from("zip");

function mock(responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const response = responses.shift();
    assert.ok(response, `Unexpected request: ${url}`);
    if (response instanceof Error) throw response;
    return {
      ok: !response.status || response.status < 400,
      status: response.status || 200,
      json: async () => response.body
    };
  };
  return { calls, fetchImpl };
}

function run(responses) {
  const client = mock(responses);
  return {
    ...client,
    result: publish({ config, version, zip, fetchImpl: client.fetchImpl, sleep: async () => {}, log: () => {} })
  };
}

const token = { body: { access_token: "access" } };
const emptyStatus = { body: {} };

test("refreshes credentials, uploads the ZIP, and submits for automatic publication", async () => {
  const { calls, result } = run([
    token, emptyStatus,
    { body: { uploadState: "SUCCEEDED", crxVersion: version } },
    { body: { state: "PENDING_REVIEW" } }
  ]);
  assert.equal(await result, "PENDING_REVIEW");
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(calls[0].options.body.get("refresh_token"), "refresh");
  assert.equal(calls[1].url, "https://chromewebstore.googleapis.com/v2/publishers/publisher/items/extension:fetchStatus");
  assert.equal(calls[2].url, "https://chromewebstore.googleapis.com/upload/v2/publishers/publisher/items/extension:upload");
  assert.equal(calls[2].options.body, zip);
  assert.equal(calls[2].options.headers.Authorization, "Bearer access");
  assert.deepEqual(JSON.parse(calls[3].options.body), { publishType: "DEFAULT_PUBLISH" });
});

test("polls an asynchronous upload until it succeeds before submitting", async () => {
  const { calls, result } = run([
    token, emptyStatus, { body: { uploadState: "IN_PROGRESS" } },
    { body: { lastAsyncUploadState: "IN_PROGRESS" } },
    { body: { lastAsyncUploadState: "SUCCEEDED" } },
    { body: { state: "PENDING_REVIEW" } }
  ]);
  assert.equal(await result, "PENDING_REVIEW");
  assert.match(calls[4].url, /:fetchStatus$/);
  assert.match(calls[5].url, /:publish$/);
});

test("defers while another version is being reviewed or uploaded", async () => {
  for (const status of [
    { submittedItemRevisionStatus: { state: "PENDING_REVIEW" } },
    { lastAsyncUploadState: "IN_PROGRESS" }
  ]) {
    const { calls, result } = run([token, { body: status }]);
    assert.equal(await result, "deferred");
    assert.equal(calls.length, 2);
  }
});

test("publishes an existing staged submission before trying the latest release", async () => {
  const { calls, result } = run([
    token, { body: { submittedItemRevisionStatus: { state: "STAGED" } } },
    { body: { state: "PUBLISHED" } }
  ]);
  assert.equal(await result, "deferred");
  assert.match(calls[2].url, /:publish$/);
});

test("does not re-upload a published version or downgrade", async () => {
  for (const current of [version, "2026.12.11.0"]) {
    const { calls, result } = run([
      token, { body: { publishedItemRevisionStatus: { distributionChannels: [{ crxVersion: current }] } } }
    ]);
    assert.equal(await result, "published");
    assert.equal(calls.length, 2);
  }
});

test("fails explicitly for rejected, failed, malformed, or mismatched uploads", async () => {
  const cases = [
    [[token, { body: { submittedItemRevisionStatus: { state: "REJECTED", distributionChannels: [{ crxVersion: version }] } } }], /rejected/],
    [[token, emptyStatus, { body: { uploadState: "FAILED" } }], /upload did not succeed/],
    [[token, emptyStatus, { body: { uploadState: "SUCCEEDED" } }], /missing package version/],
    [[token, emptyStatus, { body: { uploadState: "SUCCEEDED", crxVersion: "2026.12.10.2" } }], /does not match/],
    [[token, emptyStatus, { body: { uploadState: "IN_PROGRESS" } }, { body: { lastAsyncUploadState: "FAILED" } }], /upload did not succeed/],
    [[token, emptyStatus, { body: { uploadState: "SUCCEEDED", crxVersion: version } }, { body: { state: "REJECTED" } }], /Unexpected submission state/]
  ];
  for (const [responses, error] of cases) await assert.rejects(run(responses).result, error);
});

test("retries transient status requests and does not expose credentials in HTTP errors", async () => {
  const { calls, result } = run([token, { status: 503 }, emptyStatus, { status: 403, body: { error: "secret refresh access" } }]);
  await assert.rejects(result, (error) => {
    assert.match(error.message, /Package upload: HTTP 403/);
    assert.doesNotMatch(error.message, /secret|refresh|access/);
    return true;
  });
  assert.equal(calls.length, 4);
});

test("stops polling an upload after a bounded number of attempts", async () => {
  const responses = [
    token, emptyStatus, { body: { uploadState: "IN_PROGRESS" } },
    ...Array.from({ length: 12 }, () => ({ body: { lastAsyncUploadState: "IN_PROGRESS" } }))
  ];
  const { calls, result } = run(responses);
  await assert.rejects(result, /IN_PROGRESS/);
  assert.equal(calls.length, 15);
});
