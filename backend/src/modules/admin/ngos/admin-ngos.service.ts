import { InternalError, NotFoundError } from '../../../shared/errors';
import type { ListAdminNgosQuery } from './admin-ngos.schema';
import type { AdminNgosRepository } from './admin-ngos.repository';
import type {
  AdminNgoSummary,
  ListAdminNgosResult,
  NgoDirectoryProvider,
} from './admin-ngos.types';

export class AdminNgosService {
  constructor(
    private readonly repository: AdminNgosRepository,
    private readonly directoryProvider?: NgoDirectoryProvider
  ) {}

  async listNgos(query: ListAdminNgosQuery): Promise<ListAdminNgosResult> {
    if (!this.directoryProvider) {
      throw new InternalError(
        'NGO directory integration (Cognito) is not configured yet'
      );
    }
    return this.directoryProvider.listNgos(query.limit, query.nextToken);
  }

  async getNgoById(ngoId: string): Promise<AdminNgoSummary> {
    if (!this.directoryProvider) {
      throw new InternalError(
        'NGO directory integration (Cognito) is not configured yet'
      );
    }

    const ngo = await this.directoryProvider.getNgoById(ngoId);
    if (!ngo) {
      throw new NotFoundError('NGO not found');
    }

    const [requestActivity, deliveryActivity] = await Promise.all([
      this.repository.getRequestActivity(ngoId),
      this.repository.getDeliveryActivity(ngoId),
    ]);

    const timestamps = [
      requestActivity.lastRequestedAt,
      deliveryActivity.lastDeliveryAt,
    ].filter((t): t is string => Boolean(t));
    const lastActivityAt =
      timestamps.length > 0 ? timestamps.sort().reverse()[0] : undefined;

    return {
      ngoId: ngo.ngoId,
      ...(ngo.accountStatus ? { accountStatus: ngo.accountStatus } : {}),
      ...(ngo.organizationName
        ? { organizationName: ngo.organizationName }
        : {}),
      totalRequests: requestActivity.totalRequests,
      pendingRequests: requestActivity.pendingRequests,
      approvedRequests: requestActivity.approvedRequests,
      partiallyApprovedRequests: requestActivity.partiallyApprovedRequests,
      rejectedRequests: requestActivity.rejectedRequests,
      activeDeliveries: deliveryActivity.activeDeliveries,
      completedDeliveries: deliveryActivity.completedDeliveries,
      ...(lastActivityAt ? { lastActivityAt } : {}),
    };
  }
}
