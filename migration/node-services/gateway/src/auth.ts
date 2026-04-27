import { Request, Response, NextFunction, RequestHandler } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { config } from './config';

export interface AuthedRequest extends Request {
  user?: string | JwtPayload;
}

export function login(username: string, password: string): string | null {
  if (username !== config.DEMO_USER || password !== config.DEMO_PASS) return null;
  return jwt.sign(
    { sub: username, scope: 'admin' },
    config.JWT_SECRET,
    { expiresIn: config.JWT_TTL } as jwt.SignOptions,
  );
}

export const requireJwt: RequestHandler = (req: AuthedRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'missing or malformed Authorization header' });
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = jwt.verify(token, config.JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: 'invalid or expired token', detail: (err as Error).message });
  }
};
