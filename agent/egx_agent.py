import datetime
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from urllib.error import HTTPError

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_quant_metrics import analyze_ticker, fetch_ohlcv

PORTFOLIO_URL = "https://traingjournal.web.app/api/agent/portfolio"
BRIEFING_URL = "https://traingjournal.web.app/api/agent/briefing"
API_KEY = os.environ["JOURNAL_API_KEY"]
GEMINI_KEY = os.environ["GEMINI_API_KEY"]
TG_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TG_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
WA_PHONE = os.environ.get("WHATSAPP_PHONE", "").strip()
WA_KEY = os.environ.get("WHATSAPP_APIKEY", "").strip()
UA = "Mozilla/5.0 (compatible; EGX-Autonomous-Agent/1.0)"

def http_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except HTTPError as e:
            retryable = e.code == 429 or (
                req.get_method() == "GET" and e.code in (500, 502, 503, 504)
            )
            if not retryable or attempt == 3:
                raise
            retry_after = e.headers.get("Retry-After") if e.headers else None
            try:
                delay = min(int(retry_after), 60) if retry_after else 2**attempt
            except ValueError:
                delay = 2**attempt
            e.close()
            time.sleep(max(delay, 0))

def notify(text):
    if TG_TOKEN and TG_CHAT:
        try:
            http_json(
                f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
                method="POST",
                headers={"Content-Type": "application/json"},
                body={"chat_id": TG_CHAT, "text": text},
            )
        except Exception as e:
            print("Telegram error:", e)
    if WA_PHONE and WA_KEY:
        try:
            q = urllib.parse.urlencode({"phone": WA_PHONE, "text": text, "apikey": WA_KEY})
            urllib.request.urlopen(f"https://api.callmebot.com/whatsapp.php?{q}", timeout=20).read()
        except Exception as e:
            print("WhatsApp error:", e)

def detect_mode():
    forced = os.environ.get("FORCE_MODE", "").strip()
    if forced:
        return forced
    cairo_now = datetime.datetime.utcnow() + datetime.timedelta(hours=2)
    if 8 <= cairo_now.hour <= 9:
        return "morning_brief"
    if 10 <= cairo_now.hour <= 14:
        return "intraday_alert"
    return "evening_gazette"

def pick_gemini_model():
    models_data = http_json(f"https://generativelanguage.googleapis.com/v1beta/models?key={GEMINI_KEY}")
    candidates = [
        m["name"] for m in models_data.get("models", [])
        if "generateContent" in m.get("supportedGenerationMethods", [])
        and "flash" in m["name"].lower()
        and "tts" not in m["name"].lower()
        and "image" not in m["name"].lower()
        and "audio" not in m["name"].lower()
    ]
    for pref in ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.0-flash"]:
        for c in candidates:
            if pref in c:
                return c
    if candidates:
        return candidates[0]
    return "models/gemini-3.5-flash"

def extract_json(raw_text):
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text.strip(), flags=re.MULTILINE)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    return json.loads(cleaned[start : end + 1])

def main():
    portfolio = http_json(PORTFOLIO_URL, headers={"x-api-key": API_KEY, "User-Agent": UA})
    holdings = [p["symbol"] for p in portfolio.get("active_positions", [])]
    watchlist = [w["symbol"] for w in portfolio.get("watchlist", [])]
    tickers = list(dict.fromkeys(holdings + watchlist))
    print("Loaded tickers:", tickers)

    bench_ret_20 = 0.0
    try:
        egx_bars = fetch_ohlcv("%5ECASE30")
        if len(egx_bars) >= 21:
            c = [b["c"] for b in egx_bars]
            bench_ret_20 = ((c[-1] - c[-21]) / c[-21]) * 100.0
    except Exception:
        pass

    quant = [analyze_ticker(t, bench_ret_20) for t in tickers]
    mode = detect_mode()
    cairo_now = datetime.datetime.utcnow() + datetime.timedelta(hours=2)
    cairo_date = cairo_now.strftime("%Y-%m-%d")

    if mode == "intraday_alert":
        alerts = []
        for s in quant:
            if "error" in s:
                continue
            sym, px, rsi, rvol = s["symbol"], s["current_price"], s["rsi"], s["rvol"]
            if sym == "EGAL" and px >= 300.0:
                alerts.append(f"EGAL وصل {px} — منطقة تخفيف 700-900 سهم!")
            elif sym == "EFID" and px >= 21.40 and rvol >= 1.2:
                alerts.append(f"EFID اختراق {px} بسيولة RVOL {rvol}x!")
            elif rsi <= 30.0:
                alerts.append(f"{sym} تشبع بيعي حاد RSI {rsi} عند {px}")
        if alerts:
            notify("تنبيه جلسة EGX:\n" + "\n".join(alerts))
        print("Intraday check complete. Alerts:", len(alerts))
        return

    model_name = pick_gemini_model()
    print("Using Gemini model:", model_name)

    prompt = f"""
أنت محلل البورصة المصرية المحترف. التاريخ بتوقيت القاهرة: {cairo_date}. نوع النشرة: {mode}.
بيانات المحفظة الحية: {json.dumps(portfolio, ensure_ascii=False)}
المؤشرات الكمية المحسوبة: {json.dumps(quant, ensure_ascii=False)}

ابحث في الويب عن أحدث بيانات إغلاق أو افتتاح EGX30 وEGX70، تدفقات المؤسسات والأجانب، أخبار شركات المحفظة والمراقبة، الفيدرالي، الذهب XAUUSD وعيار 24، الدولار/الجنيه، LME الألومنيوم، اليوريا، برنت، وقناة السويس.
أعدّ كائن JSON صالح 100% فقط (بدون أي نص خارج JSON) يطابق الحقول التالية:
date, type, executive_plan (market_stance, top_priority, session_rules), market_summary (egx30, egx70, turnover_egp_m, sentiment, headline), smart_money_flows, macro_and_logistics, commodities_and_macro, domino_insights, rumor_radar (7-10 عناصر بروابط مباشرة), stock_cards (المراكز المفتوحة holding أولاً ثم watchlist، مع thesis <= 12 كلمة وحساب max_shares_1pct_25pct بدقة), gold_outlook, audit_note.
"""
    gem_res = http_json(
        f"https://generativelanguage.googleapis.com/v1beta/{model_name}:generateContent?key={GEMINI_KEY}",
        method="POST",
        headers={"Content-Type": "application/json"},
        body={
            "contents": [{"parts": [{"text": prompt}]}],
            "tools": [{"google_search": {}}],
        },
    )
    raw_text = "".join(p.get("text", "") for p in gem_res["candidates"][0]["content"]["parts"])
    briefing_json = extract_json(raw_text)
    briefing_json["date"] = cairo_date
    briefing_json["type"] = mode

    res = http_json(
        BRIEFING_URL,
        method="POST",
        headers={"Content-Type": "application/json", "x-api-key": API_KEY, "User-Agent": UA},
        body=briefing_json,
    )
    priority = briefing_json.get("executive_plan", {}).get("top_priority", "")
    notify(f"تم نشر {mode} ({cairo_date}) على التطبيق:\n{priority}")
    print("Published:", res)

if __name__ == "__main__":
    main()
