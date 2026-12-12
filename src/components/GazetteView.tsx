import { Component, useEffect, useMemo, useState, lazy, Suspense } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Newspaper,
  Sun,
  Moon,
  Globe,
  ShieldAlert,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Calendar,
  ArrowLeft,
  Coins,
  FileCheck2,
  Radio,
  LineChart,
  Briefcase,
  Eye,
  ChevronsUpDown,
  Landmark,
  Ship,
  ShieldCheck,
  Target,
  AlertTriangle,
  Lightbulb,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useTrades } from '../context/TradeContext';
import { useLang } from '../context/LanguageContext';
import { computePositionMetrics } from '../utils/calculations';
import type { DailyBriefing, BriefingType, StockAction, BriefingStockCard } from '../types/briefing';

const LazyTradingViewChart = lazy(() =>
  import('react-ts-tradingview-widgets').then((m) => ({ default: m.AdvancedRealTimeChart }))
);

const ACTION_META: Record<StockAction, { en: string; ar: string; cls: string; border: string }> = {
  conditional_buy: {
    en: 'Conditional Buy',
    ar: 'شراء مشروط',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    border: 'border-r-4 border-r-emerald-500',
  },
  watch: {
    en: 'Watch',
    ar: 'مراقبة',
    cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
    border: 'border-r-4 border-r-blue-500',
  },
  trim: {
    en: 'Trim / Scale Out',
    ar: 'تخفيف',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    border: 'border-r-4 border-r-amber-500',
  },
  avoid: {
    en: 'Avoid',
    ar: 'تجنب',
    cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    border: 'border-r-4 border-r-rose-500',
  },
  hold: {
    en: 'Hold',
    ar: 'احتفاظ',
    cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    border: 'border-r-4 border-r-slate-400',
  },
};

type QuickFilter = 'all' | 'holding' | 'conditional_buy' | 'trim';

function fmtSignedNum(v?: number, suffix = '') {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${(v ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}${suffix}`;
}

function fmtNum(v?: number) {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return (v ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function fmtSharesWord(count: number, isEn: boolean): string {
  if (isEn) return count === 1 ? 'share' : 'shares';
  const mod100 = Math.abs(count) % 100;
  if (count === 2) return 'سهمان';
  if (mod100 >= 3 && mod100 <= 10) return 'أسهم';
  return 'سهم';
}

function parseEntryBounds(entryZone?: string): { min: number; max: number } | null {
  const nums = (entryZone || '').match(/\d+(\.\d+)?/g)?.map(Number).filter((n) => Number.isFinite(n) && n > 0) || [];
  if (nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}

function computeSuggestedMaxShares(card: BriefingStockCard, activeCapital: number, riskPct: number): number | null {
  if (
    card.max_shares_1pct_25pct !== undefined &&
    card.max_shares_1pct_25pct !== null &&
    Number.isFinite(card.max_shares_1pct_25pct) &&
    card.max_shares_1pct_25pct >= 0
  ) {
    return card.max_shares_1pct_25pct;
  }
  if (card.action === 'avoid' || card.action === 'trim') {
    return 0;
  }
  if (!activeCapital || activeCapital <= 0 || !card.stop || card.stop <= 0) return null;
  const bounds = parseEntryBounds(card.entry_zone);
  const entry = bounds ? bounds.min : card.current_price || 0;
  if (entry <= card.stop) return null;
  const riskBudget = activeCapital * (riskPct / 100);
  const byRisk = Math.floor(riskBudget / (entry - card.stop));
  const byCap25 = Math.floor((activeCapital * 0.25) / entry);
  return Math.max(0, Math.min(byRisk, byCap25));
}

function resolvePortfolioStatus(card: BriefingStockCard, holdingSet: Set<string>): 'holding' | 'watchlist' {
  if (card.portfolio_status === 'holding' || card.portfolio_status === 'watchlist') {
    return card.portfolio_status;
  }
  return holdingSet.has(card.symbol.toUpperCase()) ? 'holding' : 'watchlist';
}

function toNum(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

function toText(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v.trim() || fallback;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map((item) => toText(item)).filter(Boolean).join(' | ') || fallback;
  if (v && typeof v === 'object') {
    const row = v as Record<string, unknown>;
    return toText(row.message ?? row.summary ?? row.title, fallback);
  }
  return fallback;
}

function arr<T>(v: unknown): T[] {
  return Array.isArray(v) ? (v.filter((x) => x !== null && x !== undefined) as T[]) : [];
}

function normalizeIndex(v: any) {
  if (!v || typeof v !== 'object') return undefined;
  return { ...v, value: toNum(v.value) ?? 0, change_pct: toNum(v.change_pct) ?? 0 };
}

function normalizeBriefing(raw: any): DailyBriefing {
  const b = raw && typeof raw === 'object' ? raw : {};
  const ms = b.market_summary && typeof b.market_summary === 'object' ? b.market_summary : undefined;
  const smf = b.smart_money_flows && typeof b.smart_money_flows === 'object' ? b.smart_money_flows : undefined;
  const gold = b.gold_outlook && typeof b.gold_outlook === 'object' ? b.gold_outlook : undefined;
  const commodities = b.commodities_and_macro && typeof b.commodities_and_macro === 'object'
    ? b.commodities_and_macro
    : undefined;
  const goldQuote = commodities?.gold_xauusd && typeof commodities.gold_xauusd === 'object'
    ? commodities.gold_xauusd
    : undefined;
  const plan = b.executive_plan && typeof b.executive_plan === 'object' ? b.executive_plan : undefined;
  const scenario = b.market_scenario && typeof b.market_scenario === 'object' ? b.market_scenario : {};
  const shortRadar = b.short_selling_radar && typeof b.short_selling_radar === 'object' ? b.short_selling_radar : {};
  const firmNames = arr<unknown>(shortRadar.firms).map((value) => toText(value)).filter(Boolean);
  return {
    ...b,
    id: String(b.id ?? ''),
    date: String(b.date ?? ''),
    type: b.type === 'morning_brief' ? 'morning_brief' : 'evening_gazette',
    mode: toText(b.mode) || undefined,
    edition_key: toText(b.edition_key) || undefined,
    edition_label: toText(b.edition_label) || undefined,
    market_summary: ms
      ? {
          ...ms,
          headline: String(ms.headline ?? ''),
          egx30: normalizeIndex(ms.egx30),
          egx70: normalizeIndex(ms.egx70),
          turnover_egp_m: toNum(ms.turnover_egp_m),
        }
      : undefined,
    smart_money_flows: smf
      ? {
          ...smf,
          summary: String(smf.summary ?? ''),
          egyptians_inst_m: toNum(smf.egyptians_inst_m),
          foreigners_inst_m: toNum(smf.foreigners_inst_m),
          arabs_inst_m: toNum(smf.arabs_inst_m),
          retail_m: toNum(smf.retail_m),
        }
      : undefined,
    commodities_and_macro: commodities,
    macro_and_logistics:
      b.macro_and_logistics && typeof b.macro_and_logistics === 'object' ? b.macro_and_logistics : undefined,
    executive_plan: plan ? { ...plan, session_rules: arr<string>(plan.session_rules).map(String) } : undefined,
    gold_outlook: gold || goldQuote
      ? {
          ...(gold || {}),
          ...(gold ? {} : {
            trend: 'غير واضح',
            last_price: toNum(goldQuote?.price),
            action_note: `آخر سعر متاح لـ XAUUSD: ${toText(goldQuote?.price, 'غير متاح')}. الدعم والمقاومة يحتاجوا بيانات إضافية.`,
          }),
          trend: toText(gold?.trend, 'غير واضح'),
          action_note: toText(
            gold?.action_note,
            goldQuote
              ? `آخر سعر متاح لـ XAUUSD: ${toText(goldQuote.price, 'غير متاح')}. الدعم والمقاومة يحتاجوا بيانات إضافية.`
              : 'آخر سعر متاح لـ XAUUSD غير متاح؛ استنى قراءة موثوقة.',
          ),
          last_price: toNum(gold?.last_price ?? goldQuote?.price),
          support: toNum(gold?.support),
          resistance: toNum(gold?.resistance),
          bottom_status: toText(gold?.bottom_status),
          buy_zone: toText(gold?.buy_zone),
        }
      : undefined,
    market_scenario: {
      plus_2_pct: toText(scenario.plus_2_pct, 'لو EGAL ارتد +2%: خفف 15–20% لبناء كاش، وقيّم نوع الارتداد.'),
      minus_2_pct: toText(scenario.minus_2_pct, 'لو السوق نزل -2%: ممنوع البيع عشان الخسارة الورقية متبقاش حقيقية.'),
      bounce_assessment: toText(scenario.bounce_assessment, 'قيّم الارتداد من الحجم والإغلاق فوق المقاومة، مش من النسبة وحدها.'),
    },
    short_selling_radar: {
      launch_date: toText(shortRadar.launch_date, '2026-12-17'),
      firms_count: toNum(shortRadar.firms_count) ?? 10,
      firms: firmNames.length ? firmNames : ['العربي الأفريقي', 'هيرميس'],
      summary: toText(shortRadar.summary, 'انطلاق الخميس 17 ديسمبر مع 10 شركات مرخصة، منهم العربي الأفريقي وهيرميس.'),
      portfolio_impact: toText(shortRadar.portfolio_impact, 'راقب ضغط البيع على أسهم المحفظة؛ 310 سهم EGAL في مباشر غير قابلة للإقراض.'),
    },
    domino_insights: arr<any>(b.domino_insights).map((d) => ({
      ...d,
      news: String(d.news ?? ''),
      market_reaction: String(d.market_reaction ?? ''),
      beneficiaries: arr<string>(d.beneficiaries).map(String),
      harmed: arr<string>(d.harmed).map(String),
    })),
    rumor_radar: arr<any>(b.rumor_radar).map((r) => ({
      ...r,
      tag: r.tag === 'official_disclosure' ? 'official_disclosure' : 'market_rumor',
      title: String(r.title ?? ''),
      summary: String(r.summary ?? ''),
    })),
    stock_cards: arr<any>(b.stock_cards)
      .filter((c) => c.symbol)
      .map((c) => ({
        ...c,
        symbol: String(c.symbol).toUpperCase(),
        action: (['conditional_buy', 'watch', 'trim', 'avoid', 'hold'].includes(c.action) ? c.action : 'watch') as StockAction,
        thesis: String(c.thesis ?? ''),
        entry_zone: c.entry_zone !== undefined && c.entry_zone !== null ? String(c.entry_zone) : undefined,
        current_price: toNum(c.current_price),
        change_pct: toNum(c.change_pct),
        rsi: toNum(c.rsi),
        rvol: toNum(c.rvol),
        ema21: toNum(c.ema21),
        ema55: toNum(c.ema55),
        ema20: toNum(c.ema20),
        ema50: toNum(c.ema50),
        atr: toNum(c.atr),
        shakeout_level: toNum(c.shakeout_level),
        stop: toNum(c.stop),
        target1: toNum(c.target1),
        target2: toNum(c.target2),
        max_shares_1pct_25pct: toNum(c.max_shares_1pct_25pct),
        catalysts: arr<string>(c.catalysts).map(String),
      })),
  } as DailyBriefing;
}

class GazetteErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('GazetteView render error:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div dir="rtl" className="max-w-xl mx-auto mt-6 rounded-3xl border border-rose-500/30 bg-white dark:bg-slate-900 p-6 text-center space-y-3 shadow-sm">
          <ShieldAlert className="w-8 h-8 text-rose-500 mx-auto" />
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            تعذّر عرض هذا التقرير / This report could not be displayed
          </h3>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400" dir="ltr">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs font-black"
          >
            إعادة المحاولة / Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function GazetteView() {
  return (
    <GazetteErrorBoundary>
      <GazetteViewInner />
    </GazetteErrorBoundary>
  );
}

function GazetteViewInner() {
  const { activeCapital, defaultRisk, positions, commissionRate } = useTrades();
  const { dir, t, isEn } = useLang();
  const [subTab, setSubTab] = useState<BriefingType>(() => {
    const h = new Date().getHours();
    return h >= 5 && h < 16 ? 'morning_brief' : 'evening_gazette';
  });
  const [briefings, setBriefings] = useState<DailyBriefing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedBriefingId, setSelectedBriefingId] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [gazetteSection, setGazetteSection] = useState<'frontpage' | 'macro' | 'stocks'>('frontpage');
  const [morningSection, setMorningSection] = useState<'plan' | 'news' | 'commodities'>('plan');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [openCharts, setOpenCharts] = useState<Record<string, boolean>>({});

  const holdingSymbols = useMemo(() => {
    const s = new Set<string>();
    positions.forEach((p) => {
      if (computePositionMetrics(p, commissionRate).isOpen) {
        s.add(p.symbol.toUpperCase());
      }
    });
    return s;
  }, [positions, commissionRate]);

  useEffect(() => {
    const q = query(collection(db, 'daily_briefings'), orderBy('date', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => normalizeBriefing({ id: d.id, ...d.data() }))
          .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
        setBriefings(rows);
        setLoading(false);
      },
      (err) => {
        console.error('Briefings snapshot error:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  const filteredByType = useMemo(
    () => briefings.filter((b) => b.type === subTab),
    [briefings, subTab]
  );

  const availableDates = useMemo(
    () => Array.from(new Set(filteredByType.map((b) => b.date))),
    [filteredByType]
  );

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0]);
    } else if (availableDates.length === 0) {
      setSelectedDate('');
    }
  }, [availableDates, selectedDate]);

  const activeBriefing = useMemo(
    () =>
      filteredByType.find((briefing) => briefing.id === selectedBriefingId && briefing.date === selectedDate) ||
      filteredByType.find((briefing) => briefing.date === selectedDate) ||
      filteredByType[0] ||
      null,
    [filteredByType, selectedDate, selectedBriefingId]
  );
  const sameDateBriefings = useMemo(
    () => filteredByType.filter((briefing) => briefing.date === selectedDate),
    [filteredByType, selectedDate]
  );

  const isDesktopInitial = typeof window !== 'undefined' ? window.innerWidth >= 1024 : false;

  const isMorningCardOpen = (symbol: string, status: 'holding' | 'watchlist') => {
    const k = `mb_${symbol}`;
    if (k in expandedCards) return expandedCards[k];
    return status === 'holding' ? true : isDesktopInitial;
  };

  const toggleCard = (key: string, currentVal?: boolean) =>
    setExpandedCards((prev) => ({
      ...prev,
      [key]: key in prev ? !prev[key] : !(currentVal ?? false),
    }));

  const toggleChart = (symbol: string) =>
    setOpenCharts((prev) => ({ ...prev, [symbol]: !prev[symbol] }));

  // Categorized & filtered morning brief cards
  const { holdingCards, watchlistCards, allMorningExpanded } = useMemo(() => {
    const cards = activeBriefing?.stock_cards || [];
    const filtered = cards.filter((c) => {
      const status = resolvePortfolioStatus(c, holdingSymbols);
      if (quickFilter === 'holding') return status === 'holding';
      if (quickFilter === 'conditional_buy') return c.action === 'conditional_buy';
      if (quickFilter === 'trim') return c.action === 'trim';
      return true;
    });
    const holdings = filtered.filter((c) => resolvePortfolioStatus(c, holdingSymbols) === 'holding');
    const watch = filtered.filter((c) => resolvePortfolioStatus(c, holdingSymbols) !== 'holding');
    const allOpen =
      filtered.length > 0 &&
      filtered.every((c) => isMorningCardOpen(c.symbol, resolvePortfolioStatus(c, holdingSymbols)));
    return { holdingCards: holdings, watchlistCards: watch, allMorningExpanded: allOpen };
  }, [activeBriefing, holdingSymbols, quickFilter, expandedCards]);

  const handleToggleAllMorning = () => {
    const cards = activeBriefing?.stock_cards || [];
    const target = !allMorningExpanded;
    const next: Record<string, boolean> = { ...expandedCards };
    cards.forEach((c) => {
      next[`mb_${c.symbol}`] = target;
    });
    setExpandedCards(next);
  };

  const renderMorningCard = (card: BriefingStockCard, status: 'holding' | 'watchlist') => {
    const meta = ACTION_META[card.action] || ACTION_META.watch;
    const isOpen = isMorningCardOpen(card.symbol, status);
    const maxShares = computeSuggestedMaxShares(card, activeCapital, defaultRisk);
    const chartUrl = card.tradingview_url || `https://www.tradingview.com/symbols/EGX-${card.symbol}/`;
    const isChartOpen = !!openCharts[`mb_${card.symbol}`];
    const isThesisOpen = !!expandedCards[`mb_thesis_${card.symbol}`];

    return (
      <div
        key={card.symbol}
        className={`rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden ${meta.border}`}
      >
        <button
          type="button"
          onClick={() => toggleCard(`mb_${card.symbol}`, isOpen)}
          className={`w-full p-3.5 sm:p-4 flex items-center justify-between gap-2 ${isEn ? 'text-left' : 'text-right'}`}
        >
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className="text-base sm:text-lg font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
              {card.symbol}
            </span>
            {card.current_price !== undefined && card.current_price > 0 && (
              <span className="text-xs font-black font-mono-num px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900" dir="ltr">
                {fmtNum(card.current_price)}
              </span>
            )}
            <RsiRvolBadges rsi={card.rsi} rvol={card.rvol} />
            {card.name_ar && (
              <span className="text-xs font-bold text-slate-500 truncate max-w-[140px]">{card.name_ar}</span>
            )}
            <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-xl border ${meta.cls}`}>
              {t(meta.en, meta.ar)}
            </span>
          </div>
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>

        {isOpen && (
          <div className="px-3.5 sm:px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
            {/* Technical Chips */}
            {(card.regime ||
              card.rs_vs_egx30 ||
              card.ema20 !== undefined ||
              card.ema50 !== undefined ||
              card.ema21 !== undefined ||
              card.ema55 !== undefined ||
              card.atr !== undefined ||
              card.shakeout_level !== undefined) && (
              <div className="flex flex-wrap gap-1.5 text-[10px] font-black">
                {card.regime && (
                  <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    Regime: {card.regime}
                  </span>
                )}
                {card.rs_vs_egx30 && (
                  <span className="px-2 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300">
                    RS vs EGX30: {card.rs_vs_egx30}
                  </span>
                )}
                {(card.ema20 !== undefined || card.ema50 !== undefined || card.ema21 !== undefined || card.ema55 !== undefined) && (
                  <span className="px-2 py-1 rounded-lg bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono-num" dir="ltr">
                    EMA{card.ema20 !== undefined || card.ema50 !== undefined ? '20/50' : '21/55'}:{' '}
                    {card.ema20 ?? card.ema21 ?? '—'} / {card.ema50 ?? card.ema55 ?? '—'}
                  </span>
                )}
                {card.atr !== undefined && (
                  <span className="px-2 py-1 rounded-lg bg-teal-500/10 text-teal-700 dark:text-teal-300 font-mono-num" dir="ltr">
                    ATR: {card.atr}
                  </span>
                )}
                {card.shakeout_level !== undefined && (
                  <span className="px-2 py-1 rounded-lg bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/25">
                    {t('Shakeout:', 'سحب سيولة:')}{' '}
                    <span dir="ltr" className="font-mono-num">{fmtNum(card.shakeout_level)}</span>
                  </span>
                )}
              </div>
            )}

            {/* Visual Price Ladder Bar + Direct Labels */}
            <PriceLadderBar card={card} t={t} />

            {/* Compact 4-Box Quick Metrics Row */}
            <QuickMetricsRow card={card} maxShares={maxShares} t={t} isEn={isEn} />

            <p
              onClick={() => toggleCard(`mb_thesis_${card.symbol}`, isThesisOpen)}
              title={card.thesis}
              className={`text-[13px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed cursor-pointer ${
                isThesisOpen ? '' : 'line-clamp-1'
              }`}
            >
              {card.thesis}
            </p>

            {card.catalysts && card.catalysts.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {card.catalysts.map((c, i) => (
                  <span
                    key={i}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    • {c}
                  </span>
                ))}
              </div>
            )}

            {/* On-Demand Chart Bar */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => toggleChart(`mb_${card.symbol}`)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black border transition ${
                  isChartOpen
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                }`}
              >
                <LineChart className="w-3.5 h-3.5" />
                <span>{isChartOpen ? t('Hide Chart', 'إخفاء الشارت') : t('Show Chart 📈', '📈 عرض الشارت')}</span>
              </button>
              <a
                href={chartUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
              >
                <span>TradingView</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {isChartOpen && <OnDemandChart symbol={card.symbol} isEn={isEn} />}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className={`w-full mx-auto space-y-4 overflow-x-hidden pb-24 transition-all ${
        subTab === 'evening_gazette' ? 'max-w-7xl' : 'max-w-4xl'
      }`}
      dir={dir}
    >
      {/* Top Dual-Mode Switcher (Mobile-First for iPhone 16 Pro) */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-3xl p-2 border border-slate-200/80 dark:border-slate-800 shadow-sm">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('morning_brief')}
            className={`py-3 px-3 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
              subTab === 'morning_brief'
                ? 'bg-amber-500 text-white shadow-md shadow-amber-500/25'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="w-4 h-4 shrink-0" />
            <span className="truncate">{t('Session Brief & Operations', 'بريف الجلسة والعمليات')}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('evening_gazette')}
            className={`py-3 px-3 rounded-2xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition-all ${
              subTab === 'evening_gazette'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-md'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">{t('Closing Gazette (8:30 PM)', 'جريدة الإغلاق (8:30 م)')}</span>
          </button>
        </div>

        {/* Date Archive Strip + Dropdown Selector */}
        {availableDates.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-2.5 pb-1 px-1">
            <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 flex-1 [&::-webkit-scrollbar]:hidden">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mx-1" />
              {availableDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setSelectedDate(d);
                    setSelectedBriefingId('');
                  }}
                  dir="ltr"
                  className={`shrink-0 px-3 py-1 rounded-xl text-[11px] font-black font-mono-num border transition ${
                    d === activeBriefing?.date
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
            {availableDates.length > 1 && (
              <select
                value={activeBriefing?.date || ''}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setSelectedBriefingId('');
                }}
                dir="ltr"
                aria-label={t('Select archived briefing date', 'اختيار تاريخ التقرير')}
                className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-black font-mono-num text-slate-700 dark:text-slate-200"
              >
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {sameDateBriefings.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto px-1 pb-1 [&::-webkit-scrollbar]:hidden">
            <span className="shrink-0 text-[10px] font-black text-slate-500">{t('Issue:', 'الإصدار:')}</span>
            {sameDateBriefings.map((briefing) => (
              <button
                key={briefing.id}
                type="button"
                onClick={() => setSelectedBriefingId(briefing.id)}
                className={`shrink-0 rounded-lg border px-2.5 py-1 text-[10px] font-black transition ${
                  activeBriefing?.id === briefing.id
                    ? 'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-500'
                }`}
              >
                {briefing.edition_label || briefing.mode || t('Session issue', 'إصدار الجلسة')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Loading / Empty States */}
      {loading ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center text-sm font-bold text-slate-400">
          {t('Syncing Operations Room...', 'جاري مزامنة غرفة العمليات...')}
        </div>
      ) : !activeBriefing ? (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-500 mx-auto flex items-center justify-center">
            <Newspaper className="w-6 h-6" />
          </div>
          <h3 className="text-base font-black text-slate-800 dark:text-white">
            {subTab === 'evening_gazette'
            ? t('No Evening Gazette published yet', 'لا يوجد تقرير منشور بعد لجريدة الإغلاق (8:30 م)')
            : t('No Session Brief published yet', 'لا يوجد تقرير منشور بعد لبريف الجلسة والعمليات')}
          </h3>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
            {t('Once your AI agent posts the daily report to ', 'عند إرسال وكيل الذكاء الاصطناعي التقرير اليومي إلى ')}
            <code dir="ltr" className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400">
              /api/agent/briefing
            </code>
            {t(', it will appear here in real time.', ' سيظهر هنا لحظياً.')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
      {subTab === 'morning_brief' && (
        <div className="flex items-center gap-2 rounded-2xl border border-indigo-500/25 bg-indigo-500/10 px-4 py-3">
          <span className="text-[10px] font-black uppercase tracking-wide text-indigo-600 dark:text-indigo-300">
            {t('Session edition', 'إصدار الجلسة')}
          </span>
          <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-black text-white">
            {activeBriefing.edition_label ||
              (activeBriefing.mode === 'pre_open'
                ? 'قبل الافتتاح 8:00 ص'
                : activeBriefing.mode === 'pre_auction'
                  ? 'قرار ما قبل المزاد 2:00 م'
                  : activeBriefing.mode === 'morning_brief'
                    ? 'إفصاحات 9:30 ص'
                    : 'بريف الجلسة والعمليات')}
          </span>
        </div>
      )}
          {/* 1. EXECUTIVE PLAN & SESSION RULES (Top of Page, Backward-Compatible) */}
          {activeBriefing.executive_plan && (
            <ExecutivePlanCard
              plan={activeBriefing.executive_plan}
              compact={subTab === 'evening_gazette'}
              t={t}
            />
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5">
              <h3 className="text-xs font-black text-amber-800 dark:text-amber-200">
                {t('Session Scenario (+2% / -2%)', 'سيناريو الجلسة (+2% / -2%)')}
              </h3>
              <p className="text-xs font-bold leading-relaxed text-slate-700 dark:text-slate-200">
                <b dir="ltr">+2%:</b> {activeBriefing.market_scenario?.plus_2_pct}
              </p>
              <p className="text-xs font-bold leading-relaxed text-slate-700 dark:text-slate-200">
                <b dir="ltr">-2%:</b> {activeBriefing.market_scenario?.minus_2_pct}
              </p>
              <p className="text-[11px] font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                {activeBriefing.market_scenario?.bounce_assessment}
              </p>
            </section>
            <section className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 space-y-2.5">
              <h3 className="text-xs font-black text-sky-800 dark:text-sky-200">
                {t('Short Selling Radar (Dec 17)', 'رادار الشورت سيلينج (17 ديسمبر)')}
              </h3>
              <p className="text-xs font-bold leading-relaxed text-slate-700 dark:text-slate-200">
                {activeBriefing.short_selling_radar?.summary}
              </p>
              <p className="text-[11px] font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                {activeBriefing.short_selling_radar?.portfolio_impact}
              </p>
            </section>
          </div>

          {/* 2. MARKET SUMMARY + SMART MONEY FLOWS CARD */}
          {activeBriefing.market_summary && (
            <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-4 sm:p-5 border border-slate-800 shadow-lg space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-white/10 text-amber-300 font-mono-num" dir="ltr">
                      {activeBriefing.date}
                    </span>
                    {activeBriefing.market_summary.sentiment && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {activeBriefing.market_summary.sentiment}
                      </span>
                    )}
                  </div>
                  <h2 className="text-sm sm:text-base font-black leading-snug text-white">
                    {activeBriefing.market_summary.headline}
                  </h2>
                </div>
              </div>

              {(activeBriefing.market_summary.egx30 ||
                activeBriefing.market_summary.egx70 ||
                activeBriefing.market_summary.turnover_egp_m !== undefined) && (
                <div className="grid grid-cols-3 gap-2">
                  {activeBriefing.market_summary.egx30 && (
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">EGX30</span>
                      <span className="text-sm sm:text-base font-black font-mono-num block mt-0.5" dir="ltr">
                        {(Number(activeBriefing.market_summary.egx30.value) || 0).toLocaleString('en-US')}
                      </span>
                      <span
                        dir="ltr"
                        className={`text-[11px] font-black font-mono-num ${
                          activeBriefing.market_summary.egx30.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtSignedNum(activeBriefing.market_summary.egx30.change_pct, '%')}
                      </span>
                    </div>
                  )}
                  {activeBriefing.market_summary.egx70 && (
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">EGX70</span>
                      <span className="text-sm sm:text-base font-black font-mono-num block mt-0.5" dir="ltr">
                        {(Number(activeBriefing.market_summary.egx70.value) || 0).toLocaleString('en-US')}
                      </span>
                      <span
                        dir="ltr"
                        className={`text-[11px] font-black font-mono-num ${
                          activeBriefing.market_summary.egx70.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {fmtSignedNum(activeBriefing.market_summary.egx70.change_pct, '%')}
                      </span>
                    </div>
                  )}
                  {activeBriefing.market_summary.turnover_egp_m !== undefined && (
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">{t('Turnover', 'السيولة')}</span>
                      <span className="text-sm sm:text-base font-black font-mono-num text-sky-300 block mt-0.5" dir="ltr">
                        {(activeBriefing.market_summary.turnover_egp_m / 1000).toFixed(2)}B
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">{t('EGP Bn', 'مليار ج.م')}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Smart Money Flows */}
              {activeBriefing.smart_money_flows && (
                <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                    {[
                      { label: t('Egyptian Inst.', 'مؤسسات مصرية'), val: activeBriefing.smart_money_flows.egyptians_inst_m },
                      { label: t('Foreign Inst.', 'مؤسسات أجنبية'), val: activeBriefing.smart_money_flows.foreigners_inst_m },
                      { label: t('Arab Inst.', 'مؤسسات عربية'), val: activeBriefing.smart_money_flows.arabs_inst_m },
                      { label: t('Retail', 'الأفراد'), val: activeBriefing.smart_money_flows.retail_m },
                    ]
                      .filter((x) => x.val !== undefined)
                      .map((flow) => (
                        <div key={flow.label} className="rounded-xl bg-slate-950/50 px-2 py-1.5">
                          <span className="text-[9px] font-bold text-slate-400 block">{flow.label}</span>
                          <span
                            dir="ltr"
                            className={`font-black font-mono-num ${
                              (flow.val || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {fmtSignedNum(flow.val, 'M')}
                          </span>
                        </div>
                      ))}
                  </div>
                  {activeBriefing.smart_money_flows.summary && (
                    <p className="text-xs font-bold text-slate-300 leading-relaxed">
                      {activeBriefing.smart_money_flows.summary}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 1 SPECIFIC: EVENING GAZETTE (3 Newspaper-Style Sub-Tabs) */}
          {subTab === 'evening_gazette' && (() => {
            const radarItems = activeBriefing.rumor_radar || [];
            const dominoItems = activeBriefing.domino_insights || [];
            const stockItems = activeBriefing.stock_cards || [];

            const holdingStocks = stockItems.filter((c) => resolvePortfolioStatus(c, holdingSymbols) === 'holding');
            const watchlistStocks = stockItems.filter((c) => resolvePortfolioStatus(c, holdingSymbols) !== 'holding');

            const gazetteTabs: {
              id: 'frontpage' | 'macro' | 'stocks';
              label: string;
              icon: React.ReactNode;
              count?: number;
            }[] = [
              {
                id: 'frontpage',
                label: t('Front Page: News & Domino', 'الصفحة الأولى: الأخبار والدومينو'),
                icon: <Newspaper className="w-3.5 h-3.5 text-emerald-500 shrink-0" />,
                count: radarItems.length + dominoItems.length,
              },
              {
                id: 'macro',
                label: t('Finance, Logistics & Commodities', 'المالية العامة، اللوجستيات، والسلع'),
                icon: <Globe className="w-3.5 h-3.5 text-sky-500 shrink-0" />,
              },
              {
                id: 'stocks',
                label: t('Session Impact on My Stocks', 'أثر الجلسة على أسهمي'),
                icon: <Radio className="w-3.5 h-3.5 text-amber-500 shrink-0" />,
                count: stockItems.length,
              },
            ];

            const renderGazetteStockCard = (card: BriefingStockCard) => {
              const meta = ACTION_META[card.action] || ACTION_META.watch;
              const isThesisOpen = !!expandedCards[`sig_thesis_${card.symbol}`];
              const isChartOpen = !!openCharts[`sig_${card.symbol}`];
              const maxShares = computeSuggestedMaxShares(card, activeCapital, defaultRisk);
              const chartUrl = card.tradingview_url || `https://www.tradingview.com/symbols/EGX-${card.symbol}/`;
              return (
                <div
                  key={card.symbol}
                  className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3.5 sm:p-4 space-y-2.5 shadow-xs transition ${meta.border}`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-sm sm:text-base font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                        {card.symbol}
                      </span>
                      {card.current_price !== undefined && card.current_price > 0 && (
                        <span className="text-xs font-black font-mono-num px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900" dir="ltr">
                          {fmtNum(card.current_price)}
                        </span>
                      )}
                      <RsiRvolBadges rsi={card.rsi} rvol={card.rvol} />
                      {card.regime && (
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-[120px]">
                          {card.regime}
                        </span>
                      )}
                    </div>
                    <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-lg border shrink-0 ${meta.cls}`}>
                      {t(meta.en, meta.ar)}
                    </span>
                  </div>

                  <p
                    onClick={() => toggleCard(`sig_thesis_${card.symbol}`, isThesisOpen)}
                    title={card.thesis}
                    className={`text-[13px] font-bold text-slate-600 dark:text-slate-300 leading-relaxed cursor-pointer ${
                      isThesisOpen ? '' : 'line-clamp-1'
                    }`}
                  >
                    {card.thesis}
                  </p>

                  <PriceLadderBar card={card} t={t} />

                  <QuickMetricsRow card={card} maxShares={maxShares} t={t} isEn={isEn} />

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleChart(`sig_${card.symbol}`)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border transition ${
                        isChartOpen
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      <span>{isChartOpen ? t('Hide Chart', 'إخفاء الشارت') : t('Chart 📈', '📈 عرض الشارت')}</span>
                    </button>
                    <a
                      href={chartUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <span>TradingView</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {isChartOpen && <OnDemandChart symbol={card.symbol} isEn={isEn} />}
                </div>
              );
            };

            return (
              <div className="space-y-4">
                {/* 3 Clean Sub-Tabs Bar */}
                <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl bg-white/95 dark:bg-slate-900/95 p-1.5 border border-slate-200/80 dark:border-slate-800 shadow-sm [&::-webkit-scrollbar]:hidden">
                  {gazetteTabs.map((tab) => {
                    const isActive = gazetteSection === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setGazetteSection(tab.id)}
                        className={`flex-1 min-w-fit px-3.5 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                          isActive
                            ? 'bg-slate-900 dark:bg-indigo-600 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                        {tab.count !== undefined && tab.count > 0 && (
                          <span
                            dir="ltr"
                            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-num ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Sub-Tab 1: Front Page — Separated Official Disclosures & Rumors + Domino Chains */}
                {gazetteSection === 'frontpage' && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                    {/* Column 1: Separated Official Disclosures & Rumors Radar */}
                    <div>
                      {radarItems.length > 0 ? (
                        <NewsAndRumorsPanel items={radarItems} t={t} comfortableReading />
                      ) : (
                        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center text-sm font-medium text-slate-400 shadow-sm">
                          {t('No disclosures or rumors in this issue.', 'لا توجد إفصاحات أو شائعات في هذا العدد.')}
                        </div>
                      )}
                    </div>

                    {/* Column 2: Domino Causal Chains */}
                    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3.5">
                      <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-purple-500" />
                        <span>{t('Domino Effect — Reading Between the Lines', 'تأثير الدومينو — قراءة ما بين السطور')}</span>
                      </h3>
                      {dominoItems.length > 0 ? (
                        <div className="space-y-3">
                          {dominoItems.map((d, idx) => (
                            <div
                              key={idx}
                              className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5"
                            >
                              <div className="text-[15px] font-black text-slate-900 dark:text-white leading-[1.6]">
                                📰 {d.news}
                              </div>
                              <div className="flex items-start gap-2 text-[14px] sm:text-[15px] text-slate-700 dark:text-slate-200 font-medium leading-[1.7]">
                                <ArrowLeft className={`w-4 h-4 text-indigo-500 shrink-0 mt-1.5 ${isEn ? 'rotate-180' : ''}`} />
                                <span>{d.market_reaction}</span>
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {d.beneficiaries?.map((s) => (
                                  <span key={`b_${s}`} className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-black">
                                    ▲ {t('Beneficiary:', 'مستفيد:')} {s}
                                  </span>
                                ))}
                                {d.harmed?.map((s) => (
                                  <span key={`h_${s}`} className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-black">
                                    ▼ {t('Harmed:', 'متضرر:')} {s}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-slate-400 py-6 text-center">
                          {t('No domino insights in this issue.', 'لا توجد سلاسل دومينو في هذا العدد.')}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Sub-Tab 2: Public Finance, Logistics & Commodities */}
                {gazetteSection === 'macro' && (
                  <div className="space-y-4">
                    {activeBriefing.macro_and_logistics && (
                      <MacroLogisticsCards data={activeBriefing.macro_and_logistics} t={t} />
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
                      {activeBriefing.commodities_and_macro && (
                        <div className="lg:col-span-2 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                          <h3 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <Globe className="w-4 h-4 text-sky-500" />
                            <span>{t('Commodities & Currencies', 'السلع والعملات والماكرو')}</span>
                          </h3>
                          <CommoditiesMacroGrid data={activeBriefing.commodities_and_macro} t={t} />
                        </div>
                      )}

                      {activeBriefing.gold_outlook && (
                        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                          <h3 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            <Coins className="w-4 h-4 text-amber-500" />
                            <span>{t('Gold Outlook', 'رؤية الذهب (Gold Outlook)')}</span>
                          </h3>
                          <GoldOutlookBody outlook={activeBriefing.gold_outlook} t={t} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Sub-Tab 3: Session Impact on My Stocks (Holding first, then Watchlist) */}
                {gazetteSection === 'stocks' && (
                  <div className="space-y-4">
                    {stockItems.length === 0 ? (
                      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 text-center text-sm font-medium text-slate-400">
                        {t('No stock signals in this issue.', 'لا توجد إشارات أسهم في هذا العدد.')}
                      </div>
                    ) : (
                      <>
                        {holdingStocks.length > 0 && (
                          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-emerald-500/30 p-4 space-y-3 shadow-sm">
                            <h3 className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                              <Briefcase className="w-4 h-4" />
                              <span>{t('My Open Holdings', 'أسهم المحفظة المفتوحة')} ({holdingStocks.length})</span>
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                              {holdingStocks.map(renderGazetteStockCard)}
                            </div>
                          </div>
                        )}

                        {watchlistStocks.length > 0 && (
                          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-sm">
                            <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-2">
                              <Eye className="w-4 h-4 text-blue-500" />
                              <span>{t('Watchlist Radar', 'قائمة المراقبة')} ({watchlistStocks.length})</span>
                            </h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                              {watchlistStocks.map(renderGazetteStockCard)}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB 2 SPECIFIC: MORNING BRIEF (3 Clean Mobile-First Sub-Tabs) */}
          {subTab === 'morning_brief' && (() => {
            const stockCount = activeBriefing.stock_cards?.length || 0;
            const newsCount = (activeBriefing.rumor_radar?.length || 0) + (activeBriefing.domino_insights?.length || 0);
            const morningTabs: {
              id: 'plan' | 'news' | 'commodities';
              label: string;
              icon: React.ReactNode;
              count?: number;
            }[] = [
              { id: 'plan', label: t('Portfolio & Stocks', 'خطة المحفظة والأسهم'), icon: <Briefcase className="w-3.5 h-3.5 text-amber-500 shrink-0" />, count: stockCount },
              { id: 'news', label: t('News, Fed & Logistics', 'الأخبار والفيدرالي واللوجستيات'), icon: <FileCheck2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />, count: newsCount },
              { id: 'commodities', label: t('Commodities, Gold & Flows', 'السلع والذهب والمال الذكي'), icon: <Coins className="w-3.5 h-3.5 text-sky-500 shrink-0" /> },
            ];

            return (
              <div className="space-y-4">
                {/* 3 Sub-Tabs Navigation */}
                <div className="flex items-center gap-1.5 overflow-x-auto rounded-2xl bg-white/95 dark:bg-slate-900/95 p-1.5 border border-slate-200/80 dark:border-slate-800 shadow-sm [&::-webkit-scrollbar]:hidden">
                  {morningTabs.map((tab) => {
                    const isActive = morningSection === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMorningSection(tab.id)}
                        className={`flex-1 min-w-fit px-3 py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                          isActive
                            ? 'bg-amber-500 text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {tab.icon}
                        <span>{tab.label}</span>
                        {tab.count !== undefined && tab.count > 0 && (
                          <span
                            dir="ltr"
                            className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-num ${
                              isActive
                                ? 'bg-white/25 text-white'
                                : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {tab.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Morning Sub-Tab 1: Portfolio Holdings & Watchlist */}
                {morningSection === 'plan' && (
                  <div className="space-y-4">
                    {stockCount > 0 ? (
                      <>
                        {/* Quick Filters & Expand/Collapse All */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white/90 dark:bg-slate-900/90 rounded-2xl p-2 border border-slate-200/80 dark:border-slate-800 shadow-xs">
                          <div className="flex items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden">
                            {(
                              [
                                ['all', t('All', 'الكل')],
                                ['holding', t('My Holdings', 'محفظتي')],
                                ['conditional_buy', t('Conditional Buy', 'شراء مشروط')],
                                ['trim', t('Trim', 'تخفيف')],
                              ] as [QuickFilter, string][]
                            ).map(([val, label]) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setQuickFilter(val)}
                                className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black transition ${
                                  quickFilter === val
                                    ? 'bg-slate-900 dark:bg-amber-500 text-white'
                                    : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={handleToggleAllMorning}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300"
                          >
                            <ChevronsUpDown className="w-3.5 h-3.5" />
                            <span>{allMorningExpanded ? t('Collapse All', 'طي الكل') : t('Expand All', 'توسيع الكل')}</span>
                          </button>
                        </div>

                        {/* Open Holdings */}
                        {holdingCards.length > 0 && (
                          <div className="space-y-2.5">
                            <h3 className="text-xs font-black text-amber-600 dark:text-amber-400 px-1 flex items-center gap-1.5">
                              <Briefcase className="w-4 h-4" />
                              <span>{t('Open Holdings (Top Priority)', 'مراكزي المفتوحة (أولوية قصوى)')}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-[10px] font-mono-num" dir="ltr">
                                {holdingCards.length}
                              </span>
                            </h3>
                            {holdingCards.map((c) => renderMorningCard(c, 'holding'))}
                          </div>
                        )}

                        {/* Watchlist Opportunities */}
                        {watchlistCards.length > 0 && (
                          <div className="space-y-2.5">
                            <h3 className="text-xs font-black text-blue-600 dark:text-blue-400 px-1 flex items-center gap-1.5">
                              <Eye className="w-4 h-4" />
                              <span>{t('Watchlist Opportunities', 'فرص قائمة المراقبة')}</span>
                              <span className="px-1.5 py-0.5 rounded-md bg-blue-500/15 text-[10px] font-mono-num" dir="ltr">
                                {watchlistCards.length}
                              </span>
                            </h3>
                            {watchlistCards.map((c) => renderMorningCard(c, 'watchlist'))}
                          </div>
                        )}

                        {holdingCards.length === 0 && watchlistCards.length === 0 && (
                          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs font-bold text-slate-400">
                            {t('No cards match this filter.', 'لا توجد بطاقات تطابق هذا الفلتر.')}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs font-bold text-slate-400">
                        {t('No stock cards in this brief.', 'لا توجد بطاقات أسهم في هذا البريف.')}
                      </div>
                    )}
                  </div>
                )}

                {/* Morning Sub-Tab 2: News, Fed & Logistics */}
                {morningSection === 'news' && (
                  <div className="space-y-4">
                    {activeBriefing.macro_and_logistics && (
                      <MacroLogisticsCards data={activeBriefing.macro_and_logistics} t={t} />
                    )}

                    {activeBriefing.rumor_radar && activeBriefing.rumor_radar.length > 0 && (
                      <NewsAndRumorsPanel items={activeBriefing.rumor_radar} t={t} comfortableReading />
                    )}

                    {activeBriefing.domino_insights && activeBriefing.domino_insights.length > 0 && (
                      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                        <h3 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-purple-500" />
                          <span>{t('Domino Effect — Reading Between the Lines', 'تأثير الدومينو — قراءة ما بين السطور')}</span>
                        </h3>
                        <div className="space-y-2.5">
                          {activeBriefing.domino_insights.map((d, idx) => (
                            <div
                              key={idx}
                              className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2 text-xs"
                            >
                              <div className="font-black text-slate-900 dark:text-white leading-relaxed">📰 {d.news}</div>
                              <div className="flex items-start gap-1.5 text-slate-600 dark:text-slate-300 font-bold leading-relaxed">
                                <ArrowLeft className={`w-3.5 h-3.5 text-indigo-500 shrink-0 mt-1 ${isEn ? 'rotate-180' : ''}`} />
                                <span>{d.market_reaction}</span>
                              </div>
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {d.beneficiaries?.map((s) => (
                                  <span key={`b_${s}`} className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                                    ▲ {t('Beneficiary:', 'مستفيد:')} {s}
                                  </span>
                                ))}
                                {d.harmed?.map((s) => (
                                  <span key={`h_${s}`} className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10px] font-black">
                                    ▼ {t('Harmed:', 'متضرر:')} {s}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {!activeBriefing.macro_and_logistics &&
                      (!activeBriefing.rumor_radar || activeBriefing.rumor_radar.length === 0) &&
                      (!activeBriefing.domino_insights || activeBriefing.domino_insights.length === 0) && (
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs font-bold text-slate-400">
                          {t('No morning news, Fed, or logistics updates in this issue.', 'لا توجد أخبار أو بيانات لوجستية في هذا العدد.')}
                        </div>
                      )}
                  </div>
                )}

                {/* Morning Sub-Tab 3: Commodities, Gold & Smart Money */}
                {morningSection === 'commodities' && (
                  <div className="space-y-4">
                    {activeBriefing.commodities_and_macro && (
                      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                        <h3 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <Globe className="w-4 h-4 text-sky-500" />
                          <span>{t('Commodities & Currencies', 'السلع والعملات والماكرو')}</span>
                        </h3>
                        <CommoditiesMacroGrid data={activeBriefing.commodities_and_macro} t={t} />
                      </div>
                    )}

                    {activeBriefing.gold_outlook && (
                      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3">
                        <h3 className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
                          <Coins className="w-4 h-4 text-amber-500" />
                          <span>{t('Gold Outlook', 'رؤية الذهب (Gold Outlook)')}</span>
                        </h3>
                        <GoldOutlookBody outlook={activeBriefing.gold_outlook} t={t} />
                      </div>
                    )}

                    {activeBriefing.smart_money_flows && (
                      <div className="rounded-3xl bg-slate-900 text-white border border-slate-800 p-4 shadow-sm space-y-2.5">
                        <h3 className="text-xs font-black text-slate-200 flex items-center gap-2">
                          <Landmark className="w-4 h-4 text-emerald-400" />
                          <span>{t('Smart Money Flows', 'تدفقات السيولة الذكية والمؤسسات')}</span>
                        </h3>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                          {[
                            { label: t('Egyptian Inst.', 'مؤسسات مصرية'), val: activeBriefing.smart_money_flows.egyptians_inst_m },
                            { label: t('Foreign Inst.', 'مؤسسات أجنبية'), val: activeBriefing.smart_money_flows.foreigners_inst_m },
                            { label: t('Arab Inst.', 'مؤسسات عربية'), val: activeBriefing.smart_money_flows.arabs_inst_m },
                            { label: t('Retail', 'الأفراد'), val: activeBriefing.smart_money_flows.retail_m },
                          ]
                            .filter((x) => x.val !== undefined)
                            .map((flow) => (
                              <div key={flow.label} className="rounded-xl bg-slate-950/60 px-2 py-2 border border-white/10">
                                <span className="text-[9px] font-bold text-slate-400 block">{flow.label}</span>
                                <span dir="ltr" className={`font-black font-mono-num ${(flow.val || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {fmtSignedNum(flow.val, 'M')}
                                </span>
                              </div>
                            ))}
                        </div>
                        {activeBriefing.smart_money_flows.summary && (
                          <p className="text-xs font-bold text-slate-300 leading-relaxed">
                            {activeBriefing.smart_money_flows.summary}
                          </p>
                        )}
                      </div>
                    )}

                    {!activeBriefing.commodities_and_macro && !activeBriefing.gold_outlook && !activeBriefing.smart_money_flows && (
                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-xs font-bold text-slate-400">
                        {t('No commodities or gold data in this brief.', 'لا توجد بيانات سلع أو ذهب في هذا البريف.')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {activeBriefing.audit_note && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/70 p-3.5 flex items-start gap-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
              <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-slate-800 dark:text-slate-100">{t('Audit Note:', 'ملاحظة المراجعة:')} </span>
                {activeBriefing.audit_note}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RsiRvolBadges({ rsi, rvol }: { rsi?: number; rvol?: number }) {
  if (rsi === undefined && rvol === undefined) return null;

  const rsiTone =
    rsi !== undefined && rsi >= 70
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
      : rsi !== undefined && rsi <= 35
        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
        : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30';

  const rvolTone =
    rvol !== undefined && rvol >= 1.5
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : rvol !== undefined && rvol < 0.7
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';

  return (
    <>
      {rsi !== undefined && Number.isFinite(rsi) && (
        <span dir="ltr" className={`text-[10px] font-black font-mono-num px-1.5 py-0.5 rounded-md border ${rsiTone}`}>
          RSI {fmtNum(rsi)}
        </span>
      )}
      {rvol !== undefined && Number.isFinite(rvol) && (
        <span dir="ltr" className={`text-[10px] font-black font-mono-num px-1.5 py-0.5 rounded-md border ${rvolTone}`}>
          RVOL {fmtNum(rvol)}×
        </span>
      )}
    </>
  );
}

function QuickMetricsRow({
  card,
  maxShares,
  t,
  isEn,
}: {
  card: BriefingStockCard;
  maxShares: number | null;
  t: (en: string, ar: string) => string;
  isEn: boolean;
}) {
  const t1Text = card.target1 && card.target1 > 0 ? fmtNum(card.target1) : null;
  const t2Text = card.target2 && card.target2 > 0 ? fmtNum(card.target2) : null;
  const targetsDisplay = t1Text && t2Text ? `${t1Text} / ${t2Text}` : t1Text || t2Text || '—';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
      <div className="rounded-xl bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/60 px-2 py-1.5">
        <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 block">
          {t('Entry / Buy', 'الدخول/الشراء')}
        </span>
        <span className="text-xs font-black font-mono-num text-blue-900 dark:text-blue-100" dir="ltr">
          {card.entry_zone || '—'}
        </span>
      </div>

      <div className="rounded-xl bg-rose-50/80 dark:bg-rose-950/35 border border-rose-200/80 dark:border-rose-800/60 px-2 py-1.5">
        <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">
          {t('Stop', 'الوقف')}
        </span>
        <span className="text-xs font-black font-mono-num text-rose-700 dark:text-rose-300" dir="ltr">
          {fmtNum(card.stop)}
        </span>
      </div>

      <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200/80 dark:border-emerald-800/60 px-2 py-1.5">
        <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
          {t('Target T1 / T2', 'الهدف T1 / T2')}
        </span>
        <span className="text-xs font-black font-mono-num text-emerald-700 dark:text-emerald-300" dir="ltr">
          {targetsDisplay}
        </span>
      </div>

      <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/60 px-2 py-1.5">
        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 block">
          {t('Max Qty', 'أقصى كمية')}
        </span>
        {maxShares !== null ? (
          <span className="text-xs font-black text-amber-800 dark:text-amber-200">
            <span dir="ltr" className="font-mono-num">{(maxShares ?? 0).toLocaleString('en-US')}</span>{' '}
            <span>{fmtSharesWord(maxShares, isEn)}</span>
          </span>
        ) : (
          <span className="text-xs font-black font-mono-num text-amber-800 dark:text-amber-200">—</span>
        )}
      </div>
    </div>
  );
}

function PriceLadderBar({
  card,
  t,
}: {
  card: BriefingStockCard;
  t: (en: string, ar: string) => string;
}) {
  const entryBounds = parseEntryBounds(card.entry_zone);
  const stop = card.stop && card.stop > 0 ? card.stop : undefined;
  const shakeout = card.shakeout_level && card.shakeout_level > 0 ? card.shakeout_level : undefined;
  const current = card.current_price && card.current_price > 0 ? card.current_price : undefined;
  const t1 = card.target1 && card.target1 > 0 ? card.target1 : undefined;
  const t2 = card.target2 && card.target2 > 0 ? card.target2 : undefined;

  const vals = [stop, shakeout, current, entryBounds?.min, entryBounds?.max, t1, t2].filter(
    (v): v is number => v !== undefined && Number.isFinite(v) && v > 0
  );
  if (vals.length < 2) return null;

  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = maxVal - minVal || minVal * 0.05 || 1;
  const lo = minVal - span * 0.06;
  const hi = maxVal + span * 0.06;
  const posPct = (v: number) => Math.max(3, Math.min(97, ((v - lo) / (hi - lo)) * 100));

  const entryRef = entryBounds ? (entryBounds.min + entryBounds.max) / 2 : current;
  const rr =
    entryRef && stop && t1 && entryRef > stop && t1 > entryRef
      ? ((t1 - entryRef) / (entryRef - stop)).toFixed(2)
      : null;

  return (
    <div dir="ltr" className="rounded-2xl bg-slate-900/95 dark:bg-slate-950/90 border border-slate-800 px-3 py-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-[10px] font-black text-slate-400">
        <span>{t('Price Ladder', 'سلم المستويات')}</span>
        <div className="flex items-center gap-2">
          {rr && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono-num">
              R:R 1:{rr}
            </span>
          )}
          {current && (
            <span className="text-white font-mono-num">
              {t('Now', 'الآن')} {fmtNum(current)}
            </span>
          )}
        </div>
      </div>

      {/* Floating Current Price Callout Above Marker */}
      {current && (
        <div className="relative h-4">
          <span
            className="absolute -translate-x-1/2 px-1.5 py-0.2 rounded bg-white text-slate-900 text-[9px] font-black font-mono-num whitespace-nowrap shadow-xs"
            style={{ left: `${Math.max(12, Math.min(88, posPct(current)))}%` }}
          >
            {t('Now', 'الآن')} {fmtNum(current)}
          </span>
        </div>
      )}

      {/* Horizontal Ladder Track */}
      <div className="relative h-5 flex items-center">
        <div className="w-full h-1.5 rounded-full bg-gradient-to-r from-rose-500/80 via-sky-500/70 to-emerald-500/85" />

        {/* Entry Zone Band */}
        {entryBounds && (
          <div
            className="absolute h-2.5 rounded-full bg-blue-400/50 border border-blue-300"
            style={{
              left: `${posPct(entryBounds.min)}%`,
              width: `${Math.max(2, posPct(entryBounds.max) - posPct(entryBounds.min))}%`,
            }}
            title={`Entry: ${card.entry_zone}`}
          />
        )}

        {stop && (
          <div
            className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-slate-900"
            style={{ left: `${posPct(stop)}%` }}
            title={`Stop: ${stop}`}
          />
        )}

        {shakeout && (
          <div
            className="absolute -translate-x-1/2 w-1.5 h-3.5 rounded-sm bg-amber-400"
            style={{ left: `${posPct(shakeout)}%` }}
            title={`Shakeout: ${shakeout}`}
          />
        )}

        {t1 && (
          <div
            className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-slate-900"
            style={{ left: `${posPct(t1)}%` }}
            title={`T1: ${t1}`}
          />
        )}

        {t2 && (
          <div
            className="absolute -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-slate-900"
            style={{ left: `${posPct(t2)}%` }}
            title={`T2: ${t2}`}
          />
        )}

        {current && (
          <div
            className="absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white ring-2 ring-sky-400 shadow"
            style={{ left: `${posPct(current)}%` }}
            title={`Current: ${current}`}
          />
        )}
      </div>

      {/* Labeled Levels Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10px] sm:text-[11px] font-black font-mono-num pt-0.5">
        {stop && <span className="text-rose-400">● {t('Stop', 'وقف')} {fmtNum(stop)}</span>}
        {shakeout && <span className="text-amber-300">▮ {t('Shakeout', 'سحب')} {fmtNum(shakeout)}</span>}
        {card.entry_zone && <span className="text-sky-300">▬ {t('Entry', 'دخول')} {card.entry_zone}</span>}
        {current && <span className="text-white">● {t('Now', 'الآن')} {fmtNum(current)}</span>}
        {t1 && <span className="text-emerald-300">● T1: {fmtNum(t1)}</span>}
        {t2 && <span className="text-emerald-400">● T2: {fmtNum(t2)}</span>}
      </div>
    </div>
  );
}

function OnDemandChart({ symbol, isEn }: { symbol: string; isEn: boolean }) {
  return (
    <div className="h-[320px] w-full rounded-2xl overflow-hidden border border-slate-700/60 bg-slate-950">
      <Suspense
        fallback={
          <div className="h-full flex items-center justify-center text-xs font-bold text-slate-400">
            Loading chart...
          </div>
        }
      >
        <LazyTradingViewChart
          symbol={`EGX:${symbol.toUpperCase()}`}
          interval="D"
          theme="dark"
          locale={isEn ? 'en' : 'ar_AE'}
          autosize
          hide_side_toolbar={true}
          allow_symbol_change={false}
          studies={['MAExp@tv-basicstudies', 'RSI@tv-basicstudies']}
          timezone="Africa/Cairo"
        />
      </Suspense>
    </div>
  );
}

function GoldOutlookBody({
  outlook,
  t,
}: {
  outlook: NonNullable<DailyBriefing['gold_outlook']>;
  t: (en: string, ar: string) => string;
}) {
  return (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-2 font-black">
        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
          {t('Trend:', 'الاتجاه:')} {outlook.trend}
        </span>
      {outlook.last_price !== undefined && (
        <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
          {t('Last available price:', 'آخر سعر متاح:')}{' '}
          <span dir="ltr" className="font-mono-num">{fmtNum(outlook.last_price)}</span>
        </span>
      )}
        {outlook.support !== undefined && (
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
            <span>{t('Support:', 'دعم:')}</span>{' '}
            <span dir="ltr" className="font-mono-num">{fmtNum(outlook.support)}</span>
          </span>
        )}
        {outlook.resistance !== undefined && (
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
            <span>{t('Resistance:', 'مقاومة:')}</span>{' '}
            <span dir="ltr" className="font-mono-num">{fmtNum(outlook.resistance)}</span>
          </span>
        )}
      </div>
      {outlook.bottom_status && (
        <p className="font-black text-slate-700 dark:text-slate-200">
          {t('Bottom check:', 'هل عمل قاع؟')} {outlook.bottom_status}
        </p>
      )}
      {outlook.buy_zone && (
        <p className="font-bold text-slate-600 dark:text-slate-300">
          {t('Potential buy zone:', 'منطقة الشراء المحتملة:')} {outlook.buy_zone}
        </p>
      )}
      <p className="font-bold text-slate-600 dark:text-slate-300 leading-relaxed">{outlook.action_note}</p>
    </div>
  );
}

function NewsAndRumorsPanel({
  items,
  t,
  comfortableReading = false,
}: {
  items: NonNullable<DailyBriefing['rumor_radar']>;
  t: (en: string, ar: string) => string;
  comfortableReading?: boolean;
}) {
  const officialItems = items.filter((item) => item.tag === 'official_disclosure');
  const rumorItems = items.filter((item) => item.tag !== 'official_disclosure');

  const renderCard = (item: DailyBriefing['rumor_radar'] extends (infer U)[] | undefined ? U : never, idx: number, isOfficial: boolean) => {
    const impactText = (item.impact || item.implication || item.comment || '').trim();
    const bodyText = comfortableReading
      ? 'text-[14px] sm:text-[15px] font-medium leading-[1.7]'
      : 'text-xs font-bold leading-relaxed';

    return (
      <div
        key={idx}
        className={`rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition ${
          isOfficial
            ? 'border-sky-500/25 border-s-4 border-s-emerald-500 bg-sky-50/45 dark:bg-slate-800/60'
            : 'border-amber-500/45 border-s-4 border-s-orange-500 bg-white/90 dark:bg-slate-900/80'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`text-[11px] font-black px-2.5 py-0.5 rounded-lg border ${
                isOfficial
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/40'
              }`}
            >
              {isOfficial
                ? t('[Official Disclosure]', '[إفصاح رسمي]')
                : `⚠️ ${item.status || t('Unverified / Denied Rumor', 'شائعة غير مؤكدة / منفية')}`}
            </span>
            {item.ticker && (
              <span className="text-xs font-black font-mono-num px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-700 dark:text-blue-300" dir="ltr">
                {item.ticker}
              </span>
            )}
          </div>
          {item.source_url && (
            <a
              href={item.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-black text-blue-600 dark:text-blue-400 hover:underline"
            >
              <span>{item.source_name || t('Source', 'المصدر')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <h4 className={`${comfortableReading ? 'text-[15px] leading-[1.6]' : 'text-xs leading-snug'} font-black text-slate-900 dark:text-white`}>
          {item.title}
        </h4>

        {impactText ? (
          <>
            {item.summary && (
              <p className={`${bodyText} text-slate-600 dark:text-slate-300`}>{item.summary}</p>
            )}
            <div
              className={`rounded-xl px-3 py-2 border flex items-start gap-2 ${
                isOfficial
                  ? 'bg-sky-500/10 border-sky-500/20 text-slate-800 dark:text-slate-100'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-950 dark:text-amber-100'
              }`}
            >
              <Lightbulb className={`w-4 h-4 shrink-0 mt-1 ${isOfficial ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'}`} />
              <div className={bodyText}>
                <span className="font-black">{t('Implication & Impact:', 'الدلالة والأثر:')} </span>
                <span>{impactText}</span>
              </div>
            </div>
          </>
        ) : (
          <div
            className={`rounded-xl px-3 py-2 border flex items-start gap-2 ${
              isOfficial
                ? 'bg-sky-500/10 border-sky-500/20 text-slate-800 dark:text-slate-100'
                : 'bg-amber-500/10 border-amber-500/25 text-amber-950 dark:text-amber-100'
            }`}
          >
            <Lightbulb className={`w-4 h-4 shrink-0 mt-1 ${isOfficial ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'}`} />
            <div className={bodyText}>
              <span className="font-black">{t('Implication & Impact:', 'الدلالة والأثر:')} </span>
              <span>{item.summary}</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Official Disclosures & Corporate News */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-sky-500/25 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{t('Official News & Disclosures', 'الأخبار الرسمية والإفصاحات')}</span>
          </h3>
          <span
            dir="ltr"
            className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-black font-mono-num"
          >
            {officialItems.length}
          </span>
        </div>

        {officialItems.length > 0 ? (
          <div className="space-y-3">
            {officialItems.map((item, idx) => renderCard(item, idx, true))}
          </div>
        ) : (
          <p className="text-sm font-medium text-slate-400 py-4 text-center">
            {t('No official disclosures in this issue.', 'لا توجد إفصاحات رسمية في هذا العدد.')}
          </p>
        )}
      </div>

      {/* Section 2: Completely Separated Rumors & Leaks Radar */}
      {rumorItems.length > 0 && (
        <div className="rounded-3xl border-2 border-amber-400/70 dark:border-amber-500/45 bg-amber-50/75 dark:bg-amber-950/25 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-black text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0" />
              <span>{t('Rumors & Leaks Radar', 'رادار الشائعات والتسريبات')}</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-orange-500/15 text-orange-800 dark:text-orange-300 border border-orange-500/30">
                {t('Unverified / Denied', 'شائعة غير مؤكدة / منفية')}
              </span>
              <span
                dir="ltr"
                className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[11px] font-black font-mono-num"
              >
                {rumorItems.length}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {rumorItems.map((item, idx) => renderCard(item, idx, false))}
          </div>
        </div>
      )}
    </div>
  );
}

function ExecutivePlanCard({
  plan,
  compact = false,
  t,
}: {
  plan: NonNullable<DailyBriefing['executive_plan']>;
  compact?: boolean;
  t: (en: string, ar: string) => string;
}) {
  const stance = (plan.market_stance || '').trim();
  const stanceTone =
    /هجومي|شراء|إيجابي|offensive|bull/i.test(stance)
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : /دفاع|حذر|تحوط|defensive|cautious/i.test(stance)
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';

  if (!stance && !plan.top_priority && (!plan.session_rules || plan.session_rules.length === 0)) {
    return null;
  }

  return (
    <div
      className={`rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20 ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      } shadow-sm space-y-2.5`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
          <Target className="w-4 h-4 text-amber-500 shrink-0" />
          <span>{t('Executive Session Plan', 'الخلاصة التنفيذية وخطة الجلسة')}</span>
        </span>
        {stance && (
          <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-xl border ${stanceTone}`}>
            {stance}
          </span>
        )}
      </div>

      {plan.top_priority && (
        <p className={`${compact ? 'text-xs' : 'text-sm'} font-black text-slate-900 dark:text-white leading-relaxed`}>
          {plan.top_priority}
        </p>
      )}

      {!compact && plan.session_rules && plan.session_rules.length > 0 && (
        <ul className="space-y-1.5 pt-1 border-t border-amber-500/15">
          {plan.session_rules.slice(0, 4).map((rule, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function readMacroText(field?: string | { title?: string; summary?: string; note?: string }): string {
  if (!field) return '';
  if (typeof field === 'string') return field;
  return [field.title, field.summary, field.note].filter(Boolean).join(' — ');
}

function MacroLogisticsCards({
  data,
  t,
}: {
  data: NonNullable<DailyBriefing['macro_and_logistics']>;
  t: (en: string, ar: string) => string;
}) {
  const cards = [
    {
      key: 'fed',
      title: t('Fed & Global Liquidity', 'الفيدرالي والسيولة العالمية'),
      icon: <Globe className="w-4 h-4 text-sky-500 shrink-0" />,
      tone: 'border-sky-500/25 bg-sky-50/50 dark:bg-sky-950/20',
      text: readMacroText(data.fed_and_global),
    },
    {
      key: 'egypt',
      title: t('Egypt Public Finance', 'المالية العامة ومصر'),
      icon: <Landmark className="w-4 h-4 text-emerald-500 shrink-0" />,
      tone: 'border-emerald-500/25 bg-emerald-50/50 dark:bg-emerald-950/20',
      text: readMacroText(data.egypt_public_finance),
    },
    {
      key: 'shipping',
      title: t('Shipping & Logistics', 'الشحن واللوجستيات والملاحة'),
      icon: <Ship className="w-4 h-4 text-indigo-500 shrink-0" />,
      tone: 'border-indigo-500/25 bg-indigo-50/50 dark:bg-indigo-950/20',
      text: readMacroText(data.shipping_and_logistics),
    },
  ].filter((c) => c.text.trim().length > 0);

  if (cards.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {cards.map((c) => (
        <div key={c.key} className={`rounded-3xl border p-4 shadow-xs space-y-2 ${c.tone}`}>
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white">
            {c.icon}
            <span>{c.title}</span>
          </div>
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 leading-relaxed">{c.text}</p>
        </div>
      ))}
    </div>
  );
}

function CommoditiesMacroGrid({
  data,
  t,
}: {
  data: NonNullable<DailyBriefing['commodities_and_macro']>;
  t: (en: string, ar: string) => string;
}) {
  const items = [
    { label: t('Aluminum (LME)', 'الألومنيوم (LME)'), q: data.lme_aluminum },
    { label: t('Urea', 'اليوريا'), q: data.urea },
    { label: t('Brent Crude', 'خام برنت'), q: data.brent },
    data.usd_egp
      ? {
          label: t('USD / EGP', 'الدولار / الجنيه'),
          q: {
            price: data.usd_egp.rate,
            change_pct: data.usd_egp.change_pct,
            impact: data.usd_egp.note,
          },
        }
      : null,
  ].filter((x): x is { label: string; q: NonNullable<typeof x>['q'] } => Boolean(x && x.q));

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {items.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 p-3 space-y-1"
          >
            <span className="text-[10px] font-bold text-slate-500 block">{item.label}</span>
            <div className="flex items-baseline justify-between gap-1">
              <span className="text-sm font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                {item.q!.price}
              </span>
              {item.q!.change_pct !== undefined && (
                <span
                  dir="ltr"
                  className={`text-[10px] font-black font-mono-num ${
                    item.q!.change_pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {fmtSignedNum(item.q!.change_pct, '%')}
                </span>
              )}
            </div>
            {item.q!.impact && (
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-snug">{item.q!.impact}</p>
            )}
          </div>
        ))}
      </div>
      {data.geopolitics && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3 text-xs font-bold text-amber-900 dark:text-amber-200 leading-relaxed">
          🌐 <b>{t('Geopolitics:', 'الجيوسياسة:')}</b> {data.geopolitics}
        </div>
      )}
    </div>
  );
}
