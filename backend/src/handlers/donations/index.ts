import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DonationService } from '../../modules/donations/donation.service';
import { createDonationSchema, donationIdSchema, photoUploadSchema, trackDonationSchema } from '../../modules/donations/donation.schema';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { errorResponse, successResponse } from '../../shared/response';
import { AppError, InternalError } from '../../shared/errors';
import { z } from 'zod';

const donationService = new DonationService();

function handler(work: (event: APIGatewayProxyEvent) => Promise<unknown>, status = 200) {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      return successResponse(await work(event), status);
    } catch (error) {
      if (error instanceof AppError) return errorResponse(error);
      // Log only error class name — never request bodies, draft credentials, tracking tokens or signed URLs.
      console.error('Unhandled donation handler error:', error instanceof Error ? error.name : 'UnknownError');
      return errorResponse(new InternalError());
    }
  };
}
const idFrom = (event: APIGatewayProxyEvent) => validateWithSchema(donationIdSchema, event.pathParameters?.id, 'Invalid donation ID');
const draftSecret = (event: APIGatewayProxyEvent) => Object.entries(event.headers ?? {}).find(([key]) => key.toLowerCase() === 'x-donation-draft')?.[1] ?? '';

export const listLocations = handler(() => donationService.listLocations());
export const resolveLocation = handler((event) => donationService.resolve(validateWithSchema(z.string().regex(/^[A-Za-z0-9_-]{4,100}$/), event.pathParameters?.qrReference, 'Invalid QR reference')));
export const createDonation = handler((event) => donationService.create(parseJsonBody(event, createDonationSchema)), 201);
export const photoUpload = handler((event) => donationService.upload(idFrom(event), draftSecret(event), parseJsonBody(event, photoUploadSchema)));
export const submitDonation = handler((event) => donationService.submit(idFrom(event), draftSecret(event), requireIdempotencyKey(event)));
export const trackDonation = handler((event) => donationService.track(parseJsonBody(event, trackDonationSchema)));
