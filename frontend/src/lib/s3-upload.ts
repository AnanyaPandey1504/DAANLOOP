const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateDonationPhoto(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return 'Upload a JPEG, PNG, or WebP photograph.';
  }
  if (file.size === 0) return 'Choose a photo that is not empty.';
  if (file.size > MAX_FILE_BYTES) {
    return 'Photograph must be 5 MB or smaller.';
  }
  return null;
}

export async function uploadToPresignedUrl(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  if (!res.ok) {
    throw new Error('Could not upload photograph to secure storage.');
  }
}
