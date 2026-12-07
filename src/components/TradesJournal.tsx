import { useState, useMemo, useEffect, memo } from 'react';
import {
  Plus,
  Search,
  ShieldAlert,
  X,
  PenTool,
  LineChart,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  Trash2,
  Layers,
  Sparkles,
  LayoutGrid,
  Table as TableIcon,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Building2,
  Factory,
  FlaskConical,
  Cpu,
  Flame,
  Utensils,
  Activity,
  Truck,
  Car,
  Landmark,
  Briefcase,
  Boxes,
  RefreshCw,
  Moon
} from 'lucide-react';
import NewTradeForm from './NewTradeForm';
import ActiveTrades from './ActiveTrades';
import PortfolioSummary from './PortfolioSummary';
import TransactionFormModal from './TransactionFormModal';
import BatchPriceModal from './BatchPriceModal';
import EODReviewModal from './EODReviewModal';
import { useTrades, type TickerPosition } from '../context/TradeContext';
import { useLang } from '../context/LanguageContext';
import { computePositionMetrics, formatEGP, computeDominantPortfolio } from '../utils/calculations';
import { loadCachedLiveQuotes } from '../utils/egxLivePrices';
import { getStockBySymbol } from '../data/egxStocks';

// Helper to get sector icon and styling
function getSectorInfo(sectorName?: string) {
  switch (sectorName) {
    case 'بنوك':
    case 'البنوك':
      return { Icon: Landmark, label: 'بنوك', badgeClass: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800', gradientClass: 'bg-gradient-to-r from-sky-400 to-blue-500' };
    case 'خدمات مالية':
    case 'الخدمات المالية':
    case 'استثمار':
      return { Icon: Briefcase, label: 'خدمات مالية', badgeClass: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800', gradientClass: 'bg-gradient-to-r from-indigo-400 to-violet-500' };
    case 'عقارات':
    case 'العقارات':
    case 'عقارات وسياحة':
    case 'مقاولات':
      return { Icon: Building2, label: 'عقارات', badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800', gradientClass: 'bg-gradient-to-r from-amber-400 to-orange-500' };
    case 'صناعي':
    case 'الصناعة':
    case 'مواد أساسية':
    case 'الموارد الأساسية':
    case 'منسوجات':
      return { Icon: Factory, label: sectorName || 'صناعة ومواد', badgeClass: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800', gradientClass: 'bg-gradient-to-r from-orange-400 to-red-500' };
    case 'كيماويات':
    case 'البتروكيماويات':
      return { Icon: FlaskConical, label: 'كيماويات وأسمدة', badgeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800', gradientClass: 'bg-gradient-to-r from-emerald-400 to-teal-500' };
    case 'تكنولوجيا':
    case 'اتصالات':
      return { Icon: Cpu, label: 'تكنولوجيا', badgeClass: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800', gradientClass: 'bg-gradient-to-r from-cyan-400 to-sky-500' };
    case 'طاقة وبترول':
      return { Icon: Flame, label: 'طاقة وبترول', badgeClass: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800', gradientClass: 'bg-gradient-to-r from-rose-400 to-pink-500' };
    case 'أغذية ومشروبات':
    case 'أغذية':
      return { Icon: Utensils, label: 'أغذية ومشروبات', badgeClass: 'bg-lime-50 dark:bg-lime-950/60 text-lime-700 dark:text-lime-300 border-lime-200 dark:border-lime-800', gradientClass: 'bg-gradient-to-r from-lime-400 to-green-500' };
    case 'رعاية صحية':
    case 'أدوية':
      return { Icon: Activity, label: 'أدوية وصحة', badgeClass: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800', gradientClass: 'bg-gradient-to-r from-teal-400 to-emerald-500' };
    case 'نقل وشحن':
      return { Icon: Truck, label: 'نقل ولوجستيات', badgeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800', gradientClass: 'bg-gradient-to-r from-blue-400 to-indigo-500' };
    case 'سيارات':
      return { Icon: Car, label: 'سيارات', badgeClass: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800', gradientClass: 'bg-gradient-to-r from-purple-400 to-fuchsia-500' };
    default:
      return { Icon: Boxes, label: sectorName || 'سوق المال', badgeClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700', gradientClass: 'bg-gradient-to-r from-slate-400 to-gray-500' };
  }
}

function Modal({ isOpen, onClose, children, title, maxWidth = 'max-w-3xl' }: {
  isOpen: boolean; onClose: () => void; children: React.ReactNode; title: string; maxWidth?: string;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" dir="rtl">
      <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose}></div>
      <div className={`w-full ${maxWidth} max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl relative z-10 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900`}
      >
        {/* Modal Header */}
        <div className="sticky top-0 z-20 px-6 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div>
            <h2 className="text-lg font-black text-slate-900 dark:text-white">{title}</h2>
            <div className="w-20 h-0.5 bg-blue-500/40 mt-1 rounded-full"></div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-xl transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export default memo(function TradesJournal({
  draftTrade,
  isNewTradeOpen,
  setIsNewTradeOpen,
  activeTradeIdProp,
  onCloseActiveTrade
}: {
  draftTrade: any;
  isNewTradeOpen: boolean;
  setIsNewTradeOpen: (v: boolean) => void;
  activeTradeIdProp?: string | null;
  onCloseActiveTrade?: () => void;
}) {
  const { positions, deletePosition, deleteTransaction, capitalInvestment, capitalSpeculation, syncLiveMarketPrices } = useTrades();
  const [syncingLive, setSyncingLive] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handleLiveSync = async () => {
    if (syncingLive) return;
    setSyncingLive(true);
    setSyncNotice(null);
    try {
      const res = await syncLiveMarketPrices();
      setSyncNotice(`تم تحديث ${res.updated} من ${res.total} سهم + ATR/RSI`);
      setTimeout(() => setSyncNotice(null), 4000);
    } catch {
      setSyncNotice('تعذر الاتصال بالبورصة حالياً');
      setTimeout(() => setSyncNotice(null), 4000);
    } finally {
      setSyncingLive(false);
    }
  };

  const { dir, t } = useLang();
  const [viewMode, setViewMode] = useState<'cards' | 'table'>(() => {
    return (localStorage.getItem('egx_trades_view') as 'cards' | 'table') || 'cards';
  });

  const handleSetViewMode = (mode: 'cards' | 'table') => {
    setViewMode(mode);
    localStorage.setItem('egx_trades_view', mode);
  };

  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(activeTradeIdProp || null);
  const [editingTrade, setEditingTrade] = useState<any>(null);
  const [expandedPositionId, setExpandedPositionId] = useState<string | null>(null);

  useEffect(() => {
    if (activeTradeIdProp) {
      setSelectedTradeId(activeTradeIdProp);
    }
  }, [activeTradeIdProp]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'closed' | 'all' | 'won' | 'lost' | 'ruleBreaker'>('active');
  const [txModal, setTxModal] = useState<{ 
    pos: TickerPosition; 
    type: 'buy' | 'sell' | 'dividend' | 'split' | 'bonus'; 
    shares?: string;
    price?: string;
    note?: string;
  } | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [isBatchPriceOpen, setIsBatchPriceOpen] = useState(false);
  const [isEODOpen, setIsEODOpen] = useState(false);

  // Filtered positions
  const filteredPositions = useMemo(() => {
    return positions.filter(pos => {
      const metrics = computePositionMetrics(pos);
      const isActive = pos.status === 'active' && metrics.openShares > 0;
      const isClosed = !isActive && (pos.status === 'closed' || metrics.isFullyClosed || metrics.openShares === 0);
      const isWon = metrics.netRealizedPnL > 0 && isClosed;
      const isLost = metrics.netRealizedPnL < 0 && isClosed;
      const isRuleBreaker = pos.journal?.isRuleBreaker;

      // Status filter
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'closed' && !isClosed) return false;
      if (statusFilter === 'won' && !isWon) return false;
      if (statusFilter === 'lost' && !isLost) return false;
      if (statusFilter === 'ruleBreaker' && !isRuleBreaker) return false;

      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const stockInfo = getStockBySymbol(pos.symbol);
        const symbolMatch = (pos.symbol || '').toLowerCase().includes(query);
        const nameMatch = (stockInfo?.nameAr || '').toLowerCase().includes(query) || (stockInfo?.nameEn || '').toLowerCase().includes(query);
        const sectorMatch = (stockInfo?.sector || '').toLowerCase().includes(query);
        const strategyMatch = (pos.plan?.strategy || pos.plan?.makerPlan || '').toLowerCase().includes(query);
        const tagsMatch = (pos.journal?.tags || []).some(t => t.toLowerCase().includes(query));
        const notesMatch = (pos.journal?.lessonLearned || pos.journal?.mistake || '').toLowerCase().includes(query);

        if (!symbolMatch && !nameMatch && !sectorMatch && !strategyMatch && !tagsMatch && !notesMatch) return false;
      }

      return true;
    });
  }, [positions, statusFilter, searchQuery]);

  // If a stock is currently open for detail management
  if (selectedTradeId) {
    const activeOpenPositions = positions.filter(p => computePositionMetrics(p).openShares > 0 && p.status === 'active');
    const availablePositionsToSwitch = activeOpenPositions.length > 0 ? activeOpenPositions : positions;
    const currentIndex = availablePositionsToSwitch.findIndex(p => p.id === selectedTradeId);
    
    const handlePrev = () => {
      if (currentIndex > 0) {
        setSelectedTradeId(availablePositionsToSwitch[currentIndex - 1].id);
      } else if (availablePositionsToSwitch.length > 0) {
        setSelectedTradeId(availablePositionsToSwitch[availablePositionsToSwitch.length - 1].id);
      }
    };

    const handleNext = () => {
      if (currentIndex < availablePositionsToSwitch.length - 1) {
        setSelectedTradeId(availablePositionsToSwitch[currentIndex + 1].id);
      } else if (availablePositionsToSwitch.length > 0) {
        setSelectedTradeId(availablePositionsToSwitch[0].id);
      }
    };

    return (
      <div className="w-full space-y-4 animate-in slide-in-from-right-4 duration-300" dir="rtl">
        {/* Modern Header with Stock Switcher Bar & Back Button */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
          
          {/* Right: Title & Back Button */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setSelectedTradeId(null);
                onCloseActiveTrade?.();
              }}
              className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-black transition-all shadow-sm shrink-0"
              title="العودة لقائمة الصفقات"
            >
              <ArrowRight className="w-4 h-4" />
              العودة للسجل
            </button>

            <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block"></div>

            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 truncate">
              <LineChart className="w-5 h-5 text-blue-600 dark:text-blue-500 shrink-0" />
              تفاصيل الصفقة وإدارة المركز المالي
            </h2>
          </div>

          {/* Left: Quick Stock Switcher Pills & Arrows */}
          {availablePositionsToSwitch.length > 1 && (
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-800/80 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 overflow-x-auto self-stretch sm:self-auto justify-between sm:justify-start">
              {/* Prev Arrow */}
              <button
                onClick={handlePrev}
                className="p-1.5 hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl transition-all shadow-xs shrink-0"
                title="السهم السابق"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Stock Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-[260px] sm:max-w-md scrollbar-none">
                {availablePositionsToSwitch.map(pos => {
                  const isCurrent = pos.id === selectedTradeId;
                  const m = computePositionMetrics(pos);
                  const isProfit = m.netUnrealizedPnL >= 0;
                  return (
                    <button
                      key={pos.id}
                      onClick={() => setSelectedTradeId(pos.id)}
                      className={`px-3 py-1 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shrink-0 ${
                        isCurrent
                          ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/30'
                          : 'bg-white dark:bg-slate-900/90 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/50'
                      }`}
                    >
                      <span dir="ltr">{pos.symbol}</span>
                      <span className={`w-2 h-2 rounded-full ${isProfit ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                    </button>
                  );
                })}
              </div>

              {/* Next Arrow */}
              <button
                onClick={handleNext}
                className="p-1.5 hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-xl transition-all shadow-xs shrink-0"
                title="السهم التالي"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <ActiveTrades
          tradeId={selectedTradeId}
          onClose={() => {
            setSelectedTradeId(null);
            onCloseActiveTrade?.();
          }}
        />

        <TransactionFormModal
          isOpen={!!txModal}
          onClose={() => setTxModal(null)}
          position={txModal?.pos || null}
          defaultType={txModal?.type}
        />
      </div>
    );
  }

  return (
    <div className="w-full space-y-5" dir={dir}>

      {/* Aggregated portfolio performance */}
      <PortfolioSummary onSelectTrade={(id) => setSelectedTradeId(id)} />

      {/* Header Controls & Filters */}
      <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 p-4 rounded-3xl shadow-sm">

        {/* Left/Main Filter Area */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1 flex-wrap">

          {/* Status Tabs */}
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800/90 rounded-2xl overflow-x-auto border border-slate-200/60 dark:border-slate-700/50">
            <button
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap ${statusFilter === 'active'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white'
                }`}
            >
              <span className="w-2 h-2 rounded-full bg-blue-300 animate-pulse"></span>
              {t('Active', 'نشطة')} ({positions.filter(p => computePositionMetrics(p).openShares > 0 && p.status === 'active').length})
            </button>
            <button
              onClick={() => setStatusFilter('closed')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap ${statusFilter === 'closed'
                  ? 'bg-slate-900 dark:bg-slate-700 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white'
                }`}
            >
              {t('Closed', 'مغلقة')} ({positions.filter(p => {
                const m = computePositionMetrics(p);
                return !(p.status === 'active' && m.openShares > 0);
              }).length})
            </button>
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap ${statusFilter === 'all'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white'
                }`}
            >
              {t('All', 'الكل')} ({positions.length})
            </button>
            <button
              onClick={() => setStatusFilter('won')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap ${statusFilter === 'won'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white'
                }`}
            >
              {t('Wins ✓', 'أرباح ✓')}
            </button>
            <button
              onClick={() => setStatusFilter('lost')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap ${statusFilter === 'lost'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white'
                }`}
            >
              {t('Losses ✕', 'خسائر ✕')}
            </button>
            <button
              onClick={() => setStatusFilter('ruleBreaker')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1 whitespace-nowrap ${statusFilter === 'ruleBreaker'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-amber-600 dark:text-amber-400 hover:text-amber-700'
                }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {t('Violations ⚠️', 'مخالفات ⚠️')}
            </button>
          </div>

          {/* Search Input */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={t('Search symbol, company, sector, strategy...', 'ابحث بالرمز، اسم الشركة، القطاع، الاستراتيجية...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl py-2 pr-9 pl-3 text-xs font-bold text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 transition-all shadow-sm"
            />
          </div>
        </div>

        {/* Right Actions: View Toggle + New Trade */}
        <div className="flex items-center gap-2.5">
          {/* View Switcher (Cards vs Table) */}
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800/90 rounded-2xl border border-slate-200/60 dark:border-slate-700/50">
            <button
              onClick={() => handleSetViewMode('cards')}
              className={`p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-black ${viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              title={t('Smart Cards View', 'عرض الكروت الذكية')}
            >
              <LayoutGrid className="w-4 h-4" />
              <span className="hidden md:inline">{t('Cards', 'كروت')}</span>
            </button>
            <button
              onClick={() => handleSetViewMode('table')}
              className={`p-2 rounded-xl transition-all flex items-center gap-1.5 text-xs font-black ${viewMode === 'table'
                  ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              title={t('Table View', 'عرض الجدول المالي الاحترافي')}
            >
              <TableIcon className="w-4 h-4" />
              <span className="hidden md:inline">{t('Table', 'جدول')}</span>
            </button>
          </div>

          {/* Evening Review Button */}
          <button
            onClick={() => setIsEODOpen(true)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white font-black px-3.5 py-2.5 rounded-2xl shadow-md shadow-indigo-500/20 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-1.5 text-xs whitespace-nowrap"
            title={t('Evening Review & Discipline Check', 'المراجعة المسائية وتحديث الأسعار وتقييم الانضباط اليومي')}
          >
            <Moon className="w-3.5 h-3.5 text-amber-300 fill-current" />
            <span className="hidden sm:inline">{t('Evening Review', 'المراجعة المسائية')}</span>
          </button>

          {/* Free One-Click Live EGX Price + ATR + RSI Sync */}
          <button
            onClick={handleLiveSync}
            disabled={syncingLive}
            className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-black px-3.5 py-2.5 rounded-2xl border border-emerald-500/30 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-1.5 text-xs whitespace-nowrap shadow-xs disabled:opacity-60"
            title={t('Live EGX Prices + ATR + RSI Sync', 'تحديث الأسعار اللحظية و ATR و RSI والوقف المتحرك مباشرة من البورصة المصرية')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
            <span>{syncingLive ? t('Syncing...', 'جاري التحديث...') : syncNotice ? syncNotice : t('Live Sync ⚡', 'تحديث مباشر ⚡')}</span>
          </button>

          {/* Batch Price Updater Button */}
          <button
            onClick={() => setIsBatchPriceOpen(true)}
            className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-black px-3 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-1.5 text-xs whitespace-nowrap shadow-xs"
            title={t('Manual Batch Price Edit', 'تعديل الأسعار يدوياً دفعة واحدة')}
          >
            <PenTool className="w-3.5 h-3.5 text-blue-500" />
            <span className="hidden xl:inline">{t('Manual Edit', 'تعديل يدوي')}</span>
          </button>

          {/* New Trade Button */}
          <button
            onClick={() => { setEditingTrade(null); setIsNewTradeOpen(true); }}
            className="flex-1 sm:flex-none bg-gradient-to-l from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white font-black px-4 sm:px-5 py-2.5 rounded-2xl shadow-md shadow-blue-500/20 hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2 text-xs whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('New Trade', 'صفقة جديدة')}</span>
          </button>
        </div>
      </div>

      {/* No positions state */}
      {filteredPositions.length === 0 ? (
        <div className="bg-white/90 dark:bg-slate-900/90 rounded-3xl p-16 text-center border border-slate-200 dark:border-slate-800 shadow-sm">
          <Layers className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="font-handwriting text-2xl text-slate-500 dark:text-slate-400">لا توجد صفقات تطابق هذا الاختيار...</p>
          <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
            سجل صفقاتك وتابع مراكزك المالية بدقة متناهية!
          </p>
        </div>
      ) : viewMode === 'cards' ? (
        /* ========================================================
           VIEW 1: SMART GRID CARDS (Compact Icons)
           ======================================================== */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 xl:gap-5">
          {filteredPositions.map((pos) => {
            const metrics = computePositionMetrics(pos);
            const stockInfo = getStockBySymbol(pos.symbol);
            const sectorInfo = getSectorInfo(stockInfo?.sector || (pos.plan as any)?.sector);
            const SectorIcon = sectorInfo.Icon;
            const isRuleBreaker = pos.journal?.isRuleBreaker;

            return (
              <div
                key={pos.id}
                onClick={() => setSelectedTradeId(pos.id)}
                className={`bg-white dark:bg-slate-900 rounded-3xl border transition-all duration-300 shadow-sm hover:shadow-xl hover:-translate-y-1 overflow-hidden cursor-pointer flex flex-col relative group ${metrics.isOpen
                    ? 'border-blue-200/90 dark:border-blue-900/60 hover:border-blue-400 dark:hover:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 opacity-90 hover:opacity-100 hover:border-slate-400'
                  }`}
              >
                {/* Status Indicator Bar at the Top */}
                <div className={`h-1.5 w-full ${metrics.isOpen ? (sectorInfo as any).gradientClass : metrics.netRealizedPnL > 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-500' : metrics.netRealizedPnL < 0 ? 'bg-gradient-to-r from-rose-400 to-red-500' : 'bg-slate-400'}`} />

                <div className="p-3 sm:p-4 flex flex-col flex-1">
                  {/* Header: Icon + Symbol + Name */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className={`w-10 h-10 shrink-0 rounded-2xl flex items-center justify-center border shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3 ${isRuleBreaker
                        ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 text-amber-800 dark:text-amber-300'
                        : metrics.isOpen
                          ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          : metrics.netRealizedPnL > 0
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                            : 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400'
                      }`}>
                      <SectorIcon className="w-5 h-5 stroke-[2.5]" />
                    </div>
                    
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <div className="flex flex-col">
                          <h3 className="text-lg font-black text-slate-900 dark:text-white tracking-tight leading-none mb-1 truncate" dir="ltr">
                            {pos.symbol}
                          </h3>
                          <div className="flex items-center gap-1">
                            {(() => {
                              const dominantPortfolio = computeDominantPortfolio(pos.transactions, pos.portfolioType);
                              return dominantPortfolio === 'speculation' ? (
                                <span className="bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 px-1.5 py-0.5 rounded text-[9px] font-bold self-start mt-0.5">مضاربة</span>
                              ) : (
                                <span className="bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded text-[9px] font-bold self-start mt-0.5">استثمار</span>
                              );
                            })()}
                            {!metrics.isOpen && (
                              <span className="bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded text-[9px] font-bold self-start mt-0.5">مغلق ✓</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {isRuleBreaker && (
                            <span className="text-amber-500" title="مخالفة للقواعد (3MS)">
                              <ShieldAlert className="w-4 h-4" />
                            </span>
                          )}
                          {!metrics.isOpen && (
                            <span className={metrics.netRealizedPnL > 0 ? 'text-emerald-600' : 'text-rose-600'}>
                              {metrics.netRealizedPnL > 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold truncate mt-1">
                        {stockInfo?.nameAr || pos.plan?.strategy || 'تمركز'}
                      </p>
                    </div>
                  </div>

                  {/* Live Market Price & Unrealized PnL Strip (Active Positions) */}
                  {metrics.isOpen && (() => {
                    const u = metrics.netUnrealizedPnL;
                    const cost = metrics.openShares * metrics.avgEntry;
                    const uPct = cost > 0 ? (u / cost) * 100 : 0;
                    const cachedQ = loadCachedLiveQuotes()[pos.symbol.toUpperCase()];
                    const targetP = (pos.plan as any)?.targetPrice || (pos.plan as any)?.target || 0;
                    const stopP = metrics.currentStop || 0;
                    const barPct = targetP > stopP && stopP > 0
                      ? Math.max(0, Math.min(100, ((metrics.currentPrice - stopP) / (targetP - stopP)) * 100))
                      : null;
                    return (
                      <div className="mb-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-2 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-base font-black font-mono-num text-slate-900 dark:text-white" dir="ltr">
                              {metrics.currentPrice.toFixed(2)}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400">EGP</span>
                            {cachedQ && cachedQ.change !== 0 && (
                              <span dir="ltr" className={`text-[9px] font-black font-mono-num px-1 py-0.2 rounded ${cachedQ.change > 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'}`}>
                                {cachedQ.change > 0 ? '+' : ''}{cachedQ.change.toFixed(1)}%
                              </span>
                            )}
                          </div>
                          <span dir="ltr" className={`text-[11px] font-black font-mono-num px-1.5 py-0.5 rounded-lg ${u > 0 ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : u < 0 ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'text-slate-500'}`}>
                            {u > 0 ? '+' : ''}{formatEGP(u)} ({u > 0 ? '+' : ''}{uPct.toFixed(1)}%)
                          </span>
                        </div>
                        {barPct !== null && (
                          <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden" title={`موقع السعر بين الوقف (${stopP.toFixed(2)}) والهدف (${targetP.toFixed(2)})`}>
                            <div
                              className={`h-full rounded-full transition-all ${barPct < 20 ? 'bg-rose-500' : barPct > 75 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                              style={{ width: `${Math.max(4, barPct)}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Free-Ride House Money Badge */}
                  {metrics.isFreeRide && (
                    <div className="mb-2 bg-gradient-to-r from-amber-500/15 via-emerald-500/15 to-amber-500/15 border border-amber-400/60 dark:border-amber-500/60 p-1.5 rounded-xl flex items-center justify-between shadow-2xs">
                      <div className="flex items-center gap-1">
                        <span className="text-amber-500 text-xs">🏆</span>
                        <span className="text-[10px] font-black text-amber-800 dark:text-amber-300">سهم مجاني (0 مخاطرة)</span>
                      </div>
                      <span className="text-[9px] font-mono-num font-black text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/80 px-1 py-0.2 rounded border border-emerald-300 dark:border-emerald-800">
                        ربح محجوز +{formatEGP(metrics.freeRideSecuredGain)}
                      </span>
                    </div>
                  )}

                  {/* Core vs Satellite Shield Breakdown */}
                  {metrics.isOpen && (pos.coreShares || 0) > 0 && (
                    <div className="mb-2 bg-amber-500/10 border border-amber-500/30 dark:border-amber-500/40 p-1.5 rounded-xl flex items-center justify-between text-[10px] font-black font-mono-num">
                      <span className="text-amber-700 dark:text-amber-300">🔒 {pos.coreShares} كور محمي</span>
                      <span className="text-slate-400">|</span>
                      <span className="text-emerald-700 dark:text-emerald-400">🎯 {Math.max(0, metrics.openShares - (pos.coreShares || 0))} نشط</span>
                    </div>
                  )}

                  {/* Compact Metrics Grid */}
                  <div className="grid grid-cols-2 gap-2 mt-auto">
                    {metrics.isOpen ? (
                      <>
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-100 dark:border-slate-700/50">
                          <span className="text-[9px] text-slate-400 font-bold block mb-0.5">الدخول</span>
                          <span className="text-xs font-black text-slate-900 dark:text-white font-mono-num" dir="ltr">
                            {metrics.avgEntry.toFixed(2)}
                          </span>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-100 dark:border-slate-700/50 relative">
                          {(() => {
                            const dominantPortfolio = computeDominantPortfolio(pos.transactions, pos.portfolioType);
                            const isWarning = metrics.isOpen && (metrics.openShares * metrics.avgEntry) > (dominantPortfolio === 'speculation' ? capitalSpeculation : capitalInvestment) * 0.25;
                            return (
                              <>
                                <div className="flex items-center justify-between mb-0.5">
                                  <span className="text-[9px] text-slate-400 font-bold">الكمية</span>
                                  {isWarning && (
                                    <span className="text-rose-600 text-[10px]" title="⚠️ تجاوز 25% من المحفظة">⚠️</span>
                                  )}
                                </div>
                                <span className={`text-xs font-black font-mono-num ${isWarning ? 'text-rose-600 dark:text-rose-500' : 'text-slate-900 dark:text-white'}`} dir="ltr">
                                  {metrics.openShares}
                                </span>
                              </>
                            );
                          })()}
                        </div>
                        <div className="bg-emerald-50 dark:bg-emerald-900/10 p-2 rounded-xl border border-emerald-100 dark:border-emerald-800/30">
                          <span className="text-[9px] text-emerald-600/80 dark:text-emerald-500/80 font-bold block mb-0.5">الهدف</span>
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-500 font-mono-num" dir="ltr">
                            {((pos.plan as any)?.targetPrice || (pos.plan as any)?.target || 0).toFixed(2)}
                          </span>
                        </div>
                        <div className="bg-rose-50 dark:bg-rose-900/10 p-2 rounded-xl border border-rose-100 dark:border-rose-800/30">
                          <span className="text-[9px] text-rose-600/80 dark:text-rose-500/80 font-bold block mb-0.5">الوقف</span>
                          <span className="text-xs font-black text-rose-600 dark:text-rose-500 font-mono-num" dir="ltr">
                            {metrics.currentStop.toFixed(2)}
                          </span>
                        </div>

                        {/* Smart Scale-Out Assistant Button */}
                        {metrics.lowestCostOpenLot && (
                          <div className="col-span-2 mt-1">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setTxModal({
                                  pos,
                                  type: 'sell',
                                  shares: metrics.lowestCostOpenLot!.shares.toString(),
                                  price: (metrics.currentPrice || metrics.avgEntry).toString(),
                                  note: `جني ربح سريع لأرخص دفعة (${metrics.lowestCostOpenLot!.shares} سهم بسعر شراء ${metrics.lowestCostOpenLot!.price.toFixed(2)})`
                                });
                              }}
                              className="w-full py-1.5 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-[10px] font-black rounded-xl flex items-center justify-center gap-1 transition-all shadow-2xs"
                              title={`أرخص دفعة: ${metrics.lowestCostOpenLot.shares} سهم بسعر ${metrics.lowestCostOpenLot.price.toFixed(2)} EGP`}
                            >
                              <span>🎯 جني ربح أرخص دفعة ({metrics.lowestCostOpenLot.shares} س @ {metrics.lowestCostOpenLot.price.toFixed(2)})</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-100 dark:border-slate-700/50">
                          <span className="text-[9px] text-slate-400 font-bold block mb-0.5">م. الدخول / الخروج</span>
                          <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 font-mono-num" dir="ltr">
                            {metrics.avgEntry.toFixed(2)} / {metrics.avgExit.toFixed(2)}
                          </span>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-100 dark:border-slate-700/50">
                          <span className="text-[9px] text-slate-400 font-bold block mb-0.5">إجمالي المبيع</span>
                          <span className="text-[11px] font-black text-slate-800 dark:text-slate-200 font-mono-num" dir="ltr">
                            {metrics.totalSold.toLocaleString()} سهم
                          </span>
                        </div>
                        <div className="col-span-2 bg-slate-100 dark:bg-slate-800/70 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 flex justify-between items-center">
                           <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block">الربح المحقق للدورة</span>
                           <span className={`text-sm font-black font-mono-num ${metrics.netRealizedPnL >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                             {metrics.netRealizedPnL > 0 ? '+' : ''}{formatEGP(metrics.netRealizedPnL)} EGP
                           </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ========================================================
           VIEW 2: PROFESSIONAL COMPACT FINANCIAL TABLE
           ======================================================== */
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 text-slate-500 dark:text-slate-400 font-black text-[11px]">
                <tr>
                  <th className="py-3.5 px-4">السهم / التاريخ</th>
                  <th className="py-3.5 px-3">النوع</th>
                  <th className="py-3.5 px-3 text-left">السعر والتكلفة</th>
                  <th className="py-3.5 px-3 text-left">الكمية</th>
                  <th className="py-3.5 px-3 text-center">الانضباط (3MS)</th>
                  <th className="py-3.5 px-3 text-center">السبب / المشاعر</th>
                  <th className="py-3.5 px-3 text-left">الربح المحقق (للبيع)</th>
                  <th className="py-3.5 px-4 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                {filteredPositions.map((pos) => {
                  const metrics = computePositionMetrics(pos);
                  const isExpanded = expandedPositionId === pos.id;
                  const isRuleBreaker = pos.journal?.isRuleBreaker;
                  const stockInfo = getStockBySymbol(pos.symbol);
                  const sectorInfo = getSectorInfo(stockInfo?.sector || (pos.plan as any)?.sector);
                  const SectorIcon = sectorInfo.Icon;
                  const investedCapital = metrics.openShares * metrics.avgEntry;
                  const riskAmount = metrics.openShares > 0 && metrics.currentStop > 0 && metrics.avgEntry > metrics.currentStop
                    ? (metrics.avgEntry - metrics.currentStop) * metrics.openShares
                    : 0;

                  return (
                    <div key={pos.id} className="contents">
                      <tr
                        className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${isExpanded ? 'bg-slate-50/60 dark:bg-slate-800/30' : ''
                          }`}
                      >
                        {/* Symbol & Company Name */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-white shadow-xs shrink-0 ${metrics.isOpen
                                ? 'bg-gradient-to-br from-blue-600 to-indigo-600 shadow-blue-500/20'
                                : metrics.netRealizedPnL > 0
                                  ? 'bg-gradient-to-br from-emerald-600 to-teal-600 shadow-emerald-500/20'
                                  : 'bg-slate-700'
                              }`}>
                              <SectorIcon className="w-4.5 h-4.5 stroke-[2.2]" />
                            </div>
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-black text-slate-900 dark:text-white text-sm" dir="ltr">
                                  {pos.symbol}
                                </span>
                                {(() => {
                                  const dominantPortfolio = computeDominantPortfolio(pos.transactions, pos.portfolioType);
                                  return dominantPortfolio === 'speculation' ? (
                                    <span className="bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-400 px-1.5 py-0.5 rounded text-[9px] font-bold">مضاربة</span>
                                  ) : (
                                    <span className="bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 rounded text-[9px] font-bold">استثمار</span>
                                  );
                                })()}
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block truncate max-w-[120px]">
                                {stockInfo?.nameAr || pos.plan?.strategy || 'تمركز'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Sector & Status */}
                        <td className="py-3 px-3">
                          <div className="flex flex-col gap-1 items-start">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border flex items-center gap-1 ${metrics.isOpen
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                : metrics.netRealizedPnL > 0
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : metrics.netRealizedPnL < 0
                                    ? 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}>
                              {metrics.isOpen ? '● نشطة' : metrics.netRealizedPnL > 0 ? '✓ ربح' : '✕ خسارة'}
                            </span>
                            <span className={`text-[9px] font-black px-1.5 py-0.2 rounded border flex items-center gap-1 ${sectorInfo.badgeClass}`}>
                              <SectorIcon className="w-2.5 h-2.5" />
                              <span>{sectorInfo.label}</span>
                            </span>
                            {isRuleBreaker && (
                              <span className="text-[9px] font-black text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.2 rounded border border-amber-200 dark:border-amber-800">
                                3MS ⚠️
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Avg Entry */}
                        <td className="py-3 px-3 text-left font-mono-num font-black text-slate-900 dark:text-white" dir="ltr">
                          {metrics.avgEntry.toFixed(2)} EGP
                        </td>

                        {/* Trailing Stop */}
                        <td className="py-3 px-3 text-left font-mono-num font-black text-red-600 dark:text-red-500" dir="ltr">
                          {metrics.currentStop.toFixed(2)} EGP
                        </td>

                        {/* Target */}
                        <td className="py-3 px-3 text-left font-mono-num font-black text-emerald-600 dark:text-emerald-500" dir="ltr">
                          {pos.plan?.target ? `${pos.plan.target.toFixed(2)} EGP` : '—'}
                        </td>

                        {/* Shares */}
                        <td className="py-3 px-3 text-left font-mono-num text-slate-700 dark:text-slate-300" dir="ltr">
                          <div className="flex items-center justify-start gap-1">
                            {(() => {
                              const dominantPortfolio = computeDominantPortfolio(pos.transactions, pos.portfolioType);
                              const isWarning = metrics.isOpen && (metrics.openShares * metrics.avgEntry) > (dominantPortfolio === 'speculation' ? capitalSpeculation : capitalInvestment) * 0.25;
                              return (
                                <>
                                  {isWarning && (
                                    <span className="text-rose-600 text-[10px]" title="⚠️ تجاوز 25% من المحفظة">⚠️</span>
                                  )}
                                  <span className={`font-black ${isWarning ? 'text-rose-600 dark:text-rose-500' : 'text-slate-900 dark:text-white'}`}>{metrics.openShares}</span>
                                </>
                              );
                            })()}
                          </div>
                          <span className="text-[10px] text-slate-400 block">من {metrics.totalBought}</span>
                        </td>

                        {/* Invested & Risk */}
                        <td className="py-3 px-3 text-left font-mono-num" dir="ltr">
                          <span className="font-black text-slate-900 dark:text-white block">
                            {formatEGP(investedCapital)}
                          </span>
                          {riskAmount > 0 && (
                            <span className="text-[10px] font-black text-red-600 block">
                              مخاطرة: -{formatEGP(riskAmount)}
                            </span>
                          )}
                        </td>

                        {/* Realized P&L */}
                        <td className="py-3 px-3 text-left font-mono-num font-black" dir="ltr">
                          <span className={`text-sm ${metrics.netRealizedPnL > 0
                              ? 'text-emerald-600 dark:text-emerald-500'
                              : metrics.netRealizedPnL < 0
                                ? 'text-red-600 dark:text-red-500'
                                : 'text-slate-400'
                            }`}>
                            {metrics.netRealizedPnL > 0 ? '+' : ''}{formatEGP(metrics.netRealizedPnL)}
                          </span>
                        </td>

                        {/* Actions Toolbar */}
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            {metrics.isOpen && (
                              <>
                                <button
                                  onClick={() => setTxModal({ pos, type: 'buy' })}
                                  className="p-1.5 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-600 dark:text-blue-300 rounded-lg transition-colors border border-blue-200 dark:border-blue-800"
                                  title="تعزيز / شراء"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setTxModal({ pos, type: 'sell' })}
                                  className="p-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-600 dark:text-emerald-300 rounded-lg transition-colors border border-emerald-200 dark:border-emerald-800"
                                  title="تخفيف / بيع جزئي"
                                >
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}

                            <button
                              onClick={() => setSelectedTradeId(pos.id)}
                              className="p-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 rounded-lg transition-colors border border-slate-200 dark:border-slate-700"
                              title="الشارت والوقف"
                            >
                              <LineChart className="w-3.5 h-3.5 text-blue-500" />
                            </button>

                            <button
                              onClick={() => { setEditingTrade(pos); setIsNewTradeOpen(true); }}
                              className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg transition-colors"
                              title="تعديل"
                            >
                              <PenTool className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => { if (isExpanded) { setExpandedPositionId(null); onCloseActiveTrade?.(); } else { setExpandedPositionId(pos.id); } }}
                              className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-white rounded-lg transition-colors"
                              title="تفاصيل الحركات"
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>

                            {deleteConfirmId === pos.id ? (
                              <div className="flex items-center gap-1 bg-red-50 dark:bg-red-950/60 p-0.5 rounded-lg border border-red-200 dark:border-red-800">
                                <button
                                  onClick={() => { deletePosition(pos.id); setDeleteConfirmId(null); }}
                                  className="px-1.5 py-0.5 bg-red-600 text-white text-[10px] font-black rounded"
                                >
                                  تأكيد
                                </button>
                                <button
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="px-1 text-slate-400 hover:text-slate-700 text-xs"
                                >
                                  ✕
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => setDeleteConfirmId(pos.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors"
                                title="حذف المركز"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expandable Transaction History in Table */}
                      {isExpanded && (
                        <tr key={`${pos.id}-drawer`} className="bg-slate-50/90 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                          <td colSpan={9} className="p-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <h4 className="font-black text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                                  <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                                  سجل الحركات والصفقات المباشرة لـ {stockInfo?.nameAr || pos.symbol}
                                </h4>
                                {metrics.isOpen && (
                                  <div className="flex gap-2">
                                    <button
                                      onClick={() => setTxModal({ pos, type: 'buy' })}
                                      className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-700 rounded-lg text-xs font-bold transition-colors"
                                    >
                                      + شراء إضافي
                                    </button>
                                    <button
                                      onClick={() => setTxModal({ pos, type: 'sell' })}
                                      className="px-2.5 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-slate-700 rounded-lg text-xs font-bold transition-colors"
                                    >
                                      + بيع جزئي
                                    </button>
                                  </div>
                                )}
                              </div>

                              {(!pos.transactions || pos.transactions.length === 0) ? (
                                <p className="text-xs text-slate-400 dark:text-slate-500 font-bold text-center py-2">
                                  لا توجد حركات مسجلة.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                  {pos.transactions.map((tx, idx) => {
                                    const isBuy = tx.type === 'buy';
                                    const isSell = tx.type === 'sell';
                                    const isDividend = tx.type === 'dividend';
                                    const isSplit = tx.type === 'split' || tx.type === 'bonus';
                                    
                                    const txPnl = isSell && metrics.avgEntry > 0 ? (tx.price - metrics.avgEntry) * tx.shares : 0;

                                    return (
                                      <div
                                        key={tx.id || idx}
                                        className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs"
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className={`p-1.5 rounded-lg ${isBuy ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400' : isSell ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-500' : isDividend ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-500' : 'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-500'}`}>
                                            {isBuy ? <Plus className="w-3.5 h-3.5" /> : isSell ? <ArrowDownLeft className="w-3.5 h-3.5" /> : isDividend ? <Landmark className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
                                          </span>
                                          <div>
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-black text-slate-800 dark:text-white">
                                                {isBuy ? 'شراء' : isSell ? 'بيع جزئي' : isDividend ? 'توزيع نقدي' : 'تجزئة/منحة'}
                                              </span>
                                              <span className="font-mono-num font-black text-slate-900 dark:text-slate-200" dir="ltr">
                                                {isSplit ? `معامل ${tx.price}` : isDividend ? `${tx.price.toFixed(2)} / سهم` : `${tx.shares} @ ${tx.price.toFixed(2)} EGP`}
                                              </span>
                                            </div>
                                            <span className="text-[10px] text-slate-400">
                                              {new Date(tx.date).toLocaleDateString('ar-EG')}
                                              {tx.note && ` • ${tx.note}`}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-3">
                                          <div className="text-left">
                                            {isSplit ? (
                                              <span className="font-mono-num font-black text-purple-600 dark:text-purple-400 block" dir="ltr">
                                                + {tx.shares * (tx.price - 1)} سهم
                                              </span>
                                            ) : (
                                              <span className={`font-mono-num font-black block ${isDividend ? 'text-amber-600 dark:text-amber-500' : 'text-slate-800 dark:text-white'}`} dir="ltr">
                                                {isDividend ? '+' : ''}{formatEGP(tx.amount)}
                                              </span>
                                            )}
                                            
                                            {isSell && txPnl !== 0 && (
                                              <span className={`block text-[10px] font-mono-num font-black ${txPnl > 0 ? 'text-emerald-600 dark:text-emerald-500' : 'text-red-600 dark:text-red-500'}`} dir="ltr">
                                                {txPnl > 0 ? '+' : ''}{formatEGP(txPnl)}
                                              </span>
                                            )}
                                          </div>
                                          <button
                                            onClick={() => deleteTransaction(pos.id, tx.id)}
                                            className="text-slate-300 dark:text-slate-600 hover:text-red-600 p-1"
                                            title="حذف الحركة"
                                          >
                                            <X className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </div>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modals */}
      <Modal
        isOpen={isNewTradeOpen}
        onClose={() => { setIsNewTradeOpen(false); setEditingTrade(null); }}
        title={editingTrade ? "✏️ تعديل بيانات الصفقة" : "📝 توثيق مركز مالي جديد (3MS)"}
      >
        <NewTradeForm
          initialData={editingTrade || draftTrade}
          onClose={() => { setIsNewTradeOpen(false); setEditingTrade(null); }}
        />
      </Modal>



      {/* Partial Transaction Modal */}
      <TransactionFormModal
        isOpen={!!txModal}
        onClose={() => setTxModal(null)}
        position={txModal?.pos || null}
        defaultType={txModal?.type || 'buy'}
        defaultShares={txModal?.shares || ''}
        defaultPrice={txModal?.price || ''}
        defaultNote={txModal?.note || ''}
      />

      {/* Batch Price Updater Modal */}
      <BatchPriceModal
        isOpen={isBatchPriceOpen}
        onClose={() => setIsBatchPriceOpen(false)}
      />

      {/* 60-Second EOD Review Modal */}
      <EODReviewModal
        isOpen={isEODOpen}
        onClose={() => setIsEODOpen(false)}
      />

    </div>
  );
}
)
