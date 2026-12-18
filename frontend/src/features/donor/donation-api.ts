import { apiFetch } from '@/lib/api-client';
import type { DonationItem, DonationTrackResponse, DropLocation } from '@/types/donation';

export type DonationReceipt = { donationId: string; trackingToken: string; submittedAt: string };
export type Draft = { donationId: string; draftSecret?: string };
const draftHeaders = (draft: Draft) => draft.draftSecret ? { 'X-Donation-Draft': draft.draftSecret } : undefined;

export type PublicDropPoint = Pick<DropLocation, 'locationId' | 'locationName' | 'active'> & { qrReference?: string };

export function listDropPoints(signal?: AbortSignal) {
  return apiFetch<PublicDropPoint[]>('/locations', { signal });
}

export function resolveDropPoint(reference: string, signal?: AbortSignal) {
  return apiFetch<Pick<DropLocation, 'locationId' | 'locationName'>>('/locations/resolve/' + encodeURIComponent(reference), { signal });
}

export function createDraft(qrReference: string, declaredItems: DonationItem[]) {
  return apiFetch<Draft>('/donations', { method: 'POST', body: { qrReference, declaredItems } });
}

export function preparePhoto(draft: Draft, file: File) {
  return apiFetch<{ uploadUrl: string }>('/donations/' + draft.donationId + '/photo-upload', {
    method: 'POST',
    headers: draftHeaders(draft),
    body: { contentType: file.type, contentLength: file.size },
  });
}

export function submitDraft(draft: Draft, key: string) {
  return apiFetch<DonationReceipt>('/donations/' + draft.donationId + '/submit', {
    method: 'POST',
    headers: draftHeaders(draft),
    idempotencyKey: key,
  });
}

export function trackDonation(donationId: string, trackingToken: string) {
  return apiFetch<DonationTrackResponse>('/donations/track', { method: 'POST', body: { donationId, trackingToken } });
}
