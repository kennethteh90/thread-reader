import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <title>Thread Reader — Read the full thread, skip the app</title>
        <meta
          name="description"
          content="Read public Threads posts and the author’s full continuation chain without the app popup."
        />
        <meta name="application-name" content="Thread Reader" />
        <meta name="theme-color" content="#f3efe4" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Thread Reader" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="icon" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/icon-192.png" />
        <meta property="og:title" content="Thread Reader" />
        <meta property="og:description" content="Read the full author thread. Skip the app popup." />
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://thread-reader.kennethteh90.workers.dev/" />
        <meta property="og:image" content="https://thread-reader.kennethteh90.workers.dev/og.png" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Thread Reader" />
        <meta name="twitter:description" content="Read the full author thread. Skip the app popup." />
        <meta name="twitter:image" content="https://thread-reader.kennethteh90.workers.dev/og.png" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable}`}>
        {children}
      </body>
    </html>
  );
}
