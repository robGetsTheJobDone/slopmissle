# Authentication

Authentication answers **who is making the request**. Authorization answers
**what that principal may do**. Slopmissle models these as separate layers: an
authentication boundary produces the same typed principal consumed by roles,
relationships, permissions, operation guards, and visibility predicates.

## Declaring the boundary

An application may declare one authentication boundary. It selects the
identity, one or more providers, and one session policy.

```slopmissle
identity User {
  claim email: string
  claim roles: string many
}

authentication AppAuth {
  principal User

  provider password EmailPassword {
    identifier email
    input email
    verifyIdentifier
    passwordReset
    minimumLength 12
    maximumLength 128
  }

  provider oidc Google {
    issuer "https://accounts.google.com"
    clientId "GOOGLE_CLIENT_ID"
    clientSecret "GOOGLE_CLIENT_SECRET"
    scopes "openid", "email", "profile"
    accountLinking explicit
  }

  session BrowserSession {
    transport cookie
    cookieName "slopmissle_session"
    sameSite lax
    idleTimeoutSeconds 604800
    absoluteTimeoutSeconds 2592000
    rotateOn login, privilegeChange, passwordChange
  }
}
```

The compiler rejects unknown or non-string password identifier claims,
non-HTTPS OIDC issuers, OIDC providers without the `openid` scope, duplicate
providers or scopes, colliding configuration keys, malformed cookie/bearer
settings, unsafe timeout ordering, and session policies that do not rotate on
login.

The emitted TypeScript exports `applicationAuthentication` plus literal unions
for all provider names. Client IDs and secrets are configuration-key names;
secret values never enter the application IR or generated source.

The generated frontend client includes `createApplicationAuthenticationClient`.
It exposes provider-named password and OIDC methods, keeps cookies in the
browser credential flow, and preserves bearer tokens only when bearer sessions
were explicitly selected. The generated OpenAPI document includes every
configured authentication route and its cookie or bearer security scheme.

## Runtime responsibilities

`createAuthenticationRuntime(manifest, adapters)` is provider-neutral. The host
supplies six narrow adapters:

- **Identity store:** password and external identities, principals, verification,
  and password updates. Identifier uniqueness must be enforced atomically.
- **Password hasher:** a memory-hard production password hash implementation and
  a valid dummy hash. Unknown users still take the hash-verification path.
- **Session store:** opaque, high-entropy credentials backed by server-side
  session records. It creates, resolves, touches, and revokes sessions.
- **One-time tokens:** single-use, expiring, purpose-bound verification and
  password-reset tokens.
- **Notifications:** delivery of verification and reset links without teaching
  the authentication core about an email vendor.
- **OIDC adapter:** discovery, authorization redirect construction, PKCE, state,
  nonce, callback validation, token exchange, and ID-token verification.

Password signup does not issue an authenticated session when identifier
verification is required. Password reset is deliberately enumeration-resistant:
an unknown identifier receives the same successful public response and no
notification. A successful reset revokes all of that user's sessions when the
session adapter supports user-wide revocation.

OIDC identities are keyed by the verified `(issuer, subject)` pair. Matching
email addresses are **not** linked automatically. Account linking remains an
explicit, authenticated operation so an untrusted or recycled email claim
cannot take over an existing account.

## HTTP/JSON routes

Passing `authentication: { runtime }` to the HTTP/JSON adapter installs these
routes under `/auth` by default:

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/auth/password/:provider/sign-up` | Create a password identity |
| POST | `/auth/password/:provider/sign-in` | Verify credentials and create a session |
| POST | `/auth/password/:provider/verify` | Consume an identifier-verification token |
| POST | `/auth/password/:provider/request-reset` | Request a reset without account disclosure |
| POST | `/auth/password/:provider/reset` | Consume a reset token and replace the password |
| POST | `/auth/oidc/:provider/start` | Start the host adapter's OIDC transaction |
| POST | `/auth/oidc/:provider/callback` | Complete the verified OIDC transaction |
| GET | `/auth/session` | Resolve the current principal or return `null` |
| POST | `/auth/sign-out` | Revoke the current session |

POST bodies use the transport envelope `{ "input": { ... } }`. Authentication
errors use stable codes and safe public messages.

For cookie sessions, successful authentication sets a `Secure`, `HttpOnly`,
`SameSite` cookie and never places the opaque credential in the JSON response.
For bearer sessions, the token is returned to the caller. Protected generated
routes automatically resolve either credential form and inject the resulting
principal. A custom transport `authenticate` hook still takes precedence when a
host needs a different authentication gateway.

## Relationship to authorization

Authentication establishes `principal.id`, global roles, scoped memberships,
and identity claims. It does not grant access by itself. Every protected
operation still identifies its authorization permission and resource, and list
visibility still compiles into storage-level predicates. Signing in changes an
anonymous request into an authenticated principal; the default authorization
effect remains deny.

Sensitive changes such as password replacement revoke sessions. Hosts should
also rotate or revoke sessions when privileges, ownership, or security-sensitive
identity claims change, following the declared `rotateOn` policy.

## Production Node adapters

`@slopmissle/auth-node` provides a concrete deployment stack:

- Argon2id password hashing with memory-hard defaults and a generated dummy hash;
- PostgreSQL identity, external-account, session, and one-time-token stores;
- SMTP verification and reset messages through Nodemailer;
- OIDC discovery and authorization-code validation through `openid-client`;
- PKCE S256, state, nonce, issuer, audience, signature, and ID-token validation;
- AES-256-GCM protected OIDC transactions with an exact redirect URI and expiry;
- a required host allowlist for every accepted OIDC redirect URI;
- migration and expired-record cleanup helpers.

Opaque session and one-time credentials are generated with 256 bits of
randomness. PostgreSQL stores only their SHA-256 digests. External accounts use
the verified issuer and subject as their primary key. Password identity creation
uses a database transaction and a unique `(provider, identifier)` constraint.

The restaurant example contains a complete bootstrap in
`examples/restaurant/authentication.node.ts`. It accepts an explicit environment
object, creates the PostgreSQL pool, applies the idempotent authentication
schema, configures SMTP and Google, and returns the authentication runtime plus
an orderly `close()` method.

Required deployment configuration:

| Setting | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `AUTH_OIDC_TRANSACTION_KEY` | Base64url-encoded 32-byte AES key |
| `GOOGLE_CLIENT_ID` | Google OIDC client ID |
| `GOOGLE_CLIENT_SECRET` | Google OIDC client secret |
| `SMTP_HOST`, `SMTP_PORT` | SMTP endpoint |
| `SMTP_USER`, `SMTP_PASSWORD` | SMTP credentials |
| `AUTH_EMAIL_FROM` | Verified sender address |
| `PUBLIC_APP_URL` | Public origin used in verification/reset links |

Generate `AUTH_OIDC_TRANSACTION_KEY` with a cryptographically secure secret
manager or 32 random bytes encoded as base64url. Keep it stable across instances
and rotations long enough for in-flight login transactions to finish. Never put
its value—or the Google and SMTP secrets—into Slopmissle source or generated IR.

Run `migratePostgresAuthentication(pool)` at deployment/startup and
`cleanupPostgresAuthentication(pool)` periodically. Migration is idempotent;
cleanup removes expired sessions and expired or consumed one-time tokens.
