// Runs in the browser before upload.
// 1. iPhone photos (HEIC/HEIF) become normal JPEGs, because Claude can't read HEIC.
// 2. Big photos are shrunk to a sensible size: faster upload, same readability, cheaper.

const MAX_SIDE = 2400; // pixels on the longest side

function isHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

async function shrink(blob: Blob, name: string): Promise<File> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.88));
  if (!out) throw new Error("Couldn't process this photo.");
  return new File([out], name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
}

export async function prepareFile(file: File): Promise<File> {
  if (file.type === "application/pdf") return file;

  let blob: Blob = file;
  if (isHeic(file)) {
    const heic2any = (await import("heic2any")).default;
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
    blob = Array.isArray(converted) ? converted[0] : converted;
  }

  // Small photos and non-photo formats (PNG screenshots, WebP, GIF) only need shrinking if huge.
  try {
    return await shrink(blob, file.name);
  } catch {
    if (blob === file) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  }
}
