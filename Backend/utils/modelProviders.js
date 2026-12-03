const { randomBytes, createCipheriv, createDecipheriv } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const User = require('../models/User.model');
const ModelProvider = require('../models/ModelProvider.model');

const PROVIDERS = {
    openai: { name: 'ChatGPT', model: 'gpt-4.1-mini', url: 'https://api.openai.com/v1/chat/completions' },
    gemini: { name: 'Gemini', model: 'gemini-2.5-flash', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' },
    // llama-3.3-70b-versatile was shut down on 2026-08-16. gpt-oss reasons before answering and that
    // counts against max_tokens, so small caps (e.g. 30 for classification) are raised to minTokens.
    groq: { name: 'Groq', model: 'openai/gpt-oss-120b', url: 'https://api.groq.com/openai/v1/chat/completions', params: { reasoning_effort: 'low' }, minTokens: 1024 },
};
let masterKey;
function encryptionKey() {
    if (masterKey) return masterKey;
    if (process.env.PROVIDER_ENCRYPTION_KEY) {
        masterKey = Buffer.from(process.env.PROVIDER_ENCRYPTION_KEY, 'base64');
        if (masterKey.length !== 32) { masterKey = null; throw new Error('Invalid provider encryption configuration'); }
    } else {
        if (process.env.NODE_ENV === 'production') throw new Error('Set PROVIDER_ENCRYPTION_KEY before saving provider keys');
        const file = path.join(__dirname, '../.provider-master.key');
        try { masterKey = fs.readFileSync(file); }
        catch (err) {
            if (err.code !== 'ENOENT') throw err;
            const generated = randomBytes(32);
            try { fs.writeFileSync(file, generated, { flag: 'wx', mode: 0o600 }); }
            catch (writeError) { if (writeError.code !== 'EEXIST') throw writeError; }
            masterKey = fs.readFileSync(file);
        }
        if (masterKey.length !== 32) throw new Error('Invalid provider encryption configuration');
    }
    return masterKey;
}
function encryptKey(key, email, provider) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    cipher.setAAD(Buffer.from(`${email}:${provider}`));
    const encrypted = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
}
function decryptKey(value, email, provider) {
    const bytes = Buffer.from(value, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(`${email}:${provider}`));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
}
async function providerStatus(email) {
    const [user, records] = await Promise.all([User.findOne({ email }), ModelProvider.find({ email }).select('provider updatedAt')]);
    if (!user) throw Object.assign(new Error('Account not found'), { status: 404 });
    records.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    const activeProvider = records.some(r => r.provider === user.activeModelProvider)
        ? user.activeModelProvider : records[0]?.provider || null;
    if ((user.activeModelProvider || null) !== activeProvider) {
        await User.updateOne({ email }, { $set: { activeModelProvider: activeProvider } });
    }
    return { activeProvider, providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.name, model: p.model, configured: records.some(r => r.provider === id) })) };
}
async function accountClient(email) {
    const { activeProvider: provider } = await providerStatus(email);
    if (!provider) throw Object.assign(new Error('Add an API key in Model providers to enable AI processing'), { status: 409 });
    const config = PROVIDERS[provider];
    const record = await ModelProvider.findOne({ email, provider }).select('+encryptedKey');
    if (!config || !record) throw Object.assign(new Error('Add an API key for your selected model provider in the dashboard'), { status: 409 });
    const key = decryptKey(record.encryptedKey, email, provider);
    return { provider, model: config.model, chat: { completions: { create: async (params, options = {}) => {
        try {
            const body = { ...params, ...config.params, model: config.model };
            if (config.minTokens && body.max_tokens) body.max_tokens = Math.max(body.max_tokens, config.minTokens);
            const { data } = await axios.post(config.url, body, {
                headers: { Authorization: `Bearer ${key}` }, timeout: options.timeout || 20000, signal: options.signal,
            });
            if (!data.choices?.[0]?.message?.content) throw new Error('Empty response');
            return data;
        } catch (err) {
            const status = err.response?.status;
            console.error(`${provider} request failed:`, status || err.code || err.message, String(err.response?.data?.error?.message || '').slice(0, 300));
            const message = status === 401 || status === 403 ? 'Provider rejected your API key. Update it in Model providers.'
                : status === 429 ? 'Provider quota or rate limit reached. Check your provider account.' : 'Model provider request failed. Please retry later.';
            throw Object.assign(new Error(message), { status: status || 502 });
        }
    } } } };
}
module.exports = { PROVIDERS, encryptKey, decryptKey, providerStatus, accountClient };
