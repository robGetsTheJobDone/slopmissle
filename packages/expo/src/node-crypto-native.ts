export function randomUUID(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  throw new Error("The native runtime does not provide crypto.randomUUID");
}

export function createHash(): never {
  throw new Error("Node hashing is unavailable in the native runtime");
}

export function createHmac(): never {
  throw new Error("Node HMAC is unavailable in the native runtime");
}

export function timingSafeEqual(): never {
  throw new Error("Node timing-safe comparison is unavailable in the native runtime");
}
