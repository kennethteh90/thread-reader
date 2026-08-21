"use client";
/* eslint-disable @next/next/no-img-element -- Threads media URLs are dynamic and short-lived. */

import { FormEvent, Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";

type ReaderPhase = "idle" | "loading" | "ready" | "error";

type ThreadPost = {
  id: string;
  code: string;
  url: string;
  text: string;
  author: { username: string; name: string; avatarUrl: string };
  publishedAt: number | null;
  likeCount: number;
  images: Array<{ url: string; width: number; height: number }>;
  video: { url: string; posterUrl: string } | null;
  link: {
    url: string;
    displayUrl: string;
    title: string;
    description: string;
    imageUrl: string;
    faviconUrl: string;
  } | null;
};

type ThreadPayload = { sourceUrl: string; posts: ThreadPost[] };

const READABLE_URL_PATTERN =
  /https?:\/\/(?:(?:www\.)?threads\.(?:com|net)|share\.google)\/[^\s<]+/i;
const URL_IN_TEXT = /(https?:\/\/[^\s]+)/g;

function findReadableUrl(value: string) {
  const match = value.trim().match(READABLE_URL_PATTERN);
  return (match?.[0] ?? value.trim()).replace(/[),.;!?]+$/, "");
}

function friendlyError(message?: string) {
  if (message?.includes("private") || message?.includes("public posts")) return message;
  if (message?.includes("Google")) return message;
  if (message?.includes("Threads changed")) return message;
  return "That thread could not be loaded. Check that it is public and try again.";
}

function postDate(timestamp: number | null) {
  if (!timestamp) return "";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp * 1000));
}

function linkedText(value: string) {
  return value.split(URL_IN_TEXT).map((part, index) => {
    if (!part.startsWith("http://") && !part.startsWith("https://")) {
      return <Fragment key={index}>{part}</Fragment>;
    }
    const href = part.replace(/[),.;!?]+$/, "");
    const suffix = part.slice(href.length);
    return (
      <Fragment key={index}>
        <a href={href} target="_blank" rel="noreferrer">{href}</a>{suffix}
      </Fragment>
    );
  });
}

function Media({ post }: { post: ThreadPost }) {
  if (post.video) {
    return (
      // Threads does not expose caption tracks in its public post response.
      // eslint-disable-next-line jsx-a11y/media-has-caption
      <video className="post-video" controls playsInline preload="metadata" poster={post.video.posterUrl || undefined}>
        <source src={post.video.url} />
      </video>
    );
  }
  if (!post.images.length) return null;

  return (
    <div className={`post-images ${post.images.length > 1 ? "post-images-grid" : ""}`}>
      {post.images.map((image, index) => (
        <img
          key={`${post.id}-${index}`}
          src={image.url}
          alt={index === 0 ? `Image attached to @${post.author.username}'s post` : "Additional attached image"}
          width={image.width || undefined}
          height={image.height || undefined}
          loading="lazy"
        />
      ))}
    </div>
  );
}

function LinkPreview({ link }: { link: NonNullable<ThreadPost["link"]> }) {
  if (!link.url) return null;
  return (
    <a className="link-preview" href={link.url} target="_blank" rel="noreferrer">
      {link.imageUrl && <img src={link.imageUrl} alt="" loading="lazy" />}
      <span className="preview-copy">
        <span className="preview-domain">
          {link.faviconUrl && <img src={link.faviconUrl} alt="" />}
          {link.displayUrl || "Linked page"}
        </span>
        {link.title && <strong>{link.title}</strong>}
        {link.description && <span>{link.description}</span>}
      </span>
    </a>
  );
}

function ThreadPostCard({ post, index, total }: { post: ThreadPost; index: number; total: number }) {
  return (
    <article className="thread-post">
      <div className="thread-rail" aria-hidden="true">
        {post.author.avatarUrl ? (
          <img src={post.author.avatarUrl} alt="" />
        ) : (
          <span>@</span>
        )}
        {index < total - 1 && <i />}
      </div>
      <div className="post-content">
        <header className="post-header">
          <div>
            <strong>{post.author.name || post.author.username}</strong>
            <span>@{post.author.username}</span>
          </div>
          <span className="post-index">{String(index + 1).padStart(2, "0")}</span>
        </header>
        <div className="post-text">{linkedText(post.text)}</div>
        <Media post={post} />
        {post.link && <LinkPreview link={post.link} />}
        <footer className="post-meta">
          {post.publishedAt && <time dateTime={new Date(post.publishedAt * 1000).toISOString()}>{postDate(post.publishedAt)}</time>}
          {post.likeCount > 0 && <span>{post.likeCount.toLocaleString()} likes</span>}
          {post.url && <a href={post.url} target="_blank" rel="noreferrer">Original ↗</a>}
        </footer>
      </div>
    </article>
  );
}

export function ThreadReader() {
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<ReaderPhase>("idle");
  const [thread, setThread] = useState<ThreadPayload | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const initialLoad = useRef(false);

  async function loadThread(rawValue: string) {
    const url = findReadableUrl(rawValue);

    setInput(url);
    setPhase("loading");
    setError("");
    setThread(null);
    setCopied(false);

    try {
      const response = await fetch(`/api/thread?url=${encodeURIComponent(url)}`);
      const payload = (await response.json()) as Partial<ThreadPayload> & { error?: string };

      if (!response.ok || !payload.posts?.length || !payload.sourceUrl) {
        throw new Error(payload.error);
      }

      const loadedThread = { posts: payload.posts, sourceUrl: payload.sourceUrl };
      setThread(loadedThread);
      setPhase("ready");

      const readerUrl = new URL(window.location.href);
      readerUrl.search = "";
      readerUrl.searchParams.set("url", loadedThread.sourceUrl);
      window.history.replaceState({}, "", readerUrl);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : undefined;
      setError(friendlyError(message));
      setPhase("error");
    }
  }

  useEffect(() => {
    if (initialLoad.current) return;
    initialLoad.current = true;
    const search = new URLSearchParams(window.location.search);
    const sharedValue = [search.get("url"), search.get("text"), search.get("title")]
      .filter(Boolean)
      .join(" ");
    if (sharedValue) window.setTimeout(() => void loadThread(sharedValue), 0);
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadThread(input);
  }

  async function pasteFromClipboard() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      const url = findReadableUrl(clipboardText);
      setInput(url);
      if (url) void loadThread(url);
    } catch {
      setError("Your browser blocked clipboard access. Press and hold the field to paste instead.");
      setPhase("error");
    }
  }

  async function copyReaderLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const postCount = thread?.posts.length ?? 0;

  return (
    <main className="site-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Thread Reader home">
          <span className="brand-mark" aria-hidden="true">@</span>
          <span>Thread Reader</span>
        </Link>
        <span className="privacy-note"><span aria-hidden="true" /> Nothing saved</span>
      </header>

      <section className="hero" aria-labelledby="reader-title">
        <p className="eyebrow">The whole author thread, minus the popup</p>
        <h1 id="reader-title">Read the thread.<br />Skip the app.</h1>
        <p className="lede">
          Paste a public Threads link to read the post and every continuation from its author—without an install prompt or account.
        </p>

        <form className="reader-form" onSubmit={submit}>
          <label htmlFor="threads-url">Threads post link</label>
          <div className="input-row">
            <span className="link-glyph" aria-hidden="true">↗</span>
            <input
              id="threads-url"
              name="url"
              type="url"
              inputMode="url"
              autoComplete="url"
              placeholder="https://www.threads.com/@…/post/…"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              required
            />
            <button className="paste-button" type="button" onClick={pasteFromClipboard}>Paste</button>
            <button className="read-button" type="submit" disabled={phase === "loading"}>
              {phase === "loading" ? "Opening…" : "Read thread"}
            </button>
          </div>
        </form>

        <div className="trust-row" aria-label="Reader details">
          <span>Public posts only</span>
          <span>Author continuations</span>
          <span>No login</span>
        </div>
      </section>

      <section className="reader-section" aria-live="polite" aria-busy={phase === "loading"}>
        <div className="section-rule">
          <span>{phase === "ready" ? "Now reading" : "Reader"}</span>
          <span className="rule-line" />
          <span>{phase === "ready" ? `${postCount} ${postCount === 1 ? "post" : "posts"}` : "Ready when you are"}</span>
        </div>

        {phase === "idle" && (
          <div className="empty-state">
            <div className="empty-card" aria-hidden="true">
              <div className="empty-avatar">@</div>
              <div className="empty-lines">
                <span /><span /><span /><span />
              </div>
            </div>
            <div>
              <p className="empty-kicker">One link. The full chain.</p>
              <h2>Your reading space is clear.</h2>
              <p>Paste a link above and the root post plus the author’s continuation replies will appear here.</p>
            </div>
          </div>
        )}

        {phase === "loading" && (
          <div className="loading-state" role="status">
            <span className="loading-dot" aria-hidden="true" />
            <span>Fetching the author’s public thread…</span>
          </div>
        )}

        {phase === "error" && (
          <div className="error-state" role="alert">
            <span className="error-mark" aria-hidden="true">!</span>
            <div>
              <h2>We couldn’t open that thread.</h2>
              <p>{error}</p>
            </div>
          </div>
        )}

        {phase === "ready" && thread && (
          <div className="post-layout">
            <article className="post-frame">
              <div className="frame-toolbar">
                <span className="source-domain">Full author thread · {postCount} {postCount === 1 ? "post" : "posts"}</span>
                <button type="button" onClick={copyReaderLink}>{copied ? "Copied" : "Copy reader link"}</button>
              </div>
              <div className="thread-stage">
                {thread.posts.map((post, index) => (
                  <ThreadPostCard key={post.id} post={post} index={index} total={postCount} />
                ))}
              </div>
            </article>

            <aside className="reader-aside">
              <span className="aside-number">{String(postCount).padStart(2, "0")}</span>
              <h2>The author’s full chain.</h2>
              <p>Replies from the original author are shown in order. Unrelated replies and Threads’ app-install screen stay out of the way.</p>
              <a href={thread.sourceUrl} target="_blank" rel="noreferrer">Open original <span aria-hidden="true">↗</span></a>
            </aside>
          </div>
        )}
      </section>

      <footer className="site-footer">
        <span>Thread Reader</span>
        <span>Independent utility · Not affiliated with Meta</span>
      </footer>
    </main>
  );
}
