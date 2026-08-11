# Kindred

Kindred is the Tinder-style Slopmissle example. Its application source is entirely in `app.slop`: profiles, discovery, swipe gestures, mutual-like matching, messages, classified-field redaction, navigation, SQLite persistence, React DOM, and Expo Native.

From the repository root, start the generated web app:

```sh
pnpm tinder:web
```

Open <http://127.0.0.1:4173>. To exercise the complete match loop:

1. Open **Setup** and create profiles with handles `alex` and `jordan`.
2. Submit a positive swipe from `jordan` to `alex`.
3. Return to **Discover** and drag Jordan’s card right beyond 120px—or press **Like**.
4. Open **Matches**. The reciprocal query and conditional mutation will have created the match transactionally.

The card writes drag offset and velocity into local client state synchronously. Release evaluates its threshold and dispatches `RecordSwipe`; the mutation records the swipe, invokes the named `IsPositiveSwipe` predicate, queries the reciprocal direction, and creates a match only when both people liked each other.

Generate without starting:

```sh
pnpm generate:tinder
pnpm generate:tinder:expo
```

The generated directories are disposable outputs. `app.slop` remains the only product-specific application source.
