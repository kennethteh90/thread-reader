"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type ReaderPhase = "idle" | "loading" | "ready" | "error";

const THREADS_URL_PATTERN = /https?:\/\/(?:www\.)?threads\.(?:com|net)\/[^\s<]+/i;

function findThreadsUrl(value: string) {
  const match = value.trim().match(THREADS_URL_PATTERN);
  return (match?.[0] ?? value.trim()).replace(/[),.;!?]+$/, "");
}

function friendlyError(message?: string) {
  if (message?.includes("private") || message?.includes("available")) {
    return message;
  }
  return "That post could not be loaded. Check that it is a public Threads post and try again.";
}

export function ThreadReader() {
  const [input, setInput] = useState("");
  const [phase, setPhase] = useState<ReaderPhase>("idle");
  const [embedHtml, setEmbedHtml] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const embedRef = useRef<HTMLDivElement>(null);
  const initialLoad = useRef(false);

  async function loadPost(rawValue: string) {
    const url = findThreadsUrl(rawValue);

    setInput(url);
    setPhase("loading");
    setError("");
    setEmbedHtml("");
    setCopied(false);

    try {
      const response = await fetch(`/api/oembed?url=${encodeURIComponent(url)}`);
      const payload = (await response.json()) as {
        html?: string;
        sourceUrl?: string;
        error?: string;
      };

      if (!response.ok || !payload.html || !payload.sourceUrl) {
        throw new Error(payload.error);
      }

      setEmbedHtml(payload.html);
      setSourceUrl(payload.sourceUrl);
      setPhase("ready");

      const readerUrl = new URL(window.location.href);
      readerUrl.search = "";
      readerUrl.searchParams.set("url", payload.sourceUrl);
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
    const sharedUrl = new URLSearchParams(window.location.search).get("url");
    if (sharedUrl) void loadPost(sharedUrl);
  }, []);

  useEffect(() => {
    if (!embedHtml || !embedRef.current) return;

    document.getElementById("threads-reader-embed-script")?.remove();
    const script = document.createElement("script");
    script.id = "threads-reader-embed-script";
    script.async = true;
    script.src = "https://www.threads.com/embed.js";
    embedRef.current.appendChild(script);
  }, [embedHtml]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadPost(input);
  }

  async function pasteFromClipboard() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      const url = findThreadsUrl(clipboardText);
      setInput(url);
      if (url) void loadPost(url);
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

  return (
    <main className="site-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Thread Reader home">
          <span className="brand-mark" aria-hidden="true">@</span>
          <span>Thread Reader</span>
        </a>
        <span className="privacy-note"><span aria-hidden="true" /> Nothing saved</span>
      </header>

      <section className="hero" aria-labelledby="reader-title">
        <p className="eyebrow">A quieter way into Threads</p>
        <h1 id="reader-title">Read the post.<br />Skip the detour.</h1>
        <p className="lede">
          Paste a public Threads link to open the post in a focused reader—no app install, no account required.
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
              {phase === "loading" ? "Opening…" : "Read post"}
            </button>
          </div>
        </form>

        <div className="trust-row" aria-label="Reader details">
          <span>Public posts only</span>
          <span>Official embed</span>
          <span>No login</span>
        </div>
      </section>

      <section className="reader-section" aria-live="polite" aria-busy={phase === "loading"}>
        <div className="section-rule">
          <span>{phase === "ready" ? "Now reading" : "Reader"}</span>
          <span className="rule-line" />
          <span>{phase === "ready" ? "Public post" : "Ready when you are"}</span>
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
              <p className="empty-kicker">One link. One post.</p>
              <h2>Your reading space is clear.</h2>
              <p>Copy a link from a message, paste it above, and the public post will appear here.</p>
            </div>
          </div>
        )}

        {phase === "loading" && (
          <div className="loading-state" role="status">
            <span className="loading-dot" aria-hidden="true" />
            <span>Fetching the public post…</span>
          </div>
        )}

        {phase === "error" && (
          <div className="error-state" role="alert">
            <span className="error-mark" aria-hidden="true">!</span>
            <div>
              <h2>We couldn’t open that link.</h2>
              <p>{error}</p>
            </div>
          </div>
        )}

        {phase === "ready" && (
          <div className="post-layout">
            <article className="post-frame">
              <div className="frame-toolbar">
                <span className="source-domain">threads.com</span>
                <button type="button" onClick={copyReaderLink}>{copied ? "Copied" : "Copy reader link"}</button>
              </div>
              <div
                className="embed-stage"
                ref={embedRef}
                dangerouslySetInnerHTML={{ __html: embedHtml }}
              />
            </article>

            <aside className="reader-aside">
              <span className="aside-number">01</span>
              <h2>Just the public post.</h2>
              <p>The content comes from Threads’ official embed. Private, deleted, age-restricted, or region-limited posts won’t load here.</p>
              <a href={sourceUrl} target="_blank" rel="noreferrer">Open original <span aria-hidden="true">↗</span></a>
            </aside>
          </div>
        )}
      </section>

      <footer>
        <span>Thread Reader</span>
        <span>Independent utility · Not affiliated with Meta</span>
      </footer>
    </main>
  );
}
