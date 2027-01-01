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

## Game

- The game is three.js in plain ES modules under `public/game/`, loaded by `src/components/game/GameApp.tsx`; edit those files directly. Why: they came from the published build of the original game, so there is no other source.
- Before any change to the game, its rendering or its performance, small fixes included, read the `3d-game` skill when it is in your skill list. Why: flicker, freezes and lag in a three.js scene have causes that the obvious fix misses.
- `public/game/lobby-v1.js` cuts the driver's door out of each car model (`findDoorParts`), with per-car corrections in `DOOR_TUNE`; `public/game/access-rules.js` decides which cars skip the parking lot. Why: door and start fixes belong in these tables, not in the shared code.
- Models, sounds and images are asset pointers in `src/assets/game/`, and the game files use their URLs. Why: the media is too large for the repository.
- `public/game/lobby-world-v1.js` lays out the car park and `public/game/dealership-v1.js` builds the showroom; add static pieces through `zone(name).box/.geo` and repeated objects as instances. Why: merged and instanced geometry keeps the large lot at a few hundred draw calls.
- The glass front is a planar reflection: everything behind the glass plane belongs in the `building` or `behind` zone. Why: those zones are hidden while the mirror image is drawn.
