# Ember

A swipe-to-match dating app described in one file, `app.slop`: tokens, data,
queries, mutations, events, three screens and navigation.

```sh
pnpm ember:web        # generate + start on http://127.0.0.1:4173
pnpm ember:expo       # generate the native app and start Expo
```

The native app talks to the API server in `generated-expo` (`pnpm --dir
examples/ember/generated-expo start`). Point a device at it with
`EXPO_PUBLIC_API_URL=http://<your-machine>:4173` when starting Expo; that server
also serves the logo and other design assets.

Native draws gradients as their start colour, eases nothing (a dragged card
snaps back rather than settling), and keeps the pinned tab bar in the flow.
The typeface falls back to the system font until Inter is bundled.

1. **Deck** — press *Invite the crowd* once, then drag a card right to like or left to pass, or
   use ↺ rewind · ✕ pass · ★ super like · ♥ like.
2. **Sparks** — everyone who had already liked you back. Tap an icebreaker.
3. **Chat** — the messages you sent, plus a composer.

Half of the demo crowd already likes you, so sparks appear quickly.

## Where the look comes from

- `designToken` / `designSystem` in `app.slop` set the palette, radii and spacing.
- Every `style "name"` in `app.slop` is a hook; `generated/src/styles.css` gives
  those names their appearance. That file is written once and then preserved.
- The card follows your finger through `--slopmissle-gesture-x`, which the web
  renderer sets on the gesture element while a drag is in progress.

If you change entities, delete `generated/.data/` before restarting: the demo
database is not migrated.

## Languages

Ember is written in English and also offered in Brazilian Portuguese. The
`EN` / `PT` buttons in the top bar switch; the choice is remembered, and a
first visit follows the browser's language.

- `localization` in `app.slop` lists the languages and the default.
- `translation Portuguese for "pt-BR"` gives every string in Portuguese, keyed
  by the English text. The compiler refuses a build with a line missing, and
  refuses a translation of text no screen says any more.
- Dates and money follow the active language.
- Translatability is a type. A component prop declared `text` (the top bar's
  tagline) takes words for a person and is translated; a `string` prop is
  data and is shown as stored, like a profile's bio. The compiler refuses a
  literal handed to a `string` prop that shows it, and refuses `text` used in
  a comparison or sent to an action.

## AI tools (MCP)

The running app serves a Model Context Protocol endpoint at `/mcp`. An AI
client can read the deck, swipe, rewind, list sparks, read the chat and send
a message; nothing else is reachable there.

- A query or action becomes a tool by adding an `mcp { description "…" }`
  block to it. The input schema comes from its parameters.
- `mcpServer` holds the name and the instructions an AI client is given.
- Each tool call runs through the same rules as the screens.

```sh
PORT=4391 pnpm --dir examples/ember/generated start
# then point an MCP client at http://127.0.0.1:4391/mcp
```

Use a port other than 4190 for MCP clients built on `fetch`: browsers and Node
refuse to connect to a short list of ports, and 4190 is on it.
