import { Request, Response, NextFunction, RequestHandler } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-do-not-use-in-prod';
const TOKEN_TTL = process.env.JWT_TTL || '15m';

// Demo creds — for an integration sample only. In production this would be
// an IdP (Azure AD, Auth0, etc.) and the gateway would just verify the JWT.
const DEMO_USER = process.env.DEMO_USER || 'admin';
const DEMO_PASS = process.env.DEMO_PASS || 'admin';

export interface AuthedRequest extends Request {
  user?: string | JwtPayload;
}

export function login(username: string, password: string): string | null {
  if (username !== DEMO_USER || password !== DEMO_PASS) return null;
  return jwt.sign({ sub: username, scope: 'admin' }, JWT_SECRET, { expiresIn: TOKEN_TTL } as jwt.SignOptions);
}

export const requireJwt: RequestHandler = (req: AuthedRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'missing or malformed Authorization header' });
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'invalid or expired token', detail: (err as Error).message });
  }
};
