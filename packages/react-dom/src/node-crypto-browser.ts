const crypto_ = globalThis.crypto;

if (!crypto_) throw new Error("This browser does not provide Web Crypto");

export const randomUUID = (): `${string}-${string}-${string}-${string}-${string}` =>
  crypto_.randomUUID();

export const randomBytes = (size: number): Uint8Array =>
  crypto_.getRandomValues(new Uint8Array(size));

export function createHash(): never {
  throw new Error("Node hashing is unavailable in the browser runtime");
}

export function createHmac(): never {
  throw new Error("Node HMAC is unavailable in the browser runtime");
}

export function timingSafeEqual(): never {
  throw new Error("Node timing-safe comparison is unavailable in the browser runtime");
}
