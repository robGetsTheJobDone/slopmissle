# Ember

A swipe-to-match dating app described in one file, `app.slop`: tokens, data,
queries, mutations, events, three screens and navigation.

```sh
pnpm ember:web        # generate + start on http://127.0.0.1:4173
```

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
