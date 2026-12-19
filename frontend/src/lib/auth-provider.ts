import { signOutCognito } from './cognito';
import { API_BASE_URL, apiFetch } from './api-client';
import { clearSession, getStoredSession, type AuthSession, type StaffRole } from './auth';

export type AuthMode = 'cognito' | 'demo';

export interface ProviderSession extends AuthSession {
  authMode?: AuthMode;
}

export interface AuthProvider {
  readonly mode: AuthMode;
  getSession(): ProviderSession | null;
  loginDemo?(role: StaffRole): ProviderSession;
  loginLocal?(email: string, password: string): Promise<ProviderSession>;
  logout(): void;
  getAccessToken(): string | undefined;
  getUserRole(): StaffRole | undefined;
}

/**
 * Demo authentication is strictly gated to local Vite dev mode
 * AND an explicit opt-in environment flag. Never enabled in production builds.
 */
export function isDemoAuthEnabled(): boolean {
  return (
    import.meta.env.DEV === true &&
    import.meta.env.VITE_ENABLE_DEMO_AUTH === 'true' &&
    API_BASE_URL === '/v1' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  );
}

const SESSION_KEY = 'blanket_run_session';

export class CognitoAuthProvider implements AuthProvider {
  public readonly mode: AuthMode = 'cognito';

  getSession(): ProviderSession | null {
    const session = getStoredSession() as ProviderSession | null;
    // Never accept a demo session as a verified Cognito session
    if (!session || session.authMode !== 'cognito' || (session.expiresAt ?? 0) <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return session;
  }

  logout(): void {
    const session = getStoredSession();
    clearSession();
    void signOutCognito(session).catch(() => {});
  }

  getAccessToken(): string | undefined {
    return this.getSession()?.accessToken;
  }

  getUserRole(): StaffRole | undefined {
    return this.getSession()?.role;
  }
}

export class DemoAuthProvider implements AuthProvider {
  public readonly mode: AuthMode = 'demo';

  getSession(): ProviderSession | null {
    if (!isDemoAuthEnabled()) {
      return null;
    }
    const session = getStoredSession() as ProviderSession | null;
    if (!session || session.authMode !== 'demo') {
      return null;
    }
    return session;
  }

  loginDemo(role: StaffRole): ProviderSession {
    if (!isDemoAuthEnabled()) {
      throw new Error('Demo authentication is disabled outside local development.');
    }
    const identity = role.toLowerCase();
    const demoSession: ProviderSession = {
      sub: 'demo-' + identity + '-sub-001',
      email: 'demo-' + identity + '@blanketrun.local',
      role,
      accessToken: 'local-demo-' + identity,
      authMode: 'demo',
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(demoSession));
    return demoSession;
  }

  async loginLocal(email: string, password: string): Promise<ProviderSession> {
    if (!isDemoAuthEnabled()) throw new Error('Local staff login is disabled.');
    const session = await apiFetch<ProviderSession>('/auth/login', { method: 'POST', body: { email, password } });
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  }

  logout(): void {
    const token = this.getAccessToken();
    if (token?.startsWith('local-session-')) void apiFetch('/auth/logout', { method: 'POST', token }).catch(() => {});
    clearSession();
  }

  getAccessToken(): string | undefined {
    return this.getSession()?.accessToken;
  }

  getUserRole(): StaffRole | undefined {
    return this.getSession()?.role;
  }
}

export const authProvider: AuthProvider = isDemoAuthEnabled()
  ? new DemoAuthProvider()
  : new CognitoAuthProvider();
