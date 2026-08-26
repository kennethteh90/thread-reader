import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  assert.match(html, /Read a Threads conversation/);
  assert.match(html, /Author only/);
  assert.match(html, /Full conversation/);
  assert.match(html, /Why this site\?/);
  assert.doesNotMatch(html, /The whole author thread, minus the popup/);
  assert.doesNotMatch(html, /Official embed/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton|Your site is taking shape/i);

  const head = html.match(/<head>[\s\S]*?<\/head>/)?.[0] ?? "";
  assert.match(head, /<link rel="manifest" href="\/manifest\.json"/);
  assert.match(head, /<meta name="theme-color" content="#f3efe4"/);
});

test("moves the explanatory content to the About page", async () => {
  const response = await render("/about");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Threads is useful/);
  assert.match(html, /Nothing saved/);
  assert.match(html, /not affiliated with Meta or Threads/);
});

test("publishes an installable manifest with an Android share target", async () => {
  const manifest = JSON.parse(
    await readFile(new URL("../public/manifest.json", import.meta.url), "utf8"),
  );

  assert.equal(manifest.name, "Thread Reader");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.icons.some((icon) => icon.sizes === "192x192"), true);
  assert.equal(manifest.icons.some((icon) => icon.sizes === "512x512"), true);
  assert.equal(manifest.icons.some((icon) => icon.purpose === "maskable"), true);
  assert.equal(
    manifest.screenshots.some(
      (screenshot) => screenshot.sizes === "1280x720" && screenshot.form_factor === "wide",
    ),
    true,
  );
  assert.equal(
    manifest.screenshots.some(
      (screenshot) => screenshot.sizes === "390x844" && screenshot.form_factor === undefined,
    ),
    true,
  );
  assert.deepEqual(manifest.share_target, {
    action: "/",
    method: "GET",
    enctype: "application/x-www-form-urlencoded",
    params: { title: "title", text: "text", url: "url" },
  });
});

test("accepts a bare Threads URL and supports author-only or full conversation views", async () => {
  const sharedUrl =
    "https://www.threads.com/@sung.kim.mw/post/Dcc8neNFfZV/grok-bot-just-like-claude-team-the-cursor-team-also-shipped-grok-bot-with/?shem=discover&hpir=1&http_ref=tracking.";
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
                      code: "Dcc8neNFfZV",
                      caption: { text: "Root post" },
                      taken_at: 1700000000,
                      user: { username: "sung.kim.mw", full_name: "Sung Kim" },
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
                      user: { username: "sung.kim.mw", full_name: "Sung Kim" },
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
    const canonicalUrl = "https://www.threads.com/@sung.kim.mw/post/Dcc8neNFfZV";

    assert.equal(payload.sourceUrl, canonicalUrl);
    assert.equal(upstreamRequests[0].url.toString(), canonicalUrl);
    assert.equal(upstreamRequests[1].url.toString(), "https://www.threads.com/graphql/query");
    assert.deepEqual(payload.posts.map((post) => post.text), ["Root post", "Author continuation"]);

    const body = new URLSearchParams(upstreamRequests[1].init.body);
    assert.equal(body.get("fb_api_req_friendly_name"), "BarcelonaPostPageDirectQuery");
    assert.equal(JSON.parse(body.get("variables")).postID, "3971315566715991637");
    assert.equal(JSON.parse(body.get("variables")).sort_order, "TOP");

    const fullResponse = await render(
      `/api/thread?url=${encodeURIComponent(sharedUrl)}&mode=all`,
    );
    assert.equal(fullResponse.status, 200);
    const fullPayload = await fullResponse.json();
    assert.deepEqual(fullPayload.posts.map((post) => post.text), [
      "Root post",
      "Author continuation",
      "Someone else's reply",
    ]);
    const fullBody = new URLSearchParams(upstreamRequests[3].init.body);
    assert.equal(JSON.parse(fullBody.get("variables")).sort_order, "RECENT");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("extracts and resolves Google Discover's Source text into a Threads post", async () => {
  const googlePayload = "Source: Threads\n https://share.google/znhzrpHXOTLTx2jea";
  const canonicalUrl = "https://www.threads.com/@appleinsider/post/DcMAAxuoJjJ";
  const upstreamRequests = [];
  const originalFetch = globalThis.fetch;
  let graphqlAttempts = 0;

  globalThis.fetch = async (request) => {
    const url = new URL(String(request));
    upstreamRequests.push(url.toString());

    if (url.hostname === "share.google") {
      return new Response(null, {
        status: 302,
        headers: { location: "https://www.google.com/share.google?q=znhzrpHXOTLTx2jea" },
      });
    }
    if (url.hostname === "www.google.com") {
      return new Response(null, {
        status: 301,
        headers: {
          location:
            "https://www.threads.com/@appleinsider/post/DcMAAxuoJjJ/apple-leaked-products/?shem=discover",
        },
      });
    }
    if (url.pathname !== "/graphql/query") {
      return new Response(
        '<html>["LSD",[],{"token":"lsd-token"}] "_js_ig_did":{"value":"device-id"}</html>',
        { headers: { "set-cookie": "csrftoken=csrf-token; Path=/; Secure" } },
      );
    }

    graphqlAttempts += 1;
    if (graphqlAttempts === 1) {
      return new Response("Temporary upstream failure", { status: 503 });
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
                      pk: "google-root-id",
                      code: "DcMAAxuoJjJ",
                      caption: { text: "Resolved Google Discover post" },
                      user: { username: "appleinsider", full_name: "AppleInsider" },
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
    const response = await render(`/api/thread?url=${encodeURIComponent(googlePayload)}`);
    assert.equal(response.status, 200);
    const payload = await response.json();

    assert.equal(payload.sourceUrl, canonicalUrl);
    assert.equal(payload.posts[0].text, "Resolved Google Discover post");
    assert.equal(graphqlAttempts, 2);
    assert.deepEqual(upstreamRequests.slice(0, 3), [
      "https://share.google/znhzrpHXOTLTx2jea",
      "https://www.google.com/share.google?q=znhzrpHXOTLTx2jea",
      canonicalUrl,
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
