import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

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
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))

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

def get_flash_models():
    models_data = http_json(f"https://generativelanguage.googleapis.com/v1beta/models?key={GEMINI_KEY}")
    candidates = [
        m["name"] for m in models_data.get("models", [])
        if "generateContent" in m.get("supportedGenerationMethods", [])
        and "flash" in m["name"].lower()
        and not any(x in m["name"].lower() for x in ["tts", "image", "audio", "live", "thinking"])
    ]
    ordered = []
    for pref in ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-3.8-flash"]:
        for c in candidates:
            if pref in c and c not in ordered:
                ordered.append(c)
    for c in candidates:
        if c not in ordered:
            ordered.append(c)
    return ordered or ["models/gemini-3.5-flash"]

def extract_json(raw_text):
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_text.strip(), flags=re.MULTILINE)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    return json.loads(cleaned[start : end + 1])

def call_gemini_with_fallback(prompt):
    models = get_flash_models()
    last_err = None
    for model_name in models:
        for use_search in [True, False]:
            try:
                print(f"Trying {model_name} (search={use_search})...")
                body = {"contents": [{"parts": [{"text": prompt}]}]}
                if use_search:
                    body["tools"] = [{"google_search": {}}]
                gem_res = http_json(
                    f"https://generativelanguage.googleapis.com/v1beta/{model_name}:generateContent?key={GEMINI_KEY}",
                    method="POST",
                    headers={"Content-Type": "application/json"},
                    body=body,
                )
                return "".join(p.get("text", "") for p in gem_res["candidates"][0]["content"]["parts"])
            except urllib.error.HTTPError as e:
                print(f"Model {model_name} (search={use_search}) failed: HTTP {e.code}")
                last_err = e
                time.sleep(2)
                if e.code in (404, 429):
                    break
    raise RuntimeError(f"All Gemini models failed: {last_err}")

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

    prompt = f"""
أنت محلل البورصة المصرية المحترف. التاريخ بتوقيت القاهرة: {cairo_date}. نوع النشرة: {mode}.
بيانات المحفظة الحية: {json.dumps(portfolio, ensure_ascii=False)}
المؤشرات الكمية المحسوبة: {json.dumps(quant, ensure_ascii=False)}

ابحث في الويب عن أحدث بيانات إغلاق أو افتتاح EGX30 وEGX70، تدفقات المؤسسات والأ
