import datetime, json, os, urllib.request

PORTFOLIO_URL = "https://traingjournal.web.app/api/agent/portfolio"
BRIEFING_URL = "https://traingjournal.web.app/api/agent/briefing"
API_KEY = os.environ["JOURNAL_API_KEY"]
GEMINI_KEY = os.environ["GEMINI_API_KEY"]
TG_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
TG_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "")
UA = "Mozilla/5.0 (compatible; EGX-Autonomous-Agent/1.0)"

def http_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))

def send_telegram(text):
    if not (TG_TOKEN and TG_CHAT):
        return
    http_json(
        f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
        method="POST",
        headers={"Content-Type": "application/json"},
        body={"chat_id": TG_CHAT, "text": text, "parse_mode": "Markdown"},
    )

def detect_mode():
    forced = os.environ.get("FORCE_MODE", "").strip()
    if forced:
        return forced
    cairo_now = datetime.datetime.utcnow() + datetime.timedelta(hours=2)
    h = cairo_now.hour
    if 8 <= h <= 9:
        return "morning_brief"
    if 10 <= h <= 14:
        return "intraday_alert"
    return "evening_gazette"

# 1) جلب المحفظة الحية من تطبيقك
portfolio = http_json(PORTFOLIO_URL, headers={"x-api-key": API_KEY, "User-Agent": UA})
tickers = [p["symbol"] for p in portfolio["active_positions"]] + [w["symbol"] for w in portfolio["watchlist"]]

# 2) استخراج الأسعار وRSI/EMA (مختصر - يستخدم نفس دالة Yahoo Finance في egx_quant_metrics.py)
from egx_quant_metrics import analyze_ticker
quant = [analyze_ticker(t, 0.0) for t in tickers]

mode = detect_mode()
cairo_date = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).strftime("%Y-%m-%d")

# 3) وضع التنبيه اللحظي أثناء الجلسة
if mode == "intraday_alert":
    alerts = []
    for s in quant:
        if "error" in s:
            continue
        sym, px, rsi, e21 = s["symbol"], s["current_price"], s["rsi"], s["ema21"]
        if sym == "EGAL" and px >= 300:
            alerts.append(f"🔔 *EGAL* وصل `{px}` — منطقة التخفيف (700-900 سهم)!")
        elif sym == "EFID" and px >= 21.40 and s["rvol"] >= 1.2:
            alerts.append(f"🚀 *EFID* اختراق `{px}` بسيولة `RVOL {s['rvol']}x`")
        elif rsi < 30:
            alerts.append(f"⚠️ *{sym}* تشبع بيعي حاد `RSI {rsi}` عند `{px}`")
    if alerts:
        send_telegram("📊 *تنبيه جلسة EGX:*\n" + "\n".join(alerts))
    raise SystemExit(0)

# 4) توليد النشرة عبر Gemini API مع بحث Google الحي ونشرها على تطبيقك
prompt = f"""
أنت محلل البورصة المصرية المحترف. التاريخ: {cairo_date}. النوع: {mode}.
بيانات المحفظة: {json.dumps(portfolio, ensure_ascii=False)}
المؤشرات الكمية: {json.dumps(quant, ensure_ascii=False)}
ابحث في الويب عن أحدث أخبار البورصة المصرية والذهب والدولار والفيدرالي والسلع اليوم،
وأعدّ JSON مطابقاً لـ briefing_schema.json فقط بدون أي نص خارج JSON.
"""
gem_res = http_json(
    f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={GEMINI_KEY}",
    method="POST",
    headers={"Content-Type": "application/json"},
    body={
        "contents": [{"parts": [{"text": prompt}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"responseMimeType": "application/json"},
    },
)
briefing_json = json.loads(gem_res["candidates"][0]["content"]["parts"][0]["text"])
briefing_json["date"] = cairo_date
briefing_json["type"] = mode

res = http_json(
    BRIEFING_URL,
    method="POST",
    headers={"Content-Type": "application/json", "x-api-key": API_KEY, "User-Agent": UA},
    body=briefing_json,
)
send_telegram(f"✅ تم نشر *{mode}* ({cairo_date}) تلقائياً على التطبيق:\n{briefing_json['executive_plan']['top_priority']}")
print("Published:", res)
