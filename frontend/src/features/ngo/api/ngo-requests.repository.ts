import type {
  ApiSuccessEnvelope,
  CreateNgoRequestPayload,
  NgoRequestRecord,
} from '../types/ngo-request.types';

export interface NgoRequestsRepository {
  createRequest(payload: CreateNgoRequestPayload, idempotencyKey?: string): Promise<NgoRequestRecord>;
  listRequests(params?: {
    limit?: number;
    nextToken?: string;
  }): Promise<ApiSuccessEnvelope<NgoRequestRecord[]>>;
  getRequest(id: string): Promise<NgoRequestRecord>;
  cancelRequest(id: string): Promise<NgoRequestRecord>;
}
