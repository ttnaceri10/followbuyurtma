export const MAX_EVENT_IMAGE_BYTES = 256 * 1024;

export function parseEventImageData(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;

  const match = typeof value === "string"
    ? /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
    : null;
  if (!match || match[1].length % 4 !== 0) {
    throw new Error("Tadbir rasmi JPEG, PNG yoki WebP bo'lishi kerak");
  }

  let imageBytes;
  try {
    imageBytes = atob(match[1]);
  } catch {
    throw new Error("Tadbir rasmi formati noto'g'ri");
  }
  if (imageBytes.length > MAX_EVENT_IMAGE_BYTES) {
    throw new Error("Tadbir rasmi 256 KB dan oshmasligi kerak");
  }
  return value;
}
