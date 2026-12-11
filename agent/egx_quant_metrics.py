#!/usr/bin/env python3
import json
import sys
import urllib.request

UA = "Mozilla/5.0 (compatible; EGX-Agent/1.0)"

def fetch_ohlcv(symbol: str, range_str: str = "6mo"):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={range_str}&interval=1d"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    res = data["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    bars = []
    for o, h, l, c, v in zip(q.get("open", []), q.get("high", []), q.get("low", []), q.get("close", []), q.get("volume", [])):
        if c is None or h is None or l is None:
            continue
        bars.append({"o": o or c, "h": h, "l": l, "c": c, "v": v or 0})
    return bars

def ema(values, period):
    if len(values) < period:
        return values[-1] if values else 0.0
    k = 2.0 / (period + 1)
    e = sum(values[:period]) / period
    for v in values[period:]:
        e = v * k + e * (1 - k)
    return e

def rsi_14(closes):
    if len(closes) < 15:
        return 50.0
    gains, losses = [], []
    for i in range(1, len(closes)):
        diff = closes[i] - closes[i - 1]
        gains.append(max(diff, 0.0))
        losses.append(max(-diff, 0.0))
    avg_gain = sum(gains[:14]) / 14.0
    avg_loss = sum(losses[:14]) / 14.0
    for g, l in zip(gains[14:], losses[14:]):
        avg_gain = (avg_gain * 13 + g) / 14.0
        avg_loss = (avg_loss * 13 + l) / 14.0
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return round(100.0 - (100.0 / (1.0 + rs)), 1)

def atr_14(bars):
    if len(bars) < 15:
        return 0.0
    trs = []
    for i in range(1, len(bars)):
        h, l, pc = bars[i]["h"], bars[i]["l"], bars[i - 1]["c"]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    a = sum(trs[:14]) / 14.0
    for tr in trs[14:]:
        a = (a * 13 + tr) / 14.0
    return round(a, 2)

def analyze_ticker(ticker: str, bench_ret_20: float = 0.0):
    yf_sym = ticker if (ticker.startswith("^") or "=" in ticker or "." in ticker) else f"{ticker}.CA"
    try:
        bars = fetch_ohlcv(yf_sym)
        if len(bars) < 22:
            return {"symbol": ticker, "error": "insufficient_bars"}
        closes = [b["c"] for b in bars]
        vols = [b["v"] for b in bars]
        last, prev = closes[-1], closes[-2]
        chg_pct = round(((last - prev) / prev) * 100.0, 2) if prev else 0.0
        e21 = round(ema(closes, 21), 2)
        e55 = round(ema(closes, 55), 2)
        rsi = rsi_14(closes)
        atr = atr_14(bars)
        avg_vol_20 = sum(vols[-21:-1]) / 20.0 if len(vols) >= 21 else (sum(vols) / max(len(vols), 1))
        rvol = round(vols[-1] / avg_vol_20, 2) if avg_vol_20 > 0 else 1.0
        regime = "Uptrend" if (last > e21 and e21 > e55) else ("Downtrend" if (last < e21 and e21 < e55) else "Sideways")
        ret_20 = ((last - closes[-21]) / closes[-21]) * 100.0 if closes[-21] else 0.0
        rs_spread = round(ret_20 - bench_ret_20, 2)
        rs_label = "Outperforming" if rs_spread >= 1.5 else ("Lagging" if rs_spread <= -1.5 else "Inline")
        sup_20 = round(min(b["l"] for b in bars[-20:]), 2)
        res_20 = round(max(b["h"] for b in bars[-20:]), 2)
        shakeout = round(max(0.0, sup_20 - 0.5 * atr), 2)
        return {
            "symbol": ticker,
            "current_price": round(last, 2),
            "change_pct": chg_pct,
            "regime": regime,
            "rsi": rsi,
            "ema21": e21,
            "ema55": e55,
            "atr": atr,
            "rvol": rvol,
            "rs_spread_20d": rs_spread,
            "rs_vs_egx30": rs_label,
            "support_20d": sup_20,
            "resistance_20d": res_20,
            "shakeout_level": shakeout,
            "tradingview_url": f"https://www.tradingview.com/symbols/EGX-{ticker}/"
        }
    except Exception as exc:
        return {"symbol": ticker, "error": str(exc)}
