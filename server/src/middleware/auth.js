import jwt from 'jsonwebtoken';

/**
 * Verify JWT Bearer token and attach authenticated user payload to req.user.
 */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res.status(500).json({ error: 'Server JWT_SECRET is not configured.' });
  }

  try {
    const payload = jwt.verify(token, secret);
    if (!Number.isInteger(payload?.id) || payload.id <= 0) {
      return res.status(401).json({ error: 'Invalid session token payload.' });
    }
    req.user = {
      id: payload.id,
      name: payload.name,
      email: payload.email,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}
