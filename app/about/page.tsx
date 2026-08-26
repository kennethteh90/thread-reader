import Link from "next/link";

export default function About() {
  return (
    <main className="site-shell about-page">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Thread Reader home">
          <span className="brand-mark" aria-hidden="true">@</span>
          <span>Thread Reader</span>
        </Link>
        <nav className="topnav" aria-label="Main navigation">
          <Link href="/">Open reader</Link>
        </nav>
      </header>

      <article className="about-content">
        <p className="eyebrow">Why this site?</p>
        <h1>Threads is useful.<br />The mobile popup isn’t.</h1>
        <p className="about-lede">
          Thread Reader turns a public Threads link into a quiet, readable conversation—without requiring the Threads app or an account.
        </p>

        <div className="about-grid">
          <section>
            <span>01</span>
            <h2>Read what matters</h2>
            <p>Start with the post and its author’s continuation chain, or switch on the full public conversation when the replies are the useful part.</p>
          </section>
          <section>
            <span>02</span>
            <h2>Share straight to it</h2>
            <p>Install the site on Android and it can appear in your share sheet. Plain Threads links and Google Discover’s share.google links both work.</p>
          </section>
          <section>
            <span>03</span>
            <h2>Nothing saved</h2>
            <p>The reader fetches public post data when you ask for it. It does not require a login or store a history of the links you read.</p>
          </section>
        </div>

        <div className="about-note">
          <p>Thread Reader is an independent utility and is not affiliated with Meta or Threads.</p>
          <Link className="about-cta" href="/">Open the reader <span aria-hidden="true">→</span></Link>
        </div>
      </article>
    </main>
  );
}
