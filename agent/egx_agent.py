import datetime, json, os, re, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_quant_metrics import analyze_ticker, fetch_ohlcv

PORTFOLIO_URL = "https://traingjournal.web.app/api/agent/portfolio"
BRIEFING_URL = "https://traingjournal.web.app/api/agent/briefing"
API_KEY = os.environ["JOURNAL_API_KEY"]
GEMINI_KEY = os.environ["GEMINI_API_KEY"]
TG_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TG_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
UA = "Mozilla/5.0 (compatible; EGX-Autonomous-Agent/1.0)"

def http_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))

def notify(text):
    if TG_TOKEN and TG_CHAT:
        try:
            http_json(f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage", "POST", {"Content-Type": "application/json"}, {"chat_id": TG_CHAT, "text": text})
        except Exception as e:
            print("Telegram error:", e)

def detect_mode():
    forced = os.environ.get("FORCE_MODE", "").strip()
    if forced:
        return forced
    h = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).hour
    return "morning_brief" if 8 <= h <= 9 else ("intraday_alert" if 10 <= h <= 14 else "evening_gazette")

def get_flash_models():
    data = http_json(f"https://generativelanguage.googleapis.com/v1beta/models?key={GEMINI_KEY}")
    cands = [m["name"] for m in data.get("models", []) if "generateContent" in m.get("supportedGenerationMethods", []) and "flash" in m["name"].lower() and not any(x in m["name"].lower() for x in ["tts", "image", "audio", "live", "thinking"])]
    ordered = [c for p in ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-3.8-flash"] for c in cands if p in c]
    return list(dict.fromkeys(ordered + cands)) or ["models/gemini-3.5-flash"]

def call_gemini(prompt):
    last_err = None
    for m in get_flash_models()[:4]:
        for search in [True, False]:
            try:
                print(f"Trying {m} (search={search})...")
                body = {"contents": [{"parts": [{"text": prompt}]}]}
                if search:
                    body["tools"] = [{"google_search": {}}]
                res = http_json(f"https://generativelanguage.googleapis.com/v1beta/{m}:generateContent?key={GEMINI_KEY}", "POST", {"Content-Type": "application/json"}, body)
                return "".join(p.get("text", "") for p in res["candidates"][0]["content"]["parts"])
            except urllib.error.HTTPError as e:
                err_msg = e.read().decode("utf-8", errors="ignore")
                print(f"{m} (search={search}) HTTP {e.code}: {err_msg[:300]}")
                last_err = e
                time.sleep(2)
                if e.code == 404:
                    break
    raise RuntimeError(f"All Gemini models failed: {last_err}")

def main():
    portfolio = http_json(PORTFOLIO_URL, headers={"x-api-key": API_KEY, "User-Agent": UA})
    tickers = list(dict.fromkeys([p["symbol"] for p in portfolio.get("active_positions", [])] + [w["symbol"] for w in portfolio.get("watchlist", [])]))
    print("Loaded tickers:", tickers)
    bench = 0.0
    try:
        bars = fetch_ohlcv("%5ECASE30")
        if len(bars) >= 21:
            bench = ((bars[-1]["c"] - bars[-21]["c"]) / bars[-21]["c"]) * 100.0
    except Exception:
        pass
    quant = [analyze_ticker(t, bench) for t in tickers]
    mode = detect_mode()
    cairo_date = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).strftime("%Y-%m-%d")

    if mode == "intraday_alert":
        alerts = []
        for s in quant:
            if "error" in s: continue
            sym, px, rsi, rvol = s["symbol"], s["current_price"], s["rsi"], s["rvol"]
            if sym == "EGAL" and px >= 300.0: alerts.append(f"EGAL وصل {px} — منطقة تخفيف 700-900 سهم!")
            elif sym == "EFID" and px >= 21.40 and rvol >= 1.2: alerts.append(f"EFID اختراق {px} بسيولة RVOL {rvol}x!")
            elif rsi <= 30.0: alerts.append(f"{sym} تشبع بيعي حاد RSI {rsi} عند {px}")
        if alerts: notify("تنبيه جلسة EGX:\n" + "\n".join(alerts))
        return

    prompt = (
        f"أنت محلل البورصة المصرية المحترف. التاريخ بتوقيت القاهرة: {cairo_date}. نوع النشرة: {mode}. "
        f"المحفظة: {json.dumps(portfolio, ensure_ascii=False)}. المؤشرات الكمية: {json.dumps(quant, ensure_ascii=False)}. "
        "ابحث في الويب عن أحدث أخبار البورصة المصرية EGX30 وEGX70، تدفقات المؤسسات، الفيدرالي، الذهب XAUUSD وعيار 24، الدولار، LME، اليوريا، برنت، وقناة السويس. "
        "أعد JSON صالح 100% فقط (بدون نص خارج JSON) يطابق الحقول: date, type, executive_plan (market_stance, top_priority, session_rules), market_summary (egx30, egx70, turnover_egp_m, sentiment, headline), smart_money_flows, macro_and_logistics, commodities_and_macro, domino_insights, rumor_radar (7-10 عناصر بروابط مباشرة), stock_cards (holding أولاً ثم watchlist، thesis <= 12 كلمة، max_shares_1pct_25pct بدقة), gold_outlook, audit_note."
    )
    raw = call_gemini(prompt)
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.MULTILINE)
    briefing = json.loads(cleaned[cleaned.find("{") : cleaned.rfind("}") + 1])
    briefing["date"], briefing["type"] = cairo_date, mode
    res = http_json(BRIEFING_URL, "POST", {"Content-Type": "application/json", "x-api-key": API_KEY, "User-Agent": UA}, briefing)
    notify(f"تم نشر {mode} ({cairo_date}) على التطبيق:\n{briefing.get('executive_plan', {}).get('top_priority', '')}")
    print("Published:", res)

if __name__ == "__main__":
    main()
