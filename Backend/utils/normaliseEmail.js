const { Parser } = require('htmlparser2');
const addressparser = require('nodemailer/lib/addressparser');
const { createHash } = require('node:crypto');

const MAX_CONTENT = 64000;
const MAX_PARTS = 80;

function hostname(value) {
    try {
        const url = new URL(value);
        return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
            ? url.hostname.toLowerCase().replace(/\.$/, '') : null;
    } catch { return null; }
}

function mailbox(value) {
    const addresses = addressparser(value || '', { flatten: true });
    if (addresses.length !== 1 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(addresses[0].address)) return null;
    return addresses[0].address.toLowerCase();
}

function normaliseEmail(message, account = '') {
    const gaps = new Set();
    const sources = [];
    const links = [];
    const headers = message.payload?.headers || [];
    let remaining = MAX_CONTENT;
    let parts = 0;
    let bodyCount = 0;
    function add(id, text) {
        text = String(text || '');
        if (text.length > remaining) gaps.add('content_truncated');
        const bounded = text.slice(0, remaining);
        remaining -= bounded.length;
        if (bounded.trim()) sources.push({ id, text: bounded });
        return bounded;
    }
    function header(name) {
        const found = headers.filter(h => String(h.name).toLowerCase() === name);
        if (found.length > 1) { gaps.add(`ambiguous_${name}`); return ''; }
        return add(`header-${name}`, found[0]?.value);
    }
    const subject = header('subject');
    const fromHeader = header('from');
    const replyHeader = header('reply-to');
    const from = mailbox(fromHeader);
    const replyTo = mailbox(replyHeader);
    if (!from) gaps.add('missing_or_ambiguous_sender');
    if (replyHeader && !replyTo) gaps.add('ambiguous_reply_to');

    function htmlText(html, bodyId) {
        let text = '';
        let hidden = 0;
        let anchor = null;
        const parser = new Parser({
            onopentag(name, attrs) {
                if (['script', 'style', 'template', 'noscript'].includes(name)) hidden++;
                if (hidden) return;
                if (['p', 'div', 'br', 'li', 'blockquote'].includes(name)) text += '\n';
                if (name === 'blockquote') text += '[Quoted content]\n';
                if (name === 'a') anchor = { href: String(attrs.href || '').slice(0, 2048), text: '' };
                if (name === 'a' && String(attrs.href || '').length > 2048) gaps.add('link_truncated');
            },
            ontext(chunk) { if (!hidden) { text += chunk; if (anchor) anchor.text += chunk; } },
            onclosetag(name) {
                if (['script', 'style', 'template', 'noscript'].includes(name)) hidden = Math.max(0, hidden - 1);
                if (name === 'blockquote' && !hidden) text += '\n[End quoted content]\n';
                if (name === 'a' && anchor) {
                    if (links.length < 100) {
                        const id = `link-${links.length + 1}`;
                        const value = `${anchor.text.trim()} -> ${anchor.href}`;
                        const excerpt = add(id, value);
                        if (excerpt === value) links.push({ id, bodyId, text: anchor.text.trim(), href: anchor.href, host: hostname(anchor.href) });
                        if (!hostname(anchor.href)) gaps.add('unsupported_or_malformed_link');
                    } else gaps.add('links_truncated');
                    anchor = null;
                }
            },
        }, { decodeEntities: true });
        parser.write(html); parser.end();
        return text;
    }

    function walk(part, depth = 0) {
        if (!part) return;
        if (++parts > MAX_PARTS || depth > 12) { gaps.add('mime_limit'); return; }
        const disposition = (part.headers || []).find(h => h.name.toLowerCase() === 'content-disposition')?.value || '';
        if (part.filename || part.body?.attachmentId || /^attachment\b/i.test(disposition)) { gaps.add('attachments_not_scanned'); return; }
        if (part.parts) {
            for (const child of part.parts.slice(0, MAX_PARTS)) walk(child, depth + 1);
            if (part.parts.length > MAX_PARTS) gaps.add('mime_limit');
        }
        const type = String(part.mimeType || '').toLowerCase();
        if (!type.startsWith('multipart/') && !['text/plain', 'text/html'].includes(type)) gaps.add('unsupported_mime');
        if (!part.body?.data) return;
        if (!['text/plain', 'text/html'].includes(type)) return;
        if (remaining <= 0) { gaps.add('content_truncated'); return; }
        const contentType = (part.headers || []).find(h => h.name.toLowerCase() === 'content-type')?.value || '';
        const charset = contentType.match(/charset=["']?([^;\s"']+)/i)?.[1]?.toLowerCase();
        if (charset && !['utf-8', 'utf8', 'us-ascii'].includes(charset)) { gaps.add('unsupported_charset'); return; }
        const encoded = part.body.data;
        if (typeof encoded !== 'string' || !/^[A-Za-z0-9_+/=-]*$/.test(encoded)) { gaps.add('invalid_base64'); return; }
        const maxEncoded = Math.ceil(MAX_CONTENT * 4 / 3);
        if (encoded.length > maxEncoded) gaps.add('content_truncated');
        const decoded = Buffer.from(encoded.slice(0, maxEncoded), 'base64url').toString('utf8');
        if (decoded.includes('\ufffd')) gaps.add('invalid_text_encoding');
        const id = `body-${++bodyCount}`;
        add(id, type === 'text/html' ? htmlText(decoded, id) : decoded);
    }
    walk(message.payload);
    if (!sources.some(s => s.id.startsWith('body-'))) {
        gaps.add('body_unavailable');
        add('snippet', message.snippet);
    }
    const inputHash = createHash('sha256').update(JSON.stringify(sources)).digest('hex');
    // Threading metadata only: kept out of `sources` so it is never sent to a model.
    const rfcMessageId = headers.find(h => String(h.name).toLowerCase() === 'message-id')?.value?.trim();
    return { messageId: message.id, threadId: message.threadId, rfcMessageId: /^<[^<>\s]{1,900}>$/.test(rfcMessageId || '') ? rfcMessageId : null, account: account.toLowerCase(), subject, fromHeader, from, replyTo,
        sources, links, gaps: [...gaps], inputHash };
}

module.exports = { normaliseEmail, hostname, mailbox };
