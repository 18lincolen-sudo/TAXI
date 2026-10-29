export function parseAdminUids(value = '') {
  return new Set(String(value).split(',').map(uid => uid.trim()).filter(Boolean));
}

export function createAuthMiddleware({ verifyIdToken, allowedUids }) {
  return async function requireMasterAdmin(req, res, next) {
    const header = req.get('authorization') || '';
    const match = /^Bearer ([^\s]+)$/.exec(header);
    if (!match) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
      const identity = await verifyIdToken(match[1]);
      if (!identity?.uid || !allowedUids.has(identity.uid)) {
        return res.status(403).json({ error: 'This account is not authorized to use MASTER.' });
      }
      req.masterAdmin = {
        uid: identity.uid,
        email: typeof identity.email === 'string' ? identity.email : null
      };
      return next();
    } catch (error) {
      console.warn('MASTER authentication rejected:', error?.code || 'invalid-token');
      return res.status(401).json({ error: 'The authentication token is invalid or expired.' });
    }
  };
}
