import { InternalError, NotFoundError } from '../../../shared/errors';
import type { ListAdminVolunteersQuery } from './admin-volunteers.schema';
import type { AdminVolunteersRepository } from './admin-volunteers.repository';
import type {
  AdminVolunteerSummary,
  ListAdminVolunteersResult,
  VolunteerCollectionMetricsProvider,
  VolunteerDirectoryProvider,
} from './admin-volunteers.types';

export class AdminVolunteersService {
  constructor(
    private readonly repository: AdminVolunteersRepository,
    private readonly directoryProvider?: VolunteerDirectoryProvider,
    private readonly collectionMetricsProvider?: VolunteerCollectionMetricsProvider
  ) {}

  async listVolunteers(
    query: ListAdminVolunteersQuery
  ): Promise<ListAdminVolunteersResult> {
    if (!this.directoryProvider) {
      throw new InternalError(
        'Volunteer directory integration (Cognito) is not configured yet'
      );
    }

    return this.directoryProvider.listVolunteers(query.limit, query.nextToken);
  }

  async getVolunteerById(volunteerId: string): Promise<AdminVolunteerSummary> {
    if (!this.directoryProvider) {
      throw new InternalError(
        'Volunteer directory integration (Cognito) is not configured yet'
      );
    }

    const volunteer = await this.directoryProvider.getVolunteerById(volunteerId);
    if (!volunteer) {
      throw new NotFoundError('Volunteer not found');
    }

    const deliveryActivity = await this.repository.getDeliveryActivity(volunteerId);
    const unavailableIntegrations: string[] = [];

    let assignedCollectionBatchesCount: number | null = null;
    let completedCollectionsCount: number | null = null;

    if (this.collectionMetricsProvider) {
      const collectionMetrics =
        await this.collectionMetricsProvider.getVolunteerCollectionMetrics(
          volunteerId
        );
      assignedCollectionBatchesCount =
        collectionMetrics.assignedCollectionBatchesCount;
      completedCollectionsCount = collectionMetrics.completedCollectionsCount;
    } else {
      unavailableIntegrations.push('COLLECTION_BATCHES (Member 2)');
    }

    return {
      volunteerId: volunteer.volunteerId,
      ...(volunteer.accountStatus
        ? { accountStatus: volunteer.accountStatus }
        : {}),
      assignedDeliveriesCount: deliveryActivity.assignedDeliveriesCount,
      completedDeliveriesCount: deliveryActivity.completedDeliveriesCount,
      assignedCollectionBatchesCount,
      completedCollectionsCount,
      ...(deliveryActivity.lastDeliveryAt
        ? { lastDeliveryAt: deliveryActivity.lastDeliveryAt }
        : {}),
      unavailableIntegrations,
    };
  }
}
