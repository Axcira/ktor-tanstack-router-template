export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_EDGE = 1920;
export const MAX_IMAGES = 4;

export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= maxEdge) {
    return { width: Math.round(safeWidth), height: Math.round(safeHeight) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

type Decoded = {
  width: number;
  height: number;
  source: CanvasImageSource;
  close: () => void;
};

/** Resize and convert to WebP, or JPEG when the browser cannot encode WebP. */
export async function compressImage(file: Blob): Promise<Blob> {
  const decoded = await decodeImage(file);
  try {
    let size = fitWithin(decoded.width, decoded.height, MAX_IMAGE_EDGE);
    for (let attempt = 0; attempt < 6; attempt++) {
      const canvas = draw(decoded.source, size.width, size.height);
      const encoded = await encodeUnderLimit(canvas);
      if (encoded) return encoded;
      size = fitWithin(
        Math.round(size.width * 0.7),
        Math.round(size.height * 0.7),
        MAX_IMAGE_EDGE,
      );
    }
  } finally {
    decoded.close();
  }
  throw new Error("compress");
}

async function decodeImage(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        source: bitmap,
        close: () => bitmap.close(),
      };
    } catch {
      // Some browsers reject the source type. Fall through to an Image element.
    }
  }

  const url = URL.createObjectURL(file);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode"));
      img.src = url;
    });
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    source: img,
    close: () => URL.revokeObjectURL(url),
  };
}

function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function encodeUnderLimit(
  canvas: HTMLCanvasElement,
): Promise<Blob | null> {
  let quality = 0.82;
  let type = "image/webp";
  let blob = await canvasToBlob(canvas, type, quality);
  if (blob?.type !== "image/webp") {
    type = "image/jpeg";
    blob = await canvasToBlob(canvas, type, quality);
  }
  while (blob && blob.size > MAX_IMAGE_BYTES && quality > 0.45) {
    quality = Math.round((quality - 0.12) * 100) / 100;
    blob = await canvasToBlob(canvas, type, quality);
  }
  if (!blob || blob.size > MAX_IMAGE_BYTES) return null;
  return blob;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}
