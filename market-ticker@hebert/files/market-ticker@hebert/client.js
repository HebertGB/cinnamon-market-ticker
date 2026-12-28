// Asynchronous quote download. Yahoo Finance first, AwesomeAPI as a fallback for USD/BRL and BTC.
const Gio = imports.gi.Gio;
const GLib = imports.gi.GLib;
const Soup = imports.gi.Soup;
// Cinnamon 6.8 and later have getCurrentExtension(); earlier versions only have require().
const Extension = imports.ui.extension;
const Me = Extension.getCurrentExtension ? Extension.getCurrentExtension() : null;
const Quotes = Me ? Me.imports.quotes : require('./quotes');

const TIMEOUT_SECONDS = 15;

var QuoteClient = class QuoteClient {
    constructor() {
        this._cancellable = new Gio.Cancellable();
        // Yahoo refuses requests without a browser-like user agent.
        this._session = new Soup.Session({ timeout: TIMEOUT_SECONDS, user_agent: 'Mozilla/5.0' });
    }

    _get(url) {
        return new Promise((resolve, reject) => {
            const message = Soup.Message.new('GET', url);
            this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._cancellable, (session, result) => {
                try {
                    const bytes = session.send_and_read_finish(result);
                    const status = message.get_status();
                    if (status !== 200) throw new Error(`HTTP ${status}`);
                    resolve(new TextDecoder().decode(bytes.get_data()));
                } catch (e) {
                    reject(e);
                }
            });
        });
    }

    async fetch(symbol, rangeId) {
        try {
            return Quotes.parseChart(await this._get(Quotes.chartUrl(symbol, rangeId)));
        } catch (e) {
            const url = rangeId === '1d' ? Quotes.fallbackUrl(symbol) : null;
            if (!url || this.closed) throw e;
            return Quotes.parseFallback(await this._get(url), symbol);
        }
    }

    get closed() {
        return this._cancellable.is_cancelled();
    }

    close() {
        this._cancellable.cancel();
        this._session.abort();
    }
};
