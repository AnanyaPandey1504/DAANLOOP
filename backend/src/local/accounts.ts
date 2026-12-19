import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { USER_ROLES, type UserRole } from '../shared/auth';
import type { LocalDatabase } from './database';
import { fail } from './http';

export interface Account {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  pendingApproval?: boolean;
  password?: { salt: string; digest: string };
}
interface Session {
  accountId: string;
  expiresAt: number;
}

export const demoAccountId = (role: UserRole) => 'demo-' + role.toLowerCase() + '-sub-001';
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
const localPassword = z.string().min(10, 'Use at least 10 characters.').max(128);
export const createAccountSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: localPassword,
  role: z.enum(['VOLUNTEER', 'NGO']),
});

export function createAccounts(database: LocalDatabase) {
  const seed = USER_ROLES.map((role): [string, Account] => [
    demoAccountId(role),
    { id: demoAccountId(role), role, name: 'Demo ' + (role === 'NGO' ? 'NGO' : role.toLowerCase()), email: 'demo-' + role.toLowerCase() + '@blanketrun.local', active: true },
  ]);
  const accounts = database.table<Account>('StaffAccounts', seed);
  const sessions = database.table<Session>('StaffSessions');

  for (const [key, session] of sessions) if (session.expiresAt <= Date.now()) sessions.delete(key);

  const publicAccount = ({ password: _password, pendingApproval: _pending, ...account }: Account) => account;
  function getAccount(id: string) {
    return accounts.get(id) ?? fail(404, 'Account not found.');
  }
  function authenticate(header: string | undefined): Account | undefined {
    if (!header?.startsWith('Bearer ')) return;
    const token = header.slice(7);
    const demoRole = USER_ROLES.find((role) => token === 'local-demo-' + role.toLowerCase());
    if (demoRole) return accounts.get(demoAccountId(demoRole));
    const session = sessions.get(tokenHash(token));
    if (session) return accounts.get(session.accountId);
  }

  function login(input: unknown) {
    const { email, password } = z.object({ email: z.string().trim().email().max(254), password: z.string().max(128) }).parse(input);
    const account = [...accounts.values()].find((row) => row.email === email.toLowerCase());
    const secret = account?.password;
    const actual = scryptSync(password, secret?.salt ?? 'invalid-account-salt', 32);
    const expected = secret ? Buffer.from(secret.digest, 'hex') : Buffer.alloc(32);
    const passwordMatches = Boolean(secret) && timingSafeEqual(actual, expected);
    if (!passwordMatches || !account) return fail(401, 'Email or password is incorrect.');
    if (account.pendingApproval) return fail(401, 'Your account request is still awaiting administrator approval.');
    if (!account.active) return fail(401, 'Email or password is incorrect.');
    const accessToken = 'local-session-' + randomBytes(32).toString('base64url');
    sessions.set(tokenHash(accessToken), { accountId: account.id, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
    return { sub: account.id, email: account.email, role: account.role, accessToken, authMode: 'demo' };
  }

  function create(input: unknown) {
    const { name, email, role, password } = createAccountSchema.parse(input);
    if ([...accounts.values()].some((row) => row.email === email)) return fail(409, 'An account already uses this email.');
    const salt = randomBytes(16).toString('hex');
    const account: Account = { id: randomUUID(), name, email, role, active: true, password: { salt, digest: scryptSync(password, salt, 32).toString('hex') } };
    accounts.set(account.id, account);
    return publicAccount(account);
  }

  function createPending(input: unknown) {
    const { name, email, role, password } = createAccountSchema.parse(input);
    if ([...accounts.values()].some((row) => row.email === email)) return null;
    const salt = randomBytes(16).toString('hex');
    const account: Account = {
      id: randomUUID(),
      name,
      email,
      role,
      active: false,
      pendingApproval: true,
      password: { salt, digest: scryptSync(password, salt, 32).toString('hex') },
    };
    accounts.set(account.id, account);
    return publicAccount(account);
  }

  function activatePending(id: string) {
    const account = getAccount(id);
    account.active = true;
    account.pendingApproval = false;
    return publicAccount(account);
  }

  function deletePending(id: string) {
    const account = accounts.get(id);
    if (account?.pendingApproval) accounts.delete(id);
  }

  return {
    authenticate, login, create, createPending, activatePending, deletePending, getAccount, publicAccount,
    logout: (header: string | undefined) => {
      if (header?.startsWith('Bearer local-session-')) sessions.delete(tokenHash(header.slice(7)));
    },
    list: (role: UserRole) => [...accounts.values()].filter((account) => account.role === role && !account.pendingApproval).map(publicAccount),
    setActive: (id: string, active: boolean) => {
      const account = getAccount(id);
      account.active = active;
      if (!active) for (const [key, session] of sessions) if (session.accountId === id) sessions.delete(key);
      return publicAccount(account);
    },
  };
}
