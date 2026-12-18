import type { APIGatewayProxyEvent } from 'aws-lambda';
import { ForbiddenError, UnauthorizedError } from './errors';

export const USER_ROLES = ['ADMIN', 'VOLUNTEER', 'NGO'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface AuthContext {
  userId: string;
  roles: UserRole[];
  email?: string;
}

function parseCognitoGroups(rawGroups: unknown): string[] {
  if (Array.isArray(rawGroups)) {
    return rawGroups.filter((group): group is string => typeof group === 'string');
  }
  if (typeof rawGroups !== 'string') {
    return [];
  }
  const trimmed = rawGroups.trim();
  if (!trimmed) return [];

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.filter((group): group is string => typeof group === 'string');
    }
  } catch {
    // Fall through to bracket/comma-delimited parsing below.
  }

  // HTTP API v2 formats multi-value JWT array claims as "[ADMIN VOLUNTEER]".
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(/[\s,]+/)
      .map((group) => group.replace(/^['"]|['"]$/g, '').trim())
      .filter(Boolean);
  }

  return trimmed
    .split(',')
    .map((group) => group.trim())
    .filter(Boolean);
}

/**
 * Extracts and validates Cognito user claims from trusted API Gateway authorizer context
 * (supports both REST API v1 and HTTP API v2 JWT authorizer shapes).
 */
export function getAuthContext(event: APIGatewayProxyEvent): AuthContext {
  const authorizer = event.requestContext?.authorizer as
    | { claims?: Record<string, unknown>; jwt?: { claims?: Record<string, unknown> } }
    | undefined;
  const claims = authorizer?.claims ?? authorizer?.jwt?.claims;

  if (!claims || typeof claims.sub !== 'string' || claims.sub.length === 0) {
    throw new UnauthorizedError('Missing or invalid Cognito authorizer claims');
  }

  if (
    typeof claims.token_use === 'string' &&
    claims.token_use !== 'id' &&
    claims.token_use !== 'access'
  ) {
    throw new UnauthorizedError('Unsupported Cognito token type');
  }

  const groupList = parseCognitoGroups(claims['cognito:groups']);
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
