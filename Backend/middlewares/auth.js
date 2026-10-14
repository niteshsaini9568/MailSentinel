function requireAccount(req, res, next) {
    const email = req.session?.email;
    if (!email) return res.status(401).json({ error: 'Sign in with Google again' });
    // Check every legacy account selector as well as the authenticated session.
    const selectors = [req.params?.email, req.body?.from, req.body?.userEmail, req.body?.email].filter(v => v !== undefined);
    if (selectors.some(v => typeof v !== 'string' || v.toLowerCase() !== email)) return res.status(403).json({ error: 'Account mismatch' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (!req.session.csrfToken || req.get('X-CSRF-Token') !== req.session.csrfToken)) return res.status(403).json({ error: 'Invalid CSRF token' });
    res.set('Cache-Control', 'no-store');
    next();
}
module.exports = { requireAccount };
