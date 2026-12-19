import type { AuthenticationResultType, ChallengeNameType, CognitoIdentityProviderClient, InitiateAuthCommandOutput, RespondToAuthChallengeCommandOutput } from '@aws-sdk/client-cognito-identity-provider';
import type { User, UserManager } from 'oidc-client-ts';
import type { AuthSession, StaffRole } from './auth';

const clientId = import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined;
const poolId = import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined;
const region = import.meta.env.VITE_AWS_REGION as string | undefined;
const domain = import.meta.env.VITE_COGNITO_DOMAIN as string | undefined;

export function cognitoConfigured() {
  return Boolean(clientId && poolId && region);
}
let manager: UserManager | undefined;

async function userManager() {
  if (!cognitoConfigured() || !domain) throw new Error('Cognito sign-in is not configured.');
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

function sessionFrom(user: User): AuthSession {
  const groups = user.profile['cognito:groups'];
  const role = (['ADMIN', 'VOLUNTEER', 'NGO'] as StaffRole[]).find((role) => Array.isArray(groups) && groups.includes(role));
  // API Gateway REST Cognito Authorizer validates the ID token (which also carries cognito:groups and email).
  const idToken = user.id_token;
  if (!role || !idToken || user.expired) throw new Error('Your account has no active Blanket Run role.');
  const expiresAt = typeof user.profile.exp === 'number' ? user.profile.exp : user.expires_at;
  return { sub: user.profile.sub, email: user.profile.email ?? '', role, accessToken: idToken, expiresAt, authMode: 'cognito', cognitoFlow: 'hosted' };
}

export async function finishCognitoSignIn(): Promise<AuthSession> {
  const user = await (await userManager()).signinRedirectCallback();
  const session = sessionFrom(user);
  return session;
}

export async function signOutCognito(session?: AuthSession | null) {
  if (!cognitoConfigured()) return;
  if (session?.cognitoFlow === 'password') {
    if (session.cognitoRefreshToken) await revokeCognitoToken(session.cognitoRefreshToken);
    return;
  }
  if (!domain) return;
  await (await userManager()).removeUser();
  const url = new URL('/logout', domain!.startsWith('https://') ? domain! : 'https://' + domain!);
  url.searchParams.set('client_id', clientId!);
  url.searchParams.set('logout_uri', new URL('/login', window.location.origin).href);
  window.location.assign(url.href);
}

export interface CognitoChallenge {
  name: 'NEW_PASSWORD_REQUIRED' | 'SMS_MFA' | 'SOFTWARE_TOKEN_MFA' | 'EMAIL_OTP';
  session: string;
  username: string;
  email: string;
  requiredEmail?: boolean;
}
export type CognitoSignInResult = { session: AuthSession } | { challenge: CognitoChallenge };

let identityClient: CognitoIdentityProviderClient | undefined;
async function identityProvider() {
  if (!cognitoConfigured()) throw new Error('Cognito sign-in is not configured.');
  const sdk = await import('@aws-sdk/client-cognito-identity-provider');
  identityClient ??= new sdk.CognitoIdentityProviderClient({ region: region! });
  return { sdk, client: identityClient };
}

function sessionFromTokens(tokens: AuthenticationResultType): AuthSession {
  const idToken = tokens.IdToken;
  if (!idToken) throw new Error('The sign-in response did not contain an identity token.');
  const payload = idToken.split('.')[1];
  if (!payload) throw new Error('The sign-in response was invalid.');
  const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))));
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${poolId}`;
  if (claims.iss !== issuer || claims.aud !== clientId || claims.token_use !== 'id' || typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new Error('The sign-in response was invalid.');
  }
  const groups: unknown = claims['cognito:groups'];
  const role = (['ADMIN', 'VOLUNTEER', 'NGO'] as StaffRole[]).find((item) => Array.isArray(groups) && groups.includes(item));
  if (!role) throw new Error('Your account has no active Blanket Run role.');
  return {
    sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : '', role,
    accessToken: idToken, expiresAt: claims.exp, authMode: 'cognito', cognitoFlow: 'password',
    cognitoRefreshToken: tokens.RefreshToken,
  };
}

async function revokeCognitoToken(refreshToken: string) {
  const { sdk, client } = await identityProvider();
  await client.send(new sdk.RevokeTokenCommand({ ClientId: clientId!, Token: refreshToken }));
}

async function handleAuthResult(result: InitiateAuthCommandOutput | RespondToAuthChallengeCommandOutput, email: string, username: string): Promise<CognitoSignInResult> {
  if (result.AuthenticationResult) {
    try {
      return { session: sessionFromTokens(result.AuthenticationResult) };
    } catch (error) {
      if (result.AuthenticationResult.RefreshToken) await revokeCognitoToken(result.AuthenticationResult.RefreshToken).catch(() => {});
      throw error;
    }
  }
  const name = result.ChallengeName;
  if ((name === 'NEW_PASSWORD_REQUIRED' || name === 'SMS_MFA' || name === 'SOFTWARE_TOKEN_MFA' || name === 'EMAIL_OTP') && result.Session) {
    const requiredAttributes: unknown = JSON.parse(result.ChallengeParameters?.requiredAttributes ?? '[]');
    if (!Array.isArray(requiredAttributes) || requiredAttributes.some((attribute) => attribute !== 'userAttributes.email')) {
      throw new Error('This account requires an authentication step that is unavailable. Contact your campus administrator.');
    }
    return { challenge: { name, session: result.Session, username: result.ChallengeParameters?.USER_ID_FOR_SRP ?? result.ChallengeParameters?.USERNAME ?? username, email, requiredEmail: requiredAttributes.includes('userAttributes.email') } };
  }
  throw new Error('This account requires an authentication step that is unavailable. Contact your campus administrator.');
}

export async function signInWithPassword(email: string, password: string): Promise<CognitoSignInResult> {
  const { sdk, client } = await identityProvider();
  const username = email.trim().toLowerCase();
  const result = await client.send(new sdk.InitiateAuthCommand({
    ClientId: clientId!, AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: username, PASSWORD: password },
  }));
  return handleAuthResult(result, username, username);
}

export async function respondToCognitoChallenge(challenge: CognitoChallenge, answer: string): Promise<CognitoSignInResult> {
  const { sdk, client } = await identityProvider();
  const responseKeys: Record<CognitoChallenge['name'], string> = {
    NEW_PASSWORD_REQUIRED: 'NEW_PASSWORD', SMS_MFA: 'SMS_MFA_CODE', SOFTWARE_TOKEN_MFA: 'SOFTWARE_TOKEN_MFA_CODE', EMAIL_OTP: 'EMAIL_OTP_CODE',
  };
  const result = await client.send(new sdk.RespondToAuthChallengeCommand({
    ClientId: clientId!, ChallengeName: challenge.name as ChallengeNameType, Session: challenge.session,
    ChallengeResponses: { USERNAME: challenge.username, [responseKeys[challenge.name]]: answer, ...(challenge.name === 'NEW_PASSWORD_REQUIRED' && challenge.requiredEmail ? { 'userAttributes.email': challenge.email } : {}) },
  }));
  return handleAuthResult(result, challenge.email, challenge.username);
}

export async function requestPasswordReset(email: string) {
  const { sdk, client } = await identityProvider();
  await client.send(new sdk.ForgotPasswordCommand({ ClientId: clientId!, Username: email.trim().toLowerCase() }));
}

export async function confirmPasswordReset(email: string, code: string, password: string) {
  const { sdk, client } = await identityProvider();
  await client.send(new sdk.ConfirmForgotPasswordCommand({ ClientId: clientId!, Username: email.trim().toLowerCase(), ConfirmationCode: code.trim(), Password: password }));
}
