import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// The game needs WebGL and the DOM, so it only loads in the browser.
const GameApp = lazy(() => import("@/game/GameApp"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SMASHDOWN — Voxel Demolition & Multiplayer" },
      { name: "description", content: "Smash voxel worlds, drive vehicles, and join friends in chaotic multiplayer demolition rooms." },
      { property: "og:title", content: "SMASHDOWN — Voxel Demolition & Multiplayer" },
      { property: "og:description", content: "A playable voxel demolition sandbox with ragdolls, vehicles, shared maps, and PvP rooms." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Loading() {
  return <div className="flex min-h-screen items-center justify-center bg-background text-xs text-primary">LOADING SMASHDOWN...</div>;
}

function Index() {
  return (
    <ClientOnly fallback={<Loading />}>
      <Suspense fallback={<Loading />}>
        <GameApp />
      </Suspense>
    </ClientOnly>
  );
}
