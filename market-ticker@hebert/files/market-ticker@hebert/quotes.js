// Quote parsing and formatting. No Cinnamon imports, so it can be tested with Node.

var numberLocale = 'en-US';

var RANGES = [
    { id: '1d', label: '1D', interval: '5m' },
    { id: '5d', label: '5D', interval: '30m' },
    { id: '1mo', label: '1M', interval: '1d' },
    { id: '1y', label: '1Y', interval: '1d' }
];

var FALLBACK_KEYS = { 'BRL=X': 'USD-BRL', 'BTC-USD': 'BTC-USD' };

function chartUrl(symbol, rangeId) {
    const range = RANGES.find(r => r.id === rangeId);
    return 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(symbol) +
        `?range=${range.id}&interval=${range.interval}`;
}

function fallbackUrl(symbol) {
    const key = FALLBACK_KEYS[symbol];
    return key ? 'https://economia.awesomeapi.com.br/json/last/' + key : null;
}

function percentChange(price, previous) {
    return previous > 0 ? (price / previous - 1) * 100 : null;
}

function parseChart(text) {
    const chart = JSON.parse(text).chart;
    const result = chart && chart.result && chart.result[0];
    if (!result) throw new Error('no chart data in the response');
    const meta = result.meta;
    const price = meta.regularMarketPrice;
    if (!Number.isFinite(price)) throw new Error('no price in the response');

    const quote = (result.indicators && result.indicators.quote && result.indicators.quote[0]) || {};
    const closes = quote.close || [];
    const points = [];
    (result.timestamp || []).forEach((time, i) => {
        if (Number.isFinite(closes[i])) points.push({ time, value: closes[i] });
    });
    const previous = Number.isFinite(meta.chartPreviousClose) ? meta.chartPreviousClose : null;
    const session = meta.currentTradingPeriod && meta.currentTradingPeriod.regular;
    return {
        price, previous, points,
        change: percentChange(price, previous),
        currency: meta.currency || '',
        session: session ? { start: session.start, end: session.end } : null
    };
}

function parseFallback(text, symbol) {
    const entry = JSON.parse(text)[(FALLBACK_KEYS[symbol] || '').replace('-', '')];
    const price = entry ? parseFloat(entry.bid) : NaN;
    if (!Number.isFinite(price)) throw new Error('no price in the fallback response');
    const change = parseFloat(entry.pctChange);
    return {
        price, previous: null, points: [], session: null,
        change: Number.isFinite(change) ? change : null,
        currency: entry.codein
    };
}

// Turns a POSIX locale such as "pt_BR.UTF-8" into a language tag; numbers follow it.
function setLocale(name) {
    const tag = (name || '').split(/[.@]/)[0].replace('_', '-');
    try {
        numberLocale = Intl.getCanonicalLocales(tag)[0] || 'en-US';
    } catch (e) {
        numberLocale = 'en-US';
    }
}

function formatNumber(value, decimals, options) {
    return value.toLocaleString(numberLocale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, ...options });
}

function formatPrice(value, currency) {
    const size = Math.abs(value);
    const decimals = size >= 10000 ? 0 : size >= 1 || size === 0 ? 2 : size >= 0.01 ? 4 : 6;
    // Yahoo uses codes such as GBp (pence) that are not ISO currencies and must not be shown as pounds.
    if (/^[A-Z]{3}$/.test(currency))
        return formatNumber(value, decimals, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
    return `${formatNumber(value, decimals)} ${currency}`.trim();
}

function formatChange(change) {
    if (change === null || change === undefined) return '–';
    // Avoids "-0.00" for changes that round to zero.
    const rounded = Math.round(change * 100) / 100 || 0;
    return (rounded > 0 ? '+' : '') + formatNumber(rounded, 2) + '%';
}

function trend(change) {
    const rounded = Math.round((change || 0) * 100);
    return rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
}

function formatPanel(asset, quote) {
    // Yahoo names "currency per US dollar" pairs with the currency alone, such as BRL=X.
    if (/^[A-Z]{3}=X$/.test(asset.symbol)) return 'US$ ' + (quote ? formatNumber(quote.price, 2) : '–');
    const label = asset.symbol === 'BTC-USD' ? '₿' : asset.label;
    return `${label} ${quote ? formatPrice(quote.price, quote.currency).replace(/\s/g, '') : '–'}`;
}

// Maps points to the 0..1 square (y grows downwards). With useSession, x is the position within the
// trading session, so an ongoing day fills only part of the width.
function normalize(quote, useSession) {
    const { points, session } = quote;
    if (points.length < 2) return null;
    const first = points[0].time, last = points[points.length - 1].time;
    const inSession = useSession && session && session.end > session.start &&
        first >= session.start && last <= session.end;
    const values = points.map(p => p.value);
    const low = Math.min(...values), high = Math.max(...values);
    // The previous close is drawn as the baseline, so it must fit too, but it is not part of low and high.
    const bottom = quote.previous !== null ? Math.min(low, quote.previous) : low;
    const top = quote.previous !== null ? Math.max(high, quote.previous) : high;
    const y = v => top > bottom ? (top - v) / (top - bottom) : 0.5;
    const count = points.length - 1;
    return {
        points: points.map((p, i) => ({
            x: inSession ? (p.time - session.start) / (session.end - session.start) : i / count,
            y: y(p.value)
        })),
        baseline: quote.previous !== null ? y(quote.previous) : null,
        low, high
    };
}

function normalizeAssets(list) {
    const seen = {};
    const assets = [];
    for (const item of list || []) {
        const symbol = String(item.symbol || '').trim();
        if (!symbol || seen[symbol]) continue;
        seen[symbol] = true;
        assets.push({
            symbol,
            group: String(item.group || '').trim(),
            label: String(item.label || '').trim() || symbol,
            name: String(item.name || '').trim(),
            panel: !!item.panel
        });
    }
    return assets;
}

// Returns a copy of the saved list with the panel choice of one asset changed.
function withPanel(list, symbol, panel) {
    return (list || []).map(item => String(item.symbol || '').trim() === symbol ? { ...item, panel } : item);
}
