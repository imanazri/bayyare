import { PRODUCT_IMAGE, productImageMime } from "@shared/product-image";

/** A picture couldn't be turned into a product photo; the message is for the merchant. */
export class PhotoError extends Error {}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    // Applies the camera's EXIF rotation, so phone and tablet shots come out upright.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older Safari: fall back to an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * A picked or snapped picture → the product photo the API takes: centre-cropped to a 384 px
 * square, encoded as WebP (JPEG where the browser can't), and squeezed under the size cap.
 */
export async function photoFromFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new PhotoError("Pick a photo (JPEG, PNG, WebP or HEIC).");
  }
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new PhotoError("That photo couldn't be opened. Try another one.");
  }
  const w = source.width;
  const h = source.height;
  if (!w || !h) throw new PhotoError("That photo couldn't be opened. Try another one.");

  const side = Math.min(w, h);
  const size = PRODUCT_IMAGE.size;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoError("This browser can't prepare photos.");
  ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  if ("close" in source) source.close();

  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    let url = canvas.toDataURL("image/webp", quality);
    // Browsers that can't encode WebP hand back a PNG; use JPEG there instead.
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
    if (productImageMime(url) !== null) return url;
  }
  throw new PhotoError("That photo is too detailed to store. Try another one.");
}
