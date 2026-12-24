import crypto from 'node:crypto';

export function requireTestToken(req, res, next) {
  const configuredToken = process.env.TEST_TOOLS_TOKEN;
  const suppliedToken = req.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!configuredToken || !suppliedToken) {
    return res.status(401).json({ success: false, message: 'Testing tools are protected. A valid bearer token is required.' });
  }

  const expected = Buffer.from(configuredToken);
  const actual = Buffer.from(suppliedToken);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return res.status(403).json({ success: false, message: 'Invalid testing token.' });
  }

  next();
}
