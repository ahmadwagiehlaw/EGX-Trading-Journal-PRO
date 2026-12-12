#!/usr/bin/env python3
import json
import math
import urllib.request

EGYPT_SCAN_URL = "https://scanner.tradingview.com/egypt/scan"
GLOBAL_SCAN_URL = "https://scanner.tradingview.com/global/scan"
SCAN_COLUMNS = [
    "name",
    "close",
    "change",
    "volume",
    "Value.Traded",
    "RSI",
    "EMA20",
    "EMA50",
    "ATR",
    "relative_volume_10d_calc",
]
EGX_SYMBOLS = [
    "EGX:EGX30",
    "EGX:EGX70EWI",
    "EGX:EGAL",
    "EGX:ABUK",
    "EGX:SWDY",
    "EGX:PHAR",
    "EGX:COMI",
    "EGX:MFPC",
    "EGX:OCDI",
    "EGX:OLFI",
    "EGX:ALCN",
]
GLOBAL_SYMBOLS = ["OANDA:XAUUSD", "TVC:UKOIL", "FX_IDC:USDEGP"]
EGX_EQUITIES = {symbol.rsplit(":", 1)[-1] for symbol in EGX_SYMBOLS[2:]}
PORTFOLIO_HOLDINGS = {
    "EGAL": {"shares": 2823, "weight_pct": 83.5},
    "ABUK": {"shares": 1500},
    "SWDY": {"shares": 500},
}
TOTAL_CAPITAL_EGP = 973700.0
USER_AGENT = "Mozilla/5.0 (compatible; EGX-Dinamo-Agent/3.0)"


def _number(value, default=0.0):
    try:
        result = float(value)
        return result if math.isfinite(result) else default
    except (TypeError, ValueError):
        return default


def scan_symbols(url, symbols):
    payload = {
        "symbols": {"tickers": symbols, "query": {"types": []}},
        "columns": SCAN_COLUMNS,
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": USER_AGENT},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        result = json.loads(response.read().decode("utf-8"))

    if isinstance(result, dict):
        result = result.get("data")
    if not isinstance(result, list):
        raise ValueError(f"Unexpected TradingView scanner response from {url}")

    rows = {}
    for item in result:
        if not isinstance(item, dict) or not isinstance(item.get("d"), list):
            continue
        full_symbol = str(item.get("s", ""))
        symbol = full_symbol.rsplit(":", 1)[-1]
        rows[symbol] = dict(zip(SCAN_COLUMNS, item["d"]))
    return rows


def fetch_market_data():
    egypt = scan_symbols(EGYPT_SCAN_URL, EGX_SYMBOLS)
    global_data = scan_symbols(GLOBAL_SCAN_URL, GLOBAL_SYMBOLS)
    return {**egypt, **global_data}


def analyze_ticker(ticker, data, benchmark_change_pct=0.0, total_capital=TOTAL_CAPITAL_EGP):
    row = data.get(ticker)
    if not isinstance(row, dict):
        return {"symbol": ticker, "error": "missing_scanner_data"}

    price = _number(row.get("close"))
    if price <= 0:
        return {"symbol": ticker, "error": "missing_close"}

    change_pct = _number(row.get("change"))
    rsi = _number(row.get("RSI"), 50.0)
    ema20 = _number(row.get("EMA20"))
    ema50 = _number(row.get("EMA50"))
    atr = _number(row.get("ATR"))
    volume = _number(row.get("volume"))
    turnover = _number(row.get("Value.Traded"))
    relative_volume = _number(row.get("relative_volume_10d_calc"), 1.0)

    if price > ema20 > ema50:
        regime = "Uptrend"
    elif price < ema20 < ema50:
        regime = "Downtrend"
    else:
        regime = "Sideways"

    relative_strength = round(change_pct - benchmark_change_pct, 2)
    if relative_strength >= 1.5:
        relative_label = f"Outperforming (+{relative_strength:.2f}%)"
    elif relative_strength <= -1.5:
        relative_label = f"Lagging ({relative_strength:.2f}%)"
    else:
        relative_label = f"Inline ({relative_strength:+.2f}%)"

    shakeout = round(max(0.0, price - (1.5 * atr)), 2) if atr > 0 else 0.0
    stop = round(max(0.0, price - atr), 2) if atr > 0 else 0.0
    target1 = round(price + (1.5 * atr), 2) if atr > 0 else 0.0
    target2 = round(price + (2.5 * atr), 2) if atr > 0 else 0.0

    holding = PORTFOLIO_HOLDINGS.get(ticker)
    weight_pct = 0.0
    if holding:
        weight_pct = _number(holding.get("weight_pct"))
        if weight_pct <= 0:
            weight_pct = (_number(holding.get("shares")) * price / total_capital) * 100.0

    max_shares = 0
    if ticker in EGX_EQUITIES and atr > 0 and price > 0 and weight_pct <= 25.0:
        risk_shares = math.floor((total_capital * 0.01) / atr)
        current_shares = _number(holding.get("shares")) if holding else 0.0
        remaining_allocation = max(0.0, total_capital * 0.25 - current_shares * price)
        position_shares = math.floor(remaining_allocation / price)
        max_shares = max(0, min(risk_shares, position_shares))

    return {
        "symbol": ticker,
        "name": str(row.get("name") or ticker),
        "current_price": round(price, 2),
        "change_pct": round(change_pct, 2),
        "volume": volume,
        "value_traded": turnover,
        "regime": regime,
        "rsi": round(rsi, 1),
        "ema20": round(ema20, 2),
        "ema50": round(ema50, 2),
        "atr": round(atr, 2),
        "rvol": round(relative_volume, 2),
        "rs_spread_pct": relative_strength,
        "rs_vs_egx30": relative_label,
        "shakeout_level": shakeout,
        "stop": stop,
        "target1": target1,
        "target2": target2,
        "weight_pct": round(weight_pct, 2),
        "max_shares_1pct_25pct": max_shares,
        "tradingview_url": f"https://www.tradingview.com/symbols/EGX-{ticker}/",
    }


def analyze_market(data):
    benchmark_change = _number(data.get("EGX30", {}).get("change"))
    symbols = [symbol.rsplit(":", 1)[-1] for symbol in EGX_SYMBOLS + GLOBAL_SYMBOLS]
    return [
        analyze_ticker(symbol, data, benchmark_change)
        for symbol in symbols
    ]


def main():
    market_data = fetch_market_data()
    results = analyze_market(market_data)
    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
