import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { argon2id, hash, verify, type HashOptions } from "argon2";
import type { AuthenticationPasswordHasher } from "@slopmissle/runtime";

export interface Argon2PasswordHasherOptions {
  memoryCost?: number;
  timeCost?: number;
  parallelism?: number;
  hashLength?: number;
}

export async function createArgon2PasswordHasher(
  options: Argon2PasswordHasherOptions = {},
): Promise<AuthenticationPasswordHasher> {
  const parameters: HashOptions = {
    type: argon2id,
    memoryCost: options.memoryCost ?? 19_456,
    timeCost: options.timeCost ?? 2,
    parallelism: options.parallelism ?? 1,
    hashLength: options.hashLength ?? 32,
  };
  const dummyHash = await hash(randomBytes(32), parameters);
  return {
    dummyHash,
    hash: (password) => hash(password, parameters),
    async verify(password, digest) {
      try {
        return await verify(digest, password);
      } catch {
        return false;
      }
    },
  };
}

export interface OidcTransactionPayload {
  providerId: string;
  redirectUri: string;
  codeVerifier: string;
  state: string;
  nonce: string;
  expiresAt: number;
}

export interface OidcTransactionCodec {
  encode(payload: OidcTransactionPayload): string;
  decode(value: string): OidcTransactionPayload | undefined;
}

export function createOidcTransactionCodec(key: Uint8Array): OidcTransactionCodec {
  if (key.byteLength !== 32) throw new RangeError("OIDC transaction key must contain exactly 32 bytes");
  const encryptionKey = Buffer.from(key);
  return {
    encode(payload) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
      cipher.setAAD(Buffer.from("slopmissle-oidc-transaction:v1"));
      const ciphertext = Buffer.concat([
        cipher.update(JSON.stringify(payload), "utf8"),
        cipher.final(),
      ]);
      return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
    },
    decode(value) {
      try {
        const [version, iv, tag, ciphertext, extra] = value.split(".");
        if (version !== "v1" || !iv || !tag || !ciphertext || extra) return undefined;
        const decodedIv = Buffer.from(iv, "base64url");
        const decodedTag = Buffer.from(tag, "base64url");
        const decodedCiphertext = Buffer.from(ciphertext, "base64url");
        if (decodedIv.toString("base64url") !== iv ||
          decodedTag.toString("base64url") !== tag ||
          decodedCiphertext.toString("base64url") !== ciphertext) return undefined;
        const decipher = createDecipheriv("aes-256-gcm", encryptionKey, decodedIv);
        decipher.setAAD(Buffer.from("slopmissle-oidc-transaction:v1"));
        decipher.setAuthTag(decodedTag);
        const plaintext = Buffer.concat([
          decipher.update(decodedCiphertext),
          decipher.final(),
        ]).toString("utf8");
        const payload = JSON.parse(plaintext) as Partial<OidcTransactionPayload>;
        return typeof payload.providerId === "string" &&
          typeof payload.redirectUri === "string" &&
          typeof payload.codeVerifier === "string" &&
          typeof payload.state === "string" &&
          typeof payload.nonce === "string" &&
          typeof payload.expiresAt === "number"
          ? payload as OidcTransactionPayload
          : undefined;
      } catch {
        return undefined;
      }
    },
  };
}
