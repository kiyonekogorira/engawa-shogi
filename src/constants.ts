import {SpriteConfig} from './utils/helper';

/**
 * Configuration for 縁側将棋 (Engawa Shogi).
 * All tunable parameters, theme tokens, and asset aspect ratios are centralized here.
 */
export const CONFIG = {
  // Template baseline keys (preserved)
  playerSprite: {
    value: undefined as SpriteConfig | undefined,
    type: 'sprite',
    label: 'Player Sprite',
    group: 'Visuals',
  },

  // Core Game
  title: {
    value: '縁側将棋',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1376,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 768,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },
  portraitCanvasWidth: {
    value: 768,
    type: 'number',
    label: 'Portrait Canvas Width',
    group: 'GAME',
  },
  portraitCanvasHeight: {
    value: 1152,
    type: 'number',
    label: 'Portrait Canvas Height',
    group: 'GAME',
  },

  // System Constants
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // Board & Grid
  boardSize: {
    value: 9,
    type: 'number',
    label: 'Board Size',
    group: 'Grid',
  },
  moveAnimDurationMs: {
    value: 185,
    type: 'number',
    label: 'Piece Move Duration (ms)',
    group: 'Grid',
  },
  aiThinkDelayMs: {
    value: 420,
    type: 'number',
    label: 'AI Think Delay (ms)',
    group: 'Rules',
  },

  // Rules & Timers
  blitzTimeLimitSec: {
    value: 600,
    type: 'number',
    label: '10-Min Mode Seconds',
    group: 'Rules',
  },
  byoyomiMainTimeSec: {
    value: 300,
    type: 'number',
    label: 'Byoyomi Main Time (s)',
    group: 'Rules',
  },
  byoyomiPeriodSec: {
    value: 30,
    type: 'number',
    label: 'Byoyomi Countdown (s)',
    group: 'Rules',
  },
  baseWinScore: {
    value: 1000,
    type: 'number',
    label: 'Base Victory Score',
    group: 'Rules',
  },
  enableMoveHints: {
    value: true,
    type: 'boolean',
    label: 'Enable Legal Move Highlights',
    group: 'Rules',
  },
  enableUndo: {
    value: true,
    type: 'boolean',
    label: 'Enable Undo (Matta)',
    group: 'Rules',
  },

  // Theme
  backgroundColor: {
    value: '#2E261E',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#B93B2B',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif',
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },

  // Audio
  defaultBgmEnabled: {
    value: false,
    type: 'boolean',
    label: 'Default BGM Enabled on Launch',
    group: 'AUDIO',
  },
  defaultMusicVolume: {
    value: 0.45,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
  },
  defaultSfxVolume: {
    value: 0.7,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
  },

  // Asset Dimensions & Aspect Ratios (derived strictly from read_assets_metadata)
  assetBgEngawaAspectRatio: {
    value: 1376 / 768,
    type: 'number',
    label: 'Engawa Background Aspect Ratio',
    group: 'ASSETS',
  },
  assetBgEngawaWidth: {
    value: 1376,
    type: 'number',
    label: 'Engawa Background Width',
    group: 'ASSETS',
  },
  assetBgEngawaHeight: {
    value: 768,
    type: 'number',
    label: 'Engawa Background Height',
    group: 'ASSETS',
  },
  assetShogiBoardAspectRatio: {
    value: 731 / 731,
    type: 'number',
    label: 'Shogi Board Aspect Ratio',
    group: 'ASSETS',
  },
  assetShogiBoardWidth: {
    value: 731,
    type: 'number',
    label: 'Shogi Board Width',
    group: 'ASSETS',
  },
  assetShogiBoardHeight: {
    value: 731,
    type: 'number',
    label: 'Shogi Board Height',
    group: 'ASSETS',
  },
  assetKomadaiAspectRatio: {
    value: 748 / 749,
    type: 'number',
    label: 'Komadai Tray Aspect Ratio',
    group: 'ASSETS',
  },
  assetKomadaiWidth: {
    value: 748,
    type: 'number',
    label: 'Komadai Tray Width',
    group: 'ASSETS',
  },
  assetKomadaiHeight: {
    value: 749,
    type: 'number',
    label: 'Komadai Tray Height',
    group: 'ASSETS',
  },
  assetKomaWoodAspectRatio: {
    value: 649 / 686,
    type: 'number',
    label: 'Wooden Koma Aspect Ratio',
    group: 'ASSETS',
  },
  assetKomaWoodWidth: {
    value: 649,
    type: 'number',
    label: 'Wooden Koma Width',
    group: 'ASSETS',
  },
  assetKomaWoodHeight: {
    value: 686,
    type: 'number',
    label: 'Wooden Koma Height',
    group: 'ASSETS',
  },
  assetKomaPromotedAspectRatio: {
    value: 560 / 592,
    type: 'number',
    label: 'Promoted Koma Aspect Ratio',
    group: 'ASSETS',
  },
  assetKomaPromotedWidth: {
    value: 560,
    type: 'number',
    label: 'Promoted Koma Width',
    group: 'ASSETS',
  },
  assetKomaPromotedHeight: {
    value: 592,
    type: 'number',
    label: 'Promoted Koma Height',
    group: 'ASSETS',
  },
  assetVictoryCrestAspectRatio: {
    value: 850 / 491,
    type: 'number',
    label: 'Victory Crest Aspect Ratio',
    group: 'ASSETS',
  },
  assetVictoryCrestWidth: {
    value: 850,
    type: 'number',
    label: 'Victory Crest Width',
    group: 'ASSETS',
  },
  assetVictoryCrestHeight: {
    value: 491,
    type: 'number',
    label: 'Victory Crest Height',
    group: 'ASSETS',
  },
  assetYunomiAspectRatio: {
    value: 562 / 562,
    type: 'number',
    label: 'Yunomi Teacup Aspect Ratio',
    group: 'ASSETS',
  },
  assetYunomiWidth: {
    value: 562,
    type: 'number',
    label: 'Yunomi Teacup Width',
    group: 'ASSETS',
  },
  assetYunomiHeight: {
    value: 562,
    type: 'number',
    label: 'Yunomi Teacup Height',
    group: 'ASSETS',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

export type ConfigKey = keyof typeof CONFIG;

export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

export const PRESETS = {};

/**
 * Traditional Japanese watercolor Engawa theme palette & styling tokens.
 */
export const THEME = {
  bgDeep: '#241C15',
  tatamiFallback: '#9BA083',
  kayaWoodFallback: '#E0B46A',
  kayaWoodBorder: '#8D5B2B',
  komadaiFallback: '#6D4A30',
  sumiInk: '#1D140D',
  sumiSoft: '#3A2C21',
  vermilion: '#BA2B20',
  vermilionGlow: 'rgba(186, 43, 32, 0.72)',
  washiPaper: '#F7F1E3',
  washiWarm: '#EFE5CE',
  washiBorder: '#C7B089',
  amberSelect: 'rgba(217, 119, 6, 0.36)',
  amberStroke: '#D97706',
  jadeMove: 'rgba(22, 128, 72, 0.25)',
  jadeDot: 'rgba(21, 128, 61, 0.85)',
  jadeCaptureStroke: '#15803D',
  goldLastMove: 'rgba(234, 179, 8, 0.34)',
  goldStroke: '#CA8A04',
  hintFill: 'rgba(14, 116, 144, 0.28)',
  hintStroke: '#0E7490',
  cursorStroke: '#FFFBEB',
  goldLeaf: '#EAB308',
  fontSerif: '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Sans JP", serif',
  fontUi: '"Noto Sans JP", "Zen Maru Gothic", "Hiragino Sans", "Yu Gothic", system-ui, sans-serif',
} as const;

export type Difficulty = 'beginner' | 'intermediate' | 'master';
export type TurnChoice = 'sente' | 'gote' | 'furigoma';
export type TimeControlMode = 'unlimited' | 'blitz10' | 'byoyomi5_30';
export type MatchMode = 'vs_ai' | 'ai_vs_ai';
export type SpectatorSpeed = 'slow' | 'normal' | 'fast' | 'manual';
export type AIStyle =
  | 'balanced'
  | 'ibisha_attack'
  | 'furibisha_sabaki'
  | 'defense_focus';
export type ConcreteAIDefenseTactic = 'mino' | 'yagura' | 'anaguma' | 'gangi';
export type AIDefenseTactic = 'auto' | ConcreteAIDefenseTactic;
export type AITacticalFocus =
  | 'balanced'
  | 'attack_race'
  | 'castle_first'
  | 'tenacious_defense';
export type AIThinkingMode = 'holistic' | 'king_commander' | 'piece_autonomy';
export type AIThinkingModeSelection = 'auto' | AIThinkingMode;
export type AIThinkMode = 'standard' | 'deep';
export type BoardLayoutMode = 'header' | 'footer' | 'top-bottom' | 'max-board';
export type AssistMode = 'both' | 'defense' | 'off';

export const DEFAULT_ASSIST_MODE: AssistMode = 'both';

export const ASSIST_MODE_ORDER: AssistMode[] = ['both', 'defense', 'off'];

export const ASSIST_MODE_INFO: Record<
  AssistMode,
  {label: string; shortLabel: string; description: string}
> = {
  both: {
    label: '攻防両方',
    shortLabel: '攻防両方',
    description:
      '攻めアシスト（詰み・必至・詰めろ・二手すき）と受けアシストの両方を表示します。',
  },
  defense: {
    label: '受けのみ',
    shortLabel: '受けのみ',
    description:
      '受けアシストのみ表示し、攻めや詰みのヒントは隠します（自力で攻めを探したい方向け）。',
  },
  off: {
    label: 'OFF',
    shortLabel: 'OFF',
    description: '攻防アシストのパネル表示と盤上マーカーをすべてオフにします。',
  },
};

export const DEFAULT_BOARD_LAYOUT_MODE: BoardLayoutMode = 'footer';

export const BOARD_LAYOUT_MODE_ORDER: BoardLayoutMode[] = [
  'header',
  'footer',
  'top-bottom',
  'max-board',
];

export const BOARD_LAYOUT_MODE_INFO: Record<
  BoardLayoutMode,
  {label: string; shortLabel: string; code: string; description: string}
> = {
  header: {
    label: '最上部バー',
    shortLabel: '最上部バー',
    code: 'C',
    description:
      '画面最上部に棋譜と操作を1行集約。左右パネルと盤面の下端が揃い視線移動が少ないレイアウト。',
  },
  footer: {
    label: '最下部バー',
    shortLabel: '最下部バー',
    code: 'B',
    description:
      '画面最下部に棋譜と操作を1行集約。左右パネルと盤面の上端が揃う標準レイアウト。',
  },
  'top-bottom': {
    label: '上下バー',
    shortLabel: '上下バー',
    code: 'A',
    description:
      '盤面の上に棋譜バー、下に操作バーを分離配置するバランス型レイアウト。',
  },
  'max-board': {
    label: '盤面最大',
    shortLabel: '盤面最大',
    code: 'D',
    description:
      '盤面上下のバーを無くし盤面を最大化。駒台わきの対角スペースに操作と棋譜を収納。',
  },
};

export interface AIEngineOptions {
  style: AIStyle;
  defenseTactic: AIDefenseTactic;
  tacticalBias: AITacticalFocus;
  thinkingMode: AIThinkingMode;
  useOpeningBook: boolean;
  useEnhancedSearch: boolean;
  useEndgameSpecialty: boolean;
  thinkMode: AIThinkMode;
}

export const CONCRETE_AI_STYLES: readonly AIStyle[] = [
  'balanced',
  'ibisha_attack',
  'furibisha_sabaki',
  'defense_focus',
] as const;

export const CONCRETE_DEFENSE_TACTICS: readonly ConcreteAIDefenseTactic[] = [
  'mino',
  'yagura',
  'anaguma',
  'gangi',
] as const;

export function pickRandomConcrete<T>(pool: readonly T[], exclude?: T): T {
  if (pool.length <= 1) return pool[0];
  const filtered =
    exclude !== undefined ? pool.filter((item) => item !== exclude) : pool;
  const candidates = filtered.length > 0 ? filtered : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export const AI_STYLE_ORDER: AIStyle[] = [
  'balanced',
  'ibisha_attack',
  'furibisha_sabaki',
  'defense_focus',
];

export const AI_STYLE_INFO: Record<
  AIStyle,
  {label: string; shortLabel: string; description: string}
> = {
  balanced: {
    label: 'バランス',
    shortLabel: 'バランス',
    description: '居飛車・振り飛車を柔軟に指し分ける均衡型。',
  },
  ibisha_attack: {
    label: '居飛車・攻め',
    shortLabel: '居飛車',
    description: '棒銀・矢倉・角換わりから鋭く攻め込む攻撃型。',
  },
  furibisha_sabaki: {
    label: '振り飛車',
    shortLabel: '振り飛車',
    description: '四間飛車・中飛車と美濃囲いで軽快にさばく棋風。',
  },
  defense_focus: {
    label: '受け重視',
    shortLabel: '受け重視',
    description: '玉の囲いと堅い受け・早逃げを優先する鉄壁型。',
  },
};

export const AI_DEFENSE_TACTIC_ORDER: AIDefenseTactic[] = [
  'auto',
  'mino',
  'yagura',
  'anaguma',
  'gangi',
];

export const AI_DEFENSE_TACTIC_INFO: Record<
  AIDefenseTactic,
  {label: string; shortLabel: string; description: string}
> = {
  auto: {
    label: 'おまかせ',
    shortLabel: 'おまかせ',
    description: '棋風に合わせて最適な囲い（美濃・矢倉・穴熊など）を自動選択。',
  },
  mino: {
    label: '美濃囲い',
    shortLabel: '美濃',
    description: '素早く横からの攻めに強い。高美濃・銀冠へ発展。',
  },
  yagura: {
    label: '矢倉囲い',
    shortLabel: '矢倉',
    description: '上部・中央からの攻めに鉄壁を誇る王道囲い。',
  },
  anaguma: {
    label: '穴熊囲い',
    shortLabel: '穴熊',
    description: '端の奥に玉を潜らせ、金銀で固める最強の堅陣。',
  },
  gangi: {
    label: '雁木囲い',
    shortLabel: '雁木',
    description: '柔軟な守りと鋭い反撃力を両立する現代流の構え。',
  },
};

export const AI_THINK_MODE_INFO: Record<
  AIThinkMode,
  {label: string; shortLabel: string; description: string}
> = {
  standard: {
    label: '標準',
    shortLabel: '標準',
    description: 'テンポよく指し進む標準の思考時間。',
  },
  deep: {
    label: 'じっくり',
    shortLabel: 'じっくり',
    description: '反復深化でより深く読み込む本格思考モード。',
  },
};

export const DEFAULT_AI_TACTICAL_FOCUS: AITacticalFocus = 'balanced';

export const CONCRETE_TACTICAL_FOCUSES: readonly AITacticalFocus[] = [
  'balanced',
  'attack_race',
  'castle_first',
  'tenacious_defense',
] as const;

export const AI_TACTICAL_FOCUS_ORDER: AITacticalFocus[] = [
  'balanced',
  'attack_race',
  'castle_first',
  'tenacious_defense',
];

export const AI_TACTICAL_FOCUS_INFO: Record<
  AITacticalFocus,
  {label: string; shortLabel: string; caption: string; description: string}
> = {
  balanced: {
    label: '標準',
    shortLabel: '標準',
    caption: '局面・相手持ち駒・玉の堅さに応じて攻守を自動調整',
    description: '現在の局面・相手持ち駒・玉の堅さに応じた動的バランス思考',
  },
  attack_race: {
    label: '攻め合い',
    shortLabel: '攻め合い',
    caption: '王手・詰めろ・玉寄せを重視して先に寄せ切る',
    description:
      '終盤スピード重視。王手・詰めろ・玉周りへの駒打ち・相手玉の退路封鎖を高く評価し、受けに回りすぎず先に寄せ切る鋭い将棋',
  },
  castle_first: {
    label: '囲い重視',
    shortLabel: '囲い重視',
    caption: '囲い完成と玉の堅さを優先し、無理な早仕掛けを抑える',
    description:
      '序盤〜中盤の陣形重視。美濃・高美濃・銀冠・矢倉・穴熊・雁木の囲い完成度と玉の深さ・連結の重みを引き上げ、囲いが整う前の無理な早仕掛けを抑えて堅陣から戦う',
  },
  tenacious_defense: {
    label: '粘り受け',
    shortLabel: '粘り受け',
    caption: '早逃げ・底歩・合駒・詰めろ逃れの詰めろで粘り強く戦う',
    description:
      '終盤の粘り・逆転重視。自玉の退路確保（早逃げ）・底歩／合駒の打ち込み隙封鎖・自玉防衛と「詰めろ逃れの詰めろ」を強く評価し、簡単には土俵を割らない粘り強い将棋',
  },
};

export const DEFAULT_AI_THINKING_MODE: AIThinkingMode = 'piece_autonomy';

export const CONCRETE_THINKING_MODES: readonly AIThinkingMode[] = [
  'king_commander',
  'piece_autonomy',
  'holistic',
] as const;

export const AI_THINKING_MODE_ORDER: AIThinkingMode[] = [
  'king_commander',
  'piece_autonomy',
  'holistic',
];

export const AI_THINKING_MODE_INFO: Record<
  AIThinkingMode,
  {
    label: string;
    shortLabel: string;
    badgeLabel: string;
    caption: string;
    description: string;
  }
> = {
  king_commander: {
    label: '玉司令・駒連携',
    shortLabel: '玉司令・駒連携',
    badgeLabel: '玉司令',
    caption: '損を避けて堅実に連携するシンプル派（理由も簡潔）',
    description:
      '無駄な損（タダ取られ）をあらかじめ避け、玉の方針に沿って飛角・金銀が堅実に連携するシンプル派。情報量を抑えてサクサク指したい人向けです。',
  },
  piece_autonomy: {
    label: '駒の自立',
    shortLabel: '駒の自立',
    badgeLabel: '自立',
    caption: '格言・リスク・見送り理由まで語る学び＆カスタム派（既定）',
    description:
      '格言34項目（駒の知恵帳）・囲いの性格・リスク予測・見送り理由まで連動し、読みの裏付けがある捨て駒手筋も活用する学び＆カスタム派。「手動」送り観戦とも好相性です。',
  },
  holistic: {
    label: '総合評価',
    shortLabel: '総合評価',
    badgeLabel: '総合',
    caption: '駒得と玉安全を均等に読む正統派の安定型（比較基準）',
    description:
      '個別の連携ルールや格言を挟まず、駒得・玉安全・大駒の働き・終盤の寄せを盤面全体で均等に総合評価する正統派の安定型です。',
  },
};

/**
 * 3つの思考方式の Capability Map（単一情報源）。
 * 「この方式はどの機能を使うか」と「異方式対決の比較ツールチップ」を1箇所に集約する。
 */
export interface ThinkingModeProfile {
  useCommander: boolean;
  useClassicSynergy: boolean;
  usePieceMaxims: boolean;
  hardExcludeNegativeSee: boolean;
  useCastleRiskTolerance: boolean;
  useMidTermPlan: boolean;
  showAltCandidateNote: boolean;
  compareTooltipJa: string;
}

export const THINKING_MODE_PROFILE: Record<AIThinkingMode, ThinkingModeProfile> = {
  holistic: {
    useCommander: false,
    useClassicSynergy: false,
    usePieceMaxims: false,
    hardExcludeNegativeSee: false,
    useCastleRiskTolerance: false,
    useMidTermPlan: false,
    showAltCandidateNote: false,
    compareTooltipJa:
      '総合評価：司令・格言を挟まず、駒得・玉安全・働きを均等採点する純粋基準（見送り理由・知恵帳なし）',
  },
  king_commander: {
    useCommander: true,
    useClassicSynergy: true,
    usePieceMaxims: false,
    hardExcludeNegativeSee: true,
    useCastleRiskTolerance: false,
    useMidTermPlan: true,
    showAltCandidateNote: false,
    compareTooltipJa:
      '玉司令・駒連携：7分類連携＋号令の継続＋損な手（SEE<0）除外の堅実シンプル派（知恵帳・囲い許容幅・見送り理由なし）',
  },
  piece_autonomy: {
    useCommander: true,
    useClassicSynergy: false,
    usePieceMaxims: true,
    hardExcludeNegativeSee: false,
    useCastleRiskTolerance: true,
    useMidTermPlan: true,
    showAltCandidateNote: true,
    compareTooltipJa:
      '駒の自立：格言34項目（知恵帳）・囲い許容幅・中期作戦・互角帯40cp（初級65cp）・見送り理由すべて連動',
  },
};

export const DEFAULT_AI_THINK_MODE: AIThinkMode = 'deep';

export const DEFAULT_AI_ENGINE_OPTIONS: AIEngineOptions = {
  style: 'balanced',
  defenseTactic: 'auto',
  tacticalBias: DEFAULT_AI_TACTICAL_FOCUS,
  thinkingMode: DEFAULT_AI_THINKING_MODE,
  useOpeningBook: true,
  useEnhancedSearch: true,
  useEndgameSpecialty: true,
  thinkMode: DEFAULT_AI_THINK_MODE,
};

export const DEFAULT_MATCH_MODE: MatchMode = 'ai_vs_ai';
export const DEFAULT_AI_DIFFICULTY: Difficulty = 'master';
export const DEFAULT_PAUSE_ON_MATE = false;
export const DEFAULT_SPECTATOR_SPEED: SpectatorSpeed = 'fast';

export const SPECTATOR_SPEED_CONFIG: Record<
  SpectatorSpeed,
  {label: string; shortLabel: string; delayMs: number}
> = {
  slow: {label: '遅い', shortLabel: '遅', delayMs: 1400},
  normal: {label: '標準', shortLabel: '標', delayMs: 750},
  fast: {label: '速い', shortLabel: '速', delayMs: 280},
  manual: {label: '手動', shortLabel: '手', delayMs: 0},
};

export const DIFFICULTY_INFO: Record<
  Difficulty,
  {
    level: number;
    label: string;
    shortName: string;
    opponentName: string;
    title: string;
    description: string;
    scoreMultiplier: number;
  }
> = {
  beginner: {
    level: 1,
    label: '初級',
    shortName: '見習い',
    opponentName: '見習い棋士',
    title: '初級・見習い棋士',
    description: '基本を覚えたて。1手詰を見落とすこともあり入門に最適。',
    scoreMultiplier: 1.0,
  },
  intermediate: {
    level: 2,
    label: '中級',
    shortName: '強豪',
    opponentName: '街場の強豪',
    title: '中級・街場の強豪',
    description: '駒得と成りを堅実に狙い、1・3手詰を逃さないバランス派。',
    scoreMultiplier: 1.6,
  },
  master: {
    level: 3,
    label: '上級',
    shortName: '師範',
    opponentName: '縁側の師範',
    title: '上級・縁側の師範',
    description: '囲いと受けが鋭く、1〜5手詰を正確に読み切る本格派AI。',
    scoreMultiplier: 2.5,
  },
};

export const TIME_CONTROL_LABELS: Record<TimeControlMode, string> = {
  unlimited: '無制限',
  blitz10: '10分切れ負け',
  byoyomi5_30: '5分+秒読み30秒',
};

export const STORAGE_KEY_STATS = 'engawa_shogi_stats_v1';
export const STORAGE_KEY_DEFAULTS_VERSION = 'engawa_shogi_defaults_v2';
export const STORAGE_KEY_DEFAULTS_V3 = 'engawa_shogi_defaults_v3';
export const STORAGE_KEY_DEFAULTS_V4 = 'engawa_shogi_defaults_v4';
export const STORAGE_KEY_DEFAULTS_V5 = 'engawa_shogi_defaults_v5';
export const STORAGE_KEY_PAUSE_ON_MATE = 'engawa_shogi_pause_on_mate_v1';
export const STORAGE_KEY_BGM_ENABLED = 'engawa_shogi_bgm_enabled_v1';
export const STORAGE_KEY_SFX_ENABLED = 'engawa_shogi_sfx_enabled_v1';
export const STORAGE_KEY_DEFENSE_ASSIST = 'engawa_shogi_defense_assist_v1';
export const STORAGE_KEY_ASSIST_MODE = 'engawa_shogi_assist_mode_v1';
export const STORAGE_KEY_AI_SETTINGS = 'engawa_shogi_ai_settings_v1';
export const STORAGE_KEY_BOARD_LAYOUT_MODE =
  'engawa_shogi_board_layout_mode_v1';
