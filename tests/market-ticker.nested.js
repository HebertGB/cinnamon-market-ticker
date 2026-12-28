const gc = () => { for (let i = 0; i < 3; i++) imports.system.gc(); };
const St = imports.gi.St;
const base = label => label.clutter_text.get_transformed_position()[1] + label.clutter_text.get_layout().get_baseline() / 1024;
const clockLabels = [];
const walk = actor => { if (actor instanceof St.Label && actor.mapped && actor.text) clockLabels.push(actor); actor.get_children().forEach(walk); };
imports.ui.appletManager.getRunningInstancesForUuid('calendar@cinnamon.org').forEach(a => walk(a.actor));
const state = () => 'panel=' + applet._panelLabels.map(p => `${p.label.text}@${base(p.label).toFixed(1)}`).join(', ') +
    ` clock@${clockLabels.map(l => base(l).toFixed(1))}`;
const choose = symbol => applet._panelChoice.menu._getMenuItems()[applet._assets.findIndex(a => a.symbol === symbol)].toggle();

if (step < 2) return state();
if (step === 2) { choose('AAPL'); choose('EURUSD=X'); gc(); return 'AAPL on, EUR off: ' + state(); }
if (step === 3) return 'saved: ' + applet.settings.getValue('assets').filter(a => a.panel).map(a => a.symbol);
if (step === 4) { choose('BTC-USD'); choose('AAPL'); return 'none: ' + applet._panelBox.get_children().map(c => c.text); }
if (step === 5) { choose('EURUSD=X'); choose('BTC-USD'); return state(); }
if (step === 6) { applet._applet_context_menu.open(false); applet._panelChoice.menu.open(false); return 'chooser open'; }
if (step < 9) return 'chooser open';
if (step === 9) { applet._applet_context_menu.close(false); return 'closed'; }
if (step < 30) {
    for (let i = 0; i < 50; i++) applet._render();
    if (step % 4 === 0) applet.on_applet_clicked();
    if (step % 4 === 1 && applet.menu.isOpen) applet._toggle(applet._rows[step % applet._rows.length]);
    if (step % 5 === 0) applet._rebuild();
    if (step % 7 === 0) imports.ui.extension.reloadExtension('market-ticker@hebert', imports.ui.extension.Type.APPLET);
    gc();
    return `stress ${step}`;
}
return 'done ' + state();
