import { createFileRoute } from "@tanstack/react-router";

import { GameApp } from "@/components/game/GameApp";

const TITLE = "Supercar Highway Dash — Torqen Studio";
const DESCRIPTION = "Corra na rodovia, fuja da polícia e conquiste supercarros na garagem.";

export const Route = createFileRoute("/")({
  // The game reads the window size and draws with WebGL from its first render.
  ssr: false,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: GameApp,
});
