import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isSameOrigin, jsonHeaders, loginAccount } from "@/lib/auth.server";

const schema = z.object({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) });

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request)) return Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
        let input: unknown;
        try {
          input = JSON.parse(await request.text());
        } catch {
          return Response.json({ ok: false, error: "BAD REQUEST" }, { status: 400, headers: jsonHeaders() });
        }
        const parsed = schema.safeParse(input);
        if (!parsed.success) return Response.json({ ok: false, error: "ENTER EMAIL AND PASSWORD" }, { status: 400, headers: jsonHeaders() });
        try {
          const result = await loginAccount(request, parsed.data);
          if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: result.status, headers: jsonHeaders() });
          return Response.json({ ok: true, user: result.user }, { headers: jsonHeaders(result.cookie) });
        } catch (error) {
          console.error("Could not log in", error);
          return Response.json({ ok: false, error: "SERVER ERROR" }, { status: 500, headers: jsonHeaders() });
        }
      },
    },
  },
});
