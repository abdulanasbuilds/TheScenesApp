/**
 * Client-side image helpers shared by the profile and community-post uploaders.
 *
 * The browser reads the chosen file as a base64 data URL and hands the declared content type and
 * payload to a server function. This module performs only the cheap, user-facing checks (type and
 * size) so a bad file is rejected instantly; the server re-validates everything before storing bytes.
 */

export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const ACCEPTED_IMAGE_ACCEPT = ACCEPTED_IMAGE_TYPES.join(",");
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImagePayload = Readonly<{ contentType: string; dataBase64: string }>;

/** Return a user-facing error message when a file is not an acceptable image, otherwise null. */
export function validateImageFile(file: File): string | null {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "Use a PNG, JPEG or WebP image.";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "Keep images under 5 MB.";
  }
  if (file.size === 0) {
    return "That image file is empty.";
  }
  return null;
}

/** Read a file into the base64 payload the upload server functions expect. */
export function readImageFile(file: File): Promise<ImagePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const match = /^data:([^;]+);base64,(.*)$/.exec(result);
      if (!match) {
        reject(new Error("That file could not be read as an image."));
        return;
      }
      resolve({ contentType: match[1], dataBase64: match[2] });
    };
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}
