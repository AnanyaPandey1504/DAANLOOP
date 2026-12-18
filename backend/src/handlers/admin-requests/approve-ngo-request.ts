import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { requireIdempotencyKey } from '../../shared/idempotency';
import { approveNgoRequestParamSchema } from '../../modules/admin-requests/admin-requests.schema';
import { approvalRequestSchema, approveAtomically } from '../../modules/admin-requests/atomic-approval';

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['ADMIN']);
    const { id } = validateWithSchema(approveNgoRequestParamSchema, event.pathParameters ?? {}, 'Invalid path parameters');
    const input = parseJsonBody(event, approvalRequestSchema);
    return successResponse(await approveAtomically(auth.userId, id, requireIdempotencyKey(event), input));
  } catch (err) {
    return errorResponse(err);
  }
}
