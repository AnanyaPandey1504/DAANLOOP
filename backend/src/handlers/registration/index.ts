import type { APIGatewayProxyEvent } from 'aws-lambda';
import { DeleteCommand, GetCommand, PutCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { getDynamoDbClient } from '../../shared/dynamodb';
import { requireEnv } from '../../shared/env';
import { requireRole } from '../../shared/auth';
import { errorResponse, successResponse } from '../../shared/response';
import { parseJsonBody, validateWithSchema } from '../../shared/validation';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors';
import { scanRows } from '../../shared/read-all';
import { buildAuditLogItem } from '../../shared/audit';
import { auditWrite } from '../../shared/audit-repository';
import { CognitoDirectory } from '../../modules/admin/directory/cognito-directory';
import {
  approvalInput,
  newRegistration,
  publicRegistration,
  registrationAccountName,
  registrationInput,
  requestIdInput,
  type RegistrationRequest,
} from '../../modules/registration/registration';

const table = () => requireEnv('REGISTRATION_REQUESTS_TABLE');
const directory = new CognitoDirectory();
const idFrom = (event: APIGatewayProxyEvent) => validateWithSchema(requestIdInput, event.pathParameters?.id);
const conditionalFailure = (error: unknown) => error instanceof Error && error.name === 'ConditionalCheckFailedException';

async function deleteCreatingRow(requestId: string) {
  await getDynamoDbClient()
    .send(new DeleteCommand({
      TableName: table(),
      Key: { requestId },
      ConditionExpression: '#status = :creating',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':creating': 'CREATING' },
    }))
    .catch(() => {});
}

export async function submit(event: APIGatewayProxyEvent) {
  try {
    const parsed = parseJsonBody(event, registrationInput);
    const { password } = parsed;
    const item = newRegistration(parsed);
    const creatingItem: RegistrationRequest = { ...item, status: 'CREATING' };

    try {
      await getDynamoDbClient().send(new PutCommand({
        TableName: table(),
        Item: creatingItem,
        ConditionExpression: 'attribute_not_exists(requestId)',
      }));
    } catch (error) {
      // Keep repeated submissions idempotent without disclosing whether an email is registered.
      if (!conditionalFailure(error)) throw error;
      return successResponse({ submitted: true }, 202);
    }

    let pendingUser: { id: string; username: string } | null;
    try {
      pendingUser = await directory.createPending({
        name: registrationAccountName(item),
        email: item.email,
        password,
      });
    } catch (error) {
      await deleteCreatingRow(item.requestId);
      throw error;
    }

    if (!pendingUser) {
      // Email already exists in Cognito; remove transient row and return uniform 202 without enumeration.
      await deleteCreatingRow(item.requestId);
      return successResponse({ submitted: true }, 202);
    }

    try {
      await getDynamoDbClient().send(new UpdateCommand({
        TableName: table(),
        Key: { requestId: item.requestId },
        ConditionExpression: '#status = :creating',
        UpdateExpression: 'SET #status = :pending, accountId = :accountId, accountUsername = :accountUsername, passwordConfigured = :pwd',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':creating': 'CREATING',
          ':pending': 'PENDING',
          ':accountId': pendingUser.id,
          ':accountUsername': pendingUser.username,
          ':pwd': true,
        },
      }));
    } catch (error) {
      await directory.deletePending(pendingUser.username, true).catch(() => {});
      await deleteCreatingRow(item.requestId);
      throw error;
    }

    return successResponse({ submitted: true }, 202);
  } catch (error) { return errorResponse(error); }
}

export async function list(event: APIGatewayProxyEvent) {
  try {
    requireRole(event, ['ADMIN']);
    const rows = await scanRows<RegistrationRequest>(table());
    return successResponse(
      rows
        .filter((row) => row.status !== 'CREATING')
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
        .map(publicRegistration),
    );
  } catch (error) { return errorResponse(error); }
}

async function transition(requestId: string, from: RegistrationRequest['status'], to: RegistrationRequest['status'], actorId: string, expectedReviewAt?: string) {
  try {
    const result = await getDynamoDbClient().send(new UpdateCommand({
      TableName: table(),
      Key: { requestId },
      ConditionExpression: '#status = :from' + (expectedReviewAt ? ' AND reviewedAt = :expected' : ''),
      UpdateExpression: 'SET #status = :to, reviewedAt = :at, reviewedBy = :actor',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: {
        ':from': from,
        ':to': to,
        ':at': new Date().toISOString(),
        ':actor': actorId,
        ...(expectedReviewAt ? { ':expected': expectedReviewAt } : {}),
      },
      ReturnValues: 'ALL_NEW',
    }));
    return result.Attributes as RegistrationRequest;
  } catch (error) {
    if (conditionalFailure(error)) throw new ConflictError('This registration has already been reviewed or is being approved.');
    throw error;
  }
}

async function finishReview(request: RegistrationRequest, status: 'APPROVED' | 'REJECTED', actorId: string, accountId?: string) {
  const reviewed: RegistrationRequest = { ...request, status, reviewedAt: new Date().toISOString(), reviewedBy: actorId, ...(accountId ? { accountId } : {}) };
  const audit = buildAuditLogItem({ entityType: 'REGISTRATION_REQUEST', entityId: request.requestId, actorId, actorRole: 'ADMIN', action: `REGISTRATION_${status}` });
  try {
    await getDynamoDbClient().send(new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table(),
            Item: reviewed,
            ConditionExpression: '#status = :status' + (request.reviewedAt ? ' AND reviewedAt = :reviewedAt' : ''),
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: { ':status': request.status, ...(request.reviewedAt ? { ':reviewedAt': request.reviewedAt } : {}) },
          },
        },
        auditWrite(audit),
      ],
    }));
  } catch (error) {
    if (error instanceof Error && error.name === 'TransactionCanceledException' && 'CancellationReasons' in error && Array.isArray(error.CancellationReasons) && error.CancellationReasons[0]?.Code === 'ConditionalCheckFailed') {
      throw new ConflictError('This registration has already been reviewed or is being approved.');
    }
    throw error;
  }
  return publicRegistration(reviewed);
}

export async function approve(event: APIGatewayProxyEvent) {
  try {
    const actor = requireRole(event, ['ADMIN']);
    const requestId = idFrom(event);
    const { password } = event.body && event.body.trim().length > 0 ? parseJsonBody(event, approvalInput) : { password: undefined };
    const result = await getDynamoDbClient().send(new GetCommand({ TableName: table(), Key: { requestId }, ConsistentRead: true }));
    const request = result.Item as RegistrationRequest | undefined;
    if (!request || request.status === 'CREATING') throw new NotFoundError('Registration request not found.');
    if (request.status === 'APPROVED') return successResponse(publicRegistration(request));
    const recovering = request.status === 'APPROVING' && request.reviewedAt !== undefined && Date.now() - Date.parse(request.reviewedAt) > 120_000;
    if (request.status !== 'PENDING' && !recovering) throw new ConflictError('This registration has already been reviewed or is being approved.');
    if (!request.passwordConfigured && !password) {
      throw new ValidationError('Enter an initial password for this registration request.');
    }
    const claim = await transition(requestId, request.status, 'APPROVING', actor.userId, recovering ? request.reviewedAt : undefined);

    const existing = recovering ? (await directory.all(request.role)).find((account) => account.email.toLowerCase() === request.email && account.active) : undefined;
    let account: { id: string };
    try {
      if (existing) {
        account = existing;
      } else if (request.passwordConfigured) {
        account = await directory.activatePending(request.role, request.accountUsername ?? request.email, request.accountId);
      } else {
        account = await directory.create(request.role, { name: registrationAccountName(request), email: request.email, password: password! });
      }
    } catch (error) {
      await transition(requestId, 'APPROVING', 'PENDING', actor.userId, claim.reviewedAt);
      throw error;
    }
    return successResponse(await finishReview(claim, 'APPROVED', actor.userId, account.id));
  } catch (error) { return errorResponse(error); }
}

export async function reject(event: APIGatewayProxyEvent) {
  try {
    const actor = requireRole(event, ['ADMIN']);
    const requestId = idFrom(event);
    const stored = await getDynamoDbClient().send(new GetCommand({ TableName: table(), Key: { requestId }, ConsistentRead: true }));
    const request = stored.Item as RegistrationRequest | undefined;
    if (!request || request.status === 'CREATING') throw new NotFoundError('Registration request not found.');
    if (request.status === 'REJECTED') return successResponse(publicRegistration(request));
    if (request.status !== 'PENDING') throw new ConflictError('This registration has already been reviewed or is being approved.');
    if (request.passwordConfigured) {
      await directory.deletePending(request.accountUsername ?? request.email);
    }
    return successResponse(await finishReview(request, 'REJECTED', actor.userId));
  } catch (error) { return errorResponse(error); }
}
