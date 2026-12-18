import {
  CognitoIdentityProviderClient, ListUsersInGroupCommand, AdminCreateUserCommand, AdminAddUserToGroupCommand,
  AdminDeleteUserCommand, AdminDisableUserCommand, AdminEnableUserCommand, AdminSetUserPasswordCommand,
  AdminUserGlobalSignOutCommand, type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import { getEnv, requireEnv } from '../../../shared/env';
import type { UserRole } from '../../../shared/auth';
import { ConflictError, NotFoundError, ValidationError } from '../../../shared/errors';

function toAccount(user: UserType, role: UserRole) {
  const attributes = new Map(user.Attributes?.map((item) => [item.Name, item.Value]));
  return {
    id: attributes.get('sub') ?? user.Username ?? '',
    username: user.Username ?? '',
    name: attributes.get('name') ?? attributes.get('email') ?? user.Username ?? '',
    email: attributes.get('email') ?? '',
    role, active: user.Enabled === true, accountStatus: user.UserStatus,
  };
}

export class CognitoDirectory {
  private readonly client = new CognitoIdentityProviderClient({ region: getEnv().AWS_REGION });
  private get pool() { return requireEnv('COGNITO_USER_POOL_ID'); }

  async page(role: UserRole, limit = 60, token?: string) {
    const result = await this.client.send(new ListUsersInGroupCommand({ UserPoolId: this.pool, GroupName: role, Limit: Math.min(limit, 60), NextToken: token }));
    return { items: (result.Users ?? []).map((user) => toAccount(user, role)), nextToken: result.NextToken };
  }
  async all(role: UserRole) {
    const rows: Awaited<ReturnType<CognitoDirectory['page']>>['items'] = [];
    let token: string | undefined;
    do {
      const result = await this.page(role, 60, token);
      rows.push(...result.items);
      token = result.nextToken;
    } while (token);
    return rows;
  }
  async find(role: UserRole, id: string) { return (await this.all(role)).find((row) => row.id === id); }
  async getVolunteerUserIds() { return (await this.all('VOLUNTEER')).filter((row) => row.active).map((row) => row.id); }
  async getAdminUserIds() { return (await this.all('ADMIN')).filter((row) => row.active).map((row) => row.id); }

  async create(role: 'NGO' | 'VOLUNTEER', data: { name: string; email: string; password: string }) {
    const pool = this.pool;
    const normalizedEmail = data.email.trim().toLowerCase();
    let result;
    try {
      result = await this.client.send(new AdminCreateUserCommand({
        UserPoolId: pool, Username: normalizedEmail,
        TemporaryPassword: data.password, MessageAction: 'SUPPRESS',
        UserAttributes: [
          { Name: 'email', Value: normalizedEmail },
          { Name: 'email_verified', Value: 'true' },
          { Name: 'name', Value: data.name },
        ],
      }));
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (name === 'UsernameExistsException') throw new ConflictError('An account already uses this email.');
      if (name === 'InvalidPasswordException' || name === 'InvalidParameterException') {
        throw new ValidationError('Password does not meet Cognito policy requirements (include uppercase, lowercase, number, and symbol).');
      }
      throw error;
    }
    if (!result.User?.Username) throw new ConflictError('Account creation did not return a user.');
    try {
      await this.client.send(new AdminSetUserPasswordCommand({
        UserPoolId: pool, Username: result.User.Username, Password: data.password, Permanent: true,
      }));
      await this.client.send(new AdminAddUserToGroupCommand({ UserPoolId: pool, Username: result.User.Username, GroupName: role }));
    } catch (error) {
      // Roll back the account created in this operation if password setup or role assignment fails.
      await this.client.send(new AdminDeleteUserCommand({ UserPoolId: pool, Username: result.User.Username })).catch(() => {});
      const name = (error as { name?: string })?.name;
      if (name === 'InvalidPasswordException' || name === 'InvalidParameterException') {
        throw new ValidationError('Password does not meet Cognito policy requirements (include uppercase, lowercase, number, and symbol).');
      }
      throw error;
    }
    return { ...toAccount(result.User, role), accountStatus: 'CONFIRMED' };
  }

  async setActive(role: 'NGO' | 'VOLUNTEER', id: string, active: boolean) {
    const user = await this.find(role, id);
    if (!user) throw new NotFoundError('Account not found.');
    const input = { UserPoolId: this.pool, Username: user.username };
    if (active) await this.client.send(new AdminEnableUserCommand(input));
    else {
      await this.client.send(new AdminDisableUserCommand(input));
      await this.client.send(new AdminUserGlobalSignOutCommand(input));
    }
    return { ...user, active };
  }

  async listNgos(limit: number, nextToken?: string) {
    const page = await this.page('NGO', limit, nextToken);
    return { ...page, items: page.items.map((row) => ({ ...row, ngoId: row.id, organizationName: row.name })) };
  }
  async getNgoById(id: string) {
    const row = await this.find('NGO', id);
    return row ? { ...row, ngoId: id, organizationName: row.name } : null;
  }
  async listVolunteers(limit: number, nextToken?: string) {
    const page = await this.page('VOLUNTEER', limit, nextToken);
    return { ...page, items: page.items.map((row) => ({ ...row, volunteerId: row.id })) };
  }
  async getVolunteerById(id: string) {
    const row = await this.find('VOLUNTEER', id);
    return row ? { ...row, volunteerId: id } : null;
  }
}
