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
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Access architecture
- Store membership roles in `user_roles`, never in profiles or editable user metadata; all privileged handlers verify the caller's active owner role before using the admin client.
- Keep opening-cost storage in `item_costs`; membership-checked staff projections may return purchase/landed costs and stock value, but never owner catalogue, contact, audit or profit/analytics data.

- Enforce entry creator/time immutability and per-type edit/archive permissions in database triggers as well as RLS; staff may change only their own entries (no time limit), plus the LR number on any sale through `stockbook_set_bill_lr`.

## Purchase accounting
- Write multi-line purchases and linked bills/payments through atomic membership-checked database RPCs; direct browser writes remain unavailable so allocation and staff windows cannot be bypassed.
- Replay inventory in effective-date order and keep sale cost snapshots owner-private and immutable. Later charges enter valuation at recording time and never change the cost of earlier sales.
- Profit does not read snapshots directly: `src/lib/stockbook-sale-cost.ts` recalculates every sale's cost from current records, so corrected purchase rates and opening costs reach past profit (owner's decision, Jan 2027). Snapshots are only the fallback. Keep it in step with `stockbook_inventory_replay_at`.
