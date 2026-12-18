import type { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CognitoDirectoryAdapter } from '../shared/cognito-directory';

describe('CognitoDirectoryAdapter (Mocked Cognito SDK)', () => {
  const sendMock = vi.fn();

  beforeEach(() => {
    process.env.COGNITO_USER_POOL_ID = 'ap-south-1_testpool';
    sendMock.mockReset();
  });

  it('lists volunteers and NGOs with pagination and handles empty results', async () => {
    const adapter = new CognitoDirectoryAdapter({
      send: sendMock,
    } as unknown as CognitoIdentityProviderClient);

    sendMock
      .mockResolvedValueOnce({
        Users: [
          {
            Username: 'vol-user-1',
            UserStatus: 'CONFIRMED',
            Attributes: [{ Name: 'sub', Value: 'sub-vol-1' }],
          },
        ],
        NextToken: 'page-2',
      })
      .mockResolvedValueOnce({
        Users: [
          {
            Username: 'ngo-user-1',
            UserStatus: 'CONFIRMED',
            Attributes: [
              { Name: 'sub', Value: 'sub-ngo-1' },
              { Name: 'custom:organizationName', Value: 'Warm Hearts' },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({ Users: [] });

    const vols = await adapter.listVolunteers(10);
    expect(vols).toEqual({
      items: [{ volunteerId: 'sub-vol-1', accountStatus: 'CONFIRMED' }],
      nextToken: 'page-2',
    });

    const ngos = await adapter.listNgos(10);
    expect(ngos).toEqual({
      items: [
        {
          ngoId: 'sub-ngo-1',
          accountStatus: 'CONFIRMED',
          organizationName: 'Warm Hearts',
        },
      ],
    });

    const empty = await adapter.listVolunteers(10);
    expect(empty).toEqual({ items: [] });
  });

  it('enforces group membership in getVolunteerById and getNgoById', async () => {
    const adapter = new CognitoDirectoryAdapter({
      send: sendMock,
    } as unknown as CognitoIdentityProviderClient);

    // User exists but is in NGO group, not VOLUNTEER
    sendMock
      .mockResolvedValueOnce({
        Users: [{ Username: 'u1', UserStatus: 'CONFIRMED' }],
      })
      .mockResolvedValueOnce({
        Groups: [{ GroupName: 'NGO' }],
      });

    await expect(adapter.getVolunteerById('sub-1')).resolves.toBeNull();

    // User exists and is in NGO group
    sendMock
      .mockResolvedValueOnce({
        Users: [
          {
            Username: 'u1',
            UserStatus: 'CONFIRMED',
            Attributes: [{ Name: 'custom:organizationName', Value: 'Care NGO' }],
          },
        ],
      })
      .mockResolvedValueOnce({
        Groups: [{ GroupName: 'NGO' }],
      });

    await expect(adapter.getNgoById('sub-1')).resolves.toEqual({
      ngoId: 'sub-1',
      accountStatus: 'CONFIRMED',
      organizationName: 'Care NGO',
    });
  });

  it('computes dashboard user counts and resolves admin IDs across pages', async () => {
    const adapter = new CognitoDirectoryAdapter({
      send: sendMock,
    } as unknown as CognitoIdentityProviderClient);

    sendMock
      // NGO count (1 page)
      .mockResolvedValueOnce({ Users: [{ Username: 'n1' }, { Username: 'n2' }] })
      // VOLUNTEER count (2 pages)
      .mockResolvedValueOnce({
        Users: [{ Username: 'v1' }],
        NextToken: 'v-next',
      })
      .mockResolvedValueOnce({ Users: [{ Username: 'v2' }, { Username: 'v3' }] })
      // ADMIN IDs
      .mockResolvedValueOnce({
        Users: [
          { Username: 'a1', Attributes: [{ Name: 'sub', Value: 'admin-sub-1' }] },
        ],
      });

    const metrics = await adapter.getUserDirectoryMetrics();
    expect(metrics).toEqual({
      totalRegisteredNgos: 2,
      totalRegisteredVolunteers: 3,
    });

    const adminIds = await adapter.getAdminUserIds();
    expect(adminIds).toEqual(['admin-sub-1']);
  });

  it('fails explicitly when COGNITO_USER_POOL_ID is missing and propagates SDK errors', async () => {
    delete process.env.COGNITO_USER_POOL_ID;
    const adapter = new CognitoDirectoryAdapter({
      send: sendMock,
    } as unknown as CognitoIdentityProviderClient);

    await expect(adapter.listVolunteers(10)).rejects.toThrow(
      'Missing required environment variable: COGNITO_USER_POOL_ID'
    );

    process.env.COGNITO_USER_POOL_ID = 'ap-south-1_testpool';
    sendMock.mockRejectedValueOnce(new Error('Cognito throttling'));
    await expect(adapter.getAdminUserIds()).rejects.toThrow('Cognito throttling');
  });
});
