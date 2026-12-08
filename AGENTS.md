<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## SMASHDOWN project rules
- Game code in `src/game/` is the user's and must not be changed in behaviour; it loads browser-only via `ClientOnly` + `React.lazy` in `src/routes/index.tsx` (WebGL/DOM at import).
- The game calls fixed URLs `/api/auth/{me,login,register,logout}` and `/api/mp`; these are server routes under `src/routes/api/` — keep those paths.
- Accounts are the game's own (scrypt + HttpOnly session cookie, `src/lib/auth.server.ts`), not Supabase Auth: guests must work with no sign-up.
- Room state is persisted in the database via `supabaseAdmin`; writes use optimistic version checks through the `sd_mp_save` RPC (no TCP Postgres on Workers, so no advisory-lock transactions).
- `scripts/*.mjs` are playtests against a running server (`BASE=http://localhost:8080`); `accounts.mjs` tail needs direct `pg` and is not runnable here.
