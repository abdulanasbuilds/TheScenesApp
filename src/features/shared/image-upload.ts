/**
 * Client-side image helpers shared by the profile and community-post uploaders.
 *
 * Phone cameras routinely produce 4–12 MB JPEG/HEIC files. Rather than rejecting them, this module
 * decodes the chosen file, downscales it to a sensible maximum edge and re-encodes it until it fits
 * comfortably under the 5 MB storage budget. Small images in an already-supported format are passed
 * through untouched (`readImageFile`) so we never recompress a good file.
 *
 * The server re-validates the declared content type and byte length before storing bytes, so these
 * helpers are convenience and quality control — not a security boundary.
 */

export const ACCEPTED_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/**
 * Browsers can decode more formats than the server stores. We accept the common ones and always
 * re-encode them to PNG/JPEG/WebP before upload.
 */
export const ACCEPTED_IMAGE_ACCEPT = [
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/heic",
  "image/heif",
].join(",");

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Longest edge (in pixels) kept when re-encoding. Large enough for retina, small enough to upload. */
const MAX_IMAGE_EDGE = 2048;
const IMAGE_FILE_EXTENSION = /\.(png|jpe?g|webp|gif|avif|bmp|heic|heif)$/i;

export type ImagePayload = Readonly<{ contentType: string; dataBase64: string }>;

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  // Some browsers/OS combinations report an empty MIME type for HEIC and other camera formats; fall
  // back to the extension so a valid photo is not silently rejected.
  return IMAGE_FILE_EXTENSION.test(file.name);
}

/** Return a user-facing error message when a file is not an acceptable image, otherwise null. */
export function validateImageFile(file: File): string | null {
  if (file.size === 0) return "That image file is empty.";
  if (file.type === "image/svg+xml") return "Use a photo or raster image, not an SVG.";
  if (!isImageFile(file)) return "Choose an image file such as JPG, PNG or WebP.";
  return null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const match = /^data:[^;]+;base64,(.*)$/.exec(result);
      if (!match) {
        reject(new Error("That image could not be encoded."));
        return;
      }
      resolve(match[1]);
    };
    reader.onerror = () => reject(new Error("That image could not be read."));
    reader.readAsDataURL(blob);
  });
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

type DecodableImage = ImageBitmap | HTMLImageElement;

async function decodeImage(file: File): Promise<DecodableImage> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the <img> decoder, which handles a few formats createImageBitmap rejects.
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(
        new Error(
          "This image format can't be read in this browser. Export it as JPG or PNG and try again.",
        ),
      );
    };
    image.src = url;
  });
}

function sourceSize(image: DecodableImage): { width: number; height: number } {
  if (image instanceof HTMLImageElement) {
    return { width: image.naturalWidth, height: image.naturalHeight };
  }
  return { width: image.width, height: image.height };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Re-encode an image through a canvas until the bytes fit the storage budget. Returns null when the
 * browser cannot produce a supported format or the image is too large to compress sensibly.
 */
async function compressImage(image: DecodableImage): Promise<ImagePayload | null> {
  const { width: sourceWidth, height: sourceHeight } = sourceSize(image);
  if (!sourceWidth || !sourceHeight) return null;

  const longestEdge = Math.max(sourceWidth, sourceHeight);
  let maxEdge = Math.min(MAX_IMAGE_EDGE, longestEdge);
  let quality = 0.9;

  for (let attempt = 0; attempt < 7; attempt += 1) {
    const scale = Math.min(1, maxEdge / longestEdge);
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;

    // Start with white so a transparent PNG does not turn black if we fall back to JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    let blob = await canvasToBlob(canvas, "image/webp", quality);
    if (!blob || blob.type !== "image/webp") {
      blob = await canvasToBlob(canvas, "image/jpeg", quality);
    }

    if (blob && blob.size <= MAX_IMAGE_BYTES) {
      return { contentType: blob.type, dataBase64: await blobToBase64(blob) };
    }

    if (quality > 0.65) {
      quality = Math.max(0.65, quality - 0.1);
    } else {
      maxEdge = Math.max(640, Math.round(maxEdge * 0.8));
    }
  }

  return null;
}

/**
 * Prepare any browser-decodable image for upload. Supported formats within budget pass through
 * unchanged; everything else is downscaled and re-encoded to fit under 5 MB.
 */
export async function prepareImageForUpload(file: File): Promise<ImagePayload> {
  const problem = validateImageFile(file);
  if (problem) throw new Error(problem);

  const alreadySupported = (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type);
  if (alreadySupported && file.size <= MAX_IMAGE_BYTES) {
    return readImageFile(file);
  }

  const decoded = await decodeImage(file);
  try {
    const payload = await compressImage(decoded);
    if (!payload) {
      throw new Error(
        "That image is still too large after compression. Try a smaller or simpler image.",
      );
    }
    return payload;
  } finally {
    if (typeof ImageBitmap !== "undefined" && decoded instanceof ImageBitmap) decoded.close();
  }
}
