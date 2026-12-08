import { createFileRoute } from "@tanstack/react-router";
import { pingDb } from "@/lib/auth.server";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const ok = await pingDb().catch(() => false);
        return Response.json({ ok }, { status: ok ? 200 : 500 });
      },
    },
  },
});
