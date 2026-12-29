# AI Fx Backtester

A forex backtesting app that runs in the browser: candle chart with replay, drawing tools and SMC tools (market structure, order blocks, flip zones, fair value gaps, BOS, CHoCH, premium and discount), strategy statistics, and a journal sheet that fills itself from the trades. Strategies run automatically, or people replay the chart and place long and short trades by hand. There is no server and no build step.

## Run it

Serve this folder with any static web server, then open the address it prints:

    python3 -m http.server 8000

On GitHub Pages, choose *Deploy from a branch*, `main`, `/ (root)`.

## Files

| File | What it does |
| --- | --- |
| `app.js` | The page: replay, statistics, journal, uploads |
| `chart.js` | The chart and drawing tools |
| `strategies.js` | The strategies in the dropdown; the header explains the format |
| `lc.js` | The rules for LC-2A, LC-1, LC-1 Swing, LC-2A Swing and LC-2B Swing |
| `smc.js` | SMC Tools: the structure and zones that can be ticked on the chart |
| `jeafx.js` | The rules for JeaFX HTF and JeaFX LTF |
| `london.js` | The rules for London M15 |
| `engine.js` | Runs a strategy over the data and works out the statistics |
| `importer.js`, `worker.js` | Read MetaTrader, Dukascopy, CSV, Excel, JSON, Parquet and ZIP files |
| `trades.js` | Reads a person's own trade sheet and finds each trade in the price data |
| `core.js`, `store.js` | Time zones and timeframes; what the browser remembers |
| `data/eurusd-m1.json` | Built-in EURUSD M1 bars, UTC |
| `lib/` | fflate (MIT) and hyparquet with its compressors (MIT) |

Files that people upload stay in their own browser.
