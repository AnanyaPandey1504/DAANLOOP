import type { User, UserManager } from 'oidc-client-ts';
import type { AuthSession, StaffRole } from './auth';

const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined;
const poolId = import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined;
const region = import.meta.env.VITE_AWS_REGION as string | undefined;
const domain = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined;

export function cognitoConfigured() {
  return Boolean(clientId && poolId && region && domain);
}
let manager: UserManager | undefined;

async function userManager() {
  if (!cognitoConfigured()) throw new Error('Cognito sign-in is not configured.');
  const base = new URL(domain!.startsWith('https://') ? domain! : 'https://' + domain!);
  if (base.protocol !== 'https:') throw new Error('Cognito requires HTTPS.');
  const issuer = 'https://cognito-idp.' + region + '.amazonaws.com/' + poolId;
  if (manager) return manager;
  const { UserManager, WebStorageStateStore } = await import('oidc-client-ts');
  manager ??= new UserManager({
    authority: issuer,
    metadata: {
      issuer,
      authorization_endpoint: new URL('/oauth2/authorize', base).href,
      token_endpoint: new URL('/oauth2/token', base).href,
      userinfo_endpoint: new URL('/oauth2/userInfo', base).href,
      jwks_uri: issuer + '/.well-known/jwks.json',
    },
    client_id: clientId!,
    redirect_uri: new URL('/auth/callback', window.location.origin).href,
    response_type: 'code',
    scope: 'openid profile email',
    automaticSilentRenew: false,
    loadUserInfo: false,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
    stateStore: new WebStorageStateStore({ store: window.sessionStorage }),
  });
  return manager;
}

export async function beginCognitoSignIn() {
  await (await userManager()).signinRedirect();
}

function sessionFrom(user: User): AuthSession {
  const groups = user.profile['cognito:groups'];
  const role = (['ADMIN', 'VOLUNTEER', 'NGO'] as StaffRole[]).find((role) => Array.isArray(groups) && groups.includes(role));
  // API Gateway REST Cognito Authorizer validates the ID token (which also carries cognito:groups and email).
  const idToken = user.id_token;
  if (!role || !idToken || user.expired) throw new Error('Your account has no active Blanket Run role.');
  const expiresAt = typeof user.profile.exp === 'number' ? user.profile.exp : user.expires_at;
  return { sub: user.profile.sub, email: user.profile.email ?? '', role, accessToken: idToken, expiresAt, authMode: 'cognito' };
}

export async function finishCognitoSignIn(): Promise<AuthSession> {
  const user = await (await userManager()).signinRedirectCallback();
  const session = sessionFrom(user);
  return session;
}

export async function signOutCognito() {
  if (!cognitoConfigured()) return;
  await (await userManager()).removeUser();
  const url = new URL('/logout', domain!.startsWith('https://') ? domain! : 'https://' + domain!);
  url.searchParams.set('client_id', clientId!);
  url.searchParams.set('logout_uri', new URL('/login', window.location.origin).href);
  window.location.assign(url.href);
}
