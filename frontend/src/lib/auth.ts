export type StaffRole = 'VOLUNTEER' | 'ADMIN' | 'NGO';

export interface AuthSession {
  sub: string;
  email: string;
  role: StaffRole;
  accessToken: string;
}

const SESSION_KEY = 'blanket_run_session';

export function getStoredSession(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}
