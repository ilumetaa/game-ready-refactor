import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { isSameOrigin, jsonHeaders, registerAccount, validUsername } from "@/lib/auth.server";

const schema = z.object({
  username: z.string().trim().min(3).max(14),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export const Route = createFileRoute("/api/auth/register")({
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
        if (!parsed.success) {
          return Response.json({ ok: false, error: "ENTER A VALID EMAIL, USERNAME AND PASSWORD (8+ CHARACTERS)" }, { status: 400, headers: jsonHeaders() });
        }
        if (!validUsername(parsed.data.username)) {
          return Response.json({ ok: false, error: "USERNAME: 3-14 LETTERS, NUMBERS, _ OR -" }, { status: 400, headers: jsonHeaders() });
        }
        try {
          const result = await registerAccount(request, parsed.data);
          if (!result.ok) return Response.json({ ok: false, error: result.error }, { status: result.status, headers: jsonHeaders() });
          return Response.json({ ok: true, user: result.user }, { headers: jsonHeaders(result.cookie) });
        } catch (error) {
          console.error("Could not register player", error);
          return Response.json({ ok: false, error: "SERVER ERROR" }, { status: 500, headers: jsonHeaders() });
        }
      },
    },
  },
});
