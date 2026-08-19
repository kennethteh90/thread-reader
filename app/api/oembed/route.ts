import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = new Set([
  "threads.com",
  "www.threads.com",
  "threads.net",
  "www.threads.net",
]);

const POST_PATH = /^\/(?:@[A-Za-z0-9._]+\/post|t)\/[A-Za-z0-9_-]+\/?$/;

function normalizeThreadsUrl(value: string | null) {
  if (!value) throw new Error("Paste a Threads post link to continue.");

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("That does not look like a complete Threads link.");
  }

  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase()) || !POST_PATH.test(url.pathname)) {
    throw new Error("Please use a public Threads post link, not a profile or feed link.");
  }

  url.protocol = "https:";
  url.hostname = "www.threads.com";
  url.port = "";
  url.search = "";
  url.hash = "";
  return url.toString();
}

function stripScripts(html: string) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

export async function GET(request: NextRequest) {
  let sourceUrl: string;
  try {
    sourceUrl = normalizeThreadsUrl(request.nextUrl.searchParams.get("url"));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid Threads link." },
      { status: 400 },
    );
  }

  const endpoint = new URL("https://graph.threads.com/oembed");
  endpoint.searchParams.set("url", sourceUrl);

  try {
    const response = await fetch(endpoint, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: "This post may be private, deleted, restricted, or temporarily unavailable." },
        { status: response.status === 404 ? 404 : 502 },
      );
    }

    const payload = (await response.json()) as { html?: unknown };
    if (typeof payload.html !== "string" || payload.html.length > 20_000) {
      throw new Error("Unexpected response from Threads");
    }

    return NextResponse.json(
      { html: stripScripts(payload.html), sourceUrl },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Threads did not respond. Please try this link again in a moment." },
      { status: 502 },
    );
  }
}
