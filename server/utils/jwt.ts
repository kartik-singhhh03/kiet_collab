import jwt, { type SignOptions } from 'jsonwebtoken';

interface TokenPayload {
  userId: string;
}

export function signToken(userId: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  const expiresIn = (process.env.JWT_EXPIRES_IN ?? '7d') as SignOptions['expiresIn'];
  const options: SignOptions = { expiresIn };
  return jwt.sign({ userId } satisfies TokenPayload, secret, options);
}

export function verifyToken(token: string): TokenPayload {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return jwt.verify(token, secret) as TokenPayload;
}
