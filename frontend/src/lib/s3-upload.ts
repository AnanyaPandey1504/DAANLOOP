
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB

export async function compressDonationPhoto(file: File): Promise<File> {
  if (file.size === 0) {
    throw new Error('Choose a photo that is not empty.');
  }

  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Original photo must be 20 MB or smaller.');
  }

  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please select a JPEG, PNG, or WebP photograph.');
  }

  let bitmap: ImageBitmap;

  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      'This photo format is not supported. Please select a JPEG, PNG, or WebP image.'
    );
  }

  try {
    const scale = Math.min(
      1,
      1600 / Math.max(bitmap.width, bitmap.height)
    );

    let width = Math.max(1, Math.round(bitmap.width * scale));
    let height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Could not process the photograph.');
    }

    const qualities = [0.85, 0.75, 0.65, 0.55, 0.45];

    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = width;
      canvas.height = height;

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);

      for (const quality of qualities) {
        const blob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', quality);
        });

        if (blob && blob.size > 0 && blob.size <= MAX_FILE_BYTES) {
          return new File(
            [blob],
            `donation-${Date.now()}.jpg`,
            { type: 'image/jpeg' }
          );
        }
      }

      width = Math.max(1, Math.round(width * 0.8));
      height = Math.max(1, Math.round(height * 0.8));
    }

    throw new Error(
      'Could not compress this photo below 5 MB. Please choose another photo.'
    );
  } finally {
    bitmap.close();
  }
}

export function validateDonationPhoto(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return 'Upload a JPEG, PNG, or WebP photograph.';
  }

  if (file.size === 0) {
    return 'Choose a photo that is not empty.';
  }

  if (file.size > MAX_FILE_BYTES) {
    return 'Photograph must be 5 MB or smaller.';
  }

  return null;
}

export async function uploadToPresignedUrl(
  uploadUrl: string,
  file: File,
  timeoutMs = 30_000
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error('Could not upload photograph to secure storage.');
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Photo upload timed out. Check your connection and try again.');
    }

    throw error;
  } finally {
    clearTimeout(timer);
  }
}
