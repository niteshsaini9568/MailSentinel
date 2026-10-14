require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { assessEmail, validateSettings } = require('./utils/phishTrace');

function createFixtureApp(options = {}) {
    const app = express();
    app.use(cors({ origin: 'http://localhost:3000' }));
    app.use(express.json({ limit: '64kb' }));
    app.post('/api/fixtures/assess', async (req, res) => {
        if (typeof req.body.subject !== 'string' || typeof req.body.body !== 'string' || req.body.subject.length > 500 || req.body.body.length > 12000) return res.status(400).json({ error: 'Provide a subject (max 500) and synthetic body (max 12000)' });
        try {
            const settings = validateSettings({ enabled: true, organisations: req.body.organisations || [] });
            const message = { id: 'synthetic-demo', payload: { mimeType: 'text/plain', headers: [
                { name: 'From', value: 'Synthetic sender <sender@demo.example>' }, { name: 'Subject', value: req.body.subject },
            ], body: { data: Buffer.from(req.body.body).toString('base64url') } } };
            res.json({ synthetic: true, phishTrace: await assessEmail(message, settings, options) });
        } catch { res.status(400).json({ error: 'Invalid fixture settings or input' }); }
    });
    return app;
}
if (require.main === module) createFixtureApp().listen(2003, '127.0.0.1', () => console.log('Synthetic PhishTrace demo on http://127.0.0.1:2003. No Gmail or database access.'));
module.exports = { createFixtureApp };
