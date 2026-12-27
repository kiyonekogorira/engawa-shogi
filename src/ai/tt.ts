// 縁側将棋 AI モジュール: src/ai/tt.ts（shogiAI.ts から責務分離）
import {
  AIDefenseTactic,
  AIEngineOptions,
  AIStyle,
  AITacticalFocus,
  AIThinkingMode,
  DEFAULT_AI_ENGINE_OPTIONS,
  Difficulty,
  THINKING_MODE_PROFILE,
} from '../constants';
import {
  BOARD_PIECE_VALUE,
  BasePieceType,
  Board,
  HAND_ORDER,
  HAND_PIECE_VALUE,
  Hands,
  PROMOTED_PIECE_VALUE,
  ShogiMove,
  Side,
  filterSensibleMoves,
  getCaptureValue,
} from '../shogiEngine';
import {
  clampNumber,
  evaluatePosition,
} from './eval';
import type {
  SituationalContext,
} from './eval';
import type {
  KingCommanderDirective,
} from './kingCommander';
import type {
  SearchContext,
} from './search';
/**
 * Principle 1 — Unified Standard Shogi Piece Values (single source of truth in `shogiEngine.ts`):
 *  1. Mate / Hisshi: ±100,000
 *  2. Unpromoted Board: P:100, L:330, N:380, S:520, G:600, B:850, R:1000, K:0
 *  3. Promoted Board:  +P:620, +L:580, +N:590, +S:600, +B:1150, +R:1320
 *  4. Hand Piece:       P:115, L:360, N:420, S:570, G:650, B:940, R:1100
 *  5. King safety & endgame attack/escape-squeeze: phase-scaled up to ±600
 *  6. Combined positional/personality bonuses: strictly clamped within [-380, +380]
 */
export const MATERIAL_BASE: Record<BasePieceType, number> = BOARD_PIECE_VALUE;

export const MATERIAL_PROMOTED: Record<BasePieceType, number> = PROMOTED_PIECE_VALUE;

export const HAND_BONUS: Record<BasePieceType, number> = HAND_PIECE_VALUE;


/**
 * Calibrated SEE thresholds expressed strictly in `captureValue` units
 * (`captureValue(target) = boardValue(target) + handValue(base)`), so thresholds
 * always match `evalAfter - evalBefore` identically and can never go stale:
 *   P=215, L=690, N=800, S=1090, G=1250, B=1790, R=2100, +P=735, +B=2090, +R=2420
 */
export const CAP_PAWN = getCaptureValue('P', false);
       // 215
export const CAP_LANCE = getCaptureValue('L', false);
      // 690
export const CAP_SILVER = getCaptureValue('S', false);
     // 1090
export const CAP_GOLD = getCaptureValue('G', false);
       // 1250
const CAP_BISHOP = getCaptureValue('B', false);
     // 1790
export const CAP_ROOK = getCaptureValue('R', false);
       // 2100

export const FREE_PAWN_SEE_THRESHOLD = Math.round(CAP_PAWN * 0.85);
      // 183 (free P=215)
export const TINY_SEE_TOLERANCE = Math.round(CAP_PAWN * 0.4);
            // 86
export const SMALL_SEE_TOLERANCE = Math.round(CAP_PAWN * 0.55);
          // 118
export const MINOR_KL_HANG_THRESHOLD = Math.round(CAP_LANCE * 0.65);
     // 449 (L=690, N=800, Tokin×G=515, B×G=540)
export const GOLD_SILVER_HANG_THRESHOLD = Math.round(CAP_SILVER * 0.65);
 // 709 (S=1090, G=1250, +P=735)
export const MAJOR_HANG_THRESHOLD = Math.round(CAP_BISHOP * 0.45);
       // 806 (B=1790, R=2100, R×G=850)
export const DEFENSE_BLUNDER_THRESHOLD = Math.round(CAP_LANCE * 0.88);
   // 607 (catches free L=690, N=800, S/G/B/R)
export const NULL_MOVE_MAJOR_THRESHOLD = Math.round(CAP_BISHOP * 0.3);
   // 537 (guards B×G=540 & R/B hangs)

const STYLE_DELTA_SCALE = 0.5;

const STYLE_DELTA_CLAMP = 45;

export const KC_AUTONOMY_SCALE = 0.5;

export const KC_AUTONOMY_CLAMP = 55;

export const COMBINED_PREF_CAP = 95;
 // Strictly < PAWN (100cp)
export const NEAR_EQUAL_STYLE_GATE = 120;

export const MAX_STYLE_PAWN_LAG = 95;

/** フェーズ3 (R3-2): piece_autonomy 専用の互角帯ゲート（上限 50cp 未満）。
 * 探索スコアが最善からこの幅を超える手は、格言や好みの正の加点では絶対に選ばない。 */
export const PIECE_AUTONOMY_EQUAL_BAND = 40;

/** フェーズ6 (R6-1): 初級（beginner）用の緩やかな互角帯。
 * 学びUI（定跡名・知恵帳・見送り理由）は残しつつ、中級との強さの階段を明確にする。 */
export const PIECE_AUTONOMY_BEGINNER_EQUAL_BAND = 65;


export const POSITIONAL_PERSONALITY_CLAMP = 380;

export const KING_ENDGAME_MAX_CLAMP = 600;


/**
 * Fix 1: Prunes senseless unpromoted Rook (`飛`), Bishop (`角`), and Pawn (`歩`) moves
 * for AI move selection & search whenever the equivalent legal promotion move (`龍`・`馬`・`と`)
 * exists in `moves`. Delegates to shared `filterSensibleMoves` in `shogiEngine.ts`.
 */
export function filterSensibleAiMoves(
  _board: Board,
  moves: ShogiMove[],
): ShogiMove[] {
  return filterSensibleMoves(moves);
}


interface StyleWeights {
  castle: number;
  attack: number;
  majorActivity: number;
  handEndgame: number;
  kingExposurePenalty: number;
  tsumeroBonus: number;
}


export const STYLE_WEIGHTS: Record<AIStyle, StyleWeights> = {
  balanced: {
    castle: 1.0,
    attack: 1.0,
    majorActivity: 1.0,
    handEndgame: 1.0,
    kingExposurePenalty: 1.0,
    tsumeroBonus: 260,
  },
  ibisha_attack: {
    castle: 0.85,
    attack: 1.48,
    majorActivity: 1.32,
    handEndgame: 1.25,
    kingExposurePenalty: 0.88,
    tsumeroBonus: 420,
  },
  furibisha_sabaki: {
    castle: 1.32,
    attack: 1.08,
    majorActivity: 1.42,
    handEndgame: 1.12,
    kingExposurePenalty: 1.15,
    tsumeroBonus: 340,
  },
  defense_focus: {
    castle: 1.28,
    attack: 0.9,
    majorActivity: 0.95,
    handEndgame: 0.98,
    kingExposurePenalty: 1.25,
    tsumeroBonus: 210,
  },
};


interface TacticalBiasWeights {
  attackMul: number;
  defenseMul: number;
  castleTemplateMul: number;
  kingDepthCohesionMul: number;
  promotedConvMul: number;
  escapeRestrictMul: number;
  dropNearKingMul: number;
  tsumeroBonusMul: number;
  campDropHoleMul: number;
  kingEscapeMobilityMul: number;
  checkOrderBonus: number;
  rootCheckBonus: number;
  earlyAttackPenalty: number;
  counterTsumeroDefenseBonus: number;
}


export const TACTICAL_BIAS_WEIGHTS: Record<AITacticalFocus, TacticalBiasWeights> = {
  balanced: {
    attackMul: 1.0,
    defenseMul: 1.0,
    castleTemplateMul: 1.0,
    kingDepthCohesionMul: 1.0,
    promotedConvMul: 1.0,
    escapeRestrictMul: 1.0,
    dropNearKingMul: 1.0,
    tsumeroBonusMul: 1.0,
    campDropHoleMul: 1.0,
    kingEscapeMobilityMul: 1.0,
    checkOrderBonus: 0,
    rootCheckBonus: 0,
    earlyAttackPenalty: 0,
    counterTsumeroDefenseBonus: 0,
  },
  attack_race: {
    attackMul: 1.28,
    defenseMul: 0.86,
    castleTemplateMul: 0.9,
    kingDepthCohesionMul: 0.92,
    promotedConvMul: 1.22,
    escapeRestrictMul: 1.32,
    dropNearKingMul: 1.32,
    tsumeroBonusMul: 1.35,
    campDropHoleMul: 0.92,
    kingEscapeMobilityMul: 0.95,
    checkOrderBonus: 950,
    rootCheckBonus: 18,
    earlyAttackPenalty: 0,
    counterTsumeroDefenseBonus: 900,
  },
  castle_first: {
    attackMul: 0.95,
    defenseMul: 1.18,
    castleTemplateMul: 1.45,
    kingDepthCohesionMul: 1.38,
    promotedConvMul: 1.0,
    escapeRestrictMul: 1.0,
    dropNearKingMul: 1.0,
    tsumeroBonusMul: 1.0,
    campDropHoleMul: 1.15,
    kingEscapeMobilityMul: 1.05,
    checkOrderBonus: 0,
    rootCheckBonus: 0,
    earlyAttackPenalty: 38,
    counterTsumeroDefenseBonus: 0,
  },
  tenacious_defense: {
    attackMul: 0.94,
    defenseMul: 1.35,
    castleTemplateMul: 1.15,
    kingDepthCohesionMul: 1.25,
    promotedConvMul: 1.0,
    escapeRestrictMul: 1.0,
    dropNearKingMul: 1.0,
    tsumeroBonusMul: 1.0,
    campDropHoleMul: 1.42,
    kingEscapeMobilityMul: 1.45,
    checkOrderBonus: 0,
    rootCheckBonus: 0,
    earlyAttackPenalty: 0,
    counterTsumeroDefenseBonus: 1400,
  },
};


export function isCommanderThinkingMode(mode: AIThinkingMode): boolean {
  return THINKING_MODE_PROFILE[mode].useCommander;
}


export function isPieceAutonomyThinkingMode(mode: AIThinkingMode): boolean {
  return mode === 'piece_autonomy';
}


export function resolveAIOptions(
  partial?: Partial<AIEngineOptions>,
): AIEngineOptions {
  return {
    style: partial?.style ?? DEFAULT_AI_ENGINE_OPTIONS.style,
    defenseTactic:
      partial?.defenseTactic ?? DEFAULT_AI_ENGINE_OPTIONS.defenseTactic,
    tacticalBias:
      partial?.tacticalBias ?? DEFAULT_AI_ENGINE_OPTIONS.tacticalBias,
    thinkingMode:
      partial?.thinkingMode ?? DEFAULT_AI_ENGINE_OPTIONS.thinkingMode,
    useOpeningBook:
      partial?.useOpeningBook ?? DEFAULT_AI_ENGINE_OPTIONS.useOpeningBook,
    useEnhancedSearch:
      partial?.useEnhancedSearch ?? DEFAULT_AI_ENGINE_OPTIONS.useEnhancedSearch,
    useEndgameSpecialty:
      partial?.useEndgameSpecialty ??
      DEFAULT_AI_ENGINE_OPTIONS.useEndgameSpecialty,
    thinkMode: partial?.thinkMode ?? DEFAULT_AI_ENGINE_OPTIONS.thinkMode,
  };
}


export function resolveTargetCastle(
  style: AIStyle,
  defenseTactic: AIDefenseTactic,
): AIDefenseTactic {
  if (defenseTactic !== 'auto') return defenseTactic;
  if (style === 'furibisha_sabaki') return 'mino';
  if (style === 'ibisha_attack') return 'yagura';
  if (style === 'defense_focus') return 'anaguma';
  return 'auto';
}


// ============================================================================
// FAST DETERMINISTIC ZOBRIST HASHING & BOUNDED TRANSPOSITION TABLE
// ============================================================================

export const PIECE_INDEX: Record<BasePieceType, number> = {
  K: 0,
  R: 1,
  B: 2,
  G: 3,
  S: 4,
  N: 5,
  L: 6,
  P: 7,
};


function createSeededPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}


const zobristRand = createSeededPrng(0x5a7f31c9);


// 81 squares * 32 piece states (side: 2, promoted: 2, type: 8)
const Z_BOARD_LO = new Uint32Array(81 * 32);

const Z_BOARD_HI = new Uint32Array(81 * 32);

for (let i = 0; i < Z_BOARD_LO.length; i++) {
  Z_BOARD_LO[i] = zobristRand();
  Z_BOARD_HI[i] = zobristRand() & 0x1fffff; // 21 bits -> 53-bit exact JS integer
}


// 2 sides * 7 hand piece types * 19 counts (0..18)
const Z_HAND_LO = new Uint32Array(2 * 7 * 19);

const Z_HAND_HI = new Uint32Array(2 * 7 * 19);

for (let i = 0; i < Z_HAND_LO.length; i++) {
  Z_HAND_LO[i] = zobristRand();
  Z_HAND_HI[i] = zobristRand() & 0x1fffff;
}


export const Z_TURN_LO = zobristRand();

export const Z_TURN_HI = zobristRand() & 0x1fffff;


// Matches HAND_ORDER = ['R', 'B', 'G', 'S', 'N', 'L', 'P']
const HAND_ORDER_INDEX: Record<Exclude<BasePieceType, 'K'>, number> = {
  R: 0,
  B: 1,
  G: 2,
  S: 3,
  N: 4,
  L: 5,
  P: 6,
};


export function combineHash(lo: number, hi: number): number {
  return (hi & 0x1fffff) * 4294967296 + (lo >>> 0);
}


export function computeFastHashPair(
  board: Board,
  hands: Hands,
  side: Side,
): {lo: number; hi: number} {
  let lo = 0;
  let hi = 0;

  if (side === 'GOTE') {
    lo ^= Z_TURN_LO;
    hi ^= Z_TURN_HI;
  }

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p) continue;
      const sideBit = p.side === 'GOTE' ? 16 : 0;
      const promoBit = p.promoted ? 8 : 0;
      const idx = (r * 9 + c) * 32 + sideBit + promoBit + PIECE_INDEX[p.type];
      lo ^= Z_BOARD_LO[idx];
      hi ^= Z_BOARD_HI[idx];
    }
  }

  for (let hiIdx = 0; hiIdx < HAND_ORDER.length; hiIdx++) {
    const hType = HAND_ORDER[hiIdx];
    const sCnt = Math.min(18, hands.SENTE[hType]);
    if (sCnt > 0) {
      const idx = hiIdx * 19 + sCnt;
      lo ^= Z_HAND_LO[idx];
      hi ^= Z_HAND_HI[idx];
    }
    const gCnt = Math.min(18, hands.GOTE[hType]);
    if (gCnt > 0) {
      const idx = (7 + hiIdx) * 19 + gCnt;
      lo ^= Z_HAND_LO[idx];
      hi ^= Z_HAND_HI[idx];
    }
  }

  return {lo, hi};
}


/**
 * O(1) incremental Zobrist XOR update matching `computeFastHashPair` bit-for-bit.
 * MUST be called strictly BEFORE `makeMoveInPlace` on the same `(board, hands)`.
 */
export function updateHashForMove(
  ctx: SearchContext,
  board: Board,
  hands: Hands,
  move: ShogiMove,
  side: Side,
): void {
  let lo = ctx.hashLo ^ Z_TURN_LO;
  let hi = ctx.hashHi ^ Z_TURN_HI;
  const sideBit = side === 'GOTE' ? 16 : 0;
  const oppSideBit = side === 'GOTE' ? 0 : 16;
  const handSideOffset = side === 'GOTE' ? 7 : 0;

  if (move.isDrop) {
    const hType = move.pieceType as Exclude<BasePieceType, 'K'>;
    const hiIdx = HAND_ORDER_INDEX[hType];
    const oldCnt = Math.min(18, hands[side][hType]);
    const newCnt = Math.max(0, oldCnt - 1);
    if (oldCnt > 0) {
      const oi = (handSideOffset + hiIdx) * 19 + oldCnt;
      lo ^= Z_HAND_LO[oi];
      hi ^= Z_HAND_HI[oi];
    }
    if (newCnt > 0) {
      const ni = (handSideOffset + hiIdx) * 19 + newCnt;
      lo ^= Z_HAND_LO[ni];
      hi ^= Z_HAND_HI[ni];
    }
    const bIdx =
      (move.toRow * 9 + move.toCol) * 32 + sideBit + PIECE_INDEX[hType];
    lo ^= Z_BOARD_LO[bIdx];
    hi ^= Z_BOARD_HI[bIdx];
  } else {
    const fromR = move.fromRow!;
    const fromC = move.fromCol!;
    const toR = move.toRow;
    const toC = move.toCol;
    const moving = board[fromR][fromC]!;
    const pIdx = PIECE_INDEX[moving.type];
    const oldPromoBit = moving.promoted ? 8 : 0;
    const newPromoBit = moving.promoted || move.promote ? 8 : 0;

    const fromIdx = (fromR * 9 + fromC) * 32 + sideBit + oldPromoBit + pIdx;
    lo ^= Z_BOARD_LO[fromIdx];
    hi ^= Z_BOARD_HI[fromIdx];

    const captured = board[toR][toC];
    if (captured) {
      const capPromoBit = captured.promoted ? 8 : 0;
      const capIdx =
        (toR * 9 + toC) * 32 +
        oppSideBit +
        capPromoBit +
        PIECE_INDEX[captured.type];
      lo ^= Z_BOARD_LO[capIdx];
      hi ^= Z_BOARD_HI[capIdx];
      if (captured.type !== 'K') {
        const capHType = captured.type as Exclude<BasePieceType, 'K'>;
        const hiIdx = HAND_ORDER_INDEX[capHType];
        const oldCnt = Math.min(18, hands[side][capHType]);
        const newCnt = Math.min(18, oldCnt + 1);
        if (oldCnt > 0) {
          const oi = (handSideOffset + hiIdx) * 19 + oldCnt;
          lo ^= Z_HAND_LO[oi];
          hi ^= Z_HAND_HI[oi];
        }
        if (newCnt > 0) {
          const ni = (handSideOffset + hiIdx) * 19 + newCnt;
          lo ^= Z_HAND_LO[ni];
          hi ^= Z_HAND_HI[ni];
        }
      }
    }

    const toIdx = (toR * 9 + toC) * 32 + sideBit + newPromoBit + pIdx;
    lo ^= Z_BOARD_LO[toIdx];
    hi ^= Z_BOARD_HI[toIdx];
  }

  ctx.hashLo = lo;
  ctx.hashHi = hi;
}


export const MATE_SCORE = 100000;

export const MATE_BOUND = 90000;

export const MATE_SCORE_GUARD = 10000;

export const SEVERE_ISOLATED_CLAMP = 900;


export type TTFlag = 'EXACT' | 'LOWER' | 'UPPER';


export interface TTEntry {
  depth: number;
  score: number; // Side-to-move-relative Negamax score with ply-independent mate distance
  flag: TTFlag;
  bestMoveKey: string | null;
  gen: number;
}


// Persistent, perspective- & policy-independent Transposition Tables:
// Partitioned ONLY by the 2-bit symmetric eval profile (`useEndgameSpecialty`, `beginner vs mid/hard`).
// NEVER wiped on turn changes (`SENTE <-> GOTE`), style changes, or consecutive moves!
const MAX_TT_ENTRIES = 131072;

export const ttTables: [
  Map<number, TTEntry>,
  Map<number, TTEntry>,
  Map<number, TTEntry>,
  Map<number, TTEntry>,
] = [new Map(), new Map(), new Map(), new Map()];

let ttGeneration = 0;


const SYMMETRIC_SPECIALTY_OPTS: AIEngineOptions = {
  style: 'balanced',
  defenseTactic: 'auto',
  tacticalBias: 'balanced',
  thinkingMode: 'holistic',
  useOpeningBook: true,
  useEnhancedSearch: true,
  useEndgameSpecialty: true,
  thinkMode: 'deep',
};


const SYMMETRIC_BASELINE_OPTS: AIEngineOptions = {
  ...SYMMETRIC_SPECIALTY_OPTS,
  useEndgameSpecialty: false,
};


const SYMMETRIC_SITUATIONAL: SituationalContext = {
  gear: 'neutral',
  dynamicAttackMul: 1.0,
  dynamicDefenseMul: 1.0,
  difficultyScale: 1.0,
  matDiff: 0,
  safetyDiff: 0,
  mySafety: 50,
  oppSafety: 50,
  oppCloseHandPower: 0,
};


export interface SafetyGateStats {
  majorPenalized: number;
  highValPenalized: number;
  knightLancePenalized: number;
  freePawnPenalized: number;
  top1Changed: boolean;
  replacedTopMoveKey: string | null;
  replacedByMoveKey: string | null;
  replacedScoreDiffCp: number;
  replacedWasTacticalExemptCandidate: boolean;
}


export const createEmptySafetyGateStats = (): SafetyGateStats => ({
  majorPenalized: 0,
  highValPenalized: 0,
  knightLancePenalized: 0,
  freePawnPenalized: 0,
  top1Changed: false,
  replacedTopMoveKey: null,
  replacedByMoveKey: null,
  replacedScoreDiffCp: 0,
  replacedWasTacticalExemptCandidate: false,
});


let lastSearchStats: {
  completedDepth: number;
  nodes: number;
  ttHits: number;
  ttSize: number;
  ttGeneration: number;
  evalProfileId: number;
  safetyGate: SafetyGateStats;
} = {
  completedDepth: 0,
  nodes: 0,
  ttHits: 0,
  ttSize: 0,
  ttGeneration: 0,
  evalProfileId: 0,
  safetyGate: createEmptySafetyGateStats(),
};


export function getLastSearchStats(): Readonly<typeof lastSearchStats> {
  return lastSearchStats;
}


export function getTTProfileId(
  difficulty: Difficulty,
  useEndgameSpecialty: boolean,
): 0 | 1 | 2 | 3 {
  return (((useEndgameSpecialty ? 2 : 0) |
    (difficulty === 'beginner' ? 0 : 1)) as 0 | 1 | 2 | 3);
}


/**
 * Advances TT generation counter and returns the persistent profile table WITHOUT wiping entries.
 * Only prunes stale/shallow entries if the bounded capacity (`MAX_TT_ENTRIES`) is reached.
 */
export function prepareTTForSearch(
  difficulty: Difficulty,
  useEndgameSpecialty: boolean,
): Map<number, TTEntry> {
  ttGeneration = (ttGeneration + 1) & 0x7fffffff;
  if (ttGeneration === 0) ttGeneration = 1;
  const profileId = getTTProfileId(difficulty, useEndgameSpecialty);
  const table = ttTables[profileId];

  if (table.size >= MAX_TT_ENTRIES) {
    pruneTTTable(table, Math.floor(MAX_TT_ENTRIES * 0.2));
  }
  return table;
}


function pruneTTTable(table: Map<number, TTEntry>, targetDelete: number): void {
  let removed = 0;
  // Pass 1: evict stale entries from older generations (depth <= 2 first)
  for (const [k, entry] of table.entries()) {
    if (entry.gen !== ttGeneration && entry.depth <= 2) {
      table.delete(k);
      removed += 1;
      if (removed >= targetDelete) return;
    }
  }
  // Pass 2: evict any older-generation entries
  for (const [k, entry] of table.entries()) {
    if (entry.gen !== ttGeneration) {
      table.delete(k);
      removed += 1;
      if (removed >= targetDelete) return;
    }
  }
  // Pass 3: fallback FIFO eviction to strictly bound memory
  for (const k of table.keys()) {
    table.delete(k);
    removed += 1;
    if (removed >= targetDelete) return;
  }
}


function scoreToTT(score: number, ply: number): number {
  if (score > MATE_BOUND) return score + ply;
  if (score < -MATE_BOUND) return score - ply;
  return score;
}


export function scoreFromTT(ttScore: number, ply: number): number {
  if (ttScore > MATE_BOUND) return ttScore - ply;
  if (ttScore < -MATE_BOUND) return ttScore + ply;
  return ttScore;
}


/**
 * Depth-preferred + generation/age TT replacement:
 * - Always stores on empty slot
 * - Replaces stale-generation entries when `depth >= existing.depth - 1`
 * - Replaces same-generation entries when `depth >= existing.depth`, or when upgrading to `EXACT`
 */
export function storeTT(
  table: Map<number, TTEntry>,
  hash: number,
  depth: number,
  score: number,
  ply: number,
  flag: TTFlag,
  bestMoveKey: string | null,
): void {
  const existing = table.get(hash);
  if (existing) {
    const isStale = existing.gen !== ttGeneration;
    const shouldReplace = isStale
      ? depth >= existing.depth - 1 ||
        (flag === 'EXACT' && existing.flag !== 'EXACT')
      : depth > existing.depth ||
        (depth === existing.depth &&
          (flag === 'EXACT' || existing.flag !== 'EXACT'));
    if (!shouldReplace) {
      if (!existing.bestMoveKey && bestMoveKey) {
        existing.bestMoveKey = bestMoveKey;
      }
      return;
    }
  } else if (table.size >= MAX_TT_ENTRIES) {
    pruneTTTable(table, Math.floor(MAX_TT_ENTRIES * 0.15));
  }

  table.set(hash, {
    depth,
    score: scoreToTT(score, ply),
    flag,
    bestMoveKey: bestMoveKey ?? existing?.bestMoveKey ?? null,
    gen: ttGeneration,
  });
}


/**
 * Pure, symmetric, perspective- & policy-independent evaluation for shared-TT Negamax search.
 * Always scores strictly from `sideToMove`'s point of view so TT entries are 100% reusable
 * across SENTE <-> GOTE turns and consecutive plies!
 */
export function evaluateSymmetric(
  board: Board,
  hands: Hands,
  sideToMove: Side,
  difficulty: Difficulty,
  useEndgameSpecialty: boolean,
  moveCount: number,
): number {
  const evalDiff: Difficulty = difficulty === 'beginner' ? 'beginner' : 'master';
  const opts = useEndgameSpecialty
    ? SYMMETRIC_SPECIALTY_OPTS
    : SYMMETRIC_BASELINE_OPTS;
  return evaluatePosition(
    board,
    hands,
    sideToMove,
    evalDiff,
    opts,
    sideToMove,
    SYMMETRIC_SITUATIONAL,
    moveCount,
    null,
  );
}


/**
 * Fix ①: Computes pure style/castle/focus/thinkingMode/situational evaluation delta
 * strictly from `perspective = side`'s point of view, matching `sideToMove = opp`,
 * `difficulty`, and `difficultyScale` identically between both calls so ZERO
 * hanging-piece noise or medium-difficulty multiplier mismatch ever leaks into `styleDelta`.
 */
export function computePureStyleDelta(
  sb: Board,
  sh: Hands,
  side: Side,
  opp: Side,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  situational: SituationalContext,
  moveCount: number,
  commanderDirective: KingCommanderDirective | null,
): number {
  const perspScore = evaluatePosition(
    sb,
    sh,
    side,
    difficulty,
    engineOpts,
    opp,
    situational,
    moveCount,
    commanderDirective,
  );
  const symOpts = engineOpts.useEndgameSpecialty
    ? SYMMETRIC_SPECIALTY_OPTS
    : SYMMETRIC_BASELINE_OPTS;
  const matchedSymSituational: SituationalContext = {
    ...SYMMETRIC_SITUATIONAL,
    difficultyScale: situational.difficultyScale,
  };
  const symScore = evaluatePosition(
    sb,
    sh,
    side,
    difficulty,
    symOpts,
    opp,
    matchedSymSituational,
    moveCount,
    null,
  );
  return clampNumber(
    Math.round((perspScore - symScore) * STYLE_DELTA_SCALE),
    -STYLE_DELTA_CLAMP,
    STYLE_DELTA_CLAMP,
  );
}


/**
 * Fix ③ / P3 #10: Wires `STYLE_WEIGHTS[style].tsumeroBonus` and `TACTICAL_BIAS_WEIGHTS[tacticalBias].tsumeroBonusMul`
 * cleanly into search-confirmed Tsumero tie-breakers with dampened multipliers so even
 * `ibisha_attack + attack_race` stays below the 95 ceiling for ordinary tsumero threats,
 * preserving crisp ordering differentiation (1-ply > 3-ply, shrinks > no-shrink, piece > minor drop).
 */
export function computeStyledTsumeroBonus(
  engineOpts: AIEngineOptions,
  threatMatePlies: number | null,
  shrinksEscapes = false,
  isMinorDropWithoutSqueeze = false,
): number {
  const rawStyleRatio =
    STYLE_WEIGHTS[engineOpts.style].tsumeroBonus /
    STYLE_WEIGHTS.balanced.tsumeroBonus;
  const styleRatio = 1 + (rawStyleRatio - 1) * 0.35;
  const rawBiasMul =
    TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias].tsumeroBonusMul;
  const biasMul = 1 + (rawBiasMul - 1) * 0.5;
  let base = threatMatePlies === 1 ? 56 : 46;
  if (shrinksEscapes) base += 8;
  if (isMinorDropWithoutSqueeze) base -= 6;
  return clampNumber(Math.round(base * styleRatio * biasMul), 35, 95);
}

export function getTTGeneration(): number {
  return ttGeneration;
}

export function setLastSearchStats(stats: typeof lastSearchStats): void {
  lastSearchStats = stats;
}

export function setLastSafetyGateStats(safetyGate: SafetyGateStats): void {
  lastSearchStats.safetyGate = safetyGate;
}

