import {
  pushSubscriptionInputSchema,
  type PushSubscriptionInput,
} from "../features/notifications/push-contracts";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const ENVELOPE_VERSION = "v1";

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid base64url value.");
  const standard = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function decodeEncryptionKey(value: string): Uint8Array {
  const key = decodeBase64Url(value);
  if (key.byteLength !== 32) throw new Error("Push subscription encryption key must be 32 bytes.");
  return key;
}

async function importEncryptionKey(
  value: string,
  usages: Array<"encrypt" | "decrypt">,
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(decodeEncryptionKey(value)),
    { name: "AES-GCM" },
    false,
    usages,
  );
}

/** Hashes an endpoint so the database and logs never need the endpoint URL itself. */
export async function hashPushEndpoint(endpoint: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(endpoint)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** AES-GCM envelope encryption for the endpoint and browser key material. */
export async function encryptPushSubscription(
  subscription: PushSubscriptionInput,
  encryptionKey: string,
): Promise<string> {
  const key = await importEncryptionKey(encryptionKey, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(subscription));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(plaintext),
    ),
  );
  return `${ENVELOPE_VERSION}.${encodeBase64Url(iv)}.${encodeBase64Url(ciphertext)}`;
}

/** Decrypts only in trusted server/worker code; callers must not return this value to the browser. */
export async function decryptPushSubscription(
  envelope: string,
  encryptionKey: string,
): Promise<PushSubscriptionInput> {
  if (envelope.length > 8192) throw new Error("Push subscription envelope is too large.");
  const [version, encodedIv, encodedCiphertext, extra] = envelope.split(".");
  if (version !== ENVELOPE_VERSION || !encodedIv || !encodedCiphertext || extra !== undefined) {
    throw new Error("Invalid push subscription envelope.");
  }
  const iv = decodeBase64Url(encodedIv);
  const ciphertext = decodeBase64Url(encodedCiphertext);
  if (iv.byteLength !== 12 || ciphertext.byteLength < 17) {
    throw new Error("Invalid push subscription envelope.");
  }
  const key = await importEncryptionKey(encryptionKey, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );
  const value: unknown = JSON.parse(decoder.decode(plaintext));
  return pushSubscriptionInputSchema.parse(value);
}
