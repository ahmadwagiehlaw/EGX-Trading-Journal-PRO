export type BriefingType = 'evening_gazette' | 'morning_brief';

export type StockAction = 'conditional_buy' | 'watch' | 'trim' | 'avoid' | 'hold';

export interface MarketIndexSummary {
  value: number;
  change_pct: number;
  note?: string;
}

export interface MarketSummary {
  egx30?: MarketIndexSummary;
  egx70?: MarketIndexSummary;
  turnover_egp_m?: number;
  sentiment?: string;
  headline: string;
}

export interface SmartMoneyFlows {
  egyptians_inst_m?: number;
  foreigners_inst_m?: number;
  arabs_inst_m?: number;
  retail_m?: number;
  summary: string;
}

export interface CommodityQuote {
  price: number | string;
  change_pct?: number;
  impact?: string;
}

export interface CommoditiesAndMacro {
  lme_aluminum?: CommodityQuote;
  urea?: CommodityQuote;
  brent?: CommodityQuote;
  gold_xauusd?: CommodityQuote;
  gold_egp_24k?: CommodityQuote;
  usd_egp?: { rate: number | string; change_pct?: number; note?: string };
  geopolitics?: string;
}

export interface DominoInsight {
  news: string;
  market_reaction: string;
  beneficiaries: string[];
  harmed: string[];
  severity?: 'high' | 'medium' | 'low';
}

export interface RumorRadarItem {
  tag: 'official_disclosure' | 'market_rumor';
  title: string;
  ticker?: string;
  summary: string;
  impact?: string;
  implication?: string;
  comment?: string;
  status?: string;
  source_name?: string;
  source_url?: string;
}

export interface BriefingStockCard {
  symbol: string;
  name_ar?: string;
  portfolio_status?: 'holding' | 'watchlist';
  action: StockAction;
  current_price?: number;
  regime?: string;
  rsi?: number;
  rs_vs_egx30?: string;
  ema21?: number;
  ema55?: number;
  atr?: number;
  rvol?: number;
  shakeout_level?: number;
  entry_zone?: string;
  stop?: number;
  target1?: number;
  target2?: number;
  max_shares_1pct_25pct?: number;
  tradingview_url?: string;
  thesis: string;
  catalysts?: string[];
}

export interface GoldOutlook {
  trend: string;
  support?: number;
  resistance?: number;
  action_note: string;
}

export interface ExecutivePlan {
  market_stance?: string;
  top_priority?: string;
  session_rules?: string[];
}

export type MacroLogisticsField = string | { title?: string; summary?: string; note?: string };

export interface MacroAndLogistics {
  fed_and_global?: MacroLogisticsField;
  egypt_public_finance?: MacroLogisticsField;
  shipping_and_logistics?: MacroLogisticsField;
}

export interface DailyBriefing {
  id: string;
  date: string; // YYYY-MM-DD
  type: BriefingType;
  title?: string;
  executive_plan?: ExecutivePlan;
  market_summary?: MarketSummary;
  smart_money_flows?: SmartMoneyFlows;
  commodities_and_macro?: CommoditiesAndMacro;
  macro_and_logistics?: MacroAndLogistics;
  domino_insights?: DominoInsight[];
  rumor_radar?: RumorRadarItem[];
  stock_cards?: BriefingStockCard[];
  gold_outlook?: GoldOutlook;
  audit_note?: string;
  createdAt?: number;
  updatedAt?: number;
}
