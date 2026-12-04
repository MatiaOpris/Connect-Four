import { ApiError } from './http.ts';

export interface AuthenticatedPrincipal {
  userId: string;
}

export interface AuthTokenVerifier {
  verifyBearerToken(jwt: string): Promise<AuthenticatedPrincipal>;
}

export function extractBearerToken(authorizationHeader: string | null): string {
  if (!authorizationHeader) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Missing Authorization header');
  }
  const match = authorizationHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
  if (!match || !match[1]) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Malformed Bearer token');
  }
  return match[1];
}

export async function authenticateRequest(
  req: Request,
  verifier: AuthTokenVerifier,
): Promise<AuthenticatedPrincipal> {
  const token = extractBearerToken(req.headers.get('Authorization'));
  return await verifier.verifyBearerToken(token);
}
