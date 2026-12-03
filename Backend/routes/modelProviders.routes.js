const router = require('express').Router();
const { requireAccount } = require('../middlewares/auth');
const User = require('../models/User.model');
const ModelProvider = require('../models/ModelProvider.model');
const { PROVIDERS, encryptKey, providerStatus } = require('../utils/modelProviders');
router.use(requireAccount);
router.get('/', async (req, res, next) => {
    try { res.json(await providerStatus(req.session.email)); } catch (err) { next(err); }
});
router.param('provider', (req, res, next, provider) => {
    if (!Object.hasOwn(PROVIDERS, provider)) return res.status(400).json({ error: 'Unknown model provider' });
    next();
});
router.put('/:provider', async (req, res, next) => {
    const { apiKey } = req.body;
    if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{10,512}$/.test(apiKey.trim())) return res.status(400).json({ error: 'Enter a valid API key (10–512 characters without spaces)' });
    try {
        const email = req.session.email, provider = req.params.provider;
        if (!await User.exists({ email })) return res.status(404).json({ error: 'Account not found' });
        const wasEnabled = (await providerStatus(email)).activeProvider;
        await ModelProvider.findOneAndUpdate({ email, provider }, { $set: { encryptedKey: encryptKey(apiKey.trim(), email, provider) } }, { upsert: true, runValidators: true });
        // Switching AI processing on starts from now: mail that arrived while it was off is history.
        await User.updateOne({ email }, { $set: { activeModelProvider: provider, ...(wasEnabled ? {} : { processMailAfter: new Date() }) } });
        res.json(await providerStatus(email));
    } catch (err) { next(err); }
});
router.post('/:provider/select', async (req, res, next) => {
    try {
        const email = req.session.email, provider = req.params.provider;
        if (!await ModelProvider.exists({ email, provider })) return res.status(409).json({ error: 'Save an API key before selecting this provider' });
        await User.updateOne({ email }, { $set: { activeModelProvider: provider } });
        res.json(await providerStatus(email));
    } catch (err) { next(err); }
});
router.delete('/:provider', async (req, res, next) => {
    try {
        await ModelProvider.deleteOne({ email: req.session.email, provider: req.params.provider });
        res.json(await providerStatus(req.session.email));
    } catch (err) { next(err); }
});
module.exports = { modelProvidersRouter: router };
