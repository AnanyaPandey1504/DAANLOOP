import { ApiError } from '@/lib/api-client';
import type {
  ApiSuccessEnvelope,
  CreateNgoRequestPayload,
  NgoRequestRecord,
} from '../types/ngo-request.types';
import type { NgoRequestsRepository } from './ngo-requests.repository';

const DEMO_STORAGE_KEY = 'blanket_run_demo_ngo_requests';

/**
 * TEMPORARY DEMO DATA ONLY.
 * Used when local demo mode is enabled; never sent to DynamoDB or real APIs.
 */
const INITIAL_DEMO_REQUESTS: NgoRequestRecord[] = [
  {
    requestId: 'REQ-DEMO-001',
    ngoId: 'demo-ngo-sub-001',
    requestedItems: [
      { category: 'BLANKETS', quantity: 25 },
      { category: 'WINTER_JACKETS', quantity: 15 },
    ],
    urgent: true,
    notes: 'DEMO DATA: Night shelter distribution',
    status: 'PENDING',
    requestedAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
  },
  {
    requestId: 'REQ-DEMO-002',
    ngoId: 'demo-ngo-sub-001',
    requestedItems: [{ category: 'SWEATERS', quantity: 30 }],
    urgent: false,
    notes: 'DEMO DATA: Community center drive',
    status: 'APPROVED',
    requestedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
  },
  {
    requestId: 'REQ-DEMO-003',
    ngoId: 'demo-ngo-sub-001',
    requestedItems: [{ category: 'SOCKS', quantity: 40 }],
    urgent: false,
    status: 'CANCELLED',
    requestedAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    cancelledAt: new Date(Date.now() - 1000 * 60 * 60 * 46).toISOString(),
  },
];

function readDemoRequests(): NgoRequestRecord[] {
  const raw = sessionStorage.getItem(DEMO_STORAGE_KEY);
  if (!raw) {
    sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(INITIAL_DEMO_REQUESTS));
    return [...INITIAL_DEMO_REQUESTS];
  }
  try {
    return JSON.parse(raw) as NgoRequestRecord[];
  } catch {
    return [...INITIAL_DEMO_REQUESTS];
  }
}

function writeDemoRequests(records: NgoRequestRecord[]): void {
  sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(records));
}

export class MockNgoRequestsRepository implements NgoRequestsRepository {
  async createRequest(
    payload: CreateNgoRequestPayload
  ): Promise<NgoRequestRecord> {
    const records = readDemoRequests();
    const newRecord: NgoRequestRecord = {
      requestId: `REQ-DEMO-${Date.now().toString(36).toUpperCase()}`,
      ngoId: 'demo-ngo-sub-001',
      requestedItems: payload.requestedItems,
      urgent: payload.urgent ?? false,
      ...(payload.notes ? { notes: payload.notes } : {}),
      status: 'PENDING',
      requestedAt: new Date().toISOString(),
    };
    writeDemoRequests([newRecord, ...records]);
    return newRecord;
  }

  async listRequests(params?: {
    limit?: number;
    nextToken?: string;
  }): Promise<ApiSuccessEnvelope<NgoRequestRecord[]>> {
    const records = readDemoRequests();
    const limit = params?.limit ?? 20;
    const offset = params?.nextToken ? Number(params.nextToken) || 0 : 0;
    const slice = records.slice(offset, offset + limit);
    const nextOffset = offset + limit < records.length ? String(offset + limit) : undefined;

    return {
      data: slice,
      meta: {
        limit,
        ...(nextOffset ? { nextToken: nextOffset } : {}),
      },
    };
  }

  async getRequest(id: string): Promise<NgoRequestRecord> {
    const found = readDemoRequests().find((r) => r.requestId === id);
    if (!found) {
      throw new ApiError(404, 'NOT_FOUND', 'NGO request not found');
    }
    return found;
  }

  async cancelRequest(id: string): Promise<NgoRequestRecord> {
    const records = readDemoRequests();
    const index = records.findIndex((r) => r.requestId === id);
    if (index === -1) {
      throw new ApiError(404, 'NOT_FOUND', 'NGO request not found');
    }
    const existing = records[index];
    if (existing.status !== 'PENDING') {
      throw new ApiError(409, 'CONFLICT', 'Only PENDING requests can be cancelled');
    }
    const updated: NgoRequestRecord = {
      ...existing,
      status: 'CANCELLED',
      cancelledAt: new Date().toISOString(),
    };
    records[index] = updated;
    writeDemoRequests(records);
    return updated;
  }
}
