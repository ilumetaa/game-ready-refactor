import { createFileRoute } from "@tanstack/react-router";
import { getOrCreateSession, jsonHeaders, toPublicUser } from "@/lib/auth.server";

export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const session = await getOrCreateSession(request);
          return Response.json({ ok: true, user: toPublicUser(session.player) }, { headers: jsonHeaders(session.setCookie) });
        } catch (error) {
          console.error("Could not load player", error);
          return Response.json({ ok: false, error: "SERVER ERROR" }, { status: 500, headers: jsonHeaders() });
        }
      },
    },
  },
});
