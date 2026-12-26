// tslint:disable
/* eslint-disable */
import {
  ArrowLeft,
  HelpCircle,
  Home,
  Info,
  Menu,
  Pause,
  Play,
  RotateCw,
  Settings,
  Share2,
  Shield,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {flushSync} from 'react-dom';
import {
  AI_DEFENSE_TACTIC_INFO,
  AI_STYLE_INFO,
  AI_TACTICAL_FOCUS_INFO,
  AI_TACTICAL_FOCUS_ORDER,
  AI_THINKING_MODE_INFO,
  AI_THINKING_MODE_ORDER,
  AIEngineOptions,
  AIStyle,
  AITacticalFocus,
  AIThinkingMode,
  AIThinkMode,
  ASSIST_MODE_INFO,
  ASSIST_MODE_ORDER,
  AssistMode,
  BOARD_LAYOUT_MODE_INFO,
  BOARD_LAYOUT_MODE_ORDER,
  BoardLayoutMode,
  CONCRETE_AI_STYLES,
  CONCRETE_DEFENSE_TACTICS,
  CONCRETE_TACTICAL_FOCUSES,
  CONCRETE_THINKING_MODES,
  ConcreteAIDefenseTactic,
  DEFAULT_AI_DIFFICULTY,
  DEFAULT_AI_TACTICAL_FOCUS,
  DEFAULT_AI_THINKING_MODE,
  DEFAULT_AI_THINK_MODE,
  DEFAULT_ASSIST_MODE,
  DEFAULT_BOARD_LAYOUT_MODE,
  DEFAULT_MATCH_MODE,
  DEFAULT_PAUSE_ON_MATE,
  DEFAULT_SPECTATOR_SPEED,
  DIFFICULTY_INFO,
  Difficulty,
  getConfig,
  MatchMode,
  pickRandomConcrete,
  SPECTATOR_SPEED_CONFIG,
  SpectatorSpeed,
  STORAGE_KEY_AI_SETTINGS,
  STORAGE_KEY_ASSIST_MODE,
  STORAGE_KEY_BOARD_LAYOUT_MODE,
  STORAGE_KEY_DEFAULTS_V3,
  STORAGE_KEY_DEFAULTS_V4,
  STORAGE_KEY_DEFAULTS_V5,
  STORAGE_KEY_DEFAULTS_VERSION,
  STORAGE_KEY_DEFENSE_ASSIST,
  STORAGE_KEY_PAUSE_ON_MATE,
  STORAGE_KEY_SFX_ENABLED,
  STORAGE_KEY_STATS,
  THEME,
  TIME_CONTROL_LABELS,
  TimeControlMode,
  TurnChoice,
} from './constants';
import {
  loadPieceMaximConfig,
  MaximPieceGroup,
  PieceMaximConfig,
  savePieceMaximConfig,
} from './pieceMaxims';
import {
  analyzeAttackAssist,
  analyzeEndgamePosition,
  attachTacticalCandidatesToAnalysis,
  AttackAssistLevel,
  AttackAssistResult,
  AttackCandidate,
  attackLevelRank,
  MatePlyDepth,
  PositionEndgameAnalysis,
} from './endgameAnalyzer';
import {
  buildFallbackResignDiagnosis,
  buildResignDiagnosis,
  getResignChipStyle,
} from './resignDiagnosis';
import {
  analyzeDefenseAssist,
  AutonomousMateDiscovery,
  chooseAIMoveAsync,
  computeHintMove,
  computeKingCommanderDirective,
  computeUnifiedKingCrisisStatus,
  DefenseAssistResult,
  DefenseCategory,
  DefenseRecommendation,
  DefenseSafetyKind,
  extractSharedDefenseCandidates,
  getDefenseMoveKey,
  HintKind,
  KingCommanderDirective,
  resetAIResignCounters,
  resetKingCommanderHistory,
  ResignEvidenceChip,
  ResignReasonCode,
  ResignTurningPoint,
} from './shogiAI';
import {
  AdoptedProposalInfo,
  applyMoveRaw,
  BasePieceType,
  Board,
  calculateMaterialScore,
  canDeclareNyugyoku,
  cloneBoard,
  cloneHands,
  cloneState,
  computePositionKey,
  createInitialState,
  describeMoveReason,
  detectCastleFormation,
  evaluateNyugyoku,
  executeMove,
  findForcedMate,
  formatKifuNotation,
  formatWaivedResignLabel,
  GameResolution,
  getLegalMoves,
  HandPieceType,
  Hands,
  hasAnyLegalMove,
  isInCheck,
  MateAnalysis,
  MateTsumeroAnalysis,
  oppositeSide,
  PIECE_KANJI,
  ShogiMove,
  ShogiState,
  Side,
  SideThreatStatus,
} from './shogiEngine';
import {
  BoardLayout,
  CalloutBanner,
  computeBoardLayout,
  formatPerspectiveStatus,
  FurigomaAnim,
  getSquareCenter,
  hitTestCanvas,
  KifuPreviewOrigin,
  LandingGlint,
  LegalTargetRenderInfo,
  MoveAnimation,
  Particle,
  renderShogiScene,
  ResignBoardHighlight,
} from './shogiRenderer';
import {
  GameHighlightItem,
  GameHighlightTone,
  getHighlightToneStyles,
  getKifuTransitionBadgeClass,
  GuideTab,
  HowToPlayModal,
  KifuModal,
  KifuTagInfo,
  KifuTransitionInfo,
  KifuTransitionKind,
  PromotionModal,
} from './ShogiModals';
import {ShareModal} from './ShareModal';
import {
  BoardFlankKomadai,
  ClockDisplayValue,
  DefenseAssistIdleCard,
  KifuSlideDrawer,
  ResignDrawerSummary,
  SideMateStatusCard,
  SideNameplateCard,
  SideStrategyPillInfo,
} from './ShogiSidePanels';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  createFixedStepper,
  gameAudio,
  GameState,
  MenuOverlay,
  prepareCanvas,
  useAssets,
  useAutoFocus,
  useInput,
  useIsMobile,
  usePageVisibility,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

const BACKGROUND_MUSIC_URL = 'assets/audio/bgm_engawa_shogi.mp3';

const ASSETS_MANIFEST: Record<string, string> = {
  bg_engawa_tatami: 'assets/images/bg_engawa_tatami.png',
  shogi_board_wood: 'assets/images/shogi_board_wood.png',
  komadai_tray: 'assets/images/komadai_tray.png',
  koma_wood_blank: 'assets/images/koma_wood_blank.png',
  koma_promoted_blank: 'assets/images/koma_promoted_blank.png',
  victory_crest_icon: 'assets/images/victory_crest_icon.png',
  yunomi_teacup: 'assets/images/yunomi_teacup.png',
};

const TOTAL_LEVELS = 3;

const KIFU_PREVIEW_DWELL_MS = 180;
const KIFU_PREVIEW_MODAL_DWELL_MS = 220;
const KIFU_MOVE_ANIM_DURATION_MS = 240;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

interface LocalStats {
  gamesPlayed: number;
  wins: number;
  bestScore: number;
  winsByDifficulty: Record<Difficulty, number>;
}

const DEFAULT_STATS: LocalStats = {
  gamesPlayed: 0,
  wins: 0,
  bestScore: 0,
  winsByDifficulty: {beginner: 0, intermediate: 0, master: 0},
};

function loadLocalStats(): LocalStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STATS);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<LocalStats>;
    return {
      gamesPlayed: parsed.gamesPlayed ?? 0,
      wins: parsed.wins ?? 0,
      bestScore: parsed.bestScore ?? 0,
      winsByDifficulty: {
        beginner: parsed.winsByDifficulty?.beginner ?? 0,
        intermediate: parsed.winsByDifficulty?.intermediate ?? 0,
        master: parsed.winsByDifficulty?.master ?? 0,
      },
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveLocalStats(stats: LocalStats): void {
  try {
    localStorage.setItem(STORAGE_KEY_STATS, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

function runOneTimeDefaultsMigration(): void {
  try {
    // One-time defaults migration (v2): default pauseOnMate to OFF while preserving
    // all saved stats, high scores, audio prefs, assist mode, and AI engine preferences.
    if (localStorage.getItem(STORAGE_KEY_DEFAULTS_VERSION) !== '1') {
      localStorage.setItem(
        STORAGE_KEY_PAUSE_ON_MATE,
        DEFAULT_PAUSE_ON_MATE ? 'true' : 'false',
      );
      localStorage.setItem(STORAGE_KEY_DEFAULTS_VERSION, '1');
    }

    // One-time defaults migration (v3): default AI thinking time to 'deep' (じっくり)
    // while preserving saved stats, high scores, and other AI engine preferences.
    if (localStorage.getItem(STORAGE_KEY_DEFAULTS_V3) !== '1') {
      const rawAi = localStorage.getItem(STORAGE_KEY_AI_SETTINGS);
      if (rawAi) {
        try {
          const parsed = JSON.parse(rawAi) as Partial<PersistedAIEnginePrefs>;
          const migrated: PersistedAIEnginePrefs = {
            tacticalBias: isValidTacticalFocus(parsed.tacticalBias)
              ? parsed.tacticalBias
              : DEFAULT_AI_ENGINE_PREFS.tacticalBias,
            tacticalBiasIsAuto:
              typeof parsed.tacticalBiasIsAuto === 'boolean'
                ? parsed.tacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.tacticalBiasIsAuto,
            spectatorSenteTacticalBias: isValidTacticalFocus(
              parsed.spectatorSenteTacticalBias,
            )
              ? parsed.spectatorSenteTacticalBias
              : DEFAULT_AI_ENGINE_PREFS.spectatorSenteTacticalBias,
            spectatorSenteTacticalBiasIsAuto:
              typeof parsed.spectatorSenteTacticalBiasIsAuto === 'boolean'
                ? parsed.spectatorSenteTacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorSenteTacticalBiasIsAuto,
            spectatorGoteTacticalBias: isValidTacticalFocus(
              parsed.spectatorGoteTacticalBias,
            )
              ? parsed.spectatorGoteTacticalBias
              : DEFAULT_AI_ENGINE_PREFS.spectatorGoteTacticalBias,
            spectatorGoteTacticalBiasIsAuto:
              typeof parsed.spectatorGoteTacticalBiasIsAuto === 'boolean'
                ? parsed.spectatorGoteTacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorGoteTacticalBiasIsAuto,
            thinkingMode: isValidThinkingMode(parsed.thinkingMode)
              ? parsed.thinkingMode
              : DEFAULT_AI_ENGINE_PREFS.thinkingMode,
            thinkingModeIsAuto:
              typeof parsed.thinkingModeIsAuto === 'boolean'
                ? parsed.thinkingModeIsAuto
                : DEFAULT_AI_ENGINE_PREFS.thinkingModeIsAuto,
            spectatorSenteThinkingMode: isValidThinkingMode(
              parsed.spectatorSenteThinkingMode,
            )
              ? parsed.spectatorSenteThinkingMode
              : DEFAULT_AI_ENGINE_PREFS.spectatorSenteThinkingMode,
            spectatorSenteThinkingModeIsAuto:
              typeof parsed.spectatorSenteThinkingModeIsAuto === 'boolean'
                ? parsed.spectatorSenteThinkingModeIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorSenteThinkingModeIsAuto,
            spectatorGoteThinkingMode: isValidThinkingMode(
              parsed.spectatorGoteThinkingMode,
            )
              ? parsed.spectatorGoteThinkingMode
              : DEFAULT_AI_ENGINE_PREFS.spectatorGoteThinkingMode,
            spectatorGoteThinkingModeIsAuto:
              typeof parsed.spectatorGoteThinkingModeIsAuto === 'boolean'
                ? parsed.spectatorGoteThinkingModeIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorGoteThinkingModeIsAuto,
            useOpeningBook:
              typeof parsed.useOpeningBook === 'boolean'
                ? parsed.useOpeningBook
                : DEFAULT_AI_ENGINE_PREFS.useOpeningBook,
            useEnhancedSearch:
              typeof parsed.useEnhancedSearch === 'boolean'
                ? parsed.useEnhancedSearch
                : DEFAULT_AI_ENGINE_PREFS.useEnhancedSearch,
            useEndgameSpecialty:
              typeof parsed.useEndgameSpecialty === 'boolean'
                ? parsed.useEndgameSpecialty
                : DEFAULT_AI_ENGINE_PREFS.useEndgameSpecialty,
            aiThinkMode: DEFAULT_AI_THINK_MODE,
            aiResignEnabled:
              typeof parsed.aiResignEnabled === 'boolean'
                ? parsed.aiResignEnabled
                : DEFAULT_AI_ENGINE_PREFS.aiResignEnabled,
          };
          localStorage.setItem(
            STORAGE_KEY_AI_SETTINGS,
            JSON.stringify(migrated),
          );
        } catch {
          localStorage.removeItem(STORAGE_KEY_AI_SETTINGS);
        }
      }
      localStorage.setItem(STORAGE_KEY_DEFAULTS_V3, '1');
    }

    // One-time defaults migration (v4): default 思考傾向 (`tacticalBias` and per-side
    // AI vs AI `spectatorSenteTacticalBias` / `spectatorGoteTacticalBias`) to おまかせ (random)
    // while preserving stats, high scores, and all other preferences (thinkMode=deep, etc.).
    if (localStorage.getItem(STORAGE_KEY_DEFAULTS_V4) !== '1') {
      const rawAi = localStorage.getItem(STORAGE_KEY_AI_SETTINGS);
      if (rawAi) {
        try {
          const parsed = JSON.parse(rawAi) as Partial<PersistedAIEnginePrefs>;
          const migrated: PersistedAIEnginePrefs = {
            tacticalBias: pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES),
            tacticalBiasIsAuto: true,
            spectatorSenteTacticalBias: pickRandomConcrete(
              CONCRETE_TACTICAL_FOCUSES,
            ),
            spectatorSenteTacticalBiasIsAuto: true,
            spectatorGoteTacticalBias: pickRandomConcrete(
              CONCRETE_TACTICAL_FOCUSES,
            ),
            spectatorGoteTacticalBiasIsAuto: true,
            thinkingMode: isValidThinkingMode(parsed.thinkingMode)
              ? parsed.thinkingMode
              : pickRandomConcrete(CONCRETE_THINKING_MODES),
            thinkingModeIsAuto:
              typeof parsed.thinkingModeIsAuto === 'boolean'
                ? parsed.thinkingModeIsAuto
                : true,
            spectatorSenteThinkingMode: isValidThinkingMode(
              parsed.spectatorSenteThinkingMode,
            )
              ? parsed.spectatorSenteThinkingMode
              : pickRandomConcrete(CONCRETE_THINKING_MODES),
            spectatorSenteThinkingModeIsAuto:
              typeof parsed.spectatorSenteThinkingModeIsAuto === 'boolean'
                ? parsed.spectatorSenteThinkingModeIsAuto
                : true,
            spectatorGoteThinkingMode: isValidThinkingMode(
              parsed.spectatorGoteThinkingMode,
            )
              ? parsed.spectatorGoteThinkingMode
              : pickRandomConcrete(CONCRETE_THINKING_MODES),
            spectatorGoteThinkingModeIsAuto:
              typeof parsed.spectatorGoteThinkingModeIsAuto === 'boolean'
                ? parsed.spectatorGoteThinkingModeIsAuto
                : true,
            useOpeningBook:
              typeof parsed.useOpeningBook === 'boolean'
                ? parsed.useOpeningBook
                : DEFAULT_AI_ENGINE_PREFS.useOpeningBook,
            useEnhancedSearch:
              typeof parsed.useEnhancedSearch === 'boolean'
                ? parsed.useEnhancedSearch
                : DEFAULT_AI_ENGINE_PREFS.useEnhancedSearch,
            useEndgameSpecialty:
              typeof parsed.useEndgameSpecialty === 'boolean'
                ? parsed.useEndgameSpecialty
                : DEFAULT_AI_ENGINE_PREFS.useEndgameSpecialty,
            aiThinkMode:
              parsed.aiThinkMode === 'deep' || parsed.aiThinkMode === 'standard'
                ? parsed.aiThinkMode
                : DEFAULT_AI_THINK_MODE,
            aiResignEnabled:
              typeof parsed.aiResignEnabled === 'boolean'
                ? parsed.aiResignEnabled
                : DEFAULT_AI_ENGINE_PREFS.aiResignEnabled,
          };
          localStorage.setItem(
            STORAGE_KEY_AI_SETTINGS,
            JSON.stringify(migrated),
          );
        } catch {
          localStorage.removeItem(STORAGE_KEY_AI_SETTINGS);
        }
      }
      localStorage.setItem(STORAGE_KEY_DEFAULTS_V4, '1');
    }

    // One-time defaults migration (v5): default 思考方式 (`thinkingMode` and per-side
    // AI vs AI `spectatorSenteThinkingMode` / `spectatorGoteThinkingMode`) to
    // `'king_commander'` (玉司令・駒連携) while preserving stats, high scores, and all
    // other preferences (tacticalBias, thinkMode=deep, etc.). Subsequent manual switches
    // by the user are persisted and honored across reloads.
    if (localStorage.getItem(STORAGE_KEY_DEFAULTS_V5) !== '1') {
      const rawAi = localStorage.getItem(STORAGE_KEY_AI_SETTINGS);
      if (rawAi) {
        try {
          const parsed = JSON.parse(rawAi) as Partial<PersistedAIEnginePrefs>;
          const migrated: PersistedAIEnginePrefs = {
            tacticalBias: isValidTacticalFocus(parsed.tacticalBias)
              ? parsed.tacticalBias
              : DEFAULT_AI_ENGINE_PREFS.tacticalBias,
            tacticalBiasIsAuto:
              typeof parsed.tacticalBiasIsAuto === 'boolean'
                ? parsed.tacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.tacticalBiasIsAuto,
            spectatorSenteTacticalBias: isValidTacticalFocus(
              parsed.spectatorSenteTacticalBias,
            )
              ? parsed.spectatorSenteTacticalBias
              : DEFAULT_AI_ENGINE_PREFS.spectatorSenteTacticalBias,
            spectatorSenteTacticalBiasIsAuto:
              typeof parsed.spectatorSenteTacticalBiasIsAuto === 'boolean'
                ? parsed.spectatorSenteTacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorSenteTacticalBiasIsAuto,
            spectatorGoteTacticalBias: isValidTacticalFocus(
              parsed.spectatorGoteTacticalBias,
            )
              ? parsed.spectatorGoteTacticalBias
              : DEFAULT_AI_ENGINE_PREFS.spectatorGoteTacticalBias,
            spectatorGoteTacticalBiasIsAuto:
              typeof parsed.spectatorGoteTacticalBiasIsAuto === 'boolean'
                ? parsed.spectatorGoteTacticalBiasIsAuto
                : DEFAULT_AI_ENGINE_PREFS.spectatorGoteTacticalBiasIsAuto,
            thinkingMode: DEFAULT_AI_THINKING_MODE,
            thinkingModeIsAuto: false,
            spectatorSenteThinkingMode: DEFAULT_AI_THINKING_MODE,
            spectatorSenteThinkingModeIsAuto: false,
            spectatorGoteThinkingMode: DEFAULT_AI_THINKING_MODE,
            spectatorGoteThinkingModeIsAuto: false,
            useOpeningBook:
              typeof parsed.useOpeningBook === 'boolean'
                ? parsed.useOpeningBook
                : DEFAULT_AI_ENGINE_PREFS.useOpeningBook,
            useEnhancedSearch:
              typeof parsed.useEnhancedSearch === 'boolean'
                ? parsed.useEnhancedSearch
                : DEFAULT_AI_ENGINE_PREFS.useEnhancedSearch,
            useEndgameSpecialty:
              typeof parsed.useEndgameSpecialty === 'boolean'
                ? parsed.useEndgameSpecialty
                : DEFAULT_AI_ENGINE_PREFS.useEndgameSpecialty,
            aiThinkMode:
              parsed.aiThinkMode === 'deep' || parsed.aiThinkMode === 'standard'
                ? parsed.aiThinkMode
                : DEFAULT_AI_THINK_MODE,
            aiResignEnabled:
              typeof parsed.aiResignEnabled === 'boolean'
                ? parsed.aiResignEnabled
                : DEFAULT_AI_ENGINE_PREFS.aiResignEnabled,
          };
          localStorage.setItem(
            STORAGE_KEY_AI_SETTINGS,
            JSON.stringify(migrated),
          );
        } catch {
          localStorage.removeItem(STORAGE_KEY_AI_SETTINGS);
        }
      }
      localStorage.setItem(STORAGE_KEY_DEFAULTS_V5, '1');
    }
  } catch {
    // Ignore storage errors
  }
}

function loadPauseOnMate(): boolean {
  runOneTimeDefaultsMigration();
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PAUSE_ON_MATE);
    if (raw === null) return DEFAULT_PAUSE_ON_MATE;
    return raw === 'true';
  } catch {
    return DEFAULT_PAUSE_ON_MATE;
  }
}

function savePauseOnMate(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_PAUSE_ON_MATE, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

function loadStoredBool(key: string, defaultValue: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw !== 'false';
  } catch {
    return defaultValue;
  }
}

function saveStoredBool(key: string, enabled: boolean): void {
  try {
    localStorage.setItem(key, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors
  }
}

function loadBoardLayoutMode(): BoardLayoutMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BOARD_LAYOUT_MODE);
    if (
      raw === 'header' ||
      raw === 'footer' ||
      raw === 'top-bottom' ||
      raw === 'max-board'
    ) {
      return raw;
    }
    return DEFAULT_BOARD_LAYOUT_MODE;
  } catch {
    return DEFAULT_BOARD_LAYOUT_MODE;
  }
}

function saveBoardLayoutMode(mode: BoardLayoutMode): void {
  try {
    localStorage.setItem(STORAGE_KEY_BOARD_LAYOUT_MODE, mode);
  } catch {
    // Ignore storage quota errors
  }
}

function loadAssistMode(): AssistMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ASSIST_MODE);
    if (raw === 'both' || raw === 'defense' || raw === 'off') {
      return raw;
    }
    // Gracefully migrate legacy boolean `engawa_shogi_defense_assist_v1`
    const legacy = localStorage.getItem(STORAGE_KEY_DEFENSE_ASSIST);
    if (legacy === 'false') return 'off';
    return DEFAULT_ASSIST_MODE;
  } catch {
    return DEFAULT_ASSIST_MODE;
  }
}

function saveAssistMode(mode: AssistMode): void {
  try {
    localStorage.setItem(STORAGE_KEY_ASSIST_MODE, mode);
    localStorage.setItem(
      STORAGE_KEY_DEFENSE_ASSIST,
      mode !== 'off' ? 'true' : 'false',
    );
  } catch {
    // Ignore storage quota errors
  }
}

function levelToDifficulty(level: number): Difficulty {
  if (level >= 3) return 'master';
  if (level === 2) return 'intermediate';
  return 'beginner';
}

function difficultyToLevel(diff: Difficulty): number {
  return DIFFICULTY_INFO[diff].level;
}

function isValidTacticalFocus(val: unknown): val is AITacticalFocus {
  return (
    val === 'balanced' ||
    val === 'attack_race' ||
    val === 'castle_first' ||
    val === 'tenacious_defense'
  );
}

function isValidThinkingMode(val: unknown): val is AIThinkingMode {
  return (
    val === 'holistic' ||
    val === 'king_commander' ||
    val === 'piece_autonomy'
  );
}

interface AISettingsState {
  aiStyle: AIStyle;
  aiStyleIsAuto: boolean;
  aiDefenseTactic: ConcreteAIDefenseTactic;
  aiDefenseIsAuto: boolean;
  spectatorSenteStyle: AIStyle;
  spectatorSenteStyleIsAuto: boolean;
  spectatorSenteDefense: ConcreteAIDefenseTactic;
  spectatorSenteDefenseIsAuto: boolean;
  spectatorGoteStyle: AIStyle;
  spectatorGoteStyleIsAuto: boolean;
  spectatorGoteDefense: ConcreteAIDefenseTactic;
  spectatorGoteDefenseIsAuto: boolean;
  tacticalBias: AITacticalFocus;
  tacticalBiasIsAuto: boolean;
  spectatorSenteTacticalBias: AITacticalFocus;
  spectatorSenteTacticalBiasIsAuto: boolean;
  spectatorGoteTacticalBias: AITacticalFocus;
  spectatorGoteTacticalBiasIsAuto: boolean;
  thinkingMode: AIThinkingMode;
  thinkingModeIsAuto: boolean;
  spectatorSenteThinkingMode: AIThinkingMode;
  spectatorSenteThinkingModeIsAuto: boolean;
  spectatorGoteThinkingMode: AIThinkingMode;
  spectatorGoteThinkingModeIsAuto: boolean;
  useOpeningBook: boolean;
  useEnhancedSearch: boolean;
  useEndgameSpecialty: boolean;
  aiThinkMode: AIThinkMode;
  aiResignEnabled: boolean;
}

interface PersistedAIEnginePrefs {
  tacticalBias: AITacticalFocus;
  tacticalBiasIsAuto: boolean;
  spectatorSenteTacticalBias: AITacticalFocus;
  spectatorSenteTacticalBiasIsAuto: boolean;
  spectatorGoteTacticalBias: AITacticalFocus;
  spectatorGoteTacticalBiasIsAuto: boolean;
  thinkingMode: AIThinkingMode;
  thinkingModeIsAuto: boolean;
  spectatorSenteThinkingMode: AIThinkingMode;
  spectatorSenteThinkingModeIsAuto: boolean;
  spectatorGoteThinkingMode: AIThinkingMode;
  spectatorGoteThinkingModeIsAuto: boolean;
  useOpeningBook: boolean;
  useEnhancedSearch: boolean;
  useEndgameSpecialty: boolean;
  aiThinkMode: AIThinkMode;
  aiResignEnabled: boolean;
}

const DEFAULT_AI_ENGINE_PREFS: PersistedAIEnginePrefs = {
  tacticalBias: DEFAULT_AI_TACTICAL_FOCUS,
  tacticalBiasIsAuto: true,
  spectatorSenteTacticalBias: DEFAULT_AI_TACTICAL_FOCUS,
  spectatorSenteTacticalBiasIsAuto: true,
  spectatorGoteTacticalBias: DEFAULT_AI_TACTICAL_FOCUS,
  spectatorGoteTacticalBiasIsAuto: true,
  thinkingMode: DEFAULT_AI_THINKING_MODE,
  thinkingModeIsAuto: false,
  spectatorSenteThinkingMode: DEFAULT_AI_THINKING_MODE,
  spectatorSenteThinkingModeIsAuto: false,
  spectatorGoteThinkingMode: DEFAULT_AI_THINKING_MODE,
  spectatorGoteThinkingModeIsAuto: false,
  useOpeningBook: true,
  useEnhancedSearch: true,
  useEndgameSpecialty: true,
  aiThinkMode: DEFAULT_AI_THINK_MODE,
  aiResignEnabled: true,
};

function loadAIEnginePrefs(): PersistedAIEnginePrefs {
  runOneTimeDefaultsMigration();
  const createFreshAutoPrefs = (): PersistedAIEnginePrefs => ({
    tacticalBias: pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES),
    tacticalBiasIsAuto: true,
    spectatorSenteTacticalBias: pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES),
    spectatorSenteTacticalBiasIsAuto: true,
    spectatorGoteTacticalBias: pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES),
    spectatorGoteTacticalBiasIsAuto: true,
    thinkingMode: DEFAULT_AI_THINKING_MODE,
    thinkingModeIsAuto: false,
    spectatorSenteThinkingMode: DEFAULT_AI_THINKING_MODE,
    spectatorSenteThinkingModeIsAuto: false,
    spectatorGoteThinkingMode: DEFAULT_AI_THINKING_MODE,
    spectatorGoteThinkingModeIsAuto: false,
    useOpeningBook: DEFAULT_AI_ENGINE_PREFS.useOpeningBook,
    useEnhancedSearch: DEFAULT_AI_ENGINE_PREFS.useEnhancedSearch,
    useEndgameSpecialty: DEFAULT_AI_ENGINE_PREFS.useEndgameSpecialty,
    aiThinkMode: DEFAULT_AI_ENGINE_PREFS.aiThinkMode,
    aiResignEnabled: DEFAULT_AI_ENGINE_PREFS.aiResignEnabled,
  });

  try {
    const raw = localStorage.getItem(STORAGE_KEY_AI_SETTINGS);
    if (!raw) return createFreshAutoPrefs();
    const parsed = JSON.parse(raw) as Partial<PersistedAIEnginePrefs>;
    const vsAiAuto =
      typeof parsed.tacticalBiasIsAuto === 'boolean'
        ? parsed.tacticalBiasIsAuto
        : true;
    const senteAuto =
      typeof parsed.spectatorSenteTacticalBiasIsAuto === 'boolean'
        ? parsed.spectatorSenteTacticalBiasIsAuto
        : true;
    const goteAuto =
      typeof parsed.spectatorGoteTacticalBiasIsAuto === 'boolean'
        ? parsed.spectatorGoteTacticalBiasIsAuto
        : true;
    const rawVsAiMode = parsed.thinkingMode as unknown;
    const rawSenteMode = parsed.spectatorSenteThinkingMode as unknown;
    const rawGoteMode = parsed.spectatorGoteThinkingMode as unknown;
    const vsAiThinkingAuto =
      rawVsAiMode === 'auto'
        ? true
        : typeof parsed.thinkingModeIsAuto === 'boolean'
          ? parsed.thinkingModeIsAuto
          : false;
    const senteThinkingAuto =
      rawSenteMode === 'auto'
        ? true
        : typeof parsed.spectatorSenteThinkingModeIsAuto === 'boolean'
          ? parsed.spectatorSenteThinkingModeIsAuto
          : false;
    const goteThinkingAuto =
      rawGoteMode === 'auto'
        ? true
        : typeof parsed.spectatorGoteThinkingModeIsAuto === 'boolean'
          ? parsed.spectatorGoteThinkingModeIsAuto
          : false;

    return {
      tacticalBias: vsAiAuto
        ? pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES)
        : isValidTacticalFocus(parsed.tacticalBias)
          ? parsed.tacticalBias
          : DEFAULT_AI_TACTICAL_FOCUS,
      tacticalBiasIsAuto: vsAiAuto,
      spectatorSenteTacticalBias: senteAuto
        ? pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES)
        : isValidTacticalFocus(parsed.spectatorSenteTacticalBias)
          ? parsed.spectatorSenteTacticalBias
          : DEFAULT_AI_TACTICAL_FOCUS,
      spectatorSenteTacticalBiasIsAuto: senteAuto,
      spectatorGoteTacticalBias: goteAuto
        ? pickRandomConcrete(CONCRETE_TACTICAL_FOCUSES)
        : isValidTacticalFocus(parsed.spectatorGoteTacticalBias)
          ? parsed.spectatorGoteTacticalBias
          : DEFAULT_AI_TACTICAL_FOCUS,
      spectatorGoteTacticalBiasIsAuto: goteAuto,
      thinkingMode: vsAiThinkingAuto
        ? pickRandomConcrete(CONCRETE_THINKING_MODES)
        : isValidThinkingMode(parsed.thinkingMode)
          ? parsed.thinkingMode
          : DEFAULT_AI_THINKING_MODE,
      thinkingModeIsAuto: vsAiThinkingAuto,
      spectatorSenteThinkingMode: senteThinkingAuto
        ? pickRandomConcrete(CONCRETE_THINKING_MODES)
        : isValidThinkingMode(parsed.spectatorSenteThinkingMode)
          ? parsed.spectatorSenteThinkingMode
          : DEFAULT_AI_THINKING_MODE,
      spectatorSenteThinkingModeIsAuto: senteThinkingAuto,
      spectatorGoteThinkingMode: goteThinkingAuto
        ? pickRandomConcrete(CONCRETE_THINKING_MODES)
        : isValidThinkingMode(parsed.spectatorGoteThinkingMode)
          ? parsed.spectatorGoteThinkingMode
          : DEFAULT_AI_THINKING_MODE,
      spectatorGoteThinkingModeIsAuto: goteThinkingAuto,
      useOpeningBook:
        typeof parsed.useOpeningBook === 'boolean'
          ? parsed.useOpeningBook
          : DEFAULT_AI_ENGINE_PREFS.useOpeningBook,
      useEnhancedSearch:
        typeof parsed.useEnhancedSearch === 'boolean'
          ? parsed.useEnhancedSearch
          : DEFAULT_AI_ENGINE_PREFS.useEnhancedSearch,
      useEndgameSpecialty:
        typeof parsed.useEndgameSpecialty === 'boolean'
          ? parsed.useEndgameSpecialty
          : DEFAULT_AI_ENGINE_PREFS.useEndgameSpecialty,
      aiThinkMode:
        parsed.aiThinkMode === 'deep' || parsed.aiThinkMode === 'standard'
          ? parsed.aiThinkMode
          : DEFAULT_AI_ENGINE_PREFS.aiThinkMode,
      aiResignEnabled:
        typeof parsed.aiResignEnabled === 'boolean'
          ? parsed.aiResignEnabled
          : DEFAULT_AI_ENGINE_PREFS.aiResignEnabled,
    };
  } catch {
    return createFreshAutoPrefs();
  }
}

const IBISHA_COMPATIBLE_DEFENSES: readonly ConcreteAIDefenseTactic[] = [
  'yagura',
  'gangi',
  'anaguma',
];
const FURIBISHA_COMPATIBLE_DEFENSES: readonly ConcreteAIDefenseTactic[] = [
  'mino',
  'anaguma',
];

function pickCompatibleDefenseTactic(
  style: AIStyle,
  exclude?: ConcreteAIDefenseTactic,
): ConcreteAIDefenseTactic {
  const pool =
    style === 'ibisha_attack'
      ? IBISHA_COMPATIBLE_DEFENSES
      : style === 'furibisha_sabaki'
        ? FURIBISHA_COMPATIBLE_DEFENSES
        : CONCRETE_DEFENSE_TACTICS;
  return pickRandomConcrete(pool, exclude);
}

/**
 * Initializes Attack/Style and Castle slots to `おまかせ` (`IsAuto = true`) with Shogi-coherent
 * random concrete pairings, and loads `思考傾向` preferences (defaulting to `おまかせ` with
 * random pre-rolls while respecting any explicit concrete selection saved by the user after migration).
 */
function createInitialAISettings(): AISettingsState {
  const prefs = loadAIEnginePrefs();
  const aiStyle = pickRandomConcrete(CONCRETE_AI_STYLES);
  const spectatorSenteStyle = pickRandomConcrete(CONCRETE_AI_STYLES);
  const spectatorGoteStyle = pickRandomConcrete(CONCRETE_AI_STYLES);
  return {
    aiStyle,
    aiStyleIsAuto: true,
    aiDefenseTactic: pickCompatibleDefenseTactic(aiStyle),
    aiDefenseIsAuto: true,
    spectatorSenteStyle,
    spectatorSenteStyleIsAuto: true,
    spectatorSenteDefense: pickCompatibleDefenseTactic(spectatorSenteStyle),
    spectatorSenteDefenseIsAuto: true,
    spectatorGoteStyle,
    spectatorGoteStyleIsAuto: true,
    spectatorGoteDefense: pickCompatibleDefenseTactic(spectatorGoteStyle),
    spectatorGoteDefenseIsAuto: true,
    ...prefs,
  };
}

function saveAIEnginePrefs(settings: AISettingsState): void {
  try {
    const prefs: PersistedAIEnginePrefs = {
      tacticalBias: settings.tacticalBias,
      tacticalBiasIsAuto: settings.tacticalBiasIsAuto,
      spectatorSenteTacticalBias: settings.spectatorSenteTacticalBias,
      spectatorSenteTacticalBiasIsAuto:
        settings.spectatorSenteTacticalBiasIsAuto,
      spectatorGoteTacticalBias: settings.spectatorGoteTacticalBias,
      spectatorGoteTacticalBiasIsAuto: settings.spectatorGoteTacticalBiasIsAuto,
      thinkingMode: settings.thinkingMode,
      thinkingModeIsAuto: settings.thinkingModeIsAuto,
      spectatorSenteThinkingMode: settings.spectatorSenteThinkingMode,
      spectatorSenteThinkingModeIsAuto:
        settings.spectatorSenteThinkingModeIsAuto,
      spectatorGoteThinkingMode: settings.spectatorGoteThinkingMode,
      spectatorGoteThinkingModeIsAuto: settings.spectatorGoteThinkingModeIsAuto,
      useOpeningBook: settings.useOpeningBook,
      useEnhancedSearch: settings.useEnhancedSearch,
      useEndgameSpecialty: settings.useEndgameSpecialty,
      aiThinkMode: settings.aiThinkMode,
      aiResignEnabled: settings.aiResignEnabled,
    };
    localStorage.setItem(STORAGE_KEY_AI_SETTINGS, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function formatAiLabel(
  side: Side,
  diff: Difficulty,
  withMark = false,
  style?: AIStyle,
  defense?: ConcreteAIDefenseTactic,
  tacticalBias?: AITacticalFocus,
): string {
  const prefix =
    side === 'SENTE'
      ? withMark
        ? '▲ 先手AI'
        : '先手AI'
      : withMark
        ? '△ 後手AI'
        : '後手AI';
  const styleTag = style ? `・${AI_STYLE_INFO[style].shortLabel}` : '';
  const defenseTag = defense
    ? `・${AI_DEFENSE_TACTIC_INFO[defense].shortLabel}`
    : '';
  const focusTag = tacticalBias
    ? `・${AI_TACTICAL_FOCUS_INFO[tacticalBias].shortLabel}`
    : '';
  return `${prefix}（${DIFFICULTY_INFO[diff].shortName}${styleTag}${defenseTag}${focusTag}）`;
}

function formatOpponentLabel(
  diff: Difficulty,
  style: AIStyle,
  defense: ConcreteAIDefenseTactic,
): string {
  return `${DIFFICULTY_INFO[diff].shortName}（${AI_STYLE_INFO[style].shortLabel}・${AI_DEFENSE_TACTIC_INFO[defense].shortLabel}）`;
}

function formatSideMark(side: Side): string {
  return side === 'SENTE' ? '▲先手' : '△後手';
}

// --- Active Input Touch Detection (per html_mobile_compatibility) ---
interface TouchModeState {
  usingTouch: boolean;
}

const isCoarsePointer = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches ?? false);

function useTouchMode(touch: React.MutableRefObject<TouchModeState>): boolean {
  const [showTouchControls, setShowTouchControls] = useState(isCoarsePointer);
  useEffect(() => {
    touch.current.usingTouch = isCoarsePointer();
    const onPointerDown = (e: PointerEvent) => {
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      touch.current.usingTouch = isTouch;
      setShowTouchControls(isTouch);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (
        e.isComposing ||
        e.keyCode === 229 ||
        el?.isContentEditable ||
        el?.closest?.('input, textarea, select')
      ) {
        return;
      }
      if (
        e.key === 'Unidentified' ||
        e.key.startsWith('AudioVolume') ||
        e.key.startsWith('Media')
      ) {
        return;
      }
      touch.current.usingTouch = false;
      setShowTouchControls(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [touch]);
  return showTouchControls;
}

interface ScoreBreakdown {
  base: number;
  material: number;
  efficiency: number;
  total: number;
}

interface SpectatorMatePauseReason {
  attacker: Side;
  mateInPlies: MatePlyDepth;
  firstMove?: ShogiMove;
  moveCount: number;
  autoPaused: boolean;
}

interface BoardNoticeState {
  title: string;
  detail?: string;
  tone:
    | 'sumi'
    | 'vermilion'
    | 'gold'
    | 'emerald'
    | 'amberRed'
    | 'roseCrimson'
    | 'goldDouble'
    | 'topChanceEmerald'
    | 'topChanceGold'
    | 'bottomDangerOrange'
    | 'bottomDangerRed';
}

interface ResignReasonState {
  shortLabel: string;
  detail: string;
  resignedSide: Side;
  isHumanResign?: boolean;
  code?: ResignReasonCode;
  summaryLine?: string;
  quoteLine?: string;
  chips?: ResignEvidenceChip[];
  turningPoints?: ResignTurningPoint[];
}

interface SavedResignSnapshot {
  state: ShogiState;
  timeline: TimelineSnapshot[];
  undoStack: ShogiState[];
  endSummary: EndSummary;
  resignReason: ResignReasonState;
  resignPly: number;
  resignSide: Side;
  matchMode: MatchMode;
  playerSide: Side;
  isBoardFlipped: boolean;
  gameStatus: GameState['status'];
  gameScore: number;
  gameLevel: number;
  difficulty: Difficulty;
  senteAiDiff: Difficulty;
  goteAiDiff: Difficulty;
  wasSpectator: boolean;
  wasSpectatorContinued: boolean;
  continuedOpponentAi: {
    difficulty: Difficulty;
    style: AIStyle;
    defenseTactic: ConcreteAIDefenseTactic;
    tacticalBias: AITacticalFocus;
    thinkingMode: AIThinkingMode;
  } | null;
  mateStartInfo: MateStartInfo | null;
  kifuMeta: KifuMetadata;
  clocks: Record<Side, {mainSec: number; byoyomiSec: number; inByoyomi: boolean}>;
  lastAdoptedProposal: Record<Side, AdoptedProposalInfo | null>;
}

function cloneResignReason(r: ResignReasonState): ResignReasonState {
  return {
    ...r,
    chips: r.chips
      ? r.chips.map((c) => ({
          ...c,
          squares: c.squares.map((sq) => ({...sq})),
          highlightHandSides: c.highlightHandSides
            ? c.highlightHandSides.map((h) => ({
                side: h.side,
                pieces: [...h.pieces],
              }))
            : undefined,
        }))
      : undefined,
    turningPoints: r.turningPoints
      ? r.turningPoints.map((tp) => ({...tp}))
      : undefined,
  };
}

function cloneTimelineSnapshot(snap: TimelineSnapshot): TimelineSnapshot {
  return {
    ...snap,
    board: cloneBoard(snap.board),
    hands: cloneHands(snap.hands),
    lastMove: cloneMoveShallow(snap.lastMove),
    resolution: {...snap.resolution},
    autonomousMateDiscovery: snap.autonomousMateDiscovery
      ? {...snap.autonomousMateDiscovery}
      : snap.autonomousMateDiscovery,
    adoptedProposal: snap.adoptedProposal
      ? {
          ...snap.adoptedProposal,
          categories: [...snap.adoptedProposal.categories],
          partnerLabels: [...snap.adoptedProposal.partnerLabels],
          files: snap.adoptedProposal.files
            ? [...snap.adoptedProposal.files]
            : undefined,
        }
      : snap.adoptedProposal,
  };
}

interface EndSummary {
  outcome: 'WIN' | 'LOSS' | 'DRAW';
  reasonLabel: string;
  reasonDetail: string;
  shortTitle: string;
  moves: number;
  breakdown: ScoreBreakdown;
  isSpectator?: boolean;
  winnerSide?: Side | null;
  senteLabel?: string;
  goteLabel?: string;
}

interface TimelineSnapshot {
  ply: number;
  board: Board;
  hands: Hands;
  turn: Side;
  lastMove: ShogiMove | null;
  resolution: GameResolution;
  mateAnalysis: MateTsumeroAnalysis | null;
  immediateMate: MateAnalysis | null;
  perspectiveSide: Side;
  inCheck: boolean;
  isCheckmate: boolean;
  hasMate: boolean;
  isHisshi: boolean;
  isTsumeroNogare: boolean;
  isTsumero: boolean;
  isNitesuki: boolean;
  matePlies: number | null;
  threatPlies: 1 | 3 | null;
  autonomousMateDiscovery?: AutonomousMateDiscovery | null;
  adoptedProposal?: AdoptedProposalInfo | null;
}

interface MateStartInfo {
  ply: number;
  attacker: Side;
  mateInPlies: number;
  firstMove?: ShogiMove;
}

interface HisshiChain {
  startPly: number;
  endPly: number;
  plies: number[];
  attacker: Side;
  defender: Side;
  delayingCheckPlies: number[];
}

interface KifuMetadata {
  tagsByPly: Record<number, KifuTagInfo>;
  /** Chronological establishing plies (startPly) of each distinct unbroken Hisshi chain. */
  hisshiPlies: number[];
  /** Priority-ordered jump-cycle list for 「必至へ」: starts at decisiveHisshiPly (first move of decisive unbroken chain), then steps backward through earlier distinct chain-start plies. */
  hisshiCyclePlies: number[];
  /** Very first move (ply N) of the decisive unbroken Hisshi chain (必至成立・確定). */
  decisiveHisshiPly: number | null;
  /** Number of opponent delaying checks played during the decisive unbroken Hisshi chain. */
  decisiveHisshiDelayingChecks: number;
  /** Chronological valid defendable Tsumero plies (excluding Hisshi, Hisshi continuation, checkmate, and immediate-mate plies). */
  effectiveTsumeroPlies: number[];
  /** Priority-ordered jump-cycle list for 「詰めろへ」: starts at decisiveTsumeroPly, then steps backward through earlier valid plies. */
  tsumeroCyclePlies: number[];
  /** Primary turning-point defendable Tsumero ply (勝敗の分岐点) right before decisiveHisshiPly or 詰み筋. */
  decisiveTsumeroPly: number | null;
  matePlies: number[];
  /** Deterministic tactical transition event keyed by ply (shared by live banners, Kifu badges & review playback). */
  transitionsByPly: Record<number, TacticalTransitionEvent>;
}

interface SimpleThreatChain {
  startPly: number;
  endPly: number;
  attacker: Side;
}

interface LiveThreatContinuity {
  wasAlreadyInMate: Record<Side, boolean>;
  wasAlreadyInHisshi: Record<Side, boolean>;
  wasAlreadyInTsumero: Record<Side, boolean>;
  wasAlreadyInTsumeroNogare: Record<Side, boolean>;
  wasAlreadyInNitesuki: Record<Side, boolean>;
}

type ThreatTier = 0 | 1 | 2 | 3 | 4;
type TacticalTransitionKind = KifuTransitionKind;
type TacticalBannerKind =
  | TacticalTransitionKind
  | 'autonomous_mate'
  | 'checkmate'
  | 'check'
  | 'promotion'
  | 'hisshi_continuation'
  | 'resign';

function buildResignBanner(
  reason: ResignReasonState,
  ply: number,
): Omit<TacticalTransitionBannerState, 'id'> {
  const resignedSideLabel = formatSideMark(reason.resignedSide);
  const winnerLabel = formatSideMark(oppositeSide(reason.resignedSide));
  return {
    kind: 'resign',
    ply,
    attacker: reason.resignedSide,
    tier: 0,
    prevTier: 0,
    prevAttacker: null,
    matePlies: null,
    isTsumeroNogare: false,
    badgeText: '投了',
    headline: `${resignedSideLabel} 投了`,
    sublabel: `${reason.shortLabel}・${winnerLabel}の勝ち`,
  };
}

function buildAutonomousMateBanner(
  mover: Side,
  ply: number,
  discovery: AutonomousMateDiscovery,
): Omit<TacticalTransitionBannerState, 'id'> {
  const sideMark = formatSideMark(mover);
  const isShorter = discovery.kind === 'shorter_mate';
  const badgeText = isShorter ? '最短詰み' : '読み切り';
  const headline = isShorter
    ? `${sideMark} 最短詰み！`
    : `${sideMark} 読み切り！`;
  const sublabel = isShorter
    ? discovery.previousMatePlies
      ? `${discovery.previousMatePlies}手詰 → ${discovery.matePlies}手詰へ短縮`
      : discovery.matePlies
        ? `より短い${discovery.matePlies}手詰を発見`
        : 'より短い詰みを発見'
    : discovery.matePlies
      ? `深読みで${discovery.matePlies}手詰を発見`
      : '深読みで詰みを発見';
  return {
    kind: 'autonomous_mate',
    ply,
    attacker: mover,
    tier: 4,
    prevTier: 4,
    prevAttacker: mover,
    matePlies: discovery.matePlies,
    isTsumeroNogare: false,
    badgeText,
    headline,
    sublabel,
  };
}

function buildCheckBanner(
  attacker: Side,
  defender: Side,
  ply: number,
  notation: string,
  isPromotion: boolean,
): Omit<TacticalTransitionBannerState, 'id'> {
  const attackerMark = formatSideMark(attacker);
  const defenderMark = formatSideMark(defender);
  return {
    kind: 'check',
    ply,
    attacker,
    tier: 0,
    prevTier: 0,
    prevAttacker: null,
    matePlies: null,
    isTsumeroNogare: false,
    badgeText: isPromotion ? '王手・成り' : '王手',
    headline: `${attackerMark} 王手${isPromotion ? '・成り！' : ''}`,
    sublabel: `${defenderMark}玉に王手${notation ? `（${notation}）` : ''}`,
  };
}

interface TacticalTransitionBannerState {
  id: number;
  kind: TacticalBannerKind;
  ply: number;
  attacker: Side;
  mover?: Side;
  isOpponentThreat?: boolean;
  alsoEscapedCheck?: boolean;
  tier: ThreatTier;
  prevTier: ThreatTier;
  prevAttacker: Side | null;
  matePlies: number | null;
  isTsumeroNogare: boolean;
  badgeText: string;
  headline: string;
  sublabel: string;
  persistent?: boolean;
}

type TacticalTransitionEvent = Omit<
  TacticalTransitionBannerState,
  'id' | 'kind' | 'persistent'
> & {
  kind: TacticalTransitionKind;
};

interface OptionalTimeoutFlags {
  timedOut?: boolean;
  hisshiTimedOut?: boolean;
  tsumeroTimedOut?: boolean;
  nitesukiTimedOut?: boolean;
  mateTimedOut?: boolean;
}

interface ExtractedSnapThreat {
  tier: ThreatTier;
  attacker: Side | null;
  matePlies: number | null;
  isTsumeroNogare: boolean;
  hisshiTimedOut: boolean;
  timedOut: boolean;
  mateTimedOut: boolean;
  tsumeroTimedOut: boolean;
  nitesukiTimedOut: boolean;
  carriedForwardByTimeout: boolean;
}

const THREAT_TIER_LABEL: Record<1 | 2 | 3 | 4, string> = {
  1: '二手すき',
  2: '詰めろ',
  3: '必至',
  4: '詰み筋',
};

/**
 * Quiet plies (6 plies = 3 full move pairs) with zero active threat from a given attacker
 * before resetting that attacker's `maxTierEverReached` & `wasJustEscapedByAttacker`.
 * Keeps 1-pair preparatory moves tagged as `再・○○` while ensuring genuinely new
 * endgame attacks after a cooled-off skirmish read freshly as `[詰めろ]` / `[二手すき]`.
 * Purely local inside `computeTimelineTacticalTransitions`, so New Game / Undo (`待った`) /
 * Review jumps always reset cleanly with zero stale mutable state.
 */
const CALM_PLIES_RESET_THRESHOLD = 6;

function formatPlainSideName(side: Side): string {
  return side === 'SENTE' ? '先手' : '後手';
}

function readAnyTimeoutFlag(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  const flags = obj as OptionalTimeoutFlags;
  return Boolean(
    flags.timedOut ||
      flags.hisshiTimedOut ||
      flags.tsumeroTimedOut ||
      flags.nitesukiTimedOut ||
      flags.mateTimedOut,
  );
}

function collectSnapTimeoutFlags(snap: TimelineSnapshot | undefined): {
  anyTimedOut: boolean;
  topLevelTimedOut: boolean;
  mateTimedOut: boolean;
  hisshiTimedOut: boolean;
  tsumeroTimedOut: boolean;
  nitesukiTimedOut: boolean;
} {
  if (!snap) {
    return {
      anyTimedOut: false,
      topLevelTimedOut: false,
      mateTimedOut: false,
      hisshiTimedOut: false,
      tsumeroTimedOut: false,
      nitesukiTimedOut: false,
    };
  }
  const analysis = snap.mateAnalysis;
  const imm = snap.immediateMate ?? analysis?.immediateMate ?? null;
  const analysisFlags = (analysis ?? null) as unknown as OptionalTimeoutFlags | null;
  const snapFlags = snap as unknown as OptionalTimeoutFlags;

  const mateTimedOut =
    readAnyTimeoutFlag(imm) || Boolean(analysisFlags?.mateTimedOut || snapFlags.mateTimedOut);
  const hisshiTimedOut =
    readAnyTimeoutFlag(analysis?.hisshi) ||
    Boolean(analysisFlags?.hisshiTimedOut || snapFlags.hisshiTimedOut);
  const tsumeroTimedOut =
    readAnyTimeoutFlag(analysis?.tsumero) ||
    readAnyTimeoutFlag(analysis?.tsumeroNogare) ||
    Boolean(analysisFlags?.tsumeroTimedOut || snapFlags.tsumeroTimedOut);
  const nitesukiTimedOut =
    readAnyTimeoutFlag(analysis?.nitesuki) ||
    Boolean(analysisFlags?.nitesukiTimedOut || snapFlags.nitesukiTimedOut);
  const topLevelTimedOut = Boolean(analysisFlags?.timedOut || snapFlags.timedOut);
  const anyTimedOut =
    topLevelTimedOut ||
    mateTimedOut ||
    hisshiTimedOut ||
    tsumeroTimedOut ||
    nitesukiTimedOut;

  return {
    anyTimedOut,
    topLevelTimedOut,
    mateTimedOut,
    hisshiTimedOut,
    tsumeroTimedOut,
    nitesukiTimedOut,
  };
}

function extractSnapThreat(
  snap: TimelineSnapshot | undefined,
  priorContext?: {
    activeAttacker: Side | null;
    activeTier: ThreatTier;
  },
  mateStartInfo?: MateStartInfo | null,
): ExtractedSnapThreat {
  const empty: ExtractedSnapThreat = {
    tier: 0,
    attacker: null,
    matePlies: null,
    isTsumeroNogare: false,
    hisshiTimedOut: false,
    timedOut: false,
    mateTimedOut: false,
    tsumeroTimedOut: false,
    nitesukiTimedOut: false,
    carriedForwardByTimeout: false,
  };
  if (!snap || snap.isCheckmate || snap.resolution.type !== 'ONGOING') {
    return empty;
  }

  const to = collectSnapTimeoutFlags(snap);
  const activeSide = snap.turn;
  const prevMover = oppositeSide(activeSide);
  const analysis = snap.mateAnalysis;
  const imm = snap.immediateMate ?? analysis?.immediateMate ?? null;
  const threatOnPrevMover = analysis?.kingThreats?.[prevMover];
  const threatOnActive = analysis?.kingThreats?.[activeSide];
  const isMateStartFromInfo =
    mateStartInfo != null && mateStartInfo.ply === snap.ply;

  let detected: {
    tier: ThreatTier;
    attacker: Side | null;
    matePlies: number | null;
    isTsumeroNogare: boolean;
  } = {
    tier: 0,
    attacker: null,
    matePlies: null,
    isTsumeroNogare: false,
  };

  // Tier 4: Forced mate — unified with `buildKifuMetadata` (`mateStartInfo`, `snap.hasMate`,
  // `immediateMate`, `FORCED_MATE`, and `CHECK_NO_ESCAPE`).
  if (
    isMateStartFromInfo ||
    (imm?.hasMate && imm.attacker === activeSide) ||
    (snap.hasMate && (!imm || imm.attacker === activeSide)) ||
    threatOnPrevMover?.kind === 'FORCED_MATE'
  ) {
    detected = {
      tier: 4,
      attacker:
        (isMateStartFromInfo ? mateStartInfo?.attacker : null) ??
        (imm?.hasMate ? imm.attacker : null) ??
        activeSide,
      matePlies:
        (isMateStartFromInfo ? mateStartInfo?.mateInPlies : null) ??
        imm?.mateInPlies ??
        threatOnPrevMover?.plies ??
        snap.matePlies ??
        null,
      isTsumeroNogare: false,
    };
  } else if (snap.inCheck && threatOnActive?.kind === 'CHECK_NO_ESCAPE') {
    detected = {
      tier: 4,
      attacker: prevMover,
      matePlies: threatOnActive.plies ?? snap.matePlies ?? null,
      isTsumeroNogare: false,
    };
  } else if (
    (imm?.hasMate && imm.attacker === prevMover) ||
    (snap.hasMate && imm?.attacker === prevMover)
  ) {
    detected = {
      tier: 4,
      attacker: prevMover,
      matePlies: imm?.mateInPlies ?? snap.matePlies ?? null,
      isTsumeroNogare: false,
    };
  } else {
    // Tier 3: Hisshi (必至) established by prevMover against activeSide
    const hs = analysis?.hisshi;
    const tn = analysis?.tsumeroNogare;
    const ts = analysis?.tsumero;
    const ns = analysis?.nitesuki;
    const isNogare = Boolean(
      snap.isTsumeroNogare ||
        tn?.isTsumeroNogare ||
        threatOnActive?.kind === 'TSUMERO_NOGARE',
    );
    if (snap.isHisshi || hs?.isHisshi || threatOnActive?.kind === 'HISSHI') {
      detected = {
        tier: 3,
        attacker: (hs?.isHisshi ? hs.attacker : null) ?? prevMover,
        matePlies:
          (hs?.isHisshi ? hs.threatMatePlies : null) ??
          threatOnActive?.plies ??
          snap.threatPlies ??
          null,
        isTsumeroNogare: Boolean(isNogare || threatOnActive?.isTsumeroNogare),
      };
    } else if (
      // Tier 2: Tsumero / Tsumero-Nogare (詰めろ / 逃れ詰めろ) delivered by prevMover against activeSide
      isNogare ||
      snap.isTsumero ||
      (ts?.isTsumero && ts.threatMatePlies) ||
      threatOnActive?.kind === 'TSUMERO'
    ) {
      detected = {
        tier: 2,
        attacker:
          (tn?.isTsumeroNogare ? tn.attacker : null) ??
          (ts?.isTsumero ? ts.attacker : null) ??
          prevMover,
        matePlies:
          (ts?.isTsumero ? ts.threatMatePlies : null) ??
          (tn?.isTsumeroNogare ? tn.threatMatePlies : null) ??
          threatOnActive?.plies ??
          snap.threatPlies ??
          null,
        isTsumeroNogare: isNogare,
      };
    } else if (
      // Tier 1: Nitesuki (二手すき) established by prevMover against activeSide
      snap.isNitesuki ||
      ns?.isNitesuki ||
      threatOnActive?.kind === 'NITESUKI'
    ) {
      detected = {
        tier: 1,
        attacker: (ns?.isNitesuki ? ns.attacker : null) ?? prevMover,
        matePlies:
          (ns?.isNitesuki ? ns.followUpMatePlies : null) ??
          threatOnActive?.plies ??
          snap.threatPlies ??
          null,
        isTsumeroNogare: false,
      };
    }
  }

  // Defensive timeout carry-forward: if ANY relevant timeout flag occurred on this snapshot
  // (including optional future fields from Step 2 `endgameAnalyzer.ts`), preserve the active
  // prior threat tier instead of falsely dropping it and emitting `[○○回避]`!
  const priorAttacker = priorContext?.activeAttacker ?? null;
  const priorTier = priorContext?.activeTier ?? 0;
  if (
    priorAttacker !== null &&
    priorTier >= 1 &&
    detected.tier < priorTier &&
    (detected.attacker === null || detected.attacker === priorAttacker) &&
    to.anyTimedOut
  ) {
    const relevantTimeout =
      to.topLevelTimedOut ||
      (priorTier === 4 && to.mateTimedOut) ||
      (priorTier === 3 && (to.hisshiTimedOut || to.mateTimedOut)) ||
      (priorTier === 2 &&
        (to.tsumeroTimedOut || to.hisshiTimedOut || to.mateTimedOut)) ||
      (priorTier === 1 && to.anyTimedOut);
    if (relevantTimeout) {
      return {
        tier: priorTier,
        attacker: priorAttacker,
        matePlies: detected.matePlies,
        isTsumeroNogare: false,
        hisshiTimedOut: to.hisshiTimedOut,
        timedOut: true,
        mateTimedOut: to.mateTimedOut,
        tsumeroTimedOut: to.tsumeroTimedOut,
        nitesukiTimedOut: to.nitesukiTimedOut,
        carriedForwardByTimeout: true,
      };
    }
  }

  return {
    ...detected,
    hisshiTimedOut: to.hisshiTimedOut,
    timedOut: to.anyTimedOut,
    mateTimedOut: to.mateTimedOut,
    tsumeroTimedOut: to.tsumeroTimedOut,
    nitesukiTimedOut: to.nitesukiTimedOut,
    carriedForwardByTimeout: false,
  };
}

function getLiveThreatTierOnKing(
  snap: TimelineSnapshot | undefined,
  defender: Side,
): ThreatTier {
  if (!snap || snap.isCheckmate || snap.resolution.type !== 'ONGOING') return 0;
  const attacker = oppositeSide(defender);
  const analysis = snap.mateAnalysis;
  const imm = snap.immediateMate ?? analysis?.immediateMate ?? null;
  const kt = analysis?.kingThreats?.[defender];

  if (
    (imm?.hasMate && imm.attacker === attacker) ||
    kt?.kind === 'FORCED_MATE' ||
    kt?.kind === 'CHECK_NO_ESCAPE'
  ) {
    return 4;
  }
  if (kt?.kind === 'HISSHI') return 3;
  if (kt?.kind === 'TSUMERO' || kt?.kind === 'TSUMERO_NOGARE') return 2;
  if (kt?.kind === 'HISSHI_CHANCE' || kt?.kind === 'NITESUKI') return 1;
  return 0;
}

function formatKifuTransitionLabel(
  kind: TacticalTransitionKind,
  tier: ThreatTier,
  options?: {
    alsoEscapedCheck?: boolean;
    isOpponentThreat?: boolean;
  },
): string {
  const alsoEscapedCheck = Boolean(options?.alsoEscapedCheck);
  const isOpponentThreat = Boolean(options?.isOpponentThreat);

  if (kind === 'check_escaped') {
    if (tier >= 4) {
      return isOpponentThreat ? '被・詰み筋継続' : '詰み筋継続';
    }
    if (tier === 3) {
      return isOpponentThreat ? '被・必至継続' : '必至継続';
    }
    return '王手回避';
  }
  if (kind === 'escaped') {
    // Bug A fix: when immediately responding to a check, lead clearly with `王手回避`
    // rather than swallowing the check evasion behind `二手すき回避` / `詰めろ回避`!
    if (alsoEscapedCheck) {
      if (tier <= 2) return '王手回避';
      if (tier === 3) return '王手回避・必至解除';
      return '王手回避・詰み脱出';
    }
    if (tier === 1) return '二手すき回避';
    if (tier === 2) return '詰めろ回避';
    if (tier === 3) return '必至回避';
    return '詰み回避';
  }
  const safeTier = (tier >= 1 ? tier : 1) as 1 | 2 | 3 | 4;
  const tierLabel = THREAT_TIER_LABEL[safeTier];
  const base =
    kind === 'reversal'
      ? `逆転・${tierLabel}`
      : kind === 'escalate'
        ? `昇格・${tierLabel}`
        : kind === 'reestablished'
          ? `再・${tierLabel}`
          : tierLabel;

  // Bug B fix: when the mover's own defensive move exposed/escalated the OPPONENT's threat,
  // prefix clearly with `被・` so the viewer never mistakes whose threat it is!
  if (isOpponentThreat) {
    return alsoEscapedCheck ? `王手回避・被・${base}` : `被・${base}`;
  }
  return alsoEscapedCheck ? `王手回避・${base}` : base;
}

function buildTransitionCopy(
  kind: TacticalTransitionKind,
  actorSide: Side,
  tier: ThreatTier,
  prevTier: ThreatTier,
  prevAttacker: Side | null,
  matePlies: number | null,
  newTierAfterEscape: ThreatTier = 0,
  alsoEscapedCheck = false,
  moverSide?: Side,
): {badgeText: string; headline: string; sublabel: string} {
  if (kind === 'check_escaped') {
    const effMover = moverSide ?? actorSide;
    const isOpp = effMover !== actorSide;
    if (tier >= 4) {
      return {
        badgeText: isOpp ? '被・詰み筋継続' : '詰み筋継続',
        headline: isOpp
          ? `${formatSideMark(effMover)} 王手回避（被・詰み筋継続）`
          : `${formatSideMark(effMover)} 王手回避（詰み筋継続）`,
        sublabel: '王手を凌ぐ・詰み筋は継続中',
      };
    }
    if (tier === 3) {
      return {
        badgeText: isOpp ? '被・必至継続' : '必至継続',
        headline: isOpp
          ? `${formatSideMark(effMover)} 王手回避（被・必至継続）`
          : `${formatSideMark(effMover)} 王手回避（必至継続）`,
        sublabel: '王手を凌ぐ・必至は継続中',
      };
    }
    return {
      badgeText: '王手回避',
      headline: `${formatPlainSideName(effMover)} 王手回避`,
      sublabel: '王手を凌ぐ',
    };
  }

  const effectiveMover = moverSide ?? actorSide;
  const isOpponentThreat =
    kind !== 'escaped' && effectiveMover !== actorSide;
  const sideMark = formatSideMark(actorSide);
  const moverMark = formatSideMark(effectiveMover);
  const oppPlainName = formatPlainSideName(actorSide);
  const safeTier = (tier >= 1 ? tier : 1) as 1 | 2 | 3 | 4;
  const tierLabel = THREAT_TIER_LABEL[safeTier];
  const withCheckSuffix = (sub: string): string =>
    alsoEscapedCheck ? `${sub}・王手回避` : sub;

  if (kind === 'escaped') {
    if (alsoEscapedCheck) {
      if (safeTier === 1) {
        return {
          badgeText: '王手回避',
          headline: `${sideMark} 王手回避`,
          sublabel: '王手を凌ぐ・二手すき解除',
        };
      }
      if (safeTier === 2) {
        return {
          badgeText: '王手回避',
          headline: `${sideMark} 王手回避`,
          sublabel:
            newTierAfterEscape === 0
              ? '王手を凌ぐ・詰めろ解除'
              : '王手を凌ぐ・二手すきへ後退',
        };
      }
      if (safeTier === 3) {
        return {
          badgeText: '王手回避',
          headline: `${sideMark} 王手回避（必至解除）`,
          sublabel:
            newTierAfterEscape === 0
              ? '王手を凌いで必至を解除'
              : '王手を凌ぎ必至を解除',
        };
      }
      return {
        badgeText: '王手回避',
        headline: `${sideMark} 王手回避（詰み脱出）`,
        sublabel:
          newTierAfterEscape === 0
            ? '王手を凌いで詰みを脱出'
            : '王手を凌ぎ詰めろ／二手すきへ後退',
      };
    }

    if (safeTier === 1) {
      return {
        badgeText: '脅威回避',
        headline: `${sideMark} 二手すき回避`,
        sublabel: '危機解除・安全圏へ',
      };
    }
    if (safeTier === 2) {
      return {
        badgeText: '脅威回避',
        headline: `${sideMark} 詰めろ回避`,
        sublabel:
          newTierAfterEscape === 0
            ? '受け成功・安全圏へ'
            : '詰めろ解除・二手すきへ後退',
      };
    }
    if (safeTier === 3) {
      return {
        badgeText: '脅威回避',
        headline: `${sideMark} 必至回避`,
        sublabel:
          newTierAfterEscape === 0 ? '奇跡の凌ぎ' : '必至を解除',
      };
    }
    return {
      badgeText: '脅威回避',
      headline: `${sideMark} 詰み回避`,
      sublabel:
        newTierAfterEscape === 0 ? '詰みを脱出' : '詰めろ／二手すきへ後退',
    };
  }

  // Bug B fix: when the mover's own move allowed the opponent (`actorSide !== effectiveMover`)
  // to create, escalate, or re-establish a threat, make the subject unmistakably clear!
  if (isOpponentThreat) {
    const prevLabel =
      prevTier >= 1 ? THREAT_TIER_LABEL[prevTier as 1 | 2 | 3 | 4] : '';
    const targetDetail =
      safeTier === 4 && matePlies ? `${matePlies}手詰` : tierLabel;
    if (kind === 'initial') {
      return {
        badgeText: alsoEscapedCheck ? '王手回避・被' : '被・脅威発生',
        headline: alsoEscapedCheck
          ? `${moverMark} 王手回避（被・${tierLabel}）`
          : `${moverMark} 被・${tierLabel}`,
        sublabel:
          safeTier === 4 && matePlies
            ? `${oppPlainName}の${matePlies}手詰を許す`
            : `${oppPlainName}の${tierLabel}を許す`,
      };
    }
    if (kind === 'escalate') {
      return {
        badgeText: alsoEscapedCheck ? '王手回避・被' : '被・脅威昇格',
        headline: alsoEscapedCheck
          ? `${moverMark} 王手回避（被・${tierLabel}へ昇格）`
          : `${moverMark} 被・${tierLabel}へ昇格`,
        sublabel: prevLabel
          ? `${oppPlainName}の脅威が${prevLabel} → ${targetDetail}`
          : `${oppPlainName}の${targetDetail}を許す`,
      };
    }
    if (kind === 'reestablished') {
      return {
        badgeText: alsoEscapedCheck ? '王手回避・被' : '被・再成立',
        headline: alsoEscapedCheck
          ? `${moverMark} 王手回避（被・再び${tierLabel}）`
          : `${moverMark} 被・再び${tierLabel}`,
        sublabel:
          safeTier === 4 && matePlies
            ? `${oppPlainName}の${matePlies}手詰が再成立`
            : `${oppPlainName}の${tierLabel}が再成立`,
      };
    }
    return {
      badgeText: alsoEscapedCheck ? '王手回避・被' : '被・攻守逆転',
      headline: `${moverMark} 被・逆転の${tierLabel}`,
      sublabel:
        safeTier === 4 && matePlies
          ? `${oppPlainName}の逆転${matePlies}手詰を許す`
          : `${oppPlainName}の逆転${tierLabel}を許す`,
    };
  }

  if (kind === 'initial') {
    if (safeTier === 1) {
      return {
        badgeText: '初回成立',
        headline: `${sideMark} 二手すき`,
        sublabel: withCheckSuffix('初回成立・2手先で詰めろ'),
      };
    }
    if (safeTier === 2) {
      return {
        badgeText: '初回成立',
        headline: `${sideMark} 詰めろ`,
        sublabel: withCheckSuffix('初回成立・放置で詰み'),
      };
    }
    if (safeTier === 3) {
      return {
        badgeText: '初回成立',
        headline: `${sideMark} 必至`,
        sublabel: withCheckSuffix('初回成立・受けなし'),
      };
    }
    return {
      badgeText: '初回成立',
      headline: `${sideMark} 詰み筋発生`,
      sublabel: withCheckSuffix(
        matePlies ? `初回成立・${matePlies}手詰` : '初回成立・逃げ道なし',
      ),
    };
  }

  if (kind === 'escalate') {
    const prevLabel =
      prevTier >= 1 ? THREAT_TIER_LABEL[prevTier as 1 | 2 | 3 | 4] : '';
    const targetDetail =
      safeTier === 4 && matePlies ? `${matePlies}手詰` : tierLabel;
    return {
      badgeText: '脅威昇格',
      headline: `${sideMark} ${tierLabel}へ昇格`,
      sublabel: withCheckSuffix(
        prevLabel ? `${prevLabel} → ${targetDetail}` : targetDetail,
      ),
    };
  }

  if (kind === 'reestablished') {
    const headline =
      safeTier === 4
        ? `${sideMark} 詰み筋再発生`
        : `${sideMark} 再び${tierLabel}`;
    const sublabel =
      safeTier === 4
        ? matePlies
          ? `回避後の再成立・${matePlies}手詰`
          : '回避後の再成立・逃げ道なし'
        : safeTier === 3
          ? '回避後の再成立・受けなし'
          : safeTier === 2
            ? '回避後の再成立・放置で詰み'
            : '回避後の再成立・2手先で詰めろ';
    return {
      badgeText: '再成立',
      headline,
      sublabel: withCheckSuffix(sublabel),
    };
  }

  const prevSideText = prevAttacker ? formatPlainSideName(prevAttacker) : '';
  const prevTierText =
    prevTier >= 1 ? THREAT_TIER_LABEL[prevTier as 1 | 2 | 3 | 4] : '';
  const sublabel =
    safeTier === 4 && matePlies
      ? prevTierText
        ? `攻守逆転・${prevSideText}${prevTierText}を覆し${matePlies}手詰`
        : `攻守逆転・${matePlies}手詰`
      : prevTierText
        ? `攻守逆転・${prevSideText}${prevTierText}を覆す`
        : '攻守逆転・逆転の攻防';

  return {
    badgeText: '攻守逆転',
    headline: `${sideMark} 逆転の${tierLabel}！`,
    sublabel: withCheckSuffix(sublabel),
  };
}

/**
 * Single deterministic O(N) tactical transition engine shared by live notifications,
 * Kifu row badges, Kifu copy export, `"勝敗の分かれ目"`, and Review-mode playback banners.
 * Guarantees 100% move-1-to-checkmate consistency:
 *  1. Tracks per-sequence `(activeAttacker, activeTier, unescapedPeakTier)` so escalated-threat
 *     partial/full escapes ALWAYS report the exact broken peak tier (`詰めろ回避` → `二手すき回避`).
 *  2. Tracks per-side `maxTierEverReached[side]` so `reestablished` (`再・○○`) ONLY fires when
 *     that side previously reached `tier` or higher (first-ever `詰み筋` is always `initial`).
 *  3. Emits `check_escaped` (`王手回避`) on legal check evasions outside unbroken `詰み筋継続` /
 *     `必至継続`, deferring cleanly to higher-priority events with `・王手回避` appended to sublabel.
 */
interface MateChainPlyState {
  hasMate: boolean;
  isMateStart: boolean;
  isMateContinuation: boolean;
  mateStartPly: number;
  mateAttacker: Side;
  matePlies: number | null;
}

/**
 * Single source of truth computing BOTH `transitionsByPly` AND `mateChainByPly`
 * together in one deterministic O(N) pass so `[詰み筋]` / `[被・詰み筋]` / `[読み切り]`
 * ALWAYS opens every continuous forced-mate sequence before any `[詰み筋継続]` /
 * `[被・詰み筋継続]` badge can ever be emitted!
 */
function computeTimelineTacticalState(
  timeline: TimelineSnapshot[],
  prospectiveSnap?: TimelineSnapshot,
  mateStartInfo?: MateStartInfo | null,
): {
  transitionsByPly: Record<number, TacticalTransitionEvent>;
  mateChainByPly: Record<number, MateChainPlyState>;
} {
  const maxPly = prospectiveSnap
    ? prospectiveSnap.ply
    : timeline.length - 1;
  const result: Record<number, TacticalTransitionEvent> = {};
  const mateChainByPly: Record<number, MateChainPlyState> = {};
  if (maxPly < 1) return {transitionsByPly: result, mateChainByPly};

  const getSnapAt = (p: number): TimelineSnapshot | undefined =>
    prospectiveSnap && p === prospectiveSnap.ply
      ? prospectiveSnap
      : timeline[p];

  let activeAttacker: Side | null = null;
  let activeTier: ThreatTier = 0;
  let sequencePeakTier: ThreatTier = 0;
  let lastObservedPly = 0;
  let activeMateStartPly: number | null = null;
  let activeMateAttacker: Side | null = null;

  const resetActiveMateChain = () => {
    activeMateStartPly = null;
    activeMateAttacker = null;
  };
  const openMateChain = (
    ply: number,
    attacker: Side,
    matePlies: number | null,
    isAutonomousOpener = false,
  ) => {
    activeMateStartPly = ply;
    activeMateAttacker = attacker;
    mateChainByPly[ply] = {
      hasMate: !isAutonomousOpener,
      isMateStart: true,
      isMateContinuation: false,
      mateStartPly: ply,
      mateAttacker: attacker,
      matePlies,
    };
  };
  const continueMateChain = (
    ply: number,
    attacker: Side,
    matePlies: number | null,
  ) => {
    if (activeMateStartPly === null || activeMateAttacker !== attacker) {
      openMateChain(ply, attacker, matePlies);
      return;
    }
    mateChainByPly[ply] = {
      hasMate: false,
      isMateStart: false,
      isMateContinuation: true,
      mateStartPly: activeMateStartPly,
      mateAttacker: attacker,
      matePlies,
    };
  };

  // Strictly per-attacker `昇格` vs `再・○○` vs `初回成立` separation:
  // `wasJustEscapedByAttacker[opp]` is set `true` whenever defender breaks `opp`'s threat (`escaped`),
  // so a subsequent threat by `opp` after an escape NEVER falsely emits `昇格・○○`, without
  // cross-contaminating the other side's lifecycle!
  const wasJustEscapedByAttacker: Record<Side, boolean> = {
    SENTE: false,
    GOTE: false,
  };
  // Strictly keyed by `attackerSide` (the side HOLDING the threat, NOT `moveSide`!):
  // guarantees `reestablished` (`再・○○`) ONLY fires when `attacker` previously achieved >= `newTier`.
  const maxTierEverReached: Record<Side, ThreatTier> = {
    SENTE: 0,
    GOTE: 0,
  };
  // Tracks quiet plies since each attacker last held an active threat (`tier >= 1`).
  // After `CALM_PLIES_RESET_THRESHOLD` (6 plies = 3 full move pairs) with no threat from that attacker,
  // an old skirmish has genuinely ended: reset both `maxTierEverReached[side]` and `wasJustEscapedByAttacker[side]`.
  const calmPliesSinceThreat: Record<Side, number> = {
    SENTE: 0,
    GOTE: 0,
  };
  const markThreatActiveFor = (side: Side, tier: ThreatTier) => {
    calmPliesSinceThreat[side] = 0;
    if (tier > maxTierEverReached[side]) {
      maxTierEverReached[side] = tier;
    }
  };
  const noteCalmPlyFor = (side: Side) => {
    if (maxTierEverReached[side] === 0) {
      calmPliesSinceThreat[side] = 0;
      wasJustEscapedByAttacker[side] = false;
      return;
    }
    calmPliesSinceThreat[side] += 1;
    if (calmPliesSinceThreat[side] >= CALM_PLIES_RESET_THRESHOLD) {
      maxTierEverReached[side] = 0;
      calmPliesSinceThreat[side] = 0;
      wasJustEscapedByAttacker[side] = false;
    }
  };

  for (let p = 1; p <= maxPly; p += 1) {
    const snap = getSnapAt(p);
    if (!snap || snap.isCheckmate || snap.resolution.type !== 'ONGOING') {
      activeAttacker = null;
      activeTier = 0;
      sequencePeakTier = 0;
      resetActiveMateChain();
      wasJustEscapedByAttacker.SENTE = false;
      wasJustEscapedByAttacker.GOTE = false;
      calmPliesSinceThreat.SENTE = 0;
      calmPliesSinceThreat.GOTE = 0;
      continue;
    }

    const mover = oppositeSide(snap.turn);
    const prevSnap = p > 1 ? getSnapAt(p - 1) : undefined;
    const prevIsCheck = Boolean(prevSnap?.inCheck && prevSnap.turn === mover);
    const cur = extractSnapThreat(
      snap,
      {
        activeAttacker,
        activeTier,
      },
      mateStartInfo,
    );
    const autoMateDisc = snap.autonomousMateDiscovery ?? null;

    // An autonomous mate discovery (`[読み切り]` / `[最短詰み]`) on `p` by `mover`
    // cleanly opens (or continues) `mover`'s verified forced-mate sequence so the very
    // next defender move never falsely starts a duplicate `[王手回避・被・詰み筋]`.
    if (autoMateDisc !== null && cur.tier < 4) {
      const sameMateActive =
        activeAttacker === mover &&
        activeTier >= 4 &&
        activeMateAttacker === mover &&
        activeMateStartPly !== null;
      if (sameMateActive) {
        continueMateChain(p, mover, autoMateDisc.matePlies ?? null);
      } else {
        openMateChain(p, mover, autoMateDisc.matePlies ?? null, true);
      }
      activeAttacker = mover;
      activeTier = 4;
      sequencePeakTier = 4;
      lastObservedPly = p;
      wasJustEscapedByAttacker[mover] = false;
      markThreatActiveFor(mover, 4);
      noteCalmPlyFor(oppositeSide(mover));
      continue;
    }

    const recordCheckEscapedIfPlain = () => {
      if (!prevIsCheck || result[p] || snap.inCheck) return;
      // Fix `226. △同玉` missing label: NEVER leave a check evasion blank!
      // When still inside an unbroken forced mate (`tier >= 4`) or `必至` (`tier === 3`),
      // emit the exact subject-clear continuing lifecycle badge (`必至継続` / `被・必至継続` / `詰み筋継続` / `被・詰み筋継続`),
      // otherwise emit `王手回避`.
      const contTier: ThreatTier =
        cur.tier >= 4 || activeTier >= 4
          ? 4
          : cur.tier === 3 || activeTier === 3
            ? 3
            : 0;
      const threatOwner: Side =
        contTier >= 3
          ? cur.tier >= 3 && cur.attacker !== null
            ? cur.attacker
            : (activeAttacker ?? mover)
          : mover;
      const isOppCont = contTier >= 3 && threatOwner !== mover;
      const isOrphanedMateCont =
        contTier >= 4 &&
        (activeMateStartPly === null || activeMateAttacker !== threatOwner);
      if (contTier >= 4) {
        if (isOrphanedMateCont) {
          openMateChain(p, threatOwner, cur.matePlies);
          activeAttacker = threatOwner;
          activeTier = 4;
          sequencePeakTier = 4;
          lastObservedPly = p;
        } else {
          continueMateChain(p, threatOwner, cur.matePlies);
        }
      }
      const evKind: TacticalTransitionKind = isOrphanedMateCont
        ? 'initial'
        : 'check_escaped';
      const copy = buildTransitionCopy(
        evKind,
        threatOwner,
        contTier,
        activeTier,
        activeAttacker,
        contTier >= 4 ? cur.matePlies : null,
        0,
        true,
        mover,
      );
      result[p] = {
        kind: evKind,
        ply: p,
        attacker: threatOwner,
        mover,
        isOpponentThreat: isOppCont,
        alsoEscapedCheck: true,
        tier: contTier,
        prevTier: activeTier,
        prevAttacker: activeAttacker,
        matePlies: contTier >= 4 ? cur.matePlies : null,
        isTsumeroNogare: false,
        ...copy,
      };
    };

    // --- CASE A: Active threat exists AND the DEFENDER (`mover === oppositeSide(activeAttacker)`) just moved ---
    if (activeAttacker !== null && mover === oppositeSide(activeAttacker)) {
      const opp = activeAttacker;
      const defender = mover;

      // Subcase A1: Defender launched a counter-threat (`tier >= 1`) against `opp` -> `reversal`!
      if (cur.tier >= 1 && cur.attacker === defender) {
        const newTier = cur.tier as 1 | 2 | 3 | 4;
        const prevTierForEvent = Math.max(
          activeTier,
          sequencePeakTier,
        ) as ThreatTier;
        const copy = buildTransitionCopy(
          'reversal',
          defender,
          newTier,
          prevTierForEvent,
          opp,
          cur.matePlies,
          0,
          prevIsCheck,
          defender,
        );
        result[p] = {
          kind: 'reversal',
          ply: p,
          attacker: defender,
          mover: defender,
          isOpponentThreat: false,
          alsoEscapedCheck: prevIsCheck,
          tier: newTier,
          prevTier: prevTierForEvent,
          prevAttacker: opp,
          matePlies: cur.matePlies,
          isTsumeroNogare: cur.isTsumeroNogare,
          ...copy,
        };
        if (newTier === 4) {
          openMateChain(p, defender, cur.matePlies, autoMateDisc !== null);
        } else {
          resetActiveMateChain();
        }
        markThreatActiveFor(defender, newTier);
        noteCalmPlyFor(opp);
        activeAttacker = defender;
        activeTier = newTier;
        sequencePeakTier = newTier;
        lastObservedPly = p;
        wasJustEscapedByAttacker[defender] = false;
        continue;
      }

      // Subcase A2: Defender delivered a delaying check (`snap.inCheck === true`):
      // NEVER emit `escaped` on a delaying check; preserve unbroken continuity and advance `lastObservedPly`.
      if (snap.inCheck) {
        const keepAlive = p === lastObservedPly + 1;
        if (keepAlive) {
          if (activeTier >= 4 && activeMateAttacker === opp && activeMateStartPly !== null) {
            continueMateChain(p, opp, cur.matePlies);
          }
          calmPliesSinceThreat[opp] = 0;
          lastObservedPly = p;
        } else {
          noteCalmPlyFor(opp);
          activeAttacker = null;
          activeTier = 0;
          sequencePeakTier = 0;
          resetActiveMateChain();
          wasJustEscapedByAttacker[opp] = false;
        }
        noteCalmPlyFor(defender);
        continue;
      }

      // Subcase A3: Measure `opp`'s remaining live threat tier against `defender` after defender's move.
      // If `extractSnapThreat` carried forward due to a relevant timeout flag, NEVER misclassify as `escaped`!
      const oppRemainingTierRaw: ThreatTier =
        cur.attacker === opp ? cur.tier : getLiveThreatTierOnKing(snap, defender);
      const oppRemainingTier: ThreatTier =
        cur.carriedForwardByTimeout && oppRemainingTierRaw < activeTier
          ? activeTier
          : oppRemainingTierRaw;
      const nextSnap = p < maxPly ? getSnapAt(p + 1) : undefined;
      const nextIsCheckmateByAttacker = Boolean(
        nextSnap &&
          nextSnap.isCheckmate &&
          nextSnap.resolution.type === 'WIN' &&
          nextSnap.resolution.winner === opp,
      );
      const peakBefore = Math.max(activeTier, sequencePeakTier) as ThreatTier;

      if (oppRemainingTier > peakBefore) {
        // Strict `昇格` vs `再・○○` vs `初回成立` separation:
        // After an escape (`wasJustEscapedByAttacker[opp] === true`), NEVER emit `昇格・○○`.
        // Since `opp !== defender`, `isOpponentThreat` is strictly `true` (renders with `被・`!).
        const newTier = oppRemainingTier as 1 | 2 | 3 | 4;
        const advanceKind: TacticalTransitionKind =
          !wasJustEscapedByAttacker[opp] && peakBefore >= 1
            ? 'escalate'
            : maxTierEverReached[opp] >= newTier
              ? 'reestablished'
              : 'initial';
        const copy = buildTransitionCopy(
          advanceKind,
          opp,
          newTier,
          peakBefore,
          opp,
          cur.matePlies,
          0,
          prevIsCheck,
          defender,
        );
        result[p] = {
          kind: advanceKind,
          ply: p,
          attacker: opp,
          mover: defender,
          isOpponentThreat: true,
          alsoEscapedCheck: prevIsCheck,
          tier: newTier,
          prevTier: peakBefore,
          prevAttacker: opp,
          matePlies: cur.matePlies,
          isTsumeroNogare: false,
          ...copy,
        };
        if (newTier === 4) {
          openMateChain(p, opp, cur.matePlies);
        } else {
          resetActiveMateChain();
        }
        markThreatActiveFor(opp, newTier);
        noteCalmPlyFor(defender);
        activeTier = newTier;
        sequencePeakTier = newTier;
        lastObservedPly = p;
        wasJustEscapedByAttacker[opp] = false;
        continue;
      }

      if (
        oppRemainingTier < activeTier &&
        !cur.carriedForwardByTimeout &&
        !nextIsCheckmateByAttacker &&
        p === lastObservedPly + 1
      ) {
        // Defender broke/reduced the active threat: ALWAYS report `Math.max(activeTier, sequencePeakTier)`
        // and set `wasJustEscapedByAttacker[opp] = true` so subsequent attacker re-entry is NEVER labeled `昇格`!
        // When `prevIsCheck` is true (Bug A), `alsoEscapedCheck: true` ensures `王手回避` leads cleanly
        // instead of being swallowed behind `二手すき回避` / `詰めろ回避`!
        const brokenTier = peakBefore as 1 | 2 | 3 | 4;
        const copy = buildTransitionCopy(
          'escaped',
          defender,
          brokenTier,
          activeTier,
          opp,
          null,
          oppRemainingTier,
          prevIsCheck,
          defender,
        );
        result[p] = {
          kind: 'escaped',
          ply: p,
          attacker: defender,
          mover: defender,
          isOpponentThreat: false,
          alsoEscapedCheck: prevIsCheck,
          tier: brokenTier,
          prevTier: activeTier,
          prevAttacker: opp,
          matePlies: null,
          isTsumeroNogare: false,
          ...copy,
        };
        wasJustEscapedByAttacker[opp] = true;
        if (oppRemainingTier < 4) {
          resetActiveMateChain();
        }
        if (oppRemainingTier === 0) {
          activeAttacker = null;
          activeTier = 0;
          sequencePeakTier = 0;
          noteCalmPlyFor(opp);
        } else {
          activeAttacker = opp;
          activeTier = oppRemainingTier;
          sequencePeakTier = oppRemainingTier;
          lastObservedPly = p;
          calmPliesSinceThreat[opp] = 0;
        }
        noteCalmPlyFor(defender);
        continue;
      }

      // Defender did NOT reduce `opp`'s threat tier below `activeTier` (unbroken continuation)
      if (oppRemainingTier > activeTier) {
        activeTier = oppRemainingTier;
      }
      if (oppRemainingTier > 0 || nextIsCheckmateByAttacker) {
        if (activeTier >= 4 || oppRemainingTier >= 4 || nextIsCheckmateByAttacker) {
          continueMateChain(p, opp, cur.matePlies);
        }
        calmPliesSinceThreat[opp] = 0;
        lastObservedPly = p;
      } else if (p !== lastObservedPly + 1) {
        activeAttacker = null;
        activeTier = 0;
        sequencePeakTier = 0;
        resetActiveMateChain();
        wasJustEscapedByAttacker[opp] = false;
        noteCalmPlyFor(opp);
      } else {
        resetActiveMateChain();
        noteCalmPlyFor(opp);
      }
      noteCalmPlyFor(defender);
      recordCheckEscapedIfPlain();
      continue;
    }

    // --- CASE B: No active threat from opponent, OR attacker (`mover === activeAttacker`) just moved ---
    if (cur.tier === 0 || cur.attacker === null) {
      if (activeAttacker !== null) {
        // When `mover === activeAttacker` delivers a check (`snap.inCheck === true`), endgame analysis
        // does not compute pass-based tsumero/hisshi/nitesuki while defender is in check — preserve
        // `(activeAttacker, activeTier, sequencePeakTier, activeMateStartPly)` across the checking ply
        // so defender's evasion on ply `p + 1` stays inside the SAME unbroken sequence!
        const keepAlive =
          activeTier >= 1 && p === lastObservedPly + 1 && snap.inCheck;
        if (keepAlive) {
          if (
            activeTier >= 4 &&
            activeMateAttacker === activeAttacker &&
            activeMateStartPly !== null
          ) {
            continueMateChain(p, activeAttacker, cur.matePlies);
          }
          calmPliesSinceThreat[activeAttacker] = 0;
          noteCalmPlyFor(oppositeSide(activeAttacker));
          lastObservedPly = p;
        } else {
          wasJustEscapedByAttacker[activeAttacker] = false;
          activeAttacker = null;
          activeTier = 0;
          sequencePeakTier = 0;
          resetActiveMateChain();
          noteCalmPlyFor('SENTE');
          noteCalmPlyFor('GOTE');
        }
      } else {
        resetActiveMateChain();
        noteCalmPlyFor('SENTE');
        noteCalmPlyFor('GOTE');
      }
      recordCheckEscapedIfPlain();
      continue;
    }

    const newAttacker = cur.attacker;
    const newTier = cur.tier as 1 | 2 | 3 | 4;
    let transitionKind: TacticalTransitionKind | null = null;
    let prevTierForEvent: ThreatTier = activeTier;
    const prevAttackerForEvent: Side | null = activeAttacker;

    if (
      activeAttacker !== null &&
      activeAttacker !== newAttacker &&
      activeTier >= 1
    ) {
      transitionKind = 'reversal';
      prevTierForEvent = Math.max(activeTier, sequencePeakTier) as ThreatTier;
      activeAttacker = newAttacker;
      activeTier = newTier;
      sequencePeakTier = newTier;
      lastObservedPly = p;
      wasJustEscapedByAttacker[newAttacker] = false;
      if (newTier === 4) {
        openMateChain(p, newAttacker, cur.matePlies, autoMateDisc !== null);
      } else {
        resetActiveMateChain();
      }
    } else if (activeAttacker === newAttacker) {
      const peakBefore = Math.max(activeTier, sequencePeakTier) as ThreatTier;
      if (newTier > peakBefore) {
        // `昇格・○○` (`escalate`) ONLY when `!wasJustEscapedByAttacker[newAttacker] && peakBefore >= 1`!
        if (!wasJustEscapedByAttacker[newAttacker] && peakBefore >= 1) {
          transitionKind = 'escalate';
        } else if (maxTierEverReached[newAttacker] >= newTier) {
          transitionKind = 'reestablished';
        } else {
          transitionKind = 'initial';
        }
        prevTierForEvent = peakBefore;
        activeTier = newTier;
        sequencePeakTier = newTier;
        lastObservedPly = p;
        wasJustEscapedByAttacker[newAttacker] = false;
        if (newTier === 4) {
          openMateChain(p, newAttacker, cur.matePlies, autoMateDisc !== null);
        } else {
          resetActiveMateChain();
        }
      } else {
        // Attacker kept, accidentally dipped (`newTier < activeTier`), or returned within `<= sequencePeakTier`
        // without establishing a higher threat: preserve `sequencePeakTier` & `wasJustEscapedByAttacker`!
        sequencePeakTier = peakBefore;
        if (
          !(
            (activeTier === 3 && newTier === 2 && cur.hisshiTimedOut) ||
            cur.carriedForwardByTimeout
          )
        ) {
          activeTier = newTier;
        }
        lastObservedPly = p;
        if (
          newTier === 4 &&
          activeMateAttacker === newAttacker &&
          activeMateStartPly !== null
        ) {
          continueMateChain(p, newAttacker, cur.matePlies);
        } else if (newTier === 4) {
          transitionKind =
            maxTierEverReached[newAttacker] >= 4 ? 'reestablished' : 'initial';
          openMateChain(p, newAttacker, cur.matePlies, autoMateDisc !== null);
        } else if (activeTier < 4) {
          resetActiveMateChain();
        }
      }
    } else {
      if (cur.isTsumeroNogare) {
        transitionKind = 'reversal';
      } else if (maxTierEverReached[newAttacker] >= newTier) {
        // `reestablished` (`再・○○`) ONLY when `newAttacker` ALREADY achieved >= `newTier` within recent skirmish!
        transitionKind = 'reestablished';
      } else {
        // Brand-new highest tier for `newAttacker` (or fresh attack after >= 6 calm plies) -> ALWAYS `initial`!
        transitionKind = 'initial';
      }
      activeAttacker = newAttacker;
      activeTier = newTier;
      sequencePeakTier = newTier;
      lastObservedPly = p;
      wasJustEscapedByAttacker[newAttacker] = false;
      if (newTier === 4) {
        openMateChain(p, newAttacker, cur.matePlies, autoMateDisc !== null);
      } else {
        resetActiveMateChain();
      }
    }

    markThreatActiveFor(newAttacker, newTier);
    noteCalmPlyFor(oppositeSide(newAttacker));

    if (transitionKind !== null) {
      const isOpponentThreat = newAttacker !== mover;
      const copy = buildTransitionCopy(
        transitionKind,
        newAttacker,
        newTier,
        prevTierForEvent,
        prevAttackerForEvent,
        cur.matePlies,
        0,
        prevIsCheck,
        mover,
      );
      result[p] = {
        kind: transitionKind,
        ply: p,
        attacker: newAttacker,
        mover,
        isOpponentThreat,
        alsoEscapedCheck: prevIsCheck,
        tier: newTier,
        prevTier: prevTierForEvent,
        prevAttacker: prevAttackerForEvent,
        matePlies: cur.matePlies,
        isTsumeroNogare: cur.isTsumeroNogare,
        ...copy,
      };
    } else {
      recordCheckEscapedIfPlain();
    }
  }

  return {transitionsByPly: result, mateChainByPly};
}

function computeTimelineTacticalTransitions(
  timeline: TimelineSnapshot[],
  prospectiveSnap?: TimelineSnapshot,
  mateStartInfo?: MateStartInfo | null,
): Record<number, TacticalTransitionEvent> {
  return computeTimelineTacticalState(timeline, prospectiveSnap, mateStartInfo)
    .transitionsByPly;
}

/**
 * Deterministically classifies the tactical transition at `nextSnap.ply` from the
 * full continuity timeline `priorTimeline[1 .. ply - 1]` + `nextSnap`:
 * - Returns one of the 6 genuine events (`initial` / `escalate` / `reestablished` / `reversal` / `escaped` / `check_escaped`),
 *   or `null` when no transition occurred (quiet move or unbroken continuation).
 * - Pure & stateless: automatically stays 100% synced across live play, Undo (`待った`), Review & Rematch!
 */
function classifyTacticalTransition(
  priorTimeline: TimelineSnapshot[],
  nextSnap: TimelineSnapshot,
): TacticalTransitionEvent | null {
  if (nextSnap.ply < 1) return null;
  const map = computeTimelineTacticalTransitions(priorTimeline, nextSnap);
  return map[nextSnap.ply] ?? null;
}

function getTacticalBannerStyles(banner: TacticalTransitionBannerState): {
  container: string;
  accentBar: string;
  badge: string;
  sublabel: string;
} {
  if (banner.kind === 'resign') {
    return {
      container:
        'bg-gradient-to-r from-[#FFFBF0] via-[#FEF3C7] to-[#FFF7ED] border-[#B45309] text-[#451A03] ring-2 ring-[#F59E0B]/85 shadow-[0_8px_22px_rgba(146,64,14,0.32)]',
      accentBar: 'bg-gradient-to-b from-[#BA2B20] via-[#D97706] to-[#92400E]',
      badge: 'bg-[#92400E] text-[#FEF9C3] border-[#FCD34D]',
      sublabel: 'text-[#78350F]',
    };
  }
  if (banner.kind === 'autonomous_mate') {
    return {
      container:
        'bg-gradient-to-r from-[#FFFBEB] via-[#FEF3C7] to-[#FEF2F2] border-[#BA2B20] text-[#450A0A] ring-2 ring-[#F59E0B]/90 shadow-[0_8px_24px_rgba(186,43,32,0.34)]',
      accentBar: 'bg-gradient-to-b from-[#F59E0B] via-[#BA2B20] to-[#D97706]',
      badge:
        'bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] text-[#FEF9C3] border-[#FDE047]',
      sublabel: 'text-[#991B1B]',
    };
  }
  if (banner.kind === 'checkmate') {
    return {
      container:
        'bg-[#FFFBF0] border-[#BA2B20] text-[#450A0A] ring-2 ring-[#F59E0B]/85 shadow-[0_8px_22px_rgba(186,43,32,0.34)]',
      accentBar: 'bg-gradient-to-b from-[#BA2B20] via-[#D97706] to-[#BA2B20]',
      badge: 'bg-[#BA2B20] text-[#FFFBEB] border-[#FDE047]',
      sublabel: 'text-[#991B1B]',
    };
  }
  if (banner.kind === 'check') {
    return {
      container:
        'bg-[#FEF2F2] border-[#BA2B20] text-[#450A0A] ring-1 ring-[#FCA5A5]/85 shadow-[0_6px_16px_rgba(186,43,32,0.26)]',
      accentBar: 'bg-gradient-to-b from-[#DC2626] to-[#991B1B]',
      badge: 'bg-[#BA2B20] text-[#FFFBEB] border-[#FCA5A5]',
      sublabel: 'text-[#991B1B]',
    };
  }
  if (banner.kind === 'promotion') {
    return {
      container:
        'bg-[#FFFBEB] border-[#D97706] text-[#451A03] ring-1 ring-[#FCD34D]/85 shadow-[0_6px_16px_rgba(180,83,9,0.26)]',
      accentBar: 'bg-gradient-to-b from-[#F59E0B] to-[#B45309]',
      badge: 'bg-[#B45309] text-[#FFFBEB] border-[#FDE68A]',
      sublabel: 'text-[#92400E]',
    };
  }
  if (banner.kind === 'hisshi_continuation') {
    return {
      container:
        'bg-[#F5F3FF] border-[#6D28D9] text-[#2E1065] ring-1 ring-[#C4B5FD]/85 shadow-[0_5px_14px_rgba(91,33,182,0.22)]',
      accentBar: 'bg-gradient-to-b from-[#7C3AED] to-[#5B21B6]',
      badge: 'bg-[#5B21B6] text-[#F5F3FF] border-[#C4B5FD]',
      sublabel: 'text-[#4C1D95]',
    };
  }
  if (
    banner.kind === 'check_escaped' ||
    (banner.kind === 'escaped' && banner.alsoEscapedCheck && banner.tier <= 2)
  ) {
    if (banner.kind === 'check_escaped' && banner.tier >= 3 && !banner.isOpponentThreat) {
      return banner.tier >= 4
        ? {
            container:
              'bg-[#ECFDF5] border-[#047857] text-[#064E3B] ring-1 ring-[#6EE7B7]/85 shadow-[0_5px_14px_rgba(4,120,87,0.22)]',
            accentBar: 'bg-gradient-to-b from-[#10B981] to-[#047857]',
            badge: 'bg-[#065F46] text-[#ECFDF5] border-[#6EE7B7]',
            sublabel: 'text-[#065F46]',
          }
        : {
            container:
              'bg-[#F5F3FF] border-[#6D28D9] text-[#2E1065] ring-1 ring-[#C4B5FD]/85 shadow-[0_5px_14px_rgba(91,33,182,0.22)]',
            accentBar: 'bg-gradient-to-b from-[#7C3AED] to-[#5B21B6]',
            badge: 'bg-[#5B21B6] text-[#F5F3FF] border-[#C4B5FD]',
            sublabel: 'text-[#4C1D95]',
          };
    }
    if (banner.isOpponentThreat && banner.tier >= 3) {
      return {
        container:
          'bg-[#FEF2F2] border-[#991B1B] text-[#450A0A] ring-2 ring-[#F87171]/80 shadow-[0_7px_20px_rgba(153,27,27,0.32)]',
        accentBar: 'bg-gradient-to-b from-[#DC2626] to-[#7F1D1D]',
        badge: 'bg-[#BE123C] text-[#FFF1F2] border-[#FDA4AF]',
        sublabel: 'text-[#991B1B]',
      };
    }
    return {
      container:
        'bg-[#F0FDFA] border-[#0D9488] text-[#134E4A] ring-1 ring-[#5EEAD4]/80 shadow-[0_5px_14px_rgba(13,148,136,0.22)]',
      accentBar: 'bg-gradient-to-b from-[#14B8A6] to-[#0F766E]',
      badge: 'bg-[#0F766E] text-[#F0FDFA] border-[#99F6E4]',
      sublabel: 'text-[#115E59]',
    };
  }
  if (banner.isOpponentThreat) {
    if (banner.tier >= 3) {
      return {
        container:
          'bg-[#FEF2F2] border-[#991B1B] text-[#450A0A] ring-2 ring-[#F87171]/80 shadow-[0_7px_20px_rgba(153,27,27,0.32)]',
        accentBar: 'bg-gradient-to-b from-[#DC2626] to-[#7F1D1D]',
        badge: 'bg-[#991B1B] text-[#FEF2F2] border-[#FCA5A5]',
        sublabel: 'text-[#991B1B]',
      };
    }
    return {
      container:
        'bg-[#FFF7ED] border-[#C2410C] text-[#431407] ring-1 ring-[#FB923C]/80 shadow-[0_6px_16px_rgba(194,65,12,0.28)]',
      accentBar: 'bg-gradient-to-b from-[#EA580C] to-[#9A3412]',
      badge: 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74]',
      sublabel: 'text-[#9A3412]',
    };
  }
  if (banner.kind === 'escaped') {
    return {
      container:
        'bg-[#ECFDF5] border-[#047857] text-[#064E3B] ring-1 ring-[#34D399]/80 shadow-[0_6px_18px_rgba(4,120,87,0.28)]',
      accentBar: 'bg-gradient-to-b from-[#10B981] to-[#047857]',
      badge: 'bg-[#047857] text-[#ECFDF5] border-[#6EE7B7]',
      sublabel: 'text-[#065F46]',
    };
  }
  if (banner.kind === 'reversal') {
    return {
      container:
        'bg-[#FFFBEB] border-[#B45309] text-[#450A0A] ring-2 ring-[#BA2B20]/75 shadow-[0_8px_22px_rgba(153,27,27,0.34)]',
      accentBar: 'bg-gradient-to-b from-[#D97706] via-[#BA2B20] to-[#D97706]',
      badge:
        'bg-gradient-to-r from-[#991B1B] via-[#BA2B20] to-[#B45309] text-[#FEF3C7] border-[#FDE047]',
      sublabel: 'text-[#991B1B]',
    };
  }
  if (banner.kind === 'escalate') {
    return {
      container:
        'bg-[#FFF7ED] border-[#C2410C] text-[#431407] ring-1 ring-[#FB923C]/75',
      accentBar: 'bg-gradient-to-b from-[#EA580C] to-[#BA2B20]',
      badge:
        'bg-gradient-to-r from-[#C2410C] to-[#BA2B20] text-[#FFF7ED] border-[#FDBA74]',
      sublabel: 'text-[#9A3412]',
    };
  }
  if (banner.kind === 'reestablished') {
    return {
      container:
        'bg-[#F5F3FF] border-[#4338CA] text-[#1E1B4B] ring-1 ring-[#A5B4FC]/80',
      accentBar: 'bg-gradient-to-b from-[#4338CA] to-[#6D28D9]',
      badge: 'bg-[#4338CA] text-[#EEF2FF] border-[#C7D2FE]',
      sublabel: 'text-[#3730A3]',
    };
  }
  // kind === 'initial' — traditional washi accent by tier
  if (banner.tier === 4) {
    return {
      container:
        'bg-[#FFFBF0] border-[#BA2B20] text-[#450A0A] ring-1 ring-[#F59E0B]/75',
      accentBar: 'bg-gradient-to-b from-[#BA2B20] to-[#D97706]',
      badge: 'bg-[#BA2B20] text-[#FEF3C7] border-[#FCD34D]',
      sublabel: 'text-[#991B1B]',
    };
  }
  if (banner.tier === 3) {
    return {
      container:
        'bg-[#FFF1F2] border-[#BE123C] text-[#4C0519] ring-1 ring-[#FDA4AF]/80',
      accentBar: 'bg-[#BE123C]',
      badge: 'bg-[#9F1239] text-[#FFF1F2] border-[#FDA4AF]',
      sublabel: 'text-[#9F1239]',
    };
  }
  if (banner.tier === 2) {
    return {
      container:
        'bg-[#FFFBEB] border-[#B45309] text-[#451A03] ring-1 ring-[#FCD34D]/75',
      accentBar: 'bg-[#D97706]',
      badge: 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]',
      sublabel: 'text-[#92400E]',
    };
  }
  return {
    container:
      'bg-[#F0FDFA] border-[#0F766E] text-[#134E4A] ring-1 ring-[#5EEAD4]/75',
    accentBar: 'bg-[#0D9488]',
    badge: 'bg-[#115E59] text-[#CCFBF1] border-[#5EEAD4]',
    sublabel: 'text-[#0F766E]',
  };
}

/**
 * Pure helper: returns true if `snap` shows `attacker` holds an active forced mate
 * against `oppositeSide(attacker)` (either `FORCED_MATE` on attacker's turn OR
 * `CHECK_NO_ESCAPE` on defender's check-evasion turn).
 */
function snapHasForcedMateFor(
  snap: TimelineSnapshot | undefined,
  attacker: Side,
): boolean {
  if (!snap || snap.isCheckmate) return false;
  const defender = oppositeSide(attacker);
  const threatOnDef = snap.mateAnalysis?.kingThreats?.[defender];
  if (snap.turn === attacker) {
    const imm = snap.immediateMate ?? snap.mateAnalysis?.immediateMate ?? null;
    return Boolean(
      (imm?.hasMate && imm.attacker === attacker) ||
        (snap.hasMate && (!imm || imm.attacker === attacker)) ||
        threatOnDef?.kind === 'FORCED_MATE',
    );
  }
  return Boolean(snap.inCheck && threatOnDef?.kind === 'CHECK_NO_ESCAPE');
}

/**
 * Computes stateless, deterministic unbroken threat continuity for both sides
 * strictly from `timeline[0 .. currentPly - 1]` right before `currentPly` is announced.
 * Zero mutable refs -> automatically synchronized across live play, Undo, Rematch & Review!
 */
function computePriorThreatContinuity(
  timeline: TimelineSnapshot[],
  currentPly: number,
): LiveThreatContinuity {
  const res: LiveThreatContinuity = {
    wasAlreadyInMate: {SENTE: false, GOTE: false},
    wasAlreadyInHisshi: {SENTE: false, GOTE: false},
    wasAlreadyInTsumero: {SENTE: false, GOTE: false},
    wasAlreadyInTsumeroNogare: {SENTE: false, GOTE: false},
    wasAlreadyInNitesuki: {SENTE: false, GOTE: false},
  };
  if (currentPly < 2) return res;

  const prevSnap = timeline[currentPly - 1];
  const prev2Snap = timeline[currentPly - 2];

  for (const attacker of ['SENTE', 'GOTE'] as Side[]) {
    const defender = oppositeSide(attacker);

    // 1. Mate continuity: active on immediately preceding ply (FORCED_MATE or CHECK_NO_ESCAPE),
    //    OR timeout-safe bridge when prevSnap was attacker's continuous check right after FORCED_MATE!
    if (snapHasForcedMateFor(prevSnap, attacker)) {
      res.wasAlreadyInMate[attacker] = true;
    } else if (
      prevSnap &&
      prevSnap.turn === defender &&
      prevSnap.inCheck &&
      snapHasForcedMateFor(prev2Snap, attacker)
    ) {
      res.wasAlreadyInMate[attacker] = true;
    }

    // 2. Hisshi continuity across consecutive attacker turns (ply - 2, plus timeout bridge ply - 4)
    if (prev2Snap && prev2Snap.turn === defender) {
      const prev2Hs = prev2Snap.mateAnalysis?.hisshi;
      const prev2Ts = prev2Snap.mateAnalysis?.tsumero;
      const prev2Tn = prev2Snap.mateAnalysis?.tsumeroNogare;
      const prev2Ns = prev2Snap.mateAnalysis?.nitesuki;

      if (
        prev2Snap.isHisshi ||
        (prev2Hs?.isHisshi && prev2Hs.attacker === attacker)
      ) {
        res.wasAlreadyInHisshi[attacker] = true;
      } else if (currentPly >= 5) {
        const prev4Snap = timeline[currentPly - 4];
        if (
          prev4Snap &&
          prev4Snap.turn === defender &&
          (prev4Snap.isHisshi ||
            (prev4Snap.mateAnalysis?.hisshi?.isHisshi &&
              prev4Snap.mateAnalysis.hisshi.attacker === attacker)) &&
          timeline[currentPly - 3]?.inCheck &&
          timeline[currentPly - 1]?.inCheck &&
          collectSnapTimeoutFlags(prev2Snap).hisshiTimedOut &&
          prev2Ts?.isTsumero === true &&
          prev2Ts.attacker === attacker
        ) {
          res.wasAlreadyInHisshi[attacker] = true;
        }
      }

      // 3. Tsumero continuity across consecutive attacker turns (ply - 2)
      if (
        prev2Snap.isTsumero ||
        prev2Snap.isTsumeroNogare ||
        (prev2Ts?.isTsumero && prev2Ts.attacker === attacker) ||
        (prev2Tn?.isTsumeroNogare && prev2Tn.attacker === attacker)
      ) {
        res.wasAlreadyInTsumero[attacker] = true;
      }
      if (
        prev2Snap.isTsumeroNogare ||
        (prev2Tn?.isTsumeroNogare && prev2Tn.attacker === attacker)
      ) {
        res.wasAlreadyInTsumeroNogare[attacker] = true;
      }

      // 4. Nitesuki continuity across consecutive attacker turns (ply - 2)
      if (
        prev2Snap.isNitesuki ||
        (prev2Ns?.isNitesuki && prev2Ns.attacker === attacker)
      ) {
        res.wasAlreadyInNitesuki[attacker] = true;
      }
    }
  }

  return res;
}

function buildKifuMetadata(
  timeline: TimelineSnapshot[],
  mateStartInfo: MateStartInfo | null,
  winnerSide: Side | null = null,
): KifuMetadata {
  const tagsByPly: Record<number, KifuTagInfo> = {};
  const hisshiChains: HisshiChain[] = [];
  const lastChainByAttacker: Partial<Record<Side, HisshiChain>> = {};
  const lastTsumeroChainByAttacker: Partial<Record<Side, SimpleThreatChain>> =
    {};
  const lastNitesukiChainByAttacker: Partial<Record<Side, SimpleThreatChain>> =
    {};
  const effectiveTsumeroPlies: number[] = [];
  const matePlies: number[] = [];
  // Single source of truth: both `transitionsByPly` and `mateChainByPly` come from
  // the exact same unified pass inside `computeTimelineTacticalState()`.
  const {transitionsByPly, mateChainByPly} = computeTimelineTacticalState(
    timeline,
    undefined,
    mateStartInfo,
  );

  for (let i = 1; i < timeline.length; i += 1) {
    const snap = timeline[i];
    if (!snap || snap.ply < 1) continue;
    const ply = snap.ply;
    const isCheckmate =
      snap.isCheckmate ||
      (snap.resolution.type === 'WIN' && snap.resolution.reason === 'CHECKMATE');
    const isMateStartFromInfo =
      mateStartInfo !== null && mateStartInfo.ply === ply;
    const imm = snap.immediateMate ?? snap.mateAnalysis?.immediateMate ?? null;
    const checkNoEscapeThreat =
      !isCheckmate &&
      snap.inCheck &&
      snap.mateAnalysis?.kingThreats?.[snap.turn]?.kind === 'CHECK_NO_ESCAPE'
        ? snap.mateAnalysis.kingThreats[snap.turn]
        : null;
    const hasCheckNoEscape = Boolean(checkNoEscapeThreat);

    const unifiedMate = !isCheckmate ? mateChainByPly[ply] : undefined;
    let hasMate = Boolean(unifiedMate?.hasMate);
    let isMateStart = Boolean(unifiedMate?.isMateStart);
    let isMateContinuation = Boolean(unifiedMate?.isMateContinuation);
    let mateChainStartPly: number | null = unifiedMate?.mateStartPly ?? null;
    const mateAttacker: Side | null = unifiedMate?.mateAttacker ?? null;
    let matePliesVal: number | null = null;
    if (unifiedMate?.matePlies != null) {
      matePliesVal = unifiedMate.matePlies;
    } else if (isMateStartFromInfo && mateStartInfo?.mateInPlies != null) {
      matePliesVal = mateStartInfo.mateInPlies;
    } else if (imm?.mateInPlies != null) {
      matePliesVal = imm.mateInPlies;
    } else if (snap.matePlies != null) {
      matePliesVal = snap.matePlies;
    } else if (checkNoEscapeThreat?.plies != null) {
      matePliesVal = checkNoEscapeThreat.plies;
    }

    // In authentic Shogi, if the defender to move (snap.turn) ALREADY has an immediate forced mate
    // against the opponent's King, any Tsumero against snap.turn is Shogi-ineffective (defender mates first!).
    const defenderHasImmediateMate = Boolean(
      !isCheckmate &&
        ((imm?.hasMate && imm.attacker === snap.turn) ||
          (snap.hasMate && (mateAttacker === null || mateAttacker === snap.turn)) ||
          (isMateStartFromInfo && mateStartInfo?.attacker === snap.turn)),
    );

    // Exclude plies where the attacker already has an immediate/unstoppable forced mate (belongs to 詰み筋へ)
    const attackerHasImmediateMate = Boolean(
      !isCheckmate &&
        (hasCheckNoEscape ||
          (imm?.hasMate && imm.attacker !== snap.turn) ||
          (isMateStartFromInfo && mateStartInfo?.attacker !== snap.turn) ||
          snap.mateAnalysis?.playerAttack.kind === 'CHECK_NO_ESCAPE' ||
          snap.mateAnalysis?.opponentThreat.kind === 'CHECK_NO_ESCAPE'),
    );

    const anyMateState = hasMate || isMateContinuation;

    const ts = snap.mateAnalysis?.tsumero;
    const hs = snap.mateAnalysis?.hisshi;
    const tn = snap.mateAnalysis?.tsumeroNogare;
    const ns = snap.mateAnalysis?.nitesuki;

    // Raw 必至 state on the current board (unstoppable tsumero — excluded from 詰めろへ)
    const rawIsHisshi = Boolean(
      !isCheckmate &&
        !defenderHasImmediateMate &&
        !attackerHasImmediateMate &&
        !anyMateState &&
        (snap.isHisshi || hs?.isHisshi),
    );

    // Trace unbroken Hisshi chains across opponent's delaying checks (王手回避後も必至が途切れなければ同一鎖):
    // - Ply N (first establishing Hisshi) -> isHisshi = true (必至・必至確定)
    // - Ply N+2, N+4... (same attacker still in Hisshi after opponent's delaying check) -> isHisshiContinuation = true (必至継続)
    let isHisshi = false;
    let isHisshiContinuation = false;
    let hisshiStartPly: number | null = null;

    if (rawIsHisshi) {
      const attacker: Side =
        hs?.attacker ?? ts?.attacker ?? tn?.attacker ?? oppositeSide(snap.turn);
      const defender: Side =
        hs?.defender ?? ts?.defender ?? tn?.defender ?? snap.turn;
      const prevChain = lastChainByAttacker[attacker];

      let continuesPrevChain = false;
      let bridgedTimeoutPly: number | null = null;

      if (prevChain && ply === prevChain.endPly + 2) {
        // Intervening move (ply - 1) was defender's single turn (e.g. delaying check);
        // attacker remained in unbroken Hisshi on every consecutive attacker turn!
        continuesPrevChain = true;
      } else if (prevChain && ply === prevChain.endPly + 4) {
        // Timeout-safe bridge ONLY when consecutive checks occurred and the middle attacker ply
        // timed out during Hisshi verification (never bridges across a genuine escape!).
        const midPly = prevChain.endPly + 2;
        const midSnap = timeline[midPly];
        const midHs = midSnap?.mateAnalysis?.hisshi;
        const midTs = midSnap?.mateAnalysis?.tsumero;
        if (
          timeline[prevChain.endPly + 1]?.inCheck &&
          timeline[ply - 1]?.inCheck &&
          midHs?.timedOut === true &&
          midTs?.isTsumero === true &&
          midTs.attacker === attacker
        ) {
          continuesPrevChain = true;
          bridgedTimeoutPly = midPly;
        }
      }

      if (continuesPrevChain && prevChain) {
        if (bridgedTimeoutPly !== null) {
          prevChain.plies.push(bridgedTimeoutPly);
          const midIdx = effectiveTsumeroPlies.indexOf(bridgedTimeoutPly);
          if (midIdx >= 0) {
            effectiveTsumeroPlies.splice(midIdx, 1);
          }
          const existingMid = tagsByPly[bridgedTimeoutPly];
          tagsByPly[bridgedTimeoutPly] = {
            ply: bridgedTimeoutPly,
            isHisshi: false,
            isHisshiContinuation: true,
            hisshiStartPly: prevChain.startPly,
            isTsumeroNogare: false,
            isTsumero: false,
            isTsumeroContinuation: false,
            tsumeroStartPly: null,
            isNitesuki: false,
            isNitesukiContinuation: false,
            nitesukiStartPly: null,
            tsumeroPlies: existingMid?.tsumeroPlies ?? null,
            tsumeroAttacker: attacker,
            tsumeroDefender: defender,
            hasMate: false,
            isMateContinuation: false,
            mateStartPly: null,
            matePlies: null,
            mateAttacker: null,
            isMateStart: false,
            isCheckmate: false,
            transition: existingMid?.transition ?? null,
          };
          if (timeline[prevChain.endPly + 1]?.inCheck) {
            prevChain.delayingCheckPlies.push(prevChain.endPly + 1);
          }
        }
        if (timeline[ply - 1]?.inCheck) {
          prevChain.delayingCheckPlies.push(ply - 1);
        }
        prevChain.plies.push(ply);
        prevChain.endPly = ply;
        isHisshi = false;
        isHisshiContinuation = true;
        hisshiStartPly = prevChain.startPly;
      } else {
        const nextChain: HisshiChain = {
          startPly: ply,
          endPly: ply,
          plies: [ply],
          attacker,
          defender,
          delayingCheckPlies: [],
        };
        hisshiChains.push(nextChain);
        lastChainByAttacker[attacker] = nextChain;
        isHisshi = true;
        isHisshiContinuation = false;
        hisshiStartPly = ply;
      }
    }

    const rawTsumeroNogare = Boolean(
      !isCheckmate && (snap.isTsumeroNogare || tn?.isTsumeroNogare),
    );
    const rawTsumero = Boolean(
      !isCheckmate &&
        (snap.isTsumero ||
          (ts?.isTsumero && ts.threatMatePlies) ||
          rawTsumeroNogare),
    );

    // Do NOT tag misleading 詰めろ / 逃れ詰めろ when the side to move already has immediate forced mate
    // or on a Hisshi continuation ply where Hisshi was already established earlier
    const isTsumeroNogare = Boolean(
      rawTsumeroNogare &&
        !isHisshiContinuation &&
        !defenderHasImmediateMate &&
        !attackerHasImmediateMate &&
        !anyMateState,
    );

    // Valid defendable Tsumero (excludes 必至, 必至継続, checkmate, defender immediateMate, and attacker immediateMate)
    const isRawEffectiveTsumero = Boolean(
      rawTsumero &&
        !rawIsHisshi &&
        !defenderHasImmediateMate &&
        !attackerHasImmediateMate &&
        !anyMateState,
    );

    // Trace unbroken Tsumero chains per attacking side (matching Hisshi -> HisshiContinuation):
    // - Ply N (initial entry or dramatic counter-tsumero 逃れ詰めろ): isTsumero = true
    // - Ply N+2, N+4... (same attacker continuing Tsumero unbroken): isTsumeroContinuation = true
    let isTsumero = false;
    let isTsumeroContinuation = false;
    let tsumeroStartPly: number | null = null;
    if (isRawEffectiveTsumero) {
      const attacker: Side =
        ts?.attacker ?? tn?.attacker ?? oppositeSide(snap.turn);
      const prevTsChain = lastTsumeroChainByAttacker[attacker];
      if (!isTsumeroNogare && prevTsChain && ply === prevTsChain.endPly + 2) {
        prevTsChain.endPly = ply;
        isTsumero = false;
        isTsumeroContinuation = true;
        tsumeroStartPly = prevTsChain.startPly;
      } else {
        const nextTsChain: SimpleThreatChain = {
          startPly: ply,
          endPly: ply,
          attacker,
        };
        lastTsumeroChainByAttacker[attacker] = nextTsChain;
        isTsumero = true;
        isTsumeroContinuation = false;
        tsumeroStartPly = ply;
      }
    }

    const rawIsNitesuki = Boolean(
      !isCheckmate &&
        !anyMateState &&
        !defenderHasImmediateMate &&
        !attackerHasImmediateMate &&
        !rawIsHisshi &&
        !isRawEffectiveTsumero &&
        !isTsumeroNogare &&
        (snap.isNitesuki || ns?.isNitesuki),
    );

    // Trace unbroken Nitesuki chains per attacking side:
    // - Ply N (initial entry): isNitesuki = true
    // - Ply N+2, N+4... (same attacker continuing 二手すき unbroken): isNitesukiContinuation = true
    let isNitesuki = false;
    let isNitesukiContinuation = false;
    let nitesukiStartPly: number | null = null;
    if (rawIsNitesuki) {
      const attacker: Side = ns?.attacker ?? oppositeSide(snap.turn);
      const prevNsChain = lastNitesukiChainByAttacker[attacker];
      if (prevNsChain && ply === prevNsChain.endPly + 2) {
        prevNsChain.endPly = ply;
        isNitesuki = false;
        isNitesukiContinuation = true;
        nitesukiStartPly = prevNsChain.startPly;
      } else {
        const nextNsChain: SimpleThreatChain = {
          startPly: ply,
          endPly: ply,
          attacker,
        };
        lastNitesukiChainByAttacker[attacker] = nextNsChain;
        isNitesuki = true;
        isNitesukiContinuation = false;
        nitesukiStartPly = ply;
      }
    }

    const transitionEv = !isCheckmate ? (transitionsByPly[ply] ?? null) : null;
    const transitionInfo: KifuTransitionInfo | null = transitionEv
      ? {
          kind: transitionEv.kind,
          tier: transitionEv.tier,
          label: formatKifuTransitionLabel(
            transitionEv.kind,
            transitionEv.tier,
            {
              alsoEscapedCheck: transitionEv.alsoEscapedCheck,
              isOpponentThreat: transitionEv.isOpponentThreat,
            },
          ),
          tooltip: `${ply}手目：${transitionEv.headline}（${transitionEv.sublabel}）`,
          attacker: transitionEv.attacker,
          mover: transitionEv.mover,
          isOpponentThreat: transitionEv.isOpponentThreat,
          alsoEscapedCheck: transitionEv.alsoEscapedCheck,
        }
      : null;

    const autoMateDisc = !isCheckmate
      ? (snap.autonomousMateDiscovery ?? null)
      : null;

    // Item 2 fix: Guarantee EVERY legal response immediately after a `[王手]` move
    // (such as `110. △同玉` after `109. ▲５一飛成 [王手]` when mate/evasion timed out)
    // displays `[被・詰み筋継続]` (when bridging an active mate sequence) or `[王手回避]` — NEVER blank!
    let finalTransitionInfo = transitionInfo;
    let finalAnyMateState = anyMateState;
    let finalMateAttacker = mateAttacker;
    if (!isCheckmate && !autoMateDisc && i > 1) {
      const moverSide = oppositeSide(snap.turn);
      const prevSnapForCheck = timeline[i - 1];
      const prevWasCheck = Boolean(
        prevSnapForCheck?.inCheck && prevSnapForCheck.turn === moverSide,
      );
      if (
        prevWasCheck &&
        !snap.inCheck &&
        !finalTransitionInfo &&
        !finalAnyMateState
      ) {
        const oppSideCheck = oppositeSide(moverSide);
        const prevTagForMateBridge = ply > 1 ? tagsByPly[ply - 1] : undefined;
        const prevMateOpenStartPly =
          prevTagForMateBridge &&
          prevTagForMateBridge.mateAttacker === oppSideCheck &&
          (prevTagForMateBridge.hasMate ||
            prevTagForMateBridge.isMateStart ||
            prevTagForMateBridge.isMateContinuation ||
            prevTagForMateBridge.autonomousMateDiscovery != null)
            ? (prevTagForMateBridge.mateStartPly ?? ply - 1)
            : null;
        const nextSnapCheck = i + 1 < timeline.length ? timeline[i + 1] : undefined;
        const nextContinuesMateForOpp = Boolean(
          nextSnapCheck &&
            (nextSnapCheck.isCheckmate ||
              (nextSnapCheck.resolution.type === 'WIN' &&
                nextSnapCheck.resolution.reason === 'CHECKMATE' &&
                nextSnapCheck.resolution.winner === oppSideCheck) ||
              nextSnapCheck.autonomousMateDiscovery != null ||
              snapHasForcedMateFor(nextSnapCheck, oppSideCheck)),
        );
        // Only bridge into `被・詰み筋継続` when the immediately preceding ply (`ply - 1`)
        // ACTUALLY opened or continued an active mate sequence for `oppSideCheck`!
        const isMateTimeoutBridge = Boolean(
          !isHisshi &&
            !isHisshiContinuation &&
            prevMateOpenStartPly !== null &&
            (collectSnapTimeoutFlags(snap).anyTimedOut ||
              nextContinuesMateForOpp),
        );
        if (isMateTimeoutBridge && prevMateOpenStartPly !== null) {
          hasMate = false;
          isMateStart = false;
          isMateContinuation = true;
          mateChainStartPly = prevMateOpenStartPly;
          finalMateAttacker = oppSideCheck;
          finalAnyMateState = true;
        } else if (isHisshi || isHisshiContinuation) {
          const hisshiAtt =
            hs?.attacker ?? ts?.attacker ?? tn?.attacker ?? moverSide;
          const isOppHisshi = hisshiAtt !== moverSide;
          const copy = buildTransitionCopy(
            'check_escaped',
            hisshiAtt,
            3,
            3,
            hisshiAtt,
            null,
            0,
            true,
            moverSide,
          );
          finalTransitionInfo = {
            kind: 'check_escaped',
            tier: 3,
            label: isOppHisshi ? '被・必至継続' : '必至継続',
            tooltip: `${ply}手目：${copy.headline}（${copy.sublabel}）`,
            attacker: hisshiAtt,
            mover: moverSide,
            isOpponentThreat: isOppHisshi,
            alsoEscapedCheck: true,
          };
          transitionsByPly[ply] = {
            kind: 'check_escaped',
            ply,
            attacker: hisshiAtt,
            mover: moverSide,
            isOpponentThreat: isOppHisshi,
            alsoEscapedCheck: true,
            tier: 3,
            prevTier: 3,
            prevAttacker: hisshiAtt,
            matePlies: null,
            isTsumeroNogare: false,
            ...copy,
          };
        } else {
          const copy = buildTransitionCopy(
            'check_escaped',
            moverSide,
            0,
            0,
            oppSideCheck,
            null,
            0,
            true,
            moverSide,
          );
          finalTransitionInfo = {
            kind: 'check_escaped',
            tier: 0,
            label: '王手回避',
            tooltip: `${ply}手目：${copy.headline}（${copy.sublabel}）`,
            attacker: moverSide,
            mover: moverSide,
            isOpponentThreat: false,
            alsoEscapedCheck: true,
          };
          transitionsByPly[ply] = {
            kind: 'check_escaped',
            ply,
            attacker: moverSide,
            mover: moverSide,
            isOpponentThreat: false,
            alsoEscapedCheck: true,
            tier: 0,
            prevTier: 0,
            prevAttacker: oppSideCheck,
            matePlies: null,
            isTsumeroNogare: false,
            ...copy,
          };
        }
      }
    }

    const isCheck = Boolean(
      snap.inCheck &&
        !isCheckmate &&
        !autoMateDisc &&
        !finalTransitionInfo &&
        !finalAnyMateState &&
        !isHisshi &&
        !isHisshiContinuation,
    );

    const hasTsumeroOrHisshi =
      isRawEffectiveTsumero || isTsumeroNogare || rawIsHisshi;
    const tsumeroPliesVal = hasTsumeroOrHisshi
      ? (ts?.threatMatePlies ?? hs?.threatMatePlies ?? snap.threatPlies ?? null)
      : null;
    const tsumeroAttacker = hasTsumeroOrHisshi
      ? (ts?.attacker ?? hs?.attacker ?? tn?.attacker ?? null)
      : null;
    const tsumeroDefender = hasTsumeroOrHisshi
      ? (ts?.defender ?? hs?.defender ?? tn?.defender ?? null)
      : null;

    if (
      autoMateDisc !== null ||
      finalTransitionInfo !== null ||
      rawIsHisshi ||
      isTsumeroNogare ||
      isRawEffectiveTsumero ||
      rawIsNitesuki ||
      finalAnyMateState ||
      isCheckmate ||
      isCheck
    ) {
      tagsByPly[ply] = {
        ply,
        isHisshi,
        isHisshiContinuation,
        hisshiStartPly,
        isTsumeroNogare,
        isTsumero,
        isTsumeroContinuation,
        tsumeroStartPly,
        isNitesuki,
        isNitesukiContinuation,
        nitesukiStartPly,
        isCheck,
        tsumeroPlies: tsumeroPliesVal,
        tsumeroAttacker,
        tsumeroDefender,
        hasMate,
        isMateContinuation,
        mateStartPly: mateChainStartPly,
        matePlies: matePliesVal,
        mateAttacker: finalMateAttacker,
        isMateStart,
        isCheckmate,
        autonomousMateDiscovery: autoMateDisc,
        transition: finalTransitionInfo,
      };
      if (isTsumero) {
        effectiveTsumeroPlies.push(ply);
      }
      if (hasMate) {
        matePlies.push(ply);
      }
    }
  }

  // Ironclad lifecycle invariant: NEVER allow `[詰み筋継続]` / `[被・詰み筋継続]` to appear
  // without an opening `[詰み筋]` / `[被・詰み筋]` / `[読み切り]` / `[最短詰み]` badge on its
  // sequence start ply! If any orphaned continuation ever occurs, promote its first ply to opener.
  const hasOpeningMateBadge = (tag: KifuTagInfo | undefined): boolean => {
    if (!tag) return false;
    if (tag.autonomousMateDiscovery != null) return true;
    if (
      tag.transition &&
      tag.transition.tier === 4 &&
      tag.transition.kind !== 'check_escaped'
    ) {
      return true;
    }
    return Boolean(tag.hasMate || tag.isMateStart);
  };
  for (let i = 1; i < timeline.length; i += 1) {
    const ply = timeline[i]?.ply;
    if (!ply || ply < 1) continue;
    const tag = tagsByPly[ply];
    if (!tag) continue;
    const isContinuationBadge = Boolean(
      tag.isMateContinuation ||
        (tag.transition?.kind === 'check_escaped' && tag.transition.tier >= 4),
    );
    if (!isContinuationBadge) continue;
    const openerPly = tag.mateStartPly ?? null;
    if (
      openerPly !== null &&
      openerPly >= 1 &&
      openerPly < ply &&
      hasOpeningMateBadge(tagsByPly[openerPly])
    ) {
      continue;
    }
    // Promote this first orphaned continuation ply to the clean opening badge!
    const snap = timeline[i];
    const moverSide = snap ? oppositeSide(snap.turn) : null;
    const attSide =
      tag.mateAttacker ?? tag.transition?.attacker ?? moverSide ?? 'SENTE';
    const isOpp = moverSide !== null && attSide !== moverSide;
    const prevWasCheck = Boolean(
      i > 1 &&
        moverSide !== null &&
        timeline[i - 1]?.inCheck &&
        timeline[i - 1]?.turn === moverSide,
    );
    const copy = buildTransitionCopy(
      'initial',
      attSide,
      4,
      0,
      null,
      tag.matePlies,
      0,
      prevWasCheck,
      moverSide ?? attSide,
    );
    const promotedEvent: TacticalTransitionEvent = {
      kind: 'initial',
      ply,
      attacker: attSide,
      mover: moverSide ?? attSide,
      isOpponentThreat: isOpp,
      alsoEscapedCheck: prevWasCheck,
      tier: 4,
      prevTier: 0,
      prevAttacker: null,
      matePlies: tag.matePlies,
      isTsumeroNogare: false,
      ...copy,
    };
    transitionsByPly[ply] = promotedEvent;
    tag.hasMate = true;
    tag.isMateStart = true;
    tag.isMateContinuation = false;
    tag.mateStartPly = ply;
    tag.mateAttacker = attSide;
    tag.transition = {
      kind: 'initial',
      tier: 4,
      label: formatKifuTransitionLabel('initial', 4, {
        alsoEscapedCheck: prevWasCheck,
        isOpponentThreat: isOpp,
      }),
      tooltip: `${ply}手目：${copy.headline}（${copy.sublabel}）`,
      attacker: attSide,
      mover: moverSide ?? attSide,
      isOpponentThreat: isOpp,
      alsoEscapedCheck: prevWasCheck,
    };
    if (!matePlies.includes(ply)) {
      matePlies.push(ply);
    }
    // Re-point any immediately following continuations from the old opener to `ply`
    for (let j = i + 1; j < timeline.length; j += 1) {
      const nextTag = tagsByPly[timeline[j]?.ply ?? -1];
      if (!nextTag) break;
      if (
        nextTag.isMateContinuation &&
        (nextTag.mateStartPly === openerPly || nextTag.mateStartPly === ply)
      ) {
        nextTag.mateStartPly = ply;
      } else {
        break;
      }
    }
  }
  matePlies.sort((a, b) => a - b);

  // Also tag a trailing delaying check right after a Hisshi chain's endPly if the attacker's
  // immediate response (endPly + 2) went straight into checkmate or forced mate.
  for (const chain of hisshiChains) {
    const afterCheckPly = chain.endPly + 1;
    const followUpPly = chain.endPly + 2;
    const afterSnap = timeline[afterCheckPly];
    const followSnap = timeline[followUpPly];
    if (
      afterSnap?.inCheck &&
      afterSnap.turn === chain.attacker &&
      followSnap &&
      (followSnap.isCheckmate ||
        (followSnap.resolution.type === 'WIN' &&
          followSnap.resolution.winner === chain.attacker) ||
        tagsByPly[followUpPly]?.hasMate ||
        tagsByPly[followUpPly]?.isCheckmate ||
        followSnap.mateAnalysis?.kingThreats?.[chain.defender]?.kind ===
          'CHECK_NO_ESCAPE')
    ) {
      if (!chain.delayingCheckPlies.includes(afterCheckPly)) {
        chain.delayingCheckPlies.push(afterCheckPly);
      }
    }
    for (const chkPly of chain.delayingCheckPlies) {
      if (tagsByPly[chkPly]) {
        tagsByPly[chkPly].isDelayingCheck = true;
      }
    }
  }

  // Distinct unbroken Hisshi chain start plies (chronological): ply N of each unbroken chain!
  const hisshiPlies = hisshiChains.map((c) => c.startPly);

  // Determine the decisive unbroken Hisshi chain:
  // - If the game has a winner who established Hisshi, pick the winner's final unbroken Hisshi chain
  //   (so its VERY FIRST move `startPly` is the decisive 必至成立 / 必至確定!).
  // - Otherwise pick the latest unbroken Hisshi chain's `startPly`.
  let decisiveHisshiChain: HisshiChain | null = null;
  if (hisshiChains.length > 0) {
    if (winnerSide !== null) {
      for (let i = hisshiChains.length - 1; i >= 0; i -= 1) {
        if (hisshiChains[i].attacker === winnerSide) {
          decisiveHisshiChain = hisshiChains[i];
          break;
        }
      }
    }
    if (decisiveHisshiChain === null) {
      decisiveHisshiChain = hisshiChains[hisshiChains.length - 1];
    }
  }

  const decisiveHisshiPly = decisiveHisshiChain?.startPly ?? null;
  const decisiveHisshiDelayingChecks =
    decisiveHisshiChain?.delayingCheckPlies.length ?? 0;

  if (decisiveHisshiPly !== null && tagsByPly[decisiveHisshiPly]) {
    tagsByPly[decisiveHisshiPly].isDecisiveHisshi = true;
  }

  // Order jump cycle for 「必至へ」:
  // First tap ALWAYS jumps to decisiveHisshiPly (first move of decisive unbroken Hisshi chain),
  // then steps backward through any earlier distinct chain-start plies (skipping redundant 必至継続 plies).
  const hisshiCyclePlies: number[] = [];
  if (decisiveHisshiPly !== null) {
    const atOrBeforeDesc = hisshiPlies
      .filter((p) => p <= decisiveHisshiPly)
      .reverse();
    const afterDesc = hisshiPlies
      .filter((p) => p > decisiveHisshiPly)
      .reverse();
    hisshiCyclePlies.push(...atOrBeforeDesc, ...afterDesc);
  }

  // Compute primary turning-point Tsumero (勝敗の分岐点: 受けが残っていた最後の有効な詰めろ):
  // Prefer the latest effective defendable Tsumero strictly before mateStartPly (if any)
  // and strictly before decisiveHisshiPly (the establishing move of the decisive unbroken 必至).
  let decisiveTsumeroPly: number | null = null;
  if (effectiveTsumeroPlies.length > 0) {
    const mateCutoff = mateStartInfo?.ply ?? null;

    const beforeBoth = effectiveTsumeroPlies.filter(
      (p) =>
        (mateCutoff === null || p < mateCutoff) &&
        (decisiveHisshiPly === null || p < decisiveHisshiPly),
    );
    if (beforeBoth.length > 0) {
      decisiveTsumeroPly = beforeBoth[beforeBoth.length - 1];
    } else if (mateCutoff !== null) {
      const beforeMate = effectiveTsumeroPlies.filter((p) => p < mateCutoff);
      decisiveTsumeroPly =
        beforeMate.length > 0
          ? beforeMate[beforeMate.length - 1]
          : effectiveTsumeroPlies[effectiveTsumeroPlies.length - 1];
    } else {
      decisiveTsumeroPly =
        effectiveTsumeroPlies[effectiveTsumeroPlies.length - 1];
    }
  }

  if (decisiveTsumeroPly !== null && tagsByPly[decisiveTsumeroPly]) {
    tagsByPly[decisiveTsumeroPly].isDecisiveTsumero = true;
  }

  // Order jump cycle for 「詰めろへ」:
  // First tap jumps straight to decisiveTsumeroPly, then steps backward through earlier
  // effective defendable Tsumero plies (and wraps cleanly across any remaining plies).
  const tsumeroCyclePlies: number[] = [];
  if (decisiveTsumeroPly !== null) {
    const atOrBeforeDesc = effectiveTsumeroPlies
      .filter((p) => p <= decisiveTsumeroPly!)
      .reverse();
    const afterDesc = effectiveTsumeroPlies
      .filter((p) => p > decisiveTsumeroPly!)
      .reverse();
    tsumeroCyclePlies.push(...atOrBeforeDesc, ...afterDesc);
  }

  return {
    tagsByPly,
    hisshiPlies,
    hisshiCyclePlies,
    decisiveHisshiPly,
    decisiveHisshiDelayingChecks,
    effectiveTsumeroPlies,
    tsumeroCyclePlies,
    decisiveTsumeroPly,
    matePlies,
    transitionsByPly,
  };
}

function cloneMoveShallow(move: ShogiMove | null): ShogiMove | null {
  if (!move) return null;
  return {
    ...move,
    captured: move.captured ? {...move.captured} : null,
  };
}

function createTimelineSnapshot(
  state: ShogiState,
  mateAnalysis: MateTsumeroAnalysis | null,
  immediateMate: MateAnalysis | null,
  perspectiveSide: Side,
  autonomousMateDiscovery: AutonomousMateDiscovery | null = null,
  adoptedProposal: AdoptedProposalInfo | null = null,
): TimelineSnapshot {
  const resolvedImm = immediateMate ?? mateAnalysis?.immediateMate ?? null;
  const isCheckmate =
    state.resolution.type === 'WIN' && state.resolution.reason === 'CHECKMATE';
  const hasMate = Boolean(!isCheckmate && resolvedImm?.hasMate);
  const checkNoEscapePlies =
    !isCheckmate &&
    mateAnalysis?.kingThreats?.[state.turn]?.kind === 'CHECK_NO_ESCAPE'
      ? (mateAnalysis.kingThreats[state.turn].plies ?? null)
      : null;
  const isHisshi = Boolean(!isCheckmate && mateAnalysis?.hisshi?.isHisshi);
  const isTsumeroNogare = Boolean(
    !isCheckmate && mateAnalysis?.tsumeroNogare?.isTsumeroNogare,
  );
  const isTsumero = Boolean(
    !isCheckmate &&
      mateAnalysis?.tsumero.isTsumero &&
      mateAnalysis.tsumero.threatMatePlies,
  );
  const isNitesuki = Boolean(
    !isCheckmate &&
      !isHisshi &&
      !isTsumero &&
      !isTsumeroNogare &&
      mateAnalysis?.nitesuki?.isNitesuki,
  );
  return {
    ply: state.moveCount,
    board: cloneBoard(state.board),
    hands: cloneHands(state.hands),
    turn: state.turn,
    lastMove: cloneMoveShallow(state.lastMove),
    resolution: {...state.resolution},
    mateAnalysis,
    immediateMate: resolvedImm,
    perspectiveSide,
    inCheck: isInCheck(state.board, state.turn),
    isCheckmate,
    hasMate,
    isHisshi,
    isTsumeroNogare,
    isTsumero,
    isNitesuki,
    matePlies: hasMate
      ? (resolvedImm?.mateInPlies ?? null)
      : checkNoEscapePlies,
    threatPlies: isTsumero
      ? (mateAnalysis?.tsumero.threatMatePlies ?? null)
      : isNitesuki
        ? (mateAnalysis?.nitesuki?.followUpMatePlies ?? null)
        : null,
    autonomousMateDiscovery,
    adoptedProposal,
  };
}

function getLatestAdoptedProposalsUpToPly(
  timeline: TimelineSnapshot[],
  maxPly: number,
): Record<Side, AdoptedProposalInfo | null> {
  const result: Record<Side, AdoptedProposalInfo | null> = {
    SENTE: null,
    GOTE: null,
  };
  const limit = Math.min(maxPly, timeline.length - 1);
  for (let p = limit; p >= 1; p--) {
    const snap = timeline[p];
    if (!snap) continue;
    const mover = oppositeSide(snap.turn);
    if (result[mover] === null && snap.adoptedProposal) {
      result[mover] = snap.adoptedProposal;
    }
    if (result.SENTE !== null && result.GOTE !== null) break;
  }
  return result;
}

/**
 * Guarantees invariant `timeline[snap.ply] === snap` with contiguous entries `0..snap.ply`.
 */
function recordTimelineSnapshot(
  timeline: TimelineSnapshot[],
  snap: TimelineSnapshot,
): void {
  if (snap.ply < timeline.length) {
    timeline.length = snap.ply;
  }
  timeline.push(snap);
}

function buildStateFromSnapshot(
  snap: TimelineSnapshot,
  fullState: ShogiState,
): ShogiState {
  return {
    board: snap.board,
    hands: snap.hands,
    turn: snap.turn,
    moveCount: snap.ply,
    lastMove: snap.lastMove,
    kifu: fullState.kifu.slice(0, snap.ply),
    history: fullState.history.slice(0, snap.ply + 1),
    resolution: snap.resolution,
  };
}

function buildOngoingStateFromSnapshot(snap: TimelineSnapshot): ShogiState {
  return {
    board: snap.board,
    hands: snap.hands,
    turn: snap.turn,
    moveCount: snap.ply,
    lastMove: snap.lastMove,
    kifu: [],
    history: [],
    resolution: {type: 'ONGOING'},
  };
}

function getMateAnalysisForPerspective(
  snap: TimelineSnapshot,
  currentBottomSide: Side,
): MateTsumeroAnalysis | null {
  const analysis = snap.mateAnalysis;
  if (!analysis) return null;
  if (snap.perspectiveSide === currentBottomSide) return analysis;
  return {
    ...analysis,
    playerAttack: analysis.opponentThreat,
    opponentThreat: analysis.playerAttack,
  };
}

/**
 * Single Source of Truth reconciliation between `analyzeMateAndTsumero` (戦況パネル / 棋譜バッジ)
 * and `analyzeDefenseAssist` (受けアシスト).
 * Enforces the strict invariant: whenever `defenderSide` is under `詰めろ` (not in check and
 * not holding an immediate forced mate), `isHisshi === true` IF AND ONLY IF `safeCount === 0`
 * (0 genuine defenses after excluding futile delaying checks / 無駄王手).
 */
function reconcileAnalysisWithDefenseAssist<T extends MateTsumeroAnalysis>(
  analysis: T | null,
  defRes: DefenseAssistResult | null,
  perspectiveSide: Side,
): T | null {
  if (!analysis || !defRes || !defRes.active) return analysis;
  const defender = defRes.defenderSide;

  // Reconcile CHECK parity: ensure Tier-2 (王手（受け必要） vs 詰み筋の危機) strictly agrees
  // with Tier-3 受けアシスト (totalSafeMoves === 0 vs > 0) for BOTH SENTE and GOTE!
  if (defRes.triggerReason === 'CHECK') {
    const existingDefThreat = analysis.kingThreats[defender];
    if (
      defRes.totalSafeMoves === 0 &&
      !defRes.timedOut &&
      existingDefThreat?.kind !== 'CHECK_NO_ESCAPE'
    ) {
      const nextKingThreats: Record<Side, SideThreatStatus> = {
        ...analysis.kingThreats,
        [defender]: {
          kind: 'CHECK_NO_ESCAPE',
          plies: existingDefThreat?.plies ?? defRes.threatMatePlies ?? null,
          someEvasionsMate: true,
        },
      };
      return {
        ...analysis,
        kingThreats: nextKingThreats,
        playerAttack: nextKingThreats[oppositeSide(perspectiveSide)],
        opponentThreat: nextKingThreats[perspectiveSide],
      } as T;
    }
    // NEVER downgrade an already mathematically proven `CHECK_NO_ESCAPE` when Defense Assist
    // timed out or only searched up to 5-ply while a deeper 7-ply mate was proven!
    if (
      defRes.totalSafeMoves > 0 &&
      !defRes.timedOut &&
      existingDefThreat?.kind === 'CHECK_NO_ESCAPE' &&
      (existingDefThreat.plies === null || existingDefThreat.plies <= 5)
    ) {
      const nextKingThreats: Record<Side, SideThreatStatus> = {
        ...analysis.kingThreats,
        [defender]: {
          kind: 'CHECK_WITH_ESCAPE',
          plies: null,
          someEvasionsMate: defRes.totalDangerMoves > 0,
          keyMove: defRes.recommendations[0]?.move,
        },
      };
      return {
        ...analysis,
        kingThreats: nextKingThreats,
        playerAttack: nextKingThreats[oppositeSide(perspectiveSide)],
        opponentThreat: nextKingThreats[perspectiveSide],
      } as T;
    }
    return analysis;
  }

  if (
    analysis.immediateMate.hasMate ||
    !analysis.tsumero.isTsumero ||
    analysis.tsumero.defender !== defender
  ) {
    return analysis;
  }

  if (defRes.timedOut) {
    return analysis;
  }

  const attacker = oppositeSide(defender);
  const shouldBeHisshi = !defRes.timedOut && defRes.totalSafeMoves === 0;
  if (analysis.hisshi.isHisshi === shouldBeHisshi) {
    if (shouldBeHisshi && defRes.futileCheckCount > 0 && !analysis.hisshi.hadFutileCheck) {
      return {
        ...analysis,
        hisshi: {
          ...analysis.hisshi,
          hadFutileCheck: true,
        },
      } as T;
    }
    return analysis;
  }

  const nextHisshi = shouldBeHisshi
    ? {
        isHisshi: true,
        defender,
        attacker,
        threatMatePlies: analysis.tsumero.threatMatePlies,
        hadFutileCheck: defRes.futileCheckCount > 0,
        timedOut: false,
      }
    : {
        isHisshi: false,
        defender,
        attacker,
        threatMatePlies: null,
        hadFutileCheck: false,
        timedOut: false,
      };

  const nextNogare = {
    ...analysis.tsumeroNogare,
    isCounterHisshi: analysis.tsumeroNogare.isTsumeroNogare && shouldBeHisshi,
  };

  const nextDefenderThreat: SideThreatStatus = shouldBeHisshi
    ? {
        kind: 'HISSHI',
        plies: analysis.tsumero.threatMatePlies,
        threatMove: analysis.tsumero.threatMove,
        isTsumeroNogare: nextNogare.isTsumeroNogare,
      }
    : nextNogare.isTsumeroNogare && analysis.tsumero.threatMatePlies
      ? {
          kind: 'TSUMERO_NOGARE',
          plies: analysis.tsumero.threatMatePlies,
          threatMove: analysis.tsumero.threatMove,
          isTsumeroNogare: true,
        }
      : {
          kind: 'TSUMERO',
          plies: analysis.tsumero.threatMatePlies,
          threatMove: analysis.tsumero.threatMove,
        };

  const nextKingThreats: Record<Side, SideThreatStatus> = {
    ...analysis.kingThreats,
    [defender]: nextDefenderThreat,
  };

  return {
    ...analysis,
    hisshi: nextHisshi,
    tsumeroNogare: nextNogare,
    kingThreats: nextKingThreats,
    playerAttack: nextKingThreats[oppositeSide(perspectiveSide)],
    opponentThreat: nextKingThreats[perspectiveSide],
  } as T;
}

/**
 * Single Source of Truth reconciliation between Tier-2 `戦況パネル` (`MateTsumeroAnalysis`)
 * and Tier-3 `攻めアシスト` (`AttackAssistResult`).
 * Promotes `kingThreats[opposite(attackerSide)]` whenever Attack Assist detects an immediate
 * attacking threat (`mate`, `hisshi` -> `'HISSHI_CHANCE'`, `tsumero`/`nitesuki` -> `'NITESUKI'`)
 * and `targetKing` is not already in a stronger state (`check`/`tsumero`/`hisshi`/`mate`),
 * preserving 1-to-1 Left⇔Right mirror symmetry regardless of `assistMode`.
 */
function reconcileAnalysisWithAttackAssist<T extends MateTsumeroAnalysis>(
  analysis: T | null,
  atkRes: AttackAssistResult | null,
  perspectiveSide: Side,
): T | null {
  if (
    !analysis ||
    !atkRes ||
    !atkRes.active ||
    atkRes.isUndefendedThreat ||
    atkRes.candidates.length === 0
  ) {
    return analysis;
  }

  const attacker = atkRes.attackerSide;
  const targetKing = oppositeSide(attacker);
  const existing = analysis.kingThreats[targetKing];

  // Never downgrade an already confirmed stronger state (check, tsumero, hisshi, forced mate)
  if (
    existing &&
    (existing.kind === 'FORCED_MATE' ||
      existing.kind === 'CHECK_NO_ESCAPE' ||
      existing.kind === 'HISSHI' ||
      existing.kind === 'TSUMERO_NOGARE' ||
      existing.kind === 'TSUMERO' ||
      existing.kind === 'CHECK_WITH_ESCAPE')
  ) {
    return analysis;
  }

  const topCand = atkRes.candidates[0];
  let promoted: SideThreatStatus | null = null;

  if (atkRes.level === 'mate') {
    promoted = {
      kind: 'FORCED_MATE',
      plies: topCand?.matePlies ?? null,
      keyMove: topCand?.move,
    };
  } else if (atkRes.level === 'hisshi') {
    if (existing?.kind !== 'HISSHI_CHANCE') {
      promoted = {
        kind: 'HISSHI_CHANCE',
        plies: topCand?.matePlies ?? null,
        threatMove: topCand?.move,
      };
    }
  } else if (atkRes.level === 'tsumero' || atkRes.level === 'nitesuki') {
    if (!existing || existing.kind === 'NONE') {
      promoted = {
        kind: 'NITESUKI',
        plies: topCand?.matePlies ?? null,
        threatMove: topCand?.move,
      };
    }
  }

  if (!promoted) return analysis;

  const nextKingThreats: Record<Side, SideThreatStatus> = {
    ...analysis.kingThreats,
    [targetKing]: promoted,
  };

  return {
    ...analysis,
    kingThreats: nextKingThreats,
    playerAttack: nextKingThreats[oppositeSide(perspectiveSide)],
    opponentThreat: nextKingThreats[perspectiveSide],
  } as T;
}

function getNoEscapeMessage(da: DefenseAssistResult): string {
  if (da.triggerReason === 'CHECK') {
    return da.totalSafeMoves === 0 && da.futileCheckCount > 0
      ? '受けなし（どの王手回避・逆王手でも詰み）'
      : '受けなし（どの王手回避でも次で詰み）';
  }
  return da.totalSafeMoves === 0 && da.futileCheckCount > 0
    ? '必至・受けなし（無駄王手で延命しても回避後に詰み）'
    : '必至・受けなし（どの受けでも次で詰み）';
}

function getDefenseAssistStatusMeta(da: DefenseAssistResult): {
  statusLabel: string;
  subtitle: string;
  badgeClass: string;
} {
  const plies = da.threatMatePlies;
  if (da.triggerReason === 'CHECK') {
    if (da.totalSafeMoves === 0) {
      return {
        statusLabel: plies ? `王手（${plies}手詰の危機）` : '王手（詰み筋の危機）',
        subtitle: '受けなし（どの王手回避でも詰み）',
        badgeClass: 'bg-[#9F1239] text-[#FFF1F2] border-[#FDA4AF]',
      };
    }
    return {
      statusLabel: '王手回避（受け候補）',
      subtitle: '王手を外して詰みを防ぐ手',
      badgeClass: 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74]',
    };
  }
  if (da.triggerReason === 'HISSHI' || da.totalSafeMoves === 0) {
    return {
      statusLabel: '必至（受けなし）',
      subtitle: 'どの受けでも次で詰み（無駄王手除く）',
      badgeClass: 'bg-[#9F1239] text-[#FFF1F2] border-[#FDA4AF]',
    };
  }
  return {
    statusLabel: '被詰めろ（受けが必要）',
    subtitle: plies ? `放置すると次で${plies}手詰` : '放置すると次で詰み',
    badgeClass: 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]',
  };
}

/**
 * Walks backward through the COMPLETE per-ply timeline (`0..N`) to find the exact ply
 * where the decisive forced-mate sequence (詰み筋) first occurred:
 * - For CHECKMATE at ply N: steps backward by 2 over winner's turns (`N-1`, `N-3`, `N-5`, ...),
 *   verifying both that the intermediate defender ply was in check AND that the attacker ply
 *   held a forced mate (using stored `immediateMate`, generous `findForcedMate` fallback up to
 *   5 plies, and exact all-evasions proof for tight-budget 5手詰 & 7手詰+ continuous forcing chains).
 * - For non-checkmate endings (resignation / timeout / etc.): finds the earliest ply of the
 *   last continuous forced-mate sequence (searching from `N` down to `0`).
 */
function computeMateStartInfo(
  timeline: TimelineSnapshot[],
  resolution: GameResolution,
): MateStartInfo | null {
  const finalPly = timeline.length - 1;
  if (finalPly < 1) return null;

  const verifyAttackerPlyMate = (
    idx: number,
    attacker: Side,
    allowFallbackSearch: boolean,
  ): MateAnalysis | null => {
    const snap = timeline[idx];
    if (!snap || snap.turn !== attacker) return null;
    if (snap.immediateMate?.hasMate && snap.immediateMate.attacker === attacker) {
      return snap.immediateMate;
    }
    if (!allowFallbackSearch) return snap.immediateMate;
    const isCheckmateLeaf =
      snap.resolution.type === 'WIN' && snap.resolution.reason === 'CHECKMATE';
    if (isCheckmateLeaf) return null;

    const found = findForcedMate(buildOngoingStateFromSnapshot(snap), {
      maxPlies: 5,
      maxTimeMs: 48,
      maxNodes: 15000,
    });
    if (found.hasMate || snap.immediateMate === null) {
      snap.immediateMate = found;
    }
    return found;
  };

  /**
   * Mathematically proves whether EVERY legal check evasion at `defIdx` leaves `attacker`
   * with a forced mate (reusing `provenNextIdx` which is already proven forced mate in O(1)).
   * Eliminates live-budget timeouts on 5手詰 and traces 7手詰+ continuous forcing check chains.
   */
  const areAllDefenderEvasionsMated = (
    defIdx: number,
    attacker: Side,
    provenNextIdx: number,
    remPliesBudget: number,
  ): boolean => {
    const defSnap = timeline[defIdx];
    const nextSnap = timeline[provenNextIdx];
    if (!defSnap || !nextSnap || defSnap.turn === attacker || !defSnap.inCheck) {
      return false;
    }

    // Fast path: live analysis already proved CHECK_NO_ESCAPE for defender
    if (defSnap.mateAnalysis) {
      const threatAgainstDef =
        defSnap.perspectiveSide === defSnap.turn
          ? defSnap.mateAnalysis.opponentThreat
          : defSnap.mateAnalysis.playerAttack;
      if (threatAgainstDef.kind === 'CHECK_NO_ESCAPE') {
        return true;
      }
    }

    const defender = defSnap.turn;
    const evasions = getLegalMoves(defSnap.board, defSnap.hands, defender);
    if (evasions.length === 0) return true;
    // Single forced evasion led directly to `provenNextIdx` (already proven forced mate!)
    if (evasions.length === 1) return true;

    const provenPosKey = computePositionKey(
      nextSnap.board,
      nextSnap.hands,
      attacker,
    );
    const searchPlies: 1 | 3 | 5 =
      remPliesBudget <= 1 ? 1 : remPliesBudget <= 3 ? 3 : 5;
    const deadline = performance.now() + 50;

    for (const ev of evasions) {
      const {board: nb, hands: nh} = applyMoveRaw(
        defSnap.board,
        defSnap.hands,
        ev,
        defender,
      );
      if (computePositionKey(nb, nh, attacker) === provenPosKey) {
        continue;
      }
      if (!hasAnyLegalMove(nb, nh, attacker, true)) {
        return false;
      }
      if (performance.now() > deadline) {
        return false;
      }
      const res = findForcedMate(
        {
          board: nb,
          hands: nh,
          turn: attacker,
          moveCount: defSnap.ply + 1,
          lastMove: ev,
          kifu: [],
          history: [],
          resolution: {type: 'ONGOING'},
        },
        {
          maxPlies: searchPlies,
          maxTimeMs: 14,
          maxNodes: 4200,
        },
      );
      if (!res.hasMate) {
        return false;
      }
    }
    return true;
  };

  if (resolution.type === 'WIN' && resolution.reason === 'CHECKMATE') {
    const winner = resolution.winner;
    const preMatePly = finalPly - 1;
    const preMateSnap = timeline[preMatePly];
    if (!preMateSnap || preMateSnap.turn !== winner) {
      return null;
    }

    let curPly = preMatePly;
    let mateStart = preMatePly;
    let mateFirstMove: ShogiMove | undefined =
      timeline[finalPly]?.lastMove ?? preMateSnap.immediateMate?.firstMove;

    if (!preMateSnap.immediateMate?.hasMate) {
      preMateSnap.immediateMate = {
        hasMate: true,
        mateInPlies: 1,
        attacker: winner,
        firstMove: mateFirstMove,
        timedOut: false,
      };
    }

    // Walk backward strictly by 2 plies over winner's turns: N-1 -> N-3 -> N-5 -> N-7...
    while (curPly - 2 >= 0) {
      const defPly = curPly - 1;
      const prevAttackerPly = curPly - 2;
      const defSnap = timeline[defPly];
      const prevSnap = timeline[prevAttackerPly];
      if (
        !defSnap ||
        !prevSnap ||
        prevSnap.turn !== winner ||
        defSnap.turn === winner ||
        !defSnap.inCheck
      ) {
        break;
      }

      const distToMate = finalPly - prevAttackerPly;
      let proven = false;
      let candidateFirstMove: ShogiMove | undefined =
        timeline[defPly]?.lastMove ?? undefined;

      // 1. Check cached forced mate first, or run generous <=5-ply fallback search
      const imm = verifyAttackerPlyMate(
        prevAttackerPly,
        winner,
        distToMate <= 5,
      );
      if (imm?.hasMate && imm.attacker === winner) {
        proven = true;
        candidateFirstMove = imm.firstMove ?? candidateFirstMove;
      } else if (
        // 2. Fallback: exact evasion proof handles complex 5手詰 timeouts & 7手詰+ chains
        areAllDefenderEvasionsMated(
          defPly,
          winner,
          curPly,
          Math.min(5, Math.max(1, distToMate - 2)),
        )
      ) {
        proven = true;
      }

      if (!proven) {
        break;
      }

      mateStart = prevAttackerPly;
      mateFirstMove = candidateFirstMove ?? mateFirstMove;
      curPly = prevAttackerPly;
    }

    const dist = finalPly - mateStart;
    const startSnap = timeline[mateStart];
    const storedPlies =
      startSnap?.immediateMate?.hasMate &&
      startSnap.immediateMate.attacker === winner
        ? startSnap.immediateMate.mateInPlies
        : null;
    const mateInPlies =
      storedPlies !== null ? Math.min(storedPlies, dist) : dist;

    if (
      startSnap &&
      !startSnap.immediateMate?.hasMate &&
      (mateInPlies === 1 ||
        mateInPlies === 3 ||
        mateInPlies === 5 ||
        mateInPlies === 7)
    ) {
      startSnap.immediateMate = {
        hasMate: true,
        mateInPlies,
        attacker: winner,
        firstMove: mateFirstMove,
        timedOut: false,
      };
    }

    return {
      ply: mateStart,
      attacker: winner,
      mateInPlies,
      firstMove: mateFirstMove,
    };
  }

  // Non-checkmate ending (RESIGN / TIMEOUT / NYUGYOKU / SENNICHITE):
  // Find the latest ply where a forced mate occurred (including finalPly itself) and walk back to its start.
  const preferredAttacker = resolution.type === 'WIN' ? resolution.winner : null;
  let lastMateIdx: number | null = null;
  let chainAttacker: Side | null = null;

  for (let p = finalPly; p >= 0; p -= 1) {
    const imm = timeline[p]?.immediateMate;
    if (
      imm?.hasMate &&
      (preferredAttacker === null || imm.attacker === preferredAttacker)
    ) {
      lastMateIdx = p;
      chainAttacker = imm.attacker;
      break;
    }
  }

  if (lastMateIdx === null && preferredAttacker !== null) {
    for (let p = finalPly; p >= 0; p -= 1) {
      const imm = timeline[p]?.immediateMate;
      if (imm?.hasMate) {
        lastMateIdx = p;
        chainAttacker = imm.attacker;
        break;
      }
    }
  }

  // Fallback scan on the last 4 plies if mate HUD was OFF during live play
  if (lastMateIdx === null && resolution.type === 'WIN') {
    for (let p = finalPly; p >= Math.max(0, finalPly - 3); p -= 1) {
      const snap = timeline[p];
      if (!snap || snap.immediateMate !== null) continue;
      const found = verifyAttackerPlyMate(p, snap.turn, true);
      if (found?.hasMate) {
        lastMateIdx = p;
        chainAttacker = found.attacker;
        break;
      }
    }
  }

  if (lastMateIdx === null || chainAttacker === null) {
    return null;
  }

  let curPly = lastMateIdx;
  let mateStart = lastMateIdx;
  let mateFirstMove: ShogiMove | undefined =
    timeline[lastMateIdx]?.immediateMate?.firstMove;

  while (curPly - 2 >= 0) {
    const defPly = curPly - 1;
    const prevAttackerPly = curPly - 2;
    const defSnap = timeline[defPly];
    const prevSnap = timeline[prevAttackerPly];
    if (
      !defSnap ||
      !prevSnap ||
      prevSnap.turn !== chainAttacker ||
      defSnap.turn === chainAttacker ||
      !defSnap.inCheck
    ) {
      break;
    }

    const imm = verifyAttackerPlyMate(prevAttackerPly, chainAttacker, true);
    const proven =
      Boolean(imm?.hasMate && imm.attacker === chainAttacker) ||
      areAllDefenderEvasionsMated(defPly, chainAttacker, curPly, 5);
    if (!proven) {
      break;
    }

    mateStart = prevAttackerPly;
    mateFirstMove =
      imm?.firstMove ?? timeline[defPly]?.lastMove ?? mateFirstMove;
    curPly = prevAttackerPly;
  }

  const startImm = timeline[mateStart]?.immediateMate;
  const lastStoredPlies =
    timeline[lastMateIdx]?.immediateMate?.mateInPlies ?? 1;
  const mateInPlies =
    startImm?.hasMate &&
    startImm.attacker === chainAttacker &&
    startImm.mateInPlies
      ? startImm.mateInPlies
      : lastMateIdx - mateStart + lastStoredPlies;

  return {
    ply: mateStart,
    attacker: chainAttacker,
    mateInPlies,
    firstMove: mateFirstMove,
  };
}

function createInitialClocks(
  timeMode: TimeControlMode,
): Record<Side, {mainSec: number; byoyomiSec: number; inByoyomi: boolean}> {
  const mainSec =
    timeMode === 'blitz10'
      ? getConfig('blitzTimeLimitSec')
      : timeMode === 'byoyomi5_30'
        ? getConfig('byoyomiMainTimeSec')
        : 0;
  const byoyomiSec = getConfig('byoyomiPeriodSec');
  return {
    SENTE: {mainSec, byoyomiSec, inByoyomi: false},
    GOTE: {mainSec, byoyomiSec, inByoyomi: false},
  };
}

function defenseSafetyRank(safety: DefenseSafetyKind | null | undefined): number {
  if (safety === 'tsumero_nogare') return 3;
  if (safety === 'safe') return 2;
  if (safety === 'danger') return 1;
  return 0;
}

type AssistTabKind = 'attack' | 'defense';

function resolveEffectiveAssistTab(
  side: Side,
  mode: AssistMode,
  attack: AttackAssistResult | null,
  defense: DefenseAssistResult | null,
  manualTab: AssistTabKind | null,
): {
  hasAttack: boolean;
  hasDefense: boolean;
  autoTab: AssistTabKind | null;
  activeTab: AssistTabKind | null;
} {
  if (mode === 'off') {
    return {
      hasAttack: false,
      hasDefense: false,
      autoTab: null,
      activeTab: null,
    };
  }
  const hasDefense = Boolean(defense?.active && defense.defenderSide === side);
  const hasAttack = Boolean(
    mode === 'both' &&
      attack?.active &&
      attack.attackerSide === side &&
      attack.candidates.length > 0,
  );

  // Shogi's Iron Rule (Auto-Priority):
  // 1. Immediate forced mate (1~5手詰) -> 攻め
  // 2. Own King in check / tsumero / hisshi -> 受け
  // 3. Opponent King has hisshi / tsumero / nitesuki -> 攻め
  // 4. Standby -> null
  let autoTab: AssistTabKind | null = null;
  if (hasAttack && attack?.level === 'mate') {
    autoTab = 'attack';
  } else if (hasDefense) {
    autoTab = 'defense';
  } else if (hasAttack) {
    autoTab = 'attack';
  }

  const activeTab: AssistTabKind | null =
    hasAttack && hasDefense && manualTab !== null ? manualTab : autoTab;

  return {hasAttack, hasDefense, autoTab, activeTab};
}

function getAttackLevelBadgeClass(level: AttackAssistLevel): string {
  switch (level) {
    case 'mate':
      return 'bg-[#B45309] text-[#FEF9C3] border-[#FEF08A]';
    case 'hisshi':
      return 'bg-[#047857] text-[#FEF3C7] border-[#FDE68A]';
    case 'tsumero':
      return 'bg-[#0F766E] text-[#F0FDFA] border-[#99F6E4]';
    case 'nitesuki':
    default:
      return 'bg-[#115E59] text-[#CCFBF1] border-[#5EEAD4]';
  }
}

function getDefenseCategoryBadgeClass(category: DefenseCategory): string {
  switch (category) {
    case 'tsumero_nogare':
      return 'bg-[#B45309] text-[#FEF9C3] border-[#FEF08A]';
    case 'soko_fu':
      return 'bg-[#1E4B56] text-[#F0FDFA] border-[#99F6E4]';
    case 'aigoma':
      return 'bg-[#0369A1] text-[#F0F9FF] border-[#BAE6FD]';
    case 'escape_king':
      return 'bg-[#059669] text-[#ECFDF5] border-[#A7F3D0]';
    case 'capture_attacker':
      return 'bg-[#0F766E] text-[#F0FDFA] border-[#99F6E4]';
    case 'guard_drop':
      return 'bg-[#15803D] text-[#ECFDF5] border-[#BBF7D0]';
    case 'guard_move':
    default:
      return 'bg-[#166534] text-[#ECFDF5] border-[#BBF7D0]';
  }
}

const THINKING_MODE_PANEL_CAPTION: Record<AIThinkingMode, string> = {
  king_commander: '損を避けて堅実に連携するシンプル派（理由も簡潔）',
  piece_autonomy: '格言・リスク・見送り理由まで語る学び＆カスタム派（既定）',
  holistic: '駒得と玉安全を均等に読む正統派の安定型（比較基準）',
};

const DEFENSE_PANEL_BTN_LABEL: Record<ConcreteAIDefenseTactic, string> = {
  mino: '美濃囲い',
  yagura: '矢倉',
  anaguma: '穴熊',
  gangi: '雁木',
};

export default function App() {
  const rootContainerRef = useRef<HTMLDivElement>(null);
  const workspaceRowRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();
  const touchRef = useRef<TouchModeState>({usingTouch: isCoarsePointer()});
  useTouchMode(touchRef);
  useIsMobile();

  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');
  const {assets, isReady: assetsReady} = useAssets(ASSETS_MANIFEST);
  const isPageVisible = usePageVisibility();

  // --- RESPONSIVE ORIENTATION CANVAS DIMENSIONS ---
  // スマホ画面モード切替判定：
  // - 縦長画面（height > width * 1.05）
  // - または PC でも極端に狭い幅（width < 700 かつ 低身長の横長スマホ画面 height <= 450 ではない）
  const computeIsPortraitLike = () => {
    if (typeof window === 'undefined') return false;
    const w = window.innerWidth;
    const h = window.innerHeight;
    return h > w * 1.05 || (w < 700 && h > 450);
  };
  const [isPortraitViewport, setIsPortraitViewport] = useState<boolean>(
    computeIsPortraitLike,
  );

  const [stageSize, setStageSize] = useState<{width: number; height: number}>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const onResize = () => {
      setIsPortraitViewport(computeIsPortraitLike());
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  useEffect(() => {
    const el = canvasStageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w > 0 && h > 0) {
        setStageSize((prev) =>
          prev.width === w && prev.height === h ? prev : {width: w, height: h},
        );
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [assetsReady, isPortraitViewport]);

  // Landscape and Portrait both use the strictly 1:1 board-only canvas (768x768)
  // so portrait keeps the board at maximum square size without shrinking when assist updates.
  const canvasWidth = 768;
  const canvasHeight = 768;

  // Strictly aspect-locked display dimensions computed from actual stage space (NEVER squashed!)
  const fittedCanvasSize = useMemo<{w: number; h: number} | null>(() => {
    if (stageSize.width <= 0 || stageSize.height <= 0) return null;
    const availW = Math.max(1, stageSize.width - 12);
    const availH = Math.max(1, stageSize.height - 8);
    const aspect = canvasWidth / canvasHeight;
    const stageAspect = availW / availH;
    if (stageAspect > aspect) {
      const h = Math.max(1, availH);
      const w = Math.max(1, Math.floor(h * aspect));
      return {w, h};
    }
    const w = Math.max(1, availW);
    const h = Math.max(1, Math.floor(w / aspect));
    return {w, h};
  }, [canvasWidth, canvasHeight, stageSize.width, stageSize.height]);

  // Selectable Landscape Layout Mode ('footer' = Mode B default, 'top-bottom' = Mode A, 'max-board' = Mode D)
  const [boardLayoutMode, setBoardLayoutMode] = useState<BoardLayoutMode>(
    loadBoardLayoutMode,
  );
  const handleChangeBoardLayoutMode = useCallback((mode: BoardLayoutMode) => {
    setBoardLayoutMode(mode);
    saveBoardLayoutMode(mode);
    gameAudio.playCrispClick();
  }, []);

  // PC中間幅判定（左右の外カラムは残したまま、中央の持ち駒・戦況だけを盤面の上下へ逃がして盤面を大きく保つ）
  // - FullHD / 広い横画面 (stageSize.width >= 740) は 1px も不変（従来どおり左右に木駒台＆戦況）
  // - 低身長のスマホ横画面 (stageSize.height < 480) も左右駒台を維持
  const isCompactFlankStacked =
    !isPortraitViewport &&
    stageSize.width > 0 &&
    stageSize.width < 740 &&
    stageSize.height >= 480;

  // Landscape Board + Spacious Wooden Flanking Komadai geometry:
  // Scales both Left (topSide) & Right (bottomSide) Komadai smoothly to roomy 2-column wooden trays
  // (~112px–144px on standard/wide desktop, ~98px–114px on compact desktop, ~80px–96px on mobile landscape)
  // while strictly protecting the aspect-locked 1:1 Kaya 9x9 Shogi board size across Layouts B, A, and D.
  const landscapeBoardLayout = useMemo<{
    boardPx: number;
    flankW: number;
    flankGap: number;
  } | null>(() => {
    if (isPortraitViewport || stageSize.width <= 0 || stageSize.height <= 0) {
      return null;
    }
    if (isCompactFlankStacked) {
      // 上下に横1列の持ち駒・戦況バー（各40px + 間隔）を配置し、盤面は残り幅・高さの最大正方形へ拡大
      const availW = Math.max(180, stageSize.width - 12);
      const availH = Math.max(180, stageSize.height - 96);
      const boardPx = Math.max(180, Math.floor(Math.min(availW, availH)));
      return {boardPx, flankW: 0, flankGap: 0};
    }
    const isMaxBoard = boardLayoutMode === 'max-board';
    const horizPad = stageSize.width >= 600 ? 12 : 8;
    const vertPad =
      boardLayoutMode === 'footer' || boardLayoutMode === 'header' ? 12 : 8;
    const flankGap = stageSize.width >= 760 ? 10 : stageSize.width >= 540 ? 8 : 6;
    const totalW = Math.max(240, stageSize.width - horizPad);
    const availH = Math.max(160, stageSize.height - vertPad);

    // Target spacious 2-column Komadai + 攻／守戦況 flank width (~18% of stage width, up to 168px on wide screens)
    const minComfortFlank =
      totalW >= 680 ? 128 : totalW >= 540 ? 112 : isMaxBoard ? 90 : 84;
    const maxComfortFlank = totalW >= 780 ? 168 : 156;
    const baseTargetFlank = Math.round(
      Math.max(
        minComfortFlank,
        Math.min(maxComfortFlank, totalW * (isMaxBoard ? 0.185 : 0.18)),
      ),
    );
    // When vertically height-limited (e.g. ultrawide or 800x360), allow extra horizontal room to widen Komadai + 攻／守
    const spareFlankFromHeight = Math.floor(
      (totalW - availH - flankGap * 2) / 2,
    );
    // Protect the 9x9 board: never let both flank columns + gaps exceed ~44% of stage width when width-limited
    const capToProtectBoard = Math.floor((totalW * 0.44 - flankGap * 2) / 2);

    const rawFlankW =
      spareFlankFromHeight > baseTargetFlank
        ? Math.min(maxComfortFlank, spareFlankFromHeight)
        : Math.min(
            baseTargetFlank,
            Math.max(isMaxBoard ? 88 : 80, capToProtectBoard),
          );

    const minBoardPx = Math.min(160, Math.max(110, Math.floor(totalW * 0.52)));
    const maxSafeFlankW = Math.max(
      52,
      Math.floor((totalW - minBoardPx - flankGap * 2) / 2),
    );
    const flankW = Math.max(
      52,
      Math.min(maxSafeFlankW, Math.min(maxComfortFlank, rawFlankW)),
    );
    const availW = Math.max(110, totalW - (flankW + flankGap) * 2);
    const boardPx = Math.max(110, Math.floor(Math.min(availW, availH)));
    return {boardPx, flankW, flankGap};
  }, [
    boardLayoutMode,
    isCompactFlankStacked,
    isPortraitViewport,
    stageSize.width,
    stageSize.height,
  ]);

  const layout = useMemo<BoardLayout>(
    () => computeBoardLayout(canvasWidth, canvasHeight),
    [canvasWidth, canvasHeight],
  );
  const layoutRef = useRef<BoardLayout>(layout);
  layoutRef.current = layout;

  // Inject distinctive Japanese Google Fonts & strict horizontal viewport lock once on mount
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = 'ja';
    }
    const id = 'engawa-shogi-google-fonts';
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@500;700;900&family=Shippori+Mincho:wght@600;800&family=Zen+Maru+Gothic:wght@500;700&display=swap';
      document.head.appendChild(link);
    }
    const lockId = 'engawa-shogi-viewport-lock';
    if (!document.getElementById(lockId)) {
      const style = document.createElement('style');
      style.id = lockId;
      style.textContent =
        'html, body, #root { overflow: hidden !important; overflow-x: clip !important; max-width: 100vw !important; width: 100% !important; margin: 0; padding: 0; } @keyframes engawaWashiNoticeIn { 0% { opacity: 0; transform: translateY(-8px) scale(0.96); } 100% { opacity: 1; transform: translateY(0) scale(1); } }';
      document.head.appendChild(style);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
    gameAudio.setMuted(!loadStoredBool(STORAGE_KEY_SFX_ENABLED, true));
  }, []);

  const autoStartHandlerRef = useRef<() => void>(() => {});

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady,
      onAutoStart: () => {
        autoStartHandlerRef.current();
      },
    });

  const startLevel = Math.min(Math.max(1, initialLevel), TOTAL_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
    moves: 0,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // --- UI & MATCH SETTINGS STATE ---
  const [matchMode, setMatchMode] = useState<MatchMode>(() =>
    autoStartPending ? 'vs_ai' : DEFAULT_MATCH_MODE,
  );
  const matchModeRef = useRef<MatchMode>(matchMode);
  matchModeRef.current = matchMode;

  const [difficulty, setDifficulty] = useState<Difficulty>(() =>
    autoStartPending ? levelToDifficulty(startLevel) : DEFAULT_AI_DIFFICULTY,
  );
  const difficultyRef = useRef<Difficulty>(difficulty);
  difficultyRef.current = difficulty;

  const [senteAiDiff, setSenteAiDiff] = useState<Difficulty>(
    DEFAULT_AI_DIFFICULTY,
  );
  const senteAiDiffRef = useRef<Difficulty>(senteAiDiff);
  senteAiDiffRef.current = senteAiDiff;

  const [goteAiDiff, setGoteAiDiff] = useState<Difficulty>(
    DEFAULT_AI_DIFFICULTY,
  );
  const goteAiDiffRef = useRef<Difficulty>(goteAiDiff);
  goteAiDiffRef.current = goteAiDiff;

  const [aiSettings, setAiSettings] = useState<AISettingsState>(
    createInitialAISettings,
  );
  const aiSettingsRef = useRef<AISettingsState>(aiSettings);
  aiSettingsRef.current = aiSettings;

  const updateAISettings = useCallback((patch: Partial<AISettingsState>) => {
    const next: AISettingsState = {
      ...aiSettingsRef.current,
      ...patch,
    };
    aiSettingsRef.current = next;
    setAiSettings(next);
    saveAIEnginePrefs(next);
    gameAudio.playCrispClick();
  }, []);

  const handleRandomizeStyle = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote') => {
      const cur = aiSettingsRef.current;
      if (target === 'vs_ai') {
        updateAISettings({
          aiStyle: pickRandomConcrete(CONCRETE_AI_STYLES, cur.aiStyle),
          aiStyleIsAuto: true,
        });
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteStyle: pickRandomConcrete(
            CONCRETE_AI_STYLES,
            cur.spectatorSenteStyle,
          ),
          spectatorSenteStyleIsAuto: true,
        });
      } else {
        updateAISettings({
          spectatorGoteStyle: pickRandomConcrete(
            CONCRETE_AI_STYLES,
            cur.spectatorGoteStyle,
          ),
          spectatorGoteStyleIsAuto: true,
        });
      }
    },
    [updateAISettings],
  );

  const handleSelectConcreteStyle = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote', style: AIStyle) => {
      if (target === 'vs_ai') {
        updateAISettings({aiStyle: style, aiStyleIsAuto: false});
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteStyle: style,
          spectatorSenteStyleIsAuto: false,
        });
      } else {
        updateAISettings({
          spectatorGoteStyle: style,
          spectatorGoteStyleIsAuto: false,
        });
      }
    },
    [updateAISettings],
  );

  const handleRandomizeDefense = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote') => {
      const cur = aiSettingsRef.current;
      if (target === 'vs_ai') {
        updateAISettings({
          aiDefenseTactic: pickRandomConcrete(
            CONCRETE_DEFENSE_TACTICS,
            cur.aiDefenseTactic,
          ),
          aiDefenseIsAuto: true,
        });
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteDefense: pickRandomConcrete(
            CONCRETE_DEFENSE_TACTICS,
            cur.spectatorSenteDefense,
          ),
          spectatorSenteDefenseIsAuto: true,
        });
      } else {
        updateAISettings({
          spectatorGoteDefense: pickRandomConcrete(
            CONCRETE_DEFENSE_TACTICS,
            cur.spectatorGoteDefense,
          ),
          spectatorGoteDefenseIsAuto: true,
        });
      }
    },
    [updateAISettings],
  );

  const handleSelectConcreteDefense = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote', defense: ConcreteAIDefenseTactic) => {
      if (target === 'vs_ai') {
        updateAISettings({aiDefenseTactic: defense, aiDefenseIsAuto: false});
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteDefense: defense,
          spectatorSenteDefenseIsAuto: false,
        });
      } else {
        updateAISettings({
          spectatorGoteDefense: defense,
          spectatorGoteDefenseIsAuto: false,
        });
      }
    },
    [updateAISettings],
  );

  const handleRandomizeTacticalBias = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote') => {
      const cur = aiSettingsRef.current;
      if (target === 'vs_ai') {
        updateAISettings({
          tacticalBias: pickRandomConcrete(
            CONCRETE_TACTICAL_FOCUSES,
            cur.tacticalBias,
          ),
          tacticalBiasIsAuto: true,
        });
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteTacticalBias: pickRandomConcrete(
            CONCRETE_TACTICAL_FOCUSES,
            cur.spectatorSenteTacticalBias,
          ),
          spectatorSenteTacticalBiasIsAuto: true,
        });
      } else {
        updateAISettings({
          spectatorGoteTacticalBias: pickRandomConcrete(
            CONCRETE_TACTICAL_FOCUSES,
            cur.spectatorGoteTacticalBias,
          ),
          spectatorGoteTacticalBiasIsAuto: true,
        });
      }
    },
    [updateAISettings],
  );

  const handleSelectConcreteTacticalBias = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote', bias: AITacticalFocus) => {
      if (target === 'vs_ai') {
        updateAISettings({tacticalBias: bias, tacticalBiasIsAuto: false});
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteTacticalBias: bias,
          spectatorSenteTacticalBiasIsAuto: false,
        });
      } else {
        updateAISettings({
          spectatorGoteTacticalBias: bias,
          spectatorGoteTacticalBiasIsAuto: false,
        });
      }
    },
    [updateAISettings],
  );

  const handleRandomizeThinkingMode = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote') => {
      const cur = aiSettingsRef.current;
      if (target === 'vs_ai') {
        updateAISettings({
          thinkingMode: pickRandomConcrete(
            CONCRETE_THINKING_MODES,
            cur.thinkingMode,
          ),
          thinkingModeIsAuto: true,
        });
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteThinkingMode: pickRandomConcrete(
            CONCRETE_THINKING_MODES,
            cur.spectatorSenteThinkingMode,
          ),
          spectatorSenteThinkingModeIsAuto: true,
        });
      } else {
        updateAISettings({
          spectatorGoteThinkingMode: pickRandomConcrete(
            CONCRETE_THINKING_MODES,
            cur.spectatorGoteThinkingMode,
          ),
          spectatorGoteThinkingModeIsAuto: true,
        });
      }
    },
    [updateAISettings],
  );

  const handleSelectConcreteThinkingMode = useCallback(
    (target: 'vs_ai' | 'sente' | 'gote', mode: AIThinkingMode) => {
      if (target === 'vs_ai') {
        updateAISettings({thinkingMode: mode, thinkingModeIsAuto: false});
      } else if (target === 'sente') {
        updateAISettings({
          spectatorSenteThinkingMode: mode,
          spectatorSenteThinkingModeIsAuto: false,
        });
      } else {
        updateAISettings({
          spectatorGoteThinkingMode: mode,
          spectatorGoteThinkingModeIsAuto: false,
        });
      }
    },
    [updateAISettings],
  );

  const rerollAutoTacticsForRematch = useCallback(() => {
    const cur = aiSettingsRef.current;
    const patch: Partial<AISettingsState> = {};
    if (matchModeRef.current === 'ai_vs_ai') {
      if (cur.spectatorSenteStyleIsAuto) {
        patch.spectatorSenteStyle = pickRandomConcrete(
          CONCRETE_AI_STYLES,
          cur.spectatorSenteStyle,
        );
      }
      if (cur.spectatorSenteDefenseIsAuto) {
        patch.spectatorSenteDefense = pickRandomConcrete(
          CONCRETE_DEFENSE_TACTICS,
          cur.spectatorSenteDefense,
        );
      }
      if (cur.spectatorSenteTacticalBiasIsAuto) {
        patch.spectatorSenteTacticalBias = pickRandomConcrete(
          CONCRETE_TACTICAL_FOCUSES,
          cur.spectatorSenteTacticalBias,
        );
      }
      if (cur.spectatorSenteThinkingModeIsAuto) {
        patch.spectatorSenteThinkingMode = pickRandomConcrete(
          CONCRETE_THINKING_MODES,
          cur.spectatorSenteThinkingMode,
        );
      }
      if (cur.spectatorGoteStyleIsAuto) {
        patch.spectatorGoteStyle = pickRandomConcrete(
          CONCRETE_AI_STYLES,
          cur.spectatorGoteStyle,
        );
      }
      if (cur.spectatorGoteDefenseIsAuto) {
        patch.spectatorGoteDefense = pickRandomConcrete(
          CONCRETE_DEFENSE_TACTICS,
          cur.spectatorGoteDefense,
        );
      }
      if (cur.spectatorGoteTacticalBiasIsAuto) {
        patch.spectatorGoteTacticalBias = pickRandomConcrete(
          CONCRETE_TACTICAL_FOCUSES,
          cur.spectatorGoteTacticalBias,
        );
      }
      if (cur.spectatorGoteThinkingModeIsAuto) {
        patch.spectatorGoteThinkingMode = pickRandomConcrete(
          CONCRETE_THINKING_MODES,
          cur.spectatorGoteThinkingMode,
        );
      }
    } else {
      if (cur.aiStyleIsAuto) {
        patch.aiStyle = pickRandomConcrete(CONCRETE_AI_STYLES, cur.aiStyle);
      }
      if (cur.aiDefenseIsAuto) {
        patch.aiDefenseTactic = pickRandomConcrete(
          CONCRETE_DEFENSE_TACTICS,
          cur.aiDefenseTactic,
        );
      }
      if (cur.tacticalBiasIsAuto) {
        patch.tacticalBias = pickRandomConcrete(
          CONCRETE_TACTICAL_FOCUSES,
          cur.tacticalBias,
        );
      }
      if (cur.thinkingModeIsAuto) {
        patch.thinkingMode = pickRandomConcrete(
          CONCRETE_THINKING_MODES,
          cur.thinkingMode,
        );
      }
    }
    if (Object.keys(patch).length > 0) {
      const next: AISettingsState = {...cur, ...patch};
      aiSettingsRef.current = next;
      setAiSettings(next);
    }
  }, []);

  const [spectatorSpeed, setSpectatorSpeed] = useState<SpectatorSpeed>(
    DEFAULT_SPECTATOR_SPEED,
  );
  const spectatorSpeedRef = useRef<SpectatorSpeed>(spectatorSpeed);
  spectatorSpeedRef.current = spectatorSpeed;
  // 手動モードをOFFにしたとき直前の自動速度へ戻すための記憶
  const lastAutoSpectatorSpeedRef = useRef<Exclude<SpectatorSpeed, 'manual'>>(
    DEFAULT_SPECTATOR_SPEED === 'manual' ? 'fast' : DEFAULT_SPECTATOR_SPEED,
  );

  const [spectatorPaused, setSpectatorPaused] = useState(false);
  const spectatorPausedRef = useRef(spectatorPaused);
  spectatorPausedRef.current = spectatorPaused;

  const [pauseOnMate, setPauseOnMate] = useState<boolean>(loadPauseOnMate);
  const pauseOnMateRef = useRef<boolean>(pauseOnMate);
  pauseOnMateRef.current = pauseOnMate;

  const [spectatorPauseReason, setSpectatorPauseReason] =
    useState<SpectatorMatePauseReason | null>(null);
  const spectatorPauseReasonRef = useRef<SpectatorMatePauseReason | null>(null);
  spectatorPauseReasonRef.current = spectatorPauseReason;

  const [showSpectatorMatePreview, setShowSpectatorMatePreview] =
    useState(false);
  const showSpectatorMatePreviewRef = useRef(false);
  showSpectatorMatePreviewRef.current = showSpectatorMatePreview;

  // Suppresses re-pausing on the same attacker's unbroken mating chain after viewer resumes
  const suppressedAutoPauseAttackerRef = useRef<Side | null>(null);

  const [turnChoice, setTurnChoice] = useState<TurnChoice>('sente');
  const turnChoiceRef = useRef<TurnChoice>(turnChoice);
  turnChoiceRef.current = turnChoice;

  const [timeMode, setTimeMode] = useState<TimeControlMode>('unlimited');
  const timeModeRef = useRef<TimeControlMode>(timeMode);
  timeModeRef.current = timeMode;

  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isSettingsOpenRef = useRef(isSettingsOpen);
  isSettingsOpenRef.current = isSettingsOpen;
  const settingsPopoverRef = useRef<HTMLDivElement>(null);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);

  // 縦画面（スマホ）下部ドックのタブ（思考・理由 / アシスト / 棋譜）
  const [portraitDockTab, setPortraitDockTab] = useState<
    'reason' | 'assist' | 'kifu'
  >('reason');
  const prevHasPortraitAssistRef = useRef(false);

  // 共有モーダル（QRコード・URLコピー・OS共有・新しいタブ＋但し書き）
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const handleShareApp = useCallback(() => {
    gameAudio.playCrispClick();
    setIsShareModalOpen(true);
  }, []);

  const [maximConfig, setMaximConfig] =
    useState<PieceMaximConfig>(loadPieceMaximConfig);
  const maximConfigRef = useRef<PieceMaximConfig>(maximConfig);
  maximConfigRef.current = maximConfig;

  const handleChangeMaximConfig = useCallback((next: PieceMaximConfig) => {
    maximConfigRef.current = next;
    setMaximConfig(next);
    savePieceMaximConfig(next);
  }, []);

  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [guideInitialTab, setGuideInitialTab] = useState<GuideTab>('visual');
  const [guideInitialMaximGroup, setGuideInitialMaximGroup] = useState<
    MaximPieceGroup | 'ALL'
  >('ALL');
  const [isKifuOpen, setIsKifuOpen] = useState(false);
  const [isKifuDrawerOpen, setIsKifuDrawerOpen] = useState(false);
  const isKifuDrawerOpenRef = useRef(isKifuDrawerOpen);
  isKifuDrawerOpenRef.current = isKifuDrawerOpen;
  const kifuDrawerRef = useRef<HTMLDivElement>(null);
  const [focusedKifuPly, setFocusedKifuPly] = useState<number | null>(null);
  const [focusKifuNonce, setFocusKifuNonce] = useState(0);

  const resetHorizontalScrollLock = useCallback(() => {
    const apply = () => {
      if (rootContainerRef.current) rootContainerRef.current.scrollLeft = 0;
      if (workspaceRowRef.current) workspaceRowRef.current.scrollLeft = 0;
      if (canvasStageRef.current) canvasStageRef.current.scrollLeft = 0;
      if (typeof document !== 'undefined') {
        document.documentElement.scrollLeft = 0;
        if (document.body) document.body.scrollLeft = 0;
      }
      if (typeof window !== 'undefined' && (window.scrollX !== 0 || window.scrollY !== 0)) {
        window.scrollTo(0, 0);
      }
    };
    apply();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(apply);
    }
  }, []);

  const handleFocusKifuPly = useCallback((ply: number) => {
    setFocusedKifuPly(ply);
    setFocusKifuNonce((n) => n + 1);
    resetHorizontalScrollLock();
    gameAudio.playCrispClick();
  }, [resetHorizontalScrollLock]);

  useEffect(() => {
    if (!isKifuDrawerOpen && !isKifuOpen) {
      setFocusedKifuPly(null);
    }
  }, [isKifuDrawerOpen, isKifuOpen]);

  // Visual board flip (works cleanly in BOTH Player vs AI & AI vs AI without altering human control side!)
  const [isBoardFlipped, setIsBoardFlipped] = useState(false);
  const isBoardFlippedRef = useRef(false);
  isBoardFlippedRef.current = isBoardFlipped;

  const openGuideModal = useCallback(
    (tab: GuideTab = 'visual', maximGroup: MaximPieceGroup | 'ALL' = 'ALL') => {
      setGuideInitialTab(tab);
      setGuideInitialMaximGroup(maximGroup);
      setIsHowToPlayOpen(true);
      gameAudio.playCrispClick();
    },
    [],
  );
  // Always start with BGM OFF on launch (never auto-enable from localStorage)
  const [isMusicMuted, setIsMusicMuted] = useState<boolean>(
    () => !getConfig('defaultBgmEnabled'),
  );
  const isMusicMutedRef = useRef(isMusicMuted);
  isMusicMutedRef.current = isMusicMuted;

  const [isSfxMuted, setIsSfxMuted] = useState<boolean>(
    () => !loadStoredBool(STORAGE_KEY_SFX_ENABLED, true),
  );

  const handleToggleBgm = useCallback(() => {
    const nextMuted = !isMusicMutedRef.current;
    isMusicMutedRef.current = nextMuted;
    // Flush synchronously inside the user click/tap gesture so BackgroundMusic's
    // AudioContext.resume() / audio.play() runs within user activation and muting
    // suspends/pauses playback immediately with zero delay.
    flushSync(() => {
      setIsMusicMuted(nextMuted);
    });
    gameAudio.playCrispClick();
  }, []);

  const handleToggleSfx = useCallback(() => {
    const nextMuted = gameAudio.toggleMute();
    setIsSfxMuted(nextMuted);
    saveStoredBool(STORAGE_KEY_SFX_ENABLED, !nextMuted);
    if (!nextMuted) {
      gameAudio.playCrispClick();
    }
  }, []);

  // Single-player outcome assist: OFF by default per html_mobile_compatibility
  const [assistOn, setAssistOn] = useState(false);
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  // Automatic forced mate detection (詰み判定): ON by default, toggleable anytime
  const [mateCheckEnabled, setMateCheckEnabled] = useState(true);
  const mateCheckEnabledRef = useRef(mateCheckEnabled);
  mateCheckEnabledRef.current = mateCheckEnabled;

  // 3-Way Attack & Defense Assist Mode (攻防アシスト: 攻防両方 / 受けのみ / OFF)
  const [assistMode, setAssistMode] = useState<AssistMode>(loadAssistMode);
  const assistModeRef = useRef<AssistMode>(assistMode);
  assistModeRef.current = assistMode;

  const [defenseAssist, setDefenseAssist] =
    useState<DefenseAssistResult | null>(null);
  const defenseAssistRef = useRef<DefenseAssistResult | null>(null);
  defenseAssistRef.current = defenseAssist;

  const [attackAssistBySide, setAttackAssistBySide] = useState<
    Record<Side, AttackAssistResult | null>
  >({SENTE: null, GOTE: null});
  const attackAssistBySideRef = useRef<
    Record<Side, AttackAssistResult | null>
  >({SENTE: null, GOTE: null});
  attackAssistBySideRef.current = attackAssistBySide;

  // Independent per-Side [ 攻め ] / [ 受け ] tab overrides keyed by Side ('SENTE' | 'GOTE')
  // so toggling 盤面反転 preserves each side's tab cleanly, and both reset on ply change!
  const [manualAssistTabs, setManualAssistTabs] = useState<
    Record<Side, AssistTabKind | null>
  >({SENTE: null, GOTE: null});
  const manualAssistTabsRef = useRef<Record<Side, AssistTabKind | null>>({
    SENTE: null,
    GOTE: null,
  });
  manualAssistTabsRef.current = manualAssistTabs;

  // Low-frequency mirrors for Landscape DOM Komadai & Clock display (never updated at 60fps)
  const [handUiMirror, setHandUiMirror] = useState<{
    selectedHand: HandPieceType | null;
    selectedHandSide: Side | null;
    hintDropPiece: HandPieceType | null;
    hintDropSide: Side | null;
    hintKind: HintKind | null;
  }>({
    selectedHand: null,
    selectedHandSide: null,
    hintDropPiece: null,
    hintDropSide: null,
    hintKind: null,
  });

  const [clockMirror, setClockMirror] = useState<
    Record<Side, ClockDisplayValue>
  >(() => createInitialClocks('unlimited'));
  const lastClockKeyRef = useRef('');

  const [selectedDefenseSummary, setSelectedDefenseSummary] = useState<{
    side: Side;
    safe: number;
    counter: number;
    danger: number;
    topCategoryLabel: string | null;
    topDangerReason: string | null;
  } | null>(null);

  const [stats, setStats] = useState<LocalStats>(loadLocalStats);
  const [pendingPromotion, setPendingPromotion] = useState<{
    pieceType: BasePieceType;
    promoteMove: ShogiMove;
    unpromoteMove: ShogiMove;
    promoteSafety?: DefenseSafetyKind | null;
    unpromoteSafety?: DefenseSafetyKind | null;
  } | null>(null);
  const [endSummary, setEndSummary] = useState<EndSummary | null>(null);
  const endSummaryRef = useRef<EndSummary | null>(null);
  endSummaryRef.current = endSummary;

  const [lastAdoptedProposal, setLastAdoptedProposal] = useState<
    Record<Side, AdoptedProposalInfo | null>
  >({SENTE: null, GOTE: null});
  const lastAdoptedProposalRef = useRef<
    Record<Side, AdoptedProposalInfo | null>
  >(lastAdoptedProposal);
  lastAdoptedProposalRef.current = lastAdoptedProposal;

  const [resignReason, setResignReason] = useState<ResignReasonState | null>(
    null,
  );
  const resignReasonRef = useRef<ResignReasonState | null>(null);
  resignReasonRef.current = resignReason;

  // Interactive resignation-review & continuation state (per-game ONLY — NEVER overwrites localStorage!)
  const [activeResignChipId, setActiveResignChipId] = useState<string | null>(
    null,
  );
  const activeResignChipIdRef = useRef<string | null>(null);
  activeResignChipIdRef.current = activeResignChipId;

  const [resignSuppressedThisGame, setResignSuppressedThisGame] =
    useState(false);
  const resignSuppressedThisGameRef = useRef(false);
  resignSuppressedThisGameRef.current = resignSuppressedThisGame;

  // Immutable resignation snapshot saved before `投了せず続行` / `敗勢側を持って粘る`
  // Cleared ONLY on brand-new game start (`startRun`) or returning to title (`handleQuitToMenu`).
  const [savedResignSnapshot, setSavedResignSnapshot] =
    useState<SavedResignSnapshot | null>(null);
  const savedResignSnapshotRef = useRef<SavedResignSnapshot | null>(null);
  savedResignSnapshotRef.current = savedResignSnapshot;

  const isSpectatorContinuedRef = useRef(false);
  const continuedOpponentAiRef = useRef<{
    difficulty: Difficulty;
    style: AIStyle;
    defenseTactic: ConcreteAIDefenseTactic;
    tacticalBias: AITacticalFocus;
    thinkingMode: AIThinkingMode;
  } | null>(null);

  const [isResultModalOpen, setIsResultModalOpen] = useState(false);
  const isResultModalOpenRef = useRef(isResultModalOpen);
  isResultModalOpenRef.current = isResultModalOpen;

  const [aftermathBarVisible, setAftermathBarVisible] = useState(false);
  const aftermathTimerRef = useRef<number | null>(null);
  const stingerTimerRef = useRef<number | null>(null);

  // Dedicated normal-flow board-top tactical & hint notice strip (strictly OUTSIDE canvas, 0px overlap with pieces)
  const [boardNotice, setBoardNotice] = useState<BoardNoticeState | null>(null);
  const boardNoticeTimerRef = useRef<number | null>(null);

  // Dedicated non-blocking Washi tactical transition notification (4 meaningful threat transitions only; zero layout shift)
  const [tacticalBanner, setTacticalBanner] =
    useState<TacticalTransitionBannerState | null>(null);
  const tacticalBannerTimerRef = useRef<number | null>(null);
  const tacticalBannerSeqRef = useRef(0);

  // Post-game mating-sequence jump & step-through review state
  const [mateStartInfo, setMateStartInfo] = useState<MateStartInfo | null>(
    null,
  );
  const mateStartInfoRef = useRef<MateStartInfo | null>(null);
  mateStartInfoRef.current = mateStartInfo;
  const mateStartPly = mateStartInfo?.ply ?? null;
  const mateStartPlies = mateStartInfo?.mateInPlies ?? null;

  const [reviewPlyIndex, setReviewPlyIndex] = useState<number | null>(null);
  const reviewPlyIndexRef = useRef<number | null>(null);
  reviewPlyIndexRef.current = reviewPlyIndex;

  // Two-phase kifu jump preview state (Phase 1: targetPly - 1 origin highlight -> Phase 2: move animation into targetPly)
  const [previewDisplayPly, setPreviewDisplayPly] = useState<number | null>(null);
  const previewDisplayPlyRef = useRef<number | null>(null);
  previewDisplayPlyRef.current = previewDisplayPly;

  const [previewTargetPly, setPreviewTargetPly] = useState<number | null>(null);
  const previewTargetPlyRef = useRef<number | null>(null);
  previewTargetPlyRef.current = previewTargetPly;

  const [previewDropUi, setPreviewDropUi] = useState<{
    side: Side;
    pieceType: HandPieceType;
  } | null>(null);

  const previewOriginRef = useRef<KifuPreviewOrigin | null>(null);
  const landingGlintRef = useRef<LandingGlint | null>(null);
  const kifuJumpTokenRef = useRef(0);
  const kifuPreviewTimerRef = useRef<number | null>(null);
  const kifuLandingTimerRef = useRef<number | null>(null);

  const [kifuMeta, setKifuMeta] = useState<KifuMetadata>({
    tagsByPly: {},
    hisshiPlies: [],
    hisshiCyclePlies: [],
    decisiveHisshiPly: null,
    decisiveHisshiDelayingChecks: 0,
    effectiveTsumeroPlies: [],
    tsumeroCyclePlies: [],
    decisiveTsumeroPly: null,
    matePlies: [],
    transitionsByPly: {},
  });
  const kifuMetaRef = useRef<KifuMetadata>(kifuMeta);
  kifuMetaRef.current = kifuMeta;

  const clearBoardNotice = useCallback(() => {
    if (boardNoticeTimerRef.current !== null) {
      window.clearTimeout(boardNoticeTimerRef.current);
      boardNoticeTimerRef.current = null;
    }
    setBoardNotice(null);
  }, []);

  const showBoardNotice = useCallback(
    (
      title: string,
      tone: BoardNoticeState['tone'],
      detail?: string,
      durationSec: number | null = 2.6,
    ) => {
      if (boardNoticeTimerRef.current !== null) {
        window.clearTimeout(boardNoticeTimerRef.current);
        boardNoticeTimerRef.current = null;
      }
      setBoardNotice({title, detail, tone});
      // When `durationSec === null` (Kifu review playback), keep notice persistently visible!
      if (durationSec !== null) {
        boardNoticeTimerRef.current = window.setTimeout(() => {
          boardNoticeTimerRef.current = null;
          setBoardNotice(null);
        }, Math.max(800, Math.round(durationSec * 1000)));
      }
    },
    [],
  );

  const clearTacticalBanner = useCallback(() => {
    if (tacticalBannerTimerRef.current !== null) {
      window.clearTimeout(tacticalBannerTimerRef.current);
      tacticalBannerTimerRef.current = null;
    }
    setTacticalBanner(null);
  }, []);

  const showTacticalBanner = useCallback(
    (
      event: Omit<TacticalTransitionBannerState, 'id'>,
      durationMs: number | null,
    ) => {
      if (tacticalBannerTimerRef.current !== null) {
        window.clearTimeout(tacticalBannerTimerRef.current);
        tacticalBannerTimerRef.current = null;
      }
      tacticalBannerSeqRef.current += 1;
      setTacticalBanner({
        ...event,
        persistent: durationMs === null,
        id: tacticalBannerSeqRef.current,
      });
      // When `durationMs === null` (Kifu review playback), do NOT auto-dismiss so the player can study calmly!
      if (durationMs !== null) {
        tacticalBannerTimerRef.current = window.setTimeout(() => {
          tacticalBannerTimerRef.current = null;
          setTacticalBanner(null);
        }, Math.max(900, Math.round(durationMs)));
      }
    },
    [],
  );

  const clearAftermathTimers = useCallback(() => {
    if (aftermathTimerRef.current !== null) {
      window.clearTimeout(aftermathTimerRef.current);
      aftermathTimerRef.current = null;
    }
    if (stingerTimerRef.current !== null) {
      window.clearTimeout(stingerTimerRef.current);
      stingerTimerRef.current = null;
    }
  }, []);

  const cancelKifuJumpSequence = useCallback((clearMoveAnim = false) => {
    kifuJumpTokenRef.current += 1;
    if (kifuPreviewTimerRef.current !== null) {
      window.clearTimeout(kifuPreviewTimerRef.current);
      kifuPreviewTimerRef.current = null;
    }
    if (kifuLandingTimerRef.current !== null) {
      window.clearTimeout(kifuLandingTimerRef.current);
      kifuLandingTimerRef.current = null;
    }
    previewOriginRef.current = null;
    landingGlintRef.current = null;
    if (previewDisplayPlyRef.current !== null) {
      previewDisplayPlyRef.current = null;
      setPreviewDisplayPly(null);
    }
    if (previewTargetPlyRef.current !== null) {
      previewTargetPlyRef.current = null;
      setPreviewTargetPly(null);
    }
    setPreviewDropUi((prev) => (prev === null ? prev : null));
    if (clearMoveAnim) {
      moveAnimRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAftermathTimers();
      cancelKifuJumpSequence(true);
      clearBoardNotice();
      clearTacticalBanner();
    };
  }, [
    cancelKifuJumpSequence,
    clearAftermathTimers,
    clearBoardNotice,
    clearTacticalBanner,
  ]);

  // Sync HUD mirror state (updated only on turn/move changes, never 60fps)
  const [hudMirror, setHudMirror] = useState<{
    turn: Side;
    playerSide: Side;
    moveCount: number;
    inCheck: boolean;
    canUndo: boolean;
    nyugyokuEligible: boolean;
    nyugyokuInfo: {kingInZone: boolean; points: number; requiredPoints: number; piecesInZone: number};
    aiThinking: boolean;
    lastNotation: string;
    mateAnalysis: MateTsumeroAnalysis | null;
    missedMatePlies: MatePlyDepth | null;
  }>({
    turn: 'SENTE',
    playerSide: 'SENTE',
    moveCount: 0,
    inCheck: false,
    canUndo: false,
    nyugyokuEligible: false,
    nyugyokuInfo: {kingInZone: false, points: 0, requiredPoints: 28, piecesInZone: 0},
    aiThinking: false,
    lastNotation: '',
    mateAnalysis: null,
    missedMatePlies: null,
  });

  // --- HIGH-FREQUENCY SIMULATION REFS (60 FPS, zero React re-renders) ---
  const shogiRef = useRef<ShogiState>(createInitialState());
  const undoStackRef = useRef<ShogiState[]>([]);
  const positionTimelineRef = useRef<TimelineSnapshot[]>([
    createTimelineSnapshot(shogiRef.current, null, null, 'SENTE'),
  ]);
  const playerSideRef = useRef<Side>('SENTE');
  const getViewBottomSide = () =>
    isBoardFlippedRef.current
      ? oppositeSide(playerSideRef.current)
      : playerSideRef.current;
  const selectedSquareRef = useRef<{row: number; col: number} | null>(null);
  const selectedHandRef = useRef<HandPieceType | null>(null);
  const selectedHandSideRef = useRef<Side | null>(null);
  const legalMovesCacheRef = useRef<ShogiMove[]>([]);
  const reviewLegalMovesRef = useRef<ShogiMove[]>([]);
  const reviewDefenseAssistCacheRef = useRef<
    Map<number, {result: DefenseAssistResult | null; legalMoves: ShogiMove[]}>
  >(new Map());
  const legalTargetsRef = useRef<LegalTargetRenderInfo[]>([]);
  const hintMoveRef = useRef<ShogiMove | null>(null);
  const hintKindRef = useRef<HintKind | null>(null);
  const hintMatePliesRef = useRef<MatePlyDepth | null>(null);
  const hintOwnerSideRef = useRef<Side | null>(null);
  const hintFollowUpMoveRef = useRef<ShogiMove | null>(null);
  const hintIsUndefendedThreatRef = useRef<boolean>(false);
  const mateAnalysisRef = useRef<MateTsumeroAnalysis | null>(null);
  const lastDetectedMateRef = useRef<{
    posKey: string;
    analysis: MateAnalysis;
  } | null>(null);
  const missedMatePliesRef = useRef<MatePlyDepth | null>(null);
  const cursorRef = useRef<{row: number; col: number} | null>(null);
  const hoverSquareRef = useRef<{row: number; col: number} | null>(null);
  const hoverHandRef = useRef<HandPieceType | null>(null);
  const hoverHandSideRef = useRef<Side | null>(null);
  const clocksRef = useRef(createInitialClocks('unlimited'));
  const aiThinkingRef = useRef(false);
  const aiTimerRef = useRef<number>(0);
  const aiSearchingRef = useRef(false);
  const aiSearchIdRef = useRef(0);
  const moveAnimRef = useRef<MoveAnimation | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const calloutRef = useRef<CalloutBanner | null>(null);
  const furigomaRef = useRef<FurigomaAnim | null>(null);
  const shakeRef = useRef({time: 0, mag: 0});
  const elapsedTimeRef = useRef(0);

  const isGameMenuOpenRef = useRef(isGameMenuOpen);
  isGameMenuOpenRef.current = isGameMenuOpen;
  const isHowToPlayOpenRef = useRef(isHowToPlayOpen);
  isHowToPlayOpenRef.current = isHowToPlayOpen;
  const isKifuOpenRef = useRef(isKifuOpen);
  isKifuOpenRef.current = isKifuOpen;
  const pendingPromotionRef = useRef(pendingPromotion);
  pendingPromotionRef.current = pendingPromotion;

  const isOverlayBlockingRef = () =>
    isGameMenuOpenRef.current ||
    isHowToPlayOpenRef.current ||
    isKifuOpenRef.current ||
    pendingPromotionRef.current !== null;

  const cancelPendingAISearch = useCallback(() => {
    aiSearchIdRef.current += 1;
    aiSearchingRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingAISearch();
    };
  }, [cancelPendingAISearch]);

  // If Pause menu opens mid-thought, cancel in-flight async search cleanly and re-arm AI timer on resume
  useEffect(() => {
    if (isGameMenuOpen && aiSearchingRef.current) {
      cancelPendingAISearch();
      if (
        gameStateRef.current.status === 'PLAYING' &&
        shogiRef.current.resolution.type === 'ONGOING'
      ) {
        aiThinkingRef.current = true;
        aiTimerRef.current = Math.max(aiTimerRef.current, 0.25);
      }
    }
  }, [cancelPendingAISearch, isGameMenuOpen]);

  // Keep Playground save/resume refs in sync
  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      gameState.status !== 'START' || isHowToPlayOpen || isKifuOpen;
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isHowToPlayOpen, isKifuOpen]);

  // Keep useInput wired for keyboard/gamepad standard support
  useInput(canvasRef, true, {width: canvasWidth, height: canvasHeight});

  // --- HELPER: VFX & HUD SYNC ---
  const showCallout = useCallback(
    (
      text: string,
      tone: BoardNoticeState['tone'],
      subtext?: string,
      duration = 1.15,
      isEndBanner = false,
      placement: 'center' | 'top' = 'center',
    ) => {
      // Route all non-ending 'top' tactical & hint notices into the dedicated normal-flow strip
      // OUTSIDE the board canvas so they NEVER float over the top row of pieces (1段目).
      if (placement === 'top' && !isEndBanner) {
        showBoardNotice(text, tone, subtext, duration);
        return;
      }
      calloutRef.current = {
        text,
        subtext,
        tone,
        elapsed: 0,
        duration,
        isEndBanner,
        placement,
      };
    },
    [showBoardNotice],
  );

  const spawnParticles = useCallback(
    (x: number, y: number, count: number, colors: string[]) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
        const speed = 45 + Math.random() * 145;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 25,
          size: 4 + Math.random() * 6,
          alpha: 1,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.4,
          color: colors[i % colors.length],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 9,
        });
      }
    },
    [],
  );

  const spawnVictoryGoldLeaf = useCallback(() => {
    const lay = layoutRef.current;
    const {boardRect} = lay;
    const goldColors = ['#FACC15', '#FDE68A', '#EAB308', '#FEF3C7', '#D97706'];
    for (let i = 0; i < 28; i++) {
      particlesRef.current.push({
        x: boardRect.x + 24 + Math.random() * Math.max(40, boardRect.w - 48),
        y: boardRect.y + 18 + Math.random() * (boardRect.h * 0.48),
        vx: (Math.random() - 0.5) * 26,
        vy: -18 + Math.random() * 32,
        size: 5 + Math.random() * 5.5,
        alpha: 0.95,
        life: 0,
        maxLife: 1.9 + Math.random() * 1.15,
        color: goldColors[i % goldColors.length],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 4.2,
        gravity: 28,
        sway: 16 + Math.random() * 20,
      });
    }
  }, []);

  const syncHandUiMirror = useCallback(() => {
    const revIdx = reviewPlyIndexRef.current;
    const revSnap =
      revIdx !== null ? (positionTimelineRef.current[revIdx] ?? null) : null;
    const activeTurn = revSnap ? revSnap.turn : shogiRef.current.turn;
    const hm = hintMoveRef.current;
    const hintSide = hintOwnerSideRef.current ?? activeTurn;
    setHandUiMirror({
      selectedHand: selectedHandRef.current,
      selectedHandSide: selectedHandRef.current
        ? (selectedHandSideRef.current ?? playerSideRef.current)
        : null,
      hintDropPiece:
        hm && hm.isDrop ? (hm.pieceType as HandPieceType) : null,
      hintDropSide: hm && hm.isDrop ? hintSide : null,
      hintKind: hintKindRef.current,
    });
  }, []);

  const clearSelection = useCallback(() => {
    selectedSquareRef.current = null;
    selectedHandRef.current = null;
    selectedHandSideRef.current = null;
    legalTargetsRef.current = [];
    setSelectedDefenseSummary(null);
    syncHandUiMirror();
  }, [syncHandUiMirror]);

  const clearHintPreview = useCallback(() => {
    hintMoveRef.current = null;
    hintKindRef.current = null;
    hintMatePliesRef.current = null;
    hintOwnerSideRef.current = null;
    hintFollowUpMoveRef.current = null;
    hintIsUndefendedThreatRef.current = false;
    syncHandUiMirror();
  }, [syncHandUiMirror]);

  const clearDefenseAssist = useCallback(() => {
    defenseAssistRef.current = null;
    setDefenseAssist(null);
    const emptyAtk: Record<Side, AttackAssistResult | null> = {
      SENTE: null,
      GOTE: null,
    };
    attackAssistBySideRef.current = emptyAtk;
    setAttackAssistBySide(emptyAtk);
    const resetTabs: Record<Side, AssistTabKind | null> = {
      SENTE: null,
      GOTE: null,
    };
    manualAssistTabsRef.current = resetTabs;
    setManualAssistTabs(resetTabs);
    setSelectedDefenseSummary(null);
  }, []);

  const computeSelectionTargetsAndSummary = useCallback(() => {
    const revIdx = reviewPlyIndexRef.current;
    const revSnap =
      revIdx !== null ? (positionTimelineRef.current[revIdx] ?? null) : null;
    const board = revSnap ? revSnap.board : shogiRef.current.board;
    const allLegal = revSnap
      ? reviewLegalMovesRef.current
      : legalMovesCacheRef.current;
    const canShowMarkers =
      assistModeRef.current !== 'off' &&
      (revSnap !== null ||
        (matchModeRef.current === 'vs_ai' &&
          shogiRef.current.turn === playerSideRef.current));
    const activeTurnSide = revSnap ? revSnap.turn : shogiRef.current.turn;
    const turnAttackAssist = attackAssistBySideRef.current[activeTurnSide];
    const resolved = canShowMarkers
      ? resolveEffectiveAssistTab(
          activeTurnSide,
          assistModeRef.current,
          turnAttackAssist,
          defenseAssistRef.current,
          manualAssistTabsRef.current[activeTurnSide],
        )
      : {hasAttack: false, hasDefense: false, autoTab: null, activeTab: null};
    const da =
      resolved.activeTab === 'defense' ? defenseAssistRef.current : null;
    const aa =
      resolved.activeTab === 'attack' && !turnAttackAssist?.isUndefendedThreat
        ? turnAttackAssist
        : null;

    if (selectedHandRef.current) {
      const hType = selectedHandRef.current;
      const dropTargets: LegalTargetRenderInfo[] = [];
      let safeCount = 0;
      let counterCount = 0;
      let dangerCount = 0;
      let topCatLabel: string | null = null;
      let topDangerReason: string | null = null;
      let topRank = -1;

      for (const m of allLegal) {
        if (!m.isDrop || m.pieceType !== hType) continue;
        const mKey = getDefenseMoveKey(m);
        const info = da?.moveSafetyMap.get(mKey) ?? null;
        const safety = info?.safety ?? null;
        const atkLevel = aa?.attackMoveMap.get(mKey) ?? null;
        dropTargets.push({
          row: m.toRow,
          col: m.toCol,
          isCapture: false,
          defenseSafety: safety,
          attackLevel: atkLevel,
        });
        if (info) {
          if (info.safety === 'danger') {
            dangerCount += 1;
            if (!topDangerReason && info.reason) {
              topDangerReason = info.reason;
            }
          } else {
            safeCount += 1;
            if (info.safety === 'tsumero_nogare') {
              counterCount += 1;
            }
            const rk =
              info.safety === 'tsumero_nogare' ? 100000 + info.evalScore : info.evalScore;
            if (rk > topRank) {
              topRank = rk;
              topCatLabel = info.shortCategoryLabel;
            }
          }
        }
      }
      legalTargetsRef.current = dropTargets;
      setSelectedDefenseSummary(
        da
          ? {
              side: da.defenderSide,
              safe: safeCount,
              counter: counterCount,
              danger: dangerCount,
              topCategoryLabel: topCatLabel,
              topDangerReason,
            }
          : null,
      );
      return;
    }

    if (selectedSquareRef.current) {
      const {row, col} = selectedSquareRef.current;
      const targetMap = new Map<string, LegalTargetRenderInfo>();
      let safeCount = 0;
      let counterCount = 0;
      let dangerCount = 0;
      let topCatLabel: string | null = null;
      let topDangerReason: string | null = null;
      let topRank = -1;

      for (const m of allLegal) {
        if (m.isDrop || m.fromRow !== row || m.fromCol !== col) continue;
        const key = `${m.toRow},${m.toCol}`;
        const mKey = getDefenseMoveKey(m);
        const info = da?.moveSafetyMap.get(mKey) ?? null;
        const safety = info?.safety ?? null;
        const atkLevel = aa?.attackMoveMap.get(mKey) ?? null;
        const existing = targetMap.get(key);
        if (!existing) {
          targetMap.set(key, {
            row: m.toRow,
            col: m.toCol,
            isCapture: board[m.toRow]?.[m.toCol] !== null,
            defenseSafety: safety,
            attackLevel: atkLevel,
          });
        } else {
          if (defenseSafetyRank(safety) > defenseSafetyRank(existing.defenseSafety)) {
            existing.defenseSafety = safety;
          }
          if (attackLevelRank(atkLevel) > attackLevelRank(existing.attackLevel)) {
            existing.attackLevel = atkLevel;
          }
        }
        if (info) {
          if (info.safety === 'danger') {
            dangerCount += 1;
            if (!topDangerReason && info.reason) {
              topDangerReason = info.reason;
            }
          } else {
            safeCount += 1;
            if (info.safety === 'tsumero_nogare') {
              counterCount += 1;
            }
            const rk =
              info.safety === 'tsumero_nogare' ? 100000 + info.evalScore : info.evalScore;
            if (rk > topRank) {
              topRank = rk;
              topCatLabel = info.shortCategoryLabel;
            }
          }
        }
      }
      legalTargetsRef.current = Array.from(targetMap.values());
      setSelectedDefenseSummary(
        da
          ? {
              side: da.defenderSide,
              safe: safeCount,
              counter: counterCount,
              danger: dangerCount,
              topCategoryLabel: topCatLabel,
              topDangerReason,
            }
          : null,
      );
      return;
    }

    legalTargetsRef.current = [];
    setSelectedDefenseSummary(null);
  }, []);

  const refreshDefenseAssist = useCallback(
    (
      state: ShogiState,
      analysis: MateTsumeroAnalysis | null,
      precomputedDefRes?: DefenseAssistResult | null,
      precomputedAtkRes?: AttackAssistResult | null,
    ): {
      defRes: DefenseAssistResult | null;
      atkRes: AttackAssistResult | null;
    } => {
      // Auto-priority resets cleanly for BOTH sides on every new board position/ply
      const resetTabs: Record<Side, AssistTabKind | null> = {
        SENTE: null,
        GOTE: null,
      };
      manualAssistTabsRef.current = resetTabs;
      setManualAssistTabs(resetTabs);

      const mode = assistModeRef.current;
      const isSpec = matchModeRef.current === 'ai_vs_ai';
      if (
        mode === 'off' ||
        state.resolution.type !== 'ONGOING' ||
        reviewPlyIndexRef.current !== null
      ) {
        clearDefenseAssist();
        return {defRes: null, atkRes: null};
      }

      const activeSide = state.turn;
      const waitingSide = oppositeSide(activeSide);
      const isFastLiveSpec =
        isSpec &&
        spectatorSpeedRef.current === 'fast' &&
        !spectatorPausedRef.current;

      // In live Human vs AI on AI's turn: do not reveal AI's own defense/attack assists,
      // but DO display the human's non-turn 放置時の狙い筋 if the human just delivered 詰めろ/必至/二手すき!
      if (!isSpec && activeSide !== playerSideRef.current) {
        defenseAssistRef.current = null;
        setDefenseAssist(null);
        setSelectedDefenseSummary(null);
        const humanUndefended =
          mode === 'both'
            ? analyzeAttackAssist(state.board, state.hands, waitingSide, 3, {
                knownAnalysis: analysis,
                currentTurn: activeSide,
                budgetMs: 18,
              })
            : null;
        const nextBySide: Record<Side, AttackAssistResult | null> = {
          SENTE: null,
          GOTE: null,
        };
        nextBySide[waitingSide] = humanUndefended;
        attackAssistBySideRef.current = nextBySide;
        setAttackAssistBySide(nextBySide);
        return {defRes: null, atkRes: null};
      }

      const defRes =
        precomputedDefRes !== undefined
          ? precomputedDefRes
          : analyzeDefenseAssist(
              state,
              activeSide,
              analysis,
              isSpec
                ? spectatorPausedRef.current
                  ? 52
                  : isFastLiveSpec
                    ? 24
                    : 36
                : 68,
            );
      defenseAssistRef.current = defRes;
      setDefenseAssist(defRes);
      if (!defRes) {
        setSelectedDefenseSummary(null);
      }

      const atkRes =
        mode === 'both'
          ? precomputedAtkRes !== undefined
            ? precomputedAtkRes
            : analyzeAttackAssist(state.board, state.hands, activeSide, 3, {
                knownAnalysis: analysis,
                currentTurn: activeSide,
                budgetMs: isFastLiveSpec ? 16 : isSpec ? 26 : 34,
              })
          : null;

      // Non-turn undefended threat (`放置時の狙い筋`) for `waitingSide` when it holds 必至/詰めろ中/二手すき
      const waitingAtkRes =
        mode === 'both'
          ? analyzeAttackAssist(state.board, state.hands, waitingSide, 3, {
              knownAnalysis: analysis,
              currentTurn: activeSide,
              budgetMs: isFastLiveSpec ? 14 : isSpec ? 18 : 22,
            })
          : null;

      const nextBySide: Record<Side, AttackAssistResult | null> = {
        SENTE: null,
        GOTE: null,
      };
      nextBySide[activeSide] = atkRes;
      nextBySide[waitingSide] = waitingAtkRes;
      attackAssistBySideRef.current = nextBySide;
      setAttackAssistBySide(nextBySide);
      return {defRes, atkRes};
    },
    [clearDefenseAssist],
  );

  const refreshReviewDefenseAssist = useCallback(
    (plyIndex: number) => {
      const resetTabs: Record<Side, AssistTabKind | null> = {
        SENTE: null,
        GOTE: null,
      };
      manualAssistTabsRef.current = resetTabs;
      setManualAssistTabs(resetTabs);

      const mode = assistModeRef.current;
      const timeline = positionTimelineRef.current;
      const snap = timeline[plyIndex];
      if (
        !snap ||
        snap.isCheckmate ||
        (snap.resolution.type === 'WIN' && snap.resolution.reason === 'CHECKMATE')
      ) {
        reviewLegalMovesRef.current = [];
        clearDefenseAssist();
        return;
      }

      const activeSide = snap.turn;
      const waitingSide = oppositeSide(activeSide);
      // Always compute lightweight LRU-cached Attack Assist for Tier-2 synchronization
      // regardless of `assistMode` so hiding Tier-3 never causes Tier-2 to contradict reality!
      const cachedRevAtk = analyzeAttackAssist(
        snap.board,
        snap.hands,
        activeSide,
        3,
        {
          knownAnalysis: snap.mateAnalysis,
          currentTurn: activeSide,
          budgetMs: 32,
        },
      );
      if (snap.mateAnalysis) {
        const syncedRev = reconcileAnalysisWithAttackAssist(
          snap.mateAnalysis,
          cachedRevAtk,
          snap.perspectiveSide,
        );
        if (syncedRev && syncedRev !== snap.mateAnalysis) {
          snap.mateAnalysis = syncedRev;
        }
      }

      if (mode === 'off') {
        reviewLegalMovesRef.current = [];
        clearDefenseAssist();
        return;
      }

      const cached = reviewDefenseAssistCacheRef.current.get(plyIndex);
      let defRes: DefenseAssistResult | null;
      let analysis = snap.mateAnalysis;

      if (cached !== undefined) {
        reviewLegalMovesRef.current = cached.legalMoves;
        defRes = cached.result;
      } else {
        const legalMoves = getLegalMoves(snap.board, snap.hands, activeSide);
        if (legalMoves.length === 0) {
          reviewDefenseAssistCacheRef.current.set(plyIndex, {
            result: null,
            legalMoves: [],
          });
          reviewLegalMovesRef.current = [];
          clearDefenseAssist();
          return;
        }

        const ongoingState = buildOngoingStateFromSnapshot(snap);
        if (!analysis && plyIndex > 0) {
          const prevRevAnalysis = timeline[plyIndex - 1]?.mateAnalysis ?? null;
          analysis = analyzeEndgamePosition(ongoingState, playerSideRef.current, {
            mateMaxPlies: 5,
            mateMaxTimeMs: 24,
            mateMaxNodes: 6000,
            sevenPlyMaxTimeMs: 15,
            sevenPlyMaxNodes: 850,
            prevAnalysis: prevRevAnalysis,
            lastMove: snap.lastMove,
          });
          snap.mateAnalysis = analysis;
          snap.perspectiveSide = playerSideRef.current;
        }

        defRes = analyzeDefenseAssist(ongoingState, activeSide, analysis, 84);
        reviewDefenseAssistCacheRef.current.set(plyIndex, {
          result: defRes,
          legalMoves,
        });
        reviewLegalMovesRef.current = legalMoves;
      }

      // Strictly reconcile snapshot's 戦況パネル & 棋譜バッジ with BOTH 受けアシスト & 攻めアシスト
      let reconciled = reconcileAnalysisWithDefenseAssist(
        analysis,
        defRes,
        snap.perspectiveSide,
      );
      reconciled = reconcileAnalysisWithAttackAssist(
        reconciled,
        cachedRevAtk,
        snap.perspectiveSide,
      );
      if (reconciled && reconciled !== snap.mateAnalysis) {
        analysis = reconciled;
        snap.mateAnalysis = reconciled;
        snap.isHisshi = Boolean(!snap.isCheckmate && reconciled.hisshi.isHisshi);
        snap.isTsumero = Boolean(
          !snap.isCheckmate &&
            reconciled.tsumero.isTsumero &&
            reconciled.tsumero.threatMatePlies,
        );
        const refreshedMeta = buildKifuMetadata(
          timeline,
          mateStartInfoRef.current,
          shogiRef.current.resolution.type === 'WIN'
            ? shogiRef.current.resolution.winner
            : null,
        );
        kifuMetaRef.current = refreshedMeta;
        setKifuMeta(refreshedMeta);
      }

      defenseAssistRef.current = defRes;
      setDefenseAssist(defRes);
      if (!defRes) {
        setSelectedDefenseSummary(null);
      }

      const waitingRevAtk =
        mode === 'both'
          ? analyzeAttackAssist(snap.board, snap.hands, waitingSide, 3, {
              knownAnalysis: analysis,
              currentTurn: activeSide,
              budgetMs: 22,
            })
          : null;

      const nextBySide: Record<Side, AttackAssistResult | null> = {
        SENTE: null,
        GOTE: null,
      };
      nextBySide[activeSide] = mode === 'both' ? cachedRevAtk : null;
      nextBySide[waitingSide] = waitingRevAtk;
      attackAssistBySideRef.current = nextBySide;
      setAttackAssistBySide(nextBySide);
    },
    [clearDefenseAssist],
  );

  const handleSetAssistMode = useCallback(
    (nextMode: AssistMode) => {
      assistModeRef.current = nextMode;
      setAssistMode(nextMode);
      saveAssistMode(nextMode);
      const resetTabs: Record<Side, AssistTabKind | null> = {
        SENTE: null,
        GOTE: null,
      };
      manualAssistTabsRef.current = resetTabs;
      setManualAssistTabs(resetTabs);

      // Hide any active Attack preview highlight immediately if switching away from 'both'
      if (
        nextMode !== 'both' &&
        (hintKindRef.current === 'ATTACK_MATE' ||
          hintKindRef.current === 'ATTACK_HISSHI' ||
          hintKindRef.current === 'ATTACK_TSUMERO' ||
          hintKindRef.current === 'ATTACK_NITESUKI')
      ) {
        clearHintPreview();
      }
      if (nextMode === 'off') {
        clearHintPreview();
      }

      if (reviewPlyIndexRef.current !== null) {
        if (nextMode !== 'off') {
          refreshReviewDefenseAssist(reviewPlyIndexRef.current);
        } else {
          clearSelection();
          clearHintPreview();
          clearDefenseAssist();
        }
      } else if (
        nextMode !== 'off' &&
        gameStateRef.current.status === 'PLAYING'
      ) {
        const st = shogiRef.current;
        const pSide = playerSideRef.current;
        let analysis = mateAnalysisRef.current;
        if (
          !analysis &&
          st.resolution.type === 'ONGOING' &&
          (matchModeRef.current === 'ai_vs_ai' || st.turn === pSide)
        ) {
          const prevSnapAnalysis =
            st.moveCount > 0
              ? (positionTimelineRef.current[st.moveCount - 1]?.mateAnalysis ?? null)
              : null;
          analysis = analyzeEndgamePosition(st, pSide, {
            prevAnalysis: prevSnapAnalysis,
            lastMove: st.lastMove,
          });
        }
        const {defRes, atkRes} = refreshDefenseAssist(st, analysis);
        let reconciled = reconcileAnalysisWithDefenseAssist(
          analysis,
          defRes,
          pSide,
        );
        const syncedAtk =
          atkRes ??
          (st.resolution.type === 'ONGOING'
            ? analyzeAttackAssist(st.board, st.hands, st.turn, 3, {
                knownAnalysis: reconciled,
                budgetMs: 28,
              })
            : null);
        reconciled = reconcileAnalysisWithAttackAssist(
          reconciled,
          syncedAtk,
          pSide,
        );
        if (reconciled && reconciled !== mateAnalysisRef.current) {
          mateAnalysisRef.current = reconciled;
          const tailSnap = positionTimelineRef.current[st.moveCount];
          if (tailSnap) {
            tailSnap.mateAnalysis = reconciled;
            tailSnap.isHisshi = Boolean(reconciled.hisshi.isHisshi);
          }
          setHudMirror((prev) => ({...prev, mateAnalysis: reconciled}));
          const refreshedMeta = buildKifuMetadata(
            positionTimelineRef.current,
            mateStartInfoRef.current,
            shogiRef.current.resolution.type === 'WIN'
              ? shogiRef.current.resolution.winner
              : null,
          );
          kifuMetaRef.current = refreshedMeta;
          setKifuMeta(refreshedMeta);
        }
      } else if (nextMode === 'off') {
        clearDefenseAssist();
      }
      computeSelectionTargetsAndSummary();
      syncHandUiMirror();
      gameAudio.playCrispClick();
    },
    [
      clearDefenseAssist,
      clearHintPreview,
      clearSelection,
      computeSelectionTargetsAndSummary,
      refreshDefenseAssist,
      refreshReviewDefenseAssist,
      syncHandUiMirror,
    ],
  );

  const handleSelectAssistTab = useCallback(
    (side: Side, tab: AssistTabKind) => {
      const nextTabs: Record<Side, AssistTabKind | null> = {
        ...manualAssistTabsRef.current,
        [side]: tab,
      };
      manualAssistTabsRef.current = nextTabs;
      setManualAssistTabs(nextTabs);
      clearHintPreview();
      computeSelectionTargetsAndSummary();
      syncHandUiMirror();
      gameAudio.playCrispClick();
    },
    [clearHintPreview, computeSelectionTargetsAndSummary, syncHandUiMirror],
  );

  const handlePreviewAttackCandidate = useCallback(
    (cand: AttackCandidate, sourceResult: AttackAssistResult) => {
      if (assistModeRef.current !== 'both' || !sourceResult.active) {
        return;
      }
      const revIdx = reviewPlyIndexRef.current;
      const isLiveSpec =
        revIdx === null &&
        matchModeRef.current === 'ai_vs_ai' &&
        gameStateRef.current.status === 'PLAYING' &&
        shogiRef.current.resolution.type === 'ONGOING';
      const isLiveHumanMatch =
        revIdx === null &&
        matchModeRef.current === 'vs_ai' &&
        gameStateRef.current.status === 'PLAYING' &&
        shogiRef.current.resolution.type === 'ONGOING';
      const isLiveHumanOwnTurn =
        isLiveHumanMatch &&
        !aiThinkingRef.current &&
        shogiRef.current.turn === playerSideRef.current;

      if (revIdx === null && !isLiveHumanMatch && !isLiveSpec) {
        return;
      }

      const attackerSide = sourceResult.attackerSide;
      const isUndefended = Boolean(sourceResult.isUndefendedThreat);
      const activeTurnSide =
        revIdx !== null
          ? (positionTimelineRef.current[revIdx]?.turn ?? shogiRef.current.turn)
          : shogiRef.current.turn;

      if (!isUndefended && attackerSide !== activeTurnSide) {
        return;
      }

      const nextTabs: Record<Side, AssistTabKind | null> = {
        ...manualAssistTabsRef.current,
        [attackerSide]: 'attack',
      };
      manualAssistTabsRef.current = nextTabs;
      setManualAssistTabs(nextTabs);

      hintMoveRef.current = cand.move;
      hintOwnerSideRef.current = attackerSide;
      hintFollowUpMoveRef.current = cand.followUpMove ?? null;
      hintIsUndefendedThreatRef.current = isUndefended;
      hintKindRef.current =
        cand.level === 'mate'
          ? 'ATTACK_MATE'
          : cand.level === 'hisshi'
            ? 'ATTACK_HISSHI'
            : cand.level === 'tsumero'
              ? 'ATTACK_TSUMERO'
              : 'ATTACK_NITESUKI';
      hintMatePliesRef.current = cand.level === 'mate' ? cand.matePlies : null;

      if (isLiveSpec) {
        // Allow previewing the highlight in Spectator mode even while live/paused
        showSpectatorMatePreviewRef.current = true;
        setShowSpectatorMatePreview(true);
      }

      if (isUndefended) {
        // Non-turn undefended threat: keep board selection clean so we don't mix opponent legal dots
        selectedSquareRef.current = null;
        selectedHandRef.current = null;
        selectedHandSideRef.current = null;
        legalTargetsRef.current = [];
        setSelectedDefenseSummary(null);
      } else if (isLiveHumanOwnTurn || revIdx !== null) {
        if (cand.move.isDrop) {
          selectedHandRef.current = cand.move.pieceType as HandPieceType;
          selectedHandSideRef.current = activeTurnSide;
          selectedSquareRef.current = null;
        } else if (
          cand.move.fromRow !== undefined &&
          cand.move.fromCol !== undefined
        ) {
          selectedSquareRef.current = {
            row: cand.move.fromRow,
            col: cand.move.fromCol,
          };
          selectedHandRef.current = null;
          selectedHandSideRef.current = null;
        }
        computeSelectionTargetsAndSummary();
      }

      syncHandUiMirror();
      const routeDetail =
        cand.level === 'nitesuki' && cand.followUpKifuLabel && cand.followUpRoute
          ? isUndefended
            ? `① ${cand.kifuLabel}（${cand.route}）→ ② ${cand.followUpKifuLabel}（${cand.followUpRoute}${cand.followUpMatePlies ? `／${cand.followUpMatePlies}手詰` : ''}）※相手番プレビュー`
            : `① ${cand.kifuLabel}（${cand.route}）→ ② ${cand.followUpKifuLabel}（${cand.followUpRoute}・次${cand.followUpMatePlies ?? 1}手詰の詰めろ）`
          : cand.followUpLine
            ? `${cand.kifuLabel}（${cand.route}）｜${cand.followUpLine}${isUndefended ? ' ※相手番プレビュー' : ''}`
            : `${cand.kifuLabel}（${cand.route}${cand.level === 'mate' && cand.matePlies ? `／${cand.matePlies}手詰` : ''}・${cand.reason}）${isUndefended ? '※相手番プレビュー' : ''}`;

      showBoardNotice(
        isUndefended
          ? sourceResult.threatKind === 'hisshi'
            ? '必至成立・次の詰み筋（どの受けでも詰み）'
            : sourceResult.threatKind === 'nitesuki'
              ? '放置時の狙い筋（放置なら2手で詰み圏）'
              : '放置時の狙い筋（相手が受けなければ）'
          : cand.level === 'mate'
            ? `詰み手順の初手（${cand.badgeLabel}）`
            : cand.level === 'hisshi'
              ? '必至の決め手（受けても次で詰み）'
              : cand.level === 'tsumero'
                ? '詰めろをかける手'
                : '二手すき（詰めろ狙い）',
        cand.level === 'mate' ||
          cand.level === 'hisshi' ||
          sourceResult.threatKind === 'hisshi'
          ? 'topChanceGold'
          : 'topChanceEmerald',
        routeDetail,
        revIdx !== null ? null : 3.6,
      );
      gameAudio.playConfirmSelect();
    },
    [computeSelectionTargetsAndSummary, showBoardNotice, syncHandUiMirror],
  );

  const handlePreviewDefenseRec = useCallback(
    (rec: DefenseRecommendation) => {
      if (assistModeRef.current === 'off' || !defenseAssistRef.current?.active) {
        return;
      }
      const revIdx = reviewPlyIndexRef.current;
      const isLiveSpec =
        revIdx === null &&
        matchModeRef.current === 'ai_vs_ai' &&
        gameStateRef.current.status === 'PLAYING' &&
        shogiRef.current.resolution.type === 'ONGOING';
      const isLiveHuman =
        revIdx === null &&
        matchModeRef.current === 'vs_ai' &&
        gameStateRef.current.status === 'PLAYING' &&
        !aiThinkingRef.current &&
        shogiRef.current.turn === playerSideRef.current &&
        shogiRef.current.resolution.type === 'ONGOING';

      if (revIdx === null && !isLiveHuman && !isLiveSpec) {
        return;
      }

      const activeTurnSide =
        revIdx !== null
          ? (positionTimelineRef.current[revIdx]?.turn ?? shogiRef.current.turn)
          : shogiRef.current.turn;
      if (defenseAssistRef.current.defenderSide !== activeTurnSide) {
        return;
      }

      const nextTabs: Record<Side, AssistTabKind | null> = {
        ...manualAssistTabsRef.current,
        [activeTurnSide]: 'defense',
      };
      manualAssistTabsRef.current = nextTabs;
      setManualAssistTabs(nextTabs);

      hintMoveRef.current = rec.move;
      hintOwnerSideRef.current = activeTurnSide;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      hintKindRef.current =
        rec.category === 'tsumero_nogare'
          ? 'TSUMERO_NOGARE'
          : defenseAssistRef.current.triggerReason === 'CHECK'
            ? 'CHECK_DEFENSE'
            : 'TSUMERO_DEFENSE';
      hintMatePliesRef.current = rec.counterThreatPlies;

      if (isLiveSpec) {
        // Mirror handlePreviewAttackCandidate: enable spectator highlight cleanly on BOTH Left & Right!
        showSpectatorMatePreviewRef.current = true;
        setShowSpectatorMatePreview(true);
      }

      // Also select the recommended piece so all its safe/danger destinations light up immediately
      if (isLiveHuman || revIdx !== null) {
        if (rec.move.isDrop) {
          selectedHandRef.current = rec.move.pieceType as HandPieceType;
          selectedHandSideRef.current = activeTurnSide;
          selectedSquareRef.current = null;
        } else if (
          rec.move.fromRow !== undefined &&
          rec.move.fromCol !== undefined
        ) {
          selectedSquareRef.current = {
            row: rec.move.fromRow,
            col: rec.move.fromCol,
          };
          selectedHandRef.current = null;
          selectedHandSideRef.current = null;
        }
      }

      computeSelectionTargetsAndSummary();
      syncHandUiMirror();
      showBoardNotice(
        rec.category === 'tsumero_nogare' ? '逃れ詰めろ候補' : '受け候補',
        rec.category === 'tsumero_nogare' ? 'goldDouble' : 'amberRed',
        rec.promotionVariantNote
          ? `${rec.kifuLabel}（${rec.reason}・${rec.promotionVariantNote}）`
          : `${rec.kifuLabel}（${rec.reason}）`,
        revIdx !== null ? null : 3.0,
      );
      gameAudio.playConfirmSelect();
    },
    [computeSelectionTargetsAndSummary, showBoardNotice, syncHandUiMirror],
  );

  // Close floating Settings popover on outside click
  useEffect(() => {
    if (!isSettingsOpen) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        settingsPopoverRef.current?.contains(target) ||
        settingsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setIsSettingsOpen(false);
    };
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
    };
  }, [isSettingsOpen]);

  // Non-blocking outside-drawer click closes Right-side Kifu Slide-Over Drawer
  // WITHOUT blocking clicks on the 9x9 Shogi board or either wooden Komadai!
  useEffect(() => {
    if (!isKifuDrawerOpen) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        kifuDrawerRef.current?.contains(target) ||
        target.closest?.('[data-kifu-drawer-toggle="true"]')
      ) {
        return;
      }
      setIsKifuDrawerOpen(false);
    };
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => {
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
    };
  }, [isKifuDrawerOpen]);

  const handleToggleKifuDrawer = useCallback(() => {
    if (isPortraitViewport) {
      setIsKifuOpen((prev) => !prev);
    } else {
      setIsKifuDrawerOpen((prev) => !prev);
    }
    gameAudio.playCrispClick();
  }, [isPortraitViewport]);

  const syncHudFromEngine = useCallback(() => {
    const st = shogiRef.current;
    const pSide = playerSideRef.current;
    const nyuP = evaluateNyugyoku(st, pSide);
    legalMovesCacheRef.current =
      st.resolution.type === 'ONGOING'
        ? getLegalMoves(st.board, st.hands, st.turn)
        : [];
    const lastEntry = st.kifu.length > 0 ? st.kifu[st.kifu.length - 1] : null;
    const nextMeta = buildKifuMetadata(
      positionTimelineRef.current,
      mateStartInfoRef.current,
      st.resolution.type === 'WIN' ? st.resolution.winner : null,
    );
    kifuMetaRef.current = nextMeta;
    setKifuMeta(nextMeta);
    setHudMirror({
      turn: st.turn,
      playerSide: pSide,
      moveCount: st.moveCount,
      inCheck: isInCheck(st.board, st.turn),
      canUndo: undoStackRef.current.length > 0 && !aiThinkingRef.current,
      nyugyokuEligible: nyuP.eligible,
      nyugyokuInfo: {
        kingInZone: nyuP.kingInZone,
        points: nyuP.points,
        requiredPoints: nyuP.requiredPoints,
        piecesInZone: nyuP.piecesInZone,
      },
      aiThinking: aiThinkingRef.current,
      lastNotation: lastEntry ? `${lastEntry.moveNumber}手目 ${lastEntry.notation}` : '対局開始',
      mateAnalysis: mateAnalysisRef.current,
      missedMatePlies: missedMatePliesRef.current,
    });
    syncHandUiMirror();
  }, [syncHandUiMirror]);

  const toggleMateCheck = useCallback(() => {
    const next = !mateCheckEnabledRef.current;
    mateCheckEnabledRef.current = next;
    setMateCheckEnabled(next);
    if (next && shogiRef.current.resolution.type === 'ONGOING') {
      const prevSnapAnalysis =
        shogiRef.current.moveCount > 0
          ? (positionTimelineRef.current[shogiRef.current.moveCount - 1]
              ?.mateAnalysis ?? null)
          : null;
      let analysis: MateTsumeroAnalysis = analyzeEndgamePosition(
        shogiRef.current,
        playerSideRef.current,
        {prevAnalysis: prevSnapAnalysis, lastMove: shogiRef.current.lastMove},
      );
      analysis =
        reconcileAnalysisWithDefenseAssist(
          analysis,
          defenseAssistRef.current,
          playerSideRef.current,
        ) ?? analysis;
      const syncedAtk = analyzeAttackAssist(
        shogiRef.current.board,
        shogiRef.current.hands,
        shogiRef.current.turn,
        3,
        {knownAnalysis: analysis, currentTurn: shogiRef.current.turn, budgetMs: 28},
      );
      analysis =
        reconcileAnalysisWithAttackAssist(
          analysis,
          syncedAtk,
          playerSideRef.current,
        ) ?? analysis;
      mateAnalysisRef.current = analysis;
      const curPosKey =
        shogiRef.current.history[shogiRef.current.history.length - 1]?.posKey ??
        '';
      if (
        analysis.immediateMate.hasMate &&
        analysis.immediateMate.attacker === shogiRef.current.turn
      ) {
        lastDetectedMateRef.current = {
          posKey: curPosKey,
          analysis: analysis.immediateMate,
        };
      }
    } else if (!next) {
      mateAnalysisRef.current = null;
      missedMatePliesRef.current = null;
    }
    gameAudio.playCrispClick();
    syncHudFromEngine();
  }, [syncHudFromEngine]);

  // --- RESOLUTION & SCORING ---
  const finalizeMatch = useCallback(
    (
      outcome: 'WIN' | 'LOSS' | 'DRAW',
      reasonLabel: string,
      reasonDetail: string,
      shortTitle: string,
      options?: {delayAfterMove?: boolean; winnerSide?: Side | null},
    ) => {
      const st = shogiRef.current;
      const pSide = playerSideRef.current;
      const isSpec = matchModeRef.current === 'ai_vs_ai';
      const isPracticeContinued = isSpectatorContinuedRef.current;
      const skipStatsRecord = isSpec || isPracticeContinued;
      const diff = difficultyRef.current;
      const mult = DIFFICULTY_INFO[diff].scoreMultiplier;

      let breakdown: ScoreBreakdown = {
        base: 0,
        material: 0,
        efficiency: 0,
        total: 0,
      };

      if (!skipStatsRecord) {
        if (outcome === 'WIN') {
          const base = Math.round(getConfig('baseWinScore') * mult);
          const matDiff = Math.max(
            0,
            calculateMaterialScore(st, pSide) -
              calculateMaterialScore(st, oppositeSide(pSide)),
          );
          const material = Math.round(matDiff * 0.5 * mult);
          const efficiency = Math.round(
            Math.max(100, 600 - st.moveCount * 4) * mult,
          );
          breakdown = {
            base,
            material,
            efficiency,
            total: base + material + efficiency,
          };
        } else if (outcome === 'DRAW') {
          const base = Math.round(250 * mult);
          breakdown = {base, material: 0, efficiency: 0, total: base};
        } else {
          const effort = Math.min(200, st.moveCount * 4);
          breakdown = {base: effort, material: 0, efficiency: 0, total: effort};
        }

        const finalScore = levelStartScoreRef.current + breakdown.total;

        // Persist local stats ONLY for human vs AI matches (never AI vs AI spectating)
        setStats((prev) => {
          const next: LocalStats = {
            gamesPlayed: prev.gamesPlayed + 1,
            wins: prev.wins + (outcome === 'WIN' ? 1 : 0),
            bestScore: Math.max(prev.bestScore, finalScore),
            winsByDifficulty: {
              ...prev.winsByDifficulty,
              [diff]:
                prev.winsByDifficulty[diff] + (outcome === 'WIN' ? 1 : 0),
            },
          };
          saveLocalStats(next);
          return next;
        });
      }

      const finalScore = isSpec
        ? gameStateRef.current.score
        : levelStartScoreRef.current + breakdown.total;

      const summary: EndSummary = {
        outcome,
        reasonLabel,
        reasonDetail,
        shortTitle,
        moves: st.moveCount,
        breakdown,
        isSpectator: isSpec || isPracticeContinued,
        winnerSide: options?.winnerSide ?? null,
        senteLabel: isSpec
          ? formatAiLabel(
              'SENTE',
              senteAiDiffRef.current,
              true,
              aiSettingsRef.current.spectatorSenteStyle,
              aiSettingsRef.current.spectatorSenteDefense,
              aiSettingsRef.current.spectatorSenteTacticalBias,
            )
          : undefined,
        goteLabel: isSpec
          ? formatAiLabel(
              'GOTE',
              goteAiDiffRef.current,
              true,
              aiSettingsRef.current.spectatorGoteStyle,
              aiSettingsRef.current.spectatorGoteDefense,
              aiSettingsRef.current.spectatorGoteTacticalBias,
            )
          : undefined,
      };
      endSummaryRef.current = summary;
      setEndSummary(summary);

      // Synchronize final snapshot resolution (covers CHECKMATE / RESIGN / TIMEOUT / NYUGYOKU)
      const timeline = positionTimelineRef.current;
      if (timeline.length > 0) {
        const tail = timeline[timeline.length - 1];
        if (tail.ply === st.moveCount) {
          tail.resolution = {...st.resolution};
        } else {
          recordTimelineSnapshot(
            timeline,
            createTimelineSnapshot(st, null, null, pSide),
          );
        }
      } else {
        recordTimelineSnapshot(
          timeline,
          createTimelineSnapshot(st, null, null, pSide),
        );
      }
      const computedMateStart = computeMateStartInfo(timeline, st.resolution);
      mateStartInfoRef.current = computedMateStart;
      setMateStartInfo(computedMateStart);
      reviewPlyIndexRef.current = null;
      setReviewPlyIndex(null);

      // Stay on the unobstructed final board so the viewer can savor the aftermath
      cancelPendingAISearch();
      clearAftermathTimers();
      clearBoardNotice();
      clearTacticalBanner();
      if (
        st.resolution.type === 'WIN' &&
        st.resolution.reason === 'RESIGN' &&
        resignReasonRef.current !== null
      ) {
        showTacticalBanner(
          buildResignBanner(resignReasonRef.current, st.moveCount),
          null,
        );
      }
      isResultModalOpenRef.current = false;
      setIsResultModalOpen(false);
      setAftermathBarVisible(false);

      spectatorPausedRef.current = false;
      setSpectatorPaused(false);
      spectatorPauseReasonRef.current = null;
      setSpectatorPauseReason(null);
      showSpectatorMatePreviewRef.current = false;
      setShowSpectatorMatePreview(false);
      suppressedAutoPauseAttackerRef.current = null;
      aiThinkingRef.current = false;
      aiTimerRef.current = 0;
      mateAnalysisRef.current = null;
      lastDetectedMateRef.current = null;
      missedMatePliesRef.current = null;
      hintMoveRef.current = null;
      hintKindRef.current = null;
      hintMatePliesRef.current = null;
      hintOwnerSideRef.current = null;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      hoverSquareRef.current = null;
      hoverHandRef.current = null;
      hoverHandSideRef.current = null;
      cursorRef.current = null;
      clearSelection();
      clearDefenseAssist();
      setIsSettingsOpen(false);
      setPendingPromotion(null);

      if (outcome === 'WIN') {
        spawnVictoryGoldLeaf();
      }

      // Let the final move animation & wooden snap complete before playing the stinger
      const stingerDelayMs = options?.delayAfterMove ? 280 : 140;
      stingerTimerRef.current = window.setTimeout(() => {
        stingerTimerRef.current = null;
        if (outcome === 'WIN') {
          gameAudio.playVictoryFanfare();
        } else if (outcome === 'LOSS') {
          gameAudio.playDefeatMotif();
        } else {
          gameAudio.playConfirmSelect();
        }
      }, stingerDelayMs);

      // Reveal the non-blocking Aftermath Bar after a dignified settling beat (~1.2s)
      aftermathTimerRef.current = window.setTimeout(() => {
        aftermathTimerRef.current = null;
        setAftermathBarVisible(true);
      }, 1200);

      setGameState((prev) => ({
        ...prev,
        status: isSpec
          ? 'GAME_OVER'
          : outcome === 'WIN'
            ? 'VICTORY'
            : 'GAME_OVER',
        score: finalScore,
        moves: st.moveCount,
      }));
      syncHudFromEngine();
    },
    [
      cancelPendingAISearch,
      clearAftermathTimers,
      clearBoardNotice,
      clearDefenseAssist,
      clearSelection,
      clearTacticalBanner,
      showTacticalBanner,
      spawnVictoryGoldLeaf,
      syncHudFromEngine,
    ],
  );

  // --- COMMIT A VALIDATED SHOGI MOVE ---
  const commitMove = useCallback(
    (
      move: ShogiMove,
      autonomousMateDiscovery: AutonomousMateDiscovery | null = null,
      adoptedProposal: AdoptedProposalInfo | null = null,
    ) => {
      const prevState = shogiRef.current;
      const prevMate = mateAnalysisRef.current;
      const mover = prevState.turn;
      const pSide = playerSideRef.current;
      const viewBottom = getViewBottomSide();
      const isSpec = matchModeRef.current === 'ai_vs_ai';
      const lay = layoutRef.current;

      // Save undo snapshot before player's turn moves (human vs AI only)
      if (!isSpec && mover === pSide) {
        undoStackRef.current.push(cloneState(prevState));
      }

      // Compute animation start/end coords relative to current visual bottom orientation
      const toCenter = getSquareCenter(lay, move.toRow, move.toCol, viewBottom);
      let fromX = toCenter.x;
      let fromY = toCenter.y - 24;
      let promotedBefore = false;

      if (move.isDrop) {
        if (lay.boardOnly) {
          fromX =
            mover === viewBottom
              ? lay.boardRect.x + lay.boardRect.w + 18
              : lay.boardRect.x - 18;
          fromY = toCenter.y;
        } else {
          const slots =
            mover === viewBottom ? lay.playerHandSlots : lay.oppHandSlots;
          const slot = slots.find((s) => s.pieceType === move.pieceType);
          if (slot) {
            fromX = slot.x + slot.w / 2;
            fromY = slot.y + slot.h / 2;
          }
        }
      } else if (move.fromRow !== undefined && move.fromCol !== undefined) {
        const fc = getSquareCenter(lay, move.fromRow, move.fromCol, viewBottom);
        fromX = fc.x;
        fromY = fc.y;
        promotedBefore = Boolean(
          prevState.board[move.fromRow]?.[move.fromCol]?.promoted,
        );
      }

      const nextState = executeMove(prevState, move);
      if (adoptedProposal && nextState.kifu.length > 0) {
        const lastIdx = nextState.kifu.length - 1;
        nextState.kifu[lastIdx] = {
          ...nextState.kifu[lastIdx],
          adoptedProposal,
        };
      }
      shogiRef.current = nextState;
      const nextAdoptedMap: Record<Side, AdoptedProposalInfo | null> = {
        ...lastAdoptedProposalRef.current,
        [mover]: adoptedProposal ?? null,
      };
      lastAdoptedProposalRef.current = nextAdoptedMap;
      setLastAdoptedProposal(nextAdoptedMap);
      clearSelection();
      hintMoveRef.current = null;
      hintKindRef.current = null;
      hintMatePliesRef.current = null;
      hintOwnerSideRef.current = null;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      if (isSpec) {
        showSpectatorMatePreviewRef.current = false;
        setShowSpectatorMatePreview(false);
      }

      // Reset byoyomi countdown for mover when in byoyomi
      if (timeModeRef.current === 'byoyomi5_30') {
        const clk = clocksRef.current[mover];
        if (clk.inByoyomi) {
          const assistGrace =
            !isSpec && mover === pSide && assistOnRef.current ? 5 : 0;
          clk.byoyomiSec = getConfig('byoyomiPeriodSec') + assistGrace;
        }
      }
      if (timeModeRef.current !== 'unlimited') {
        setClockMirror({
          SENTE: {...clocksRef.current.SENTE},
          GOTE: {...clocksRef.current.GOTE},
        });
      }

      const isCapture = Boolean(nextState.lastMove?.captured);
      const isPromotion = move.promote;
      const oppNowInCheck = isInCheck(nextState.board, nextState.turn);

      const moveAnimSec =
        isSpec && spectatorSpeedRef.current === 'fast'
          ? Math.min(getConfig('moveAnimDurationMs'), 155) / 1000
          : getConfig('moveAnimDurationMs') / 1000;

      // Start smooth piece slide animation
      moveAnimRef.current = {
        pieceType: move.pieceType,
        side: mover,
        promotedBefore,
        promotedAfter: promotedBefore || move.promote,
        fromX,
        fromY,
        toX: toCenter.x,
        toY: toCenter.y,
        toRow: move.toRow,
        toCol: move.toCol,
        elapsed: 0,
        duration: moveAnimSec,
        isPromotion,
        isCapture,
      };

      // Audio & VFX Juice
      if (isPromotion) {
        gameAudio.playLevelUpStinger();
        spawnParticles(toCenter.x, toCenter.y, 18, [
          '#FACC15',
          '#F59E0B',
          '#BA2B20',
          '#FEF3C7',
        ]);
        showCallout(
          '成り！',
          'gold',
          nextState.kifu[nextState.kifu.length - 1]?.notation,
          isSpec && spectatorSpeedRef.current === 'fast' ? 0.75 : 1.15,
          false,
          isSpec && spectatorSpeedRef.current === 'fast' ? 'top' : 'center',
        );
      } else if (isCapture) {
        gameAudio.playJumpLandingThud();
        spawnParticles(toCenter.x, toCenter.y, 10, ['#D97706', '#FDE68A', '#78350F']);
        shakeRef.current = {time: 0.14, mag: 3};
      } else {
        gameAudio.playFootstepWood();
      }

      // Record terminal ply snapshot before finalizeMatch evaluates mateStartPly
      if (nextState.resolution.type !== 'ONGOING') {
        recordTimelineSnapshot(
          positionTimelineRef.current,
          createTimelineSnapshot(
            nextState,
            null,
            null,
            pSide,
            autonomousMateDiscovery,
            adoptedProposal,
          ),
        );
      }

      // Resolution handling
      if (nextState.resolution.type === 'WIN') {
        const winner = nextState.resolution.winner;
        if (isSpec) {
          const winnerDiff =
            winner === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
          const winnerLabel = formatAiLabel(winner, winnerDiff, true);
          if (nextState.resolution.reason === 'CHECKMATE') {
            showCallout(
              '詰み — 決着',
              'gold',
              `${winnerLabel}の勝利`,
              2.25,
              true,
            );
            shakeRef.current = {time: 0.22, mag: 4.5};
            finalizeMatch(
              'WIN',
              '詰み',
              `${winnerLabel}が相手玉を詰ませました。`,
              `${winnerLabel}の勝利`,
              {delayAfterMove: true, winnerSide: winner},
            );
          } else if (nextState.resolution.reason === 'PERPETUAL_CHECK_FOUL') {
            showCallout(
              '連続王手の千日手',
              'gold',
              `${winnerLabel}の反則勝ち`,
              2.25,
              true,
            );
            finalizeMatch(
              'WIN',
              '連続王手の千日手',
              `連続王手の千日手により${winnerLabel}の勝利となりました。`,
              `${winnerLabel}の勝利`,
              {delayAfterMove: true, winnerSide: winner},
            );
          }
        } else {
          const playerWon = winner === pSide;
          if (nextState.resolution.reason === 'CHECKMATE') {
            showCallout(
              playerWon ? '詰み — 勝利' : '詰み — 敗北',
              playerWon ? 'gold' : 'vermilion',
              playerWon
                ? '見事、相手の王将を詰ませました'
                : '自玉が詰まされました',
              2.25,
              true,
            );
            shakeRef.current = {time: 0.22, mag: 4.5};
            finalizeMatch(
              playerWon ? 'WIN' : 'LOSS',
              '詰み',
              playerWon
                ? '見事、相手の王将を詰ませました！'
                : '自玉が詰まされました。',
              playerWon ? '詰み・あなたの勝利' : '詰み・AIの勝利',
              {delayAfterMove: true, winnerSide: winner},
            );
          } else if (nextState.resolution.reason === 'PERPETUAL_CHECK_FOUL') {
            showCallout(
              playerWon ? '連続王手の千日手 — 勝利' : '連続王手の千日手 — 敗北',
              playerWon ? 'gold' : 'vermilion',
              '反則決着',
              2.25,
              true,
            );
            finalizeMatch(
              playerWon ? 'WIN' : 'LOSS',
              '連続王手の千日手（反則）',
              playerWon
                ? '相手の連続王手千日手により反則勝ちとなりました。'
                : '連続王手の千日手により反則負けとなりました。',
              playerWon ? '反則決着・あなたの勝利' : '反則決着・AIの勝利',
              {delayAfterMove: true, winnerSide: winner},
            );
          }
        }
      } else if (nextState.resolution.type === 'DRAW') {
        showCallout(
          '千日手 — 引き分け',
          'sumi',
          '同一局面4回出現',
          2.25,
          true,
        );
        finalizeMatch(
          'DRAW',
          '千日手（引き分け）',
          '盤面・持ち駒・手番が完全に一致する局面が4回出現しました。',
          '千日手・引き分け',
          {delayAfterMove: true, winnerSide: null},
        );
      }

      // Real-time Dual-Side Forced Mate, Check Evasion & Tsumero Detection after every ongoing move
      // Always compute lightweight snapshot analysis for positionTimeline so Kifu 詰めろ/詰み筋 tags
      // and jump buttons are always accurate even when the live HUD toggle is OFF.
      let aiExtraPauseForThreat = false;
      let recordedImmediateMate: MateAnalysis | null = null;
      let snapshotMateAnalysis: MateTsumeroAnalysis | null = null;
      let precomputedDefenseAssist: DefenseAssistResult | null | undefined =
        undefined;
      let precomputedAttackAssist: AttackAssistResult | null | undefined =
        undefined;
      if (nextState.resolution.type === 'ONGOING') {
        if (oppNowInCheck) {
          gameAudio.playSwordClash();
          shakeRef.current = {time: 0.16, mag: 3.5};
        }

        const liveHudEnabled = mateCheckEnabledRef.current;
        const isFastLiveSpecNow =
          isSpec &&
          spectatorSpeedRef.current === 'fast' &&
          !spectatorPausedRef.current;
        const prevSnapAnalysis =
          positionTimelineRef.current[prevState.moveCount]?.mateAnalysis ??
          prevMate;
        let computedAnalysis: MateTsumeroAnalysis = analyzeEndgamePosition(
          nextState,
          pSide,
          liveHudEnabled || (isSpec && pauseOnMateRef.current)
            ? {
                sevenPlyMaxTimeMs: isFastLiveSpecNow ? 10 : 15,
                sevenPlyMaxNodes: isFastLiveSpecNow ? 600 : 850,
                prevAnalysis: prevSnapAnalysis,
                lastMove: nextState.lastMove,
              }
            : {
                mateMaxPlies: 5,
                mateMaxTimeMs: 14,
                mateMaxNodes: 3200,
                tsumeroMaxPlies: 3,
                tsumeroMaxTimeMs: 12,
                tsumeroMaxNodes: 2600,
                evasionMaxTimeMs: 8,
                hisshiMaxTimeMs: 24,
                nitesukiMaxTimeMs: 10,
                sevenPlyMaxTimeMs: 10,
                sevenPlyMaxNodes: 550,
                prevAnalysis: prevSnapAnalysis,
                lastMove: nextState.lastMove,
              },
        );

        // Compute Defense Assist BEFORE callouts & TimelineSnapshot so 戦況パネル,
        // 棋譜バッジ, callout banner, and 受けアシスト share 100% single source of truth!
        if (
          assistModeRef.current !== 'off' &&
          (isSpec || nextState.turn === pSide)
        ) {
          const isFastLiveSpec =
            isSpec &&
            spectatorSpeedRef.current === 'fast' &&
            !spectatorPausedRef.current;
          precomputedDefenseAssist = analyzeDefenseAssist(
            nextState,
            nextState.turn,
            computedAnalysis,
            isSpec
              ? spectatorPausedRef.current
                ? 52
                : isFastLiveSpec
                  ? 24
                  : 36
              : 68,
          );
          computedAnalysis =
            reconcileAnalysisWithDefenseAssist(
              computedAnalysis,
              precomputedDefenseAssist,
              pSide,
            ) ?? computedAnalysis;
        }

        // Always compute lightweight LRU-cached Attack Assist for the active side and sync it
        // into `computedAnalysis` so Tier-2 戦況パネル and Tier-3 攻めアシスト NEVER contradict
        // each other (and toggling `assistMode` never alters Tier-2 truth!).
        const isFastLiveSpecAtk =
          isSpec &&
          spectatorSpeedRef.current === 'fast' &&
          !spectatorPausedRef.current;
        precomputedAttackAssist = analyzeAttackAssist(
          nextState.board,
          nextState.hands,
          nextState.turn,
          3,
          {
            knownAnalysis: computedAnalysis,
            currentTurn: nextState.turn,
            budgetMs: isFastLiveSpecAtk ? 14 : isSpec ? 24 : 32,
          },
        );
        computedAnalysis =
          reconcileAnalysisWithAttackAssist(
            computedAnalysis,
            precomputedAttackAssist,
            pSide,
          ) ?? computedAnalysis;
        const enrichedAnalysis =
          attachTacticalCandidatesToAnalysis(
            computedAnalysis,
            nextState.turn,
            precomputedAttackAssist,
            extractSharedDefenseCandidates(precomputedDefenseAssist),
          ) ?? computedAnalysis;
        snapshotMateAnalysis = enrichedAnalysis;

        // Stateless unbroken threat continuity & deterministic 4-event tactical transition classifier
        // built strictly from `positionTimelineRef.current[0 .. ply - 1]` + prospective `nextSnap`:
        // Guarantees banners & auto-pause fire ONLY on the 4 genuine events (初回成立 / 上位脅威への昇格 / 回避後の再成立 / 逆転時)
        // and NEVER re-fire during unbroken continuation sequences!
        const priorContinuity = computePriorThreatContinuity(
          positionTimelineRef.current,
          nextState.moveCount,
        );
        const prospectiveSnap = createTimelineSnapshot(
          nextState,
          snapshotMateAnalysis,
          computedAnalysis.immediateMate,
          pSide,
          autonomousMateDiscovery,
          adoptedProposal,
        );
        const tacticalTransition = classifyTacticalTransition(
          positionTimelineRef.current,
          prospectiveSnap,
        );
        const autonomousBanner = autonomousMateDiscovery
          ? buildAutonomousMateBanner(
              mover,
              nextState.moveCount,
              autonomousMateDiscovery,
            )
          : null;
        const nextKifuNotation =
          nextState.kifu[nextState.kifu.length - 1]?.notation ?? '';
        const liveCheckBanner =
          oppNowInCheck &&
          !autonomousBanner &&
          !tacticalTransition &&
          !priorContinuity.wasAlreadyInMate[mover] &&
          !prospectiveSnap.hasMate &&
          prospectiveSnap.mateAnalysis?.kingThreats?.[nextState.turn]?.kind !==
            'CHECK_NO_ESCAPE'
            ? buildCheckBanner(
                mover,
                nextState.turn,
                nextState.moveCount,
                nextKifuNotation,
                isPromotion,
              )
            : null;
        if (!tacticalTransition && !autonomousBanner && !liveCheckBanner) {
          clearTacticalBanner();
        }
        const isCheckEscapedTransition =
          tacticalTransition?.kind === 'check_escaped';
        const transitionDurationMs = isCheckEscapedTransition
          ? isSpec
            ? spectatorSpeedRef.current === 'fast'
              ? 850
              : spectatorSpeedRef.current === 'normal'
                ? 1200
                : 1500
            : 1400
          : isSpec
            ? spectatorSpeedRef.current === 'fast'
              ? 1200
              : spectatorSpeedRef.current === 'normal'
                ? 1750
                : 2200
            : 2200;
        const checkBannerDurationMs = isSpec
          ? spectatorSpeedRef.current === 'fast'
            ? 950
            : spectatorSpeedRef.current === 'normal'
              ? 1400
              : 1750
          : 1800;
        const transitionToneForStrip = (
          ev: Omit<TacticalTransitionBannerState, 'id'>,
        ): BoardNoticeState['tone'] => {
          if (ev.kind === 'check_escaped' || ev.kind === 'escaped') {
            return 'emerald';
          }
          if (ev.kind === 'reversal') return 'goldDouble';
          if (ev.kind === 'escalate') return 'amberRed';
          if (ev.kind === 'reestablished') return 'roseCrimson';
          const defenderSide = oppositeSide(ev.attacker);
          if (ev.tier >= 3) {
            return defenderSide === pSide ? 'bottomDangerRed' : 'topChanceGold';
          }
          if (ev.tier === 2) {
            return defenderSide === pSide
              ? 'bottomDangerOrange'
              : 'topChanceEmerald';
          }
          return 'emerald';
        };

        if (isSpec) {
          missedMatePliesRef.current = null;
          const fullAnalysis = liveHudEnabled ? snapshotMateAnalysis : null;
          mateAnalysisRef.current = fullAnalysis;

          const immMate = computedAnalysis.immediateMate;
          recordedImmediateMate = immMate;
          const nextPosKey =
            nextState.history[nextState.history.length - 1]?.posKey ?? '';
          lastDetectedMateRef.current =
            immMate?.hasMate && immMate.attacker === nextState.turn
              ? {posKey: nextPosKey, analysis: immMate}
              : null;

          // Smart chain tracking: clear suppression if the mating chain broke or opposite side gained mate
          const suppressedAttacker = suppressedAutoPauseAttackerRef.current;
          if (suppressedAttacker !== null) {
            if (nextState.turn === suppressedAttacker) {
              if (!immMate?.hasMate || immMate.attacker !== suppressedAttacker) {
                suppressedAutoPauseAttackerRef.current = null;
              }
            } else {
              if (
                !oppNowInCheck ||
                (immMate?.hasMate && immMate.attacker === nextState.turn)
              ) {
                suppressedAutoPauseAttackerRef.current = null;
              }
            }
          }

          const hasImmediateMate = Boolean(
            immMate?.hasMate && immMate.mateInPlies,
          );
          let didAutoPauseOnMate = false;

          if (hasImmediateMate && immMate?.mateInPlies) {
            const attacker = immMate.attacker;
            const plies = immMate.mateInPlies;
            // Trigger auto-pause ONLY on genuine mate entry via threat transition (never on unbroken continuation or escape!)
            const isGenuineMateTransition =
              tacticalTransition !== null &&
              tacticalTransition.kind !== 'escaped' &&
              tacticalTransition.kind !== 'check_escaped' &&
              tacticalTransition.tier === 4 &&
              tacticalTransition.attacker === attacker;
            const shouldAutoPause =
              pauseOnMateRef.current &&
              !spectatorPausedRef.current &&
              (autonomousBanner !== null ||
                (isGenuineMateTransition &&
                  suppressedAutoPauseAttackerRef.current !== attacker));

            if (shouldAutoPause) {
              didAutoPauseOnMate = true;
              spectatorPausedRef.current = true;
              setSpectatorPaused(true);
              aiThinkingRef.current = false;
              aiTimerRef.current = 0;

              const reason: SpectatorMatePauseReason = {
                attacker,
                mateInPlies: plies,
                firstMove: immMate.firstMove,
                moveCount: nextState.moveCount,
                autoPaused: true,
              };
              spectatorPauseReasonRef.current = reason;
              setSpectatorPauseReason(reason);

              if (autonomousBanner) {
                showTacticalBanner(autonomousBanner, 2600);
              } else if (tacticalTransition) {
                showTacticalBanner(tacticalTransition, 2300);
              }
              const mateTargetKing = oppositeSide(attacker);
              showCallout(
                '詰み筋検出で一時停止',
                mateTargetKing === pSide ? 'bottomDangerRed' : 'topChanceGold',
                `${formatSideMark(attacker)} ${plies}手詰あり！（${formatSideMark(mateTargetKing)}玉 ${plies}手詰の危機）`,
                2.4,
                false,
                'top',
              );
              if (!isPromotion && !oppNowInCheck) {
                gameAudio.playConfirmSelect();
              }
            } else if (spectatorPausedRef.current) {
              // Stepped 1 move while already paused into a forced mate position
              const reason: SpectatorMatePauseReason = {
                attacker,
                mateInPlies: plies,
                firstMove: immMate.firstMove,
                moveCount: nextState.moveCount,
                autoPaused: false,
              };
              spectatorPauseReasonRef.current = reason;
              setSpectatorPauseReason(reason);
            } else {
              spectatorPauseReasonRef.current = null;
              setSpectatorPauseReason(null);
            }
          } else {
            if (spectatorPauseReasonRef.current !== null) {
              spectatorPauseReasonRef.current = null;
              setSpectatorPauseReason(null);
            }
          }

          if (!didAutoPauseOnMate) {
            const activeSide = nextState.turn;
            const prevMover = oppositeSide(activeSide);
            if (autonomousBanner) {
              if (
                pauseOnMateRef.current &&
                !spectatorPausedRef.current &&
                autonomousMateDiscovery
              ) {
                spectatorPausedRef.current = true;
                setSpectatorPaused(true);
                aiThinkingRef.current = false;
                aiTimerRef.current = 0;
              }
              showTacticalBanner(autonomousBanner, 2600);
              showCallout(
                autonomousBanner.headline,
                'goldDouble',
                autonomousBanner.sublabel,
                2.6,
                false,
                'top',
              );
              if (!isPromotion && !oppNowInCheck) {
                gameAudio.playConfirmSelect();
              }
            } else if (fullAnalysis) {
              const noticeDurSec = transitionDurationMs / 1000;
              if (tacticalTransition) {
                showTacticalBanner(tacticalTransition, transitionDurationMs);
                showCallout(
                  tacticalTransition.headline,
                  transitionToneForStrip(tacticalTransition),
                  tacticalTransition.sublabel,
                  noticeDurSec,
                  false,
                  'top',
                );
                if (
                  !isPromotion &&
                  !oppNowInCheck &&
                  tacticalTransition.kind !== 'check_escaped'
                ) {
                  if (tacticalTransition.kind === 'escaped') {
                    gameAudio.playConfirmSelect();
                  } else if (
                    tacticalTransition.kind === 'reversal' ||
                    tacticalTransition.tier === 3
                  ) {
                    gameAudio.playSwordClash();
                  } else {
                    gameAudio.playConfirmSelect();
                  }
                }
              } else if (
                (fullAnalysis.kingThreats[activeSide].kind ===
                  'CHECK_WITH_ESCAPE' ||
                  oppNowInCheck) &&
                !priorContinuity.wasAlreadyInMate[prevMover]
              ) {
                if (liveCheckBanner) {
                  showTacticalBanner(liveCheckBanner, checkBannerDurationMs);
                }
                showCallout(
                  `${formatSideMark(prevMover)} 王手中`,
                  activeSide === pSide
                    ? 'bottomDangerOrange'
                    : 'topChanceEmerald',
                  `${formatSideMark(activeSide)}玉 王手（受け必要）`,
                  spectatorSpeedRef.current === 'fast' ? 1.15 : 1.8,
                  false,
                  'top',
                );
              }
            } else if (
              oppNowInCheck &&
              !priorContinuity.wasAlreadyInMate[prevMover]
            ) {
              if (liveCheckBanner) {
                showTacticalBanner(liveCheckBanner, checkBannerDurationMs);
              }
              showCallout(
                `${formatSideMark(prevMover)} 王手中`,
                activeSide === pSide
                  ? 'bottomDangerOrange'
                  : 'topChanceEmerald',
                `${formatSideMark(activeSide)}玉 王手（受け必要）`,
                spectatorSpeedRef.current === 'fast' ? 0.85 : 1.15,
                false,
                'top',
              );
            }
          }
        } else if (liveHudEnabled) {
          const analysis = snapshotMateAnalysis;
          mateAnalysisRef.current = analysis;
          recordedImmediateMate = analysis.immediateMate;
          const nextPosKey =
            nextState.history[nextState.history.length - 1]?.posKey ?? '';
          lastDetectedMateRef.current =
            analysis.immediateMate.hasMate &&
            analysis.immediateMate.attacker === nextState.turn
              ? {posKey: nextPosKey, analysis: analysis.immediateMate}
              : null;
          {
            const prevImm = prevMate?.immediateMate;
            // Flag missed mate only when unambiguously skipped (non-checking move or missed 1-ply mate)
            if (
              mover === pSide &&
              prevImm?.hasMate &&
              prevImm.attacker === pSide &&
              (!oppNowInCheck || prevImm.mateInPlies === 1)
            ) {
              missedMatePliesRef.current = prevImm.mateInPlies;
            } else {
              missedMatePliesRef.current = null;
            }

            const activeSide = nextState.turn;
            const prevMover = oppositeSide(activeSide);

            if (autonomousBanner) {
              showTacticalBanner(autonomousBanner, 2600);
              showCallout(
                autonomousBanner.headline,
                'goldDouble',
                autonomousBanner.sublabel,
                2.6,
                false,
                'top',
              );
              if (!isPromotion && !oppNowInCheck) {
                gameAudio.playConfirmSelect();
              }
            } else if (tacticalTransition) {
              if (
                tacticalTransition.kind !== 'escaped' &&
                tacticalTransition.kind !== 'check_escaped' &&
                tacticalTransition.tier === 4 &&
                tacticalTransition.attacker === activeSide &&
                prevMover === pSide
              ) {
                // Give human player a calmer ~950ms beat to read the warning before AI moves
                aiExtraPauseForThreat = true;
              }
              showTacticalBanner(tacticalTransition, transitionDurationMs);
              showCallout(
                tacticalTransition.headline,
                transitionToneForStrip(tacticalTransition),
                tacticalTransition.sublabel,
                transitionDurationMs / 1000,
                false,
                'top',
              );
              if (
                !isPromotion &&
                !oppNowInCheck &&
                tacticalTransition.kind !== 'check_escaped'
              ) {
                const humanDefending =
                  oppositeSide(tacticalTransition.attacker) === pSide;
                if (tacticalTransition.kind === 'escaped') {
                  gameAudio.playConfirmSelect();
                } else if (
                  tacticalTransition.kind === 'reversal' ||
                  (humanDefending && tacticalTransition.tier >= 2)
                ) {
                  gameAudio.playSwordClash();
                } else {
                  gameAudio.playConfirmSelect();
                }
              }
            } else if (
              (analysis.kingThreats[activeSide].kind === 'CHECK_WITH_ESCAPE' ||
                oppNowInCheck) &&
              !priorContinuity.wasAlreadyInMate[prevMover]
            ) {
              if (liveCheckBanner) {
                showTacticalBanner(liveCheckBanner, checkBannerDurationMs);
              }
              showCallout(
                `${formatSideMark(prevMover)} 王手中`,
                activeSide === pSide
                  ? 'bottomDangerOrange'
                  : 'topChanceEmerald',
                `${formatSideMark(activeSide)}玉 王手（受け必要）`,
                activeSide === pSide ? 2.4 : 1.8,
                false,
                'top',
              );
            }
          }
        } else {
          mateAnalysisRef.current = null;
          recordedImmediateMate = computedAnalysis.immediateMate;
          lastDetectedMateRef.current =
            computedAnalysis.immediateMate.hasMate &&
            computedAnalysis.immediateMate.attacker === nextState.turn
              ? {
                  posKey:
                    nextState.history[nextState.history.length - 1]?.posKey ??
                    '',
                  analysis: computedAnalysis.immediateMate,
                }
              : null;
          missedMatePliesRef.current = null;
          if (oppNowInCheck) {
            const activeSide = nextState.turn;
            const prevMover = oppositeSide(activeSide);
            if (!priorContinuity.wasAlreadyInMate[prevMover]) {
              if (liveCheckBanner) {
                showTacticalBanner(liveCheckBanner, checkBannerDurationMs);
              }
              showCallout(
                `${formatSideMark(prevMover)} 王手中`,
                activeSide === pSide ? 'bottomDangerOrange' : 'topChanceEmerald',
                `${formatSideMark(activeSide)}玉 王手（受け必要）`,
                2.2,
                false,
                'top',
              );
            }
          }
        }
      } else {
        mateAnalysisRef.current = null;
        lastDetectedMateRef.current = null;
        missedMatePliesRef.current = null;
        if (isSpec) {
          spectatorPauseReasonRef.current = null;
          setSpectatorPauseReason(null);
          suppressedAutoPauseAttackerRef.current = null;
        }
      }

      // Record ongoing ply snapshot with its mate/tsumero analysis for Kifu tags & position review
      if (nextState.resolution.type === 'ONGOING') {
        recordTimelineSnapshot(
          positionTimelineRef.current,
          createTimelineSnapshot(
            nextState,
            snapshotMateAnalysis,
            recordedImmediateMate,
            pSide,
            autonomousMateDiscovery,
            adoptedProposal,
          ),
        );
      }

      // Pre-compute cached Attack & Defense Assist ONCE per turn (reusing BOTH precomputed results!)
      if (nextState.resolution.type === 'ONGOING') {
        refreshDefenseAssist(
          nextState,
          snapshotMateAnalysis,
          precomputedDefenseAssist,
          precomputedAttackAssist,
        );
      } else {
        clearDefenseAssist();
      }

      // Update live move count on gameState
      setGameState((prev) => ({
        ...prev,
        moves: nextState.moveCount,
      }));

      // Schedule next AI turn cleanly
      if (nextState.resolution.type === 'ONGOING') {
        if (isSpec) {
          if (
            !spectatorPausedRef.current &&
            spectatorSpeedRef.current !== 'manual'
          ) {
            aiThinkingRef.current = true;
            aiTimerRef.current =
              SPECTATOR_SPEED_CONFIG[spectatorSpeedRef.current].delayMs / 1000;
          } else {
            aiThinkingRef.current = false;
            aiTimerRef.current = 0;
          }
        } else if (nextState.turn !== pSide) {
          aiThinkingRef.current = true;
          const baseDelaySec = getConfig('aiThinkDelayMs') / 1000;
          aiTimerRef.current = aiExtraPauseForThreat
            ? Math.max(baseDelaySec, 0.95)
            : baseDelaySec;
        } else {
          aiThinkingRef.current = false;
          aiTimerRef.current = 0;
        }
      } else {
        aiThinkingRef.current = false;
        aiTimerRef.current = 0;
      }

      syncHudFromEngine();
    },
    [
      clearDefenseAssist,
      clearSelection,
      clearTacticalBanner,
      finalizeMatch,
      refreshDefenseAssist,
      showCallout,
      showTacticalBanner,
      spawnParticles,
      syncHudFromEngine,
    ],
  );

  // --- EXECUTE ONE AI TURN ASYNC WITH TIME-SLICING & CANCELLATION GUARD ---
  const executeCurrentAIMove = useCallback(
    (allowWhilePaused = false) => {
      if (aiSearchingRef.current) return;
      const st = shogiRef.current;
      if (st.resolution.type !== 'ONGOING') return;
      const isSpec = matchModeRef.current === 'ai_vs_ai';
      const activeSide = st.turn;
      const contOpp = !isSpec ? continuedOpponentAiRef.current : null;
      const activeDiff = isSpec
        ? activeSide === 'SENTE'
          ? senteAiDiffRef.current
          : goteAiDiffRef.current
        : contOpp
          ? contOpp.difficulty
          : difficultyRef.current;

      const curSettings = aiSettingsRef.current;
      const activeStyle: AIStyle = isSpec
        ? activeSide === 'SENTE'
          ? curSettings.spectatorSenteStyle
          : curSettings.spectatorGoteStyle
        : contOpp
          ? contOpp.style
          : curSettings.aiStyle;

      const activeDefenseTactic: ConcreteAIDefenseTactic = isSpec
        ? activeSide === 'SENTE'
          ? curSettings.spectatorSenteDefense
          : curSettings.spectatorGoteDefense
        : contOpp
          ? contOpp.defenseTactic
          : curSettings.aiDefenseTactic;

      const activeTacticalBias: AITacticalFocus = isSpec
        ? activeSide === 'SENTE'
          ? curSettings.spectatorSenteTacticalBias
          : curSettings.spectatorGoteTacticalBias
        : contOpp
          ? contOpp.tacticalBias
          : curSettings.tacticalBias;

      const activeThinkingMode: AIThinkingMode = isSpec
        ? activeSide === 'SENTE'
          ? curSettings.spectatorSenteThinkingMode
          : curSettings.spectatorGoteThinkingMode
        : contOpp
          ? contOpp.thinkingMode
          : curSettings.thinkingMode;

      // Shared official 27-point AI Nyugyoku Declaration resolution (both 人 vs AI & AI vs AI 観戦)
      const resolveAiNyugyokuWin = (targetState: ShogiState) => {
        const nyu = evaluateNyugyoku(targetState, activeSide);
        const sideAiName = activeSide === 'SENTE' ? '▲先手AI' : '△後手AI';
        const announceText = `${sideAiName}が入玉宣言（27点法）で勝利！`;
        const winnerLabel = formatAiLabel(
          activeSide,
          activeDiff,
          true,
          activeStyle,
          activeDefenseTactic,
          activeTacticalBias,
        );

        aiThinkingRef.current = false;
        aiTimerRef.current = 0;
        shogiRef.current = {
          ...targetState,
          resolution: {type: 'WIN', winner: activeSide, reason: 'NYUGYOKU'},
        };
        gameAudio.playLevelUpStinger();

        if (isSpec) {
          showCallout(
            '入玉宣言勝ち',
            'gold',
            `${announceText}（${nyu.points}点）`,
            2.45,
            true,
          );
          finalizeMatch(
            'WIN',
            '入玉宣言勝ち（27点法）',
            `${winnerLabel}が敵陣内${nyu.piecesInZone}枚・計${nyu.points}点（基準${nyu.requiredPoints}点）で入玉宣言（トライ勝利）を達成しました。`,
            `入玉宣言勝ち・${sideAiName}の勝利`,
            {winnerSide: activeSide},
          );
        } else {
          showCallout(
            '入玉宣言 — 敗北',
            'vermilion',
            `${announceText}（${nyu.points}点）`,
            2.45,
            true,
          );
          finalizeMatch(
            'LOSS',
            '入玉宣言勝ち（27点法・AI勝利）',
            `${sideAiName}が敵陣内${nyu.piecesInZone}枚・計${nyu.points}点（基準${nyu.requiredPoints}点）の公式条件を満たし入玉宣言（トライ勝利）しました。`,
            '入玉宣言勝ち・AIの勝利',
            {winnerSide: activeSide},
          );
        }
      };

      // Fix 4: Check Official 27-Point Nyugyoku Declaration BEFORE invoking AI search
      // (already respects Spectator speed & pause beat because executeCurrentAIMove fires after aiTimerRef!)
      if (canDeclareNyugyoku(st, activeSide)) {
        resolveAiNyugyokuWin(st);
        return;
      }

      const engineOptions: AIEngineOptions = {
        style: activeStyle,
        defenseTactic: activeDefenseTactic,
        tacticalBias: activeTacticalBias,
        thinkingMode: activeThinkingMode,
        useOpeningBook: curSettings.useOpeningBook,
        useEnhancedSearch: curSettings.useEnhancedSearch,
        useEndgameSpecialty: curSettings.useEndgameSpecialty,
        thinkMode: curSettings.aiThinkMode,
      };

      const currentPosKey = st.history[st.history.length - 1]?.posKey ?? '';
      const cachedMate =
        lastDetectedMateRef.current &&
        lastDetectedMateRef.current.posKey === currentPosKey &&
        lastDetectedMateRef.current.analysis.attacker === activeSide
          ? lastDetectedMateRef.current.analysis
          : null;
      // Single-Brain Integration: pass the EXACT already-computed PositionEndgameAnalysis
      // (with embedded Attack & Defense Assist candidates) directly into AI thinking!
      const rawCurrentAnalysis =
        mateAnalysisRef.current ??
        positionTimelineRef.current[st.moveCount]?.mateAnalysis ??
        null;
      const activeSideAttackAssist =
        attackAssistBySideRef.current[activeSide]?.active &&
        !attackAssistBySideRef.current[activeSide]?.isUndefendedThreat &&
        attackAssistBySideRef.current[activeSide]?.attackerSide === activeSide
          ? attackAssistBySideRef.current[activeSide]
          : null;
      const activeSideDefenseAssist =
        defenseAssistRef.current?.active &&
        defenseAssistRef.current.defenderSide === activeSide
          ? defenseAssistRef.current
          : null;
      const sharedPositionAnalysis: PositionEndgameAnalysis | null =
        rawCurrentAnalysis
          ? attachTacticalCandidatesToAnalysis(
              rawCurrentAnalysis,
              activeSide,
              activeSideAttackAssist,
              extractSharedDefenseCandidates(activeSideDefenseAssist),
            )
          : null;
      const cachedAnalysis =
        sharedPositionAnalysis &&
        sharedPositionAnalysis.immediateMate.attacker === activeSide
          ? sharedPositionAnalysis
          : null;

      // Pass full 40-ply recent move history & position keys so shogiAI.ts can break repetition loops cleanly
      const recentMoves = st.kifu.slice(-40).map((entry) => entry.move);
      const recentPositionKeys = st.history.slice(-40).map((rec) => rec.posKey);
      let lastOwnMove: ShogiMove | null = null;
      for (let i = st.kifu.length - 1; i >= 0; i--) {
        if (st.kifu[i].side === activeSide) {
          lastOwnMove = st.kifu[i].move;
          break;
        }
      }

      const searchId = ++aiSearchIdRef.current;
      aiSearchingRef.current = true;
      aiThinkingRef.current = true;
      aiTimerRef.current = 0;

      const snapshotState = cloneState(st);
      const isSearchCancelled = () =>
        aiSearchIdRef.current !== searchId ||
        gameStateRef.current.status !== 'PLAYING' ||
        reviewPlyIndexRef.current !== null ||
        isGameMenuOpenRef.current ||
        (isSpec && spectatorPausedRef.current && !allowWhilePaused);

      void chooseAIMoveAsync(
        snapshotState,
        activeDiff,
        isSpec ? false : assistOnRef.current,
        {
          knownMate: cachedMate,
          knownAnalysis: cachedAnalysis,
          sharedAnalysis: sharedPositionAnalysis,
          sharedAttackAssist: activeSideAttackAssist,
          sharedDefenseAssist: activeSideDefenseAssist,
          engineOptions,
          maximConfig: maximConfigRef.current,
          recentMoves,
          lastOwnMove,
          recentPositionKeys,
          skipResignTracking: resignSuppressedThisGameRef.current,
          isCancelled: isSearchCancelled,
        },
      )
        .then((decision) => {
          if (aiSearchIdRef.current !== searchId) return;
          aiSearchingRef.current = false;
          if (!decision || isSearchCancelled()) return;

          const liveState = shogiRef.current;
          if (
            liveState.resolution.type !== 'ONGOING' ||
            liveState.turn !== activeSide ||
            liveState.moveCount !== snapshotState.moveCount
          ) {
            return;
          }

          aiThinkingRef.current = false;
          aiTimerRef.current = 0;

          const shouldGracefullyResign =
            decision.action === 'RESIGN' ||
            (!resignSuppressedThisGameRef.current &&
              aiSettingsRef.current.aiResignEnabled &&
              decision.shouldResign === true);

          if (shouldGracefullyResign) {
            const winner = oppositeSide(activeSide);
            const loserMark = formatSideMark(activeSide);
            const winnerMark = formatSideMark(winner);
            const aiReasonInfo = decision.resignReason ?? {
              code: 'hopeless_deficit' as ResignReasonCode,
              shortLabel: '大差敗勢・攻め筋なし',
              detail:
                '攻めの手掛かりが消え、逆転の見込みがない大差敗勢のため投了',
            };
            const diagnosis = buildResignDiagnosis(
              liveState,
              activeSide,
              aiReasonInfo.code,
              kifuMetaRef.current.tagsByPly,
              mateStartInfoRef.current?.ply ?? null,
            );
            const nextResignReason: ResignReasonState = {
              shortLabel: aiReasonInfo.shortLabel,
              detail: aiReasonInfo.detail,
              resignedSide: activeSide,
              isHumanResign: false,
              code: aiReasonInfo.code,
              summaryLine: aiReasonInfo.summaryLine ?? diagnosis.summaryLine,
              quoteLine: aiReasonInfo.quoteLine ?? diagnosis.quoteLine,
              chips: aiReasonInfo.chips ?? diagnosis.chips,
              turningPoints:
                aiReasonInfo.turningPoints ?? diagnosis.turningPoints,
            };
            resignReasonRef.current = nextResignReason;
            setResignReason(nextResignReason);
            activeResignChipIdRef.current = null;
            setActiveResignChipId(null);
            const resignSummaryDetail = `まで${liveState.moveCount}手で${winnerMark}の勝ち（投了：${aiReasonInfo.shortLabel}）`;
            shogiRef.current = {
              ...liveState,
              resolution: {type: 'WIN', winner, reason: 'RESIGN'},
            };
            showCallout(
              `${loserMark} 投了`,
              'gold',
              `${aiReasonInfo.shortLabel}・${winnerMark}の勝ち`,
              2.35,
              true,
            );
            finalizeMatch(
              'WIN',
              `投了（${aiReasonInfo.shortLabel}）`,
              resignSummaryDetail,
              `${winnerMark}の勝ち（投了：${aiReasonInfo.shortLabel}）`,
              {winnerSide: winner},
            );
          } else if (decision.action === 'MOVE' && decision.move) {
            commitMove(
              decision.move,
              decision.autonomousMateDiscovery ?? null,
              decision.adoptedProposal ?? null,
            );
          } else if (decision.action === 'NYUGYOKU') {
            resolveAiNyugyokuWin(liveState);
          }
        })
        .catch(() => {
          if (aiSearchIdRef.current === searchId) {
            aiSearchingRef.current = false;
            aiThinkingRef.current = false;
          }
        });
    },
    [commitMove, finalizeMatch, showCallout],
  );

  // --- SPECTATOR PLAYBACK CONTROLS ---
  const handleToggleSpectatorPause = useCallback(() => {
    if (
      matchModeRef.current !== 'ai_vs_ai' ||
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef()
    ) {
      return;
    }
    const nextPaused = !spectatorPausedRef.current;
    spectatorPausedRef.current = nextPaused;
    setSpectatorPaused(nextPaused);
    if (nextPaused) {
      // Cancel any pending or in-flight async AI search cleanly while paused
      cancelPendingAISearch();
      aiThinkingRef.current = false;
      aiTimerRef.current = 0;
    } else {
      // If resuming from a forced-mate pause, let this attacker's ongoing mating chain play out smoothly
      if (spectatorPauseReasonRef.current) {
        suppressedAutoPauseAttackerRef.current =
          spectatorPauseReasonRef.current.attacker;
      }
      spectatorPauseReasonRef.current = null;
      setSpectatorPauseReason(null);
      showSpectatorMatePreviewRef.current = false;
      setShowSpectatorMatePreview(false);
      hintMoveRef.current = null;
      hintKindRef.current = null;
      hintMatePliesRef.current = null;
      hintOwnerSideRef.current = null;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;

      if (shogiRef.current.resolution.type === 'ONGOING') {
        if (spectatorSpeedRef.current === 'manual') {
          aiThinkingRef.current = false;
          aiTimerRef.current = 0;
        } else {
          aiThinkingRef.current = true;
          aiTimerRef.current = Math.min(
            0.45,
            SPECTATOR_SPEED_CONFIG[spectatorSpeedRef.current].delayMs / 1000,
          );
        }
      }
    }
    gameAudio.playCrispClick();
    syncHudFromEngine();
  }, [cancelPendingAISearch, syncHudFromEngine]);

  const handleSetPauseOnMate = useCallback((enabled: boolean) => {
    pauseOnMateRef.current = enabled;
    setPauseOnMate(enabled);
    savePauseOnMate(enabled);
    suppressedAutoPauseAttackerRef.current = null;
    gameAudio.playCrispClick();
  }, []);

  const handleTogglePauseOnMate = useCallback(() => {
    handleSetPauseOnMate(!pauseOnMateRef.current);
  }, [handleSetPauseOnMate]);

  const handleToggleSpectatorMatePreview = useCallback(() => {
    const reason = spectatorPauseReasonRef.current;
    if (!reason || !reason.firstMove) {
      gameAudio.playErrorBuzz();
      return;
    }
    const next = !showSpectatorMatePreviewRef.current;
    showSpectatorMatePreviewRef.current = next;
    setShowSpectatorMatePreview(next);
    if (next) {
      hintMoveRef.current = reason.firstMove;
      hintOwnerSideRef.current = reason.attacker;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      hintKindRef.current = 'MATE';
      hintMatePliesRef.current = reason.mateInPlies;
      syncHandUiMirror();
      gameAudio.playConfirmSelect();
    } else {
      clearHintPreview();
      gameAudio.playCrispClick();
    }
  }, [syncHandUiMirror]);

  const manualHoldTimeoutRef = useRef<number | null>(null);
  const manualHoldIntervalRef = useRef<number | null>(null);

  const stopManualHoldRepeat = useCallback(() => {
    if (manualHoldTimeoutRef.current !== null) {
      window.clearTimeout(manualHoldTimeoutRef.current);
      manualHoldTimeoutRef.current = null;
    }
    if (manualHoldIntervalRef.current !== null) {
      window.clearInterval(manualHoldIntervalRef.current);
      manualHoldIntervalRef.current = null;
    }
  }, []);

  useEffect(() => {
    const onStopHold = () => stopManualHoldRepeat();
    window.addEventListener('pointerup', onStopHold, true);
    window.addEventListener('pointercancel', onStopHold, true);
    window.addEventListener('blur', onStopHold);
    return () => {
      window.removeEventListener('pointerup', onStopHold, true);
      window.removeEventListener('pointercancel', onStopHold, true);
      window.removeEventListener('blur', onStopHold);
      stopManualHoldRepeat();
    };
  }, [stopManualHoldRepeat]);

  const handleSpectatorStep = useCallback(() => {
    if (
      matchModeRef.current !== 'ai_vs_ai' ||
      (!spectatorPausedRef.current &&
        spectatorSpeedRef.current !== 'manual') ||
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef() ||
      shogiRef.current.resolution.type !== 'ONGOING'
    ) {
      return;
    }
    if (aiSearchingRef.current) return;
    aiThinkingRef.current = false;
    aiTimerRef.current = 0;
    executeCurrentAIMove(true);
  }, [executeCurrentAIMove]);

  const handleChangeSpectatorSpeed = useCallback((speed: SpectatorSpeed) => {
    const prevSpeed = spectatorSpeedRef.current;
    if (speed !== 'manual') {
      lastAutoSpectatorSpeedRef.current = speed;
    }
    spectatorSpeedRef.current = speed;
    setSpectatorSpeed(speed);
    if (matchModeRef.current === 'ai_vs_ai') {
      if (speed === 'manual') {
        // 手動送りへ切替：自動進行タイマーを止めて現在の盤面・解説をじっくり読めるようにする
        stopManualHoldRepeat();
        aiThinkingRef.current = false;
        aiTimerRef.current = 0;
      } else if (!spectatorPausedRef.current) {
        stopManualHoldRepeat();
        const targetSec = SPECTATOR_SPEED_CONFIG[speed].delayMs / 1000;
        if (
          prevSpeed === 'manual' &&
          gameStateRef.current.status === 'PLAYING' &&
          reviewPlyIndexRef.current === null &&
          shogiRef.current.resolution.type === 'ONGOING' &&
          !aiSearchingRef.current
        ) {
          aiThinkingRef.current = true;
          aiTimerRef.current = targetSec;
        } else if (aiThinkingRef.current) {
          aiTimerRef.current = Math.min(aiTimerRef.current, targetSec);
        }
      }
    }
    gameAudio.playCrispClick();
  }, [stopManualHoldRepeat]);

  const handleToggleManualSpectatorMode = useCallback(() => {
    if (spectatorSpeedRef.current === 'manual') {
      handleChangeSpectatorSpeed(lastAutoSpectatorSpeedRef.current);
    } else {
      handleChangeSpectatorSpeed('manual');
    }
  }, [handleChangeSpectatorSpeed]);

  const handleFlipBoard = useCallback(() => {
    const nextFlipped = !isBoardFlippedRef.current;
    isBoardFlippedRef.current = nextFlipped;
    setIsBoardFlipped(nextFlipped);
    // Cancel any in-flight kifu preview / piece slide so it snaps cleanly to flipped coordinates
    cancelKifuJumpSequence(true);
    gameAudio.playCrispClick();
    syncHudFromEngine();
  }, [cancelKifuJumpSequence, syncHudFromEngine]);

  // --- NYUGYOKU DECLARATION (入玉宣言法) ---
  const handleDeclareNyugyoku = useCallback(() => {
    if (
      matchModeRef.current === 'ai_vs_ai' ||
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef()
    ) {
      return;
    }
    const st = shogiRef.current;
    const pSide = playerSideRef.current;
    const nyu = evaluateNyugyoku(st, pSide);
    if (!nyu.eligible) {
      gameAudio.playErrorBuzz();
      return;
    }
    cancelPendingAISearch();
    shogiRef.current = {
      ...st,
      resolution: {type: 'WIN', winner: pSide, reason: 'NYUGYOKU'},
    };
    gameAudio.playLevelUpStinger();
    showCallout(
      '入玉宣言 — 勝利',
      'gold',
      `${nyu.points}点達成・公式勝利`,
      2.25,
      true,
    );
    finalizeMatch(
      'WIN',
      '入玉宣言勝ち（27点法）',
      `敵陣内${nyu.piecesInZone}枚・計${nyu.points}点の公式条件を満たし勝利宣言しました！`,
      '入玉宣言・あなたの勝利',
    );
  }, [finalizeMatch, showCallout]);

  // --- UNDO (待った) ---
  const handleUndo = useCallback(() => {
    if (!getConfig('enableUndo') || matchModeRef.current === 'ai_vs_ai') return;
    if (
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef() ||
      furigomaRef.current?.active
    ) {
      return;
    }
    if (
      aiThinkingRef.current ||
      aiSearchingRef.current ||
      undoStackRef.current.length === 0
    ) {
      gameAudio.playErrorBuzz();
      return;
    }
    cancelPendingAISearch();
    cancelKifuJumpSequence(true);
    resetKingCommanderHistory();
    resignReasonRef.current = null;
    setResignReason(null);
    const prevSnapshot = undoStackRef.current.pop();
    if (!prevSnapshot) return;
    shogiRef.current = prevSnapshot;
    moveAnimRef.current = null;
    hintMoveRef.current = null;
    hintKindRef.current = null;
    hintMatePliesRef.current = null;
    hintOwnerSideRef.current = null;
    hintFollowUpMoveRef.current = null;
    hintIsUndefendedThreatRef.current = false;
    missedMatePliesRef.current = null;
    suppressedAutoPauseAttackerRef.current = null;
    const prevUndoAnalysis =
      prevSnapshot.moveCount > 0
        ? (positionTimelineRef.current[prevSnapshot.moveCount - 1]
            ?.mateAnalysis ?? null)
        : null;
    let restoredAnalysis: MateTsumeroAnalysis | null =
      prevSnapshot.resolution.type === 'ONGOING'
        ? analyzeEndgamePosition(prevSnapshot, playerSideRef.current, {
            prevAnalysis: prevUndoAnalysis,
            lastMove: prevSnapshot.lastMove,
          })
        : null;
    reviewDefenseAssistCacheRef.current.clear();
    clearTacticalBanner();
    clearBoardNotice();
    clearSelection();
    const undoAtkRes =
      prevSnapshot.resolution.type === 'ONGOING'
        ? analyzeAttackAssist(
            prevSnapshot.board,
            prevSnapshot.hands,
            prevSnapshot.turn,
            3,
            {knownAnalysis: restoredAnalysis, budgetMs: 32},
          )
        : null;
    const {defRes: undoDefRes} = refreshDefenseAssist(
      prevSnapshot,
      restoredAnalysis,
      undefined,
      undoAtkRes,
    );
    restoredAnalysis = reconcileAnalysisWithDefenseAssist(
      restoredAnalysis,
      undoDefRes,
      playerSideRef.current,
    );
    restoredAnalysis = reconcileAnalysisWithAttackAssist(
      restoredAnalysis,
      undoAtkRes,
      playerSideRef.current,
    );
    if (mateCheckEnabledRef.current && restoredAnalysis) {
      mateAnalysisRef.current = restoredAnalysis;
    } else {
      mateAnalysisRef.current = null;
    }
    const prevPosKey =
      prevSnapshot.history[prevSnapshot.history.length - 1]?.posKey ?? '';
    lastDetectedMateRef.current =
      restoredAnalysis?.immediateMate.hasMate &&
      restoredAnalysis.immediateMate.attacker === prevSnapshot.turn
        ? {posKey: prevPosKey, analysis: restoredAnalysis.immediateMate}
        : null;

    // Keep per-ply timeline synchronized after Undo
    const truncated = positionTimelineRef.current.slice(
      0,
      prevSnapshot.moveCount + 1,
    );
    if (truncated.length === prevSnapshot.moveCount + 1) {
      const prevTailProp = truncated[truncated.length - 1]?.adoptedProposal ?? null;
      truncated[truncated.length - 1] = createTimelineSnapshot(
        prevSnapshot,
        restoredAnalysis,
        restoredAnalysis?.immediateMate ?? null,
        playerSideRef.current,
        null,
        prevTailProp,
      );
      positionTimelineRef.current = truncated;
    }
    const restoredProposals = getLatestAdoptedProposalsUpToPly(
      positionTimelineRef.current,
      prevSnapshot.moveCount,
    );
    lastAdoptedProposalRef.current = restoredProposals;
    setLastAdoptedProposal(restoredProposals);
    gameAudio.playCrispClick();
    showCallout('待った', 'sumi', '一手前へ戻しました', 0.9);
    setGameState((prev) => ({...prev, moves: prevSnapshot.moveCount}));
    syncHudFromEngine();
  }, [
    cancelKifuJumpSequence,
    clearBoardNotice,
    clearSelection,
    clearTacticalBanner,
    refreshDefenseAssist,
    showCallout,
    syncHudFromEngine,
  ]);

  // --- HINT (ヒント) ---
  const handleHint = useCallback(() => {
    if (
      matchModeRef.current === 'ai_vs_ai' ||
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef() ||
      furigomaRef.current?.active ||
      aiThinkingRef.current
    ) {
      return;
    }
    const st = shogiRef.current;
    if (st.turn !== playerSideRef.current || st.resolution.type !== 'ONGOING') {
      return;
    }
    const cachedAnalysis = mateAnalysisRef.current;
    const cachedImm = cachedAnalysis?.immediateMate;
    if (
      cachedImm?.hasMate &&
      cachedImm.attacker === playerSideRef.current &&
      cachedImm.firstMove &&
      cachedImm.mateInPlies
    ) {
      const kifuLabel = formatKifuNotation(st, cachedImm.firstMove, st.turn);
      const reason = describeMoveReason(
        st.board,
        st.hands,
        st.turn,
        cachedImm.firstMove,
        'hint',
        {
          attackLevel: 'mate',
          isImmediateCheckmate: cachedImm.mateInPlies === 1,
        },
      );
      hintMoveRef.current = cachedImm.firstMove;
      hintOwnerSideRef.current = st.turn;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      hintKindRef.current = 'MATE';
      hintMatePliesRef.current = cachedImm.mateInPlies;
      syncHandUiMirror();
      gameAudio.playConfirmSelect();
      showCallout(
        `ヒント（${cachedImm.mateInPlies}手詰）`,
        'emerald',
        `${kifuLabel}（${reason}）`,
        3.2,
        false,
        'top',
      );
      return;
    }

    const {
      move: best,
      kind,
      mateInPlies,
      reason: hintReason,
    } = computeHintMove(st, cachedAnalysis);
    if (best) {
      const kifuLabel = formatKifuNotation(st, best, st.turn);
      const reasonText =
        hintReason ??
        describeMoveReason(st.board, st.hands, st.turn, best, 'hint');
      hintMoveRef.current = best;
      hintOwnerSideRef.current = st.turn;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      hintKindRef.current = kind;
      hintMatePliesRef.current = mateInPlies;
      syncHandUiMirror();
      gameAudio.playConfirmSelect();
      if (kind === 'MATE' && mateInPlies) {
        showCallout(
          `ヒント（${mateInPlies}手詰）`,
          'emerald',
          `${kifuLabel}（${reasonText}）`,
          3.2,
          false,
          'top',
        );
      } else if (kind === 'TSUMERO_NOGARE') {
        showCallout(
          'ヒント（逆転攻防）',
          'goldDouble',
          `${kifuLabel}（${reasonText}）`,
          3.4,
          false,
          'top',
        );
      } else if (kind === 'CHECK_DEFENSE') {
        showCallout(
          'ヒント（王手受け）',
          'amberRed',
          `${kifuLabel}（${reasonText}）`,
          3.2,
          false,
          'top',
        );
      } else if (kind === 'TSUMERO_DEFENSE') {
        showCallout(
          'ヒント（詰めろ受け）',
          'amberRed',
          `${kifuLabel}（${reasonText}）`,
          3.2,
          false,
          'top',
        );
      } else {
        showCallout(
          'ヒント：',
          'gold',
          `${kifuLabel}（${reasonText}）`,
          3.0,
          false,
          'top',
        );
      }
    } else {
      gameAudio.playErrorBuzz();
    }
  }, [showCallout, syncHandUiMirror]);

  // --- RESIGN (投了) ---
  const handleResign = useCallback(() => {
    if (
      matchModeRef.current === 'ai_vs_ai' ||
      gameStateRef.current.status !== 'PLAYING'
    ) {
      return;
    }
    cancelPendingAISearch();
    const pSide = playerSideRef.current;
    const winner = oppositeSide(pSide);
    const loserMark = formatSideMark(pSide);
    const winnerMark = formatSideMark(winner);
    const humanResignReason: ResignReasonState = {
      shortLabel: '自発的投了',
      detail: '投了を選択して終局しました',
      resignedSide: pSide,
      isHumanResign: true,
    };
    resignReasonRef.current = humanResignReason;
    setResignReason(humanResignReason);
    shogiRef.current = {
      ...shogiRef.current,
      resolution: {type: 'WIN', winner, reason: 'RESIGN'},
    };
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsKifuOpen(false);
    setPendingPromotion(null);
    showCallout(
      `${loserMark} 投了`,
      'sumi',
      `${humanResignReason.shortLabel}・${winnerMark}の勝ち`,
      2.2,
      true,
    );
    finalizeMatch(
      'LOSS',
      '投了',
      `まで${shogiRef.current.moveCount}手で${winnerMark}の勝ち（投了）`,
      `${winnerMark}の勝ち（投了）`,
      {winnerSide: winner},
    );
  }, [finalizeMatch, showCallout]);

  // --- START / RESTART RUN (PLAYGROUND SAVE/RESUME CONTRACT) ---
  const startRun = useCallback(
    (level: number, score: number, overrideDiff?: Difficulty) => {
      const clampedLevel = Math.min(Math.max(1, level), TOTAL_LEVELS);
      const activeDiff = overrideDiff ?? difficultyRef.current;
      const syncedLevel = difficultyToLevel(activeDiff);
      const finalLevel = overrideDiff ? syncedLevel : clampedLevel;

      levelStartScoreRef.current = score;
      prevLevelRef.current = finalLevel;
      runWonRef.current = false;

      if (!overrideDiff) {
        const mappedDiff = levelToDifficulty(clampedLevel);
        setDifficulty(mappedDiff);
        difficultyRef.current = mappedDiff;
      }

      // On rematch (もう一局 / 最初からやり直す), re-roll any slot still in おまかせ mode
      if (gameStateRef.current.status !== 'START') {
        rerollAutoTacticsForRematch();
      }

      // Cancel any in-flight async AI search / kifu jump preview and reset all mutable game refs cleanly
      cancelPendingAISearch();
      cancelKifuJumpSequence(true);
      resetKingCommanderHistory();
      const clearedProposals: Record<Side, AdoptedProposalInfo | null> = {
        SENTE: null,
        GOTE: null,
      };
      lastAdoptedProposalRef.current = clearedProposals;
      setLastAdoptedProposal(clearedProposals);
      activeResignChipIdRef.current = null;
      setActiveResignChipId(null);
      resignSuppressedThisGameRef.current = false;
      setResignSuppressedThisGame(false);
      savedResignSnapshotRef.current = null;
      setSavedResignSnapshot(null);
      isSpectatorContinuedRef.current = false;
      continuedOpponentAiRef.current = null;
      shogiRef.current = createInitialState();
      undoStackRef.current = [];
      reviewDefenseAssistCacheRef.current.clear();
      reviewLegalMovesRef.current = [];
      clearSelection();
      hintMoveRef.current = null;
      hintKindRef.current = null;
      hintMatePliesRef.current = null;
      hintOwnerSideRef.current = null;
      hintFollowUpMoveRef.current = null;
      hintIsUndefendedThreatRef.current = false;
      mateAnalysisRef.current = null;
      lastDetectedMateRef.current = null;
      missedMatePliesRef.current = null;
      cursorRef.current = null;
      hoverSquareRef.current = null;
      hoverHandRef.current = null;
      hoverHandSideRef.current = null;
      moveAnimRef.current = null;
      particlesRef.current = [];
      calloutRef.current = null;
      shakeRef.current = {time: 0, mag: 0};
      clocksRef.current = createInitialClocks(timeModeRef.current);
      lastClockKeyRef.current = '';
      setClockMirror({
        SENTE: {...clocksRef.current.SENTE},
        GOTE: {...clocksRef.current.GOTE},
      });
      isBoardFlippedRef.current = false;
      setIsBoardFlipped(false);
      aiThinkingRef.current = false;
      aiTimerRef.current = 0;
      spectatorPausedRef.current = false;
      setSpectatorPaused(false);
      spectatorPauseReasonRef.current = null;
      setSpectatorPauseReason(null);
      showSpectatorMatePreviewRef.current = false;
      setShowSpectatorMatePreview(false);
      suppressedAutoPauseAttackerRef.current = null;

      clearAftermathTimers();
      clearBoardNotice();
      clearTacticalBanner();
      clearDefenseAssist();
      setIsSettingsOpen(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsKifuOpen(false);
      setIsKifuDrawerOpen(false);
      setFocusedKifuPly(null);
      setPendingPromotion(null);
      endSummaryRef.current = null;
      setEndSummary(null);
      resignReasonRef.current = null;
      setResignReason(null);
      isResultModalOpenRef.current = false;
      setIsResultModalOpen(false);
      setAftermathBarVisible(false);
      mateStartInfoRef.current = null;
      setMateStartInfo(null);
      reviewPlyIndexRef.current = null;
      setReviewPlyIndex(null);

      if (matchModeRef.current === 'ai_vs_ai') {
        furigomaRef.current = null;
        playerSideRef.current = 'SENTE';
        if (spectatorSpeedRef.current === 'manual') {
          aiThinkingRef.current = false;
          aiTimerRef.current = 0;
        } else {
          aiThinkingRef.current = true;
          aiTimerRef.current = Math.min(
            0.6,
            SPECTATOR_SPEED_CONFIG[spectatorSpeedRef.current].delayMs / 1000,
          );
        }
        showCallout(
          'AI観戦開始',
          'sumi',
          spectatorSpeedRef.current === 'manual'
            ? '手動送りモード（盤面クリック・Spaceで1手ずつ進行）'
            : `${formatAiLabel('SENTE', senteAiDiffRef.current, true, aiSettingsRef.current.spectatorSenteStyle, aiSettingsRef.current.spectatorSenteDefense)} vs ${formatAiLabel('GOTE', goteAiDiffRef.current, true, aiSettingsRef.current.spectatorGoteStyle, aiSettingsRef.current.spectatorGoteDefense)}`,
          1.2,
        );
      } else {
        // Determine Sente / Gote (or Furigoma animation)
        const tc = turnChoiceRef.current;
        if (tc === 'furigoma') {
          const results = Array.from({length: 5}, () => Math.random() >= 0.5);
          const fuCount = results.filter(Boolean).length;
          const resolvedSide: Side = fuCount >= 3 ? 'SENTE' : 'GOTE';
          playerSideRef.current = resolvedSide;
          furigomaRef.current = {
            active: true,
            elapsed: 0,
            duration: 1.65,
            results,
            resolvedSide,
            completed: false,
          };
          gameAudio.playFootstepWood();
        } else {
          furigomaRef.current = null;
          playerSideRef.current = tc === 'sente' ? 'SENTE' : 'GOTE';
          if (playerSideRef.current === 'GOTE') {
            // AI is Sente and moves first!
            aiThinkingRef.current = true;
            aiTimerRef.current = getConfig('aiThinkDelayMs') / 1000 + 0.15;
          }
          showCallout(
            '対局開始',
            'sumi',
            playerSideRef.current === 'SENTE' ? 'あなたが先手 ▲' : 'あなたが後手 △',
            1.0,
          );
        }
      }

      // Seed ply 0 snapshot after perspective side is resolved
      positionTimelineRef.current = [
        createTimelineSnapshot(shogiRef.current, null, null, playerSideRef.current),
      ];

      setGameState({
        status: 'PLAYING',
        level: finalLevel,
        score,
        moves: 0,
      });

      syncHudFromEngine();

      if (sdk) {
        sdk.startGame();
      }
    },
    [
      cancelKifuJumpSequence,
      cancelPendingAISearch,
      clearAftermathTimers,
      clearBoardNotice,
      clearDefenseAssist,
      clearSelection,
      clearTacticalBanner,
      rerollAutoTacticsForRematch,
      sdk,
      showCallout,
      syncHudFromEngine,
    ],
  );

  // START and TRY AGAIN
  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(
        gameStateRef.current.level,
        levelStartScoreRef.current,
        difficultyRef.current,
      );
    } else {
      startRun(difficultyToLevel(difficultyRef.current), 0, difficultyRef.current);
    }
  }, [persistenceEnabled, startRun]);

  autoStartHandlerRef.current = () => {
    if (gameStateRef.current.status === 'START') {
      initGame();
    }
  };

  // PLAY AGAIN after VICTORY
  const resetGame = useCallback(() => {
    startRun(difficultyToLevel(difficultyRef.current), 0, difficultyRef.current);
  }, [startRun]);

  const handleQuitToMenu = useCallback(() => {
    cancelPendingAISearch();
    cancelKifuJumpSequence(true);
    resetKingCommanderHistory();
    const clearedProposals: Record<Side, AdoptedProposalInfo | null> = {
      SENTE: null,
      GOTE: null,
    };
    lastAdoptedProposalRef.current = clearedProposals;
    setLastAdoptedProposal(clearedProposals);
    activeResignChipIdRef.current = null;
    setActiveResignChipId(null);
    resignSuppressedThisGameRef.current = false;
    setResignSuppressedThisGame(false);
    savedResignSnapshotRef.current = null;
    setSavedResignSnapshot(null);
    isSpectatorContinuedRef.current = false;
    continuedOpponentAiRef.current = null;
    clearAftermathTimers();
    clearBoardNotice();
    clearTacticalBanner();
    clearDefenseAssist();
    setIsSettingsOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsKifuOpen(false);
    setIsKifuDrawerOpen(false);
    setFocusedKifuPly(null);
    isBoardFlippedRef.current = false;
    setIsBoardFlipped(false);
    setPendingPromotion(null);
    endSummaryRef.current = null;
    setEndSummary(null);
    resignReasonRef.current = null;
    setResignReason(null);
    isResultModalOpenRef.current = false;
    setIsResultModalOpen(false);
    setAftermathBarVisible(false);
    mateStartInfoRef.current = null;
    setMateStartInfo(null);
    reviewPlyIndexRef.current = null;
    setReviewPlyIndex(null);
    reviewDefenseAssistCacheRef.current.clear();
    reviewLegalMovesRef.current = [];
    positionTimelineRef.current = [];
    const emptyMeta: KifuMetadata = {
      tagsByPly: {},
      hisshiPlies: [],
      hisshiCyclePlies: [],
      decisiveHisshiPly: null,
      decisiveHisshiDelayingChecks: 0,
      effectiveTsumeroPlies: [],
      tsumeroCyclePlies: [],
      decisiveTsumeroPly: null,
      matePlies: [],
      transitionsByPly: {},
    };
    kifuMetaRef.current = emptyMeta;
    setKifuMeta(emptyMeta);
    spectatorPausedRef.current = false;
    setSpectatorPaused(false);
    spectatorPauseReasonRef.current = null;
    setSpectatorPauseReason(null);
    showSpectatorMatePreviewRef.current = false;
    setShowSpectatorMatePreview(false);
    suppressedAutoPauseAttackerRef.current = null;
    aiThinkingRef.current = false;
    aiTimerRef.current = 0;
    furigomaRef.current = null;
    mateAnalysisRef.current = null;
    lastDetectedMateRef.current = null;
    clearSelection();
    setGameState((prev) => ({...prev, status: 'START'}));
  }, [
    cancelKifuJumpSequence,
    cancelPendingAISearch,
    clearAftermathTimers,
    clearBoardNotice,
    clearDefenseAssist,
    clearSelection,
    clearTacticalBanner,
  ]);

  // --- POSITION REVIEW & MID-GAME SAFE PREVIEW NAVIGATION (詰めろへ / 詰み筋へ / 1手送り・戻し) ---
  const jumpToReviewPly = useCallback(
    (
      targetPly: number | null,
      options?: {
        animateFromPrev?: boolean;
        playStepSound?: boolean;
        closeModals?: boolean;
        soundOverride?: 'confirm' | 'click' | 'wood' | 'none';
        keepPreviewToken?: boolean;
        moveAnimDurationMs?: number;
      },
    ) => {
      if (!options?.keepPreviewToken) {
        cancelKifuJumpSequence(true);
      }
      setFocusedKifuPly(null);
      const timeline = positionTimelineRef.current;
      const isLiveMatch = gameStateRef.current.status === 'PLAYING';
      if (targetPly === null) {
        reviewPlyIndexRef.current = null;
        setReviewPlyIndex(null);
        reviewLegalMovesRef.current = [];
        moveAnimRef.current = null;
        clearBoardNotice();
        clearTacticalBanner();
        clearSelection();
        clearHintPreview();
        hoverSquareRef.current = null;
        hoverHandRef.current = null;
        hoverHandSideRef.current = null;
        if (isLiveMatch) {
          refreshDefenseAssist(shogiRef.current, mateAnalysisRef.current);
        } else {
          clearDefenseAssist();
          if (
            resignReasonRef.current !== null &&
            shogiRef.current.resolution.type === 'WIN' &&
            shogiRef.current.resolution.reason === 'RESIGN'
          ) {
            showTacticalBanner(
              buildResignBanner(
                resignReasonRef.current,
                shogiRef.current.moveCount,
              ),
              null,
            );
          }
        }
        if (options?.soundOverride === 'confirm') {
          gameAudio.playConfirmSelect();
        } else if (options?.soundOverride !== 'none') {
          gameAudio.playCrispClick();
        }
        return;
      }

      if (timeline.length === 0) return;
      const finalPly = timeline.length - 1;
      const clamped = Math.max(0, Math.min(finalPly, targetPly));
      const snap = timeline[clamped];
      if (!snap) return;

      // Clear resignation evidence chip highlight when navigating away from the resignation ply
      if (clamped < finalPly && activeResignChipIdRef.current !== null) {
        activeResignChipIdRef.current = null;
        setActiveResignChipId(null);
      }

      // Cancel any in-flight async AI search immediately when entering Kifu preview
      if (aiSearchingRef.current) {
        cancelPendingAISearch();
        if (isLiveMatch && shogiRef.current.resolution.type === 'ONGOING') {
          aiTimerRef.current = 0.25;
        }
      }

      // Clear any lingering callout banner, selections, and hint preview so reviewed board starts clean & read-only
      calloutRef.current = null;
      clearBoardNotice();
      clearTacticalBanner();
      clearSelection();
      clearHintPreview();
      hoverSquareRef.current = null;
      hoverHandRef.current = null;
      hoverHandSideRef.current = null;
      setPendingPromotion(null);

      if (!isLiveMatch) {
        clearAftermathTimers();
        setAftermathBarVisible(true);
      }
      if (options?.closeModals) {
        setIsKifuOpen(false);
        if (!isLiveMatch) {
          isResultModalOpenRef.current = false;
          setIsResultModalOpen(false);
        }
      }

      // Compute & synchronize dual-side mate/tsumero analysis so canvas cards match the reviewed snapshot
      const mateInfo = mateStartInfoRef.current;
      const isMateStartTarget = mateInfo !== null && clamped === mateInfo.ply;
      const isCheckmateTerminal =
        snap.resolution.type === 'WIN' && snap.resolution.reason === 'CHECKMATE';
      const existingStatusForMateAttacker =
        isMateStartTarget && mateInfo && snap.mateAnalysis
          ? mateInfo.attacker === snap.perspectiveSide
            ? snap.mateAnalysis.playerAttack
            : snap.mateAnalysis.opponentThreat
          : null;
      const needsAnalysisRefresh =
        clamped > 0 &&
        !isCheckmateTerminal &&
        (snap.mateAnalysis === null ||
          (isMateStartTarget &&
            existingStatusForMateAttacker?.kind !== 'FORCED_MATE'));

      if (needsAnalysisRefresh) {
        const tempState: ShogiState = {
          ...buildStateFromSnapshot(snap, shogiRef.current),
          resolution: {type: 'ONGOING'},
        };
        const prevRevAnalysis =
          clamped > 0 ? (timeline[clamped - 1]?.mateAnalysis ?? null) : null;
        const computed = analyzeEndgamePosition(
          tempState,
          playerSideRef.current,
          {
            mateMaxPlies: 5,
            mateMaxTimeMs: isMateStartTarget ? 45 : 24,
            mateMaxNodes: isMateStartTarget ? 14000 : 6000,
            sevenPlyMaxTimeMs: isMateStartTarget ? 20 : 15,
            sevenPlyMaxNodes: isMateStartTarget ? 1100 : 850,
            prevAnalysis: prevRevAnalysis,
            lastMove: snap.lastMove,
          },
        );
        if (isMateStartTarget && mateInfo) {
          const forcedStatus = {
            kind: 'FORCED_MATE' as const,
            plies: mateInfo.mateInPlies,
            keyMove: computed.immediateMate.firstMove ?? mateInfo.firstMove,
          };
          const targetKing = oppositeSide(mateInfo.attacker);
          computed.kingThreats[targetKing] = forcedStatus;
          if (mateInfo.attacker === playerSideRef.current) {
            computed.playerAttack = forcedStatus;
          } else {
            computed.opponentThreat = forcedStatus;
          }
        }
        snap.mateAnalysis = computed;
        if (computed.immediateMate.hasMate || snap.immediateMate === null) {
          snap.immediateMate = computed.immediateMate;
        }
        snap.hasMate = Boolean(snap.immediateMate?.hasMate);
        snap.matePlies = snap.hasMate
          ? (snap.immediateMate?.mateInPlies ?? null)
          : null;
        snap.isHisshi = Boolean(computed.hisshi.isHisshi);
        snap.isTsumeroNogare = Boolean(computed.tsumeroNogare.isTsumeroNogare);
        snap.isTsumero = Boolean(
          computed.tsumero.isTsumero && computed.tsumero.threatMatePlies,
        );
        snap.isNitesuki = Boolean(
          !snap.isHisshi &&
            !snap.isTsumero &&
            !snap.isTsumeroNogare &&
            computed.nitesuki.isNitesuki,
        );
        snap.threatPlies = snap.isTsumero
          ? (computed.tsumero.threatMatePlies ?? null)
          : snap.isNitesuki
            ? (computed.nitesuki.followUpMatePlies ?? null)
            : null;
        snap.perspectiveSide = playerSideRef.current;
        const refreshedMeta = buildKifuMetadata(
          timeline,
          mateStartInfoRef.current,
          shogiRef.current.resolution.type === 'WIN'
            ? shogiRef.current.resolution.winner
            : null,
        );
        kifuMetaRef.current = refreshedMeta;
        setKifuMeta(refreshedMeta);
      }

      // Replay smooth piece slide / drop settle / capture fade / promotion flip animation
      if (options?.animateFromPrev && clamped > 0 && snap.lastMove) {
        const prevSnap = timeline[clamped - 1];
        const move = snap.lastMove;
        const mover = prevSnap.turn;
        const viewBottom = getViewBottomSide();
        const lay = layoutRef.current;
        const toCenter = getSquareCenter(lay, move.toRow, move.toCol, viewBottom);
        let fromX = toCenter.x;
        let fromY = toCenter.y - 22;
        let promotedBefore = false;

        if (move.isDrop) {
          if (lay.boardOnly) {
            fromX =
              mover === viewBottom
                ? lay.boardRect.x + lay.boardRect.w + 18
                : lay.boardRect.x - 18;
            fromY = toCenter.y;
          } else {
            const slots =
              mover === viewBottom ? lay.playerHandSlots : lay.oppHandSlots;
            const slot = slots.find((s) => s.pieceType === move.pieceType);
            if (slot) {
              fromX = slot.x + slot.w / 2;
              fromY = slot.y + slot.h / 2;
            }
          }
        } else if (move.fromRow !== undefined && move.fromCol !== undefined) {
          const fc = getSquareCenter(lay, move.fromRow, move.fromCol, viewBottom);
          fromX = fc.x;
          fromY = fc.y;
          promotedBefore = Boolean(
            prevSnap.board[move.fromRow]?.[move.fromCol]?.promoted,
          );
        }

        const prevTargetCell =
          !move.isDrop ? prevSnap.board[move.toRow]?.[move.toCol] ?? null : null;

        moveAnimRef.current = {
          pieceType: move.pieceType,
          side: mover,
          promotedBefore,
          promotedAfter: promotedBefore || move.promote,
          fromX,
          fromY,
          toX: toCenter.x,
          toY: toCenter.y,
          toRow: move.toRow,
          toCol: move.toCol,
          elapsed: 0,
          duration:
            (options.moveAnimDurationMs ??
              Math.min(getConfig('moveAnimDurationMs'), 160)) / 1000,
          isPromotion: move.promote,
          isCapture: Boolean(move.captured || prevTargetCell),
          isDrop: move.isDrop,
          fromRow: move.fromRow,
          fromCol: move.fromCol,
          capturedPieceType: prevTargetCell?.type ?? move.captured?.type,
          capturedPromoted:
            prevTargetCell?.promoted ?? move.captured?.promoted ?? false,
          capturedSide:
            prevTargetCell?.side ??
            (move.captured ? oppositeSide(mover) : undefined),
        };
      } else {
        moveAnimRef.current = null;
      }

      reviewPlyIndexRef.current = clamped;
      setReviewPlyIndex(clamped);
      refreshReviewDefenseAssist(clamped);

      // Keep the reviewed ply's tactical/status banner persistently visible (`durationMs = null`)
      // throughout Kifu review / playback (both mid-game and post-game), immediately updating on
      // step/jump and clearing immediately on quiet plies!
      if (
        !isLiveMatch &&
        clamped === finalPly &&
        resignReasonRef.current !== null &&
        shogiRef.current.resolution.type === 'WIN' &&
        shogiRef.current.resolution.reason === 'RESIGN'
      ) {
        showTacticalBanner(
          buildResignBanner(resignReasonRef.current, clamped),
          null,
        );
      } else if (clamped > 0) {
        const revTag = kifuMetaRef.current.tagsByPly[clamped] ?? null;
        const revTransition =
          kifuMetaRef.current.transitionsByPly[clamped] ?? null;
        const revKifuEntry = shogiRef.current.kifu[clamped - 1] ?? null;
        const revMover: Side = revKifuEntry?.side ?? oppositeSide(snap.turn);
        const revNotation = revKifuEntry?.notation ?? '';
        const revIsPromotion = Boolean(snap.lastMove?.promote);

        if (
          snap.isCheckmate ||
          revTag?.isCheckmate ||
          (snap.resolution.type === 'WIN' &&
            snap.resolution.reason === 'CHECKMATE')
        ) {
          showTacticalBanner(
            {
              kind: 'checkmate',
              ply: clamped,
              attacker: revMover,
              tier: 4,
              prevTier: 4,
              prevAttacker: revMover,
              matePlies: 0,
              isTsumeroNogare: false,
              badgeText: '詰み',
              headline: `${formatSideMark(revMover)} 詰み（決着）`,
              sublabel: revNotation
                ? `${clamped}手目 ${revNotation}・王将を詰ませる`
                : `${clamped}手目・王将を詰ませる`,
            },
            null,
          );
        } else if (revTag?.autonomousMateDiscovery) {
          showTacticalBanner(
            buildAutonomousMateBanner(
              revMover,
              clamped,
              revTag.autonomousMateDiscovery,
            ),
            null,
          );
        } else if (revTransition) {
          showTacticalBanner(revTransition, null);
        } else if (revTag?.isHisshiContinuation) {
          const hisshiAttacker = revTag.tsumeroAttacker ?? revMover;
          const isOppHisshiCont = hisshiAttacker !== revMover;
          showTacticalBanner(
            {
              kind: 'hisshi_continuation',
              ply: clamped,
              attacker: hisshiAttacker,
              mover: revMover,
              isOpponentThreat: isOppHisshiCont,
              tier: 3,
              prevTier: 3,
              prevAttacker: hisshiAttacker,
              matePlies: revTag.tsumeroPlies ?? null,
              isTsumeroNogare: false,
              badgeText: isOppHisshiCont ? '被・必至継続' : '必至継続',
              headline: isOppHisshiCont
                ? `${formatSideMark(revMover)} 被・必至継続`
                : `${formatSideMark(hisshiAttacker)} 必至継続`,
              sublabel: revTag.hisshiStartPly
                ? `${revTag.hisshiStartPly}手目の${isOppHisshiCont ? `${formatPlainSideName(hisshiAttacker)}の` : ''}必至が継続中`
                : isOppHisshiCont
                  ? `${formatPlainSideName(hisshiAttacker)}の必至が継続中`
                  : '王手回避後も必至が継続中',
            },
            null,
          );
        } else if (
          (revTag?.isCheck || snap.inCheck) &&
          !revTag?.isMateContinuation &&
          !revTag?.hasMate
        ) {
          showTacticalBanner(
            buildCheckBanner(
              revMover,
              snap.turn,
              clamped,
              revNotation,
              revIsPromotion,
            ),
            null,
          );
        } else if (revIsPromotion) {
          showTacticalBanner(
            {
              kind: 'promotion',
              ply: clamped,
              attacker: revMover,
              tier: 0,
              prevTier: 0,
              prevAttacker: null,
              matePlies: null,
              isTsumeroNogare: false,
              badgeText: '成り',
              headline: `${formatSideMark(revMover)} 成り！`,
              sublabel: revNotation
                ? `${clamped}手目 ${revNotation}`
                : `${clamped}手目 成り`,
            },
            null,
          );
        } else {
          clearTacticalBanner();
        }
      } else {
        clearTacticalBanner();
      }

      resetHorizontalScrollLock();

      if (options?.soundOverride === 'confirm') {
        gameAudio.playConfirmSelect();
      } else if (options?.soundOverride === 'wood' || options?.playStepSound) {
        gameAudio.playFootstepWood();
      } else if (options?.soundOverride !== 'none') {
        gameAudio.playCrispClick();
      }
    },
    [
      cancelKifuJumpSequence,
      cancelPendingAISearch,
      clearAftermathTimers,
      clearBoardNotice,
      clearDefenseAssist,
      clearHintPreview,
      clearSelection,
      clearTacticalBanner,
      refreshDefenseAssist,
      refreshReviewDefenseAssist,
      resetHorizontalScrollLock,
      showTacticalBanner,
    ],
  );

  /**
   * Two-Phase Kifu Jump Animation:
   * - Phase 1 (Pre-move preview, targetPly - 1): show board/Komadai from 1 ply before with gentle origin highlight
   *   (on `from` square for board moves, or pulsing mover Komadai badge for drops `打`).
   *   Dwell ~180ms (or ~220ms when dismissing the Result Modal).
   * - Phase 2 (Move animation into targetPly): animate the exact move (~240ms) with source ghost/trail,
   *   capture fade-out, drop settle (`1.28 -> 1.0`, opacity fade-in), promotion flip + gold glint,
   *   and play wood piece sound on landing (respecting mute toggle).
   * - When `skipPreviewIfAlreadyPrev` is true and the board is already showing `targetPly - 1` (e.g. ▶ / ArrowRight),
   *   immediately starts Phase 2 with zero redundant pause.
   * - Respects `prefers-reduced-motion: reduce` and cancels cleanly via monotonic token on any interruption.
   */
  const jumpToPlyWithPreview = useCallback(
    (
      targetPly: number,
      options?: {
        closeModals?: boolean;
        skipPreviewIfAlreadyPrev?: boolean;
        soundOverride?: 'confirm' | 'click' | 'wood' | 'none';
      },
    ) => {
      const timeline = positionTimelineRef.current;
      if (timeline.length === 0) return;

      const finalPly = timeline.length - 1;
      const clamped = Math.max(0, Math.min(finalPly, targetPly));
      const isLiveMatch = gameStateRef.current.status === 'PLAYING';
      const hadOpenResultModal = !isLiveMatch && isResultModalOpenRef.current;
      const currentShownPly =
        previewDisplayPlyRef.current ??
        reviewPlyIndexRef.current ??
        (isLiveMatch ? shogiRef.current.moveCount : finalPly);

      // Always cancel any prior in-flight jump preview timers & animations
      cancelKifuJumpSequence(true);
      const token = kifuJumpTokenRef.current;

      if (options?.closeModals) {
        setIsKifuOpen(false);
        setIsKifuDrawerOpen(false);
        if (!isLiveMatch) {
          isResultModalOpenRef.current = false;
          setIsResultModalOpen(false);
        }
      }

      const targetSnap = timeline[clamped];
      const prevPly = clamped - 1;
      const prevSnap = prevPly >= 0 ? timeline[prevPly] : null;
      const move = targetSnap?.lastMove ?? null;

      // Immediate jump for ply 0 (開始局面), missing move data, or reduced motion preference
      if (
        clamped === 0 ||
        !prevSnap ||
        !move ||
        prefersReducedMotion()
      ) {
        jumpToReviewPly(clamped, {
          animateFromPrev: false,
          closeModals: options?.closeModals,
          soundOverride:
            clamped === 0 ? 'click' : (options?.soundOverride ?? 'wood'),
          keepPreviewToken: true,
        });
        return;
      }

      const isCapture = Boolean(
        !move.isDrop && (move.captured || prevSnap.board[move.toRow]?.[move.toCol]),
      );
      const isPromotion = Boolean(move.promote);

      const triggerLandingFeedback = () => {
        if (kifuJumpTokenRef.current !== token) return;
        kifuLandingTimerRef.current = null;
        if (previewTargetPlyRef.current !== null) {
          previewTargetPlyRef.current = null;
          setPreviewTargetPly(null);
        }

        // Subtle landing glint & tasteful micro-particles
        landingGlintRef.current = {
          row: move.toRow,
          col: move.toCol,
          elapsed: 0,
          duration: isPromotion ? 0.44 : 0.3,
          isPromotion,
          isCapture,
          isDrop: move.isDrop,
        };
        const toPt = getSquareCenter(
          layoutRef.current,
          move.toRow,
          move.toCol,
          getViewBottomSide(),
        );
        if (isPromotion) {
          spawnParticles(toPt.x, toPt.y, 10, [
            '#FACC15',
            '#FEF3C7',
            '#F59E0B',
          ]);
        } else if (isCapture) {
          spawnParticles(toPt.x, toPt.y, 6, ['#D97706', '#FDE68A', '#92400E']);
        }

        // Play wood piece sound variation on landing (respects user's mute toggle inside gameAudio)
        if (options?.soundOverride !== 'none') {
          if (isPromotion) {
            gameAudio.playFootstepWood();
            gameAudio.playConfirmSelect();
          } else if (isCapture) {
            gameAudio.playJumpLandingThud();
          } else {
            gameAudio.playFootstepWood();
          }
        }
      };

      const startPhase2 = () => {
        if (kifuJumpTokenRef.current !== token) return;
        kifuPreviewTimerRef.current = null;

        previewOriginRef.current = null;
        previewDisplayPlyRef.current = null;
        setPreviewDisplayPly(null);
        setPreviewDropUi(null);

        jumpToReviewPly(clamped, {
          animateFromPrev: true,
          moveAnimDurationMs: KIFU_MOVE_ANIM_DURATION_MS,
          keepPreviewToken: true,
          closeModals: false,
          soundOverride: 'none',
        });

        kifuLandingTimerRef.current = window.setTimeout(
          triggerLandingFeedback,
          Math.round(KIFU_MOVE_ANIM_DURATION_MS * 0.9),
        );
      };

      // Stepping forward from targetPly - 1 skips Phase 1 dwell for crisp sequential playback
      if (options?.skipPreviewIfAlreadyPrev && currentShownPly === prevPly) {
        previewTargetPlyRef.current = clamped;
        setPreviewTargetPly(clamped);
        startPhase2();
        return;
      }

      // --- PHASE 1: Show N-1 board & Komadai with gentle origin highlight ---
      if (clamped < finalPly && activeResignChipIdRef.current !== null) {
        activeResignChipIdRef.current = null;
        setActiveResignChipId(null);
      }
      if (aiSearchingRef.current) {
        cancelPendingAISearch();
        if (isLiveMatch && shogiRef.current.resolution.type === 'ONGOING') {
          aiTimerRef.current = 0.25;
        }
      }
      calloutRef.current = null;
      clearBoardNotice();
      clearTacticalBanner();
      clearSelection();
      clearHintPreview();
      hoverSquareRef.current = null;
      hoverHandRef.current = null;
      hoverHandSideRef.current = null;
      setPendingPromotion(null);
      if (!isLiveMatch) {
        clearAftermathTimers();
        setAftermathBarVisible(true);
      }

      setFocusedKifuPly(null);
      previewTargetPlyRef.current = clamped;
      setPreviewTargetPly(clamped);
      previewDisplayPlyRef.current = prevPly;
      setPreviewDisplayPly(prevPly);
      previewOriginRef.current = {
        side: prevSnap.turn,
        isDrop: move.isDrop,
        pieceType: move.pieceType,
        fromRow: move.fromRow,
        fromCol: move.fromCol,
        toRow: move.toRow,
        toCol: move.toCol,
      };
      setPreviewDropUi(
        move.isDrop
          ? {side: prevSnap.turn, pieceType: move.pieceType as HandPieceType}
          : null,
      );
      moveAnimRef.current = null;

      const dwellMs =
        options?.closeModals && hadOpenResultModal
          ? KIFU_PREVIEW_MODAL_DWELL_MS
          : KIFU_PREVIEW_DWELL_MS;

      kifuPreviewTimerRef.current = window.setTimeout(startPhase2, dwellMs);
    },
    [
      cancelKifuJumpSequence,
      cancelPendingAISearch,
      clearAftermathTimers,
      clearBoardNotice,
      clearHintPreview,
      clearSelection,
      clearTacticalBanner,
      jumpToReviewPly,
      spawnParticles,
    ],
  );

  const handleJumpToMateStart = useCallback(() => {
    const matePlies = kifuMetaRef.current.matePlies;
    const target =
      mateStartInfoRef.current?.ply ??
      (matePlies.length > 0 ? matePlies[matePlies.length - 1] : null);
    if (target === null) return;
    jumpToPlyWithPreview(target, {
      closeModals: true,
      soundOverride: 'wood',
    });
  }, [jumpToPlyWithPreview]);

  const handleJumpToHisshi = useCallback(() => {
    const cycle = kifuMetaRef.current.hisshiCyclePlies;
    if (cycle.length === 0) return;
    const cur = previewTargetPlyRef.current ?? reviewPlyIndexRef.current;
    const curIdx = cur !== null ? cycle.indexOf(cur) : -1;
    // First tap from outside distinct chain-start plies ALWAYS jumps strictly to decisiveHisshiPly (cycle[0],
    // the VERY FIRST move of the decisive unbroken Hisshi chain); subsequent taps step through earlier chains.
    const targetPly = curIdx < 0 ? cycle[0] : cycle[(curIdx + 1) % cycle.length];
    jumpToPlyWithPreview(targetPly, {
      closeModals: true,
      soundOverride: 'wood',
    });
  }, [jumpToPlyWithPreview]);

  const handleJumpToTsumero = useCallback(() => {
    const cycle = kifuMetaRef.current.tsumeroCyclePlies;
    if (cycle.length === 0) return;
    const cur = previewTargetPlyRef.current ?? reviewPlyIndexRef.current;
    const curIdx = cur !== null ? cycle.indexOf(cur) : -1;
    // First tap from outside effectiveTsumeroPlies ALWAYS jumps to decisiveTsumeroPly (cycle[0]);
    // subsequent taps step cleanly backward through earlier valid defendable Tsumero plies.
    const targetPly =
      curIdx < 0 ? cycle[0] : cycle[(curIdx + 1) % cycle.length];
    jumpToPlyWithPreview(targetPly, {
      closeModals: true,
      soundOverride: 'wood',
    });
  }, [jumpToPlyWithPreview]);

  const handleReviewStep = useCallback(
    (delta: -1 | 1) => {
      const st = gameStateRef.current.status;
      const isPostGame = st === 'GAME_OVER' || st === 'VICTORY';
      const isLive = st === 'PLAYING';
      if (!isPostGame && !isLive) return;

      const timeline = positionTimelineRef.current;
      if (timeline.length === 0) return;
      const finalPly = timeline.length - 1;
      // Allow clicking ◀ directly from live play to inspect previous ply; ▶ while already live is a no-op
      if (
        isLive &&
        reviewPlyIndexRef.current === null &&
        previewTargetPlyRef.current === null &&
        delta === 1
      ) {
        return;
      }

      const current =
        previewTargetPlyRef.current ?? reviewPlyIndexRef.current ?? finalPly;
      const next = current + delta;
      if (next < 0 || next > finalPly) return;

      if (isPostGame) {
        clearAftermathTimers();
        setAftermathBarVisible(true);
      }
      if (delta === 1) {
        jumpToPlyWithPreview(next, {
          skipPreviewIfAlreadyPrev: true,
          soundOverride: 'wood',
        });
      } else {
        jumpToReviewPly(next, {
          animateFromPrev: false,
          soundOverride: 'click',
        });
      }
    },
    [clearAftermathTimers, jumpToPlyWithPreview, jumpToReviewPly],
  );

  const handleReturnToFinalPly = useCallback(() => {
    const isLive = gameStateRef.current.status === 'PLAYING';
    const finalPly = Math.max(0, positionTimelineRef.current.length - 1);
    if (
      !isLive &&
      finalPly >= 1 &&
      (reviewPlyIndexRef.current !== null ||
        previewDisplayPlyRef.current !== null)
    ) {
      const cur = previewTargetPlyRef.current ?? reviewPlyIndexRef.current;
      if (cur !== null && cur < finalPly) {
        jumpToPlyWithPreview(finalPly, {
          skipPreviewIfAlreadyPrev: true,
          soundOverride: 'wood',
        });
        return;
      }
    }
    jumpToReviewPly(null, {soundOverride: isLive ? 'confirm' : 'click'});
  }, [jumpToPlyWithPreview, jumpToReviewPly]);

  const handleSelectKifuPly = useCallback(
    (ply: number) => {
      jumpToPlyWithPreview(ply, {
        closeModals: true,
        soundOverride: 'wood',
      });
    },
    [jumpToPlyWithPreview],
  );

  // --- RESIGNATION REVIEW FEATURES B, D, E ---
  const handleClearResignChip = useCallback(() => {
    activeResignChipIdRef.current = null;
    setActiveResignChipId(null);
    gameAudio.playCrispClick();
  }, []);

  const handleToggleResignChip = useCallback(
    (chip: ResignEvidenceChip, dismissResultModal = false) => {
      const nextId = activeResignChipIdRef.current === chip.id ? null : chip.id;
      activeResignChipIdRef.current = nextId;
      setActiveResignChipId(nextId);
      if (nextId !== null && reviewPlyIndexRef.current !== null) {
        // Ensure we are looking at the resignation ply when activating a board highlight
        const finalPly = Math.max(0, positionTimelineRef.current.length - 1);
        if (reviewPlyIndexRef.current !== finalPly) {
          jumpToReviewPly(null, {soundOverride: 'none'});
        }
      }
      if (nextId !== null && dismissResultModal && isResultModalOpenRef.current) {
        isResultModalOpenRef.current = false;
        setIsResultModalOpen(false);
      }
      gameAudio.playCrispClick();
    },
    [jumpToReviewPly],
  );

  const markLastKifuWaivedResign = (
    state: ShogiState,
    resignedSide: Side,
  ): ShogiState => {
    if (state.kifu.length === 0) return state;
    const nextKifu = state.kifu.slice();
    const lastIdx = nextKifu.length - 1;
    nextKifu[lastIdx] = {
      ...nextKifu[lastIdx],
      waivedResignSide: resignedSide,
      waivedResignNote: '投了見送り',
    };
    return {...state, kifu: nextKifu};
  };

  const captureCurrentResignSnapshot = useCallback((): SavedResignSnapshot | null => {
    const st = shogiRef.current;
    const rr = resignReasonRef.current;
    const es = endSummaryRef.current;
    if (
      !rr ||
      !es ||
      st.resolution.type !== 'WIN' ||
      st.resolution.reason !== 'RESIGN'
    ) {
      return null;
    }
    return {
      state: cloneState(st),
      timeline: positionTimelineRef.current.map(cloneTimelineSnapshot),
      undoStack: undoStackRef.current.map(cloneState),
      endSummary: {...es, breakdown: {...es.breakdown}},
      resignReason: cloneResignReason(rr),
      resignPly: st.moveCount,
      resignSide: rr.resignedSide,
      matchMode: matchModeRef.current,
      playerSide: playerSideRef.current,
      isBoardFlipped: isBoardFlippedRef.current,
      gameStatus: gameStateRef.current.status,
      gameScore: gameStateRef.current.score,
      gameLevel: gameStateRef.current.level,
      difficulty: difficultyRef.current,
      senteAiDiff: senteAiDiffRef.current,
      goteAiDiff: goteAiDiffRef.current,
      wasSpectator: matchModeRef.current === 'ai_vs_ai',
      wasSpectatorContinued: isSpectatorContinuedRef.current,
      continuedOpponentAi: continuedOpponentAiRef.current
        ? {...continuedOpponentAiRef.current}
        : null,
      mateStartInfo: mateStartInfoRef.current
        ? {...mateStartInfoRef.current}
        : null,
      kifuMeta: kifuMetaRef.current,
      clocks: {
        SENTE: {...clocksRef.current.SENTE},
        GOTE: {...clocksRef.current.GOTE},
      },
      lastAdoptedProposal: {
        SENTE: lastAdoptedProposalRef.current.SENTE
          ? {
              ...lastAdoptedProposalRef.current.SENTE,
              categories: [...lastAdoptedProposalRef.current.SENTE.categories],
              partnerLabels: [
                ...lastAdoptedProposalRef.current.SENTE.partnerLabels,
              ],
            }
          : null,
        GOTE: lastAdoptedProposalRef.current.GOTE
          ? {
              ...lastAdoptedProposalRef.current.GOTE,
              categories: [...lastAdoptedProposalRef.current.GOTE.categories],
              partnerLabels: [
                ...lastAdoptedProposalRef.current.GOTE.partnerLabels,
              ],
            }
          : null,
      },
    };
  }, []);

  const handleRestoreResignSnapshot = useCallback(() => {
    const snap = savedResignSnapshotRef.current;
    if (!snap) return;

    // Cancel any active AI thinking & 2-phase kifu jump animation cleanly
    cancelPendingAISearch();
    cancelKifuJumpSequence(true);
    clearAftermathTimers();
    clearBoardNotice();
    clearTacticalBanner();
    clearSelection();
    clearHintPreview();
    clearDefenseAssist();

    // Deep-restore exact board, Komadai, history, timeline, kifu, mode, side, clocks & resignation diagnosis
    shogiRef.current = cloneState(snap.state);
    positionTimelineRef.current = snap.timeline.map(cloneTimelineSnapshot);
    undoStackRef.current = snap.undoStack.map(cloneState);
    reviewDefenseAssistCacheRef.current.clear();
    reviewLegalMovesRef.current = [];
    moveAnimRef.current = null;

    matchModeRef.current = snap.matchMode;
    setMatchMode(snap.matchMode);
    playerSideRef.current = snap.playerSide;
    isBoardFlippedRef.current = snap.isBoardFlipped;
    setIsBoardFlipped(snap.isBoardFlipped);
    difficultyRef.current = snap.difficulty;
    setDifficulty(snap.difficulty);
    senteAiDiffRef.current = snap.senteAiDiff;
    setSenteAiDiff(snap.senteAiDiff);
    goteAiDiffRef.current = snap.goteAiDiff;
    setGoteAiDiff(snap.goteAiDiff);
    isSpectatorContinuedRef.current = snap.wasSpectatorContinued;
    continuedOpponentAiRef.current = snap.continuedOpponentAi
      ? {...snap.continuedOpponentAi}
      : null;

    clocksRef.current = {
      SENTE: {...snap.clocks.SENTE},
      GOTE: {...snap.clocks.GOTE},
    };
    setClockMirror({
      SENTE: {...snap.clocks.SENTE},
      GOTE: {...snap.clocks.GOTE},
    });

    const restoredProps: Record<Side, AdoptedProposalInfo | null> = snap.lastAdoptedProposal
      ? {
          SENTE: snap.lastAdoptedProposal.SENTE
            ? {
                ...snap.lastAdoptedProposal.SENTE,
                categories: [...snap.lastAdoptedProposal.SENTE.categories],
                partnerLabels: [
                  ...snap.lastAdoptedProposal.SENTE.partnerLabels,
                ],
              }
            : null,
          GOTE: snap.lastAdoptedProposal.GOTE
            ? {
                ...snap.lastAdoptedProposal.GOTE,
                categories: [...snap.lastAdoptedProposal.GOTE.categories],
                partnerLabels: [
                  ...snap.lastAdoptedProposal.GOTE.partnerLabels,
                ],
              }
            : null,
        }
      : getLatestAdoptedProposalsUpToPly(positionTimelineRef.current, snap.resignPly);
    lastAdoptedProposalRef.current = restoredProps;
    setLastAdoptedProposal(restoredProps);

    const restoredReason = cloneResignReason(snap.resignReason);
    const restoredSummary: EndSummary = {
      ...snap.endSummary,
      breakdown: {...snap.endSummary.breakdown},
    };
    resignReasonRef.current = restoredReason;
    setResignReason(restoredReason);
    endSummaryRef.current = restoredSummary;
    setEndSummary(restoredSummary);
    mateStartInfoRef.current = snap.mateStartInfo
      ? {...snap.mateStartInfo}
      : null;
    setMateStartInfo(mateStartInfoRef.current);
    kifuMetaRef.current = snap.kifuMeta;
    setKifuMeta(snap.kifuMeta);

    activeResignChipIdRef.current = null;
    setActiveResignChipId(null);
    resignSuppressedThisGameRef.current = false;
    setResignSuppressedThisGame(false);
    resetAIResignCounters();

    aiThinkingRef.current = false;
    aiTimerRef.current = 0;
    spectatorPausedRef.current = false;
    setSpectatorPaused(false);
    spectatorPauseReasonRef.current = null;
    setSpectatorPauseReason(null);
    showSpectatorMatePreviewRef.current = false;
    setShowSpectatorMatePreview(false);
    suppressedAutoPauseAttackerRef.current = null;
    mateAnalysisRef.current = null;
    lastDetectedMateRef.current = null;
    missedMatePliesRef.current = null;
    setPendingPromotion(null);
    setIsSettingsOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsKifuOpen(false);
    setIsKifuDrawerOpen(false);
    setFocusedKifuPly(null);

    // Clear saved snapshot (clicking continue again from the restored modal re-saves cleanly)
    savedResignSnapshotRef.current = null;
    setSavedResignSnapshot(null);

    // Keep reviewPlyIndex = null so final resignation position shows with interactive chip board highlights!
    reviewPlyIndexRef.current = null;
    setReviewPlyIndex(null);
    setAftermathBarVisible(true);
    isResultModalOpenRef.current = true;
    setIsResultModalOpen(true);
    showTacticalBanner(buildResignBanner(restoredReason, snap.resignPly), null);

    setGameState({
      status: snap.gameStatus,
      score: snap.gameScore,
      level: snap.gameLevel,
      moves: snap.resignPly,
    });
    syncHudFromEngine();
    gameAudio.playConfirmSelect();
  }, [
    cancelKifuJumpSequence,
    cancelPendingAISearch,
    clearAftermathTimers,
    clearBoardNotice,
    clearDefenseAssist,
    clearHintPreview,
    clearSelection,
    clearTacticalBanner,
    showTacticalBanner,
    syncHudFromEngine,
  ]);

  const handleReenableAiResign = useCallback(() => {
    resignSuppressedThisGameRef.current = false;
    setResignSuppressedThisGame(false);
    resetAIResignCounters();
    if (!aiSettingsRef.current.aiResignEnabled) {
      updateAISettings({aiResignEnabled: true});
    } else {
      gameAudio.playConfirmSelect();
    }
    showBoardNotice(
      'AI投了を再有効化',
      'emerald',
      'この対局の残り手番でAI投了判定を再開します',
      2.4,
    );
  }, [showBoardNotice, updateAISettings]);

  const handleContinueWithoutResign = useCallback(() => {
    const st = shogiRef.current;
    const rr = resignReasonRef.current;
    if (
      !rr ||
      rr.isHumanResign ||
      st.resolution.type !== 'WIN' ||
      st.resolution.reason !== 'RESIGN'
    ) {
      return;
    }

    const snap = captureCurrentResignSnapshot();
    if (snap) {
      savedResignSnapshotRef.current = snap;
      setSavedResignSnapshot(snap);
    }

    cancelPendingAISearch();
    cancelKifuJumpSequence(true);
    clearAftermathTimers();
    clearTacticalBanner();
    activeResignChipIdRef.current = null;
    setActiveResignChipId(null);

    // Per-game override ONLY — never overwrites persistent settings.aiResignEnabled in localStorage!
    resignSuppressedThisGameRef.current = true;
    setResignSuppressedThisGame(true);
    resetAIResignCounters();

    const resumedState: ShogiState = {
      ...markLastKifuWaivedResign(st, rr.resignedSide),
      resolution: {type: 'ONGOING'},
    };
    shogiRef.current = resumedState;

    // Update final timeline snapshot back to ONGOING
    const timeline = positionTimelineRef.current;
    if (timeline.length > 0 && timeline[timeline.length - 1].ply === resumedState.moveCount) {
      timeline[timeline.length - 1].resolution = {type: 'ONGOING'};
    }

    endSummaryRef.current = null;
    setEndSummary(null);
    resignReasonRef.current = null;
    setResignReason(null);
    isResultModalOpenRef.current = false;
    setIsResultModalOpen(false);
    setAftermathBarVisible(false);
    reviewPlyIndexRef.current = null;
    setReviewPlyIndex(null);
    mateStartInfoRef.current = null;
    setMateStartInfo(null);

    const isSpec = matchModeRef.current === 'ai_vs_ai';
    spectatorPausedRef.current = false;
    setSpectatorPaused(false);
    spectatorPauseReasonRef.current = null;
    setSpectatorPauseReason(null);

    // Schedule AI move cleanly so gameplay resumes immediately without freezing or double-firing
    if (isSpec && spectatorSpeedRef.current === 'manual') {
      aiThinkingRef.current = false;
      aiTimerRef.current = 0;
    } else {
      aiThinkingRef.current = true;
      aiTimerRef.current = isSpec
        ? Math.max(
            0.25,
            SPECTATOR_SPEED_CONFIG[spectatorSpeedRef.current].delayMs / 1000,
          )
        : 0.35;
    }

    setGameState((prev) => ({
      ...prev,
      status: 'PLAYING',
      moves: resumedState.moveCount,
    }));
    showBoardNotice(
      '投了せず続行',
      'emerald',
      `${rr.resignedSide === 'SENTE' ? '▲' : '△'}投了見送り・この対局のみAI投了をOFFにして続行します`,
      2.8,
    );
    syncHudFromEngine();
    gameAudio.playConfirmSelect();
  }, [
    cancelKifuJumpSequence,
    cancelPendingAISearch,
    captureCurrentResignSnapshot,
    clearAftermathTimers,
    clearTacticalBanner,
    showBoardNotice,
    syncHudFromEngine,
  ]);

  const handleTakeOverLosingSide = useCallback(() => {
    const st = shogiRef.current;
    const rr = resignReasonRef.current;
    if (
      !rr ||
      rr.isHumanResign ||
      st.resolution.type !== 'WIN' ||
      st.resolution.reason !== 'RESIGN'
    ) {
      return;
    }

    const snap = captureCurrentResignSnapshot();
    if (snap) {
      savedResignSnapshotRef.current = snap;
      setSavedResignSnapshot(snap);
    }

    const resignedSide = rr.resignedSide;
    const winningSide = oppositeSide(resignedSide);
    const wasSpec = matchModeRef.current === 'ai_vs_ai';

    // Preserve the winning side's exact current AI profile for this continued match
    // without overwriting user's saved localStorage settings!
    if (wasSpec) {
      const curSettings = aiSettingsRef.current;
      continuedOpponentAiRef.current = {
        difficulty:
          winningSide === 'SENTE'
            ? senteAiDiffRef.current
            : goteAiDiffRef.current,
        style:
          winningSide === 'SENTE'
            ? curSettings.spectatorSenteStyle
            : curSettings.spectatorGoteStyle,
        defenseTactic:
          winningSide === 'SENTE'
            ? curSettings.spectatorSenteDefense
            : curSettings.spectatorGoteDefense,
        tacticalBias:
          winningSide === 'SENTE'
            ? curSettings.spectatorSenteTacticalBias
            : curSettings.spectatorGoteTacticalBias,
        thinkingMode:
          winningSide === 'SENTE'
            ? curSettings.spectatorSenteThinkingMode
            : curSettings.spectatorGoteThinkingMode,
      };
      isSpectatorContinuedRef.current = true;
    }

    cancelPendingAISearch();
    cancelKifuJumpSequence(true);
    clearAftermathTimers();
    clearTacticalBanner();
    activeResignChipIdRef.current = null;
    setActiveResignChipId(null);

    resignSuppressedThisGameRef.current = true;
    setResignSuppressedThisGame(true);
    resetAIResignCounters();

    const resumedState: ShogiState = {
      ...markLastKifuWaivedResign(st, resignedSide),
      resolution: {type: 'ONGOING'},
    };
    shogiRef.current = resumedState;

    // Switch cleanly into Human vs AI with the resigning side at the bottom
    matchModeRef.current = 'vs_ai';
    setMatchMode('vs_ai');
    playerSideRef.current = resignedSide;
    isBoardFlippedRef.current = false;
    setIsBoardFlipped(false);

    const timeline = positionTimelineRef.current;
    if (timeline.length > 0 && timeline[timeline.length - 1].ply === resumedState.moveCount) {
      timeline[timeline.length - 1].resolution = {type: 'ONGOING'};
      timeline[timeline.length - 1].perspectiveSide = resignedSide;
    }

    endSummaryRef.current = null;
    setEndSummary(null);
    resignReasonRef.current = null;
    setResignReason(null);
    isResultModalOpenRef.current = false;
    setIsResultModalOpen(false);
    setAftermathBarVisible(false);
    reviewPlyIndexRef.current = null;
    setReviewPlyIndex(null);
    mateStartInfoRef.current = null;
    setMateStartInfo(null);
    spectatorPausedRef.current = false;
    setSpectatorPaused(false);
    spectatorPauseReasonRef.current = null;
    setSpectatorPauseReason(null);
    aiThinkingRef.current = false;
    aiTimerRef.current = 0;

    setGameState((prev) => ({
      ...prev,
      status: 'PLAYING',
      moves: resumedState.moveCount,
    }));

    // Refresh Attack/Defense assist & legal moves immediately for the human taking over
    if (mateCheckEnabledRef.current) {
      const analysis = analyzeEndgamePosition(resumedState, resignedSide, {
        lastMove: resumedState.lastMove,
      });
      mateAnalysisRef.current = analysis;
      refreshDefenseAssist(resumedState, analysis);
    }
    showBoardNotice(
      '敗勢側を持って粘る',
      'gold',
      `${formatSideMark(resignedSide)}を担当します（投了見送り・AI投了OFF）`,
      3.2,
    );
    syncHudFromEngine();
    gameAudio.playConfirmSelect();
  }, [
    cancelKifuJumpSequence,
    cancelPendingAISearch,
    captureCurrentResignSnapshot,
    clearAftermathTimers,
    clearTacticalBanner,
    refreshDefenseAssist,
    showBoardNotice,
    syncHudFromEngine,
  ]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      assetsReady &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [assetsReady, initGame]);

  // --- BOARD & HAND INTERACTION LOGIC ---
  const handleSelectOrMoveAtSquare = useCallback(
    (row: number, col: number) => {
      if (
        matchModeRef.current === 'ai_vs_ai' ||
        gameStateRef.current.status !== 'PLAYING' ||
        reviewPlyIndexRef.current !== null ||
        isOverlayBlockingRef() ||
        furigomaRef.current?.active ||
        aiThinkingRef.current
      ) {
        return;
      }
      const st = shogiRef.current;
      const pSide = playerSideRef.current;
      if (st.turn !== pSide || st.resolution.type !== 'ONGOING') return;

      const allLegal = legalMovesCacheRef.current;

      // 1. If a hand piece is selected -> try dropping on (row, col)
      if (selectedHandRef.current) {
        const dropMatch = allLegal.find(
          (m) =>
            m.isDrop &&
            m.pieceType === selectedHandRef.current &&
            m.toRow === row &&
            m.toCol === col,
        );
        if (dropMatch) {
          commitMove(dropMatch);
          return;
        }
      }

      // 2. If a board piece is selected -> try moving to (row, col)
      if (selectedSquareRef.current) {
        const {row: fr, col: fc} = selectedSquareRef.current;
        if (fr === row && fc === col) {
          clearSelection();
          gameAudio.playCrispClick();
          return;
        }
        const matches = allLegal.filter(
          (m) =>
            !m.isDrop &&
            m.fromRow === fr &&
            m.fromCol === fc &&
            m.toRow === row &&
            m.toCol === col,
        );
        if (matches.length === 1) {
          commitMove(matches[0]);
          return;
        } else if (matches.length === 2) {
          const promo = matches.find((m) => m.promote)!;
          const unpromo = matches.find((m) => !m.promote)!;
        const daMap =
          assistModeRef.current !== 'off' && defenseAssistRef.current?.active
            ? defenseAssistRef.current.moveSafetyMap
            : null;
          const promoSafety =
            daMap?.get(getDefenseMoveKey(promo))?.safety ?? null;
          const unpromoSafety =
            daMap?.get(getDefenseMoveKey(unpromo))?.safety ?? null;
          gameAudio.playCrispClick();
          setPendingPromotion({
            pieceType: promo.pieceType,
            promoteMove: promo,
            unpromoteMove: unpromo,
            promoteSafety: promoSafety,
            unpromoteSafety: unpromoSafety,
          });
          return;
        }
      }

      // 3. Otherwise, try selecting own piece on (row, col)
      const clicked = st.board[row]?.[col];
      if (clicked && clicked.side === pSide) {
        selectedSquareRef.current = {row, col};
        selectedHandRef.current = null;
        selectedHandSideRef.current = null;
        computeSelectionTargetsAndSummary();
        syncHandUiMirror();
        gameAudio.playCrispClick();
      } else {
        if (selectedSquareRef.current || selectedHandRef.current) {
          clearSelection();
          gameAudio.playCrispClick();
        }
      }
    },
    [
      clearSelection,
      commitMove,
      computeSelectionTargetsAndSummary,
      syncHandUiMirror,
    ],
  );

  const handleSelectHandPiece = useCallback(
    (pieceType: HandPieceType) => {
      if (
        matchModeRef.current === 'ai_vs_ai' ||
        gameStateRef.current.status !== 'PLAYING' ||
        reviewPlyIndexRef.current !== null ||
        isOverlayBlockingRef() ||
        furigomaRef.current?.active ||
        aiThinkingRef.current
      ) {
        return;
      }
      const st = shogiRef.current;
      const pSide = playerSideRef.current;
      if (st.turn !== pSide || st.resolution.type !== 'ONGOING') return;
      if (st.hands[pSide][pieceType] <= 0) return;

      if (selectedHandRef.current === pieceType) {
        clearSelection();
        gameAudio.playCrispClick();
        return;
      }

      selectedHandRef.current = pieceType;
      selectedHandSideRef.current = pSide;
      selectedSquareRef.current = null;
      computeSelectionTargetsAndSummary();
      syncHandUiMirror();
      gameAudio.playCrispClick();
      if (legalTargetsRef.current.length === 0) {
        gameAudio.playErrorBuzz();
      }
    },
    [clearSelection, computeSelectionTargetsAndSummary, syncHandUiMirror],
  );

  const handleReviewSelectHandPiece = useCallback(
    (traySide: Side, pieceType: HandPieceType) => {
      const revIdx = reviewPlyIndexRef.current;
      const hasAnyReviewAssist = Boolean(
        defenseAssistRef.current?.active ||
          (assistModeRef.current === 'both' &&
            (attackAssistBySideRef.current.SENTE?.active ||
              attackAssistBySideRef.current.GOTE?.active)),
      );
      if (
        revIdx === null ||
        assistModeRef.current === 'off' ||
        !hasAnyReviewAssist ||
        isOverlayBlockingRef() ||
        isResultModalOpenRef.current
      ) {
        return;
      }
      const snap = positionTimelineRef.current[revIdx];
      if (!snap) return;
      const defenderSide = snap.turn;
      if (
        traySide === defenderSide &&
        snap.hands[defenderSide][pieceType] > 0
      ) {
        if (
          selectedHandRef.current === pieceType &&
          selectedHandSideRef.current === defenderSide
        ) {
          clearSelection();
          clearHintPreview();
        } else {
          clearHintPreview();
          selectedHandRef.current = pieceType;
          selectedHandSideRef.current = defenderSide;
          selectedSquareRef.current = null;
          computeSelectionTargetsAndSummary();
          syncHandUiMirror();
        }
        gameAudio.playCrispClick();
      } else if (
        selectedSquareRef.current ||
        selectedHandRef.current ||
        hintMoveRef.current
      ) {
        clearSelection();
        clearHintPreview();
        gameAudio.playCrispClick();
      }
    },
    [
      clearHintPreview,
      clearSelection,
      computeSelectionTargetsAndSummary,
      syncHandUiMirror,
    ],
  );

  // --- POINTER EVENTS ON CANVAS (EXACT COORDINATE PARITY FOR TOUCH & MOUSE) ---
  const getCanvasLogicalPoint = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const lay = layoutRef.current;
    return {
      x: ((e.clientX - rect.left) / rect.width) * lay.canvasWidth,
      y: ((e.clientY - rect.top) / rect.height) * lay.canvasHeight,
    };
  }, []);

  const startManualHoldAdvance = useCallback(() => {
    stopManualHoldRepeat();
    handleSpectatorStep();
    // 450ms 長押しで自動モード（直前の 遅/標/速）へシームレス切替（離しても自動継続）
    manualHoldTimeoutRef.current = window.setTimeout(() => {
      manualHoldTimeoutRef.current = null;
      if (
        matchModeRef.current !== 'ai_vs_ai' ||
        spectatorSpeedRef.current !== 'manual' ||
        gameStateRef.current.status !== 'PLAYING' ||
        reviewPlyIndexRef.current !== null ||
        isOverlayBlockingRef() ||
        isResultModalOpenRef.current ||
        shogiRef.current.resolution.type !== 'ONGOING'
      ) {
        return;
      }
      const resumeSpeed = lastAutoSpectatorSpeedRef.current;
      handleChangeSpectatorSpeed(resumeSpeed);
      showCallout(
        '自動再開',
        'sumi',
        `${SPECTATOR_SPEED_CONFIG[resumeSpeed].label}（タップで手動停止）`,
        0.9,
      );
    }, 450);
  }, [handleChangeSpectatorSpeed, handleSpectatorStep, showCallout, stopManualHoldRepeat]);

  /**
   * AI観戦時の盤面／背景タップ操作：
   * - 自動再生中：1回タップで「手動:ON」にして停止
   * - 手動モード中：1回タップ／連打で1手ずつ進行（長押しで連続進行）
   *   ※ 手動で2〜3手リズムよく進める連打が誤ってOFFにならないよう、ダブルタップ解除は行わず
   *      バーの「手動:ON」／「手」／「遅・標・速」ボタンで確実にOFFへ戻す。
   */
  const handleSpectatorStagePointerDown = useCallback(() => {
    if (spectatorSpeedRef.current !== 'manual') {
      handleChangeSpectatorSpeed('manual');
      return;
    }
    startManualHoldAdvance();
  }, [handleChangeSpectatorSpeed, startManualHoldAdvance]);

  const handleBoardStageBackdropPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (
        e.button === 2 ||
        isPortraitViewport ||
        matchModeRef.current !== 'ai_vs_ai' ||
        gameStateRef.current.status !== 'PLAYING' ||
        reviewPlyIndexRef.current !== null ||
        isOverlayBlockingRef() ||
        isResultModalOpenRef.current
      ) {
        return;
      }
      const target = e.target as HTMLElement | null;
      // キャンバス上は handleCanvasPointerDown 側で処理するため二重発火を防ぎ、
      // ボタン・リンク・ダイアログ等の操作要素クリック時は誤発火させない
      if (
        target?.closest(
          'canvas, button, a, input, select, textarea, [role="button"], [role="menu"], [role="dialog"], [data-no-manual-step]',
        )
      ) {
        return;
      }
      handleSpectatorStagePointerDown();
    },
    [handleSpectatorStagePointerDown, isPortraitViewport],
  );

  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const revIdx = reviewPlyIndexRef.current;
      if (revIdx !== null) {
        // Read-only Attack/Defense Assist inspection during review/preview (works in BOTH vs_ai and ai_vs_ai)
        const hasAnyReviewAssist = Boolean(
          defenseAssistRef.current?.active ||
            (assistModeRef.current === 'both' &&
              (attackAssistBySideRef.current.SENTE?.active ||
                attackAssistBySideRef.current.GOTE?.active)),
        );
        if (
          assistModeRef.current === 'off' ||
          !hasAnyReviewAssist ||
          isOverlayBlockingRef() ||
          isResultModalOpenRef.current
        ) {
          return;
        }
        if (e.button === 2) {
          clearSelection();
          clearHintPreview();
          return;
        }
        const snap = positionTimelineRef.current[revIdx];
        if (!snap) return;
        const pt = getCanvasLogicalPoint(e);
        if (!pt) return;
        const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
        const pSide = getViewBottomSide();
        const oppSide = oppositeSide(pSide);
        const defenderSide = snap.turn;
        const hit = hitTestCanvas(
          pt.x,
          pt.y,
          layoutRef.current,
          pSide,
          isTouch || touchRef.current.usingTouch,
        );
        cursorRef.current = null;

        if (hit.kind === 'BOARD') {
          const clicked = snap.board[hit.row]?.[hit.col];
          if (clicked && clicked.side === defenderSide) {
            if (
              selectedSquareRef.current?.row === hit.row &&
              selectedSquareRef.current?.col === hit.col
            ) {
              clearSelection();
              clearHintPreview();
            } else {
              clearHintPreview();
              selectedSquareRef.current = {row: hit.row, col: hit.col};
              selectedHandRef.current = null;
              selectedHandSideRef.current = null;
              computeSelectionTargetsAndSummary();
              syncHandUiMirror();
            }
            gameAudio.playCrispClick();
          } else if (
            selectedSquareRef.current ||
            selectedHandRef.current ||
            hintMoveRef.current
          ) {
            // Strictly read-only: clicking destinations or outside clears inspection without mutating Kifu
            clearSelection();
            clearHintPreview();
            gameAudio.playCrispClick();
          }
          return;
        }

        if (hit.kind === 'PLAYER_HAND' || hit.kind === 'OPP_HAND') {
          const traySide = hit.kind === 'PLAYER_HAND' ? pSide : oppSide;
          if (
            traySide === defenderSide &&
            snap.hands[defenderSide][hit.pieceType] > 0
          ) {
            if (
              selectedHandRef.current === hit.pieceType &&
              selectedHandSideRef.current === defenderSide
            ) {
              clearSelection();
              clearHintPreview();
            } else {
              clearHintPreview();
              selectedHandRef.current = hit.pieceType;
              selectedHandSideRef.current = defenderSide;
              selectedSquareRef.current = null;
              computeSelectionTargetsAndSummary();
              syncHandUiMirror();
            }
            gameAudio.playCrispClick();
          } else if (
            selectedSquareRef.current ||
            selectedHandRef.current ||
            hintMoveRef.current
          ) {
            clearSelection();
            clearHintPreview();
            gameAudio.playCrispClick();
          }
          return;
        }

        if (
          selectedSquareRef.current ||
          selectedHandRef.current ||
          hintMoveRef.current
        ) {
          clearSelection();
          clearHintPreview();
          gameAudio.playCrispClick();
        }
        return;
      }

      if (matchModeRef.current === 'ai_vs_ai') {
        // 自動再生中：タップで手動ON / 手動中：タップで1手・長押し連続・ダブルタップで手動OFF
        if (
          e.button !== 2 &&
          gameStateRef.current.status === 'PLAYING' &&
          reviewPlyIndexRef.current === null &&
          !isOverlayBlockingRef() &&
          !isResultModalOpenRef.current
        ) {
          handleSpectatorStagePointerDown();
        }
        return;
      }
      if (e.button === 2) {
        clearSelection();
        return;
      }
      const pt = getCanvasLogicalPoint(e);
      if (!pt) return;
      const isTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
      const viewBottom = getViewBottomSide();
      const hit = hitTestCanvas(
        pt.x,
        pt.y,
        layoutRef.current,
        viewBottom,
        isTouch || touchRef.current.usingTouch,
      );
      cursorRef.current = null;
      if (hit.kind === 'BOARD') {
        handleSelectOrMoveAtSquare(hit.row, hit.col);
      } else if (
        (hit.kind === 'PLAYER_HAND' && viewBottom === playerSideRef.current) ||
        (hit.kind === 'OPP_HAND' && viewBottom !== playerSideRef.current)
      ) {
        handleSelectHandPiece(hit.pieceType);
      } else {
        clearSelection();
      }
    },
    [
      clearHintPreview,
      clearSelection,
      computeSelectionTargetsAndSummary,
      getCanvasLogicalPoint,
      handleSelectHandPiece,
      handleSelectOrMoveAtSquare,
      syncHandUiMirror,
    ],
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') return;
      const revIdx = reviewPlyIndexRef.current;
      if (revIdx !== null) {
        const hasAnyReviewAssist = Boolean(
          defenseAssistRef.current?.active ||
            (assistModeRef.current === 'both' &&
              (attackAssistBySideRef.current.SENTE?.active ||
                attackAssistBySideRef.current.GOTE?.active)),
        );
        if (
          assistModeRef.current === 'off' ||
          !hasAnyReviewAssist ||
          isOverlayBlockingRef() ||
          isResultModalOpenRef.current
        ) {
          hoverSquareRef.current = null;
          hoverHandRef.current = null;
          hoverHandSideRef.current = null;
          return;
        }
        const snap = positionTimelineRef.current[revIdx];
        if (!snap) {
          hoverSquareRef.current = null;
          hoverHandRef.current = null;
          hoverHandSideRef.current = null;
          return;
        }
        const pt = getCanvasLogicalPoint(e);
        if (!pt) return;
        const pSide = getViewBottomSide();
        const oppSide = oppositeSide(pSide);
        const defenderSide = snap.turn;
        const hit = hitTestCanvas(pt.x, pt.y, layoutRef.current, pSide, false);
        if (hit.kind === 'BOARD') {
          hoverSquareRef.current = {row: hit.row, col: hit.col};
          hoverHandRef.current = null;
          hoverHandSideRef.current = null;
        } else if (
          (hit.kind === 'PLAYER_HAND' && pSide === defenderSide) ||
          (hit.kind === 'OPP_HAND' && oppSide === defenderSide)
        ) {
          hoverSquareRef.current = null;
          hoverHandRef.current =
            snap.hands[defenderSide][hit.pieceType] > 0 ? hit.pieceType : null;
          hoverHandSideRef.current =
            snap.hands[defenderSide][hit.pieceType] > 0 ? defenderSide : null;
        } else {
          hoverSquareRef.current = null;
          hoverHandRef.current = null;
          hoverHandSideRef.current = null;
        }
        return;
      }

      if (
        gameStateRef.current.status !== 'PLAYING' ||
        matchModeRef.current === 'ai_vs_ai'
      ) {
        hoverSquareRef.current = null;
        hoverHandRef.current = null;
        hoverHandSideRef.current = null;
        return;
      }
      const pt = getCanvasLogicalPoint(e);
      if (!pt) return;
      const viewBottom = getViewBottomSide();
      const hit = hitTestCanvas(
        pt.x,
        pt.y,
        layoutRef.current,
        viewBottom,
        false,
      );
      if (hit.kind === 'BOARD') {
        hoverSquareRef.current = {row: hit.row, col: hit.col};
        hoverHandRef.current = null;
        hoverHandSideRef.current = null;
      } else if (
        (hit.kind === 'PLAYER_HAND' && viewBottom === playerSideRef.current) ||
        (hit.kind === 'OPP_HAND' && viewBottom !== playerSideRef.current)
      ) {
        hoverSquareRef.current = null;
        hoverHandRef.current = hit.pieceType;
        hoverHandSideRef.current = playerSideRef.current;
      } else {
        hoverSquareRef.current = null;
        hoverHandRef.current = null;
        hoverHandSideRef.current = null;
      }
    },
    [getCanvasLogicalPoint],
  );

  const handleCanvasPointerLeave = useCallback(() => {
    hoverSquareRef.current = null;
    hoverHandRef.current = null;
    hoverHandSideRef.current = null;
  }, []);

  // --- KEYBOARD NAVIGATION & GLOBAL ESCAPE MENU ---
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Escape: close top-most sub-modal or toggle Game Menu
      if (e.key === 'Escape' || e.code === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isHowToPlayOpenRef.current) {
          setIsHowToPlayOpen(false);
          return;
        }
        if (isKifuOpenRef.current) {
          setIsKifuOpen(false);
          return;
        }
        if (isKifuDrawerOpenRef.current) {
          setIsKifuDrawerOpen(false);
          return;
        }
        if (pendingPromotionRef.current) {
          setPendingPromotion(null);
          return;
        }
        if (isSettingsOpenRef.current) {
          setIsSettingsOpen(false);
          return;
        }
        if (
          reviewPlyIndexRef.current !== null &&
          (selectedSquareRef.current ||
            selectedHandRef.current ||
            hintMoveRef.current)
        ) {
          clearSelection();
          clearHintPreview();
          gameAudio.playCrispClick();
          return;
        }
        const st = gameStateRef.current.status;
        if (st === 'PLAYING') {
          setIsGameMenuOpen((prev) => !prev);
          return;
        }
        if (st === 'START') {
          exitChat({}).catch(() => {});
          return;
        }
        if (st === 'GAME_OVER' || st === 'VICTORY') {
          if (isResultModalOpenRef.current) {
            setIsResultModalOpen(false);
          }
          return;
        }
      }

      // Post-game aftermath keyboard stepping (ArrowLeft = 1手戻る, ArrowRight = 1手進む)
      const curStatus = gameStateRef.current.status;
      if (
        (curStatus === 'GAME_OVER' || curStatus === 'VICTORY') &&
        !isOverlayBlockingRef() &&
        !isResultModalOpenRef.current
      ) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleReviewStep(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleReviewStep(1);
          return;
        }
      }

      if (curStatus !== 'PLAYING' || isOverlayBlockingRef()) {
        return;
      }

      // Mid-game safe read-only preview: ArrowLeft/ArrowRight step through history; block live play shortcuts
      if (reviewPlyIndexRef.current !== null) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleReviewStep(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleReviewStep(1);
        }
        return;
      }

      // Spectator mode:
      // - manual speed: Space / Enter advances one move after reading the board & explanations
      // - auto speed: Space toggles pause/resume
      if (matchModeRef.current === 'ai_vs_ai') {
        if (
          spectatorSpeedRef.current === 'manual' &&
          (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') &&
          !e.repeat
        ) {
          e.preventDefault();
          handleSpectatorStep();
        } else if ((e.key === ' ' || e.code === 'Space') && !e.repeat) {
          e.preventDefault();
          handleToggleSpectatorPause();
        }
        return;
      }

      // Undo (Z) & Hint (H)
      if ((e.key === 'z' || e.key === 'Z') && !e.repeat) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((e.key === 'h' || e.key === 'H') && !e.repeat) {
        e.preventDefault();
        handleHint();
        return;
      }

      // Cursor movement (Arrow / WASD)
      const dirMap: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        w: [-1, 0],
        W: [-1, 0],
        ArrowDown: [1, 0],
        s: [1, 0],
        S: [1, 0],
        ArrowLeft: [0, -1],
        a: [0, -1],
        A: [0, -1],
        ArrowRight: [0, 1],
        d: [0, 1],
        D: [0, 1],
      };

      const delta = dirMap[e.key];
      if (delta) {
        e.preventDefault();
        const viewBottom = getViewBottomSide();
        const flip = viewBottom === 'SENTE' ? 1 : -1;
        const cur = cursorRef.current ?? {
          row: playerSideRef.current === 'SENTE' ? 6 : 2,
          col: 4,
        };
        const nr = Math.max(0, Math.min(8, cur.row + delta[0] * flip));
        const nc = Math.max(0, Math.min(8, cur.col + delta[1] * flip));
        cursorRef.current = {row: nr, col: nc};
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        if (cursorRef.current && !e.repeat) {
          e.preventDefault();
          handleSelectOrMoveAtSquare(
            cursorRef.current.row,
            cursorRef.current.col,
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    clearHintPreview,
    clearSelection,
    exitChat,
    handleHint,
    handleQuitToMenu,
    handleReviewStep,
    handleSelectOrMoveAtSquare,
    handleToggleSpectatorPause,
    handleUndo,
  ]);

  // --- MAIN FIXED-STEP UPDATE & 60FPS DRAW ---
  const update = (dt: number) => {
    elapsedTimeRef.current += dt;

    // Update particles & shake even on finish for smooth visual decay
    if (shakeRef.current.time > 0) {
      shakeRef.current.time = Math.max(0, shakeRef.current.time - dt);
    }
    if (particlesRef.current.length > 0) {
      const next: Particle[] = [];
      for (const pt of particlesRef.current) {
        pt.life += dt;
        if (pt.life >= pt.maxLife) continue;
        const swayVx = pt.sway ? Math.sin(pt.life * 3.1 + pt.rotation) * pt.sway : 0;
        pt.x += (pt.vx + swayVx) * dt;
        pt.y += pt.vy * dt;
        pt.vy += (pt.gravity ?? 180) * dt;
        pt.rotation += pt.vRot * dt;
        pt.alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        next.push(pt);
      }
      particlesRef.current = next;
    }

    if (calloutRef.current) {
      calloutRef.current.elapsed += dt;
      if (calloutRef.current.elapsed >= calloutRef.current.duration) {
        calloutRef.current = null;
      }
    }

    if (moveAnimRef.current) {
      moveAnimRef.current.elapsed += dt;
      if (moveAnimRef.current.elapsed >= moveAnimRef.current.duration) {
        moveAnimRef.current = null;
      }
    }

    if (landingGlintRef.current) {
      landingGlintRef.current.elapsed += dt;
      if (landingGlintRef.current.elapsed >= landingGlintRef.current.duration) {
        landingGlintRef.current = null;
      }
    }

    if (
      gameStateRef.current.status !== 'PLAYING' ||
      reviewPlyIndexRef.current !== null ||
      isOverlayBlockingRef()
    ) {
      return;
    }

    // Pause both clocks and AI timer while AI spectator playback is paused
    if (matchModeRef.current === 'ai_vs_ai' && spectatorPausedRef.current) {
      return;
    }

    // 1. Furigoma animation step
    if (furigomaRef.current && furigomaRef.current.active) {
      furigomaRef.current.elapsed += dt;
      if (
        !furigomaRef.current.completed &&
        furigomaRef.current.elapsed >= 0.95
      ) {
        furigomaRef.current.completed = true;
        gameAudio.playConfirmSelect();
      }
      if (furigomaRef.current.elapsed >= furigomaRef.current.duration) {
        const resolved = furigomaRef.current.resolvedSide;
        furigomaRef.current.active = false;
        furigomaRef.current = null;
        if (resolved === 'GOTE') {
          aiThinkingRef.current = true;
          aiTimerRef.current = getConfig('aiThinkDelayMs') / 1000;
        }
        syncHudFromEngine();
      }
      return;
    }

    // 2. Game Clocks (10-Min Blitz / 5-Min + 30s Byoyomi)
    const st = shogiRef.current;
    const isSpec = matchModeRef.current === 'ai_vs_ai';
    if (st.resolution.type === 'ONGOING' && timeModeRef.current !== 'unlimited') {
      const activeClock = clocksRef.current[st.turn];
      if (!activeClock.inByoyomi) {
        activeClock.mainSec -= dt;
        if (activeClock.mainSec <= 0) {
          activeClock.mainSec = 0;
          if (timeModeRef.current === 'byoyomi5_30') {
            activeClock.inByoyomi = true;
            const assistGrace =
              !isSpec && st.turn === playerSideRef.current && assistOnRef.current
                ? 5
                : 0;
            activeClock.byoyomiSec = getConfig('byoyomiPeriodSec') + assistGrace;
            gameAudio.playErrorBuzz();
            showCallout('秒読み開始', 'vermilion', undefined, 0.95);
          } else {
            // 10-Min timeout loss
            const loser = st.turn;
            const winner = oppositeSide(loser);
            shogiRef.current = {
              ...st,
              resolution: {type: 'WIN', winner, reason: 'TIMEOUT'},
            };
            if (isSpec) {
              const loserDiff =
                loser === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
              const winnerDiff =
                winner === 'SENTE'
                  ? senteAiDiffRef.current
                  : goteAiDiffRef.current;
              const loserLabel = formatAiLabel(loser, loserDiff, true);
              const winnerLabel = formatAiLabel(winner, winnerDiff, true);
              showCallout(
                '時間切れ — 決着',
                'gold',
                `${winnerLabel}の勝利`,
                2.25,
                true,
              );
              finalizeMatch(
                'WIN',
                '時間切れ',
                `${loserLabel}の持ち時間が切れ、${winnerLabel}の勝利となりました。`,
                `${winnerLabel}の勝利`,
                {winnerSide: winner},
              );
            } else {
              const playerWon = winner === playerSideRef.current;
              showCallout(
                playerWon ? '時間切れ — 勝利' : '時間切れ — 敗北',
                playerWon ? 'gold' : 'vermilion',
                playerWon
                  ? '相手の持ち時間が切れました'
                  : '持ち時間が切れました',
                2.25,
                true,
              );
              finalizeMatch(
                playerWon ? 'WIN' : 'LOSS',
                '時間切れ',
                playerWon
                  ? '相手の持ち時間が切れ、あなたの勝利となりました。'
                  : '持ち時間が切れました。',
                playerWon ? '時間切れ・あなたの勝利' : '時間切れ・AIの勝利',
                {winnerSide: winner},
              );
            }
            return;
          }
        }
      } else {
        activeClock.byoyomiSec -= dt;
        if (activeClock.byoyomiSec <= 0) {
          activeClock.byoyomiSec = 0;
          const loser = st.turn;
          const winner = oppositeSide(loser);
          shogiRef.current = {
            ...st,
            resolution: {type: 'WIN', winner, reason: 'TIMEOUT'},
          };
          if (isSpec) {
            const loserDiff =
              loser === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
            const winnerDiff =
              winner === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
            const loserLabel = formatAiLabel(loser, loserDiff, true);
            const winnerLabel = formatAiLabel(winner, winnerDiff, true);
            showCallout(
              '秒読み切れ — 決着',
              'gold',
              `${winnerLabel}の勝利`,
              2.25,
              true,
            );
            finalizeMatch(
              'WIN',
              '秒読み切れ',
              `${loserLabel}の秒読みが切れ、${winnerLabel}の勝利となりました。`,
              `${winnerLabel}の勝利`,
              {winnerSide: winner},
            );
          } else {
            const playerWon = winner === playerSideRef.current;
            showCallout(
              playerWon ? '時間切れ — 勝利' : '時間切れ — 敗北',
              playerWon ? 'gold' : 'vermilion',
              playerWon
                ? '相手の秒読みが切れました'
                : '秒読み時間が切れました',
              2.25,
              true,
            );
            finalizeMatch(
              playerWon ? 'WIN' : 'LOSS',
              '秒読み切れ',
              playerWon
                ? '相手の秒読みが切れ、あなたの勝利となりました。'
                : '秒読み時間が切れました。',
              playerWon ? '秒読み切れ・あなたの勝利' : '秒読み切れ・AIの勝利',
              {winnerSide: winner},
            );
          }
          return;
        }
      }

      // 1 Hz clock mirror sync for Landscape DOM Nameplates (only triggers React when integer second ticks)
      const cs = clocksRef.current.SENTE;
      const cg = clocksRef.current.GOTE;
      const clkKey = `${Math.ceil(cs.mainSec)}:${Math.ceil(cs.byoyomiSec)}:${cs.inByoyomi ? 1 : 0}|${Math.ceil(cg.mainSec)}:${Math.ceil(cg.byoyomiSec)}:${cg.inByoyomi ? 1 : 0}`;
      if (clkKey !== lastClockKeyRef.current) {
        lastClockKeyRef.current = clkKey;
        setClockMirror({
          SENTE: {...cs},
          GOTE: {...cg},
        });
      }
    }

    // 3. AI Move Execution (opponent in vs_ai, or both sides in ai_vs_ai)
    const shouldAiAct =
      aiThinkingRef.current &&
      !aiSearchingRef.current &&
      st.resolution.type === 'ONGOING' &&
      (isSpec || st.turn !== playerSideRef.current);
    if (shouldAiAct) {
      aiTimerRef.current -= dt;
      if (aiTimerRef.current <= 0) {
        executeCurrentAIMove(false);
      }
    }
  };

  const draw = (ctx: CanvasRenderingContext2D) => {
    const lay = layoutRef.current;
    prepareCanvas(ctx, lay.canvasWidth, lay.canvasHeight);

    const st = shogiRef.current;
    const realHumanSide = playerSideRef.current;
    const pSide = getViewBottomSide();
    const oppSide = oppositeSide(pSide);
    const isSpec = matchModeRef.current === 'ai_vs_ai';
    const topDiff =
      oppSide === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
    const botDiff =
      pSide === 'SENTE' ? senteAiDiffRef.current : goteAiDiffRef.current;
    const topStyle =
      oppSide === 'SENTE'
        ? aiSettingsRef.current.spectatorSenteStyle
        : aiSettingsRef.current.spectatorGoteStyle;
    const botStyle =
      pSide === 'SENTE'
        ? aiSettingsRef.current.spectatorSenteStyle
        : aiSettingsRef.current.spectatorGoteStyle;
    const topDefense =
      oppSide === 'SENTE'
        ? aiSettingsRef.current.spectatorSenteDefense
        : aiSettingsRef.current.spectatorGoteDefense;
    const botDefense =
      pSide === 'SENTE'
        ? aiSettingsRef.current.spectatorSenteDefense
        : aiSettingsRef.current.spectatorGoteDefense;

    const revIdx = previewDisplayPlyRef.current ?? reviewPlyIndexRef.current;
    const revSnap =
      revIdx !== null ? (positionTimelineRef.current[revIdx] ?? null) : null;
    const displayShogi = revSnap ? buildStateFromSnapshot(revSnap, st) : st;
    const liveMateAnalysis =
      mateAnalysisRef.current && isBoardFlippedRef.current
        ? {
            ...mateAnalysisRef.current,
            playerAttack: mateAnalysisRef.current.opponentThreat,
            opponentThreat: mateAnalysisRef.current.playerAttack,
          }
        : mateAnalysisRef.current;
    const displayMateAnalysis = revSnap
      ? getMateAnalysisForPerspective(revSnap, pSide)
      : liveMateAnalysis;
    const revTag = revSnap ? kifuMetaRef.current.tagsByPly[revSnap.ply] : undefined;
    const reviewInfo = revSnap
      ? {
          ply: revSnap.ply,
          totalPlies: st.moveCount,
          isMateStart: Boolean(
            (mateStartInfoRef.current !== null &&
              revSnap.ply === mateStartInfoRef.current.ply) ||
              revTag?.hasMate ||
              revTag?.isMateContinuation,
          ),
          isHisshi: Boolean(revTag?.isHisshi || revTag?.isHisshiContinuation),
          isTsumeroNogare: Boolean(revTag?.isTsumeroNogare),
          isTsumero: Boolean(revTag?.isTsumero || revTag?.isTsumeroContinuation),
          isNitesuki: Boolean(
            revTag?.isNitesuki || revTag?.isNitesukiContinuation,
          ),
          tsumeroPlies: revTag?.tsumeroPlies ?? null,
          matePlies:
            revTag?.matePlies ?? mateStartInfoRef.current?.mateInPlies ?? null,
          isMidGamePreview: gameStateRef.current.status === 'PLAYING',
        }
      : null;

    const activeTurnAttackForDraw =
      attackAssistBySideRef.current[displayShogi.turn];
    const activeNonThreatAttackForDraw =
      activeTurnAttackForDraw && !activeTurnAttackForDraw.isUndefendedThreat
        ? activeTurnAttackForDraw
        : null;
    const reviewInspectActive = Boolean(
      revSnap &&
        assistModeRef.current !== 'off' &&
        (defenseAssistRef.current?.active ||
          (assistModeRef.current === 'both' &&
            (attackAssistBySideRef.current.SENTE?.active ||
              attackAssistBySideRef.current.GOTE?.active))),
    );
    const allowLiveHintPreview =
      !isSpec || showSpectatorMatePreviewRef.current;

    renderShogiScene(ctx, assets, lay, {
      shogi: displayShogi,
      matchMode: matchModeRef.current,
      playerSide: pSide,
      humanSide: realHumanSide,
      selectedSquare: revSnap
        ? reviewInspectActive
          ? selectedSquareRef.current
          : null
        : isSpec
          ? null
          : selectedSquareRef.current,
      selectedHand: revSnap
        ? reviewInspectActive
          ? selectedHandRef.current
          : null
        : isSpec
          ? null
          : selectedHandRef.current,
      selectedHandSide: revSnap
        ? reviewInspectActive
          ? selectedHandSideRef.current
          : null
        : isSpec
          ? null
          : selectedHandSideRef.current,
      legalTargets: revSnap
        ? reviewInspectActive
          ? legalTargetsRef.current
          : []
        : isSpec
          ? []
          : legalTargetsRef.current,
      hintMove: revSnap
        ? reviewInspectActive
          ? hintMoveRef.current
          : null
        : allowLiveHintPreview
          ? hintMoveRef.current
          : null,
      hintKind: revSnap
        ? reviewInspectActive
          ? hintKindRef.current
          : null
        : allowLiveHintPreview
          ? hintKindRef.current
          : null,
      hintMatePlies: revSnap
        ? reviewInspectActive
          ? hintMatePliesRef.current
          : null
        : allowLiveHintPreview
          ? hintMatePliesRef.current
          : null,
      hintOwnerSide: revSnap
        ? reviewInspectActive
          ? hintOwnerSideRef.current
          : null
        : allowLiveHintPreview
          ? hintOwnerSideRef.current
          : null,
      hintFollowUpMove: revSnap
        ? reviewInspectActive
          ? hintFollowUpMoveRef.current
          : null
        : allowLiveHintPreview
          ? hintFollowUpMoveRef.current
          : null,
      hintIsUndefendedThreat: revSnap
        ? reviewInspectActive
          ? hintIsUndefendedThreatRef.current
          : false
        : allowLiveHintPreview
          ? hintIsUndefendedThreatRef.current
          : false,
      mateCheckEnabled: mateCheckEnabledRef.current,
      mateAnalysis: displayMateAnalysis,
      mateContinuationAttacker: (() => {
        const curPlyTag =
          displayShogi.moveCount > 0
            ? (kifuMetaRef.current.tagsByPly[displayShogi.moveCount] ?? null)
            : null;
        return curPlyTag?.isMateContinuation
          ? (curPlyTag.mateAttacker ?? null)
          : null;
      })(),
      attackAssist: activeNonThreatAttackForDraw,
      missedMatePlies: isSpec || revSnap ? null : missedMatePliesRef.current,
      cursor: isSpec || revSnap ? null : cursorRef.current,
      hoverSquare: revSnap
        ? reviewInspectActive
          ? hoverSquareRef.current
          : null
        : isSpec
          ? null
          : hoverSquareRef.current,
      hoverHand: revSnap
        ? reviewInspectActive
          ? hoverHandRef.current
          : null
        : isSpec
          ? null
          : hoverHandRef.current,
      hoverHandSide: revSnap
        ? reviewInspectActive
          ? hoverHandSideRef.current
          : null
        : isSpec
          ? null
          : hoverHandSideRef.current,
      reviewInspectActive,
      aiThinking: revSnap ? false : aiThinkingRef.current,
      spectatorPaused: revSnap ? false : spectatorPausedRef.current,
      opponentLabel: isSpec
        ? formatAiLabel(oppSide, topDiff, false, topStyle, topDefense)
        : oppSide === realHumanSide
          ? 'あなた'
          : formatOpponentLabel(
              difficultyRef.current,
              aiSettingsRef.current.aiStyle,
              aiSettingsRef.current.aiDefenseTactic,
            ),
      playerLabel: isSpec
        ? formatAiLabel(pSide, botDiff, false, botStyle, botDefense)
        : pSide === realHumanSide
          ? 'あなた'
          : formatOpponentLabel(
              difficultyRef.current,
              aiSettingsRef.current.aiStyle,
              aiSettingsRef.current.aiDefenseTactic,
            ),
      timeMode: timeModeRef.current,
      clocks: clocksRef.current,
      nyugyokuPlayer: evaluateNyugyoku(displayShogi, pSide),
      nyugyokuAi: evaluateNyugyoku(displayShogi, oppSide),
      moveAnim: moveAnimRef.current,
      previewOrigin: previewOriginRef.current,
      landingGlint: landingGlintRef.current,
      particles: particlesRef.current,
      callout: calloutRef.current,
      furigoma: furigomaRef.current,
      aftermathInfo: endSummaryRef.current
        ? {
            outcome: endSummaryRef.current.outcome,
            shortTitle: endSummaryRef.current.shortTitle,
            reasonLabel: endSummaryRef.current.reasonLabel,
            moves: endSummaryRef.current.moves,
          }
        : null,
      reviewInfo,
      resignHighlight: (() => {
        const chipId = activeResignChipIdRef.current;
        const rr = resignReasonRef.current;
        if (!chipId || !rr || revIdx !== null) return null;
        const chip = rr.chips?.find((c) => c.id === chipId);
        if (!chip) return null;
        return {
          highlightType: chip.highlightType,
          squares: chip.squares,
          highlightHandSides: chip.highlightHandSides,
        } satisfies ResignBoardHighlight;
      })(),
      shakeTime: shakeRef.current.time,
      shakeMag: shakeRef.current.mag,
      elapsedTime: elapsedTimeRef.current,
      hideTeacup: Boolean(
        !lay.isPortrait &&
          assistModeRef.current !== 'off' &&
          !isResultModalOpenRef.current &&
          ((defenseAssistRef.current?.active &&
            defenseAssistRef.current.defenderSide === oppSide) ||
            (assistModeRef.current === 'both' &&
              attackAssistBySideRef.current[oppSide]?.active)) &&
          ((revIdx !== null &&
            (gameStateRef.current.status === 'PLAYING' ||
              gameStateRef.current.status === 'VICTORY' ||
              gameStateRef.current.status === 'GAME_OVER')) ||
            gameStateRef.current.status === 'PLAYING'),
      ),
    });
  };

  // Ref-cached game loop (zero reactive gameState deps!)
  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    if (!isPageVisible || !assetsReady) return;
    stepperRef.current = createFixedStepper(
      getConfig('stepMs'),
      getConfig('maxSubSteps'),
    );
    let raf = 0;
    const loop = (time: number) => {
      stepperRef.current?.(time, (dt) => updateRef.current(dt));
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) drawRef.current(ctx);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [assetsReady, isPageVisible]);

  const startBtnRef = useAutoFocus<HTMLButtonElement>(
    gameState.status === 'START' && !autoStartPending && assetsReady,
  );

  const isMusicPlaying = assetsReady && !isMusicMuted;

  const isPlaying = gameState.status === 'PLAYING';
  const isSpectatorMode = matchMode === 'ai_vs_ai';
  const isMatchEnded =
    (gameState.status === 'VICTORY' || gameState.status === 'GAME_OVER') &&
    endSummary !== null;
  const currentDiffInfo = DIFFICULTY_INFO[difficulty];
  const liveTurnAttackForHeader =
    reviewPlyIndex === null &&
    attackAssistBySide[hudMirror.turn] &&
    !attackAssistBySide[hudMirror.turn]?.isUndefendedThreat
      ? attackAssistBySide[hudMirror.turn]
      : null;
  const liveHeaderPlyTag =
    hudMirror.moveCount > 0
      ? (kifuMeta.tagsByPly[hudMirror.moveCount] ?? null)
      : null;
  const liveMateContinuationAttacker: Side | null =
    liveHeaderPlyTag?.isMateContinuation
      ? (liveHeaderPlyTag.mateAttacker ?? null)
      : null;
  const headerBottomPerspective = formatPerspectiveStatus({
    perspectiveSide: hudMirror.playerSide,
    position: 'bottom',
    analysis: hudMirror.mateAnalysis,
    checkmatedSide: null,
    inCheckSide: hudMirror.inCheck ? hudMirror.turn : null,
    attackAssist: liveTurnAttackForHeader,
    mateContinuationAttacker: liveMateContinuationAttacker,
  });
  const playerHasMate = headerBottomPerspective.attack.level === 'mate';
  const oppHasMate = headerBottomPerspective.defense.level === 'mate';
  const playerInHisshi = headerBottomPerspective.defense.level === 'hisshi';
  const oppInHisshi = headerBottomPerspective.attack.level === 'hisshi';
  const playerCheckEscape = headerBottomPerspective.defense.level === 'check';
  const oppCheckEscape = headerBottomPerspective.attack.level === 'check';
  const playerInTsumero = headerBottomPerspective.defense.level === 'tsumero';
  const oppInTsumero = headerBottomPerspective.attack.level === 'tsumero';
  const playerInHisshiChance =
    headerBottomPerspective.defense.level === 'hisshi_chance';
  const oppInHisshiChance =
    headerBottomPerspective.attack.level === 'hisshi_chance';
  const playerInNitesuki = headerBottomPerspective.defense.level === 'nitesuki';
  const oppInNitesuki = headerBottomPerspective.attack.level === 'nitesuki';

  const totalMatchPlies = Math.max(
    endSummary?.moves ?? 0,
    hudMirror.moveCount,
    positionTimelineRef.current.length > 0
      ? positionTimelineRef.current.length - 1
      : 0,
  );
  const isMidGamePreview = isPlaying && reviewPlyIndex !== null;
  const reviewedKifuEntry =
    reviewPlyIndex !== null && reviewPlyIndex > 0
      ? shogiRef.current.kifu[reviewPlyIndex - 1] ?? null
      : null;
  const reviewedTag =
    reviewPlyIndex !== null
      ? (kifuMeta.tagsByPly[reviewPlyIndex] ?? null)
      : null;
  const hisshiCyclePlies = kifuMeta.hisshiCyclePlies;
  const hisshiCount = hisshiCyclePlies.length;
  const decisiveHisshiPly = kifuMeta.decisiveHisshiPly;
  const activeHisshiIdx =
    reviewPlyIndex !== null ? hisshiCyclePlies.indexOf(reviewPlyIndex) : -1;
  const nextCycleHisshiPly =
    hisshiCount > 0
      ? activeHisshiIdx >= 0
        ? hisshiCyclePlies[(activeHisshiIdx + 1) % hisshiCount]
        : hisshiCyclePlies[0]
      : null;
  const tsumeroCyclePlies = kifuMeta.tsumeroCyclePlies;
  const tsumeroCount = tsumeroCyclePlies.length;
  const decisiveTsumeroPly = kifuMeta.decisiveTsumeroPly;
  const activeTsumeroIdx =
    reviewPlyIndex !== null ? tsumeroCyclePlies.indexOf(reviewPlyIndex) : -1;
  const nextCycleTsumeroPly =
    tsumeroCount > 0
      ? activeTsumeroIdx >= 0
        ? tsumeroCyclePlies[(activeTsumeroIdx + 1) % tsumeroCount]
        : tsumeroCyclePlies[0]
      : null;
  const liveMateJumpPly =
    mateStartPly ??
    (kifuMeta.matePlies.length > 0
      ? kifuMeta.matePlies[kifuMeta.matePlies.length - 1]
      : null);

  const isResignEnded = Boolean(
    isMatchEnded &&
      shogiRef.current.resolution.type === 'WIN' &&
      shogiRef.current.resolution.reason === 'RESIGN' &&
      resignReason !== null,
  );
  const activeResignDiagnosis = useMemo(() => {
    if (!isResignEnded || !resignReason) return null;
    const fallback = buildFallbackResignDiagnosis(
      resignReason.resignedSide,
      resignReason.code,
      totalMatchPlies,
    );
    return {
      summaryLine: resignReason.summaryLine ?? fallback.summaryLine,
      quoteLine: resignReason.quoteLine ?? fallback.quoteLine,
      chips:
        resignReason.chips && resignReason.chips.length > 0
          ? resignReason.chips
          : fallback.chips,
      turningPoints: resignReason.turningPoints ?? fallback.turningPoints,
    };
  }, [isResignEnded, resignReason, totalMatchPlies]);

  const activeResignHighlightChip = useMemo(() => {
    if (!activeResignDiagnosis || !activeResignChipId || reviewPlyIndex !== null) {
      return null;
    }
    return (
      activeResignDiagnosis.chips.find((c) => c.id === activeResignChipId) ??
      null
    );
  }, [activeResignChipId, activeResignDiagnosis, reviewPlyIndex]);

  const canOfferAiResignContinue = Boolean(
    isResignEnded &&
      resignReason &&
      !resignReason.isHumanResign &&
      (reviewPlyIndex === null || reviewPlyIndex === totalMatchPlies),
  );

  const resignDrawerSummary = useMemo<ResignDrawerSummary | null>(() => {
    if (!isResignEnded || !activeResignDiagnosis) return null;
    return {
      summaryLine: activeResignDiagnosis.summaryLine,
      chips: activeResignDiagnosis.chips,
      turningPoints: activeResignDiagnosis.turningPoints,
      activeChipId: activeResignChipId,
      resignPly: totalMatchPlies,
      isAtResignPly:
        reviewPlyIndex === null || reviewPlyIndex === totalMatchPlies,
      onToggleChip: (chip) => handleToggleResignChip(chip, false),
      onClearChip: handleClearResignChip,
      onJumpToResignPly: handleReturnToFinalPly,
    };
  }, [
    activeResignChipId,
    activeResignDiagnosis,
    handleClearResignChip,
    handleReturnToFinalPly,
    handleToggleResignChip,
    isResignEnded,
    reviewPlyIndex,
    totalMatchPlies,
  ]);

  const resignWinnerMark =
    isResignEnded && shogiRef.current.resolution.type === 'WIN'
      ? formatSideMark(shogiRef.current.resolution.winner)
      : null;
  const kifuClosingFooterText =
    isResignEnded && resignReason && resignWinnerMark
      ? `まで${shogiRef.current.kifu.length}手で${resignWinnerMark}の勝ち（投了：${resignReason.shortLabel}）`
      : null;
  const kifuExportClosingLine =
    isResignEnded && resignReason && resignWinnerMark
      ? resignReason.isHumanResign
        ? `まで${shogiRef.current.kifu.length}手で${resignWinnerMark}の勝ち（投了）`
        : `まで${shogiRef.current.kifu.length}手で${resignWinnerMark}の勝ち（投了：${resignReason.shortLabel}）`
      : null;

  // Shared Turning-Point Summary Extractor (「勝敗の分かれ目」ハイライト要約)
  // Single source of truth driving BOTH the Result Modal & Kifu Drawer/Sheet.
  const gameHighlights = useMemo<GameHighlightItem[]>(() => {
    const kifu = shogiRef.current.kifu;
    const totalPlies = kifu.length;
    if (totalPlies === 0 && !(isResignEnded && resignReason)) return [];

    const byPly = new Map<
      number,
      GameHighlightItem & {severity: number}
    >();

    const upsert = (
      ply: number | null | undefined,
      label: GameHighlightItem['label'],
      tone: GameHighlightTone,
      severity: number,
      detail?: string,
    ) => {
      if (ply === null || ply === undefined || ply < 1 || ply > totalPlies) {
        return;
      }
      const entry = kifu[ply - 1];
      if (!entry) return;
      const existing = byPly.get(ply);
      if (existing && existing.severity >= severity) return;
      const tr = kifuMeta.tagsByPly[ply]?.transition;
      const isOppHighlight =
        label !== '投了終局' && Boolean(tr?.isOpponentThreat);
      const oppDetail =
        isOppHighlight && tr?.attacker
          ? `${formatPlainSideName(tr.attacker)}側の脅威成立`
          : undefined;
      byPly.set(ply, {
        ply,
        notation: entry.notation,
        label,
        badgeLabel: isOppHighlight ? `被・${label}` : undefined,
        detail: detail ?? oppDetail,
        tone,
        severity,
      });
    };

    const tagsByPly = kifuMeta.tagsByPly;

    // 1. 最初の詰めろ (amber): first regular Tsumero in the game (falling back to first/decisive Tsumero)
    if (kifuMeta.effectiveTsumeroPlies.length > 0) {
      const firstRegularTsumero =
        kifuMeta.effectiveTsumeroPlies.find(
          (p) => !tagsByPly[p]?.isTsumeroNogare,
        ) ?? kifuMeta.effectiveTsumeroPlies[0];
      upsert(firstRegularTsumero, '最初の詰めろ', 'amber', 2);
    }

    // 2. 逆転の攻防 (emerald): decisive counter-tsumero / reversal (詰めろ逃れの詰めろ・逆転) if one occurred
    let counterTsumeroPly: number | null = null;
    for (let p = 1; p <= totalPlies; p += 1) {
      if (
        tagsByPly[p]?.isTsumeroNogare ||
        tagsByPly[p]?.transition?.kind === 'reversal'
      ) {
        counterTsumeroPly = p;
      }
    }
    if (counterTsumeroPly !== null) {
      upsert(counterTsumeroPly, '逆転の攻防', 'emerald', 3);
    }

    // 3. 必至成立 (orange): FIRST move (ply N) of the decisive unbroken Hisshi chain, matching 必至へ
    if (decisiveHisshiPly !== null) {
      const delayingChecks = kifuMeta.decisiveHisshiDelayingChecks;
      const hisshiDetail =
        delayingChecks >= 2
          ? `連続王手${delayingChecks}回後も継続`
          : delayingChecks === 1
            ? '延命王手後も必至継続'
            : undefined;
      upsert(decisiveHisshiPly, '必至成立', 'orange', 4, hisshiDetail);
    }

    // 4. 詰み開始 (crimson): start of the forced mate sequence matching 詰み筋へ
    if (liveMateJumpPly !== null) {
      upsert(liveMateJumpPly, '詰み開始', 'crimson', 5);
    }

    // 5. Graceful Fallback: include 二手すき and/or 決着の一手 when no primary milestone occurred
    // (or when a game ended abruptly on the final move without earlier milestones)
    const hasPrimaryMilestone = byPly.size > 0;
    if (
      !hasPrimaryMilestone ||
      (isMatchEnded && byPly.size === 1 && liveMateJumpPly === totalPlies)
    ) {
      let nitesukiPly: number | null = null;
      for (let p = 1; p <= totalPlies; p += 1) {
        if (tagsByPly[p]?.isNitesuki) {
          nitesukiPly = p;
        }
      }
      if (nitesukiPly !== null) {
        upsert(nitesukiPly, '二手すき', 'teal', 1);
      }
    }
    if (!hasPrimaryMilestone && isMatchEnded && !isResignEnded) {
      upsert(totalPlies, '決着の一手', 'crimson', 6);
    }

    const sortedHighlights: GameHighlightItem[] = Array.from(byPly.values())
      .sort((a, b) => a.ply - b.ply)
      .slice(0, isResignEnded && resignReason ? 3 : 4)
      .map(({ply, notation, label, badgeLabel, detail, tone}) => ({
        ply,
        notation,
        label,
        badgeLabel,
        detail,
        tone,
      }));

    if (isResignEnded && resignReason) {
      const resignedSideLabel = formatSideMark(resignReason.resignedSide);
      sortedHighlights.push({
        ply: totalPlies,
        notation: `${resignedSideLabel} 投了〔${resignReason.shortLabel}〕`,
        label: '投了終局',
        badgeLabel: '投了',
        customSummary: `終局（${totalPlies}手）：${resignedSideLabel} 投了〔${resignReason.shortLabel}〕`,
        detail: resignReason.detail,
        tone: 'amber',
      });
    }

    return sortedHighlights;
  }, [
    decisiveHisshiPly,
    hudMirror.moveCount,
    isMatchEnded,
    isResignEnded,
    kifuMeta,
    liveMateJumpPly,
    resignReason,
  ]);

  const isReviewingPly =
    reviewPlyIndex !== null && (isPlaying || isMatchEnded);
  const humanSide: Side = hudMirror.playerSide;
  const bottomSide: Side = isBoardFlipped ? oppositeSide(humanSide) : humanSide;
  const topSide: Side = oppositeSide(bottomSide);
  const topIsHuman = !isSpectatorMode && topSide === humanSide;
  const bottomIsHuman = !isSpectatorMode && bottomSide === humanSide;

  const resignHighlightHandTop = useMemo<Set<HandPieceType> | null>(() => {
    const list = activeResignHighlightChip?.highlightHandSides;
    if (!list) return null;
    const found = list.find((h) => h.side === topSide);
    return found && found.pieces.length > 0 ? new Set(found.pieces) : null;
  }, [activeResignHighlightChip, topSide]);

  const resignHighlightHandBottom = useMemo<Set<HandPieceType> | null>(() => {
    const list = activeResignHighlightChip?.highlightHandSides;
    if (!list) return null;
    const found = list.find((h) => h.side === bottomSide);
    return found && found.pieces.length > 0 ? new Set(found.pieces) : null;
  }, [activeResignHighlightChip, bottomSide]);

  const canRenderAssistPanels = Boolean(
    assistMode !== 'off' &&
      !isResultModalOpen &&
      (isReviewingPly || isPlaying),
  );
  const topAttackAssist = attackAssistBySide[topSide];
  const bottomAttackAssist = attackAssistBySide[bottomSide];
  const topAssistResolved = canRenderAssistPanels
    ? resolveEffectiveAssistTab(
        topSide,
        assistMode,
        topAttackAssist,
        defenseAssist,
        manualAssistTabs[topSide],
      )
    : {hasAttack: false, hasDefense: false, autoTab: null, activeTab: null};
  const bottomAssistResolved = canRenderAssistPanels
    ? resolveEffectiveAssistTab(
        bottomSide,
        assistMode,
        bottomAttackAssist,
        defenseAssist,
        manualAssistTabs[bottomSide],
      )
    : {hasAttack: false, hasDefense: false, autoTab: null, activeTab: null};

  const showDefenseAssistPanel = Boolean(
    topAssistResolved.activeTab !== null ||
      bottomAssistResolved.activeTab !== null,
  );

  // Derived display state for Symmetric 3-Tier Left (topSide) & Right (bottomSide) Outer Columns
  // Uses `previewDisplayPly` during Phase 1 of a kifu jump so both board & flanking Komadai show N-1 cleanly!
  const effectiveDisplayPly = previewDisplayPly ?? reviewPlyIndex;
  const activeReviewSnap =
    effectiveDisplayPly !== null
      ? (positionTimelineRef.current[effectiveDisplayPly] ?? null)
      : null;
  const displayBoard = activeReviewSnap
    ? activeReviewSnap.board
    : shogiRef.current.board;
  const displayHands = activeReviewSnap
    ? activeReviewSnap.hands
    : shogiRef.current.hands;
  const displayTurn: Side = activeReviewSnap
    ? activeReviewSnap.turn
    : hudMirror.turn;
  const displayResolution = activeReviewSnap
    ? activeReviewSnap.resolution
    : shogiRef.current.resolution;
  const displayMateAnalysisForSide = activeReviewSnap
    ? getMateAnalysisForPerspective(activeReviewSnap, bottomSide)
    : hudMirror.mateAnalysis;
  const displayStateForNyugyoku = activeReviewSnap
    ? buildStateFromSnapshot(activeReviewSnap, shogiRef.current)
    : shogiRef.current;
  const displayTopCastle = detectCastleFormation(displayBoard, topSide);
  const displayBottomCastle = detectCastleFormation(displayBoard, bottomSide);
  const displayTopNyugyoku = evaluateNyugyoku(displayStateForNyugyoku, topSide);
  const displayBottomNyugyoku = evaluateNyugyoku(
    displayStateForNyugyoku,
    bottomSide,
  );
  const topDiffForLabel = topSide === 'SENTE' ? senteAiDiff : goteAiDiff;
  const botDiffForLabel = bottomSide === 'SENTE' ? senteAiDiff : goteAiDiff;
  const topStyleForLabel =
    topSide === 'SENTE'
      ? aiSettings.spectatorSenteStyle
      : aiSettings.spectatorGoteStyle;
  const botStyleForLabel =
    bottomSide === 'SENTE'
      ? aiSettings.spectatorSenteStyle
      : aiSettings.spectatorGoteStyle;
  const topDefenseForLabel =
    topSide === 'SENTE'
      ? aiSettings.spectatorSenteDefense
      : aiSettings.spectatorGoteDefense;
  const botDefenseForLabel =
    bottomSide === 'SENTE'
      ? aiSettings.spectatorSenteDefense
      : aiSettings.spectatorGoteDefense;
  const topTacticalBiasForLabel =
    topSide === 'SENTE'
      ? aiSettings.spectatorSenteTacticalBias
      : aiSettings.spectatorGoteTacticalBias;
  const botTacticalBiasForLabel =
    bottomSide === 'SENTE'
      ? aiSettings.spectatorSenteTacticalBias
      : aiSettings.spectatorGoteTacticalBias;
  const topThinkingModeForLabel: AIThinkingMode = isSpectatorMode
    ? topSide === 'SENTE'
      ? aiSettings.spectatorSenteThinkingMode
      : aiSettings.spectatorGoteThinkingMode
    : aiSettings.thinkingMode;
  const botThinkingModeForLabel: AIThinkingMode = isSpectatorMode
    ? bottomSide === 'SENTE'
      ? aiSettings.spectatorSenteThinkingMode
      : aiSettings.spectatorGoteThinkingMode
    : aiSettings.thinkingMode;

  const topNameplateLabel = isSpectatorMode
    ? `${topSide === 'SENTE' ? '先手AI' : '後手AI'}（${DIFFICULTY_INFO[topDiffForLabel].shortName}）`
    : topIsHuman
      ? 'あなた'
      : DIFFICULTY_INFO[difficulty].opponentName;
  const bottomNameplateLabel = isSpectatorMode
    ? `${bottomSide === 'SENTE' ? '先手AI' : '後手AI'}（${DIFFICULTY_INFO[botDiffForLabel].shortName}）`
    : bottomIsHuman
      ? 'あなた'
      : DIFFICULTY_INFO[difficulty].opponentName;

  const topStrategyPill: SideStrategyPillInfo | null = isSpectatorMode
    ? {
        attackLabel: AI_STYLE_INFO[topStyleForLabel].shortLabel,
        castleTargetLabel:
          AI_DEFENSE_TACTIC_INFO[topDefenseForLabel].shortLabel,
        tacticalFocus: topTacticalBiasForLabel,
        tacticalFocusLabel:
          AI_TACTICAL_FOCUS_INFO[topTacticalBiasForLabel].shortLabel,
        thinkingMode: topThinkingModeForLabel,
        thinkingModeBadge: AI_THINKING_MODE_INFO[topThinkingModeForLabel].badgeLabel,
        thinkingModeLabel: AI_THINKING_MODE_INFO[topThinkingModeForLabel].label,
        isAutoAttack:
          topSide === 'SENTE'
            ? aiSettings.spectatorSenteStyleIsAuto
            : aiSettings.spectatorGoteStyleIsAuto,
        isAutoCastle:
          topSide === 'SENTE'
            ? aiSettings.spectatorSenteDefenseIsAuto
            : aiSettings.spectatorGoteDefenseIsAuto,
        isAutoTacticalFocus:
          topSide === 'SENTE'
            ? aiSettings.spectatorSenteTacticalBiasIsAuto
            : aiSettings.spectatorGoteTacticalBiasIsAuto,
        isAutoThinkingMode:
          topSide === 'SENTE'
            ? aiSettings.spectatorSenteThinkingModeIsAuto
            : aiSettings.spectatorGoteThinkingModeIsAuto,
      }
    : topIsHuman
      ? null
      : {
          attackLabel: AI_STYLE_INFO[aiSettings.aiStyle].shortLabel,
          castleTargetLabel:
            AI_DEFENSE_TACTIC_INFO[aiSettings.aiDefenseTactic].shortLabel,
          tacticalFocus: aiSettings.tacticalBias,
          tacticalFocusLabel:
            AI_TACTICAL_FOCUS_INFO[aiSettings.tacticalBias].shortLabel,
          thinkingMode: aiSettings.thinkingMode,
          thinkingModeBadge: AI_THINKING_MODE_INFO[aiSettings.thinkingMode].badgeLabel,
          thinkingModeLabel: AI_THINKING_MODE_INFO[aiSettings.thinkingMode].label,
          isAutoAttack: aiSettings.aiStyleIsAuto,
          isAutoCastle: aiSettings.aiDefenseIsAuto,
          isAutoTacticalFocus: aiSettings.tacticalBiasIsAuto,
          isAutoThinkingMode: aiSettings.thinkingModeIsAuto,
        };

  const bottomStrategyPill: SideStrategyPillInfo | null = isSpectatorMode
    ? {
        attackLabel: AI_STYLE_INFO[botStyleForLabel].shortLabel,
        castleTargetLabel:
          AI_DEFENSE_TACTIC_INFO[botDefenseForLabel].shortLabel,
        tacticalFocus: botTacticalBiasForLabel,
        tacticalFocusLabel:
          AI_TACTICAL_FOCUS_INFO[botTacticalBiasForLabel].shortLabel,
        thinkingMode: botThinkingModeForLabel,
        thinkingModeBadge: AI_THINKING_MODE_INFO[botThinkingModeForLabel].badgeLabel,
        thinkingModeLabel: AI_THINKING_MODE_INFO[botThinkingModeForLabel].label,
        isAutoAttack:
          bottomSide === 'SENTE'
            ? aiSettings.spectatorSenteStyleIsAuto
            : aiSettings.spectatorGoteStyleIsAuto,
        isAutoCastle:
          bottomSide === 'SENTE'
            ? aiSettings.spectatorSenteDefenseIsAuto
            : aiSettings.spectatorGoteDefenseIsAuto,
        isAutoTacticalFocus:
          bottomSide === 'SENTE'
            ? aiSettings.spectatorSenteTacticalBiasIsAuto
            : aiSettings.spectatorGoteTacticalBiasIsAuto,
        isAutoThinkingMode:
          bottomSide === 'SENTE'
            ? aiSettings.spectatorSenteThinkingModeIsAuto
            : aiSettings.spectatorGoteThinkingModeIsAuto,
      }
    : bottomIsHuman
      ? null
      : {
          attackLabel: AI_STYLE_INFO[aiSettings.aiStyle].shortLabel,
          castleTargetLabel:
            AI_DEFENSE_TACTIC_INFO[aiSettings.aiDefenseTactic].shortLabel,
          tacticalFocus: aiSettings.tacticalBias,
          tacticalFocusLabel:
            AI_TACTICAL_FOCUS_INFO[aiSettings.tacticalBias].shortLabel,
          thinkingMode: aiSettings.thinkingMode,
          thinkingModeBadge: AI_THINKING_MODE_INFO[aiSettings.thinkingMode].badgeLabel,
          thinkingModeLabel: AI_THINKING_MODE_INFO[aiSettings.thinkingMode].label,
          isAutoAttack: aiSettings.aiStyleIsAuto,
          isAutoCastle: aiSettings.aiDefenseIsAuto,
          isAutoTacticalFocus: aiSettings.tacticalBiasIsAuto,
          isAutoThinkingMode: aiSettings.thinkingModeIsAuto,
        };

  const directivePlyForCalc = activeReviewSnap
    ? activeReviewSnap.ply
    : hudMirror.moveCount;
  const displayInCheckForHud = activeReviewSnap
    ? activeReviewSnap.inCheck
    : hudMirror.inCheck;
  const topCrisisHud = useMemo(
    () =>
      computeUnifiedKingCrisisStatus(
        displayMateAnalysisForSide,
        topSide,
        displayInCheckForHud && displayTurn === topSide,
      ),
    [displayInCheckForHud, displayMateAnalysisForSide, displayTurn, topSide],
  );
  const bottomCrisisHud = useMemo(
    () =>
      computeUnifiedKingCrisisStatus(
        displayMateAnalysisForSide,
        bottomSide,
        displayInCheckForHud && displayTurn === bottomSide,
      ),
    [bottomSide, displayInCheckForHud, displayMateAnalysisForSide, displayTurn],
  );

  const topCommanderDirective = useMemo<KingCommanderDirective | null>(() => {
    if (
      topIsHuman ||
      (topStrategyPill?.thinkingMode !== 'king_commander' &&
        topStrategyPill?.thinkingMode !== 'piece_autonomy')
    ) {
      return null;
    }
    return computeKingCommanderDirective(
      displayBoard,
      displayHands,
      topSide,
      directivePlyForCalc,
      {
        updateHysteresis: false,
        hasVerifiedKingCrisis: topCrisisHud.hasVerifiedCrisis,
        kingThreatKind: topCrisisHud.threatKind,
        inCheck: topCrisisHud.inCheck,
      },
    );
  }, [
    directivePlyForCalc,
    displayBoard,
    displayHands,
    topCrisisHud.hasVerifiedCrisis,
    topCrisisHud.inCheck,
    topCrisisHud.threatKind,
    topIsHuman,
    topSide,
    topStrategyPill?.thinkingMode,
  ]);
  const displayAdoptedProposals = useMemo<
    Record<Side, AdoptedProposalInfo | null>
  >(() => {
    if (effectiveDisplayPly !== null) {
      return getLatestAdoptedProposalsUpToPly(
        positionTimelineRef.current,
        effectiveDisplayPly,
      );
    }
    return lastAdoptedProposal;
  }, [effectiveDisplayPly, lastAdoptedProposal]);
  const bottomCommanderDirective = useMemo<KingCommanderDirective | null>(() => {
    if (
      bottomIsHuman ||
      (bottomStrategyPill?.thinkingMode !== 'king_commander' &&
        bottomStrategyPill?.thinkingMode !== 'piece_autonomy')
    ) {
      return null;
    }
    return computeKingCommanderDirective(
      displayBoard,
      displayHands,
      bottomSide,
      directivePlyForCalc,
      {
        updateHysteresis: false,
        hasVerifiedKingCrisis: bottomCrisisHud.hasVerifiedCrisis,
        kingThreatKind: bottomCrisisHud.threatKind,
        inCheck: bottomCrisisHud.inCheck,
      },
    );
  }, [
    bottomCrisisHud.hasVerifiedCrisis,
    bottomCrisisHud.inCheck,
    bottomCrisisHud.threatKind,
    bottomIsHuman,
    bottomSide,
    bottomStrategyPill?.thinkingMode,
    directivePlyForCalc,
    displayBoard,
    displayHands,
  ]);

  const topEndBadge =
    displayResolution.type === 'WIN'
      ? displayResolution.winner === topSide
        ? '勝利'
        : displayResolution.reason === 'RESIGN'
          ? '投了'
          : '終局'
      : displayResolution.type === 'DRAW'
        ? '引分'
        : null;
  const bottomEndBadge =
    displayResolution.type === 'WIN'
      ? displayResolution.winner === bottomSide
        ? '勝利'
        : displayResolution.reason === 'RESIGN'
          ? '投了'
          : '終局'
      : displayResolution.type === 'DRAW'
        ? '引分'
        : null;
  const isViewingFinalResignPosition = Boolean(
    isResignEnded &&
      resignReason !== null &&
      (reviewPlyIndex === null || reviewPlyIndex === totalMatchPlies),
  );
  const topResignedTagLabel =
    isViewingFinalResignPosition && resignReason?.resignedSide === topSide
      ? `投了（${resignReason.shortLabel}）`
      : null;
  const bottomResignedTagLabel =
    isViewingFinalResignPosition && resignReason?.resignedSide === bottomSide
      ? `投了（${resignReason.shortLabel}）`
      : null;
  const topIsActiveTurn =
    displayTurn === topSide && displayResolution.type === 'ONGOING';
  const bottomIsActiveTurn =
    displayTurn === bottomSide && displayResolution.type === 'ONGOING';
  const topThinking = activeReviewSnap
    ? false
    : isSpectatorMode
      ? topIsActiveTurn && !spectatorPaused
      : !topIsHuman && hudMirror.aiThinking;
  const bottomThinking = activeReviewSnap
    ? false
    : isSpectatorMode
      ? bottomIsActiveTurn && !spectatorPaused
      : !bottomIsHuman && hudMirror.aiThinking;
  const activeTurnAttackAssistForCards =
    attackAssistBySide[displayTurn] &&
    !attackAssistBySide[displayTurn]?.isUndefendedThreat
      ? attackAssistBySide[displayTurn]
      : null;
  const showMateCardsForReviewSide = Boolean(
    activeReviewSnap &&
      ((mateStartPly !== null && activeReviewSnap.ply === mateStartPly) ||
        reviewedTag?.hasMate ||
        reviewedTag?.isMateContinuation ||
        reviewedTag?.isHisshi ||
        reviewedTag?.isHisshiContinuation ||
        reviewedTag?.isTsumeroNogare ||
        reviewedTag?.isTsumero ||
        reviewedTag?.isTsumeroContinuation ||
        reviewedTag?.isNitesuki ||
        reviewedTag?.isNitesukiContinuation ||
        Boolean(activeTurnAttackAssistForCards?.active) ||
        isMidGamePreview) &&
      (displayMateAnalysisForSide !== null ||
        Boolean(activeTurnAttackAssistForCards?.active)),
  );
  // Canonical checkmated & in-check sides for strictly mirrored Left (topSide) & Right (bottomSide) cards
  const displayCheckmatedSide: Side | null =
    displayResolution.type === 'WIN' && displayResolution.reason === 'CHECKMATE'
      ? oppositeSide(displayResolution.winner)
      : null;
  const displayInCheckSide: Side | null =
    displayResolution.type === 'ONGOING' &&
    isInCheck(displayBoard, displayTurn)
      ? displayTurn
      : null;
  const isTopKomadaiInteractive = isReviewingPly
    ? Boolean(topAssistResolved.activeTab !== null)
    : Boolean(
        topIsHuman &&
          isPlaying &&
          !isMidGamePreview &&
          !hudMirror.aiThinking &&
          hudMirror.turn === humanSide &&
          shogiRef.current.resolution.type === 'ONGOING',
      );
  const isBottomKomadaiInteractive = isReviewingPly
    ? Boolean(bottomAssistResolved.activeTab !== null)
    : Boolean(
        bottomIsHuman &&
          isPlaying &&
          !isMidGamePreview &&
          !hudMirror.aiThinking &&
          hudMirror.turn === humanSide &&
          shogiRef.current.resolution.type === 'ONGOING',
      );

  // Highlight hand piece types that have verified Attack or Defense drop moves synced with the active tab
  const assistDropPiecesBySide = useMemo<{
    defenseTop: Set<HandPieceType> | null;
    defenseBottom: Set<HandPieceType> | null;
    attackTop: Set<HandPieceType> | null;
    attackBottom: Set<HandPieceType> | null;
  }>(() => {
    let defenseTop: Set<HandPieceType> | null = null;
    let defenseBottom: Set<HandPieceType> | null = null;
    let attackTop: Set<HandPieceType> | null = null;
    let attackBottom: Set<HandPieceType> | null = null;

    if (
      topAssistResolved.activeTab === 'defense' &&
      defenseAssist?.active &&
      defenseAssist.defenderSide === topSide
    ) {
      const s = new Set<HandPieceType>();
      for (const info of defenseAssist.moveSafetyMap.values()) {
        if (
          info.move.isDrop &&
          (info.safety === 'safe' || info.safety === 'tsumero_nogare')
        ) {
          s.add(info.move.pieceType as HandPieceType);
        }
      }
      if (s.size > 0) defenseTop = s;
    } else if (
      topAssistResolved.activeTab === 'attack' &&
      topAttackAssist?.active &&
      !topAttackAssist.isUndefendedThreat &&
      topAttackAssist.attackerSide === topSide
    ) {
      const s = new Set<HandPieceType>();
      for (const mKey of topAttackAssist.attackMoveMap.keys()) {
        if (mKey.startsWith('D:')) {
          const pt = mKey.slice(2, 3) as HandPieceType;
          s.add(pt);
        }
      }
      if (s.size > 0) attackTop = s;
    }

    if (
      bottomAssistResolved.activeTab === 'defense' &&
      defenseAssist?.active &&
      defenseAssist.defenderSide === bottomSide
    ) {
      const s = new Set<HandPieceType>();
      for (const info of defenseAssist.moveSafetyMap.values()) {
        if (
          info.move.isDrop &&
          (info.safety === 'safe' || info.safety === 'tsumero_nogare')
        ) {
          s.add(info.move.pieceType as HandPieceType);
        }
      }
      if (s.size > 0) defenseBottom = s;
    } else if (
      bottomAssistResolved.activeTab === 'attack' &&
      bottomAttackAssist?.active &&
      !bottomAttackAssist.isUndefendedThreat &&
      bottomAttackAssist.attackerSide === bottomSide
    ) {
      const s = new Set<HandPieceType>();
      for (const mKey of bottomAttackAssist.attackMoveMap.keys()) {
        if (mKey.startsWith('D:')) {
          const pt = mKey.slice(2, 3) as HandPieceType;
          s.add(pt);
        }
      }
      if (s.size > 0) attackBottom = s;
    }

    return {defenseTop, defenseBottom, attackTop, attackBottom};
  }, [
    bottomAttackAssist,
    bottomAssistResolved.activeTab,
    bottomSide,
    defenseAssist,
    topAttackAssist,
    topAssistResolved.activeTab,
    topSide,
  ]);
  const inlineKifuActivePly =
    previewTargetPly !== null
      ? previewTargetPly
      : reviewPlyIndex !== null
        ? reviewPlyIndex
        : isMatchEnded
          ? totalMatchPlies
          : shogiRef.current.moveCount > 0
            ? shogiRef.current.moveCount
            : null;

  const getDefensePanelIdentity = (
    da: DefenseAssistResult,
    side: 'top' | 'bottom',
  ) => {
    const sideMark = da.defenderSide === 'SENTE' ? '▲先手' : '△後手';
    const roleTag = isSpectatorMode
      ? side === 'top'
        ? '上側'
        : '下側'
      : da.defenderSide === humanSide
        ? '自分側'
        : '相手側';
    return {
      sideMark,
      roleTag,
      headerTitle: `受けアシスト（${sideMark}・${roleTag}）`,
    };
  };

  const reviewNextActualMove =
    isReviewingPly && reviewPlyIndex !== null && reviewPlyIndex < totalMatchPlies
      ? (positionTimelineRef.current[reviewPlyIndex + 1]?.lastMove ?? null)
      : null;
  const reviewNextActualMoveKey = reviewNextActualMove
    ? getDefenseMoveKey(reviewNextActualMove)
    : null;
  const reviewNextActualKifu =
    isReviewingPly && reviewPlyIndex !== null && reviewPlyIndex < totalMatchPlies
      ? (shogiRef.current.kifu[reviewPlyIndex] ?? null)
      : null;
  const reviewNextActualInfo =
    reviewNextActualMoveKey && defenseAssist?.active
      ? (defenseAssist.moveSafetyMap.get(reviewNextActualMoveKey) ?? null)
      : null;
  const reviewNextActualSafety = reviewNextActualInfo?.safety ?? null;

  const renderDefenseSafetySummary = (
    da: DefenseAssistResult,
    extraWrapperClass = '',
  ) => {
    const activeSelectedSummary =
      selectedDefenseSummary?.side === da.defenderSide
        ? selectedDefenseSummary
        : null;
    const safeCount = activeSelectedSummary
      ? activeSelectedSummary.safe
      : da.totalSafeMoves;
    const counterCount = activeSelectedSummary
      ? activeSelectedSummary.counter
      : da.totalCounterMoves;
    const dangerCount = activeSelectedSummary
      ? activeSelectedSummary.danger
      : da.totalDangerMoves;
    const testId = activeSelectedSummary
      ? 'defense-selected-summary'
      : 'defense-total-summary';

    return (
      <div
        data-testid={testId}
        className={`w-full flex flex-wrap items-center gap-1 text-[11.5px] font-extrabold tabular-nums ${extraWrapperClass}`}>
        {activeSelectedSummary && (
          <span className="text-[11.5px] font-bold text-[#4A3828] whitespace-nowrap shrink-0">
            選択中：
          </span>
        )}
        {safeCount === 0 ? (
          activeSelectedSummary && da.totalSafeMoves > 0 ? (
            <span className="w-full px-2 py-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] text-center leading-relaxed break-words">
              この駒では防げず（× {dangerCount}手
              {activeSelectedSummary.topDangerReason
                ? `：${activeSelectedSummary.topDangerReason}`
                : ''}
              ）
            </span>
          ) : (
            <span className="w-full px-2 py-1.5 rounded-md border border-[#FDA4AF] bg-[#FFF1F2] text-[#9F1239] text-center leading-relaxed break-words">
              {getNoEscapeMessage(da)}
            </span>
          )
        ) : (
          <>
            <span className="px-2 py-0.5 rounded-md border border-[#6EE7B7] bg-[#ECFDF5] text-[#047857] whitespace-nowrap">
              ○ 防げる手 {safeCount}手
            </span>
            {counterCount > 0 && (
              <span className="px-2 py-0.5 rounded-md border border-[#FCD34D] bg-[#FFFBEB] text-[#B45309] whitespace-nowrap">
                ★ 逆転の攻防 {counterCount}手
              </span>
            )}
            <span className="px-2 py-0.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] whitespace-nowrap">
              × 次で詰む手 {dangerCount}手
            </span>
          </>
        )}
      </div>
    );
  };

  const renderAssistModeTabs = (
    side: 'top' | 'bottom',
    targetSide: Side,
    activeTab: AssistTabKind,
  ) => (
    <div
      role="tablist"
      aria-label="攻め・受け切替タブ"
      data-testid={`assist-tabs-${side}`}
      className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#2E2117]/15 border border-[#B59A72]/70 shrink-0">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'attack'}
        data-testid={`assist-tab-attack-${side}`}
        onClick={() => handleSelectAssistTab(targetSide, 'attack')}
        className={`px-2 py-1 rounded text-[11.5px] font-extrabold leading-none whitespace-nowrap border transition-colors ${
          activeTab === 'attack'
            ? 'bg-[#065F46] text-[#FEF3C7] border-[#F59E0B] shadow-sm'
            : 'bg-[#FAF5E9]/90 text-[#3A2C21] border-transparent hover:bg-[#EFE5CE]'
        }`}>
        攻め
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'defense'}
        data-testid={`assist-tab-defense-${side}`}
        onClick={() => handleSelectAssistTab(targetSide, 'defense')}
        className={`px-2 py-1 rounded text-[11.5px] font-extrabold leading-none whitespace-nowrap border transition-colors ${
          activeTab === 'defense'
            ? 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74] shadow-sm'
            : 'bg-[#FAF5E9]/90 text-[#3A2C21] border-transparent hover:bg-[#EFE5CE]'
        }`}>
        受け
      </button>
    </div>
  );

  const renderDefenseAssistPanel = (
    variant: 'landscape' | 'portrait',
    side: 'top' | 'bottom',
  ) => {
    const resolved = side === 'top' ? topAssistResolved : bottomAssistResolved;
    const activeTab = resolved.activeTab;
    if (!activeTab) return null;

    const isTop = side === 'top';
    const targetSide: Side = isTop ? topSide : bottomSide;
    const sideMark = targetSide === 'SENTE' ? '▲先手' : '△後手';
    const roleTag = isSpectatorMode
      ? isTop
        ? '上側'
        : '下側'
      : targetSide === humanSide
        ? '自分側'
        : '相手側';
    const showMutualTabs = resolved.hasAttack && resolved.hasDefense;

    // --- ATTACK ASSIST VIEW (Active-Turn Teal/Gold OR Non-Turn `放置時の狙い筋` Dashed Teal/Indigo) ---
    const sideAttackAssist = attackAssistBySide[targetSide];
    if (
      activeTab === 'attack' &&
      sideAttackAssist?.active &&
      sideAttackAssist.attackerSide === targetSide
    ) {
      const aa = sideAttackAssist;
      const isUndefended = Boolean(aa.isUndefendedThreat);
      const isUndefendedHisshi = isUndefended && aa.threatKind === 'hisshi';
      const isGoldTier =
        isUndefendedHisshi ||
        (!isUndefended && (aa.level === 'mate' || aa.level === 'hisshi'));
      const attackHeaderTitle = isUndefendedHisshi
        ? `必至成立・次の詰み筋（${sideMark}）`
        : isUndefended
          ? `放置時の狙い筋（${sideMark}）`
          : `攻めアシスト（${sideMark}）`;
      const topMatePlies = aa.candidates[0]?.matePlies ?? null;
      const undefendedRightPill = isUndefendedHisshi
        ? '必至成立'
        : '相手が受けなければ';
      const undefendedSubPill =
        aa.threatKind === 'hisshi'
          ? topMatePlies
            ? `どの受けでも次で詰み（${topMatePlies}手詰）`
            : 'どの受けでも次で詰み'
          : aa.threatKind === 'nitesuki'
            ? '放置なら2手で詰み圏'
            : topMatePlies
              ? `相手が受けなければ${topMatePlies}手詰`
              : '相手が受けなければ詰み';
      const activeAttackSubtitle =
        aa.level === 'mate'
          ? topMatePlies
            ? `${topMatePlies}手詰の初手候補`
            : '逃れぬ詰み手順の初手'
          : aa.level === 'hisshi'
            ? '相手が受けても次で詰む一手'
            : aa.level === 'tsumero'
              ? '相手が受けなければ次で詰み'
              : '①詰めろ狙い → ②放置なら詰めろ';

      const renderAttackCandidateRow = (
        cand: AttackCandidate,
        compactPortrait: boolean,
      ) => {
        const isActualPlayed =
          !isUndefended &&
          reviewNextActualMoveKey !== null &&
          cand.moveKey === reviewNextActualMoveKey;
        const routePillCls = isUndefended
          ? 'bg-indigo-50/95 text-indigo-900 border-indigo-300/85'
          : isGoldTier
            ? 'bg-amber-100/90 text-amber-950 border-amber-300/90'
            : 'bg-white/85 text-teal-900 border-teal-300/85';
        const reasonPillCls = isUndefended
          ? 'bg-slate-50/95 text-slate-800 border-indigo-200/80'
          : isGoldTier
            ? 'bg-amber-50/95 text-amber-900 border-amber-200/90'
            : 'bg-teal-50/95 text-teal-800 border-teal-200/80';

        if (cand.level === 'nitesuki') {
          const step2PliesLabel = cand.followUpMatePlies
            ? isUndefended
              ? `／${cand.followUpMatePlies}手詰`
              : `・次${cand.followUpMatePlies}手詰の詰めろ`
            : isUndefended
              ? '／詰み筋'
              : '・詰めろ';
          return (
            <button
              key={cand.moveKey}
              type="button"
              onClick={() => handlePreviewAttackCandidate(cand, aa)}
              data-testid={`attack-cand-${cand.level}`}
              data-undefended-threat={isUndefended ? 'true' : 'false'}
              title={`${cand.displayLine ?? `${cand.kifuLabel}（${cand.route}）`}（タップで盤上にハイライト）`}
              className={`w-full px-1.5 py-1 rounded-lg border text-left flex flex-col gap-0.5 transition-colors ${
                isActualPlayed
                  ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]'
                  : isUndefended
                    ? 'bg-white/80 hover:bg-[#E0E7FF]/75 border-dashed border-[#6366F1]/70'
                    : 'bg-[#CCFBF1]/60 hover:bg-[#99F6E4]/75 border-[#5EEAD4]'
              }`}>
              <div className="w-full flex flex-wrap items-center justify-between gap-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                      isUndefended
                        ? 'bg-[#3730A3] text-[#EEF2FF] border-[#A5B4FC]'
                        : getAttackLevelBadgeClass('nitesuki')
                    }`}>
                    {isUndefended ? '①詰めろ' : '①狙い手'}
                  </span>
                  <span
                    className="text-[13px] font-extrabold text-[#134E4A] whitespace-nowrap truncate"
                    style={{fontFamily: THEME.fontSerif}}>
                    {cand.kifuLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    data-testid="attack-cand-route"
                    className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap tabular-nums ${routePillCls}`}>
                    {cand.route}
                  </span>
                  {isActualPlayed && (
                    <span className="px-1.5 py-0.5 rounded bg-[#92400E] text-[#FFFBEB] text-[11px] font-extrabold leading-none shrink-0">
                      実戦
                    </span>
                  )}
                </div>
              </div>
              <div className="w-full flex items-center min-w-0">
                <span
                  data-testid="attack-cand-reason"
                  className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-bold leading-snug break-words max-w-full ${reasonPillCls}`}>
                  {cand.reason}
                </span>
              </div>
              {(cand.followUpLine ||
                (cand.followUpKifuLabel && cand.followUpRoute)) && (
                <div
                  data-testid="attack-cand-followup"
                  title={
                    cand.followUpLine ??
                    `→ 放置なら ② ${cand.followUpKifuLabel}（${cand.followUpRoute}${step2PliesLabel}）`
                  }
                  className={`w-full text-[12.5px] font-bold leading-relaxed break-words ${
                    isUndefended ? 'text-[#312E81]' : 'text-[#0F766E]'
                  }`}
                  style={{fontFamily: THEME.fontSerif}}>
                  {cand.followUpLine ??
                    `→ 放置なら ② ${cand.followUpKifuLabel}（${cand.followUpRoute}${step2PliesLabel}）`}
                </div>
              )}
            </button>
          );
        }

        return (
          <button
            key={cand.moveKey}
            type="button"
            onClick={() => handlePreviewAttackCandidate(cand, aa)}
            data-testid={`attack-cand-${cand.level}`}
            data-undefended-threat={isUndefended ? 'true' : 'false'}
            title={`${cand.categoryLabel}：${cand.kifuLabel}（${cand.route}${cand.matePlies ? `／${cand.matePlies}手詰` : ''}・${cand.reason}）`}
            className={`w-full px-2 py-1.5 rounded-lg border text-left flex flex-col gap-1 transition-colors ${
              compactPortrait ? 'min-h-[48px]' : ''
            } ${
              isActualPlayed
                ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]'
                : isUndefended
                  ? 'bg-white/90 hover:bg-[#E0E7FF]/75 border-dashed border-[#0F766E]/70'
                  : isGoldTier
                    ? 'bg-[#FEFCE8] hover:bg-[#FEF3C7] border-[#F59E0B]/75'
                    : 'bg-[#CCFBF1]/60 hover:bg-[#99F6E4]/75 border-[#5EEAD4]'
            }`}>
            {/* Line 1: Official Kifu notation + explicit coordinate route pill + mate/tag badge */}
            <div className="w-full flex flex-wrap items-center justify-between gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span
                  className="text-[13px] font-extrabold text-[#134E4A] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  {cand.kifuLabel}
                </span>
                <span
                  data-testid="attack-cand-route"
                  className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 tabular-nums ${routePillCls}`}>
                  {cand.route}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isActualPlayed && (
                  <span className="px-1.5 py-0.5 rounded bg-[#92400E] text-[#FFFBEB] text-[11px] font-extrabold leading-none shrink-0">
                    実戦
                  </span>
                )}
                <span
                  className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                    isUndefended
                      ? 'bg-[#0F766E] text-[#FEF9C3] border-[#99F6E4]'
                      : getAttackLevelBadgeClass(cand.level)
                  }`}>
                  {cand.badgeLabel}
                </span>
              </div>
            </div>
            {/* Line 2: Clear readable Shogi reason label */}
            <div className="w-full flex items-center justify-between gap-1 min-w-0">
              <span
                data-testid="attack-cand-reason"
                className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-bold leading-snug break-words max-w-full ${reasonPillCls}`}>
                {cand.reason}
              </span>
            </div>
            {/* Line 3: Readable continuation PV (`手順：...（7手詰）` / `放置なら ▲○○ まで1手詰`) */}
            {cand.followUpLine ? (
              <div
                data-testid="attack-cand-followup"
                title={cand.followUpLine}
                className={`w-full text-[12.5px] font-bold leading-relaxed break-words ${
                  isUndefended
                    ? 'text-[#312E81]'
                    : isGoldTier
                      ? 'text-[#92400E]'
                      : 'text-[#0F766E]'
                }`}
                style={{fontFamily: THEME.fontSerif}}>
                {cand.followUpLine}
              </div>
            ) : !isUndefended &&
              (cand.level === 'tsumero' || cand.level === 'hisshi') &&
              cand.followUpKifuLabel &&
              cand.followUpRoute ? (
              <div
                data-testid="attack-cand-followup"
                className="w-full text-[12.5px] font-bold text-[#0F766E] leading-relaxed break-words"
                style={{fontFamily: THEME.fontSerif}}>
                放置なら {cand.followUpKifuLabel}（{cand.followUpRoute}
                {cand.followUpMatePlies ? `／${cand.followUpMatePlies}手詰` : ''}）
              </div>
            ) : null}
          </button>
        );
      };

      if (variant === 'portrait') {
        return (
          <div
            data-testid="attack-assist-panel"
            data-assist-tab="attack"
            data-attack-side={side}
            data-attacker-side={aa.attackerSide}
            data-attack-level={aa.level}
            data-undefended-threat={isUndefended ? 'true' : 'false'}
            data-threat-kind={aa.threatKind ?? ''}
            className={`w-full max-w-full overflow-x-hidden px-2.5 py-1.5 text-[#134E4A] z-20 shrink-0 shadow ${
              isUndefended
                ? isTop
                  ? 'bg-gradient-to-r from-[#F0FDFA] to-[#EEF2FF] border-b-2 border-dashed border-[#0F766E]'
                  : 'bg-gradient-to-r from-[#F0FDFA] to-[#EEF2FF] border-t-2 border-dashed border-[#0F766E]'
                : isTop
                  ? 'bg-[#F0FDFA] border-b-2 border-[#0D9488]'
                  : 'bg-[#F0FDFA] border-t-2 border-[#0D9488]'
            }`}>
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Sparkles
                  size={14}
                  className={
                    isUndefended
                      ? 'text-[#4338CA] shrink-0'
                      : isGoldTier
                        ? 'text-[#D97706] shrink-0'
                        : 'text-[#0D9488] shrink-0'
                  }
                />
                <span
                  data-testid="attack-assist-header"
                  className="text-[13px] font-extrabold text-[#134E4A] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  {attackHeaderTitle}
                </span>
                <span
                  data-testid="attack-assist-level-badge"
                  className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                    isUndefendedHisshi
                      ? 'bg-[#047857] text-[#FEF3C7] border-[#FDE68A]'
                      : isUndefended
                        ? 'bg-[#312E81] text-[#EEF2FF] border-[#A5B4FC]'
                        : getAttackLevelBadgeClass(aa.level)
                  }`}>
                  {isUndefended ? undefendedSubPill : aa.levelLabel}
                </span>
                {!isUndefended && (
                  <span className="text-xs font-bold text-[#0F766E] leading-snug break-words">
                    {activeAttackSubtitle}
                  </span>
                )}
              </div>
              {showMutualTabs ? (
                renderAssistModeTabs(side, targetSide, 'attack')
              ) : isUndefended ? (
                <span
                  className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                    isUndefendedHisshi
                      ? 'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B]'
                      : 'bg-[#E0E7FF] text-[#312E81] border-[#A5B4FC]'
                  }`}>
                  {undefendedRightPill}
                </span>
              ) : (
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold shrink-0">
                  <span className="text-[#B45309]">詰</span>
                  <span className="text-[#047857]">必</span>
                  <span className="text-[#0F766E]">迫</span>
                  <span className="text-[#115E59]">狙</span>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              {aa.candidates.map((cand) => renderAttackCandidateRow(cand, true))}
            </div>
          </div>
        );
      }

      // Landscape Tier 3 — Solid Teal/Gold (Active Turn) OR Dashed Calm Teal/Indigo (Non-Turn 放置時の狙い筋)
      return (
        <section
          data-testid="attack-assist-panel"
          data-assist-tab="attack"
          data-attack-side={side}
          data-attacker-side={aa.attackerSide}
          data-attack-level={aa.level}
          data-undefended-threat={isUndefended ? 'true' : 'false'}
          data-threat-kind={aa.threatKind ?? ''}
          data-assist-column={isTop ? 'left' : 'right'}
          className={`flex-1 min-h-0 flex flex-col overflow-hidden rounded-xl text-[#134E4A] border-2 shadow-lg p-2 ${
            isUndefended
              ? 'border-dashed border-[#0F766E] bg-gradient-to-b from-[#F0FDFA] via-[#EEF2FF]/90 to-[#F8FAFC]'
              : isGoldTier
                ? 'border-[#D97706] bg-gradient-to-b from-[#F0FDFA] to-[#FEFCE8]'
                : 'border-[#0D9488] bg-[#F0FDFA]'
          }`}>
          <div
            className={`shrink-0 flex flex-col gap-1 pb-1.5 border-b ${
              isUndefended
                ? 'border-dashed border-[#6366F1]/40'
                : 'border-[#0D9488]/30'
            }`}>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1 min-w-0">
                <Sparkles
                  size={13}
                  className={
                    isUndefended
                      ? 'text-[#4338CA] shrink-0'
                      : isGoldTier
                        ? 'text-[#D97706] shrink-0'
                        : 'text-[#0D9488] shrink-0'
                  }
                />
                <span
                  data-testid="attack-assist-header"
                  className={`text-[12.5px] font-extrabold leading-tight break-words ${
                    isUndefended ? 'text-[#1E1B4B]' : 'text-[#134E4A]'
                  }`}
                  style={{fontFamily: THEME.fontSerif}}>
                  {attackHeaderTitle}
                </span>
              </div>
              {showMutualTabs ? (
                renderAssistModeTabs(side, targetSide, 'attack')
              ) : (
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                    isUndefendedHisshi
                      ? 'bg-[#B45309] text-[#FEF9C3]'
                      : isUndefended
                        ? 'bg-[#3730A3] text-[#EEF2FF]'
                        : 'bg-[#0F766E] text-[#F0FDFA]'
                  }`}>
                  {isUndefended ? undefendedRightPill : roleTag}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span
                data-testid="attack-assist-level-badge"
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-snug break-words ${
                  isUndefendedHisshi
                    ? 'bg-[#047857] text-[#FEF3C7] border-[#FDE68A]'
                    : isUndefended
                      ? 'bg-[#E0E7FF] text-[#312E81] border-[#818CF8]'
                      : getAttackLevelBadgeClass(aa.level)
                }`}>
                {isUndefended ? undefendedSubPill : aa.levelLabel}
              </span>
              {!isUndefended && (
                <div className="flex items-center gap-1.5 font-extrabold whitespace-nowrap shrink-0">
                  <span className="text-[#B45309]">詰</span>
                  <span className="text-[#047857]">必</span>
                  <span className="text-[#0F766E]">迫</span>
                  <span className="text-[#115E59]">狙</span>
                </div>
              )}
            </div>
            {!isUndefended && (
              <p className="text-xs font-bold text-[#0F766E] leading-snug break-words">
                {activeAttackSubtitle}
              </p>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-1.5 pt-1.5">
            {aa.candidates.map((cand) => renderAttackCandidateRow(cand, false))}
            <p
              className={`text-xs font-bold px-0.5 pt-0.5 leading-relaxed break-words ${
                isUndefended ? 'text-[#312E81]' : 'text-[#0F766E]'
              }`}>
              {isUndefendedHisshi
                ? 'タップで次の詰み筋（発→詰）をプレビュー表示（相手番）'
                : isUndefended
                  ? 'タップで「どこからどこへ」をプレビュー表示（相手番）'
                  : 'タップで移動元（発）・移動先を盤上に表示'}
            </p>
          </div>
        </section>
      );
    }

    // --- DEFENSE ASSIST VIEW (Option A Orange / Red — preserves exact clarified defense UI!) ---
    if (!defenseAssist || !defenseAssist.active || defenseAssist.defenderSide !== targetSide) {
      return null;
    }
    const {headerTitle} = getDefensePanelIdentity(defenseAssist, side);
    const defStatusMeta = getDefenseAssistStatusMeta(defenseAssist);

    if (variant === 'portrait') {
      return (
        <div
          data-testid="defense-assist-panel"
          data-assist-tab="defense"
          data-defense-side={side}
          data-defender-side={defenseAssist.defenderSide}
          data-defense-column={side}
          className={`w-full max-w-full overflow-x-hidden px-2.5 py-1.5 text-[#1D140D] z-20 shrink-0 shadow ${
            isTop
              ? 'bg-[#FDF6EC] border-b-2 border-[#EA580C]'
              : 'bg-[#FFF7ED] border-t-2 border-[#EA580C]'
          }`}>
          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Shield size={14} className="text-[#C2410C] shrink-0" />
              <span
                data-testid="defense-assist-header"
                className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                style={{fontFamily: THEME.fontSerif}}>
                {headerTitle}
              </span>
              <span
                data-testid="defense-assist-status-badge"
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${defStatusMeta.badgeClass}`}>
                {defStatusMeta.statusLabel}
              </span>
              {reviewNextActualKifu && (
                <span className="text-xs font-bold text-[#4A3828] leading-snug break-words">
                  実戦次手：{reviewNextActualKifu.notation}
                  {reviewNextActualSafety === 'tsumero_nogare'
                    ? '（★逆転攻防）'
                    : reviewNextActualSafety === 'safe'
                      ? '（○防げる）'
                      : reviewNextActualSafety === 'danger'
                        ? `（×${reviewNextActualInfo?.reason ?? '次で詰み'}）`
                        : ''}
                </span>
              )}
            </div>
            {showMutualTabs ? (
              renderAssistModeTabs(side, targetSide, 'defense')
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold shrink-0">
                <span className="text-[#B45309]">★逆転攻防</span>
                <span className="text-[#047857]">○防げる手</span>
                <span className="text-[#B91C1C]">×次で詰む手</span>
              </div>
            )}
          </div>

          {defenseAssist.recommendations.length > 0 ? (
            <>
              <div className="flex flex-col gap-1.5">
                {defenseAssist.recommendations.map((rec) => {
                  const isActualPlayed =
                    reviewNextActualMoveKey !== null &&
                    rec.moveKey === reviewNextActualMoveKey;
                  return (
                    <button
                      key={rec.moveKey}
                      onClick={() => handlePreviewDefenseRec(rec)}
                      data-testid={`defense-rec-${rec.category}`}
                      title={`${rec.categoryLabel}：${rec.kifuLabel}（${rec.reason}・タップで盤上に表示）`}
                      className={`w-full min-h-[46px] px-2 py-1.5 rounded-lg border flex flex-col gap-1 text-left transition-colors min-w-0 ${
                        isActualPlayed
                          ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]'
                          : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089]'
                      }`}>
                      <div className="flex flex-wrap items-center justify-between gap-1 w-full">
                        <div className="flex items-center gap-1">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none ${getDefenseCategoryBadgeClass(
                              rec.category,
                            )}`}>
                            {rec.shortCategoryLabel}
                          </span>
                          {isActualPlayed && (
                            <span className="px-1.5 py-0.5 rounded bg-[#92400E] text-[#FFFBEB] text-[11px] font-extrabold leading-none shrink-0">
                              実戦
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[13px] font-extrabold text-[#1D140D] leading-tight"
                          style={{fontFamily: THEME.fontSerif}}>
                          {rec.kifuLabel}
                        </span>
                      </div>
                      <span
                        data-testid="defense-rec-reason"
                        className={`px-2 py-0.5 rounded border text-xs font-bold leading-snug break-words max-w-full ${
                          rec.category === 'tsumero_nogare'
                            ? 'bg-emerald-50/95 text-emerald-900 border-emerald-300/80'
                            : 'bg-amber-50/95 text-amber-900 border-amber-200/80'
                        }`}>
                        {rec.reason}
                      </span>
                    </button>
                  );
                })}
              </div>
              {renderDefenseSafetySummary(defenseAssist, 'mt-1.5')}
            </>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div
                data-testid="defense-no-escape"
                className="text-[12.5px] font-extrabold text-[#9F1239] bg-[#FDF2F8] border border-[#FDA4AF] rounded-lg px-2.5 py-1.5 text-center leading-relaxed">
                {getNoEscapeMessage(defenseAssist)}
              </div>
              {defenseAssist.failureSamples.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {defenseAssist.failureSamples.map((fail) => (
                    <div
                      key={fail.moveKey}
                      data-testid="defense-fail-sample"
                      className="px-2 py-1 rounded-md border border-[#FECACA] bg-[#FEF2F2]/95 flex flex-col gap-0.5 min-w-0">
                      <span
                        className="text-xs font-extrabold text-[#991B1B]"
                        style={{fontFamily: THEME.fontSerif}}>
                        × {fail.kifuLabel}
                      </span>
                      <span className="text-[11.5px] font-bold text-[#B91C1C] leading-snug break-words">
                        {fail.reason}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      );
    }

    // Landscape Tier 3 — Readable Orange/Red Defense Assist panel (symmetric on Left & Right!)
    const innerContent = (
      <>
        <div className="shrink-0 flex flex-col gap-1 border-b border-[#EA580C]/30 pb-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              <Shield size={13} className="text-[#C2410C] shrink-0" />
              <span
                data-testid="defense-assist-header"
                className="text-[12.5px] font-extrabold text-[#1D140D] leading-tight break-words"
                style={{fontFamily: THEME.fontSerif}}>
                {headerTitle}
              </span>
            </div>
            {showMutualTabs ? (
              renderAssistModeTabs(side, targetSide, 'defense')
            ) : (
              <span className="px-1.5 py-0.5 rounded bg-[#C2410C] text-[#FFF7ED] text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                {roleTag}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span
              data-testid="defense-assist-status-badge"
              className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-snug break-words ${defStatusMeta.badgeClass}`}>
              {defStatusMeta.statusLabel}
            </span>
            <div className="flex items-center gap-1 font-extrabold whitespace-nowrap shrink-0">
              <span className="text-[#B45309]">★逆転</span>
              <span className="text-[#047857]">○防げる</span>
              <span className="text-[#B91C1C]">×次で詰み</span>
            </div>
          </div>
          <p className="text-xs font-bold text-[#7C2D12] leading-snug break-words">
            {defStatusMeta.subtitle}
          </p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col gap-1.5 pt-1.5">
          {reviewNextActualKifu && (
            <div
              data-testid="defense-actual-next-move"
              className="shrink-0 px-2 py-1 rounded bg-[#FAF5E9] border border-[#DFD2B5] text-xs font-bold text-[#3A2C21] flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="break-words">
                  実戦次手：
                  <span style={{fontFamily: THEME.fontSerif}}>
                    {reviewNextActualKifu.notation}
                  </span>
                </span>
                {reviewNextActualSafety && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold leading-none shrink-0 ${
                      reviewNextActualSafety === 'tsumero_nogare'
                        ? 'bg-[#B45309] text-[#FEF9C3]'
                        : reviewNextActualSafety === 'safe'
                          ? 'bg-[#059669] text-[#ECFDF5]'
                          : 'bg-[#B91C1C] text-[#FEF2F2]'
                    }`}>
                    {reviewNextActualSafety === 'tsumero_nogare'
                      ? '★逆転攻防'
                      : reviewNextActualSafety === 'safe'
                        ? '○防げる'
                        : '×次で詰み'}
                  </span>
                )}
              </div>
              {reviewNextActualSafety === 'danger' &&
                reviewNextActualInfo?.reason && (
                  <span
                    data-testid="defense-actual-fail-reason"
                    className="text-xs font-bold text-[#B91C1C] leading-snug break-words">
                    理由：{reviewNextActualInfo.reason}
                  </span>
                )}
            </div>
          )}

          {defenseAssist.recommendations.length > 0 ? (
            <>
              <div className="shrink-0 flex flex-col gap-1.5">
                {defenseAssist.recommendations.map((rec) => {
                  const isActualPlayed =
                    reviewNextActualMoveKey !== null &&
                    rec.moveKey === reviewNextActualMoveKey;
                  return (
                    <button
                      key={rec.moveKey}
                      onClick={() => handlePreviewDefenseRec(rec)}
                      data-testid={`defense-rec-${rec.category}`}
                      title={`${rec.reason} — ${rec.description}（クリックで盤上にハイライト）`}
                      className={`w-full px-2 py-1.5 rounded-lg border text-left flex flex-col gap-1 transition-colors ${
                        isActualPlayed
                          ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]'
                          : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089]'
                      }`}>
                      <div className="w-full flex flex-wrap items-center justify-between gap-1">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${getDefenseCategoryBadgeClass(
                            rec.category,
                          )}`}>
                          {rec.category === 'tsumero_nogare'
                            ? '★ 逆転の攻防'
                            : `○ ${rec.shortCategoryLabel}`}
                        </span>
                        <div className="flex items-center gap-1 min-w-0">
                          {isActualPlayed && (
                            <span className="px-1.5 py-0.5 rounded bg-[#92400E] text-[#FFFBEB] text-[11px] font-extrabold leading-none shrink-0">
                              実戦
                            </span>
                          )}
                          <span
                            className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                            style={{fontFamily: THEME.fontSerif}}>
                            {rec.kifuLabel}
                          </span>
                        </div>
                      </div>
                      <div className="w-full flex items-center min-w-0">
                        <span
                          data-testid="defense-rec-reason"
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-xs font-bold leading-snug break-words max-w-full ${
                            rec.category === 'tsumero_nogare'
                              ? 'bg-emerald-50/95 text-emerald-900 border-emerald-300/80'
                              : 'bg-amber-50/95 text-amber-900 border-amber-200/80'
                          }`}>
                          {rec.reason}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
              {renderDefenseSafetySummary(defenseAssist, 'shrink-0')}
            </>
          ) : (
            <div className="shrink-0 flex flex-col gap-1.5">
              <div
                data-testid="defense-no-escape"
                className="px-2 py-1.5 rounded-lg bg-[#FDF2F8] border border-[#FDA4AF] text-[12.5px] font-extrabold text-[#9F1239] leading-relaxed text-center break-words">
                {getNoEscapeMessage(defenseAssist)}
              </div>
              {defenseAssist.failureSamples.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  {defenseAssist.failureSamples.map((fail) => (
                    <div
                      key={fail.moveKey}
                      data-testid="defense-fail-sample"
                      className="px-2 py-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2]/95 flex flex-col gap-0.5">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-[#B91C1C] text-[#FEF2F2] text-[11px] font-extrabold leading-none shrink-0">
                          × 次で詰み
                        </span>
                        <span
                          className="text-[12.5px] font-extrabold text-[#991B1B]"
                          style={{fontFamily: THEME.fontSerif}}>
                          {fail.kifuLabel}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-[#B91C1C] leading-snug break-words">
                        {fail.reason}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </>
    );

    return (
      <section
        data-testid="defense-assist-panel"
        data-assist-tab="defense"
        data-defense-side={side}
        data-defender-side={defenseAssist.defenderSide}
        data-defense-column={isTop ? 'left' : 'right'}
        className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-xl text-[#1D140D] border-2 border-[#EA580C] bg-[#FDF6EC] shadow-lg p-1.5">
        {innerContent}
      </section>
    );
  };

  // --- SHARED LANDSCAPE LAYOUT SLOT BUILDERS (Mode B Footer / Mode A Top-Bottom / Mode D Diagonal Pockets) ---
  const kifuCount = shogiRef.current.kifu.length;
  const displayMovePly =
    previewTargetPly !== null
      ? previewTargetPly
      : reviewPlyIndex !== null
        ? reviewPlyIndex
        : shogiRef.current.moveCount;
  const displayMoveEntry =
    displayMovePly > 0
      ? (shogiRef.current.kifu[displayMovePly - 1] ?? null)
      : null;
  const displayMoveTag =
    displayMovePly > 0 ? (kifuMeta.tagsByPly[displayMovePly] ?? null) : null;
  const displayMoveInCheck = activeReviewSnap
    ? activeReviewSnap.inCheck
    : hudMirror.inCheck;
  const displayMateContinuationAttacker: Side | null =
    displayMoveTag?.isMateContinuation
      ? (displayMoveTag.mateAttacker ?? null)
      : null;
  const displayMoveSide: Side | null = displayMoveEntry?.side ?? null;
  const displayIsOppMateCont = Boolean(
    displayMoveTag?.isMateContinuation &&
      displayMoveTag.mateAttacker &&
      displayMoveSide &&
      displayMoveTag.mateAttacker !== displayMoveSide,
  );
  const displayIsOppHisshiCont = Boolean(
    displayMoveTag?.isHisshiContinuation &&
      displayMoveTag.tsumeroAttacker &&
      displayMoveSide &&
      displayMoveTag.tsumeroAttacker !== displayMoveSide,
  );
  const displayMoveTagBadge: {label: string; cls: string} | null =
    displayMoveTag?.isCheckmate
      ? {label: '詰み', cls: 'bg-[#BA2B20] text-[#FFFBEB] border-[#FCA5A5]'}
      : displayMoveTag?.autonomousMateDiscovery
        ? {
            label:
              displayMoveTag.autonomousMateDiscovery.kind === 'shorter_mate'
                ? '最短詰み'
                : '読み切り',
            cls: 'bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] text-[#FEF9C3] border-[#FDE047]',
          }
        : displayMoveTag?.transition
          ? {
              label: displayMoveTag.transition.label,
              cls: getKifuTransitionBadgeClass(
                displayMoveTag.transition.kind,
                displayMoveTag.transition.tier,
                displayMoveTag.transition.isOpponentThreat,
                displayMoveTag.transition.alsoEscapedCheck,
              ),
            }
          : displayMoveTag?.isMateContinuation
            ? displayIsOppMateCont
              ? {
                  label: '被・詰み筋継続',
                  cls: 'bg-[#991B1B] text-[#FEF2F2] border-[#FCA5A5]',
                }
              : {
                  label: '詰み筋継続',
                  cls: 'bg-[#065F46] text-[#ECFDF5] border-[#6EE7B7]',
                }
            : displayMoveTag?.isHisshiContinuation
              ? displayIsOppHisshiCont
                ? {
                    label: '被・必至継続',
                    cls: 'bg-[#BE123C] text-[#FFF1F2] border-[#FDA4AF]',
                  }
                : {
                    label: '必至継続',
                    cls: 'bg-[#5B21B6]/90 text-[#F5F3FF] border-[#C4B5FD]',
                  }
              : displayMovePly > 0 && displayMoveInCheck
                ? {
                    label: '王手',
                    cls: 'bg-[#BA2B20] text-[#FFFBEB] border-[#FCA5A5]',
                  }
                : null;

  const canStepBack = displayMovePly > 0;
  const canStepForward =
    reviewPlyIndex !== null && reviewPlyIndex < totalMatchPlies;

  const renderBoardNoticeChip = (compact = false) => {
    if (!boardNotice) return null;
    const toneClass =
      boardNotice.tone === 'topChanceGold'
        ? 'bg-gradient-to-r from-amber-700 to-emerald-700 border-amber-300/90 text-amber-50'
        : boardNotice.tone === 'topChanceEmerald' ||
            boardNotice.tone === 'emerald'
          ? 'bg-emerald-800 border-emerald-400/80 text-emerald-50'
          : boardNotice.tone === 'bottomDangerRed' ||
              boardNotice.tone === 'vermilion'
            ? 'bg-red-800 border-red-400/85 text-red-50'
            : boardNotice.tone === 'bottomDangerOrange' ||
                boardNotice.tone === 'amberRed'
              ? 'bg-orange-700 border-orange-300/85 text-orange-50'
              : boardNotice.tone === 'roseCrimson'
                ? 'bg-[#881337] border-[#FDA4AF]/80 text-[#FFF1F2]'
                : boardNotice.tone === 'goldDouble' ||
                    boardNotice.tone === 'gold'
                  ? 'bg-[#92400E] border-[#FCD34D]/85 text-[#FEF3C7]'
                  : 'bg-[#3A2B1F] border-[#8D5B2B] text-[#F7F1E3]';
    return (
      <span
        data-testid="board-notice-chip"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-extrabold whitespace-nowrap truncate max-w-[380px] ${toneClass} ${
          compact ? 'h-[26px]' : 'h-[28px]'
        }`}>
        <span style={{fontFamily: THEME.fontSerif}}>{boardNotice.title}</span>
        {boardNotice.detail && (
          <span className="font-bold opacity-95 truncate">
            {boardNotice.detail}
          </span>
        )}
      </span>
    );
  };

  const renderLatestMoveReadout = (
    variant: 'footer' | 'top' | 'header' = 'footer',
  ) => {
    const sizeCls =
      variant === 'footer'
        ? 'w-[222px] md:w-[248px] lg:w-[280px] h-[30px] text-xs shrink-0 px-2'
        : variant === 'top'
          ? 'w-[206px] xl:w-[250px] h-[30px] text-xs shrink-0 px-2'
          : 'w-full max-w-[300px] h-[30px] text-xs min-w-0 px-2';
    const plyWidthCls =
      variant === 'top' ? 'w-[50px] xl:w-[56px]' : 'w-[52px] md:w-[58px]';
    const notationWidthCls =
      variant === 'top'
        ? 'w-[74px] xl:w-[88px]'
        : 'w-[76px] md:w-[86px] lg:w-[96px]';

    return (
      <div
        data-testid="latest-move-readout"
        className={`flex items-center gap-1.5 overflow-hidden rounded-lg bg-[#1D150F]/90 border border-[#5A3F26] ${sizeCls}`}>
        <span
          data-testid="latest-move-ply"
          className={`${plyWidthCls} shrink-0 text-right font-bold text-[#E5D5B5] whitespace-nowrap tabular-nums`}>
          {displayMoveEntry ? `${displayMoveEntry.moveNumber}手目` : '0手目'}
        </span>
        <span
          data-testid="latest-move-notation"
          className={`${notationWidthCls} shrink-0 font-bold text-[#FAF3E3] whitespace-nowrap truncate`}
          style={{fontFamily: THEME.fontSerif}}>
          {displayMoveEntry
            ? (() => {
                const waivedLabel = formatWaivedResignLabel(displayMoveEntry);
                return `${displayMoveEntry.notation}${waivedLabel ? `（${waivedLabel}）` : ''}`;
              })()
            : isReviewingPly && reviewPlyIndex === 0
              ? '開始局面'
              : '対局開始'}
        </span>
        <div
          data-testid="latest-move-badge-slot"
          className="flex-1 min-w-0 flex items-center justify-end overflow-hidden">
          {displayMoveTagBadge && (
            <span
              className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${displayMoveTagBadge.cls}`}>
              {displayMoveTagBadge.label}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderKifuDrawerToggleBtn = (variant: 'bar' | 'pocket') => (
    <button
      type="button"
      onClick={handleToggleKifuDrawer}
      data-testid="kifu-drawer-toggle"
      data-kifu-drawer-toggle="true"
      aria-expanded={isKifuDrawerOpen}
      title="右パネルに公式棋譜ドロワーを表示／非表示"
      className={`${
        variant === 'pocket'
          ? 'w-full h-[28px] [@media(max-height:450px)]:h-[24px] px-1.5 text-[11px]'
          : 'w-[104px] lg:w-[112px] h-[30px] px-2 text-xs shrink-0'
      } inline-flex items-center justify-center gap-1 rounded-lg border font-extrabold whitespace-nowrap tabular-nums transition-colors ${
        isKifuDrawerOpen
          ? 'bg-[#B45309] hover:bg-[#92400E] border-[#FDE68A] text-[#FFFBEB] shadow-sm'
          : 'bg-[#3A2B1F] hover:bg-[#4E3B2B] border-[#8D5B2B] text-[#F7F1E3]'
      }`}>
      <Info size={12} className="shrink-0" />
      <span>棋譜 ({kifuCount})</span>
      {variant === 'bar' && (
        <span className="text-[11px] opacity-90 shrink-0">
          {isKifuDrawerOpen ? '▴' : '▾'}
        </span>
      )}
    </button>
  );

  const renderBarStepperButtons = () => (
    <div
      data-testid="layout-stepper-cluster"
      className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={() => handleReviewStep(-1)}
        disabled={!canStepBack}
        data-testid="layout-step-prev"
        title="1手戻る (←)"
        className="w-[32px] h-[28px] shrink-0 rounded-lg bg-[#3A2B1F] hover:bg-[#4E3B2B] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold inline-flex items-center justify-center transition-colors">
        ◀
      </button>
      <button
        type="button"
        onClick={() => handleReviewStep(1)}
        disabled={!canStepForward}
        data-testid="layout-step-next"
        title="1手進む (→)"
        className="w-[32px] h-[28px] shrink-0 rounded-lg bg-[#3A2B1F] hover:bg-[#4E3B2B] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold inline-flex items-center justify-center transition-colors">
        ▶
      </button>
    </div>
  );

  const renderBarJumpButtons = () => (
    <>
      {tsumeroCount > 0 && decisiveTsumeroPly !== null && (
        <button
          type="button"
          onClick={handleJumpToTsumero}
          data-testid="layout-jump-tsumero"
          title={`有効な詰めろ局面へ（勝敗の分岐点：${decisiveTsumeroPly}手目・全${tsumeroCount}件）`}
          className="min-w-[78px] h-[30px] px-2 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-xs font-extrabold whitespace-nowrap tabular-nums transition-colors">
          {activeTsumeroIdx >= 0 && tsumeroCount > 1
            ? `詰めろ ${activeTsumeroIdx + 1}/${tsumeroCount}`
            : '詰めろへ'}
        </button>
      )}
      {hisshiCount > 0 && decisiveHisshiPly !== null && (
        <button
          type="button"
          onClick={handleJumpToHisshi}
          data-testid="layout-jump-hisshi"
          title={`必至確定局面へ（${decisiveHisshiPly}手目・全${hisshiCount}件）`}
          className="min-w-[68px] h-[30px] px-2 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-xs font-extrabold whitespace-nowrap tabular-nums transition-colors">
          {activeHisshiIdx >= 0 && hisshiCount > 1
            ? `必至 ${activeHisshiIdx + 1}/${hisshiCount}`
            : '必至へ'}
        </button>
      )}
      {liveMateJumpPly !== null && (
        <button
          type="button"
          onClick={handleJumpToMateStart}
          data-testid="layout-jump-mate"
          title={`${liveMateJumpPly}手目の詰み筋局面へ`}
          className="min-w-[78px] h-[30px] px-2 shrink-0 inline-flex items-center justify-center gap-1 rounded-lg bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-xs font-extrabold whitespace-nowrap transition-colors">
          <Sparkles size={12} className="shrink-0" />
          <span>詰み筋へ</span>
        </button>
      )}
      {savedResignSnapshot !== null && isPlaying && (
        <button
          type="button"
          onClick={handleRestoreResignSnapshot}
          data-testid="layout-restore-resign-btn"
          title={`保存された${savedResignSnapshot.resignPly}手目の投了局面・結果画面へ戻る`}
          className="h-[30px] px-2.5 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] text-xs font-extrabold whitespace-nowrap transition-colors">
          投了局面・結果へ戻る
        </button>
      )}
    </>
  );

  const renderStepAndJumpControls = (variant: 'bar' | 'pocket') => {
    if (variant === 'pocket') {
      return (
        <div className="w-full flex flex-col gap-1">
          <div className="grid grid-cols-2 gap-1 w-full">
            <button
              type="button"
              onClick={() => handleReviewStep(-1)}
              disabled={!canStepBack}
              data-testid="layout-step-prev"
              title="1手戻る (←)"
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] rounded-md bg-[#3A2B1F] hover:bg-[#4E3B2B] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold inline-flex items-center justify-center transition-colors">
              ◀
            </button>
            <button
              type="button"
              onClick={() => handleReviewStep(1)}
              disabled={!canStepForward}
              data-testid="layout-step-next"
              title="1手進む (→)"
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] rounded-md bg-[#3A2B1F] hover:bg-[#4E3B2B] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold inline-flex items-center justify-center transition-colors">
              ▶
            </button>
          </div>
          {tsumeroCount > 0 && decisiveTsumeroPly !== null && (
            <button
              type="button"
              onClick={handleJumpToTsumero}
              data-testid="layout-jump-tsumero"
              title={`有効な詰めろ局面へ（分岐点：${decisiveTsumeroPly}手目・全${tsumeroCount}件）`}
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap truncate transition-colors">
              {activeTsumeroIdx >= 0 && tsumeroCount > 1
                ? `詰めろ ${activeTsumeroIdx + 1}/${tsumeroCount}`
                : '詰めろへ'}
            </button>
          )}
          {hisshiCount > 0 && decisiveHisshiPly !== null && (
            <button
              type="button"
              onClick={handleJumpToHisshi}
              data-testid="layout-jump-hisshi"
              title={`必至確定局面へ（${decisiveHisshiPly}手目・全${hisshiCount}件）`}
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-[11px] font-extrabold whitespace-nowrap truncate transition-colors">
              {activeHisshiIdx >= 0 && hisshiCount > 1
                ? `必至 ${activeHisshiIdx + 1}/${hisshiCount}`
                : '必至へ'}
            </button>
          )}
          {liveMateJumpPly !== null && (
            <button
              type="button"
              onClick={handleJumpToMateStart}
              data-testid="layout-jump-mate"
              title={`${liveMateJumpPly}手目の詰み筋局面へ`}
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-[11px] font-extrabold whitespace-nowrap truncate transition-colors">
              詰み筋へ
            </button>
          )}
          {isMidGamePreview && (
            <button
              type="button"
              onClick={handleReturnToFinalPly}
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap truncate transition-colors">
              対局へ戻る
            </button>
          )}
          {savedResignSnapshot !== null && (
            <button
              type="button"
              onClick={handleRestoreResignSnapshot}
              data-testid="pocket-restore-resign-btn"
              title={`保存された${savedResignSnapshot.resignPly}手目の投了局面・結果画面へ戻る`}
              className="w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] text-[11px] font-extrabold whitespace-nowrap truncate transition-colors">
              投了結果へ
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="flex items-center gap-1 shrink-0">
        {renderBarStepperButtons()}
        {renderBarJumpButtons()}
      </div>
    );
  };

  const renderActionControls = (variant: 'bar' | 'pocket') => {
    const isPocket = variant === 'pocket';
    const btnBase = isPocket
      ? 'w-full h-[26px] [@media(max-height:450px)]:h-[23px] px-1 rounded-md text-[11px] font-extrabold inline-flex items-center justify-center gap-0.5 whitespace-nowrap transition-colors'
      : 'h-[30px] px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors';

    if (isMatchEnded && endSummary) {
      return (
        <div
          className={
            isPocket
              ? 'w-full flex flex-col gap-1'
              : 'flex items-center gap-1.5 shrink-0'
          }>
          <button
            type="button"
            onClick={() => {
              gameAudio.playCrispClick();
              setIsResultModalOpen(true);
            }}
            data-testid="layout-open-result"
            className={`${btnBase} ${isPocket ? '' : 'w-[92px]'} bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5]/70 text-[#FFFBEB]`}>
            <Trophy size={11} className="shrink-0" />
            <span>{isPocket ? '結果' : '結果を見る'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              gameAudio.playCrispClick();
              if (gameState.status === 'VICTORY') resetGame();
              else initGame();
            }}
            data-testid="layout-rematch"
            className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} bg-[#8D5B2B] hover:bg-[#754A22] border border-[#E5C27D]/70 text-[#FFFBEB]`}>
            <RotateCw size={11} className="shrink-0" />
            <span>もう一局</span>
          </button>
          <button
            type="button"
            onClick={handleFlipBoard}
            data-testid="layout-flip-board"
            title="盤面反転"
            className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} bg-[#4A3625] hover:bg-[#5E4530] border border-[#8D5B2B] text-[#F7F1E3]`}>
            <RotateCw size={11} className="shrink-0" />
            <span>{isPocket ? '反転' : '盤面反転'}</span>
          </button>
        </div>
      );
    }

    if (isSpectatorMode) {
      return (
        <div
          className={
            isPocket
              ? 'w-full flex flex-col gap-1'
              : 'flex items-center gap-1.5 shrink-0'
          }>
          <button
            type="button"
            onClick={handleToggleSpectatorPause}
            disabled={isMidGamePreview}
            title="再生 / 一時停止 (Space)"
            data-testid="spectator-pause-button"
            className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} border disabled:opacity-40 ${
              spectatorPaused
                ? 'bg-[#065F46] hover:bg-[#047857] border-[#6EE7B7] text-[#ECFDF5]'
                : 'bg-[#8D5B2B] hover:bg-[#A66C35] border-[#E5C27D] text-[#FFFBEB]'
            }`}>
            {spectatorPaused ? <Play size={11} /> : <Pause size={11} />}
            <span>{spectatorPaused ? '再開' : '一時停止'}</span>
          </button>

          <button
            type="button"
            onClick={handleSpectatorStep}
            disabled={
              (!spectatorPaused && spectatorSpeed !== 'manual') ||
              isMidGamePreview
            }
            title={
              spectatorSpeed === 'manual'
                ? '手動送り：クリック / Space / Enter で1手進める'
                : '一時停止中に1手進める'
            }
            data-testid="spectator-step-button"
            className={`${btnBase} ${isPocket ? '' : 'w-[76px]'} ${
              spectatorSpeed === 'manual' && !isMidGamePreview
                ? 'bg-[#0F766E] hover:bg-[#115E59] border-[#5EEAD4] text-[#F0FDFA]'
                : 'bg-[#1E4B56] hover:bg-[#265E6B] border-[#5FA8B8] text-[#F0FDFA]'
            } disabled:opacity-40 border`}>
            <span>
              {isPocket
                ? spectatorSpeed === 'manual'
                  ? '次手'
                  : '1手'
                : spectatorSpeed === 'manual'
                  ? '次へ▶'
                  : '1手進む'}
            </span>
          </button>

          <div
            role="group"
            aria-label="対局速度"
            className={`grid grid-cols-4 rounded-lg overflow-hidden border border-[#6E4D2D] bg-[#2C2118] shrink-0 ${
              isPocket
                ? 'w-full h-[24px] [@media(max-height:450px)]:h-[21px]'
                : 'w-[116px] h-[28px]'
            }`}>
            {(['slow', 'normal', 'fast', 'manual'] as SpectatorSpeed[]).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => {
                  if (spd === 'manual') {
                    handleToggleManualSpectatorMode();
                  } else {
                    handleChangeSpectatorSpeed(spd);
                  }
                }}
                data-testid={`spectator-speed-${spd}`}
                aria-pressed={spectatorSpeed === spd}
                title={
                  spd === 'manual'
                    ? '手動モード ON/OFF（もう一度押すと直前の速度に戻る）'
                    : `対局速度：${SPECTATOR_SPEED_CONFIG[spd].label}`
                }
                className={`h-full inline-flex items-center justify-center text-[11.5px] font-bold whitespace-nowrap transition-colors ${
                  spectatorSpeed === spd
                    ? 'bg-[#B45309] text-[#FFFBEB]'
                    : 'text-[#E5D5B5] hover:bg-[#3F2F22]'
                }`}>
                {SPECTATOR_SPEED_CONFIG[spd].shortLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleToggleManualSpectatorMode}
            data-testid="spectator-manual-toggle"
            aria-pressed={spectatorSpeed === 'manual'}
            title="手動モードの入り切り（ON：クリック／長押しで進行、OFF：直前の自動速度へ復帰）"
            className={`${btnBase} ${isPocket ? '' : 'w-[74px]'} border ${
              spectatorSpeed === 'manual'
                ? 'bg-[#0F766E] hover:bg-[#115E59] border-[#5EEAD4] text-[#F0FDFA]'
                : 'bg-[#2C2118] hover:bg-[#3F2F22] border-[#6E4D2D] text-[#E5D5B5]'
            }`}>
            <span>
              {isPocket
                ? spectatorSpeed === 'manual'
                  ? '手ON'
                  : '手OFF'
                : spectatorSpeed === 'manual'
                  ? '手動:ON'
                  : '手動:OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleFlipBoard}
            title="盤面反転（先手／後手視点切替）"
            data-testid="spectator-flip-button"
            className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} bg-[#4A3625] hover:bg-[#5E4530] border border-[#8D5B2B] text-[#F7F1E3]`}>
            <RotateCw size={11} className="shrink-0" />
            <span>{isPocket ? '反転' : '盤面反転'}</span>
          </button>
        </div>
      );
    }

    // Player vs AI Match Controls
    return (
      <div
        className={
          isPocket
            ? 'w-full flex flex-col gap-1'
            : 'flex items-center gap-1.5 shrink-0'
        }>
        {getConfig('enableUndo') && (
          <button
            type="button"
            onClick={handleUndo}
            disabled={!hudMirror.canUndo || isMidGamePreview}
            title="待った (Z)"
            data-testid="layout-undo-btn"
            className={`${btnBase} ${isPocket ? '' : 'w-[68px]'} bg-[#4A3625] hover:bg-[#5E4530] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3]`}>
            <ArrowLeft size={11} className="shrink-0" />
            <span>待った</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleHint}
          disabled={
            isMidGamePreview ||
            hudMirror.aiThinking ||
            hudMirror.turn !== hudMirror.playerSide
          }
          data-testid="layout-hint-btn"
          title={
            playerHasMate
              ? '詰み筋を表示 (H)'
              : playerCheckEscape
                ? '詰みを逃れる受け手を表示 (H)'
                : playerInTsumero
                  ? '詰めろ受けを表示 (H)'
                  : 'ヒント (H)'
          }
          className={`${btnBase} ${isPocket ? '' : 'w-[70px]'} disabled:opacity-40 border ${
            mateCheckEnabled && playerHasMate
              ? 'bg-[#065F46] hover:bg-[#047857] border-[#FBBF24] text-[#FEF3C7]'
              : mateCheckEnabled && (playerInTsumero || playerCheckEscape)
                ? 'bg-[#9A3412] hover:bg-[#B45309] border-[#FDBA74] text-[#FFF7ED]'
                : 'bg-[#1E4B56] hover:bg-[#265E6B] border-[#5FA8B8] text-[#F0FDFA]'
          }`}>
          <Sparkles size={11} className="shrink-0" />
          <span>
            {mateCheckEnabled && playerHasMate
              ? '詰み筋'
              : mateCheckEnabled && (playerCheckEscape || playerInTsumero)
                ? '受け手'
                : 'ヒント'}
          </span>
        </button>

        {hudMirror.nyugyokuEligible && !isMidGamePreview && (
          <button
            type="button"
            onClick={handleDeclareNyugyoku}
            data-testid="layout-nyugyoku-btn"
            className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} bg-[#D97706] hover:bg-[#B45309] border border-[#FDE68A] text-[#FFFBEB] animate-pulse`}>
            <Trophy size={11} className="shrink-0" />
            <span>{isPocket ? '入玉' : '入玉宣言'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleFlipBoard}
          title="盤面反転"
          data-testid="layout-flip-board"
          className={`${btnBase} ${isPocket ? '' : 'w-[82px]'} bg-[#3A2B1F] hover:bg-[#4E3B2B] border border-[#6E4D2D] text-[#E5D5B5]`}>
          <RotateCw size={11} className="shrink-0" />
          <span>{isPocket ? '反転' : '盤面反転'}</span>
        </button>

        <button
          type="button"
          onClick={handleResign}
          disabled={isMidGamePreview}
          title="投了する"
          data-testid="layout-resign-btn"
          className={`${btnBase} ${isPocket ? '' : 'w-[48px]'} bg-[#3F1D1A] hover:bg-[#5C2520] disabled:opacity-40 border border-[#BA2B20]/70 text-[#FECACA]`}>
          <span>投了</span>
        </button>
      </div>
    );
  };

  const renderAIConfigCard = (
    surface: 'title' | 'popover',
    target: 'vs_ai' | 'sente' | 'gote',
  ) => {
    const isTitle = surface === 'title';
    const prefix = isTitle ? 'title' : 'popover';
    const sidePrefix = target === 'vs_ai' ? '' : `${target}-`;

    const curDiff: Difficulty =
      target === 'vs_ai'
        ? difficulty
        : target === 'sente'
          ? senteAiDiff
          : goteAiDiff;
    const onChangeDiff = (d: Difficulty) => {
      if (target === 'vs_ai') {
        setDifficulty(d);
      } else if (target === 'sente') {
        setSenteAiDiff(d);
      } else {
        setGoteAiDiff(d);
      }
      gameAudio.playCrispClick();
    };

    const curThinkingMode: AIThinkingMode =
      target === 'vs_ai'
        ? aiSettings.thinkingMode
        : target === 'sente'
          ? aiSettings.spectatorSenteThinkingMode
          : aiSettings.spectatorGoteThinkingMode;
    const curThinkingIsAuto =
      target === 'vs_ai'
        ? aiSettings.thinkingModeIsAuto
        : target === 'sente'
          ? aiSettings.spectatorSenteThinkingModeIsAuto
          : aiSettings.spectatorGoteThinkingModeIsAuto;

    const curStyle: AIStyle =
      target === 'vs_ai'
        ? aiSettings.aiStyle
        : target === 'sente'
          ? aiSettings.spectatorSenteStyle
          : aiSettings.spectatorGoteStyle;
    const curStyleIsAuto =
      target === 'vs_ai'
        ? aiSettings.aiStyleIsAuto
        : target === 'sente'
          ? aiSettings.spectatorSenteStyleIsAuto
          : aiSettings.spectatorGoteStyleIsAuto;

    const curDefense: ConcreteAIDefenseTactic =
      target === 'vs_ai'
        ? aiSettings.aiDefenseTactic
        : target === 'sente'
          ? aiSettings.spectatorSenteDefense
          : aiSettings.spectatorGoteDefense;
    const curDefenseIsAuto =
      target === 'vs_ai'
        ? aiSettings.aiDefenseIsAuto
        : target === 'sente'
          ? aiSettings.spectatorSenteDefenseIsAuto
          : aiSettings.spectatorGoteDefenseIsAuto;

    const curBias: AITacticalFocus =
      target === 'vs_ai'
        ? aiSettings.tacticalBias
        : target === 'sente'
          ? aiSettings.spectatorSenteTacticalBias
          : aiSettings.spectatorGoteTacticalBias;
    const curBiasIsAuto =
      target === 'vs_ai'
        ? aiSettings.tacticalBiasIsAuto
        : target === 'sente'
          ? aiSettings.spectatorSenteTacticalBiasIsAuto
          : aiSettings.spectatorGoteTacticalBiasIsAuto;

    const cardTitle =
      target === 'vs_ai'
        ? '対戦AI'
        : target === 'sente'
          ? '▲ 先手AI'
          : '△ 後手AI';
    const cardSubtitle = DIFFICULTY_INFO[curDiff].shortName;

    const styleTestPrefix =
      target === 'vs_ai' ? `${prefix}-ai-style` : `${prefix}-${target}-style`;
    const defenseTestPrefix =
      target === 'vs_ai'
        ? `${prefix}-ai-defense`
        : `${prefix}-${target}-defense`;
    const thinkingTestPrefix = `${prefix}-${sidePrefix}thinking-mode`;
    const biasTestPrefix = `${prefix}-${sidePrefix}tactical-bias`;

    const inactiveBtnCls = isTitle
      ? 'bg-[#F7F1E3] hover:bg-[#E7DAC0] border-[#C7B089] text-[#3A2C21]'
      : 'bg-[#F7F1E3] hover:bg-[#E2D3B2] border-[#C7B089] text-[#3A2C21]';

    const btnHeightCls = isTitle
      ? target === 'vs_ai'
        ? 'min-h-[32px]'
        : 'min-h-[28px]'
      : 'min-h-[28px]';

    return (
      <div
        data-testid={`${prefix}-${target}-ai-card`}
        className={`w-full rounded-xl border p-2.5 [@media(max-height:450px)]:p-1.5 flex flex-col gap-2 ${
          isTitle
            ? 'bg-[#F7F1E3]/95 border-[#C7B089] shadow-sm'
            : 'bg-[#EFE5CE]/80 border-[#C7B089]'
        }`}>
        {/* Top Header Bar: 棋力（難易度） */}
        <div className="flex flex-col gap-1 pb-1.5 border-b border-[#DFD2B5]">
          <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span
                className="text-[13px] font-extrabold text-[#4A2E14] whitespace-nowrap"
                style={{fontFamily: THEME.fontSerif}}>
                {cardTitle}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#EFE5CE] border border-[#C7B089] text-[11px] font-bold text-[#5C3A1E] whitespace-nowrap shrink-0">
                難易度：{DIFFICULTY_INFO[curDiff].label}（{cardSubtitle}）
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 w-[132px] sm:w-[144px] shrink-0">
              {(['beginner', 'intermediate', 'master'] as Difficulty[]).map(
                (d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onChangeDiff(d)}
                    data-testid={
                      isTitle && target === 'sente'
                        ? `sente-ai-${d}`
                        : isTitle && target === 'gote'
                          ? `gote-ai-${d}`
                          : `${prefix}-${target}-diff-${d}`
                    }
                    aria-pressed={curDiff === d}
                    className={`h-[28px] rounded text-[11px] sm:text-[11.5px] font-extrabold border whitespace-nowrap transition-colors ${
                      curDiff === d
                        ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                        : inactiveBtnCls
                    }`}>
                    {DIFFICULTY_INFO[d].label}
                  </button>
                ),
              )}
            </div>
          </div>
          {isTitle && target === 'vs_ai' && (
            <span className="text-xs text-[#4A3828] leading-relaxed [@media(max-height:450px)]:hidden">
              {DIFFICULTY_INFO[curDiff].description}
            </span>
          )}
        </div>

        {/* ① 思考方式 (Top of AI Card — directly under 難易度) */}
        <div
          data-testid={`${thinkingTestPrefix}-group`}
          className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-[18px] h-[18px] rounded-full bg-[#8D5B2B] text-[#FFFBEB] text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
                1
              </span>
              <span className="text-xs font-extrabold text-[#1D140D] whitespace-nowrap">
                思考方式
              </span>
            </div>
            <span
              data-testid={`${thinkingTestPrefix}-status`}
              className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold whitespace-nowrap ${
                curThinkingIsAuto
                  ? 'bg-[#ECFDF5] text-[#065F46] border border-[#6EE7B7]'
                  : 'bg-[#EFE5CE] text-[#4A3828] border border-[#C7B089]'
              }`}>
              {curThinkingIsAuto
                ? `おまかせ（${AI_THINKING_MODE_INFO[curThinkingMode].badgeLabel}）`
                : `選択中：${AI_THINKING_MODE_INFO[curThinkingMode].label}`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => handleRandomizeThinkingMode(target)}
              data-testid={`${thinkingTestPrefix}-auto`}
              aria-pressed={curThinkingIsAuto}
              title="おまかせ（押すたびに3方式からランダム再抽選）"
              style={{overflowWrap: 'break-word'}}
              className={`w-full min-w-0 ${btnHeightCls} px-2 py-1 rounded-lg border text-[11.5px] sm:text-xs font-extrabold leading-tight transition-colors ${
                curThinkingIsAuto
                  ? 'bg-[#065F46] border-[#047857] text-[#FEF3C7] ring-1 ring-[#F59E0B] shadow-sm'
                  : inactiveBtnCls
              }`}>
              おまかせ
            </button>
            {AI_THINKING_MODE_ORDER.map((mode) => {
              const isPicked = curThinkingMode === mode;
              const info = AI_THINKING_MODE_INFO[mode];
              const activeCls =
                mode === 'king_commander'
                  ? curThinkingIsAuto
                    ? 'bg-[#312E81] border-[#FCD34D] text-[#EEF2FF] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                    : 'bg-[#312E81] border-[#1E1B4B] text-[#EEF2FF] shadow-sm font-extrabold'
                  : mode === 'piece_autonomy'
                    ? curThinkingIsAuto
                      ? 'bg-[#0F766E] border-[#FCD34D] text-[#F0FDFA] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                      : 'bg-[#0F766E] border-[#115E59] text-[#F0FDFA] shadow-sm font-extrabold'
                    : curThinkingIsAuto
                      ? 'bg-[#B45309] border-[#FCD34D] text-[#FFFBEB] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                      : 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB] shadow-sm font-extrabold';
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleSelectConcreteThinkingMode(target, mode)}
                  data-testid={`${thinkingTestPrefix}-${mode}`}
                  aria-pressed={isPicked}
                  title={info.description}
                  style={{overflowWrap: 'break-word'}}
                  className={`w-full min-w-0 ${btnHeightCls} px-2 py-1 rounded-lg border text-[11.5px] sm:text-xs leading-tight transition-colors ${
                    isPicked ? activeCls : `${inactiveBtnCls} font-bold`
                  }`}>
                  {info.shortLabel}
                </button>
              );
            })}
          </div>

          <div
            data-testid={`${thinkingTestPrefix}-caption`}
            style={{overflowWrap: 'break-word'}}
            className="rounded-lg bg-[#FFF9ED] border border-[#C8B290]/80 px-2 py-1.5 flex flex-col gap-0.5 text-[11px] sm:text-[11.5px] leading-snug text-[#3A2C21]">
            <div
              className={
                curThinkingMode === 'king_commander'
                  ? 'font-extrabold text-[#312E81]'
                  : 'font-medium text-[#5C4430]'
              }>
              ・<strong>玉司令・駒連携</strong>：{THINKING_MODE_PANEL_CAPTION.king_commander}
            </div>
            <div
              className={
                curThinkingMode === 'piece_autonomy'
                  ? 'font-extrabold text-[#0F766E]'
                  : 'font-medium text-[#5C4430]'
              }>
              ・<strong>駒の自立</strong>：{THINKING_MODE_PANEL_CAPTION.piece_autonomy}
            </div>
            <div
              className={
                curThinkingMode === 'holistic'
                  ? 'font-extrabold text-[#78350F]'
                  : 'font-medium text-[#5C4430]'
              }>
              ・<strong>総合評価</strong>：{THINKING_MODE_PANEL_CAPTION.holistic}
            </div>
          </div>
        </div>

        {/* ② 戦術・個性（両方式に共通で反映） */}
        <div
          data-testid={`${prefix}-${target}-shared-tactics`}
          className={`rounded-lg border p-2 flex flex-col gap-2 ${
            isTitle
              ? 'bg-[#EFE5CE]/70 border-[#DFD2B5]'
              : 'bg-[#F7F1E3]/90 border-[#DFD2B5]'
          }`}>
          <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-[#DFD2B5]/90">
            <span className="w-[18px] h-[18px] rounded-full bg-[#6E4D2D]/90 text-[#FFFBEB] text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
              2
            </span>
            <span className="text-xs font-extrabold text-[#4A3828] whitespace-nowrap">
              戦術・個性
            </span>
            <span className="text-[11px] font-bold text-[#5C4430]">
              （全3方式に反映・囲いの性格は「駒の自立」で連動）
            </span>
          </div>

          {/* 攻め（棋風） */}
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-xs font-extrabold text-[#2E2117] whitespace-nowrap">
                  攻め（棋風）
                </span>
                <span className="text-[11px] font-medium text-[#5C4430]">
                  序盤定跡・攻め方
                </span>
              </div>
              <span
                data-testid={`${styleTestPrefix}-status`}
                className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                  curStyleIsAuto
                    ? 'bg-[#ECFDF5] text-[#065F46] border border-[#6EE7B7]'
                    : 'bg-[#F7F1E3] text-[#4A3828] border border-[#C7B089]'
                }`}>
                {curStyleIsAuto
                  ? `おまかせ（${AI_STYLE_INFO[curStyle].shortLabel}）`
                  : AI_STYLE_INFO[curStyle].label}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => handleRandomizeStyle(target)}
                data-testid={`${styleTestPrefix}-auto`}
                aria-pressed={curStyleIsAuto}
                title="おまかせ（押すたびに攻め・棋風をランダム再選択）"
                className={`flex-1 min-w-[62px] ${btnHeightCls} px-1.5 rounded border text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                  curStyleIsAuto
                    ? 'bg-[#065F46] border-[#047857] text-[#FEF3C7] ring-1 ring-[#F59E0B] shadow-sm'
                    : inactiveBtnCls
                }`}>
                おまかせ
              </button>
              {CONCRETE_AI_STYLES.map((st) => {
                const isPicked = curStyle === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleSelectConcreteStyle(target, st)}
                    data-testid={`${styleTestPrefix}-${st}`}
                    aria-pressed={isPicked}
                    title={AI_STYLE_INFO[st].description}
                    className={`flex-1 min-w-[62px] ${btnHeightCls} px-1.5 rounded border text-[11px] whitespace-nowrap transition-colors ${
                      isPicked
                        ? curStyleIsAuto
                          ? 'bg-[#B45309] border-[#FCD34D] text-[#FFFBEB] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                          : 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB] shadow-sm font-extrabold'
                        : `${inactiveBtnCls} font-bold`
                    }`}>
                    {AI_STYLE_INFO[st].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 守り（囲い） */}
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-xs font-extrabold text-[#2E2117] whitespace-nowrap">
                  守り（囲い）
                </span>
                <span className="text-[11px] font-medium text-[#5C4430]">
                  序盤〜中盤の玉形
                </span>
              </div>
              <span
                data-testid={`${defenseTestPrefix}-status`}
                className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                  curDefenseIsAuto
                    ? 'bg-[#ECFDF5] text-[#065F46] border border-[#6EE7B7]'
                    : 'bg-[#F7F1E3] text-[#4A3828] border border-[#C7B089]'
                }`}>
                {curDefenseIsAuto
                  ? `おまかせ（${DEFENSE_PANEL_BTN_LABEL[curDefense]}）`
                  : DEFENSE_PANEL_BTN_LABEL[curDefense]}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => handleRandomizeDefense(target)}
                data-testid={`${defenseTestPrefix}-auto`}
                aria-pressed={curDefenseIsAuto}
                title="おまかせ（押すたびに囲いをランダム再選択）"
                className={`flex-1 min-w-[62px] ${btnHeightCls} px-1.5 rounded border text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                  curDefenseIsAuto
                    ? 'bg-[#065F46] border-[#047857] text-[#FEF3C7] ring-1 ring-[#F59E0B] shadow-sm'
                    : inactiveBtnCls
                }`}>
                おまかせ
              </button>
              {CONCRETE_DEFENSE_TACTICS.map((dt) => {
                const isPicked = curDefense === dt;
                return (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => handleSelectConcreteDefense(target, dt)}
                    data-testid={`${defenseTestPrefix}-${dt}`}
                    aria-pressed={isPicked}
                    title={AI_DEFENSE_TACTIC_INFO[dt].description}
                    className={`flex-1 min-w-[54px] ${btnHeightCls} px-1.5 rounded border text-[11px] whitespace-nowrap transition-colors ${
                      isPicked
                        ? curDefenseIsAuto
                          ? 'bg-[#1E4B56] border-[#FCD34D] text-[#F0FDFA] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                          : 'bg-[#1E4B56] border-[#13353D] text-[#F0FDFA] shadow-sm font-extrabold'
                        : `${inactiveBtnCls} font-bold`
                    }`}>
                    {DEFENSE_PANEL_BTN_LABEL[dt]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 思考傾向 */}
          <div
            data-testid={`${biasTestPrefix}-group`}
            className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-xs font-extrabold text-[#2E2117] whitespace-nowrap">
                  思考傾向
                </span>
                <span className="text-[11px] font-medium text-[#5C4430]">
                  中終盤の攻守ギア
                </span>
              </div>
              <span
                data-testid={`${biasTestPrefix}-status`}
                className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                  curBiasIsAuto
                    ? 'bg-[#ECFDF5] text-[#065F46] border border-[#6EE7B7]'
                    : 'bg-[#F7F1E3] text-[#4A3828] border border-[#C7B089]'
                }`}>
                {curBiasIsAuto
                  ? `おまかせ（${AI_TACTICAL_FOCUS_INFO[curBias].shortLabel}）`
                  : AI_TACTICAL_FOCUS_INFO[curBias].label}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => handleRandomizeTacticalBias(target)}
                data-testid={`${biasTestPrefix}-auto`}
                aria-pressed={curBiasIsAuto}
                title="おまかせ（押すたびに思考傾向をランダム再選択）"
                className={`flex-1 min-w-[62px] ${btnHeightCls} px-1.5 rounded border text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                  curBiasIsAuto
                    ? 'bg-[#065F46] border-[#047857] text-[#FEF3C7] ring-1 ring-[#F59E0B] shadow-sm'
                    : inactiveBtnCls
                }`}>
                おまかせ
              </button>
              {AI_TACTICAL_FOCUS_ORDER.map((bias) => {
                const isPicked = curBias === bias;
                const info = AI_TACTICAL_FOCUS_INFO[bias];
                const activeCls =
                  bias === 'attack_race'
                    ? curBiasIsAuto
                      ? 'bg-[#BA2B20] border-[#FCD34D] text-[#FFFBEB] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                      : 'bg-[#BA2B20] border-[#8A1F17] text-[#FFFBEB] shadow-sm font-extrabold'
                    : bias === 'castle_first'
                      ? curBiasIsAuto
                        ? 'bg-[#1E4B56] border-[#FCD34D] text-[#F0FDFA] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                        : 'bg-[#1E4B56] border-[#13353D] text-[#F0FDFA] shadow-sm font-extrabold'
                      : bias === 'tenacious_defense'
                        ? curBiasIsAuto
                          ? 'bg-[#065F46] border-[#FCD34D] text-[#ECFDF5] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                          : 'bg-[#065F46] border-[#047857] text-[#ECFDF5] shadow-sm font-extrabold'
                        : curBiasIsAuto
                          ? 'bg-[#B45309] border-[#FCD34D] text-[#FFFBEB] ring-2 ring-[#F59E0B]/80 shadow-sm font-extrabold'
                          : 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB] shadow-sm font-extrabold';
                return (
                  <button
                    key={bias}
                    type="button"
                    onClick={() =>
                      handleSelectConcreteTacticalBias(target, bias)
                    }
                    data-testid={`${biasTestPrefix}-${bias}`}
                    aria-pressed={isPicked}
                    title={info.description}
                    className={`flex-1 min-w-[54px] ${btnHeightCls} px-1.5 rounded border text-[11px] whitespace-nowrap transition-colors ${
                      isPicked ? activeCls : `${inactiveBtnCls} font-bold`
                    }`}>
                    {info.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // 観戦中の画面スリープ防止（Screen Wake Lock API — 対応端末のみ、一時停止・終局で自動解放）
  useEffect(() => {
    const shouldKeepAwake =
      isSpectatorMode && gameState.status === 'PLAYING' && !spectatorPaused;
    if (!shouldKeepAwake) return;
    if (typeof navigator === 'undefined') return;
    const wakeLockApi = (
      navigator as Navigator & {
        wakeLock?: {
          request: (type: 'screen') => Promise<{
            released: boolean;
            release: () => Promise<void>;
          }>;
        };
      }
    ).wakeLock;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

    let cancelled = false;
    let sentinel: {released: boolean; release: () => Promise<void>} | null =
      null;

    const acquire = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        if (sentinel && !sentinel.released) return;
        const lock = await wakeLockApi.request('screen');
        if (cancelled) {
          lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
      } catch {
        // 省電力モードやブラウザ制限で拒否された場合は静かに無視
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        acquire();
      }
    };

    acquire();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sentinel && !sentinel.released) {
        sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [isSpectatorMode, gameState.status, spectatorPaused]);

  // スマホ縦画面でアシストが発生／解消したときに下部タブを自動切替（盤面サイズは1pxも変わらない）
  const hasPortraitAssist =
    topAssistResolved.activeTab !== null ||
    bottomAssistResolved.activeTab !== null;
  useEffect(() => {
    if (!isPortraitViewport) {
      prevHasPortraitAssistRef.current = hasPortraitAssist;
      return;
    }
    if (hasPortraitAssist && !prevHasPortraitAssistRef.current) {
      setPortraitDockTab('assist');
    } else if (!hasPortraitAssist && prevHasPortraitAssistRef.current) {
      setPortraitDockTab((prev) => (prev === 'assist' ? 'reason' : prev));
    }
    prevHasPortraitAssistRef.current = hasPortraitAssist;
  }, [hasPortraitAssist, isPortraitViewport]);

  const PORTRAIT_HAND_ORDER: HandPieceType[] = [
    'R',
    'B',
    'G',
    'S',
    'N',
    'L',
    'P',
  ];

  // スマホ縦画面・PC中間幅共用：横1列の持ち駒チップ＆戦況バー（盤面の外に配置し、タップでそのまま打てる）
  const renderPortraitHandRow = (
    position: 'top' | 'bottom',
    options?: {showMatePill?: boolean},
  ) => {
    const isTop = position === 'top';
    const side: Side = isTop ? topSide : bottomSide;
    const sideMark = side === 'SENTE' ? '▲先手' : '△後手';
    const hand = displayHands[side];
    const isActiveTurn = isTop ? topIsActiveTurn : bottomIsActiveTurn;
    const isThinking = isTop ? topThinking : bottomThinking;
    const interactive = isTop
      ? isTopKomadaiInteractive
      : isBottomKomadaiInteractive;
    const defenseSet = isTop
      ? assistDropPiecesBySide.defenseTop
      : assistDropPiecesBySide.defenseBottom;
    const attackSet = isTop
      ? assistDropPiecesBySide.attackTop
      : assistDropPiecesBySide.attackBottom;
    const heldPieces = PORTRAIT_HAND_ORDER.filter(
      (pt) => (hand[pt] ?? 0) > 0,
    );
    const inCheck = displayInCheckSide === side;
    const matePersp = options?.showMatePill
      ? formatPerspectiveStatus({
          perspectiveSide: side,
          position,
          analysis: displayMateAnalysisForSide,
          checkmatedSide: displayCheckmatedSide,
          inCheckSide: displayInCheckSide,
          attackAssist: activeTurnAttackAssistForCards,
          mateContinuationAttacker: displayMateContinuationAttacker,
        })
      : null;
    const resignTag = options?.showMatePill
      ? isTop
        ? topResignedTagLabel
        : bottomResignedTagLabel
      : null;
    const hasAttackAlert = Boolean(
      matePersp && matePersp.attack.level !== 'safe',
    );
    const hasDefenseAlert = Boolean(
      matePersp && matePersp.defense.level !== 'safe',
    );
    const compactStatusText = inCheck
      ? '王手！'
      : resignTag
        ? resignTag
        : hasAttackAlert && matePersp
          ? `攻:${matePersp.attack.text}`
          : hasDefenseAlert && matePersp
            ? `守:${matePersp.defense.text}`
            : isThinking
              ? '思考中…'
              : ((isTop ? topStrategyPill : bottomStrategyPill)
                  ?.castleTargetLabel ?? '');
    const isAlertStatus = inCheck || Boolean(resignTag) || hasDefenseAlert;
    const isAttackStatus = hasAttackAlert;

    return (
      <div
        data-testid={`portrait-hand-row-${position}`}
        data-no-manual-step="true"
        className={`w-full h-[36px] shrink-0 px-1.5 bg-[#2F2319] flex items-center gap-1 overflow-hidden ${
          isTop
            ? 'border-b border-[#6E4D2D]'
            : 'border-t border-[#6E4D2D]'
        } ${isActiveTurn ? 'ring-1 ring-inset ring-[#E5C27D]/55' : ''}`}>
        <span
          className={`text-[11px] font-extrabold whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded border ${
            isActiveTurn
              ? 'bg-[#8D5B2B] border-[#E5C27D] text-[#FFFBEB]'
              : 'bg-[#3D2E22] border-[#6E4D2D] text-[#E5D5B5]'
          }`}>
          {sideMark}
        </span>

        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {heldPieces.length === 0 ? (
            <span className="text-[11px] text-[#C7B089]/75 whitespace-nowrap">
              持ち駒なし
            </span>
          ) : (
            heldPieces.map((pt) => {
              const count = hand[pt] ?? 0;
              const isSelected =
                handUiMirror.selectedHandSide === side &&
                handUiMirror.selectedHand === pt;
              const isHint =
                handUiMirror.hintDropSide === side &&
                handUiMirror.hintDropPiece === pt;
              const isPreview =
                previewDropUi?.side === side &&
                previewDropUi.pieceType === pt;
              const isDefense = Boolean(defenseSet?.has(pt));
              const isAttack = Boolean(attackSet?.has(pt));

              let chipCls =
                'bg-[#F5E6C4] border-[#8D5B2B] text-[#1D140D] hover:bg-[#FDE68A]';
              if (isSelected) {
                chipCls =
                  'bg-[#BA2B20] border-[#FCA5A5] text-[#FFFBEB] shadow-sm';
              } else if (isPreview) {
                chipCls =
                  'bg-[#FDE68A] border-[#D97706] text-[#1D140D] ring-1 ring-[#F59E0B]';
              } else if (isHint) {
                chipCls =
                  'bg-[#D1FAE5] border-[#059669] text-[#064E3B] ring-1 ring-[#10B981]';
              } else if (isDefense) {
                chipCls =
                  'bg-[#FFEDD5] border-[#EA580C] text-[#9A3412] ring-1 ring-[#FB923C]';
              } else if (isAttack) {
                chipCls =
                  'bg-[#CCFBF1] border-[#0D9488] text-[#115E59] ring-1 ring-[#2DD4BF]';
              }

              return (
                <button
                  key={pt}
                  type="button"
                  disabled={!interactive}
                  data-testid={`portrait-hand-${position}-${pt}`}
                  onClick={() => {
                    if (!interactive) return;
                    if (isReviewingPly) {
                      handleReviewSelectHandPiece(side, pt);
                    } else if ((isTop ? topIsHuman : bottomIsHuman)) {
                      handleSelectHandPiece(pt);
                    }
                  }}
                  className={`h-[28px] px-1.5 rounded-md border text-xs font-extrabold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-90 ${chipCls}`}>
                  <span>{PIECE_KANJI[pt].unpromoted}</span>
                  <span className="text-[11px] opacity-90">{count}</span>
                </button>
              );
            })
          )}
        </div>

        <span
          className={`text-[10px] font-extrabold whitespace-nowrap shrink-0 ${
            isAlertStatus
              ? 'text-[#FCA5A5]'
              : isAttackStatus
                ? 'text-[#6EE7B7]'
                : isThinking
                  ? 'text-[#FDE68A]'
                  : 'text-[#C7B089]'
          }`}>
          {compactStatusText}
        </span>
      </div>
    );
  };

  // スマホ縦画面専用：盤面の下の固定操作バー + 自動切替タブドック（盤面サイズを一切変えない）
  const renderPortraitBottomDock = () => {
    const kifuList = shogiRef.current.kifu;
    const recentKifu = kifuList.slice().reverse().slice(0, 60);

    const renderProposalCard = (
      side: Side,
      label: string,
      proposal: typeof displayAdoptedProposals.SENTE,
      directive: typeof topCommanderDirective,
      pill: typeof topStrategyPill,
    ) => (
      <div
        key={side}
        data-testid={`portrait-proposal-card-${side}`}
        className="snap-start snap-always rounded-lg bg-[#FFFDF7] border border-[#D4C09B] px-2.5 py-2 space-y-1 min-h-[84px] flex flex-col justify-center">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-extrabold text-[#5C3A1E] truncate">
            {side === 'SENTE' ? '▲' : '△'} {label}
          </span>
          {pill && (
            <span className="px-1.5 py-0.5 rounded bg-[#EFE5CE] border border-[#C7B089] text-[10px] font-bold text-[#3A2C21] whitespace-nowrap shrink-0">
              {pill.thinkingModeLabel ?? pill.attackLabel}
            </span>
          )}
        </div>
        {proposal ? (
          <>
            <div className="text-xs font-bold text-[#1D140D] leading-snug">
              {proposal.reasonJa}
            </div>
            {proposal.altCandidateNoteJa && (
              <div className="text-[11px] text-[#5C4430] leading-snug">
                {proposal.altCandidateNoteJa}
              </div>
            )}
          </>
        ) : directive ? (
          <div className="text-[11px] text-[#4A3828] leading-snug">
            {directive.summaryLabel}
          </div>
        ) : (
          <div className="text-[11px] text-[#6B5440]">まだ指し手メモはありません</div>
        )}
      </div>
    );

    const tabCls = (id: 'reason' | 'assist' | 'kifu') => {
      const isActive = portraitDockTab === id;
      const isAssistAlert = id === 'assist' && hasPortraitAssist && !isActive;
      return `h-[28px] px-1.5 rounded-md border text-xs font-extrabold whitespace-nowrap inline-flex items-center justify-center gap-1 transition-colors ${
        isActive
          ? 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB]'
          : isAssistAlert
            ? 'bg-[#EA580C] border-[#FDBA74] text-[#FFFBEB] animate-pulse'
            : 'bg-[#EFE5CE] border-[#C7B089] text-[#3A2C21]'
      }`;
    };

    return (
      <div
        data-testid="portrait-bottom-dock"
        data-no-manual-step="true"
        className="flex-1 min-h-[164px] w-full max-w-full flex flex-col overflow-hidden bg-[#F7F1E3] text-[#1D140D] border-t border-[#6E4D2D]">
        {/* スマホ縦画面：終局時の「投了せず続行」「敗勢側を持って粘る」「分岐点」を盤の上から下部ドック内の1行横スクロールへ収納 */}
        {isResignEnded &&
          aftermathBarVisible &&
          activeResignDiagnosis &&
          resignReason &&
          !isResultModalOpen && (
            <div
              data-testid="portrait-resign-dock-bar"
              className="w-full shrink-0 px-2 py-1 bg-[#FFFBF0] border-b border-[#D97706]/55 flex items-center gap-1.5 overflow-x-auto touch-pan-x">
              {canOfferAiResignContinue && (
                <>
                  <button
                    type="button"
                    onClick={handleContinueWithoutResign}
                    data-testid="portrait-continue-no-resign-btn"
                    className="h-[26px] px-2 shrink-0 rounded-md border border-[#047857] bg-[#065F46] text-[#ECFDF5] text-[11px] font-extrabold whitespace-nowrap">
                    投了せず続行
                  </button>
                  <button
                    type="button"
                    onClick={handleTakeOverLosingSide}
                    data-testid="portrait-takeover-losing-btn"
                    className="h-[26px] px-2 shrink-0 rounded-md border border-[#B45309] bg-[#D97706] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap">
                    敗勢側で粘る
                  </button>
                </>
              )}
              {activeResignDiagnosis.turningPoints.map((tp) => (
                <button
                  key={`${tp.moveNumber}-${tp.reasonLabel}`}
                  type="button"
                  onClick={() =>
                    jumpToPlyWithPreview(tp.moveNumber, {
                      closeModals: true,
                      soundOverride: 'wood',
                    })
                  }
                  className="h-[26px] px-2 shrink-0 rounded-md border border-[#D97706]/65 bg-[#FEF3C7] text-[#78350F] text-[11px] font-bold whitespace-nowrap">
                  {tp.displayText}へ
                </button>
              ))}
              {activeResignDiagnosis.chips.map((chip) => {
                const st = getResignChipStyle(chip.highlightType);
                const isActive = activeResignChipId === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleToggleResignChip(chip, false)}
                    aria-pressed={isActive}
                    className={`h-[26px] px-2 shrink-0 rounded-md border text-[11px] font-bold whitespace-nowrap ${
                      isActive ? st.active : st.idle
                    }`}>
                    {chip.label}
                  </button>
                );
              })}
            </div>
          )}

        {/* 途中局面プレビュー時の「対局に戻る」は上部 midgame-preview-bar に1本化（重複表示を削除して下部ドックの視認領域を確保） */}

        {/* 3タブ切替ヘッダー */}
        <div className="shrink-0 px-2 pt-1.5 pb-1 grid grid-cols-3 gap-1.5 border-b border-[#D4C09B] bg-[#F3EAD3]">
          <button
            type="button"
            data-testid="portrait-tab-reason"
            onClick={() => {
              gameAudio.playCrispClick();
              setPortraitDockTab('reason');
            }}
            className={tabCls('reason')}>
            <span>思考・理由</span>
          </button>
          <button
            type="button"
            data-testid="portrait-tab-assist"
            onClick={() => {
              gameAudio.playCrispClick();
              setPortraitDockTab('assist');
            }}
            className={tabCls('assist')}>
            <span>{hasPortraitAssist ? 'アシスト●' : 'アシスト'}</span>
          </button>
          <button
            type="button"
            data-testid="portrait-tab-kifu"
            onClick={() => {
              gameAudio.playCrispClick();
              setPortraitDockTab('kifu');
            }}
            className={tabCls('kifu')}>
            <span>棋譜 ({kifuList.length})</span>
          </button>
        </div>

        {/* タブ中身（内部スクロールのみで盤面サイズを一切変えない・iOSでも末尾まで止まって読める余白＋スナップ） */}
        <div
          data-testid="portrait-dock-scroll"
          style={{WebkitOverflowScrolling: 'touch'}}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2 pt-2 pb-[max(28px,env(safe-area-inset-bottom))] space-y-2 overscroll-contain touch-pan-y snap-y snap-proximity scroll-pt-2 scroll-pb-7">
          {portraitDockTab === 'assist' ? (
            hasPortraitAssist ? (
              <div className="space-y-2 pb-2">
                {topAssistResolved.activeTab !== null && (
                  <div className="snap-start snap-always">
                    {renderDefenseAssistPanel('portrait', 'top')}
                  </div>
                )}
                {bottomAssistResolved.activeTab !== null && (
                  <div className="snap-start snap-always">
                    {renderDefenseAssistPanel('portrait', 'bottom')}
                  </div>
                )}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-[#5C4430]">
                いまは詰み・詰めろ・危機のアシストはありません。
                <br />
                <span className="text-[11px] opacity-80">
                  発生時は自動でこのタブに切り替わります（盤面サイズは固定）。
                </span>
              </div>
            )
          ) : portraitDockTab === 'kifu' ? (
            recentKifu.length === 0 ? (
              <div className="py-4 text-center text-xs text-[#5C4430]">
                まだ指し手がありません。
              </div>
            ) : (
              <div className="space-y-1 pb-2">
                <div className="flex items-center justify-between gap-2 pb-1">
                  <span className="text-[11px] font-bold text-[#5C4430]">
                    タップでその局面を確認
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsKifuOpen(true);
                    }}
                    className="px-2 py-0.5 rounded border border-[#B59A72] bg-[#EFE5CE] text-[11px] font-bold text-[#2E2117]">
                    全画面で見る
                  </button>
                </div>
                {recentKifu.map((entry) => {
                  const isLatest = entry.moveNumber === kifuList.length;
                  return (
                    <button
                      key={entry.moveNumber}
                      type="button"
                      onClick={() => jumpToPlyWithPreview(entry.moveNumber)}
                      className={`w-full px-2 py-1 rounded border text-left text-xs flex items-center justify-between gap-2 ${
                        isLatest
                          ? 'bg-[#FEF3C7] border-[#D97706] text-[#1D140D] font-extrabold'
                          : 'bg-[#FFFDF7] border-[#D4C09B] text-[#2E2117] font-bold'
                      }`}>
                      <span className="font-mono whitespace-nowrap">
                        {entry.moveNumber}. {entry.notation}
                      </span>
                      {entry.adoptedProposal?.label && (
                        <span className="text-[10px] text-[#5C4430] truncate">
                          {entry.adoptedProposal.label}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-2 pb-2">
              {renderProposalCard(
                bottomSide,
                bottomNameplateLabel,
                displayAdoptedProposals[bottomSide],
                bottomCommanderDirective,
                bottomStrategyPill,
              )}
              {renderProposalCard(
                topSide,
                topNameplateLabel,
                displayAdoptedProposals[topSide],
                topCommanderDirective,
                topStrategyPill,
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={rootContainerRef}
      className="fixed inset-0 w-screen max-w-[100vw] h-screen overflow-hidden touch-none flex flex-col bg-[#241C15] text-[#F7F1E3]"
      style={{
        height: '100dvh',
        fontFamily: "'Noto Sans JP', \"Zen Maru Gothic\", system-ui, sans-serif",
        overflow: 'clip',
      }}>
      {!assetsReady && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#241C15] text-[#F7F1E3] gap-3">
          <div
            className="text-2xl font-extrabold tracking-widest text-[#E5C27D]"
            style={{fontFamily: THEME.fontSerif}}>
            縁側将棋
          </div>
          <div className="text-xs text-[#C7B089]">盤面と木駒を並べています…</div>
        </div>
      )}

      <BackgroundMusic
        url={BACKGROUND_MUSIC_URL}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* ULTRA-COMPACT FIXED-WIDTH TOP HUD (<header>) — Single-row on landscape (<=46px), zero jitter, zero 360px overflow */}
      {isPlaying && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-1.5 sm:px-3 py-1 sm:py-0 sm:h-11 bg-[#2A1F16]/95 border-b border-[#6E4D2D] z-30 shrink-0">
          {/* Left fixed-width turn/move status readouts */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
            <span
              className={`w-[62px] sm:w-[78px] h-[28px] sm:h-[30px] px-1 inline-flex items-center justify-center rounded text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 border ${
                hudMirror.inCheck
                  ? 'bg-[#BA2B20] text-[#FFFBEB] border-[#FCA5A5]'
                  : isSpectatorMode && spectatorPaused
                    ? 'bg-[#92400E] text-[#FEF3C7] border-[#FBBF24]'
                    : hudMirror.turn === hudMirror.playerSide
                      ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#E5C27D]'
                      : 'bg-[#3D2E22] text-[#E5D5B5] border-[#6E4D2D]'
              }`}>
              {hudMirror.inCheck
                ? '王手！'
                : isSpectatorMode && spectatorPaused
                  ? '一時停止'
                  : hudMirror.turn === 'SENTE'
                    ? '▲先手番'
                    : '△後手番'}
            </span>

            <span className="w-[74px] sm:w-[104px] h-[28px] sm:h-[30px] px-1 sm:px-2 inline-flex items-center justify-center rounded bg-[#3A2B1F] border border-[#6E4D2D] text-[11px] sm:text-xs text-[#F3E6CC] whitespace-nowrap shrink-0 tabular-nums">
              {isSpectatorMode ? (
                <>観戦 {hudMirror.moveCount}手</>
              ) : (
                <>
                  {currentDiffInfo.label} {hudMirror.moveCount}手
                </>
              )}
            </span>

            {/* Fixed-width Desktop Mate Status Badge (hidden in max-board so header center showcases latest move / hint cleanly) */}
            {mateCheckEnabled && boardLayoutMode !== 'max-board' && (
              <span
                data-testid="mate-status-badge"
                className={`hidden xl:inline-flex w-[196px] h-[30px] items-center justify-center px-2.5 rounded text-xs font-extrabold whitespace-nowrap truncate shrink-0 border tabular-nums ${
                  oppHasMate || playerInHisshi
                    ? 'bg-red-700 text-red-50 border-red-300 shadow-sm animate-pulse'
                    : playerHasMate || oppInHisshi
                      ? 'bg-gradient-to-r from-amber-600 to-emerald-700 text-amber-50 border-amber-300 shadow-sm animate-pulse'
                      : playerInTsumero || playerCheckEscape
                        ? 'bg-orange-600 text-orange-50 border-orange-300 shadow-sm animate-pulse'
                        : oppInTsumero || oppCheckEscape
                          ? 'bg-emerald-700 text-emerald-50 border-emerald-300 shadow-sm'
                          : playerInHisshiChance
                            ? 'bg-amber-700 text-amber-50 border-amber-300 shadow-sm'
                            : oppInHisshiChance
                              ? 'bg-gradient-to-r from-teal-700 to-amber-700 text-amber-50 border-amber-300 shadow-sm'
                              : playerInNitesuki
                                ? 'bg-amber-700 text-amber-50 border-amber-300'
                                : oppInNitesuki
                                  ? 'bg-teal-700 text-teal-50 border-teal-300'
                                  : 'bg-[#35271C] text-[#D8C7A8] border-[#6E4D2D]'
                }`}>
                {oppHasMate || playerInHisshi ? (
                  <>
                    {formatSideMark(humanSide)} 守：
                    {headerBottomPerspective.defense.text}
                  </>
                ) : playerHasMate || oppInHisshi ? (
                  <>
                    {formatSideMark(humanSide)} 攻：
                    {headerBottomPerspective.attack.text}
                  </>
                ) : playerInTsumero || playerCheckEscape ? (
                  <>
                    {formatSideMark(humanSide)} 守：
                    {playerCheckEscape ? '王手' : '被詰めろ'}
                  </>
                ) : oppInTsumero || oppCheckEscape ? (
                  <>
                    {formatSideMark(humanSide)} 攻：
                    {headerBottomPerspective.attack.text}
                  </>
                ) : playerInHisshiChance ? (
                  <>{formatSideMark(humanSide)} 守：必至警戒</>
                ) : oppInHisshiChance ? (
                  <>{formatSideMark(humanSide)} 攻：必至狙い</>
                ) : playerInNitesuki ? (
                  <>{formatSideMark(humanSide)} 守：二手すき</>
                ) : oppInNitesuki ? (
                  <>{formatSideMark(humanSide)} 攻：詰めろ狙い</>
                ) : (
                  <>双方玉：安全</>
                )}
              </span>
            )}
          </div>

          {/* Header Center: In 'max-board' (Mode D), display latest move readout & compact tactical/hint notice cleanly here! */}
          {!isPortraitViewport && boardLayoutMode === 'max-board' && (
            <div
              data-testid="max-board-header-readout"
              className="hidden sm:flex flex-wrap items-center justify-center gap-1.5 min-w-0 flex-1 px-1 overflow-hidden">
              {boardNotice
                ? renderBoardNoticeChip(true)
                : renderLatestMoveReadout('header')}
            </div>
          )}

          {/* Right Fixed-Width Utility Controls: ♪ BGM, 設定 Popover, 見方, タイトル, メニュー */}
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 min-w-0">
            <button
              onClick={handleToggleBgm}
              data-testid="hud-bgm-toggle"
              aria-pressed={!isMusicMuted}
              aria-label={isMusicMuted ? 'BGMをONにする' : 'BGMをOFFにする'}
              title={
                isMusicMuted
                  ? 'BGM OFF（クリックでON）'
                  : 'BGM ON（クリックでOFF）'
              }
              className={`w-[56px] sm:w-[68px] h-[28px] sm:h-[30px] inline-flex items-center justify-center gap-0.5 sm:gap-1 rounded border text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                !isMusicMuted
                  ? 'bg-[#92400E] hover:bg-[#B45309] border-[#FCD34D] text-[#FFFBEB] shadow-sm'
                  : 'bg-[#2C2219] hover:bg-[#3B2E22] border-[#6E5640] text-[#D8C7A8]'
              }`}>
              <span>♪</span>
              <span>{isMusicMuted ? 'OFF' : 'ON'}</span>
            </button>

            <button
              ref={settingsBtnRef}
              onClick={() => {
                setIsSettingsOpen((prev) => !prev);
                gameAudio.playCrispClick();
              }}
              data-testid="hud-settings-button"
              aria-expanded={isSettingsOpen}
              aria-label="対局設定を開く"
              title="設定（BGM / SE / 詰み判定 / 攻防アシスト）"
              className={`w-[44px] sm:w-[64px] h-[28px] sm:h-[30px] inline-flex items-center justify-center gap-1 rounded border text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                isSettingsOpen
                  ? 'bg-[#B45309] border-[#FDE68A] text-[#FFFBEB]'
                  : 'bg-[#3F3122] hover:bg-[#52402D] border-[#8D5B2B] text-[#F3E6CC]'
              }`}>
              <Settings size={12} className="max-[640px]:hidden shrink-0" />
              <span>設定</span>
            </button>

            <button
              onClick={() => {
                setIsSettingsOpen(false);
                openGuideModal('visual');
              }}
              title="画面の見方・図解ガイド"
              data-testid="hud-visual-guide-button"
              className="w-[42px] sm:w-[60px] h-[28px] sm:h-[30px] inline-flex items-center justify-center gap-1 rounded bg-[#064E3B] hover:bg-[#065F46] border border-[#6EE7B7]/60 text-[11px] sm:text-xs font-bold text-[#ECFDF5] whitespace-nowrap shrink-0">
              <HelpCircle size={12} className="max-[640px]:hidden shrink-0" />
              <span>見方</span>
            </button>

            <button
              onClick={handleQuitToMenu}
              title="タイトル画面へ戻る"
              data-testid="hud-title-button"
              className="hidden md:inline-flex h-[30px] px-2.5 items-center justify-center gap-1 rounded bg-[#3A2B1F] hover:bg-[#4E3B2B] border border-[#6E4D2D] text-xs font-bold text-[#E5D5B5] whitespace-nowrap shrink-0 transition-colors">
              <Home size={12} className="shrink-0" />
              <span>タイトル</span>
            </button>

            <button
              onClick={() => {
                setIsSettingsOpen(false);
                setIsGameMenuOpen(true);
              }}
              aria-label="メニュー"
              className="w-[34px] sm:w-auto sm:px-2.5 h-[28px] sm:h-[30px] inline-flex items-center justify-center gap-1 rounded-lg bg-[#8D5B2B] hover:bg-[#A66C35] border border-[#E5C27D] text-xs font-bold text-[#FFFBEB] whitespace-nowrap shrink-0 shadow">
              <Menu size={14} className="shrink-0" />
              <span className="max-[640px]:hidden">メニュー</span>
            </button>
          </div>

          {/* Mobile Row 2 (< 640px): Fixed-column CSS Grid action bar (途中局面プレビュー中は操作無効のため非表示にして縦スペースを解放) */}
          {!(isPortraitViewport && isMidGamePreview) && (
          <div className="flex sm:hidden w-full min-w-0">
            {isSpectatorMode ? (
              <div className="grid grid-cols-4 gap-1 w-full">
                <button
                  onClick={handleToggleSpectatorPause}
                  disabled={isMidGamePreview}
                  className={`h-[30px] inline-flex items-center justify-center gap-1 rounded border disabled:opacity-40 text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                    spectatorPaused
                      ? 'bg-[#065F46] border-[#6EE7B7] text-[#ECFDF5]'
                      : 'bg-[#8D5B2B] border-[#E5C27D] text-[#FFFBEB]'
                  }`}>
                  {spectatorPaused ? <Play size={11} /> : <Pause size={11} />}
                  <span>{spectatorPaused ? '再開' : '一時停止'}</span>
                </button>
                <button
                  onClick={handleSpectatorStep}
                  disabled={
                    (!spectatorPaused && spectatorSpeed !== 'manual') ||
                    isMidGamePreview
                  }
                  className="h-[30px] inline-flex items-center justify-center rounded bg-[#1E4B56] disabled:opacity-40 border border-[#5FA8B8] text-[11px] font-bold text-[#F0FDFA] whitespace-nowrap">
                  {spectatorSpeed === 'manual' ? '次へ▶' : '1手進む'}
                </button>
                <button
                  onClick={() => {
                    const order: SpectatorSpeed[] = ['slow', 'normal', 'fast', 'manual'];
                    const next =
                      order[(order.indexOf(spectatorSpeed) + 1) % order.length];
                    handleChangeSpectatorSpeed(next);
                  }}
                  className="h-[30px] inline-flex items-center justify-center rounded bg-[#3F2F22] border border-[#8D5B2B] text-[11px] font-bold text-[#FDE68A] whitespace-nowrap">
                  速度:{SPECTATOR_SPEED_CONFIG[spectatorSpeed].shortLabel}
                </button>
                <button
                  onClick={handleFlipBoard}
                  className="h-[30px] inline-flex items-center justify-center gap-0.5 rounded bg-[#4A3625] border border-[#8D5B2B] text-[11px] font-bold text-[#F7F1E3] whitespace-nowrap">
                  <RotateCw size={11} />
                  反転
                </button>
              </div>
            ) : (
              <div
                className={`grid gap-1 w-full ${
                  hudMirror.nyugyokuEligible && !isMidGamePreview
                    ? 'grid-cols-4'
                    : 'grid-cols-3'
                }`}>
                <button
                  onClick={handleUndo}
                  disabled={!hudMirror.canUndo || isMidGamePreview}
                  className="h-[30px] inline-flex items-center justify-center gap-1 rounded bg-[#4A3625] disabled:opacity-40 border border-[#8D5B2B] text-[11px] font-bold text-[#F7F1E3] whitespace-nowrap">
                  待った
                </button>
                <button
                  onClick={handleHint}
                  disabled={
                    isMidGamePreview ||
                    hudMirror.aiThinking ||
                    hudMirror.turn !== hudMirror.playerSide
                  }
                  className={`h-[30px] inline-flex items-center justify-center gap-1 rounded disabled:opacity-40 border text-[11px] font-bold whitespace-nowrap ${
                    mateCheckEnabled && playerHasMate
                      ? 'bg-[#065F46] border-[#FBBF24] text-[#FEF3C7]'
                      : mateCheckEnabled && (playerInTsumero || playerCheckEscape)
                        ? 'bg-[#9A3412] border-[#FDBA74] text-[#FFF7ED]'
                        : 'bg-[#1E4B56] border-[#5FA8B8] text-[#F0FDFA]'
                  }`}>
                  {mateCheckEnabled && playerHasMate
                    ? '詰み筋'
                    : mateCheckEnabled && (playerCheckEscape || playerInTsumero)
                      ? '受け手'
                      : 'ヒント'}
                </button>
                <button
                  onClick={() => setIsKifuOpen(true)}
                  className="h-[30px] inline-flex items-center justify-center rounded bg-[#3A2B1F] border border-[#6E4D2D] text-[11px] font-bold text-[#E5D5B5] whitespace-nowrap">
                  棋譜
                </button>
                {hudMirror.nyugyokuEligible && !isMidGamePreview && (
                  <button
                    onClick={handleDeclareNyugyoku}
                    className="h-[30px] inline-flex items-center justify-center rounded bg-[#D97706] border border-[#FDE68A] text-[11px] font-extrabold text-[#FFFBEB] whitespace-nowrap animate-pulse">
                    入玉宣言
                  </button>
                )}
              </div>
            )}
          </div>
          )}
        </header>
      )}

      {/* NON-BLOCKING FLOATING WASHI SETTINGS POPOVER (NEVER resizes or pushes the 9x9 board!) */}
      {(isPlaying || isMatchEnded) && isSettingsOpen && (
        <div
          ref={settingsPopoverRef}
          data-testid="settings-popover"
          className="fixed right-2 top-[48px] sm:top-[48px] z-[35] w-[340px] sm:w-[392px] max-w-[calc(100vw-16px)] max-h-[82vh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] shadow-2xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b border-[#C7B089] pb-1.5">
            <div className="flex items-center gap-1.5">
              <Settings size={15} className="text-[#8D5B2B]" />
              <span
                className="text-sm font-extrabold text-[#1D140D]"
                style={{fontFamily: THEME.fontSerif}}>
                {isMatchEnded ? '振り返り・表示設定' : '対局設定'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleShareApp}
                data-testid="settings-share-button"
                title="QRコード・URLコピー・共有メニューを開く"
                aria-label="アプリを共有"
                className="h-7 px-2 rounded-md border text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#3A2C21]">
                <Share2 size={13} className="shrink-0" />
                <span>共有</span>
              </button>
              <button
                onClick={() => setIsSettingsOpen(false)}
                aria-label="設定を閉じる"
                className="w-7 h-7 rounded-md bg-[#EFE5CE] hover:bg-[#E2D3B2] flex items-center justify-center text-[#3A2C21]">
                <X size={15} />
              </button>
            </div>
          </div>

          {/* 3-Way Landscape Layout Selector (盤面レイアウト: 最下部バー / 上下バー / 盤面最大) */}
          <div
            data-testid="popover-layout-selector"
            className="flex flex-col gap-1.5 pb-2 border-b border-[#C7B089]">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-extrabold text-[#5C3A1E]">
                盤面レイアウト
              </span>
              <span className="text-[11px] font-bold text-[#4A3828]">
                即時切替（横画面）
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {BOARD_LAYOUT_MODE_ORDER.map((mode) => {
                const info = BOARD_LAYOUT_MODE_INFO[mode];
                const isSelected = boardLayoutMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleChangeBoardLayoutMode(mode)}
                    data-testid={`layout-mode-${mode}`}
                    aria-pressed={isSelected}
                    title={info.description}
                    className={`h-[32px] px-1 rounded-lg border text-xs font-extrabold whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB] shadow-sm ring-1 ring-[#F59E0B]/70'
                        : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#2E2117]'
                    }`}>
                    {info.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[#4A3828] leading-relaxed">
              {BOARD_LAYOUT_MODE_INFO[boardLayoutMode].description}
            </p>
          </div>

          <div className="flex flex-col gap-1.5 text-xs">
            {/* BGM */}
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#2E2117]">BGM</span>
              <button
                onClick={handleToggleBgm}
                data-testid="popover-bgm-toggle"
                className={`w-[64px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors ${
                  !isMusicMuted
                    ? 'bg-[#92400E] hover:bg-[#B45309] border-[#6E441D] text-[#FFFBEB]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                }`}>
                {isMusicMuted ? 'OFF' : 'ON'}
              </button>
            </div>

            {/* SE（駒音） */}
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#2E2117]">SE（駒音）</span>
              <button
                onClick={handleToggleSfx}
                data-testid="hud-sfx-toggle"
                className={`w-[64px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors ${
                  !isSfxMuted
                    ? 'bg-[#8D5B2B] hover:bg-[#754A22] border-[#6E441D] text-[#FFFBEB]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                }`}>
                {isSfxMuted ? 'OFF' : 'ON'}
              </button>
            </div>

            {/* 詰み・詰めろ判定 */}
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#2E2117]">詰み・詰めろ判定</span>
              <button
                onClick={toggleMateCheck}
                data-testid="mate-toggle-button"
                className={`w-[64px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors ${
                  mateCheckEnabled
                    ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                }`}>
                {mateCheckEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* 攻防アシスト 3-Way Segmented Control (攻防両方 / 受けのみ / OFF) */}
            <div
              data-testid="popover-assist-mode-group"
              className="flex flex-col gap-1 pt-1 border-t border-[#DFD2B5]">
              <div className="flex items-center justify-between gap-1">
                <span className="font-extrabold text-[#1D140D]">
                  攻防アシスト
                </span>
                <span className="text-[11px] font-bold text-[#4A3828]">
                  {ASSIST_MODE_INFO[assistMode].label}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {ASSIST_MODE_ORDER.map((m) => {
                  const isSelected = assistMode === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSetAssistMode(m)}
                      data-testid={`popover-assist-mode-${m}`}
                      aria-pressed={isSelected}
                      title={ASSIST_MODE_INFO[m].description}
                      className={`h-[30px] px-1 rounded-lg border text-xs font-extrabold whitespace-nowrap transition-colors ${
                        isSelected
                          ? m === 'both'
                            ? 'bg-[#065F46] border-[#047857] text-[#FEF3C7] ring-1 ring-[#F59E0B]/80 shadow-sm'
                            : m === 'defense'
                              ? 'bg-[#C2410C] border-[#9A3412] text-[#FFF7ED] shadow-sm'
                              : 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB] shadow-sm'
                          : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#2E2117]'
                      }`}>
                      {ASSIST_MODE_INFO[m].label}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#4A3828] leading-relaxed">
                {ASSIST_MODE_INFO[assistMode].description}
              </p>
            </div>

            {/* 詰み筋で一時停止 (AI vs AI live play only) */}
            {isPlaying && isSpectatorMode && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#2E2117]">詰み筋で一時停止</span>
                <button
                  onClick={handleTogglePauseOnMate}
                  data-testid="spectator-pause-on-mate-toggle"
                  className={`w-[64px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors ${
                    pauseOnMate
                      ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                      : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                  }`}>
                  {pauseOnMate ? 'ON' : 'OFF'}
                </button>
              </div>
            )}
          </div>

          {/* LIVE AI THINKING SETTINGS (Next AI move immediately reflects changes!) */}
          <div className="pt-2 border-t border-[#C7B089] flex flex-col gap-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-extrabold text-[#5C3A1E]"
                style={{fontFamily: THEME.fontSerif}}>
                AI思考設定（次手より即時反映）
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsSettingsOpen(false);
                  openGuideModal('maxims', 'ALL');
                }}
                data-testid="popover-open-maxim-guide"
                title="駒の知恵帳を開く（思考方式『駒の自立』のときに次の手から反映）"
                className="px-2 py-0.5 rounded-md border border-[#0D9488]/55 bg-[#F0FDFA] hover:bg-[#CCFBF1] text-[#115E59] text-[11px] font-extrabold whitespace-nowrap shrink-0 transition-colors">
                駒の知恵帳
              </button>
            </div>

            {!isSpectatorMode ? (
              renderAIConfigCard('popover', 'vs_ai')
            ) : (
              <div className="flex flex-col gap-2">
                {renderAIConfigCard('popover', 'sente')}
                {renderAIConfigCard('popover', 'gote')}
              </div>
            )}

            <div className="pt-1 border-t border-[#DFD2B5] flex flex-col gap-1.5">
              <span className="text-xs font-extrabold text-[#5C3A1E]">
                AI思考エンジン共通設定
              </span>

              <div className="flex items-center justify-between gap-2">
              <span
                className="font-bold text-[#1D140D] text-xs"
                title="矢倉・角換わり・相掛かり・雁木・舟囲い／穴熊・四間／中／三間飛車の拡充定跡">
                序盤定跡ブック（拡充定跡）
              </span>
              <button
                onClick={() =>
                  updateAISettings({
                    useOpeningBook: !aiSettings.useOpeningBook,
                  })
                }
                data-testid="popover-opening-book-toggle"
                className={`w-[68px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors shrink-0 ${
                  aiSettings.useOpeningBook
                    ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#523E2D]'
                }`}>
                {aiSettings.useOpeningBook ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className="font-bold text-[#1D140D] text-xs"
                title="LMR（後半手枝刈り）・Killer/History手並び・置換表・静止探索で1〜2手深く探索">
                探索強化（LMR・Killer/History・置換表）
              </span>
              <button
                onClick={() =>
                  updateAISettings({
                    useEnhancedSearch: !aiSettings.useEnhancedSearch,
                  })
                }
                data-testid="popover-enhanced-search-toggle"
                className={`w-[68px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors shrink-0 ${
                  aiSettings.useEnhancedSearch
                    ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#523E2D]'
                }`}>
                {aiSettings.useEnhancedSearch ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#1D140D] text-xs">
                終盤特化（囲い・必至・逃れ詰めろ）
              </span>
              <button
                onClick={() =>
                  updateAISettings({
                    useEndgameSpecialty: !aiSettings.useEndgameSpecialty,
                  })
                }
                data-testid="popover-endgame-specialty-toggle"
                className={`w-[68px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors shrink-0 ${
                  aiSettings.useEndgameSpecialty
                    ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#523E2D]'
                }`}>
                {aiSettings.useEndgameSpecialty ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#1D140D] text-xs">
                思考モード
              </span>
              <button
                onClick={() =>
                  updateAISettings({
                    aiThinkMode:
                      aiSettings.aiThinkMode === 'standard'
                        ? 'deep'
                        : 'standard',
                  })
                }
                data-testid="popover-think-mode-toggle"
                className={`w-[68px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors shrink-0 ${
                  aiSettings.aiThinkMode === 'deep'
                    ? 'bg-[#B45309] hover:bg-[#92400E] border-[#78350F] text-[#FFFBEB]'
                    : 'bg-[#8D5B2B] hover:bg-[#754A22] border-[#6E441D] text-[#FFFBEB]'
                }`}>
                {aiSettings.aiThinkMode === 'deep' ? 'じっくり' : '標準'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className="font-bold text-[#1D140D] text-xs"
                title="大差・受けなし時にAIが潔く投了します（1〜3手詰の決着は盤上で続行）">
                AIの投了
              </span>
              <button
                onClick={() => {
                  const nextOn = !aiSettings.aiResignEnabled;
                  updateAISettings({aiResignEnabled: nextOn});
                  if (nextOn && resignSuppressedThisGameRef.current) {
                    resignSuppressedThisGameRef.current = false;
                    setResignSuppressedThisGame(false);
                    resetAIResignCounters();
                  }
                }}
                data-testid="popover-ai-resign-toggle"
                aria-pressed={aiSettings.aiResignEnabled}
                className={`w-[68px] h-[28px] inline-flex items-center justify-center rounded-lg border text-xs font-extrabold transition-colors shrink-0 ${
                  aiSettings.aiResignEnabled
                    ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#523E2D]'
                }`}>
                {aiSettings.aiResignEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {isPlaying && resignSuppressedThisGame && (
              <div
                data-testid="popover-resign-suppressed-notice"
                className="rounded-lg border border-[#D97706]/60 bg-amber-50/95 px-2.5 py-2 flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold text-[#78350F] leading-snug">
                  この対局のAI投了を見送り中
                </span>
                <button
                  type="button"
                  onClick={handleReenableAiResign}
                  data-testid="popover-reenable-ai-resign-btn"
                  className="px-2.5 py-1 rounded-md border border-[#047857] bg-[#065F46] hover:bg-[#047857] text-[#ECFDF5] text-[11.5px] font-extrabold whitespace-nowrap shrink-0 transition-colors">
                  AI投了を再有効化
                </button>
              </div>
            )}

            {savedResignSnapshot !== null && (
              <button
                type="button"
                onClick={handleRestoreResignSnapshot}
                data-testid="popover-restore-resign-btn"
                className="w-full h-[32px] rounded-lg border border-[#FCD34D] bg-[#92400E] hover:bg-[#78350F] text-[#FEF9C3] text-xs font-extrabold flex items-center justify-center gap-1 transition-colors">
                投了局面・結果へ戻る（{savedResignSnapshot.resignPly}手目）
              </button>
            )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-[#C7B089]">
            <button
              onClick={() => {
                setIsSettingsOpen(false);
                if (isPortraitViewport) {
                  setIsKifuOpen(true);
                } else {
                  setIsKifuDrawerOpen(true);
                }
                gameAudio.playCrispClick();
              }}
              className="h-[32px] rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-xs font-bold text-[#1D140D] inline-flex items-center justify-center gap-1">
              <Info size={13} />
              棋譜を見る
            </button>
            {isSpectatorMode || isMatchEnded ? (
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  handleQuitToMenu();
                }}
                className="h-[32px] rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-xs font-bold text-[#1D140D] inline-flex items-center justify-center gap-1">
                <Home size={13} />
                タイトルへ
              </button>
            ) : (
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  handleResign();
                }}
                className="h-[32px] rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FCA5A5] text-xs font-bold text-[#BA2B20] inline-flex items-center justify-center">
                投了する
              </button>
            )}
          </div>
        </div>
      )}

      {/* SLIM NON-BLOCKING PORTRAIT CONTINUATION RETURN STRIP (keeps 360px <header> uncluttered!) */}
      {isPortraitViewport &&
        isPlaying &&
        !isMidGamePreview &&
        savedResignSnapshot !== null && (
          <div
            data-testid="portrait-restore-resign-strip"
            className="w-full max-w-full px-2 py-1 bg-amber-950/95 border-b border-[#D97706]/80 flex items-center justify-between gap-2 z-20 shrink-0">
            <span className="text-[11.5px] font-bold text-[#FEF3C7] truncate">
              {savedResignSnapshot.resignSide === 'SENTE' ? '▲' : '△'}投了見送り続行中（{savedResignSnapshot.resignPly}手目〜）
            </span>
            <button
              type="button"
              onClick={handleRestoreResignSnapshot}
              data-testid="portrait-restore-resign-btn"
              className="min-h-[28px] px-2 py-0.5 rounded-md border border-[#FCD34D] bg-[#92400E] hover:bg-[#78350F] text-[#FEF9C3] text-[11px] font-extrabold whitespace-nowrap shrink-0">
              投了局面・結果へ戻る
            </button>
          </div>
        )}

      {/* NON-BLOCKING MID-GAME SAFE READ-ONLY PREVIEW BAR — Disciplined 3-zone grid on landscape; ultra-slim 1-row bar on portrait */}
      {isMidGamePreview && reviewPlyIndex !== null && (
        isPortraitViewport ? (
          <div
            data-testid="midgame-preview-bar"
            className="w-full max-w-full overflow-x-auto no-scrollbar px-2 py-1 bg-gradient-to-r from-[#FEF3C7] via-[#FDE68A] to-[#F7F1E3] text-[#1D140D] border-b-2 border-[#B45309] z-20 shrink-0 shadow flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 min-w-0">
              <span
                data-testid="midgame-preview-count"
                className="h-[26px] px-1.5 inline-flex items-center justify-center rounded-md bg-[#3E2D20] text-[#FFFBEB] border border-[#8D5B2B]/80 text-[11px] font-extrabold whitespace-nowrap tabular-nums shrink-0">
                {reviewPlyIndex}/{totalMatchPlies}手
              </span>
              <button
                type="button"
                onClick={() => handleReviewStep(-1)}
                disabled={reviewPlyIndex <= 0}
                aria-label="前の手"
                className="w-[28px] h-[26px] inline-flex items-center justify-center rounded-md bg-[#4A3625] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold shrink-0">
                ◀
              </button>
              <button
                type="button"
                onClick={() => handleReviewStep(1)}
                disabled={reviewPlyIndex >= totalMatchPlies}
                aria-label="次の手"
                className="w-[28px] h-[26px] inline-flex items-center justify-center rounded-md bg-[#4A3625] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold shrink-0">
                ▶
              </button>
              {reviewedKifuEntry && (
                <span
                  data-testid="midgame-preview-notation"
                  className="text-[11px] font-bold text-[#1D140D] truncate min-w-0 ml-0.5"
                  style={{fontFamily: THEME.fontSerif}}>
                  {reviewedKifuEntry.notation}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleReturnToFinalPly}
              data-testid="midgame-preview-return-btn"
              className="h-[26px] px-2.5 shrink-0 inline-flex items-center justify-center rounded-md bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap">
              対局に戻る
            </button>
          </div>
        ) : (
        <div
          data-testid="midgame-preview-bar"
          className="w-full max-w-full overflow-x-hidden px-1.5 sm:px-3 py-1.5 [@media(max-height:450px)]:py-1 bg-gradient-to-r from-[#FEF3C7] via-[#FDE68A] to-[#F7F1E3] text-[#1D140D] border-b-2 border-[#B45309] z-20 shrink-0 shadow">
          <div className="w-full min-w-0 grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(332px,1.35fr)_auto_minmax(112px,0.75fr)] xl:grid-cols-[minmax(384px,1.28fr)_auto_minmax(130px,0.85fr)] items-center gap-x-1 sm:gap-x-1.5 gap-y-1 lg:gap-x-2">
            {/* Zone 1 (Left): Strictly fixed-order slots -> [1. Mode Pill] -> [2. Move Counter] -> [3. Move Notation] -> [4. Optional Tactical Badges] */}
            <div className="col-start-1 row-start-1 flex items-center gap-1 sm:gap-1.5 min-w-0 overflow-hidden">
              <div
                data-testid="midgame-preview-label"
                className="inline-flex items-center gap-1 shrink-0">
                <span
                  data-testid="midgame-preview-mode"
                  className="w-[62px] sm:w-[76px] xl:w-[84px] h-[26px] sm:h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2.5 inline-flex items-center justify-center rounded-md bg-[#2E2117] text-[#FEF3C7] border border-[#5A3F26] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0">
                  過去局面
                </span>
                <span
                  data-testid="midgame-preview-count"
                  className="w-[70px] sm:w-[96px] xl:w-[108px] h-[26px] sm:h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2.5 inline-flex items-center justify-center rounded-md bg-[#3E2D20] text-[#FFFBEB] border border-[#8D5B2B]/80 text-[11px] sm:text-xs font-extrabold whitespace-nowrap tabular-nums shrink-0">
                  {reviewPlyIndex}/{hudMirror.moveCount}手
                </span>
              </div>

              <span
                data-testid="midgame-preview-notation"
                className={`w-[64px] min-[400px]:w-[76px] sm:w-[94px] xl:w-[108px] h-[24px] sm:h-[26px] px-1.5 sm:px-2 inline-flex items-center justify-start rounded border text-[11px] sm:text-xs font-bold whitespace-nowrap overflow-hidden shrink-0 ${
                  reviewedKifuEntry
                    ? 'bg-[#F7F1E3]/95 border-[#C7B089] text-[#1D140D]'
                    : 'bg-[#5C4430] border-[#473424] text-[#F7F1E3]'
                }`}
                style={{fontFamily: THEME.fontSerif}}>
                <span className="truncate">
                  {reviewedKifuEntry ? reviewedKifuEntry.notation : '開始局面'}
                </span>
              </span>

              <div
                data-testid="midgame-preview-badges"
                className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                {(reviewedTag?.transition?.kind === 'escaped' ||
                  reviewedTag?.transition?.kind === 'check_escaped') && (
                  <span
                    data-testid={
                      reviewedTag.transition.kind === 'check_escaped' ||
                      (reviewedTag.transition.alsoEscapedCheck &&
                        reviewedTag.transition.tier <= 2)
                        ? 'midgame-preview-check-escaped-badge'
                        : 'midgame-preview-escaped-badge'
                    }
                    className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                      reviewedTag.transition.kind === 'check_escaped' ||
                      (reviewedTag.transition.alsoEscapedCheck &&
                        reviewedTag.transition.tier <= 2)
                        ? 'bg-[#0F766E] text-[#F0FDFA] border-[#5EEAD4]'
                        : 'bg-[#047857] text-[#ECFDF5] border-[#6EE7B7]'
                    }`}>
                    {reviewedTag.transition.label}
                  </span>
                )}
                {reviewedTag?.transition?.alsoEscapedCheck &&
                  reviewedTag.transition.kind !== 'escaped' &&
                  reviewedTag.transition.kind !== 'check_escaped' && (
                    <span
                      data-testid="midgame-preview-check-escaped-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded border bg-[#0F766E] text-[#F0FDFA] border-[#5EEAD4] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      王手回避
                    </span>
                  )}
                {reviewedTag?.isHisshi && (
                  <span
                    data-testid="midgame-preview-hisshi-badge"
                    className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                      reviewedTag.transition?.isOpponentThreat ||
                      (reviewedKifuEntry &&
                        reviewedTag.tsumeroAttacker &&
                        reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side)
                        ? 'bg-[#BE123C] text-[#FFF1F2] border-[#FDA4AF]'
                        : 'bg-[#9F1239] text-[#FFF1F2] border-[#FDA4AF]'
                    }`}>
                    {reviewedTag.transition?.isOpponentThreat ||
                    (reviewedKifuEntry &&
                      reviewedTag.tsumeroAttacker &&
                      reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side)
                      ? '被・必至'
                      : '必至'}
                  </span>
                )}
                {reviewedTag?.isHisshiContinuation && (() => {
                  const isOpp = Boolean(
                    reviewedKifuEntry &&
                      reviewedTag.tsumeroAttacker &&
                      reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side,
                  );
                  return (
                    <span
                      data-testid="midgame-preview-hisshi-cont-badge"
                      title={
                        reviewedTag.hisshiStartPly
                          ? `${reviewedTag.hisshiStartPly}手目で成立した${isOpp ? '相手の' : ''}必至が継続中`
                          : isOpp
                            ? '相手の必至継続中'
                            : '必至継続中'
                      }
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0 ${
                        isOpp
                          ? 'bg-[#FFF1F2] text-[#9F1239] border-[#FDA4AF]'
                          : 'bg-[#EDE9FE] text-[#5B21B6] border-[#C4B5FD]'
                      }`}>
                      {isOpp ? '被・必至継続' : '必至継続'}
                    </span>
                  );
                })()}
                {reviewedTag?.isTsumeroNogare ? (
                  <span
                    data-testid="midgame-preview-nogare-badge"
                    className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#D97706] text-[#FFFBEB] border border-[#FEF08A] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                    逃れ詰めろ
                  </span>
                ) : reviewedTag?.isTsumero &&
                  !reviewedTag?.isHisshi &&
                  !reviewedTag?.isHisshiContinuation ? (() => {
                  const isOpp = Boolean(
                    reviewedTag.transition?.isOpponentThreat ||
                      (reviewedKifuEntry &&
                        reviewedTag.tsumeroAttacker &&
                        reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side),
                  );
                  return (
                    <span
                      data-testid="midgame-preview-tsumero-badge"
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums ${
                        isOpp
                          ? 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74]'
                          : 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]'
                      }`}>
                      {isOpp ? '被・詰めろ' : '詰めろ'}
                      {reviewedTag.tsumeroPlies ? (
                        <span className="hidden xl:inline">
                          ({reviewedTag.tsumeroPlies}手詰)
                        </span>
                      ) : null}
                    </span>
                  );
                })() : reviewedTag?.isTsumeroContinuation &&
                  !reviewedTag?.isHisshi &&
                  !reviewedTag?.isHisshiContinuation ? (
                  <span
                    data-testid="midgame-preview-tsumero-cont-badge"
                    className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0">
                    詰めろ継続
                  </span>
                ) : null}
                {reviewedTag?.isNitesuki &&
                !reviewedTag?.isHisshi &&
                !reviewedTag?.isHisshiContinuation &&
                !reviewedTag?.isTsumero &&
                !reviewedTag?.isTsumeroContinuation ? (
                  <span
                    data-testid="midgame-preview-nitesuki-badge"
                    className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                      reviewedTag.transition?.isOpponentThreat
                        ? 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]'
                        : 'bg-[#4338CA] text-[#EEF2FF] border-[#A5B4FC]'
                    }`}>
                    {reviewedTag.transition?.isOpponentThreat
                      ? '被・二手すき'
                      : '二手すき'}
                  </span>
                ) : reviewedTag?.isNitesukiContinuation &&
                  !reviewedTag?.isHisshi &&
                  !reviewedTag?.isHisshiContinuation &&
                  !reviewedTag?.isTsumero &&
                  !reviewedTag?.isTsumeroContinuation ? (
                  <span
                    data-testid="midgame-preview-nitesuki-cont-badge"
                    className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0">
                    二手すき継続
                  </span>
                ) : null}
                {reviewedTag?.autonomousMateDiscovery ? (
                  <span
                    data-testid="midgame-preview-autonomous-mate-badge"
                    className="h-[24px] px-1.5 inline-flex items-center rounded bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] text-[#FEF9C3] border border-[#FDE047] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums">
                    {reviewedTag.autonomousMateDiscovery.kind === 'shorter_mate'
                      ? '最短詰み'
                      : '読み切り'}
                  </span>
                ) : reviewedTag?.hasMate ? (() => {
                  const isOpp = Boolean(
                    reviewedTag.transition?.isOpponentThreat ||
                      (reviewedKifuEntry &&
                        reviewedTag.mateAttacker &&
                        reviewedTag.mateAttacker !== reviewedKifuEntry.side),
                  );
                  const labelText =
                    reviewedTag.transition?.label ??
                    (isOpp ? '被・詰み筋' : '詰み筋');
                  return (
                    <span
                      data-testid="midgame-preview-mate-badge"
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums ${
                        reviewedTag.transition
                          ? getKifuTransitionBadgeClass(
                              reviewedTag.transition.kind,
                              reviewedTag.transition.tier,
                              reviewedTag.transition.isOpponentThreat,
                              reviewedTag.transition.alsoEscapedCheck,
                            )
                          : isOpp
                            ? 'bg-[#991B1B] text-[#FEF2F2] border-[#FCA5A5]'
                            : 'bg-[#065F46] text-[#ECFDF5] border-[#6EE7B7]'
                      }`}>
                      {labelText}
                      {reviewedTag.matePlies ? (
                        <span className="hidden xl:inline">
                          ({reviewedTag.matePlies}手詰)
                        </span>
                      ) : null}
                    </span>
                  );
                })() : reviewedTag?.isMateContinuation ? (() => {
                  const isOpp = Boolean(
                    reviewedKifuEntry &&
                      reviewedTag.mateAttacker &&
                      reviewedTag.mateAttacker !== reviewedKifuEntry.side,
                  );
                  return (
                    <span
                      data-testid="midgame-preview-mate-cont-badge"
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0 tabular-nums ${
                        isOpp
                          ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FCA5A5]'
                          : 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]'
                      }`}>
                      {isOpp ? '被・詰み筋継続' : '詰み筋継続'}
                      {reviewedTag.matePlies ? (
                        <span className="hidden xl:inline">
                          （残り{reviewedTag.matePlies}手詰）
                        </span>
                      ) : null}
                    </span>
                  );
                })() : null}
                {activeReviewSnap?.inCheck &&
                  !reviewedTag?.isCheckmate &&
                  !reviewedTag?.autonomousMateDiscovery &&
                  !reviewedTag?.hasMate &&
                  !reviewedTag?.isMateContinuation &&
                  !reviewedTag?.isHisshi &&
                  !reviewedTag?.isHisshiContinuation &&
                  !reviewedTag?.isTsumero &&
                  !reviewedTag?.isTsumeroContinuation &&
                  !reviewedTag?.isTsumeroNogare && (
                    <span
                      data-testid="midgame-preview-check-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#BA2B20] text-[#FFFBEB] border border-[#FCA5A5] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      王手
                    </span>
                  )}
              </div>
            </div>

            {/* Zone 2 (Center on lg:+, Row 2 on <lg:): Immovable Stepper + Jump Controls */}
            <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 flex items-center justify-between lg:justify-center gap-1.5 min-w-0">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => handleReviewStep(-1)}
                  disabled={reviewPlyIndex <= 0}
                  title="1手戻る (←)"
                  data-testid="midgame-prev-button"
                  className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 sm:min-w-[82px] xl:min-w-[88px] inline-flex items-center justify-center rounded-lg bg-[#F7F1E3] hover:bg-[#EFE5CE] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                  <span className="sm:hidden">◀ 戻る</span>
                  <span className="hidden sm:inline">◀ 1手戻る</span>
                </button>
                <button
                  onClick={() => handleReviewStep(1)}
                  disabled={reviewPlyIndex >= hudMirror.moveCount}
                  title="1手進む (→)"
                  data-testid="midgame-next-button"
                  className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 sm:min-w-[82px] xl:min-w-[88px] inline-flex items-center justify-center rounded-lg bg-[#F7F1E3] hover:bg-[#EFE5CE] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                  <span className="sm:hidden">進む ▶</span>
                  <span className="hidden sm:inline">▶ 1手進む</span>
                </button>
              </div>

              {(hisshiCount > 0 ||
                tsumeroCount > 0 ||
                liveMateJumpPly !== null) && (
                <>
                  <span
                    aria-hidden="true"
                    className="hidden lg:block w-px h-4 bg-[#B59A72] mx-0.5 shrink-0"
                  />
                  <div className="flex flex-wrap items-center justify-end lg:justify-center gap-1 min-w-0">
                    {hisshiCount > 0 && (
                      <button
                        onClick={handleJumpToHisshi}
                        title={
                          hisshiCount > 1 && nextCycleHisshiPly !== null
                            ? `必至確定局面を切替（全${hisshiCount}件・次は${nextCycleHisshiPly}手目）`
                            : `${decisiveHisshiPly}手目の必至確定局面へ戻る`
                        }
                        data-testid="midgame-hisshi-button"
                        className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 lg:min-w-[66px] xl:min-w-[72px] inline-flex items-center justify-center rounded-lg bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums transition-colors">
                        {activeHisshiIdx >= 0 && hisshiCount > 1 ? (
                          `必至 ${activeHisshiIdx + 1}/${hisshiCount}`
                        ) : (
                          <>
                            必至<span className="max-[420px]:hidden">へ</span>
                          </>
                        )}
                      </button>
                    )}
                    {tsumeroCount > 0 && (
                      <button
                        onClick={handleJumpToTsumero}
                        title={
                          tsumeroCount > 1 && nextCycleTsumeroPly !== null
                            ? `有効な詰めろ局面を切替（全${tsumeroCount}件・次は${nextCycleTsumeroPly}手目）`
                            : `${decisiveTsumeroPly}手目の有効な詰めろ局面へ戻る`
                        }
                        data-testid="midgame-tsumero-button"
                        className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 lg:min-w-[78px] xl:min-w-[84px] inline-flex items-center justify-center rounded-lg bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums transition-colors">
                        {activeTsumeroIdx >= 0 && tsumeroCount > 1 ? (
                          `詰めろ ${activeTsumeroIdx + 1}/${tsumeroCount}`
                        ) : (
                          <>
                            詰めろ<span className="max-[420px]:hidden">へ</span>
                          </>
                        )}
                      </button>
                    )}
                    {liveMateJumpPly !== null && (
                      <button
                        onClick={handleJumpToMateStart}
                        title={`${liveMateJumpPly}手目の詰み筋局面へ戻る`}
                        data-testid="midgame-mate-button"
                        className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 inline-flex items-center justify-center rounded-lg bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                        詰み筋<span className="max-[420px]:hidden">へ</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Zone 3 (Right): Return to Live Game CTA */}
            <div className="col-start-2 row-start-1 lg:col-start-3 lg:row-start-1 flex items-center justify-end shrink-0">
              <button
                onClick={handleReturnToFinalPly}
                data-testid="exit-preview-button"
                className="h-[28px] lg:h-[30px] [@media(max-height:450px)]:h-[24px] px-2.5 sm:px-3 inline-flex items-center justify-center gap-1 rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold shadow whitespace-nowrap shrink-0 transition-colors">
                <Play size={11} className="shrink-0" />
                <span>対局に戻る</span>
              </button>
            </div>
          </div>
        </div>
        )
      )}

      {/* NON-BLOCKING SPECTATOR AUTO-PAUSE ON MATE BAR — Sits cleanly below <header> without obscuring the 9x9 board */}
      {isPlaying &&
        !isMidGamePreview &&
        isSpectatorMode &&
        spectatorPaused &&
        spectatorPauseReason &&
        (() => {
          const mateAttacker = spectatorPauseReason.attacker;
          const mateTargetKing = oppositeSide(mateAttacker);
          const isBottomThreatened = mateTargetKing === bottomSide;
          return (
          <div
            data-testid="spectator-mate-pause-banner"
            className={`w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 sm:px-3 py-1 border-b z-20 shrink-0 shadow ${
              isBottomThreatened
                ? 'bg-gradient-to-r from-red-900 via-red-800 to-red-700 text-red-50 border-red-300/80'
                : 'bg-gradient-to-r from-amber-700 via-emerald-800 to-emerald-700 text-amber-50 border-amber-300/80'
            }`}>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] sm:text-xs font-extrabold whitespace-nowrap ${
                  isBottomThreatened
                    ? 'bg-red-200 text-red-950'
                    : 'bg-amber-400 text-[#1D140D]'
                }`}>
                {spectatorPauseReason.autoPaused
                  ? '詰み筋検出で一時停止'
                  : '詰み筋あり'}
              </span>
              <span className="text-xs sm:text-[13px] font-extrabold leading-snug">
                {formatSideMark(mateAttacker)}{' '}
                {spectatorPauseReason.mateInPlies}手詰あり！（
                {formatSideMark(mateTargetKing)}玉{' '}
                {spectatorPauseReason.mateInPlies}手詰の危機）
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 shrink-0">
              {spectatorPauseReason.firstMove && (
                <button
                  onClick={handleToggleSpectatorMatePreview}
                  data-testid="spectator-mate-preview-button"
                  title="詰み筋の初手を盤上にハイライト表示／非表示"
                  className={`min-h-[30px] px-2 py-0.5 rounded border text-[11px] sm:text-xs font-extrabold flex items-center gap-1 whitespace-nowrap transition-colors ${
                    showSpectatorMatePreview
                      ? 'bg-[#F59E0B] hover:bg-[#D97706] border-[#FEF3C7] text-[#1D140D]'
                      : 'bg-[#022C22]/70 hover:bg-[#022C22] border-[#FBBF24] text-[#FEF3C7]'
                  }`}>
                  <Sparkles size={12} />
                  {showSpectatorMatePreview ? '詰み初手:表示中' : '詰み初手'}
                </button>
              )}
              <button
                onClick={handleSpectatorStep}
                data-testid="spectator-banner-step-button"
                className="min-h-[30px] px-2 py-0.5 rounded bg-[#1E4B56] hover:bg-[#265E6B] border border-[#5FA8B8] text-[11px] sm:text-xs font-bold text-[#F0FDFA] whitespace-nowrap transition-colors">
                1手進める
              </button>
              <button
                onClick={handleToggleSpectatorPause}
                data-testid="spectator-banner-resume-button"
                className="min-h-[30px] px-2.5 py-0.5 rounded bg-[#FEF3C7] hover:bg-[#FDE68A] border border-[#F59E0B] text-[11px] sm:text-xs font-extrabold text-[#1D140D] flex items-center gap-1 whitespace-nowrap shadow-sm transition-colors">
                <Play size={11} />
                再開
              </button>
            </div>
          </div>
          );
        })()}

      {/* NON-BLOCKING AFTERMATH & REVIEW HEADER BAR (終局余韻 / 振り返りバー) — Clean 3-zone alignment, zero clipping, zero 360px overflow */}
      {isMatchEnded && endSummary && (
        <header
          data-testid="aftermath-bar"
          className={`w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-1.5 sm:px-3 py-1.5 [@media(max-height:450px)]:py-1 z-20 shrink-0 transition-all duration-500 ease-out ${
            aftermathBarVisible
              ? 'bg-gradient-to-r from-[#F7F1E3] via-[#F2E7CF] to-[#ECE0C4] text-[#1D140D] border-b-2 border-[#8D5B2B] shadow-md'
              : 'bg-[#2A1F16]/95 text-[#F7F1E3] border-b border-[#6E4D2D]'
          }`}>
          {!aftermathBarVisible ? (
            /* Brief settling beat (~1.2s): quiet concluded bar while final move & calligraphy banner play */
            <div className="flex flex-wrap items-center justify-between gap-2 w-full min-w-0 min-h-[32px]">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="min-w-[54px] h-[24px] px-2.5 inline-flex items-center justify-center rounded bg-[#6E4D2D] text-[#FFFBEB] text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0">
                  終局
                </span>
                <span className="text-xs sm:text-sm font-bold text-[#F3E6CC] whitespace-nowrap tabular-nums">
                  {endSummary.isSpectator ? 'AI観戦' : currentDiffInfo.label}・全
                  {endSummary.moves}手
                </span>
                <span className="max-[480px]:hidden text-xs text-[#E5C27D] whitespace-nowrap truncate">
                  {hudMirror.lastNotation}
                </span>
              </div>
              <span className="text-[11px] text-[#C7B089] whitespace-nowrap">
                終局の余韻…
              </span>
            </div>
          ) : reviewPlyIndex !== null && isPortraitViewport ? (
            /* スマホ縦画面：振り返りバーを超スリム1行に整理（棋譜は下部ドックのタブに常設） */
            <div
              data-testid="portrait-postgame-review-bar"
              className="w-full min-w-0 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                <span
                  data-testid="review-count-pill"
                  className="h-[26px] px-1.5 inline-flex items-center justify-center rounded-md bg-[#3E2D20] text-[#FFFBEB] border border-[#8D5B2B]/80 text-[11px] font-extrabold whitespace-nowrap tabular-nums shrink-0">
                  {reviewPlyIndex}/{totalMatchPlies}手
                </span>
                <button
                  type="button"
                  onClick={() => handleReviewStep(-1)}
                  disabled={reviewPlyIndex <= 0}
                  aria-label="前の手"
                  data-testid="review-prev-button"
                  className="w-[28px] h-[26px] inline-flex items-center justify-center rounded-md bg-[#4A3625] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold shrink-0">
                  ◀
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewStep(1)}
                  disabled={reviewPlyIndex >= totalMatchPlies}
                  aria-label="次の手"
                  data-testid="review-next-button"
                  className="w-[28px] h-[26px] inline-flex items-center justify-center rounded-md bg-[#4A3625] disabled:opacity-40 border border-[#8D5B2B] text-[#F7F1E3] text-xs font-extrabold shrink-0">
                  ▶
                </button>
                <button
                  type="button"
                  onClick={handleReturnToFinalPly}
                  data-testid="review-final-button"
                  className="h-[26px] px-1.5 inline-flex items-center justify-center rounded-md bg-[#5C4430] border border-[#8D5B2B] text-[#FFFBEB] text-[11px] font-bold whitespace-nowrap shrink-0">
                  最終
                </button>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsResultModalOpen(true);
                  }}
                  data-testid="open-result-button"
                  className="h-[26px] px-2 inline-flex items-center justify-center rounded-md bg-[#BA2B20] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap shrink-0">
                  結果
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    if (gameState.status === 'VICTORY') resetGame();
                    else initGame();
                  }}
                  data-testid="quick-rematch-button"
                  className="h-[26px] px-2 inline-flex items-center justify-center rounded-md bg-[#8D5B2B] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap shrink-0">
                  もう一局
                </button>
                <button
                  ref={settingsBtnRef}
                  type="button"
                  onClick={() => {
                    setIsSettingsOpen((prev) => !prev);
                    gameAudio.playCrispClick();
                  }}
                  data-testid="hud-settings-button"
                  aria-label="設定"
                  className="h-[26px] px-1.5 inline-flex items-center justify-center rounded-md bg-[#EFE5CE] border border-[#8D5B2B] text-[#2E2117] text-[11px] font-bold whitespace-nowrap shrink-0">
                  設定
                </button>
              </div>
            </div>
          ) : reviewPlyIndex !== null ? (
            /* Post-Game Step-Through Review Bar (振り返りモード) — Disciplined 3-zone grid: 1 balanced row on lg:+, 2 crisp rows on <lg:, dead-center immovable stepper */
            <div
              data-testid="postgame-review-bar"
              className="w-full min-w-0 grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(332px,1.35fr)_auto_minmax(210px,0.9fr)] xl:grid-cols-[minmax(384px,1.28fr)_auto_minmax(310px,1fr)] items-center gap-x-1 sm:gap-x-1.5 gap-y-1 lg:gap-x-2">
              {/* Zone 1 (Left): Strictly fixed-order slots -> [1. Mode Pill] -> [2. Move Counter] -> [3. Move Notation] -> [4. Optional Tactical Badges] */}
              <div className="col-start-1 row-start-1 flex items-center gap-[3px] sm:gap-1.5 min-w-0 overflow-hidden">
                <div
                  data-testid="review-ply-label"
                  className="inline-flex items-center gap-[3px] sm:gap-1 shrink-0">
                  <span
                    data-testid="review-mode-pill"
                    className="w-[58px] min-[400px]:w-[64px] sm:w-[76px] xl:w-[84px] h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1 min-[400px]:px-1.5 sm:px-2.5 inline-flex items-center justify-center rounded-md bg-[#2E2117] text-[#FEF3C7] border border-[#5A3F26] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0">
                    振り返り
                  </span>
                  <span
                    data-testid="review-count-pill"
                    className="w-[68px] min-[400px]:w-[76px] sm:w-[96px] xl:w-[108px] h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1 min-[400px]:px-1.5 sm:px-2.5 inline-flex items-center justify-center rounded-md bg-[#3E2D20] text-[#FFFBEB] border border-[#8D5B2B]/80 text-[11px] sm:text-xs font-extrabold whitespace-nowrap tabular-nums shrink-0">
                    {reviewPlyIndex}/{totalMatchPlies}手
                  </span>
                </div>

                <span
                  data-testid="review-notation"
                  className={`w-[62px] min-[400px]:w-[74px] sm:w-[94px] xl:w-[108px] h-[24px] sm:h-[26px] px-1.5 sm:px-2 inline-flex items-center justify-start rounded border text-[11px] sm:text-xs font-bold whitespace-nowrap overflow-hidden shrink-0 ${
                    reviewedKifuEntry
                      ? 'bg-[#E6D6B5] border-[#C7B089] text-[#1D140D]'
                      : 'bg-[#5C4430] border-[#473424] text-[#F7F1E3]'
                  }`}
                  style={{fontFamily: THEME.fontSerif}}>
                  <span className="truncate">
                    {reviewedKifuEntry ? reviewedKifuEntry.notation : '開始局面'}
                  </span>
                </span>

                <div
                  data-testid="review-badges"
                  className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                  {(reviewedTag?.transition?.kind === 'escaped' ||
                    reviewedTag?.transition?.kind === 'check_escaped') && (
                    <span
                      data-testid={
                        reviewedTag.transition.kind === 'check_escaped' ||
                        (reviewedTag.transition.alsoEscapedCheck &&
                          reviewedTag.transition.tier <= 2)
                          ? 'review-check-escaped-badge'
                          : 'review-escaped-badge'
                      }
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                        reviewedTag.transition.kind === 'check_escaped' ||
                        (reviewedTag.transition.alsoEscapedCheck &&
                          reviewedTag.transition.tier <= 2)
                          ? 'bg-[#0F766E] text-[#F0FDFA] border-[#5EEAD4]'
                          : 'bg-[#047857] text-[#ECFDF5] border-[#6EE7B7]'
                      }`}>
                      {reviewedTag.transition.label}
                    </span>
                  )}
                  {reviewedTag?.transition?.alsoEscapedCheck &&
                    reviewedTag.transition.kind !== 'escaped' &&
                    reviewedTag.transition.kind !== 'check_escaped' && (
                      <span
                        data-testid="review-check-escaped-badge"
                        className="h-[24px] px-1.5 inline-flex items-center rounded border bg-[#0F766E] text-[#F0FDFA] border-[#5EEAD4] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                        王手回避
                      </span>
                    )}
                  {reviewedTag?.autonomousMateDiscovery ? (
                    <span
                      data-testid="review-autonomous-mate-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] text-[#FEF9C3] border border-[#FDE047] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums">
                      {reviewedTag.autonomousMateDiscovery.kind ===
                      'shorter_mate'
                        ? '最短詰み'
                        : '読み切り'}
                    </span>
                  ) : mateStartPly !== null &&
                    reviewPlyIndex === mateStartPly ? (() => {
                    const isOpp = Boolean(
                      reviewedTag?.transition?.isOpponentThreat ||
                        (reviewedKifuEntry &&
                          reviewedTag?.mateAttacker &&
                          reviewedTag.mateAttacker !== reviewedKifuEntry.side),
                    );
                    const labelText =
                      reviewedTag?.transition?.label ??
                      (isOpp ? '被・詰み筋' : '詰み筋');
                    return (
                      <span
                        data-testid="review-mate-start-badge"
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums ${
                          reviewedTag?.transition
                            ? getKifuTransitionBadgeClass(
                                reviewedTag.transition.kind,
                                reviewedTag.transition.tier,
                                reviewedTag.transition.isOpponentThreat,
                                reviewedTag.transition.alsoEscapedCheck,
                              )
                            : isOpp
                              ? 'bg-[#991B1B] text-[#FEF2F2] border-[#FCA5A5]'
                              : 'bg-[#065F46] text-[#ECFDF5] border-[#6EE7B7]'
                        }`}>
                        {labelText}
                        {mateStartPlies ? (
                          <span className="hidden xl:inline">
                            ({mateStartPlies}手詰)
                          </span>
                        ) : null}
                      </span>
                    );
                  })() : reviewedTag?.hasMate ? (() => {
                    const isOpp = Boolean(
                      reviewedTag.transition?.isOpponentThreat ||
                        (reviewedKifuEntry &&
                          reviewedTag.mateAttacker &&
                          reviewedTag.mateAttacker !== reviewedKifuEntry.side),
                    );
                    const labelText =
                      reviewedTag.transition?.label ??
                      (isOpp ? '被・詰み筋' : '詰み筋');
                    return (
                      <span
                        data-testid="review-mate-badge"
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 tabular-nums ${
                          reviewedTag.transition
                            ? getKifuTransitionBadgeClass(
                                reviewedTag.transition.kind,
                                reviewedTag.transition.tier,
                                reviewedTag.transition.isOpponentThreat,
                                reviewedTag.transition.alsoEscapedCheck,
                              )
                            : isOpp
                              ? 'bg-[#991B1B] text-[#FEF2F2] border-[#FCA5A5]'
                              : 'bg-[#065F46] text-[#ECFDF5] border-[#6EE7B7]'
                        }`}>
                        {labelText}
                        {reviewedTag.matePlies ? (
                          <span className="hidden xl:inline">
                            ({reviewedTag.matePlies}手詰)
                          </span>
                        ) : null}
                      </span>
                    );
                  })() : reviewedTag?.isMateContinuation ? (() => {
                    const isOpp = Boolean(
                      reviewedKifuEntry &&
                        reviewedTag.mateAttacker &&
                        reviewedTag.mateAttacker !== reviewedKifuEntry.side,
                    );
                    return (
                      <span
                        data-testid="review-mate-cont-badge"
                        title={
                          isOpp
                            ? reviewedTag.matePlies
                              ? `被・詰み筋継続（相手の詰み筋・残り${reviewedTag.matePlies}手詰）`
                              : '被・詰み筋継続（相手の詰み筋が継続中）'
                            : reviewedTag.matePlies
                              ? `詰み筋継続（残り${reviewedTag.matePlies}手詰）`
                              : reviewedTag.mateStartPly
                                ? `${reviewedTag.mateStartPly}手目で開始した詰み筋が継続中`
                                : '詰み筋継続中'
                        }
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0 tabular-nums ${
                          isOpp
                            ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FCA5A5]'
                            : 'bg-[#ECFDF5] text-[#065F46] border-[#6EE7B7]'
                        }`}>
                        {isOpp ? '被・詰み筋継続' : '詰み筋継続'}
                        {reviewedTag.matePlies ? (
                          <span className="hidden xl:inline">
                            （残り{reviewedTag.matePlies}手詰）
                          </span>
                        ) : null}
                      </span>
                    );
                  })() : null}
                  {reviewedTag?.isHisshi && (() => {
                    const isOpp = Boolean(
                      reviewedTag.transition?.isOpponentThreat ||
                        (reviewedKifuEntry &&
                          reviewedTag.tsumeroAttacker &&
                          reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side),
                    );
                    return (
                      <span
                        data-testid="review-hisshi-badge"
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                          isOpp
                            ? 'bg-[#BE123C] text-[#FFF1F2] border-[#FDA4AF]'
                            : 'bg-[#9F1239] text-[#FFF1F2] border-[#FDA4AF]'
                        }`}>
                        {isOpp ? '被・必至' : '必至'}
                      </span>
                    );
                  })()}
                  {reviewedTag?.isHisshiContinuation && (() => {
                    const isOpp = Boolean(
                      reviewedKifuEntry &&
                        reviewedTag.tsumeroAttacker &&
                        reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side,
                    );
                    return (
                      <span
                        data-testid="review-hisshi-cont-badge"
                        title={
                          reviewedTag.hisshiStartPly
                            ? `${reviewedTag.hisshiStartPly}手目で成立した${isOpp ? '相手の' : ''}必至が継続中`
                            : isOpp
                              ? '相手の必至継続中'
                              : '必至継続中'
                        }
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0 ${
                          isOpp
                            ? 'bg-[#FFF1F2] text-[#9F1239] border-[#FDA4AF]'
                            : 'bg-[#EDE9FE] text-[#5B21B6] border-[#C4B5FD]'
                        }`}>
                        {isOpp ? '被・必至継続' : '必至継続'}
                      </span>
                    );
                  })()}
                  {reviewedTag?.isTsumeroNogare ? (
                    <span
                      data-testid="review-nogare-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#D97706] text-[#FFFBEB] border border-[#FEF08A] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      逃れ詰めろ
                    </span>
                  ) : reviewedTag?.isTsumero &&
                    !reviewedTag?.isHisshi &&
                    !reviewedTag?.isHisshiContinuation ? (() => {
                    const isOpp = Boolean(
                      reviewedTag.transition?.isOpponentThreat ||
                        (reviewedKifuEntry &&
                          reviewedTag.tsumeroAttacker &&
                          reviewedTag.tsumeroAttacker !== reviewedKifuEntry.side),
                    );
                    return (
                      <span
                        data-testid="review-tsumero-badge"
                        className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                          isOpp
                            ? 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74]'
                            : 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]'
                        }`}>
                        {isOpp ? (
                          '被・詰めろ'
                        ) : decisiveTsumeroPly !== null &&
                          reviewPlyIndex === decisiveTsumeroPly ? (
                          <>
                            <span className="hidden 2xl:inline">分岐・</span>
                            詰めろ
                          </>
                        ) : (
                          '詰めろ'
                        )}
                      </span>
                    );
                  })() : reviewedTag?.isTsumeroContinuation &&
                    !reviewedTag?.isHisshi &&
                    !reviewedTag?.isHisshiContinuation ? (
                    <span
                      data-testid="review-tsumero-cont-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0">
                      詰めろ継続
                    </span>
                  ) : null}
                  {reviewedTag?.isNitesuki &&
                  !reviewedTag?.isHisshi &&
                  !reviewedTag?.isHisshiContinuation &&
                  !reviewedTag?.isTsumero &&
                  !reviewedTag?.isTsumeroContinuation ? (
                    <span
                      data-testid="review-nitesuki-badge"
                      className={`h-[24px] px-1.5 inline-flex items-center rounded border text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0 ${
                        reviewedTag.transition?.isOpponentThreat
                          ? 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]'
                          : 'bg-[#4338CA] text-[#EEF2FF] border-[#A5B4FC]'
                      }`}>
                      {reviewedTag.transition?.isOpponentThreat
                        ? '被・二手すき'
                        : '二手すき'}
                    </span>
                  ) : reviewedTag?.isNitesukiContinuation &&
                    !reviewedTag?.isHisshi &&
                    !reviewedTag?.isHisshiContinuation &&
                    !reviewedTag?.isTsumero &&
                    !reviewedTag?.isTsumeroContinuation ? (
                    <span
                      data-testid="review-nitesuki-cont-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] text-[11px] sm:text-[11.5px] font-bold whitespace-nowrap shrink-0">
                      二手すき継続
                    </span>
                  ) : null}
                  {reviewedTag?.isCheckmate ? (
                    <span
                      data-testid="review-checkmate-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#BA2B20] text-[#FFFBEB] border border-[#FCA5A5] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      詰み
                    </span>
                  ) : activeReviewSnap?.inCheck &&
                    !reviewedTag?.autonomousMateDiscovery &&
                    !reviewedTag?.hasMate &&
                    !reviewedTag?.isMateContinuation &&
                    !reviewedTag?.isHisshi &&
                    !reviewedTag?.isHisshiContinuation &&
                    !reviewedTag?.isTsumero &&
                    !reviewedTag?.isTsumeroContinuation &&
                    !reviewedTag?.isTsumeroNogare &&
                    !(mateStartPly !== null && reviewPlyIndex === mateStartPly) ? (
                    <span
                      data-testid="review-check-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#BA2B20] text-[#FFFBEB] border border-[#FCA5A5] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      王手
                    </span>
                  ) : !reviewedTag?.isHisshi &&
                    !reviewedTag?.isHisshiContinuation &&
                    !reviewedTag?.isTsumeroNogare &&
                    !reviewedTag?.isTsumero &&
                    !reviewedTag?.isTsumeroContinuation &&
                    !reviewedTag?.isNitesuki &&
                    !reviewedTag?.isNitesukiContinuation &&
                    !reviewedTag?.hasMate &&
                    !reviewedTag?.isMateContinuation &&
                    !(mateStartPly !== null && reviewPlyIndex === mateStartPly) &&
                    reviewPlyIndex === totalMatchPlies ? (
                    <span
                      data-testid="review-final-badge"
                      className="h-[24px] px-1.5 inline-flex items-center rounded bg-[#B45309] text-[#FFFBEB] text-[11px] sm:text-[11.5px] font-extrabold whitespace-nowrap shrink-0">
                      {isResignEnded && resignReason ? (
                        <>
                          投了
                          <span className="hidden xl:inline">
                            （{resignReason.shortLabel}）
                          </span>
                        </>
                      ) : (
                        '終局局面'
                      )}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Zone 2 (Dead-Center on lg:+, Row 2 on <lg:): Immovable Stepper + Tactical Jumps */}
              <div className="col-span-2 row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1 flex items-center justify-between lg:justify-center gap-1.5 min-w-0">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => handleReviewStep(-1)}
                    disabled={reviewPlyIndex <= 0}
                    title="1手戻る (←)"
                    data-testid="review-prev-button"
                    className="h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2.5 sm:min-w-[74px] xl:min-w-[88px] inline-flex items-center justify-center rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                    <span className="sm:hidden">◀ 戻る</span>
                    <span className="hidden sm:inline">◀ 1手戻る</span>
                  </button>
                  <button
                    onClick={() => handleReviewStep(1)}
                    disabled={reviewPlyIndex >= totalMatchPlies}
                    title="1手進む (→)"
                    data-testid="review-next-button"
                    className="h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2.5 sm:min-w-[74px] xl:min-w-[88px] inline-flex items-center justify-center rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                    <span className="sm:hidden">進む ▶</span>
                    <span className="hidden sm:inline">▶ 1手進む</span>
                  </button>
                </div>

                <span
                  aria-hidden="true"
                  className="hidden lg:block w-px h-4 bg-[#B59A72] mx-0.5 shrink-0"
                />

                <div className="flex flex-wrap items-center justify-end lg:justify-center gap-1 min-w-0">
                  {hisshiCount > 0 && (
                    <button
                      onClick={handleJumpToHisshi}
                      title={
                        hisshiCount > 1 && nextCycleHisshiPly !== null
                          ? `必至確定局面を切替（全${hisshiCount}件・次は${nextCycleHisshiPly}手目）`
                          : `${decisiveHisshiPly}手目の必至確定局面へ戻る`
                      }
                      data-testid="review-hisshi-button"
                      className={`h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2 lg:min-w-[58px] xl:min-w-[70px] inline-flex items-center justify-center rounded-lg border text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                        activeHisshiIdx >= 0
                          ? 'bg-[#881337] border-[#FECDD3] text-[#FFF1F2] shadow-inner'
                          : 'bg-[#9F1239] hover:bg-[#881337] border-[#FDA4AF] text-[#FFF1F2]'
                      }`}>
                      {activeHisshiIdx >= 0 && hisshiCount > 1 ? (
                        `必至 ${activeHisshiIdx + 1}/${hisshiCount}`
                      ) : (
                        <>
                          必至<span className="max-[420px]:hidden">へ</span>
                        </>
                      )}
                    </button>
                  )}
                  {tsumeroCount > 0 && (
                    <button
                      onClick={handleJumpToTsumero}
                      title={
                        tsumeroCount > 1 && nextCycleTsumeroPly !== null
                          ? `有効な詰めろ局面を切替（勝敗の分岐点から遡る・全${tsumeroCount}件・次は${nextCycleTsumeroPly}手目）`
                          : `${decisiveTsumeroPly}手目の勝敗の分岐点（詰めろ）へ戻る`
                      }
                      data-testid="review-tsumero-button"
                      className={`h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2 lg:min-w-[70px] xl:min-w-[82px] inline-flex items-center justify-center rounded-lg border text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                        activeTsumeroIdx >= 0
                          ? 'bg-[#92400E] border-[#FDE68A] text-[#FFFBEB] shadow-inner'
                          : 'bg-[#B45309] hover:bg-[#92400E] border-[#FCD34D] text-[#FFFBEB]'
                      }`}>
                      {activeTsumeroIdx >= 0 && tsumeroCount > 1 ? (
                        `詰めろ ${activeTsumeroIdx + 1}/${tsumeroCount}`
                      ) : (
                        <>
                          詰めろ<span className="max-[420px]:hidden">へ</span>
                        </>
                      )}
                    </button>
                  )}
                  {mateStartPly !== null && (
                    <button
                      onClick={handleJumpToMateStart}
                      title={`詰み筋発生局面（${mateStartPly}手目${mateStartPlies ? `・${mateStartPlies}手詰` : ''}）へ戻る`}
                      data-testid="review-mate-start-button"
                      className={`h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2.5 inline-flex items-center justify-center rounded-lg border text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                        reviewPlyIndex === mateStartPly
                          ? 'bg-[#047857] border-[#34D399] text-[#ECFDF5] shadow-inner'
                          : 'bg-[#065F46] hover:bg-[#047857] border-[#6EE7B7] text-[#ECFDF5]'
                      }`}>
                      詰み筋<span className="max-[420px]:hidden">へ</span>
                    </button>
                  )}
                  <button
                    onClick={handleReturnToFinalPly}
                    title="最終局面へ戻る"
                    data-testid="review-final-button"
                    className="h-[28px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 xl:px-2.5 inline-flex items-center justify-center rounded-lg bg-[#5C4430] hover:bg-[#473424] border border-[#8D5B2B] text-[#FFFBEB] text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors">
                    <span className="xl:hidden">最終へ</span>
                    <span className="hidden xl:inline">最終局面へ</span>
                  </button>
                </div>
              </div>

              {/* Zone 3 (Right): Utility & Match Actions — Natural Japanese label widths & uniform heights */}
              <div className="col-start-2 row-start-1 lg:col-start-3 lg:row-start-1 flex items-center justify-end gap-[3px] sm:gap-1 xl:gap-1.5 shrink-0">
                {savedResignSnapshot !== null && (
                  <button
                    type="button"
                    onClick={handleRestoreResignSnapshot}
                    data-testid="review-restore-resign-btn"
                    title={`保存された${savedResignSnapshot.resignPly}手目の投了局面・結果画面へ戻る`}
                    className="h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2 inline-flex items-center justify-center rounded-lg bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] text-[11px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors">
                    <span className="xl:hidden">投了結果</span>
                    <span className="hidden xl:inline">投了局面・結果へ戻る</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsKifuOpen(true);
                  }}
                  title="公式棋譜を開く"
                  className="h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2 xl:px-2.5 inline-flex items-center justify-center gap-1 rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#2E2117] text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors">
                  <Info size={12} className="hidden xl:inline shrink-0" />
                  <span>棋譜</span>
                </button>
                <button
                  ref={settingsBtnRef}
                  onClick={() => {
                    setIsSettingsOpen((prev) => !prev);
                    gameAudio.playCrispClick();
                  }}
                  data-testid="hud-settings-button"
                  aria-expanded={isSettingsOpen}
                  aria-label="振り返り設定を開く"
                  title="設定（攻防アシスト / 詰み判定 / BGM / SE）"
                  className={`h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2 xl:px-2.5 inline-flex items-center justify-center gap-1 rounded-lg border text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    isSettingsOpen
                      ? 'bg-[#B45309] border-[#FDE68A] text-[#FFFBEB]'
                      : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#8D5B2B] text-[#2E2117]'
                  }`}>
                  <Settings size={12} className="hidden xl:inline shrink-0" />
                  <span>設定</span>
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsResultModalOpen(true);
                  }}
                  data-testid="open-result-button"
                  className="h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2 xl:px-2.5 inline-flex items-center justify-center gap-1 rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold shadow whitespace-nowrap shrink-0 transition-colors">
                  <Trophy size={12} className="hidden xl:inline shrink-0" />
                  <span className="sm:hidden">結果</span>
                  <span className="hidden sm:inline xl:hidden">対局結果</span>
                  <span className="hidden xl:inline">結果を見る</span>
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    if (gameState.status === 'VICTORY') {
                      resetGame();
                    } else {
                      initGame();
                    }
                  }}
                  data-testid="quick-rematch-button"
                  className="h-[26px] sm:h-[30px] lg:h-[32px] [@media(max-height:450px)]:h-[24px] px-1.5 sm:px-2 xl:px-2.5 inline-flex items-center justify-center gap-1 rounded-lg bg-[#8D5B2B] hover:bg-[#754A22] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold shadow whitespace-nowrap shrink-0 transition-colors">
                  <RotateCw size={12} className="hidden xl:inline shrink-0" />
                  <span>もう一局</span>
                </button>
              </div>
            </div>
          ) : isPortraitViewport ? (
            /* スマホ縦画面：終局バーを絶対折り返さない超スリム1行に整理（詳細は下部ドックへ収納） */
            <div
              data-testid="portrait-aftermath-slim-bar"
              className="w-full min-w-0 flex items-center justify-between gap-1.5 overflow-hidden">
              <div className="flex items-center gap-1 min-w-0">
                <span
                  className={`h-[24px] px-2 inline-flex items-center justify-center rounded text-[11px] font-extrabold whitespace-nowrap shrink-0 ${
                    endSummary.isSpectator
                      ? endSummary.outcome === 'DRAW'
                        ? 'bg-[#5C4430] text-[#F7F1E3]'
                        : 'bg-[#B45309] text-[#FFFBEB]'
                      : endSummary.outcome === 'WIN'
                        ? 'bg-[#B45309] text-[#FFFBEB]'
                        : endSummary.outcome === 'DRAW'
                          ? 'bg-[#5C4430] text-[#F7F1E3]'
                          : 'bg-[#BA2B20] text-[#FFFBEB]'
                  }`}>
                  {endSummary.isSpectator
                    ? endSummary.outcome === 'DRAW'
                      ? '引分'
                      : '観戦終局'
                    : endSummary.outcome === 'WIN'
                      ? '勝利'
                      : endSummary.outcome === 'DRAW'
                        ? '引分'
                        : '終局'}
                </span>
                <span className="h-[24px] px-1.5 inline-flex items-center justify-center rounded bg-[#E6D6B5] border border-[#C7B089] text-[11px] font-bold text-[#4A3828] whitespace-nowrap shrink-0 tabular-nums">
                  {endSummary.moves}手
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsResultModalOpen(true);
                  }}
                  data-testid="portrait-open-result-button"
                  className="h-[26px] px-2 rounded-md bg-[#BA2B20] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap">
                  結果
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    if (gameState.status === 'VICTORY') resetGame();
                    else initGame();
                  }}
                  data-testid="portrait-quick-rematch-button"
                  className="h-[26px] px-2 rounded-md bg-[#8D5B2B] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap">
                  もう一局
                </button>
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsSettingsOpen((prev) => !prev);
                  }}
                  aria-label="設定"
                  className="h-[26px] px-2 rounded-md bg-[#EFE5CE] border border-[#8D5B2B] text-[#2E2117] text-[11px] font-bold whitespace-nowrap">
                  設定
                </button>
              </div>
            </div>
          ) : (
            /* Refined Japanese washi-styled Aftermath Bar (終局直後・最終局面) — Harmonious single row on lg:+, compact 2 rows on <lg: */
            <div className="w-full min-w-0 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span
                  className={`min-w-[58px] sm:min-w-[68px] h-[24px] sm:h-[26px] px-2.5 inline-flex items-center justify-center rounded text-[11px] sm:text-xs font-extrabold tracking-wider whitespace-nowrap shrink-0 shadow-sm ${
                    endSummary.isSpectator
                      ? endSummary.outcome === 'DRAW'
                        ? 'bg-[#5C4430] text-[#F7F1E3]'
                        : 'bg-[#B45309] text-[#FFFBEB]'
                      : endSummary.outcome === 'WIN'
                        ? 'bg-[#B45309] text-[#FFFBEB]'
                        : endSummary.outcome === 'DRAW'
                          ? 'bg-[#5C4430] text-[#F7F1E3]'
                          : 'bg-[#BA2B20] text-[#FFFBEB]'
                  }`}>
                  {endSummary.isSpectator
                    ? endSummary.outcome === 'DRAW'
                      ? '引分'
                      : '観戦終局'
                    : endSummary.outcome === 'WIN'
                      ? '勝利'
                      : endSummary.outcome === 'DRAW'
                        ? '引分'
                        : '終局'}
                </span>
                <span
                  className="text-xs sm:text-sm font-extrabold text-[#1D140D] whitespace-nowrap truncate min-w-0"
                  style={{fontFamily: THEME.fontSerif}}>
                  {endSummary.shortTitle}
                </span>
                <span className="min-w-[62px] sm:min-w-[74px] h-[24px] sm:h-[26px] px-2.5 inline-flex items-center justify-center rounded bg-[#E6D6B5] border border-[#C7B089] text-[11px] sm:text-xs font-bold text-[#4A3828] whitespace-nowrap shrink-0 tabular-nums">
                  全{endSummary.moves}手
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5 min-w-0">
                {hisshiCount > 0 && decisiveHisshiPly !== null && (
                  <button
                    onClick={handleJumpToHisshi}
                    title={
                      hisshiCount > 1
                        ? `必至確定局面へ戻る（確定：${decisiveHisshiPly}手目・全${hisshiCount}件）`
                        : `必至確定局面（${decisiveHisshiPly}手目）へ戻る`
                    }
                    data-testid="jump-hisshi-button"
                    className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow whitespace-nowrap shrink-0 tabular-nums transition-colors">
                    <span>
                      必至<span className="max-[420px]:hidden">へ</span>
                      <span className="hidden 2xl:inline">
                        （{decisiveHisshiPly}手）
                      </span>
                    </span>
                  </button>
                )}
                {tsumeroCount > 0 && decisiveTsumeroPly !== null && (
                  <button
                    onClick={handleJumpToTsumero}
                    title={
                      tsumeroCount > 1
                        ? `勝敗の分岐点・有効な詰めろ局面へ戻る（分岐点：${decisiveTsumeroPly}手目・全${tsumeroCount}件）`
                        : `勝敗の分岐点・有効な詰めろ局面（${decisiveTsumeroPly}手目）へ戻る`
                    }
                    data-testid="jump-tsumero-button"
                    className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow whitespace-nowrap shrink-0 tabular-nums transition-colors">
                    <span>
                      詰めろ<span className="max-[420px]:hidden">へ</span>
                      <span className="hidden 2xl:inline">
                        （{decisiveTsumeroPly}手）
                      </span>
                    </span>
                  </button>
                )}
                {mateStartPly !== null && (
                  <button
                    onClick={handleJumpToMateStart}
                    title={`詰み筋発生局面（${mateStartPly}手目${mateStartPlies ? `・${mateStartPlies}手詰` : ''}）へ戻る`}
                    data-testid="jump-mate-start-button"
                    className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow whitespace-nowrap shrink-0 tabular-nums transition-colors">
                    <Sparkles size={12} className="hidden xl:inline shrink-0" />
                    <span>
                      詰み筋<span className="max-[420px]:hidden">へ</span>
                      <span className="hidden 2xl:inline">
                        （{mateStartPly}手
                        {mateStartPlies ? `・${mateStartPlies}手詰` : ''}）
                      </span>
                    </span>
                  </button>
                )}
                {savedResignSnapshot !== null && (
                  <button
                    type="button"
                    onClick={handleRestoreResignSnapshot}
                    data-testid="aftermath-restore-resign-btn"
                    title={`保存された${savedResignSnapshot.resignPly}手目の投了局面・結果画面へ戻る`}
                    className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors">
                    <span className="sm:hidden">投了結果へ</span>
                    <span className="hidden sm:inline">投了局面・結果へ戻る</span>
                  </button>
                )}
                {totalMatchPlies > 0 && (
                  <button
                    onClick={() => handleReviewStep(-1)}
                    title="1手戻る (←)"
                    data-testid="aftermath-prev-button"
                    className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#8D5B2B] text-[#1D140D] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors">
                    <span className="sm:hidden">◀ 戻る</span>
                    <span className="hidden sm:inline">◀ 1手戻る</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsKifuOpen(true);
                  }}
                  className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#2E2117] text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors">
                  <Info size={12} className="hidden xl:inline shrink-0" />
                  <span>棋譜</span>
                </button>
                <button
                  ref={settingsBtnRef}
                  onClick={() => {
                    setIsSettingsOpen((prev) => !prev);
                    gameAudio.playCrispClick();
                  }}
                  data-testid="hud-settings-button"
                  aria-expanded={isSettingsOpen}
                  aria-label="設定を開く"
                  title="設定（攻防アシスト / 詰み判定 / BGM / SE）"
                  className={`h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg border text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                    isSettingsOpen
                      ? 'bg-[#B45309] border-[#FDE68A] text-[#FFFBEB]'
                      : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#8D5B2B] text-[#2E2117]'
                  }`}>
                  <Settings size={12} className="hidden xl:inline shrink-0" />
                  <span>設定</span>
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsResultModalOpen(true);
                  }}
                  data-testid="open-result-button"
                  className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-3 rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow whitespace-nowrap shrink-0 transition-colors">
                  <Trophy size={12} className="hidden xl:inline shrink-0" />
                  <span className="sm:hidden">結果</span>
                  <span className="hidden sm:inline xl:hidden">対局結果</span>
                  <span className="hidden xl:inline">結果を見る</span>
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    if (gameState.status === 'VICTORY') {
                      resetGame();
                    } else {
                      initGame();
                    }
                  }}
                  data-testid="quick-rematch-button"
                  className="h-[28px] sm:h-[32px] [@media(max-height:450px)]:h-[24px] px-2 sm:px-2.5 rounded-lg bg-[#8D5B2B] hover:bg-[#754A22] text-[#FFFBEB] text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow whitespace-nowrap shrink-0 transition-colors">
                  <RotateCw size={12} className="hidden xl:inline shrink-0" />
                  <span>もう一局</span>
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      {/* NON-BLOCKING RESIGNATION DIAGNOSIS & INTERACTIVE REVIEW STRIP (Landscape only; portrait places it as a 1-row strip inside bottom dock) */}
      {!isPortraitViewport &&
        isResignEnded &&
        aftermathBarVisible &&
        activeResignDiagnosis &&
        resignReason &&
        !isResultModalOpen && (
          <div
            data-testid="resign-diagnosis-bar"
            className="w-full max-w-full overflow-x-hidden px-2 sm:px-3 py-1.5 [@media(max-height:450px)]:py-1 bg-[#FFFBF0] text-[#1D140D] border-b border-[#D97706]/65 z-20 shrink-0 shadow-sm flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {activeResignDiagnosis.chips.map((chip) => {
                const st = getResignChipStyle(chip.highlightType);
                const isActive = activeResignChipId === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => handleToggleResignChip(chip, false)}
                    aria-pressed={isActive}
                    data-testid={`bar-resign-chip-${chip.id}`}
                    className={`min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2 py-0.5 rounded-md border text-[11.5px] sm:text-xs font-extrabold leading-tight whitespace-nowrap transition-colors ${
                      isActive ? st.active : st.idle
                    }`}>
                    {chip.label}
                  </button>
                );
              })}
              {activeResignChipId && (
                <button
                  type="button"
                  onClick={handleClearResignChip}
                  data-testid="bar-resign-clear-highlight"
                  className="min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2 py-0.5 rounded-md border border-[#8D5B2B] bg-[#EFE5CE] hover:bg-[#E2D3B2] text-[#1D140D] text-[11.5px] font-bold whitespace-nowrap">
                  強調解除
                </button>
              )}
              {activeResignDiagnosis.turningPoints.map((tp) => (
                <button
                  key={`${tp.moveNumber}-${tp.reasonLabel}`}
                  type="button"
                  onClick={() =>
                    jumpToPlyWithPreview(tp.moveNumber, {
                      closeModals: true,
                      soundOverride: 'wood',
                    })
                  }
                  data-testid={`bar-resign-tp-${tp.moveNumber}`}
                  className="min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2 py-0.5 rounded-md border border-[#D97706]/65 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#78350F] text-[11.5px] font-bold leading-snug break-words text-left">
                  {tp.displayText}へ
                </button>
              ))}
              {reviewPlyIndex !== null && reviewPlyIndex < totalMatchPlies && (
                <button
                  type="button"
                  onClick={handleReturnToFinalPly}
                  data-testid="bar-return-resign-ply"
                  className="min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2 py-0.5 rounded-md border border-[#92400E] bg-[#92400E] text-[#FEF9C3] text-[11.5px] font-extrabold whitespace-nowrap">
                  投了局面へ戻る
                </button>
              )}
            </div>

            {canOfferAiResignContinue && (
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 shrink-0">
                <button
                  type="button"
                  onClick={handleContinueWithoutResign}
                  data-testid="bar-continue-no-resign-btn"
                  className="min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2.5 py-0.5 rounded-md border border-[#047857] bg-[#065F46] hover:bg-[#047857] text-[#ECFDF5] text-[11.5px] sm:text-xs font-extrabold whitespace-nowrap transition-colors">
                  投了せず続行
                </button>
                <button
                  type="button"
                  onClick={handleTakeOverLosingSide}
                  data-testid="bar-takeover-losing-btn"
                  className="min-h-[28px] [@media(max-height:450px)]:min-h-[24px] px-2.5 py-0.5 rounded-md border border-[#B45309] bg-[#D97706] hover:bg-[#B45309] text-[#FFFBEB] text-[11.5px] sm:text-xs font-extrabold whitespace-nowrap transition-colors">
                  敗勢側を持って粘る
                </button>
              </div>
            )}
          </div>
        )}

      {/* RESPONSIVE SYMMETRIC 3-TIER SHOGI WORKSPACE + 3 SELECTABLE LANDSCAPE LAYOUTS (B: Footer / A: Top-Bottom / D: Max-Board) */}
      {assetsReady && (
        <div
          data-testid="shogi-workspace"
          data-layout-mode={boardLayoutMode}
          style={{overflow: 'clip'}}
          className="flex-1 w-full max-w-full min-h-0 flex flex-col overflow-hidden bg-[#241C15]">
          {/* MODE C ('header'): Full-Width Single-Row Unified Top Control & Kifu Bar (symmetric with 'footer'!) */}
          {!isPortraitViewport &&
            boardLayoutMode === 'header' &&
            (isPlaying || isMatchEnded) && (
              <div
                role="region"
                aria-label="棋譜・対局操作バー（最上部）"
                data-testid="layout-header-bar"
                className="w-full max-w-full h-[40px] [@media(max-height:450px)]:h-[34px] shrink-0 px-2.5 bg-[#2A1F16]/95 border-b border-[#6E4D2D] flex items-center justify-between gap-2 overflow-x-auto z-20">
                <div className="flex items-center gap-1.5 shrink-0">
                  {renderKifuDrawerToggleBtn('bar')}
                  {renderLatestMoveReadout('header')}
                  {renderBarStepperButtons()}
                </div>
                <div className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                  {renderBarJumpButtons()}
                  {renderBoardNoticeChip(false)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isMidGamePreview && (
                    <button
                      type="button"
                      onClick={handleReturnToFinalPly}
                      className="w-[82px] h-[28px] shrink-0 inline-flex items-center justify-center rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-xs font-extrabold whitespace-nowrap transition-colors">
                      対局に戻る
                    </button>
                  )}
                  {renderActionControls('bar')}
                </div>
              </div>
            )}
          <div
            ref={workspaceRowRef}
            style={{overflow: 'clip'}}
            className="flex-1 w-full max-w-full min-h-0 relative flex flex-row overflow-hidden bg-[#241C15]">
            {/* SYMMETRIC OUTER LEFT COLUMN (Landscape): ① 棋士・打ち方 -> ② 縦長・攻防アシスト (攻／守戦況は上側駒台のそばへ移動) */}
            {!isPortraitViewport && (
            <aside
              data-testid="landscape-left-column"
              className="w-[168px] sm:w-[178px] md:w-[196px] lg:w-[216px] xl:w-[244px] 2xl:w-[262px] shrink-0 min-w-0 h-full min-h-0 flex flex-col gap-1.5 xl:gap-2 [@media(max-height:450px)]:gap-1 p-1.5 xl:p-2 [@media(max-height:450px)]:p-1 bg-[#241C15] border-r border-[#5A3F26]/70 overflow-y-auto overflow-x-hidden">
                <SideNameplateCard
                  side={topSide}
                  label={topNameplateLabel}
                  isActiveTurn={topIsActiveTurn}
                  aiThinking={topThinking}
                  isPaused={
                    !activeReviewSnap &&
                    isSpectatorMode &&
                    spectatorPaused &&
                    topIsActiveTurn
                  }
                  endBadge={topEndBadge}
                  timeMode={timeMode}
                  clock={clockMirror[topSide]}
                  nyugyoku={displayTopNyugyoku}
                  castle={displayTopCastle}
                  strategyPill={topStrategyPill}
                  commanderDirective={topCommanderDirective}
                  adoptedProposal={displayAdoptedProposals[topSide]}
                  maximConfig={maximConfig}
                  onOpenMaximGuide={(group) => openGuideModal('maxims', group)}
                  isHuman={topIsHuman}
                  testId="side-nameplate-top"
                />
                <div
                  data-testid="left-defense-slot"
                  className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  {topAssistResolved.activeTab !== null ? (
                    renderDefenseAssistPanel('landscape', 'top')
                  ) : (
                    <DefenseAssistIdleCard
                      side={topSide}
                      position="top"
                      isSpectatorMode={isSpectatorMode}
                      isHuman={topIsHuman}
                      assistMode={assistMode}
                      onEnableAssist={() => handleSetAssistMode('both')}
                      testId="left-defense-idle"
                    />
                  )}
                </div>
              </aside>
            )}

            {/* CENTER STAGE: Adapts cleanly across Mode B ('footer'), Mode A ('top-bottom'), Mode D ('max-board'), & Portrait */}
            <div
              style={{overflow: 'clip'}}
              className="flex-1 min-w-0 max-w-full h-full min-h-0 flex flex-col overflow-hidden bg-[#241C15]">
              {/* MODE A ('top-bottom'): Top Single-Row Kifu Bar above Board + Komadai (Fixed-slot left cluster = 0px stepper shift, zero clipping!) */}
              {!isPortraitViewport &&
                boardLayoutMode === 'top-bottom' &&
                (isPlaying || isMatchEnded) && (
                  <div
                    data-testid="layout-top-kifu-bar"
                    className="w-full max-w-full h-[40px] [@media(max-height:450px)]:h-[34px] shrink-0 px-2.5 bg-[#2A1F16]/95 border-b border-[#6E4D2D] flex items-center justify-between gap-2 overflow-x-auto">
                    <div className="flex items-center gap-1.5 shrink-0">
                      {renderKifuDrawerToggleBtn('bar')}
                      {renderLatestMoveReadout('top')}
                      {renderBarStepperButtons()}
                    </div>
                    <div className="flex-1 min-w-0 flex items-center justify-end gap-1 overflow-x-auto">
                      {renderBoardNoticeChip(true)}
                      {renderBarJumpButtons()}
                      {isMidGamePreview && (
                        <button
                          type="button"
                          onClick={handleReturnToFinalPly}
                          className="h-[28px] px-2.5 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap transition-colors">
                          対局に戻る
                        </button>
                      )}
                    </div>
                  </div>
                )}

              {/* PORTRAIT ONLY: Slim Board-Top Notice Strip removed so board & bottom dock stay spacious (latest move/reason live in bottom dock) */}

              {/* UNIFIED BOARD + KOMADAI STAGE BACKDROP (Engawa Tatami Mat spanning Left Komadai + Board + Right Komadai) */}
              <div
                className={`flex-1 min-w-0 min-h-0 flex overflow-hidden bg-[#241C15] ${
                  isPortraitViewport
                    ? 'p-0'
                    : 'p-1 [@media(max-height:450px)]:p-0.5'
                }`}>
                <div
                  data-testid="board-stage-backdrop"
                  onPointerDown={handleBoardStageBackdropPointerDown}
                  style={{
                    backgroundColor: THEME.tatamiFallback,
                    backgroundImage:
                      "url('assets/images/bg_engawa_tatami.png'), radial-gradient(circle at 50% 45%, #B5B899 0%, #9BA083 58%, #797E65 100%)",
                  }}
                  className={`relative flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-cover bg-center ${
                    isPortraitViewport
                      ? 'rounded-none border-0'
                      : 'rounded-xl border border-[#8D5B2B]/85 shadow-[inset_0_1px_0_rgba(255,244,214,0.28),inset_0_0_28px_rgba(30,20,12,0.28),0_8px_22px_rgba(0,0,0,0.45)]'
                  } ${
                    matchMode === 'ai_vs_ai' &&
                    !isMidGamePreview &&
                    !isMatchEnded
                      ? 'cursor-pointer'
                      : ''
                  }`}>
                  {/* Warm watercolor radial vignette keeping high visual focus on Kaya board & Komadai */}
                  <div
                    aria-hidden="true"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 50%, rgba(255, 248, 232, 0.05) 26%, rgba(30, 20, 12, 0.34) 100%)',
                    }}
                    className="absolute inset-0 pointer-events-none"
                  />
                  {/* Calm settling dusk tint on defeat/draw aftermath across the full unified mat */}
                  {isMatchEnded &&
                    endSummary &&
                    reviewPlyIndex === null &&
                    (endSummary.outcome === 'LOSS' ||
                      endSummary.outcome === 'DRAW') && (
                      <div
                        aria-hidden="true"
                        style={{
                          background:
                            'radial-gradient(circle at 50% 50%, rgba(30, 22, 16, 0) 28%, rgba(22, 15, 10, 0.24) 100%)',
                        }}
                        className="absolute inset-0 pointer-events-none"
                      />
                    )}
                  {/* Subtle inner traditional wooden hairline framing */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-[3px] rounded-[9px] border border-[#F6D99C]/20 pointer-events-none"
                  />

                  {/* NON-BLOCKING WASHI TACTICAL TRANSITION NOTIFICATION (5 genuine threat transitions + persistent resignation banner across live play & Kifu review; 0px layout shift across Layouts B/A/D & Portrait) */}
                  {tacticalBanner &&
                    (isPlaying ||
                      isReviewingPly ||
                      (isMatchEnded && tacticalBanner.kind === 'resign')) &&
                    !isResultModalOpen &&
                    !isKifuOpen &&
                    !isHowToPlayOpen &&
                    !isGameMenuOpen &&
                    (() => {
                      const bannerSt = getTacticalBannerStyles(tacticalBanner);
                      return (
                        <div
                          key={tacticalBanner.id}
                          role="status"
                          aria-live="polite"
                          data-testid="tactical-transition-banner"
                          data-transition-kind={tacticalBanner.kind}
                          data-transition-tier={tacticalBanner.tier}
                          data-transition-attacker={tacticalBanner.attacker}
                          data-transition-ply={tacticalBanner.ply}
                          data-opponent-threat={
                            tacticalBanner.isOpponentThreat ? 'true' : 'false'
                          }
                          data-also-escaped-check={
                            tacticalBanner.alsoEscapedCheck ? 'true' : 'false'
                          }
                          data-resign-reason-code={
                            tacticalBanner.kind === 'resign'
                              ? (resignReason?.code ?? 'human')
                              : undefined
                          }
                          data-persistent={
                            tacticalBanner.persistent ? 'true' : 'false'
                          }
                          className="pointer-events-none select-none absolute inset-x-0 top-1.5 sm:top-2 [@media(max-height:450px)]:top-1 z-30 flex justify-center px-2">
                          <div
                            style={{
                              fontFamily:
                                "'Noto Sans JP', \"Zen Maru Gothic\", system-ui, sans-serif",
                              animation:
                                'engawaWashiNoticeIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
                            }}
                            className={`relative overflow-hidden max-w-[min(94%,376px)] rounded-xl border-2 pl-3 pr-3 py-1.5 sm:pl-3.5 sm:pr-3.5 sm:py-1.5 [@media(max-height:450px)]:py-1 shadow-[0_6px_18px_rgba(24,14,6,0.42)] backdrop-blur-[2px] flex items-center gap-2 ${bannerSt.container}`}>
                            <span
                              aria-hidden="true"
                              className={`absolute left-0 top-0 bottom-0 w-1.5 ${bannerSt.accentBar}`}
                            />
                            <span
                              data-testid="tactical-transition-badge"
                              className={`ml-0.5 px-1.5 py-0.5 rounded-md border text-[11px] sm:text-xs font-black leading-none whitespace-nowrap shrink-0 tracking-wide ${bannerSt.badge}`}>
                              {tacticalBanner.badgeText}
                            </span>
                            <div className="min-w-0 flex flex-col leading-tight">
                              <span
                                data-testid="tactical-transition-headline"
                                className="text-[13px] sm:text-sm [@media(max-height:450px)]:text-xs font-black tracking-wide truncate">
                                {tacticalBanner.headline}
                              </span>
                              <span
                                data-testid="tactical-transition-sublabel"
                                className={`text-[11.5px] sm:text-xs [@media(max-height:450px)]:text-[11px] font-bold break-words ${bannerSt.sublabel}`}>
                                {tacticalBanner.sublabel}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                  {/* BOARD + WOODEN FLANKING KOMADAI STAGE */}
                  <div
                    ref={canvasStageRef}
                    className={`relative z-10 flex-1 min-w-0 min-h-0 flex justify-center items-center overflow-hidden ${
                      isPortraitViewport ? 'p-0' : 'px-1 sm:px-1.5 py-1'
                    }`}>
                    {!isPortraitViewport ? (
                      isCompactFlankStacked ? (
                        /* PC中間幅モード：左右の外カラムは残したまま、持ち駒＆戦況を盤面の上下へ逃がして盤面を大きく保つ */
                        <div
                          data-testid="board-with-stacked-komadai"
                          className="relative z-10 w-full h-full flex flex-col items-center justify-center gap-1">
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.boardPx ?? 420}px`,
                            }}
                            className="max-w-full rounded-t-lg overflow-hidden border border-[#6E4D2D] shadow">
                            {renderPortraitHandRow('top', {showMatePill: true})}
                          </div>
                          <div
                            style={
                              landscapeBoardLayout
                                ? {
                                    width: `${landscapeBoardLayout.boardPx}px`,
                                    height: `${landscapeBoardLayout.boardPx}px`,
                                  }
                                : {
                                    aspectRatio: '1 / 1',
                                  }
                            }
                            className="relative shrink-0 max-w-full max-h-full flex items-center justify-center">
                            <canvas
                              ref={canvasRef}
                              width={canvasWidth}
                              height={canvasHeight}
                              onPointerDown={handleCanvasPointerDown}
                              onPointerMove={handleCanvasPointerMove}
                              onPointerLeave={handleCanvasPointerLeave}
                              onContextMenu={(e) => e.preventDefault()}
                              className={`w-full h-full block select-none ${
                                (isPlaying &&
                                  !isSpectatorMode &&
                                  !isMidGamePreview) ||
                                (isReviewingPly && showDefenseAssistPanel)
                                  ? 'cursor-pointer'
                                  : 'cursor-default'
                              }`}
                            />
                          </div>
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.boardPx ?? 420}px`,
                            }}
                            className="max-w-full rounded-b-lg overflow-hidden border border-[#6E4D2D] shadow">
                            {renderPortraitHandRow('bottom', {
                              showMatePill: true,
                            })}
                          </div>
                        </div>
                      ) : (
                      /* Landscape Table Assembly: Spacious Wooden Komadai Flanks (+ Diagonal Pockets in Mode D) + Strictly 1:1 Kaya Board */
                      <div
                        data-testid="board-with-flank-komadai"
                        style={{
                          gap: `${landscapeBoardLayout?.flankGap ?? 8}px`,
                          height: landscapeBoardLayout
                            ? `${landscapeBoardLayout.boardPx}px`
                            : undefined,
                        }}
                        className="flex items-stretch justify-center max-w-full max-h-full">
                        {boardLayoutMode === 'max-board' ? (
                          /* MODE D Left-Flank Column: Top = topSide 攻／守戦況; Middle = topSide Wooden Komadai; Bottom Pocket = Match/Spectator Action Controls */
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.flankW ?? 128}px`,
                            }}
                            className="h-full shrink-0 flex flex-col justify-between gap-1.5 [@media(max-height:450px)]:gap-1 min-h-0">
                            <SideMateStatusCard
                              position="top"
                              perspectiveSide={topSide}
                              analysis={displayMateAnalysisForSide}
                              checkmatedSide={displayCheckmatedSide}
                              inCheckSide={displayInCheckSide}
                              attackAssist={activeTurnAttackAssistForCards}
                              mateContinuationAttacker={displayMateContinuationAttacker}
                              resignedTagLabel={topResignedTagLabel}
                              mateCheckEnabled={mateCheckEnabled}
                              showForReview={showMateCardsForReviewSide}
                              placement="flank"
                              flankWidthPx={landscapeBoardLayout?.flankW ?? 128}
                              testId="side-mate-card-top"
                            />
                            <div className="flex-1 min-h-0 flex flex-col justify-start">
                              <BoardFlankKomadai
                                side={topSide}
                                hand={displayHands[topSide]}
                                isOpponentVisual={true}
                                isActiveTurn={topIsActiveTurn}
                                interactive={isTopKomadaiInteractive}
                                selectedHand={
                                  handUiMirror.selectedHandSide === topSide
                                    ? handUiMirror.selectedHand
                                    : null
                                }
                                hintHand={
                                  handUiMirror.hintDropSide === topSide
                                    ? handUiMirror.hintDropPiece
                                    : null
                                }
                                hintKind={handUiMirror.hintKind}
                                previewDropPiece={
                                  previewDropUi?.side === topSide
                                    ? previewDropUi.pieceType
                                    : null
                                }
                                defenseDropPieces={assistDropPiecesBySide.defenseTop}
                                attackDropPieces={assistDropPiecesBySide.attackTop}
                                resignHighlightPieces={resignHighlightHandTop}
                                widthPx={landscapeBoardLayout?.flankW ?? 128}
                                maxHeightPx={Math.max(
                                  96,
                                  Math.floor(
                                    (landscapeBoardLayout?.boardPx ?? 480) * 0.56,
                                  ),
                                )}
                                inPocketColumn={true}
                                onSelectPiece={(pt) => {
                                  if (isReviewingPly) {
                                    handleReviewSelectHandPiece(topSide, pt);
                                  } else if (topIsHuman) {
                                    handleSelectHandPiece(pt);
                                  }
                                }}
                                testId="side-komadai-top"
                              />
                            </div>
                            {(isPlaying || isMatchEnded) && (
                              <div
                                data-testid="max-board-left-pocket"
                                className="shrink-0 w-full rounded-xl bg-[#2A1F16]/90 backdrop-blur-[2px] border border-[#8D5B2B]/85 p-1.5 [@media(max-height:450px)]:p-1 shadow-[0_6px_14px_rgba(24,14,6,0.38)]">
                                {renderActionControls('pocket')}
                              </div>
                            )}
                          </div>
                        ) : (
                          /* MODE B / MODE A Left Flank: Top = topSide 攻／守戦況 -> Directly below: Upper-left Wooden Komadai */
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.flankW ?? 138}px`,
                            }}
                            className="h-full shrink-0 flex flex-col justify-start gap-1.5 [@media(max-height:450px)]:gap-1 min-h-0">
                            <SideMateStatusCard
                              position="top"
                              perspectiveSide={topSide}
                              analysis={displayMateAnalysisForSide}
                              checkmatedSide={displayCheckmatedSide}
                              inCheckSide={displayInCheckSide}
                              attackAssist={activeTurnAttackAssistForCards}
                              mateContinuationAttacker={displayMateContinuationAttacker}
                              resignedTagLabel={topResignedTagLabel}
                              mateCheckEnabled={mateCheckEnabled}
                              showForReview={showMateCardsForReviewSide}
                              placement="flank"
                              flankWidthPx={landscapeBoardLayout?.flankW ?? 138}
                              testId="side-mate-card-top"
                            />
                            <div className="min-h-0 shrink flex flex-col justify-start">
                              <BoardFlankKomadai
                                side={topSide}
                                hand={displayHands[topSide]}
                                isOpponentVisual={true}
                                isActiveTurn={topIsActiveTurn}
                                interactive={isTopKomadaiInteractive}
                                selectedHand={
                                  handUiMirror.selectedHandSide === topSide
                                    ? handUiMirror.selectedHand
                                    : null
                                }
                                hintHand={
                                  handUiMirror.hintDropSide === topSide
                                    ? handUiMirror.hintDropPiece
                                    : null
                                }
                                hintKind={handUiMirror.hintKind}
                                previewDropPiece={
                                  previewDropUi?.side === topSide
                                    ? previewDropUi.pieceType
                                    : null
                                }
                                defenseDropPieces={assistDropPiecesBySide.defenseTop}
                                attackDropPieces={assistDropPiecesBySide.attackTop}
                                resignHighlightPieces={resignHighlightHandTop}
                                widthPx={landscapeBoardLayout?.flankW ?? 138}
                                maxHeightPx={Math.max(
                                  110,
                                  Math.floor(
                                    (landscapeBoardLayout?.boardPx ?? 480) * 0.72,
                                  ),
                                )}
                                inPocketColumn={true}
                                onSelectPiece={(pt) => {
                                  if (isReviewingPly) {
                                    handleReviewSelectHandPiece(topSide, pt);
                                  } else if (topIsHuman) {
                                    handleSelectHandPiece(pt);
                                  }
                                }}
                                testId="side-komadai-top"
                              />
                            </div>
                          </div>
                        )}

                        {/* Strictly Locked 1:1 Kaya 9x9 Shogi Board */}
                        <div
                          style={
                            landscapeBoardLayout
                              ? {
                                  width: `${landscapeBoardLayout.boardPx}px`,
                                  height: `${landscapeBoardLayout.boardPx}px`,
                                }
                              : {
                                  aspectRatio: '1 / 1',
                                }
                          }
                          className="relative shrink-0 max-w-full max-h-full flex items-center justify-center">
                          <canvas
                            ref={canvasRef}
                            width={canvasWidth}
                            height={canvasHeight}
                            onPointerDown={handleCanvasPointerDown}
                            onPointerMove={handleCanvasPointerMove}
                            onPointerLeave={handleCanvasPointerLeave}
                            onContextMenu={(e) => e.preventDefault()}
                            className={`w-full h-full block select-none ${
                              (isPlaying && !isSpectatorMode && !isMidGamePreview) ||
                              (isReviewingPly && showDefenseAssistPanel)
                                ? 'cursor-pointer'
                                : 'cursor-default'
                            }`}
                          />
                        </div>

                        {boardLayoutMode === 'max-board' ? (
                          /* MODE D Right-Flank Column: Top Pocket = 棋譜 (N) Drawer + ◀▶ + Jumps; Middle = bottomSide Wooden Komadai; Bottom = bottomSide 攻／守戦況 */
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.flankW ?? 128}px`,
                            }}
                            className="h-full shrink-0 flex flex-col justify-between gap-1.5 [@media(max-height:450px)]:gap-1 min-h-0">
                            {(isPlaying || isMatchEnded) && (
                              <div
                                data-testid="max-board-right-pocket"
                                className="shrink-0 w-full rounded-xl bg-[#2A1F16]/90 backdrop-blur-[2px] border border-[#8D5B2B]/85 p-1.5 [@media(max-height:450px)]:p-1 flex flex-col gap-1 shadow-[0_6px_14px_rgba(24,14,6,0.38)]">
                                {renderKifuDrawerToggleBtn('pocket')}
                                {renderStepAndJumpControls('pocket')}
                              </div>
                            )}
                            <div className="flex-1 min-h-0 flex flex-col justify-end">
                              <BoardFlankKomadai
                                side={bottomSide}
                                hand={displayHands[bottomSide]}
                                isOpponentVisual={false}
                                isActiveTurn={bottomIsActiveTurn}
                                interactive={isBottomKomadaiInteractive}
                                selectedHand={
                                  handUiMirror.selectedHandSide === bottomSide
                                    ? handUiMirror.selectedHand
                                    : null
                                }
                                hintHand={
                                  handUiMirror.hintDropSide === bottomSide
                                    ? handUiMirror.hintDropPiece
                                    : null
                                }
                                hintKind={handUiMirror.hintKind}
                                previewDropPiece={
                                  previewDropUi?.side === bottomSide
                                    ? previewDropUi.pieceType
                                    : null
                                }
                                defenseDropPieces={assistDropPiecesBySide.defenseBottom}
                                attackDropPieces={assistDropPiecesBySide.attackBottom}
                                resignHighlightPieces={resignHighlightHandBottom}
                                widthPx={landscapeBoardLayout?.flankW ?? 128}
                                maxHeightPx={Math.max(
                                  96,
                                  Math.floor(
                                    (landscapeBoardLayout?.boardPx ?? 480) * 0.56,
                                  ),
                                )}
                                inPocketColumn={true}
                                onSelectPiece={(pt) => {
                                  if (isReviewingPly) {
                                    handleReviewSelectHandPiece(bottomSide, pt);
                                  } else if (bottomIsHuman) {
                                    handleSelectHandPiece(pt);
                                  }
                                }}
                                testId="side-komadai-bottom"
                              />
                            </div>
                            <SideMateStatusCard
                              position="bottom"
                              perspectiveSide={bottomSide}
                              analysis={displayMateAnalysisForSide}
                              checkmatedSide={displayCheckmatedSide}
                              inCheckSide={displayInCheckSide}
                              attackAssist={activeTurnAttackAssistForCards}
                              mateContinuationAttacker={displayMateContinuationAttacker}
                              resignedTagLabel={bottomResignedTagLabel}
                              mateCheckEnabled={mateCheckEnabled}
                              showForReview={showMateCardsForReviewSide}
                              placement="flank"
                              flankWidthPx={landscapeBoardLayout?.flankW ?? 128}
                              testId="side-mate-card-bottom"
                            />
                          </div>
                        ) : (
                          /* MODE B / MODE A Right Flank: Lower-right Wooden Komadai -> Directly below: bottomSide 攻／守戦況 */
                          <div
                            style={{
                              width: `${landscapeBoardLayout?.flankW ?? 138}px`,
                            }}
                            className="h-full shrink-0 flex flex-col justify-end gap-1.5 [@media(max-height:450px)]:gap-1 min-h-0">
                            <div className="min-h-0 shrink flex flex-col justify-end">
                              <BoardFlankKomadai
                                side={bottomSide}
                                hand={displayHands[bottomSide]}
                                isOpponentVisual={false}
                                isActiveTurn={bottomIsActiveTurn}
                                interactive={isBottomKomadaiInteractive}
                                selectedHand={
                                  handUiMirror.selectedHandSide === bottomSide
                                    ? handUiMirror.selectedHand
                                    : null
                                }
                                hintHand={
                                  handUiMirror.hintDropSide === bottomSide
                                    ? handUiMirror.hintDropPiece
                                    : null
                                }
                                hintKind={handUiMirror.hintKind}
                                previewDropPiece={
                                  previewDropUi?.side === bottomSide
                                    ? previewDropUi.pieceType
                                    : null
                                }
                                defenseDropPieces={assistDropPiecesBySide.defenseBottom}
                                attackDropPieces={assistDropPiecesBySide.attackBottom}
                                resignHighlightPieces={resignHighlightHandBottom}
                                widthPx={landscapeBoardLayout?.flankW ?? 138}
                                maxHeightPx={Math.max(
                                  110,
                                  Math.floor(
                                    (landscapeBoardLayout?.boardPx ?? 480) * 0.72,
                                  ),
                                )}
                                inPocketColumn={true}
                                onSelectPiece={(pt) => {
                                  if (isReviewingPly) {
                                    handleReviewSelectHandPiece(bottomSide, pt);
                                  } else if (bottomIsHuman) {
                                    handleSelectHandPiece(pt);
                                  }
                                }}
                                testId="side-komadai-bottom"
                              />
                            </div>
                            <SideMateStatusCard
                              position="bottom"
                              perspectiveSide={bottomSide}
                              analysis={displayMateAnalysisForSide}
                              checkmatedSide={displayCheckmatedSide}
                              inCheckSide={displayInCheckSide}
                              attackAssist={activeTurnAttackAssistForCards}
                              mateContinuationAttacker={displayMateContinuationAttacker}
                              resignedTagLabel={bottomResignedTagLabel}
                              mateCheckEnabled={mateCheckEnabled}
                              showForReview={showMateCardsForReviewSide}
                              placement="flank"
                              flankWidthPx={landscapeBoardLayout?.flankW ?? 138}
                              testId="side-mate-card-bottom"
                            />
                          </div>
                        )}
                      </div>
                      )
                    ) : (
                      /* Portrait Mode: Maximum 1:1 square Kaya board + horizontal hand chips + fixed auto-switch bottom dock */
                      <div
                        data-testid="portrait-workspace-stack"
                        className="w-full h-full flex flex-col items-center overflow-hidden bg-[#241C15]">
                        {renderPortraitHandRow('top')}
                        <div className="w-full shrink-0 p-0 flex items-center justify-center bg-[#241C15]">
                          <div
                            data-testid="portrait-square-board-frame"
                            style={{
                              width:
                                'min(100vw, max(240px, calc(100dvh - 70px - 72px - 164px)))',
                              height:
                                'min(100vw, max(240px, calc(100dvh - 70px - 72px - 164px)))',
                            }}
                            className="relative shrink-0 aspect-square flex items-center justify-center">
                            <canvas
                              ref={canvasRef}
                              width={canvasWidth}
                              height={canvasHeight}
                              onPointerDown={handleCanvasPointerDown}
                              onPointerMove={handleCanvasPointerMove}
                              onPointerLeave={handleCanvasPointerLeave}
                              onContextMenu={(e) => e.preventDefault()}
                              className={`w-full h-full block select-none ${
                                (isPlaying &&
                                  !isSpectatorMode &&
                                  !isMidGamePreview) ||
                                (isReviewingPly && showDefenseAssistPanel)
                                  ? 'cursor-pointer'
                                  : 'cursor-default'
                              }`}
                            />
                          </div>
                        </div>
                        {renderPortraitHandRow('bottom')}
                        {renderPortraitBottomDock()}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* MODE A ('top-bottom'): Bottom Single-Row Action Bar below Board + Komadai */}
              {!isPortraitViewport &&
                boardLayoutMode === 'top-bottom' &&
                (isPlaying || isMatchEnded) && (
                  <div
                    data-testid="layout-bottom-action-bar"
                    className="w-full max-w-full h-[38px] [@media(max-height:450px)]:h-[32px] shrink-0 px-2 bg-[#2A1F16]/95 border-t border-[#6E4D2D] flex items-center justify-center gap-2 overflow-x-auto">
                    {renderActionControls('bar')}
                  </div>
                )}
            </div>

            {/* SYMMETRIC OUTER RIGHT COLUMN (Landscape): Exact same 2-tier vertical structure as Left! (① 棋士・打ち方 -> ② 縦長・攻防アシスト) */}
            {!isPortraitViewport && (
            <aside
              data-testid="landscape-right-column"
              className="w-[168px] sm:w-[178px] md:w-[196px] lg:w-[216px] xl:w-[244px] 2xl:w-[262px] shrink-0 min-w-0 h-full min-h-0 flex flex-col gap-1.5 xl:gap-2 [@media(max-height:450px)]:gap-1 p-1.5 xl:p-2 [@media(max-height:450px)]:p-1 bg-[#241C15] border-l border-[#5A3F26]/70 overflow-y-auto overflow-x-hidden">
                <SideNameplateCard
                  side={bottomSide}
                  label={bottomNameplateLabel}
                  isActiveTurn={bottomIsActiveTurn}
                  aiThinking={bottomThinking}
                  isPaused={
                    !activeReviewSnap &&
                    isSpectatorMode &&
                    spectatorPaused &&
                    bottomIsActiveTurn
                  }
                  endBadge={bottomEndBadge}
                  timeMode={timeMode}
                  clock={clockMirror[bottomSide]}
                  nyugyoku={displayBottomNyugyoku}
                  castle={displayBottomCastle}
                  strategyPill={bottomStrategyPill}
                  commanderDirective={bottomCommanderDirective}
                  adoptedProposal={displayAdoptedProposals[bottomSide]}
                  maximConfig={maximConfig}
                  onOpenMaximGuide={(group) => openGuideModal('maxims', group)}
                  isHuman={bottomIsHuman}
                  testId="side-nameplate-bottom"
                />
                <div
                  data-testid="right-defense-slot"
                  className="flex-1 min-h-0 flex flex-col overflow-hidden">
                  {bottomAssistResolved.activeTab !== null ? (
                    renderDefenseAssistPanel('landscape', 'bottom')
                  ) : (
                    <DefenseAssistIdleCard
                      side={bottomSide}
                      position="bottom"
                      isSpectatorMode={isSpectatorMode}
                      isHuman={bottomIsHuman}
                      assistMode={assistMode}
                      onEnableAssist={() => handleSetAssistMode('both')}
                      testId="right-defense-idle"
                    />
                  )}
                </div>
              </aside>
            )}

            {/* NON-BLOCKING RIGHT-SIDE KIFU SLIDE-OVER DRAWER (Covers ONLY Right outer panel; 9x9 board & both Komadai stay 100% unobstructed!) */}
            {!isPortraitViewport && (isPlaying || isMatchEnded) && (
              <KifuSlideDrawer
                isOpen={isKifuDrawerOpen}
                drawerRef={kifuDrawerRef}
                kifu={shogiRef.current.kifu}
                leftSide={topSide}
                rightSide={bottomSide}
                activePly={inlineKifuActivePly}
                focusedPly={focusedKifuPly}
                focusNonce={focusKifuNonce}
                totalPlies={totalMatchPlies}
                isReviewing={isReviewingPly}
                isMidGame={isPlaying}
                mateStartPly={isMatchEnded ? mateStartPly : null}
                tagsByPly={kifuMeta.tagsByPly}
                highlights={gameHighlights}
                hisshiPlies={hisshiCyclePlies}
                decisiveHisshiPly={decisiveHisshiPly}
                tsumeroPlies={tsumeroCyclePlies}
                decisiveTsumeroPly={decisiveTsumeroPly}
                mateJumpPlies={kifuMeta.matePlies}
                closingFooterText={kifuClosingFooterText}
                exportResultSummary={kifuExportClosingLine}
                resignSummary={resignDrawerSummary}
                onSelectPly={(ply) => {
                  if (
                    kifuDrawerRef.current &&
                    document.activeElement instanceof HTMLElement &&
                    kifuDrawerRef.current.contains(document.activeElement)
                  ) {
                    document.activeElement.blur();
                  }
                  setFocusedKifuPly(null);
                  setIsKifuDrawerOpen(false);
                  jumpToPlyWithPreview(ply, {
                    closeModals: false,
                    soundOverride: 'wood',
                  });
                }}
                onFocusPly={handleFocusKifuPly}
                onStep={handleReviewStep}
                onReturnLatest={handleReturnToFinalPly}
                onJumpToHisshi={handleJumpToHisshi}
                onJumpToTsumero={handleJumpToTsumero}
                onJumpToMate={handleJumpToMateStart}
                onClose={() => {
                  if (
                    kifuDrawerRef.current &&
                    document.activeElement instanceof HTMLElement &&
                    kifuDrawerRef.current.contains(document.activeElement)
                  ) {
                    document.activeElement.blur();
                  }
                  setIsKifuDrawerOpen(false);
                  setFocusedKifuPly(null);
                  resetHorizontalScrollLock();
                  gameAudio.playCrispClick();
                }}
              />
            )}
          </div>

          {/* MODE B ('footer' — Default): Full-Width Single-Row Unified Bottom Control & Kifu Bar (Fixed-slot left cluster = 0px stepper shift!) */}
          {!isPortraitViewport &&
            boardLayoutMode === 'footer' &&
            (isPlaying || isMatchEnded) && (
              <div
                role="region"
                aria-label="棋譜・対局操作バー"
                data-testid="layout-footer-bar"
                className="w-full max-w-full h-[40px] [@media(max-height:450px)]:h-[34px] shrink-0 px-2.5 bg-[#2A1F16]/95 border-t border-[#6E4D2D] flex items-center justify-between gap-2 overflow-x-auto z-20">
                <div className="flex items-center gap-1.5 shrink-0">
                  {renderKifuDrawerToggleBtn('bar')}
                  {renderLatestMoveReadout('footer')}
                  {renderBarStepperButtons()}
                </div>
                <div className="flex-1 min-w-0 flex items-center gap-1 overflow-hidden">
                  {renderBarJumpButtons()}
                  {renderBoardNoticeChip(false)}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isMidGamePreview && (
                    <button
                      type="button"
                      onClick={handleReturnToFinalPly}
                      className="w-[82px] h-[28px] shrink-0 inline-flex items-center justify-center rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-xs font-extrabold whitespace-nowrap transition-colors">
                      対局に戻る
                    </button>
                  )}
                  {renderActionControls('bar')}
                </div>
              </div>
            )}
        </div>
      )}

      {/* START MENU SCREEN */}
      {gameState.status === 'START' && !autoStartPending && assetsReady && (
        <MenuOverlay
          tone="neutral"
          zIndex={40}
          backdropClassName="bg-[#1C140E]/75 backdrop-blur-[2px]">
          <div className="relative w-full max-w-lg max-h-[calc(100dvh-16px)] overflow-y-auto overflow-x-hidden flex flex-col items-center bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            {/* Share button (top-right corner: Web Share API on mobile, clipboard copy on desktop) */}
            <button
              type="button"
              onClick={handleShareApp}
              data-testid="title-share-button"
              title="QRコード・URLコピー・共有メニューを開く"
              aria-label="縁側将棋を共有"
              className="absolute top-3 right-3 [@media(max-height:450px)]:top-2.5 [@media(max-height:450px)]:right-2.5 min-h-[34px] px-2.5 rounded-full border text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shadow-sm transition-colors bg-[#EFE5CE] hover:bg-[#E3D3B3] border-[#B59A72] text-[#2E2117]">
              <Share2 size={14} className="shrink-0" />
              <span>共有</span>
            </button>
            {/* Folding fan victory crest (hidden on short landscape screens to keep CTA above fold) */}
            {assets['victory_crest_icon'] && (
              <img
                src="assets/images/victory_crest_icon.png"
                alt="金扇の紋章"
                className="w-24 h-auto object-contain [@media(max-height:450px)]:hidden -mb-1"
              />
            )}

            <div className="text-center">
              <h1
                className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl font-extrabold tracking-widest text-[#1D140D] leading-tight"
                style={{fontFamily: THEME.fontSerif}}>
                縁側将棋
              </h1>
              <p className="text-xs sm:text-sm text-[#5C4430] mt-0.5 line-clamp-2 [@media(max-height:450px)]:hidden">
                九×九の盤面でAIと競う、公式ルール準拠の本格将棋対局
              </p>
            </div>

            {/* Primary CTA placed ABOVE settings so it is never pushed below fold on 800x360 */}
            <div className="w-full flex flex-col gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                ref={startBtnRef}
                onClick={initGame}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] font-extrabold text-base sm:text-lg [@media(max-height:450px)]:text-sm tracking-wider shadow-md flex items-center justify-center gap-2 transition-colors">
                <Play size={20} />
                {isSpectatorMode ? '観戦を始める' : '対局を始める'}
              </button>
              <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                <button
                  onClick={() => openGuideModal('visual')}
                  data-testid="title-visual-guide-button"
                  className="w-full min-h-[48px] px-2.5 py-2 [@media(max-height:450px)]:py-1.5 rounded-xl bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7]/80 text-[#ECFDF5] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-colors">
                  <Info size={16} className="shrink-0" />
                  <span>画面の見方・図解</span>
                </button>
                <button
                  onClick={() => openGuideModal('pieces')}
                  data-testid="title-rules-guide-button"
                  className="w-full min-h-[48px] px-2.5 py-2 [@media(max-height:450px)]:py-1.5 rounded-xl bg-[#EFE5CE] hover:bg-[#E3D3B3] border border-[#B59A72] text-[#2E2117] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                  <HelpCircle size={16} className="shrink-0" />
                  <span>駒・ルール</span>
                </button>
              </div>
            </div>

            {/* Compact Match Configuration */}
            <div className="w-full flex flex-col gap-2 [@media(max-height:450px)]:gap-1.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5 sm:p-3 [@media(max-height:450px)]:p-2">
              {/* Mode Switch: Player vs AI / AI vs AI Spectator */}
              <div className="flex flex-col gap-1">
                <span className="text-xs font-bold text-[#5C3A1E]">
                  対局モード
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => {
                      resetAIResignCounters();
                      setMatchMode('vs_ai');
                      gameAudio.playCrispClick();
                    }}
                    data-testid="mode-vs-ai"
                    className={`min-h-[38px] rounded-lg text-xs font-extrabold border transition-colors ${
                      !isSpectatorMode
                        ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                        : 'bg-[#F7F1E3] text-[#3A2C21] border-[#C7B089] hover:bg-[#E7DAC0]'
                    }`}>
                    対局（人 vs AI）
                  </button>
                  <button
                    onClick={() => {
                      resetAIResignCounters();
                      setMatchMode('ai_vs_ai');
                      gameAudio.playCrispClick();
                    }}
                    data-testid="mode-ai-vs-ai"
                    className={`min-h-[38px] rounded-lg text-xs font-extrabold border transition-colors ${
                      isSpectatorMode
                        ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                        : 'bg-[#F7F1E3] text-[#3A2C21] border-[#C7B089] hover:bg-[#E7DAC0]'
                    }`}>
                    観戦（AI vs AI）
                  </button>
                </div>
              </div>

              {!isSpectatorMode ? (
                <>
                  {/* Player vs AI: Unified Hierarchical AI Card (難易度 → ①思考方式 → ②戦術・個性) */}
                  {renderAIConfigCard('title', 'vs_ai')}

                  {/* フェーズ6 (R6-3): 思考方式 × 難易度の楽しみ方1行ガイド */}
                  <p
                    data-testid="title-combo-guide-vs-ai"
                    className="px-2.5 py-1.5 rounded-lg border border-[#C7B089]/80 bg-[#FBF6EB]/90 text-[11.5px] font-bold text-[#5C3A1E] leading-snug">
                    {aiSettings.thinkingMode === 'piece_autonomy'
                      ? difficulty === 'beginner'
                        ? 'おすすめ：定跡・知恵帳・見送り理由を読みながら楽しく学べる入門対局です。'
                        : difficulty === 'intermediate'
                          ? 'おすすめ：格言と囲いの個性が活きる、バランスの良い実戦対局です。'
                          : 'おすすめ：5手詰と深い読みの上で、格言・作戦・見送り理由まで味わえます。'
                      : aiSettings.thinkingMode === 'king_commander'
                        ? 'おすすめ：奇をてらわない堅実な7分類連携と基礎の受け・駒組みを練習できます。'
                        : 'おすすめ：均等評価の基準エンジンを相手に、純粋な力比べが楽しめます。'}
                  </p>

                  {/* Turn Choice & Time Control */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-[#5C3A1E]">
                        手番選択
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['sente', '先手'],
                            ['gote', '後手'],
                            ['furigoma', '振り駒'],
                          ] as [TurnChoice, string][]
                        ).map(([tc, label]) => (
                          <button
                            key={tc}
                            onClick={() => {
                              setTurnChoice(tc);
                              gameAudio.playCrispClick();
                            }}
                            className={`min-h-[36px] rounded-lg text-xs font-bold border transition-colors ${
                              turnChoice === tc
                                ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D]'
                                : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                            }`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-[#5C3A1E]">
                        持ち時間
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['unlimited', '無制限'],
                            ['blitz10', '10分'],
                            ['byoyomi5_30', '5分+30秒'],
                          ] as [TimeControlMode, string][]
                        ).map(([tm, label]) => (
                          <button
                            key={tm}
                            onClick={() => {
                              setTimeMode(tm);
                              gameAudio.playCrispClick();
                            }}
                            className={`min-h-[36px] rounded-lg text-[11px] font-bold border transition-colors ${
                              timeMode === tm
                                ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D]'
                                : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                            }`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* AI vs AI Spectator: Independent Unified Hierarchical Sente & Gote AI Cards */}
                  <div className="flex flex-col gap-2">
                    {renderAIConfigCard('title', 'sente')}
                    {renderAIConfigCard('title', 'gote')}
                  </div>

                  {/* フェーズ6 (R6-3): AI観戦の組み合わせ1行ガイド */}
                  <p
                    data-testid="title-combo-guide-spectator"
                    className="px-2.5 py-1.5 rounded-lg border border-[#C7B089]/80 bg-[#FBF6EB]/90 text-[11.5px] font-bold text-[#5C3A1E] leading-snug">
                    {aiSettings.spectatorSenteThinkingMode !==
                    aiSettings.spectatorGoteThinkingMode
                      ? '楽しみ方：異なる思考方式の対決です。「手動」モードで1手ごとの判断の違いを見比べると学びが深まります。'
                      : aiSettings.spectatorSenteThinkingMode === 'piece_autonomy'
                        ? '楽しみ方：戦法・囲いを変えて「手動」送りすると、定跡名・知恵帳・見送り理由の差をじっくり観戦できます。'
                        : '楽しみ方：同方式・別戦法で、盤面全体の筋や囲い方の違いを観戦できます。'}
                  </p>

                  {/* Spectator Speed & Time Control (AI vs AI) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-[#5C3A1E]">
                        対局スピード
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            'slow',
                            'normal',
                            'fast',
                            'manual',
                          ] as SpectatorSpeed[]
                        ).map((spd) => (
                            <button
                              key={spd}
                              onClick={() => handleChangeSpectatorSpeed(spd)}
                              data-testid={`title-spectator-speed-${spd}`}
                              aria-pressed={spectatorSpeed === spd}
                              className={`min-h-[36px] rounded-lg text-xs font-bold border transition-colors ${
                                spectatorSpeed === spd
                                  ? 'bg-[#B45309] text-[#FFFBEB] border-[#78350F] shadow-sm'
                                  : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                              }`}>
                              {SPECTATOR_SPEED_CONFIG[spd].label}
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-bold text-[#5C3A1E]">
                        持ち時間
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            ['unlimited', '無制限'],
                            ['blitz10', '10分'],
                            ['byoyomi5_30', '5分+30秒'],
                          ] as [TimeControlMode, string][]
                        ).map(([tm, label]) => (
                          <button
                            key={tm}
                            onClick={() => {
                              setTimeMode(tm);
                              gameAudio.playCrispClick();
                            }}
                            className={`min-h-[36px] rounded-lg text-[11px] font-bold border transition-colors ${
                              timeMode === tm
                                ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D]'
                                : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                            }`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Auto-Pause on Forced Mate Setting (AI vs AI only) */}
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-[#5C3A1E]">
                      詰み筋で一時停止
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={() => handleSetPauseOnMate(true)}
                        data-testid="pause-on-mate-on"
                        className={`min-h-[36px] rounded-lg text-xs font-extrabold border transition-colors ${
                          pauseOnMate
                            ? 'bg-[#065F46] text-[#ECFDF5] border-[#047857] shadow-sm'
                            : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                        }`}>
                        一時停止する（ON）
                      </button>
                      <button
                        onClick={() => handleSetPauseOnMate(false)}
                        data-testid="pause-on-mate-off"
                        className={`min-h-[36px] rounded-lg text-xs font-extrabold border transition-colors ${
                          !pauseOnMate
                            ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                            : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                        }`}>
                        一時停止しない（OFF）
                      </button>
                    </div>
                    <span className="text-xs text-[#4A3828] [@media(max-height:450px)]:hidden">
                      詰み筋が出たら自動停止して盤面を確認できます
                    </span>
                  </div>
                </>
              )}

              {/* Shared 3-Way Attack & Defense Assist Selector (攻防両方 / 受けのみ / OFF) */}
              <div
                data-testid="title-assist-mode-group"
                className="pt-1.5 border-t border-[#DFD2B5] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#5C3A1E] whitespace-nowrap">
                  攻防アシスト
                </span>
                <div className="grid grid-cols-3 gap-1 w-[216px] shrink-0">
                  {ASSIST_MODE_ORDER.map((m) => {
                    const isSelected = assistMode === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleSetAssistMode(m)}
                        data-testid={`title-assist-mode-${m}`}
                        aria-pressed={isSelected}
                        title={ASSIST_MODE_INFO[m].description}
                        className={`min-h-[34px] px-1.5 rounded-lg text-[11.5px] font-extrabold border whitespace-nowrap transition-colors ${
                          isSelected
                            ? m === 'both'
                              ? 'bg-[#065F46] text-[#FEF3C7] border-[#047857] ring-1 ring-[#F59E0B]/70 shadow-sm'
                              : m === 'defense'
                                ? 'bg-[#C2410C] text-[#FFF7ED] border-[#9A3412] shadow-sm'
                                : 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                            : 'bg-[#F7F1E3] text-[#2E2117] border-[#C7B089] hover:bg-[#E7DAC0]'
                        }`}>
                        {ASSIST_MODE_INFO[m].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact 2x2 AI Engine Options Box (Shared across Human vs AI and AI vs AI) */}
              <div
                data-testid="title-ai-engine-box"
                className="pt-1.5 border-t border-[#DFD2B5] flex flex-col gap-1.5">
                <span className="text-xs font-bold text-[#5C3A1E]">
                  AI思考エンジン共通設定
                </span>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() =>
                      updateAISettings({
                        useOpeningBook: !aiSettings.useOpeningBook,
                      })
                    }
                    data-testid="title-opening-book-toggle"
                    aria-pressed={aiSettings.useOpeningBook}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                      aiSettings.useOpeningBook
                        ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                        : 'bg-[#F7F1E3] border-[#C7B089] text-[#4A3828]'
                    }`}>
                    <div className="min-w-0 leading-snug">
                      <div className="text-xs font-extrabold">
                        序盤定跡ブック
                      </div>
                      <div className="text-[11px] opacity-90 break-words">
                        矢倉・角換・相掛・振飛車
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                        aiSettings.useOpeningBook
                          ? 'bg-[#065F46] text-[#ECFDF5]'
                          : 'bg-[#DFD2B5] text-[#4A3828]'
                      }`}>
                      {aiSettings.useOpeningBook ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    onClick={() =>
                      updateAISettings({
                        useEnhancedSearch: !aiSettings.useEnhancedSearch,
                      })
                    }
                    data-testid="title-enhanced-search-toggle"
                    aria-pressed={aiSettings.useEnhancedSearch}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                      aiSettings.useEnhancedSearch
                        ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                        : 'bg-[#F7F1E3] border-[#C7B089] text-[#4A3828]'
                    }`}>
                    <div className="min-w-0 leading-snug">
                      <div className="text-xs font-extrabold">
                        探索強化
                      </div>
                      <div className="text-[11px] opacity-90 break-words">
                        LMR・Killer/History・置換表
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                        aiSettings.useEnhancedSearch
                          ? 'bg-[#065F46] text-[#ECFDF5]'
                          : 'bg-[#DFD2B5] text-[#4A3828]'
                      }`}>
                      {aiSettings.useEnhancedSearch ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    onClick={() =>
                      updateAISettings({
                        useEndgameSpecialty: !aiSettings.useEndgameSpecialty,
                      })
                    }
                    data-testid="title-endgame-specialty-toggle"
                    aria-pressed={aiSettings.useEndgameSpecialty}
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                      aiSettings.useEndgameSpecialty
                        ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                        : 'bg-[#F7F1E3] border-[#C7B089] text-[#4A3828]'
                    }`}>
                    <div className="min-w-0 leading-snug">
                      <div className="text-xs font-extrabold">
                        終盤特化
                      </div>
                      <div className="text-[11px] opacity-90 break-words">
                        囲い・大駒・必至
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                        aiSettings.useEndgameSpecialty
                          ? 'bg-[#065F46] text-[#ECFDF5]'
                          : 'bg-[#DFD2B5] text-[#4A3828]'
                      }`}>
                      {aiSettings.useEndgameSpecialty ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    onClick={() =>
                      updateAISettings({
                        aiThinkMode:
                          aiSettings.aiThinkMode === 'standard'
                            ? 'deep'
                            : 'standard',
                      })
                    }
                    data-testid="title-think-mode-toggle"
                    className={`min-h-[40px] px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors ${
                      aiSettings.aiThinkMode === 'deep'
                        ? 'bg-[#FEF3C7] border-[#B45309] text-[#78350F]'
                        : 'bg-[#F7F1E3] border-[#B59A72] text-[#1D140D]'
                    }`}>
                    <div className="min-w-0 leading-snug">
                      <div className="text-xs font-extrabold">
                        思考時間
                      </div>
                      <div className="text-[11px] opacity-90 break-words">
                        標準 / じっくり
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                        aiSettings.aiThinkMode === 'deep'
                          ? 'bg-[#B45309] text-[#FFFBEB]'
                          : 'bg-[#8D5B2B] text-[#FFFBEB]'
                      }`}>
                      {aiSettings.aiThinkMode === 'deep' ? 'じっくり' : '標準'}
                    </span>
                  </button>

                  <button
                    onClick={() =>
                      updateAISettings({
                        aiResignEnabled: !aiSettings.aiResignEnabled,
                      })
                    }
                    data-testid="title-ai-resign-toggle"
                    aria-pressed={aiSettings.aiResignEnabled}
                    title="大差・受けなし時にAIが潔く投了します（1〜3手詰の決着は盤上で続行）"
                    className={`col-span-2 min-h-[38px] px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                      aiSettings.aiResignEnabled
                        ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                        : 'bg-[#F7F1E3] border-[#C7B089] text-[#4A3828]'
                    }`}>
                    <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 leading-snug">
                      <span className="text-xs font-extrabold whitespace-nowrap">
                        AIの投了
                      </span>
                      <span className="text-[11px] opacity-90 break-words">
                        大差・受けなし時に潔く投了（1〜3手詰は続行）
                      </span>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold shrink-0 ${
                        aiSettings.aiResignEnabled
                          ? 'bg-[#065F46] text-[#ECFDF5]'
                          : 'bg-[#DFD2B5] text-[#4A3828]'
                      }`}>
                      {aiSettings.aiResignEnabled ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Title Screen Audio Quick Toggles (BGM starts OFF on launch; SE persisted) */}
            <div className="w-full grid grid-cols-2 gap-1.5">
              <button
                onClick={handleToggleBgm}
                data-testid="title-bgm-toggle"
                aria-pressed={!isMusicMuted}
                className={`min-h-[36px] px-2 py-1 rounded-lg border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors ${
                  !isMusicMuted
                    ? 'bg-[#92400E] hover:bg-[#B45309] border-[#6E441D] text-[#FFFBEB] shadow-sm'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                }`}>
                {isMusicMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span>BGM {isMusicMuted ? 'OFF' : 'ON'}</span>
              </button>
              <button
                onClick={handleToggleSfx}
                data-testid="title-sfx-toggle"
                aria-pressed={!isSfxMuted}
                className={`min-h-[36px] px-2 py-1 rounded-lg border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors ${
                  !isSfxMuted
                    ? 'bg-[#8D5B2B] hover:bg-[#754A22] border-[#6E441D] text-[#FFFBEB] shadow-sm'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#C7B089] text-[#6E5640]'
                }`}>
                {isSfxMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                <span>効果音(SE) {isSfxMuted ? 'OFF' : 'ON'}</span>
              </button>
            </div>

            {/* Local Stats Bar (hidden on short landscape) */}
            <div className="w-full flex items-center justify-between text-xs text-[#4A3828] px-1 [@media(max-height:450px)]:hidden">
              {isSpectatorMode ? (
                <span className="w-full text-center text-[#5C3A1E]">
                  ※AI観戦の結果は個人戦績・スコアに記録されません
                </span>
              ) : (
                <>
                  <span>
                    通算戦績: {stats.wins}勝 / {stats.gamesPlayed}局
                  </span>
                  <span className="font-bold text-[#8D5B2B]">
                    最高得点: {stats.bestScore}
                  </span>
                </>
              )}
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU / PAUSE OVERLAY (Primary gameState remains 'PLAYING') */}
      {isGameMenuOpen && isPlaying && (
        <MenuOverlay
          tone="neutral"
          zIndex={40}
          backdropClassName="bg-black/80">
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-extrabold text-[#1D140D] leading-tight"
              style={{fontFamily: THEME.fontSerif}}>
              {isSpectatorMode ? '観戦メニュー' : '対局メニュー'}
            </h2>

            {/* Only Resume is full-width; all secondary actions in 2-col grid (<= 4 rows total) */}
            <button
              onClick={() => setIsGameMenuOpen(false)}
              autoFocus
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] font-extrabold text-base sm:text-lg [@media(max-height:450px)]:text-sm flex items-center justify-center gap-2 shadow">
              <Play size={20} />
              {isSpectatorMode ? '観戦を再開' : '対局を再開'}
            </button>

            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                onClick={() => {
                  setIsGameMenuOpen(false);
                  startRun(
                    gameStateRef.current.level,
                    levelStartScoreRef.current,
                    difficultyRef.current,
                  );
                }}
                className="min-h-[48px] px-2 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#1D140D] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <RotateCw size={16} />
                {isSpectatorMode ? '最初から観戦' : '最初からやり直す'}
              </button>

              <button
                onClick={handleQuitToMenu}
                className="min-h-[48px] px-2 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#1D140D] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Home size={16} />
                タイトルへ戻る
              </button>

              <button
                onClick={handleToggleBgm}
                data-testid="menu-bgm-toggle"
                aria-pressed={!isMusicMuted}
                className={`min-h-[48px] px-2 py-2 rounded-xl border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  !isMusicMuted
                    ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#B45309] text-[#78350F]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#B59A72] text-[#5C4430]'
                }`}>
                {isMusicMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                BGM: {isMusicMuted ? 'OFF' : 'ON'}
              </button>

              <button
                onClick={handleToggleSfx}
                data-testid="menu-sfx-toggle"
                aria-pressed={!isSfxMuted}
                className={`min-h-[48px] px-2 py-2 rounded-xl border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  !isSfxMuted
                    ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#B45309] text-[#78350F]'
                    : 'bg-[#EFE5CE] hover:bg-[#E2D3B2] border-[#B59A72] text-[#5C4430]'
                }`}>
                {isSfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                効果音(SE): {isSfxMuted ? 'OFF' : 'ON'}
              </button>

              {isSpectatorMode ? (
                <button
                  onClick={() => {
                    handleFlipBoard();
                    setIsGameMenuOpen(false);
                  }}
                  className="min-h-[48px] px-2 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#1D140D] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                  <RotateCw size={16} />
                  盤面反転
                </button>
              ) : (
                <button
                  onClick={() => setAssistOn((prev) => !prev)}
                  className={`min-h-[48px] px-2 py-2 rounded-xl border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 ${
                    assistOn
                      ? 'bg-[#D7E9D6] border-[#15803D] text-[#14532D]'
                      : 'bg-[#EFE5CE] border-[#B59A72] text-[#1D140D]'
                  }`}>
                  <Shield size={16} />
                  Assist: {assistOn ? 'On' : 'Off'}
                </button>
              )}

              <button
                onClick={() => openGuideModal('visual')}
                className="min-h-[48px] px-2 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#1D140D] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <HelpCircle size={16} />
                画面の見方・図解
              </button>
            </div>

            {savedResignSnapshot !== null && (
              <button
                type="button"
                onClick={handleRestoreResignSnapshot}
                data-testid="menu-restore-resign-btn"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow">
                投了局面・結果へ戻る（{savedResignSnapshot.resignPly}手目）
              </button>
            )}

            {!isSpectatorMode && (
              <button
                onClick={handleResign}
                className="text-xs font-bold text-[#BA2B20] hover:underline py-1">
                この対局を投了する
              </button>
            )}
          </div>
        </MenuOverlay>
      )}

      {/* PROMOTION CHOICE POPUP */}
      {pendingPromotion && (
        <PromotionModal
          pieceType={pendingPromotion.pieceType}
          promoteSafety={pendingPromotion.promoteSafety}
          unpromoteSafety={pendingPromotion.unpromoteSafety}
          onChoose={(promote) => {
            const chosen = promote
              ? pendingPromotion.promoteMove
              : pendingPromotion.unpromoteMove;
            setPendingPromotion(null);
            commitMove(chosen);
          }}
        />
      )}

      {/* KIFU LOG MODAL */}
      {isKifuOpen && (
        <KifuModal
          kifu={shogiRef.current.kifu}
          leftSide={topSide}
          rightSide={bottomSide}
          timeControlLabel={TIME_CONTROL_LABELS[timeMode]}
          resultSummary={kifuExportClosingLine}
          closingFooterText={kifuClosingFooterText}
          onClose={() => {
            setIsKifuOpen(false);
            setFocusedKifuPly(null);
          }}
          zIndex={55}
          onSelectPly={
            shogiRef.current.kifu.length > 0 ? handleSelectKifuPly : undefined
          }
          onFocusPly={
            shogiRef.current.kifu.length > 0 ? handleFocusKifuPly : undefined
          }
          activePly={inlineKifuActivePly}
          focusedPly={focusedKifuPly}
          focusNonce={focusKifuNonce}
          mateStartPly={isMatchEnded ? mateStartPly : null}
          tagsByPly={kifuMeta.tagsByPly}
          highlights={gameHighlights}
          hisshiPlies={hisshiCyclePlies}
          decisiveHisshiPly={decisiveHisshiPly}
          tsumeroPlies={tsumeroCyclePlies}
          decisiveTsumeroPly={decisiveTsumeroPly}
          mateJumpPlies={kifuMeta.matePlies}
          onJumpToHisshi={handleJumpToHisshi}
          onJumpToTsumero={handleJumpToTsumero}
          onJumpToMate={handleJumpToMateStart}
          isMidGame={isPlaying}
        />
      )}

      {/* HOW TO PLAY & PIECE MOVEMENT GUIDE MODAL (stacks above Game Menu at zIndex 60) */}
      {isHowToPlayOpen && (
        <HowToPlayModal
          onClose={() => setIsHowToPlayOpen(false)}
          initialTab={guideInitialTab}
          initialMaximGroup={guideInitialMaximGroup}
          maximConfig={maximConfig}
          onChangeMaximConfig={handleChangeMaximConfig}
          zIndex={60}
        />
      )}

      {/* VICTORY / GAME OVER / DRAW RESULT OVERLAY (Opened on demand; toggleable back to Final Board) */}
      {isMatchEnded && endSummary && isResultModalOpen && (
        <MenuOverlay
          tone={
            endSummary.isSpectator
              ? endSummary.outcome === 'DRAW'
                ? 'neutral'
                : 'victory'
              : gameState.status === 'VICTORY'
                ? 'victory'
                : 'danger'
          }
          zIndex={45}
          layout="fill"
          backdropClassName="bg-black/75">
          <div
            className="min-h-full w-full flex flex-col items-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                gameAudio.playCrispClick();
                setIsResultModalOpen(false);
              }
            }}>
            <div
              className="m-auto w-full max-w-md max-h-[min(90vh,calc(100dvh-16px))] overflow-y-auto flex flex-col items-center bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}>
              {endSummary.outcome === 'WIN' && assets['victory_crest_icon'] && (
                <img
                  src="assets/images/victory_crest_icon.png"
                  alt="金扇の紋章"
                  className="w-24 h-auto object-contain [@media(max-height:450px)]:hidden"
                />
              )}

              <div className="text-center">
                <h1
                  className={`font-extrabold leading-tight ${
                    endSummary.isSpectator
                      ? 'text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl'
                      : 'text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl'
                  } ${
                    endSummary.outcome === 'WIN'
                      ? 'text-[#B45309]'
                      : endSummary.outcome === 'DRAW'
                        ? 'text-[#3A2C21]'
                        : 'text-[#BA2B20]'
                  }`}
                  style={{fontFamily: THEME.fontSerif}}>
                  {endSummary.isSpectator
                    ? endSummary.shortTitle
                    : endSummary.outcome === 'WIN'
                      ? '対局勝利！'
                      : endSummary.outcome === 'DRAW'
                        ? '千日手（引き分け）'
                        : '対局終了（敗北）'}
                </h1>
                <p className="text-sm font-bold text-[#6E4D2D] mt-1">
                  {endSummary.reasonLabel}・全{endSummary.moves}手
                </p>
                <p className="text-xs text-[#4A3828] mt-0.5 [@media(max-height:450px)]:hidden">
                  {endSummary.reasonDetail}
                </p>
              </div>

              {/* Structured Shogi-Language Resignation Diagnosis Box (投了理由・ZERO numeric eval!) */}
              {isResignEnded && resignReason && activeResignDiagnosis && (
                <div
                  data-testid="result-resign-reason-callout"
                  data-resign-reason-code={resignReason.code ?? 'human'}
                  className="w-full rounded-xl bg-amber-50/95 border border-[#D97706]/65 px-3 py-2.5 [@media(max-height:450px)]:py-1.5 flex flex-col items-center gap-1.5 text-center shadow-sm">
                  <span
                    data-testid="result-resign-reason-badge"
                    className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#92400E] text-[#FEF9C3] border border-[#FCD34D]/80 text-xs font-extrabold leading-tight tracking-wide">
                    投了理由：{resignReason.shortLabel}
                  </span>
                  <p
                    data-testid="result-resign-reason-detail"
                    className="text-[13px] font-bold text-[#4A2E14] leading-relaxed break-words"
                    style={{overflowWrap: 'break-word'}}>
                    {activeResignDiagnosis.summaryLine}
                  </p>
                  {activeResignDiagnosis.quoteLine && (
                    <p
                      data-testid="result-resign-quote"
                      className="text-[12.5px] font-semibold text-[#5C3A1E] italic leading-relaxed break-words [@media(max-height:450px)]:hidden"
                      style={{fontFamily: THEME.fontSerif}}>
                      {activeResignDiagnosis.quoteLine}
                    </p>
                  )}

                  {/* Feature B: Interactive Board-Highlight Evidence Chips */}
                  {activeResignDiagnosis.chips.length > 0 && (
                    <div
                      data-testid="result-resign-chips"
                      className="w-full flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                      {activeResignDiagnosis.chips.map((chip) => {
                        const st = getResignChipStyle(chip.highlightType);
                        const isActive = activeResignChipId === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => handleToggleResignChip(chip, true)}
                            aria-pressed={isActive}
                            data-testid={`result-resign-chip-${chip.id}`}
                            title="タップで盤面・駒台に強調表示"
                            className={`min-h-[30px] px-2.5 py-1 rounded-md border text-[11.5px] font-extrabold leading-tight whitespace-nowrap inline-flex items-center gap-1 transition-colors ${
                              isActive ? st.active : st.idle
                            }`}>
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isActive ? 'bg-[#FEF3C7]' : st.dot
                              }`}
                            />
                            {chip.label}
                          </button>
                        );
                      })}
                      {activeResignChipId && (
                        <button
                          type="button"
                          onClick={handleClearResignChip}
                          className="min-h-[30px] px-2.5 py-1 rounded-md border border-[#8D5B2B] bg-[#EFE5CE] text-[#1D140D] text-[11.5px] font-bold whitespace-nowrap">
                          強調解除
                        </button>
                      )}
                    </div>
                  )}

                  {/* Feature C: Turning-Point Jump Links (きっかけの一手) */}
                  {activeResignDiagnosis.turningPoints.length > 0 && (
                    <div
                      data-testid="result-resign-turning-points"
                      className="w-full pt-1.5 border-t border-[#D97706]/30 flex flex-col gap-1">
                      <span className="text-[11.5px] font-extrabold text-[#78350F]">
                        きっかけの一手（タップで該当局面へ）
                      </span>
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {activeResignDiagnosis.turningPoints.map((tp) => (
                          <button
                            key={`${tp.moveNumber}-${tp.reasonLabel}`}
                            type="button"
                            onClick={() =>
                              jumpToPlyWithPreview(tp.moveNumber, {
                                closeModals: true,
                                soundOverride: 'wood',
                              })
                            }
                            data-testid={`result-resign-tp-${tp.moveNumber}`}
                            className="min-h-[30px] px-2.5 py-1 rounded-md border border-[#D97706]/65 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#78350F] text-[11.5px] font-bold leading-snug max-w-full break-words">
                            {tp.displayText}へ
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Feature D: AI Resignation Continuation & Takeover Buttons */}
                  {canOfferAiResignContinue && (
                    <div
                      data-testid="result-resign-continue-actions"
                      className="w-full pt-1.5 border-t border-[#D97706]/35 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleContinueWithoutResign}
                        data-testid="result-continue-no-resign-btn"
                        className="min-h-[38px] px-2.5 py-1 rounded-lg border border-[#047857] bg-[#065F46] hover:bg-[#047857] text-[#ECFDF5] text-xs font-extrabold whitespace-nowrap transition-colors">
                        投了せず続行
                      </button>
                      <button
                        type="button"
                        onClick={handleTakeOverLosingSide}
                        data-testid="result-takeover-losing-btn"
                        className="min-h-[38px] px-2.5 py-1 rounded-lg border border-[#B45309] bg-[#D97706] hover:bg-[#B45309] text-[#FFFBEB] text-xs font-extrabold whitespace-nowrap transition-colors">
                        敗勢側を持って粘る
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Match Summary (AI Spectator) or Score Breakdown (Player vs AI) */}
              {endSummary.isSpectator ? (
                <div className="w-full bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-3 [@media(max-height:450px)]:p-2 text-xs sm:text-sm space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#5C4430]">先手</span>
                    <span className="font-bold text-[#2E2117]">
                      {endSummary.senteLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#5C4430]">後手</span>
                    <span className="font-bold text-[#2E2117]">
                      {endSummary.goteLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-[#DFD2B5] pt-1">
                    <span className="text-[#5C4430]">決着理由</span>
                    <span className="font-bold text-[#2E2117]">
                      {endSummary.reasonLabel}（全{endSummary.moves}手）
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#5C4430]">持ち時間</span>
                    <span className="font-bold text-[#2E2117]">
                      {TIME_CONTROL_LABELS[timeMode]}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="w-full bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-3 [@media(max-height:450px)]:p-2 text-xs sm:text-sm space-y-1">
                  <div className="flex justify-between border-b border-[#DFD2B5] pb-1">
                    <span className="text-[#5C4430]">持ち時間</span>
                    <span className="font-bold text-[#2E2117]">
                      {TIME_CONTROL_LABELS[timeMode]}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5C4430]">
                      基本点（{DIFFICULTY_INFO[difficulty].label}）
                    </span>
                    <span className="font-bold">+{endSummary.breakdown.base}</span>
                  </div>
                  {endSummary.outcome === 'WIN' && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-[#5C4430]">駒戦力ボーナス</span>
                        <span className="font-bold">
                          +{endSummary.breakdown.material}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5C4430]">手数効率ボーナス</span>
                        <span className="font-bold">
                          +{endSummary.breakdown.efficiency}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between border-t border-[#C7B089] pt-1 text-base font-extrabold text-[#BA2B20]">
                    <span>獲得スコア</span>
                    <span>{gameState.score}</span>
                  </div>
                </div>
              )}

              {/* Decisive Turning-Point Summary (勝敗の分かれ目・タップで局面へ) — shared across Player vs AI & AI vs AI */}
              {gameHighlights.length > 0 && (
                <div
                  data-testid="result-highlights-section"
                  className="w-full bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5 [@media(max-height:450px)]:p-2 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span
                      className="text-xs sm:text-[13px] font-extrabold text-[#4A2E14]"
                      style={{fontFamily: THEME.fontSerif}}>
                      勝敗の分かれ目（タップで局面へ）
                    </span>
                    <span className="text-[11.5px] font-bold text-[#5C4430] tabular-nums whitespace-nowrap">
                      要所 {gameHighlights.length}件
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {gameHighlights.map((item) => {
                      const toneCls = getHighlightToneStyles(item.tone);
                      const isResignHighlight = item.label === '投了終局';
                      return (
                        <button
                          key={`${item.ply}-${item.label}`}
                          type="button"
                          onClick={() =>
                            jumpToPlyWithPreview(item.ply, {
                              closeModals: true,
                              soundOverride: 'wood',
                            })
                          }
                          data-testid={
                            isResignHighlight
                              ? 'result-highlight-item-resign'
                              : `result-highlight-item-${item.ply}`
                          }
                          title={
                            item.customSummary
                              ? `${item.customSummary}${item.detail ? `（${item.detail}）` : ''}の局面へ移動`
                              : `${item.ply}手目 ${item.notation}（${item.label}${item.detail ? `・${item.detail}` : ''}）の局面へ移動`
                          }
                          className={`w-full min-h-[40px] [@media(max-height:450px)]:min-h-[34px] px-2.5 py-1.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-left transition-colors ${toneCls.row}`}>
                          {item.customSummary ? (
                            <div className="min-w-0 flex flex-col">
                              <span
                                className="text-[12.5px] sm:text-[13px] font-extrabold text-[#1D140D] break-words leading-snug"
                                style={{fontFamily: THEME.fontSerif}}>
                                {item.customSummary}
                              </span>
                              {item.detail && (
                                <span className="text-[11.5px] font-bold text-[#78350F] break-words leading-snug">
                                  {item.detail}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[11.5px] font-extrabold text-[#5C3A1E] tabular-nums whitespace-nowrap shrink-0 w-[48px]">
                                {item.ply}手目
                              </span>
                              <div className="min-w-0 flex flex-col">
                                <span
                                  className="text-[13px] sm:text-sm font-extrabold text-[#1D140D] truncate leading-tight"
                                  style={{fontFamily: THEME.fontSerif}}>
                                  {item.notation}
                                </span>
                                {item.detail && (
                                  <span className="text-[11.5px] font-bold text-[#9A3412] break-words leading-snug">
                                    {item.detail}
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap ${toneCls.pill}`}>
                              {item.badgeLabel ?? item.label}
                            </span>
                            <span className="text-[11.5px] font-extrabold text-[#5C3A1E] whitespace-nowrap">
                              局面へ →
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Restore original saved resignation snapshot button (after finishing a continued game) */}
              {savedResignSnapshot !== null && (
                <button
                  type="button"
                  onClick={handleRestoreResignSnapshot}
                  data-testid="result-restore-resign-btn"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#92400E] hover:bg-[#78350F] border border-[#FCD34D] text-[#FEF9C3] font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow transition-colors">
                  <ArrowLeft size={16} className="shrink-0" />
                  <span>
                    投了局面・結果へ戻る（{savedResignSnapshot.resignPly}手目）
                  </span>
                </button>
              )}

              {/* 2x2 Action Grid: Rematch, View Final Board, Kifu, Settings/Title */}
              <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
                <button
                  onClick={
                    gameState.status === 'VICTORY' ? resetGame : initGame
                  }
                  autoFocus
                  data-testid="start-button"
                  className="min-h-[48px] px-3 py-2 rounded-xl bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] font-extrabold text-sm flex items-center justify-center gap-1.5 shadow transition-colors">
                  <RotateCw size={17} />
                  {endSummary.isSpectator ? 'もう一局観戦' : 'もう一局'}
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsResultModalOpen(false);
                  }}
                  data-testid="view-board-button"
                  className="min-h-[48px] px-3 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border-2 border-[#8D5B2B] text-[#1D140D] font-extrabold text-sm flex items-center justify-center gap-1.5 transition-colors">
                  <ArrowLeft size={17} />
                  盤面を見る
                </button>
                <button
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsKifuOpen(true);
                  }}
                  className="min-h-[48px] px-2.5 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#2E2117] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                  <Info size={15} />
                  棋譜（全{endSummary.moves}手）
                </button>
                <button
                  onClick={handleQuitToMenu}
                  className="min-h-[48px] px-2.5 py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#1D140D] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                  <Home size={16} />
                  {endSummary.isSpectator ? 'タイトルへ' : '設定・タイトルへ'}
                </button>
              </div>
            </div>
          </div>
        </MenuOverlay>
      )}

      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        onPlayClick={() => gameAudio.playCrispClick()}
      />
    </div>
  );
}
