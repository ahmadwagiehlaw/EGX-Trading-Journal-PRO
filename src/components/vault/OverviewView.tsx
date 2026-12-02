import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, Bar, Cell, CartesianGrid, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine, ComposedChart } from 'recharts';
import { Activity, Flame, ShieldAlert, TrendingDown, TrendingUp, Trophy, Calendar, Crown, Banknote, Users, Layers, ChevronUp, RefreshCw, Landmark, Sparkles, Target, Wallet, RotateCcw } from 'lucide-react';
import { Card, ChartTip, CountUp, Empty, Segmented, cx, tone, GoldBarIcon } from './ui';
import { useVault } from './VaultContext';
import type { Point, Stats, Period, PeriodRet, BenchmarksState } from './calc';
import {
  PERIODS,
  windowSeries,
  monthlyReturns,
  comparePortfolios,
  computeCashAmmo,
  computeWithdrawnProfits,
  loadCachedBenchmarks,
  fetchEgxBenchmarks,
  buildBenchmarkSeries,
  fmt,
  fmtCompact,
  fmtPct,
  fmtSigned,
  fmtDate,
  shortDate,
  monthLabel,
  MONTHS_EN,
} from './calc';

type Mode = 'capital' | 'growth' | 'benchmark' | 'monthly' | 'dd';

const splitOffset = (vals: number[]) => {
  const max = Math.max(...vals, 0);
  const min = Math.min(...vals, 0);
  if (max <= 0) return 0;
  if (min >= 0) return 1;
  return max / (max - min);
};

function Ring({ value, color, size = 54, children }: { value: number; color: string; size?: number; children?: React.ReactNode }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={6} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset 1s ease' }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-[11px] font-black text-slate-700 dark:text-slate-200">{children}</div>
    </div>
  );
}

export function Hero({ pts, stats, scopeLabel, lensLabel, scopeIds, factor }: { pts: Point[]; stats: Stats; scopeLabel: string; lensLabel: string; scopeIds: string[]; factor: number }) {
  const { cashflows, snapshots, settings } = useVault();
  const [peakOpen, setPeakOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const heroPorts = useMemo(() => settings.portfolios.filter(p => p.active), [settings.portfolios]);
  const heroCash = useMemo(
    () => computeCashAmmo(snapshots, cashflows, heroPorts, scopeIds, factor),
    [snapshots, cashflows, heroPorts, scopeIds, factor]
  );
  const last = pts[pts.length - 1];
  const spark = pts.slice(-60);
  const up = stats.profit >= 0;

  // High-Water Mark (القمة التاريخية للمحفظة أو الحصة المختارة)
  const peakPt = useMemo(() => {
    if (!pts.length) return null;
    return pts.reduce((best, cur) => (cur.nav > best.nav ? cur : best), pts[0]);
  }, [pts]);
  const toPeak = peakPt && last ? Math.max(0, peakPt.nav - last.nav) : 0;
  const peakPct = peakPt && peakPt.nav > 0 ? Math.min(100, Math.max(0, (stats.nav / peakPt.nav) * 100)) : 100;
  const diffPctFromPeak = peakPt && peakPt.nav > 0 ? ((stats.nav - peakPt.nav) / peakPt.nav) * 100 : 0;

  // تفصيل الأرباح المسحوبة ومعدل إعادة الاستثمار
  const withdrawnSummary = useMemo(() => {
    return computeWithdrawnProfits(cashflows, stats.profit);
  }, [cashflows, stats.profit]);

  return (
    <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-6 sm:p-8 text-white shadow-2xl">
      <div className="pointer-events-none absolute -top-24 -left-24 h-72 w-72 rounded-full bg-orange-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -right-10 h-72 w-72 rounded-full bg-indigo-500/20 blur-3xl" />
      {spark.length > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 opacity-65" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={spark} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="heroSpark" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={up ? '#34d399' : '#fb7185'} stopOpacity={0.45} />
                  <stop offset="100%" stopColor={up ? '#34d399' : '#fb7185'} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={['dataMin', 'dataMax']} />
              <Area type="monotone" dataKey="nav" stroke={up ? '#34d399' : '#fb7185'} strokeWidth={2.5} fill="url(#heroSpark)" isAnimationActive />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="relative">
        {(() => {
          const atPeak = Boolean(peakPt && toPeak <= 0);
          return (
            <>
              {/* Main Numbers Row: Right = Giant Market Value + Return & Cash | Left = Peak trophy & Badges */}
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                {/* Right: Scope pills on top of NAV + Giant NAV + Return % Pill */}
                <div>
                  {/* Scope / lens / date — on top of NAV in small clean pills */}
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-black pb-1.5 text-slate-400">
                    <span className="rounded-full bg-white/10 px-2.5 sm:px-3 py-0.5 text-slate-300 backdrop-blur">{scopeLabel}</span>
                    <span className="rounded-full bg-white/10 px-2.5 sm:px-3 py-0.5 text-slate-300 backdrop-blur">{lensLabel}</span>
                    {last && <span className="font-bold text-slate-400">آخر تحديث {fmtDate(last.date)}</span>}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span
                      dir="ltr"
                      className={cx(
                        'text-4xl sm:text-6xl font-black tabular-nums tracking-tight transition-all',
                        atPeak && 'bg-gradient-to-r from-white via-amber-100 to-amber-300 bg-clip-text text-transparent drop-shadow-[0_0_25px_rgba(251,191,36,0.25)]'
                      )}
                    >
                      <CountUp value={stats.nav} format={n => fmt(n)} />
                    </span>
                    <span className="text-sm font-bold text-slate-400">ج.م</span>

                    {/* When Current Market Value is at/above Peak -> Trophy Victory Emblem */}
                    {atPeak && (
                      <span
                        title="القمة التاريخية"
                        className="inline-flex items-center justify-center h-8 w-8 rounded-full bg-gradient-to-br from-amber-300 via-yellow-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-400/40 ring-2 ring-amber-300/40 animate-pulse"
                      >
                        <Trophy className="w-4 h-4" />
                      </span>
                    )}

                    {/* Return % pill directly next to Giant NAV */}
                    <span
                      className={cx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs sm:text-sm font-black shadow-sm backdrop-blur',
                        up
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/20'
                          : 'bg-rose-500/15 text-rose-300 border border-rose-500/20'
                      )}
                    >
                      {up ? <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <TrendingDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
                      <span dir="ltr">{fmtPct(stats.retPct)}</span>
                    </span>
                  </div>
                </div>

                {/* Left: Tactical Cash Ammo (Top) + Peak trophy (Bottom) */}
                <div dir="ltr" className="flex flex-col items-start gap-2">
                  {/* 1. Tactical Cash Ammo Card (Top) — Collapsed / Expandable */}
                  {(() => {
                    const cp = heroCash.cashPct;
                    const belowTarget = cp < 15;
                    const fill = Math.min(100, (cp / 15) * 100);
                    const tone =
                      heroCash.totalCash <= 0 || cp < 5
                        ? {
                            txt: 'text-rose-300',
                            ico: 'text-rose-400',
                            bg: 'bg-rose-500/15',
                            pill: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
                            bar: 'bg-gradient-to-r from-rose-500 to-amber-400',
                          }
                        : cp < 15
                        ? {
                            txt: 'text-amber-200',
                            ico: 'text-amber-300',
                            bg: 'bg-amber-500/15',
                            pill: 'bg-amber-500/20 text-amber-200 border-amber-500/30',
                            bar: 'bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400',
                          }
                        : {
                            txt: 'text-emerald-200',
                            ico: 'text-emerald-300',
                            bg: 'bg-emerald-500/15',
                            pill: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/30',
                            bar: 'bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300',
                          };

                    if (!cashOpen) {
                      return (
                        <button
                          type="button"
                          onClick={() => setCashOpen(true)}
                          title={belowTarget ? `${heroCash.postureLabel} · ينقصك ${fmtCompact(heroCash.targetCash15Amt)} ج.م للوصول إلى هدف درع السيولة 15% (اضغط للتفاصيل)` : `${heroCash.postureLabel} · درع السيولة مكتمل (اضغط للتفاصيل)`}
                          className="group relative shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] hover:bg-white/[0.12] hover:border-white/20 px-3.5 py-2 backdrop-blur-md transition-all duration-300 active:scale-95 shadow-lg w-[220px]"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className={cx('flex h-8 w-8 items-center justify-center rounded-full shrink-0 transition-transform group-hover:scale-110 shadow-md', tone.bg, tone.ico)}>
                                <Wallet className="w-4 h-4" />
                              </div>
                              <span className={cx('text-lg sm:text-xl font-black tabular-nums tracking-tight', tone.txt)}>
                                {fmt(heroCash.totalCash)}
                              </span>
                            </div>
                            <span className={cx('text-[10px] font-black rounded-full px-2 py-0.5 border', tone.pill)}>
                              {cp.toFixed(0)}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={cx('h-full rounded-full transition-all duration-700', tone.bar)}
                              style={{ width: `${fill}%` }}
                            />
                          </div>
                        </button>
                      );
                    }

                    return (
                      <div
                        onClick={() => setCashOpen(false)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setCashOpen(false); }}
                        title="اضغط لإغلاق التفاصيل"
                        className="w-full sm:w-[320px] cursor-pointer rounded-2xl border border-white/15 bg-slate-900/90 hover:bg-slate-900/95 backdrop-blur-xl p-3.5 space-y-3 shadow-2xl transition-all duration-200 animate-in fade-in zoom-in-95 text-right"
                        dir="rtl"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              <div className={cx('flex h-5 w-5 items-center justify-center rounded-full shrink-0', tone.bg, tone.ico)}>
                                <Wallet className="w-3 h-3" />
                              </div>
                              <b className={cx('tabular-nums font-black text-sm', tone.txt)}>{fmt(heroCash.totalCash)}</b>
                              <span className="text-[10px] font-bold text-slate-400">ج.م كاش ({cp.toFixed(0)}%)</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className={cx('rounded-full px-2 py-0.5 text-[10px] font-black border', tone.pill)}>
                                {heroCash.postureLabel}
                              </span>
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                            </div>
                          </div>

                          {/* Progress Bar towards 15% target */}
                          <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={cx('h-full rounded-full transition-all duration-700', tone.bar)}
                              style={{ width: `${fill}%` }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                          <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-slate-300">هدف الذخيرة (15%)</span>
                            <b className="text-xs font-black tabular-nums text-white">
                              {belowTarget ? `-${fmtCompact(heroCash.targetCash15Amt)}` : 'مكتمل 🎯'}
                            </b>
                          </div>
                          <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                            <span className="text-[10px] font-bold text-slate-300">الأسهم</span>
                            <b className="text-xs font-black tabular-nums text-emerald-300">
                              {fmtCompact(heroCash.totalInvested)} ({heroCash.totalNav > 0 ? Math.max(0, 100 - cp - heroCash.goldPct).toFixed(0) : 0}%)
                            </b>
                          </div>
                        </div>

                        {/* Breakdown by portfolios if multiple active portfolios */}
                        {heroCash.byPortfolio.length > 1 && (
                          <div className="flex items-center justify-between pt-1 text-[10px] text-slate-400 border-t border-white/5 font-semibold">
                            {heroCash.byPortfolio.map(bp => (
                              <span key={bp.portfolioId} className="flex items-center gap-1">
                                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: bp.color }} />
                                <span>{bp.portfolioName}:</span>
                                <b className="text-slate-200 tabular-nums">{fmtCompact(bp.cashAmount)}</b>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* 2. Gold Reserve Card (Long-term Metallic Gold Highlight — shown when Gold > 0) */}
                  {heroCash.totalGold > 0 && (
                    <div
                      title={`الذهب: ${fmt(heroCash.totalGold)} ج.م (${heroCash.goldPct.toFixed(1)}%)${heroCash.totalGoldGrams > 0 ? ` · ${heroCash.totalGoldGrams} جم` : ''}`}
                      className="group relative shrink-0 overflow-hidden rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-500/[0.16] via-yellow-400/[0.08] to-amber-500/[0.12] px-3.5 py-2 backdrop-blur-md shadow-lg shadow-amber-500/10 w-[220px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full shrink-0 bg-gradient-to-br from-amber-300/30 via-yellow-400/25 to-amber-500/20 border border-amber-300/30 shadow-md">
                            <GoldBarIcon className="w-5 h-4" />
                          </div>
                          <div className="leading-tight">
                            <span className="text-lg sm:text-xl font-black tabular-nums tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-100 bg-clip-text text-transparent block">
                              {fmt(heroCash.totalGold)}
                            </span>
                            {heroCash.totalGoldGrams > 0 && (
                              <span className="text-[9px] font-black text-amber-300/90 tabular-nums">
                                {heroCash.totalGoldGrams}g
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="text-[10px] font-black rounded-full px-2 py-0.5 bg-amber-400/20 text-amber-200 border border-amber-300/35">
                          {heroCash.goldPct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 transition-all duration-700"
                          style={{ width: `${Math.min(100, Math.max(6, (heroCash.goldPct / 25) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* 3. Peak Trophy Card (Bottom) — Collapsed / Expandable */}
                  {peakPt && !peakOpen && (
                    <button
                      type="button"
                      onClick={() => setPeakOpen(true)}
                      title="اضغط لتفاصيل القمة التاريخية"
                      className={cx(
                        'group relative shrink-0 overflow-hidden rounded-2xl border px-3.5 py-2 backdrop-blur-md transition-all duration-300 active:scale-95 shadow-lg w-[220px]',
                        atPeak
                          ? 'border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-amber-400/20 shadow-amber-500/15'
                          : 'border-amber-400/20 bg-white/[0.06] hover:bg-white/[0.12] hover:border-amber-400/45'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                            <svg width={32} height={32} className="absolute inset-0 -rotate-90">
                              <circle cx={16} cy={16} r={13.5} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={2.5} />
                              <circle
                                cx={16}
                                cy={16}
                                r={13.5}
                                fill="none"
                                stroke={atPeak ? '#34d399' : '#fbbf24'}
                                strokeWidth={2.5}
                                strokeLinecap="round"
                                strokeDasharray={2 * Math.PI * 13.5}
                                strokeDashoffset={2 * Math.PI * 13.5 * (1 - peakPct / 100)}
                                style={{ transition: 'stroke-dashoffset 0.8s ease' }}
                              />
                            </svg>
                            <div className={cx(
                              'flex h-6 w-6 items-center justify-center rounded-full transition-transform group-hover:scale-110',
                              atPeak
                                ? 'bg-gradient-to-br from-amber-300 via-yellow-400 to-emerald-400 text-slate-950 shadow-md shadow-amber-400/40'
                                : 'bg-gradient-to-br from-amber-400/25 to-orange-500/20 text-amber-300'
                            )}>
                              <Trophy className="w-3 h-3 drop-shadow" />
                            </div>
                          </div>
                          <span
                            className={cx(
                              'text-lg sm:text-xl font-black tabular-nums tracking-tight',
                              atPeak
                                ? 'bg-gradient-to-r from-amber-200 via-yellow-300 to-emerald-200 bg-clip-text text-transparent'
                                : 'text-white'
                            )}
                          >
                            {fmt(peakPt.nav)}
                          </span>
                        </div>
                        <span className={cx('text-[10px] font-black rounded-full px-2 py-0.5', atPeak ? 'bg-emerald-400/20 text-emerald-300' : 'bg-amber-400/15 text-amber-300')}>
                          {atPeak ? '100% 🏆' : `${peakPct.toFixed(0)}%`}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={cx(
                            'h-full rounded-full transition-all duration-700',
                            atPeak
                              ? 'bg-gradient-to-r from-amber-300 via-emerald-400 to-yellow-300'
                              : 'bg-gradient-to-r from-indigo-400 via-emerald-400 to-amber-300'
                          )}
                          style={{ width: `${peakPct}%` }}
                        />
                      </div>
                    </button>
                  )}

                  {peakPt && peakOpen && (
                    <div
                      onClick={() => setPeakOpen(false)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') setPeakOpen(false); }}
                      title="اضغط لإغلاق التفاصيل"
                      className="w-full sm:w-[320px] cursor-pointer rounded-2xl border border-amber-400/30 bg-slate-900/85 hover:bg-slate-900/95 backdrop-blur-xl p-3.5 space-y-3 shadow-2xl transition-all duration-200 animate-in fade-in zoom-in-95"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 font-black text-amber-300">
                            <Trophy className="w-3.5 h-3.5 shrink-0" />
                            <b className="text-white tabular-nums font-black text-sm">{fmt(peakPt.nav)}</b>
                          </span>
                          <div className="flex items-center gap-1">
                            <span className={cx(
                              'rounded-full px-2 py-0.5 text-[10px] font-black',
                              toPeak > 0 ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/20 text-emerald-300'
                            )}>
                              {toPeak > 0 ? `-${fmtCompact(toPeak)} (${diffPctFromPeak.toFixed(1)}%) · ${peakPct.toFixed(0)}%` : '100% 🏆'}
                            </span>
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        </div>
                        <div className="relative h-2 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-emerald-400 to-amber-300 transition-all duration-700"
                            style={{ width: `${peakPct}%` }}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                        <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                          <span className="flex items-center gap-1 text-[10px] font-bold text-slate-300">
                            <Banknote className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                            <span>أرباح مسحوبة</span>
                          </span>
                          <b className="text-xs font-black tabular-nums text-purple-300">
                            {withdrawnSummary.totalWithdrawn > 0 ? `+${fmtCompact(withdrawnSummary.totalWithdrawn)}` : '0'}
                          </b>
                        </div>
                        <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                          <span className="flex items-center gap-1 text-[10px] font-bold text-slate-300">
                            <RotateCcw className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                            <span>إعادة استثمار</span>
                          </span>
                          <b className="text-xs font-black tabular-nums text-cyan-300">
                            {withdrawnSummary.reinvestmentRatePct.toFixed(0)}%
                          </b>
                        </div>
                      </div>
                      {withdrawnSummary.totalWithdrawn > 0 && (
                        <div className="flex flex-wrap items-center justify-between text-[9px] font-bold text-slate-300 pt-1.5 px-1 border-t border-white/5">
                          <span>أرباحي: {fmtCompact(withdrawnSummary.myWithdrawn)}</span>
                          <span>الشريك: {fmtCompact(withdrawnSummary.partnerWithdrawn)}</span>
                          {withdrawnSummary.visaObligations > 0 && <span>فيزا: {fmtCompact(withdrawnSummary.visaObligations)}</span>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </>
          );
        })()}

        {/* Bottom 4 KPIs — Unobstructed over the Glowing Sparkline Chart */}
        <div className="mt-12 lg:mt-20 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-6">
          <Mini label="صافي الإيداعات" value={fmt(stats.netDeposits)} />
          <Mini label="إجمالي العوائد" value={fmtSigned(stats.profit)} color={up ? 'text-emerald-300' : 'text-rose-300'} />
          <Mini label="العائد الزمني (TWR)" value={fmtPct(stats.twrPct)} color={stats.twrPct >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
          <Mini label="العائد السنوي المركب" value={stats.annualized === null ? '—' : fmtPct(stats.annualized, 1)} color={(stats.annualized ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'} />
        </div>
      </div>
    </div>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <div className="text-[11px] font-bold text-slate-400">{label}</div>
      <div dir="ltr" className={cx('mt-0.5 text-lg sm:text-xl font-black tabular-nums text-right', color)}>{value}</div>
    </div>
  );
}

export function MainChart({ pts, accent = '#f97316', dir = 'rtl' }: { pts: Point[]; accent?: string; dir?: 'rtl' | 'ltr' }) {
  const { settings, saveSettings } = useVault();
  const [mode, setMode] = useState<Mode>('capital');
  const [period, setPeriod] = useState<Period>('3M');
  const [unit, setUnit] = useState<'egp' | 'pct'>('egp');
  const [bench, setBench] = useState<BenchmarksState>(() => loadCachedBenchmarks());
  const [syncingBench, setSyncingBench] = useState(false);
  const getInitialBankRate = (): number => {
    try {
      const savedV2 = localStorage.getItem('egx_vault_bank_rate_v2');
      if (savedV2 !== null && savedV2 !== '') {
        const parsed = Number(savedV2);
        if (!isNaN(parsed) && parsed > 0 && parsed <= 100) return parsed;
      }
    } catch {
      // ignore
    }
    if (settings.bankRate && settings.bankRate > 0 && settings.bankRate <= 100 && settings.bankRate !== 27) {
      return settings.bankRate;
    }
    return 20;
  };

  const [bankRate, setBankRate] = useState<number>(getInitialBankRate);
  const [customBankStr, setCustomBankStr] = useState<string>(() => String(getInitialBankRate()));
  const [showLines, setShowLines] = useState<{ bank: boolean; egx30: boolean; egx70: boolean }>({
    bank: true,
    egx30: true,
    egx70: true,
  });
  const [capZoom, setCapZoom] = useState<boolean>(true);

  const applyBankRate = (r: number, syncInput = true) => {
    const clamped = Math.max(0, Math.min(100, r));
    setBankRate(clamped);
    if (syncInput) setCustomBankStr(String(clamped));
    try {
      localStorage.setItem('egx_vault_bank_rate_v2', String(clamped));
      localStorage.setItem('egx_vault_bank_rate', String(clamped));
    } catch {
      // ignore
    }
    saveSettings({ ...settings, bankRate: clamped }).catch(() => { });
  };

  useEffect(() => {
    let mounted = true;
    setSyncingBench(true);
    fetchEgxBenchmarks().then(b => {
      if (mounted) {
        setBench(b);
        setSyncingBench(false);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const refreshBench = async () => {
    setSyncingBench(true);
    const b = await fetchEgxBenchmarks();
    setBench(b);
    setSyncingBench(false);
  };

  const data = useMemo(() => windowSeries(pts, period, dir), [pts, period, dir]);
  const benchData = useMemo(() => buildBenchmarkSeries(data, bench, bankRate, dir), [data, bench, bankRate, dir]);
  const first = dir === 'rtl' ? data[data.length - 1] : data[0];
  const last = dir === 'rtl' ? data[0] : data[data.length - 1];
  const lastBench = dir === 'rtl' ? benchData[0] : benchData[benchData.length - 1];

  // بيانات الأداء الشهري (أعمدة ربح/تصحيح كل شهر + التراكمي بالجنيه والنسبة المئوية)
  const monthBars = useMemo<(PeriodRet & { cumGain: number; cumPct: number })[]>(() => {
    const allM = monthlyReturns(pts);
    let runGain = 0;
    let compound = 1;
    const withCum = allM.map(m => {
      runGain += m.gain;
      compound *= 1 + (m.pct / 100);
      return {
        ...m,
        cumGain: runGain,
        cumPct: (compound - 1) * 100,
      };
    });
    return dir === 'rtl' ? [...withCum].reverse() : withCum;
  }, [pts, dir]);

  // أعلى قمة وأدنى قاع عوائد داخل الفترة المختارة (لرسم خطوط القمة والقاع وشريط بيانات النمو)
  const growthPeriodMeta = useMemo(() => {
    if (!data.length || !first || !last) return null;
    let peakEgp = -Infinity;
    let peakPct = -Infinity;
    let peakDate = '';
    let troughEgp = Infinity;
    let troughPct = Infinity;
    let troughDate = '';
    let posCount = 0;

    for (const d of data) {
      if (d.pProfit >= 0) posCount++;
      if (d.pProfit > peakEgp) {
        peakEgp = d.pProfit;
        peakPct = d.pTwr;
        peakDate = d.date;
      }
      if (d.pProfit < troughEgp) {
        troughEgp = d.pProfit;
        troughPct = d.pTwr;
        troughDate = d.date;
      }
    }

    const recoveryEgp = last.pProfit - troughEgp;
    const recoveryPct = last.pTwr - troughPct;
    const posPct = Math.round((posCount / data.length) * 100);

    return {
      peakEgp: peakEgp === -Infinity ? 0 : peakEgp,
      peakPct: peakPct === -Infinity ? 0 : peakPct,
      peakDate,
      troughEgp: troughEgp === Infinity ? 0 : troughEgp,
      troughPct: troughPct === Infinity ? 0 : troughPct,
      troughDate,
      recoveryEgp,
      recoveryPct,
      posPct,
    };
  }, [data, first, last]);

  const peakProfitInWin = growthPeriodMeta
    ? unit === 'egp'
      ? growthPeriodMeta.peakEgp
      : growthPeriodMeta.peakPct
    : 0;
  const troughProfitInWin = growthPeriodMeta
    ? unit === 'egp'
      ? growthPeriodMeta.troughEgp
      : growthPeriodMeta.troughPct
    : 0;

  // أعلى قمة للقيمة السوقية داخل الفترة المختارة (لرسم خط القمة في شارت رأس المال)
  const peakNavInWin = useMemo(() => {
    if (!data.length) return 0;
    return Math.max(...data.map(d => d.nav));
  }, [data]);

  // إحصائيات تفكيك حركات الفترة في شارت رأس المال (غير مكررة مع الهيدر العلوي)
  const capPeriodMeta = useMemo(() => {
    if (!data.length || !first || !last) return null;
    // مرتبة زمنياً من الأقدم للأحدث لحساب عمليات الإيداع والسحب وأيام التربح فوق رأس المال
    const chrono = dir === 'rtl' ? [...data].reverse() : data;
    let depAdded = 0;
    let depWithdrawn = 0;
    let depEvents = 0;
    let aboveCapitalPoints = 0;
    let minNav = Infinity;
    let minNavDate = '';
    let maxNavDate = '';

    chrono.forEach((pt, idx) => {
      if (pt.nav >= pt.deposits) aboveCapitalPoints++;
      if (pt.nav < minNav) {
        minNav = pt.nav;
        minNavDate = pt.date;
      }
      if (pt.nav === peakNavInWin) {
        maxNavDate = pt.date;
      }
      if (idx > 0) {
        const diffDep = pt.deposits - chrono[idx - 1].deposits;
        if (Math.abs(diffDep) >= 1) {
          depEvents++;
          if (diffDep > 0) depAdded += diffDep;
          else depWithdrawn += Math.abs(diffDep);
        }
      }
    });

    const netFlow = last.deposits - first.deposits;
    const navDelta = last.nav - first.nav;
    const marketGainInPeriod = navDelta - netFlow; // ربح/خسارة السوق الصافية داخل الفترة بمعزل عن الإيداعات
    const abovePct = chrono.length ? Math.round((aboveCapitalPoints / chrono.length) * 100) : 100;
    const capMultiple = last.deposits > 0 ? last.nav / last.deposits : 1;

    return {
      navDelta,
      netFlow,
      depAdded,
      depWithdrawn,
      depEvents,
      marketGainInPeriod,
      abovePct,
      capMultiple,
      minNav: minNav === Infinity ? 0 : minNav,
      minNavDate,
      maxNavDate,
    };
  }, [data, first, last, dir, peakNavInWin]);

  const growthKey = unit === 'egp' ? 'pProfit' : 'pTwr';
  const off = mode === 'growth' ? splitOffset(data.map(d => d[growthKey])) : 1;

  return (
    <Card
      title="تحليل الأداء"
      right={
        <Segmented
          size="sm"
          value={mode}
          onChange={v => {
            setMode(v);
            if (v === 'benchmark') setUnit('pct');
          }}
          options={[
            { v: 'capital', label: 'رأس المال' },
            { v: 'growth', label: 'العوائد والنمو' },
            { v: 'benchmark', label: 'مقارنة السوق' },
            { v: 'monthly', label: 'شهرياً' },
            { v: 'dd', label: 'الهبوط' },
          ]}
        />
      }
    >
      {!data.length ? (
        <Empty icon={<Activity className="w-10 h-10" />} text="سجّل أول قيمة سوقية لتظهر الرسوم" />
      ) : (
        <>
          {/* Header Area — Clean Institutional Ticker Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            {mode === 'capital' && last && first && capPeriodMeta && (
              <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/60 dark:border-white/[0.06]">
                {/* Right side: Institutional Compact Stats Strip */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span>التغير ({period === 'All' ? 'الكل' : period}):</span>
                    <b dir="ltr" className={cx('tabular-nums font-black', tone(capPeriodMeta.navDelta))}>
                      {fmtSigned(capPeriodMeta.navDelta)}
                    </b>
                  </div>

                  <span className="text-slate-200 dark:text-slate-800">|</span>

                  <div className="flex items-center gap-1.5">
                    <span>صافي السوق:</span>
                    <b dir="ltr" className={cx('tabular-nums font-black', tone(capPeriodMeta.marketGainInPeriod))}>
                      {fmtSigned(capPeriodMeta.marketGainInPeriod)}
                    </b>
                  </div>

                  {Math.abs(capPeriodMeta.netFlow) >= 1 && (
                    <>
                      <span className="text-slate-200 dark:text-slate-800">|</span>
                      <div className="flex items-center gap-1.5">
                        <span>صافي التدفق:</span>
                        <b dir="ltr" className="tabular-nums font-black text-indigo-500">
                          {fmtSigned(capPeriodMeta.netFlow)}
                        </b>
                      </div>
                    </>
                  )}

                  <span className="text-slate-200 dark:text-slate-800">|</span>

                  <div className="flex items-center gap-1.5">
                    <span>النطاق:</span>
                    <b dir="ltr" className="tabular-nums font-black text-slate-700 dark:text-slate-200">
                      {fmtCompact(capPeriodMeta.minNav)} – {fmtCompact(peakNavInWin)}
                    </b>
                  </div>

                  <span className="text-slate-200 dark:text-slate-800">|</span>

                  <div className="flex items-center gap-1.5">
                    <span>المضاعف:</span>
                    <b dir="ltr" className="tabular-nums font-black text-emerald-600 dark:text-emerald-400">
                      {capPeriodMeta.capMultiple.toFixed(2)}x
                    </b>
                  </div>
                </div>

                {/* Left side: Legend + View Mode Toggle */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="hidden xl:flex items-center gap-3 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <i className="w-2 h-2 rounded-full" style={{ background: accent }} />
                      السوقية
                    </span>
                    <span className="flex items-center gap-1">
                      <i className="w-2 h-2 rounded-full bg-indigo-400" />
                      الإيداعات
                    </span>
                    {!capZoom && (
                      <span className="flex items-center gap-1 text-emerald-500">
                        <i className="w-2 h-2 rounded-full bg-emerald-400" />
                        العوائد
                      </span>
                    )}
                    <span className="flex items-center gap-1 text-amber-500">
                      <i className="w-3 h-0 border-t-2 border-dashed border-amber-500 inline-block" />
                      القمة ({fmtCompact(peakNavInWin)})
                    </span>
                  </div>

                  <div className="inline-flex rounded-xl p-0.5 bg-slate-100 dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/[0.07]">
                    <button
                      type="button"
                      onClick={() => setCapZoom(true)}
                      className={cx(
                        'px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition',
                        capZoom ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                      )}
                    >
                      رأس المال
                    </button>
                    <button
                      type="button"
                      onClick={() => setCapZoom(false)}
                      className={cx(
                        'px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition',
                        !capZoom ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                      )}
                    >
                      + العوائد
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'growth' && last && growthPeriodMeta && (
              <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/60 dark:border-white/[0.06]">
                {/* Right side: Institutional Growth & Returns Ticker Strip */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <span>عائد ({period === 'All' ? 'الكل' : period}):</span>
                    <b dir="ltr" className={cx('text-sm font-black tabular-nums', tone(last.pProfit))}>
                      {fmtSigned(last.pProfit)} ج.م
                    </b>
                    <span
                      dir="ltr"
                      className={cx(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums',
                        last.pTwr >= 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      )}
                    >
                      {fmtPct(last.pTwr)}
                    </span>
                  </div>

                  <span className="text-slate-300 dark:text-slate-700">|</span>

                  <div className="flex items-center gap-1.5">
                    <span>النطاق:</span>
                    <b dir="ltr" className="tabular-nums font-black text-rose-500">
                      {unit === 'pct' ? fmtPct(growthPeriodMeta.troughPct, 1) : fmtCompact(growthPeriodMeta.troughEgp)}
                    </b>
                    <span>←</span>
                    <b dir="ltr" className="tabular-nums font-black text-amber-500">
                      {unit === 'pct' ? fmtPct(growthPeriodMeta.peakPct, 1) : fmtCompact(growthPeriodMeta.peakEgp)}
                    </b>
                  </div>

                  {growthPeriodMeta.recoveryPct > 0.2 && last.pProfit > growthPeriodMeta.troughEgp && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <div className="flex items-center gap-1">
                        <span>ارتداد من القاع:</span>
                        <b dir="ltr" className="tabular-nums font-black text-emerald-500">
                          +{growthPeriodMeta.recoveryPct.toFixed(1)}% ({fmtSigned(growthPeriodMeta.recoveryEgp, 0)})
                        </b>
                      </div>
                    </>
                  )}

                  {period !== 'All' && (
                    <>
                      <span className="text-slate-300 dark:text-slate-700">|</span>
                      <div className="flex items-center gap-1">
                        <span>التراكمي الكلي:</span>
                        <b dir="ltr" className={cx('tabular-nums font-black', tone(last.profit))}>
                          {fmtSigned(last.profit)} ج.م ({fmtPct((last.index - 1) * 100, 1)})
                        </b>
                      </div>
                    </>
                  )}
                </div>

                {/* Left side: Legend + Unit Toggle */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="hidden xl:flex items-center gap-3 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {peakProfitInWin > 0 && (
                      <span className="flex items-center gap-1 text-amber-500">
                        <i className="w-3 h-0 border-t-2 border-dashed border-amber-500 inline-block" />
                        القمة (<b dir="ltr">{unit === 'egp' ? fmtCompact(growthPeriodMeta.peakEgp) : fmtPct(growthPeriodMeta.peakPct, 1)}</b>)
                      </span>
                    )}
                    {troughProfitInWin < 0 && (
                      <span className="flex items-center gap-1 text-rose-500">
                        <i className="w-3 h-0 border-t-2 border-dashed border-rose-500 inline-block" />
                        القاع (<b dir="ltr">{unit === 'egp' ? fmtCompact(growthPeriodMeta.troughEgp) : fmtPct(growthPeriodMeta.troughPct, 1)}</b>)
                      </span>
                    )}
                  </div>

                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-black">
                    <button
                      type="button"
                      onClick={() => setUnit('egp')}
                      className={cx(
                        'rounded-lg px-2.5 py-1 transition',
                        unit === 'egp' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                      )}
                    >
                      بالجنيه (ج.م)
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnit('pct')}
                      className={cx(
                        'rounded-lg px-2.5 py-1 transition',
                        unit === 'pct' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                      )}
                    >
                      بالنسبة (%)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {mode === 'benchmark' && lastBench && (() => {
              const allScores = [lastBench.pTwr, lastBench.bankPct, lastBench.egx30Pct, lastBench.egx70Pct].sort((a, b) => b - a);
              const myRank = allScores.findIndex(v => Math.abs(v - lastBench.pTwr) < 1e-6) + 1;

              return (
                <div className="w-full space-y-2.5">
                  {/* Top Controls Row: Series Toggles + Bank Rate (Presets + Manual Input) + Unit Switch + Live Sync */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/15 border-2 border-emerald-500/45 px-2.5 py-1 text-[11px] font-black text-emerald-600 dark:text-emerald-400 shadow-sm shadow-emerald-500/10">
                        <i className="w-4 h-1 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.85)]" />
                        محفظتي
                      </span>

                      <button
                        type="button"
                        onClick={() => setShowLines(s => ({ ...s, bank: !s.bank }))}
                        className={cx(
                          'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-black transition',
                          showLines.bank
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-50'
                        )}
                      >
                        <i className="w-3.5 h-0.5 border-t-2 border-dashed border-amber-500" />
                        عائد البنك ({bankRate}%)
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowLines(s => ({ ...s, egx30: !s.egx30 }))}
                        className={cx(
                          'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-black transition',
                          showLines.egx30
                            ? 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-50'
                        )}
                      >
                        <i className="w-3.5 h-0.5 rounded-full bg-sky-500" />
                        EGX30 ({fmt(bench.egx30.close, 0)})
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowLines(s => ({ ...s, egx70: !s.egx70 }))}
                        className={cx(
                          'inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-black transition',
                          showLines.egx70
                            ? 'bg-pink-500/15 border-pink-500/40 text-pink-600 dark:text-pink-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-400 opacity-50'
                        )}
                      >
                        <i className="w-3.5 h-0.5 rounded-full bg-pink-500" />
                        EGX70 ({fmt(bench.egx70.close, 0)})
                      </button>

                      <button
                        type="button"
                        onClick={refreshBench}
                        title="تحديث المؤشرات مباشرة من البورصة المصرية"
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[10px] font-black text-slate-500 hover:text-slate-900 dark:hover:text-white transition"
                      >
                        <RefreshCw className={cx('w-3 h-3', syncingBench && 'animate-spin text-emerald-500')} />
                        <span>{bench.live ? 'مباشر' : 'تحديث'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Bank Annual Rate Pills + Manual Input */}
                      <div className="inline-flex items-center gap-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-black">
                        <Landmark className="w-3 h-3 text-amber-500 mx-1" />
                        {[15, 20, 24, 27].map(r => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => applyBankRate(r)}
                            className={cx(
                              'rounded-lg px-2 py-1 transition',
                              bankRate === r ? 'bg-amber-500 text-slate-950 shadow-sm' : 'text-slate-400 hover:text-slate-600'
                            )}
                          >
                            {r}%
                          </button>
                        ))}
                        <div className="flex items-center bg-white dark:bg-slate-900 rounded-lg px-1.5 py-0.5 border border-slate-200/80 dark:border-slate-700 ml-0.5">
                          <input
                            type="number"
                            dir="ltr"
                            min={0}
                            max={100}
                            step={0.5}
                            value={customBankStr}
                            onChange={e => {
                              setCustomBankStr(e.target.value);
                              const v = parseFloat(e.target.value);
                              if (!isNaN(v) && v >= 0 && v <= 100) {
                                applyBankRate(v, false);
                              }
                            }}
                            onBlur={() => {
                              const v = parseFloat(customBankStr);
                              if (isNaN(v) || v < 0 || v > 100) {
                                setCustomBankStr(String(bankRate));
                              } else {
                                applyBankRate(v, true);
                              }
                            }}
                            title="أدخل نسبة فائدة البنك يدوياً (تُحفظ تلقائياً)"
                            className="w-10 bg-transparent text-center text-[11px] font-black text-amber-600 dark:text-amber-400 focus:outline-none tabular-nums"
                          />
                          <span className="text-[9px] text-slate-400">%</span>
                        </div>
                      </div>

                      {/* Unit Toggle (% vs EGP) */}
                      <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-black">
                        <button
                          type="button"
                          onClick={() => setUnit('pct')}
                          className={cx(
                            'rounded-lg px-2.5 py-1 transition',
                            unit === 'pct' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                          )}
                        >
                          بالنسبة (%)
                        </button>
                        <button
                          type="button"
                          onClick={() => setUnit('egp')}
                          className={cx(
                            'rounded-lg px-2.5 py-1 transition',
                            unit === 'egp' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                          )}
                        >
                          بالجنيه (ج.م)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 4 Compact Institutional Comparison Cards: Side-by-Side (% vs EGP) + Alpha (α) Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                    {/* 1. My Portfolio (Dominant Card) */}
                    <div className="rounded-xl border-2 border-emerald-500/45 bg-emerald-500/[0.08] px-3 py-2 flex flex-col justify-between gap-1.5 shadow-sm shadow-emerald-500/5">
                      <div className="flex items-center justify-between text-[11px] font-black text-emerald-600 dark:text-emerald-400">
                        <span className="flex items-center gap-1.5">
                          <i className="w-3.5 h-1 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]" />
                          أداء محفظتي
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[9px]">
                          <span>المركز #{myRank} {myRank === 1 ? '🏆' : ''}</span>
                          <span className="opacity-50">|</span>
                          <span dir="ltr">{period === 'All' ? 'الكل' : period}</span>
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 pt-0.5">
                        <span dir="ltr" className={cx('text-lg sm:text-xl font-black tabular-nums leading-none', tone(lastBench.pTwr))}>
                          {unit === 'pct' ? fmtPct(lastBench.pTwr) : `${fmtSigned(lastBench.pProfit)} ج.م`}
                        </span>
                        <span dir="ltr" className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                          {unit === 'pct' ? `${fmtSigned(lastBench.pProfit)} ج.م` : fmtPct(lastBench.pTwr)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-900/5 dark:bg-white/5 px-2 py-0.5 text-[10px] font-black text-slate-500 dark:text-slate-300 flex items-center justify-between">
                        <span>رأس المال العامل</span>
                        <span dir="ltr" className="tabular-nums">{fmt(lastBench.workingCap || lastBench.nav)} ج.م</span>
                      </div>
                    </div>

                    {/* 2. Bank Benchmark */}
                    {(() => {
                      const diffPct = lastBench.pTwr - lastBench.bankPct;
                      const diffEgp = lastBench.pProfit - lastBench.bankProfit;
                      const iWin = diffPct >= 0;
                      return (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.04] px-3 py-2 flex flex-col justify-between gap-1.5">
                          <div className="flex items-center justify-between text-[11px] font-black text-amber-600 dark:text-amber-400">
                            <span className="flex items-center gap-1.5">
                              <i className="w-3 h-0.5 border-t-2 border-dashed border-amber-500" />
                              عائد البنك
                            </span>
                            <span dir="ltr" className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9px] tabular-nums">
                              {bankRate}% سنوياً
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2 pt-0.5">
                            <span dir="ltr" className="text-lg sm:text-xl font-black tabular-nums leading-none text-amber-600 dark:text-amber-400">
                              {unit === 'pct' ? fmtPct(lastBench.bankPct) : `${fmtSigned(lastBench.bankProfit)} ج.م`}
                            </span>
                            <span dir="ltr" className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                              {unit === 'pct' ? `${fmtSigned(lastBench.bankProfit)} ج.م` : fmtPct(lastBench.bankPct)}
                            </span>
                          </div>
                          <div
                            className={cx(
                              'rounded-lg px-2 py-0.5 text-[10px] font-black flex items-center justify-between',
                              iWin
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            <span>الفارق (α)</span>
                            <b dir="ltr" className="tabular-nums">
                              {unit === 'pct'
                                ? `${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}% (${fmtSigned(diffEgp, 0)})`
                                : `${fmtSigned(diffEgp)} (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)`}
                            </b>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 3. EGX30 Benchmark */}
                    {(() => {
                      const diffPct = lastBench.pTwr - lastBench.egx30Pct;
                      const diffEgp = lastBench.pProfit - lastBench.egx30Profit;
                      const iWin = diffPct >= 0;
                      return (
                        <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.04] px-3 py-2 flex flex-col justify-between gap-1.5">
                          <div className="flex items-center justify-between text-[11px] font-black text-sky-600 dark:text-sky-400">
                            <span className="flex items-center gap-1.5">
                              <i className="w-3 h-0.5 rounded-full bg-sky-500" />
                              مؤشر EGX30
                            </span>
                            <span dir="ltr" className="rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9px] tabular-nums">
                              {fmt(bench.egx30.close, 0)} نقطة
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2 pt-0.5">
                            <span dir="ltr" className={cx('text-lg sm:text-xl font-black tabular-nums leading-none', tone(lastBench.egx30Pct))}>
                              {unit === 'pct' ? fmtPct(lastBench.egx30Pct) : `${fmtSigned(lastBench.egx30Profit)} ج.م`}
                            </span>
                            <span dir="ltr" className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                              {unit === 'pct' ? `${fmtSigned(lastBench.egx30Profit)} ج.م` : fmtPct(lastBench.egx30Pct)}
                            </span>
                          </div>
                          <div
                            className={cx(
                              'rounded-lg px-2 py-0.5 text-[10px] font-black flex items-center justify-between',
                              iWin
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            <span>الفارق (α)</span>
                            <b dir="ltr" className="tabular-nums">
                              {unit === 'pct'
                                ? `${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}% (${fmtSigned(diffEgp, 0)})`
                                : `${fmtSigned(diffEgp)} (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)`}
                            </b>
                          </div>
                        </div>
                      );
                    })()}

                    {/* 4. EGX70 Benchmark */}
                    {(() => {
                      const diffPct = lastBench.pTwr - lastBench.egx70Pct;
                      const diffEgp = lastBench.pProfit - lastBench.egx70Profit;
                      const iWin = diffPct >= 0;
                      return (
                        <div className="rounded-xl border border-pink-500/30 bg-pink-500/[0.04] px-3 py-2 flex flex-col justify-between gap-1.5">
                          <div className="flex items-center justify-between text-[11px] font-black text-pink-600 dark:text-pink-400">
                            <span className="flex items-center gap-1.5">
                              <i className="w-3 h-0.5 rounded-full bg-pink-500" />
                              مؤشر EGX70
                            </span>
                            <span dir="ltr" className="rounded-md bg-pink-500/15 px-1.5 py-0.5 text-[9px] tabular-nums">
                              {fmt(bench.egx70.close, 0)} نقطة
                            </span>
                          </div>
                          <div className="flex items-baseline justify-between gap-2 pt-0.5">
                            <span dir="ltr" className={cx('text-lg sm:text-xl font-black tabular-nums leading-none', tone(lastBench.egx70Pct))}>
                              {unit === 'pct' ? fmtPct(lastBench.egx70Pct) : `${fmtSigned(lastBench.egx70Profit)} ج.م`}
                            </span>
                            <span dir="ltr" className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 tabular-nums">
                              {unit === 'pct' ? `${fmtSigned(lastBench.egx70Profit)} ج.م` : fmtPct(lastBench.egx70Pct)}
                            </span>
                          </div>
                          <div
                            className={cx(
                              'rounded-lg px-2 py-0.5 text-[10px] font-black flex items-center justify-between',
                              iWin
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            )}
                          >
                            <span>الفارق (α)</span>
                            <b dir="ltr" className="tabular-nums">
                              {unit === 'pct'
                                ? `${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}% (${fmtSigned(diffEgp, 0)})`
                                : `${fmtSigned(diffEgp)} (${diffPct >= 0 ? '+' : ''}${diffPct.toFixed(1)}%)`}
                            </b>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })()}

            {mode === 'monthly' && (() => {
              const winCount = monthBars.filter(m => m.gain >= 0).length;
              const lastChrono = dir === 'rtl' ? monthBars[0] : monthBars[monthBars.length - 1];
              const avgGain = monthBars.length > 0 ? monthBars.reduce((a, m) => a + m.gain, 0) / monthBars.length : 0;
              const avgPct = monthBars.length > 0 ? monthBars.reduce((a, m) => a + m.pct, 0) / monthBars.length : 0;
              const bestM = monthBars.length > 0 ? [...monthBars].sort((a, b) => b.gain - a.gain)[0] : null;
              const worstM = monthBars.length > 0 ? [...monthBars].sort((a, b) => a.gain - b.gain)[0] : null;
              return (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/60 dark:border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {lastChrono && (
                      <div className="flex items-center gap-1">
                        <span>التراكمي:</span>
                        <b dir="ltr" className={cx('tabular-nums font-black', (unit === 'egp' ? lastChrono.cumGain : lastChrono.cumPct) >= 0 ? 'text-indigo-500' : 'text-rose-500')}>
                          {unit === 'egp' ? fmtSigned(lastChrono.cumGain, 0) : fmtPct(lastChrono.cumPct, 1)}
                        </b>
                      </div>
                    )}
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <div className="flex items-center gap-1.5">
                      <span>الشهور الرابحة:</span>
                      <b className="font-black text-emerald-500 tabular-nums">
                        {winCount} من {monthBars.length}
                      </b>
                      {monthBars.length > 0 && (
                        <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-black text-emerald-500 tabular-nums">
                          {Math.round((winCount / monthBars.length) * 100)}%
                        </span>
                      )}
                    </div>
                    {monthBars.length > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <div className="flex items-center gap-1">
                          <span>المتوسط:</span>
                          <b dir="ltr" className="tabular-nums font-black text-amber-500">
                            {unit === 'egp' ? fmtSigned(avgGain, 0) : fmtPct(avgPct, 1)}
                          </b>
                        </div>
                      </>
                    )}
                    {bestM && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <div className="flex items-center gap-1">
                          <span>الأفضل:</span>
                          <b dir="ltr" className="tabular-nums font-black text-emerald-500">
                            {fmtSigned(bestM.gain, 0)} ({fmtPct(bestM.pct, 1)})
                          </b>
                        </div>
                      </>
                    )}
                    {worstM && worstM.gain < 0 && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <div className="flex items-center gap-1">
                          <span>الأضعف:</span>
                          <b dir="ltr" className="tabular-nums font-black text-rose-500">
                            {fmtSigned(worstM.gain, 0)} ({fmtPct(worstM.pct, 1)})
                          </b>
                        </div>
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="hidden sm:flex items-center gap-2.5 text-[10px] font-black text-slate-400">
                      <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-emerald-500" />شهري (يمين)</span>
                      <span className="flex items-center gap-1"><i className="w-3 h-0.5 rounded bg-indigo-500" />تراكمي (يسار)</span>
                    </div>
                    <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[10px] font-black">
                      <button
                        type="button"
                        onClick={() => setUnit('egp')}
                        className={cx(
                          'rounded-lg px-2.5 py-1 transition',
                          unit === 'egp' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                        )}
                      >
                        بالجنيه (ج.م)
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnit('pct')}
                        className={cx(
                          'rounded-lg px-2.5 py-1 transition',
                          unit === 'pct' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-400'
                        )}
                      >
                        بالنسبة (%)
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {mode === 'dd' && last && (() => {
              const maxDdVal = Math.min(...data.map(d => d.pDd));
              const avgDdVal = data.length ? data.reduce((a, d) => a + d.pDd, 0) / data.length : 0;
              return (
                <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/60 dark:border-white/[0.06]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <span>أقصى هبوط ({period === 'All' ? 'الكل' : period}):</span>
                      <b dir="ltr" className="text-sm font-black tabular-nums text-rose-500">
                        {fmtPct(maxDdVal)}
                      </b>
                    </div>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <div className="flex items-center gap-1.5">
                      <span>الحالي:</span>
                      <b dir="ltr" className="font-black tabular-nums text-rose-400">
                        {fmtPct(last.pDd)}
                      </b>
                    </div>
                    <span className="text-slate-300 dark:text-slate-700">|</span>
                    <div className="flex items-center gap-1.5">
                      <span>متوسط الهبوط:</span>
                      <b dir="ltr" className="font-black tabular-nums text-slate-600 dark:text-slate-300">
                        {fmtPct(avgDdVal, 1)}
                      </b>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Chart Canvas */}
          <div dir="ltr" className="h-72 sm:h-80 -mx-2">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'capital' ? (
                <ComposedChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gNav" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={accent} stopOpacity={0.32} /><stop offset="100%" stopColor={accent} stopOpacity={0} /></linearGradient>
                    <linearGradient id="gDep" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#818cf8" stopOpacity={0.18} /><stop offset="100%" stopColor="#818cf8" stopOpacity={0} /></linearGradient>
                    <linearGradient id="gProfCap" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.22} /><stop offset="100%" stopColor="#10b981" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.06} vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} minTickGap={40} />
                  {/* Primary Right Y-Axis: Market Value & Net Deposits (Always Auto-Zoomed to eliminate dead space) */}
                  <YAxis
                    yAxisId="nav"
                    orientation="right"
                    tickFormatter={fmtCompact}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    domain={[
                      (dataMin: number) => Math.max(0, Math.floor((dataMin * 0.96) / 10000) * 10000),
                      (dataMax: number) => Math.ceil((dataMax * 1.02) / 10000) * 10000,
                    ]}
                  />
                  {/* Secondary Left Y-Axis: Cumulative Returns (Dedicated Scale so it never flattens at the bottom) */}
                  {!capZoom && (
                    <YAxis
                      yAxisId="profit"
                      orientation="left"
                      tickFormatter={fmtCompact}
                      tick={{ fontSize: 10, fill: '#10b981' }}
                      axisLine={false}
                      tickLine={false}
                      width={44}
                      domain={[
                        (dataMin: number) => Math.floor((dataMin * 0.85) / 5000) * 5000,
                        (dataMax: number) => Math.ceil((dataMax * 1.15) / 5000) * 5000,
                      ]}
                    />
                  )}
                  {peakNavInWin > 0 && (
                    <ReferenceLine
                      yAxisId="nav"
                      y={peakNavInWin}
                      stroke="#f59e0b"
                      strokeWidth={1.5}
                      strokeDasharray="5 4"
                      strokeOpacity={0.85}
                    />
                  )}
                  <Tooltip cursor={{ stroke: '#94a3b8', strokeDasharray: '4 4' }} content={<ChartTip labelFmt={fmtDate} rows={p => [
                    { name: 'القيمة السوقية', value: `${fmt(+p.nav)} ج.م`, color: accent },
                    { name: 'صافي الإيداعات', value: `${fmt(+p.deposits)} ج.م (${+p.nav > 0 ? ((+p.deposits / +p.nav) * 100).toFixed(0) : 100}%)`, color: '#818cf8' },
                    { name: 'الفائض الربحي', value: `${fmtSigned(+p.profit)} ج.م (${fmtPct((+p.index - 1) * 100, 1)})`, color: +p.profit >= 0 ? '#10b981' : '#fb7185' },
                    { name: 'عن قمة الفترة', value: +p.nav >= peakNavInWin ? 'قمة الفترة 🏆' : `${fmtSigned(+p.nav - peakNavInWin)} ج.م (${peakNavInWin > 0 ? (((+p.nav - peakNavInWin) / peakNavInWin) * 100).toFixed(1) : 0}%)`, color: '#fbbf24' },
                  ]} />} />
                  <Area yAxisId="nav" type="stepAfter" dataKey="deposits" stroke="#818cf8" strokeWidth={1.75} fill="url(#gDep)" dot={false} />
                  {!capZoom && (
                    <Area yAxisId="profit" type="monotone" dataKey="profit" stroke="#10b981" strokeWidth={2} strokeDasharray="4 3" fill="url(#gProfCap)" dot={false} />
                  )}
                  <Area yAxisId="nav" type="monotone" dataKey="nav" stroke={accent} strokeWidth={2.5} fill="url(#gNav)" dot={data.length < 25 ? { r: 3, fill: accent } : false} activeDot={{ r: 5 }} />
                </ComposedChart>
              ) : mode === 'benchmark' ? (
                <ComposedChart data={benchData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gBenchMine" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="55%" stopColor="#10b981" stopOpacity={0.12} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <filter id="benchHeroGlow" x="-10%" y="-25%" width="120%" height="150%">
                      <feDropShadow dx="0" dy="2" stdDeviation="3.5" floodColor="#10b981" floodOpacity="0.45" />
                    </filter>
                  </defs>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.07} vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} minTickGap={40} />
                  <YAxis
                    orientation="right"
                    tickFormatter={unit === 'egp' ? fmtCompact : (v: number) => `${v.toFixed(0)}%`}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" strokeOpacity={0.45} strokeDasharray="3 3" />
                  <Tooltip
                    cursor={{ stroke: '#94a3b8', strokeDasharray: '4 4' }}
                    content={
                      <ChartTip
                        labelFmt={fmtDate}
                        rows={p => [
                          {
                            name: 'أداء محفظتي ★',
                            value: `${fmtPct(+p.pTwr)} (${fmtSigned(+p.pProfit)} ج.م)`,
                            color: '#10b981',
                          },
                          ...(showLines.bank
                            ? [
                              {
                                name: `عائد البنك (${bankRate}%)`,
                                value: `${fmtPct(+p.bankPct)} (${fmtSigned(+p.bankProfit)} ج.م) | α: ${fmtPct(+p.pTwr - +p.bankPct, 1)}`,
                                color: '#f59e0b',
                              },
                            ]
                            : []),
                          ...(showLines.egx30
                            ? [
                              {
                                name: 'مؤشر EGX30',
                                value: `${fmtPct(+p.egx30Pct)} (${fmtSigned(+p.egx30Profit)} ج.م) | α: ${fmtPct(+p.pTwr - +p.egx30Pct, 1)}`,
                                color: '#0ea5e9',
                              },
                            ]
                            : []),
                          ...(showLines.egx70
                            ? [
                              {
                                name: 'مؤشر EGX70',
                                value: `${fmtPct(+p.egx70Pct)} (${fmtSigned(+p.egx70Profit)} ج.م) | α: ${fmtPct(+p.pTwr - +p.egx70Pct, 1)}`,
                                color: '#ec4899',
                              },
                            ]
                            : []),
                        ]}
                      />
                    }
                  />
                  {/* Secondary Benchmark Lines Rendered First (Underneath) with Thinner Stroke */}
                  {showLines.bank && (
                    <Line
                      type="monotone"
                      dataKey={unit === 'egp' ? 'bankProfit' : 'bankPct'}
                      stroke="#f59e0b"
                      strokeWidth={1.65}
                      strokeOpacity={0.85}
                      strokeDasharray="5 4"
                      dot={false}
                    />
                  )}
                  {showLines.egx30 && (
                    <Line
                      type="monotone"
                      dataKey={unit === 'egp' ? 'egx30Profit' : 'egx30Pct'}
                      stroke="#0ea5e9"
                      strokeWidth={1.65}
                      strokeOpacity={0.78}
                      dot={false}
                    />
                  )}
                  {showLines.egx70 && (
                    <Line
                      type="monotone"
                      dataKey={unit === 'egp' ? 'egx70Profit' : 'egx70Pct'}
                      stroke="#ec4899"
                      strokeWidth={1.65}
                      strokeOpacity={0.78}
                      dot={false}
                    />
                  )}
                  {/* Hero Portfolio Series Rendered LAST (Top Z-Layer) with Bold Stroke, Glow, and Active Markers */}
                  <Area
                    type="monotone"
                    dataKey={unit === 'egp' ? 'pProfit' : 'pTwr'}
                    stroke="#10b981"
                    strokeWidth={3.8}
                    filter="url(#benchHeroGlow)"
                    fill="url(#gBenchMine)"
                    dot={benchData.length <= 28 ? { r: 2.8, fill: '#10b981', stroke: '#0f172a', strokeWidth: 1.5 } : false}
                    activeDot={{ r: 6.5, fill: '#10b981', stroke: '#ffffff', strokeWidth: 2.5 }}
                  />
                </ComposedChart>
              ) : mode === 'monthly' ? (
                <ComposedChart data={monthBars} margin={{ top: 22, right: 8, left: 4, bottom: 16 }}>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.07} vertical={false} />
                  <XAxis
                    dataKey="key"
                    tickFormatter={(k: string) => `${MONTHS_EN[+k.slice(5, 7) - 1]} ${k.slice(2, 4)}`}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="m"
                    orientation="right"
                    tickFormatter={unit === 'egp' ? fmtCompact : (v: number) => `${v.toFixed(0)}%`}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="c"
                    orientation="left"
                    tickFormatter={unit === 'egp' ? fmtCompact : (v: number) => `${v.toFixed(0)}%`}
                    tick={{ fontSize: 10, fill: '#6366f1' }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <ReferenceLine yAxisId="m" y={0} stroke="#94a3b8" strokeOpacity={0.45} />
                  {monthBars.length > 1 && (() => {
                    const avgVal = monthBars.reduce((a, m) => a + (unit === 'egp' ? m.gain : m.pct), 0) / monthBars.length;
                    return (
                      <ReferenceLine
                        yAxisId="m"
                        y={avgVal}
                        stroke="#f59e0b"
                        strokeWidth={1.5}
                        strokeDasharray="5 4"
                        strokeOpacity={0.75}
                      />
                    );
                  })()}
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.1)' }}
                    content={
                      <ChartTip
                        labelFmt={monthLabel}
                        rows={p => [
                          { name: 'عائد الشهر (ج.م)', value: `${fmtSigned(+p.gain)} ج.م`, color: +p.gain >= 0 ? '#34d399' : '#fb7185' },
                          { name: 'نسبة نمو الشهر (%)', value: fmtPct(+p.pct), color: +p.pct >= 0 ? '#10b981' : '#f43f5e' },
                          { name: 'التراكمي حتى الشهر', value: `${fmtSigned(+p.cumGain)} ج.م (${fmtPct(+p.cumPct, 1)})`, color: '#6366f1' },
                          { name: 'القيمة بنهاية الشهر', value: `${fmt(+p.endNav)} ج.م`, color: '#94a3b8' },
                        ]}
                      />
                    }
                  />
                  <Bar yAxisId="m" dataKey={unit === 'egp' ? 'gain' : 'pct'} radius={[6, 6, 0, 0]} maxBarSize={32}>
                    {monthBars.map(m => (
                      <Cell key={m.key} fill={m.gain >= 0 ? '#10b981' : '#f43f5e'} />
                    ))}
                    <LabelList
                      dataKey={unit === 'egp' ? 'gain' : 'pct'}
                      position="top"
                      formatter={(v: any) => {
                        const n = Number(v);
                        if (!Number.isFinite(n) || Math.abs(n) < (unit === 'egp' ? 500 : 0.3)) return '';
                        return unit === 'egp' ? fmtCompact(n) : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
                      }}
                      style={{ fontSize: 9, fontWeight: 800, fill: '#94a3b8' }}
                    />
                  </Bar>
                  <Line
                    yAxisId="c"
                    type="monotone"
                    dataKey={unit === 'egp' ? 'cumGain' : 'cumPct'}
                    stroke="#6366f1"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#6366f1', strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: '#6366f1', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : (
                <AreaChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gSplitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={0} stopColor={mode === 'dd' ? '#fb7185' : '#34d399'} stopOpacity={0.38} />
                      <stop offset={off} stopColor={mode === 'dd' ? '#fb7185' : '#34d399'} stopOpacity={0.05} />
                      <stop offset={off} stopColor="#fb7185" stopOpacity={0.05} />
                      <stop offset={1} stopColor="#fb7185" stopOpacity={0.38} />
                    </linearGradient>
                    <linearGradient id="gSplitStroke" x1="0" y1="0" x2="0" y2="1">
                      <stop offset={off} stopColor={mode === 'dd' ? '#fb7185' : '#10b981'} />
                      <stop offset={off} stopColor="#f43f5e" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.06} vertical={false} />
                  <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} minTickGap={40} />
                  <YAxis
                    orientation="right"
                    tickFormatter={mode === 'growth' && unit === 'egp' ? fmtCompact : (v: number) => `${v.toFixed(0)}%`}
                    tick={{ fontSize: 10, fill: '#94a3b8' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <ReferenceLine y={0} stroke="#94a3b8" strokeOpacity={0.45} strokeDasharray="3 3" />
                  {mode === 'dd' && data.length > 0 && (
                    <ReferenceLine
                      y={Math.min(...data.map(d => d.pDd))}
                      stroke="#f43f5e"
                      strokeWidth={1.4}
                      strokeDasharray="5 4"
                      strokeOpacity={0.7}
                    />
                  )}
                  {mode === 'growth' && peakProfitInWin > 0 && (
                    <ReferenceLine
                      y={peakProfitInWin}
                      stroke="#f59e0b"
                      strokeWidth={1.6}
                      strokeDasharray="5 4"
                      strokeOpacity={0.85}
                    />
                  )}
                  {mode === 'growth' && troughProfitInWin < 0 && (
                    <ReferenceLine
                      y={troughProfitInWin}
                      stroke="#f43f5e"
                      strokeWidth={1.3}
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                    />
                  )}
                  <Tooltip
                    cursor={{ stroke: '#94a3b8', strokeDasharray: '4 4' }}
                    content={
                      <ChartTip
                        labelFmt={fmtDate}
                        rows={p =>
                          mode === 'growth'
                            ? [
                              { name: period === 'All' ? 'إجمالي العوائد (ج.م)' : `عوائد الفترة (${period})`, value: `${fmtSigned(+p.pProfit)} ج.م`, color: +p.pProfit >= 0 ? '#34d399' : '#fb7185' },
                              { name: period === 'All' ? 'إجمالي النمو (%)' : `نمو الفترة (${period})`, value: fmtPct(+p.pTwr), color: +p.pTwr >= 0 ? '#10b981' : '#f43f5e' },
                              ...(growthPeriodMeta && growthPeriodMeta.peakEgp > 0
                                ? [
                                  {
                                    name: 'عن قمة الفترة',
                                    value:
                                      +p.pProfit >= growthPeriodMeta.peakEgp
                                        ? 'قمة الفترة 🏆'
                                        : `${fmtSigned(+p.pProfit - growthPeriodMeta.peakEgp)} ج.م (${fmtPct(+p.pTwr - growthPeriodMeta.peakPct, 1)})`,
                                    color: '#fbbf24',
                                  },
                                ]
                                : []),
                              ...(period !== 'All'
                                ? [{ name: 'إجمالي العوائد منذ البداية', value: `${fmtSigned(+p.profit)} ج.م (${fmtPct((+p.index - 1) * 100)})`, color: '#818cf8' }]
                                : []),
                            ]
                            : [{ name: 'الهبوط من القمة', value: fmtPct(+p.pDd), color: '#fb7185' }]
                        }
                      />
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey={mode === 'growth' ? growthKey : 'pDd'}
                    stroke={mode === 'dd' ? '#fb7185' : 'url(#gSplitStroke)'}
                    strokeWidth={3}
                    fill="url(#gSplitFill)"
                    dot={data.length <= 24 ? (props: any) => {
                      const val = Number(props.value ?? 0);
                      const fill = mode === 'dd' ? '#f43f5e' : val >= 0 ? '#10b981' : '#f43f5e';
                      return <circle key={`dot-${props.index}`} cx={props.cx} cy={props.cy} r={2.8} fill={fill} stroke="#ffffff" strokeWidth={1} />;
                    } : false}
                    activeDot={{ r: 5.5, strokeWidth: 2, stroke: '#ffffff' }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>

          {mode !== 'monthly' && (
            <>
              <div className="mt-4 flex justify-center">
                <Segmented value={period} onChange={setPeriod} options={PERIODS.map(p => ({ v: p, label: p === 'All' ? 'الكل' : p }))} />
              </div>
              {first && last && first.date !== last.date && (
                <div className="mt-3 text-center text-[11px] font-bold text-slate-400">{fmtDate(first.date)} ← {fmtDate(last.date)}</div>
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}

/* ───────── Portfolio Distribution & Future Performance Forecast Engine (Zero Redundancy) ───────── */
export function WealthGrowthDecomposition({
  stats,
  scopeIds,
  factor = 1,
  onFocusPortfolio,
  onOpenSnap,
}: {
  stats?: Stats;
  lensLabel?: string;
  scopeIds?: string[];
  factor?: number;
  onFocusPortfolio?: (pid: string) => void;
  onOpenSnap?: () => void;
}) {
  const { settings, snapshots, cashflows } = useVault();
  const activePorts = useMemo(() => settings.portfolios.filter(p => p.active), [settings.portfolios]);

  // 1. ترتيب المحافظ وحصتها في القيمة السوقية والعوائد
  const portRows = useMemo(
    () => comparePortfolios(snapshots, cashflows, activePorts).sort((a, b) => b.stats.nav - a.stats.nav),
    [snapshots, cashflows, activePorts]
  );

  // 1.b حساب رادار الكاش الهجومي المتاح عبر كل المحافظ (كجزء من الإجمالي)
  const cashAmmo = useMemo(
    () => computeCashAmmo(snapshots, cashflows, activePorts, scopeIds, factor),
    [snapshots, cashflows, activePorts, scopeIds, factor]
  );

  // 2. معادلة الملكية الخالصة المدمجة (حصتي مقابل الشريك)
  const ownership = useMemo(() => {
    const totalNav = portRows.reduce((sum, r) => sum + r.stats.nav, 0);
    const totalDep = portRows.reduce((sum, r) => sum + r.stats.netDeposits, 0);
    const partnerCap = settings.partner.enabled ? (settings.partner.partnerCapital ?? 570000) : 0;
    const myNav = Math.max(0, totalNav - partnerCap);
    const myDep = Math.max(0, totalDep - partnerCap);
    const myProfit = myNav - myDep;
    const myRetPct = myDep > 0 ? (myProfit / myDep) * 100 : 0;
    const mySharePct = totalNav > 0 ? (myNav / totalNav) * 100 : 100;
    const partnerSharePct = totalNav > 0 ? Math.min(100, (partnerCap / totalNav) * 100) : 0;
    const coveragePct = partnerCap > 0 ? (totalNav / partnerCap) * 100 : 100;
    return { totalNav, partnerCap, myNav, myDep, myProfit, myRetPct, mySharePct, partnerSharePct, coveragePct };
  }, [portRows, settings.partner]);

  // 3. وتيرة الأداء الحقيقية المسجلة (Velocity & Run-rate)
  const avgMonthlyGainEgp = useMemo(() => {
    if (stats?.months && stats.months.length > 0) {
      const totalGains = stats.months.reduce((acc, m) => acc + m.gain, 0);
      return Math.round(totalGains / stats.months.length);
    }
    const days = stats?.days ?? 365;
    const prof = stats?.profit ?? 0;
    return Math.round(prof / Math.max(1, days / 30.4));
  }, [stats]);

  const effectiveCagr = useMemo(() => {
    if (stats?.annualized !== null && stats?.annualized !== undefined && Number.isFinite(stats.annualized)) {
      return stats.annualized;
    }
    if (stats && stats.twrPct > 0 && stats.days > 0) {
      return ((1 + stats.twrPct / 100) ** (365 / Math.max(30, stats.days)) - 1) * 100;
    }
    return 22.2;
  }, [stats]);

  const yearsToDouble = useMemo(() => {
    const r = effectiveCagr > 0 ? effectiveCagr : 20;
    const yrs = Math.log(2) / Math.log(1 + r / 100);
    return Number.isFinite(yrs) && yrs > 0 ? yrs : 3.5;
  }, [effectiveCagr]);

  // 4. محاكي التوقعات المستقبلية ومسار الثروة
  const [horizon, setHorizon] = useState<'6M' | '1Y' | '2Y' | '3Y'>('1Y');
  const [customRate, setCustomRate] = useState<number>(() => {
    const defaultRate = Math.round(effectiveCagr > 0 ? effectiveCagr : 22);
    return Math.max(5, Math.min(60, defaultRate));
  });

  const horizonYears = useMemo(() => {
    switch (horizon) {
      case '6M': return 0.5;
      case '1Y': return 1.0;
      case '2Y': return 2.0;
      case '3Y': return 3.0;
      default: return 1.0;
    }
  }, [horizon]);

  const horizonLabel = useMemo(() => {
    switch (horizon) {
      case '6M': return '6 شهور';
      case '1Y': return 'سنة كاملة';
      case '2Y': return 'سنتين';
      case '3Y': return '3 سنوات';
      default: return 'سنة';
    }
  }, [horizon]);

  const currentNav = useMemo(() => {
    if (stats?.nav && stats.nav > 0) return stats.nav;
    return portRows.reduce((sum, r) => sum + r.stats.nav, 0) * factor;
  }, [stats, portRows, factor]);

  const futureNav = useMemo(() => {
    return Math.round(currentNav * Math.pow(1 + customRate / 100, horizonYears));
  }, [currentNav, customRate, horizonYears]);

  const projectedGain = useMemo(() => futureNav - currentNav, [futureNav, currentNav]);
  const projectedGainPct = useMemo(() => (currentNav > 0 ? (projectedGain / currentNav) * 100 : 0), [projectedGain, currentNav]);
  const projectedMonthlyGain = useMemo(() => Math.round(projectedGain / (horizonYears * 12)), [projectedGain, horizonYears]);

  // تطور حصتي الخالصة في المستقبل أمام رأس مال الشريك الثابت
  const projectedOwnership = useMemo(() => {
    const partnerCap = settings.partner.enabled ? (settings.partner.partnerCapital ?? 570000) : 0;
    const myFutureNav = Math.max(0, futureNav - partnerCap);
    const myFutureSharePct = futureNav > 0 ? (myFutureNav / futureNav) * 100 : 100;
    return { myFutureNav, myFutureSharePct, partnerCap };
  }, [futureNav, settings.partner]);

  // 5. حسابات اتساق الأداء السنوي والكلي مقربة بدقة
  const currentYear = useMemo(() => {
    if (stats?.months && stats.months.length > 0) {
      return stats.months[stats.months.length - 1].key.slice(0, 4);
    }
    return new Date().getFullYear().toString();
  }, [stats]);

  const yearMonths = useMemo(() => {
    if (!stats?.months) return [];
    return stats.months.filter(m => m.key.startsWith(currentYear));
  }, [stats, currentYear]);

  const yearWinningMonths = useMemo(() => {
    return yearMonths.filter(m => m.gain >= 0).length;
  }, [yearMonths]);

  const yearWinRate = useMemo(() => {
    return yearMonths.length > 0 ? Math.round((yearWinningMonths / yearMonths.length) * 100) : 0;
  }, [yearWinningMonths, yearMonths]);

  const allWinningMonths = useMemo(() => {
    return stats?.months ? stats.months.filter(m => m.gain >= 0).length : 0;
  }, [stats]);

  const totalMonthsCount = useMemo(() => {
    return stats?.months ? stats.months.length : 0;
  }, [stats]);

  const overallWinRate = useMemo(() => {
    if (totalMonthsCount > 0) {
      return Math.round((allWinningMonths / totalMonthsCount) * 100);
    }
    return Math.round(Number(stats?.winRate ?? 54));
  }, [allWinningMonths, totalMonthsCount, stats?.winRate]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
      {/* ───────── 1. توزيع المحافظ + السيولة + الملكية (1/3) ───────── */}
      <div className="lg:col-span-1 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 p-4 shadow-sm flex flex-col justify-between gap-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
            <span className="w-7 h-7 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
              <Layers className="w-3.5 h-3.5" />
            </span>
            <span>توزيع المحافظ</span>
          </span>
          <span className="text-[10px] font-black text-slate-400">{portRows.length} محافظ</span>
        </div>

        {/* Stacked Portfolio Bar */}
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex gap-0.5" dir="ltr">
          {portRows.map(r => (
            <div
              key={r.portfolio.id}
              style={{ width: `${Math.max(2, r.share)}%`, background: r.portfolio.color }}
              className="h-full first:rounded-l-full last:rounded-r-full transition-all duration-500"
              title={`${r.portfolio.name}: ${r.share.toFixed(1)}%`}
            />
          ))}
        </div>

        {/* Portfolio Compact Rows */}
        <div className="space-y-1.5">
          {portRows.map((r, idx) => {
            const pNav = r.stats.nav * factor;
            const pProf = r.stats.profit * factor;
            const pCashInfo = cashAmmo.byPortfolio.find(c => c.portfolioId === r.portfolio.id);
            const pCash = pCashInfo?.cashAmount ?? 0;
            const pCashPct = pCashInfo?.cashPct ?? 0;
            const pGold = pCashInfo?.goldAmount ?? 0;
            const pGoldPct = pCashInfo?.goldPct ?? 0;

            return (
              <button
                key={r.portfolio.id}
                onClick={() => onFocusPortfolio?.(r.portfolio.id)}
                className="w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition text-right"
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <i className="w-2 h-2 rounded-full shrink-0" style={{ background: r.portfolio.color }} />
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">{r.portfolio.name}</span>
                  {idx === 0 && portRows.length > 1 && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                  <span dir="ltr" className="text-[10px] font-black text-slate-400">{r.share.toFixed(0)}%</span>
                  {pCash > 0 && (
                    <span dir="ltr" className="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 shrink-0">
                      💵 {fmtCompact(pCash)} ({pCashPct.toFixed(0)}%)
                    </span>
                  )}
                  {pGold > 0 && (
                    <span dir="ltr" className="inline-flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded-md bg-gradient-to-l from-amber-400/20 to-yellow-400/15 text-amber-700 dark:text-amber-300 border border-amber-400/40 shrink-0">
                      <GoldBarIcon className="w-3 h-3" />
                      <span>{fmtCompact(pGold)} ({pGoldPct.toFixed(0)}%)</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span dir="ltr" className={cx('text-[10px] font-black px-1.5 py-0.5 rounded-md', pProf >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500')}>
                    {fmtSigned(pProf)}
                  </span>
                  <b dir="ltr" className="text-xs font-black tabular-nums text-slate-900 dark:text-white">
                    {fmt(pNav)}
                  </b>
                </div>
              </button>
            );
          })}
        </div>

        {/* ───────── الكاش + الذهب (Metallic Gold Reserve Highlight) ───────── */}
        <div className={cx('grid gap-2', cashAmmo.totalGold > 0 ? 'grid-cols-2' : 'grid-cols-1')}>
          {/* الكاش */}
          <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1 text-[11px] font-black text-slate-700 dark:text-slate-200">
                <Wallet className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>الكاش</span>
              </span>
              <div className="flex items-center gap-1.5">
                <span dir="ltr" className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 tabular-nums">
                  {cashAmmo.cashPct.toFixed(1)}%
                </span>
                {onOpenSnap && cashAmmo.totalGold === 0 && (
                  <button
                    type="button"
                    onClick={onOpenSnap}
                    className="text-[10px] text-slate-400 hover:text-sky-500 font-black transition"
                  >
                    تحديث ◂
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-1">
              <div dir="ltr" className="text-base sm:text-lg font-black tabular-nums text-slate-900 dark:text-white leading-tight">
                {fmt(cashAmmo.totalCash)} <span className="text-[9px] font-bold text-slate-400">ج.م</span>
              </div>
              {cashAmmo.totalGold === 0 && cashAmmo.targetCash15Amt > 0 && (
                <span dir="ltr" className="text-[10px] font-bold text-slate-400">
                  هدف 15%: +{fmtCompact(cashAmmo.targetCash15Amt)}
                </span>
              )}
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-slate-700/60 overflow-hidden flex" dir="ltr">
              <div
                className={cx(
                  'h-full rounded-full transition-all duration-700',
                  cashAmmo.cashPct < 5 ? 'bg-rose-500' : cashAmmo.cashPct < 15 ? 'bg-amber-500' : 'bg-sky-500'
                )}
                style={{ width: `${Math.min(100, Math.max(4, (cashAmmo.cashPct / 30) * 100))}%` }}
              />
            </div>
          </div>

          {/* الذهب (عنصر استثمار طويل مميز) */}
          {cashAmmo.totalGold > 0 && (
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-500/[0.15] via-yellow-400/[0.08] to-amber-600/[0.04] border border-amber-400/50 dark:border-amber-400/35 p-2.5 space-y-1.5 shadow-sm shadow-amber-500/10">
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[11px] font-black text-amber-700 dark:text-amber-300">
                  <GoldBarIcon className="w-4 h-4" />
                  <span>الذهب</span>
                </span>
                <span dir="ltr" className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-400/30 tabular-nums">
                  {cashAmmo.goldPct.toFixed(1)}%
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-1">
                <div dir="ltr" className="text-base sm:text-lg font-black tabular-nums text-amber-900 dark:text-amber-100 leading-tight">
                  {fmt(cashAmmo.totalGold)} <span className="text-[9px] font-bold text-amber-600/70 dark:text-amber-300/70">ج.م</span>
                </div>
                {cashAmmo.totalGoldGrams > 0 ? (
                  <span dir="ltr" className="text-[10px] font-black text-amber-700 dark:text-amber-300 tabular-nums">
                    {cashAmmo.totalGoldGrams} جم
                  </span>
                ) : onOpenSnap && (
                  <button
                    type="button"
                    onClick={onOpenSnap}
                    className="text-[9px] text-amber-600/80 dark:text-amber-300/80 hover:text-amber-500 font-black transition"
                  >
                    تحديث ◂
                  </button>
                )}
              </div>

              <div className="h-1.5 w-full rounded-full bg-amber-950/10 dark:bg-amber-950/40 overflow-hidden flex" dir="ltr">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 transition-all duration-700"
                  style={{ width: `${Math.min(100, Math.max(6, (cashAmmo.goldPct / 25) * 100))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* ───────── هيكل الملكية (Partner Split) ───────── */}
        {settings.partner.enabled && (
          <div className="rounded-2xl bg-purple-500/[0.04] border border-purple-500/15 p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black">
              <span className="flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
                <Users className="w-3 h-3" />
                <span>هيكل الملكية</span>
              </span>
              <span dir="ltr" className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                تغطية {ownership.coveragePct.toFixed(0)}%
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-right">
              <div className="bg-white/80 dark:bg-slate-800/60 rounded-xl p-1.5 border border-slate-200/50 dark:border-white/5">
                <div className="text-[9px] font-bold text-slate-400">حصتي ({ownership.mySharePct.toFixed(0)}%)</div>
                <div dir="ltr" className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {fmt(ownership.myNav)}
                </div>
              </div>
              <div className="bg-white/80 dark:bg-slate-800/60 rounded-xl p-1.5 border border-slate-200/50 dark:border-white/5">
                <div className="text-[9px] font-bold text-slate-400">{settings.partner.name} ({ownership.partnerSharePct.toFixed(0)}%)</div>
                <div dir="ltr" className="text-xs font-black text-purple-600 dark:text-purple-400 tabular-nums">
                  {fmt(ownership.partnerCap)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ───────── 2. معدلات النمو ومحاكاة السيناريوهات (2/3) ───────── */}
      <div className="lg:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4">
        {/* Top Header: Clean Title & Horizon Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-black text-slate-900 dark:text-white">معدلات النمو ومحاكاة العوائد</span>
          </div>

          {/* Time Horizon Segmented Buttons */}
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-black">
            {[
              { id: '6M', label: '6M' },
              { id: '1Y', label: '1Y' },
              { id: '2Y', label: '2Y' },
              { id: '3Y', label: '3Y' },
            ].map(h => (
              <button
                key={h.id}
                type="button"
                onClick={() => setHorizon(h.id as any)}
                className={cx(
                  'rounded-lg px-2.5 py-1 transition-all',
                  horizon === h.id
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                )}
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dual Core Grid: Realized Metrics VS Scenario Projection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {/* Column A: Realized Performance Metrics */}
          <div className="rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60 p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between text-[11px] font-black text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-indigo-500" />
                <span>الأداء المحقق</span>
              </span>
              <span dir="ltr" className="text-[10px] font-black text-slate-400">
                {stats?.days ?? 365} يوم
              </span>
            </div>

            {/* Metric 1: Monthly Realized Run-rate */}
            <div className="rounded-xl bg-white dark:bg-slate-800/80 p-2.5 border border-slate-200/50 dark:border-white/5 flex items-baseline justify-between">
              <div>
                <div className="text-[10px] font-bold text-slate-400">المتوسط الشهري</div>
                <div dir="ltr" className={cx('text-lg font-black tabular-nums mt-0.5', avgMonthlyGainEgp >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500')}>
                  {fmtSigned(avgMonthlyGainEgp)} <span className="text-[10px] font-bold text-slate-400">ج.م</span>
                </div>
              </div>
              <span dir="ltr" className={cx('font-black text-xs px-2 py-0.5 rounded-lg', (stats?.avgMonth ?? 0) >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500')}>
                {fmtPct(stats?.avgMonth ?? 0, 2)}
              </span>
            </div>

            {/* Metric 2: Realized CAGR & Doubling Time */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white dark:bg-slate-800/80 p-2.5 border border-slate-200/50 dark:border-white/5">
                <div className="text-[10px] font-bold text-slate-400">معدل النمو (CAGR)</div>
                <div dir="ltr" className="text-base font-black tabular-nums text-slate-900 dark:text-white mt-0.5 text-right">
                  +{effectiveCagr.toFixed(1)}%
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-800/80 p-2.5 border border-slate-200/50 dark:border-white/5">
                <div className="text-[10px] font-bold text-slate-400">دورة المضاعفة (2x)</div>
                <div className="text-base font-black tabular-nums text-amber-500 mt-0.5 flex items-baseline gap-1">
                  <span dir="ltr">{yearsToDouble.toFixed(1)}</span>
                  <span className="text-xs font-bold text-slate-400">سنوات</span>
                </div>
              </div>
            </div>

            {/* Consistency Strip */}
            <div className="rounded-xl bg-white dark:bg-slate-800/80 border border-slate-200/60 dark:border-white/5 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[10px] font-black">
                <span className="text-slate-600 dark:text-slate-300">
                  الاتساق الكلي: <b dir="ltr" className="text-emerald-500">{overallWinRate}%</b> <span className="text-slate-400 font-bold">({allWinningMonths}/{totalMonthsCount})</span>
                </span>
                {yearMonths.length > 0 && (
                  <span className="text-slate-500 dark:text-slate-400">
                    {currentYear}: <b dir="ltr" className="text-emerald-500">{yearWinRate}%</b> <span className="text-slate-400 font-bold">({yearWinningMonths}/{yearMonths.length})</span>
                  </span>
                )}
              </div>

              {yearMonths.length > 0 && (
                <div className="flex items-center gap-1 w-full" dir="ltr">
                  {yearMonths.map(m => {
                    const win = m.gain >= 0;
                    const monthIdx = Number(m.key.slice(5, 7)) - 1;
                    const mName = MONTHS_EN[monthIdx] || m.key;
                    return (
                      <div
                        key={m.key}
                        className={cx(
                          'flex-1 h-1.5 rounded-full transition-all duration-300',
                          win ? 'bg-emerald-500' : 'bg-rose-500/80'
                        )}
                        title={`${mName} ${currentYear}: ${fmtPct(m.pct)} (${fmtSigned(m.gain)} ج.م)`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Column B: Scenario Simulator */}
          <div className="rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800/60 p-3.5 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between text-[11px] font-black mb-2">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <Target className="w-3.5 h-3.5 text-emerald-500" />
                  <span>سيناريو العائد السنوي</span>
                </span>
                <span dir="ltr" className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {customRate}%
                </span>
              </div>

              {/* Clean Rate Presets */}
              <div className="grid grid-cols-4 gap-1.5 mb-2.5" dir="ltr">
                {[
                  { label: '15%', rate: 15 },
                  { label: `${Math.round(effectiveCagr > 0 ? effectiveCagr : 22)}% (الفعلي)`, rate: Math.round(effectiveCagr > 0 ? effectiveCagr : 22) },
                  { label: '32%', rate: 32 },
                  { label: '45%', rate: 45 },
                ].map(p => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setCustomRate(p.rate)}
                    className={cx(
                      'py-1 px-1.5 rounded-lg text-[10px] font-black transition-all text-center tabular-nums',
                      customRate === p.rate
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-white/5 hover:border-emerald-500/40'
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Slider Input */}
              <div className="px-1">
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={1}
                  value={customRate}
                  onChange={e => setCustomRate(Number(e.target.value))}
                  className="w-full accent-emerald-500 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            {/* Projection Output Card */}
            <div className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-white/5 p-3">
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                <span>القيمة المتوقعة ({horizonLabel})</span>
                <span dir="ltr" className="text-emerald-500 font-black">
                  +{projectedGainPct.toFixed(1)}%
                </span>
              </div>

              <div dir="ltr" className="text-2xl font-black tabular-nums text-slate-900 dark:text-white mt-0.5 text-right">
                {fmt(futureNav)} <span className="text-xs font-bold text-slate-400">ج.م</span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 mt-2 border-t border-slate-100 dark:border-white/5 text-[10px] font-bold">
                <div>
                  <span className="text-slate-400 block">العائد المتوقع</span>
                  <b dir="ltr" className="text-emerald-500 font-black tabular-nums text-xs">
                    +{fmt(projectedGain)}
                  </b>
                </div>
                <div>
                  <span className="text-slate-400 block">المتوسط الشهري</span>
                  <b dir="ltr" className="text-teal-600 dark:text-teal-400 font-black tabular-nums text-xs">
                    +{fmt(projectedMonthlyGain)}
                  </b>
                </div>
              </div>

              {settings.partner.enabled && (
                <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-white/5 text-[10px] font-bold text-slate-500 flex items-center justify-between">
                  <span>حصتي الصافية:</span>
                  <b dir="ltr" className="font-black text-purple-600 dark:text-purple-400 tabular-nums">
                    {fmt(projectedOwnership.myFutureNav)} ({projectedOwnership.myFutureSharePct.toFixed(0)}%)
                  </b>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function KpiGrid({ stats, pts, scopeIds }: { stats: Stats; pts?: Point[]; scopeIds?: string[] }) {
  const { settings, cashflows } = useVault();
  const s = stats;

  // 1. الحساب الدقيق للقمة التاريخية الحقيقية والهبوط اللحظي الحالي
  const peakPt = useMemo(() => (pts && pts.length ? pts.reduce((max, p) => (p.nav > max.nav ? p : max), pts[0]) : null), [pts]);
  const peakNav = useMemo(() => {
    if (peakPt && peakPt.nav > 0) return peakPt.nav;
    if (s.maxDD < -0.5 && s.nav > 0) return s.nav / (1 + s.maxDD / 100);
    return s.nav;
  }, [peakPt, s.maxDD, s.nav]);

  const currentNav = s.nav;
  const currentDdAmt = Math.max(0, peakNav - currentNav);
  const currentDdPct = peakNav > 0 ? ((currentNav - peakNav) / peakNav) * 100 : 0;
  const recoveryAmt = currentDdAmt;
  const recoveryPct = currentNav > 0 ? (currentDdAmt / currentNav) * 100 : 0;
  const absCurrentDD = Math.abs(currentDdPct);
  const absMaxDD = Math.abs(s.maxDD);

  // حالة المخاطر المختصرة
  const ddStatus = absCurrentDD < 1
    ? { text: 'القمة 🏆', color: 'text-emerald-500', bg: 'bg-emerald-500/10' }
    : absCurrentDD <= 10
      ? { text: 'آمن', color: 'text-emerald-500', bg: 'bg-emerald-500/10' }
      : absCurrentDD <= 20
        ? { text: 'تصحيح', color: 'text-amber-500', bg: 'bg-amber-500/10' }
        : { text: 'تراجع حاد', color: 'text-rose-500', bg: 'bg-rose-500/10' };

  const cushionPct = s.netDeposits > 0 ? (s.profit / s.netDeposits) * 100 : 0;

  const riskEfficiency = useMemo(() => {
    if (!s.vol || s.vol <= 0 || s.avgMonth === null) return null;
    return s.avgMonth / s.vol;
  }, [s.vol, s.avgMonth]);

  const withdrawn = useMemo(() => {
    const scopedFlows = scopeIds && scopeIds.length ? cashflows.filter(f => scopeIds.includes(f.portfolioId)) : cashflows;
    return computeWithdrawnProfits(scopedFlows, s.profit);
  }, [cashflows, scopeIds, s.profit]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. Risk & Drawdown Cockpit */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 p-5 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center">
              <ShieldAlert className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-black text-slate-800 dark:text-slate-100">المخاطر والهبوط</h3>
          </div>
          <span className={cx('text-[10px] font-black px-2 py-0.5 rounded-lg', ddStatus.bg, ddStatus.color)}>
            {ddStatus.text}
          </span>
        </div>

        {/* Drawdown & Recovery Gauge */}
        <div className="bg-slate-50/90 dark:bg-slate-800/50 rounded-2xl p-3.5 space-y-2.5 border border-slate-200/60 dark:border-slate-800">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[10px] font-bold text-slate-400">الهبوط الحالي (Drawdown)</span>
              <div dir="ltr" className="text-xl font-black text-rose-500 tabular-nums mt-0.5">
                {currentDdPct === 0 ? '0.0%' : `${currentDdPct.toFixed(1)}%`}
                {currentDdAmt > 0 && (
                  <span className="text-[11px] font-bold text-slate-400 ml-1.5">
                    ({fmtSigned(-currentDdAmt)})
                  </span>
                )}
              </div>
            </div>
            <div className="text-left">
              <span className="text-[10px] font-bold text-slate-400">أقصى هبوط (Max DD)</span>
              <div dir="ltr" className="text-sm font-black text-slate-700 dark:text-slate-300 tabular-nums mt-0.5">
                {s.maxDD === 0 ? '0.0%' : `${s.maxDD.toFixed(1)}%`}
              </div>
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-hidden flex" dir="ltr">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-amber-500 to-rose-500 transition-all duration-700"
              style={{ width: `${Math.min(100, Math.max(3, (absCurrentDD / Math.max(absMaxDD, 25)) * 100))}%` }}
            />
          </div>

          {currentDdAmt > 0 && (
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/40">
              <span>للقمة ({fmtCompact(peakNav)}):</span>
              <b dir="ltr" className="font-black text-amber-500 tabular-nums">
                +{fmt(recoveryAmt)} (+{recoveryPct.toFixed(1)}%)
              </b>
            </div>
          )}
        </div>

        {/* 3 Institutional Risk Metrics (Zero 3rd-line fluff) */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">هامش الأمان</div>
            <div dir="ltr" className={cx('text-sm font-black tabular-nums mt-1', s.profit >= 0 ? 'text-emerald-500' : 'text-rose-500')}>
              {s.profit >= 0 ? `+${fmtCompact(s.profit)}` : fmtCompact(s.profit)}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5 tabular-nums">
              {s.profit >= 0 ? `+${cushionPct.toFixed(0)}%` : `${cushionPct.toFixed(0)}%`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">Profit Factor</div>
            <div dir="ltr" className="text-sm font-black text-slate-800 dark:text-slate-100 tabular-nums mt-1">
              {s.profitFactor === null ? '—' : s.profitFactor === Infinity ? '∞' : s.profitFactor.toFixed(2)}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5">
              PF Ratio
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">التذبذب (Vol)</div>
            <div dir="ltr" className="text-sm font-black text-slate-800 dark:text-slate-100 tabular-nums mt-1">
              {s.vol === null ? '—' : `±${s.vol.toFixed(1)}%`}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5 tabular-nums">
              {riskEfficiency !== null ? `${riskEfficiency.toFixed(1)}x Sharpe` : 'Monthly'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Withdrawn Profits & Reinvestment Cockpit */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 p-5 shadow-sm flex flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-purple-500/10 text-purple-500 flex items-center justify-center">
              <RotateCcw className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-black text-slate-800 dark:text-slate-100">الأرباح المسحوبة والتراكم</h3>
          </div>
          <span dir="ltr" className={cx(
            'text-[10px] font-black px-2 py-0.5 rounded-lg tabular-nums',
            withdrawn.reinvestmentRatePct >= 70
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
          )}>
            {withdrawn.reinvestmentRatePct.toFixed(0)}% Reinvested
          </span>
        </div>

        {/* Main Dual Gauge: Reinvested vs Withdrawn */}
        <div className="bg-slate-50/90 dark:bg-slate-800/50 rounded-2xl p-3.5 space-y-2.5 border border-slate-200/60 dark:border-slate-800">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[10px] font-bold text-slate-400">الأرباح المسحوبة</span>
              <div dir="ltr" className="text-xl font-black text-purple-600 dark:text-purple-400 tabular-nums mt-0.5">
                {fmt(withdrawn.totalWithdrawn)} <span className="text-[10px] font-bold text-slate-400">ج.م</span>
              </div>
            </div>
            <div className="text-left">
              <span className="text-[10px] font-bold text-slate-400">المعاد استثماره</span>
              <div dir="ltr" className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                {fmt(withdrawn.reinvestedProfit)}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-hidden flex" dir="ltr">
              <div
                className="h-full bg-emerald-500 transition-all duration-700"
                style={{ width: `${withdrawn.reinvestmentRatePct}%` }}
              />
              <div
                className="h-full bg-purple-500 transition-all duration-700"
                style={{ width: `${100 - withdrawn.reinvestmentRatePct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-400" dir="ltr">
              <span>{withdrawn.reinvestmentRatePct.toFixed(0)}% تراكم</span>
              <span>{withdrawn.withdrawnRatePct.toFixed(0)}% مسحوب</span>
            </div>
          </div>

          {withdrawn.totalDividends > 0 && (
            <div className="flex items-center justify-between text-[10px] font-bold text-amber-600 dark:text-amber-400 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/40">
              <span className="flex items-center gap-1">
                <span>🎁 كوبونات الأسهم:</span>
                {withdrawn.reinvestedDividends > 0 && withdrawn.withdrawnDividends > 0 && (
                  <span className="text-[9px] text-slate-400 font-semibold">
                    (معاد {fmtCompact(withdrawn.reinvestedDividends)} · مسحوب {fmtCompact(withdrawn.withdrawnDividends)})
                  </span>
                )}
              </span>
              <b dir="ltr" className="font-black tabular-nums">
                +{fmt(withdrawn.totalDividends)} ج.م
              </b>
            </div>
          )}

          {withdrawn.visaObligations > 0 && (
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-500 pt-1.5 border-t border-slate-200/60 dark:border-slate-700/40">
              <span>التزامات مسددة (فيزا):</span>
              <b dir="ltr" className="font-black text-slate-700 dark:text-slate-300 tabular-nums">
                {fmt(withdrawn.visaObligations)}
              </b>
            </div>
          )}
        </div>

        {/* 3 Breakdown Metrics (Zero 3rd-line fluff) */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">مسحوباتي</div>
            <div dir="ltr" className="text-sm font-black text-indigo-600 dark:text-indigo-400 tabular-nums mt-1">
              {fmtCompact(withdrawn.myWithdrawn)}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5 tabular-nums">
              {withdrawn.totalWithdrawn > 0 ? `${Math.round((withdrawn.myWithdrawn / withdrawn.totalWithdrawn) * 100)}%` : '0%'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">مسحوبات {settings.partner?.name || 'الشريك'}</div>
            <div dir="ltr" className="text-sm font-black text-purple-600 dark:text-purple-400 tabular-nums mt-1">
              {fmtCompact(withdrawn.partnerWithdrawn)}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5 tabular-nums">
              {withdrawn.totalWithdrawn > 0 ? `${Math.round((withdrawn.partnerWithdrawn / withdrawn.totalWithdrawn) * 100)}%` : '0%'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/60 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-2.5 text-center">
            <div className="text-[10px] font-bold text-slate-400 truncate">إضافات الرأسمال</div>
            <div dir="ltr" className="text-sm font-black text-teal-600 dark:text-teal-400 tabular-nums mt-1">
              +{fmtCompact(withdrawn.capitalAdditionsMine + withdrawn.capitalAdditionsPartner)}
            </div>
            <div dir="ltr" className="text-[9px] font-bold text-slate-400 mt-0.5">
              Capital In
            </div>
          </div>
        </div>
      </div>

      {/* 3. Monthly Performance Cockpit */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/80 p-5 shadow-sm flex flex-col justify-between gap-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <h3 className="text-xs font-black text-slate-800 dark:text-slate-100">الأداء الشهري</h3>
          </div>

          {s.streak !== 0 && (
            <span className={cx('text-[10px] font-black px-2 py-0.5 rounded-lg flex items-center gap-1', s.streak > 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500')}>
              <Flame className="w-3 h-3" />
              <span dir="ltr">{s.streak > 0 ? `+${s.streak}M` : `${s.streak}M`}</span>
            </span>
          )}
        </div>

        {/* Win Rate & Monthly Summary */}
        <div className="flex items-center justify-between gap-4 bg-slate-50/90 dark:bg-slate-800/50 rounded-2xl px-3.5 py-2.5 border border-slate-200/60 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Ring value={s.winRate ?? 0} color={s.winRate && s.winRate >= 50 ? '#10b981' : '#f43f5e'} size={42}>
              {s.winRate === null ? '—' : `${s.winRate.toFixed(0)}%`}
            </Ring>
            <div>
              <div className="text-xs font-black text-slate-800 dark:text-slate-100">نسبة الفوز</div>
              <div dir="ltr" className="text-[10px] font-bold text-slate-400 tabular-nums">
                {s.months.filter(m => m.gain >= 0).length} / {s.months.length} M
              </div>
            </div>
          </div>

          <div className="text-left border-r border-slate-200 dark:border-slate-700 pr-3.5">
            <div className="text-[10px] font-bold text-slate-400">المتوسط</div>
            <div dir="ltr" className={cx('text-base font-black tabular-nums', s.avgMonth !== null && tone(s.avgMonth))}>
              {s.avgMonth === null ? '—' : fmtPct(s.avgMonth)}
            </div>
          </div>
        </div>

        {/* Monthly Heatmap Compact Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {s.months.length === 0 ? (
            <p className="col-span-3 text-center text-xs font-bold text-slate-400 py-3">لا توجد أشهر مكتملة</p>
          ) : (
            s.months.slice(-9).map(m => {
              const isGain = m.gain >= 0;
              return (
                <div
                  key={m.key}
                  className={cx(
                    'flex items-center justify-between px-2 py-1.5 rounded-xl border text-xs font-bold transition-all',
                    isGain
                      ? 'border-emerald-500/20 bg-emerald-500/[0.05] text-emerald-600 dark:text-emerald-400'
                      : 'border-rose-500/20 bg-rose-500/[0.05] text-rose-600 dark:text-rose-400'
                  )}
                >
                  <span className="text-[10px] font-black text-slate-700 dark:text-slate-200 truncate">{monthLabel(m.key).split(' ')[0]}</span>
                  <div className="text-left shrink-0">
                    <span dir="ltr" className="font-black tabular-nums block text-[10px] leading-tight">{fmtPct(m.pct, 1)}</span>
                    <span dir="ltr" className="text-[9px] font-bold opacity-75 block leading-tight tabular-nums">{fmtCompact(m.gain)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Best vs Worst Comparison */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/60">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-bold text-slate-400">الأفضل:</span>
            <b dir="ltr" className="font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {s.best ? `${MONTHS_EN[+s.best.key.slice(5, 7) - 1]} (${fmtPct(s.best.pct, 1)})` : '—'}
            </b>
          </div>

          <div className="flex items-center justify-between text-[10px] border-r border-slate-100 dark:border-slate-800 pr-2">
            <span className="font-bold text-slate-400">الأضعف:</span>
            <b dir="ltr" className="font-black text-rose-500 tabular-nums">
              {s.worst ? `${MONTHS_EN[+s.worst.key.slice(5, 7) - 1]} (${fmtPct(s.worst.pct, 1)})` : '—'}
            </b>
          </div>
        </div>
      </div>
    </div>
  );
}
