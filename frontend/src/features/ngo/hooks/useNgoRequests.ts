import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { generateIdempotencyKey } from '@/lib/api-client';
import {
  cancelNgoRequest,
  createNgoRequest,
  getNgoRequest,
  listNgoRequests,
} from '../api/ngo-requests.api';
import type { CreateNgoRequestPayload } from '../types/ngo-request.types';

export const ngoRequestKeys = {
  all: ['ngo-requests'] as const,
  list: (limit?: number, nextToken?: string) =>
    ['ngo-requests', 'list', { limit, nextToken }] as const,
  detail: (id: string) => ['ngo-requests', 'detail', id] as const,
};

export function useNgoRequestsList(limit = 20, nextToken?: string) {
  return useQuery({
    queryKey: ngoRequestKeys.list(limit, nextToken),
    queryFn: () => listNgoRequests({ limit, nextToken }),
  });
}

export function useNgoRequestDetail(id: string) {
  return useQuery({
    queryKey: ngoRequestKeys.detail(id),
    queryFn: () => getNgoRequest(id),
    enabled: Boolean(id),
  });
}

export function useCreateNgoRequest() {
  const queryClient = useQueryClient();
  const pendingKey = useRef<{ signature: string; key: string }>();
  return useMutation({
    mutationFn: (payload: CreateNgoRequestPayload) => {
      const signature = JSON.stringify(payload);
      if (pendingKey.current?.signature !== signature) {
        pendingKey.current = { signature, key: generateIdempotencyKey() };
      }
      return createNgoRequest(payload, pendingKey.current.key);
    },
    onSuccess: () => {
      pendingKey.current = undefined;
      queryClient.invalidateQueries({ queryKey: ngoRequestKeys.all });
    },
  });
}

export function useCancelNgoRequest(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelNgoRequest(id),
    onSuccess: (updated) => {
      queryClient.setQueryData(ngoRequestKeys.detail(id), updated);
      queryClient.invalidateQueries({ queryKey: ngoRequestKeys.all });
    },
  });
}
