import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, generateIdempotencyKey, type ApiRequestOptions } from '@/lib/api-client';
import { authProvider } from '@/lib/auth-provider';
import type { DonationItem, DonationStatus, DropLocation } from '@/types/donation';
import type { NgoRequestRecord } from '@/features/ngo/types/ngo-request.types';

export interface StaffDonation {
  donationId: string;
  locationId: string;
  locationName: string;
  declaredItems: DonationItem[];
  status: DonationStatus;
  submittedAt?: string;
}

export interface Batch {
  id: string;
  synthetic?: boolean;
  locationId: string;
  donationIds: string[];
  donations: { donationId: string; declaredItems: DonationItem[] }[];
  assigned: boolean;
  assignedVolunteerId?: string;
  inspections?: { donationId: string; items: { category: string; quantity: number; rejected: number; reason?: string }[] }[];
  status: 'CREATED' | 'COLLECTED' | 'VERIFIED' | 'CANCELLED';
}

export interface Delivery {
  id: string;
  requestId: string;
  items: { category: string; quantity: number }[];
  status: 'PENDING_ASSIGNMENT' | 'ASSIGNED' | 'PICKED_UP' | 'IN_TRANSIT' | 'DELIVERED' | 'DISCREPANCY';
  ngoId: string;
  assignedVolunteerId?: string;
  reservedAllocations: { locationId: string; category: string; quantity: number }[];
  received?: { category: string; quantity: number }[];
  discrepancy?: string;
}

export interface StockRow {
  category: string;
  available: number;
  reserved: number;
  pickedUp: number;
  inTransit: number;
  delivered: number;
  missing: number;
}

export interface StaffAccount {
  id: string;
  name: string;
  email: string;
  active: boolean;
}

export interface RegistrationRecord {
  requestId: string;
  role: 'VOLUNTEER' | 'NGO';
  name: string;
  email: string;
  phone?: string;
  affiliation: string;
  campusId?: string;
  preferredLocation?: string;
  availability?: string;
  registrationNumber?: string;
  address?: string;
  message: string;
  passwordConfigured?: boolean;
  requestedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  accountId?: string;
  status: 'PENDING' | 'APPROVING' | 'APPROVED' | 'REJECTED';
}

export interface Dashboard {
  donations: StaffDonation[];
  batches: Batch[];
  requests: NgoRequestRecord[];
  deliveries: Delivery[];
  inventory: StockRow[];
  inventoryByLocation: (StockRow & { locationId: string; version: number })[];
  locations: Omit<DropLocation, 'landmark'>[];
  volunteers: StaffAccount[];
  ngos: StaffAccount[];
  registrations?: RegistrationRecord[];
  audits: { auditId: string; action: string; subject: string; role: string; at: string; metadata?: Record<string, unknown> }[];
}

export const label = (value: string) => value.toLowerCase().replaceAll('_', ' ');

export function useStaffQuery<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: ['operations', path],
    queryFn: ({ signal }) => apiFetch<T>(path, { signal, token: authProvider.getAccessToken() }),
    enabled,
    retry: false,
    refetchOnMount: 'always',
  });
}

export function useUnreadNotificationsCount(enabled = true) {
  const query = useQuery({
    queryKey: ['operations', 'notifications-unread'],
    queryFn: async ({ signal }) => {
      const response = await apiFetch<{ data: { id: string; read: boolean }[] }>('/notifications?limit=50', {
        signal,
        token: authProvider.getAccessToken(),
        envelope: true,
      });
      return response.data.filter((item) => !item.read).length;
    },
    enabled: enabled && Boolean(authProvider.getAccessToken()),
    retry: false,
    staleTime: 30_000,
  });
  return query.data ?? 0;
}

export function useStaffAction() {
  const client = useQueryClient();
  const pendingKey = useRef<{ signature: string; key: string }>();
  return useMutation({
    mutationFn: ({ path, body, method = 'POST', once = false }: {
      path: string; body?: unknown; method?: ApiRequestOptions['method']; once?: boolean;
    }) => {
      const signature = JSON.stringify({ path, method, body });
      if (once && pendingKey.current?.signature !== signature) {
        pendingKey.current = { signature, key: generateIdempotencyKey() };
      }
      return apiFetch(path, { method, body, token: authProvider.getAccessToken(), idempotencyKey: once ? pendingKey.current?.key : undefined });
    },
    onSuccess: async () => {
      pendingKey.current = undefined;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['operations'] }),
        client.invalidateQueries({ queryKey: ['ngo-requests'] }),
        client.invalidateQueries({ queryKey: ['drop-points'] }),
      ]);
    },
  });
}
