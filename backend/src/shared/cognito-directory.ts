import {
  AdminListGroupsForUserCommand,
  CognitoIdentityProviderClient,
  ListUsersCommand,
  ListUsersInGroupCommand,
  type UserType,
} from '@aws-sdk/client-cognito-identity-provider';
import type {
  NgoDirectoryEntry,
  NgoDirectoryPage,
  NgoDirectoryProvider,
} from '../modules/admin/ngos/admin-ngos.types';
import type {
  VolunteerDirectoryEntry,
  VolunteerDirectoryPage,
  VolunteerDirectoryProvider,
} from '../modules/admin/volunteers/admin-volunteers.types';
import type {
  UserDirectoryMetrics,
  UserDirectoryMetricsProvider,
} from '../modules/admin/dashboard/dashboard.types';
import type { AdminRecipientResolver } from '../modules/notifications/notifications.types';
import { getEnv, requireEnv } from './env';

function getAttr(user: UserType, name: string): string | undefined {
  return user.Attributes?.find((a) => a.Name === name)?.Value;
}

export class CognitoDirectoryAdapter
  implements
    VolunteerDirectoryProvider,
    NgoDirectoryProvider,
    UserDirectoryMetricsProvider,
    AdminRecipientResolver
{
  private readonly client: CognitoIdentityProviderClient;

  constructor(client?: CognitoIdentityProviderClient) {
    this.client =
      client ??
      new CognitoIdentityProviderClient({ region: getEnv().AWS_REGION });
  }

  async listVolunteers(
    limit: number,
    nextToken?: string
  ): Promise<VolunteerDirectoryPage> {
    const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
    const res = await this.client.send(
      new ListUsersInGroupCommand({
        UserPoolId: userPoolId,
        GroupName: 'VOLUNTEER',
        Limit: limit,
        ...(nextToken ? { NextToken: nextToken } : {}),
      })
    );

    const items: VolunteerDirectoryEntry[] = (res.Users ?? [])
      .map((u) => {
        const sub = getAttr(u, 'sub') ?? u.Username;
        if (!sub) return null;
        return {
          volunteerId: sub,
          ...(u.UserStatus ? { accountStatus: String(u.UserStatus) } : {}),
        };
      })
      .filter((x): x is VolunteerDirectoryEntry => x !== null);

    return {
      items,
      ...(res.NextToken ? { nextToken: res.NextToken } : {}),
    };
  }

  async getVolunteerById(
    volunteerId: string
  ): Promise<VolunteerDirectoryEntry | null> {
    const user = await this.findUserInGroupBySub(volunteerId, 'VOLUNTEER');
    if (!user) return null;
    return {
      volunteerId,
      ...(user.UserStatus ? { accountStatus: user.UserStatus } : {}),
    };
  }

  async listNgos(limit: number, nextToken?: string): Promise<NgoDirectoryPage> {
    const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
    const res = await this.client.send(
      new ListUsersInGroupCommand({
        UserPoolId: userPoolId,
        GroupName: 'NGO',
        Limit: limit,
        ...(nextToken ? { NextToken: nextToken } : {}),
      })
    );

    const items: NgoDirectoryEntry[] = (res.Users ?? [])
      .map((u) => {
        const sub = getAttr(u, 'sub') ?? u.Username;
        if (!sub) return null;
        const orgName = getAttr(u, 'custom:organizationName');
        return {
          ngoId: sub,
          ...(u.UserStatus ? { accountStatus: String(u.UserStatus) } : {}),
          ...(orgName ? { organizationName: orgName } : {}),
        };
      })
      .filter((x): x is NgoDirectoryEntry => x !== null);

    return {
      items,
      ...(res.NextToken ? { nextToken: res.NextToken } : {}),
    };
  }

  async getNgoById(ngoId: string): Promise<NgoDirectoryEntry | null> {
    const user = await this.findUserInGroupBySub(ngoId, 'NGO');
    if (!user) return null;
    const orgName = getAttr(user, 'custom:organizationName');
    return {
      ngoId,
      ...(user.UserStatus ? { accountStatus: user.UserStatus } : {}),
      ...(orgName ? { organizationName: orgName } : {}),
    };
  }

  async getUserDirectoryMetrics(): Promise<UserDirectoryMetrics> {
    const [ngos, volunteers] = await Promise.all([
      this.countUsersInGroup('NGO'),
      this.countUsersInGroup('VOLUNTEER'),
    ]);
    return {
      totalRegisteredNgos: ngos,
      totalRegisteredVolunteers: volunteers,
    };
  }

  async getAdminUserIds(): Promise<string[]> {
    const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
    const ids: string[] = [];
    let nextToken: string | undefined;

    do {
      const res = await this.client.send(
        new ListUsersInGroupCommand({
          UserPoolId: userPoolId,
          GroupName: 'ADMIN',
          Limit: 60,
          ...(nextToken ? { NextToken: nextToken } : {}),
        })
      );
      for (const u of res.Users ?? []) {
        const sub = getAttr(u, 'sub') ?? u.Username;
        if (sub) ids.push(sub);
      }
      nextToken = res.NextToken;
    } while (nextToken);

    return ids;
  }

  private async countUsersInGroup(groupName: string): Promise<number> {
    const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
    let count = 0;
    let nextToken: string | undefined;

    do {
      const res = await this.client.send(
        new ListUsersInGroupCommand({
          UserPoolId: userPoolId,
          GroupName: groupName,
          Limit: 60,
          ...(nextToken ? { NextToken: nextToken } : {}),
        })
      );
      count += (res.Users ?? []).length;
      nextToken = res.NextToken;
    } while (nextToken);

    return count;
  }

  private async findUserInGroupBySub(
    sub: string,
    groupName: string
  ): Promise<UserType | null> {
    const userPoolId = requireEnv('COGNITO_USER_POOL_ID');
    const res = await this.client.send(
      new ListUsersCommand({
        UserPoolId: userPoolId,
        Filter: `sub = "${sub}"`,
        Limit: 1,
      })
    );

    const user = res.Users?.[0];
    if (!user || !user.Username) {
      return null;
    }

    const groupsRes = await this.client.send(
      new AdminListGroupsForUserCommand({
        UserPoolId: userPoolId,
        Username: user.Username,
      })
    );

    const inGroup = (groupsRes.Groups ?? []).some(
      (g) => g.GroupName === groupName
    );
    return inGroup ? user : null;
  }
}
