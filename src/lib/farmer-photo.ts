const MAX_PROFILE_PHOTO_BYTES = 1024 * 1024;
const MAX_PROFILE_PHOTO_DIMENSION = 1280;
const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the selected photo."));
    };
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.readAsDataURL(blob);
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not compress the selected photo."));
      },
      "image/jpeg",
      quality
    );
  });
}

export async function readPhotoDataUrl(file: File): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    throw new Error("Choose a JPG, PNG, or WebP image.");
  }

  if (file.size <= MAX_PROFILE_PHOTO_BYTES) {
    return readAsDataUrl(file);
  }

  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = imageUrl;
    await image.decode();

    let width = Math.min(image.naturalWidth, MAX_PROFILE_PHOTO_DIMENSION);
    let height = Math.round(
      (image.naturalHeight * width) / image.naturalWidth
    );
    if (height > MAX_PROFILE_PHOTO_DIMENSION) {
      width = Math.round((width * MAX_PROFILE_PHOTO_DIMENSION) / height);
      height = MAX_PROFILE_PHOTO_DIMENSION;
    }

    const canvas = document.createElement("canvas");
    let quality = 0.84;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not process the selected photo.");

      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      const compressed = await canvasToBlob(canvas, quality);
      if (compressed.size <= MAX_PROFILE_PHOTO_BYTES) {
        return readAsDataUrl(compressed);
      }

      if (quality > 0.56) {
        quality -= 0.12;
      } else {
        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
        quality = 0.84;
      }
    }

    throw new Error("Unable to compress the photo to 1 MB or smaller.");
  } catch (error: unknown) {
    if (error instanceof Error && error.message) throw error;
    throw new Error("Could not read the selected photo.");
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}
