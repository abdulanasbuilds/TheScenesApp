export const WEB_PUSH_APP_VARIABLES = Object.freeze([
  "PUSH_DELIVERY_ENABLED",
  "VAPID_PUBLIC_KEY",
  "PUSH_SUBSCRIPTION_ENCRYPTION_KEY",
]);

export const WEB_PUSH_DISPATCHER_VARIABLES = Object.freeze([
  ...WEB_PUSH_APP_VARIABLES,
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
]);

/** The app status surface reports only values required by the app Worker. */
export const WEB_PUSH_VARIABLES = WEB_PUSH_APP_VARIABLES;

export type WebPushConfiguration = Readonly<{
  state: "enabled" | "disabled" | "misconfigured";
  publicKey: string | null;
  missingVariables: readonly string[];
}>;

function disabled(): WebPushConfiguration {
  return Object.freeze({ state: "disabled", publicKey: null, missingVariables: [] });
}

function decodePublicKey(value: string): Uint8Array | null {
  const decoded = decodeBase64Url(value);
  return decoded?.byteLength === 65 && decoded[0] === 4 ? decoded : null;
}

function readAppConfiguration(
  source: Readonly<Record<string, string | undefined>>,
): WebPushConfiguration {
  const publicKey = source.VAPID_PUBLIC_KEY?.trim() ?? "";
  const encryptionKey = source.PUSH_SUBSCRIPTION_ENCRYPTION_KEY?.trim() ?? "";
  const enabled = source.PUSH_DELIVERY_ENABLED?.trim().toLowerCase() === "true";
  const anyConfigured = Boolean(publicKey || encryptionKey);
  if (!enabled && !anyConfigured) return disabled();

  const decodedPublic = decodePublicKey(publicKey);
  const decodedEncryption = decodeBase64Url(encryptionKey);
  const missingVariables = WEB_PUSH_APP_VARIABLES.filter((name) => {
    if (name === "PUSH_DELIVERY_ENABLED") return !enabled;
    return !source[name]?.trim();
  });
  const invalidNames = [...missingVariables];
  if (publicKey && !decodedPublic) invalidNames.push("VAPID_PUBLIC_KEY");
  if (encryptionKey && decodedEncryption?.byteLength !== 32) {
    invalidNames.push("PUSH_SUBSCRIPTION_ENCRYPTION_KEY");
  }
  if (!enabled || invalidNames.length > 0) {
    return Object.freeze({
      state: "misconfigured",
      publicKey: null,
      missingVariables: Object.freeze([...new Set(invalidNames)]),
    });
  }
  return Object.freeze({ state: "enabled", publicKey, missingVariables: [] });
}

/** App configuration deliberately excludes VAPID signing and database service-role secrets. */
export function resolveWebPushAppConfiguration(
  source: Readonly<Record<string, string | undefined>>,
): WebPushConfiguration {
  return readAppConfiguration(source);
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const standard = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Validate without returning any secret value or accepting a partial key configuration. */
export function resolveWebPushConfiguration(
  source: Readonly<Record<string, string | undefined>>,
): WebPushConfiguration {
  const publicKey = source.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = source.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = source.VAPID_SUBJECT?.trim() ?? "";
  const encryptionKey = source.PUSH_SUBSCRIPTION_ENCRYPTION_KEY?.trim() ?? "";
  const enabled = source.PUSH_DELIVERY_ENABLED?.trim().toLowerCase() === "true";
  const anyConfigured = [publicKey, privateKey, subject, encryptionKey].some(Boolean);
  const missingVariables = WEB_PUSH_DISPATCHER_VARIABLES.filter((name) => {
    if (name === "PUSH_DELIVERY_ENABLED") return !enabled;
    return !source[name]?.trim();
  });

  if (!enabled && !anyConfigured) return disabled();

  const decodedPublic = decodeBase64Url(publicKey);
  const decodedPrivate = decodeBase64Url(privateKey);
  const decodedEncryption = decodeBase64Url(encryptionKey);
  const subjectValid =
    /^mailto:[^\s<>@]+@[^\s<>@]+$/.test(subject) || /^https:\/\/[^\s<>]+$/.test(subject);
  const structurallyValid =
    decodedPublic?.byteLength === 65 &&
    decodedPublic[0] === 4 &&
    decodedPrivate?.byteLength === 32 &&
    decodedEncryption?.byteLength === 32 &&
    subjectValid;

  if (!enabled || missingVariables.length > 0 || !structurallyValid) {
    const invalidNames = [...missingVariables];
    if (publicKey && (decodedPublic?.byteLength !== 65 || decodedPublic?.[0] !== 4)) {
      invalidNames.push("VAPID_PUBLIC_KEY");
    }
    if (privateKey && decodedPrivate?.byteLength !== 32) invalidNames.push("VAPID_PRIVATE_KEY");
    if (encryptionKey && decodedEncryption?.byteLength !== 32) {
      invalidNames.push("PUSH_SUBSCRIPTION_ENCRYPTION_KEY");
    }
    if (subject && !subjectValid) invalidNames.push("VAPID_SUBJECT");
    return Object.freeze({
      state: "misconfigured",
      publicKey: null,
      missingVariables: Object.freeze([...new Set(invalidNames)]),
    });
  }

  return Object.freeze({ state: "enabled", publicKey, missingVariables: [] });
}
