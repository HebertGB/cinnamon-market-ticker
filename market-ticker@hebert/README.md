# Market Ticker

Currencies, crypto, stocks, ETFs and indices on the Cinnamon panel. The bar shows only the quotes you choose; a click
opens the full watch list, with a sparkline for each asset and larger charts. The look is inspired by the macOS menu
bar and stocks widget.

![Market Ticker](screenshot.png)

## Features

- **Discreet on the panel**: one or more quotes as plain text, in soft green or red for the day's change.
- **Watch list**: price, change and the day's sparkline for each asset, in the groups you define. The dashed line is
  the previous close, and an ongoing session fills only part of the width.
- **Charts**: click an asset to see 1 day, 5 days, 1 month or 1 year, with the change, low and high of the period.
- **Any asset on Yahoo Finance**, with its own currency. No account or API key.
- **Honest when offline**: the last quotes stay visible, dimmed, until the connection is back.

## Usage

| Action | Result |
|---|---|
| Hover | Price, change and time of the last update of the quotes on the panel |
| Click | Watch list |
| Click an asset | Opens or closes its chart |
| Right click → **Refresh now** | Updates everything |
| Right click → **Show on panel** | Chooses which quotes stay on the panel |

<img src="screenshots/panel-choice.png" alt="Choosing the quotes shown on the panel" width="305">

## Settings

Right click → **Configure…**

| Setting | Default | Description |
|---|---|---|
| Assets | 9 examples | The watch list. Add, edit, remove and reorder lines |
| Refresh the panel quotes every | 1 minute | Quotes shown on the panel |
| Refresh the other quotes every | 5 minutes | The rest of the list, which is also refreshed when the menu opens |

Each asset has:

- **Group**: title under which it is listed.
- **Symbol**: as in the address of its page on finance.yahoo.com.
- **Label** and **Name**: the texts you want to see.
- **Show on panel**.

Examples of symbols:

| Asset | Symbol |
|---|---|
| Stocks and ETFs in the United States | `AAPL`, `SPY` |
| Other exchanges use a suffix | `PETR4.SA` (São Paulo), `VOD.L` (London), `SAP.DE` (Frankfurt), `7203.T` (Tokyo) |
| Currency pair | `EURUSD=X` |
| US dollar in another currency | `BRL=X`, `JPY=X` |
| Crypto | `BTC-USD`, `ETH-EUR` |
| Indices | `^GSPC`, `^BVSP`, `^FTSE` |

## Data and privacy

- Quotes come from Yahoo Finance (`query1.finance.yahoo.com`). If it fails, `BRL=X` and `BTC-USD` fall back to
  [AwesomeAPI](https://docs.awesomeapi.com.br) (`economia.awesomeapi.com.br`).
- Only the symbols of your list are sent. There is no tracking, and the applet connects to nothing else.
- The Yahoo Finance address used here is public but not an official API: it may change or limit requests without
  notice. Quotes may be delayed. Do not use them to make trading decisions.

## Troubleshooting

- **"no data" on a line**: check the symbol on finance.yahoo.com.
- **"Chart not available"**: Yahoo has no history of that asset for the period.
- **Dimmed quotes**: the last updates failed. Details are in `~/.xsession-errors`; look for `market-ticker@hebert`.

## Requirements

Tested on Cinnamon 6.6 (Linux Mint 22.3), on horizontal panels. No extra packages.

Available in English and Brazilian Portuguese. Numbers follow the system locale.
