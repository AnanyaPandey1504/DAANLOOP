import type {
  ApiSuccessEnvelope,
  CreateNgoRequestPayload,
  NgoRequestRecord,
} from '../types/ngo-request.types';
import { ApiNgoRequestsRepository } from './api-ngo-requests.repository';
import type { NgoRequestsRepository } from './ngo-requests.repository';

export const ngoRequestsRepository: NgoRequestsRepository = new ApiNgoRequestsRepository();

export function createNgoRequest(
  payload: CreateNgoRequestPayload,
  idempotencyKey?: string
): Promise<NgoRequestRecord> {
  return ngoRequestsRepository.createRequest(payload, idempotencyKey);
}

export function listNgoRequests(params?: {
  limit?: number;
  nextToken?: string;
}): Promise<ApiSuccessEnvelope<NgoRequestRecord[]>> {
  return ngoRequestsRepository.listRequests(params);
}

export function getNgoRequest(id: string): Promise<NgoRequestRecord> {
  return ngoRequestsRepository.getRequest(id);
}

export function cancelNgoRequest(id: string): Promise<NgoRequestRecord> {
  return ngoRequestsRepository.cancelRequest(id);
}
