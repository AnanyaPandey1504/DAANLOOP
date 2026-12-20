const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_ORIGINAL_MB = 50;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 1600;

export async function compressDonationPhoto(file: File): Promise<File> {
  if (!file.size) throw new Error('Choose a photo that is not empty.');
  if (file.size > MAX_ORIGINAL_MB * 1024 * 1024) {
    throw new Error(`Choose a photo up to ${MAX_ORIGINAL_MB} MB.`);
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP photo.');
  }

  const image = new Image();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error('This photo could not be opened. Choose a different photo.');
    }

    // Match the stored image resolution and preserve the original aspect ratio.
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not process the photo.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    // Avoid inflating photos that are already compressed. Keep a quality floor
    // for very small originals where matching their size would lose detail.
    let smallest: Blob | undefined;
    for (const quality of [0.9, 0.82, 0.76]) {
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, 'image/jpeg', quality);
      });
      if (!blob?.size || blob.type !== 'image/jpeg' || blob.size > MAX_UPLOAD_BYTES) continue;
      if (!smallest || blob.size < smallest.size) smallest = blob;
      if (blob.size <= file.size) break;
    }
    if (!smallest) throw new Error('Could not compress the photo. Choose a different photo.');
    return new File([smallest], 'donation.jpg', { type: smallest.type });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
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
