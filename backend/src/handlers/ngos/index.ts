import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { requireRole } from '../../shared/auth';
import { successResponse, errorResponse } from '../../shared/response';
import { RealInventoryReadService } from '../../modules/inventory/dynamodb-inventory-read.service';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import { NotFoundError } from '../../shared/errors';

export async function inventory(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    requireRole(event, ['NGO']);
    return successResponse(await new RealInventoryReadService().summary());
  } catch (error) { return errorResponse(error); }
}
export async function profile(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  try {
    const auth = requireRole(event, ['NGO']);
    const account = await new CognitoDirectory().getNgoById(auth.userId);
    if (!account) throw new NotFoundError('NGO account not found.');
    return successResponse(account);
  } catch (error) { return errorResponse(error); }
}
