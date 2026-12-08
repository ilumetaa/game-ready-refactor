import { createFileRoute } from "@tanstack/react-router";
import { clearSessionCookie, isSameOrigin, jsonHeaders, logout } from "@/lib/auth.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
        try {
          await logout(request);
          return Response.json({ ok: true }, { headers: jsonHeaders(clearSessionCookie(request)) });
        } catch (error) {
          console.error("Could not log out", error);
          return Response.json({ ok: false, error: "SERVER ERROR" }, { status: 500, headers: jsonHeaders() });
        }
      },
    },
  },
});
