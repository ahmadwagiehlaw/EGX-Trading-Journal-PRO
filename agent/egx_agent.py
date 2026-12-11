import datetime, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from egx_quant_metrics import analyze_ticker, fetch_ohlcv

BRIEFING_URL = "https://traingjournal.web.app/api/agent/briefing"
API_KEY = os.environ["JOURNAL_API_KEY"]
GEMINI_KEY = os.environ["GEMINI_API_KEY"]
TG_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TG_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
UA = "Mozilla/5.0 (compatible; EGX-Dinamo-Agent/2.1)"

PORTFOLIO_STATE = {
    "updated": "2026-12-11",
    "total_capital_egp": 973700,
    "available_cash_egp": 0,
    "note": "محبوس بلا كاش، بصطاد قاع. تخفيف 15-20% من EGAL على أي ارتداد +2% لبناء كاش.",
    "holdings": [
        {"symbol": "EGAL", "shares": 2823, "main_shares": 2513, "mubasher_shares": 310, "avg_entry": 300.35, "weight_pct": 83.5},
        {"symbol": "ABUK", "shares": 1500, "avg_entry": 71.33},
        {"symbol": "SWDY", "shares": 500, "avg_entry": 110.0}
    ],
    "watchlist": ["PHAR", "COMI", "MFPC", "OCDI", "OLFI", "ALCN"],
    "global_watch": ["CBKD.IL", "GC=F", "BZ=F", "EGP=X"],
    "gold_status": "بعت 10 جم @ 8645 (+1500 ج.م ربح) وبصطاد قاع في الذهب العالمي XAUUSD فقط.",
    "macro_context": "اجتماع صندوق النقد 11 ديسمبر (2.3B$) وينتهي البرنامج 15 ديسمبر بلا برنامج جديد. التضخم 14.3% والوقود ارتفع 10%. الشورت سيلينج يبدأ 17 ديسمبر بـ10 شركات."
}

def http_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=25) as r:
        return r.read().decode("utf-8", errors="ignore")

def http_json(url, method="GET", headers=None, body=None):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))

def notify(text):
    if TG_TOKEN and TG_CHAT:
        try:
            http_json(f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage", "POST", {"Content-Type": "application/json"}, {"chat_id": TG_CHAT, "text": text[:3800]})
        except Exception as e:
            print("Telegram error:", e)

def num(v, d=0.0):
    try:
        if isinstance(v, str): v = v.replace(",", "").strip()
        return float(v) if v is not None else float(d)
    except Exception: return float(d)

def as_dict(v):
    return v if isinstance(v, dict) else {}

def as_str(v, d="-"):
    if isinstance(v, dict): return str(v.get("message") or v.get("summary") or json.dumps(v, ensure_ascii=False))
    if isinstance(v, list): return " | ".join(str(x) for x in v)
    return str(v) if v is not None else d

def sanitize(b, quant):
    b = as_dict(b)
    qmap = {s["symbol"]: s for s in quant if "error" not in s}
    ep = as_dict(b.get("executive_plan"))
    b["executive_plan"] = {"market_stance": as_str(ep.get("market_stance"), "دفاعي"), "top_priority": as_str(ep.get("top_priority"), "-"), "session_rules": [as_str(x) for x in (ep.get("session_rules") if isinstance(ep.get("session_rules"), list) else [])]}
    ms = as_dict(b.get("market_summary"))
    b["market_summary"] = {
        "egx30": {"value": num(as_dict(ms.get("egx30")).get("value")), "change_pct": num(as_dict(ms.get("egx30")).get("change_pct"))},
        "egx70": {"value": num(as_dict(ms.get("egx70")).get("value")), "change_pct": num(as_dict(ms.get("egx70")).get("change_pct"))},
        "turnover_egp_m": num(ms.get("turnover_egp_m")),
        "sentiment": as_str(ms.get("sentiment"), "متوازن"),
        "headline": as_str(ms.get("headline"), "تحديث دينامو")
    }
    sm = as_dict(b.get("smart_money_flows"))
    b["smart_money_flows"] = {k: num(sm.get(k)) for k in ("egyptians_inst_m", "foreigners_inst_m", "arabs_inst_m", "retail_m")}
    b["smart_money_flows"]["summary"] = as_str(sm.get("summary"), "-")
    ml = as_dict(b.get("macro_and_logistics"))
    b["macro_and_logistics"] = {k: as_str(ml.get(k), "-") for k in ("fed_and_global", "egypt_public_finance", "shipping_and_logistics")}
    cm = as_dict(b.get("commodities_and_macro"))
    new_cm = {k: {"price": num(as_dict(cm.get(k)).get("price")), "change_pct": num(as_dict(cm.get(k)).get("change_pct")), "impact": as_str(as_dict(cm.get(k)).get("impact"), "-")} for k in ("lme_aluminum", "urea", "brent", "gold_xauusd", "gold_egp_24k")}
    new_cm["usd_egp"] = {"rate": num(as_dict(cm.get("usd_egp")).get("rate"), 54.0), "change_pct": num(as_dict(cm.get("usd_egp")).get("change_pct")), "note": as_str(as_dict(cm.get("usd_egp")).get("note"), "-")}
    new_cm["geopolitics"] = as_str(cm.get("geopolitics"), "-")
    b["commodities_and_macro"] = new_cm
    go = as_dict(b.get("gold_outlook"))
    b["gold_outlook"] = {"trend": as_str(go.get("trend"), "تصحيحي"), "support": num(go.get("support"), 3700), "resistance": num(go.get("resistance"), 3820), "action_note": as_str(go.get("action_note"), "مراقبة XAUUSD")}
    b["audit_note"] = as_str(b.get("audit_note"), "-")
    cards = []
    for c in (b.get("stock_cards") if isinstance(b.get("stock_cards"), list) else []):
        c = as_dict(c)
        if not c.get("symbol"): continue
        q = qmap.get(c["symbol"], {})
        for k, d in [("current_price", q.get("current_price", 0)), ("rsi", q.get("rsi", 50)), ("ema21", q.get("ema21", 0)), ("ema55", q.get("ema55", 0)), ("atr", q.get("atr", 0)), ("rvol", q.get("rvol", 1)), ("shakeout_level", q.get("shakeout_level", 0)), ("stop", 0), ("target1", 0), ("target2", 0), ("max_shares_1pct_25pct", 0)]:
            c[k] = num(c.get(k), d)
        c["max_shares_1pct_25pct"] = int(c["max_shares_1pct_25pct"])
        c["thesis"] = as_str(c.get("thesis"), "-")
        cards.append(c)
    b["stock_cards"] = cards
    return b

def fetch_rss_news():
    queries = [("البورصة المصرية إفصاحات", "ar", "EG"), ("مصر للألومنيوم OR أبوقير للأسمدة OR السويدي إليكتريك OR التجاري الدولي", "ar", "EG"), ("صندوق النقد الدولي مصر الدولار التضخم", "ar", "EG"), ("الشورت سيلينج البورصة المصرية", "ar", "EG"), ("XAUUSD gold price OR Brent crude OR LME aluminum", "en", "US")]
    items = []
    for q, lang, gl in queries:
        try:
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl={lang}&gl={gl}&ceid={gl}:{lang}"
            root = ET.fromstring(http_get(url))
            for it in root.findall("./channel/item")[:4]:
                items.append({"title": (it.findtext("title") or "").strip(), "pubDate": (it.findtext("pubDate") or "").strip(), "link": (it.findtext("link") or "").strip()})
        except Exception as e:
            print("RSS error:", q, e)
    return items

def detect_mode():
    forced = os.environ.get("FORCE_MODE", "").strip()
    if forced: return forced
    h = (datetime.datetime.utcnow() + datetime.timedelta(hours=2)).hour
    return "pre_open" if h == 8 else ("morning_brief" if h == 9 else ("intraday_alert" if 10 <= h <= 13 else ("pre_auction" if h == 14 else "evening_gazette")))

def get_flash_models():
    data = http_json(f"https://generativelanguage.googleapis.com/v1beta/models?key={GEMINI_KEY}")
    cands = [m["name"] for m in data.get("models", []) if "generateContent" in m.get("supportedGenerationMethods", []) and "flash" in m["name"].lower() and not any(x in m["name"].lower() for x in ["tts", "image", "audio", "live", "thinking"])]
    ordered = [c for p in ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-3.8-flash"] for c in cands if p in c]
    return list(dict.fromkeys(ordered + cands)) or ["models/gemini-3.5-flash"]

def call_gemini(prompt):
    last_err = None
    for m in get_flash_models()[:5]:
        try:
            body = {"contents": [{"parts": [{"text": prompt}]}]}
            res = http_json(f"https://generativelanguage.googleapis.com/v1beta/{m}:generateContent?key={GEMINI_KEY}", "POST", {"Content-Type": "application/json"}, body)
            return "".join(p.get("text", "") for p in res["candidates"][0]["content"]["parts"])
        except urllib.error.HTTPError as e:
            last_err = e
            time.sleep(2)
    raise RuntimeError(f"All Gemini models failed: {last_err}")

def main():
    tickers = [h["symbol"] for h in PORTFOLIO_STATE["holdings"]] + PORTFOLIO_STATE["watchlist"] + PORTFOLIO_STATE["global_watch"]
    bench = 0.0
    try:
        bars = fetch_ohlcv("%5ECASE30")
        if len(bars) >= 21: bench = ((bars[-1]["c"] - bars[-21]["c"]) / bars[-21]["c"]) * 100.0
    except Exception:
        pass
    quant = [analyze_ticker(t, bench) for t in tickers]
    mode = detect_mode()
    cairo_now = datetime.datetime.utcnow() + datetime.timedelta(hours=2)
    cairo_date = cairo_now.strftime("%Y-%m-%d")

    if mode == "intraday_alert":
        alerts = []
        for s in quant:
            if "error" in s: continue
            sym, px, chg, rsi = s["symbol"], s["current_price"], s["change_pct"], s["rsi"]
            if sym == "EGAL" and (chg >= 2.0 or px >= 295.0): alerts.append(f"EGAL ارتد لـ {px} ({chg:+.1f}%) — فرصة تخفيف 15-20%!")
            elif sym == "GC=F" and px <= 3700: alerts.append(f"ذهب عالمي (GC=F) وصل {px}$ — قرب قاع!")
            elif sym == "CBKD.IL" and abs(chg) >= 2.0: alerts.append(f"COMI لندن (CBKD.IL) تحرك {chg:+.1f}% عند {px}$")
            elif sym in PORTFOLIO_STATE["watchlist"] and rsi <= 33.0: alerts.append(f"{sym} تشبع بيعي RSI {rsi} عند {px}")
        if alerts: notify("رادار دينامو اللحظي:\n" + "\n".join(alerts))
        return

    news = fetch_rss_news()
    api_type = "morning_brief" if mode in ("pre_open", "morning_brief", "pre_auction") else "evening_gazette"
    prompt = (
        f"أنت 'دينامو' مساعد إدارة محفظة البورصة المصرية بالعامية المصرية المختصرة والمباشرة. التاريخ: {cairo_date} الساعة {cairo_now.strftime('%H:%M')} القاهرة. الوضع: {mode}. "
        f"المحفظة والقواعد: {json.dumps(PORTFOLIO_STATE, ensure_ascii=False)}. المؤشرات الكمية: {json.dumps(quant, ensure_ascii=False)}. أخبار RSS الحية: {json.dumps(news, ensure_ascii=False)}. "
        "قواعدك: قيّم Dead Cat Bounce على خبر الصندوق، عند +2% بيع 15-20% من EGAL وعند -2% امنع البيع، حلل XAUUSD فقط، اذكر رادار الشورت سيلينج (17 ديسمبر)، في pre_auction احسم قرار الشراء/البيع نهاية الجلسة. "
        "أعد JSON صالح 100% فقط بالحقول: date, type, executive_plan (market_stance, top_priority, session_rules), market_summary (egx30:{value,change_pct}, egx70:{value,change_pct}, turnover_egp_m, sentiment, headline), smart_money_flows, macro_and_logistics, commodities_and_macro, domino_insights, rumor_radar, stock_cards (EGAL, ABUK, SWDY كـ holding أولاً ثم PHAR, COMI, MFPC, OCDI, OLFI, ALCN كـ watchlist), gold_outlook, audit_note (نص عادي string فقط وليس object), telegram_summary (ملخص بالعامية + سيناريو +2%/-2% + سؤال عملي واحد)."
    )
    raw = call_gemini(prompt)
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.MULTILINE)
    briefing = sanitize(json.loads(cleaned[cleaned.find("{") : cleaned.rfind("}") + 1]), quant)
    tg_msg = as_str(briefing.pop("telegram_summary", ""), "")
    briefing["date"], briefing["type"] = cairo_date, api_type
    res = http_json(BRIEFING_URL, "POST", {"Content-Type": "application/json", "x-api-key": API_KEY, "User-Agent": UA}, briefing)
    notify(f"[{mode}] {cairo_date}\n{tg_msg or briefing['executive_plan']['top_priority']}")
    print("Published:", res)

if __name__ == "__main__":
    main()
