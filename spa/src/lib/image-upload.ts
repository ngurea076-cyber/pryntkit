const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const SUPPORTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/heif"]);
const SUPPORTED_EXTENSIONS = /\.(jpe?g|png|webp|avif|heic|heif)$/i;

export function isSupportedImage(file: File): boolean {
  return SUPPORTED_TYPES.has(file.type.toLowerCase()) || SUPPORTED_EXTENSIONS.test(file.name);
}

export async function prepareImageUpload(
  file: File,
  options: { maxDimension: number; targetBytes: number; maxUploadBytes: number },
): Promise<File> {
  if (file.size > MAX_SOURCE_BYTES) throw new Error("This image is too large to upload. Choose an image under 30 MB.");
  if (!isSupportedImage(file)) throw new Error("Use a JPG, PNG, WebP, AVIF or HEIC image.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await loadImageBitmap(file);
  } catch {
    throw new Error("This image format could not be opened by your browser. Convert it to JPG, PNG or WebP and try again.");
  }

  try {
    let width = bitmap.width;
    let height = bitmap.height;
    const nativePhotoType = ["image/jpeg", "image/png", "image/webp"].includes(file.type.toLowerCase());
    if (nativePhotoType && file.size <= options.targetBytes && Math.max(width, height) <= options.maxDimension) {
      return file;
    }
    const scale = Math.min(1, options.maxDimension / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("This browser could not prepare the image.");

    let blob: Blob | undefined;
    for (let resizePass = 0; resizePass < 3; resizePass += 1) {
      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.82, 0.68]) {
        blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob((value) => value ? resolve(value) : reject(new Error("This browser could not prepare the image.")), "image/webp", quality);
        });
        if (blob.size <= options.targetBytes) break;
      }
      if (blob && blob.size <= options.targetBytes) break;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    if (!blob || blob.size > options.maxUploadBytes) throw new Error("This image is too large to upload. Try a smaller image.");
    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    const type = blob.type || "image/jpeg";
    const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
    return new File([blob], `${baseName}.${extension}`, { type, lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}

async function loadImageBitmap(file: File): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== "function") {
    throw new Error("This browser cannot prepare images for upload.");
  }
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Some browsers decode formats through HTMLImageElement only.
    }
  }

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image decoding is unavailable.");
    context.drawImage(image, 0, 0);
    return await createImageBitmap(canvas);
  } finally {
    URL.revokeObjectURL(source);
  }
}
