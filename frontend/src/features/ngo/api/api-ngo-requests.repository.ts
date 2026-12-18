import { apiFetch, generateIdempotencyKey } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import type {
  ApiSuccessEnvelope,
  CreateNgoRequestPayload,
  NgoRequestRecord,
} from '../types/ngo-request.types';
import type { NgoRequestsRepository } from './ngo-requests.repository';

export class ApiNgoRequestsRepository implements NgoRequestsRepository {
  private getToken(): string | undefined {
    return authProvider.getAccessToken();
  }

  async createRequest(
    payload: CreateNgoRequestPayload,
    idempotencyKey?: string
  ): Promise<NgoRequestRecord> {
    const res = await apiFetch<ApiSuccessEnvelope<NgoRequestRecord>>(
      '/ngos/requests',
      {
        method: 'POST',
        envelope: true,
        token: this.getToken(),
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey(),
        body: payload,
      }
    );
    return res.data;
  }

  async listRequests(params?: {
    limit?: number;
    nextToken?: string;
  }): Promise<ApiSuccessEnvelope<NgoRequestRecord[]>> {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.nextToken) search.set('nextToken', params.nextToken);

    const query = search.toString();
    const path = query ? `/ngos/requests?${query}` : '/ngos/requests';

    return apiFetch<ApiSuccessEnvelope<NgoRequestRecord[]>>(path, {
      method: 'GET',
      envelope: true,
      token: this.getToken(),
    });
  }

  async getRequest(id: string): Promise<NgoRequestRecord> {
    const res = await apiFetch<ApiSuccessEnvelope<NgoRequestRecord>>(
      `/ngos/requests/${encodeURIComponent(id)}`,
      {
        method: 'GET',
      envelope: true,
        token: this.getToken(),
      }
    );
    return res.data;
  }

  async cancelRequest(id: string): Promise<NgoRequestRecord> {
    const res = await apiFetch<ApiSuccessEnvelope<NgoRequestRecord>>(
      `/ngos/requests/${encodeURIComponent(id)}/cancel`,
      {
        method: 'POST',
        envelope: true,
        token: this.getToken(),
      }
    );
    return res.data;
  }
}
