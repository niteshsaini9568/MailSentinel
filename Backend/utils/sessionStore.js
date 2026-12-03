// express-session store on the existing MongoDB, so deployment needs no Redis.
const session = require('express-session');
const mongoose = require('mongoose');

const Session = mongoose.models.Session || mongoose.model('Session', new mongoose.Schema({
    _id: String,
    data: { type: String, required: true },
    expires: { type: Date, required: true, index: { expires: 0 } }, // Mongo TTL removes expired sessions
}, { versionKey: false }));

const expiry = data => new Date(data.cookie?.expires || Date.now() + 86400000);
const done = (promise, cb = () => {}) => promise.then(value => cb(null, value), cb);

class MongoSessionStore extends session.Store {
    get(sid, cb) {
        done(Session.findOne({ _id: sid, expires: { $gt: new Date() } }).lean().then(s => s ? JSON.parse(s.data) : null), cb);
    }
    set(sid, data, cb) {
        done(Session.updateOne({ _id: sid }, { data: JSON.stringify(data), expires: expiry(data) }, { upsert: true }).then(() => undefined), cb);
    }
    destroy(sid, cb) { done(Session.deleteOne({ _id: sid }).then(() => undefined), cb); }
    touch(sid, data, cb) { done(Session.updateOne({ _id: sid }, { expires: expiry(data) }).then(() => undefined), cb); }
}
module.exports = { MongoSessionStore };
