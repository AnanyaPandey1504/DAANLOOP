import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { z } from 'zod';
import { requireRole } from '../../../shared/auth';
import { errorResponse, successResponse } from '../../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../../shared/validation';
import { CognitoDirectory } from '../../../modules/admin/directory/cognito-directory';
import { buildAuditLogItem } from '../../../shared/audit';
import { persistAudit } from '../../../shared/audit-repository';

const directory = new CognitoDirectory();

function create(role: 'NGO' | 'VOLUNTEER') {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const auth = requireRole(event, ['ADMIN']);
      const input = parseJsonBody(event, z.object({ name: z.string().trim().min(2).max(100), email: z.string().email().max(254), password: z.string().min(10).max(128) }));
      const account = await directory.create(role, input);
      await persistAudit(buildAuditLogItem({ entityType: 'STAFF_ACCOUNT', entityId: account.id, actorId: auth.userId, actorRole: 'ADMIN', action: 'ACCOUNT_CREATED' }));
      return successResponse(account, 201);
    } catch (error) { return errorResponse(error); }
  };
}
function update(role: 'NGO' | 'VOLUNTEER') {
  return async (event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> => {
    try {
      const auth = requireRole(event, ['ADMIN']);
      const id = validateWithSchema(z.string().min(1).max(100), event.pathParameters?.id, 'Invalid account ID');
      const { active } = parseJsonBody(event, z.object({ active: z.boolean() }));
      const account = await directory.setActive(role, id, active);
      await persistAudit(buildAuditLogItem({ entityType: 'STAFF_ACCOUNT', entityId: id, actorId: auth.userId, actorRole: 'ADMIN', action: active ? 'ACCOUNT_RESUMED' : 'ACCOUNT_PAUSED' }));
      return successResponse(account);
    } catch (error) { return errorResponse(error); }
  };
}
export const createNgo = create('NGO');
export const createVolunteer = create('VOLUNTEER');
export const updateNgo = update('NGO');
export const updateVolunteer = update('VOLUNTEER');
