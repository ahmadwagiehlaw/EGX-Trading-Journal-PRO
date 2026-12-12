#!/usr/bin/env python3
import datetime
import email.utils
import json
import math
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from egx_quant_metrics import analyze_market, fetch_market_data

BRIEFING_URL = "https://traingjournal.web.app/api/agent/briefing"
TELEGRAM_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
USER_AGENT = "Mozilla/5.0 (compatible; EGX-Dinamo-Agent/3.0)"
CAIRO_TZ = datetime.timezone(datetime.timedelta(hours=2))
VALID_MODES = {"pre_open", "morning_brief", "intraday_alert", "pre_auction", "evening_gazette"}
MODE_LABELS = {
    "pre_open": "قبل الافتتاح 8:00 ص",
    "morning_brief": "إفصاحات 9:30 ص",
    "pre_auction": "قرار ما قبل المزاد 2:00 م",
    "evening_gazette": "جريدة الإغلاق 8:30 م",
}

PORTFOLIO_STATE = {
    "updated": "2026-12-12",
    "total_capital_egp": 973700,
    "available_cash_egp": 0,
    "note": "الكاش المتاح صفر جنيه؛ السيولة محبوسة وبنصطاد قاع من غير ضخ جديد.",
    "holdings": [
        {
            "symbol": "EGAL",
            "shares": 2823,
            "main_shares": 2513,
            "mubasher_shares": 310,
            "avg_entry": 300.35,
            "weight_pct": 83.5,
            "mubasher_short_selling_eligible": False,
        },
        {"symbol": "ABUK", "shares": 1500, "avg_entry": 71.33},
        {"symbol": "SWDY", "shares": 500, "avg_entry": 110.0},
    ],
    "watchlist": ["PHAR", "COMI", "MFPC", "OCDI", "OLFI", "ALCN"],
    "global_watch": ["XAUUSD", "UKOIL", "USDEGP", "CBKD London"],
    "gold_status": "تحليل الذهب العالمي XAUUSD فقط؛ مفيش تحليل للذهب المصري عيار 24.",
    "macro_context": (
        "اجتماع صندوق النقد 11 ديسمبر (2.3 مليار دولار) والبرنامج الحالي ينتهي 15 ديسمبر من غير برنامج جديد "
        "بحسب البيانات المرجعية. التضخم 14.3% والوقود ارتفع 10%. تابع ألومنيوم LME، يوريا FOB مصر، "
        "برنت، دولار/جنيه، وقناة السويس."
    ),
}

NEWS_SOURCES = (
    "egx.com.eg",
    "mubasher.info",
    "alborsaanews.com",
    "almalnews.com",
    "amwalalghad.com",
)


def http_get(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=25) as response:
        return response.read().decode("utf-8", errors="replace")


def http_json(url, method="GET", headers=None, body=None, timeout=60):
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    request = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8"))


def notify(text):
    if not TELEGRAM_TOKEN or not TELEGRAM_CHAT:
        print("Telegram notification skipped: bot token or chat ID is not configured.")
        return
    try:
        http_json(
            f"https://api.telegram.org/bot{TELEGRAM_TOKEN}/sendMessage",
            "POST",
            {"Content-Type": "application/json"},
            {"chat_id": TELEGRAM_CHAT, "text": text[:3800]},
        )
    except Exception as error:
        print("Telegram error:", error)


def as_dict(value):
    return value if isinstance(value, dict) else {}


def as_text(value, default="-"):
    if isinstance(value, str):
        return value.strip() or default
    if isinstance(value, (int, float)) and math.isfinite(float(value)):
        return str(value)
    if isinstance(value, dict):
        return as_text(value.get("message") or value.get("summary"), default)
    if isinstance(value, list):
        parts = [as_text(item, "") for item in value]
        return " | ".join(part for part in parts if part) or default
    return default


def as_number(value, default=0.0):
    try:
        if isinstance(value, str):
            value = value.replace(",", "").strip()
        number = float(value)
        return number if math.isfinite(number) else float(default)
    except (TypeError, ValueError):
        return float(default)


def as_text_list(value):
    if not isinstance(value, list):
        return []
    return [as_text(item, "") for item in value if as_text(item, "")]


def default_rumor_radar():
    return [
        {
            "tag": "official_disclosure",
            "title": "مفيش إفصاح رسمي جديد مؤكد في موجز المصادر الحالي",
            "summary": "راجع صفحة إفصاحات البورصة المصرية قبل أي قرار؛ عدم ظهور خبر هنا مش تأكيد لعدم وجود إفصاح.",
            "status": "مراجعة مطلوبة",
            "source_name": "البورصة المصرية",
            "source_url": "https://www.egx.com.eg/",
        },
        {
            "tag": "market_rumor",
            "title": "رصد الشائعات: مفيش شائعة مؤكدة للاعتماد عليها",
            "summary": "أي كلام غير منشور بإفصاح رسمي يفضل غير مؤكد ومش سبب كافي للبيع أو الشراء.",
            "status": "غير مؤكد",
        },
    ]


def default_domino_insights():
    return [
        {
            "news": "متابعة التضخم 14.3% ورفع الوقود والسلع",
            "market_reaction": "ضغط التكلفة ممكن يأثر على الطلب وهوامش الشركات؛ راقب الأثر الفعلي والإفصاحات بدل افتراض اتجاه موحد.",
            "beneficiaries": [],
            "harmed": [],
            "severity": "medium",
        }
    ]


def _sanitize_rumor_radar(items):
    sanitized = []
    if isinstance(items, list):
        for item in items:
            row = as_dict(item)
            tag = row.get("tag")
            clean_item = {
                "tag": tag if tag in ("official_disclosure", "market_rumor") else "market_rumor",
                "title": as_text(row.get("title"), "متابعة خبر"),
                "summary": as_text(row.get("summary"), "التفاصيل غير متاحة؛ راجع المصدر قبل اتخاذ قرار."),
            }
            for key in ("ticker", "impact", "implication", "comment", "status", "source_name", "source_url"):
                value = as_text(row.get(key), "")
                if value:
                    clean_item[key] = value
            sanitized.append(clean_item)

    required = default_rumor_radar()
    tags = {item["tag"] for item in sanitized}
    for fallback in required:
        if fallback["tag"] not in tags:
            sanitized.append(fallback)
    return sanitized or required


def _sanitize_domino_insights(items):
    sanitized = []
    if isinstance(items, list):
        for item in items:
            row = as_dict(item)
            sanitized.append(
                {
                    "news": as_text(row.get("news"), "متابعة السوق"),
                    "market_reaction": as_text(row.get("market_reaction"), "مفيش أثر مؤكد لحد دلوقتي."),
                    "beneficiaries": as_text_list(row.get("beneficiaries")),
                    "harmed": as_text_list(row.get("harmed")),
                    "severity": row.get("severity") if row.get("severity") in ("high", "medium", "low") else "medium",
                }
            )
    return sanitized or default_domino_insights()


def _quote(row, default_impact):
    row = as_dict(row)
    return {
        "price": as_number(row.get("price")),
        "change_pct": as_number(row.get("change_pct")),
        "impact": as_text(row.get("impact"), default_impact),
    }


def sanitize_report(report, quant, mode):
    report = as_dict(report)
    quant_by_symbol = {item["symbol"]: item for item in quant if "error" not in item}
    executive = as_dict(report.get("executive_plan"))
    market = as_dict(report.get("market_summary"))
    flows = as_dict(report.get("smart_money_flows"))
    macro = as_dict(report.get("macro_and_logistics"))
    commodities = as_dict(report.get("commodities_and_macro"))
    gold = as_dict(report.get("gold_outlook"))

    index_metrics = {
        symbol: quant_by_symbol.get(symbol, {})
        for symbol in ("EGX30", "EGX70EWI")
    }
    index_fallbacks = {
        "egx30": index_metrics["EGX30"],
        "egx70": index_metrics["EGX70EWI"],
    }
    market_summary = {
        "egx30": {
            "value": index_fallbacks["egx30"].get("current_price", as_number(as_dict(market.get("egx30")).get("value"))),
            "change_pct": index_fallbacks["egx30"].get("change_pct", as_number(as_dict(market.get("egx30")).get("change_pct"))),
        },
        "egx70": {
            "value": index_fallbacks["egx70"].get("current_price", as_number(as_dict(market.get("egx70")).get("value"))),
            "change_pct": index_fallbacks["egx70"].get("change_pct", as_number(as_dict(market.get("egx70")).get("change_pct"))),
        },
        "turnover_egp_m": as_number(market.get("turnover_egp_m")),
        "sentiment": as_text(market.get("sentiment"), "محتاجين تأكيد من حركة السوق"),
        "headline": as_text(market.get("headline"), "تحديث دينامو من آخر بيانات متاحة"),
    }

    gold_quote = quant_by_symbol.get("XAUUSD", {})
    gold_price = as_number(gold_quote.get("current_price"))
    gold_atr = as_number(gold_quote.get("atr"))
    support = round(max(0.0, gold_price - gold_atr), 2) if gold_price and gold_atr else as_number(gold.get("support"))
    resistance = round(gold_price + gold_atr, 2) if gold_price and gold_atr else as_number(gold.get("resistance"))
    gold_rsi = as_number(gold_quote.get("rsi"), 50.0)
    bottom_status = (
        "قريب من تشبع بيعي؛ لسه مش تأكيد قاع"
        if gold_rsi <= 35
        else "القاع مش مؤكد؛ استنى ارتداد وتثبيت"
    )
    gold_outlook = {
        "trend": as_text(gold.get("trend"), gold_quote.get("regime", "غير واضح")),
        "support": support,
        "resistance": resistance,
        "bottom_status": as_text(gold.get("bottom_status"), bottom_status),
        "buy_zone": as_text(
            gold.get("buy_zone"),
            f"{support:.2f}–{(support + gold_atr * 0.25):.2f} دولار، تقدير ATR" if support and gold_atr else "تتحدد بعد ظهور بيانات سعر وذبذبة موثوقة",
        ),
        "action_note": as_text(
            gold.get("action_note"),
            (
                f"آخر سعر متاح لـ XAUUSD: {gold_price:.2f} دولار. متعتبرش مستوى ATR ضمان لقاع."
                if gold_price > 0
                else "آخر سعر متاح لـ XAUUSD مش ظاهر في قراءة الماسح الحالية؛ استنى تحديث موثوق."
            ),
        ),
    }
    last_gold_price = gold_price or as_number(gold.get("last_price"))
    if last_gold_price > 0:
        gold_outlook["last_price"] = last_gold_price

    normalized_commodities = {
        "lme_aluminum": _quote(
            commodities.get("lme_aluminum"),
            "تابع سعر LME وتأثيره على مصر للألومنيوم؛ السعر مش متاح من ماسح TradingView الحالي.",
        ),
        "urea": _quote(
            commodities.get("urea"),
            "تابع يوريا FOB مصر؛ السعر مش متاح من ماسح TradingView الحالي.",
        ),
        "brent": {
            "price": as_number(quant_by_symbol.get("UKOIL", {}).get("current_price")),
            "change_pct": as_number(quant_by_symbol.get("UKOIL", {}).get("change_pct")),
            "impact": as_text(as_dict(commodities.get("brent")).get("impact"), "خام برنت من آخر قراءة متاحة."),
        },
        "gold_xauusd": {
            "price": gold_price,
            "change_pct": as_number(gold_quote.get("change_pct")),
            "impact": "الذهب العالمي XAUUSD فقط؛ السعر آخر قراءة متاحة.",
        },
        "usd_egp": {
            "rate": as_number(quant_by_symbol.get("USDEGP", {}).get("current_price")),
            "change_pct": as_number(quant_by_symbol.get("USDEGP", {}).get("change_pct")),
            "note": "دولار/جنيه من آخر قراءة متاحة؛ راقب مصدر التسعير.",
        },
        "geopolitics": as_text(
            commodities.get("geopolitics"),
            "تابع تأثير التوترات والشحن وقناة السويس على التكلفة والتدفقات.",
        ),
    }

    model_cards = {
        as_text(item.get("symbol"), "").upper(): as_dict(item)
        for item in report.get("stock_cards", [])
        if isinstance(item, dict)
    } if isinstance(report.get("stock_cards"), list) else {}
    card_symbols = ["EGAL", "ABUK", "SWDY", "PHAR", "COMI", "MFPC", "OCDI", "OLFI", "ALCN"]
    holdings = {item["symbol"]: item for item in PORTFOLIO_STATE["holdings"]}
    stock_cards = []
    for symbol in card_symbols:
        source = model_cards.get(symbol, {})
        metrics = quant_by_symbol.get(symbol, {})
        is_holding = symbol in holdings
        allowed_actions = {"conditional_buy", "watch", "trim", "avoid", "hold"}
        action = source.get("action")
        if action not in allowed_actions:
            action = "hold" if is_holding else "watch"
        if symbol == "EGAL":
            change = as_number(metrics.get("change_pct"))
            if change <= -2.0:
                action = "hold"
            elif change >= 2.0 or as_number(metrics.get("current_price")) >= 295.0:
                action = "trim"
        card = {
            "symbol": symbol,
            "name_ar": as_text(source.get("name_ar"), symbol),
            "portfolio_status": "holding" if is_holding else "watchlist",
            "action": action,
            "current_price": as_number(metrics.get("current_price")),
            "change_pct": as_number(metrics.get("change_pct")),
            "regime": as_text(metrics.get("regime"), "غير متاح"),
            "rsi": as_number(metrics.get("rsi"), 50.0),
            "rs_vs_egx30": as_text(metrics.get("rs_vs_egx30"), "غير متاح"),
            "ema20": as_number(metrics.get("ema20")),
            "ema50": as_number(metrics.get("ema50")),
            "atr": as_number(metrics.get("atr")),
            "rvol": as_number(metrics.get("rvol"), 1.0),
            "shakeout_level": as_number(metrics.get("shakeout_level")),
            "entry_zone": as_text(source.get("entry_zone"), "استنى تأكيد السعر والسيولة"),
            "stop": as_number(metrics.get("stop")),
            "target1": as_number(metrics.get("target1")),
            "target2": as_number(metrics.get("target2")),
            "max_shares_1pct_25pct": int(as_number(metrics.get("max_shares_1pct_25pct"))),
            "tradingview_url": as_text(
                metrics.get("tradingview_url"),
                f"https://www.tradingview.com/symbols/EGX-{symbol}/",
            ),
            "thesis": as_text(
                source.get("thesis"),
                (
                    "راقب CBKD London كمرجع خارجي لحركة COMI؛ مش سعر مطابق لسهم القاهرة."
                    if symbol == "COMI"
                    else "مفيش إشارة مؤكدة؛ التزم بالخطة واستنى بيانات أوضح."
                ),
            ),
            "catalysts": as_text_list(source.get("catalysts")),
        }
        if is_holding and as_number(holdings[symbol].get("weight_pct")) > 25:
            card["max_shares_1pct_25pct"] = 0
        stock_cards.append(card)

    scenario = as_dict(report.get("market_scenario"))
    market_scenario = {
        "plus_2_pct": (
            "لو EGAL ارتد +2%: خفف 15–20% لبناء كاش، وبعدها قيّم هل دي Dead Cat Bounce ولا صعود حقيقي."
        ),
        "minus_2_pct": (
            "لو السوق أو EGAL نزل -2%: ممنوع البيع؛ متحولش الخسارة الورقية لخسارة حقيقية."
        ),
        "bounce_assessment": as_text(
            scenario.get("bounce_assessment"),
            "الحكم بين الارتداد الميت والصعود الحقيقي محتاج متابعة الحجم والإغلاق فوق مقاومات، مش نسبة يوم واحد.",
        ),
    }
    short_radar = as_dict(report.get("short_selling_radar"))
    short_firms = as_text_list(short_radar.get("firms"))
    for firm in ("العربي الأفريقي", "هيرميس"):
        if firm not in short_firms:
            short_firms.append(firm)
    short_selling_radar = {
        "launch_date": "2026-12-17",
        "firms_count": 10,
        "firms": short_firms,
        "summary": "انطلاق الخميس 17 ديسمبر بـ10 شركات مرخصة، منهم العربي الأفريقي وهيرميس. راقب ضغط البيع على أسهم المحفظة.",
        "portfolio_impact": "راقب ضغط البيع على EGAL وABUK وSWDY؛ و310 سهم EGAL في مباشر غير قابلة للإقراض للشورت سيلينج.",
    }

    report_radar = report.get("rumor_radar")
    if not isinstance(report_radar, list) or not report_radar:
        report_radar = default_rumor_radar()

    mandatory_session_rules = [
        "لو EGAL ارتد +2%: خفف 15–20% لبناء كاش بعد تقييم هل الارتداد ميت ولا صعود حقيقي.",
        "لو EGAL أو السوق نزل -2%: ممنوع البيع عشان الخسارة الورقية متبقاش حقيقية.",
    ]
    session_rules = as_text_list(executive.get("session_rules"))
    for rule in mandatory_session_rules:
        if rule not in session_rules:
            session_rules.append(rule)

    result = {
        "date": datetime.datetime.now(CAIRO_TZ).strftime("%Y-%m-%d"),
        "type": "evening_gazette" if mode == "evening_gazette" else "morning_brief",
        "mode": mode,
        "edition_label": MODE_LABELS.get(mode, ""),
        "executive_plan": {
            "market_stance": as_text(executive.get("market_stance"), "دفاعي"),
            "top_priority": as_text(executive.get("top_priority"), "حافظ على السيولة ومتنفذش بيع اندفاعي."),
            "session_rules": session_rules,
        },
        "market_summary": market_summary,
        "smart_money_flows": {
            "egyptians_inst_m": as_number(flows.get("egyptians_inst_m")),
            "foreigners_inst_m": as_number(flows.get("foreigners_inst_m")),
            "arabs_inst_m": as_number(flows.get("arabs_inst_m")),
            "retail_m": as_number(flows.get("retail_m")),
            "summary": as_text(flows.get("summary"), "تدفقات المؤسسات مش متاحة من بيانات الماسح الحالي."),
        },
        "macro_and_logistics": {
            "fed_and_global": as_text(macro.get("fed_and_global"), PORTFOLIO_STATE["macro_context"]),
            "egypt_public_finance": (
                "ملف صندوق النقد: اجتماع 11 ديسمبر (2.3 مليار دولار) والبرنامج الحالي ينتهي 15 ديسمبر من غير برنامج جديد "
                "بحسب البيانات المرجعية. التضخم 14.3% والوقود ارتفع 10%."
            ),
            "shipping_and_logistics": (
                "تابع قناة السويس وتكلفة الشحن، مع أثر برنت وألومنيوم LME ويوريا FOB مصر على تكلفة الشركات."
            ),
        },
        "commodities_and_macro": normalized_commodities,
        "market_scenario": market_scenario,
        "short_selling_radar": short_selling_radar,
        "domino_insights": _sanitize_domino_insights(report.get("domino_insights")),
        "rumor_radar": _sanitize_rumor_radar(report_radar),
        "stock_cards": stock_cards,
        "gold_outlook": gold_outlook,
        "audit_note": as_text(report.get("audit_note"), "المستويات الفنية تقديرية ومبنية على آخر قراءة متاحة؛ مش توصية مضمونة."),
    }
    if mode != "evening_gazette":
        result["edition_key"] = mode
    return result


def _normalized_title(title):
    return re.sub(r"\W+", "", title.casefold())


def fetch_recent_headlines(api_key):
    today = datetime.datetime.now(CAIRO_TZ).date()
    since = (today - datetime.timedelta(days=7)).isoformat()
    url = f"{BRIEFING_URL}/recent-headlines?{urllib.parse.urlencode({'since': since})}"
    try:
        response = http_json(
            url,
            headers={"x-api-key": api_key, "User-Agent": USER_AGENT},
            timeout=25,
        )
        headlines = response.get("headlines", []) if isinstance(response, dict) else []
        return {
            _normalized_title(title)
            for title in headlines
            if isinstance(title, str) and _normalized_title(title)
        }
    except (urllib.error.URLError, TimeoutError, ValueError, TypeError) as error:
        print(f"Recent headlines unavailable; using RSS age/deduplication filters: {error}")
        return set()


def fetch_rss_news(excluded_titles=()):
    queries = [
        "إفصاحات البورصة المصرية",
        "EGX EGAL ABUK SWDY COMI",
        "صندوق النقد مصر التضخم الوقود قناة السويس",
        "شورت سيلينج البورصة المصرية",
        "LME aluminum Egypt urea FOB Egypt Brent",
    ]
    source_filter = " OR ".join(f"site:{domain}" for domain in NEWS_SOURCES)
    now = datetime.datetime.now(datetime.timezone.utc)
    items = []
    seen = set(excluded_titles)
    for query in queries:
        rss_query = f"({query}) ({source_filter})"
        url = (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(rss_query)
            + "&hl=ar&gl=EG&ceid=EG:ar"
        )
        try:
            root = ET.fromstring(http_get(url))
            for item in root.findall("./channel/item"):
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                pub_date = (item.findtext("pubDate") or "").strip()
                source_node = item.find("source")
                source_name = (source_node.text or "").strip() if source_node is not None else ""
                if not title or not pub_date:
                    continue
                try:
                    published = email.utils.parsedate_to_datetime(pub_date)
                    if published.tzinfo is None:
                        published = published.replace(tzinfo=datetime.timezone.utc)
                    age = now - published.astimezone(datetime.timezone.utc)
                except (TypeError, ValueError, OverflowError):
                    continue
                if age < datetime.timedelta(0) or age > datetime.timedelta(days=7):
                    continue
                normalized_title = _normalized_title(title)
                if normalized_title in seen:
                    continue
                seen.add(normalized_title)
                items.append(
                    {
                        "title": title,
                        "source": source_name,
                        "source_url": link,
                        "pubDate": pub_date,
                    }
                )
        except (urllib.error.URLError, ET.ParseError, TimeoutError, ValueError) as error:
            print(f"Google News RSS error for {query}: {error}")
    items.sort(key=lambda item: email.utils.parsedate_to_datetime(item["pubDate"]), reverse=True)
    return items[:20]


def detect_mode(now=None):
    forced = os.environ.get("MODE", os.environ.get("FORCE_MODE", "")).strip()
    if forced:
        if forced not in VALID_MODES:
            raise ValueError(f"Unsupported MODE: {forced}")
        return forced

    now = now or datetime.datetime.now(CAIRO_TZ)
    current_time = now.time()
    if current_time.hour == 8 and current_time.minute == 0:
        return "pre_open"
    if current_time.hour == 9 and current_time.minute == 30:
        return "morning_brief"
    if (current_time.hour, current_time.minute) == (14, 0):
        return "pre_auction"
    if datetime.time(10, 0) <= current_time <= datetime.time(13, 30) and current_time.minute in (0, 30):
        return "intraday_alert"
    return "evening_gazette"


def get_flash_models(api_key):
    data = http_json(f"https://generativelanguage.googleapis.com/v1beta/models?key={api_key}")
    candidates = [
        model["name"]
        for model in data.get("models", [])
        if "generateContent" in model.get("supportedGenerationMethods", [])
        and "flash" in model["name"].lower()
        and not any(word in model["name"].lower() for word in ("tts", "image", "audio", "live", "thinking"))
    ]
    preferred = [model for model in candidates if "2.5-flash" in model or "2.0-flash" in model]
    return list(dict.fromkeys(preferred + candidates))[:5] or ["models/gemini-2.5-flash"]


def call_gemini(prompt, api_key):
    last_error = None
    for model in get_flash_models(api_key):
        try:
            response = http_json(
                f"https://generativelanguage.googleapis.com/v1beta/{model}:generateContent?key={api_key}",
                "POST",
                {"Content-Type": "application/json"},
                {"contents": [{"parts": [{"text": prompt}]}]},
            )
            parts = response["candidates"][0]["content"]["parts"]
            return "".join(part.get("text", "") for part in parts)
        except urllib.error.HTTPError as error:
            last_error = error
            time.sleep(2)
    raise RuntimeError(f"All Gemini models failed: {last_error}")


def make_prompt(mode, quant, news):
    label = MODE_LABELS.get(mode, "جريدة الإغلاق 8:30 م")
    return (
        "أنت دينامو، مساعد محفظة البورصة المصرية. اكتب بالعامية المصرية المباشرة من غير حشو، "
        "ومتخترعش أسعار أو أخبار أو إفصاحات. "
        f"الإصدار: {label}. الوقت القاهرة UTC+2: {datetime.datetime.now(CAIRO_TZ).isoformat()}. "
        f"بيانات المحفظة المرجعية: {json.dumps(PORTFOLIO_STATE, ensure_ascii=False)}. "
        f"قراءات TradingView: {json.dumps(quant, ensure_ascii=False)}. "
        f"أخبار Google News RSS الموجهة للمصادر المحددة خلال آخر 7 أيام: {json.dumps(news, ensure_ascii=False)}. "
        "الزم بالقواعد: عند EGAL +2% خفف 15–20% لبناء كاش وقيّم هل Dead Cat Bounce أم صعود حقيقي؛ "
        "عند -2% ممنوع البيع عشان الخسارة الورقية متبقاش حقيقية. اذكر بدء الشورت سيلينج الخميس 17 ديسمبر "
        "بـ10 شركات مرخصة ومنهم العربي الأفريقي وهيرميس، وراقب ضغط البيع على أسهم المحفظة. "
        "EGAL عدد 2823 (2513 رئيسية بمتوسط 300.35 و310 مباشر غير قابلة للإقراض)، وزن 83.5%. "
        "الكاش صفر ومحبوس. تابع التضخم 14.3% ورفع الوقود والسلع: ألومنيوم LME، يوريا FOB مصر، برنت، "
        "دولار/جنيه وقناة السويس. حلل الذهب العالمي XAUUSD فقط، واستخدم عبارة آخر سعر متاح، واذكر الدعم "
        "والمقاومة وهل القاع تأكد ومنطقة الشراء. لا تذكر الذهب المصري 24K. "
        "اخرج JSON صالح فقط بالحقول: executive_plan, market_summary, smart_money_flows, "
        "macro_and_logistics, commodities_and_macro, market_scenario {plus_2_pct, minus_2_pct, bounce_assessment}, "
        "short_selling_radar {firms, summary, portfolio_impact}, domino_insights, rumor_radar "
        "(بداخله official_disclosure وmarket_rumor بعنصر لكل نوع), stock_cards بالترتيب "
        "EGAL, ABUK, SWDY, PHAR, COMI, MFPC, OCDI, OLFI, ALCN, gold_outlook "
        "{trend, last_price, support, resistance, bottom_status, buy_zone, action_note}, audit_note. "
        "حقول الأسهم الفنية والأرقام الكمية تعتمد حصرا على بيانات TradingView المرفقة."
    )


def telegram_summary(report, mode):
    egal = next((card for card in report["stock_cards"] if card["symbol"] == "EGAL"), {})
    price = egal.get("current_price", 0)
    change = egal.get("change_pct", 0)
    decision = "بيع جزئي مشروط: تخفيف 15–20%" if egal.get("action") == "trim" else "احتفظ؛ متبيعش على -2%"
    label = MODE_LABELS.get(mode, "تنبيه لحظي")
    return (
        f"دينامو | {label}\n"
        f"EGAL: {price:.2f} ({change:+.2f}%) — القرار: {decision}.\n"
        "سيناريو +2%: تخفيف 15–20% لبناء كاش بعد تقييم الارتداد. "
        "سيناريو -2%: ممنوع البيع.\n"
        "الشورت سيلينج يبدأ 17 ديسمبر؛ راقب ضغط البيع. "
        "سؤالي: هل تلتزم بعدم البيع لو حصل نزول -2%؟"
    )


def send_intraday_alerts(quant):
    by_symbol = {item["symbol"]: item for item in quant if "error" not in item}
    alerts = []
    egal = by_symbol.get("EGAL")
    if egal and (egal["current_price"] >= 295.0 or egal["change_pct"] >= 2.0):
        alerts.append(
            f"EGAL عند {egal['current_price']:.2f} ({egal['change_pct']:+.2f}%) — "
            "راجع تخفيف 15–20%، وقيّم هل الارتداد حقيقي ولا Dead Cat Bounce."
        )

    gold = by_symbol.get("XAUUSD")
    if gold and gold["current_price"] < 3700.0:
        alerts.append(f"XAUUSD تحت 3700؛ آخر سعر متاح {gold['current_price']:.2f}.")

    for symbol in PORTFOLIO_STATE["watchlist"]:
        stock = by_symbol.get(symbol)
        if stock and stock["rsi"] <= 33.0:
            alerts.append(f"{symbol} وصل RSI {stock['rsi']:.1f} عند {stock['current_price']:.2f}.")

    if alerts:
        trim_triggered = bool(
            egal
            and egal["change_pct"] > -2.0
            and (egal["current_price"] >= 295.0 or egal["change_pct"] >= 2.0)
        )
        decision = "بيع جزئي: خفف 15–20% من EGAL" if trim_triggered else "احتفظ؛ متبيعش على -2%"
        notify(
            "رادار دينامو اللحظي:\n"
            + "\n".join(alerts)
            + f"\nالقرار: {decision}؛ ولو -2% متبيعش."
            + "\nسؤالي: تحب تراجع أي سهم من دول دلوقتي؟"
        )
    else:
        print("Intraday scan complete: no configured alert thresholds were met.")


def _parse_model_json(text):
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.MULTILINE)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end < start:
        raise ValueError("Gemini response did not contain a JSON object")
    return json.loads(cleaned[start : end + 1])


def main():
    mode = detect_mode()
    market_data = fetch_market_data()
    quant = analyze_market(market_data)
    if mode == "intraday_alert":
        send_intraday_alerts(quant)
        return

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    journal_key = os.environ.get("JOURNAL_API_KEY", "").strip()
    if not api_key or not journal_key:
        raise RuntimeError("GEMINI_API_KEY and JOURNAL_API_KEY are required for report modes")

    previous_headlines = fetch_recent_headlines(journal_key)
    news = fetch_rss_news(previous_headlines)
    generated = call_gemini(make_prompt(mode, quant, news), api_key)
    report = sanitize_report(_parse_model_json(generated), quant, mode)
    telegram_message = telegram_summary(report, mode)

    response = http_json(
        BRIEFING_URL,
        "POST",
        {
            "Content-Type": "application/json",
            "x-api-key": journal_key,
            "User-Agent": USER_AGENT,
        },
        report,
    )
    notify(telegram_message)
    print("Published:", json.dumps(response, ensure_ascii=False))


if __name__ == "__main__":
    main()
