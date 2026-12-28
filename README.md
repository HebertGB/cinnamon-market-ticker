# Market Ticker for Cinnamon

Currencies, crypto, stocks, ETFs and indices on the panel of the [Cinnamon](https://github.com/linuxmint/cinnamon) desktop.
The bar shows only the quotes you choose; the watch list and the charts are one click away. The look is inspired by the
macOS menu bar.

<p align="center"><img src="market-ticker@hebert/screenshot.png" alt="Market Ticker" width="760"></p>

On the panel:

![Market Ticker on the panel](market-ticker@hebert/screenshots/panel.png)

## Features

- One or more quotes as plain text on the panel, in soft green or red.
- Watch list with the price, change and sparkline of each asset, in the groups you define.
- Charts for 1 day, 5 days, 1 month and 1 year.
- Any asset on Yahoo Finance, in its own currency, without an account or API key.
- Only the symbols of your list are sent. When offline, the last quotes stay visible, dimmed.

The **[user guide](market-ticker@hebert/README.md)** covers usage, settings, examples of symbols, privacy and troubleshooting.

## Installation

```sh
git clone https://github.com/HebertGB/cinnamon-market-ticker.git
cd cinnamon-market-ticker
tools/install.sh
```

Then open **System Settings → Applets**, select **Market Ticker** and add it to the panel. No compilation or administrator
password needed; the translations are installed if `gettext` is present. To update, run `git pull` and the script again.

To uninstall, remove the applet in **System Settings → Applets**.

## Compatibility

Developed and tested on Linux Mint 22.3 with Cinnamon 6.6.9 (X11), on horizontal panels. The code follows the module
rules of Cinnamon 6.8, but has not been tested on it.

Available in English and Brazilian Portuguese. Numbers follow the system locale.

## Development

```sh
node --test tests/*.test.js   # logic, without Cinnamon
cjs tests/client.live.js      # real download of the default quotes
tests/nested.sh market-ticker@hebert tests/market-ticker.nested.js
```

`tests/nested.sh` runs the applet in a separate Cinnamon inside a window, with its own settings (it needs
`xserver-xephyr` and `gettext`). Applets run inside the desktop process, so a mistake can take the desktop down: test
there before installing.

The `market-ticker@hebert` folder follows the layout of the official
[cinnamon-spices-applets](https://github.com/linuxmint/cinnamon-spices-applets) repository.

Bug reports and translations are welcome. To translate, copy `market-ticker@hebert.pot` in `market-ticker@hebert/files/market-ticker@hebert/po/`
to `<language>.po`, translate it and open a pull request.

## See also

[System Status](https://github.com/HebertGB/cinnamon-system-status): CPU, GPU, memory and temperatures, in the same style.

## Author and license

Hebert G. Barbosa · [hebertgb.tem@gmail.com](mailto:hebertgb.tem@gmail.com)

[GPL-3.0](LICENSE). Not affiliated with Apple, Yahoo or the Linux Mint team. macOS is a trademark of Apple Inc. Quotes may be delayed and are
not investment advice.
