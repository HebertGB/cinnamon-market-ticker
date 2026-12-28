// Live check of the download module, outside Cinnamon: cjs tests/client.live.js
imports.gi.versions.Soup = '3.0';
const { GLib } = imports.gi;
const dir = GLib.path_get_dirname(GLib.path_get_dirname(GLib.canonicalize_filename(imports.system.programInvocationName, null))) +
    '/market-ticker@hebert/files/market-ticker@hebert';
function load(name) {
    const source = new TextDecoder().decode(GLib.file_get_contents(`${dir}/${name}.js`)[1]);
    const names = [...source.matchAll(/^(?:var|function) (\w+)/gm)].map(match => match[1]);
    // Outside Cinnamon only imports.gi exists.
    return new Function('imports', 'require', `${source}\nreturn { ${names.join(', ')} };`)(
        { gi: imports.gi, ui: { extension: {} } }, path => load(path.replace('./', '')));
}
const Q = load('quotes');
const client = new (load('client').QuoteClient)();
const loop = GLib.MainLoop.new(null, false);
(async () => {
    const schema = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(`${dir}/settings-schema.json`)[1]));
    for (const { symbol } of schema.assets.default)
        for (const { id } of Q.RANGES) {
            const q = await client.fetch(symbol, id);
            print(symbol, id, Q.formatPrice(q.price, q.currency), Q.formatChange(q.change), `${q.points.length} points`);
        }
})().catch(e => print('FAILED', e.message)).finally(() => loop.quit());
loop.run();
