const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateDonationPhoto(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return 'Upload a JPEG, PNG, or WebP photograph.';
  }
  if (file.size === 0) return 'Choose a photo that is not empty.';
  if (file.size > MAX_FILE_BYTES) {
  const actualMB = (file.size / (1024 * 1024)).toFixed(2);

  return `Selected photo is ${actualMB} MB. Maximum allowed size is 5 MB.`;
}
  return null;
}

export async function uploadToPresignedUrl(uploadUrl: string, file: File, timeoutMs = 30_000): Promise<void> {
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
