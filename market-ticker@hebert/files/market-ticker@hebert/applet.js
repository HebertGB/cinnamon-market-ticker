const Applet = imports.ui.applet;
const Cairo = imports.cairo;
const Gettext = imports.gettext;
const GLib = imports.gi.GLib;
const Main = imports.ui.main;
const Pango = imports.gi.Pango;
const PopupMenu = imports.ui.popupMenu;
const Settings = imports.ui.settings;
const St = imports.gi.St;

// Cinnamon 6.8 and later have getCurrentExtension(); earlier versions only have require().
const Extension = imports.ui.extension;
const Me = Extension.getCurrentExtension ? Extension.getCurrentExtension() : null;
const Quotes = Me ? Me.imports.quotes : require('./quotes');
const Client = Me ? Me.imports.client : require('./client');

const UUID = 'market-ticker@hebert';
const TICK_SECONDS = 15;
const MIN_AGE_ON_OPEN = 30;      // seconds; opening the menu refreshes anything older
const HISTORY_MAX_AGE = 300;     // seconds
const RETRY_SECONDS = 60;
const TREND_CLASSES = ['up', 'down', 'flat'].map(t => `market-ticker-${t}`);
const TREND_COLORS = { up: [0.30, 0.83, 0.44], down: [1.0, 0.42, 0.38], flat: [0.69, 0.69, 0.71] };

Gettext.bindtextdomain(UUID, GLib.get_home_dir() + '/.local/share/locale');

function _(text) {
    return Gettext.dgettext(UUID, text);
}

function now() {
    return GLib.get_monotonic_time() / 1000000;
}

function setTrend(actor, trend) {
    TREND_CLASSES.forEach(c => actor.remove_style_class_name(c));
    actor.add_style_class_name(`market-ticker-${trend}`);
}

// Symbols such as the Bitcoin sign come from a taller fallback font, which would shift the text off the
// line of the other applets. Gives the label the height and baseline of plain digits in the panel font.
// Do not use Pango font descriptions here: cjs frees them twice, which crashes Cinnamon.
function setPanelText(label, value) {
    const baseline = () => label.clutter_text.get_layout().get_baseline();
    // Off the stage there is no style yet; style-changed calls this again.
    if (!label.get_stage()) { label.set_text(value); return; }
    label.height = -1;
    label.set_text('0');
    const height = label.get_preferred_height(-1)[1];
    const plain = baseline();
    label.set_text(value);
    label.height = height;
    label.clutter_text.translation_y = Math.round((plain - baseline()) / Pango.SCALE);
}

function drawChart(area, quote, useSession, lineWidth) {
    const cr = area.get_context();
    const [width, height] = area.get_surface_size();
    const data = quote && Quotes.normalize(quote, useSession);
    if (data) {
        const pad = lineWidth + 1;
        const px = x => pad + x * (width - 2 * pad);
        const py = y => pad + y * (height - 2 * pad);
        const [r, g, b] = TREND_COLORS[Quotes.trend(quote.change)];
        const points = data.points;

        if (data.baseline !== null) {
            cr.setSourceRGBA(r, g, b, 0.55);
            cr.setLineWidth(1);
            cr.setDash([3, 3], 0);
            cr.moveTo(px(0), py(data.baseline));
            cr.lineTo(px(1), py(data.baseline));
            cr.stroke();
            cr.setDash([], 0);
        }

        const trace = () => points.forEach((p, i) => i ? cr.lineTo(px(p.x), py(p.y)) : cr.moveTo(px(p.x), py(p.y)));
        trace();
        cr.lineTo(px(points[points.length - 1].x), height);
        cr.lineTo(px(points[0].x), height);
        cr.closePath();
        const gradient = new Cairo.LinearGradient(0, 0, 0, height);
        gradient.addColorStopRGBA(0, r, g, b, 0.35);
        gradient.addColorStopRGBA(1, r, g, b, 0);
        cr.setSource(gradient);
        cr.fill();

        trace();
        cr.setSourceRGBA(r, g, b, 1);
        cr.setLineWidth(lineWidth);
        cr.setLineJoin(Cairo.LineJoin.ROUND);
        cr.stroke();
    }
    cr.$dispose();
}

// A watch list line. Clicking toggles the detail chart instead of closing the menu.
class AssetRow extends PopupMenu.PopupBaseMenuItem {
    _init(asset, onToggle) {
        super._init({ style_class: 'market-ticker-row', focusOnHover: false });
        this.asset = asset;
        this.quote = null;
        this._onToggle = onToggle;

        const scale = global.ui_scale;
        const columns = new St.BoxLayout({ style_class: 'market-ticker-columns' });
        const left = new St.BoxLayout({ vertical: true, width: 130 * scale });
        left.add_actor(new St.Label({ text: asset.label, style_class: 'market-ticker-symbol' }));
        if (asset.name) left.add_actor(new St.Label({ text: asset.name, style_class: 'market-ticker-name' }));

        this._spark = new St.DrawingArea({ width: 90 * scale, height: 28 * scale });
        this._spark.connect('repaint', area => drawChart(area, this.quote, true, 1.5 * scale));

        const right = new St.BoxLayout({ vertical: true, width: 100 * scale });
        this._price = new St.Label({ text: '–', style_class: 'market-ticker-price' });
        this._change = new St.Label({ text: '', style_class: 'market-ticker-change' });
        right.add(this._price, { x_align: St.Align.END, x_fill: false });
        right.add(this._change, { x_align: St.Align.END, x_fill: false });

        columns.add(left, { y_align: St.Align.MIDDLE, y_fill: false });
        columns.add(this._spark, { y_align: St.Align.MIDDLE, y_fill: false });
        columns.add(right, { y_align: St.Align.MIDDLE, y_fill: false });
        this.addActor(columns, { expand: true, span: -1 });
    }

    activate() {
        this._onToggle(this);
    }

    update(quote, stale) {
        this.quote = quote;
        this._price.set_text(quote ? Quotes.formatPrice(quote.price, quote.currency) : '–');
        this._change.set_text(quote ? Quotes.formatChange(quote.change) : _('no data'));
        setTrend(this._change, quote ? Quotes.trend(quote.change) : 'flat');
        this.actor.opacity = stale ? 130 : 255;
        this._spark.queue_repaint();
    }
}

class DetailView {
    constructor(asset, loadHistory) {
        this._asset = asset;
        this._loadHistory = loadHistory;
        this._quote = null;
        this._range = '1d';
        this._destroyed = false;

        const scale = global.ui_scale;
        this.actor = new St.BoxLayout({ vertical: true, style_class: 'market-ticker-detail' });
        this.actor.connect('destroy', () => { this._destroyed = true; });
        const ranges = new St.BoxLayout({ style_class: 'market-ticker-ranges' });
        this._buttons = Quotes.RANGES.map(range => {
            const button = new St.Button({ label: range.label, style_class: 'market-ticker-range', can_focus: true });
            button.connect('clicked', () => this.show(range.id));
            ranges.add_actor(button);
            return { id: range.id, button };
        });
        this._area = new St.DrawingArea({ height: 120 * scale });
        this._area.connect('repaint', area => drawChart(area, this._quote, this._range === '1d', 2 * scale));
        this._summary = new St.Label({ style_class: 'market-ticker-name' });
        this.actor.add_actor(ranges);
        this.actor.add_actor(this._area);
        this.actor.add_actor(this._summary);
    }

    async show(rangeId) {
        this._range = rangeId;
        this._buttons.forEach(({ id, button }) => button.change_style_pseudo_class('checked', id === rangeId));
        this._setQuote(null, _('Loading…'));
        let quote = null;
        try {
            quote = await this._loadHistory(this._asset.symbol, rangeId);
        } catch (e) {
            global.logWarning(`${UUID}: history failed for ${this._asset.symbol}: ${e.message}`);
        }
        if (this._destroyed || this._range !== rangeId) return;
        this._setQuote(quote);
    }

    // Live quotes feed the one day chart.
    updateDay(quote) {
        if (this._range === '1d') this._setQuote(quote);
    }

    _setQuote(quote, message) {
        this._quote = quote;
        const data = quote && Quotes.normalize(quote, false);
        this._summary.set_text(message || (data
            ? _('%s   Low %s   High %s').format(Quotes.formatChange(quote.change),
                Quotes.formatPrice(data.low, quote.currency), Quotes.formatPrice(data.high, quote.currency))
            : _('Chart not available')));
        this._area.queue_repaint();
    }
}

class MarketTickerApplet extends Applet.Applet {
    constructor(metadata, orientation, panelHeight, instanceId) {
        super(orientation, panelHeight, instanceId);
        this.setAllowedLayout(Applet.AllowedLayout.HORIZONTAL);

        this._client = new Client.QuoteClient();
        Quotes.setLocale(GLib.getenv('LC_ALL') || GLib.getenv('LC_NUMERIC') || GLib.getenv('LANG'));
        this._records = {};   // symbol -> { quote, fetchedAt, triedAt, pending, clock }
        this._history = {};   // "symbol range" -> { quote, fetchedAt }
        this._rows = [];
        this._expanded = null;

        this._panelBox = new St.BoxLayout({ style_class: 'market-ticker-panel' });
        this.actor.add(this._panelBox, { y_align: St.Align.MIDDLE, y_fill: false });

        this.menuManager = new PopupMenu.PopupMenuManager(this);
        this.menu = new Applet.AppletPopupMenu(this, orientation);
        this.menuManager.addMenu(this.menu);
        this.menu.connect('open-state-changed', (menu, open) => {
            if (open) this._refresh(MIN_AGE_ON_OPEN);
            else this._collapse();
        });

        const refreshItem = new PopupMenu.PopupIconMenuItem(_('Refresh now'), 'view-refresh-symbolic', St.IconType.SYMBOLIC);
        refreshItem.connect('activate', () => this._refresh(0));
        this._applet_context_menu.addMenuItem(refreshItem);
        this._panelChoice = new PopupMenu.PopupSubMenuMenuItem(_('Show on panel'));
        this._applet_context_menu.addMenuItem(this._panelChoice);

        this.settings = new Settings.AppletSettings(this, UUID, instanceId);
        this.settings.bind('assets', 'assetList', () => this._rebuild());
        this.settings.bind('panel-interval', 'panelInterval');
        this.settings.bind('menu-interval', 'menuInterval');

        this._rebuild();
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._refresh();
            this._render();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _interval(asset) {
        return (asset.panel ? this.panelInterval : this.menuInterval) * 60;
    }

    _isStale(asset) {
        const record = this._records[asset.symbol];
        return !record || !record.quote || now() - record.fetchedAt > this._interval(asset) * 2 + RETRY_SECONDS;
    }

    _rebuild() {
        this._collapse();
        this._assets = Quotes.normalizeAssets(this.assetList);

        this._rebuildPanel();
        this._panelChoice.menu.removeAll();
        for (const asset of this._assets) {
            const item = new PopupMenu.PopupSwitchMenuItem(asset.label, asset.panel);
            item.connect('toggled', (source, state) => this._setOnPanel(asset, state));
            this._panelChoice.menu.addMenuItem(item);
        }

        this.menu.removeAll();
        if (this._scroll) this._scroll.destroy();
        this._rows = [];
        this._scroll = new St.ScrollView({ hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC });
        const list = new PopupMenu.PopupMenuSection();
        list.actor.add_style_class_name('market-ticker-list');
        const groups = [...new Set(this._assets.map(a => a.group))];
        for (const group of groups) {
            if (group) list.addActor(new St.Label({ text: group, style_class: 'market-ticker-group' }));
            for (const asset of this._assets.filter(a => a.group === group)) {
                const section = new PopupMenu.PopupMenuSection();
                const row = new AssetRow(asset, r => this._toggle(r));
                row.section = section;
                section.addMenuItem(row);
                list.addMenuItem(section);
                this._rows.push(row);
            }
        }
        this._footer = new St.Label({ style_class: 'market-ticker-footer' });
        list.addActor(this._footer);
        this._scroll.add_actor(list.actor);
        this.menu.addActor(this._scroll);

        this._render();
        this._refresh();
    }

    _rebuildPanel() {
        this._panelBox.destroy_all_children();
        this._panelLabels = this._assets.filter(a => a.panel).map(asset => {
            const label = new St.Label({ style_class: 'market-ticker-label' });
            label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
            label.connect('style-changed', () => setPanelText(label, label.get_text()));
            this._panelBox.add(label, { y_align: St.Align.MIDDLE, y_fill: false });
            return { asset, label };
        });
        if (!this._panelLabels.length)
            this._panelBox.add_actor(new St.Label({ text: _('Quotes'), style_class: 'applet-label' }));
    }

    _setOnPanel(asset, state) {
        asset.panel = state;
        this.assetList = Quotes.withPanel(this.assetList, asset.symbol, state);
        this._rebuildPanel();
        this._render();
        this._refresh();
    }

    _refresh(maxAge) {
        for (const asset of this._assets) {
            const record = this._records[asset.symbol] || (this._records[asset.symbol] = { fetchedAt: -Infinity, triedAt: -Infinity });
            const limit = maxAge === undefined ? this._interval(asset) : maxAge;
            if (record.pending || now() - record.fetchedAt < limit - 1) continue;
            // After a failure, automatic refreshes wait before trying again.
            if (maxAge === undefined && now() - record.triedAt < RETRY_SECONDS - 1) continue;
            this._load(asset, record);
        }
    }

    async _load(asset, record) {
        record.pending = true;
        record.triedAt = now();
        try {
            const quote = await this._client.fetch(asset.symbol, '1d');
            if (this._client.closed) return;
            record.quote = quote;
            record.fetchedAt = now();
            record.clock = GLib.DateTime.new_now_local().format('%H:%M');
            record.failed = false;
        } catch (e) {
            if (this._client.closed) return;
            if (!record.failed) global.logWarning(`${UUID}: quote failed for ${asset.symbol}: ${e.message}`);
            record.failed = true;
        } finally {
            record.pending = false;
        }
        this._render(asset.symbol);
    }

    async _loadHistory(symbol, rangeId) {
        const record = this._records[symbol];
        if (rangeId === '1d' && record && record.quote) return record.quote;
        const key = `${symbol} ${rangeId}`;
        const cached = this._history[key];
        if (cached && now() - cached.fetchedAt < HISTORY_MAX_AGE) return cached.quote;
        const quote = await this._client.fetch(symbol, rangeId);
        this._history[key] = { quote, fetchedAt: now() };
        return quote;
    }

    // Without a symbol, updates everything.
    _render(symbol) {
        const quoteOf = asset => (this._records[asset.symbol] || {}).quote || null;
        const matches = asset => !symbol || asset.symbol === symbol;

        for (const { asset, label } of this._panelLabels.filter(p => matches(p.asset))) {
            const quote = quoteOf(asset);
            setPanelText(label, Quotes.formatPanel(asset, quote));
            setTrend(label, quote ? Quotes.trend(quote.change) : 'flat');
            label.opacity = this._isStale(asset) ? 130 : 255;
        }
        for (const row of this._rows.filter(r => matches(r.asset))) {
            const quote = quoteOf(row.asset);
            row.update(quote, this._isStale(row.asset));
            if (symbol && quote && this._expanded && this._expanded.row === row) this._expanded.view.updateDay(quote);
        }

        const clocks = this._assets.map(a => (this._records[a.symbol] || {}).clock).filter(Boolean).sort();
        const stale = this._assets.some(a => this._isStale(a));
        const updated = clocks.length ? _('Updated %s').format(clocks[clocks.length - 1]) : _('Waiting for quotes');
        this._footer.set_text(clocks.length && stale ? `${updated} · ${_('dimmed quotes are outdated')}` : updated);

        const lines = this._panelLabels.map(({ asset }) => {
            const quote = quoteOf(asset);
            const clock = (this._records[asset.symbol] || {}).clock;
            const name = asset.name || asset.label;
            return quote
                ? _('%s: %s (%s) at %s').format(name, Quotes.formatPrice(quote.price, quote.currency), Quotes.formatChange(quote.change), clock)
                : _('%s: no data').format(name);
        });
        this.set_applet_tooltip(lines.join('\n') || _('Market Ticker'));
    }

    _toggle(row) {
        const wasOpen = this._expanded && this._expanded.row === row;
        this._collapse();
        if (wasOpen) return;
        const view = new DetailView(row.asset, (symbol, range) => this._loadHistory(symbol, range));
        row.section.addActor(view.actor);
        this._expanded = { row, view };
        view.show('1d');
    }

    _collapse() {
        if (!this._expanded) return;
        this._expanded.view.actor.destroy();
        this._expanded = null;
    }

    on_applet_clicked() {
        if (!this.menu.isOpen) {
            const area = Main.layoutManager.findMonitorForActor(this.actor);
            this._scroll.style = `max-height: ${Math.floor((area.height - 100 * global.ui_scale) / global.ui_scale)}px;`;
        }
        this.menu.toggle();
    }

    on_applet_removed_from_panel() {
        if (this._timer) GLib.source_remove(this._timer);
        this._timer = 0;
        this._client.close();
        this.settings.finalize();
        this._collapse();
        this.menu.destroy();
    }
}

function main(metadata, orientation, panelHeight, instanceId) {
    return new MarketTickerApplet(metadata, orientation, panelHeight, instanceId);
}
