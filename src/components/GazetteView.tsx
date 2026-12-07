import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Newspaper,
  Sun,
  Moon,
  Globe,
  ShieldAlert,
  CheckCircle2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Calendar,
  ArrowLeft,
  Coins,
  FileCheck2,
  Radio,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useTrades } from '../context/TradeContext';
import { useLang } from '../context/LanguageContext';
import type { DailyBriefing, BriefingType, StockAction, BriefingStockCard } from '../types/briefing';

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

function fmtSignedNum(v?: number, suffix = '') {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  return `${v > 0 ? '+' : ''}${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}${suffix}`;
}

function computeSuggestedMaxShares(card: BriefingStockCard, activeCapital: number, riskPct: number): number | null {
  if (card.max_shares_1pct_25pct && card.max_shares_1pct_25pct > 0) {
    return card.max_shares_1pct_25pct;
  }
  if (!activeCapital || activeCapital <= 0 || !card.stop || card.stop <= 0) return null;
  const nums = (card.entry_zone || '').match(/\d+(\.\d+)?/g)?.map(Number).filter(n => n > 0) || [];
  const entry = nums.length > 0 ? nums[0] : 0;
  if (entry <= card.stop) return null;
  const riskBudget = activeCapital * (riskPct / 100);
  const byRisk = Math.floor(riskBudget / (entry - card.stop));
  const byCap25 = Math.floor((activeCapital * 0.25) / entry);
  return Math.max(0, Math.min(byRisk, byCap25));
}

export default function GazetteView() {
  const { activeCapital, defaultRisk } = useTrades();
  const { dir, t, isEn } = useLang();
  const [subTab, setSubTab] = useState<BriefingType>(() => {
    const h = new Date().getHours();
    return h >= 5 && h < 16 ? 'morning_brief' : 'evening_gazette';
  });
  const [briefings, setBriefings] = useState<DailyBriefing[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    macro: true,
    domino: true,
    radar: true,
    gold: true,
  });

  useEffect(() => {
    const q = query(collection(db, 'daily_briefings'), orderBy('date', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() } as DailyBriefing));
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
    () => filteredByType.find((b) => b.date === selectedDate) || filteredByType[0] || null,
    [filteredByType, selectedDate]
  );

  const toggleCard = (key: string) =>
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));

  const toggleSection = (key: string) =>
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4 overflow-x-hidden pb-6" dir={dir}>
      {/* Top Dual-Mode Switcher (Mobile-First for iPhone 16 Pro) */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-3xl p-2 border border-slate-200/80 dark:border-slate-800 shadow-sm">
        <div className="grid grid-cols-2 gap-1.5">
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
            <span className="truncate">{t('Evening Gazette (9:00 PM)', 'جريدة الإغلاق (9:00 م)')}</span>
          </button>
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
            <span className="truncate">{t('Morning Brief (9:20 AM)', 'بريف العمليات (9:20 ص)')}</span>
          </button>
        </div>

        {/* Date Archive Strip */}
        {availableDates.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-2.5 pb-1 px-1 [&::-webkit-scrollbar]:hidden">
            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0 mx-1" />
            {availableDates.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDate(d)}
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
              ? t('No Evening Gazette published yet', 'لا يوجد تقرير منشور بعد لجريدة الإغلاق (9:00 م)')
              : t('No Morning Brief published yet', 'لا يوجد تقرير منشور بعد لبريف العمليات (9:20 ص)')}
          </h3>
          <p className="text-xs font-bold text-slate-500 dark:text-slate-400 leading-relaxed max-w-md mx-auto">
            {t('Once your AI agent posts the daily report to ', 'عند إرسال وكيل الذكاء الاصطناعي التقرير اليومي إلى ')}
            <code dir="ltr" className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400">/api/agent/briefing</code>
            {t(', it will appear here in real time.', ' سيظهر هنا لحظياً.')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. MARKET SUMMARY CARD (Both Tabs) */}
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

              {/* EGX30, EGX70 & Turnover */}
              {(activeBriefing.market_summary.egx30 || activeBriefing.market_summary.egx70 || activeBriefing.market_summary.turnover_egp_m) && (
                <div className="grid grid-cols-3 gap-2">
                  {activeBriefing.market_summary.egx30 && (
                    <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-2.5 text-center">
                      <span className="text-[10px] font-bold text-slate-400 block">EGX30</span>
                      <span className="text-sm sm:text-base font-black font-mono-num block mt-0.5" dir="ltr">
                        {activeBriefing.market_summary.egx30.value.toLocaleString()}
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
                        {activeBriefing.market_summary.egx70.value.toLocaleString()}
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

              {/* Smart Money Flows (Institutions vs Retail) */}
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

          {/* TAB 1 SPECIFIC: EVENING GAZETTE */}
          {subTab === 'evening_gazette' && (
            <>
              {/* Signal Strip for Portfolio & Watchlist */}
              {activeBriefing.stock_cards && activeBriefing.stock_cards.length > 0 && (
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3 shadow-sm">
                  <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Radio className="w-4 h-4 text-emerald-500" />
                    {t('Signal Strip (Portfolio & Watchlist)', 'لوحة إشارات الأسهم (المحفظة والمراقبة)')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeBriefing.stock_cards.map((card) => {
                      const meta = ACTION_META[card.action] || ACTION_META.watch;
                      const isOpen = !!expandedCards[`sig_${card.symbol}`];
                      return (
                        <div
                          key={card.symbol}
                          onClick={() => toggleCard(`sig_${card.symbol}`)}
                          className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3 cursor-pointer transition ${meta.border}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                                {card.symbol}
                              </span>
                              {card.regime && (
                                <span className="text-[10px] font-bold text-slate-500 truncate">{card.regime}</span>
                              )}
                            </div>
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-lg border shrink-0 ${meta.cls}`}>
                              {t(meta.en, meta.ar)}
                            </span>
                          </div>
                          <p className={`text-xs font-bold text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed ${isOpen ? '' : 'line-clamp-2'}`}>
                            {card.thesis}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Commodities & Macro (Reading Between the Lines) */}
              {activeBriefing.commodities_and_macro && (
                <CollapsibleSection
                  title={t('Reading Between the Lines (Commodities & Macro)', 'قراءة ما بين السطور (السلع والماكرو)')}
                  icon={<Globe className="w-4 h-4 text-sky-500" />}
                  isOpen={!!expandedSections.macro}
                  onToggle={() => toggleSection('macro')}
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      { label: t('Aluminum (LME)', 'الألومنيوم (LME)'), q: activeBriefing.commodities_and_macro.lme_aluminum },
                      { label: t('Urea', 'اليوريا'), q: activeBriefing.commodities_and_macro.urea },
                      { label: t('Brent Crude', 'خام برنت'), q: activeBriefing.commodities_and_macro.brent },
                      { label: t('Gold (XAUUSD)', 'الذهب (XAUUSD)'), q: activeBriefing.commodities_and_macro.gold_xauusd },
                      { label: t('Gold 24K (EGP)', 'ذهب عيار 24 (ج.م)'), q: activeBriefing.commodities_and_macro.gold_egp_24k },
                      activeBriefing.commodities_and_macro.usd_egp
                        ? {
                            label: t('USD / EGP', 'الدولار / الجنيه'),
                            q: {
                              price: activeBriefing.commodities_and_macro.usd_egp.rate,
                              impact: activeBriefing.commodities_and_macro.usd_egp.note,
                            },
                          }
                        : null,
                    ]
                      .filter((x): x is { label: string; q: NonNullable<typeof x>['q'] } => Boolean(x && x.q))
                      .map((item) => (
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
                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 leading-snug">
                              {item.q!.impact}
                            </p>
                          )}
                        </div>
                      ))}
                  </div>
                  {activeBriefing.commodities_and_macro.geopolitics && (
                    <div className="mt-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 p-3 text-xs font-bold text-amber-900 dark:text-amber-200 leading-relaxed">
                      🌐 <b>{t('Geopolitics:', 'الجيوسياسة:')}</b> {activeBriefing.commodities_and_macro.geopolitics}
                    </div>
                  )}
                </CollapsibleSection>
              )}

              {/* Domino Causal Insights */}
              {activeBriefing.domino_insights && activeBriefing.domino_insights.length > 0 && (
                <CollapsibleSection
                  title={t('Cause & Effect Chains (Domino Effect)', 'سلاسل السبب والنتيجة (Domino Effect)')}
                  icon={<Sparkles className="w-4 h-4 text-purple-500" />}
                  isOpen={!!expandedSections.domino}
                  onToggle={() => toggleSection('domino')}
                >
                  <div className="space-y-2.5">
                    {activeBriefing.domino_insights.map((d, idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-2 text-xs"
                      >
                        <div className="font-black text-slate-900 dark:text-white leading-relaxed">
                          📰 {d.news}
                        </div>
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
                </CollapsibleSection>
              )}
            </>
          )}

          {/* TAB 2 SPECIFIC: MORNING BRIEF EXECUTIVE CARDS */}
          {subTab === 'morning_brief' && activeBriefing.stock_cards && activeBriefing.stock_cards.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-black text-slate-700 dark:text-slate-200 px-1 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-500" />
                {t('Executive Action Cards', 'بطاقات القرارات التنفيذية')} ({activeBriefing.stock_cards.length})
              </h3>
              {activeBriefing.stock_cards.map((card) => {
                const meta = ACTION_META[card.action] || ACTION_META.watch;
                const isOpen = expandedCards[`mb_${card.symbol}`] ?? true;
                const maxShares = computeSuggestedMaxShares(card, activeCapital, defaultRisk);
                return (
                  <div
                    key={card.symbol}
                    className={`rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden ${meta.border}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCard(`mb_${card.symbol}`)}
                      className={`w-full p-4 flex items-center justify-between gap-2 ${isEn ? 'text-left' : 'text-right'}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                        <span className="text-lg font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                          {card.symbol}
                        </span>
                        {card.name_ar && (
                          <span className="text-xs font-bold text-slate-500 truncate">{card.name_ar}</span>
                        )}
                        <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-xl border ${meta.cls}`}>
                          {t(meta.en, meta.ar)}
                        </span>
                      </div>
                      {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                        {/* Technical Chips */}
                        <div className="flex flex-wrap gap-1.5 text-[10px] font-black">
                          {card.regime && (
                            <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              Regime: {card.regime}
                            </span>
                          )}
                          {card.rsi !== undefined && (
                            <span className="px-2 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-mono-num" dir="ltr">
                              RSI: {card.rsi}
                            </span>
                          )}
                          {card.rs_vs_egx30 && (
                            <span className="px-2 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300">
                              RS vs EGX30: {card.rs_vs_egx30}
                            </span>
                          )}
                        </div>

                        {/* Entry / Stop / T1 / T2 Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/50 p-2">
                            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 block">{t('Entry', 'الدخول')}</span>
                            <span className="text-xs font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                              {card.entry_zone || '—'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 p-2">
                            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 block">{t('Stop', 'الوقف')}</span>
                            <span className="text-xs font-black font-mono-num text-rose-700 dark:text-rose-300" dir="ltr">
                              {card.stop ?? '—'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 p-2">
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">{t('Target T1', 'هدف T1')}</span>
                            <span className="text-xs font-black font-mono-num text-emerald-700 dark:text-emerald-300" dir="ltr">
                              {card.target1 ?? '—'}
                            </span>
                          </div>
                          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 p-2">
                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">{t('Target T2', 'هدف T2')}</span>
                            <span className="text-xs font-black font-mono-num text-emerald-700 dark:text-emerald-300" dir="ltr">
                              {card.target2 ?? '—'}
                            </span>
                          </div>
                        </div>

                        {/* Max Suggested Shares (1% risk / 25% cap) */}
                        {maxShares !== null && (
                          <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 flex items-center justify-between text-xs font-black">
                            <span className="text-amber-800 dark:text-amber-200">{t('Max Suggested Qty (1% Risk / 25% Cap):', 'أقصى كمية مقترحة (1% مخاطرة / 25% سقف):')}</span>
                            <span className="font-mono-num text-amber-700 dark:text-amber-300" dir="ltr">
                              {maxShares.toLocaleString()} {t('shares', 'سهم')}
                            </span>
                          </div>
                        )}

                        <p className="text-xs font-bold text-slate-700 dark:text-slate-300 leading-relaxed">
                          {card.thesis}
                        </p>

                        {card.catalysts && card.catalysts.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {card.catalysts.map((c, i) => (
                              <span key={i} className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                • {c}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* RUMOR RADAR & OFFICIAL DISCLOSURES (Both Tabs) */}
          {activeBriefing.rumor_radar && activeBriefing.rumor_radar.length > 0 && (
            <CollapsibleSection
              title={t('Disclosures & Rumor Radar', 'رادار الإفصاحات والشائعات')}
              icon={<FileCheck2 className="w-4 h-4 text-emerald-500" />}
              isOpen={!!expandedSections.radar}
              onToggle={() => toggleSection('radar')}
            >
              <div className="space-y-2.5">
                {activeBriefing.rumor_radar.map((item, idx) => {
                  const isOfficial = item.tag === 'official_disclosure';
                  return (
                    <div
                      key={idx}
                      className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-lg border ${
                              isOfficial
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {isOfficial ? t('[Official Disclosure]', '[إفصاح رسمي]') : t('[Market Rumor]', '[شائعة سوق]')}
                          </span>
                          {item.ticker && (
                            <span className="text-xs font-black font-mono-num text-blue-600 dark:text-blue-400" dir="ltr">
                              {item.ticker}
                            </span>
                          )}
                        </div>
                        {item.source_url && (
                          <a
                            href={item.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-black text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <span>{item.source_name || t('Source', 'المصدر')}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                      <h4 className="text-xs font-black text-slate-900 dark:text-white">{item.title}</h4>
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-relaxed">{item.summary}</p>
                    </div>
                  );
                })}
              </div>
            </CollapsibleSection>
          )}

          {/* GOLD OUTLOOK & AUDIT NOTE */}
          {activeBriefing.gold_outlook && (
            <CollapsibleSection
              title={t('Gold Outlook', 'رؤية الذهب (Gold Outlook)')}
              icon={<Coins className="w-4 h-4 text-amber-500" />}
              isOpen={!!expandedSections.gold}
              onToggle={() => toggleSection('gold')}
            >
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 font-black">
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    {t('Trend:', 'الاتجاه:')} {activeBriefing.gold_outlook.trend}
                  </span>
                  {activeBriefing.gold_outlook.support !== undefined && (
                    <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono-num" dir="ltr">
                      {t('Support:', 'دعم:')} {activeBriefing.gold_outlook.support}
                    </span>
                  )}
                  {activeBriefing.gold_outlook.resistance !== undefined && (
                    <span className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono-num" dir="ltr">
                      {t('Resistance:', 'مقاومة:')} {activeBriefing.gold_outlook.resistance}
                    </span>
                  )}
                </div>
                <p className="font-bold text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeBriefing.gold_outlook.action_note}
                </p>
              </div>
            </CollapsibleSection>
          )}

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

function CollapsibleSection({
  title,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-right hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
      >
        <span className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-2">
          {icon}
          {title}
        </span>
        {isOpen ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
      </button>
      {isOpen && <div className="px-4 pb-4 pt-1">{children}</div>}
    </div>
  );
}
