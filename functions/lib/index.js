"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.api = void 0;
const admin = __importStar(require("firebase-admin"));
const https_1 = require("firebase-functions/v2/https");
const params_1 = require("firebase-functions/params");
const crypto = __importStar(require("crypto"));
admin.initializeApp();
const db = admin.firestore();
const AGENT_API_KEY = (0, params_1.defineSecret)('AGENT_API_KEY');
function summarizePosition(docData, id, commissionRate) {
    const txs = Array.isArray(docData.transactions) ? [...docData.transactions] : [];
    txs.sort((a, b) => (a.date - b.date) || (a.type === 'buy' ? -1 : 1));
    const openLots = [];
    let realizedPnL = 0;
    for (const tx of txs) {
        const isTrade = tx.type === 'buy' || tx.type === 'sell';
        const comm = isTrade ? (tx.amount || 0) * commissionRate : 0;
        if (tx.type === 'buy') {
            openLots.push({ shares: tx.shares || 0, price: tx.price || 0, amount: tx.amount || 0, date: tx.date || 0 });
        }
        else if (tx.type === 'bonus' && (tx.shares || 0) > 0) {
            openLots.push({ shares: tx.shares, price: 0, amount: 0, date: tx.date || 0 });
        }
        else if (tx.type === 'split') {
            const mult = tx.price > 0 ? tx.price : 1;
            for (const l of openLots) {
                l.shares *= mult;
                l.price /= mult;
            }
        }
        else if (tx.type === 'sell') {
            let rem = tx.shares || 0;
            const netProceeds = (tx.amount || 0) - comm;
            const netPerShare = rem > 0 ? netProceeds / rem : 0;
            openLots.sort((a, b) => (a.price - b.price) || (a.date - b.date));
            while (rem > 0 && openLots.length > 0) {
                const lot = openLots[0];
                const take = Math.min(rem, lot.shares);
                const lotCostPerShare = lot.shares > 0 ? (lot.amount * (1 + commissionRate)) / lot.shares : 0;
                realizedPnL += take * (netPerShare - lotCostPerShare);
                lot.shares -= take;
                lot.amount = lot.shares * (lot.shares + take > 0 ? lot.amount / (lot.shares + take) : 0);
                rem -= take;
                if (lot.shares <= 0)
                    openLots.shift();
            }
        }
        else if (tx.type === 'dividend') {
            realizedPnL += tx.amount || 0;
        }
    }
    const openShares = openLots.reduce((s, l) => s + l.shares, 0);
    const rawCost = openLots.reduce((s, l) => s + l.amount, 0);
    const openInvested = openLots.reduce((s, l) => s + l.amount * (1 + commissionRate), 0);
    const avgEntry = openShares > 0 ? rawCost / openShares : 0;
    return {
        id,
        symbol: String(docData.symbol || '').toUpperCase(),
        portfolio_type: docData.portfolioType || 'investment',
        status: docData.status || (openShares > 0 ? 'active' : 'closed'),
        open_shares: openShares,
        avg_entry: Number(avgEntry.toFixed(2)),
        current_market_price: Number((docData.currentMarketPrice || avgEntry || 0).toFixed(2)),
        stop_loss: Number((docData.trailingStop?.current || docData.plan?.stop || 0).toFixed(2)),
        target_price: Number((docData.plan?.target || 0).toFixed(2)),
        targets: Array.isArray(docData.plan?.targets) ? docData.plan.targets : [],
        strategy: docData.plan?.strategy || '',
        open_invested_egp: Number(openInvested.toFixed(2)),
        realized_pnl_egp: Number(realizedPnL.toFixed(2)),
        is_open: openShares > 0 && docData.status !== 'closed',
    };
}
function timingSafeMatch(a, b) {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length)
        return false;
    return crypto.timingSafeEqual(bufA, bufB);
}
exports.api = (0, https_1.onRequest)({
    region: 'europe-west1',
    secrets: [AGENT_API_KEY],
    cors: true,
}, async (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, x-api-key');
    if (req.method === 'OPTIONS') {
        res.status(204).send('');
        return;
    }
    const expectedKey = (AGENT_API_KEY.value() || process.env.AGENT_API_KEY || '').trim();
    const providedKey = String(req.headers['x-api-key'] || '').trim();
    if (!expectedKey || !providedKey || !timingSafeMatch(providedKey, expectedKey)) {
        res.status(401).json({ error: 'Unauthorized: invalid or missing x-api-key' });
        return;
    }
    const path = (req.path || '/').replace(/\/+$/, '');
    try {
        // 1. GET /api/agent/portfolio
        if (req.method === 'GET' && (path.endsWith('/agent/portfolio') || path === '/portfolio')) {
            const [tradesSnap, plansSnap, capitalDoc, ledgerSnap] = await Promise.all([
                db.collection('trades').get(),
                db.collection('plans').get(),
                db.doc('settings/capital').get(),
                db.collection('ledger').get(),
            ]);
            const capData = capitalDoc.exists ? capitalDoc.data() || {} : {};
            const commissionRate = typeof capData.commissionRate === 'number' ? capData.commissionRate : 0.003;
            let depInv = typeof capData.investment === 'number' ? capData.investment : 0;
            let depSpec = typeof capData.speculation === 'number' ? capData.speculation : 0;
            let fixedIncome = typeof capData.fixedIncome === 'number' ? capData.fixedIncome : 0;
            ledgerSnap.forEach((d) => {
                const e = d.data();
                const amt = Number(e.amount) || 0;
                if (e.portfolioType === 'investment') {
                    if (e.type === 'deposit')
                        depInv += amt;
                    if (e.type === 'withdrawal')
                        depInv -= amt;
                    if (e.type === 'fixed_income_buy')
                        fixedIncome += amt;
                    if (e.type === 'fixed_income_sell')
                        fixedIncome -= amt;
                }
                else {
                    if (e.type === 'deposit')
                        depSpec += amt;
                    if (e.type === 'withdrawal')
                        depSpec -= amt;
                }
            });
            const allPositions = tradesSnap.docs.map((d) => summarizePosition(d.data(), d.id, commissionRate));
            const activePositions = allPositions.filter((p) => p.is_open);
            const closedCount = allPositions.filter((p) => !p.is_open).length;
            const totalRealizedPnL = allPositions.reduce((s, p) => s + p.realized_pnl_egp, 0);
            const totalOpenInvested = activePositions.reduce((s, p) => s + p.open_invested_egp, 0);
            const totalCapital = depInv + depSpec + totalRealizedPnL;
            const availableCash = Math.max(0, totalCapital - totalOpenInvested - fixedIncome);
            const watchlist = plansSnap.docs.map((d) => {
                const p = d.data();
                return {
                    id: d.id,
                    symbol: String(p.symbol || '').toUpperCase(),
                    status: p.status || 'watching',
                    strategy: p.strategy || '',
                    entry_zone: p.entryZone || { min: Number(p.entry || 0), max: Number(p.entry || 0) },
                    stop: Number(p.stop || 0),
                    target: Number(p.target || 0),
                    notes: p.notes || p.catalyst || '',
                };
            });
            res.status(200).json({
                generated_at: new Date().toISOString(),
                capital: {
                    total_capital_egp: Number(totalCapital.toFixed(2)),
                    open_invested_egp: Number(totalOpenInvested.toFixed(2)),
                    available_cash_egp: Number(availableCash.toFixed(2)),
                    fixed_income_egp: Number(fixedIncome.toFixed(2)),
                    risk_per_trade_pct: typeof capData.defaultRisk === 'number' ? capData.defaultRisk : 1,
                    max_position_weight_pct: 25,
                },
                active_positions: activePositions,
                closed_positions_count: closedCount,
                watchlist,
            });
            return;
        }
        if (req.method === 'GET' && path.endsWith('/agent/briefing/recent-headlines')) {
            const since = String(req.query.since || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) {
                res.status(400).json({ error: 'Query "since" is required in YYYY-MM-DD format' });
                return;
            }
            const snapshot = await db
                .collection('daily_briefings')
                .where('date', '>=', since)
                .orderBy('date', 'desc')
                .limit(100)
                .get();
            const headlines = new Set();
            snapshot.forEach((doc) => {
                const briefing = doc.data();
                if (Array.isArray(briefing.rumor_radar)) {
                    briefing.rumor_radar.forEach((item) => {
                        if (item && typeof item === 'object' && 'title' in item && typeof item.title === 'string') {
                            headlines.add(item.title);
                        }
                    });
                }
                if (Array.isArray(briefing.domino_insights)) {
                    briefing.domino_insights.forEach((item) => {
                        if (item && typeof item === 'object' && 'news' in item && typeof item.news === 'string') {
                            headlines.add(item.news);
                        }
                    });
                }
            });
            res.status(200).json({ headlines: Array.from(headlines) });
            return;
        }
        // 2. POST /api/agent/briefing
        if (req.method === 'POST' && (path.endsWith('/agent/briefing') || path === '/briefing')) {
            const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
            if (!body || typeof body !== 'object') {
                res.status(400).json({ error: 'Invalid JSON body' });
                return;
            }
            const date = String(body.date || '').trim();
            const type = String(body.type || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                res.status(400).json({ error: 'Field "date" is required in YYYY-MM-DD format' });
                return;
            }
            if (type !== 'evening_gazette' && type !== 'morning_brief') {
                res.status(400).json({ error: 'Field "type" must be "evening_gazette" or "morning_brief"' });
                return;
            }
            const editionKey = String(body.edition_key || '').trim();
            const allowedEditionKeys = ['pre_open', 'morning_brief', 'pre_auction'];
            if (editionKey && (type !== 'morning_brief' || !allowedEditionKeys.includes(editionKey))) {
                res.status(400).json({ error: 'Field "edition_key" is invalid for this briefing type' });
                return;
            }
            const docId = `${date}_${type}${editionKey ? `_${editionKey}` : ''}`;
            const docRef = db.collection('daily_briefings').doc(docId);
            const existing = await docRef.get();
            const now = Date.now();
            const payload = {
                ...body,
                id: docId,
                date,
                type,
                updatedAt: now,
                createdAt: existing.exists ? (existing.data()?.createdAt || now) : now,
            };
            await docRef.set(payload, { merge: true });
            res.status(200).json({
                ok: true,
                id: docId,
                date,
                type,
                updatedAt: now,
            });
            return;
        }
        res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
    }
    catch (err) {
        console.error('Agent API error:', err);
        res.status(500).json({ error: err?.message || 'Internal server error' });
    }
});
//# sourceMappingURL=index.js.map