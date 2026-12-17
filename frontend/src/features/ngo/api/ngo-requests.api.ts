import { isDemoAuthEnabled } from '@/lib/auth-provider';
import type {
  ApiSuccessEnvelope,
  CreateNgoRequestPayload,
  NgoRequestRecord,
} from '../types/ngo-request.types';
import { ApiNgoRequestsRepository } from './api-ngo-requests.repository';
import { MockNgoRequestsRepository } from './mock-ngo-requests.repository';
import type { NgoRequestsRepository } from './ngo-requests.repository';

export const ngoRequestsRepository: NgoRequestsRepository = isDemoAuthEnabled()
  ? new MockNgoRequestsRepository()
  : new ApiNgoRequestsRepository();

export function createNgoRequest(
  payload: CreateNgoRequestPayload
): Promise<NgoRequestRecord> {
  return ngoRequestsRepository.createRequest(payload);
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
