const MAX_SIDE = 512;
/** A smaller GIF keeps its animation; a larger one is flattened like any other picture. */
const MAX_GIF_BYTES = 1024 * 1024;

export function fitWithin(width: number, height: number, max = MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const readDataUrl = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

/** The picture as a `data:` URL the server accepts, at most 512px a side. Null if it cannot be read. */
export async function prepareAvatar(file: File): Promise<string | null> {
  try {
    if (file.type === "image/gif" && file.size <= MAX_GIF_BYTES) return await readDataUrl(file);
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    Object.assign(canvas, fitWithin(bitmap.width, bitmap.height));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const webp = canvas.toDataURL("image/webp", 0.85);
    if (webp.startsWith("data:image/webp")) return webp;
    // No WebP encoder: JPEG has no transparency, so put white behind the picture
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    return null;
  }
}
