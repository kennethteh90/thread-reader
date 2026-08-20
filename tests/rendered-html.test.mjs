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
  assert.match(html, /Read the thread/);
  assert.match(html, /Skip the app/);
  assert.match(html, /Author continuations/);
  assert.doesNotMatch(html, /Official embed/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("loads and filters an author's continuation chain from a descriptive share URL", async () => {
  const sharedUrl =
    "https://www.threads.com/@githubprojects/post/DcI067um2pb/developers-have-starred-these-open-source-projects-more-than-times-from/?hpir=1&http_ref=tracking";
  const upstreamRequests = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (request, init) => {
    const url = new URL(String(request));
    upstreamRequests.push({ url, init });

    if (url.hostname === "www.threads.com" && url.pathname !== "/graphql/query") {
      return new Response(
        '<html>["LSD",[],{"token":"lsd-token"}] "_js_ig_did":{"value":"device-id"}</html>',
        { headers: { "set-cookie": "csrftoken=csrf-token; Path=/; Secure" } },
      );
    }

    return Response.json({
      data: {
        data: {
          edges: [
            {
              node: {
                thread_items: [
                  {
                    post: {
                      pk: "root-id",
                      code: "DcI067um2pb",
                      caption: { text: "Root post" },
                      taken_at: 1700000000,
                      user: { username: "githubprojects", full_name: "Github Projects" },
                    },
                  },
                ],
              },
            },
            {
              node: {
                thread_items: [
                  {
                    post: {
                      pk: "reply-id",
                      code: "reply-code",
                      caption: { text: "Author continuation" },
                      user: { username: "githubprojects", full_name: "Github Projects" },
                    },
                  },
                  {
                    post: {
                      pk: "unrelated-id",
                      code: "unrelated-code",
                      caption: { text: "Someone else's reply" },
                      user: { username: "someoneelse", full_name: "Someone Else" },
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    });
  };

  try {
    const response = await render(`/api/thread?url=${encodeURIComponent(sharedUrl)}`);
    assert.equal(response.status, 200);
    const payload = await response.json();
    const canonicalUrl = "https://www.threads.com/@githubprojects/post/DcI067um2pb";

    assert.equal(payload.sourceUrl, canonicalUrl);
    assert.equal(upstreamRequests[0].url.toString(), canonicalUrl);
    assert.equal(upstreamRequests[1].url.toString(), "https://www.threads.com/graphql/query");
    assert.deepEqual(payload.posts.map((post) => post.text), ["Root post", "Author continuation"]);

    const body = new URLSearchParams(upstreamRequests[1].init.body);
    assert.equal(body.get("fb_api_req_friendly_name"), "BarcelonaPostPageDirectQuery");
    assert.equal(JSON.parse(body.get("variables")).postID, "3965652220180654683");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
