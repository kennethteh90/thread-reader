import { NextRequest, NextResponse } from "next/server";
import {
  consumeRateLimit,
  rateLimitHeaders,
  type RateLimitDecision,
} from "./rate-limit";

const ALLOWED_HOSTS = new Set([
  "threads.com",
  "www.threads.com",
  "threads.net",
  "www.threads.net",
]);
const THREADS_OR_GOOGLE_SHARE_URL =
  /https:\/\/(?:(?:www\.)?threads\.(?:com|net)|share\.google)\/[^\s<>\]]+/i;

const USERNAME = /^@[A-Za-z0-9._]+$/;
const SHORTCODE = /^[A-Za-z0-9_-]+$/;
const SHORTCODE_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const GRAPHQL_DOCUMENT_ID = "27618231264545766";
const THREADS_APP_ID = "238260118697367";
const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const UPSTREAM_ATTEMPTS = 3;
const MAX_INPUT_LENGTH = 4_096;
const MAX_THREADS_HTML_BYTES = 2 * 1_024 * 1_024;
const MAX_GRAPHQL_JSON_BYTES = 5 * 1_024 * 1_024;
const UPSTREAM_TIMEOUT_MS = 10_000;

const RELAY_FLAGS = [
  "BarcelonaHasPermalinkIndentation",
  "BarcelonaIsLoggedIn",
  "BarcelonaShouldShowFediverseM1Features",
  "BarcelonaHasPodcastV2Consumption",
  "BarcelonaHasPodcastV2Production",
  "BarcelonaHasCommunityPermalinkPivots",
  "BarcelonaHasInsightsV2M2",
  "BarcelonaHasDearAlgoConsumption",
  "BarcelonaHasEventBadge",
  "BarcelonaGenAIRepliesEnabled",
  "BarcelonaIsSearchDiscoveryEnabled",
  "BarcelonaHasCommunities",
  "BarcelonaHasGameScoreShare",
  "BarcelonaHasPublicViewCountCard",
  "BarcelonaHasCommunityEmojiUpdateCard",
  "BarcelonaHasCommunityEntityCard",
  "BarcelonaHasScorecardCommunity",
  "BarcelonaHasSportTeamAllegianceCard",
  "BarcelonaHasMusic",
  "BarcelonaHasNewspaperLinkStyle",
  "BarcelonaHasMessaging",
  "BarcelonaHasPodcastTranscriptConsumption",
  "BarcelonaShouldFulfillLightboxQuery",
  "BarcelonaHasViewerReplied",
  "BarcelonaHasPrivateRepliesDeprecation",
  "BarcelonaHasGhostPostEmojiActivation",
  "BarcelonaOptionalCookiesEnabled",
  "BarcelonaHasDearAlgoWebProduction",
  "BarcelonaHasWebFavicons",
  "BarcelonaIsCrawler",
  "BarcelonaHasCommunityTopContributors",
  "BarcelonaCanSeeSponsoredContent",
  "BarcelonaShouldShowFediverseM075Features",
  "BarcelonaIsInternalUser",
  "BarcelonaHasPostAuthorNotifControls",
  "BarcelonaHasInsightsV2",
  "BarcelonaHasCommunityNoteWriteEntrypoint",
] as const;

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

function text(value: unknown, maxLength = 10_000) {
  return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function safeUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 8_000) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : "";
  } catch {
    return "";
  }
}

function canonicalPostPath(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);

  if (
    parts.length >= 3 &&
    USERNAME.test(parts[0]) &&
    parts[1] === "post" &&
    SHORTCODE.test(parts[2])
  ) {
    return { path: `/${parts[0]}/post/${parts[2]}`, shortcode: parts[2] };
  }

  if (parts.length >= 2 && parts[0] === "t" && SHORTCODE.test(parts[1])) {
    return { path: `/t/${parts[1]}`, shortcode: parts[1] };
  }

  return null;
}

function hasUnsupportedControlCharacters(value: string) {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return (code <= 31 && code !== 9 && code !== 10 && code !== 13) || code === 127;
  });
}

function extractSharedUrl(value: string | null) {
  if (!value) throw new Error("Paste a Threads post link to continue.");
  if (value.length > MAX_INPUT_LENGTH) throw new Error("That shared link is too long.");
  if (hasUnsupportedControlCharacters(value)) {
    throw new Error("That shared link contains unsupported characters.");
  }
  const match = value.trim().match(THREADS_OR_GOOGLE_SHARE_URL);
  if (!match) throw new Error("That does not contain a Threads or Google shared link.");
  return match[0].replace(/[),.;!?]+$/, "");
}

function normalizeThreadsUrl(value: string) {

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("That does not look like a complete Threads link.");
  }

  const post = canonicalPostPath(url.pathname);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !ALLOWED_HOSTS.has(url.hostname.toLowerCase()) ||
    !post
  ) {
    throw new Error("Please use a public Threads post link, not a profile or feed link.");
  }

  url.protocol = "https:";
  url.hostname = "www.threads.com";
  url.port = "";
  url.pathname = post.path;
  url.search = "";
  url.hash = "";
  return { sourceUrl: url.toString(), shortcode: post.shortcode };
}

async function resolveSharedUrl(value: string | null) {
  const extracted = extractSharedUrl(value);
  const initialUrl = new URL(extracted);
  if (initialUrl.hostname.toLowerCase() !== "share.google") {
    return normalizeThreadsUrl(extracted);
  }
  if (
    initialUrl.protocol !== "https:" ||
    initialUrl.username ||
    initialUrl.password ||
    initialUrl.port
  ) {
    throw new Error("Please use a valid Google shared link.");
  }

  let currentUrl = initialUrl;
  for (let redirectCount = 0; redirectCount < 3; redirectCount += 1) {
    const response = await fetch(currentUrl, {
      headers: { Accept: "text/html", "User-Agent": DESKTOP_USER_AGENT },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    if (!location || response.status < 300 || response.status >= 400) break;

    const nextUrl = new URL(location, currentUrl);
    const nextHost = nextUrl.hostname.toLowerCase();
    if (ALLOWED_HOSTS.has(nextHost)) return normalizeThreadsUrl(nextUrl.toString());

    const isGoogleResolver =
      nextHost === "www.google.com" && nextUrl.pathname === "/share.google";
    if (!isGoogleResolver) break;
    currentUrl = nextUrl;
  }

  throw new Error("Google’s shared link did not lead to a public Threads post.");
}

function decodeShortcode(shortcode: string) {
  let value = 0n;
  for (const character of shortcode) {
    const digit = SHORTCODE_ALPHABET.indexOf(character);
    if (digit < 0) throw new Error("Invalid post ID");
    value = value * 64n + BigInt(digit);
  }
  return value.toString();
}

function extractCookie(headers: Headers, name: string) {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const combined = getSetCookie ? getSetCookie.call(headers).join(",") : headers.get("set-cookie") ?? "";
  return combined.match(new RegExp(`(?:^|[,;]\\s*)${name}=([^;,\\s]+)`))?.[1] ?? "";
}

function relayVariables(postID: string) {
  const variables: Record<string, string | number | boolean> = {
    postID,
    first: 50,
    filter_type: "all",
    // Use the same upstream conversation for both views. RECENT can omit
    // replies that Threads returns in TOP, including the author's continuation.
    sort_order: "TOP",
  };
  for (const flag of RELAY_FLAGS) {
    variables[`__relay_internal__pv__${flag}relayprovider`] = false;
  }
  return variables;
}

function firstCandidate(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.candidates)) return null;
  const candidates = value.candidates
    .filter(isRecord)
    .map((candidate) => ({
      url: safeUrl(candidate.url),
      width: number(candidate.width),
      height: number(candidate.height),
    }))
    .filter((candidate) => candidate.url)
    .sort((a, b) => b.width - a.width);
  return candidates[0] ?? null;
}

function normalizePost(raw: UnknownRecord) {
  const user = isRecord(raw.user) ? raw.user : {};
  const caption = isRecord(raw.caption) ? raw.caption : {};
  const appInfo = isRecord(raw.text_post_app_info) ? raw.text_post_app_info : {};
  const preview = isRecord(appInfo.link_preview_attachment)
    ? appInfo.link_preview_attachment
    : null;
  const directImage = firstCandidate(raw.image_versions2);
  const carousel = Array.isArray(raw.carousel_media) ? raw.carousel_media.filter(isRecord) : [];
  const images = [
    ...(directImage ? [directImage] : []),
    ...carousel.map((item) => firstCandidate(item.image_versions2)).filter(Boolean),
  ].slice(0, 10);
  const videoVersions = Array.isArray(raw.video_versions)
    ? raw.video_versions.filter(isRecord)
    : [];
  const video = videoVersions.map((item) => safeUrl(item.url)).find(Boolean) ?? "";
  const code = text(raw.code, 100);

  return {
    id: text(raw.pk, 100) || code,
    code,
    url: code ? `https://www.threads.com/@${text(user.username, 100)}/post/${code}` : "",
    text: text(caption.text),
    author: {
      username: text(user.username, 100),
      name: text(user.full_name, 200),
      avatarUrl: safeUrl(user.profile_pic_url),
    },
    publishedAt: number(raw.taken_at) || null,
    likeCount: number(raw.like_count),
    images,
    video: video ? { url: video, posterUrl: images[0]?.url ?? "" } : null,
    link: preview
      ? {
          url: safeUrl(preview.url),
          displayUrl: text(preview.display_url, 300),
          title: text(preview.title, 1_000),
          description: text(preview.description, 2_000),
          imageUrl: safeUrl(preview.image_url),
          faviconUrl: safeUrl(preview.favicon_url),
        }
      : null,
  };
}

function collectPosts(payload: unknown, shortcode: string, includeAll: boolean) {
  if (!isRecord(payload) || !isRecord(payload.data) || !isRecord(payload.data.data)) return [];
  const edges = payload.data.data.edges;
  if (!Array.isArray(edges)) return [];

  const rawPosts: UnknownRecord[] = [];
  for (const edge of edges.filter(isRecord)) {
    const node = isRecord(edge.node) ? edge.node : {};
    if (!Array.isArray(node.thread_items)) continue;
    for (const item of node.thread_items.filter(isRecord)) {
      if (isRecord(item.post)) rawPosts.push(item.post);
    }
  }

  const unique = Array.from(
    new Map(rawPosts.map((post) => [text(post.pk, 100) || text(post.code, 100), post])).values(),
  );
  const root = unique.find((post) => text(post.code, 100) === shortcode) ?? unique[0];
  if (!root || !isRecord(root.user)) return [];
  const author = text(root.user.username, 100).toLowerCase();
  if (!author) return [];

  const ordered = [root, ...unique.filter((post) => post !== root)];
  return ordered
    .filter(
      (post) =>
        includeAll ||
        (isRecord(post.user) && text(post.user.username, 100).toLowerCase() === author),
    )
    .map(normalizePost)
    .filter((post) => post.id && post.text);
}

function retryPause(attempt: number) {
  return new Promise((resolve) => setTimeout(resolve, 125 * (attempt + 1)));
}

async function readTextLimited(response: Response, maxBytes: number) {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel();
    throw new Error("Upstream response exceeded the allowed size");
  }
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let result = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        throw new Error("Upstream response exceeded the allowed size");
      }
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function json(
  body: unknown,
  status: number,
  decision?: RateLimitDecision,
  headers: Record<string, string> = {},
) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(decision ? rateLimitHeaders(decision) : {}),
      ...headers,
    },
  });
}

export async function GET(request: NextRequest) {
  let sourceUrl: string;
  let shortcode: string;
  let rateLimit: RateLimitDecision;

  try {
    rateLimit = await consumeRateLimit(request);
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "rate_limit_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return json({ error: "The reader is temporarily unavailable." }, 503);
  }

  if (!rateLimit.allowed) {
    return json(
      { error: "Too many requests. Please wait a minute and try again." },
      429,
      rateLimit,
      { "Retry-After": String(Math.max(1, rateLimit.resetAt - Math.floor(Date.now() / 1_000))) },
    );
  }

  const urlValues = request.nextUrl.searchParams.getAll("url");
  const modeValues = request.nextUrl.searchParams.getAll("mode");
  const mode = modeValues[0] ?? null;
  if (urlValues.length !== 1 || modeValues.length > 1 || (mode !== null && mode !== "all")) {
    return json({ error: "Use one Threads link and a valid conversation mode." }, 400, rateLimit);
  }
  const includeAll = mode === "all";

  try {
    ({ sourceUrl, shortcode } = await resolveSharedUrl(urlValues[0]));
  } catch (error) {
    return json(
      { error: error instanceof Error ? error.message : "Invalid Threads link." },
      400,
      rateLimit,
    );
  }

  try {
    let session: { csrf: string; lsd: string; igDid: string } | null = null;
    let pageStatus = 0;
    let pageFailure: unknown;

    for (let attempt = 0; attempt < UPSTREAM_ATTEMPTS; attempt += 1) {
      try {
        const pageResponse = await fetch(sourceUrl, {
          headers: { Accept: "text/html", "User-Agent": DESKTOP_USER_AGENT },
          redirect: "follow",
          cache: "no-store",
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        });
        pageStatus = pageResponse.status;

        if (pageResponse.ok) {
          const finalPageUrl = new URL(pageResponse.url || sourceUrl);
          if (!ALLOWED_HOSTS.has(finalPageUrl.hostname.toLowerCase())) {
            throw new Error("Threads redirected to an unexpected host");
          }
          const csrf = extractCookie(pageResponse.headers, "csrftoken");
          const html = await readTextLimited(pageResponse, MAX_THREADS_HTML_BYTES);
          const lsd = html.match(/\["LSD",\[\],\{"token":"([^"]+)"/)?.[1] ?? "";
          const igDid = html.match(/"(?:_js_)?ig_did":\{"value":"([^"]+)"/)?.[1] ?? "";
          if (csrf && lsd && igDid) {
            session = { csrf, lsd, igDid };
            break;
          }
          pageFailure = new Error("Missing anonymous Threads session");
        }
      } catch (caught) {
        pageFailure = caught;
      }

      if (pageStatus === 404 || attempt === UPSTREAM_ATTEMPTS - 1) break;
      await retryPause(attempt);
    }

    if (!session && pageStatus !== 200) {
      return json(
        { error: "This thread may be private, deleted, restricted, or temporarily unavailable." },
        pageStatus === 404 ? 404 : 502,
        rateLimit,
      );
    }
    if (!session) throw pageFailure ?? new Error("Missing anonymous Threads session");

    const { csrf, lsd, igDid } = session;

    const form = new URLSearchParams({
      lsd,
      fb_api_caller_class: "RelayModern",
      fb_api_req_friendly_name: "BarcelonaPostPageDirectQuery",
      variables: JSON.stringify(relayVariables(decodeShortcode(shortcode))),
      doc_id: GRAPHQL_DOCUMENT_ID,
    });
    let payload: unknown;
    let conversationFailure: unknown;
    for (let attempt = 0; attempt < UPSTREAM_ATTEMPTS; attempt += 1) {
      try {
        const graphqlResponse = await fetch("https://www.threads.com/graphql/query", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
            Cookie: `csrftoken=${csrf}; ig_did=${igDid}`,
            Origin: "https://www.threads.com",
            Referer: sourceUrl,
            "User-Agent": DESKTOP_USER_AGENT,
            "X-ASBD-ID": "129477",
            "X-CSRFToken": csrf,
            "X-FB-LSD": lsd,
            "X-IG-App-ID": THREADS_APP_ID,
          },
          body: form,
          cache: "no-store",
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        });

        if (graphqlResponse.ok) {
          const contentType = graphqlResponse.headers.get("content-type") ?? "";
          if (!contentType.toLowerCase().includes("application/json")) {
            throw new Error("Threads returned an unexpected response type");
          }
          const candidate: unknown = JSON.parse(
            await readTextLimited(graphqlResponse, MAX_GRAPHQL_JSON_BYTES),
          );
          if (isRecord(candidate) && isRecord(candidate.data) && isRecord(candidate.data.data)) {
            payload = candidate;
            break;
          }
        }
        conversationFailure = new Error("Threads conversation request failed");
      } catch (caught) {
        conversationFailure = caught;
      }

      if (attempt < UPSTREAM_ATTEMPTS - 1) await retryPause(attempt);
    }

    if (!payload) throw conversationFailure ?? new Error("Threads conversation request failed");
    const posts = collectPosts(payload, shortcode, includeAll);
    if (!posts.length) {
      return json(
        { error: "No public posts were found in this thread." },
        404,
        rateLimit,
      );
    }

    return json(
      { sourceUrl, posts },
      200,
      rateLimit,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "thread_reader_request_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return json(
      {
        error: "Threads changed or did not respond. Please try this link again in a moment.",
        ...(process.env.NODE_ENV === "development" && {
          detail: error instanceof Error ? error.message : "Unknown error",
        }),
      },
      502,
      rateLimit,
    );
  }
}
