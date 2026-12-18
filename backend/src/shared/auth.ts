import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ForbiddenError, UnauthorizedError } from './errors';

export const USER_ROLES = ['ADMIN', 'VOLUNTEER', 'NGO'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface AuthContext {
  userId: string;
  roles: UserRole[];
  email?: string;
}

/**
 * Extracts and validates Cognito user claims from trusted API Gateway authorizer context.
 */
export function getAuthContext(event: APIGatewayProxyEvent): AuthContext {
  const claims = event.requestContext?.authorizer?.claims as
    | Record<string, unknown>
    | undefined;

  if (!claims || typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new UnauthorizedError('Missing or invalid Cognito authorizer claims');
  }

  const rawGroups = claims['cognito:groups'];
  let groupList: string[] = [];
  if (Array.isArray(rawGroups)) groupList = rawGroups.filter((group): group is string => typeof group === 'string');
  else if (typeof rawGroups === 'string') {
    try {
      const parsed: unknown = JSON.parse(rawGroups);
      if (Array.isArray(parsed)) groupList = parsed.filter((group): group is string => typeof group === 'string');
      else groupList = rawGroups.split(',').map((group) => group.trim()).filter(Boolean);
    } catch {
      groupList = rawGroups.split(',').map((group) => group.trim()).filter(Boolean);
    }
  }

  const roles = groupList.filter((g): g is UserRole =>
    (USER_ROLES as readonly string[]).includes(g)
  );

  return {
    userId: claims.sub,
    roles,
    email: typeof claims.email === 'string' ? claims.email : undefined,
  };
}

/**
 * Ensures the authenticated user holds at least one of the allowed Cognito roles.
 */
export function requireRole(
  event: APIGatewayProxyEvent,
  allowedRoles: readonly UserRole[]
): AuthContext {
  const auth = getAuthContext(event);
  const hasRole = auth.roles.some((role) => allowedRoles.includes(role));

  if (!hasRole) {
    throw new ForbiddenError(
      `Requires one of roles: ${allowedRoles.join(', ')}`
    );
  }

  return auth;
}
