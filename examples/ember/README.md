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

Native draws gradients as their start colour (a fade from transparent uses its
end colour instead), eases nothing (a dragged card snaps back rather than
settling), and keeps the pinned tab bar in the flow.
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
