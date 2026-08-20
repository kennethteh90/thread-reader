import type { Metadata } from "next";
import { headers } from "next/headers";
import { ThreadReader } from "./ThreadReader";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host?.startsWith("localhost") ? "http" : "https");
  const origin = host ? `${protocol}://${host}` : undefined;
  const socialImage = origin ? `${origin}/og.png` : undefined;

  return {
    title: "Thread Reader — Read the post, skip the detour",
    description:
      "Paste a public Threads link and read the author's full continuation chain in an app-free view.",
    openGraph: {
      title: "Thread Reader",
      description: "Read the full author thread. Skip the app popup.",
      type: "website",
      ...(origin ? { url: origin } : {}),
      ...(socialImage
        ? { images: [{ url: socialImage, width: 1200, height: 630 }] }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: "Thread Reader",
      description: "Read the full author thread. Skip the app popup.",
      ...(socialImage ? { images: [socialImage] } : {}),
    },
  };
}

export default function Home() {
  return <ThreadReader />;
}
