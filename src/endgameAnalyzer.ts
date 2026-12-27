/**
 * Unified Practical Endgame Analyzer & Attack Assist Engine (実戦終盤解析・攻めアシスト).
 *
 * Single source of truth shared by:
 *  - Tier-2 戦況パネル (`analyzeEndgamePosition`)
 *  - Tier-3 攻防アシスト (`analyzeAttackAssist` + `isMateriallySafeDefense`)
 *  - Kifu badges (`[詰み筋]` / `[必至]` / `[詰めろ]` / `[二手すき]`)
 *  - Shogi AI (`shogiAI.ts`: bounded 7-ply mate, practical tsumero/nitesuki validation)
 *
 * Zero circular dependencies: imports strictly from `./shogiEngine`.
 */

import {
  analyzeMateAndTsumero,
  applyMoveRaw,
  Board,
  canPromotePieceType,
  clearDefenseVerifyCache,
  computeHandClosePower,
  computePositionKey,
  countKingSafeEscapes,
  createDefenseVerifyContext,
  DefenseVerifyContext,
  DefenseVerifyOptions,
  DefenseVerifyResult,
  describeMoveReason,
  DescribeMoveReasonExtra,
  evaluateMoveSEE,
  evaluateStandingPieceVulnerability,
  filterSensibleMoves,
  findCheckingSquares,
  findForcedMate,
  findHisshi,
  findKing,
  findOnePlyMate,
  findTsumero,
  formatKifuNotation,
  FULLWIDTH_FILES,
  generateCheckingMoves,
  generateEvasionMoves,
  getLegalMoves,
  getMoveKey,
  getPseudoBoardTargets,
  getSeePieceValue,
  HAND_ORDER,
  Hands,
  hasAnyEvasion,
  hasAnyLegalMove,
  hasUnpromotedPawnInCol,
  inBounds,
  isInCheck,
  isInPromotionZone,
  isSquareAttackedBy,
  isTrueDefenseAgainstTsumero,
  KANJI_RANKS,
  MateTsumeroAnalysis,
  MateTsumeroSearchOptions,
  MoveReasonContext,
  mustPromote,
  NitesukiInfo,
  oppositeSide,
  ShogiMove,
  ShogiState,
  Side,
  SideThreatStatus,
  verifyDefenseMoveAgainstTsumero,
} from './shogiEngine';

export {
  clearDefenseVerifyCache,
  createDefenseVerifyContext,
  describeMoveReason,
  filterSensibleMoves,
  getMoveKey as getDefenseMoveKey,
  isTrueDefenseAgainstTsumero,
  verifyDefenseMoveAgainstTsumero,
};
export type {
  DefenseVerifyContext,
  DefenseVerifyOptions,
  DefenseVerifyResult,
  DescribeMoveReasonExtra,
  MoveReasonContext,
};

export type AttackAssistLevel = 'mate' | 'hisshi' | 'tsumero' | 'nitesuki';
export type UndefendedThreatKind = 'hisshi' | 'tsumero' | 'nitesuki';
export type MatePlyDepth = 1 | 3 | 5 | 7;

/**
 * Formats an explicit origin -> destination Shogi coordinate route matching official Kifu coordinates
 * (`９〜１` / `一〜九`):
 * - Drop from hand: `駒台→２二`
 * - Board move: `３三→２二` (appends `成` when promoted: `３三→２二成`)
 */
export function formatMoveRoute(move: ShogiMove): string {
  const dest = `${FULLWIDTH_FILES[move.toCol]}${KANJI_RANKS[move.toRow]}`;
  if (move.isDrop) {
    return `駒台→${dest}`;
  }
  if (move.fromRow === undefined || move.fromCol === undefined) {
    return dest;
  }
  const origin = `${FULLWIDTH_FILES[move.fromCol]}${KANJI_RANKS[move.fromRow]}`;
  return `${origin}→${dest}${move.promote ? '成' : ''}`;
}

export interface AttackCandidate {
  move: ShogiMove;
  moveKey: string;
  level: AttackAssistLevel;
  kifuLabel: string;
  /** Official Kifu notation (e.g. `▲２二金` / `△８八銀成`). */
  notation: string;
  /** Concise origin -> destination coordinate route (e.g. `３三→２二` or `駒台→２二`). */
  route: string;
  badgeLabel: string;
  categoryLabel: string;
  /** Concise Shogi-authentic one-phrase reason label explaining why this move is good. */
  reason: string;
  matePlies: MatePlyDepth | null;
  /** Follow-up move delivered if the opponent does not defend (populated for nitesuki, tsumero & hisshi). */
  followUpMove?: ShogiMove;
  followUpKifuLabel?: string;
  followUpNotation?: string;
  followUpRoute?: string;
  followUpMatePlies?: MatePlyDepth | null;
  /** Concise 1-line PV continuation summary (e.g. `手順：▲９四銀打→△同桂→▲同金…（7手詰）` or `放置なら ▲９四銀打 まで1手詰`). */
  followUpLine?: string;
  /** Explicit human-readable threat line. */
  displayLine?: string;
  score: number;
}

export type AttackAssistCandidate = AttackCandidate;

export interface AttackAssistResult {
  active: boolean;
  attackerSide: Side;
  defenderSide: Side;
  level: AttackAssistLevel;
  levelLabel: string;
  /** True when `attackerSide` is NOT currently to move (shows what happens if opponent does not defend). */
  isUndefendedThreat: boolean;
  /** When `isUndefendedThreat` is true, indicates whether the attacker holds 必至, 詰めろ中, or 二手すき. */
  threatKind?: UndefendedThreatKind;
  candidates: AttackCandidate[];
  /** Verified Hisshi candidates collected during active-turn scan (for single-brain AI consumption). */
  hisshiMoves?: AttackCandidate[];
  /** Verified 4-condition practical Tsumero candidates collected during active-turn scan. */
  tsumeroMoves?: AttackCandidate[];
  /** Verified 4-condition practical Nitesuki candidates collected during active-turn scan. */
  nitesukiMoves?: AttackCandidate[];
  /** Maps canonical moveKey -> verified AttackAssistLevel for board destination markers. */
  attackMoveMap: Map<string, AttackAssistLevel>;
  timedOut: boolean;
}

export interface SharedDefenseCandidate {
  move: ShogiMove;
  moveKey: string;
  safety: 'tsumero_nogare' | 'safe';
  category: string | null;
  evalScore: number;
  counterThreatPlies: 1 | 3 | null;
}

/**
 * Single-Brain Unified Tactical Analysis (`PositionEndgameAnalysis`).
 * Extends `MateTsumeroAnalysis` for 100% backwards compatibility while exposing:
 *  - Exact symmetric remaining mate plies (`matePlies`, `threatMatePlies`, `mateAttacker`, `mateMove`)
 *    on BOTH attacker turns and defender-in-check turns,
 *  - Pre-verified attacking candidates (`hisshiMoves`, `tsumeroMoves`, `nitesukiMoves`),
 *  - Pre-verified defending candidates (`counterAttackDefenseMoves`, `safeDefenseMoves`, sorted safest first).
 */
export interface PositionEndgameAnalysis extends MateTsumeroAnalysis {
  /** Exact remaining forced-mate plies (symmetric across attacker & defender-in-check turns). */
  matePlies: number | null;
  /** Exact threatened mate plies facing side-to-move (check-no-escape / hisshi / tsumero / nitesuki). */
  threatMatePlies: number | null;
  /** Attacking side currently holding a proven forced mate, if any. */
  mateAttacker: Side | null;
  /** Forced-mate first move for side-to-move, if any. */
  mateMove: ShogiMove | null;
  /** Verified Hisshi attacking candidates for side-to-move (when active-turn Attack Assist ran). */
  hisshiMoves?: AttackCandidate[];
  /** Verified 4-condition practical Tsumero attacking candidates for side-to-move. */
  tsumeroMoves?: AttackCandidate[];
  /** Verified 4-condition practical Nitesuki attacking candidates for side-to-move. */
  nitesukiMoves?: AttackCandidate[];
  /** Cached active-turn Attack Assist result attached to this analysis, if computed. */
  attackAssist?: AttackAssistResult | null;
  /** Verified ★ 逆転の攻防 (`tsumero_nogare`) defense moves for side-to-move, sorted best first. */
  counterAttackDefenseMoves?: SharedDefenseCandidate[];
  /** Verified ○ 防げる手 (`safe`) defense moves for side-to-move, sorted safest first. */
  safeDefenseMoves?: SharedDefenseCandidate[];
  /** Whether defense assist was active for side-to-move on this position. */
  defenseActive?: boolean;
  /** Total verified safe defenses (including counter-attack defenses) when Defense Assist ran. */
  defenseTotalSafeMoves?: number;
  /** True if ANY sub-analyzer hit its deterministic node budget or safety ceiling. */
  timedOut?: boolean;
  /** True if hisshi verification timed out / hit node budget. */
  hisshiTimedOut?: boolean;
  /** True if tsumero search or practical tsumero validation timed out / hit node budget. */
  tsumeroTimedOut?: boolean;
  /** True if practical nitesuki detection timed out / hit node budget. */
  nitesukiTimedOut?: boolean;
  /** True if forced mate search (1-5 ply, bounded 7-ply, or evasion proof) timed out / hit node budget. */
  mateTimedOut?: boolean;
}

export interface AnalyzeAttackAssistOptions {
  /** Existing Mate/Tsumero analysis for the current position (speeds up detection & proximity check). */
  knownAnalysis?: MateTsumeroAnalysis | null;
  /**
   * Side currently to move in the real game state.
   * When `currentTurn !== undefined && currentTurn !== attackerSide`, computes
   * non-turn undefended threat lines (`放置時の狙い筋`) for `必至` / `詰めろ中` / `二手すき`.
   */
  currentTurn?: Side;
  /** Time budget in ms (defaults to 34ms; lower in AI vs AI fast mode). */
  budgetMs?: number;
  /** Force analysis even when no pieces are immediately near enemy King. */
  skipProximityGate?: boolean;
}

export interface EndgamePositionOptions extends MateTsumeroSearchOptions {
  /** Time cap for bounded 7-ply mate check in UI / Kifu (default 15ms). */
  sevenPlyMaxTimeMs?: number;
  /** Node cap for bounded 7-ply mate check in UI / Kifu (default 850). */
  sevenPlyMaxNodes?: number;
  /** Skip bounded 7-ply mate check if caller wants ultra-minimal cost. */
  skipSevenPly?: boolean;
  /**
   * Optional move that produced `state` (e.g., `snap.lastMove` during post-move Kifu analysis).
   * When provided, `findPracticalNitesuki` requires a genuine causal link between `lastMove`
   * and the identified `nitesuki` threat before flagging a new `二手すき`.
   * Leave `undefined` for AI move-evaluation queries that should evaluate the board freely.
   */
  lastMove?: ShogiMove | null;
  /** Deterministic node budget for practical tsumero validation (default 4800). */
  practicalTsumeroMaxNodes?: number;
  /** Deterministic node budget for practical nitesuki detection (default 6000). */
  nitesukiMaxNodes?: number;
}

const MAX_ATTACK_CACHE_ENTRIES = 128;
const attackAssistCache = new Map<string, AttackAssistResult | null>();

export function clearAttackAssistCache(): void {
  attackAssistCache.clear();
}

function getCachedAttackAssist(
  key: string,
): AttackAssistResult | null | undefined {
  if (!attackAssistCache.has(key)) return undefined;
  const val = attackAssistCache.get(key) ?? null;
  attackAssistCache.delete(key);
  attackAssistCache.set(key, val);
  return val;
}

function setCachedAttackAssist(
  key: string,
  val: AttackAssistResult | null,
): void {
  if (attackAssistCache.has(key)) {
    attackAssistCache.delete(key);
  } else if (attackAssistCache.size >= MAX_ATTACK_CACHE_ENTRIES) {
    const oldest = attackAssistCache.keys().next().value;
    if (oldest !== undefined) {
      attackAssistCache.delete(oldest);
    }
  }
  attackAssistCache.set(key, val);
}

export function getAttackLevelLabel(
  level: AttackAssistLevel,
  matePlies?: MatePlyDepth | null,
): string {
  switch (level) {
    case 'mate':
      return matePlies ? `詰み手順の初手（${matePlies}手詰）` : '詰み手順の初手';
    case 'hisshi':
      return '必至の決め手';
    case 'tsumero':
      return '詰めろをかける手';
    case 'nitesuki':
    default:
      return '二手すき（詰めろ狙い）';
  }
}

export function getAttackMarkerSymbol(level: AttackAssistLevel): string {
  switch (level) {
    case 'mate':
      return '詰';
    case 'hisshi':
      return '必';
    case 'tsumero':
      return '迫';
    case 'nitesuki':
    default:
      return '狙';
  }
}

export function attackLevelRank(
  level: AttackAssistLevel | null | undefined,
): number {
  if (level === 'mate') return 4;
  if (level === 'hisshi') return 3;
  if (level === 'tsumero') return 2;
  if (level === 'nitesuki') return 1;
  return 0;
}

function createCleanState(
  board: Board,
  hands: Hands,
  turn: Side,
  lastMove: ShogiMove | null = null,
): ShogiState {
  return {
    board,
    hands,
    turn,
    moveCount: 0,
    lastMove,
    kifu: [],
    history: [],
    resolution: {type: 'ONGOING'},
  };
}

// ============================================================================
// SHARED BOUNDED 7-PLY MATE SOLVER (`軽量7手詰チェック・限定探索` + PV抽出)
// Shared 100% by AI (`shogiAI.ts`), Tier-2 戦況パネル, Tier-3 攻防アシスト & Kifu
// ============================================================================

export interface BoundedSevenPlyMateOptions {
  maxNodes?: number;
  maxMs?: number;
  skipTriggerGate?: boolean;
  isCancelled?: () => boolean;
}

export interface BoundedSevenPlyMateResult {
  hasMate: boolean;
  mateInPlies: MatePlyDepth | null;
  attacker: Side;
  firstMove?: ShogiMove;
  /** Exact Principal Variation starting from `firstMove` (up to 7 plies). */
  pv?: ShogiMove[];
  nodesUsed: number;
  timedOut: boolean;
  triggered: boolean;
}

/**
 * Strict endgame trigger gate for bounded 7-ply mate search (O(1), zero allocations):
 * Triggers ONLY in sharp endgame narrow-king positions where:
 *  - Attacker has rich hand ammunition (`handPower >= 2.5`) OR `>= 2` attackers within Chebyshev distance `<= 2` of defender's King,
 *  - AND defender's King has few safe escape squares (`<= 3`) OR is trapped on back 2 ranks / corner.
 */
export function shouldTriggerSevenPlyMate(
  board: Board,
  hands: Hands,
  attacker: Side,
): boolean {
  const defender = oppositeSide(attacker);
  const defKing = findKing(board, defender);
  if (!defKing) return false;

  const handPower = computeHandClosePower(hands[attacker]);
  let attackersNearKing = 0;
  const [kr, kc] = defKing;
  const rMin = Math.max(0, kr - 2);
  const rMax = Math.min(8, kr + 2);
  const cMin = Math.max(0, kc - 2);
  const cMax = Math.min(8, kc + 2);
  for (let rr = rMin; rr <= rMax; rr++) {
    for (let cc = cMin; cc <= cMax; cc++) {
      const p = board[rr][cc];
      if (p && p.side === attacker && p.type !== 'K') {
        attackersNearKing += 1;
      }
    }
  }

  const hasAttackerSharpness = handPower >= 2.5 || attackersNearKing >= 2;
  if (!hasAttackerSharpness) return false;

  const safeEscapes = countKingSafeEscapes(board, defender);
  const defRelRow = defender === 'SENTE' ? kr : 8 - kr;
  const isCornerOrBackTwo =
    defRelRow >= 7 && (kc <= 2 || kc >= 6 || safeEscapes <= 4);

  return safeEscapes <= 3 || isCornerOrBackTwo;
}

/**
 * Prunes redundant futile interposition drops (`無駄合`) on defender's evasion list.
 */
function pruneFutileInterpositionsForSevenPly(
  board: Board,
  defender: Side,
  evasions: ShogiMove[],
): ShogiMove[] {
  if (evasions.length <= 2) return evasions;
  const defKing = findKing(board, defender);
  if (!defKing) return evasions;
  const attacker = oppositeSide(defender);
  const checkers = findCheckingSquares(board, defKing[0], defKing[1], attacker);
  if (checkers.length !== 1) return evasions;

  const bestUndefDropBySq = new Map<number, {move: ShogiMove; val: number}>();
  const kept: ShogiMove[] = [];

  for (let i = 0; i < evasions.length; i++) {
    const ev = evasions[i];
    if (!ev.isDrop) {
      kept.push(ev);
      continue;
    }
    const isDefended = isSquareAttackedBy(board, ev.toRow, ev.toCol, defender);
    if (isDefended) {
      kept.push(ev);
      continue;
    }
    const sqIdx = ev.toRow * 9 + ev.toCol;
    const val = getSeePieceValue(ev.pieceType, false);
    const prev = bestUndefDropBySq.get(sqIdx);
    if (!prev || val < prev.val) {
      bestUndefDropBySq.set(sqIdx, {move: ev, val});
    }
  }

  for (const item of bestUndefDropBySq.values()) {
    kept.push(item.move);
  }
  return kept;
}

/**
 * Picks the most natural representative defender evasion for human-readable PV display
 * (preferring direct capture of checking piece `同○○` > King escape > board block > drop).
 */
function pickRepresentativeEvasion(
  evasions: ShogiMove[],
  checkingMove: ShogiMove,
): ShogiMove {
  let best = evasions[0];
  let bestRank = -1;
  for (let i = 0; i < evasions.length; i++) {
    const ev = evasions[i];
    const capturesChecker =
      ev.toRow === checkingMove.toRow && ev.toCol === checkingMove.toCol;
    let rank = 10;
    if (capturesChecker) {
      rank = ev.pieceType === 'K' ? 350 : 400;
    } else if (ev.pieceType === 'K') {
      rank = 250;
    } else if (!ev.isDrop) {
      rank = 150;
    } else {
      rank = 50;
    }
    if (rank > bestRank) {
      bestRank = rank;
      best = ev;
    }
  }
  return best;
}

/**
 * Lightweight, strictly bounded 7-ply forced mate solver (`軽量7手詰チェック・限定探索`).
 * Shared across `shogiAI.ts`, Tier-2 `戦況パネル`, Tier-3 `攻防アシスト`, and Kifu.
 * Captures exact PV on winning lines with zero overhead on non-mating branches.
 */
export function findBoundedSevenPlyMate(
  board: Board,
  hands: Hands,
  attacker: Side,
  options?: BoundedSevenPlyMateOptions,
): BoundedSevenPlyMateResult {
  const maxNodes = options?.maxNodes ?? 1400;
  const maxMs = options?.maxMs ?? 45;
  const isCancelled = options?.isCancelled ?? (() => false);

  if (
    !options?.skipTriggerGate &&
    !shouldTriggerSevenPlyMate(board, hands, attacker)
  ) {
    return {
      hasMate: false,
      mateInPlies: null,
      attacker,
      nodesUsed: 0,
      timedOut: false,
      triggered: false,
    };
  }

  const defender = oppositeSide(attacker);
  const defKing = findKing(board, defender);
  if (!defKing) {
    return {
      hasMate: false,
      mateInPlies: null,
      attacker,
      nodesUsed: 0,
      timedOut: false,
      triggered: true,
    };
  }

  // Fast 1-ply check first
  const onePly = findOnePlyMate(board, hands, attacker);
  if (onePly) {
    return {
      hasMate: true,
      mateInPlies: 1,
      attacker,
      firstMove: onePly,
      pv: [onePly],
      nodesUsed: 1,
      timedOut: false,
      triggered: true,
    };
  }

  const deadline = performance.now() + maxMs;
  let nodes = 0;
  let timedOut = false;
  type Mate7SubRes =
    | {status: 'MATE'; pv: ShogiMove[]}
    | {status: 'NO_MATE'}
    | {status: 'TIMEOUT'};
  const localTT = new Map<string, Mate7SubRes>();

  const checkBudget = (): boolean => {
    nodes += 1;
    if (nodes > maxNodes) {
      timedOut = true;
      return false;
    }
    if ((nodes & 15) === 0 && (isCancelled() || performance.now() > deadline)) {
      timedOut = true;
      return false;
    }
    return true;
  };

  const orderSharpChecks = (
    curBoard: Board,
    curHands: Hands,
    checks: ShogiMove[],
    maxCap: number,
  ): {move: ShogiMove; nb: Board; nh: Hands}[] => {
    const dk = findKing(curBoard, defender);
    if (!dk) return [];
    const [dkr, dkc] = dk;
    const escapesBefore = countKingSafeEscapes(curBoard, defender);
    const items: {move: ShogiMove; nb: Board; nh: Hands; score: number}[] = [];

    for (let i = 0; i < checks.length; i++) {
      const m = checks[i];
      const dist = Math.max(Math.abs(m.toRow - dkr), Math.abs(m.toCol - dkc));
      const {board: nb, hands: nh} = applyMoveRaw(
        curBoard,
        curHands,
        m,
        attacker,
      );

      if (!hasAnyEvasion(nb, nh, defender)) {
        if (m.isDrop && m.pieceType === 'P') continue;
        return [{move: m, nb, nh}];
      }

      const escapesAfter = countKingSafeEscapes(nb, defender);
      let s = 0;
      if (dist === 1) s += 320;
      else if (dist === 2) s += 130;
      if (m.isDrop) {
        if (m.pieceType === 'G' || m.pieceType === 'R' || m.pieceType === 'B') {
          s += dist === 1 ? 240 : 120;
        } else if (m.pieceType === 'S' || m.pieceType === 'N') {
          s += 190;
        } else if (m.pieceType === 'P') {
          s -= 60;
        }
      } else {
        if (m.captured) s += 210;
        if (m.promote) s += 170;
      }
      if (escapesAfter < escapesBefore) {
        s += (escapesBefore - escapesAfter) * 95;
      }
      if (escapesAfter === 0) s += 160;
      items.push({move: m, nb, nh, score: s});
    }

    items.sort((a, b) => b.score - a.score);
    return items.slice(0, maxCap).map(({move, nb, nh}) => ({move, nb, nh}));
  };

  const searchMate7 = (
    curBoard: Board,
    curHands: Hands,
    remPlies: number,
    plyFromRoot: number,
  ): Mate7SubRes => {
    if (!checkBudget()) return {status: 'TIMEOUT'};

    if (remPlies <= 1) {
      const m1 = findOnePlyMate(curBoard, curHands, attacker);
      return m1 ? {status: 'MATE', pv: [m1]} : {status: 'NO_MATE'};
    }

    const posKey = `${remPlies}|${computePositionKey(curBoard, curHands, attacker)}`;
    const memo = localTT.get(posKey);
    if (memo) return memo;

    const rawChecks = filterSensibleMoves(
      generateCheckingMoves(curBoard, curHands, attacker, true),
    );
    if (rawChecks.length === 0) {
      const nm: Mate7SubRes = {status: 'NO_MATE'};
      localTT.set(posKey, nm);
      return nm;
    }

    const branchCap = remPlies >= 5 ? 10 : 12;
    const ordered = orderSharpChecks(curBoard, curHands, rawChecks, branchCap);

    for (let i = 0; i < ordered.length; i++) {
      if (timedOut || nodes > maxNodes || performance.now() > deadline) {
        timedOut = true;
        return {status: 'TIMEOUT'};
      }
      const {move, nb, nh} = ordered[i];
      const rawEvasions = generateEvasionMoves(nb, nh, defender);
      if (rawEvasions.length === 0) {
        if (move.isDrop && move.pieceType === 'P') continue;
        const win: Mate7SubRes = {status: 'MATE', pv: [move]};
        localTT.set(posKey, win);
        return win;
      }

      const evasions = pruneFutileInterpositionsForSevenPly(
        nb,
        defender,
        rawEvasions,
      );

      const defReplyPly = plyFromRoot + 1;
      if (defReplyPly >= 4 && evasions.length >= 4) {
        continue;
      }

      const repEv = pickRepresentativeEvasion(evasions, move);
      let repChildPv: ShogiMove[] = [];
      let allMated = true;

      for (let j = 0; j < evasions.length; j++) {
        const ev = evasions[j];
        const {board: nb2, hands: nh2} = applyMoveRaw(nb, nh, ev, defender);
        const sub = searchMate7(nb2, nh2, remPlies - 2, plyFromRoot + 2);
        if (sub.status === 'TIMEOUT') {
          return {status: 'TIMEOUT'};
        }
        if (sub.status === 'NO_MATE') {
          allMated = false;
          break;
        }
        if (ev === repEv || repChildPv.length === 0) {
          repChildPv = sub.pv;
        }
      }

      if (allMated) {
        const win: Mate7SubRes = {
          status: 'MATE',
          pv: [move, repEv, ...repChildPv],
        };
        localTT.set(posKey, win);
        return win;
      }
    }

    const nm: Mate7SubRes = {status: 'NO_MATE'};
    localTT.set(posKey, nm);
    return nm;
  };

  const rootRawChecks = filterSensibleMoves(
    generateCheckingMoves(board, hands, attacker, true),
  );
  if (rootRawChecks.length === 0) {
    return {
      hasMate: false,
      mateInPlies: null,
      attacker,
      nodesUsed: nodes,
      timedOut: false,
      triggered: true,
    };
  }

  const rootOrdered = orderSharpChecks(board, hands, rootRawChecks, 14);
  for (let i = 0; i < rootOrdered.length; i++) {
    if (
      timedOut ||
      nodes > maxNodes ||
      isCancelled() ||
      performance.now() > deadline
    ) {
      timedOut = true;
      break;
    }
    const {move, nb, nh} = rootOrdered[i];
    const rawEvasions = generateEvasionMoves(nb, nh, defender);
    if (rawEvasions.length === 0) {
      if (move.isDrop && move.pieceType === 'P') continue;
      return {
        hasMate: true,
        mateInPlies: 1,
        attacker,
        firstMove: move,
        pv: [move],
        nodesUsed: nodes,
        timedOut: false,
        triggered: true,
      };
    }

    const evasions = pruneFutileInterpositionsForSevenPly(
      nb,
      defender,
      rawEvasions,
    );
    if (evasions.length >= 6) {
      continue;
    }

    const repEv = pickRepresentativeEvasion(evasions, move);
    let repChildPv: ShogiMove[] = [];
    let maxChildLen = 0;
    let allMated = true;

    for (let j = 0; j < evasions.length; j++) {
      const ev = evasions[j];
      const {board: nb2, hands: nh2} = applyMoveRaw(nb, nh, ev, defender);
      const sub = searchMate7(nb2, nh2, 5, 3);
      if (sub.status === 'TIMEOUT') {
        allMated = false;
        timedOut = true;
        break;
      }
      if (sub.status === 'NO_MATE') {
        allMated = false;
        break;
      }
      if (sub.pv.length > maxChildLen) {
        maxChildLen = sub.pv.length;
      }
      if (ev === repEv || repChildPv.length === 0) {
        repChildPv = sub.pv;
      }
    }

    if (timedOut) break;
    if (allMated) {
      const fullPv = [move, repEv, ...repChildPv];
      const actualDepth = Math.min(7, 2 + maxChildLen);
      const resolvedPlies: MatePlyDepth =
        actualDepth <= 1
          ? 1
          : actualDepth <= 3
            ? 3
            : actualDepth <= 5
              ? 5
              : 7;
      return {
        hasMate: true,
        mateInPlies: resolvedPlies,
        attacker,
        firstMove: move,
        pv: fullPv,
        nodesUsed: nodes,
        timedOut: false,
        triggered: true,
      };
    }
  }

  return {
    hasMate: false,
    mateInPlies: null,
    attacker,
    nodesUsed: nodes,
    timedOut,
    triggered: true,
  };
}

// ============================================================================
// SHORT CONTINUATION LINE BUILDER (`短い読み筋` PV抽出・整形)
// ============================================================================

/**
 * Reconstructs a concise 1–3 ply Principal Variation starting from `firstMove`
 * (using `precomputedPv` immediately if available) so Attack Assist & Idle-Threat cards
 * display exact, authentic continuation lines like `手順：▲９四銀打→△同桂→▲同金…（7手詰）`.
 */
export function extractForcedMatePV(
  board: Board,
  hands: Hands,
  attacker: Side,
  firstMove: ShogiMove,
  matePlies: MatePlyDepth,
  maxPliesToShow = 3,
  budgetMs = 4,
  precomputedPv?: ShogiMove[],
): ShogiMove[] {
  if (precomputedPv && precomputedPv.length >= Math.min(matePlies, maxPliesToShow)) {
    return precomputedPv.slice(0, maxPliesToShow);
  }
  if (matePlies <= 1 || maxPliesToShow <= 1) {
    return [firstMove];
  }

  const pv: ShogiMove[] = [firstMove];
  const defender = oppositeSide(attacker);
  const {board: b1, hands: h1} = applyMoveRaw(board, hands, firstMove, attacker);
  const evasions = generateEvasionMoves(b1, h1, defender);
  if (evasions.length === 0) {
    return pv;
  }

  const d1 = pickRepresentativeEvasion(evasions, firstMove);
  pv.push(d1);
  if (pv.length >= maxPliesToShow) {
    return pv;
  }

  const {board: b2, hands: h2} = applyMoveRaw(b1, h1, d1, defender);
  const remPlies = matePlies - 2;
  if (remPlies <= 1) {
    const m2 = findOnePlyMate(b2, h2, attacker);
    if (m2) pv.push(m2);
    return pv;
  }

  const searchCap: 1 | 3 | 5 = remPlies <= 3 ? 3 : 5;
  const nextMate = findForcedMate(createCleanState(b2, h2, attacker, d1), {
    maxPlies: searchCap,
    maxTimeMs: budgetMs,
    maxNodes: 1200,
  });
  if (nextMate.hasMate && nextMate.firstMove) {
    pv.push(nextMate.firstMove);
  } else if (precomputedPv && precomputedPv.length > 2) {
    return precomputedPv.slice(0, maxPliesToShow);
  }
  return pv;
}

/**
 * Formats a concise 1-line Shogi continuation string (`followUpLine`) from PV moves,
 * properly preserving `同桂`/`同金`/`同玉` notation across consecutive moves on the same square.
 */
export function formatShortContinuationLine(
  board: Board,
  hands: Hands,
  startSide: Side,
  pvMoves: ShogiMove[],
  totalMatePlies: MatePlyDepth,
  kind: 'mate' | 'threat',
  lastMoveBeforeStart: ShogiMove | null = null,
): string | undefined {
  if (pvMoves.length === 0) return undefined;

  const notations: string[] = [];
  let curBoard = board;
  let curHands = hands;
  let curSide = startSide;
  let prevMove = lastMoveBeforeStart;
  const maxShow = Math.min(pvMoves.length, 3);

  for (let i = 0; i < maxShow; i++) {
    const m = pvMoves[i];
    const notation = formatKifuNotation(
      createCleanState(curBoard, curHands, curSide, prevMove),
      m,
      curSide,
    );
    notations.push(notation);
    if (i + 1 < maxShow) {
      const applied = applyMoveRaw(curBoard, curHands, m, curSide);
      curBoard = applied.board;
      curHands = applied.hands;
      prevMove = m;
      curSide = oppositeSide(curSide);
    }
  }

  const prefix = kind === 'mate' ? '手順：' : '放置なら ';
  if (totalMatePlies === 1 || notations.length === 1) {
    if (totalMatePlies === 1) {
      return `${prefix}${notations[0]} まで1手詰`;
    }
    return `${prefix}${notations[0]}…（${totalMatePlies}手詰）`;
  }

  const seq = notations.join('→');
  if (totalMatePlies > notations.length) {
    return `${prefix}${seq}…（${totalMatePlies}手詰）`;
  }
  return `${prefix}${seq}（${totalMatePlies}手詰）`;
}

// ============================================================================
// UPGRADE 1: PRACTICAL REAL-TSUMERO VALIDATOR (`見かけだけの詰めろ・二手すき除外`)
// Enforces Conditions ①, ②, ③, ④ while strictly preserving Condition ⑤ (quiet defense)
// ============================================================================

export type TriStateStatus = 'CONFIRMED' | 'NONE' | 'TIMEOUT';

export interface PracticalTsumeroEvaluation {
  status: TriStateStatus;
  /** True strictly when practically confirmed (`status === 'CONFIRMED'`). */
  isPractical: boolean;
  /** True when the deterministic node budget or safety wall-clock ceiling expired before proof. */
  timedOut: boolean;
}

export interface PracticalTsumeroOptions {
  /** Legacy wall-clock hint in ms (used as minimum safety ceiling when `safetyMaxMs` is omitted). */
  budgetMs?: number;
  /** Deterministic node budget cap (default 4800) for reproducible cross-device analysis. */
  maxNodes?: number;
  /** High safety wall-clock ceiling in ms preventing browser stalls on pathological positions (default 65ms). */
  safetyMaxMs?: number;
  /** Skip Condition ③ self-mate check when caller already verified defender has no immediate mate. */
  skipSelfMateCheck?: boolean;
  /** 'tsumero' (default) or 'nitesuki' (evaluating a 1st-step setup move). */
  mode?: 'tsumero' | 'nitesuki';
}

const DEFAULT_PRACTICAL_TSUMERO_MAX_NODES = 4800;
const DEFAULT_PRACTICAL_TSUMERO_SAFETY_MS = 65;
const DEFAULT_NITESUKI_MAX_NODES = 6000;
const DEFAULT_NITESUKI_SAFETY_MS = 85;

interface PracticalSearchBudget {
  nodes: number;
  maxNodes: number;
  safetyDeadline: number;
  timedOut: boolean;
}

function createPracticalSearchBudget(
  maxNodes: number,
  safetyMaxMs: number,
): PracticalSearchBudget {
  return {
    nodes: 0,
    maxNodes: Math.max(200, maxNodes),
    safetyDeadline: performance.now() + Math.max(8, safetyMaxMs),
    timedOut: false,
  };
}

function isBudgetExhausted(budget: PracticalSearchBudget): boolean {
  if (budget.timedOut) return true;
  if (budget.nodes >= budget.maxNodes || performance.now() > budget.safetyDeadline) {
    budget.timedOut = true;
    return true;
  }
  return false;
}

/**
 * Generates strictly legal captures by `capturer` onto `(targetR, targetC)`
 * in O(1) via `findCheckingSquares` (avoids full `getLegalMoves` overhead).
 */
function getLegalCapturesOnSquare(
  board: Board,
  hands: Hands,
  capturer: Side,
  targetR: number,
  targetC: number,
): ShogiMove[] {
  const target = board[targetR]?.[targetC];
  if (!target || target.side === capturer) return [];

  const attackers = findCheckingSquares(board, targetR, targetC, capturer);
  if (attackers.length === 0) return [];

  const moves: ShogiMove[] = [];
  for (let i = 0; i < attackers.length; i++) {
    const [ar, ac] = attackers[i];
    const p = board[ar]?.[ac];
    if (!p || p.side !== capturer) continue;

    const eligiblePromo =
      !p.promoted &&
      canPromotePieceType(p.type) &&
      (isInPromotionZone(ar, capturer) || isInPromotionZone(targetR, capturer));
    const forcedPromo = !p.promoted && mustPromote(p.type, targetR, capturer);
    const promoteFlag = forcedPromo || eligiblePromo;

    const capMove: ShogiMove = {
      isDrop: false,
      fromRow: ar,
      fromCol: ac,
      toRow: targetR,
      toCol: targetC,
      pieceType: p.type,
      promote: promoteFlag,
      couldPromote: !forcedPromo && eligiblePromo,
      captured: target,
    };

    const {board: nb} = applyMoveRaw(board, hands, capMove, capturer);
    if (!isInCheck(nb, capturer)) {
      moves.push(capMove);
    }
  }
  return moves;
}

/**
 * Tests whether `attacker`'s mating/brinkmate threat genuinely survives AFTER `defender`
 * executes a winning capture `oppCap` (`(nb2, nh2)`, now `attacker`'s turn to move).
 *
 * Returns tri-state:
 *  - `'CONFIRMED'`: genuine sacrifice (`焦点の捨て駒`) — attacker STILL has immediate forced mate
 *    (`1 -> 3 -> 5` ply, plus bounded 7-ply when `mateCheckPly >= 7`) or direct recapture -> `必至`!
 *  - `'NONE'`: proven hollow/fake threat (no timeout occurred).
 *  - `'TIMEOUT'`: deterministic node budget or safety wall-clock ceiling expired before proof.
 */
function doesThreatPersistAfterOpponentCapture(
  nb2: Board,
  nh2: Hands,
  attacker: Side,
  oppCap: ShogiMove,
  mateCheckPly: MatePlyDepth,
  mode: 'tsumero' | 'nitesuki',
  budget: PracticalSearchBudget,
): TriStateStatus {
  const defender = oppositeSide(attacker);

  // If opponent's capture checkmated attacker -> threat completely gone!
  if (isInCheck(nb2, attacker) && !hasAnyEvasion(nb2, nh2, attacker)) {
    return 'NONE';
  }

  // 1. Immediate 1-ply mate? (Zero-pruning, < 0.15ms)
  budget.nodes += 1;
  if (findOnePlyMate(nb2, nh2, attacker)) {
    return 'CONFIRMED';
  }

  let sawTimeout = false;

  // 2. Immediate 3-ply (or 5-ply) forced mate? (Deterministic node budget + high safety ceiling)
  if (mateCheckPly >= 3) {
    if (isBudgetExhausted(budget)) {
      return 'TIMEOUT';
    }
    const remNodes = Math.max(120, budget.maxNodes - budget.nodes);
    const remSafetyMs = Math.max(1, budget.safetyDeadline - performance.now());
    const searchPlies: 3 | 5 =
      mateCheckPly >= 5 && remNodes >= 900 ? 5 : 3;
    const mateRes = findForcedMate(createCleanState(nb2, nh2, attacker, oppCap), {
      minPlies: 3,
      maxPlies: searchPlies,
      maxTimeMs: Math.min(searchPlies === 5 ? 45 : 30, remSafetyMs),
      maxNodes: Math.min(searchPlies === 5 ? 2800 : 1600, remNodes),
    });
    budget.nodes += mateRes.nodesUsed ?? 1;
    if (mateRes.hasMate) {
      return 'CONFIRMED';
    }
    if (mateRes.timedOut) {
      sawTimeout = true;
    }
  }

  // 3. Bounded 7-ply mate when requested & triggered
  if (mateCheckPly >= 7 && shouldTriggerSevenPlyMate(nb2, nh2, attacker)) {
    if (isBudgetExhausted(budget)) {
      return 'TIMEOUT';
    }
    const remNodes7 = Math.max(120, budget.maxNodes - budget.nodes);
    const remSafety7 = Math.max(1, budget.safetyDeadline - performance.now());
    const mate7 = findBoundedSevenPlyMate(nb2, nh2, attacker, {
      maxNodes: Math.min(1000, remNodes7),
      maxMs: Math.min(35, remSafety7),
      skipTriggerGate: true,
    });
    budget.nodes += mate7.nodesUsed;
    if (mate7.hasMate) {
      return 'CONFIRMED';
    }
    if (mate7.timedOut) {
      sawTimeout = true;
    }
  }

  // 4. Genuine focal sacrifice leading straight to unstoppable 必至 via direct recapture on oppCap.to
  if (mode === 'tsumero' && !isInCheck(nb2, attacker)) {
    const recaptures = getLegalCapturesOnSquare(
      nb2,
      nh2,
      attacker,
      oppCap.toRow,
      oppCap.toCol,
    );
    const recapLimit = Math.min(recaptures.length, 2);
    for (let i = 0; i < recapLimit; i++) {
      if (isBudgetExhausted(budget)) {
        sawTimeout = true;
        break;
      }
      const rc = recaptures[i];
      const {board: nb3, hands: nh3} = applyMoveRaw(nb2, nh2, rc, attacker);
      if (isInCheck(nb3, defender)) continue;
      budget.nodes += 1;
      if (findOnePlyMate(nb3, nh3, defender)) continue;
      const st3 = createCleanState(nb3, nh3, defender, rc);
      const remNodesT = Math.max(120, budget.maxNodes - budget.nodes);
      const remSafetyT = Math.max(1, budget.safetyDeadline - performance.now());
      const ts3 = findTsumero(st3, {
        maxPlies: 3,
        maxTimeMs: Math.min(25, remSafetyT),
        maxNodes: Math.min(1100, remNodesT),
      });
      budget.nodes += 80;
      if (ts3.timedOut) {
        sawTimeout = true;
        continue;
      }
      if (ts3.isTsumero) {
        const remSafetyH = Math.max(1, budget.safetyDeadline - performance.now());
        const hs3 = findHisshi(st3, ts3, {
          maxTimeMs: Math.min(35, remSafetyH),
          maxPlies: 3,
          delayBudget: 1,
        });
        budget.nodes += 120;
        if (hs3.isHisshi) {
          return 'CONFIRMED';
        }
        if (hs3.timedOut) {
          sawTimeout = true;
        }
      }
    }
  }

  return sawTimeout ? 'TIMEOUT' : 'NONE';
}

/**
 * Tri-state Practical Real-Tsumero Evaluator (`見かけだけの詰めろ・二手すきを過不足なく除外`).
 *
 * Uses generous deterministic node budgets (plus a high safety wall-clock ceiling) so
 * desktop and mobile produce identical, flicker-free tactical decisions.
 * Never returns `'NONE'` (hollow/fake) when a sub-search hit its budget — returns `'TIMEOUT'` instead!
 */
export function evaluatePracticalTsumeroMove(
  _boardBefore: Board | null,
  _handsBefore: Hands | null,
  attacker: Side,
  candidateMove: ShogiMove | null,
  boardAfter: Board,
  handsAfter: Hands,
  mateCheckPly: MatePlyDepth = 5,
  options?: PracticalTsumeroOptions,
): PracticalTsumeroEvaluation {
  const defender = oppositeSide(attacker);
  const mode = options?.mode ?? 'tsumero';
  const maxNodes = options?.maxNodes ?? DEFAULT_PRACTICAL_TSUMERO_MAX_NODES;
  const safetyMaxMs =
    options?.safetyMaxMs ??
    Math.max(options?.budgetMs ?? 0, DEFAULT_PRACTICAL_TSUMERO_SAFETY_MS);
  const budget = createPracticalSearchBudget(maxNodes, safetyMaxMs);
  let sawTimeout = false;

  // --- Condition ③: Self-King Immediate Mate (`自爆・頓死型`) ---
  if (!options?.skipSelfMateCheck) {
    budget.nodes += 1;
    if (findOnePlyMate(boardAfter, handsAfter, defender)) {
      return {status: 'NONE', isPractical: false, timedOut: false};
    }
    if (mateCheckPly >= 3) {
      if (isBudgetExhausted(budget)) {
        return {status: 'TIMEOUT', isPractical: false, timedOut: true};
      }
      const remNodesSelf = Math.max(120, budget.maxNodes - budget.nodes);
      const remSafetySelf = Math.max(1, budget.safetyDeadline - performance.now());
      const selfMatePlies: 3 | 5 =
        mateCheckPly >= 5 && remNodesSelf >= 800 ? 5 : 3;
      const oppMate = findForcedMate(
        createCleanState(boardAfter, handsAfter, defender, candidateMove),
        {
          minPlies: 3,
          maxPlies: selfMatePlies,
          maxTimeMs: Math.min(selfMatePlies === 5 ? 35 : 25, remSafetySelf),
          maxNodes: Math.min(selfMatePlies === 5 ? 2000 : 1200, remNodesSelf),
        },
      );
      budget.nodes += oppMate.nodesUsed ?? 1;
      if (oppMate.hasMate) {
        return {status: 'NONE', isPractical: false, timedOut: false};
      }
      if (oppMate.timedOut) {
        sawTimeout = true;
      }
    }
    if (
      mateCheckPly >= 7 &&
      shouldTriggerSevenPlyMate(boardAfter, handsAfter, defender)
    ) {
      if (isBudgetExhausted(budget)) {
        return {status: 'TIMEOUT', isPractical: false, timedOut: true};
      }
      const remNodesSelf7 = Math.max(120, budget.maxNodes - budget.nodes);
      const remSafetySelf7 = Math.max(1, budget.safetyDeadline - performance.now());
      const oppMate7 = findBoundedSevenPlyMate(boardAfter, handsAfter, defender, {
        maxNodes: Math.min(1000, remNodesSelf7),
        maxMs: Math.min(35, remSafetySelf7),
        skipTriggerGate: true,
      });
      budget.nodes += oppMate7.nodesUsed;
      if (oppMate7.hasMate) {
        return {status: 'NONE', isPractical: false, timedOut: false};
      }
      if (oppMate7.timedOut) {
        sawTimeout = true;
      }
    }
  }

  // --- Condition ①: Moved/Dropped Piece Captured for Meaningful Net Loss (>= 220), Dissolving Threat ---
  if (candidateMove) {
    const tr = candidateMove.toRow;
    const tc = candidateMove.toCol;
    const placedPiece = boardAfter[tr]?.[tc];
    if (placedPiece && placedPiece.side === attacker && placedPiece.type !== 'K') {
      const wasPromotedBefore =
        !candidateMove.isDrop && !candidateMove.promote && placedPiece.promoted;
      const origMovedPieceValue = getSeePieceValue(
        placedPiece.type,
        wasPromotedBefore,
      );
      const boardValueAfter = getSeePieceValue(
        placedPiece.type,
        placedPiece.promoted,
      );
      const promoInflation = Math.max(0, boardValueAfter - origMovedPieceValue);

      const capturedPiece =
        candidateMove.captured ??
        (!candidateMove.isDrop && _boardBefore
          ? (_boardBefore[tr]?.[tc] ?? null)
          : null);
      const capturedByAttackerValue =
        capturedPiece && capturedPiece.side !== attacker
          ? getSeePieceValue(capturedPiece.type, capturedPiece.promoted)
          : 0;

      const maxPossibleNetLoss = origMovedPieceValue - capturedByAttackerValue;
      if (maxPossibleNetLoss >= 220) {
        const quickVuln = evaluateStandingPieceVulnerability(boardAfter, tr, tc);
        const estNetLoss = quickVuln - promoInflation - capturedByAttackerValue;

        if (estNetLoss >= 220) {
          const oppCaps = getLegalCapturesOnSquare(
            boardAfter,
            handsAfter,
            defender,
            tr,
            tc,
          );
          for (let i = 0; i < oppCaps.length; i++) {
            const oppCap = oppCaps[i];
            const rawCapSee = evaluateMoveSEE(
              boardAfter,
              {...oppCap, promote: false},
              defender,
            );
            const adjustedCapSee = rawCapSee - promoInflation;
            const netAttackerLoss = adjustedCapSee - capturedByAttackerValue;
            if (netAttackerLoss >= 220) {
              const {board: nb2, hands: nh2} = applyMoveRaw(
                boardAfter,
                handsAfter,
                oppCap,
                defender,
              );
              const persistStatus = doesThreatPersistAfterOpponentCapture(
                nb2,
                nh2,
                attacker,
                oppCap,
                mateCheckPly,
                mode,
                budget,
              );
              if (persistStatus === 'NONE') {
                return {status: 'NONE', isPractical: false, timedOut: false};
              }
              if (persistStatus === 'TIMEOUT') {
                sawTimeout = true;
              }
            }
          }
        }
      }
    }
  }

  // --- Condition ②: Another Friendly Piece Captured for Free/Gain (`もたれ・紐外し型`) ---
  const skipR = candidateMove ? candidateMove.toRow : -1;
  const skipC = candidateMove ? candidateMove.toCol : -1;

  for (let r = 0; r < 9; r++) {
    if (isBudgetExhausted(budget)) {
      sawTimeout = true;
      break;
    }
    const row = boardAfter[r];
    for (let c = 0; c < 9; c++) {
      if (r === skipR && c === skipC) continue;
      const p = row[c];
      if (!p || p.side !== attacker || p.type === 'K') continue;
      if (p.type === 'P' && !p.promoted) continue;

      const vuln = evaluateStandingPieceVulnerability(boardAfter, r, c);
      if (vuln < 350) continue;

      const oppCaps = getLegalCapturesOnSquare(
        boardAfter,
        handsAfter,
        defender,
        r,
        c,
      );
      for (let i = 0; i < oppCaps.length; i++) {
        if (isBudgetExhausted(budget)) {
          sawTimeout = true;
          break;
        }
        const oppCap = oppCaps[i];
        const capSee = evaluateMoveSEE(boardAfter, oppCap, defender);
        if (capSee < 350) continue;

        const {board: nb2, hands: nh2} = applyMoveRaw(
          boardAfter,
          handsAfter,
          oppCap,
          defender,
        );
        const persistStatus = doesThreatPersistAfterOpponentCapture(
          nb2,
          nh2,
          attacker,
          oppCap,
          mateCheckPly,
          mode,
          budget,
        );
        if (persistStatus === 'NONE') {
          return {status: 'NONE', isPractical: false, timedOut: false};
        }
        if (persistStatus === 'TIMEOUT') {
          sawTimeout = true;
        }
      }
    }
  }

  if (sawTimeout || budget.timedOut) {
    return {status: 'TIMEOUT', isPractical: false, timedOut: true};
  }

  // Condition ⑤: Quiet defenses (King stepping back, defensive Gold/Silver drop) do NOT reject!
  return {status: 'CONFIRMED', isPractical: true, timedOut: false};
}

/**
 * Backwards-compatible boolean wrapper around `evaluatePracticalTsumeroMove`.
 * Prefer `evaluatePracticalTsumeroMove` whenever callers must distinguish `'NONE'` from `'TIMEOUT'`.
 */
export function isPracticalTsumeroMove(
  boardBefore: Board | null,
  handsBefore: Hands | null,
  attacker: Side,
  candidateMove: ShogiMove | null,
  boardAfter: Board,
  handsAfter: Hands,
  mateCheckPly: MatePlyDepth = 5,
  options?: PracticalTsumeroOptions,
): boolean {
  return evaluatePracticalTsumeroMove(
    boardBefore,
    handsBefore,
    attacker,
    candidateMove,
    boardAfter,
    handsAfter,
    mateCheckPly,
    options,
  ).isPractical;
}

// ============================================================================
// UPGRADE 3 HELPER: SAFE-DEFENSE MATERIAL CHECK (`受けアシスト安全手優先`)
// ============================================================================

export interface DefenseMaterialSafetyResult {
  safe: boolean;
  moveSee: number;
  newlyHangingLoss: number;
  captureValue: number;
  oppBestImmediateCaptureSee: number;
}

export interface DefenseQualityEvaluation {
  /** Continuous real-Shogi defense quality score used to rank moves within each tier. */
  defenseQualityScore: number;
  /** Full board value of any attacking piece captured by this defensive move (e.g. `と金 = 590`). */
  captureValue: number;
  /** Best immediate legal opponent capture gain on the moved/dropped piece. */
  oppBestImmediateCaptureSee: number;
  /** Worst newly hanging loss on another friendly piece left undefended by this move. */
  newlyHangingLoss: number;
  /** Friendly Gold/Silver/promoted-minor defenders immediately adjacent (dist 1) to own King. */
  adjacentOwnGoldSilverCount: number;
  /** Safe King escape squares after the defensive move. */
  safeKingEscapes: number;
  /** True when the defense neither loses material immediately nor leaves another major/Gold/Silver hanging. */
  isCleanSafe: boolean;
}

/**
 * Computes a continuous, real-Shogi defensive quality score (`defenseQualityScore`)
 * for ranking verified mate-preventing defenses within the same tier (`★ 逆転の攻防` / `○ 防げる手`):
 *  1. Immediate Material Balance (`captureValue - oppBestImmediateCaptureSee`):
 *     - Cleanly capturing an attacking piece (e.g. `▲３七同桂` taking `と金` with 0 loss)
 *       earns a strong positive score (full board value + clean capture + close-threat bonus).
 *     - Losing even a Pawn for free (e.g. `▲３六歩打` → `△同角`, `SEE = +100`) gets a clear
 *       negative penalty (`-240`), guaranteeing it NEVER ties with or beats clean safe defenses.
 *     - Losing a Lance/Knight/Silver/Gold/Major (e.g. `▲２八金` → `△同と`) gets a steep
 *       `-1.5 * loss` penalty, pushing it strictly to the bottom of `○ 防げる手`.
 *  2. King-Guard & Escape-Square Quality Tie-Breakers:
 *     - Rewards intact adjacent & castle Gold/Silver defenders (`adjacentOwnGoldSilverCount`,
 *       back-rank castle cohesion & Gold-Silver links).
 *     - Rewards expanding own King's safe escape squares (`safeKingEscapes` after the move,
 *       e.g., `▲３七同桂` opening both `２八` and `２九` for `１八玉` vs `▲３七同銀` vacating `３八`).
 *     - Slightly prefers using a lower-value piece to capture when equally safe (`桂` over `銀`/`金`).
 *     - Slightly penalizes spending a precious hand piece (`drop`) when a clean board move/capture works.
 */
export function computeDefenseQualityScore(
  boardBefore: Board,
  boardAfter: Board,
  handsAfter: Hands,
  defenderSide: Side,
  move: ShogiMove,
  options?: {
    basePositionEval?: number;
    category?: string | null;
    givesCheck?: boolean;
  },
): DefenseQualityEvaluation {
  const attackerSide = oppositeSide(defenderSide);
  const ownKingBefore = findKing(boardBefore, defenderSide);
  const ownKingAfter = findKing(boardAfter, defenderSide);

  const capturedPiece =
    move.captured ??
    (!move.isDrop ? (boardBefore[move.toRow]?.[move.toCol] ?? null) : null);
  const captureValue =
    capturedPiece && capturedPiece.side !== defenderSide
      ? getSeePieceValue(capturedPiece.type, capturedPiece.promoted)
      : 0;

  // 1a. Best immediate legal opponent capture on the moved/dropped piece
  let oppBestImmediateCaptureSee = 0;
  const placedPiece = boardAfter[move.toRow]?.[move.toCol];
  if (
    placedPiece &&
    placedPiece.side === defenderSide &&
    placedPiece.type !== 'K'
  ) {
    const oppCaps = getLegalCapturesOnSquare(
      boardAfter,
      handsAfter,
      attackerSide,
      move.toRow,
      move.toCol,
    );
    for (let i = 0; i < oppCaps.length; i++) {
      const oppCap = oppCaps[i];
      const rawCapSee = evaluateMoveSEE(
        boardAfter,
        {...oppCap, promote: false},
        attackerSide,
      );
      let effectiveGain = Math.max(0, rawCapSee);
      // Shogi hand-value swing check: losing a Gold/Silver/Major to a promoted minor
      // (e.g. `▲２八金` → `△２八同と ▲同玉`) hands the attacker a Gold while returning only a Pawn!
      if (
        oppCap.fromRow !== undefined &&
        oppCap.fromCol !== undefined &&
        boardAfter[oppCap.fromRow]?.[oppCap.fromCol]?.promoted &&
        oppCap.pieceType !== 'R' &&
        oppCap.pieceType !== 'B'
      ) {
        const placedBaseVal = getSeePieceValue(placedPiece.type, false);
        const capturerBaseVal = getSeePieceValue(oppCap.pieceType, false);
        if (placedBaseVal >= 500 && placedBaseVal - capturerBaseVal >= 200) {
          effectiveGain = Math.max(
            effectiveGain,
            Math.round((placedBaseVal - capturerBaseVal) * 0.75),
          );
        }
      }
      if (effectiveGain > oppBestImmediateCaptureSee) {
        oppBestImmediateCaptureSee = effectiveGain;
      }
    }
  }

  // 1b. Worst newly hanging loss on any OTHER friendly piece after the move
  let newlyHangingLoss = 0;
  for (let r = 0; r < 9; r++) {
    const rowAfter = boardAfter[r];
    for (let c = 0; c < 9; c++) {
      if (r === move.toRow && c === move.toCol) continue;
      const p = rowAfter[c];
      if (!p || p.side !== defenderSide || p.type === 'K') continue;
      if (p.type === 'P' && !p.promoted) continue;

      const vulnAfter = evaluateStandingPieceVulnerability(boardAfter, r, c);
      if (vulnAfter < 200) continue;

      const vulnBefore = evaluateStandingPieceVulnerability(boardBefore, r, c);
      if (vulnAfter > vulnBefore + 100) {
        const delta = vulnAfter - vulnBefore;
        if (delta > newlyHangingLoss) {
          newlyHangingLoss = delta;
        }
      }
    }
  }

  const distToOwnKingBefore = ownKingBefore
    ? Math.max(
        Math.abs(move.toRow - ownKingBefore[0]),
        Math.abs(move.toCol - ownKingBefore[1]),
      )
    : 9;

  // 1c. Immediate Material Balance Score
  let score = 0;
  const immediateNetBalance = captureValue - oppBestImmediateCaptureSee;
  if (immediateNetBalance >= 0) {
    score += immediateNetBalance;
    if (captureValue > 0 && oppBestImmediateCaptureSee === 0) {
      score += 60; // Clean zero-loss capture of attacking piece
    }
    if (captureValue > 0 && distToOwnKingBefore <= 2) {
      score +=
        capturedPiece &&
        (capturedPiece.promoted ||
          capturedPiece.type === 'R' ||
          capturedPiece.type === 'B' ||
          capturedPiece.type === 'G' ||
          capturedPiece.type === 'S')
          ? 110
          : 45;
    } else if (captureValue > 0 && distToOwnKingBefore === 3) {
      score += 35;
    }
  } else {
    const loss = -immediateNetBalance;
    if (loss >= 200) {
      // Lance / Knight / Silver / Gold / Major loss -> steep -1.5x penalty
      score -= Math.round(loss * 1.5);
    } else {
      // Free Pawn loss (e.g. `▲３六歩打` → `△同角` loss=100) -> clear -240 penalty
      score -= 140 + loss;
    }
  }

  const netNewlyHanging = Math.max(0, newlyHangingLoss - captureValue);
  if (netNewlyHanging >= 250) {
    score -= Math.round(netNewlyHanging * 1.15);
  } else if (netNewlyHanging >= 100) {
    score -= Math.round(netNewlyHanging * 0.7);
  }

  // 2a. King-Guard Integrity (adjacent Gold/Silver/promoted-minor + back-rank castle links)
  let adjacentOwnGoldSilverCount = 0;
  let backRankCastleGSCount = 0;
  let castleLinkCount = 0;
  if (ownKingAfter) {
    const [kr, kc] = ownKingAfter;
    const castleGS: [number, number][] = [];
    const rMin = Math.max(0, kr - 2);
    const rMax = Math.min(8, kr + 2);
    const cMin = Math.max(0, kc - 2);
    const cMax = Math.min(8, kc + 2);
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        if (r === kr && c === kc) continue;
        const p = boardAfter[r][c];
        if (!p || p.side !== defenderSide) continue;
        const isGSOrPromotedMinor =
          p.type === 'G' ||
          p.type === 'S' ||
          (p.promoted && p.type !== 'R' && p.type !== 'B' && p.type !== 'K');
        if (!isGSOrPromotedMinor) continue;
        const dist = Math.max(Math.abs(r - kr), Math.abs(c - kc));
        if (dist === 1) {
          adjacentOwnGoldSilverCount += 1;
        }
        const relRow = defenderSide === 'SENTE' ? r : 8 - r;
        if (relRow >= 7 && (p.type === 'G' || p.type === 'S')) {
          backRankCastleGSCount += 1;
        }
        castleGS.push([r, c]);
      }
    }
    for (let i = 0; i < castleGS.length; i++) {
      for (let j = i + 1; j < castleGS.length; j++) {
        const d = Math.max(
          Math.abs(castleGS[i][0] - castleGS[j][0]),
          Math.abs(castleGS[i][1] - castleGS[j][1]),
        );
        if (d === 1) castleLinkCount += 1;
      }
    }
  }

  score += adjacentOwnGoldSilverCount * 55;
  score += backRankCastleGSCount * 28;
  score += Math.min(4, castleLinkCount) * 20;

  // 2b. Safe King Escape-Square Expansion (`safeKingEscapes`)
  const escapesBefore = countKingSafeEscapes(boardBefore, defenderSide);
  const safeKingEscapes = countKingSafeEscapes(boardAfter, defenderSide);
  score += safeKingEscapes * 30;
  if (safeKingEscapes > escapesBefore) {
    score += (safeKingEscapes - escapesBefore) * 30;
  } else if (safeKingEscapes < escapesBefore) {
    score -= (escapesBefore - safeKingEscapes) * 22;
  }

  // 2c. Slightly prefer using a lower-value piece to capture when equally safe (`桂` over `銀`/`金`)
  if (captureValue > 0 && oppBestImmediateCaptureSee === 0) {
    const fromPiece =
      !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
        ? boardBefore[move.fromRow]?.[move.fromCol]
        : null;
    const moverVal = getSeePieceValue(
      move.pieceType,
      Boolean(fromPiece?.promoted),
    );
    score += Math.round(Math.max(0, 650 - Math.min(650, moverVal)) * 0.14);
  }

  // 2d. Slightly penalize spending a precious hand piece (`drop`) when a clean board defense works
  if (move.isDrop) {
    if (options?.category === 'soko_fu') {
      score -= 10;
    } else if (move.pieceType === 'P') {
      score -= 24;
    } else if (move.pieceType === 'L' || move.pieceType === 'N') {
      score -= 45;
    } else {
      score -= 65;
    }
  }

  // Economical interposition tie-breaker when forced to block a sliding check (`合駒`)
  if (options?.category === 'aigoma' && oppBestImmediateCaptureSee > 0) {
    if (move.pieceType === 'P') score += 35;
    else if (move.pieceType === 'L' || move.pieceType === 'N') score += 15;
  }

  if (move.promote) score += 24;
  if (options?.givesCheck) score += 15;

  // Light, strictly clamped positional tie-breaker (max ±60 pts — never overrides immediate material/King safety!)
  if (options?.basePositionEval !== undefined) {
    const clampedEval = Math.max(-1500, Math.min(1500, options.basePositionEval));
    score += Math.round(clampedEval * 0.04);
  }

  const isCleanSafe =
    immediateNetBalance >= 0 && netNewlyHanging < 250;

  return {
    defenseQualityScore: Math.round(score),
    captureValue,
    oppBestImmediateCaptureSee,
    newlyHangingLoss,
    adjacentOwnGoldSilverCount,
    safeKingEscapes,
    isCleanSafe,
  };
}

/**
 * Checks whether a verified mate-preventing defensive move is **materially safe**
 * (backwards-compatible wrapper grounded in the same immediate-capture & newly-hanging check).
 */
export function isMateriallySafeDefense(
  boardBefore: Board,
  boardAfter: Board,
  defenderSide: Side,
  move: ShogiMove,
  handsAfter?: Hands,
): DefenseMaterialSafetyResult {
  const moveSee = evaluateMoveSEE(boardBefore, move, defenderSide);
  const emptyHands: Hands = handsAfter ?? {
    SENTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
    GOTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
  };
  const q = computeDefenseQualityScore(
    boardBefore,
    boardAfter,
    emptyHands,
    defenderSide,
    move,
  );
  return {
    safe: q.isCleanSafe && moveSee > -200,
    moveSee,
    newlyHangingLoss: q.newlyHangingLoss,
    captureValue: q.captureValue,
    oppBestImmediateCaptureSee: q.oppBestImmediateCaptureSee,
  };
}

// ============================================================================
// CONDITION ④: PRACTICAL NITESUKI DETECTOR (`実戦二手すき判定`)
// Strictly built on practical tsumero (Conditions ①〜③)
// ============================================================================

/**
 * Generates focused, sensible (no senseless R/B/P unpromoted) 1st-step non-checking
 * setup candidates near `defKing` for practical `二手すき` detection.
 */
function generatePracticalNitesukiStep1Candidates(
  board: Board,
  hands: Hands,
  attacker: Side,
  defKing: [number, number],
  maxCandidates = 14,
): ShogiMove[] {
  const defender = oppositeSide(attacker);
  const [kr, kc] = defKing;
  const scored: {move: ShogiMove; score: number}[] = [];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== attacker || p.type === 'K') continue;
      const targets = getPseudoBoardTargets(board, r, c);
      for (const [tr, tc] of targets) {
        const dist = Math.max(Math.abs(tr - kr), Math.abs(tc - kc));
        const captured = board[tr][tc];
        const eligiblePromo =
          !p.promoted &&
          canPromotePieceType(p.type) &&
          (isInPromotionZone(r, attacker) || isInPromotionZone(tr, attacker));
        const forcedPromo = !p.promoted && mustPromote(p.type, tr, attacker);

        const isNear = dist <= 2;
        const isNearCapOrPromo =
          dist <= 3 && (captured !== null || eligiblePromo || forcedPromo);
        if (!isNear && !isNearCapOrPromo) continue;

        const promoteFlag = forcedPromo || eligiblePromo;
        const cand: ShogiMove = {
          isDrop: false,
          fromRow: r,
          fromCol: c,
          toRow: tr,
          toCol: tc,
          pieceType: p.type,
          promote: promoteFlag,
          couldPromote: !forcedPromo && eligiblePromo,
          captured,
        };
        const {board: nb} = applyMoveRaw(board, hands, cand, attacker);
        if (isInCheck(nb, attacker) || isInCheck(nb, defender)) continue;

        let s = dist === 1 ? 260 : dist === 2 ? 140 : 60;
        if (captured) s += 180;
        if (promoteFlag) s += 150;
        if (p.promoted || p.type === 'R' || p.type === 'B' || p.type === 'G') {
          s += 85;
        } else if (p.type === 'S') {
          s += 60;
        }
        scored.push({move: cand, score: s});
      }
    }
  }

  const minR = Math.max(0, kr - 2);
  const maxR = Math.min(8, kr + 2);
  const minC = Math.max(0, kc - 2);
  const maxC = Math.min(8, kc + 2);

  for (const hType of HAND_ORDER) {
    if (hands[attacker][hType] <= 0) continue;
    for (let r = minR; r <= maxR; r++) {
      if (mustPromote(hType, r, attacker)) continue;
      for (let c = minC; c <= maxC; c++) {
        if (board[r][c] !== null) continue;
        if (hType === 'P' && hasUnpromotedPawnInCol(board, c, attacker)) {
          continue;
        }
        const dist = Math.max(Math.abs(r - kr), Math.abs(c - kc));
        const dropMove: ShogiMove = {
          isDrop: true,
          toRow: r,
          toCol: c,
          pieceType: hType,
          promote: false,
          couldPromote: false,
          captured: null,
        };
        const {board: nb} = applyMoveRaw(board, hands, dropMove, attacker);
        if (isInCheck(nb, attacker) || isInCheck(nb, defender)) continue;

        let s = dist === 1 ? 235 : 115;
        if (hType === 'R' || hType === 'B') s += 90;
        else if (hType === 'G' || hType === 'S') s += 80;
        else if (hType === 'N' || hType === 'L') s += 45;
        else s += 25;
        scored.push({move: dropMove, score: s});
      }
    }
  }

  if (scored.length === 0) return [];
  scored.sort((a, b) => b.score - a.score);
  return filterSensibleMoves(scored.slice(0, maxCandidates).map((x) => x.move));
}

function chebDistSq(r1: number, c1: number, r2: number, c2: number): number {
  return Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
}

/**
 * Checks whether the piece currently standing on `(fromR, fromC)` geometrically attacks
 * `(targetR, targetC)` — including defending friendly pieces on `(targetR, targetC)`.
 */
function doesPieceAttackSquare(
  board: Board,
  fromR: number,
  fromC: number,
  targetR: number,
  targetC: number,
): boolean {
  if (fromR === targetR && fromC === targetC) return false;
  const p = board[fromR]?.[fromC];
  if (!p) return false;

  const dr = targetR - fromR;
  const dc = targetC - fromC;
  const forwardDir = p.side === 'SENTE' ? -1 : 1; // forward delta for row
  const fdr = dr * forwardDir; // +1 = forward, -1 = backward
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);
  const isOrtho = dr === 0 || dc === 0;
  const isDiag = adr === adc;

  const isPathClear = (): boolean => {
    const stepR = Math.sign(dr);
    const stepC = Math.sign(dc);
    let r = fromR + stepR;
    let c = fromC + stepC;
    while (r !== targetR || c !== targetC) {
      if (!inBounds(r, c) || board[r][c] !== null) return false;
      r += stepR;
      c += stepC;
    }
    return true;
  };

  if (p.promoted) {
    if (p.type === 'R') {
      if (adr <= 1 && adc <= 1) return true;
      return isOrtho && isPathClear();
    }
    if (p.type === 'B') {
      if (adr <= 1 && adc <= 1) return true;
      return isDiag && isPathClear();
    }
    // Promoted minor (+S/+N/+L/+P) moves like Gold
    return adr <= 1 && adc <= 1 && !(fdr === -1 && isDiag);
  }

  switch (p.type) {
    case 'K':
      return adr <= 1 && adc <= 1;
    case 'G':
      return adr <= 1 && adc <= 1 && !(fdr === -1 && isDiag);
    case 'S':
      return adr <= 1 && adc <= 1 && (fdr === 1 || (fdr === -1 && isDiag));
    case 'N':
      return fdr === 2 && adc === 1;
    case 'P':
      return fdr === 1 && dc === 0;
    case 'L':
      return dc === 0 && fdr > 0 && isPathClear();
    case 'R':
      return isOrtho && isPathClear();
    case 'B':
      return isDiag && isPathClear();
  }
}

/**
 * Checks whether moving a piece away from `(fromR, fromC)` opened a sliding ray
 * for a friendly piece (`R`/`+R`/`B`/`+B`/`L`) toward `(targetR, targetC)`.
 */
function didVacateSquareOpenSliderRayTo(
  board: Board,
  attacker: Side,
  fromR: number,
  fromC: number,
  targetR: number,
  targetC: number,
): boolean {
  const drRaw = targetR - fromR;
  const dcRaw = targetC - fromC;
  if (drRaw === 0 && dcRaw === 0) return false;
  const isOrtho = drRaw === 0 || dcRaw === 0;
  const isDiag = Math.abs(drRaw) === Math.abs(dcRaw);
  if (!isOrtho && !isDiag) return false;

  const stepR = Math.sign(drRaw);
  const stepC = Math.sign(dcRaw);

  // Path between vacated square and target must be clear
  let cr = fromR + stepR;
  let cc = fromC + stepC;
  while (cr !== targetR || cc !== targetC) {
    if (!inBounds(cr, cc) || board[cr][cc] !== null) return false;
    cr += stepR;
    cc += stepC;
  }

  // Friendly slider must sit strictly behind `(fromR, fromC)` on the opposite direction
  const attackerForward = attacker === 'SENTE' ? -1 : 1;
  let br = fromR - stepR;
  let bc = fromC - stepC;
  while (inBounds(br, bc)) {
    const p = board[br][bc];
    if (p) {
      if (p.side !== attacker) return false;
      if (isOrtho) {
        if (p.type === 'R') return true;
        if (
          !p.promoted &&
          p.type === 'L' &&
          stepC === 0 &&
          stepR === attackerForward
        ) {
          return true;
        }
      } else if (p.type === 'B') {
        return true;
      }
      return false;
    }
    br -= stepR;
    bc -= stepC;
  }
  return false;
}

/**
 * Checks whether `lastMove` (played by `attacker`) has a genuine causal link
 * to the identified `nitesuki` threat (`setupMove` & optional `followUpMateMove`
 * targeting `defKing`). Prevents unrelated opposite-flank quiet moves (e.g.
 * `217. ▲８六歩`, `198. △１二歩`) from re-triggering `[再・二手すき]`!
 */
export function isMoveCausallyLinkedToNitesuki(
  board: Board,
  attacker: Side,
  lastMove: ShogiMove,
  setupMove: ShogiMove,
  defKing: [number, number],
  followUpMateMove?: ShogiMove | null,
): boolean {
  const [kr, kc] = defKing;
  const toR = lastMove.toRow;
  const toC = lastMove.toCol;
  const distToKing = chebDistSq(toR, toC, kr, kc);

  // 1. Promotes or drops within Chebyshev distance <= 3 of enemyKing
  if ((lastMove.promote || lastMove.isDrop) && distToKing <= 3) {
    return true;
  }

  // 2. Threat piece moved/dropped by `lastMove` IS the setup piece or follow-up mating piece
  if (!setupMove.isDrop && setupMove.fromRow === toR && setupMove.fromCol === toC) {
    return true;
  }
  if (
    followUpMateMove &&
    !followUpMateMove.isDrop &&
    followUpMateMove.fromRow === toR &&
    followUpMateMove.fromCol === toC
  ) {
    return true;
  }

  // 3. Removes/captures a key defender near enemyKing OR supplies the exact piece dropped in setup/mate
  if (lastMove.captured) {
    if (distToKing <= 2) {
      return true;
    }
    if (setupMove.isDrop && lastMove.captured.type === setupMove.pieceType) {
      return true;
    }
    if (
      followUpMateMove &&
      followUpMateMove.isDrop &&
      lastMove.captured.type === followUpMateMove.pieceType
    ) {
      return true;
    }
  }

  // 4. Moved/dropped piece supports/defends the setup square, mating square, or any square next to enemyKing
  const movedPiece = board[toR]?.[toC];
  if (movedPiece && movedPiece.side === attacker) {
    if (doesPieceAttackSquare(board, toR, toC, setupMove.toRow, setupMove.toCol)) {
      return true;
    }
    if (
      followUpMateMove &&
      doesPieceAttackSquare(
        board,
        toR,
        toC,
        followUpMateMove.toRow,
        followUpMateMove.toCol,
      )
    ) {
      return true;
    }
    const rMin = Math.max(0, kr - 1);
    const rMax = Math.min(8, kr + 1);
    const cMin = Math.max(0, kc - 1);
    const cMax = Math.min(8, kc + 1);
    for (let rr = rMin; rr <= rMax; rr++) {
      for (let cc = cMin; cc <= cMax; cc++) {
        if (doesPieceAttackSquare(board, toR, toC, rr, cc)) {
          return true;
        }
      }
    }
  }

  // 5. Delivers a discovered attack / opens a ray for a friendly slider toward setup, mate square, or enemyKing ring
  if (
    !lastMove.isDrop &&
    lastMove.fromRow !== undefined &&
    lastMove.fromCol !== undefined
  ) {
    const fr = lastMove.fromRow;
    const fc = lastMove.fromCol;
    if (
      didVacateSquareOpenSliderRayTo(
        board,
        attacker,
        fr,
        fc,
        setupMove.toRow,
        setupMove.toCol,
      )
    ) {
      return true;
    }
    if (
      !setupMove.isDrop &&
      setupMove.fromRow !== undefined &&
      setupMove.fromCol !== undefined &&
      didVacateSquareOpenSliderRayTo(
        board,
        attacker,
        fr,
        fc,
        setupMove.fromRow,
        setupMove.fromCol,
      )
    ) {
      return true;
    }
    if (
      followUpMateMove &&
      didVacateSquareOpenSliderRayTo(
        board,
        attacker,
        fr,
        fc,
        followUpMateMove.toRow,
        followUpMateMove.toCol,
      )
    ) {
      return true;
    }
    const rMin = Math.max(0, kr - 1);
    const rMax = Math.min(8, kr + 1);
    const cMin = Math.max(0, kc - 1);
    const cMax = Math.min(8, kc + 1);
    for (let rr = rMin; rr <= rMax; rr++) {
      for (let cc = cMin; cc <= cMax; cc++) {
        if (didVacateSquareOpenSliderRayTo(board, attacker, fr, fc, rr, cc)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Tri-state check of whether `lm` (just played by `attacker`) left the moved/dropped
 * piece hanging for free/gain (`netAttackerLoss >= 220`) where capturing it dissolves
 * attacker's threat — preventing noisy hollow `[二手すき]` chains on blunders like `▲７二龍馬`!
 *
 * Returns:
 *  - `'CONFIRMED'`: proven blunder that dissolved threat
 *  - `'NONE'`: NOT a blunder (or threat genuinely persists after capture)
 *  - `'TIMEOUT'`: deterministic node budget or safety ceiling expired before proof
 */
function lastMoveBlunderedAwayThreat(
  state: ShogiState,
  attacker: Side,
  lm: ShogiMove | null,
  budget: PracticalSearchBudget,
): TriStateStatus {
  if (!lm) return 'NONE';
  const defender = oppositeSide(attacker);
  const placed = state.board[lm.toRow]?.[lm.toCol];
  if (!placed || placed.side !== attacker || placed.type === 'K') return 'NONE';

  const wasPromotedBefore = !lm.isDrop && !lm.promote && placed.promoted;
  const origMovedPieceValue = getSeePieceValue(placed.type, wasPromotedBefore);
  const boardValueAfter = getSeePieceValue(placed.type, placed.promoted);
  const promoInflation = Math.max(0, boardValueAfter - origMovedPieceValue);
  const capturedByAttackerValue =
    lm.captured && lm.captured.side !== attacker
      ? getSeePieceValue(lm.captured.type, lm.captured.promoted)
      : 0;

  if (origMovedPieceValue - capturedByAttackerValue < 220) return 'NONE';

  const vuln = evaluateStandingPieceVulnerability(state.board, lm.toRow, lm.toCol);
  if (vuln - promoInflation - capturedByAttackerValue < 220) return 'NONE';

  const oppCaps = getLegalCapturesOnSquare(
    state.board,
    state.hands,
    defender,
    lm.toRow,
    lm.toCol,
  );
  let sawTimeout = false;
  for (let i = 0; i < oppCaps.length; i++) {
    const oppCap = oppCaps[i];
    const rawCapSee = evaluateMoveSEE(
      state.board,
      {...oppCap, promote: false},
      defender,
    );
    const netAttackerLoss = rawCapSee - promoInflation - capturedByAttackerValue;
    if (netAttackerLoss >= 220) {
      const {board: nb2, hands: nh2} = applyMoveRaw(
        state.board,
        state.hands,
        oppCap,
        defender,
      );
      const persistStatus = doesThreatPersistAfterOpponentCapture(
        nb2,
        nh2,
        attacker,
        oppCap,
        3,
        'nitesuki',
        budget,
      );
      if (persistStatus === 'NONE') {
        return 'CONFIRMED';
      }
      if (persistStatus === 'TIMEOUT') {
        sawTimeout = true;
      }
    }
  }
  return sawTimeout ? 'TIMEOUT' : 'NONE';
}

/**
 * Condition ④ — Practical `二手すき` detector shared across Tier-2 Status Panel,
 * Kifu `[二手すき]` badges, and AI conversion urgency.
 *
 * - Enforces generous deterministic node budgets (paired with a high safety ceiling).
 * - Propagates tri-state `timedOut` without falsely dismissing uncertain searches.
 * - When optional `options.lastMove` is provided (e.g., post-move Kifu timeline analysis),
 *   requires a genuine causal connection between `lastMove` and the identified `nitesuki` threat
 *   so distant unrelated moves (`217. ▲８六歩`, `198. △１二歩`) never emit `[再・二手すき]`.
 * - When `options.lastMove` is omitted/`undefined` (e.g., AI move-evaluation queries),
 *   evaluates board `nitesuki` threats normally.
 */
export function findPracticalNitesuki(
  state: ShogiState,
  options?: {
    maxTimeMs?: number;
    maxNodes?: number;
    safetyMaxMs?: number;
    maxCandidates?: number;
    lastMove?: ShogiMove | null;
  },
): NitesukiInfo {
  const defender = state.turn;
  const attacker = oppositeSide(defender);

  if (state.resolution.type !== 'ONGOING' || isInCheck(state.board, defender)) {
    return {
      isNitesuki: false,
      defender,
      attacker,
      followUpMatePlies: null,
      timedOut: false,
    };
  }

  const defKing = findKing(state.board, defender);
  if (!defKing) {
    return {
      isNitesuki: false,
      defender,
      attacker,
      followUpMatePlies: null,
      timedOut: false,
    };
  }

  const maxNodes = options?.maxNodes ?? DEFAULT_NITESUKI_MAX_NODES;
  const safetyMaxMs =
    options?.safetyMaxMs ??
    Math.max(options?.maxTimeMs ?? 0, DEFAULT_NITESUKI_SAFETY_MS);
  const maxCandidates = options?.maxCandidates ?? 14;
  const budget = createPracticalSearchBudget(maxNodes, safetyMaxMs);
  const effectiveLastMove =
    options?.lastMove !== undefined ? options.lastMove : state.lastMove;
  const causalLastMove =
    options?.lastMove !== undefined && options.lastMove !== null
      ? options.lastMove
      : null;

  // Reject if attacker's lastMove itself hung a piece for free/gain with no persistent threat
  const blunderStatus = lastMoveBlunderedAwayThreat(
    state,
    attacker,
    effectiveLastMove,
    budget,
  );
  if (blunderStatus === 'CONFIRMED') {
    return {
      isNitesuki: false,
      defender,
      attacker,
      followUpMatePlies: null,
      timedOut: false,
    };
  }

  const candidates = generatePracticalNitesukiStep1Candidates(
    state.board,
    state.hands,
    attacker,
    defKing,
    maxCandidates,
  );
  if (candidates.length === 0) {
    return {
      isNitesuki: false,
      defender,
      attacker,
      followUpMatePlies: null,
      timedOut: blunderStatus === 'TIMEOUT',
    };
  }

  const applied: {move: ShogiMove; board: Board; hands: Hands}[] = [];
  let timedOut = blunderStatus === 'TIMEOUT';

  // Pass 1: Fast 1-ply mate on free turn 2 + causal check + strict Conditions ①②③ verification
  for (const cand of candidates) {
    if (isBudgetExhausted(budget)) {
      timedOut = true;
      break;
    }
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      cand,
      attacker,
    );
    applied.push({move: cand, board: nb, hands: nh});
    budget.nodes += 1;

    const mate1Move = findOnePlyMate(nb, nh, attacker);
    if (mate1Move) {
      if (
        causalLastMove &&
        !isMoveCausallyLinkedToNitesuki(
          state.board,
          attacker,
          causalLastMove,
          cand,
          defKing,
          mate1Move,
        )
      ) {
        continue;
      }
      const remNodes = Math.max(200, budget.maxNodes - budget.nodes);
      const remSafetyMs = Math.max(8, budget.safetyDeadline - performance.now());
      const evalRes = evaluatePracticalTsumeroMove(
        state.board,
        state.hands,
        attacker,
        cand,
        nb,
        nh,
        3,
        {
          maxNodes: Math.min(2000, remNodes),
          safetyMaxMs: Math.min(40, remSafetyMs),
          mode: 'tsumero',
        },
      );
      budget.nodes += 120;
      if (evalRes.status === 'CONFIRMED') {
        return {
          isNitesuki: true,
          defender,
          attacker,
          setupMove: cand,
          followUpMatePlies: 1,
          timedOut: false,
        };
      }
      if (evalRes.status === 'TIMEOUT') {
        timedOut = true;
      }
    }
  }

  // Pass 2: 3-ply mate on free turn 2 for top candidates + causal check + strict Conditions ①②③ verification
  const pass2Limit = Math.min(applied.length, 5);
  for (let i = 0; i < pass2Limit; i++) {
    if (isBudgetExhausted(budget)) {
      timedOut = true;
      break;
    }
    const item = applied[i];
    const remNodes = Math.max(200, budget.maxNodes - budget.nodes);
    const remSafetyMs = Math.max(8, budget.safetyDeadline - performance.now());
    const mate3 = findForcedMate(
      createCleanState(item.board, item.hands, attacker),
      {
        maxPlies: 3,
        maxTimeMs: Math.min(35, remSafetyMs),
        maxNodes: Math.min(1400, remNodes),
      },
    );
    budget.nodes += mate3.nodesUsed ?? 1;
    if (mate3.timedOut) {
      timedOut = true;
    }
    if (mate3.hasMate && (mate3.mateInPlies === 1 || mate3.mateInPlies === 3)) {
      if (
        causalLastMove &&
        !isMoveCausallyLinkedToNitesuki(
          state.board,
          attacker,
          causalLastMove,
          item.move,
          defKing,
          mate3.firstMove ?? null,
        )
      ) {
        continue;
      }
      const remNodesPrac = Math.max(200, budget.maxNodes - budget.nodes);
      const remSafetyPrac = Math.max(
        8,
        budget.safetyDeadline - performance.now(),
      );
      const evalRes = evaluatePracticalTsumeroMove(
        state.board,
        state.hands,
        attacker,
        item.move,
        item.board,
        item.hands,
        3,
        {
          maxNodes: Math.min(2200, remNodesPrac),
          safetyMaxMs: Math.min(40, remSafetyPrac),
          mode: 'tsumero',
        },
      );
      budget.nodes += 120;
      if (evalRes.status === 'CONFIRMED') {
        return {
          isNitesuki: true,
          defender,
          attacker,
          setupMove: item.move,
          followUpMatePlies: mate3.mateInPlies,
          timedOut: false,
        };
      }
      if (evalRes.status === 'TIMEOUT') {
        timedOut = true;
      }
    }
  }

  return {
    isNitesuki: false,
    defender,
    attacker,
    followUpMatePlies: null,
    timedOut,
  };
}

// ============================================================================
// SINGLE SOURCE OF TRUTH POSITION ANALYZER (Tier-2 Status + Kifu + 7-Ply + Practical Filter)
// ============================================================================

/**
 * Unified real-time endgame analyzer used by Tier-2 `戦況パネル`, Kifu badges, and `App.tsx`.
 * Combines:
 *  1. Core `analyzeMateAndTsumero` (1/3/5-ply mate, tsumero, hisshi, tsumero-nogare, check evasion)
 *  2. Shared bounded 7-ply mate solver (strictly trigger-gated & capped <= 15ms)
 *  3. Upgrade 1 practical real-tsumero filter (`isPracticalTsumeroMove`) rejecting hollow fake tsumero
 *  4. Upgrade 1 Condition ④ practical `二手すき` filter (`findPracticalNitesuki`)
 */
/**
 * Builds symmetric mate/threat summary fields on a `PositionEndgameAnalysis`
 * so Status Cards, Kifu, Assist, and AI always read the exact same remaining plies.
 */
function buildPositionEndgameSummary(
  base: MateTsumeroAnalysis,
  turn: Side,
): Pick<
  PositionEndgameAnalysis,
  'matePlies' | 'threatMatePlies' | 'mateAttacker' | 'mateMove'
> {
  const attacker = oppositeSide(turn);
  const threatOnOpp = base.kingThreats[attacker];
  const threatOnTurn = base.kingThreats[turn];

  if (
    base.immediateMate.hasMate &&
    base.immediateMate.attacker === turn &&
    base.immediateMate.mateInPlies
  ) {
    return {
      matePlies: base.immediateMate.mateInPlies,
      threatMatePlies: base.immediateMate.mateInPlies,
      mateAttacker: turn,
      mateMove: base.immediateMate.firstMove ?? threatOnOpp?.keyMove ?? null,
    };
  }

  if (threatOnOpp?.kind === 'FORCED_MATE') {
    return {
      matePlies: threatOnOpp.plies ?? null,
      threatMatePlies: threatOnOpp.plies ?? null,
      mateAttacker: turn,
      mateMove: threatOnOpp.keyMove ?? base.immediateMate.firstMove ?? null,
    };
  }

  if (threatOnTurn?.kind === 'CHECK_NO_ESCAPE') {
    const remPlies =
      threatOnTurn.plies !== null && threatOnTurn.plies > 0
        ? threatOnTurn.plies
        : null;
    return {
      matePlies: remPlies,
      threatMatePlies: remPlies,
      mateAttacker: attacker,
      mateMove: null,
    };
  }

  const threatPlies =
    (base.hisshi.isHisshi ? base.hisshi.threatMatePlies : null) ??
    (base.tsumero.isTsumero ? base.tsumero.threatMatePlies : null) ??
    (base.nitesuki.isNitesuki ? base.nitesuki.followUpMatePlies : null) ??
    threatOnTurn?.plies ??
    null;

  return {
    matePlies: null,
    threatMatePlies: threatPlies,
    mateAttacker: null,
    mateMove: null,
  };
}

/**
 * Attaches already-computed Attack Assist and/or Defense Assist candidates directly onto
 * a `PositionEndgameAnalysis` object without recomputing, forming the single tactical brain
 * shared by UI Status Cards, Assist panels, Kifu, and BOTH AI thinking modes.
 */
export function attachTacticalCandidatesToAnalysis(
  analysis: MateTsumeroAnalysis | PositionEndgameAnalysis | null,
  turn: Side,
  attackAssist?: AttackAssistResult | null,
  defenseData?: {
    active: boolean;
    totalSafeMoves: number;
    threatMatePlies?: number | null;
    counterAttackDefenseMoves: SharedDefenseCandidate[];
    safeDefenseMoves: SharedDefenseCandidate[];
  } | null,
): PositionEndgameAnalysis | null {
  if (!analysis) return null;
  const existing = analysis as PositionEndgameAnalysis;
  const baseSummary = buildPositionEndgameSummary(analysis, turn);

  const activeAtk =
    attackAssist &&
    attackAssist.active &&
    !attackAssist.isUndefendedThreat &&
    attackAssist.attackerSide === turn
      ? attackAssist
      : existing.attackAssist &&
          existing.attackAssist.active &&
          !existing.attackAssist.isUndefendedThreat &&
          existing.attackAssist.attackerSide === turn
        ? existing.attackAssist
        : null;

  const hisshiMoves = activeAtk
    ? (activeAtk.hisshiMoves ??
      activeAtk.candidates.filter((c) => c.level === 'hisshi'))
    : existing.hisshiMoves;
  const tsumeroMoves = activeAtk
    ? (activeAtk.tsumeroMoves ??
      activeAtk.candidates.filter((c) => c.level === 'tsumero'))
    : existing.tsumeroMoves;
  const nitesukiMoves = activeAtk
    ? (activeAtk.nitesukiMoves ??
      activeAtk.candidates.filter((c) => c.level === 'nitesuki'))
    : existing.nitesukiMoves;

  let matePlies = baseSummary.matePlies;
  let threatMatePlies = baseSummary.threatMatePlies;
  let mateAttacker = baseSummary.mateAttacker;
  let mateMove = baseSummary.mateMove;

  if (
    matePlies === null &&
    defenseData?.active &&
    defenseData.totalSafeMoves === 0 &&
    defenseData.threatMatePlies
  ) {
    threatMatePlies = defenseData.threatMatePlies;
    if (analysis.kingThreats[turn]?.kind === 'CHECK_NO_ESCAPE') {
      matePlies = defenseData.threatMatePlies;
      mateAttacker = oppositeSide(turn);
    }
  }

  if (
    !mateMove &&
    activeAtk &&
    activeAtk.level === 'mate' &&
    activeAtk.candidates.length > 0
  ) {
    mateMove = activeAtk.candidates[0].move;
    if (matePlies === null && activeAtk.candidates[0].matePlies) {
      matePlies = activeAtk.candidates[0].matePlies;
      threatMatePlies = activeAtk.candidates[0].matePlies;
      mateAttacker = turn;
    }
  }

  return {
    ...analysis,
    matePlies,
    threatMatePlies,
    mateAttacker,
    mateMove,
    hisshiMoves,
    tsumeroMoves,
    nitesukiMoves,
    attackAssist: activeAtk,
    counterAttackDefenseMoves:
      defenseData !== undefined
        ? (defenseData?.counterAttackDefenseMoves ?? [])
        : existing.counterAttackDefenseMoves,
    safeDefenseMoves:
      defenseData !== undefined
        ? (defenseData?.safeDefenseMoves ?? [])
        : existing.safeDefenseMoves,
    defenseActive:
      defenseData !== undefined
        ? Boolean(defenseData?.active)
        : existing.defenseActive,
    defenseTotalSafeMoves:
      defenseData !== undefined
        ? defenseData?.totalSafeMoves
        : existing.defenseTotalSafeMoves,
  };
}

export function analyzeEndgamePosition(
  state: ShogiState,
  playerSide: Side = 'SENTE',
  options?: EndgamePositionOptions,
): PositionEndgameAnalysis {
  const base = analyzeMateAndTsumero(state, playerSide, {
    ...options,
    skipNitesuki: true,
  });

  if (state.resolution.type !== 'ONGOING') {
    return {
      ...base,
      matePlies: null,
      threatMatePlies: null,
      mateAttacker: null,
      mateMove: null,
      timedOut: false,
      hisshiTimedOut: false,
      tsumeroTimedOut: false,
      nitesukiTimedOut: false,
      mateTimedOut: false,
    };
  }

  const defender = state.turn;
  const attacker = oppositeSide(defender);
  let immediateMate = base.immediateMate;
  let tsumero = base.tsumero;
  let hisshi = base.hisshi;
  let tsumeroNogare = base.tsumeroNogare;
  let nitesuki = base.nitesuki;
  const kingThreats: Record<Side, SideThreatStatus> = {
    SENTE: {...base.kingThreats.SENTE},
    GOTE: {...base.kingThreats.GOTE},
  };
  let mate7TimedOut = false;
  let evasionTimedOut = false;
  let practicalTsumeroTimedOut = false;

  // 1. Bounded 7-ply forced mate check for `defender` (side currently to move)
  if (
    !immediateMate.hasMate &&
    !options?.skipSevenPly &&
    shouldTriggerSevenPlyMate(state.board, state.hands, defender)
  ) {
    const mate7 = findBoundedSevenPlyMate(state.board, state.hands, defender, {
      maxNodes: options?.sevenPlyMaxNodes ?? 850,
      maxMs: options?.sevenPlyMaxTimeMs ?? 15,
      skipTriggerGate: true,
    });
    if (mate7.hasMate && mate7.firstMove && mate7.mateInPlies) {
      immediateMate = {
        hasMate: true,
        mateInPlies: mate7.mateInPlies,
        attacker: defender,
        firstMove: mate7.firstMove,
        pv: mate7.pv,
        timedOut: false,
        nodesUsed: mate7.nodesUsed,
      };
      kingThreats[attacker] = {
        kind: 'FORCED_MATE',
        plies: mate7.mateInPlies,
        keyMove: mate7.firstMove,
      };
      // Match analyzeMateAndTsumero priority: when side to move already has immediate forced mate,
      // opponent's hisshi / tsumeroNogare / nitesuki are superseded
      if (hisshi.isHisshi) {
        hisshi = {
          isHisshi: false,
          defender,
          attacker,
          threatMatePlies: null,
          hadFutileCheck: false,
          timedOut: false,
        };
      }
      if (tsumeroNogare.isTsumeroNogare) {
        tsumeroNogare = {
          isTsumeroNogare: false,
          attacker,
          defender,
          threatMatePlies: null,
          isCounterHisshi: false,
        };
      }
    } else if (mate7.timedOut) {
      mate7TimedOut = true;
      immediateMate = {
        ...immediateMate,
        timedOut: true,
      };
    }
  }

  // 1b. Defender-in-Check Deep Evasion Mate Verification (up to 5-ply on <=6 evasions, bounded 7-ply on <=2 evasions):
  //     Tracks exact worst-case defender resistance (`maxEvasionMatePlies` — e.g., 5 after ply 183, 3 after ply 185,
  //     1 after ply 187 of a 7-ply mate) so Status Cards & Kifu ALWAYS know the exact `残り○手詰` on BOTH sides!
  const defenderInCheck = isInCheck(state.board, defender);
  const needsExactEvasionPlies =
    kingThreats[defender].kind !== 'CHECK_NO_ESCAPE' ||
    kingThreats[defender].plies === null ||
    kingThreats[defender].plies <= 0;
  if (defenderInCheck && !immediateMate.hasMate && needsExactEvasionPlies) {
    const evasions = generateEvasionMoves(state.board, state.hands, defender);
    if (evasions.length === 0) {
      kingThreats[defender] = {
        kind: 'CHECK_NO_ESCAPE',
        plies: 1,
        someEvasionsMate: true,
      };
    } else if (evasions.length <= 6) {
      const prevThreatOnDef = options?.prevAnalysis?.kingThreats?.[defender];
      const prevAttackerHadMate = Boolean(
        prevThreatOnDef?.kind === 'FORCED_MATE' ||
          prevThreatOnDef?.kind === 'CHECK_NO_ESCAPE' ||
          (options?.prevAnalysis?.immediateMate?.hasMate &&
            options.prevAnalysis.immediateMate.attacker === attacker),
      );
      const totalBudgetMs = Math.max(
        options?.evasionMaxTimeMs ?? (prevAttackerHadMate ? 36 : 24),
        prevAttackerHadMate ? 32 : 20,
      );
      const deadline = performance.now() + Math.min(48, totalBudgetMs);
      let allEvasionsMated = true;
      let someEvasionsMate = Boolean(kingThreats[defender].someEvasionsMate);
      let maxEvasionMatePlies: MatePlyDepth = 1;
      let safeEvasion: ShogiMove | undefined;
      let timedOut = false;

      for (let i = 0; i < evasions.length; i++) {
        const ev = evasions[i];
        const {board: nb, hands: nh} = applyMoveRaw(
          state.board,
          state.hands,
          ev,
          defender,
        );

        // If defender's evasion checkmates attacker outright, defender escaped!
        if (!hasAnyLegalMove(nb, nh, attacker, true)) {
          allEvasionsMated = false;
          safeEvasion = ev;
          break;
        }

        // Fast exact 1-ply mate check (< 0.15ms)
        if (findOnePlyMate(nb, nh, attacker)) {
          someEvasionsMate = true;
          continue;
        }

        const remainingMs = deadline - performance.now();
        if (remainingMs <= 1.0) {
          allEvasionsMated = false;
          timedOut = true;
          break;
        }

        const remainingCount = Math.max(1, evasions.length - i);
        const perMoveMs = Math.max(
          4.0,
          Math.min(
            evasions.length === 1 ? 30 : 20,
            remainingMs / remainingCount,
          ),
        );
        const perMoveNodes =
          evasions.length === 1 ? 7500 : evasions.length === 2 ? 5000 : 3500;

        const oppMate = findForcedMate(createCleanState(nb, nh, attacker, ev), {
          minPlies: 3,
          maxPlies: 5,
          maxTimeMs: perMoveMs,
          maxNodes: perMoveNodes,
        });

        if (
          oppMate.hasMate &&
          (oppMate.mateInPlies === 1 ||
            oppMate.mateInPlies === 3 ||
            oppMate.mateInPlies === 5)
        ) {
          someEvasionsMate = true;
          if (oppMate.mateInPlies > maxEvasionMatePlies) {
            maxEvasionMatePlies = oppMate.mateInPlies;
          }
          continue;
        }

        // Optional bounded 7-ply verification for single/double-evasion deep forced mate chains
        const rem7Ms = deadline - performance.now();
        if (
          !oppMate.timedOut &&
          !options?.skipSevenPly &&
          evasions.length <= 2 &&
          rem7Ms > 4.0 &&
          shouldTriggerSevenPlyMate(nb, nh, attacker)
        ) {
          const mate7 = findBoundedSevenPlyMate(nb, nh, attacker, {
            maxNodes: prevAttackerHadMate ? 750 : 520,
            maxMs: Math.min(prevAttackerHadMate ? 16 : 10, rem7Ms - 1),
            skipTriggerGate: true,
          });
          if (mate7.hasMate && mate7.mateInPlies) {
            someEvasionsMate = true;
            if (mate7.mateInPlies > maxEvasionMatePlies) {
              maxEvasionMatePlies = mate7.mateInPlies;
            }
            continue;
          }
          if (mate7.timedOut) {
            allEvasionsMated = false;
            timedOut = true;
            break;
          }
        }

        if (oppMate.timedOut) {
          allEvasionsMated = false;
          timedOut = true;
          break;
        }

        // Verified safe escape found -> fail-fast immediately!
        allEvasionsMated = false;
        safeEvasion = ev;
        break;
      }

      if (timedOut) {
        evasionTimedOut = true;
      }

      if (allEvasionsMated && !timedOut) {
        kingThreats[defender] = {
          kind: 'CHECK_NO_ESCAPE',
          plies: maxEvasionMatePlies,
          someEvasionsMate: true,
        };
      } else if (
        kingThreats[defender].kind !== 'CHECK_NO_ESCAPE' &&
        (safeEvasion || someEvasionsMate)
      ) {
        kingThreats[defender] = {
          kind: 'CHECK_WITH_ESCAPE',
          plies: null,
          someEvasionsMate,
          keyMove: safeEvasion ?? kingThreats[defender].keyMove,
        };
      }
    }
  }

  // 2. Practical Real-Tsumero Filter (Conditions ①, ②) with Tri-State Timeout Handling:
  //    ONLY reject an already-detected `詰めろ` when PROVEN hollow (`status === 'NONE'`).
  //    If the practical check times out (`status === 'TIMEOUT'`), PRESERVE `tsumero` and
  //    propagate `tsumeroTimedOut = true` so genuine `詰めろ` NEVER flickers into `[再・詰めろ]`!
  let rejectedAsHollowTsumero = false;

  if (
    !defenderInCheck &&
    !immediateMate.hasMate &&
    tsumero.isTsumero &&
    !hisshi.isHisshi
  ) {
    const practicalEval = evaluatePracticalTsumeroMove(
      null,
      null,
      attacker,
      options?.lastMove !== undefined ? options.lastMove : state.lastMove,
      state.board,
      state.hands,
      5,
      {
        maxNodes:
          options?.practicalTsumeroMaxNodes ??
          DEFAULT_PRACTICAL_TSUMERO_MAX_NODES,
        safetyMaxMs: DEFAULT_PRACTICAL_TSUMERO_SAFETY_MS,
        skipSelfMateCheck: true,
        mode: 'tsumero',
      },
    );
    if (practicalEval.status === 'NONE') {
      rejectedAsHollowTsumero = true;
      tsumero = {
        isTsumero: false,
        defender,
        attacker,
        threatMatePlies: null,
        timedOut: false,
      };
      tsumeroNogare = {
        isTsumeroNogare: false,
        attacker,
        defender,
        threatMatePlies: null,
        isCounterHisshi: false,
      };
      kingThreats[defender] = {kind: 'NONE', plies: null};
    } else if (practicalEval.status === 'TIMEOUT') {
      practicalTsumeroTimedOut = true;
      tsumero = {
        ...tsumero,
        timedOut: true,
      };
    }
  }

  // 3. Condition ④: Practical `二手すき` detection (built strictly on practical tsumero ①〜③)
  //    Threads optional `options?.lastMove` so post-move timeline calls filter out unrelated moves.
  if (
    !defenderInCheck &&
    !immediateMate.hasMate &&
    !tsumero.isTsumero &&
    !hisshi.isHisshi &&
    !rejectedAsHollowTsumero &&
    !options?.skipNitesuki
  ) {
    nitesuki = findPracticalNitesuki(state, {
      maxNodes: options?.nitesukiMaxNodes ?? DEFAULT_NITESUKI_MAX_NODES,
      safetyMaxMs:
        options?.nitesukiMaxTimeMs !== undefined
          ? Math.max(options.nitesukiMaxTimeMs, 45)
          : DEFAULT_NITESUKI_SAFETY_MS,
      maxCandidates: 12,
      ...(options?.lastMove !== undefined ? {lastMove: options.lastMove} : {}),
    });
    if (nitesuki.isNitesuki) {
      kingThreats[defender] = {
        kind: 'NITESUKI',
        plies: nitesuki.followUpMatePlies,
        threatMove: nitesuki.setupMove,
      };
    }
  }

  const mateTimedOut = Boolean(
    immediateMate.timedOut || mate7TimedOut || evasionTimedOut,
  );
  const hisshiTimedOut = Boolean(hisshi.timedOut);
  const tsumeroTimedOut = Boolean(
    tsumero.timedOut || practicalTsumeroTimedOut,
  );
  const nitesukiTimedOut = Boolean(nitesuki.timedOut);
  const anyTimedOut = Boolean(
    mateTimedOut || hisshiTimedOut || tsumeroTimedOut || nitesukiTimedOut,
  );

  const oppOfPlayer = oppositeSide(playerSide);
  const assembled: MateTsumeroAnalysis = {
    immediateMate,
    tsumero,
    hisshi,
    tsumeroNogare,
    nitesuki,
    kingThreats,
    playerAttack: kingThreats[oppOfPlayer],
    opponentThreat: kingThreats[playerSide],
  };
  const summary = buildPositionEndgameSummary(assembled, defender);
  return {
    ...assembled,
    ...summary,
    timedOut: anyTimedOut,
    hisshiTimedOut,
    tsumeroTimedOut,
    nitesukiTimedOut,
    mateTimedOut,
  };
}

/** Alias preserving clear single-brain naming alongside `analyzeEndgamePosition`. */
export const analyzePositionEndgame = analyzeEndgamePosition;

// ============================================================================
// ATTACK ASSIST ANALYZER (Tier-3 攻めアシスト + 放置時の狙い筋 + 短い読み筋)
// ============================================================================

function hasAttackingProximity(
  board: Board,
  hands: Hands,
  attackerSide: Side,
  defKing: [number, number],
  knownAnalysis?: MateTsumeroAnalysis | null,
): boolean {
  const defenderSide = oppositeSide(attackerSide);
  const knownThreat = knownAnalysis?.kingThreats?.[defenderSide];
  if (knownThreat && knownThreat.kind !== 'NONE') {
    return true;
  }
  if (
    knownAnalysis?.immediateMate?.hasMate &&
    knownAnalysis.immediateMate.attacker === attackerSide
  ) {
    return true;
  }

  const [kr, kc] = defKing;
  let nearDist2 = 0;
  let nearDist3 = 0;
  let nearDist4 = 0;
  let alignedMajorNear = false;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== attackerSide || p.type === 'K') continue;
      const dist = Math.max(Math.abs(r - kr), Math.abs(c - kc));
      if (dist <= 2) {
        nearDist2 += 1;
        nearDist3 += 1;
        nearDist4 += 1;
      } else if (dist <= 3) {
        nearDist3 += 1;
        nearDist4 += 1;
      } else if (dist <= 4) {
        nearDist4 += 1;
      }

      if (p.type === 'R') {
        if (Math.abs(r - kr) <= 1 || Math.abs(c - kc) <= 1) {
          alignedMajorNear = true;
        }
      } else if (p.type === 'B') {
        const dr = Math.abs(r - kr);
        const dc = Math.abs(c - kc);
        if (Math.abs(dr - dc) <= 1 && dist <= 5) {
          alignedMajorNear = true;
        }
      } else if (p.type === 'L' && !p.promoted) {
        const forwardDir = attackerSide === 'SENTE' ? -1 : 1;
        if (c === kc && (kr - r) * forwardDir > 0 && Math.abs(kr - r) <= 5) {
          alignedMajorNear = true;
        }
      }
    }
  }

  if (nearDist2 >= 1) return true;
  if (nearDist3 >= 2) return true;
  if (alignedMajorNear && nearDist3 >= 1) return true;

  const h = hands[attackerSide];
  const attackingHandCount = h.R * 2 + h.B * 2 + h.G + h.S + h.N + h.L;
  if (attackingHandCount >= 2 && (nearDist3 >= 1 || alignedMajorNear)) {
    return true;
  }
  if (attackingHandCount >= 3 && nearDist4 >= 1) {
    return true;
  }

  return false;
}

/**
 * Scores & selects up to `limit` focused non-checking attacking candidates around `defKing`,
 * strictly filtering out senseless unpromoted `飛・角・歩` moves (Upgrade 2).
 */
function selectFocusedAttackCandidates(
  board: Board,
  hands: Hands,
  attackerSide: Side,
  defKing: [number, number],
  legalMoves: ShogiMove[],
  limit: number,
): {move: ShogiMove; moveKey: string; nb: Board; nh: Hands; score: number}[] {
  const defenderSide = oppositeSide(attackerSide);
  const [kr, kc] = defKing;
  const sensibleMoves = filterSensibleMoves(legalMoves);
  const preliminary: {move: ShogiMove; prio: number}[] = [];

  for (const m of sensibleMoves) {
    const dist = Math.max(Math.abs(m.toRow - kr), Math.abs(m.toCol - kc));
    const isNear2 = dist <= 2;
    const isNear3Tactical =
      dist <= 3 && (m.captured !== null || m.promote);

    let isMajorLineCut = false;
    if (
      !isNear2 &&
      !isNear3Tactical &&
      (m.pieceType === 'R' || m.pieceType === 'B')
    ) {
      if (m.pieceType === 'R') {
        isMajorLineCut =
          dist <= 4 &&
          (Math.abs(m.toRow - kr) <= 1 || Math.abs(m.toCol - kc) <= 1);
      } else {
        const dr = Math.abs(m.toRow - kr);
        const dc = Math.abs(m.toCol - kc);
        isMajorLineCut = dist <= 4 && Math.abs(dr - dc) <= 1;
      }
    }

    if (!isNear2 && !isNear3Tactical && !isMajorLineCut) continue;

    let prio = 0;
    if (dist === 1) prio += 320;
    else if (dist === 2) prio += 175;
    else if (dist === 3) prio += 85;
    else prio += 45;

    if (m.captured) {
      const cap = m.captured;
      prio +=
        cap.promoted || cap.type === 'R' || cap.type === 'B'
          ? 240
          : cap.type === 'G' || cap.type === 'S'
            ? 190
            : 110;
    }
    if (m.promote) prio += 160;

    if (m.isDrop) {
      if (m.pieceType === 'G') prio += 135;
      else if (m.pieceType === 'S') prio += 115;
      else if (m.pieceType === 'R' || m.pieceType === 'B') prio += 125;
      else if (m.pieceType === 'N') prio += 95;
      else if (m.pieceType === 'L') prio += 65;
      else prio += 45;
    } else {
      const fromP =
        m.fromRow !== undefined && m.fromCol !== undefined
          ? board[m.fromRow]?.[m.fromCol]
          : null;
      if (fromP?.promoted) prio += 140;
      else if (m.pieceType === 'R' || m.pieceType === 'B') prio += 120;
      else if (m.pieceType === 'G' || m.pieceType === 'S') prio += 95;
      else if (m.pieceType === 'N') prio += 65;
    }

    // Prefer materially sound moves earlier in the scan order
    const see = evaluateMoveSEE(board, m, attackerSide);
    if (see < -200) prio -= 90;

    preliminary.push({move: m, prio});
  }

  preliminary.sort((a, b) => b.prio - a.prio);

  const result: {
    move: ShogiMove;
    moveKey: string;
    nb: Board;
    nh: Hands;
    score: number;
  }[] = [];

  const scanCap = Math.min(preliminary.length, limit * 2 + 12);
  for (let i = 0; i < scanCap && result.length < limit; i++) {
    const item = preliminary[i];
    const {board: nb, hands: nh} = applyMoveRaw(
      board,
      hands,
      item.move,
      attackerSide,
    );
    if (isInCheck(nb, defenderSide)) continue;
    result.push({
      move: item.move,
      moveKey: getMoveKey(item.move),
      nb,
      nh,
      score: item.prio,
    });
  }

  return result;
}

/**
 * Generates up to `limit` ultra-fast focused non-checking follow-up moves on `(board, hands)`
 * around `defKing` for Level 4 (`二手すき` 2-step line discovery).
 */
function generateFastFollowUpCandidates(
  board: Board,
  hands: Hands,
  attackerSide: Side,
  defKing: [number, number],
  limit = 6,
): ShogiMove[] {
  const defenderSide = oppositeSide(attackerSide);
  const [kr, kc] = defKing;
  const scored: {move: ShogiMove; prio: number}[] = [];

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== attackerSide || p.type === 'K') continue;
      const targets = getPseudoBoardTargets(board, r, c);
      for (const [tr, tc] of targets) {
        const dist = Math.max(Math.abs(tr - kr), Math.abs(tc - kc));
        if (dist > 2) continue;
        const captured = board[tr][tc];
        const eligiblePromo =
          !p.promoted &&
          canPromotePieceType(p.type) &&
          (isInPromotionZone(r, attackerSide) ||
            isInPromotionZone(tr, attackerSide));
        const forcedPromo = !p.promoted && mustPromote(p.type, tr, attackerSide);
        const promote = forcedPromo || eligiblePromo;

        const cand: ShogiMove = {
          isDrop: false,
          fromRow: r,
          fromCol: c,
          toRow: tr,
          toCol: tc,
          pieceType: p.type,
          promote,
          couldPromote: !forcedPromo && eligiblePromo,
          captured,
        };
        const {board: nb} = applyMoveRaw(board, hands, cand, attackerSide);
        if (isInCheck(nb, attackerSide) || isInCheck(nb, defenderSide)) {
          continue;
        }
        let prio = dist === 1 ? 260 : 120;
        if (captured) prio += 150;
        if (promote || p.promoted) prio += 110;
        if (p.type === 'R' || p.type === 'B' || p.type === 'G') prio += 70;
        scored.push({move: cand, prio});
      }
    }
  }

  const minR = Math.max(0, kr - 1);
  const maxR = Math.min(8, kr + 1);
  const minC = Math.max(0, kc - 1);
  const maxC = Math.min(8, kc + 1);

  for (const hType of HAND_ORDER) {
    if (hands[attackerSide][hType] <= 0) continue;
    for (let r = minR; r <= maxR; r++) {
      if (mustPromote(hType, r, attackerSide)) continue;
      for (let c = minC; c <= maxC; c++) {
        if (board[r][c] !== null) continue;
        if (hType === 'P' && hasUnpromotedPawnInCol(board, c, attackerSide)) {
          continue;
        }
        if (!inBounds(r, c)) continue;
        const dropMove: ShogiMove = {
          isDrop: true,
          toRow: r,
          toCol: c,
          pieceType: hType,
          promote: false,
          couldPromote: false,
          captured: null,
        };
        const {board: nb} = applyMoveRaw(board, hands, dropMove, attackerSide);
        if (isInCheck(nb, attackerSide) || isInCheck(nb, defenderSide)) {
          continue;
        }
        let prio = 210;
        if (hType === 'G' || hType === 'R' || hType === 'B') prio += 85;
        else if (hType === 'S') prio += 65;
        scored.push({move: dropMove, prio});
      }
    }
  }

  if (scored.length === 0) return [];
  scored.sort((a, b) => b.prio - a.prio);
  return filterSensibleMoves(scored.slice(0, limit).map((x) => x.move));
}

function resolveUndefendedThreatKind(
  knownAnalysis: MateTsumeroAnalysis | null | undefined,
  defenderSide: Side,
): UndefendedThreatKind | null {
  if (!knownAnalysis) return null;
  const kingThreat = knownAnalysis.kingThreats?.[defenderSide];
  if (
    (knownAnalysis.hisshi?.isHisshi &&
      knownAnalysis.hisshi.defender === defenderSide) ||
    kingThreat?.kind === 'HISSHI'
  ) {
    return 'hisshi';
  }
  if (
    (knownAnalysis.tsumero?.isTsumero &&
      knownAnalysis.tsumero.defender === defenderSide) ||
    kingThreat?.kind === 'TSUMERO' ||
    kingThreat?.kind === 'TSUMERO_NOGARE'
  ) {
    return 'tsumero';
  }
  if (
    (knownAnalysis.nitesuki?.isNitesuki &&
      knownAnalysis.nitesuki.defender === defenderSide) ||
    kingThreat?.kind === 'NITESUKI'
  ) {
    return 'nitesuki';
  }
  return null;
}

/**
 * Shared mate candidate collector: finds up to `maxCount` distinct mating first moves
 * (`1 -> 3 -> 5 -> 7` plies) on `(board, hands)` for `attackerSide`, filtering out
 * senseless unpromoted `飛・角・歩` moves and populating `followUpLine` from PV!
 */
function collectMateCandidates(
  board: Board,
  hands: Hands,
  attackerSide: Side,
  defenderSide: Side,
  defKing: [number, number],
  baseState: ShogiState,
  primaryMove: ShogiMove,
  primaryPlies: MatePlyDepth,
  primaryPv: ShogiMove[] | undefined,
  maxCount: number,
  deadline: number,
  attackMoveMap: Map<string, AttackAssistLevel>,
  categoryLabel: string,
  lineKind: 'mate' | 'threat',
): AttackCandidate[] {
  const mateCandidates: AttackCandidate[] = [];
  const seenKeys = new Set<string>();
  const seenSquareSig = new Set<string>();
  const moveSqSig = (m: ShogiMove) =>
    m.isDrop
      ? `D:${m.pieceType}:${m.toRow},${m.toCol}`
      : `M:${m.fromRow},${m.fromCol}:${m.toRow},${m.toCol}`;

  // Upgrade senseless unpromoted R/B/P primary move to its promoted sibling if legal
  const upgradeSensibleMove = (m: ShogiMove): ShogiMove => {
    if (
      !m.isDrop &&
      !m.promote &&
      m.couldPromote &&
      (m.pieceType === 'R' || m.pieceType === 'B' || m.pieceType === 'P')
    ) {
      const upgraded = {...m, promote: true};
      const {board: nb} = applyMoveRaw(board, hands, upgraded, attackerSide);
      if (!isInCheck(nb, attackerSide) && isInCheck(nb, defenderSide)) {
        return upgraded;
      }
    }
    return m;
  };

  const pushMateMove = (
    rawM: ShogiMove,
    plies: MatePlyDepth,
    prePv?: ShogiMove[],
  ) => {
    const m = upgradeSensibleMove(rawM);
    const mKey = getMoveKey(m);
    if (seenKeys.has(mKey)) return;
    seenKeys.add(mKey);
    attackMoveMap.set(mKey, 'mate');

    const sig = moveSqSig(m);
    if (mateCandidates.length < maxCount && !seenSquareSig.has(sig)) {
      seenSquareSig.add(sig);
      const kifuLabel = formatKifuNotation(baseState, m, attackerSide);
      const route = formatMoveRoute(m);
      const reason = describeMoveReason(
        board,
        hands,
        attackerSide,
        m,
        'attack',
        {attackLevel: 'mate', isImmediateCheckmate: plies === 1},
      );
      const pv = extractForcedMatePV(
        board,
        hands,
        attackerSide,
        m,
        plies,
        3,
        3.5,
        prePv,
      );
      const followUpLine = formatShortContinuationLine(
        board,
        hands,
        attackerSide,
        pv,
        plies,
        lineKind,
      );
      mateCandidates.push({
        move: m,
        moveKey: mKey,
        level: 'mate',
        kifuLabel,
        notation: kifuLabel,
        route,
        badgeLabel: `${plies}手詰`,
        categoryLabel,
        reason,
        matePlies: plies,
        followUpLine,
        displayLine: followUpLine ?? `${kifuLabel}（${route}／${plies}手詰）`,
        score: 100000 - plies * 1000,
      });
    }
  };

  pushMateMove(primaryMove, primaryPlies, primaryPv);

  const extraMateDeadline = Math.min(deadline, performance.now() + 8);
  if (
    mateCandidates.length < maxCount &&
    performance.now() < extraMateDeadline
  ) {
    const legalMovesForMate = filterSensibleMoves(
      getLegalMoves(board, hands, attackerSide),
    );
    const [kr, kc] = defKing;
    const extraChecks: {
      move: ShogiMove;
      nb: Board;
      nh: Hands;
      prio: number;
    }[] = [];

    for (const m of legalMovesForMate) {
      const mKey = getMoveKey(m);
      if (seenKeys.has(mKey)) continue;
      const dist = Math.max(Math.abs(m.toRow - kr), Math.abs(m.toCol - kc));
      const aligned =
        m.toRow === kr ||
        m.toCol === kc ||
        Math.abs(m.toRow - kr) === Math.abs(m.toCol - kc);
      if (dist > 2 && !aligned) continue;
      const {board: nb, hands: nh} = applyMoveRaw(board, hands, m, attackerSide);
      if (!isInCheck(nb, defenderSide)) continue;
      extraChecks.push({
        move: m,
        nb,
        nh,
        prio:
          (dist === 1 ? 200 : dist === 2 ? 100 : 40) + (m.captured ? 60 : 0),
      });
    }

    extraChecks.sort((a, b) => b.prio - a.prio);
    const maxExtraScan = Math.min(extraChecks.length, 12);
    for (let i = 0; i < maxExtraScan; i++) {
      if (mateCandidates.length >= maxCount) break;
      if (performance.now() > extraMateDeadline) break;
      const item = extraChecks[i];

      if (!hasAnyLegalMove(item.nb, item.nh, defenderSide, true)) {
        pushMateMove(item.move, 1, [item.move]);
        continue;
      }

      if (primaryPlies >= 3) {
        const evasions = getLegalMoves(item.nb, item.nh, defenderSide);
        if (evasions.length > 0 && evasions.length <= 6) {
          let allMatedIn1 = true;
          for (const ev of evasions) {
            const {board: nb2, hands: nh2} = applyMoveRaw(
              item.nb,
              item.nh,
              ev,
              defenderSide,
            );
            if (!findOnePlyMate(nb2, nh2, attackerSide)) {
              allMatedIn1 = false;
              break;
            }
          }
          if (allMatedIn1) {
            pushMateMove(item.move, 3);
          }
        }
      }
    }
  }

  mateCandidates.sort((a, b) => b.score - a.score);
  return mateCandidates.slice(0, maxCount);
}

/**
 * Computes cached Attack Assist candidates & move highlights for `attackerSide`.
 *
 * Includes:
 *  - Upgrade 1: Practical real-tsumero & practical nitesuki filtering (Conditions ①〜⑤)
 *  - Upgrade 2: Senseless unpromoted `飛・角・歩` exclusion
 *  - Upgrade 4: Concise 1-line `followUpLine` computed directly from solver PV
 *  - Upgrade 5: Shared bounded 7-ply mate detection (100% synced with AI & Tier-2!)
 */
export function analyzeAttackAssist(
  board: Board,
  hands: Hands,
  attackerSide: Side,
  maxCandidates = 3,
  options?: AnalyzeAttackAssistOptions,
): AttackAssistResult | null {
  const defenderSide = oppositeSide(attackerSide);
  const defKing = findKing(board, defenderSide);
  if (!defKing) return null;

  if (isInCheck(board, defenderSide)) {
    return null;
  }

  const isAttackerTurn =
    options?.currentTurn === undefined || options.currentTurn === attackerSide;
  const undefendedKind: UndefendedThreatKind | null = !isAttackerTurn
    ? resolveUndefendedThreatKind(options?.knownAnalysis, defenderSide)
    : null;

  if (!isAttackerTurn && options?.knownAnalysis && undefendedKind === null) {
    return null;
  }

  const clampedMax = Math.max(1, Math.min(3, maxCandidates));
  const modeSig = isAttackerTurn ? 'T' : `U:${undefendedKind ?? 'auto'}`;
  const cacheKey = `${computePositionKey(board, hands, attackerSide)}|${clampedMax}|${modeSig}`;
  const cached = getCachedAttackAssist(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  if (
    isAttackerTurn &&
    !options?.skipProximityGate &&
    !hasAttackingProximity(
      board,
      hands,
      attackerSide,
      defKing,
      options?.knownAnalysis,
    )
  ) {
    setCachedAttackAssist(cacheKey, null);
    return null;
  }

  const startMs = performance.now();
  const budgetMs = Math.max(10, options?.budgetMs ?? (isAttackerTurn ? 34 : 20));
  const deadline = startMs + budgetMs;
  const baseState = createCleanState(board, hands, attackerSide);
  const attackMoveMap = new Map<string, AttackAssistLevel>();
  let timedOut = false;

  // ==========================================================================
  // NON-TURN UNDEFENDED THREAT MODE (`isAttackerTurn === false`)
  // ==========================================================================
  if (!isAttackerTurn) {
    const knownThreatMove =
      options?.knownAnalysis?.tsumero?.defender === defenderSide
        ? options.knownAnalysis.tsumero.threatMove
        : options?.knownAnalysis?.kingThreats?.[defenderSide]?.threatMove;
    const knownThreatPlies =
      options?.knownAnalysis?.tsumero?.defender === defenderSide
        ? options.knownAnalysis.tsumero.threatMatePlies
        : null;

    if (
      undefendedKind === 'hisshi' ||
      undefendedKind === 'tsumero' ||
      undefendedKind === null
    ) {
      const mateRes = findForcedMate(baseState, {
        maxPlies: 5,
        maxTimeMs: Math.min(14, budgetMs * 0.52),
        maxNodes: 3800,
        hintFirstMove: knownThreatMove,
      });

      let resolvedPrimaryMove: ShogiMove | null =
        mateRes.hasMate && mateRes.firstMove
          ? mateRes.firstMove
          : undefendedKind !== null && knownThreatMove
            ? knownThreatMove
            : null;
      let resolvedPrimaryPlies: MatePlyDepth | null =
        mateRes.hasMate && mateRes.mateInPlies
          ? mateRes.mateInPlies
          : undefendedKind !== null && knownThreatPlies
            ? knownThreatPlies
            : null;
      let resolvedPrimaryPv: ShogiMove[] | undefined = mateRes.pv;

      if (
        !resolvedPrimaryMove &&
        performance.now() < deadline - 4 &&
        shouldTriggerSevenPlyMate(board, hands, attackerSide)
      ) {
        const mate7 = findBoundedSevenPlyMate(board, hands, attackerSide, {
          maxNodes: 650,
          maxMs: Math.min(12, Math.max(4, deadline - performance.now() - 2)),
          skipTriggerGate: true,
        });
        if (mate7.hasMate && mate7.firstMove && mate7.mateInPlies) {
          resolvedPrimaryMove = mate7.firstMove;
          resolvedPrimaryPlies = mate7.mateInPlies;
          resolvedPrimaryPv = mate7.pv;
        }
      }

      if (resolvedPrimaryMove && resolvedPrimaryPlies) {
        const effectiveKind: UndefendedThreatKind =
          undefendedKind ?? 'tsumero';
        const candidates = collectMateCandidates(
          board,
          hands,
          attackerSide,
          defenderSide,
          defKing,
          baseState,
          resolvedPrimaryMove,
          resolvedPrimaryPlies,
          resolvedPrimaryPv,
          clampedMax,
          deadline,
          attackMoveMap,
          effectiveKind === 'hisshi'
            ? '必至成立・次の詰み筋'
            : '放置時の詰み筋（詰めろ）',
          'threat',
        );
        const res: AttackAssistResult = {
          active: true,
          attackerSide,
          defenderSide,
          level: 'mate',
          levelLabel:
            effectiveKind === 'hisshi'
              ? '必至成立・次の詰み筋'
              : '放置時の狙い筋',
          isUndefendedThreat: true,
          threatKind: effectiveKind,
          candidates,
          attackMoveMap,
          timedOut: false,
        };
        setCachedAttackAssist(cacheKey, res);
        return res;
      }

      if (undefendedKind === 'hisshi' || undefendedKind === 'tsumero') {
        setCachedAttackAssist(cacheKey, null);
        return null;
      }
    }

    // 2. Non-turn practical `二手すき` (Condition ④: strictly built on practical tsumero ①〜③!)
    if (undefendedKind === 'nitesuki' || undefendedKind === null) {
      const maxNite = Math.min(2, clampedMax);
      const niteCandidates: AttackCandidate[] = [];
      const seenSqSig = new Set<string>();

      const knownSetupMove =
        options?.knownAnalysis?.nitesuki?.isNitesuki &&
        options.knownAnalysis.nitesuki.defender === defenderSide
          ? options.knownAnalysis.nitesuki.setupMove
          : undefined;

      const step1Pool: {
        move: ShogiMove;
        moveKey: string;
        nb: Board;
        nh: Hands;
        score: number;
      }[] = [];
      const queuedStep1Keys = new Set<string>();

      if (knownSetupMove) {
        const mKey = getMoveKey(knownSetupMove);
        const {board: nb, hands: nh} = applyMoveRaw(
          board,
          hands,
          knownSetupMove,
          attackerSide,
        );
        if (!isInCheck(nb, attackerSide) && !isInCheck(nb, defenderSide)) {
          queuedStep1Keys.add(mKey);
          step1Pool.push({
            move: knownSetupMove,
            moveKey: mKey,
            nb,
            nh,
            score: 10000,
          });
        }
      }

      const legalForNite = filterSensibleMoves(
        getLegalMoves(board, hands, attackerSide),
      );
      const focusedStep1 = selectFocusedAttackCandidates(
        board,
        hands,
        attackerSide,
        defKing,
        legalForNite,
        10,
      );
      for (const item of focusedStep1) {
        if (queuedStep1Keys.has(item.moveKey)) continue;
        queuedStep1Keys.add(item.moveKey);
        step1Pool.push(item);
      }

      for (let i = 0; i < step1Pool.length; i++) {
        if (niteCandidates.length >= maxNite) break;
        const rem = deadline - performance.now();
        if (i > 0 && rem <= 1.2) {
          timedOut = true;
          break;
        }
        const item = step1Pool[i];
        const sig = item.move.isDrop
          ? `D:${item.move.pieceType}:${item.move.toRow},${item.move.toCol}`
          : `M:${item.move.fromRow},${item.move.fromCol}:${item.move.toRow},${item.move.toCol}`;
        if (seenSqSig.has(sig)) continue;

        let followUpMove: ShogiMove | null = null;
        let followUpPlies: MatePlyDepth | null = null;

        const m1 = findOnePlyMate(item.nb, item.nh, attackerSide);
        if (m1) {
          followUpMove = m1;
          followUpPlies = 1;
        } else if (rem > 2.2) {
          const mate3 = findForcedMate(
            createCleanState(item.nb, item.nh, attackerSide),
            {
              minPlies: 3,
              maxPlies: 3,
              maxTimeMs: Math.min(3.8, rem),
              maxNodes: 750,
            },
          );
          if (mate3.hasMate && mate3.firstMove && mate3.mateInPlies) {
            followUpMove = mate3.firstMove;
            followUpPlies = mate3.mateInPlies;
          }
        }

        if (followUpMove && followUpPlies) {
          // Condition ④: 1st-step move MUST pass practical real-tsumero Conditions ①〜③!
          const practicalEval = evaluatePracticalTsumeroMove(
            board,
            hands,
            attackerSide,
            item.move,
            item.nb,
            item.nh,
            3,
            {
              maxNodes: 1600,
              safetyMaxMs: Math.min(30, Math.max(12, deadline - performance.now())),
            },
          );
          if (practicalEval.status === 'TIMEOUT') {
            timedOut = true;
            continue;
          }
          if (practicalEval.status === 'NONE') continue;

          seenSqSig.add(sig);
          attackMoveMap.set(item.moveKey, 'nitesuki');
          const move1Label = formatKifuNotation(
            baseState,
            item.move,
            attackerSide,
          );
          const move1Route = formatMoveRoute(item.move);
          const move2Label = formatKifuNotation(
            createCleanState(item.nb, item.nh, attackerSide, item.move),
            followUpMove,
            attackerSide,
          );
          const move2Route = formatMoveRoute(followUpMove);
          const reason = describeMoveReason(
            board,
            hands,
            attackerSide,
            item.move,
            'attack',
            {
              attackLevel: 'nitesuki',
              preApplied: {board: item.nb, hands: item.nh},
            },
          );
          const followUpLine =
            followUpPlies === 1
              ? `①詰めろ → ②放置なら ${move2Label} まで1手詰`
              : `①詰めろ → ②放置なら ${move2Label}…（${followUpPlies}手詰）`;
          niteCandidates.push({
            move: item.move,
            moveKey: item.moveKey,
            level: 'nitesuki',
            kifuLabel: move1Label,
            notation: move1Label,
            route: move1Route,
            badgeLabel: '詰めろ',
            categoryLabel: '放置時の狙い筋（2手で詰み圏）',
            reason,
            matePlies: followUpPlies,
            followUpMove,
            followUpKifuLabel: move2Label,
            followUpNotation: move2Label,
            followUpRoute: move2Route,
            followUpMatePlies: followUpPlies,
            followUpLine,
            displayLine:
              followUpPlies === 1
                ? `① ${move1Label}（${move1Route}・詰めろ）→ 放置なら ② ${move2Label}（${move2Route}／1手詰）`
                : `① ${move1Label}（${move1Route}・詰めろ）→ 放置なら ② ${move2Label}…（${move2Route}・${followUpPlies}手詰）`,
            score: 5000 + (followUpPlies === 1 ? 600 : 0) + item.score,
          });
        }
      }

      if (niteCandidates.length > 0) {
        const res: AttackAssistResult = {
          active: true,
          attackerSide,
          defenderSide,
          level: 'nitesuki',
          levelLabel: '放置時の狙い筋',
          isUndefendedThreat: true,
          threatKind: 'nitesuki',
          candidates: niteCandidates,
          attackMoveMap,
          timedOut,
        };
        setCachedAttackAssist(cacheKey, res);
        return res;
      }
    }

    setCachedAttackAssist(cacheKey, null);
    return null;
  }

  // ==========================================================================
  // ACTIVE-TURN LEVEL 1: 詰み筋あり (`mate` — 1/3/5手詰 + 共有軽量7手詰)
  // ==========================================================================
  const knownImm =
    options?.knownAnalysis?.immediateMate?.hasMate &&
    options.knownAnalysis.immediateMate.attacker === attackerSide &&
    options.knownAnalysis.immediateMate.firstMove &&
    options.knownAnalysis.immediateMate.mateInPlies
      ? options.knownAnalysis.immediateMate
      : null;

  let activeMateMove: ShogiMove | null = knownImm?.firstMove ?? null;
  let activeMatePlies: MatePlyDepth | null = knownImm?.mateInPlies ?? null;
  let activeMatePv: ShogiMove[] | undefined = knownImm?.pv;

  if (!activeMateMove) {
    const mateRes = findForcedMate(baseState, {
      maxPlies: 5,
      maxTimeMs: Math.min(14, budgetMs * 0.42),
      maxNodes: 3800,
    });
    if (mateRes.hasMate && mateRes.firstMove && mateRes.mateInPlies) {
      activeMateMove = mateRes.firstMove;
      activeMatePlies = mateRes.mateInPlies;
      activeMatePv = mateRes.pv;
    } else if (
      performance.now() < deadline - 5 &&
      shouldTriggerSevenPlyMate(board, hands, attackerSide)
    ) {
      // Upgrade 5: Share bounded 7-ply mate solver with Tier-3 Attack Assist!
      const mate7 = findBoundedSevenPlyMate(board, hands, attackerSide, {
        maxNodes: 850,
        maxMs: Math.min(15, Math.max(5, deadline - performance.now() - 3)),
        skipTriggerGate: true,
      });
      if (mate7.hasMate && mate7.firstMove && mate7.mateInPlies) {
        activeMateMove = mate7.firstMove;
        activeMatePlies = mate7.mateInPlies;
        activeMatePv = mate7.pv;
      }
    }
  }

  if (activeMateMove && activeMatePlies) {
    const mateCandidates = collectMateCandidates(
      board,
      hands,
      attackerSide,
      defenderSide,
      defKing,
      baseState,
      activeMateMove,
      activeMatePlies,
      activeMatePv,
      clampedMax,
      deadline,
      attackMoveMap,
      '詰み手順の初手',
      'mate',
    );
    const mateResult: AttackAssistResult = {
      active: true,
      attackerSide,
      defenderSide,
      level: 'mate',
      levelLabel: getAttackLevelLabel(
        'mate',
        mateCandidates[0]?.matePlies ?? activeMatePlies,
      ),
      isUndefendedThreat: false,
      candidates: mateCandidates,
      attackMoveMap,
      timedOut: false,
    };
    setCachedAttackAssist(cacheKey, mateResult);
    return mateResult;
  }

  // ==========================================================================
  // ACTIVE-TURN LEVELS 2 & 3: 必至 (`hisshi`) & 詰めろ (`tsumero`)
  // ==========================================================================
  const legalMoves = filterSensibleMoves(
    getLegalMoves(board, hands, attackerSide),
  );
  if (legalMoves.length === 0) {
    setCachedAttackAssist(cacheKey, null);
    return null;
  }

  const focused = selectFocusedAttackCandidates(
    board,
    hands,
    attackerSide,
    defKing,
    legalMoves,
    20,
  );
  if (focused.length === 0) {
    setCachedAttackAssist(cacheKey, null);
    return null;
  }

  const hisshiCandidates: AttackCandidate[] = [];
  const tsumeroCandidates: AttackCandidate[] = [];
  const safeAppliedForNitesuki: {
    move: ShogiMove;
    moveKey: string;
    nb: Board;
    nh: Hands;
    score: number;
  }[] = [];

  for (let i = 0; i < focused.length; i++) {
    const rem = deadline - performance.now();
    if (rem <= 1.5) {
      timedOut = true;
      break;
    }

    const cand = focused[i];

    // Condition ③ (fast 1-ply self-mate guard): reject immediate self-mate
    if (findOnePlyMate(cand.nb, cand.nh, defenderSide)) {
      continue;
    }

    const afterState = createCleanState(cand.nb, cand.nh, defenderSide, cand.move);

    const ts = findTsumero(afterState, {
      maxPlies: 3,
      maxTimeMs: Math.min(3.5, rem),
      maxNodes: 800,
    });

    if (ts.isTsumero && ts.threatMatePlies) {
      // Condition ③ (full 3/5-ply + bounded 7-ply self-mate guard)
      const remGuard = deadline - performance.now();
      if (remGuard > 2.2) {
        const selfMateCheckPlies: 3 | 5 = remGuard >= 6.0 ? 5 : 3;
        const oppCounterMate = findForcedMate(afterState, {
          minPlies: 3,
          maxPlies: selfMateCheckPlies,
          maxTimeMs: Math.min(selfMateCheckPlies === 5 ? 3.2 : 2.0, remGuard),
          maxNodes: selfMateCheckPlies === 5 ? 850 : 420,
        });
        if (oppCounterMate.hasMate) {
          continue;
        }
        const remGuard7 = deadline - performance.now();
        if (
          remGuard7 > 4.5 &&
          shouldTriggerSevenPlyMate(cand.nb, cand.nh, defenderSide)
        ) {
          const oppMate7 = findBoundedSevenPlyMate(
            cand.nb,
            cand.nh,
            defenderSide,
            {
              maxNodes: 400,
              maxMs: Math.min(4.5, remGuard7 - 2),
              skipTriggerGate: true,
            },
          );
          if (oppMate7.hasMate) {
            continue;
          }
        }
      }

      // Test if this Tsumero is unstoppable 必至 (excluding 無駄王手 / futile checks)
      let isHisshi = false;
      const remHisshi = deadline - performance.now();
      if (remHisshi > 4.0) {
        const hs = findHisshi(afterState, ts, {
          maxTimeMs: Math.min(7.5, remHisshi),
          maxPlies: 3,
          delayBudget: 1,
        });
        isHisshi = hs.isHisshi;
      }

      // Conditions ① & ② (Practical Real-Tsumero Filter):
      // Reject hollow fake tsumero moves (free-piece capture / hanging-piece capture dissolving threat)
      // while preserving genuine focal sacrifices and confirmed 必至!
      if (!isHisshi) {
        const practicalEval = evaluatePracticalTsumeroMove(
          board,
          hands,
          attackerSide,
          cand.move,
          cand.nb,
          cand.nh,
          5,
          {
            maxNodes: 2000,
            safetyMaxMs: Math.min(32, Math.max(12, deadline - performance.now())),
            skipSelfMateCheck: true,
            mode: 'tsumero',
          },
        );
        if (practicalEval.status === 'TIMEOUT') {
          timedOut = true;
        } else if (practicalEval.status === 'NONE') {
          continue;
        }
      }

      const kifuLabel = formatKifuNotation(baseState, cand.move, attackerSide);
      const route = formatMoveRoute(cand.move);
      const threatMove = ts.threatMove;
      const followUpKifuLabel = threatMove
        ? formatKifuNotation(
            createCleanState(cand.nb, cand.nh, attackerSide, cand.move),
            threatMove,
            attackerSide,
          )
        : undefined;
      const followUpRoute = threatMove
        ? formatMoveRoute(threatMove)
        : undefined;

      // Upgrade 4: Exact short punishment continuation line (`放置なら ▲○○ まで1手詰` / `放置なら ▲○○→△同○…（3手詰）`)
      let followUpLine: string | undefined;
      if (threatMove) {
        const threatPv = extractForcedMatePV(
          cand.nb,
          cand.nh,
          attackerSide,
          threatMove,
          ts.threatMatePlies,
          3,
          2.5,
          ts.threatPv,
        );
        followUpLine = formatShortContinuationLine(
          cand.nb,
          cand.nh,
          attackerSide,
          threatPv,
          ts.threatMatePlies,
          'threat',
          cand.move,
        );
      }

      if (isHisshi) {
        attackMoveMap.set(cand.moveKey, 'hisshi');
        const reason = describeMoveReason(
          board,
          hands,
          attackerSide,
          cand.move,
          'attack',
          {
            attackLevel: 'hisshi',
            preApplied: {board: cand.nb, hands: cand.nh},
          },
        );
        hisshiCandidates.push({
          move: cand.move,
          moveKey: cand.moveKey,
          level: 'hisshi',
          kifuLabel,
          notation: kifuLabel,
          route,
          badgeLabel: '必至',
          categoryLabel: '必至の決め手',
          reason,
          matePlies: ts.threatMatePlies,
          followUpMove: threatMove,
          followUpKifuLabel,
          followUpNotation: followUpKifuLabel,
          followUpRoute,
          followUpMatePlies: ts.threatMatePlies,
          followUpLine,
          displayLine:
            followUpLine ??
            (followUpKifuLabel && followUpRoute
              ? `放置なら ${followUpKifuLabel}（${followUpRoute}／${ts.threatMatePlies}手詰）`
              : undefined),
          score: 50000 + (ts.threatMatePlies === 1 ? 500 : 0) + cand.score,
        });
      } else {
        attackMoveMap.set(cand.moveKey, 'tsumero');
        const reason = describeMoveReason(
          board,
          hands,
          attackerSide,
          cand.move,
          'attack',
          {
            attackLevel: 'tsumero',
            preApplied: {board: cand.nb, hands: cand.nh},
          },
        );
        tsumeroCandidates.push({
          move: cand.move,
          moveKey: cand.moveKey,
          level: 'tsumero',
          kifuLabel,
          notation: kifuLabel,
          route,
          badgeLabel: '詰めろ',
          categoryLabel: '詰めろをかける手',
          reason,
          matePlies: ts.threatMatePlies,
          followUpMove: threatMove,
          followUpKifuLabel,
          followUpNotation: followUpKifuLabel,
          followUpRoute,
          followUpMatePlies: ts.threatMatePlies,
          followUpLine,
          displayLine:
            followUpLine ??
            (followUpKifuLabel && followUpRoute
              ? `放置なら ${followUpKifuLabel}（${followUpRoute}／${ts.threatMatePlies}手詰）`
              : undefined),
          score: 20000 + (ts.threatMatePlies === 1 ? 600 : 0) + cand.score,
        });
      }
    } else if (
      hisshiCandidates.length === 0 &&
      tsumeroCandidates.length === 0 &&
      safeAppliedForNitesuki.length < 8
    ) {
      safeAppliedForNitesuki.push(cand);
    }
  }

  const dedupeBySquare = (list: AttackCandidate[], maxN: number) => {
    const sorted = [...list].sort((a, b) => b.score - a.score);
    const out: AttackCandidate[] = [];
    const usedSig = new Set<string>();
    for (const item of sorted) {
      const sig = item.move.isDrop
        ? `D:${item.move.pieceType}:${item.move.toRow},${item.move.toCol}`
        : `M:${item.move.fromRow},${item.move.fromCol}:${item.move.toRow},${item.move.toCol}`;
      if (usedSig.has(sig)) continue;
      usedSig.add(sig);
      out.push(item);
      if (out.length >= maxN) break;
    }
    return out;
  };

  if (hisshiCandidates.length > 0) {
    const dedupedHisshi = dedupeBySquare(hisshiCandidates, clampedMax);
    const dedupedTsumero = dedupeBySquare(tsumeroCandidates, clampedMax);
    const res: AttackAssistResult = {
      active: true,
      attackerSide,
      defenderSide,
      level: 'hisshi',
      levelLabel: getAttackLevelLabel('hisshi'),
      isUndefendedThreat: false,
      candidates: dedupedHisshi,
      hisshiMoves: dedupedHisshi,
      tsumeroMoves: dedupedTsumero,
      nitesukiMoves: [],
      attackMoveMap,
      timedOut,
    };
    setCachedAttackAssist(cacheKey, res);
    return res;
  }

  if (tsumeroCandidates.length > 0) {
    const dedupedTsumero = dedupeBySquare(tsumeroCandidates, clampedMax);
    const res: AttackAssistResult = {
      active: true,
      attackerSide,
      defenderSide,
      level: 'tsumero',
      levelLabel: getAttackLevelLabel('tsumero'),
      isUndefendedThreat: false,
      candidates: dedupedTsumero,
      hisshiMoves: [],
      tsumeroMoves: dedupedTsumero,
      nitesukiMoves: [],
      attackMoveMap,
      timedOut,
    };
    setCachedAttackAssist(cacheKey, res);
    return res;
  }

  // ==========================================================================
  // ACTIVE-TURN LEVEL 4: 二手すき (`nitesuki` — strictly Condition ④ practical!)
  // ==========================================================================
  const nitesukiCandidates: AttackCandidate[] = [];
  if (
    safeAppliedForNitesuki.length > 0 &&
    performance.now() < deadline - 1.5
  ) {
    for (let i = 0; i < safeAppliedForNitesuki.length; i++) {
      if (nitesukiCandidates.length >= clampedMax) break;
      if (performance.now() > deadline - 1.0) {
        timedOut = true;
        break;
      }

      const item = safeAppliedForNitesuki[i];

      // Condition ④ (1st-step move m1 MUST pass Conditions ①, ②, ③ — no free-piece throwaway or self-mate!)
      const step1Eval = evaluatePracticalTsumeroMove(
        board,
        hands,
        attackerSide,
        item.move,
        item.nb,
        item.nh,
        3,
        {
          maxNodes: 1500,
          safetyMaxMs: Math.min(28, Math.max(12, deadline - performance.now())),
          mode: 'nitesuki',
        },
      );
      if (step1Eval.status === 'TIMEOUT') {
        timedOut = true;
        continue;
      }
      if (step1Eval.status === 'NONE') continue;

      const followUps = generateFastFollowUpCandidates(
        item.nb,
        item.nh,
        attackerSide,
        defKing,
        6,
      );

      let bestFollowUp: ShogiMove | null = null;
      let bestFollowUpMate: ShogiMove | null = null;
      let bestFollowUpNb2: Board | null = null;
      let bestFollowUpNh2: Hands | null = null;
      for (const m2 of followUps) {
        if (performance.now() > deadline - 0.5) {
          timedOut = true;
          break;
        }
        const {board: nb2, hands: nh2} = applyMoveRaw(
          item.nb,
          item.nh,
          m2,
          attackerSide,
        );
        const mate1AfterM2 = findOnePlyMate(nb2, nh2, attackerSide);
        if (mate1AfterM2) {
          // Verify step-2 tsumero move m2 itself passes practical Conditions ①, ②, ③!
          const step2Eval = evaluatePracticalTsumeroMove(
            item.nb,
            item.nh,
            attackerSide,
            m2,
            nb2,
            nh2,
            3,
            {
              maxNodes: 1400,
              safetyMaxMs: Math.min(25, Math.max(10, deadline - performance.now())),
              mode: 'tsumero',
            },
          );
          if (step2Eval.status === 'CONFIRMED') {
            bestFollowUp = m2;
            bestFollowUpMate = mate1AfterM2;
            bestFollowUpNb2 = nb2;
            bestFollowUpNh2 = nh2;
            break;
          }
          if (step2Eval.status === 'TIMEOUT') {
            timedOut = true;
          }
        }
      }

      if (bestFollowUp) {
        attackMoveMap.set(item.moveKey, 'nitesuki');
        const move1Label = formatKifuNotation(
          baseState,
          item.move,
          attackerSide,
        );
        const move1Route = formatMoveRoute(item.move);
        const move2Label = formatKifuNotation(
          createCleanState(item.nb, item.nh, attackerSide, item.move),
          bestFollowUp,
          attackerSide,
        );
        const move2Route = formatMoveRoute(bestFollowUp);
        const mate1Label =
          bestFollowUpMate && bestFollowUpNb2 && bestFollowUpNh2
            ? formatKifuNotation(
                createCleanState(
                  bestFollowUpNb2,
                  bestFollowUpNh2,
                  attackerSide,
                  bestFollowUp,
                ),
                bestFollowUpMate,
                attackerSide,
              )
            : null;
        const followUpMateDesc = mate1Label
          ? `次 ${mate1Label} で1手詰の詰めろ`
          : '次1手詰の詰めろ';
        const reason = describeMoveReason(
          board,
          hands,
          attackerSide,
          item.move,
          'attack',
          {
            attackLevel: 'nitesuki',
            preApplied: {board: item.nb, hands: item.nh},
          },
        );
        const followUpLine = `①詰めろ狙い → ②放置なら ${move2Label}（${followUpMateDesc}）`;
        nitesukiCandidates.push({
          move: item.move,
          moveKey: item.moveKey,
          level: 'nitesuki',
          kifuLabel: move1Label,
          notation: move1Label,
          route: move1Route,
          badgeLabel: '二手すき',
          categoryLabel: '二手すき（詰めろ狙い）',
          reason,
          matePlies: 1,
          followUpMove: bestFollowUp,
          followUpKifuLabel: move2Label,
          followUpNotation: move2Label,
          followUpRoute: move2Route,
          followUpMatePlies: 1,
          followUpLine,
          displayLine: `① ${move1Label}（${move1Route}）→ 放置なら ② ${move2Label}（${move2Route}・${followUpMateDesc}）`,
          score: 5000 + item.score,
        });
      }
    }
  }

  if (nitesukiCandidates.length > 0) {
    const dedupedNitesuki = dedupeBySquare(nitesukiCandidates, clampedMax);
    const res: AttackAssistResult = {
      active: true,
      attackerSide,
      defenderSide,
      level: 'nitesuki',
      levelLabel: getAttackLevelLabel('nitesuki'),
      isUndefendedThreat: false,
      candidates: dedupedNitesuki,
      hisshiMoves: [],
      tsumeroMoves: [],
      nitesukiMoves: dedupedNitesuki,
      attackMoveMap,
      timedOut,
    };
    setCachedAttackAssist(cacheKey, res);
    return res;
  }

  setCachedAttackAssist(cacheKey, null);
  return null;
}
