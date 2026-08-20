import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = new Set([
  "threads.com",
  "www.threads.com",
  "threads.net",
  "www.threads.net",
]);

const USERNAME = /^@[A-Za-z0-9._]+$/;
const POST_ID = /^[A-Za-z0-9_-]+$/;

function canonicalPostPath(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);

  // Threads share links sometimes append an SEO description after the post ID.
  // Keep only the stable portion that the public embed endpoint expects.
  if (
    parts.length >= 3 &&
    USERNAME.test(parts[0]) &&
    parts[1] === "post" &&
    POST_ID.test(parts[2])
  ) {
    return `/${parts[0]}/post/${parts[2]}`;
  }

  if (parts.length >= 2 && parts[0] === "t" && POST_ID.test(parts[1])) {
    return `/t/${parts[1]}`;
  }

  return null;
}

function normalizeThreadsUrl(value: string | null) {
  if (!value) throw new Error("Paste a Threads post link to continue.");

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("That does not look like a complete Threads link.");
  }

  const canonicalPath = canonicalPostPath(url.pathname);
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase()) || !canonicalPath) {
    throw new Error("Please use a public Threads post link, not a profile or feed link.");
  }

  url.protocol = "https:";
  url.hostname = "www.threads.com";
  url.port = "";
  url.pathname = canonicalPath;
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
