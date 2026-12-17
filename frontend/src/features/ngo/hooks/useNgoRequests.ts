import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  return useMutation({
    mutationFn: (payload: CreateNgoRequestPayload) => createNgoRequest(payload),
    onSuccess: () => {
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
