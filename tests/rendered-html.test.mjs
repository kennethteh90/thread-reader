import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the finished Thread Reader", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Thread Reader/);
  assert.match(html, /Read the post/);
  assert.match(html, /Skip the detour/);
  assert.match(html, /Official embed/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("accepts descriptive Threads share URLs and uses the canonical post path", async () => {
  const sharedUrl =
    "https://www.threads.com/@githubprojects/post/DcI067um2pb/developers-have-starred-these-open-source-projects-more-than-times-from/?hpir=1&http_ref=tracking";
  let embedRequest;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (request) => {
    embedRequest = new URL(String(request));
    return Response.json({ html: "<blockquote>Public post</blockquote><script>load()</script>" });
  };

  try {
    const response = await render(`/api/oembed?url=${encodeURIComponent(sharedUrl)}`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    const canonicalUrl = "https://www.threads.com/@githubprojects/post/DcI067um2pb";

    assert.equal(payload.sourceUrl, canonicalUrl);
    assert.equal(embedRequest.searchParams.get("url"), canonicalUrl);
    assert.equal(payload.html, "<blockquote>Public post</blockquote>");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
