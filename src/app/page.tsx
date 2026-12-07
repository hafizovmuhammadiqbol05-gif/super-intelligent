"use client";
import dynamic from "next/dynamic";

// The chat app reads browser-only state (theme, language, clipboard), so it renders on the client.
const Chat = dynamic(() => import("@/components/Chat"), { ssr: false });

export default function Home() {
  return <Chat />;
}
