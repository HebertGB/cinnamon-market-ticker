const test = require('node:test');
const assert = require('node:assert');
const Q = require('./load')('market-ticker@hebert', 'quotes');

const chart = (meta, timestamp, close) => JSON.stringify({ chart: { result: [{ meta, timestamp, indicators: { quote: [{ close }] } }] } });

test('parses a chart and skips gaps', () => {
    const q = Q.parseChart(chart({ regularMarketPrice: 11, chartPreviousClose: 10, currency: 'BRL' }, [1, 2, 3], [10, null, 11]));
    assert.equal(q.points.length, 2);
    assert.equal(Q.formatChange(q.change), '+10.00%');
});
test('rejects responses without data', () => {
    assert.throws(() => Q.parseChart('{"chart":{"result":null}}'));
    assert.throws(() => Q.parseChart('<html>'));
    assert.throws(() => Q.parseFallback('{}', 'BRL=X'));
});
test('accepts a chart without points', () => {
    const q = Q.parseChart(chart({ regularMarketPrice: 11 }, undefined, undefined));
    assert.equal(q.change, null);
    assert.equal(Q.normalize(q, true), null);
});
test('parses the fallback', () => {
    const q = Q.parseFallback('{"USDBRL":{"codein":"BRL","bid":"5.68","pctChange":"-0.5"}}', 'BRL=X');
    assert.equal(q.price, 5.68);
    assert.equal(Q.trend(q.change), 'down');
});
test('formats numbers for the locale', () => {
    const plain = text => text.replace(/\s/g, ' ');
    Q.setLocale('en_US.UTF-8');
    assert.equal(Q.formatPrice(1515.59, 'USD'), '$1,515.59');
    assert.equal(Q.formatPrice(0.1234, 'USD'), '$0.1234');
    assert.equal(Q.formatPrice(312.5, 'GBp'), '312.50 GBp');
    assert.equal(Q.formatPanel({ symbol: 'EURUSD=X', label: 'EUR' }, { price: 1.172, currency: 'USD' }), 'EUR $1.17');
    for (const name of ['C', 'C.UTF-8', '', null, 'not a locale']) {
        Q.setLocale(name);
        assert.equal(Q.formatPrice(2, 'USD'), '$2.00');
    }
    Q.setLocale('pt_BR.UTF-8');
    assert.equal(plain(Q.formatPrice(1515.59, 'USD')), '$ 1.515,59');
    assert.equal(plain(Q.formatPrice(48635.65, 'USD')), '$ 48.636');
    assert.equal(Q.formatPanel({ symbol: 'BTC-USD' }, { price: 48635.65, currency: 'USD' }), '₿ $48.636');
    assert.equal(Q.formatPanel({ symbol: 'BRL=X' }, { price: 5.6805 }), 'US$ 5,68');
    assert.equal(Q.formatChange(-0.001), '0,00%');
    assert.equal(Q.trend(-0.001), 'flat');
});
test('places an ongoing session on part of the width', () => {
    const quote = { points: [{ time: 100, value: 1 }, { time: 150, value: 3 }], session: { start: 100, end: 200 }, previous: 2 };
    assert.equal(Q.normalize(quote, true).points[1].x, 0.5);
    assert.equal(Q.normalize(quote, false).points[1].x, 1);
    assert.equal(Q.normalize(quote, true).baseline, 0.5);
});
test('handles constant prices', () => {
    assert.equal(Q.normalize({ points: [{ time: 1, value: 2 }, { time: 2, value: 2 }], session: null, previous: 2 }, true).points[0].y, 0.5);
});
test('cleans the asset list', () => {
    const list = Q.normalizeAssets([{ symbol: ' VOO ' }, { symbol: 'VOO' }, { symbol: '' }]);
    assert.deepEqual(list.map(a => a.label), ['VOO']);
});
test('keeps the previous close out of low and high', () => {
    const data = Q.normalize({ points: [{ time: 1, value: 2 }, { time: 2, value: 3 }], session: null, previous: 9 }, false);
    assert.deepEqual([data.low, data.high, data.baseline], [2, 3, 0]);
});
test('changes the panel choice of a single asset', () => {
    const list = [{ symbol: 'VOO', name: 'x', panel: false }, { symbol: 'QQQ', panel: true }];
    const changed = Q.withPanel(list, 'VOO', true);
    assert.deepEqual(changed, [{ symbol: 'VOO', name: 'x', panel: true }, { symbol: 'QQQ', panel: true }]);
    assert.equal(list[0].panel, false);
});
