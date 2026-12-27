// 縁側将棋 AI モジュール: src/ai/eval.ts（shogiAI.ts から責務分離）
import {
  AIDefenseTactic,
  AIEngineOptions,
  AITacticalFocus,
  AIThinkMode,
  Difficulty,
  THINKING_MODE_PROFILE,
} from '../constants';
import {
  PositionEndgameAnalysis,
  findBoundedSevenPlyMate,
  shouldTriggerSevenPlyMate,
} from '../endgameAnalyzer';
import {
  AdoptedProposalInfo,
  BasePieceType,
  Board,
  HAND_ORDER,
  Hands,
  MateTsumeroAnalysis,
  ShogiMove,
  ShogiState,
  Side,
  applyMoveRaw,
  canPromotePieceType,
  computeHandClosePower,
  countKingSafeEscapes,
  detectCastleFormation,
  evaluateMoveSEE,
  evaluateStandingPieceVulnerability,
  findCheapestAttackerPacked,
  findCheckingSquares,
  findForcedMate,
  findKing,
  findOnePlyMate,
  generateEvasionMoves,
  getBoardValue,
  getCaptureValue,
  getMoveKey as getDefenseMoveKey,
  hasAnyLegalMove,
  inBounds,
  isInCheck,
  isInPromotionZone,
  isSquareAttackedBy,
  mustPromote,
  oppositeSide,
} from '../shogiEngine';
import type {
  ResignReasonInfo,
} from './guards';
import {
  analyzeOwnKingDefensiveMap,
  analyzeRookForwardSightline,
  bishopDiagonalAimStrength,
  computeKingCommanderDirective,
  computeNyugyokuProgress,
  countAdjacentWallGuards,
  countBishopActiveForwardTargets,
  evaluateEdgeBishopTrapWarning,
  evaluateKingCommanderSynergy,
  evaluatePawnDropPurposePenalty,
  evaluateSelfOpeningCampCrisisPenalty,
  findAlignedBreakthroughRook,
  findAnagumaCornerLanceCol,
  findBackingEnemyRookRow,
  findIntrudingEnemyMajorsNearOwnKing,
  findSleepingInitialRook,
  getAnagumaKeystoneSquare,
  hasBackTwoRankKingCrisis,
  hasGenuineBlockedLancePurpose,
  hasGenuineEdgeKnightPurpose,
  hasGenuineKnightDropPurpose,
  hasGenuinePreciousDropPurpose,
  isCastledKing,
  isEdgeBishopForwardSelfBlocked,
  isInitialSquareBishop,
  isPieceAtSquareAttackingTarget,
  isRookFileOpenOrBreakReady,
  isRookFilePawnBreakMove,
  isUnpurposefulCornerOrBlockedLance,
} from './kingCommander';
import type {
  KingCommanderDirective,
  PieceProposalPlan,
} from './kingCommander';
import type {
  SearchContext,
} from './search';
import {
  CAP_GOLD,
  CAP_ROOK,
  CAP_SILVER,
  FREE_PAWN_SEE_THRESHOLD,
  GOLD_SILVER_HANG_THRESHOLD,
  HAND_BONUS,
  KING_ENDGAME_MAX_CLAMP,
  MAJOR_HANG_THRESHOLD,
  MATERIAL_BASE,
  MATERIAL_PROMOTED,
  MINOR_KL_HANG_THRESHOLD,
  NULL_MOVE_MAJOR_THRESHOLD,
  PIECE_INDEX,
  POSITIONAL_PERSONALITY_CLAMP,
  SEVERE_ISOLATED_CLAMP,
  SMALL_SEE_TOLERANCE,
  STYLE_WEIGHTS,
  TACTICAL_BIAS_WEIGHTS,
  TINY_SEE_TOLERANCE,
  isCommanderThinkingMode,
  resolveTargetCastle,
} from './tt';


// ============================================================================
// SHOGI-SPECIALIZED EVALUATION (囲い・大駒の働き・持ち駒終盤価値・棋風重み)
// ============================================================================

export const ORTHO_DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];


export const DIAG_DIRS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];


/**
 * Counts how many pieces of `side` directly control `(targetR, targetC)`,
 * optionally excluding a piece at `(excludeR, excludeC)` (e.g. a moving piece's origin).
 */
export function countSquareDefenders(
  board: Board,
  targetR: number,
  targetC: number,
  side: Side,
  excludeR = -1,
  excludeC = -1,
): number {
  const backDir = side === 'SENTE' ? 1 : -1;
  let count = 0;

  // 1. Unpromoted Pawn
  const pr = targetR + backDir;
  if (inBounds(pr, targetC) && !(pr === excludeR && targetC === excludeC)) {
    const p = board[pr][targetC];
    if (p && p.side === side && !p.promoted && p.type === 'P') count += 1;
  }

  // 2. Unpromoted Knight
  const nr = targetR + 2 * backDir;
  if (inBounds(nr, targetC - 1) && !(nr === excludeR && targetC - 1 === excludeC)) {
    const p = board[nr][targetC - 1];
    if (p && p.side === side && !p.promoted && p.type === 'N') count += 1;
  }
  if (inBounds(nr, targetC + 1) && !(nr === excludeR && targetC + 1 === excludeC)) {
    const p = board[nr][targetC + 1];
    if (p && p.side === side && !p.promoted && p.type === 'N') count += 1;
  }

  // 3. Adjacent 8 squares (non-sliding attacks only)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc) || (rr === excludeR && cc === excludeC)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== side) continue;
      const fdr = -dr * backDir;
      const isOrtho = dr === 0 || dc === 0;
      const isDiag = !isOrtho;

      if (p.type === 'K') {
        count += 1;
      } else if (p.promoted) {
        if (p.type === 'R' && isDiag) count += 1;
        else if (p.type === 'B' && isOrtho) count += 1;
        else if (p.type !== 'R' && p.type !== 'B' && !(fdr === 1 && isDiag)) {
          count += 1;
        }
      } else {
        if (p.type === 'G' && !(fdr === 1 && isDiag)) count += 1;
        else if (p.type === 'S' && (fdr === -1 || (fdr === 1 && isDiag))) {
          count += 1;
        }
      }
    }
  }

  // 4. Orthogonal sliding rays (pass through excluded origin square for x-ray accuracy)
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      if (!(rr === excludeR && cc === excludeC)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === side) {
            if (p.type === 'R') count += 1;
            else if (!p.promoted && p.type === 'L' && dr === backDir && dc === 0) {
              count += 1;
            }
          }
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  // 5. Diagonal sliding rays
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DIRS[d][0];
    const dc = DIAG_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      if (!(rr === excludeR && cc === excludeC)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === side && p.type === 'B') count += 1;
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  return count;
}


export const GOLD_STEP_DELTAS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, 0],
];


export const SILVER_STEP_DELTAS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [1, -1],
  [1, 1],
];


/**
 * Fast zero-allocation check whether `(targetR, targetC)` is defended/supported by at least
 * one friendly Major piece (`飛・龍・角・馬`), optionally excluding `(excludeR, excludeC)`.
 */
export function hasFriendlyMajorSupport(
  board: Board,
  targetR: number,
  targetC: number,
  side: Side,
  excludeR = -1,
  excludeC = -1,
): boolean {
  // 1. Adjacent promoted Dragon (diagonal step) or Horse (orthogonal step)
  for (let d = 0; d < 4; d++) {
    const drD = DIAG_DIRS[d][0];
    const dcD = DIAG_DIRS[d][1];
    const rrD = targetR + drD;
    const ccD = targetC + dcD;
    if (
      inBounds(rrD, ccD) &&
      !(rrD === excludeR && ccD === excludeC)
    ) {
      const p = board[rrD][ccD];
      if (p && p.side === side && p.promoted && p.type === 'R') return true;
    }

    const drO = ORTHO_DIRS[d][0];
    const dcO = ORTHO_DIRS[d][1];
    const rrO = targetR + drO;
    const ccO = targetC + dcO;
    if (
      inBounds(rrO, ccO) &&
      !(rrO === excludeR && ccO === excludeC)
    ) {
      const p = board[rrO][ccO];
      if (p && p.side === side && p.promoted && p.type === 'B') return true;
    }
  }

  // 2. Orthogonal rays (Rook / Dragon)
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      if (!(rr === excludeR && cc === excludeC)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === side && p.type === 'R') return true;
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  // 3. Diagonal rays (Bishop / Horse)
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DIRS[d][0];
    const dc = DIAG_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      if (!(rr === excludeR && cc === excludeC)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === side && p.type === 'B') return true;
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  return false;
}


/**
 * Pieces eligible for PLUS Coordinated Attack on Supported Squares near Enemy King:
 * GOLD, SILVER, KNIGHT, PROMOTED_PAWN, PROMOTED_LANCE, PROMOTED_KNIGHT,
 * PROMOTED_SILVER, PROMOTED_BISHOP, PROMOTED_ROOK.
 */
export function isCoordinatedAttackPiece(
  type: BasePieceType,
  promoted: boolean,
): boolean {
  if (promoted) return type !== 'K';
  return type === 'G' || type === 'S' || type === 'N';
}


/**
 * Counts how many squares of `enemyKing`'s 8-square ring are directly attacked by a piece
 * `(type, promoted, side)` placed at `(r, c)`, optionally passing through `(excludeR, excludeC)`.
 * Zero heap allocations.
 */
export function countPieceKingRingAttacks(
  board: Board,
  r: number,
  c: number,
  type: BasePieceType,
  promoted: boolean,
  side: Side,
  enemyKing: [number, number] | null,
  excludeR = -1,
  excludeC = -1,
): number {
  if (!enemyKing || type === 'K') return 0;
  const [kr, kc] = enemyKing;
  const dir = side === 'SENTE' ? 1 : -1;
  let hits = 0;

  if (type === 'R' || type === 'B') {
    const slideDirs = type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
    for (let d = 0; d < 4; d++) {
      const dr = slideDirs[d][0];
      const dc = slideDirs[d][1];
      let rr = r + dr;
      let cc = c + dc;
      while (inBounds(rr, cc)) {
        if (Math.max(Math.abs(rr - kr), Math.abs(cc - kc)) === 1) {
          hits += 1;
        }
        if (!(rr === excludeR && cc === excludeC) && board[rr][cc] !== null) {
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
    if (promoted) {
      const stepDirs = type === 'R' ? DIAG_DIRS : ORTHO_DIRS;
      for (let d = 0; d < 4; d++) {
        const nr = r + stepDirs[d][0];
        const nc = c + stepDirs[d][1];
        if (
          inBounds(nr, nc) &&
          Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1
        ) {
          hits += 1;
        }
      }
    }
    return hits;
  }

  if (promoted || type === 'G') {
    if (Math.max(Math.abs(r - kr), Math.abs(c - kc)) > 2) return 0;
    for (let i = 0; i < GOLD_STEP_DELTAS.length; i++) {
      const nr = r + GOLD_STEP_DELTAS[i][0] * dir;
      const nc = c + GOLD_STEP_DELTAS[i][1];
      if (
        inBounds(nr, nc) &&
        Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1
      ) {
        hits += 1;
      }
    }
    return hits;
  }

  if (type === 'S') {
    if (Math.max(Math.abs(r - kr), Math.abs(c - kc)) > 2) return 0;
    for (let i = 0; i < SILVER_STEP_DELTAS.length; i++) {
      const nr = r + SILVER_STEP_DELTAS[i][0] * dir;
      const nc = c + SILVER_STEP_DELTAS[i][1];
      if (
        inBounds(nr, nc) &&
        Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1
      ) {
        hits += 1;
      }
    }
    return hits;
  }

  if (type === 'N') {
    const nr = r - 2 * dir;
    if (
      inBounds(nr, c - 1) &&
      Math.max(Math.abs(nr - kr), Math.abs(c - 1 - kc)) === 1
    ) {
      hits += 1;
    }
    if (
      inBounds(nr, c + 1) &&
      Math.max(Math.abs(nr - kr), Math.abs(c + 1 - kc)) === 1
    ) {
      hits += 1;
    }
    return hits;
  }

  if (type === 'L') {
    let rr = r - dir;
    while (inBounds(rr, c)) {
      if (Math.max(Math.abs(rr - kr), Math.abs(c - kc)) === 1) {
        hits += 1;
      }
      if (!(rr === excludeR && c === excludeC) && board[rr][c] !== null) {
        break;
      }
      rr -= dir;
    }
    return hits;
  }

  // Unpromoted Pawn
  const pr = r - dir;
  if (
    inBounds(pr, c) &&
    Math.max(Math.abs(pr - kr), Math.abs(c - kc)) === 1
  ) {
    hits += 1;
  }
  return hits;
}


/**
 * MINUS 1 — Unified Idle/Stranded Minor-Piece Penalty (成／不成の抜け道を完全に塞ぐ):
 * Applies equally (and slightly stronger for unpromoted pieces!) to BOTH promoted minors
 * (`と金・成香・成桂・成銀`) AND unpromoted `GOLD`, `SILVER`, `KNIGHT`, `LANCE` when
 * stranded far from BOTH Kings (`distOppKing >= 4 && distOwnKing >= 4`), especially on
 * edge files (`col === 0 || col === 8`) or in the deep opposite-side enemy camp
 * (`relRow <= 2 && distOppKing >= 4`).
 * Leaves castle defenders (`distOwnKing <= 3`), edge-King attacks (`distOppKing <= 3`),
 * opening home-rank Knights (`relRow >= 7`), true back-rank home Lances (`relRow === 8`),
 * and rank-8 Lances with a genuine tactical/Anaguma purpose (`hasLancePurpose`) untouched.
 */
function computeUnifiedStrandedMinorPenalty(
  c: number,
  relRow: number,
  distOppKing: number,
  distOwnKing: number,
  endgameFactor: number,
  type: BasePieceType,
  promoted: boolean,
  hasLancePurpose = false,
): number {
  const isPromotedMinor =
    promoted && type !== 'R' && type !== 'B' && type !== 'K';
  const isUnpromotedMinor =
    !promoted && (type === 'G' || type === 'S' || type === 'N' || type === 'L');
  if (!isPromotedMinor && !isUnpromotedMinor) return 0;

  let penalty = 0;

  // 1. Dead-end back rank (1段目/9段目) far from enemy King (zero forward reach; exempts direct own-King guards)
  if (relRow === 0 && distOppKing > 2 && distOwnKing >= 3) {
    penalty +=
      58 +
      Math.min(4, distOppKing - 2) * 10 +
      (endgameFactor >= 0.3 ? 40 * endgameFactor : 0);
  } else if (relRow === 1 && distOppKing >= 4 && distOwnKing >= 4) {
    penalty += 26 + (endgameFactor >= 0.3 ? 18 * endgameFactor : 0);
  }

  // 2. Deep opposite-side enemy camp (`row <= 2` for SENTE / `row >= 6` for GOTE while `distOppKing >= 4`)
  if (relRow <= 2 && distOppKing >= 4 && distOwnKing >= 4) {
    penalty += 38 + Math.min(4, distOppKing - 3) * 16;
    if (c === 0 || c === 8) {
      penalty += 24;
    }
  }

  // 3. Progressive idle/stranded penalty far from BOTH Kings (`distOppKing >= 4 && distOwnKing >= 4`)
  if (distOppKing >= 4 && distOwnKing >= 4) {
    // Only true back-rank home Lances (`relRow === 8`, e.g. ▲１九香/△１一香) or a Lance with a
    // verified tactical/Anaguma purpose escape — never blindly exempt lifted rank-8 Lances (▲１八香/△１二香).
    const isHomeStartingLN =
      !promoted &&
      ((type === 'N' && relRow >= 7) ||
        (type === 'L' && (relRow === 8 || hasLancePurpose)));
    if (!isHomeStartingLN && (endgameFactor >= 0.25 || relRow <= 4)) {
      const effPhase = Math.max(relRow <= 3 ? 0.55 : 0.3, endgameFactor);
      penalty += 28 * (distOppKing - 2) * effPhase;
      if (c === 0 || c === 8) {
        penalty += 20 * effPhase;
      }
    }
  }

  // Close the 成／不成 loophole: unpromoted minor at the exact same distant square is penalized
  // slightly MORE than the promoted version so `不成` can NEVER be chosen to dodge an idle penalty!
  if (penalty > 0 && isUnpromotedMinor) {
    penalty = penalty * 1.1 + 8;
  }

  return penalty;
}


/**
 * MINUS 2 — Opposite-Side Drop Restraint (`両玉から遠い逆サイドへの駒打ち抑制`):
 * Suppresses dropping `GOLD`, `SILVER`, `KNIGHT`, `LANCE` (and `PAWN` when `phase >= 0.4`)
 * onto a square far from BOTH Kings (`distOpp >= 4 && distOwn >= 4`).
 *
 * Strict Safety Exemptions (returns 0 whenever ANY hold):
 *  1. Directly attacks or forks an opponent Major piece (`飛・角・龍・馬`),
 *  2. Gives Check (`王手`), or establishes Mate / Hisshi / Tsumero (`isTacticalExempt`),
 *  3. Within `distOwn <= 3` (defending own King) OR intercepts an enemy sliding piece
 *     (`飛・龍・角・馬・香`) line threatening own King,
 *  4. Attacks near an edge King (`distOpp <= 3`, e.g. Anaguma `１一玉`/`９一玉`).
 */
export function hasEnemyThreatNearOwnKing(
  board: Board,
  side: Side,
  ownKing: [number, number] | null,
  radius = 3,
): boolean {
  if (!ownKing) return false;
  const [kr, kc] = ownKing;
  const rMin = Math.max(0, kr - radius);
  const rMax = Math.min(8, kr + radius);
  const cMin = Math.max(0, kc - radius);
  const cMax = Math.min(8, kc + radius);
  for (let rr = rMin; rr <= rMax; rr++) {
    const row = board[rr];
    for (let cc = cMin; cc <= cMax; cc++) {
      const ep = row[cc];
      if (!ep || ep.side === side || ep.type === 'K') continue;
      if (
        ep.promoted ||
        ep.type === 'R' ||
        ep.type === 'B' ||
        ep.type === 'G' ||
        ep.type === 'S'
      ) {
        return true;
      }
    }
  }
  return false;
}


export function evaluateOppositeSideDropRestraint(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  phase: number,
  isTacticalExempt = false,
  hasCampCrisis = false,
): number {
  if (!move.isDrop || isTacticalExempt) return 0;
  const pt = move.pieceType;
  const isMajor = pt === 'R' || pt === 'B';
  if (
    !isMajor &&
    pt !== 'G' &&
    pt !== 'S' &&
    pt !== 'N' &&
    pt !== 'L' &&
    pt !== 'P'
  ) {
    return 0;
  }
  if (pt === 'P' && phase < 0.4) return 0;

  const r = move.toRow;
  const c = move.toCol;
  const distOpp = oppKing
    ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
    : 9;
  const distOwn = ownKing
    ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
    : 9;

  // For Major drops (R/B), restrain strictly when far from BOTH Kings (dist >= 5)
  // AND an active camp crisis or enemy threat sits within distance <= 3 of ownKing.
  if (isMajor) {
    if (distOpp < 5 || distOwn < 5) return 0;
    const activeCrisis =
      hasCampCrisis || hasEnemyThreatNearOwnKing(board, side, ownKing, 3);
    if (!activeCrisis) return 0;
  } else {
    // Exemptions 3a & 4: Defending own King (`distOwn <= 3`) or attacking enemy King (`distOpp <= 3`)
    if (distOpp < 4 || distOwn < 4) return 0;
  }

  // Exemption 2: Gives Check (`王手`)
  if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) {
    return 0;
  }

  // Exemption 1: Directly attacks or forks an opponent Major piece (`R`/`B`/`+R`/`+B`)
  const fork = countDropForkTargets(board, r, c, pt, side, oppKing);
  if (fork.hitsMajor || fork.hitsKing) {
    return 0;
  }

  // Exemption 3b: Intercepts an enemy sliding piece (`R`/`+R`/`B`/`+B`/`L`) line threatening own King
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
    return 0;
  }

  const relRow = side === 'SENTE' ? r : 8 - r;
  let pen: number;
  if (isMajor) {
    pen = pt === 'R' ? 120 : 110;
    if ((c === 0 || c === 8) && (relRow === 0 || relRow === 8)) {
      pen += 25;
    }
    return -Math.min(155, pen);
  }
  if (pt === 'G') {
    pen = 105 + Math.round(35 * phase);
  } else if (pt === 'S') {
    pen = 100 + Math.round(35 * phase);
  } else if (pt === 'N') {
    pen = 88 + Math.round(28 * phase);
  } else if (pt === 'L') {
    pen = 85 + Math.round(25 * phase);
  } else {
    const pScale = clampNumber((phase - 0.4) / 0.6, 0, 1);
    pen = 55 + Math.round(35 * pScale);
  }

  if (c === 0 || c === 8 || relRow <= 2) {
    pen = Math.min(145, pen + 12);
  }

  return -pen;
}


// ============================================================================
// AUTHENTIC SHOGI DROP TESUJI HEURISTICS (垂れ歩・両取り・紐付き・遠見の角・ライン止め)
// ============================================================================

/**
 * Checks whether an unpromoted enemy `BISHOP` (`角`) or `ROOK` (`飛`) has an unobstructed
 * sliding ray directly onto `(targetR, targetC)` inside `side`'s 3-rank camp (ignoring any
 * piece standing on `(targetR, targetC)` itself, so vacating it is accurately evaluated).
 * Zero heap allocations.
 */
export function isSquareTargetedByPromotingEnemyMajor(
  board: Board,
  targetR: number,
  targetC: number,
  side: Side,
): boolean {
  const campRowMin = side === 'SENTE' ? 6 : 0;
  const campRowMax = side === 'SENTE' ? 8 : 2;
  if (targetR < campRowMin || targetR > campRowMax) return false;

  const opp = oppositeSide(side);

  // Diagonal rays: strictly UNPROMOTED enemy Bishop (`角`) that would gain free promotion into `馬`
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DIRS[d][0];
    const dc = DIAG_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const occ = board[rr][cc];
      if (occ) {
        if (occ.side === opp && !occ.promoted && occ.type === 'B') {
          return true;
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  // Orthogonal rays: strictly UNPROMOTED enemy Rook (`飛`) that would gain free promotion into `龍`
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const occ = board[rr][cc];
      if (occ) {
        if (occ.side === opp && !occ.promoted && occ.type === 'R') {
          return true;
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  return false;
}


/**
 * Symmetric camp-corner Horse/Dragon promotion threat penalty (unclamped outside [-380, +380]):
 * Penalizes leaving a camp corner square (`1九`/`9九` for SENTE; `1一`/`9一` for GOTE) EMPTY
 * while an unpromoted enemy `BISHOP` or `ROOK` has an unobstructed ray straight into it with
 * non-negative SEE (handing the opponent a free Horse/Dragon creation like `△１九角成`!).
 */
function evaluateEnemyMajorCornerPromoThreat(
  board: Board,
  side: Side,
): number {
  const opp = oppositeSide(side);
  const backRow = side === 'SENTE' ? 8 : 0;
  let penalty = 0;

  for (let ci = 0; ci < 2; ci++) {
    const c = ci === 0 ? 0 : 8;
    // Occupied corners are already evaluated by hanging-piece SEE (`evaluateHangingThreat`)
    if (board[backRow][c] !== null) continue;

    let bestPromoSee = -1;
    // Check enemy Bishop AND already-promoted Horse (馬) diagonal rays
    for (let d = 0; d < 4; d++) {
      const dr = DIAG_DIRS[d][0];
      const dc = DIAG_DIRS[d][1];
      let rr = backRow + dr;
      let cc = c + dc;
      while (inBounds(rr, cc)) {
        const occ = board[rr][cc];
        if (occ) {
          if (occ.side === opp && occ.type === 'B') {
            const promoMove: ShogiMove = {
              isDrop: false,
              fromRow: rr,
              fromCol: cc,
              toRow: backRow,
              toCol: c,
              pieceType: 'B',
              promote: !occ.promoted,
              captured: null,
            };
            const see = evaluateMoveSEE(board, promoMove, opp);
            if (see > bestPromoSee) bestPromoSee = see;
          }
          break;
        }
        rr += dr;
        cc += dc;
      }
    }

    // Check adjacent already-promoted Horse (馬) orthogonal 1-step infiltration
    for (let d = 0; d < 4; d++) {
      const rr = backRow + ORTHO_DIRS[d][0];
      const cc = c + ORTHO_DIRS[d][1];
      if (!inBounds(rr, cc)) continue;
      const occ = board[rr][cc];
      if (occ && occ.side === opp && occ.promoted && occ.type === 'B') {
        const horseMove: ShogiMove = {
          isDrop: false,
          fromRow: rr,
          fromCol: cc,
          toRow: backRow,
          toCol: c,
          pieceType: 'B',
          promote: false,
          captured: null,
        };
        const see = evaluateMoveSEE(board, horseMove, opp);
        if (see > bestPromoSee) bestPromoSee = see;
      }
    }

    // Check enemy Rook AND already-promoted Dragon (龍) orthogonal rays
    for (let d = 0; d < 4; d++) {
      const dr = ORTHO_DIRS[d][0];
      const dc = ORTHO_DIRS[d][1];
      let rr = backRow + dr;
      let cc = c + dc;
      while (inBounds(rr, cc)) {
        const occ = board[rr][cc];
        if (occ) {
          if (occ.side === opp && occ.type === 'R') {
            const promoMove: ShogiMove = {
              isDrop: false,
              fromRow: rr,
              fromCol: cc,
              toRow: backRow,
              toCol: c,
              pieceType: 'R',
              promote: !occ.promoted,
              captured: null,
            };
            const see = evaluateMoveSEE(board, promoMove, opp);
            if (see > bestPromoSee) bestPromoSee = see;
          }
          break;
        }
        rr += dr;
        cc += dc;
      }
    }

    // Check adjacent already-promoted Dragon (龍) diagonal 1-step infiltration
    for (let d = 0; d < 4; d++) {
      const rr = backRow + DIAG_DIRS[d][0];
      const cc = c + DIAG_DIRS[d][1];
      if (!inBounds(rr, cc)) continue;
      const occ = board[rr][cc];
      if (occ && occ.side === opp && occ.promoted && occ.type === 'R') {
        const dragonMove: ShogiMove = {
          isDrop: false,
          fromRow: rr,
          fromCol: cc,
          toRow: backRow,
          toCol: c,
          pieceType: 'R',
          promote: false,
          captured: null,
        };
        const see = evaluateMoveSEE(board, dragonMove, opp);
        if (see > bestPromoSee) bestPromoSee = see;
      }
    }

    if (bestPromoSee >= 0) {
      penalty -= 160;
    }
  }

  return Math.max(-240, penalty);
}


/**
 * Counts how many valuable opponent pieces (or King + valuable piece) an unpromoted
 * dropped piece at `(r, c)` directly attacks — used to spot 両取り (Fork) drops.
 * Distant unpromoted `LANCE`/`KNIGHT` targets far from the enemy King (`dist > 3`) do NOT
 * qualify as prime fork targets unless paired with a Major piece, King, or near-King G/S/promoted.
 */
export function countDropForkTargets(
  board: Board,
  r: number,
  c: number,
  pieceType: BasePieceType,
  side: Side,
  oppKing: [number, number] | null = null,
): {valuableCount: number; hitsKing: boolean; hitsMajor: boolean} {
  const opp = oppositeSide(side);
  const dir = side === 'SENTE' ? 1 : -1;
  let primeCount = 0;
  let nearMinorCount = 0;
  let distantMinorCount = 0;
  let hitsKing = false;
  let hitsMajor = false;

  const inspectSquare = (tr: number, tc: number) => {
    const occ = board[tr]?.[tc];
    if (!occ || occ.side !== opp) return;
    if (occ.type === 'K') {
      hitsKing = true;
      primeCount += 1;
      return;
    }
    if (occ.type === 'R' || occ.type === 'B') {
      hitsMajor = true;
      primeCount += 1;
      return;
    }
    if (occ.type === 'G' || occ.type === 'S' || occ.promoted) {
      primeCount += 1;
      return;
    }
    if (occ.type === 'L' || occ.type === 'N') {
      const targetDistOpp = oppKing
        ? Math.max(Math.abs(tr - oppKing[0]), Math.abs(tc - oppKing[1]))
        : 9;
      if (targetDistOpp <= 3) {
        nearMinorCount += 1;
      } else {
        distantMinorCount += 1;
      }
    }
  };

  if (pieceType === 'P') {
    const tr = r - dir;
    if (inBounds(tr, c)) inspectSquare(tr, c);
  } else if (pieceType === 'N') {
    const tr = r - 2 * dir;
    if (inBounds(tr, c - 1)) inspectSquare(tr, c - 1);
    if (inBounds(tr, c + 1)) inspectSquare(tr, c + 1);
  } else if (pieceType === 'G') {
    for (const [dr, dc] of GOLD_STEP_DELTAS) {
      const tr = r + dr * dir;
      const tc = c + dc;
      if (inBounds(tr, tc)) inspectSquare(tr, tc);
    }
  } else if (pieceType === 'S') {
    for (const [dr, dc] of SILVER_STEP_DELTAS) {
      const tr = r + dr * dir;
      const tc = c + dc;
      if (inBounds(tr, tc)) inspectSquare(tr, tc);
    }
  } else if (pieceType === 'L') {
    let tr = r - dir;
    while (inBounds(tr, c)) {
      if (board[tr][c]) {
        inspectSquare(tr, c);
        break;
      }
      tr -= dir;
    }
  } else if (pieceType === 'R') {
    for (const [dr, dc] of ORTHO_DIRS) {
      let tr = r + dr;
      let tc = c + dc;
      while (inBounds(tr, tc)) {
        if (board[tr][tc]) {
          inspectSquare(tr, tc);
          break;
        }
        tr += dr;
        tc += dc;
      }
    }
  } else if (pieceType === 'B') {
    for (const [dr, dc] of DIAG_DIRS) {
      let tr = r + dr;
      let tc = c + dc;
      while (inBounds(tr, tc)) {
        if (board[tr][tc]) {
          inspectSquare(tr, tc);
          break;
        }
        tr += dr;
        tc += dc;
      }
    }
  }

  const dropDistOpp = oppKing
    ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
    : 9;
  let valuableCount = primeCount + nearMinorCount;
  if (
    distantMinorCount > 0 &&
    (hitsKing || hitsMajor || (primeCount >= 1 && dropDistOpp <= 4))
  ) {
    valuableCount += distantMinorCount;
  }

  return {valuableCount, hitsKing, hitsMajor};
}


/**
 * Checks if dropping on `(r, c)` intercepts an enemy sliding line (飛/龍/角/馬/香)
 * aimed toward own King, own castle zone, or a valuable own defender (利き遮断・ライン止め).
 */
export function evaluateLineBlockDrop(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
): number {
  const opp = oppositeSide(side);
  const oppBackDir = opp === 'SENTE' ? 1 : -1;
  let bestBlock = 0;

  // Check orthogonal pairs: (up, down) and (left, right)
  const orthoPairs: [[number, number], [number, number]][] = [
    [
      [-1, 0],
      [1, 0],
    ],
    [
      [0, -1],
      [0, 1],
    ],
  ];
  for (const [d1, d2] of orthoPairs) {
    for (let flip = 0; flip < 2; flip++) {
      const [er, ec] = flip === 0 ? d1 : d2;
      const [fr, fc] = flip === 0 ? d2 : d1;

      // Scan toward potential enemy slider
      let rr = r + er;
      let cc = c + ec;
      let hasEnemySlider = false;
      while (inBounds(rr, cc)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === opp) {
            if (p.type === 'R') hasEnemySlider = true;
            else if (!p.promoted && p.type === 'L' && er === oppBackDir && ec === 0) {
              hasEnemySlider = true;
            }
          }
          break;
        }
        rr += er;
        cc += ec;
      }
      if (!hasEnemySlider) continue;

      // Scan opposite direction toward own King / valuable defender
      rr = r + fr;
      cc = c + fc;
      while (inBounds(rr, cc)) {
        if (
          ownKing &&
          Math.max(Math.abs(rr - ownKing[0]), Math.abs(cc - ownKing[1])) === 1
        ) {
          bestBlock = Math.max(bestBlock, 72);
        }
        const p = board[rr][cc];
        if (p) {
          if (p.side === side) {
            if (p.type === 'K') bestBlock = Math.max(bestBlock, 105);
            else if (
              p.type === 'R' ||
              p.type === 'B' ||
              p.type === 'G' ||
              p.type === 'S'
            ) {
              bestBlock = Math.max(bestBlock, 64);
            }
          }
          break;
        }
        rr += fr;
        cc += fc;
      }
    }
  }

  // Check diagonal pairs: (UL, DR) and (UR, DL)
  const diagPairs: [[number, number], [number, number]][] = [
    [
      [-1, -1],
      [1, 1],
    ],
    [
      [-1, 1],
      [1, -1],
    ],
  ];
  for (const [d1, d2] of diagPairs) {
    for (let flip = 0; flip < 2; flip++) {
      const [er, ec] = flip === 0 ? d1 : d2;
      const [fr, fc] = flip === 0 ? d2 : d1;

      let rr = r + er;
      let cc = c + ec;
      let hasEnemyBishop = false;
      while (inBounds(rr, cc)) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === opp && p.type === 'B') hasEnemyBishop = true;
          break;
        }
        rr += er;
        cc += ec;
      }
      if (!hasEnemyBishop) continue;

      rr = r + fr;
      cc = c + fc;
      while (inBounds(rr, cc)) {
        if (
          ownKing &&
          Math.max(Math.abs(rr - ownKing[0]), Math.abs(cc - ownKing[1])) === 1
        ) {
          bestBlock = Math.max(bestBlock, 72);
        }
        const p = board[rr][cc];
        if (p) {
          if (p.side === side) {
            if (p.type === 'K') bestBlock = Math.max(bestBlock, 105);
            else if (
              p.type === 'R' ||
              p.type === 'B' ||
              p.type === 'G' ||
              p.type === 'S'
            ) {
              bestBlock = Math.max(bestBlock, 64);
            }
          }
          break;
        }
        rr += fr;
        cc += fc;
      }
    }
  }

  return bestBlock;
}


/**
 * Checks whether a pawn drop/push onto `(r, c)` is a genuine Shogi `叩きの歩`
 * (right in front of an enemy Gold/Silver/King, supported or disrupting the castle).
 */
export function isTatakiNoFu(
  board: Board,
  r: number,
  c: number,
  side: Side,
  oppKing: [number, number] | null,
): boolean {
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const frontR = r + forwardDir;
  if (!inBounds(frontR, c)) return false;
  const target = board[frontR][c];
  if (!target || target.side !== opp) return false;
  if (target.type !== 'G' && target.type !== 'S' && target.type !== 'K') {
    return false;
  }
  const supported = isSquareAttackedBy(board, r, c, side);
  const nearOppKing =
    oppKing !== null &&
    Math.max(Math.abs(frontR - oppKing[0]), Math.abs(c - oppKing[1])) <= 2;
  return supported || nearOppKing;
}


/**
 * Scores authentic Shogi drop tesuji (when NOT a negative-SEE blunder):
 * 1. 垂れ歩 (safe 4th-rank pawn aiming to promote to と金)
 * 2. 叩きの歩 (tactical pawn sacrifice in front of enemy Gold/Silver/King)
 * 3. 両取り (safe fork drop attacking 2+ valuable targets)
 * 4. 大駒の成り予約・遠見の角 (safe Rook drop in enemy camp / long-diagonal Bishop)
 * 5. 利き遮断（ライン止め）・底歩・囲い補強
 * 6. 紐付き・拠点の駒打ち (safe supported foothold advancing attack or reinforcing castle)
 */
/**
 * Detects a pointless trapped corner Bishop drop (`relRow === 8 && (col === 0 || col === 8)`,
 * e.g. `▲１九角打` / `▲９九角打` / `△１一角打` / `△９一角打`) with severely restricted mobility
 * (only 1 diagonal ray). Exempts direct checks, Major/2-target forks, and slider blocks
 * defending own King.
 */
export function isTrappedCornerBishopDrop(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
): boolean {
  if (!move.isDrop || move.pieceType !== 'B') return false;
  const r = move.toRow;
  const c = move.toCol;
  const relRow = side === 'SENTE' ? r : 8 - r;
  if (relRow !== 8 || (c !== 0 && c !== 8)) return false;

  if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) {
    return false;
  }

  const fork = countDropForkTargets(board, r, c, 'B', side, oppKing);
  if (fork.hitsKing || fork.hitsMajor || fork.valuableCount >= 2) {
    return false;
  }

  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
    return false;
  }

  let activeRays = 0;
  for (let d = 0; d < DIAG_DIRS.length; d++) {
    const nr = r + DIAG_DIRS[d][0];
    const nc = c + DIAG_DIRS[d][1];
    if (inBounds(nr, nc)) activeRays += 1;
  }
  return activeRays <= 1;
}


/**
 * Detects a dead/redundant LANCE drop placed directly behind a friendly unpromoted
 * LANCE on the same file (e.g. `59. ▲９九香打` directly behind friendly `９八香`).
 */
export function isDeadLanceDropBehindFriendlyLance(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
): boolean {
  if (!move.isDrop || move.pieceType !== 'L') return false;
  const r = move.toRow;
  const c = move.toCol;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const frontR = r + forwardDir;
  if (!inBounds(frontR, c)) return true;
  const ahead = board[frontR][c];
  if (!ahead || ahead.side !== side) return false;
  if (ahead.type === 'L' && !ahead.promoted) {
    if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) {
      return false;
    }
    if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 105) {
      return false;
    }
    return true;
  }
  return false;
}


/**
 * Checks whether a LANCE drop's immediate forward square is blocked by a friendly
 * LANCE, or a friendly non-moving anchor piece / unattacked pawn (no immediate
 * tactical defense purpose).
 */
function isBlockedLanceDropNoPurpose(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
): boolean {
  if (!move.isDrop || move.pieceType !== 'L') return false;
  if (isDeadLanceDropBehindFriendlyLance(board, move, side, ownKing, oppKing)) {
    return true;
  }
  const opp = oppositeSide(side);
  const r = move.toRow;
  const c = move.toCol;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const frontR = r + forwardDir;
  if (!inBounds(frontR, c)) return true;
  const ahead = board[frontR][c];
  if (!ahead || ahead.side !== side) return false;
  if ((ahead.type === 'P' && !ahead.promoted) || ahead.type === 'K') {
    if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) return false;
    if (ahead.type === 'P' && isSquareAttackedBy(board, frontR, c, opp)) {
      return false;
    }
    return true;
  }
  return false;
}


export function evaluateDropTesuji(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  see: number,
  commanderDirective?: KingCommanderDirective | null,
): number {
  if (!move.isDrop) return 0;
  // Never reward a negative-SEE non-pawn blunder drop!
  if (move.pieceType !== 'P' && see < -FREE_PAWN_SEE_THRESHOLD) return 0;
  // Group ①.5: Never grant 遠見の角 / 遠見の守り / 紐付き bonuses to a trapped corner Bishop drop (`▲１九角打`).
  if (isTrappedCornerBishopDrop(board, move, side, ownKing, oppKing)) return 0;
  // Fix 3: Never grant drop-tesuji bonuses to a dead Lance drop directly behind a friendly Lance (`▲９九香打`).
  if (isDeadLanceDropBehindFriendlyLance(board, move, side, ownKing, oppKing)) {
    return 0;
  }

  const r = move.toRow;
  const c = move.toCol;
  const opp = oppositeSide(side);
  const relRow = side === 'SENTE' ? r : 8 - r;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const backRank = side === 'SENTE' ? 8 : 0;

  const friendlyDefenders = countSquareDefenders(board, r, c, side);
  const distOpp = oppKing
    ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
    : 9;
  const distOwn = ownKing
    ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
    : 9;

  const allowOffensivePawnTesuji =
    !commanderDirective ||
    (commanderDirective.mode !== 'defend' &&
      (commanderDirective.mode !== 'all_out' || distOpp <= 3));

  let bonus = 0;

  // 1. 垂れ歩（たれふ）: safe pawn drop on opponent's 4th rank (row 3 Sente / row 5 Gote)
  if (allowOffensivePawnTesuji && move.pieceType === 'P' && relRow === 3 && see >= 0) {
    const promoR = r + forwardDir;
    const ahead = inBounds(promoR, c) ? board[promoR][c] : null;
    if (!ahead || ahead.side === opp) {
      bonus += 52;
      if (distOpp <= 3) bonus += 24;
      if (friendlyDefenders >= 1) bonus += 14;
    }
  }

  // 2. 叩きの歩 (genuine pawn sacrifice tesuji right in front of enemy G/S/K)
  if (
    allowOffensivePawnTesuji &&
    move.pieceType === 'P' &&
    isTatakiNoFu(board, r, c, side, oppKing)
  ) {
    bonus += friendlyDefenders >= 1 ? 46 : 30;
  }

  // Only safe drops (see >= 0) receive non-pawn tactical tesuji bonuses
  if (see >= 0) {
    // 3. 両取り（Fork）の駒打ち (excludes distant Lance/Knight-only pseudo-forks)
    if (move.pieceType !== 'P') {
      const fork = countDropForkTargets(
        board,
        r,
        c,
        move.pieceType,
        side,
        oppKing,
      );
      if (fork.valuableCount >= 2) {
        bonus += 125 + (fork.hitsKing ? 40 : 0) + (fork.hitsMajor ? 28 : 0);
      }
    }

    // 4. 大駒の成り予約・遠見の角
    const suppressDistantMajorDropBonus = Boolean(
      commanderDirective && oppKing !== null && distOpp >= 5,
    );
    const farFromBothDuringCrisis = Boolean(
      distOpp >= 5 &&
        distOwn >= 5 &&
        (commanderDirective?.mode === 'defend' ||
          hasEnemyThreatNearOwnKing(board, side, ownKing, 3)),
    );
    if (move.pieceType === 'R' && relRow <= 2) {
      if (farFromBothDuringCrisis) {
        // Fix 4: Suppress distant corner Rook promotion-reservation bonus during camp crisis (`▲１一飛打`)
      } else if (!suppressDistantMajorDropBonus) {
        bonus += 115 + (distOpp <= 3 ? 28 : 0);
      } else {
        // In king_commander, distant Rook drops (`dist >= 5`) earn drop-tesuji bonus ONLY
        // when aiming at enemy King vicinity or directly attacking an enemy Major / undefended >= 450
        let hitsMajorOrUndefGeneral = false;
        for (const [dr, dc] of ORTHO_DIRS) {
          let tr = r + dr;
          let tc = c + dc;
          while (inBounds(tr, tc)) {
            const occ = board[tr][tc];
            if (occ) {
              if (
                occ.side === opp &&
                (occ.type === 'R' ||
                  occ.type === 'B' ||
                  (getBoardValue(occ.type, occ.promoted) >=
                    getBoardValue('S', false) &&
                    !isSquareAttackedBy(board, tr, tc, opp)))
              ) {
                hitsMajorOrUndefGeneral = true;
              }
              break;
            }
            tr += dr;
            tc += dc;
          }
          if (hitsMajorOrUndefGeneral) break;
        }
        if (
          hitsMajorOrUndefGeneral ||
          (oppKing !== null &&
            majorGuardsKingVicinity(board, r, c, oppKing, ORTHO_DIRS))
        ) {
          bonus += 85;
        }
      }
    } else if (move.pieceType === 'B') {
      const diagMob = countSlideMobility(board, r, c, side, DIAG_DIRS);
      if (diagMob >= 4) {
        const aimsAtOppKing =
          oppKing !== null &&
          majorGuardsKingVicinity(board, r, c, oppKing, DIAG_DIRS);
        let hitsUndefendedTarget = false;
        let hitsMajorOrUndefGeneral = false;
        for (const [dr, dc] of DIAG_DIRS) {
          let tr = r + dr;
          let tc = c + dc;
          while (inBounds(tr, tc)) {
            const occ = board[tr][tc];
            if (occ) {
              if (occ.side === opp && occ.type !== 'K') {
                const isMajor = occ.type === 'R' || occ.type === 'B';
                const undefended = !isSquareAttackedBy(board, tr, tc, opp);
                if (occ.type !== 'P' && undefended) {
                  hitsUndefendedTarget = true;
                }
                if (
                  isMajor ||
                  (undefended &&
                    getBoardValue(occ.type, occ.promoted) >=
                      getBoardValue('S', false))
                ) {
                  hitsMajorOrUndefGeneral = true;
                }
              }
              break;
            }
            tr += dr;
            tc += dc;
          }
          if (hitsUndefendedTarget && hitsMajorOrUndefGeneral) break;
        }
        if (aimsAtOppKing) {
          bonus += 98 + (hitsUndefendedTarget ? 22 : 0);
        } else if (farFromBothDuringCrisis) {
          // Fix 4: Suppress distant Bishop drop bonus during camp crisis
        } else if (
          suppressDistantMajorDropBonus
            ? hitsMajorOrUndefGeneral
            : hitsUndefendedTarget
        ) {
          bonus += 88;
        } else if (relRow <= 2 && !suppressDistantMajorDropBonus) {
          bonus += 78;
        }
      }
    }

    // 5. 利き遮断（ライン止め）・底歩・囲い補強
    const lineBlock = evaluateLineBlockDrop(board, r, c, side, ownKing);
    if (lineBlock > 0) {
      bonus += lineBlock;
    }

    // 底歩 is scored once symmetrically in `evaluatePosition` (`evalCastleSafety`) and
    // slider blocking is already credited via `evaluateLineBlockDrop` above.

    if (
      (move.pieceType === 'G' || move.pieceType === 'S') &&
      distOwn <= 2 &&
      ownKing
    ) {
      bonus += 48 + (friendlyDefenders >= 1 ? 18 : 0);
    }

    // 6. 紐付き・拠点の駒打ち (supported safe drop advancing attack near enemy King or defending castle)
    if (friendlyDefenders >= 1) {
      if (distOpp <= 3) {
        bonus += move.pieceType === 'P' ? 32 : 56;
        if (
          move.pieceType !== 'P' &&
          hasFriendlyMajorSupport(board, r, c, side)
        ) {
          bonus += 16;
        }
        if (
          oppKing &&
          countPieceKingRingAttacks(
            board,
            r,
            c,
            move.pieceType,
            false,
            side,
            oppKing,
          ) > 0
        ) {
          bonus += 18;
        }
      } else if (distOwn <= 3) {
        // Do NOT reward unprovoked bottom-rank pawn drops merely for sitting next to own King
        const isUnprovokedBottomPawn =
          move.pieceType === 'P' &&
          r === backRank &&
          evaluateUnprovokedBottomPawnDropRestraint(
            board,
            null,
            move,
            side,
            ownKing,
            false,
            false,
          ) < 0;
        // Unpromoted Knights defend ZERO adjacent squares around ownKing —
        // never grant the castle-shield bonus to Knight drops (e.g. `96. △８一桂打`).
        const isKnightNearOwnKing = move.pieceType === 'N';
        // Fix 3: Never grant castle-shield bonus to a Lance drop blocked by a friendly Lance
        // or friendly non-moving anchor piece / unattacked pawn (e.g. `59. ▲９九香打`).
        const isBlockedNoPurposeLance = isBlockedLanceDropNoPurpose(
          board,
          move,
          side,
          ownKing,
          oppKing,
        );
        if (
          !isUnprovokedBottomPawn &&
          !isKnightNearOwnKing &&
          !isBlockedNoPurposeLance
        ) {
          bonus += 36;
        }
      } else if (
        relRow <= 4 &&
        (move.pieceType === 'R' || move.pieceType === 'B')
      ) {
        bonus += 32;
      }
    }
  }

  return bonus;
}


function countSlideMobility(
  board: Board,
  r: number,
  c: number,
  side: Side,
  dirs: [number, number][],
): number {
  let mob = 0;
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
      const occ = board[nr][nc];
      if (!occ) {
        mob += 1;
      } else {
        if (occ.side !== side) mob += 1;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return Math.min(12, mob);
}


export function hasOwnPawnOnCol(board: Board, col: number, side: Side): boolean {
  for (let r = 0; r < 9; r++) {
    const p = board[r][col];
    if (p && p.side === side && p.type === 'P' && !p.promoted) {
      return true;
    }
  }
  return false;
}


/**
 * Returns `side`'s unpromoted pawn relative row (`0..8`: `6` = starting rank, `5` = pushed 1 step
 * e.g. `２六歩`/`８四歩`, `4` = pushed 2 steps e.g. `２五歩`/`８五歩`) on `col`, or `-1` if no own pawn.
 */
export function getOwnPawnRelRowOnCol(
  board: Board,
  col: number,
  side: Side,
): number {
  for (let r = 0; r < 9; r++) {
    const p = board[r][col];
    if (p && p.side === side && p.type === 'P' && !p.promoted) {
      return side === 'SENTE' ? r : 8 - r;
    }
  }
  return -1;
}


/**
 * Returns true when advancing an edge pawn (1筋 / 9筋) has a genuine Shogi purpose:
 *  1. Opponent already pushed the matching edge pawn,
 *  2. King-side Anaguma/Mino breathing room (`端歩`, King committed to that wing back 2 ranks), OR
 *  3. Active edge-attack alignment (enemy King on that wing or friendly Rook on that edge file).
 */
export function hasEdgePawnAdvanceReason(
  board: Board,
  col: number,
  side: Side,
  ownKingPos: [number, number] | null,
  oppKingPos: [number, number] | null,
): boolean {
  if (col !== 0 && col !== 8) return true;
  const opp = oppositeSide(side);
  // 1. Opponent pushed the matching edge pawn (`<= 5` relative to opp means moved past starting rank 6)
  const oppEdgePawnRel = getOwnPawnRelRowOnCol(board, col, opp);
  if (oppEdgePawnRel !== -1 && oppEdgePawnRel <= 5) {
    return true;
  }
  // 2. King-side breathing room (`端歩`) for a castled King on back 2 ranks
  if (ownKingPos !== null) {
    const ownKingRel = side === 'SENTE' ? ownKingPos[0] : 8 - ownKingPos[0];
    if (ownKingRel >= 7 && Math.abs(ownKingPos[1] - col) <= 2) {
      return true;
    }
  }
  // 3. Enemy King on this wing or active friendly Rook aligned on this edge file
  if (oppKingPos !== null && Math.abs(oppKingPos[1] - col) <= 2) {
    return true;
  }
  for (let r = 0; r < 9; r++) {
    const p = board[r][col];
    if (p && p.side === side && p.type === 'R') {
      const pRel = side === 'SENTE' ? r : 8 - r;
      if (p.promoted || pRel <= 5) {
        return true;
      }
    }
  }
  return false;
}


export function isPromotedSmallPiece(
  piece: {type: BasePieceType; promoted: boolean} | null | undefined,
): boolean {
  return Boolean(
    piece &&
      piece.promoted &&
      piece.type !== 'R' &&
      piece.type !== 'B' &&
      piece.type !== 'K',
  );
}


export function hasVerifiedKingCrisisFromAnalysis(
  analysis: PositionEndgameAnalysis | MateTsumeroAnalysis | null | undefined,
  side: Side,
  hasDefenseGuidance = false,
): boolean {
  if (hasDefenseGuidance) return true;
  if (!analysis) return false;
  const threatKind = analysis.kingThreats?.[side]?.kind ?? 'NONE';
  return Boolean(
    threatKind === 'FORCED_MATE' ||
      threatKind === 'CHECK_NO_ESCAPE' ||
      threatKind === 'HISSHI' ||
      threatKind === 'TSUMERO' ||
      threatKind === 'TSUMERO_NOGARE' ||
      threatKind === 'HISSHI_CHANCE' ||
      threatKind === 'NITESUKI' ||
      (analysis.hisshi?.isHisshi && analysis.hisshi.defender === side) ||
      (analysis.tsumero?.isTsumero && analysis.tsumero.defender === side) ||
      (analysis.nitesuki?.isNitesuki && analysis.nitesuki.defender === side),
  );
}


/**
 * Checks whether an own unpromoted pawn sits strictly AHEAD of `(row, col)` on file `col`,
 * closing the vertical file for an unpromoted Rook or Lance.
 */
export function hasBlockingOwnPawnAheadOnCol(
  board: Board,
  row: number,
  col: number,
  side: Side,
): boolean {
  if (side === 'SENTE') {
    for (let r = row - 1; r >= 0; r--) {
      const p = board[r][col];
      if (p && p.side === 'SENTE' && p.type === 'P' && !p.promoted) {
        return true;
      }
    }
  } else {
    for (let r = row + 1; r < 9; r++) {
      const p = board[r][col];
      if (p && p.side === 'GOTE' && p.type === 'P' && !p.promoted) {
        return true;
      }
    }
  }
  return false;
}


/**
 * Checks whether an active enemy sliding attacker (`ROOK`, `PROMOTED_ROOK`, or unpromoted `LANCE`)
 * has an unobstructed vertical line down `col` toward `side`'s back rank (or directly attacking an own
 * piece standing 1 step ahead of the back rank on `col`).
 */
export function hasActiveEnemyVerticalSliderToBackRank(
  board: Board,
  col: number,
  side: Side,
): boolean {
  const opp = oppositeSide(side);
  const backRank = side === 'SENTE' ? 8 : 0;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  let passedOwnFrontPiece = false;
  let r = backRank + forwardDir;
  while (inBounds(r, col)) {
    const p = board[r][col];
    if (p) {
      if (p.side === opp) {
        return p.type === 'R' || (p.type === 'L' && !p.promoted);
      }
      if (!passedOwnFrontPiece && r === backRank + forwardDir) {
        passedOwnFrontPiece = true;
        r += forwardDir;
        continue;
      }
      return false;
    }
    r += forwardDir;
  }
  return false;
}


/**
 * Fix 3B — Unprovoked Bottom-Rank Pawn Drop Restraint (`脅威のない底歩打ち抑制`):
 * Returns `0` when dropping a `PAWN` on own back rank (`row === 8` SENTE / `row === 0` GOTE)
 * serves one of 4 real defensive purposes:
 *  1. Escaping check (`王手回避`),
 *  2. Blocking an active enemy sliding attack (`ROOK`, `PROMOTED_ROOK`, `LANCE`) down that file
 *     (or along the back rank toward own King),
 *  3. Defending an own piece directly ahead (`row - 1` SENTE / `row + 1` GOTE) — or a King-adjacent
 *     square ahead — that is currently attacked by an enemy piece, OR
 *  4. Preventing an opponent mate/tsumero.
 * Otherwise returns `-115` so the AI avoids aimless bottom-rank pawn drops like `△４一歩打`.
 */
export function evaluateUnprovokedBottomPawnDropRestraint(
  board: Board,
  hands: Hands | null,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  inCheckNow = false,
  underDefensiveThreat = false,
): number {
  if (!move.isDrop || move.pieceType !== 'P') return 0;
  const backRank = side === 'SENTE' ? 8 : 0;
  if (move.toRow !== backRank) return 0;

  // Purpose 1: Escaping check (`王手回避`) / Purpose 4: Known opponent mate/tsumero
  if (inCheckNow || underDefensiveThreat) return 0;

  const col = move.toCol;
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const frontRow = backRank + forwardDir;

  // Purpose 2: Blocking an active enemy sliding attack (`ROOK` / `PROMOTED_ROOK` / `LANCE`)
  if (hasActiveEnemyVerticalSliderToBackRank(board, col, side)) {
    return 0;
  }
  if (evaluateLineBlockDrop(board, backRank, col, side, ownKing) >= 72) {
    return 0;
  }

  // Purpose 3: Defending an own piece directly ahead (or King-adjacent front square) attacked by enemy
  if (inBounds(frontRow, col) && isSquareAttackedBy(board, frontRow, col, opp)) {
    const frontPiece = board[frontRow][col];
    if (frontPiece && frontPiece.side === side) {
      return 0;
    }
    if (
      ownKing !== null &&
      Math.max(Math.abs(frontRow - ownKing[0]), Math.abs(col - ownKing[1])) <= 1
    ) {
      return 0;
    }
  }

  // Purpose 4b: Immediate 1-ply mate threat check when hands are provided
  if (hands && findOnePlyMate(board, hands, opp)) {
    return 0;
  }

  return -115;
}


/**
 * Counts how many squares of `kingPos`'s 8-square ring are directly controlled by a major
 * piece (`飛`/`龍`/`角`/`馬`) at `(r, c)`. Zero heap allocations.
 */
export function countMajorKingRingControl(
  board: Board,
  r: number,
  c: number,
  type: 'R' | 'B',
  promoted: boolean,
  kingPos: [number, number] | null,
): number {
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  let controlled = 0;

  const slideDirs = type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
  for (let d = 0; d < 4; d++) {
    const dr = slideDirs[d][0];
    const dc = slideDirs[d][1];
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
      if (Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1) {
        controlled += 1;
      }
      if (board[nr][nc] !== null) break;
      nr += dr;
      nc += dc;
    }
  }

  if (promoted) {
    const stepDirs = type === 'R' ? DIAG_DIRS : ORTHO_DIRS;
    for (let d = 0; d < 4; d++) {
      const nr = r + stepDirs[d][0];
      const nc = c + stepDirs[d][1];
      if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
      if (Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1) {
        controlled += 1;
      }
    }
  }

  return controlled;
}


export function hasEnemyVerticalThreatOnCol(
  board: Board,
  col: number,
  side: Side,
): boolean {
  const opp = oppositeSide(side);
  for (let r = 0; r < 9; r++) {
    const p = board[r][col];
    if (!p || p.side !== opp) continue;
    if (p.type === 'R' || (p.type === 'L' && !p.promoted)) {
      return true;
    }
  }
  return false;
}


/**
 * Evaluates castle-formation guidance bonuses for a target defensive strategy
 * (`mino` / `yagura` / `anaguma` / `gangi`) in SENTE-normalized coordinates
 * (rotated 180° for GOTE). Scales naturally from opening/midgame into endgame.
 */
function evalTargetCastleGuidance(
  board: Board,
  side: Side,
  targetCastle: AIDefenseTactic,
  endgameFactor: number,
  isExplicit: boolean,
  preferLeftFlank = false,
): number {
  if (targetCastle === 'auto') return 0;

  // Smooth linear taper: 1.0x in opening (phase 0.0) -> 0.0x in endgame (phase >= 0.85)
  const phaseScale = clampNumber(1.0 - endgameFactor / 0.85, 0, 1);
  if (phaseScale <= 0) return 0;
  const strength = isExplicit ? 1.25 : 0.85;

  const pieceAt = (file: number, rank: number) => {
    const r = side === 'SENTE' ? rank - 1 : 9 - rank;
    const c = side === 'SENTE' ? 9 - file : file - 1;
    const p = board[r]?.[c];
    return p && p.side === side ? p : null;
  };
  const isType = (
    file: number,
    rank: number,
    t: BasePieceType,
    unpromo = true,
  ) => {
    const p = pieceAt(file, rank);
    return Boolean(p && p.type === t && (!unpromo || !p.promoted));
  };

  let bonus = 0;
  const detected = detectCastleFormation(board, side);

  // Fix 2A: Strictly align castle piece-placement bonuses to the flank where ownKing actually resides.
  // SENTE-normalized file: 9 (left col 0 for Sente / col 8 for Gote) .. 1 (right col 8 for Sente / col 0 for Gote).
  const ownKingNorm = findKing(board, side);
  const normKFile = ownKingNorm
    ? side === 'SENTE'
      ? 9 - ownKingNorm[1]
      : ownKingNorm[1] + 1
    : 5;
  const ownKingRelCol = ownKingNorm
    ? side === 'SENTE'
      ? ownKingNorm[1]
      : 8 - ownKingNorm[1]
    : 4;

  if (targetCastle === 'mino') {
    const hasRookOnFlank = (isRightFlank: boolean): boolean => {
      const fStart = isRightFlank ? 1 : 7;
      const fEnd = isRightFlank ? 3 : 9;
      for (let f = fStart; f <= fEnd; f++) {
        for (let r = 7; r <= 9; r++) {
          if (isType(f, r, 'R', true)) return true;
        }
      }
      return false;
    };

    let rightMinoScore = 0;
    if (!preferLeftFlank && normKFile <= 5 && !hasRookOnFlank(true)) {
      if (isType(2, 8, 'K')) rightMinoScore += 56;
      else if (isType(2, 7, 'K')) rightMinoScore += 44;
      else if (isType(3, 8, 'K')) rightMinoScore += 32;
      else if (isType(4, 8, 'K')) rightMinoScore += 16;

      // Require King committed toward the right fortress flank & >= 1 moved Mino piece
      // before awarding Gold/Silver shell bonuses (never score unmoved initial 4九金 alone).
      const kingCommittedRightMino =
        isType(2, 8, 'K') ||
        isType(2, 7, 'K') ||
        isType(2, 9, 'K') ||
        isType(3, 8, 'K') ||
        isType(1, 8, 'K');
      const hasMovedRightMino =
        isType(3, 8, 'S') || isType(5, 8, 'G') || isType(4, 8, 'G');
      if (kingCommittedRightMino && hasMovedRightMino) {
        if (isType(3, 8, 'S')) rightMinoScore += 34;
        const hasRMainG = isType(5, 8, 'G');
        const hasRBackG = isType(4, 9, 'G') || isType(4, 8, 'G');
        if (hasRMainG) rightMinoScore += 28;
        if (hasRBackG) rightMinoScore += 20;
        if (hasRMainG && hasRBackG) rightMinoScore += 18; // 本美濃 > 片美濃
        if (isType(4, 7, 'G') && isType(2, 8, 'K')) rightMinoScore += 30;
        const rGinkanGolds =
          (isType(3, 8, 'G') ? 1 : 0) +
          (isType(3, 9, 'G') ? 1 : 0) +
          (isType(3, 7, 'G') ? 1 : 0) +
          (isType(4, 8, 'G') ? 1 : 0) +
          (isType(4, 7, 'G') ? 1 : 0) +
          (isType(4, 9, 'G') ? 1 : 0) +
          (isType(5, 8, 'G') ? 1 : 0);
        if (
          isType(2, 7, 'S') &&
          (isType(2, 8, 'K') || isType(1, 8, 'K')) &&
          rGinkanGolds >= 2
        ) {
          rightMinoScore += 38;
        }
      }
    }

    // Mirrored Left Mino (左美濃 — symmetric for Sente & Gote via normalized coords)
    // Strictly requires King committed to the left flank, Rook NOT parked on the left side,
    // and >= 1 real Mino move beyond initial squares (７八銀 or ６八金/５八金), so Yagura/Gangi/
    // Kakugawari openings (▲７九銀 + ▲６九金 + ▲７八金) never falsely score as 本美濃 (+94)!
    let leftMinoScore = 0;
    if (normKFile >= 5 && !hasRookOnFlank(false)) {
      if (isType(8, 8, 'K')) leftMinoScore += 56;
      else if (isType(8, 7, 'K')) leftMinoScore += 44;
      else if (isType(7, 8, 'K')) leftMinoScore += 32;
      else if (isType(6, 8, 'K')) leftMinoScore += 16;
      else if (isType(6, 9, 'K') || isType(7, 9, 'K')) leftMinoScore += 12;

      const kingCommittedLeftMino =
        isType(8, 8, 'K') ||
        isType(8, 7, 'K') ||
        isType(8, 9, 'K') ||
        isType(7, 8, 'K') ||
        isType(9, 8, 'K');
      const hasMovedLeftMinoSilver = isType(7, 8, 'S');
      const hasMovedLeftMinoGold = isType(5, 8, 'G') || isType(6, 8, 'G');
      if (
        kingCommittedLeftMino &&
        (hasMovedLeftMinoSilver || hasMovedLeftMinoGold)
      ) {
        if (hasMovedLeftMinoSilver) leftMinoScore += 34;
        else if (isType(7, 9, 'S')) leftMinoScore += 28;
        const hasLMainG = isType(5, 8, 'G') || isType(6, 8, 'G');
        const hasLBackG =
          isType(6, 9, 'G') || (isType(5, 8, 'G') && isType(6, 8, 'G'));
        if (hasLMainG) leftMinoScore += 28;
        if (hasLBackG) leftMinoScore += 20;
        if (hasLMainG && hasLBackG) leftMinoScore += 18; // 本美濃 > 片美濃
        if (isType(6, 7, 'G') && isType(8, 8, 'K')) leftMinoScore += 30;
        const lGinkanGolds =
          (isType(7, 8, 'G') ? 1 : 0) +
          (isType(7, 9, 'G') ? 1 : 0) +
          (isType(7, 7, 'G') ? 1 : 0) +
          (isType(6, 8, 'G') ? 1 : 0) +
          (isType(6, 7, 'G') ? 1 : 0) +
          (isType(6, 9, 'G') ? 1 : 0) +
          (isType(5, 8, 'G') ? 1 : 0);
        if (
          isType(8, 7, 'S') &&
          (isType(8, 8, 'K') || isType(9, 8, 'K')) &&
          lGinkanGolds >= 2
        ) {
          leftMinoScore += 38;
        }
      }
      // Static-Rook Left Mino compatibility bonus when explicitly paired with ibisha_attack
      if (preferLeftFlank && hasRookOnFlank(true) && kingCommittedLeftMino) {
        leftMinoScore += 12;
      }
    }

    bonus += Math.max(rightMinoScore, leftMinoScore);
    if (
      detected &&
      (detected.id === 'mino' ||
        detected.id === 'takamino' ||
        detected.id === 'ginkanmuri')
    ) {
      if (detected.id === 'mino') {
        bonus += detected.variant === 'katamino' ? 28 : 48;
      } else {
        bonus += 60;
      }
    }
  } else if (targetCastle === 'yagura') {
    if (normKFile >= 5) {
      if (isType(8, 8, 'K')) bonus += 60;
      else if (isType(7, 9, 'K')) bonus += 40;
      else if (isType(6, 9, 'K')) bonus += 20;

      if (isType(7, 7, 'S')) bonus += 36;
      else if (isType(6, 8, 'S')) bonus += 18;
      if (isType(7, 8, 'G')) bonus += 32;
      if (isType(6, 7, 'G')) bonus += 32;
      else if (isType(5, 8, 'G')) bonus += 14;
      if (isType(8, 7, 'P')) bonus += 10;
      if (isType(7, 6, 'P')) bonus += 10;
      if (isType(6, 6, 'P')) bonus += 12;
    }
    if (detected?.id === 'yagura') {
      bonus += 55;
    }
  } else if (targetCastle === 'anaguma') {
    // ZERO right-flank (1筋/1八香) Anaguma bonus when King is on left flank (normKFile >= 6, e.g. 7〜9筋), and vice versa!
    const allowRightAna = normKFile <= 5;
    const allowLeftAna = normKFile >= 5;
    // Gate edge-lance advance strictly on King being committed toward that corner flank (NEVER on center 居玉!)
    const kingCommittedRight = ownKingRelCol >= 6;
    const kingCommittedLeft = ownKingRelCol <= 2;

    let rightScore = 0;
    if (allowRightAna) {
      if (isType(1, 9, 'K')) rightScore += 78;
      else if (isType(2, 8, 'K')) rightScore += 42;
      else if (isType(3, 8, 'K')) rightScore += 22;
      else if (isType(4, 8, 'K')) rightScore += 10;
      if (kingCommittedRight && isType(1, 8, 'L')) rightScore += 28;
      if (isType(2, 8, 'S')) rightScore += 34;
      if (isType(3, 9, 'G')) rightScore += 28;
      if (isType(3, 8, 'G')) rightScore += 26;
      else if (isType(2, 9, 'G')) rightScore += 18;
    }

    let leftScore = 0;
    if (allowLeftAna) {
      if (isType(9, 9, 'K')) leftScore += 78;
      else if (isType(8, 8, 'K')) leftScore += 42;
      else if (isType(7, 8, 'K')) leftScore += 22;
      else if (isType(6, 8, 'K')) leftScore += 10;
      if (kingCommittedLeft && isType(9, 8, 'L')) leftScore += 28;
      if (isType(8, 8, 'S')) leftScore += 34;
      if (isType(7, 9, 'G')) leftScore += 28;
      if (isType(7, 8, 'G')) leftScore += 26;
      else if (isType(8, 9, 'G')) leftScore += 18;
    }

    bonus += Math.max(rightScore, leftScore);
    if (detected?.id === 'anaguma') {
      bonus += 68;
    }
  } else if (targetCastle === 'gangi') {
    if (normKFile >= 5) {
      if (isType(6, 9, 'K')) bonus += 44;
      else if (isType(7, 8, 'K') || isType(7, 9, 'K')) bonus += 32;

      if (isType(6, 7, 'S')) bonus += 36;
      else if (isType(6, 8, 'S')) bonus += 16;
      if (isType(5, 7, 'S')) bonus += 30;
      else if (isType(4, 8, 'S')) bonus += 14;
      if (isType(7, 8, 'G')) bonus += 30;
      if (isType(5, 8, 'G')) bonus += 30;
      if (isType(6, 6, 'P')) bonus += 12;
      if (isType(5, 6, 'P')) bonus += 12;
    }
    if (detected?.id === 'gangi') {
      bonus += 55;
    }
  }

  return bonus * phaseScale * strength;
}


/**
 * Checks whether a sliding major piece at `(r, c)` protects at least one square
 * adjacent to `ownKing` (for 遠見の守り: 自陣角・自陣飛).
 */
export function majorGuardsKingVicinity(
  board: Board,
  r: number,
  c: number,
  kingPos: [number, number],
  dirs: [number, number][],
): boolean {
  const [kr, kc] = kingPos;
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
      if (Math.max(Math.abs(nr - kr), Math.abs(nc - kc)) === 1) {
        return true;
      }
      if (board[nr][nc] !== null) break;
      nr += dr;
      nc += dc;
    }
  }
  return false;
}


export interface MajorSeeThreat {
  maxSeeGain: number;
  square: [number, number] | null;
}


export interface PieceSeeThreat {
  maxMajorSee: number;
  maxAnySee: number;
  threatenedSquare: [number, number] | null;
  majorSquare: [number, number] | null;
}


/**
 * Returns true for all 10 high-value Shogi board pieces guarded against abandonment:
 * ROOK, BISHOP, PROMOTED_ROOK, PROMOTED_BISHOP, GOLD, SILVER,
 * PROMOTED_SILVER, PROMOTED_KNIGHT, PROMOTED_LANCE, PROMOTED_PAWN.
 */
export function isHighValueThreatPiece(
  type: BasePieceType,
  promoted: boolean,
): boolean {
  if (type === 'K') return false;
  if (type === 'R' || type === 'B' || type === 'G' || type === 'S') {
    return true;
  }
  return promoted;
}


/**
 * Accurate Standing-Piece SEE Vulnerability (`桂馬・敵陣成り取り対応SEE`):
 * Combines `evaluateStandingPieceVulnerability` with explicit promotion-gain SEE checks
 * for both the cheapest attacker and any attacking `KNIGHT` (for both SENTE `row+2, col±1`
 * and GOTE `row-2, col±1`) capturing inside the attacker's promotion zone!
 * Example: Sente `４五桂` capturing Gote `５三飛` (defended by Gold) accurately yields
 * `1050 + (580 - 340) - 580 = +710` (and `+1290` if undefended).
 */
export function computeEnhancedStandingSee(
  board: Board,
  r: number,
  c: number,
): number {
  const target = board[r]?.[c];
  if (!target || target.type === 'K') return 0;

  // Fast attacker-existence guard: call findCheapestAttackerPacked ONCE!
  // Zero attackers -> skip full SEE, promotion SEE, and Knight scans immediately.
  const opp = oppositeSide(target.side);
  const firstPacked = findCheapestAttackerPacked(board, r, c, opp, null);
  if (firstPacked < 0) return 0;

  let bestSee = evaluateStandingPieceVulnerability(board, r, c, firstPacked);

  // 1. Check promotion-zone capture SEE for the cheapest attacker
  const attSq = firstPacked & 127;
  const attR = Math.floor(attSq / 9);
  const attC = attSq % 9;
  const attP = board[attR]?.[attC];
  if (
    attP &&
    attP.side === opp &&
    !attP.promoted &&
    canPromotePieceType(attP.type) &&
    (isInPromotionZone(attR, opp) || isInPromotionZone(r, opp))
  ) {
    const promoSee = evaluateMoveSEE(
      board,
      {
        isDrop: false,
        fromRow: attR,
        fromCol: attC,
        toRow: r,
        toCol: c,
        pieceType: attP.type,
        promote: true,
        captured: target,
      },
      opp,
    );
    if (promoSee > bestSee) {
      bestSee = promoSee;
    }
  }

  // 2. Explicit Knight capture check for BOTH SENTE (from r+2, c±1) and GOTE (from r-2, c±1)
  const knightFromR = opp === 'SENTE' ? r + 2 : r - 2;
  if (inBounds(knightFromR, 0)) {
    for (let d = -1; d <= 1; d += 2) {
      const knightFromC = c + d;
      if (!inBounds(knightFromR, knightFromC)) continue;
      const kp = board[knightFromR][knightFromC];
      if (!kp || kp.side !== opp || kp.promoted || kp.type !== 'N') continue;
      const canPromo =
        isInPromotionZone(knightFromR, opp) || isInPromotionZone(r, opp);
      const knightSee = evaluateMoveSEE(
        board,
        {
          isDrop: false,
          fromRow: knightFromR,
          fromCol: knightFromC,
          toRow: r,
          toCol: c,
          pieceType: 'N',
          promote: canPromo,
          captured: target,
        },
        opp,
      );
      if (knightSee > bestSee) {
        bestSee = knightSee;
      }
    }
  }

  return bestSee > 0 ? bestSee : 0;
}


/**
 * Generalized High-Value Piece Crisis Detector (`大駒・金銀・成り駒の危機察知`):
 * Inspects EVERY friendly ROOK, BISHOP, PROMOTED_ROOK, PROMOTED_BISHOP, GOLD, SILVER,
 * PROMOTED_SILVER, PROMOTED_KNIGHT, PROMOTED_LANCE, and PROMOTED_PAWN on the board
 * using accurate Knight & promoted-capture SEE (`computeEnhancedStandingSee`),
 * returning `{ maxMajorSee, maxAnySee, threatenedSquare, majorSquare }`.
 */
export function getMaxPieceSeeThreat(
  board: Board,
  side: Side,
): PieceSeeThreat {
  let maxMajorSee = 0;
  let maxAnySee = 0;
  let threatenedSquare: [number, number] | null = null;
  let majorSquare: [number, number] | null = null;

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side) continue;
      if (!isHighValueThreatPiece(p.type, p.promoted)) continue;

      const seeGain = computeEnhancedStandingSee(board, r, c);
      if (seeGain <= 0) continue;

      const isMajor = p.type === 'R' || p.type === 'B';
      if (isMajor && seeGain > maxMajorSee) {
        maxMajorSee = seeGain;
        majorSquare = [r, c];
      }
      if (
        seeGain > maxAnySee ||
        (seeGain === maxAnySee && isMajor && threatenedSquare !== majorSquare)
      ) {
        maxAnySee = seeGain;
        threatenedSquare = [r, c];
      }
    }
  }

  return {maxMajorSee, maxAnySee, threatenedSquare, majorSquare};
}


/**
 * Autonomous Major-Piece Crisis Detector (`大駒の危機察知`):
 * Inspects every friendly Major piece (`飛・角・龍・馬`) on the board and returns
 * the highest net positive SEE gain an immediate opponent capture can win against it,
 * plus which square is threatened.
 */
export function getMaxMajorSeeThreat(
  board: Board,
  side: Side,
): MajorSeeThreat {
  const threat = getMaxPieceSeeThreat(board, side);
  return {maxSeeGain: threat.maxMajorSee, square: threat.majorSquare};
}


/**
 * Principle 2 — Layer A (Conditional Null-Move Safety Gate):
 * Fast check whether any of `side`'s major pieces (`飛・角・龍・馬`) on the board
 * can be captured immediately by the opponent with net positive SEE (`>= 300`),
 * such as an undefended Rook or a Bishop/Horse attacked by a cheaper piece.
 */
export function hasThreatenedMajorPiece(board: Board, side: Side): boolean {
  return getMaxMajorSeeThreat(board, side).maxSeeGain >= NULL_MOVE_MAJOR_THRESHOLD;
}


/**
 * Principle 2 — Layer B (Leaf-Node "Single Highest Hanging Piece" in exact `captureValue` units):
 * For `sideToMove`, scans opponent's non-King board pieces (`飛・角・龍・馬・金・銀・桂・香・成小駒`)
 * and credits ONLY the single highest positive SEE capture available right now:
 *  - Major hanging (`>= MAJOR_HANG_THRESHOLD`, 806): 72% (capped at 0.85 * R = 1785)
 *  - Gold/Silver/promoted minor (`>= GOLD_SILVER_HANG_THRESHOLD`, 709): 65% (capped at 0.85 * G = 1063)
 *  - Knight/Lance/Tokin-vs-Gold (`>= MINOR_KL_HANG_THRESHOLD`, 449): 55% (N=800 -> 440, L=690 -> 380, Tokin×G=515 -> 283)
 *  - Smaller threats (`>= FREE_PAWN_SEE_THRESHOLD`, 183): 40%
 * Never double-counts, never undervalues floating Knights/Lances to 25%.
 */
export function evaluateHangingThreat(board: Board, sideToMove: Side): number {
  const targetSide = oppositeSide(sideToMove);
  let bestHangSee = 0;
  let bestMajorHangSee = 0;
  let bestGoldSilverHangSee = 0;

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== targetSide || p.type === 'K') continue;
      if (p.type === 'P' && !p.promoted) continue;

      const see = computeEnhancedStandingSee(board, r, c);
      if (see > bestHangSee) {
        bestHangSee = see;
      }
      if (p.type === 'R' || p.type === 'B') {
        if (see > bestMajorHangSee) bestMajorHangSee = see;
      } else if (isHighValueThreatPiece(p.type, p.promoted)) {
        if (see > bestGoldSilverHangSee) bestGoldSilverHangSee = see;
      }
    }
  }

  let generalCredit = 0;
  if (bestHangSee >= MINOR_KL_HANG_THRESHOLD) {
    generalCredit = Math.min(
      Math.round(CAP_SILVER * 0.78),
      Math.round(bestHangSee * 0.55),
    );
  } else if (bestHangSee >= FREE_PAWN_SEE_THRESHOLD) {
    generalCredit = Math.round(bestHangSee * 0.4);
  }

  const majorCredit =
    bestMajorHangSee >= MAJOR_HANG_THRESHOLD
      ? Math.min(
          Math.round(CAP_ROOK * 0.85),
          Math.round(bestMajorHangSee * 0.72),
        )
      : 0;

  const goldSilverCredit =
    bestGoldSilverHangSee >= GOLD_SILVER_HANG_THRESHOLD
      ? Math.min(
          Math.round(CAP_GOLD * 0.85),
          Math.round(bestGoldSilverHangSee * 0.65),
        )
      : 0;

  return Math.max(generalCredit, goldSilverCredit, majorCredit);
}


/**
 * Shared continuous Tapered Game-Phase estimator in `[0.0, 1.0]`.
 */
function computeGamePhase(
  board: Board,
  hands: Hands,
  moveCount: number,
  precomputed?: {
    senteNearGoteKing: number;
    goteNearSenteKing: number;
    promotedPieceCount: number;
  },
): number {
  let totalHandVal = 0;
  for (const hType of HAND_ORDER) {
    totalHandVal +=
      (hands.SENTE[hType] + hands.GOTE[hType]) *
      (hType === 'R' || hType === 'B' ? 3 : hType === 'P' ? 0.5 : 1.5);
  }
  const handPhase = clampNumber(totalHandVal / 14, 0, 1);

  let proxSum = 0;
  if (precomputed) {
    proxSum =
      precomputed.senteNearGoteKing +
      precomputed.goteNearSenteKing +
      precomputed.promotedPieceCount * 0.8;
  } else {
    const sk = findKing(board, 'SENTE');
    const gk = findKing(board, 'GOTE');
    let promoCnt = 0;
    let nearCnt = 0;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const p = board[r][c];
        if (!p || p.type === 'K') continue;
        if (p.promoted) promoCnt += 1;
        if (p.side === 'SENTE' && gk) {
          if (Math.abs(r - gk[0]) <= 3 && Math.abs(c - gk[1]) <= 3) {
            nearCnt += 1;
          }
        } else if (p.side === 'GOTE' && sk) {
          if (Math.abs(r - sk[0]) <= 3 && Math.abs(c - sk[1]) <= 3) {
            nearCnt += 1;
          }
        }
      }
    }
    proxSum = nearCnt + promoCnt * 0.8;
  }

  const proximityPhase = clampNumber(proxSum / 6.5, 0, 1);
  const movePhase = clampNumber((moveCount - 12) / 68, 0, 1);
  return clampNumber(
    handPhase * 0.48 + proximityPhase * 0.3 + movePhase * 0.22,
    0,
    1,
  );
}


/**
 * Audit Fix ④ — Dedicated 100% Board-Reality Phase Estimator for `king_commander`
 * (`estimateBoardRealityPhase`):
 * Computed strictly from real board state with ZERO hardcoded `ply` / move-count term:
 *  1. Material transferred from board to hands (`handPhase`: 50%)
 *  2. Attacking proximity near enemy Kings & promoted pieces (`proximityPhase`: 32%)
 *  3. Castle integrity erosion & King distance from home rank (`kingExposurePhase`: 18%)
 * Existing `computeGamePhase` remains untouched for `holistic` (zero regression).
 */
export function estimateBoardRealityPhase(
  board: Board,
  hands: Hands,
  precomputed?: {
    senteNearGoteKing: number;
    goteNearSenteKing: number;
    promotedPieceCount: number;
    senteKing?: [number, number] | null;
    goteKing?: [number, number] | null;
  },
): number {
  let totalHandVal = 0;
  for (let i = 0; i < HAND_ORDER.length; i++) {
    const hType = HAND_ORDER[i];
    totalHandVal +=
      (hands.SENTE[hType] + hands.GOTE[hType]) *
      (hType === 'R' || hType === 'B' ? 3 : hType === 'P' ? 0.5 : 1.5);
  }
  const handPhase = clampNumber(totalHandVal / 14, 0, 1);

  const sk = precomputed?.senteKing !== undefined ? precomputed.senteKing : findKing(board, 'SENTE');
  const gk = precomputed?.goteKing !== undefined ? precomputed.goteKing : findKing(board, 'GOTE');

  let proxSum = 0;
  if (precomputed) {
    proxSum =
      precomputed.senteNearGoteKing +
      precomputed.goteNearSenteKing +
      precomputed.promotedPieceCount * 0.8;
  } else {
    let promoCnt = 0;
    let nearCnt = 0;
    for (let r = 0; r < 9; r++) {
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        const p = row[c];
        if (!p || p.type === 'K') continue;
        if (p.promoted) promoCnt += 1;
        if (p.side === 'SENTE' && gk) {
          if (Math.abs(r - gk[0]) <= 3 && Math.abs(c - gk[1]) <= 3) {
            nearCnt += 1;
          }
        } else if (p.side === 'GOTE' && sk) {
          if (Math.abs(r - sk[0]) <= 3 && Math.abs(c - sk[1]) <= 3) {
            nearCnt += 1;
          }
        }
      }
    }
    proxSum = nearCnt + promoCnt * 0.8;
  }
  const proximityPhase = clampNumber(proxSum / 6.5, 0, 1);

  const measureKingExposure = (
    kingPos: [number, number] | null,
    side: Side,
  ): number => {
    if (!kingPos) return 1;
    const [kr, kc] = kingPos;
    const relRow = side === 'SENTE' ? kr : 8 - kr;
    // Home-rank departure (`relRow < 7`)
    const homeDeparture = relRow < 7 ? clampNumber((7 - relRow) * 0.32, 0, 1) : 0;

    let adjGuards = 0;
    let closeEnemies = 0;
    const rMin = Math.max(0, kr - 2);
    const rMax = Math.min(8, kr + 2);
    const cMin = Math.max(0, kc - 2);
    const cMax = Math.min(8, kc + 2);
    for (let rr = rMin; rr <= rMax; rr++) {
      const row = board[rr];
      for (let cc = cMin; cc <= cMax; cc++) {
        if (rr === kr && cc === kc) continue;
        const p = row[cc];
        if (!p || p.type === 'K') continue;
        const cheb = Math.max(Math.abs(rr - kr), Math.abs(cc - kc));
        if (p.side === side) {
          if (
            cheb === 1 &&
            (p.type === 'G' ||
              p.type === 'S' ||
              (p.promoted && p.type !== 'R' && p.type !== 'B'))
          ) {
            adjGuards += 1;
          }
        } else if (cheb <= 2 && (p.type !== 'P' || p.promoted || cheb === 1)) {
          closeEnemies += 1;
        }
      }
    }

    const guardErosion = adjGuards === 0 ? 0.6 : adjGuards === 1 ? 0.25 : 0;
    const enemyPressure = clampNumber(closeEnemies * 0.32, 0, 0.9);
    return clampNumber(homeDeparture + guardErosion * 0.5 + enemyPressure * 0.7, 0, 1);
  };

  const kingExposurePhase = Math.max(
    measureKingExposure(sk, 'SENTE'),
    measureKingExposure(gk, 'GOTE'),
  );

  return clampNumber(
    handPhase * 0.5 + proximityPhase * 0.32 + kingExposurePhase * 0.18,
    0,
    1,
  );
}


/**
 * Inspects the 8-square ring around `targetKing` to measure `attackerSide`'s checkmate net:
 * - How many King-ring squares are attacked by `attackerSide` (`attackedRingSquares`)
 * - Overlapping attack pressure on ring squares (`ringOverlap`)
 * - How many genuine safe escape squares `targetKing` still has (`safeEscapeSquares`)
 * Awards super-linear King-net & escape-shrinkage bonuses so BOTH sides actively close in
 * for checkmate instead of drifting aimlessly.
 */
export interface KingRingStats {
  attackedRingSquares: number;
  safeEscapeSquares: number;
  ringOverlap: number;
  netBonus: number;
}


/**
 * Fix 1 Helper (`穴熊・端玉の安定性判定`):
 * Returns true when `side`'s King sits snugly tucked in a corner Anaguma
 * (`(0,0)` `９一玉` / `(0,8)` `１一玉` / `(8,0)` `９九玉` / `(8,8)` `１九玉`),
 * is protected by `>= 2` adjacent friendly Gold/Silver/Lance/promoted guards,
 * is NOT in check, and faces low immediate enemy pressure on its 3×3 ring
 * (`enemyRingAttacked <= 1` and `0` enemy pieces adjacent to the King).
 */
export function isTuckedAnagumaCornerKing(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
): boolean {
  if (!kingPos) return false;
  const [kr, kc] = kingPos;
  const backRow = side === 'SENTE' ? 8 : 0;
  if (kr !== backRow || (kc !== 0 && kc !== 8)) return false;

  const opp = oppositeSide(side);
  if (isSquareAttackedBy(board, kr, kc, opp)) return false;

  let adjGuards = 0;
  let enemyRingAttacked = 0;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = kr + dr;
      const cc = kc + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
  if (p) {
        if (p.side === side) {
          const isForwardLance = p.type === 'L' && cc === kc;
          if (
            p.type === 'G' ||
            p.type === 'S' ||
            isForwardLance ||
            p.promoted
          ) {
            adjGuards += 1;
          }
        } else if (p.type !== 'K') {
          return false; // Immediate enemy piece adjacent to corner King
        }
      }
      if (isSquareAttackedBy(board, rr, cc, opp)) {
        enemyRingAttacked += 1;
        if (enemyRingAttacked >= 2) return false;
      }
    }
  }

  return adjGuards >= 2;
}


export function evaluateKingRingPressure(
  board: Board,
  targetKing: [number, number] | null,
  attackerSide: Side,
  attackerHands: Hands[Side],
  endgameFactor: number,
  attackWeight: number,
  escapeRestrictMul = 1.0,
  conversionUrgency = 1.0,
): KingRingStats {
  if (!targetKing) {
    return {
      attackedRingSquares: 0,
      safeEscapeSquares: 8,
      ringOverlap: 0,
      netBonus: 0,
    };
  }
  const [kr, kc] = targetKing;
  let attackedRingSquares = 0;
  let safeEscapeSquares = 0;
  let ringOverlap = 0;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = kr + dr;
      const nc = kc + dc;
      if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;

      const isAttacked = isSquareAttackedBy(board, nr, nc, attackerSide);
      if (isAttacked) {
        attackedRingSquares += 1;
        const atkCount = countSquareDefenders(board, nr, nc, attackerSide);
        if (atkCount > 1) {
          ringOverlap += atkCount - 1;
        }
      } else {
        const occ = board[nr][nc];
        // King can safely step onto an unattacked empty square or capture an unattacked enemy piece
        if (!occ || occ.side === attackerSide) {
          safeEscapeSquares += 1;
        }
      }
    }
  }

  let bonus = 0;
  // Super-linear King-ring pressure scaling (2+, 3+, 4+, 5+ controlled ring squares)
  if (attackedRingSquares >= 5) {
    bonus += 245 + (attackedRingSquares - 5) * 52;
  } else if (attackedRingSquares === 4) {
    bonus += 160;
  } else if (attackedRingSquares === 3) {
    bonus += 88;
  } else if (attackedRingSquares === 2) {
    bonus += 38;
  } else if (attackedRingSquares === 1) {
    bonus += 12;
  }

  // Reward overlapping control (thick mating net around King)
  if (ringOverlap > 0 && attackedRingSquares >= 2) {
    bonus += Math.min(8, ringOverlap) * 16;
  }

  // Drop-finish synergy: holding Gold/Silver/Rook/Bishop in hand while besieging enemy King
  const dropFinishPower =
    attackerHands.G * 26 +
    attackerHands.S * 20 +
    attackerHands.R * 32 +
    attackerHands.B * 24 +
    attackerHands.N * 12;

  const squeezeMul = escapeRestrictMul * conversionUrgency;
  const defenderSide = oppositeSide(attackerSide);
  // Fix 1: A snugly tucked corner Anaguma (`91K`/`11K`/`99K`/`19K`) naturally has only 0-2 empty
  // corner squares; do NOT treat its natural corner shell as a low-escape mating net when
  // `attackedRingSquares <= 1`!
  const tuckedAnagumaCalm =
    attackedRingSquares <= 1 &&
    isTuckedAnagumaCornerKing(board, defenderSide, targetKing);

  // Fix 3: Middlegame/endgame enemy King escape-square squeezing (退路を絞る寄せ):
  // Smoothly rewards shrinking `safeEscapeSquares` when actively pressing the King ring
  // (`attackedRingSquares >= 1`, so untouched castled Kings aren't misread as mating nets),
  // with a sharp non-linear jump at 3 -> 2 -> 1 -> 0 safe escapes!
  if (endgameFactor >= 0.35 && attackedRingSquares >= 1 && !tuckedAnagumaCalm) {
    bonus += (8 - safeEscapeSquares) * 14 * endgameFactor * squeezeMul;
  }

  if (
    !tuckedAnagumaCalm &&
    (attackedRingSquares >= 2 ||
      (endgameFactor >= 0.35 &&
        attackedRingSquares >= 1 &&
        dropFinishPower >= 40))
  ) {
    const targetRelRow = defenderSide === 'SENTE' ? kr : 8 - kr;
    const isCorneredOnBackTwo = targetRelRow >= 7 && safeEscapeSquares <= 2;
    if (safeEscapeSquares === 0) {
      bonus += (335 + (isCorneredOnBackTwo ? 45 : 0)) * squeezeMul;
    } else if (safeEscapeSquares === 1) {
      bonus += (215 + (isCorneredOnBackTwo ? 28 : 0)) * squeezeMul;
    } else if (safeEscapeSquares === 2) {
      bonus += (110 + (isCorneredOnBackTwo ? 14 : 0)) * squeezeMul;
    } else if (safeEscapeSquares === 3 && endgameFactor >= 0.35) {
      bonus += 44 * squeezeMul;
    }

    bonus += Math.min(145, dropFinishPower) * squeezeMul;
  }

  // Tapered phase scaling: gentler in opening (0.50x), strong in endgame (1.35x)
  const phaseScale = 0.5 + 0.85 * endgameFactor;
  return {
    attackedRingSquares,
    safeEscapeSquares,
    ringOverlap,
    netBonus: bonus * phaseScale * attackWeight,
  };
}


/**
 * Counts other friendly non-King pieces within Chebyshev distance <= 2 of `(r, c)`
 * to distinguish coordinated thick attacks (連携・厚み) from lone suicide charges.
 */
function countNearbyFriendlyAttackers(
  board: Board,
  r: number,
  c: number,
  side: Side,
): number {
  let count = 0;
  const rMin = Math.max(0, r - 2);
  const rMax = Math.min(8, r + 2);
  const cMin = Math.max(0, c - 2);
  const cMax = Math.min(8, c + 2);
  for (let rr = rMin; rr <= rMax; rr++) {
    for (let cc = cMin; cc <= cMax; cc++) {
      if (rr === r && cc === c) continue;
      const fp = board[rr][cc];
      if (!fp || fp.side !== side || fp.type === 'K') continue;
      count += 1;
      if (count >= 3) return count;
    }
  }
  return count;
}


/**
 * Counts genuine friendly attacking companions within Chebyshev distance <= 2 of `(r, c)`,
 * excluding passive home-rank pawns (`relRow >= 5`) so a solo castle-Gold expedition
 * (`△５四金 → △４五金 → △４六金`) is never misclassified as a coordinated attack.
 */
export function countNearbyAttackingCompanions(
  board: Board,
  r: number,
  c: number,
  side: Side,
): number {
  let count = 0;
  const rMin = Math.max(0, r - 2);
  const rMax = Math.min(8, r + 2);
  const cMin = Math.max(0, c - 2);
  const cMax = Math.min(8, c + 2);
  for (let rr = rMin; rr <= rMax; rr++) {
    for (let cc = cMin; cc <= cMax; cc++) {
      if (rr === r && cc === c) continue;
      const fp = board[rr][cc];
      if (!fp || fp.side !== side || fp.type === 'K') continue;
      if (fp.type === 'P' && !fp.promoted) {
        const fpRelRow = side === 'SENTE' ? rr : 8 - rr;
        if (fpRelRow >= 5) continue;
      }
      count += 1;
      if (count >= 2) return count;
    }
  }
  return count;
}


/**
 * Baseline lightweight evaluation (used when `useEndgameSpecialty` is OFF,
 * or for quick ordering). Includes Shogi hand-piece flexibility, hanging-piece
 * SEE detection, and supported-piece (`紐付き`) cohesion.
 */
function evaluateBaseline(
  board: Board,
  hands: Hands,
  perspective: Side,
  difficulty: Difficulty,
  sideToMove: Side = perspective,
): number {
  let materialScore = 0;
  let positionalDelta = 0;
  let severeIsolatedDelta = 0;
  let kingSafetyScore = 0;
  let senteKing: [number, number] | null = null;
  let goteKing: [number, number] | null = null;

  // Pass 1: locate both Kings so promoted pieces always converge toward enemyKing
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p.type === 'K') {
        if (p.side === 'SENTE') senteKing = [r, c];
        else goteKing = [r, c];
      }
    }
  }

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;

      const sign = p.side === perspective ? 1 : -1;
      const baseMat = p.promoted
        ? MATERIAL_PROMOTED[p.type]
        : MATERIAL_BASE[p.type];
      materialScore += sign * baseMat;
      let val = 0;

      const relRow = p.side === 'SENTE' ? r : 8 - r;
      const centerDist = Math.abs(4 - c);
      const isSupported = p.type !== 'K' && isSquareAttackedBy(board, r, c, p.side);
      const ownKing = p.side === 'SENTE' ? senteKing : goteKing;
      const enemyKing = p.side === 'SENTE' ? goteKing : senteKing;
      const chebOpp = enemyKing
        ? Math.max(Math.abs(r - enemyKing[0]), Math.abs(c - enemyKing[1]))
        : 9;
      const chebOwn = ownKing
        ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
        : 9;
      const manhOpp = enemyKing
        ? Math.abs(r - enemyKing[0]) + Math.abs(c - enemyKing[1])
        : 12;

      if (p.type === 'P' && !p.promoted) {
        if (relRow === 3) {
          val += isSupported ? 32 : 22; // 垂れ歩 potential
        } else if (relRow === 2 || relRow === 1) {
          // Entrenched camp pawn (1 step away from Tokin promotion)
          val +=
            chebOpp <= 1
              ? isSupported
                ? 105
                : 85
              : chebOpp === 2
                ? isSupported
                  ? 72
                  : 55
                : isSupported
                  ? 45
                  : 32;
        } else if (relRow > 3) {
          if (
            (c !== 0 && c !== 8) ||
            hasEdgePawnAdvanceReason(board, c, p.side, ownKing, enemyKing)
          ) {
            val += (6 - relRow) * 3;
          }
        }
        if (centerDist <= 2) val += 3;
      } else if (p.type === 'S' && !p.promoted) {
        if (!(chebOpp >= 4 && chebOwn >= 4 && (relRow <= 2 || c === 0 || c === 8))) {
          val += (6 - Math.max(2, relRow)) * 3 + (3 - Math.min(3, centerDist)) * 3;
        }
      } else if (p.promoted && p.type !== 'R' && p.type !== 'B') {
        // Already-promoted Gold-movers (と金・成銀・成桂・成香): pull strongly toward enemyKing!
        if (enemyKing) {
          val += (12 - Math.min(12, manhOpp)) * 14;
          if (chebOpp === 1) val += isSupported ? 95 : 55;
          else if (chebOpp === 2) val += isSupported ? 52 : 30;
          else if (chebOpp >= 4) val -= (chebOpp - 3) * 14;
        }
      } else if (p.type === 'G') {
        val += (3 - Math.min(3, centerDist)) * 3;
      } else if (p.type === 'L' && !p.promoted) {
        if (
          isUnpurposefulCornerOrBlockedLance(
            board,
            r,
            c,
            p.side,
            ownKing,
            enemyKing,
            false,
          )
        ) {
          severeIsolatedDelta -= sign * 95;
        }
      } else if (p.type === 'R' || p.type === 'B') {
        if (p.promoted) {
          if (enemyKing) {
            val += (12 - Math.min(12, manhOpp)) * 11;
            if (chebOpp <= 2) val += 65;
            else if (chebOpp >= 5) val -= (chebOpp - 4) * 16;
          }
          if (relRow === 0 && chebOpp > 3) val -= 26;
        } else {
          if (relRow <= 2) {
            val += isSupported ? 36 : 18;
          }
          if (
            p.type === 'R' &&
            (c === 0 || c === 8) &&
            chebOpp > 2 &&
            hasBlockingOwnPawnAheadOnCol(board, r, c, p.side)
          ) {
            val -= 185;
          }
        }
        val += (3 - Math.min(3, centerDist)) * 3;
      } else if (p.type === 'K') {
        if (relRow >= 7) {
          val += 25 + centerDist * 10;
        } else if (relRow <= 2) {
          val += 15;
        }
      }

      // Unified idle/stranded penalty in baseline too (closes 成/不成 loophole),
      // separating severe stranded pieces outside the [-380, +380] positional clamp.
      const isUnpurposefulCornerLanceBase =
        p.type === 'L' &&
        !p.promoted &&
        isUnpurposefulCornerOrBlockedLance(
          board,
          r,
          c,
          p.side,
          ownKing,
          enemyKing,
          false,
        );
      const baseLanceHasPurpose =
        p.type === 'L' &&
        !p.promoted &&
        relRow === 7 &&
        (c === 0 || c === 8) &&
        !isUnpurposefulCornerLanceBase;
      const baseIdlePen = computeUnifiedStrandedMinorPenalty(
        c,
        relRow,
        chebOpp,
        chebOwn,
        0.5,
        p.type,
        p.promoted,
        baseLanceHasPurpose,
      );
      if (baseIdlePen > 0) {
        const scaledIdlePen = baseIdlePen * 0.72;
        if (
          scaledIdlePen >= 100 ||
          (!isSupported &&
            chebOpp >= 4 &&
            chebOwn >= 4 &&
            (p.type === 'G' || p.type === 'S' || p.promoted))
        ) {
          severeIsolatedDelta -= sign * scaledIdlePen;
        } else {
          val -= scaledIdlePen;
        }
      }

      // PLUS: Supported King-zone foothold bonus in baseline
      if (
        enemyKing &&
        chebOpp >= 1 &&
        chebOpp <= 3 &&
        isSupported &&
        isCoordinatedAttackPiece(p.type, p.promoted)
      ) {
        const ringHits = countPieceKingRingAttacks(
          board,
          r,
          c,
          p.type,
          p.promoted,
          p.side,
          enemyKing,
        );
        val +=
          (chebOpp === 1 ? 24 : chebOpp === 2 ? 18 : 10) +
          (ringHits > 0 ? 12 + Math.min(3, ringHits) * 5 : 0);
      }

      if (
        p.type !== 'K' &&
        (p.type !== 'P' || p.promoted) &&
        isSupported &&
        !isUnpurposefulCornerLanceBase &&
        !(relRow <= 2 && chebOpp >= 4 && chebOwn >= 4)
      ) {
        val += 12;
      }

      positionalDelta += sign * val;
    }
  }

  // Layer B: Credit sideToMove ONLY the single highest positive SEE hanging piece
  const hangCredit = evaluateHangingThreat(board, sideToMove);
  materialScore += (sideToMove === perspective ? 1 : -1) * hangCredit;

  for (const hType of HAND_ORDER) {
    const sCount = hands.SENTE[hType];
    const gCount = hands.GOTE[hType];
    if (sCount > 0) {
      materialScore +=
        (perspective === 'SENTE' ? 1 : -1) * sCount * HAND_BONUS[hType];
    }
    if (gCount > 0) {
      materialScore +=
        (perspective === 'GOTE' ? 1 : -1) * gCount * HAND_BONUS[hType];
    }
  }

  if (difficulty !== 'beginner') {
    const evalKingGuard = (kingPos: [number, number] | null, side: Side) => {
      if (!kingPos) return 0;
      const [kr, kc] = kingPos;
      let safety = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = kr + dr;
          const nc = kc + dc;
          if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
          const adj = board[nr][nc];
          if (!adj) continue;
          if (adj.side === side) {
            if (adj.type === 'G' || adj.type === 'S' || adj.promoted) {
              safety += 32;
            } else if (adj.type === 'N') {
              // Unpromoted Knight defends zero adjacent squares around ownKing
              safety += 0;
            } else if (adj.type === 'L') {
              const fwdDir = side === 'SENTE' ? -1 : 1;
              safety += dr === fwdDir && dc === 0 ? 8 : 0;
            } else {
              safety += 10;
            }
          } else {
            const isCampPawn =
              adj.type === 'P' &&
              !adj.promoted &&
              (side === 'SENTE' ? nr === 6 || nr === 7 : nr === 2 || nr === 1);
            safety -=
              adj.promoted || adj.type === 'R' || adj.type === 'B'
                ? 70
                : isCampPawn
                  ? 95
                  : 38;
          }
        }
      }
      return safety;
    };

    const sSafe = evalKingGuard(senteKing, 'SENTE');
    const gSafe = evalKingGuard(goteKing, 'GOTE');
    kingSafetyScore = clampNumber(
      (perspective === 'SENTE' ? 1 : -1) * (sSafe - gSafe),
      -KING_ENDGAME_MAX_CLAMP,
      KING_ENDGAME_MAX_CLAMP,
    );
  }

  // Symmetric camp-corner Horse/Dragon promotion threat penalty (outside [-380, +380] clamp)
  const selfCornerThreat = evaluateEnemyMajorCornerPromoThreat(board, perspective);
  const oppCornerThreat = evaluateEnemyMajorCornerPromoThreat(
    board,
    oppositeSide(perspective),
  );
  severeIsolatedDelta += selfCornerThreat - oppCornerThreat;

  const clampedPositional = clampNumber(
    positionalDelta,
    -POSITIONAL_PERSONALITY_CLAMP,
    POSITIONAL_PERSONALITY_CLAMP,
  );
  const clampedSevereIsolated = clampNumber(
    severeIsolatedDelta,
    -SEVERE_ISOLATED_CLAMP,
    SEVERE_ISOLATED_CLAMP,
  );
  return Math.round(
    materialScore + kingSafetyScore + clampedPositional + clampedSevereIsolated,
  );
}


// ============================================================================
// DYNAMIC SITUATIONAL OFFENSE/DEFENSE ENGINE
// (相手の持ち駒・玉の堅さ・形勢に応じた動的攻守思考 — zero-allocation leaf checks)
// ============================================================================

export type SituationalGear =
  | 'neutral'
  | 'consolidate'
  | 'counter_attack'
  | 'castle_press';


export interface SituationalContext {
  gear: SituationalGear;
  /** Dynamic attack multiplier for `perspective`, clamped cleanly to [0.80, 1.38]. */
  dynamicAttackMul: number;
  /** Dynamic defense multiplier for `perspective`, clamped cleanly to [0.80, 1.38]. */
  dynamicDefenseMul: number;
  /** Difficulty scaling factor (easy: 0.25, medium: 0.65, hard: 1.0). */
  difficultyScale: number;
  matDiff: number;
  safetyDiff: number;
  mySafety: number;
  oppSafety: number;
  oppCloseHandPower: number;
}


export function clampNumber(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}


function getSituationalDifficultyScale(difficulty: Difficulty): number {
  if (difficulty === 'beginner') return 0.25;
  if (difficulty === 'intermediate') return 0.65;
  return 1.0;
}


/**
 * Lightweight, strictly symmetric King-safety score for `side` (zero allocations):
 * counts adjacent Gold/Silver defenders in the 3x3 ring, dist-2 castle support,
 * front-rank shield pawns, enemy attackers in the King ring, and King depth/corner shelter.
 */
export function computeKingSafetyScore(
  board: Board,
  side: Side,
  kingPos: [number, number] | null = findKing(board, side),
): number {
  if (!kingPos) return -100;
  const [kr, kc] = kingPos;
  const relRow = side === 'SENTE' ? kr : 8 - kr;
  const forwardDir = side === 'SENTE' ? -1 : 1;

  let safety = 0;
  let closeGS = 0;

  if (relRow >= 7) {
    safety += 14;
    if (kc <= 2 || kc >= 6) {
      safety += 16;
    }
  } else if (relRow <= 2) {
    safety += 8;
  } else {
    safety -= 8;
  }

  const rMin = kr > 1 ? kr - 2 : 0;
  const rMax = kr < 7 ? kr + 2 : 8;
  const cMin = kc > 1 ? kc - 2 : 0;
  const cMax = kc < 7 ? kc + 2 : 8;

  for (let rr = rMin; rr <= rMax; rr++) {
    const dr = rr > kr ? rr - kr : kr - rr;
    for (let cc = cMin; cc <= cMax; cc++) {
      if (rr === kr && cc === kc) continue;
      const p = board[rr][cc];
      if (!p) continue;
      const dc = cc > kc ? cc - kc : kc - cc;
      const cheb = dr > dc ? dr : dc;
      if (p.side === side) {
        if (cheb === 1) {
          if (p.type === 'G' || p.type === 'S') {
            safety += 18;
            closeGS += 1;
          } else if (p.promoted) {
            safety += 15;
            closeGS += 1;
          } else if (p.type === 'P') {
            safety += 7;
          } else if (p.type === 'N') {
            // Unpromoted Knight defends zero adjacent squares around ownKing
            safety += 0;
          } else if (p.type === 'L') {
            // Unpromoted Lance defends only straight forward, never sideways/behind King
            const isForwardOfKing = (rr - kr) * forwardDir === 1 && cc === kc;
            safety += isForwardOfKing ? 4 : 0;
          } else {
            safety += 5;
          }
        } else if (p.type === 'G' || p.type === 'S') {
          safety += 7;
        }
      } else if (cheb === 1) {
        const isCampPawn =
          p.type === 'P' &&
          !p.promoted &&
          (side === 'SENTE' ? rr === 6 || rr === 7 : rr === 2 || rr === 1);
        safety -=
          p.promoted || p.type === 'R' || p.type === 'B'
            ? 30
            : isCampPawn
              ? 22
              : p.type === 'G' || p.type === 'S'
                ? 20
                : 11;
      } else {
        const isCampPawn =
          p.type === 'P' &&
          !p.promoted &&
          (side === 'SENTE' ? rr === 6 || rr === 7 : rr === 2 || rr === 1);
        safety -=
          p.promoted || p.type === 'R' || p.type === 'B'
            ? 12
            : isCampPawn
              ? 9
              : p.type === 'G' || p.type === 'S'
                ? 7
                : 3;
      }
    }
  }

  // Front-rank pawn shield directly ahead of King
  const shieldRow = kr + forwardDir;
  if (shieldRow >= 0 && shieldRow < 9) {
    const scMin = kc > 0 ? kc - 1 : 0;
    const scMax = kc < 8 ? kc + 1 : 8;
    for (let sc = scMin; sc <= scMax; sc++) {
      const sp = board[shieldRow][sc];
      if (sp && sp.side === side && sp.type === 'P' && !sp.promoted) {
        safety += 9;
      }
    }
  }

  // Exposed sitting-center King penalty (居玉)
  if (relRow >= 6 && Math.abs(4 - kc) <= 1 && closeGS < 2) {
    safety -= 18;
  }

  return safety;
}


/**
 * Symmetric Opponent-Hand-Driven Camp Drop-Hole & Plugging Check (zero allocations).
 * When opponent holds 飛 (R) or 角 (B) in hand:
 * - Penalizes undefended empty drop holes in own camp (back 2-3 ranks, especially
 *   back-rank entry squares, open files, diagonals aimed near own King, and dist <= 3).
 * - Rewards plugging critical entry squares (底歩, connected Gold/Silver guarding entry squares).
 */
function evaluateCampDropVulnerability(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
  oppHand: Hands[Side],
): number {
  const oppRooks = oppHand.R;
  const oppBishops = oppHand.B;
  if (oppRooks <= 0 && oppBishops <= 0) return 0;

  const backRank = side === 'SENTE' ? 8 : 0;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const rank2 = backRank + forwardDir;
  const rank3 = backRank + 2 * forwardDir;
  const kr = kingPos ? kingPos[0] : backRank;
  const kc = kingPos ? kingPos[1] : 4;

  const rookFactor = oppRooks > 0 ? Math.min(1.5, 1 + (oppRooks - 1) * 0.45) : 0;
  const bishopFactor =
    oppBishops > 0 ? Math.min(1.5, 1 + (oppBishops - 1) * 0.45) : 0;

  let rookHolePen = 0;
  let bishopHolePen = 0;
  let plugBonus = 0;

  for (let rankIdx = 0; rankIdx < 3; rankIdx++) {
    const r = rankIdx === 0 ? backRank : rankIdx === 1 ? rank2 : rank3;
    for (let c = 0; c < 9; c++) {
      const occ = board[r][c];
      const drK = r > kr ? r - kr : kr - r;
      const dcK = c > kc ? c - kc : kc - c;
      const chebK = drK > dcK ? drK : dcK;

      if (occ !== null) {
        if (occ.side === side && chebK <= 3) {
          // 底歩 is credited once symmetrically in `evalCastleSafety` (section 4b);
          // avoid double-counting back-rank Pawns here.
          if (
            (occ.type === 'G' || occ.type === 'S') &&
            rankIdx <= 1 &&
            isSquareAttackedBy(board, r, c, side)
          ) {
            // Connected Gold/Silver anchoring camp entry squares against major drops
            plugBonus +=
              (oppRooks > 0 ? 11 * rookFactor : 0) +
              (oppBishops > 0 ? 8 * bishopFactor : 0);
          }
        }
        continue;
      }

      const onKingDiag = drK === dcK && chebK >= 1 && chebK <= 4;
      const nearKingDiag = Math.abs(drK - dcK) === 1 && chebK >= 2 && chebK <= 3;

      const relevantForRook = oppRooks > 0 && (rankIdx <= 1 || chebK <= 3);
      const relevantForBishop =
        oppBishops > 0 &&
        (chebK <= 3 || onKingDiag || (rankIdx <= 1 && chebK <= 4));

      if (!relevantForRook && !relevantForBishop) continue;

      const defended = isSquareAttackedBy(board, r, c, side);
      if (!defended) {
        if (relevantForRook) {
          let pen = rankIdx === 0 ? 22 : rankIdx === 1 ? 14 : 7;
          if (chebK <= 3) pen += rankIdx === 0 ? 12 : 8;
          if (rankIdx === 0 && !hasOwnPawnOnCol(board, c, side)) {
            pen += 12; // Open file back-rank Rook drop hole
          }
          rookHolePen += pen;
        }
        if (relevantForBishop) {
          let pen = rankIdx <= 1 ? 12 : 7;
          if (onKingDiag) pen += 18; // Direct diagonal aimed at own King
          else if (nearKingDiag) pen += 10; // Diagonal cutting King's ring
          if (chebK <= 2) pen += 8;
          bishopHolePen += pen;
        }
      } else if (
        chebK >= 2 &&
        chebK <= 3 &&
        rankIdx === 0 &&
        c !== 0 &&
        c !== 8 &&
        oppRooks > 0
      ) {
        // Guarded non-corner back-rank entry square near King
        // (Never reward vacating a corner square via a lifted corner Lance!)
        plugBonus += 5 * rookFactor;
      }
    }
  }

  // Loophole 4 fix: prevent an artificial +12..+31 net swing simply from lifting an
  // opposite-flank back-rank corner Lance (relRow 8 -> 7) when opponent holds a Major in hand.
  for (let ci = 0; ci < 2; ci++) {
    const c = ci === 0 ? 0 : 8;
    const cornerOcc = board[backRank][c];
    const liftedLanceOcc = board[rank2][c];
    const fileDistK = Math.abs(c - kc);
    if (
      fileDistK >= 3 &&
      cornerOcc === null &&
      liftedLanceOcc &&
      liftedLanceOcc.side === side &&
      liftedLanceOcc.type === 'L' &&
      !liftedLanceOcc.promoted
    ) {
      if (oppRooks > 0) {
        rookHolePen += 22;
      }
      if (oppBishops > 0) {
        bishopHolePen += 12;
      }
    }
  }

  const cappedRookPen = Math.min(165, rookHolePen * rookFactor);
  const cappedBishopPen = Math.min(145, bishopHolePen * bishopFactor);
  const cappedPlugBonus = Math.min(85, plugBonus);

  return cappedPlugBonus - cappedRookPen - cappedBishopPen;
}


/**
 * Penalizes open, unreinforced gaps directly on the King's head/shoulders/flanks
 * (`玉の頭・肩・腹`) scaled by `oppCloseHandPower` (zero allocations).
 */
function evaluateKingHeadFlankGaps(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
  oppCloseHandPower: number,
): number {
  if (!kingPos || oppCloseHandPower <= 0.4) return 0;
  const [kr, kc] = kingPos;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const power = Math.min(7.5, oppCloseHandPower);

  let gapWeight = 0;
  // 1. King's head (玉の頭) & shoulders (玉の肩)
  const headR = kr + forwardDir;
  if (headR >= 0 && headR < 9) {
    if (
      board[headR][kc] === null &&
      countSquareDefenders(board, headR, kc, side, kr, kc) === 0
    ) {
      gapWeight += 1.35;
    }
    if (
      kc > 0 &&
      board[headR][kc - 1] === null &&
      countSquareDefenders(board, headR, kc - 1, side, kr, kc) === 0
    ) {
      gapWeight += 1.0;
    }
    if (
      kc < 8 &&
      board[headR][kc + 1] === null &&
      countSquareDefenders(board, headR, kc + 1, side, kr, kc) === 0
    ) {
      gapWeight += 1.0;
    }
  }

  // 2. King's flanks (玉の腹)
  if (
    kc > 0 &&
    board[kr][kc - 1] === null &&
    countSquareDefenders(board, kr, kc - 1, side, kr, kc) === 0
  ) {
    gapWeight += 0.95;
  }
  if (
    kc < 8 &&
    board[kr][kc + 1] === null &&
    countSquareDefenders(board, kr, kc + 1, side, kr, kc) === 0
  ) {
    gapWeight += 0.95;
  }

  if (gapWeight <= 0) return 0;
  return -Math.min(115, gapWeight * power * 4.2);
}


function computeRootMaterialDiff(
  board: Board,
  hands: Hands,
  perspective: Side,
): number {
  let diff = 0;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.type === 'K') continue;
      const val = p.promoted ? MATERIAL_PROMOTED[p.type] : MATERIAL_BASE[p.type];
      diff += p.side === perspective ? val : -val;
    }
  }
  const opp = oppositeSide(perspective);
  for (const hType of HAND_ORDER) {
    const sCnt = hands[perspective][hType];
    const oCnt = hands[opp][hType];
    if (sCnt !== oCnt) {
      diff += (sCnt - oCnt) * HAND_BONUS[hType];
    }
  }
  return diff;
}


export function countEnemyPiecesNearKing(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
): number {
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  let count = 0;
  const rMin = kr > 1 ? kr - 2 : 0;
  const rMax = kr < 7 ? kr + 2 : 8;
  const cMin = kc > 1 ? kc - 2 : 0;
  const cMax = kc < 7 ? kc + 2 : 8;
  for (let rr = rMin; rr <= rMax; rr++) {
    for (let cc = cMin; cc <= cMax; cc++) {
      const p = board[rr][cc];
      if (!p || p.side === side || p.type === 'K') continue;
      count += p.promoted || p.type === 'R' || p.type === 'B' ? 2 : 1;
    }
  }
  return count;
}


/**
 * Computes root Dynamic Offense/Defense Gear Shifting (`形勢・玉の堅さによる攻守ギアの自動切替`)
 * blended smoothly with AI difficulty (`easy: 0.25x`, `medium: 0.65x`, `hard: 1.0x`)
 * and clamped strictly within `[0.80, 1.38]` so it complements the user's chosen Playstyle.
 */
export function computeSituationalContext(
  board: Board,
  hands: Hands,
  perspective: Side,
  difficulty: Difficulty,
): SituationalContext {
  const opp = oppositeSide(perspective);
  const myKing = findKing(board, perspective);
  const oppKing = findKing(board, opp);

  const matDiff = computeRootMaterialDiff(board, hands, perspective);
  const mySafety = computeKingSafetyScore(board, perspective, myKing);
  const oppSafety = computeKingSafetyScore(board, opp, oppKing);
  const safetyDiff = mySafety - oppSafety;
  const oppCloseHandPower = computeHandClosePower(hands[opp]);
  const enemyPressureOwn = countEnemyPiecesNearKing(board, perspective, myKing);
  const difficultyScale = getSituationalDifficultyScale(difficulty);

  let gear: SituationalGear = 'neutral';
  let rawAtkMul = 1.0;
  let rawDefMul = 1.0;

  // Gear 1: Counter-Attack / Speed-Race (劣勢・危険時の攻め合いカウンター)
  const isMaterialBehind = matDiff <= -350;
  const isKingUnderHeavyPressure =
    mySafety <= 24 && (enemyPressureOwn >= 3 || oppCloseHandPower >= 3.8);

  if (isMaterialBehind || isKingUnderHeavyPressure) {
    gear = 'counter_attack';
    const deficitIntensity = isMaterialBehind
      ? clampNumber((-matDiff - 350) / 700, 0, 1)
      : 0;
    const dangerIntensity = isKingUnderHeavyPressure
      ? clampNumber((28 - mySafety) / 45 + enemyPressureOwn * 0.08, 0, 1)
      : 0;
    const intensity = Math.max(deficitIntensity, dangerIntensity);
    rawAtkMul = 1.25 + intensity * 0.11;
    rawDefMul = isMaterialBehind ? 0.9 - deficitIntensity * 0.06 : 0.98;
  }
  // Gear 2: Consolidation / Thick-Play (優勢・手厚く勝ち切る)
  else if (
    matDiff >= 350 &&
    (mySafety < 86 || oppCloseHandPower >= 2.2 || safetyDiff < 30)
  ) {
    gear = 'consolidate';
    const leadIntensity = clampNumber((matDiff - 350) / 800, 0, 1);
    const threatNeed = clampNumber(
      oppCloseHandPower * 0.04 + Math.max(0, 75 - mySafety) * 0.0025,
      0,
      0.13,
    );
    rawDefMul = 1.22 + leadIntensity * 0.06 + threatNeed;
    rawAtkMul = 0.92;
  }
  // Gear 3: Castle-Advantage Press (自玉鉄壁＆相手玉薄いの攻め)
  else if (safetyDiff >= 35 && mySafety >= 52) {
    gear = 'castle_press';
    const castleAdv = clampNumber((safetyDiff - 35) / 55, 0, 1);
    rawAtkMul = 1.18 + castleAdv * 0.1;
    rawDefMul = 0.98;
  } else if (oppCloseHandPower >= 3.5 && mySafety < 55) {
    rawDefMul = 1.0 + clampNumber((oppCloseHandPower - 3.0) * 0.035, 0, 0.15);
  }

  const dynamicAttackMul = clampNumber(
    1 + (rawAtkMul - 1) * difficultyScale,
    0.8,
    1.38,
  );
  const dynamicDefenseMul = clampNumber(
    1 + (rawDefMul - 1) * difficultyScale,
    0.8,
    1.38,
  );

  return {
    gear,
    dynamicAttackMul,
    dynamicDefenseMul,
    difficultyScale,
    matDiff,
    safetyDiff,
    mySafety,
    oppSafety,
    oppCloseHandPower,
  };
}


export function evaluatePosition(
  board: Board,
  hands: Hands,
  perspective: Side,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  sideToMove: Side = perspective,
  situational?: SituationalContext,
  moveCount = 40,
  commanderDirective?: KingCommanderDirective | null,
): number {
  if (!engineOpts.useEndgameSpecialty) {
    return evaluateBaseline(board, hands, perspective, difficulty, sideToMove);
  }

  const w = STYLE_WEIGHTS[engineOpts.style];
  const biasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];
  const sitScale =
    situational?.difficultyScale ?? getSituationalDifficultyScale(difficulty);
  const dynAtkMul = situational?.dynamicAttackMul ?? 1.0;
  const dynDefMul = situational?.dynamicDefenseMul ?? 1.0;
  const selfAttackWeight = w.attack * dynAtkMul * biasW.attackMul;
  const selfCastleWeight = w.castle * dynDefMul * biasW.defenseMul;
  const selfExposureWeight =
    w.kingExposurePenalty * dynDefMul * biasW.defenseMul;

  let materialScore = 0;
  let kingEndgameScore = 0;
  let positionalDelta = 0;
  let severeIsolatedDelta = 0;
  let senteKing: [number, number] | null = null;
  let goteKing: [number, number] | null = null;
  let promotedPieceCount = 0;
  let senteRawMat = 0;
  let goteRawMat = 0;
  let senteMajors = 0;
  let goteMajors = 0;
  let senteMinorAttackers = 0;
  let goteMinorAttackers = 0;

  // Pass 1: find kings, promoted piece count, attacking potential & raw material balance
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'K') {
        if (p.side === 'SENTE') senteKing = [r, c];
        else goteKing = [r, c];
      } else {
        const mVal = p.promoted
          ? MATERIAL_PROMOTED[p.type]
          : MATERIAL_BASE[p.type];
        if (p.side === 'SENTE') {
          senteRawMat += mVal;
          if (p.type === 'R' || p.type === 'B') senteMajors += 1;
          else if (
            p.type === 'G' ||
            p.type === 'S' ||
            p.type === 'N' ||
            p.promoted
          ) {
            senteMinorAttackers += 1;
          }
        } else {
          goteRawMat += mVal;
          if (p.type === 'R' || p.type === 'B') goteMajors += 1;
          else if (
            p.type === 'G' ||
            p.type === 'S' ||
            p.type === 'N' ||
            p.promoted
          ) {
            goteMinorAttackers += 1;
          }
        }
        if (p.promoted) {
          promotedPieceCount += 1;
        }
      }
    }
  }
  for (const hType of HAND_ORDER) {
    senteRawMat += hands.SENTE[hType] * HAND_BONUS[hType];
    goteRawMat += hands.GOTE[hType] * HAND_BONUS[hType];
  }
  senteMajors += hands.SENTE.R + hands.SENTE.B;
  goteMajors += hands.GOTE.R + hands.GOTE.B;
  senteMinorAttackers += hands.SENTE.G + hands.SENTE.S + hands.SENTE.N;
  goteMinorAttackers += hands.GOTE.G + hands.GOTE.S + hands.GOTE.N;

  const computeOppAttackScale = (
    oppMajors: number,
    oppMinors: number,
  ): number => {
    if (oppMajors >= 2) return 1.0;
    if (oppMajors === 1) return oppMinors >= 2 ? 1.0 : 0.85;
    if (oppMinors >= 4) return 0.9;
    if (oppMinors >= 2) return 0.75;
    return 0.0;
  };
  const senteOppAttackScale = computeOppAttackScale(
    goteMajors,
    goteMinorAttackers,
  );
  const goteOppAttackScale = computeOppAttackScale(
    senteMajors,
    senteMinorAttackers,
  );
  const computeConversionUrgency = (matLead: number): number => {
    const matU =
      matLead >= 500
        ? 1.25 + clampNumber((matLead - 500) / 1000, 0, 1) * 0.25
        : 1.0;
    // Group ②.5b: Restore mild `plyU` conversion urgency for `king_commander` (ply >= 60+)
    // while keeping `holistic`'s existing `moveCount >= 100` curve intact.
    const plyU =
      isCommanderThinkingMode(engineOpts.thinkingMode)
        ? moveCount >= 60
          ? 1.0 + clampNumber((moveCount - 60) / 100, 0, 1) * 0.3
          : 1.0
        : moveCount >= 100
          ? 1.25 + clampNumber((moveCount - 100) / 80, 0, 1) * 0.25
          : 1.0;
    return Math.min(1.5, Math.max(matU, plyU));
  };
  const senteUrgency = computeConversionUrgency(senteRawMat - goteRawMat);
  const goteUrgency = computeConversionUrgency(goteRawMat - senteRawMat);

  // Count attacking pieces near each enemy King for global attack coordination & phase
  let senteNearGoteKing = 0;
  let goteNearSenteKing = 0;
  if (goteKing) {
    const rMin = Math.max(0, goteKing[0] - 3);
    const rMax = Math.min(8, goteKing[0] + 3);
    const cMin = Math.max(0, goteKing[1] - 3);
    const cMax = Math.min(8, goteKing[1] + 3);
    for (let rr = rMin; rr <= rMax; rr++) {
      for (let cc = cMin; cc <= cMax; cc++) {
        const p = board[rr][cc];
        if (p && p.side === 'SENTE' && p.type !== 'K') {
          senteNearGoteKing += 1;
        }
      }
    }
  }
  if (senteKing) {
    const rMin = Math.max(0, senteKing[0] - 3);
    const rMax = Math.min(8, senteKing[0] + 3);
    const cMin = Math.max(0, senteKing[1] - 3);
    const cMax = Math.min(8, senteKing[1] + 3);
    for (let rr = rMin; rr <= rMax; rr++) {
      for (let cc = cMin; cc <= cMax; cc++) {
        const p = board[rr][cc];
        if (p && p.side === 'GOTE' && p.type !== 'K') {
          goteNearSenteKing += 1;
        }
      }
    }
  }

  // Smooth continuous Tapered Game-Phase factor `phase` in [0.0, 1.0]:
  // フェーズ6 (R6-5): 全3方式で盤面実態フェーズ判定 estimateBoardRealityPhase() に統一
  const endgameFactor = estimateBoardRealityPhase(board, hands, {
    senteNearGoteKing,
    goteNearSenteKing,
    promotedPieceCount,
    senteKing,
    goteKing,
  });
  // Opening development & corner-placement taper (1.0 in opening -> 0.55 in endgame)
  const devPhaseScale = 1.0 - 0.45 * endgameFactor;

  // Count adjacent Gold/Silver castle guards once per side (for solo castle-Gold wandering restraint)
  const countAdjacentGSGuards = (
    kingPos: [number, number] | null,
    side: Side,
  ): number => {
    if (!kingPos) return 0;
    const [kr, kc] = kingPos;
    let cnt = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = kr + dr;
        const cc = kc + dc;
        if (!inBounds(rr, cc)) continue;
        const gp = board[rr][cc];
        if (gp && gp.side === side && (gp.type === 'G' || gp.type === 'S')) {
          cnt += 1;
        }
      }
    }
    return cnt;
  };
  const senteAdjGS = countAdjacentGSGuards(senteKing, 'SENTE');
  const goteAdjGS = countAdjacentGSGuards(goteKing, 'GOTE');

  // Detect cornered Kings on back 2 ranks with <= 2 safe escape squares (e.g. １一玉) for sharper finishing
  const goteCorneredLowEscapes = Boolean(
    goteKing && goteKing[0] <= 1 && countKingSafeEscapes(board, 'GOTE') <= 2,
  );
  const senteCorneredLowEscapes = Boolean(
    senteKing &&
      senteKing[0] >= 7 &&
      countKingSafeEscapes(board, 'SENTE') <= 2,
  );

  // Hoist `king_commander` directive ONCE so Pruning ② (fortify-only castle/style coords)
  // & Pruning ③ (`all_out` / entered-King endgame purification) run cleanly with ZERO changes to `holistic`!
  const selfKingPosInit = perspective === 'SENTE' ? senteKing : goteKing;
  const selfNyuProgressEval = computeNyugyokuProgress(
    board,
    hands,
    perspective,
    selfKingPosInit,
  );
  const oppNyuProgressEval = computeNyugyokuProgress(
    board,
    hands,
    oppositeSide(perspective),
    perspective === 'SENTE' ? goteKing : senteKing,
  );
  const kcDirective =
    isCommanderThinkingMode(engineOpts.thinkingMode)
      ? (commanderDirective ??
          computeKingCommanderDirective(board, hands, perspective, moveCount, {
            updateHysteresis: false,
          }))
      : null;
  const kcEndgamePurified = Boolean(
    kcDirective !== null &&
      (kcDirective.mode === 'all_out' || selfNyuProgressEval.isKingEntered),
  );
  const kcCastleStyleScale =
    kcDirective === null
      ? 1.0
      : kcEndgamePurified
        ? 0.0
        : kcDirective.mode === 'fortify'
          ? 1.0
          : kcDirective.mode === 'breakthrough'
            ? 0.22
            : 0.0;
  const kcAllOutSpeedScale = kcEndgamePurified ? 0.0 : 1.0;

  // For `castle_first` (`囲い重視`): check once whether own castle is formed yet in opening/early middlegame
  const selfKingPosEarly = perspective === 'SENTE' ? senteKing : goteKing;
  const selfDetectedCastle =
    biasW.earlyAttackPenalty > 0 || biasW.castleTemplateMul > 1.0
      ? detectCastleFormation(board, perspective)
      : null;
  const selfUncastledEarly = Boolean(
    biasW.earlyAttackPenalty > 0 &&
      (kcDirective !== null
        ? kcDirective.mode === 'fortify'
        : moveCount < 40 && endgameFactor < 0.45) &&
      !selfDetectedCastle &&
      (!selfKingPosEarly || Math.abs(4 - selfKingPosEarly[1]) <= 1),
  );

  // Piece-by-piece board evaluation
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) continue;

      const isSelf = p.side === perspective;
      const sign = isSelf ? 1 : -1;
      const opp = oppositeSide(p.side);
      const relRow = p.side === 'SENTE' ? r : 8 - r;
      const relCol = p.side === 'SENTE' ? c : 8 - c; // 0 = file 9 (left), 8 = file 1 (right)
      const centerDist = Math.abs(4 - c);
      const baseMat = p.promoted
        ? MATERIAL_PROMOTED[p.type]
        : MATERIAL_BASE[p.type];
      materialScore += sign * baseMat;
      let val = 0;

      const isSupported =
        p.type !== 'K' && isSquareAttackedBy(board, r, c, p.side);
      const ownKingPos = p.side === 'SENTE' ? senteKing : goteKing;
      const enemyKing = p.side === 'SENTE' ? goteKing : senteKing;
      const distOppKing = enemyKing
        ? Math.max(Math.abs(r - enemyKing[0]), Math.abs(c - enemyKing[1]))
        : 9;
      const manhOppKing = enemyKing
        ? Math.abs(r - enemyKing[0]) + Math.abs(c - enemyKing[1])
        : 12;
      const distOwnKing = ownKingPos
        ? Math.max(Math.abs(r - ownKingPos[0]), Math.abs(c - ownKingPos[1]))
        : 9;
      const sideAttackersNearOppKing =
        p.side === 'SENTE' ? senteNearGoteKing : goteNearSenteKing;
      const atkMult = isSelf ? selfAttackWeight : 1.0;
      const sideUrgency = p.side === 'SENTE' ? senteUrgency : goteUrgency;

      // Compute attack coordination multiplier for pieces attacking near enemy King
      let coordScale = 1.0;
      let isLoneForwardPiece = false;
      if (p.type !== 'K' && (relRow <= 3 || distOppKing <= 2)) {
        const nearbyAllies = countNearbyFriendlyAttackers(board, r, c, p.side);
        if (isSupported && (nearbyAllies >= 1 || sideAttackersNearOppKing >= 2)) {
          coordScale = 1.18; // Thick coordinated attack (連携・厚み)
        } else if (
          isSupported ||
          nearbyAllies >= 2 ||
          sideAttackersNearOppKing >= 2
        ) {
          coordScale = 0.92;
        } else if (nearbyAllies === 1) {
          coordScale = 0.56;
        } else {
          coordScale = 0.2; // Lone unsupported piece — suppress blind lone-charge reward!
          isLoneForwardPiece = true;
        }
      }

      const distantDevScale =
        isSelf && distOppKing >= 4 ? kcAllOutSpeedScale : 1.0;

      // 1. Positional piece-square values (NO far-edge clustering bonus for promoted pieces!)
      if (p.type === 'P' && !p.promoted) {
        if (relRow === 3) {
          // 垂れ歩: strong potential to promote to と金 on next turn
          // Sharpen #3 (`king_commander` only): ZERO bonus in `defend`; strictly distOppKing <= 3 in `all_out`!
          const kcAllowTarefu =
            !(isSelf && kcDirective !== null) ||
            (kcDirective.mode !== 'defend' &&
              (kcDirective.mode !== 'all_out' || distOppKing <= 3));
          if (kcAllowTarefu) {
            const forwardDir = p.side === 'SENTE' ? -1 : 1;
            const promoR = r + forwardDir;
            const ahead = inBounds(promoR, c) ? board[promoR][c] : null;
            if (!ahead || ahead.side === opp) {
              val +=
                (isSupported ? 42 : 30) *
                Math.max(0.55, coordScale) *
                distantDevScale;
              if (distOppKing <= 3) val += 14 * Math.max(0.5, coordScale);
            } else {
              val += 10 * distantDevScale;
            }
          }
        } else if (relRow === 2 || relRow === 1) {
          // Entrenched enemy-camp pawn (1 step away from becoming a Tokin!):
          // Calibrated high near enemyKing (`distOppKing <= 2`, e.g. △８七歩 beside ７八玉)
          // so standard alpha-beta search naturally values capturing it over quiet castle moves.
          const forwardDir = p.side === 'SENTE' ? -1 : 1;
          const promoR = r + forwardDir;
          const ahead = inBounds(promoR, c) ? board[promoR][c] : null;
          const promoUnblocked = !ahead || ahead.side === opp;
          if (promoUnblocked) {
            if (distOppKing <= 1) {
              val += isSupported ? 120 : 95;
            } else if (distOppKing === 2) {
              val += isSupported ? 82 : 64;
            } else {
              val +=
                (isSupported ? 54 : 40) *
                Math.max(0.6, coordScale) *
                distantDevScale;
            }
          } else {
            val += (distOppKing <= 2 ? 32 : 16) * distantDevScale;
          }
        } else if (relRow > 3) {
          const allowEdgePawnMicro =
            (c !== 0 && c !== 8) ||
            hasEdgePawnAdvanceReason(board, c, p.side, ownKingPos, enemyKing);
          const edgeMicro = allowEdgePawnMicro ? (6 - relRow) * 3.5 : 0;
          val += (edgeMicro + (centerDist <= 2 ? 3 : 0)) * distantDevScale;
        }
      } else if (p.type === 'S' && !p.promoted) {
        // Keep advancement bonus modest and suppress it completely when stranded on opposite wing!
        const isStrandedOpposite =
          distOppKing >= 4 &&
          distOwnKing >= 4 &&
          (relRow <= 2 || c === 0 || c === 8);
        if (!isStrandedOpposite) {
          const effectiveRel = Math.max(2, relRow);
          const advanceBonus =
            relRow <= 4
              ? (6 - effectiveRel) * 4 * coordScale
              : (6 - effectiveRel) * 2.5;
          val +=
            (advanceBonus + (3 - Math.min(3, centerDist)) * 3) * distantDevScale;
          if (
            isSelf &&
            kcCastleStyleScale > 0 &&
            engineOpts.style === 'ibisha_attack' &&
            relRow <= 5 &&
            !isLoneForwardPiece &&
            distOppKing <= 4
          ) {
            val += 16 * kcCastleStyleScale;
          }
        }
      } else if (p.promoted && p.type !== 'R' && p.type !== 'B') {
        // Gold-moving promoted pieces (と金・成香・成桂・成銀):
        // ZERO flat far-rank bonus; idle/stranded penalty is applied uniformly below via
        // `computeUnifiedStrandedMinorPenalty` alongside unpromoted G/S/N/L!
      } else if (p.type === 'G') {
        if (!(distOppKing >= 4 && distOwnKing >= 4 && (relRow <= 2 || c === 0 || c === 8))) {
          val += (3 - Math.min(3, centerDist)) * 3 * distantDevScale;
        }

        // Consolidated for `king_commander` / `piece_autonomy` inside `evaluatePieceEffectiveWork`; keep intact for `holistic` & opponent
        const isKingCommanderSelfPiece =
          isSelf && isCommanderThinkingMode(engineOpts.thinkingMode);

        // Fix 3A: Wall-Edge Castle Gold Retreat Restraint (`30. △１二金` / `９二金` / `９八金` / `１八金` 型)
        if (
          !isKingCommanderSelfPiece &&
          endgameFactor < 0.75 &&
          relRow === 7 &&
          (c === 0 || c === 8)
        ) {
          const anagumaCornerRow = p.side === 'SENTE' ? 8 : 0;
          const isAnagumaCover = Boolean(
            ownKingPos &&
              ownKingPos[0] === anagumaCornerRow &&
              ownKingPos[1] === c,
          );
          if (!isAnagumaCover) {
            let hasActiveAdjThreat = false;
            const adjRMin = Math.max(0, r - 1);
            const adjRMax = Math.min(8, r + 1);
            const adjCMin = Math.max(0, c - 1);
            const adjCMax = Math.min(8, c + 1);
            for (let rr = adjRMin; rr <= adjRMax && !hasActiveAdjThreat; rr++) {
              for (let cc = adjCMin; cc <= adjCMax; cc++) {
                if (rr === r && cc === c) continue;
                const adjP = board[rr][cc];
                if (adjP && adjP.side === opp && adjP.type !== 'K') {
                  hasActiveAdjThreat = true;
                  break;
                }
                if (
                  adjP &&
                  adjP.side === p.side &&
                  isSquareAttackedBy(board, rr, cc, opp)
                ) {
                  hasActiveAdjThreat = true;
                  break;
                }
              }
            }
            if (!hasActiveAdjThreat) {
              val -= 85;
            }
          }
        }

        // Fix 3B: Tightened Early Solo Castle-Gold March Restraint (`holistic` / opponent; consolidated in `evaluatePieceEffectiveWork` for `king_commander`)
        const ownAdjGS = p.side === 'SENTE' ? senteAdjGS : goteAdjGS;
        if (
          !isKingCommanderSelfPiece &&
          endgameFactor < 0.65 &&
          relRow <= 6 &&
          distOwnKing >= 3 &&
          distOppKing >= 2 &&
          ownAdjGS < 2
        ) {
          const atkCompanions = countNearbyAttackingCompanions(
            board,
            r,
            c,
            p.side,
          );
          if (atkCompanions < 2) {
            const soloPen =
              atkCompanions === 0
                ? relRow <= 4
                  ? 95
                  : 88
                : relRow <= 4
                  ? 85
                  : 75;
            val -= soloPen;
          } else if (distOppKing >= 4) {
            val -= 45;
          }
        }
      } else if (p.type === 'N' && !p.promoted) {
        // For `king_commander` self pieces, edge Knight 4-purpose check runs ONCE in `evaluatePieceEffectiveWork`.
        // Holistic (`総合評価`) & opponent preserved 100% intact:
        if (!(isSelf && isCommanderThinkingMode(engineOpts.thinkingMode))) {
          if (
            endgameFactor < 0.55 &&
            relRow === 6 &&
            (c === 0 || c === 8) &&
            distOppKing > 3
          ) {
            const nAttackR = p.side === 'SENTE' ? r - 2 : r + 2;
            const nAttackC = c === 0 ? 1 : 7;
            const targetPiece = inBounds(nAttackR, nAttackC)
              ? board[nAttackR][nAttackC]
              : null;
            const attacksValuableEnemy = Boolean(
              targetPiece &&
                targetPiece.side === opp &&
                (targetPiece.type === 'R' ||
                  targetPiece.type === 'B' ||
                  targetPiece.type === 'G' ||
                  targetPiece.type === 'S' ||
                  targetPiece.promoted),
            );
            if (!attacksValuableEnemy) {
              val -= 52;
            }
          }
        }
      } else if (p.type === 'L' && !p.promoted) {
        // Unified corner/edge-lance penalty (closes Loophole b — missing edge pawn):
        // Catches blocked edge Lances (`relRow < 8`) AND opposite-flank lifted rank-8 Lances
        // (`relRow === 7`, e.g. `▲１八香`/`▲９八香`/`△１二香`/`△９二香`) even when the edge pawn
        // is gone, while keeping Anaguma, real Rook-file support, crisis escapes & Purpose 4a intact!
        const isOppositeFlank =
          ownKingPos !== null && Math.abs(ownKingPos[1] - c) >= 3;
        const hasOwnKingCrisis =
          ownKingPos !== null &&
          countEnemyPiecesNearKing(board, p.side, ownKingPos) >= 1;
        const isSelfAnagumaTactic =
          isSelf &&
          resolveTargetCastle(engineOpts.style, engineOpts.defenseTactic) ===
            'anaguma';
        if (
          (endgameFactor < 0.85 || isOppositeFlank || hasOwnKingCrisis) &&
          isUnpurposefulCornerOrBlockedLance(
            board,
            r,
            c,
            p.side,
            ownKingPos,
            enemyKing,
            isSelfAnagumaTactic,
          )
        ) {
          severeIsolatedDelta -=
            sign *
            (endgameFactor < 0.45 || (hasOwnKingCrisis && isOppositeFlank)
              ? 115
              : 95);
        }
      } else if (p.type === 'R') {
        // Major Piece Activity: Rook / Dragon
        const mob = countSlideMobility(board, r, c, p.side, ORTHO_DIRS);
        const mobBonus = mob * (p.promoted ? 9.5 : 4.8);
        const ownPawnRelOnCol = getOwnPawnRelRowOnCol(board, c, p.side);
        const blockedByOwnPawnAhead =
          ownPawnRelOnCol !== -1 && ownPawnRelOnCol < relRow;
        let openFileBonus = 0;
        if (ownPawnRelOnCol === -1) {
          // Fully open file (no own pawn blocking)
          openFileBonus = !p.promoted && c >= 1 && c <= 7 ? 36 : 24;
        } else if (!p.promoted) {
          if (!blockedByOwnPawnAhead) {
            // Unpromoted Rook already crossed ahead of its own pawn
            openFileBonus = 24;
          } else if (c >= 1 && c <= 7) {
            // Clean bonus for keeping an unpromoted Rook aligned behind a pushed attack file (e.g. ２五歩 / ８四歩)
            if (ownPawnRelOnCol <= 4) {
              openFileBonus = 28;
            } else if (ownPawnRelOnCol === 5) {
              openFileBonus = 16;
            }
          }
        }
        // Only unpromoted Rook gets a promotion-zone invasion incentive; Dragon hunts enemyKing instead!
        const campBonus = !p.promoted
          ? relRow <= 2
            ? 44 * Math.max(0.45, coordScale)
            : relRow <= 3
              ? 18 * coordScale
              : 0
          : relRow === 0 && distOppKing > 3
            ? -28
            : 0;
        const styleMult = isSelf ? w.majorActivity : 1.0;
        val +=
          (mobBonus + (openFileBonus + campBonus) * distantDevScale) * styleMult;

        const isKcSelfRook =
          isSelf && isCommanderThinkingMode(engineOpts.thinkingMode);

        // Fix 1: Persistent Closed-File Edge-Rook Penalty (`holistic` / opponent; consolidated in `evaluatePieceEffectiveWork` for `king_commander`)
        if (
          !isKcSelfRook &&
          !p.promoted &&
          (c === 0 || c === 8) &&
          endgameFactor < 0.85 &&
          blockedByOwnPawnAhead
        ) {
          const attacksOppKingZone =
            distOppKing <= 2 ||
            (enemyKing !== null &&
              majorGuardsKingVicinity(board, r, c, enemyKing, ORTHO_DIRS));
          if (!attacksOppKingZone) {
            val -= 200 - endgameFactor * 40;
          }
        }

        const dragonGuardsOwnRing = Boolean(
          ownKingPos &&
            (distOwnKing <= 3 ||
              majorGuardsKingVicinity(board, r, c, ownKingPos, ORTHO_DIRS)),
        );

        // Fix 3 & Fix 4: Dragon King-Ring Control (龍の退路封鎖) & Opposite-Corner Edge Detour Drag
        if (p.promoted && enemyKing) {
          const ringCtrl = countMajorKingRingControl(
            board,
            r,
            c,
            'R',
            true,
            enemyKing,
          );
          if (ringCtrl > 0) {
            const drK = Math.abs(r - enemyKing[0]);
            const dcK = Math.abs(c - enemyKing[1]);
            val +=
              (ringCtrl * 26 + (drK === 0 || dcK === 0 ? 34 : 18)) *
              (0.7 + 0.55 * endgameFactor) *
              atkMult *
              sideUrgency;
          } else if (
            !isKcSelfRook &&
            endgameFactor >= 0.4 &&
            distOppKing >= 5 &&
            distOwnKing >= 4 &&
            !dragonGuardsOwnRing &&
            (c <= 1 || c >= 7) &&
            Math.abs(c - enemyKing[1]) >= 5
          ) {
            const cornerT = clampNumber((endgameFactor - 0.4) / 0.6, 0, 1);
            const ownUnderPressure =
              (p.side === 'SENTE' ? goteNearSenteKing : senteNearGoteKing) >= 2;
            const urgentDrag = ownUnderPressure || endgameFactor >= 0.65 ? 10 : 0;
            severeIsolatedDelta -=
              sign * (85 + Math.round(20 * cornerT) + urgentDrag);
          } else if (
            !isKcSelfRook &&
            endgameFactor >= 0.3 &&
            distOppKing >= 4 &&
            !dragonGuardsOwnRing
          ) {
            val -= 34 * (distOppKing - 3) * endgameFactor;
            if (relRow === 0 || c === 0 || c === 8) {
              val -= 22 * endgameFactor;
            }
          }
        } else if (
          !p.promoted &&
          endgameFactor >= 0.45 &&
          distOppKing >= 5 &&
          distOwnKing >= 4 &&
          mob <= 2
        ) {
          val -= 24 * endgameFactor;
        }

        // 遠見の守り（自陣飛）: Defensive Rook in home camp guarding King's vicinity + controlling lines
        if (
          relRow >= 6 &&
          mob >= 3 &&
          ownKingPos &&
          majorGuardsKingVicinity(board, r, c, ownKingPos, ORTHO_DIRS)
        ) {
          val += 36 * (isSelf ? selfCastleWeight : 1.0);
        }

        // Style-specific Rook positioning (Pruning ②: restricted to 'fortify' for king_commander!)
        // P1 #2: Do NOT give swinging Rook bonus under `ibisha_attack` even when defenseTactic === 'mino'!
        // P2 #5: Recognize 向かい飛車 (relCol===1) & 石田流 (relCol===2, relRow===4/5).
        if (
          isSelf &&
          kcCastleStyleScale > 0 &&
          (kcDirective !== null || endgameFactor < 0.55)
        ) {
          const allowSwingingRookBonus =
            engineOpts.style === 'furibisha_sabaki' ||
            (engineOpts.defenseTactic === 'mino' &&
              engineOpts.style !== 'ibisha_attack');
          if (allowSwingingRookBonus) {
            const isStandardFuribisha =
              relCol >= 2 && relCol <= 4 && relRow >= 6;
            const isMukaiBisha = relCol === 1 && relRow >= 6;
            const isIshidaRyu =
              relCol === 2 && (relRow === 4 || relRow === 5);
            if (isIshidaRyu) {
              val += 34 * kcCastleStyleScale;
            } else if (isStandardFuribisha || isMukaiBisha) {
              val += 28 * kcCastleStyleScale;
            }
          } else if (
            engineOpts.style === 'ibisha_attack' &&
            relCol === 7 &&
            relRow <= 7
          ) {
            val += 18 * kcCastleStyleScale;
          }
        }
      } else if (p.type === 'B') {
        // Major Piece Activity: Bishop / Horse
        const mob = countSlideMobility(board, r, c, p.side, DIAG_DIRS);
        const mobBonus = mob * (p.promoted ? 10.0 : 4.8);
        // Only unpromoted Bishop gets camp entry bonus; Horse hunts enemyKing & controls diagonals!
        const campBonus = !p.promoted
          ? relRow <= 2
            ? 38 * Math.max(0.45, coordScale)
            : 0
          : relRow === 0 && distOppKing > 3
            ? -28
            : 0;
        const styleMult = isSelf ? w.majorActivity : 1.0;
        val += (mobBonus + campBonus) * styleMult;

        const isKcSelfBishop =
          isSelf && isCommanderThinkingMode(engineOpts.thinkingMode);
        const horseGuardsOwnRing = Boolean(
          ownKingPos &&
            (distOwnKing <= 3 ||
              majorGuardsKingVicinity(board, r, c, ownKingPos, DIAG_DIRS)),
        );

        // Fix 3 & Fix 4: Horse King-Ring Control (馬の退路封鎖) & Opposite-Corner Edge Detour Drag (`holistic` / opponent; consolidated in `evaluatePieceEffectiveWork` for `king_commander`)
        if (p.promoted && enemyKing) {
          const ringCtrl = countMajorKingRingControl(
            board,
            r,
            c,
            'B',
            true,
            enemyKing,
          );
          if (ringCtrl > 0) {
            val +=
              (ringCtrl * 26 + 24) *
              (0.7 + 0.55 * endgameFactor) *
              atkMult *
              sideUrgency;
          } else if (
            !isKcSelfBishop &&
            endgameFactor >= 0.4 &&
            distOppKing >= 5 &&
            distOwnKing >= 4 &&
            !horseGuardsOwnRing &&
            (c <= 1 || c >= 7) &&
            Math.abs(c - enemyKing[1]) >= 5
          ) {
            const cornerT = clampNumber((endgameFactor - 0.4) / 0.6, 0, 1);
            const ownUnderPressure =
              (p.side === 'SENTE' ? goteNearSenteKing : senteNearGoteKing) >= 2;
            const urgentDrag = ownUnderPressure || endgameFactor >= 0.65 ? 10 : 0;
            severeIsolatedDelta -=
              sign * (85 + Math.round(20 * cornerT) + urgentDrag);
          } else if (
            !isKcSelfBishop &&
            endgameFactor >= 0.3 &&
            distOppKing >= 4 &&
            !horseGuardsOwnRing
          ) {
            val -= 34 * (distOppKing - 3) * endgameFactor;
            if (relRow === 0 || c === 0 || c === 8) {
              val -= 22 * endgameFactor;
            }
          }
        } else if (
          !p.promoted &&
          endgameFactor >= 0.45 &&
          distOppKing >= 5 &&
          distOwnKing >= 4 &&
          mob <= 2
        ) {
          val -= 24 * endgameFactor;
        }

        if (!isKcSelfBishop && !p.promoted && (c === 0 || c === 8)) {
          const edgeTrapWarnPos = evaluateEdgeBishopTrapWarning(
            board,
            r,
            c,
            p.side,
          );
          if (edgeTrapWarnPos < 0) {
            val += Math.round(edgeTrapWarnPos * 0.75);
          }
        }

        // Group ①.5: Do NOT award 遠見の角 / 遠見の守り bonuses to a trapped corner Bishop (`▲１九角打`)
        const isTrappedCornerBishop =
          !p.promoted && relRow === 8 && (c === 0 || c === 8);
        const cornerBishopHitsOppKing = Boolean(
          isTrappedCornerBishop &&
            enemyKing &&
            bishopDiagonalAimStrength(board, r, c, enemyKing[0], enemyKing[1]) === 2,
        );

        // 遠見の角 (offensive long-diagonal Bishop controlling enemy King zone)
        if (
          !p.promoted &&
          (!isTrappedCornerBishop || cornerBishopHitsOppKing) &&
          mob >= 4 &&
          enemyKing &&
          majorGuardsKingVicinity(board, r, c, enemyKing, DIAG_DIRS)
        ) {
          val += 34 * styleMult;
        }

        // 遠見の守り（自陣角）: Defensive Bishop in own camp defending King's zone + controlling diagonals
        if (
          relRow >= 6 &&
          !isTrappedCornerBishop &&
          mob >= 3 &&
          ownKingPos &&
          majorGuardsKingVicinity(board, r, c, ownKingPos, DIAG_DIRS)
        ) {
          val += 40 * (isSelf ? selfCastleWeight : 1.0);
        }
      } else if (p.type === 'K') {
        // King placement: side castle bonus (Pruning ②/③: attenuated in 'all_out' & style-coord gated by kcCastleStyleScale)
        const castleMult = isSelf ? selfCastleWeight : 1.0;
        const depthBias = isSelf ? biasW.kingDepthCohesionMul : 1.0;
        const kingDevScale = isSelf ? devPhaseScale * kcAllOutSpeedScale : devPhaseScale;
        if (relRow >= 7) {
          val += (22 + centerDist * 13) * castleMult * depthBias * kingDevScale;
          if (relCol <= 2 || relCol >= 6) {
            val += 34 * castleMult * depthBias * kingDevScale;
          }
          if (
            isSelf &&
            kcCastleStyleScale > 0 &&
            engineOpts.style === 'furibisha_sabaki' &&
            relCol >= 6
          ) {
            val += 24 * devPhaseScale * kcCastleStyleScale;
          }
        } else if (relRow <= 4) {
          // Pillar 1 #4 (`安易な入玉の抑制`): only reward an entered King when holding realistic
          // Nyugyoku points (`>= 22`); otherwise gently restrain aimless early/midgame King wandering past midfield!
          const sideNyu = isSelf ? selfNyuProgressEval : oppNyuProgressEval;
          if (sideNyu.points >= 22) {
            if (relRow <= 2) {
              val += 28 * (0.65 + 0.6 * endgameFactor);
            }
          } else if (!isInCheck(board, p.side) && endgameFactor < 0.85) {
            const sideThreatNear =
              p.side === 'SENTE' ? goteNearSenteKing : senteNearGoteKing;
            if (sideThreatNear < 2) {
              val -= relRow === 4 ? 55 : relRow === 3 ? 68 : 78;
            }
          }
        }
      }

      // MINUS 1 — Unified Idle/Stranded Penalty for BOTH promoted minors AND unpromoted G/S/N/L
      // (closes the ▲９三銀不成 成／不成 loophole AND lifted rank-8 corner-lance loophole!).
      // Separate severe stranded/isolated-piece penalties out of the clamped [-380, +380]
      // positional bucket so clamp saturation in losing endgames never squashes them to 0!
      const isSelfAnagumaTacticSupp =
        isSelf &&
        resolveTargetCastle(engineOpts.style, engineOpts.defenseTactic) ===
          'anaguma';
      const isUnpurposefulCornerLance =
        p.type === 'L' &&
        !p.promoted &&
        isUnpurposefulCornerOrBlockedLance(
          board,
          r,
          c,
          p.side,
          ownKingPos,
          enemyKing,
          isSelfAnagumaTacticSupp,
        );
      const hasLancePurposeForStranded =
        p.type === 'L' &&
        !p.promoted &&
        relRow === 7 &&
        (c === 0 || c === 8) &&
        !isUnpurposefulCornerLance;
      const strandedMinorPen = computeUnifiedStrandedMinorPenalty(
        c,
        relRow,
        distOppKing,
        distOwnKing,
        endgameFactor,
        p.type,
        p.promoted,
        hasLancePurposeForStranded,
      );
      if (strandedMinorPen > 0) {
        const isSevereStranded =
          strandedMinorPen >= 100 ||
          ((!isSupported || relRow === 0) &&
            distOppKing >= 4 &&
            distOwnKing >= 4 &&
            (p.type === 'G' || p.type === 'S' || p.promoted));
        if (isSevereStranded) {
          severeIsolatedDelta -= sign * strandedMinorPen;
        } else {
          val -= strandedMinorPen;
        }
      }

      // 2. Supported piece cohesion (紐付き)
      if (p.type !== 'K' && (p.type !== 'P' || p.promoted)) {
        const isStrandedOppositeCamp =
          (p.promoted ||
            p.type === 'G' ||
            p.type === 'S' ||
            p.type === 'N' ||
            p.type === 'L') &&
          distOppKing >= 4 &&
          distOwnKing >= 4 &&
          relRow <= 2;
        if (
          isSupported &&
          !(relRow === 0 && distOppKing > 2) &&
          !isStrandedOppositeCamp &&
          !isUnpurposefulCornerLance &&
          !(isSelf && kcDirective?.mode === 'all_out' && distOppKing >= 4 && distOwnKing >= 3)
        ) {
          val += p.type === 'G' || p.type === 'S' || p.promoted ? 15 : 10;
        }
      }

      // 3. Strong King-Convergence Magnetism (玉への寄せ・収束) & PLUS Coordinated Attack on Supported Squares
      if (enemyKing && p.type !== 'K') {
        // Tapered King-chase scaling: gentler in opening (0.45x), strong in endgame (1.30x)
        const phaseScale = 0.45 + 0.85 * endgameFactor;

        // Upgrade 3: Sharper Cornered-King Conversion (Audit Fix ②: scoped to `holistic` / opponent only;
        // `king_commander` handles endgame convergence cleanly inside `'all_out'` with zero double-counting!)
        const enemyCornered =
          p.side === 'SENTE' ? goteCorneredLowEscapes : senteCorneredLowEscapes;
        if (
          !(isSelf && isCommanderThinkingMode(engineOpts.thinkingMode)) &&
          enemyCornered &&
          distOppKing >= 1 &&
          distOppKing <= 2 &&
          (p.type === 'G' || p.type === 'S' || p.promoted)
        ) {
          val += (distOppKing === 1 ? 26 : 15) * atkMult * sideUrgency;
        }

        // PLUS — Coordinated Attack on Supported Squares (`味方の利き先・紐付き拠点攻め`):
        // Rewards friendly attacking pieces within distance 1-3 of enemy King when supported by
        // another friendly piece, with extra coordination bonus when backed by a Major piece or
        // directly attacking squares in the enemy King's 8-square ring!
        if (
          distOppKing >= 1 &&
          distOppKing <= 3 &&
          isSupported &&
          isCoordinatedAttackPiece(p.type, p.promoted)
        ) {
          const suppBase =
            distOppKing === 1 ? 34 : distOppKing === 2 ? 26 : 15;
          const majorBacked = hasFriendlyMajorSupport(board, r, c, p.side)
            ? 10
            : 0;
          const ringHits = countPieceKingRingAttacks(
            board,
            r,
            c,
            p.type,
            p.promoted,
            p.side,
            enemyKing,
          );
          const ringCoordBonus =
            ringHits > 0 ? 16 + Math.min(3, ringHits) * 7 : 0;
          const coordPhaseScale = 0.55 + 0.65 * endgameFactor;
          val +=
            (suppBase + majorBacked + ringCoordBonus) *
            coordPhaseScale *
            atkMult;
        }

        const convBias = (isSelf ? biasW.promotedConvMul : 1.0) * sideUrgency;
        if (p.promoted) {
          // Smooth continuous gradient at EVERY distance (1 step closer to enemyKing ALWAYS gains!)
          const isPromotedMajor = p.type === 'R' || p.type === 'B';
          const stepPull =
            (isPromotedMajor ? 15 : 18) * (0.65 + 0.6 * endgameFactor);
          val +=
            (12 - Math.min(12, manhOppKing)) * stepPull * atkMult * convBias;

          if (distOppKing === 1) {
            const closeBonus = isPromotedMajor ? 125 : 132;
            val +=
              closeBonus *
              phaseScale *
              atkMult *
              convBias *
              Math.max(0.55, coordScale);
          } else if (distOppKing === 2) {
            const nearBonus = isPromotedMajor ? 78 : 80;
            val +=
              nearBonus *
              phaseScale *
              atkMult *
              convBias *
              Math.max(0.55, coordScale);
          } else if (distOppKing === 3) {
            val += 28 * phaseScale * atkMult * convBias;
          } else if (distOppKing >= 4) {
            // Penalize promoted pieces drifting far away from the enemy King (unless defending own King!)
            // P2 #6: Exempt defensive Horse (`自陣馬`) / Dragon (`自陣龍`) guarding ownKing vicinity!
            const promotedMajorGuardsOwnKing =
              isPromotedMajor &&
              ownKingPos !== null &&
              majorGuardsKingVicinity(
                board,
                r,
                c,
                ownKingPos,
                p.type === 'R' ? ORTHO_DIRS : DIAG_DIRS,
              );
            if (distOwnKing > 2 && !promotedMajorGuardsOwnKing) {
              val -=
                (distOppKing - 3) * (isPromotedMajor ? 16 : 22) * convBias;
            }
          }
        } else {
          // Attacking unpromoted pieces (not castled near own King) also converge toward enemyKing
          const isAttackingPiece =
            (p.type === 'G' || p.type === 'S') &&
            relRow <= 4 &&
            distOwnKing >= 3 &&
            distOppKing <= 4;
          if (isAttackingPiece) {
            val += (10 - Math.min(10, manhOppKing)) * 8 * atkMult;
          } else if (p.type === 'B') {
            val += (12 - Math.min(12, manhOppKing)) * 5 * atkMult;
          } else if (p.type === 'R') {
            // Fix 1 Root-Cause Guard: Do NOT grant enemy-King-proximity bonus to an unpromoted Rook
            // whose own unpromoted pawn is blocking that file (stops pulling ▲１八飛 / △９二飛!)
            if (!hasBlockingOwnPawnAheadOnCol(board, r, c, p.side)) {
              val += (12 - Math.min(12, manhOppKing)) * 5 * atkMult;
            }
          }

          // Mirror promoted-minor drift penalty for unpromoted G/S/N/L stranded far from BOTH Kings
          if (
            (p.type === 'G' ||
              p.type === 'S' ||
              ((p.type === 'N' || p.type === 'L') && relRow <= 6)) &&
            distOppKing >= 4 &&
            distOwnKing >= 4
          ) {
            const driftPen = (distOppKing - 3) * 22 * convBias;
            if (!isSupported && (p.type === 'G' || p.type === 'S')) {
              severeIsolatedDelta -= sign * driftPen;
            } else {
              val -= driftPen;
            }
          }

          if (distOppKing <= 2) {
            const baseAtk =
              p.type === 'R' || p.type === 'B'
                ? 64
                : p.type === 'G' || p.type === 'S'
                  ? 48
                  : p.type === 'N'
                    ? 32
                    : 18;
            const distFactor = distOppKing === 1 ? 1.0 : 0.52;
            val += baseAtk * distFactor * phaseScale * atkMult * coordScale;
          }

          // Mild overextension penalty for lone unsupported unpromoted piece diving deep into enemy camp
          if (
            isLoneForwardPiece &&
            p.type !== 'P' &&
            relRow <= 2 &&
            isSquareAttackedBy(board, r, c, opp)
          ) {
            val -= 36;
          }

          // `castle_first` (`囲い重視`): gently discourage premature lone-piece attacks while own King is uncastled
          if (
            isSelf &&
            selfUncastledEarly &&
            isLoneForwardPiece &&
            p.type !== 'P' &&
            relRow <= 3
          ) {
            val -= biasW.earlyAttackPenalty;
          }
        }
      }

      positionalDelta += sign * val;
    }
  }

  // Principle 2 — Layer B: Single Highest Hanging Piece Evaluation (`evaluateHangingThreat`)
  // Credited directly to `sideToMove` at the material tier (never clamped out by positional caps!)
  const hangCredit = evaluateHangingThreat(board, sideToMove);
  materialScore += (sideToMove === perspective ? 1 : -1) * hangCredit;

  // Compute symmetric lightweight King safety & opponent hand power once for both sides
  const senteSafety = computeKingSafetyScore(board, 'SENTE', senteKing);
  const goteSafety = computeKingSafetyScore(board, 'GOTE', goteKing);
  const senteOppHandPower = computeHandClosePower(hands.GOTE);
  const goteOppHandPower = computeHandClosePower(hands.SENTE);

  // 3. Hand Material (pure base -> materialScore; tapered endgame/tradeMod bonus -> positionalDelta)
  const evalSideHand = (side: Side): {base: number; extra: number} => {
    const isSelf = side === perspective;
    const sideSafety = side === 'SENTE' ? senteSafety : goteSafety;
    const targetOppSafety = side === 'SENTE' ? goteSafety : senteSafety;

    const oppThinFactor = clampNumber((48 - targetOppSafety) / 55, 0, 1);
    const safetyAdvFactor = clampNumber(
      (sideSafety - targetOppSafety - 16) / 65,
      0,
      1,
    );
    const tradeMod =
      1 + sitScale * (oppThinFactor * 0.14 + safetyAdvFactor * 0.11);

    const hMult = 1 + 0.28 * endgameFactor * (isSelf ? w.handEndgame : 1.0);
    let base = 0;
    let extra = 0;
    for (const hType of HAND_ORDER) {
      const cnt = hands[side][hType];
      if (cnt <= 0) continue;
      let versatileBoost: number;
      if (
        hType === 'G' ||
        hType === 'S' ||
        hType === 'N' ||
        hType === 'R' ||
        hType === 'B'
      ) {
        versatileBoost = hMult * tradeMod;
      } else if (hType === 'L') {
        versatileBoost =
          (1 + 0.1 * endgameFactor) * (1 + (tradeMod - 1) * 0.4);
      } else {
        versatileBoost = 1 + 0.1 * endgameFactor;
      }
      const baseVal = cnt * HAND_BONUS[hType];
      base += baseVal;
      extra += baseVal * (versatileBoost - 1);

      // PLUS/MINUS 3 — Endgame Hand-Piece Retention Premium (`終盤の手駒価値`):
      // Cleanly boosts flexible hand Gold/Silver (and modestly Knight/Lance) in middlegame/endgame
      // (`phase >= 0.35`) so holding hand pieces clearly outscores stranding them on the opposite wing!
      if (endgameFactor >= 0.35) {
        const retT = clampNumber((endgameFactor - 0.35) / 0.65, 0, 1);
        if (hType === 'G') {
          extra += cnt * (38 + 27 * retT);
        } else if (hType === 'S') {
          extra += cnt * (35 + 25 * retT);
        } else if (hType === 'N') {
          extra += cnt * (18 + 14 * retT);
        } else if (hType === 'L') {
          extra += cnt * (14 + 12 * retT);
        }
      }
    }
    return {base, extra};
  };
  const selfHandEval = evalSideHand(perspective);
  const oppHandEval = evalSideHand(oppositeSide(perspective));
  materialScore += selfHandEval.base - oppHandEval.base;
  positionalDelta += clampNumber(
    selfHandEval.extra - oppHandEval.extra,
    -260,
    260,
  );

  // 4. King Enclosure, Castle Integrity & Opponent-Hand Vigilance (玉の囲い・打ち込み隙警戒)
  const evalCastleSafety = (
    kingPos: [number, number] | null,
    side: Side,
    oppCloseHandPower: number,
    oppAttackScale: number,
  ): number => {
    if (!kingPos) return 0;
    const [kr, kc] = kingPos;
    const isSelf = side === perspective;
    const opp = oppositeSide(side);
    const castleMult = isSelf ? selfCastleWeight : 1.0;
    const exposureMult = isSelf ? selfExposureWeight : 1.0;
    const oppHandSafetyScale =
      1 + Math.min(0.85, oppCloseHandPower * 0.12) * sitScale;
    const forwardDir = side === 'SENTE' ? -1 : 1;
    const relRow = side === 'SENTE' ? kr : 8 - kr;

    let safety = 0;
    let closeGoldSilver = 0;
    let adjacentGuardCount = 0;

    // Count friendly defenders and enemy attackers within Chebyshev distance 1..2
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = kr + dr;
        const nc = kc + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const adj = board[nr][nc];
        if (!adj) continue;
        const cheb = Math.max(Math.abs(dr), Math.abs(dc));
        if (adj.side === side) {
          if (cheb === 1) {
            if (adj.type === 'G' || adj.type === 'S') {
              safety += 38;
              closeGoldSilver += 1;
              adjacentGuardCount += 1;
            } else if (adj.promoted) {
              safety += 30;
              closeGoldSilver += 1;
              if (
                adj.type === 'P' ||
                adj.type === 'N' ||
                adj.type === 'L'
              ) {
                adjacentGuardCount += 1;
              }
            } else if (adj.type === 'P') {
              safety += 14;
            } else if (adj.type === 'N') {
              // Unpromoted Knight defends zero adjacent squares around ownKing
              safety += 0;
            } else if (adj.type === 'L') {
              // Unpromoted Lance defends only straight forward, never sideways/behind King
              const isForwardOfKing = dr === forwardDir && dc === 0;
              safety += isForwardOfKing ? 8 : 0;
            } else {
              safety += 10;
            }
          } else {
            // Distance 2 castle support (e.g. Mino/Yagura 3rd general)
            if (adj.type === 'G' || adj.type === 'S') {
              safety += 16;
            }
          }
        } else if (cheb === 1) {
          // Direct adjacent enemy piece threatens King heavily -> strongly reward eliminating it early!
          // An unpromoted enemy PAWN entrenched inside our 3-rank camp (`row 6/7` Sente, `row 2/1` Gote)
          // right beside our King is 1 ply from becoming a Tokin on the King's doorstep!
          const isEntrenchedCampPawn =
            adj.type === 'P' &&
            !adj.promoted &&
            (side === 'SENTE' ? nr === 6 || nr === 7 : nr === 2 || nr === 1);
          // Group ③.1b: Eliminating an invading enemy promoted piece (`と`/`成銀`/`成桂`/`成香`/`龍`/`馬`)
          // adjacent to ownKing outweighs keeping a Gold/Silver glued to a static template square!
          const threatPenalty =
            adj.promoted || adj.type === 'R' || adj.type === 'B'
              ? 125
              : isEntrenchedCampPawn
                ? isSquareAttackedBy(board, nr, nc, opp)
                  ? 145
                  : 120
                : adj.type === 'G' || adj.type === 'S'
                  ? 62
                  : 38;
          safety -= threatPenalty * (0.85 + 0.45 * endgameFactor);
        } else {
          // Enemy pieces invading at distance 2 around our King: reward capturing/clearing them early!
          const isEntrenchedCampPawn =
            adj.type === 'P' &&
            !adj.promoted &&
            (side === 'SENTE' ? nr === 6 || nr === 7 : nr === 2 || nr === 1);
          const invadePen =
            adj.promoted || adj.type === 'R' || adj.type === 'B'
              ? 48
              : isEntrenchedCampPawn
                ? isSquareAttackedBy(board, nr, nc, opp)
                  ? 66
                  : 52
                : adj.type === 'G' || adj.type === 'S'
                  ? 20
                  : 8;
          safety -= invadePen * (0.75 + 0.45 * endgameFactor);
        }
      }
    }

    // Pawn wall directly in front of King (head-of-king protection)
    const wallRow = kr + forwardDir;
    if (wallRow >= 0 && wallRow < 9) {
      for (let dc = -1; dc <= 1; dc++) {
        const wc = kc + dc;
        if (wc < 0 || wc >= 9) continue;
        const wp = board[wallRow][wc];
        if (wp && wp.side === side && wp.type === 'P' && !wp.promoted) {
          safety += 15;
        }
      }
    }

    // Center exposed King penalty (居玉ペナルティ)
    if (relRow >= 6 && Math.abs(4 - kc) <= 1 && closeGoldSilver < 2) {
      safety -= 44 * exposureMult;
    }

    // Center starting-square (居玉: ５九玉 / ５一玉) nudge:
    // Even when both starting Golds sit beside the King (`closeGoldSilver === 2`),
    // leaving the King parked on its initial center square into the middlegame invites
    // direct Rook-file & diagonal attacks. Gently encourage castling toward the flanks,
    // subordinate to tactics and faded out in emergency defense or late endgame.
    const relCol = side === 'SENTE' ? kc : 8 - kc;
    if (
      relRow === 8 &&
      relCol === 4 &&
      endgameFactor < 0.85 &&
      !isInCheck(board, side)
    ) {
      let emergencyEnemies = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const rr = kr + dr;
          const cc = kc + dc;
          if (!inBounds(rr, cc)) continue;
          const ep = board[rr][cc];
          if (ep && ep.side === opp && ep.type !== 'K') {
            emergencyEnemies += 1;
          }
        }
      }
      if (emergencyEnemies === 0) {
        let hasMiddlegameTrigger = moveCount >= 10;
        if (!hasMiddlegameTrigger) {
          const oppFwd = opp === 'SENTE' ? -1 : 1;
          for (let r = 0; r < 9 && !hasMiddlegameTrigger; r++) {
            for (let c = 0; c < 9; c++) {
              const p = board[r][c];
              if (!p || p.type === 'K') continue;
              if (p.type === 'R' && !hasOwnPawnOnCol(board, c, p.side)) {
                hasMiddlegameTrigger = true;
                break;
              }
              if (p.side === opp && p.type === 'P' && !p.promoted) {
                const pRelSide = side === 'SENTE' ? r : 8 - r;
                const clashR = r + oppFwd;
                const frontOcc = inBounds(clashR, c) ? board[clashR][c] : null;
                if (
                  pRelSide >= 4 ||
                  (frontOcc &&
                    frontOcc.side === side &&
                    frontOcc.type === 'P' &&
                    !frontOcc.promoted)
                ) {
                  hasMiddlegameTrigger = true;
                  break;
                }
              } else if (
                p.side === opp &&
                (p.type === 'S' ||
                  p.type === 'G' ||
                  p.type === 'N' ||
                  p.promoted)
              ) {
                const pRelSide = side === 'SENTE' ? r : 8 - r;
                if (pRelSide >= 3) {
                  hasMiddlegameTrigger = true;
                  break;
                }
              }
            }
          }
        }
        if (hasMiddlegameTrigger) {
          const igyokuPhaseScale = clampNumber(
            1.0 - Math.max(0, endgameFactor - 0.55) / 0.3,
            0.25,
            1.0,
          );
          const igyokuBase = moveCount >= 14 ? 38 : 28;
          safety -= igyokuBase * igyokuPhaseScale * exposureMult;
        }
      }
    }

    // Upgrade 2: Dangerous Forward King March Guard (`47. ▲３七玉` 型対策 — applies to BOTH modes!)
    // Penalizes own King leaving back 2 ranks (into rank 6/7, relRow <= 6 && relRow >= 3)
    // right toward enemy Gold/Silver/Major concentration with heavy King-ring attack pressure
    if (relRow <= 6 && relRow >= 3) {
      let enemyStrongNear = 0;
      let enemyRingAtt = 0;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          if (dr === 0 && dc === 0) continue;
          const rr = kr + dr;
          const cc = kc + dc;
          if (!inBounds(rr, cc)) continue;
          const ep = board[rr][cc];
          if (
            ep &&
            ep.side === opp &&
            (ep.type === 'G' ||
              ep.type === 'S' ||
              ep.type === 'R' ||
              ep.type === 'B' ||
              ep.promoted)
          ) {
            enemyStrongNear += 1;
          }
          if (
            Math.abs(dr) <= 1 &&
            Math.abs(dc) <= 1 &&
            isSquareAttackedBy(board, rr, cc, opp)
          ) {
            enemyRingAtt += 1;
          }
        }
      }
      if (enemyStrongNear >= 1 && (enemyRingAtt >= 2 || enemyStrongNear >= 2)) {
        const forwardWalkPen =
          (58 + enemyStrongNear * 24 + Math.max(0, enemyRingAtt - 1) * 18) *
          (endgameFactor < 0.75 ? 1.15 : 0.85);
        safety -= forwardWalkPen * exposureMult;
      }
    }

    const cohesionBias = isSelf ? biasW.kingDepthCohesionMul : 1.0;
    const sokoFuBias = isSelf ? biasW.campDropHoleMul : 1.0;
    const escapeBias = isSelf ? biasW.kingEscapeMobilityMul : 1.0;

    // Solid castle synergy bonus when >= 2 Gold/Silvers guard a corner King
    if (relRow >= 7 && (kc <= 2 || kc >= 6) && closeGoldSilver >= 2) {
      safety += 32 * cohesionBias;
    }

    // 4a. 金銀の連結（厚み）: mutually adjacent Gold/Silver pairs within dist 2 of own King
    const nearbyGenerals: [number, number][] = [];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = kr + dr;
        const nc = kc + dc;
        if (nr < 0 || nr >= 9 || nc < 0 || nc >= 9) continue;
        const gp = board[nr][nc];
        if (
          gp &&
          gp.side === side &&
          (gp.type === 'G' ||
            gp.type === 'S' ||
            (gp.promoted && gp.type !== 'R' && gp.type !== 'B'))
        ) {
          nearbyGenerals.push([nr, nc]);
        }
      }
    }
    // P2 #8: Lateral linkage (横連結 +24) > Vertical (縦連結 +20) > Diagonal-only (斜め連結 +14)
    let linkageBonus = 0;
    let linkagePairs = 0;
    const hasAdjPartner = new Uint8Array(nearbyGenerals.length);
    for (let i = 0; i < nearbyGenerals.length; i++) {
      for (let j = i + 1; j < nearbyGenerals.length; j++) {
        const dR = Math.abs(nearbyGenerals[i][0] - nearbyGenerals[j][0]);
        const dC = Math.abs(nearbyGenerals[i][1] - nearbyGenerals[j][1]);
        if (Math.max(dR, dC) === 1) {
          hasAdjPartner[i] = 1;
          hasAdjPartner[j] = 1;
          if (linkagePairs < 4) {
            linkagePairs += 1;
            if (dR === 0 && dC === 1) linkageBonus += 24;
            else if (dR === 1 && dC === 0) linkageBonus += 20;
            else linkageBonus += 14;
          }
        }
      }
    }
    if (linkageBonus > 0) {
      safety += Math.min(96, linkageBonus) * cohesionBias;
    }

    // P2 #8: Mild penalty for floating defending Gold/Silver (離れ駒) inside own camp
    // with zero friendly defenders and no adjacent Gold/Silver partner
    let floatingDefPen = 0;
    for (let i = 0; i < nearbyGenerals.length && floatingDefPen < 32; i++) {
      const [gr, gc] = nearbyGenerals[i];
      if (hasAdjPartner[i]) continue;
      const gp = board[gr]?.[gc];
      if (!gp || gp.promoted || (gp.type !== 'G' && gp.type !== 'S')) continue;
      const gRelRow = side === 'SENTE' ? gr : 8 - gr;
      if (gRelRow < 6) continue;
      if (countSquareDefenders(board, gr, gc, side) === 0) {
        floatingDefPen += 16;
      }
    }
    if (floatingDefPen > 0) {
      safety -= floatingDefPen;
    }

    // 4b. 底歩（そこふ）: back-rank pawn near King defending an ATTACKED piece or blocking an active vertical slider
    const backRank = side === 'SENTE' ? 8 : 0;
    for (let col = Math.max(0, kc - 3); col <= Math.min(8, kc + 3); col++) {
      const bp = board[backRank][col];
      if (bp && bp.side === side && bp.type === 'P' && !bp.promoted) {
        const frontRow = backRank + forwardDir;
        const frontPiece = board[frontRow]?.[col];
        const defendsAttackedPiece = Boolean(
          frontPiece &&
            frontPiece.side === side &&
            isSquareAttackedBy(board, frontRow, col, opp),
        );
        if (
          defendsAttackedPiece ||
          hasActiveEnemyVerticalSliderToBackRank(board, col, side)
        ) {
          safety += 34 * sokoFuBias;
        }
      }
    }

    // 4b-2. Persistent Castle Integrity & Tucked-Anaguma Stability
    // (Skip home-castle 裸玉/Anaguma penalties once King has entered enemy's 3-rank camp!)
    let structuralGuardSafety = 0;
    const isKingEnteredCamp = relRow <= 2;
    const isSideCastle = relRow >= 6 && (kc <= 2 || kc >= 6);
    const isTuckedCorner =
      !isKingEnteredCamp && isTuckedAnagumaCornerKing(board, side, kingPos);
    let effectiveGuardCount = adjacentGuardCount;
    if (isTuckedCorner) {
      const frontCornerP = board[kr + forwardDir]?.[kc];
      if (frontCornerP && frontCornerP.side === side && frontCornerP.type === 'L') {
        effectiveGuardCount += 1;
      }
      structuralGuardSafety += 48 * Math.max(0.55, oppAttackScale);
    }

    if (oppAttackScale > 0 && !isKingEnteredCamp) {
      if (effectiveGuardCount === 0) {
        structuralGuardSafety -= (isSideCastle ? 170 : 152) * oppAttackScale;
      } else if (effectiveGuardCount === 1) {
        structuralGuardSafety -= 45 * oppAttackScale;
      } else {
        const shellBonus = isSideCastle
          ? effectiveGuardCount >= 3
            ? 80
            : 72
          : 55;
        structuralGuardSafety += shellBonus * oppAttackScale;
      }
    }

    // Anaguma Keystone Guard Bonus (`穴熊の要＝８八／２八／２二／８二の銀・金`)
    let lidRow = -1;
    let lidCol = -1;
    if (side === 'SENTE' && kr === 8 && kc === 0) {
      lidRow = 7;
      lidCol = 1; // ９九玉 -> ８八
    } else if (side === 'SENTE' && kr === 8 && kc === 8) {
      lidRow = 7;
      lidCol = 7; // １九玉 -> ２八
    } else if (side === 'GOTE' && kr === 0 && kc === 8) {
      lidRow = 1;
      lidCol = 7; // １一玉 -> ２二
    } else if (side === 'GOTE' && kr === 0 && kc === 0) {
      lidRow = 1;
      lidCol = 1; // ９一玉 -> ８二
    }
    if (lidRow !== -1) {
      const lidPiece = board[lidRow][lidCol];
      if (
        lidPiece &&
        lidPiece.side === side &&
        (lidPiece.type === 'S' || lidPiece.type === 'G')
      ) {
        structuralGuardSafety += 65 * Math.max(0.5, oppAttackScale);
      }
    }

    // P2 #8: 壁銀 (Wall Silver) penalty when an unpromoted Silver traps ownKing
    // laterally/back-diagonally on the back ranks without a genuine Anaguma/Mino/Funagakoi shell
    const sideDetectedCastle =
      isSelf && selfDetectedCastle !== null
        ? selfDetectedCastle
        : detectCastleFormation(board, side);
    const isTransitionalFunagakoi = (() => {
      if (endgameFactor >= 0.5 || relRow < 7) return false;
      const kFileNorm = side === 'SENTE' ? 9 - kc : kc + 1;
      const kRankNorm = side === 'SENTE' ? kr + 1 : 9 - kr;
      const sqMatches = (f: number, rNorm: number, t: BasePieceType) => {
        const rr = side === 'SENTE' ? rNorm - 1 : 9 - rNorm;
        const cc = side === 'SENTE' ? 9 - f : f - 1;
        const cp = board[rr]?.[cc];
        return Boolean(cp && cp.side === side && cp.type === t && !cp.promoted);
      };
      for (const isLeft of [true, false]) {
        const f7 = isLeft ? 7 : 3;
        const f6 = isLeft ? 6 : 4;
        const kingOnBoat =
          (kFileNorm === f7 && kRankNorm === 8) ||
          (kFileNorm === f6 && (kRankNorm === 8 || kRankNorm === 9));
        if (
          kingOnBoat &&
          (sqMatches(f6, 8, 'S') || sqMatches(f7, 9, 'S')) &&
          (sqMatches(5, 8, 'G') || sqMatches(f6, 9, 'G'))
        ) {
          return true;
        }
      }
      return false;
    })();
    if (
      !isKingEnteredCamp &&
      !isTuckedCorner &&
      relRow >= 7 &&
      sideDetectedCastle?.id !== 'anaguma' &&
      sideDetectedCastle?.id !== 'mino' &&
      sideDetectedCastle?.id !== 'takamino' &&
      sideDetectedCastle?.id !== 'ginkanmuri' &&
      sideDetectedCastle?.id !== 'funagakoi' &&
      !isTransitionalFunagakoi &&
      countKingSafeEscapes(board, side) <= 3
    ) {
      let wallSilverPen = 0;
      const rearRankR = kr - forwardDir;
      for (let dc = -1; dc <= 1; dc += 2) {
        const sc = kc + dc;
        if (!inBounds(kr, sc)) continue;
        const latP = board[kr][sc];
        if (latP && latP.side === side && latP.type === 'S' && !latP.promoted) {
          wallSilverPen += 22;
        }
        if (inBounds(rearRankR, sc)) {
          const rearP = board[rearRankR][sc];
          if (
            rearP &&
            rearP.side === side &&
            rearP.type === 'S' &&
            !rearP.promoted
          ) {
            wallSilverPen += 22;
          }
        }
      }
      if (wallSilverPen > 0) {
        structuralGuardSafety -= Math.min(44, wallSilverPen);
      }
    }

    // Castle Commitment Coherence (pruned when King entered enemy camp or in purified endgame)
    // P2 #9: Do NOT reward advancing １八香 / ９八香 on Mino setups without an Anaguma shell or tactic!
    const isAnagumaTacticSelf =
      isSelf &&
      resolveTargetCastle(engineOpts.style, engineOpts.defenseTactic) ===
        'anaguma';
    const isMinoFamily =
      sideDetectedCastle?.id === 'mino' ||
      sideDetectedCastle?.id === 'takamino' ||
      sideDetectedCastle?.id === 'ginkanmuri';
    const lanceRank = backRank + forwardDir;
    const lanceRank2 = backRank + 2 * forwardDir;
    if (!isKingEnteredCamp && !(isSelf && kcEndgamePurified) && endgameFactor < 0.75) {
      for (let ci = 0; ci < 2; ci++) {
        const lCol = ci === 0 ? 0 : 8;
        const cornerOcc = board[backRank][lCol];
        const cornerFreeOrKing =
          cornerOcc === null ||
          (cornerOcc.side === side && cornerOcc.type === 'K');
        if (!cornerFreeOrKing) continue;

        // Loophole (c) fix: Do NOT clear the -36/-32 corner-lance penalty merely because a stray
        // non-pawn enemy piece sits inside the 3×3 corner box! Require a genuine line/attack threat:
        //  1) An enemy piece directly attacking the back-rank corner `(backRank, lCol)` (excluding
        //     unpromoted pawns, Kings, and unpromoted R/B promotion traps that vacating hands free),
        //  2) An enemy piece actively attacking own King's 8-ring within this corner wing (`fileDist <= 2`), OR
        //  3) A lifted Lance directly blocking an enemy slider ray aimed at own King (`evaluateLineBlockDrop >= 72`).
        let cornerThreatened = false;
        const fileDist = Math.abs(kc - lCol);
        const cornerAtt = findCheckingSquares(board, backRank, lCol, opp);
        for (let ai = 0; ai < cornerAtt.length; ai++) {
          const [ar, ac] = cornerAtt[ai];
          const ap = board[ar]?.[ac];
          if (!ap || ap.side !== opp || ap.type === 'K') continue;
          if (ap.type === 'P' && !ap.promoted) continue;
          // Vacating a corner attacked by an unpromoted enemy R/B gifts free promotion (龍/馬) — never exempt!
          if (!ap.promoted && (ap.type === 'R' || ap.type === 'B')) continue;
          cornerThreatened = true;
          break;
        }
        if (!cornerThreatened && fileDist <= 2) {
          const crMin = Math.max(0, backRank - 2);
          const crMax = Math.min(8, backRank + 2);
          const ccMin = Math.max(0, lCol - 2);
          const ccMax = Math.min(8, lCol + 2);
          for (let rr = crMin; rr <= crMax && !cornerThreatened; rr++) {
            for (let cc = ccMin; cc <= ccMax; cc++) {
              const ep = board[rr][cc];
              if (
                !ep ||
                ep.side !== opp ||
                ep.type === 'K' ||
                (ep.type === 'P' && !ep.promoted)
              ) {
                continue;
              }
              // Require genuine threat to own King's 3×3 shelter (adjacent OR directly attacking King ring)
              if (Math.max(Math.abs(rr - kr), Math.abs(cc - kc)) <= 1) {
                cornerThreatened = true;
                break;
              }
              for (let dr = -1; dr <= 1 && !cornerThreatened; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                  if (dr === 0 && dc === 0) continue;
                  const tr = kr + dr;
                  const tc = kc + dc;
                  if (
                    inBounds(tr, tc) &&
                    isPieceAtSquareAttackingTarget(board, rr, cc, tr, tc)
                  ) {
                    cornerThreatened = true;
                    break;
                  }
                }
              }
            }
          }
        }
        const lp = board[lanceRank][lCol];
        const lp2 = inBounds(lanceRank2, lCol) ? board[lanceRank2][lCol] : null;
        const isLanceAtRank7 = Boolean(
          lp && lp.side === side && lp.type === 'L' && !lp.promoted,
        );
        // Also catch prematurely advanced corner Lances at relRow === 6 (`▲９七香`/`▲１七香`/`△１三香`/`△９三香`)
        const isLanceAtRank6 = Boolean(
          lp2 && lp2.side === side && lp2.type === 'L' && !lp2.promoted,
        );
        if (
          !cornerThreatened &&
          isLanceAtRank7 &&
          evaluateLineBlockDrop(board, lanceRank, lCol, side, kingPos) >= 72
        ) {
          cornerThreatened = true;
        }
        if (cornerThreatened) continue;

        const oppKingForLance = side === 'SENTE' ? goteKing : senteKing;

        if (isLanceAtRank7) {
          if (fileDist <= 2 && relRow >= 7) {
            if (fileDist === 0) {
              structuralGuardSafety += 36;
            } else {
              const adjColL = lCol === 0 ? 1 : 7;
              const hasAnagumaShellL =
                (board[backRank][adjColL]?.side === side &&
                  (board[backRank][adjColL]?.type === 'G' ||
                    board[backRank][adjColL]?.type === 'S')) ||
                (board[lanceRank][adjColL]?.side === side &&
                  (board[lanceRank][adjColL]?.type === 'G' ||
                    board[lanceRank][adjColL]?.type === 'S'));
              if (isAnagumaTacticSelf || (hasAnagumaShellL && !isMinoFamily)) {
                structuralGuardSafety += fileDist === 1 ? 28 : 18;
              }
            }
          } else if (
            fileDist >= 3 &&
            relRow >= 6 &&
            isUnpurposefulCornerOrBlockedLance(
              board,
              lanceRank,
              lCol,
              side,
              kingPos,
              oppKingForLance,
              isAnagumaTacticSelf,
            )
          ) {
            // Penalize opposite-flank raised Lances without genuine Rook-file/tactical/defense purpose
            structuralGuardSafety -= fileDist >= 5 ? 36 : 32;
          }
        } else if (
          isLanceAtRank6 &&
          fileDist >= 3 &&
          relRow >= 6 &&
          hasBlockingOwnPawnAheadOnCol(board, lanceRank2, lCol, side)
        ) {
          structuralGuardSafety -= fileDist >= 5 ? 36 : 32;
        }
      }
    }

    // 4c. 早逃げ・上部脱出（中段玉・入玉志向）: when home zone is swarmed & low on defenders,
    // reward King escaping upward / away from the enemy attack cluster
    const homeRowMin = side === 'SENTE' ? 6 : 0;
    const homeRowMax = side === 'SENTE' ? 8 : 2;
    let homeDefenders = 0;
    let enemyHomeAttackers = 0;
    let enemyClusterR = 0;
    let enemyClusterC = 0;
    for (let rr = homeRowMin; rr <= homeRowMax; rr++) {
      for (let cc = 0; cc < 9; cc++) {
        const hp = board[rr][cc];
        if (!hp) continue;
        if (hp.side === side) {
          if (hp.type === 'G' || hp.type === 'S') homeDefenders += 1;
        } else if (hp.type !== 'P' || hp.promoted) {
          enemyHomeAttackers += 1;
          enemyClusterR += rr;
          enemyClusterC += cc;
        }
      }
    }
    if (enemyHomeAttackers >= 2 && homeDefenders < 2) {
      const avgR = enemyClusterR / enemyHomeAttackers;
      const avgC = enemyClusterC / enemyHomeAttackers;
      const escapeDist = Math.hypot(kr - avgR, kc - avgC);
      safety += escapeDist * 14 * (isSelf ? exposureMult : 1.0) * escapeBias;
      if (relRow <= 6) {
        safety +=
          (7 - relRow) * 26 * (isSelf ? exposureMult : 1.0) * escapeBias;
      }
    }

    // Head/shoulder/flank open gap penalty scaled by opponent's close-range mating hand power
    safety +=
      evaluateKingHeadFlankGaps(board, side, kingPos, oppCloseHandPower) *
      sitScale *
      exposureMult;

    return safety * castleMult * oppHandSafetyScale + structuralGuardSafety;
  };

  const oppSide = oppositeSide(perspective);
  const selfKingPos = perspective === 'SENTE' ? senteKing : goteKing;
  const oppKingPos = oppSide === 'SENTE' ? senteKing : goteKing;
  const selfOppHandPower =
    perspective === 'SENTE' ? senteOppHandPower : goteOppHandPower;
  const oppOppHandPower =
    oppSide === 'SENTE' ? senteOppHandPower : goteOppHandPower;
  const selfOppAttackScale =
    perspective === 'SENTE' ? senteOppAttackScale : goteOppAttackScale;
  const oppOppAttackScale =
    oppSide === 'SENTE' ? senteOppAttackScale : goteOppAttackScale;

  if (
    difficulty !== 'beginner' ||
    engineOpts.style === 'defense_focus' ||
    engineOpts.defenseTactic !== 'auto' ||
    engineOpts.tacticalBias === 'castle_first' ||
    engineOpts.tacticalBias === 'tenacious_defense'
  ) {
    const selfSafe = evalCastleSafety(
      selfKingPos,
      perspective,
      selfOppHandPower,
      selfOppAttackScale,
    );
    const oppSafe = evalCastleSafety(
      oppKingPos,
      oppSide,
      oppOppHandPower,
      oppOppAttackScale,
    );
    kingEndgameScore += clampNumber(selfSafe - oppSafe, -420, 420);

    // Selectable Castle Formation Guidance (美濃 / 矢倉 / 穴熊 / 雁木) — personality tier
    // Pruning ②: In `king_commander`, fixed castle-target-square bonuses apply ONLY in `'fortify'`
    // (`1.0x`), decay sharply in `'breakthrough'` (`0.22x`), and are strictly `0` in `'all_out'`/`'defend'`!
    if (kcCastleStyleScale > 0) {
      const targetCastle = resolveTargetCastle(
        engineOpts.style,
        engineOpts.defenseTactic,
      );
      if (targetCastle !== 'auto') {
        const preferLeftMino =
          targetCastle === 'mino' && engineOpts.style === 'ibisha_attack';
        const rawGuidance =
          evalTargetCastleGuidance(
            board,
            perspective,
            targetCastle,
            endgameFactor,
            engineOpts.defenseTactic !== 'auto',
            preferLeftMino,
          ) *
          dynDefMul *
          biasW.castleTemplateMul *
          kcCastleStyleScale;
        positionalDelta += clampNumber(rawGuidance, -180, 220);
      } else if (
        engineOpts.tacticalBias === 'castle_first' &&
        selfDetectedCastle
      ) {
        // P1 #4: Smooth linear taper cleanly to 0 in endgame under `holistic` too
        const castlePhaseScale = clampNumber(1.0 - endgameFactor / 0.85, 0, 1);
        if (castlePhaseScale > 0) {
          const completedBonus =
            selfDetectedCastle.id === 'anaguma' ||
            selfDetectedCastle.id === 'ginkanmuri' ||
            selfDetectedCastle.id === 'takamino' ||
            selfDetectedCastle.id === 'yagura'
              ? 74
              : selfDetectedCastle.id === 'mino'
                ? selfDetectedCastle.variant === 'katamino'
                  ? 38
                  : 58
                : selfDetectedCastle.id === 'gangi'
                  ? 58
                  : 32;
          positionalDelta += clampNumber(
            completedBonus * castlePhaseScale * dynDefMul * kcCastleStyleScale,
            0,
            140,
          );
        }
      }
    }
  }

  // 4c-2. Symmetric Opponent-Hand Major Drop-Hole & Camp Plugging Awareness (飛・角打ち込み隙警戒)
  const selfCampVuln =
    evaluateCampDropVulnerability(
      board,
      perspective,
      selfKingPos,
      hands[oppSide],
    ) *
    sitScale *
    dynDefMul *
    biasW.campDropHoleMul;
  const oppCampVuln =
    evaluateCampDropVulnerability(
      board,
      oppSide,
      oppKingPos,
      hands[perspective],
    ) *
    sitScale *
    dynAtkMul;
  kingEndgameScore += clampNumber(selfCampVuln - oppCampVuln, -200, 200);

  // 4d. Symmetric King-Ring Net Pressure & Escape-Square Shrinkage (玉包囲網・退路封鎖)
  // Evaluated unconditionally for BOTH sides across ALL difficulties so both Sente & Gote
  // actively surround the enemy King and pursue checkmate!
  const netDiffScale = difficulty === 'beginner' ? 0.72 : 1.0;
  const selfUrgency = perspective === 'SENTE' ? senteUrgency : goteUrgency;
  const oppUrgency = perspective === 'SENTE' ? goteUrgency : senteUrgency;
  const selfKingNet = evaluateKingRingPressure(
    board,
    oppKingPos,
    perspective,
    hands[perspective],
    endgameFactor,
    selfAttackWeight * netDiffScale,
    biasW.escapeRestrictMul,
    selfUrgency,
  );
  const oppKingNet = evaluateKingRingPressure(
    board,
    selfKingPos,
    oppSide,
    hands[oppSide],
    endgameFactor,
    selfExposureWeight * netDiffScale,
    1.0,
    oppUrgency,
  );
  const maxUrgency = Math.max(selfUrgency, oppUrgency);
  const kingNetCap = maxUrgency > 1.0 ? 500 : 420;
  kingEndgameScore += clampNumber(
    selfKingNet.netBonus - oppKingNet.netBonus,
    -kingNetCap,
    kingNetCap,
  );

  // `tenacious_defense` (`粘り受け`): explicit King escape-square (`早逃げ` mobility) bonus
  // when enemy pieces actively threaten our King zone.
  // Fix 1: Do NOT penalize a snugly tucked corner Anaguma's reduced corner square count!
  if (
    biasW.kingEscapeMobilityMul > 1.0 &&
    selfKingPos &&
    (oppKingNet.attackedRingSquares >= 1 ||
      (perspective === 'SENTE' ? goteNearSenteKing : senteNearGoteKing) >= 2)
  ) {
    const escapeMobBoost = biasW.kingEscapeMobilityMul - 1.0;
    const effEscapes = isTuckedAnagumaCornerKing(board, perspective, selfKingPos)
      ? Math.max(4, oppKingNet.safeEscapeSquares)
      : oppKingNet.safeEscapeSquares;
    kingEndgameScore += clampNumber(
      Math.min(5, effEscapes) *
        34 *
        escapeMobBoost *
        (0.55 + 0.65 * endgameFactor),
      0,
      120,
    );
  }

  // Principle 1 — Strict Value Hierarchy Clamping:
  // Tier 4: King safety & endgame attack/escape-squeeze phase-scaled cleanly up to ±600
  const kingEndgameCap = Math.min(
    KING_ENDGAME_MAX_CLAMP,
    Math.round(240 + 360 * endgameFactor),
  );
  const clampedKingEndgame = clampNumber(
    kingEndgameScore,
    -kingEndgameCap,
    kingEndgameCap,
  );

  // Optional King-Commander × Autonomous Piece-Role Coordination & Concentrated Firepower (`玉司令・駒連携`)
  // Capability Map (THINKING_MODE_PROFILE) でクラシック版 `king_commander` のみ適用。
  // `piece_autonomy` では格言辞書34項目・囲い許容幅・互角帯40cp選択と ±95 枠を奪い合うため除外し、
  // `'holistic'` も 100% 無変更の基準点として維持する。
  if (
    kcDirective !== null &&
    THINKING_MODE_PROFILE[engineOpts.thinkingMode].useClassicSynergy
  ) {
    const selfSafetyForCmd =
      perspective === 'SENTE' ? senteSafety : goteSafety;
    const oppSafetyForCmd =
      perspective === 'SENTE' ? goteSafety : senteSafety;
    positionalDelta += evaluateKingCommanderSynergy(
      board,
      hands,
      perspective,
      kcDirective,
      endgameFactor,
      selfSafetyForCmd,
      oppSafetyForCmd,
      selfKingPos,
      oppKingPos,
    );
  }

  // Symmetric camp-corner Horse/Dragon promotion threat penalty (outside [-380, +380] clamp)
  // so vacating a corner against an enemy Bishop/Rook diagonal (e.g. `47. ▲１八香`) is always felt.
  const selfCornerThreat = evaluateEnemyMajorCornerPromoThreat(
    board,
    perspective,
  );
  const oppCornerThreat = evaluateEnemyMajorCornerPromoThreat(board, oppSide);
  severeIsolatedDelta += selfCornerThreat - oppCornerThreat;

  // Tier 5: Combined positional/personality bonuses (囲い + 棋風 + 思考傾向 + 玉司令連携 + 遊び駒 + 動的攻守)
  // strictly clamped within [-380, +380] (< 1 Gold/Silver) so they NEVER justify hanging a piece!
  // Severe isolated/stranded-piece & camp-corner-promotion penalties sit in their own wider
  // bounded bucket (`[-SEVERE_ISOLATED_CLAMP, +SEVERE_ISOLATED_CLAMP]`) so saturation never hides them.
  const clampedPositional = clampNumber(
    positionalDelta,
    -POSITIONAL_PERSONALITY_CLAMP,
    POSITIONAL_PERSONALITY_CLAMP,
  );
  const clampedSevereIsolated = clampNumber(
    severeIsolatedDelta,
    -SEVERE_ISOLATED_CLAMP,
    SEVERE_ISOLATED_CLAMP,
  );

  return Math.round(
    materialScore +
      clampedKingEndgame +
      clampedPositional +
      clampedSevereIsolated,
  );
}


// ============================================================================
// MOVE ORDERING, KILLER/HISTORY HEURISTICS, LMR & ENHANCED ALPHA-BETA WITH TT
// ============================================================================

const MAX_HISTORY_SCORE = 16384;

const HISTORY_TABLE_SIZE = 2 * 16 * 81;
 // [side: 2][isDrop: 2 * pieceType: 8][toSq: 81]

export function createHistoryTable(): Int32Array {
  return new Int32Array(HISTORY_TABLE_SIZE);
}


function getHistoryIndex(side: Side, move: ShogiMove): number {
  const sideOffset = side === 'SENTE' ? 0 : 16 * 81;
  const pieceSlot = (move.isDrop ? 8 : 0) + PIECE_INDEX[move.pieceType];
  return sideOffset + pieceSlot * 81 + (move.toRow * 9 + move.toCol);
}


export function recordHistory(
  ctx: SearchContext,
  side: Side,
  move: ShogiMove,
  depth: number,
): void {
  const idx = getHistoryIndex(side, move);
  const bonus = Math.max(1, depth * depth);
  const nextVal = ctx.history[idx] + bonus;
  if (nextVal >= MAX_HISTORY_SCORE) {
    // Smoothly age this side's history table so scores remain bounded and recent cutoffs stay sharp
    const sideStart = side === 'SENTE' ? 0 : 16 * 81;
    const sideEnd = sideStart + 16 * 81;
    for (let i = sideStart; i < sideEnd; i++) {
      ctx.history[i] >>= 1;
    }
    ctx.history[idx] = Math.min(MAX_HISTORY_SCORE, ctx.history[idx] + bonus);
  } else {
    ctx.history[idx] = nextVal;
  }
}


export function ageHistory(ctx: SearchContext): void {
  for (let i = 0; i < ctx.history.length; i++) {
    ctx.history[i] >>= 1;
  }
}


/**
 * P2 #7: Gates `rootCheckBonus` (and master check tie-break) so pointless tempo-losing checks
 * that merely chase the enemy King to safety receive NO bonus.
 * Returns true ONLY if the check achieves concrete value:
 *  - immediate checkmate,
 *  - meaningful capture with positive SEE,
 *  - clean promotion (`SEE >= 0`),
 *  - genuinely reduces `oppKing`'s safe escape squares, OR
 *  - tightens ring control around `oppKing` (`afterRing > beforeRing` with `SEE >= 0`).
 */
export function checkAchievesConcreteValue(
  boardBefore: Board,
  boardAfter: Board,
  handsAfter: Hands,
  move: ShogiMove,
  side: Side,
  opp: Side,
  checkSee: number,
): boolean {
  if (!hasAnyLegalMove(boardAfter, handsAfter, opp, true)) {
    return true;
  }
  if (move.captured !== null && checkSee > 0) {
    return true;
  }
  if (move.promote && checkSee >= 0) {
    return true;
  }
  if (countKingSafeEscapes(boardAfter, opp) < countKingSafeEscapes(boardBefore, opp)) {
    return true;
  }
  if (checkSee >= 0) {
    const oppKingAfter = findKing(boardAfter, opp);
    if (oppKingAfter) {
      let beforeRing = 0;
      let afterRing = 0;
      const [kr, kc] = oppKingAfter;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const rr = kr + dr;
          const cc = kc + dc;
          if (!inBounds(rr, cc)) continue;
          if (isSquareAttackedBy(boardBefore, rr, cc, side)) beforeRing += 1;
          if (isSquareAttackedBy(boardAfter, rr, cc, side)) afterRing += 1;
        }
      }
      if (afterRing > beforeRing) return true;
    }
  }
  return false;
}


/**
 * Fast zero-allocation direct-check detector for move ordering:
 * tests whether the piece placed on `(move.toRow, move.toCol)` directly attacks `oppKing`.
 */
export function moveGivesDirectCheck(
  board: Board,
  move: ShogiMove,
  side: Side,
  oppKing: [number, number] | null,
): boolean {
  if (!oppKing) return false;
  const [kr, kc] = oppKing;
  const dr = kr - move.toRow;
  const dc = kc - move.toCol;
  if (dr === 0 && dc === 0) return false;

  const forwardDir = side === 'SENTE' ? -1 : 1;
  const fdr = dr * forwardDir; // +1 means king is 1 rank in front of the piece
  const absR = Math.abs(dr);
  const absC = Math.abs(dc);

  const fromPiece =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? board[move.fromRow]?.[move.fromCol]
      : null;
  const promotedAfter = Boolean(fromPiece?.promoted || move.promote);
  const type = move.pieceType;

  if (type === 'K') return false;

  if (!promotedAfter) {
    if (type === 'P') return fdr === 1 && dc === 0;
    if (type === 'N') return fdr === 2 && absC === 1;
    if (type === 'G') {
      return absR <= 1 && absC <= 1 && !(fdr === -1 && absC === 1);
    }
    if (type === 'S') {
      return (
        absR <= 1 &&
        absC <= 1 &&
        (fdr === 1 || (fdr === -1 && absC === 1))
      );
    }
    if (type === 'L') {
      if (dc !== 0 || fdr <= 0) return false;
      let rr = move.toRow + forwardDir;
      while (rr !== kr) {
        if (
          board[rr][move.toCol] !== null &&
          !(rr === move.fromRow && move.toCol === move.fromCol)
        ) {
          return false;
        }
        rr += forwardDir;
      }
      return true;
    }
  } else if (type !== 'R' && type !== 'B') {
    // Promoted minor pieces (と・成銀・成桂・成香) move like Gold
    return absR <= 1 && absC <= 1 && !(fdr === -1 && absC === 1);
  }

  // Rook / Dragon
  if (type === 'R') {
    if (promotedAfter && absR === 1 && absC === 1) return true;
    if (dr !== 0 && dc !== 0) return false;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let rr = move.toRow + sr;
    let cc = move.toCol + sc;
    while (rr !== kr || cc !== kc) {
      if (
        board[rr][cc] !== null &&
        !(rr === move.fromRow && cc === move.fromCol)
      ) {
        return false;
      }
      rr += sr;
      cc += sc;
    }
    return true;
  }

  // Bishop / Horse
  if (type === 'B') {
    if (promotedAfter && absR + absC === 1) return true;
    if (absR !== absC) return false;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let rr = move.toRow + sr;
    let cc = move.toCol + sc;
    while (rr !== kr || cc !== kc) {
      if (
        board[rr][cc] !== null &&
        !(rr === move.fromRow && cc === move.fromCol)
      ) {
        return false;
      }
      rr += sr;
      cc += sc;
    }
    return true;
  }

  return false;
}


/**
 * フェーズ3 (R3-1): piece_autonomy 用の「読む前の探索優先対象（最大 maxCount 手）」を抽出する。
 * TT の独立性を壊さず、軽い捨て駒（mild_sac）・建設的ブロック・両取り・格言一致手を
 * ルート探索のフルウィンドウでしっかり読み切る。
 */
export function collectPieceAutonomyLmrExemptKeys(
  plan: PieceProposalPlan | null | undefined,
  maxCount = 6,
): Set<string> | undefined {
  if (!plan || plan.byMoveKey.size === 0) return undefined;
  const ranked: Array<{key: string; priority: number}> = [];
  for (const [mKey, prop] of plan.byMoveKey.entries()) {
    if (prop.allMatchedMaximsDisabled) continue;
    const rs = prop.riskSignals;
    if (rs?.seeRisk === 'heavy_loss') continue;
    const isMildSac = rs?.seeRisk === 'mild_sac';
    const isConstructiveBlock = Boolean(rs?.selfBlockConstructive);
    const isForkMaxim = Boolean(
      prop.matchedMaximIds?.some(
        (id) =>
          id === 'silver_wariuchi_fork' ||
          id === 'knight_fork_fundoshi' ||
          id === 'drop_fork_tesuji',
      ),
    );
    const hasMaxim = Boolean(prop.matchedMaximIds && prop.matchedMaximIds.length > 0);
    if (!isMildSac && !isConstructiveBlock && !isForkMaxim && !hasMaxim) continue;
    let priority = prop.score;
    if (isMildSac) priority += 200;
    if (isForkMaxim) priority += 180;
    if (isConstructiveBlock) priority += 120;
    if (hasMaxim) priority += 40;
    ranked.push({key: mKey, priority});
  }
  if (ranked.length === 0) return undefined;
  ranked.sort((a, b) => b.priority - a.priority);
  const result = new Set<string>();
  const limit = Math.min(maxCount, ranked.length);
  for (let i = 0; i < limit; i++) {
    result.add(ranked[i].key);
  }
  return result;
}


/**
 * 6-Tier Move Ordering for maximum alpha-beta cutoff efficiency:
 *  1. TT / Hash Best Move (`200000`)
 *  2. Winning / Equal Captures (`SEE >= 0`), sorted by `MVV-LVA + SEE` (`100000..175000`)
 *  3. Killer Moves & Counter-Move Heuristic (Killer 0: `85000`, Counter-Move: `82500`, Killer 1: `80000`)
 *  4. Checks & Promotions (`65000..78000`)
 *  5. Quiet Moves / Safe Drops, sorted by History Heuristic + tactical drop/convergence (`10000..45000`)
 *  6. Losing Captures (`SEE < 0`) & negative-SEE blunders LAST (`< 0`)
 */
export function scoreMoveForOrdering(
  move: ShogiMove,
  board: Board,
  oppKing: [number, number] | null,
  ttBestKey: string | null = null,
  plyKillers?: [string | null, string | null],
  ownKing: [number, number] | null = null,
  side?: Side,
  history?: Int32Array,
  precomputedMoveKey?: string,
  situational?: SituationalContext,
  isPerspectiveSide = false,
  tacticalBias: AITacticalFocus = 'balanced',
  moveCount = 40,
  counterMoveKey: string | null = null,
  commanderDirective: KingCommanderDirective | null = null,
  hands?: Hands,
  fastInterior = false,
  rootProposals?: Map<string, AdoptedProposalInfo> | null,
): number {
  const biasW = isPerspectiveSide
    ? TACTICAL_BIAS_WEIGHTS[tacticalBias]
    : TACTICAL_BIAS_WEIGHTS.balanced;
  const mKey =
    precomputedMoveKey ??
    (ttBestKey || plyKillers || counterMoveKey ? getDefenseMoveKey(move) : null);

  // Tier 1: TT / Hash Best Move
  if (ttBestKey && mKey === ttBestKey) {
    return 200000;
  }

  // Fast O(1) drop-SEE shortcut: an empty drop cannot unmask an origin attacker,
  // so if zero enemy pieces attack (toRow, toCol), SEE is guaranteed 0!
  const see = side
    ? move.isDrop &&
      !isSquareAttackedBy(board, move.toRow, move.toCol, oppositeSide(side))
      ? 0
      : evaluateMoveSEE(board, move, side)
    : 0;
  const isNegativeSeeBlunder =
    side !== undefined && see < -FREE_PAWN_SEE_THRESHOLD;

  // Tier 2 & Tier 6 (Captures): Winning/Equal Captures (`SEE >= 0`) vs Losing Captures (`SEE < 0`)
  if (move.captured) {
    const victimVal = getBoardValue(move.captured.type, move.captured.promoted);
    const attackerVal = getBoardValue(move.pieceType, false);
    const mvvLva = victimVal * 4 - attackerVal * 0.25;
    let ownDist = 9;
    if (ownKing) {
      ownDist = Math.max(
        Math.abs(move.toRow - ownKing[0]),
        Math.abs(move.toCol - ownKing[1]),
      );
    }
    // Group ③.1a: Never banish recapturing an invading enemy promoted piece next to ownKing
    // (`金×成銀` / `金×と金` / `銀×成桂`, Chebyshev <= 2) to Tier 6 pruned trash!
    const isAdjacentPromotedCapNearOwnKing = Boolean(
      move.captured.promoted && ownDist <= 2,
    );

    if (see >= 0 || isAdjacentPromotedCapNearOwnKing) {
      let capScore =
        (see > 0
          ? 120000 + see * 4
          : see === 0
            ? 100000
            : 96000 + see * 4) +
        mvvLva +
        (move.promote ? 1800 : 0);
      // 攻め駒の清算: extra priority for capturing enemy invading pieces near own King (dist <= 3)
      if (ownKing) {
        const isEntrenchedCampPawnCap = Boolean(
          side &&
            move.captured.type === 'P' &&
            !move.captured.promoted &&
            ownDist <= 2 &&
            (side === 'SENTE'
              ? move.toRow === 6 || move.toRow === 7
              : move.toRow === 2 || move.toRow === 1),
        );
        if (
          (ownDist <= 3 &&
            (move.captured.promoted ||
              move.captured.type === 'R' ||
              move.captured.type === 'B' ||
              move.captured.type === 'G' ||
              move.captured.type === 'S')) ||
          isEntrenchedCampPawnCap
        ) {
          capScore += ownDist <= 2 ? 2200 : 1000;
          if (isPerspectiveSide && situational?.gear === 'consolidate') {
            capScore += Math.round(900 * situational.difficultyScale);
          }
        }
      }
      // Relative King-safety trade ordering modulation on equal-SEE major/general trades
      if (
        isPerspectiveSide &&
        situational &&
        see <= SMALL_SEE_TOLERANCE &&
        see >= 0 &&
        (move.captured.type === 'R' ||
          move.captured.type === 'B' ||
          move.captured.type === 'G' ||
          move.captured.type === 'S')
      ) {
        if (
          situational.mySafety < 45 &&
          situational.safetyDiff < -15 &&
          ownDist > 3
        ) {
          capScore -= Math.round(700 * situational.difficultyScale);
        } else if (
          situational.mySafety >= 55 &&
          situational.safetyDiff >= 25
        ) {
          capScore += Math.round(550 * situational.difficultyScale);
        }
      }
      // Engine 1 (`king_commander`): prioritize textbook Rook-head pawn capture (`▲同歩` vs `△８六歩`/`△８七歩`/`△２六歩`) on ANY file
      if (
        isPerspectiveSide &&
        commanderDirective &&
        side &&
        !move.captured.promoted &&
        move.captured.type === 'P'
      ) {
        const fourthRankCap = side === 'SENTE' ? 5 : 3;
        const campFrontCap = side === 'SENTE' ? 6 : 2;
        if (move.toRow === fourthRankCap || move.toRow === campFrontCap) {
          const defRowCap = move.toRow + (side === 'SENTE' ? 1 : -1);
          if (
            findBackingEnemyRookRow(
              board,
              move.toRow,
              move.toCol,
              oppositeSide(side),
            ) !== -1 &&
            countSquareDefenders(board, defRowCap, move.toCol, side) >= 1
          ) {
            capScore += move.pieceType === 'P' ? 2400 : 1200;
          }
        }
      }
      return capScore;
    }

    // Tier 6: Losing Captures (`SEE < 0`) strictly ordered LAST (below quiet moves)
    return -12000 + see * 3 + victimVal;
  }

  // Tier 6 (Non-capturing severe negative-SEE blunder moves/drops)
  if (isNegativeSeeBlunder) {
    return -28000 + see * 3 - (move.isDrop ? 6000 : 0);
  }

  // Tier 3: Killer Moves & Counter-Move Heuristic (quiet moves refuting previous opponent move)
  if (mKey && !move.promote) {
    if (plyKillers && mKey === plyKillers[0]) return 85000 + see;
    if (counterMoveKey && mKey === counterMoveKey) return 82500 + see;
    if (plyKillers && mKey === plyKillers[1]) return 80000 + see;
  }

  // Tier 4: Direct Checks & Safe Promotions
  const givesDirectCheck =
    side !== undefined &&
    oppKing !== null &&
    moveGivesDirectCheck(board, move, side, oppKing);
  if (givesDirectCheck || move.promote) {
    let tacticalScore = givesDirectCheck ? 70000 : 65000;
    if (givesDirectCheck && move.promote) tacticalScore += 4500;
    if (
      givesDirectCheck &&
      isPerspectiveSide &&
      situational &&
      (situational.gear === 'counter_attack' ||
        situational.gear === 'castle_press')
    ) {
      tacticalScore += Math.round(1400 * situational.difficultyScale);
    }
    if (
      givesDirectCheck &&
      biasW.checkOrderBonus > 0 &&
      see >= -SMALL_SEE_TOLERANCE
    ) {
      tacticalScore += biasW.checkOrderBonus;
    }
    tacticalScore += see;
    if (move.isDrop && side) {
      tacticalScore +=
        evaluateDropTesuji(
          board,
          move,
          side,
          ownKing,
          oppKing,
          see,
          isPerspectiveSide ? commanderDirective : null,
        ) *
        4 *
        biasW.dropNearKingMul;
    }
    return tacticalScore;
  }

  // Tier 5: Quiet Moves / Safe Drops — sorted by History Heuristic + Drop Tesuji + King Convergence
  let s = 10000 + see;

  if (history && side) {
    s += history[getHistoryIndex(side, move)];
  }

  // Stage 2: Autonomous Per-Piece Proposal Ordering Boost (strictly inside Tier 5 quiet moves —
  // well below TT/captures/killer/counter/checks/promotions so tactical ordering stays optimal!)
  // Strictly scoped to explicit root-level `rootProposals` ONLY (never leaks via module global into child/internal nodes!).
  const propLookup = isPerspectiveSide ? (rootProposals ?? null) : null;
  if (propLookup && mKey) {
    const prop = propLookup.get(mKey);
    if (
      prop &&
      !prop.allMatchedMaximsDisabled &&
      prop.riskSignals?.seeRisk !== 'heavy_loss'
    ) {
      const isMildSac = prop.riskSignals?.seeRisk === 'mild_sac';
      const maximOrderMul = clampNumber(
        prop.maximWeightMultiplier ?? 1.0,
        0.5,
        1.45,
      );
      const maxBoost = isMildSac ? 260 : 560;
      s += clampNumber(
        Math.round(prop.score * (isMildSac ? 3 : 6) * maximOrderMul),
        0,
        maxBoost,
      );
      if (!isMildSac && prop.multiCount >= 2 && prop.partnerLabels.length >= 1) {
        s += Math.round(140 * maximOrderMul);
      }
    }
  }

  // Fast interior-leaf ordering skips heavy drop/support scans at shallow depth-1 nodes
  // (TT, Killer, Counter-Move, History, Check/Promo, SEE, and King distance still apply!)
  if (fastInterior) {
    if (oppKing) {
      const dist = Math.max(
        Math.abs(move.toRow - oppKing[0]),
        Math.abs(move.toCol - oppKing[1]),
      );
      if (dist <= 1) s += move.isDrop ? 500 : 680;
      else if (dist === 2) s += move.isDrop ? 220 : 300;
    }
    if (move.isDrop && oppKing) {
      const dOpp = Math.max(
        Math.abs(move.toRow - oppKing[0]),
        Math.abs(move.toCol - oppKing[1]),
      );
      const dOwn = ownKing
        ? Math.max(
            Math.abs(move.toRow - ownKing[0]),
            Math.abs(move.toCol - ownKing[1]),
          )
        : 9;
      if (dOpp > 3 && dOwn > 3) s -= 420;
    }
    if (
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined
    ) {
      const p = board[move.fromRow][move.fromCol];
      if (p?.type === 'R' || p?.type === 'B') s += 90;
    }
    return s;
  }

  // Reward authentic Shogi drop tesuji (垂れ歩・両取り・紐付き・遠見の角・ライン止め・底歩・叩きの歩)
  // and suppress aimless opposite-side drops (MINUS 2) & unprovoked bottom-rank pawn drops (Fix 3B)
  if (move.isDrop && side) {
    // Group ①.5: Demote trapped corner Bishop drops (`▲１九角打`) in ordering
    if (isTrappedCornerBishopDrop(board, move, side, ownKing, oppKing)) {
      s -= 1100;
    } else if (
      isDeadLanceDropBehindFriendlyLance(board, move, side, ownKing, oppKing)
    ) {
      // Fix 3: Demote dead Lance drops placed directly behind a friendly Lance (`▲９九香打`)
      s -= 1400;
    } else {
      const bottomPawnRestraint = evaluateUnprovokedBottomPawnDropRestraint(
        board,
        null,
        move,
        side,
        ownKing,
        false,
        false,
      );
      if (bottomPawnRestraint < 0) {
        s += bottomPawnRestraint * 12;
      } else {
        // Integrated for BOTH `holistic` and `king_commander` so pointless distant drops
        // far from both Kings (e.g. `125. ▲８一金打` & `155. ▲１一飛打`) are demoted consistently.
        const orderPhase = commanderDirective
          ? commanderDirective.mode === 'all_out'
            ? 0.85
            : commanderDirective.mode === 'breakthrough'
              ? 0.48
              : commanderDirective.mode === 'defend'
                ? 0.52
                : 0.2
          : clampNumber((moveCount - 12) / 68, 0, 1);
        const orderHasCrisis =
          commanderDirective?.mode === 'defend' ||
          hasEnemyThreatNearOwnKing(board, side, ownKing, 3);
        const dropRestraint = evaluateOppositeSideDropRestraint(
          board,
          move,
          side,
          ownKing,
          oppKing,
          orderPhase,
          false,
          orderHasCrisis,
        );
        if (dropRestraint < 0) {
          s += dropRestraint * 14;
        }
      }

      const tesuji = evaluateDropTesuji(
        board,
        move,
        side,
        ownKing,
        oppKing,
        see,
        isPerspectiveSide ? commanderDirective : null,
      );
      if (tesuji > 0 && bottomPawnRestraint === 0) {
        const dropBoost =
          oppKing &&
          Math.max(
            Math.abs(move.toRow - oppKing[0]),
            Math.abs(move.toCol - oppKing[1]),
          ) <= 2
            ? biasW.dropNearKingMul
            : 1.0;
        s += Math.round(tesuji * 10 * dropBoost);
      } else {
        // Aimless drop ordered slightly behind solid board development
        s -= 320;
      }
    }
  }

  // Reward King convergence & PLUS coordinated attack on supported squares near enemy King,
  // and demote non-capturing back-rank dead-end moves far from enemyKing
  if (oppKing) {
    const dist = Math.max(
      Math.abs(move.toRow - oppKing[0]),
      Math.abs(move.toCol - oppKing[1]),
    );
    const fromR = move.isDrop ? -1 : (move.fromRow ?? -1);
    const fromC = move.isDrop ? -1 : (move.fromCol ?? -1);
    const fromPForOrder =
      !move.isDrop && fromR >= 0 && fromC >= 0 ? board[fromR]?.[fromC] : null;
    const promotedAfterOrder = Boolean(fromPForOrder?.promoted || move.promote);

    if (
      side &&
      see >= 0 &&
      dist >= 1 &&
      dist <= 3 &&
      isCoordinatedAttackPiece(move.pieceType, promotedAfterOrder)
    ) {
      if (countSquareDefenders(board, move.toRow, move.toCol, side, fromR, fromC) >= 1) {
        const suppOrder = dist === 1 ? 640 : dist === 2 ? 420 : 240;
        s += Math.round(suppOrder * biasW.attackMul);
        if (hasFriendlyMajorSupport(board, move.toRow, move.toCol, side, fromR, fromC)) {
          s += 220;
        }
        if (
          countPieceKingRingAttacks(
            board,
            move.toRow,
            move.toCol,
            move.pieceType,
            promotedAfterOrder,
            side,
            oppKing,
            fromR,
            fromC,
          ) > 0
        ) {
          s += 240;
        }
      }
    }

    if (dist <= 1) {
      s += Math.round(
        (move.isDrop ? 520 * biasW.dropNearKingMul : 720) * biasW.attackMul,
      );
      if (
        isPerspectiveSide &&
        situational &&
        (situational.gear === 'counter_attack' ||
          situational.gear === 'castle_press') &&
        see >= -TINY_SEE_TOLERANCE
      ) {
        s += Math.round(620 * situational.difficultyScale);
      }
    } else if (dist === 2) {
      s += Math.round(
        (move.isDrop ? 240 * biasW.dropNearKingMul : 320) * biasW.attackMul,
      );
      if (
        isPerspectiveSide &&
        situational &&
        (situational.gear === 'counter_attack' ||
          situational.gear === 'castle_press') &&
        see >= -TINY_SEE_TOLERANCE
      ) {
        s += Math.round(300 * situational.difficultyScale);
      }
    }

    if (
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined
    ) {
      const fromP = board[move.fromRow]?.[move.fromCol];
      if (fromP?.promoted) {
        const fromManh =
          Math.abs(move.fromRow - oppKing[0]) +
          Math.abs(move.fromCol - oppKing[1]);
        const toManh =
          Math.abs(move.toRow - oppKing[0]) +
          Math.abs(move.toCol - oppKing[1]);
        if (toManh < fromManh) {
          s += Math.round((fromManh - toManh) * 200 * biasW.promotedConvMul);
        }
        if (side) {
          const toRelRow = side === 'SENTE' ? move.toRow : 8 - move.toRow;
          if (
            fromP.type !== 'R' &&
            fromP.type !== 'B' &&
            toRelRow === 0 &&
            dist > 2
          ) {
            s -= 950;
          }
        }
      }
    }
  }

  if (isPerspectiveSide && ownKing && see >= 0) {
    const ownDist = Math.max(
      Math.abs(move.toRow - ownKing[0]),
      Math.abs(move.toCol - ownKing[1]),
    );
    if (
      situational &&
      (situational.gear === 'consolidate' ||
        situational.oppCloseHandPower >= 3.2) &&
      ownDist <= 2
    ) {
      s += Math.round(
        (situational.gear === 'consolidate' ? 420 : 220) *
          situational.difficultyScale,
      );
    }
    if (tacticalBias === 'tenacious_defense') {
      if (ownDist <= 2) s += 340;
      if (move.pieceType === 'K') s += 240;
    } else if (tacticalBias === 'castle_first' && moveCount < 40) {
      if (
        move.pieceType === 'K' ||
        ((move.pieceType === 'G' || move.pieceType === 'S') && ownDist <= 2)
      ) {
        s += 320;
      }
    }
  }

  // King-Commander move-ordering boost (active ONLY for `king_commander` on non-blunder moves)
  if (
    isPerspectiveSide &&
    commanderDirective &&
    see >= -TINY_SEE_TOLERANCE &&
    side
  ) {
    const tc0 = commanderDirective.targetCols[0] ?? 4;
    const tc1 = commanderDirective.targetCols[1] ?? tc0;
    const onTargetCol = move.toCol === tc0 || move.toCol === tc1;
    const distFocus = Math.max(
      Math.abs(move.toRow - commanderDirective.focusSquare.row),
      Math.abs(move.toCol - commanderDirective.focusSquare.col),
    );
    if (
      commanderDirective.mode === 'defend' ||
      commanderDirective.mode === 'fortify'
    ) {
      if (ownKing) {
        const dOwn = Math.max(
          Math.abs(move.toRow - ownKing[0]),
          Math.abs(move.toCol - ownKing[1]),
        );
        if (move.pieceType === 'K') {
          const toRelK = side === 'SENTE' ? move.toRow : 8 - move.toRow;
          if (toRelK >= 7) {
            s += 340;
          } else if (commanderDirective.mode === 'defend') {
            s += 220; // Allow genuine `早逃げ` ordering when `defend` crisis is active
          }
        } else if (
          dOwn <= 2 &&
          (move.pieceType === 'G' || move.pieceType === 'S')
        ) {
          s += dOwn <= 1 ? 420 : 240;
        } else if (
          commanderDirective.mode === 'defend' &&
          (move.pieceType === 'R' || move.pieceType === 'B')
        ) {
          const toRelM = side === 'SENTE' ? move.toRow : 8 - move.toRow;
          const dirsM = move.pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
          if (
            toRelM >= 4 &&
            (dOwn <= 2 ||
              majorGuardsKingVicinity(board, move.toRow, move.toCol, ownKing, dirsM))
          ) {
            s += 360; // Boost pulling 馬・龍・飛・角 back into defensive anchor
          }
        }

        // Fix 2 & Fix 3 Ordering in `defend` mode:
        // Demote Defender Desertion (`72S -> 63S`) & Opposite-Wing Quiet Drift (`30. △７一銀`);
        // boost Blocking Pawn Drops on threatened King-head file (`△２三歩打`) & Intruder Eviction!
        if (commanderDirective.mode === 'defend') {
          if (
            !move.isDrop &&
            !move.captured &&
            !move.promote &&
            move.fromRow !== undefined &&
            move.fromCol !== undefined
          ) {
            const fromDistOwn = Math.max(
              Math.abs(move.fromRow - ownKing[0]),
              Math.abs(move.fromCol - ownKing[1]),
            );
            const fromPDef = board[move.fromRow]?.[move.fromCol];
            const isDefPiece = Boolean(
              fromPDef &&
                (fromPDef.type === 'G' ||
                  fromPDef.type === 'S' ||
                  (fromPDef.promoted &&
                    fromPDef.type !== 'R' &&
                    fromPDef.type !== 'B')),
            );
            if (isDefPiece && fromDistOwn <= 2 && dOwn > fromDistOwn) {
              s -= 850;
            } else if (
              Math.abs(move.toCol - ownKing[1]) >= 4 &&
              dOwn > fromDistOwn &&
              (!oppKing ||
                Math.max(
                  Math.abs(move.toRow - oppKing[0]),
                  Math.abs(move.toCol - oppKing[1]),
                ) > 2)
            ) {
              s -= 480;
            }
          }
          if (
            move.isDrop &&
            move.pieceType === 'P' &&
            onTargetCol &&
            dOwn <= 3 &&
            (side === 'SENTE' ? move.toRow >= 5 : move.toRow <= 3) &&
            !hasOwnPawnOnCol(board, move.toCol, side)
          ) {
            s += 420;
          }
          const intrsOrd = findIntrudingEnemyMajorsNearOwnKing(
            board,
            side,
            ownKing,
          );
          if (
            intrsOrd.length > 0 &&
            (move.pieceType === 'R' ||
              move.pieceType === 'B' ||
              move.pieceType === 'G' ||
              move.pieceType === 'S')
          ) {
            const {board: nbDefOrd} = applyMoveRaw(
              board,
              {
                SENTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
                GOTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
              },
              move,
              side,
            );
            for (let im = 0; im < intrsOrd.length; im++) {
              if (
                isPieceAtSquareAttackingTarget(
                  nbDefOrd,
                  move.toRow,
                  move.toCol,
                  intrsOrd[im][0],
                  intrsOrd[im][1],
                )
              ) {
                s += 480;
                break;
              }
            }
          }
        }
      }
      if (distFocus <= 1) s += 260;
    } else {
      const isAllOutOrd = commanderDirective.mode === 'all_out';
      const alignedRook = findAlignedBreakthroughRook(
        board,
        side,
        commanderDirective,
        oppKing,
      );
      if (onTargetCol) {
        if (move.pieceType === 'R') {
          const edgeBlocked =
            (move.toCol === 0 || move.toCol === 8) &&
            hasBlockingOwnPawnAheadOnCol(board, move.toRow, move.toCol, side);
          const sightOrder = analyzeRookForwardSightline(
            board,
            move.toRow,
            move.toCol,
            side,
            oppKing,
          );
          if (!edgeBlocked && !sightOrder.blockedByOwnNonPawn) {
            s += sightOrder.aimsAtEnemyKing
              ? 520
              : isAllOutOrd
                ? 380
                : 460;
          }
        } else {
          s += isAllOutOrd ? 180 : 240;
        }
      }
      // Breakthrough-chain move-ordering boost (`飛車筋のこじ開け連動` & `龍・馬・と金作り`)
    if (!isAllOutOrd && move.promote && see >= 0) {
      if (move.pieceType === 'R' || move.pieceType === 'B') s += 460;
      else if (move.pieceType === 'P' || move.pieceType === 'S') s += 340;
      else if (
        commanderDirective.thinkingMode === 'piece_autonomy' &&
        (move.pieceType === 'N' || move.pieceType === 'L')
      )
        s += 280;
    }
      if (alignedRook) {
        const toRelOrd = side === 'SENTE' ? move.toRow : 8 - move.toRow;
        if (
          !move.isDrop &&
          move.pieceType === 'P' &&
          move.toCol === alignedRook.col &&
          toRelOrd <= 4
        ) {
          s += alignedRook.onEnemyKingCol || !isAllOutOrd ? 480 : 360;
        } else if (
          !move.isDrop &&
          (move.pieceType === 'N' || move.pieceType === 'S') &&
          Math.abs(move.toCol - alignedRook.col) <= 1 &&
          toRelOrd <= 4
        ) {
          s += isAllOutOrd ? 340 : 400;
        } else if (
          move.isDrop &&
          (move.pieceType === 'P' ||
            move.pieceType === 'S' ||
            move.pieceType === 'N') &&
          move.toCol === alignedRook.col &&
          oppKing !== null &&
          Math.max(
            Math.abs(move.toRow - oppKing[0]),
            Math.abs(move.toCol - oppKing[1]),
          ) <= 3
        ) {
          s += 380;
        }
      }
      if (isAllOutOrd && oppKing !== null) {
        const toDistOppOrd = Math.max(
          Math.abs(move.toRow - oppKing[0]),
          Math.abs(move.toCol - oppKing[1]),
        );
        if (toDistOppOrd <= 1) {
          s += 460;
        } else if (toDistOppOrd === 2) {
          s += 280;
        } else if (
          !move.isDrop &&
          !move.captured &&
          move.fromRow !== undefined &&
          move.fromCol !== undefined &&
          (move.pieceType === 'R' || move.pieceType === 'B')
        ) {
          const fromDistOppOrd = Math.max(
            Math.abs(move.fromRow - oppKing[0]),
            Math.abs(move.fromCol - oppKing[1]),
          );
          const fromPMaj = board[move.fromRow]?.[move.fromCol];
          if (
            (move.pieceType === 'R' || fromPMaj?.promoted) &&
            toDistOppOrd > fromDistOppOrd &&
            toDistOppOrd >= 3 &&
            computeEnhancedStandingSee(board, move.fromRow, move.fromCol) <
              FREE_PAWN_SEE_THRESHOLD
          ) {
            s -= 540; // Demote aimless Major retreats in 'all_out'
          }
        }
      }
      if (distFocus <= 1) {
        s += 320;
      } else if (distFocus === 2) {
        s += 150;
      }
      if (
        move.pieceType === 'B' &&
        bishopDiagonalAimStrength(
          board,
          move.toRow,
          move.toCol,
          commanderDirective.focusSquare.row,
          commanderDirective.focusSquare.col,
        ) > 0
      ) {
        s += 300;
      }
      if (
        move.pieceType !== 'R' &&
        move.pieceType !== 'B' &&
        (onTargetCol || distFocus <= 2) &&
        hasFriendlyMajorSupport(
          board,
          move.toRow,
          move.toCol,
          side,
          move.isDrop ? -1 : (move.fromRow ?? -1),
          move.isDrop ? -1 : (move.fromCol ?? -1),
        )
      ) {
        s += 280;
      }
    }
    // Board-reality phase derived strictly from `commanderDirective.mode` (zero ply cutoffs!)
    const kcOrdPhase =
      commanderDirective.mode === 'all_out'
        ? 0.85
        : commanderDirective.mode === 'breakthrough'
          ? 0.48
          : commanderDirective.mode === 'defend'
            ? 0.52
            : 0.2;

    // Upgrade 1 Ordering (`玉司令・駒連携`): Guard King safety discipline & reward Anaguma tuck
    if (
      move.pieceType === 'K' &&
      !move.captured &&
      commanderDirective.mode !== 'all_out'
    ) {
      const toRelK = side === 'SENTE' ? move.toRow : 8 - move.toRow;
      const fromRelK =
        !move.isDrop && move.fromRow !== undefined
          ? side === 'SENTE'
            ? move.fromRow
            : 8 - move.fromRow
          : toRelK;
      if (toRelK <= 6 && (fromRelK >= 7 || toRelK <= fromRelK)) {
        const defBeforeOrd = analyzeOwnKingDefensiveMap(board, side, ownKing);
        if (!hasBackTwoRankKingCrisis(board, side, ownKing, defBeforeOrd)) {
          s -= 520;
        }
      } else if (toRelK >= 7) {
        const anagumaColOrd = findAnagumaCornerLanceCol(board, side, ownKing);
        if (anagumaColOrd !== -1) {
          const backRowOrd = side === 'SENTE' ? 8 : 0;
          const tuckColOrd = anagumaColOrd === 0 ? 1 : 7;
          if (
            (move.toRow === backRowOrd && move.toCol === anagumaColOrd) ||
            move.toCol === tuckColOrd
          ) {
            s += 340;
          }
        }
      }
    }

    // Upgrade 2A Ordering: Boost safe Rook-file pawn-break (`▲２四歩` / `△８六歩`)
    if (
      commanderDirective.mode !== 'defend' &&
      isRookFilePawnBreakMove(board, move, side, oppKing)
    ) {
      s += 460;
    }

    // Pruning ② Ordering: Demote horizontal Rook swings onto completely closed edge files (`39. ▲９八飛`)
    if (
      !move.isDrop &&
      !move.captured &&
      move.pieceType === 'R' &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      move.fromRow === move.toRow &&
      move.fromCol !== move.toCol &&
      (move.toCol === 0 || move.toCol === 8) &&
      !board[move.fromRow]?.[move.fromCol]?.promoted &&
      !isRookFileOpenOrBreakReady(board, move.toRow, move.toCol, side, oppKing)
    ) {
      s -= 780;
    }

    // Upgrade 4 Ordering (`79. ▲９五角` 型): Demote non-capturing outer-edge Bishop moves
    // whose forward diagonal is immediately blocked 1 square away by our own piece
    const isSelfBlockedEdgeBishopOrd =
      move.pieceType === 'B' &&
      !move.captured &&
      !move.promote &&
      (move.toCol === 0 || move.toCol === 8) &&
      commanderDirective.mode !== 'defend' &&
      isEdgeBishopForwardSelfBlocked(
        board,
        move.toRow,
        move.toCol,
        side,
        move.isDrop ? -1 : (move.fromRow ?? -1),
        move.isDrop ? -1 : (move.fromCol ?? -1),
      );
    if (isSelfBlockedEdgeBishopOrd) {
      s -= 380;
    } else if (
      move.pieceType === 'B' &&
      !move.captured &&
      !move.promote &&
      (move.toCol === 0 || move.toCol === 8) &&
      commanderDirective.mode !== 'defend'
    ) {
      const edgeTrapOrd = evaluateEdgeBishopTrapWarning(
        board,
        move.toRow,
        move.toCol,
        side,
        move.isDrop ? -1 : (move.fromRow ?? -1),
        move.isDrop ? -1 : (move.fromCol ?? -1),
      );
      if (edgeTrapOrd < 0) {
        s += edgeTrapOrd * 6;
      }
    }

    // Upgrade 2B Ordering: Boost waking up a sleeping initial-square Bishop (onto an open diagonal)
    if (
      !isSelfBlockedEdgeBishopOrd &&
      !move.isDrop &&
      move.pieceType === 'B' &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      see >= 0 &&
      isInitialSquareBishop(move.fromRow, move.fromCol, side) &&
      (commanderDirective.mode !== 'fortify' ||
        findAnagumaCornerLanceCol(board, side, ownKing) !== -1)
    ) {
      if (
        countBishopActiveForwardTargets(
          board,
          move.fromRow,
          move.fromCol,
          side,
        ) <= 2
      ) {
        s += 240;
      }
    }

    // Upgrade 3 Ordering (`51. ▲８二銀打` 放置解消): Boost infiltrated enemy-camp S/G/N follow-through
    // (In 'all_out', only boost when within Chebyshev <= 3 of enemyKing!)
    if (
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      see >= 0 &&
      (move.promote || move.captured !== null)
    ) {
      const fromInfil = board[move.fromRow]?.[move.fromCol];
      const fromRelInfil =
        side === 'SENTE' ? move.fromRow : 8 - move.fromRow;
      const toRelInfil = side === 'SENTE' ? move.toRow : 8 - move.toRow;
      const infilDistOpp = oppKing
        ? Math.max(
            Math.abs(move.toRow - oppKing[0]),
            Math.abs(move.toCol - oppKing[1]),
          )
        : 9;
      if (
        fromInfil &&
        !fromInfil.promoted &&
        (fromInfil.type === 'S' ||
          fromInfil.type === 'G' ||
          fromInfil.type === 'N') &&
        fromRelInfil <= 2 &&
        toRelInfil <= 2 &&
        (commanderDirective.mode !== 'all_out' || infilDistOpp <= 3)
      ) {
        s += 320;
      }
    }

    // Axiom 3 Ordering (`敵陣1段目の銀は成り`): demote non-promoting Silver moving to enemy rank 1
    if (
      !move.isDrop &&
      move.pieceType === 'S' &&
      !move.promote &&
      move.toRow === (side === 'SENTE' ? 0 : 8)
    ) {
      s -= 650;
    }

    // Upgrade 3 Ordering: Demote zero-purpose edge Knight leaps (`△９三桂` / `▲１七桂`)
    if (
      move.pieceType === 'N' &&
      !move.promote &&
      !move.captured &&
      commanderDirective.mode !== 'all_out' &&
      (move.toCol === 0 || move.toCol === 8) &&
      !hasGenuineEdgeKnightPurpose(
        board,
        move.toRow,
        move.toCol,
        side,
        ownKing,
        oppKing,
        move.isDrop ? undefined : move.fromRow,
        move.isDrop ? undefined : move.fromCol,
      )
    ) {
      s -= 550;
    }

    // Pruning ② Ordering: Demote dismantling castled-King keystone wall (`38. △７一銀`, `27. ▲４九銀`)
    if (
      !move.isDrop &&
      !move.captured &&
      ownKing !== null &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      (commanderDirective.mode === 'fortify' ||
        commanderDirective.mode === 'breakthrough') &&
      (move.pieceType === 'S' || move.pieceType === 'G') &&
      isCastledKing(side, ownKing)
    ) {
      const fromDistKOrd = Math.max(
        Math.abs(move.fromRow - ownKing[0]),
        Math.abs(move.fromCol - ownKing[1]),
      );
      const toDistKOrd = Math.max(
        Math.abs(move.toRow - ownKing[0]),
        Math.abs(move.toCol - ownKing[1]),
      );
      if (fromDistKOrd === 1 && toDistKOrd >= 2) {
        const keySqOrd = getAnagumaKeystoneSquare(side, ownKing);
        const isAnagumaKey = Boolean(
          keySqOrd &&
            move.fromRow === keySqOrd[0] &&
            move.fromCol === keySqOrd[1],
        );
        if (isAnagumaKey || countAdjacentWallGuards(board, side, ownKing) <= 2) {
          s -= 650;
        }
      }
    }

    // Fix 2 Ordering: Boost waking sleeping initial Rook (only to open/semi-open/break-ready files!) & riding opened Rook files
    if (commanderDirective.mode !== 'defend') {
      const sleepRookOrd =
        commanderDirective.mode !== 'fortify'
          ? findSleepingInitialRook(board, side, oppKing)
          : null;
      if (sleepRookOrd && !move.isDrop && see >= 0) {
        if (
          move.pieceType === 'R' &&
          move.fromRow === sleepRookOrd.row &&
          move.fromCol === sleepRookOrd.col &&
          move.toRow === sleepRookOrd.row &&
          move.toCol !== sleepRookOrd.col &&
          oppKing !== null &&
          isRookFileOpenOrBreakReady(board, move.toRow, move.toCol, side, oppKing) &&
          Math.abs(move.toCol - oppKing[1]) <
            Math.abs(sleepRookOrd.col - oppKing[1])
        ) {
          s += 320;
        } else if (
          move.pieceType === 'P' &&
          move.fromRow === sleepRookOrd.pawnRow &&
          move.fromCol === sleepRookOrd.col &&
          move.toCol === sleepRookOrd.col
        ) {
          s += 220;
        }
      }

      if (
        !move.isDrop &&
        move.pieceType === 'R' &&
        move.fromRow !== undefined &&
        move.fromCol !== undefined &&
        move.fromCol === move.toCol &&
        move.toCol >= 1 &&
        move.toCol <= 7 &&
        see >= 0
      ) {
        const fromRelR = side === 'SENTE' ? move.fromRow : 8 - move.fromRow;
        const toRelR = side === 'SENTE' ? move.toRow : 8 - move.toRow;
        if (
          toRelR < fromRelR &&
          toRelR <= 5 &&
          !hasBlockingOwnPawnAheadOnCol(board, move.fromRow, move.fromCol, side)
        ) {
          s += 480;
        }
      }
    }

    // Fix 2 & Fix 4 Ordering: Demote zero-purpose precious, Knight & Pawn drops
    if (move.isDrop) {
      if (move.pieceType === 'N') {
        if (!hasGenuineKnightDropPurpose(board, move, side, ownKing, oppKing)) {
          s -= 1200;
        }
      } else if (
        move.pieceType === 'G' ||
        move.pieceType === 'S' ||
        move.pieceType === 'L'
      ) {
        if (
          !hasGenuinePreciousDropPurpose(
            board,
            move,
            side,
            ownKing,
            oppKing,
            kcOrdPhase,
          )
        ) {
          s -= 1400;
        }
      } else if (move.pieceType === 'P') {
        const defMapOrdP = analyzeOwnKingDefensiveMap(board, side, ownKing);
        const pawnDropPenOrd = evaluatePawnDropPurposePenalty(
          board,
          null,
          move,
          side,
          ownKing,
          oppKing,
          defMapOrdP,
          commanderDirective.mode === 'defend',
          false,
        );
        if (pawnDropPenOrd < 0) {
          s += pawnDropPenOrd * 10;
        }
      }
    }

    // Engine 1 Ordering: Demote unified self-opening castle-head pawn pushes (`28. △２五歩` / `53. ▲８六歩` / `34. △７四歩`)
    if (
      !move.isDrop &&
      move.pieceType === 'P' &&
      !move.captured &&
      !move.promote &&
      commanderDirective.mode !== 'all_out'
    ) {
      const selfOpenOrdPen = evaluateSelfOpeningCampCrisisPenalty(
        board,
        null,
        hands ?? null,
        move,
        side,
        ownKing,
        kcOrdPhase,
        null,
        false,
      );
      if (selfOpenOrdPen < 0) {
        s += selfOpenOrdPen * 8;
      }
    }

    // Demote zero-purpose blocked or opposite-flank lifted corner Lance advances
    // (including when edge pawn is missing, unless serving Anaguma, Rook-file support, or tactical/crisis defense)
    if (
      !move.isDrop &&
      !move.captured &&
      move.pieceType === 'L' &&
      !move.promote &&
      (side === 'SENTE' ? move.toRow < 8 : move.toRow > 0) &&
      ((move.toCol === 0 || move.toCol === 8)
        ? isUnpurposefulCornerOrBlockedLance(
            board,
            move.toRow,
            move.toCol,
            side,
            ownKing,
            oppKing,
          )
        : hasBlockingOwnPawnAheadOnCol(board, move.toRow, move.toCol, side) &&
          !hasGenuineBlockedLancePurpose(
            board,
            move.toRow,
            move.toCol,
            side,
            ownKing,
            oppKing,
          ))
    ) {
      s -= 750;
    }
  }

  if (
    !move.isDrop &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined
  ) {
    const p = board[move.fromRow][move.fromCol];
    if (p?.type === 'R' || p?.type === 'B') s += 90;
  }
  return s;
}


export function recordKiller(ctx: SearchContext, ply: number, moveKey: string): void {
  if (ply < 0 || ply >= ctx.killers.length) return;
  const pair = ctx.killers[ply];
  if (pair[0] !== moveKey) {
    pair[1] = pair[0];
    pair[0] = moveKey;
  }
}


export function recordCounterMove(
  ctx: SearchContext,
  side: Side,
  prevMoveKey: string | null,
  moveKey: string,
): void {
  if (!prevMoveKey) return;
  if (ctx.counterMoves.size >= 1024) {
    ctx.counterMoves.clear();
  }
  ctx.counterMoves.set(`${side}|${prevMoveKey}`, moveKey);
}


/**
 * Checks whether `side` has sufficient non-King, non-Pawn board material
 * (safe Null-Move Pruning guard against endgame zugzwang risk).
 */
export function hasNonPawnBoardMaterial(board: Board, side: Side): boolean {
  let nonPawnCount = 0;
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side || p.type === 'K') continue;
      if (p.type !== 'P' || p.promoted) {
        if (p.type === 'R' || p.type === 'B' || p.type === 'G' || p.type === 'S' || p.promoted) {
          return true;
        }
        nonPawnCount += 1;
        if (nonPawnCount >= 2) return true;
      }
    }
  }
  return false;
}


export function countEnemyPiecesAdjacentToKing(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
): number {
  if (!kingPos) return 9;
  const [kr, kc] = kingPos;
  let count = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = kr + dr;
      const cc = kc + dc;
      if (rr < 0 || rr >= 9 || cc < 0 || cc >= 9) continue;
      const p = board[rr][cc];
      if (p && p.side !== side && p.type !== 'K') {
        count += 1;
      }
    }
  }
  return count;
}


/**
 * Tactical LMR Exemption (`急所手のLMR免除`):
 * Never apply Late Move Reduction to quiet moves that:
 *  1. Attack or step adjacent to the opponent's King 8-square ring (quiet tsumero / net-tightening),
 *  2. Open or aim a major piece (`飛・角・龍・馬`) directly toward opponent's King zone or enemy camp,
 *  3. Escape own King (`早逃げ`) or directly increase own King's safe escape squares,
 *  4. Are Killer moves or the Counter-Move for the previous opponent move.
 */
function isLmrExemptQuietMove(
  board: Board,
  nb: Board,
  move: ShogiMove,
  currentSide: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  ownEscapesBefore: number,
  isKiller: boolean,
  isCounterMove: boolean,
): boolean {
  // 4. Killer move or Counter-Move refutation
  if (isKiller || isCounterMove) return true;

  // 3. King escape (`早逃げ`) or quiet move directly opening own King's safe escape squares
  if (move.pieceType === 'K') return true;
  if (
    ownKing &&
    !move.isDrop &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined &&
    Math.max(
      Math.abs(move.fromRow - ownKing[0]),
      Math.abs(move.fromCol - ownKing[1]),
    ) === 1
  ) {
    if (countKingSafeEscapes(nb, currentSide) > ownEscapesBefore) {
      return true;
    }
  }

  // 1. Attacks or steps adjacent to the opponent's King 8-square ring
  if (oppKing) {
    const [okr, okc] = oppKing;
    const toDistOpp = Math.max(
      Math.abs(move.toRow - okr),
      Math.abs(move.toCol - okc),
    );
    if (toDistOpp <= 1) {
      return true;
    }
    // Check if the moved/dropped piece at dist 2 attacks a square in oppKing's 8-square ring
    if (toDistOpp === 2) {
      const movedPiece = nb[move.toRow]?.[move.toCol];
      if (movedPiece && movedPiece.type !== 'P') {
        const ringRMin = Math.max(0, okr - 1);
        const ringRMax = Math.min(8, okr + 1);
        const ringCMin = Math.max(0, okc - 1);
        const ringCMax = Math.min(8, okc + 1);
        for (let rr = ringRMin; rr <= ringRMax; rr++) {
          for (let cc = ringCMin; cc <= ringCMax; cc++) {
            if (rr === okr && cc === okc) continue;
            if (
              Math.max(Math.abs(rr - move.toRow), Math.abs(cc - move.toCol)) <= 1 &&
              !isSquareAttackedBy(board, rr, cc, currentSide) &&
              isSquareAttackedBy(nb, rr, cc, currentSide)
            ) {
              return true;
            }
          }
        }
      }
    }
  }

  // 2. Opens or aims a major piece (`飛・角・龍・馬`) directly toward opponent's King zone or enemy camp
  const toRelRow = currentSide === 'SENTE' ? move.toRow : 8 - move.toRow;
  if (move.pieceType === 'R' || move.pieceType === 'B') {
    if (toRelRow <= 2) return true;
    if (oppKing) {
      const dirs = move.pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
      if (majorGuardsKingVicinity(nb, move.toRow, move.toCol, oppKing, dirs)) {
        return true;
      }
    }
  } else if (
    !move.isDrop &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined &&
    oppKing
  ) {
    // Discovered major-piece line opening toward opponent's King zone
    const fr = move.fromRow;
    const fc = move.fromCol;
    const [okr, okc] = oppKing;
    const orthoAlignedWithRing =
      Math.abs(fr - okr) <= 1 || Math.abs(fc - okc) <= 1;
    const diagAlignedWithRing =
      Math.abs(Math.abs(fr - okr) - Math.abs(fc - okc)) <= 1;
    if (orthoAlignedWithRing) {
      for (let d = 0; d < 4; d++) {
        const [dr, dc] = ORTHO_DIRS[d];
        let rr = fr + dr;
        let cc = fc + dc;
        while (inBounds(rr, cc)) {
          const p = nb[rr][cc];
          if (p) {
            if (
              p.side === currentSide &&
              p.type === 'R' &&
              majorGuardsKingVicinity(nb, rr, cc, oppKing, ORTHO_DIRS)
            ) {
              return true;
            }
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    }
    if (diagAlignedWithRing) {
      for (let d = 0; d < 4; d++) {
        const [dr, dc] = DIAG_DIRS[d];
        let rr = fr + dr;
        let cc = fc + dc;
        while (inBounds(rr, cc)) {
          const p = nb[rr][cc];
          if (p) {
            if (
              p.side === currentSide &&
              p.type === 'B' &&
              majorGuardsKingVicinity(nb, rr, cc, oppKing, DIAG_DIRS)
            ) {
              return true;
            }
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    }
  }

  return false;
}


/**
 * Zero-allocation Tactical LMR Exemption check using `(board, move)` directly
 * (no cloned post-move board required!).
 */
export function isLmrExemptQuietMoveFast(
  board: Board,
  move: ShogiMove,
  currentSide: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  isKiller: boolean,
  isCounterMove: boolean,
): boolean {
  if (isKiller || isCounterMove) return true;
  if (move.pieceType === 'K') return true;
  if (oppKing) {
    const [okr, okc] = oppKing;
    if (
      Math.max(Math.abs(move.toRow - okr), Math.abs(move.toCol - okc)) <= 1
    ) {
      return true;
    }
  }
  const toRelRow = currentSide === 'SENTE' ? move.toRow : 8 - move.toRow;
  if (move.pieceType === 'R' || move.pieceType === 'B') {
    if (toRelRow <= 2) return true;
    if (oppKing) {
      const dirs = move.pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
      if (
        majorGuardsKingVicinity(board, move.toRow, move.toCol, oppKing, dirs)
      ) {
        return true;
      }
    }
  }
  if (!move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined) {
    if (
      ownKing &&
      Math.max(
        Math.abs(move.fromRow - ownKing[0]),
        Math.abs(move.fromCol - ownKing[1]),
      ) === 1
    ) {
      return true;
    }
    if (
      oppKing &&
      (move.fromRow === oppKing[0] ||
        move.fromCol === oppKing[1] ||
        Math.abs(move.fromRow - oppKing[0]) ===
          Math.abs(move.fromCol - oppKing[1]))
    ) {
      return true;
    }
  }
  return false;
}


export const RESIGN_REASON_HISSHI: ResignReasonInfo = {
  code: 'hisshi_no_defense',
  shortLabel: '必至・受けなし',
  detail: '相手玉への逆転筋がなく、自玉の必至を逃れられないため投了',
};


export const RESIGN_REASON_MATE: ResignReasonInfo = {
  code: 'mate_no_defense',
  shortLabel: '詰み筋・受けなし',
  detail: '自玉の詰みを防ぐ手段がなく、逆転の見込みがないため投了',
};


export const RESIGN_REASON_DEFICIT: ResignReasonInfo = {
  code: 'hopeless_deficit',
  shortLabel: '大差敗勢・攻め筋なし',
  detail: '攻めの手掛かりが消え、逆転の見込みがない大差敗勢のため投了',
};


export function findMatchingLegalMove(
  candidate: ShogiMove | undefined,
  legalMoves: ShogiMove[],
): ShogiMove | null {
  if (!candidate) return null;
  // Fix 1 safeguard: if a candidate proposes unpromoted R/B/P when promotion is legal,
  // automatically upgrade it to the strictly superior promoted move (`龍`・`馬`・`と`)!
  const shouldUpgradePromo =
    !candidate.isDrop &&
    !candidate.promote &&
    (candidate.pieceType === 'R' ||
      candidate.pieceType === 'B' ||
      candidate.pieceType === 'P');
  let exactMatch: ShogiMove | null = null;
  for (const lm of legalMoves) {
    if (
      lm.isDrop === candidate.isDrop &&
      lm.pieceType === candidate.pieceType &&
      lm.toRow === candidate.toRow &&
      lm.toCol === candidate.toCol &&
      (lm.isDrop ||
        (lm.fromRow === candidate.fromRow && lm.fromCol === candidate.fromCol))
    ) {
      if (shouldUpgradePromo && lm.promote) {
        return lm;
      }
      if (lm.promote === candidate.promote) {
        exactMatch = lm;
        if (!shouldUpgradePromo) return lm;
      }
    }
  }
  return exactMatch;
}


export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}


export function getSearchSchedule(
  difficulty: Difficulty,
  thinkMode: AIThinkMode,
  assistOn: boolean,
  useEnhancedSearch = true,
): {maxDepth: number; minGuaranteedDepth: number; budgetMs: number} {
  let maxDepth: number;
  let minGuaranteedDepth: number;
  let budgetMs: number;
  if (thinkMode === 'deep') {
    if (difficulty === 'master') {
      maxDepth = useEnhancedSearch ? 8 : 5;
      minGuaranteedDepth = useEnhancedSearch ? 3 : 2;
      budgetMs = 680;
    } else if (difficulty === 'intermediate') {
      maxDepth = useEnhancedSearch ? 5 : 3;
      minGuaranteedDepth = useEnhancedSearch ? 2 : 2;
      budgetMs = 260;
    } else {
      maxDepth = useEnhancedSearch ? 2 : 2;
      minGuaranteedDepth = 1;
      budgetMs = 80;
    }
  } else {
    if (difficulty === 'master') {
      maxDepth = useEnhancedSearch ? 7 : 4;
      minGuaranteedDepth = useEnhancedSearch ? 3 : 2;
      budgetMs = 420;
    } else if (difficulty === 'intermediate') {
      maxDepth = useEnhancedSearch ? 4 : 3;
      minGuaranteedDepth = useEnhancedSearch ? 2 : 2;
      budgetMs = 160;
    } else {
      maxDepth = useEnhancedSearch ? 2 : 2;
      minGuaranteedDepth = 1;
      budgetMs = 55;
    }
  }

  if (assistOn && maxDepth > 1) {
    maxDepth = Math.max(1, maxDepth - 1);
    minGuaranteedDepth = Math.max(1, minGuaranteedDepth - 1);
    budgetMs = Math.round(budgetMs * 0.72);
  }
  return {maxDepth, minGuaranteedDepth, budgetMs};
}


/**
 * Principle 3 — Dynamic Middlegame Time Allocation (動的タイムマネジメント):
 * Applies a clean position-complexity multiplier to the base `'standard'` / `'deep'`
 * budgets for `'master'` (hard) and `'intermediate'` (medium):
 *  - Simple / calm position (`legalMoves <= 35`, not in check, no threatened major): `0.75x`
 *  - Critical middlegame clash (`legalMoves >= 65` AND (threatened major on either side OR `>= 6` tactical captures)): `1.35x`
 *  - All other positions (and `'beginner'`): `1.0x`
 */
export function computeDynamicTimeAllocation(
  state: ShogiState,
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  baseBudgetMs: number,
): {budgetMs: number; multiplier: number} {
  if (difficulty === 'beginner') {
    return {budgetMs: baseBudgetMs, multiplier: 1.0};
  }

  const side = state.turn;
  const opp = oppositeSide(side);
  const inCheckNow = isInCheck(state.board, side);
  const ownThreatenedMajor = hasThreatenedMajorPiece(state.board, side);
  const oppThreatenedMajor = hasThreatenedMajorPiece(state.board, opp);

  if (
    legalMoves.length <= 35 &&
    !inCheckNow &&
    !ownThreatenedMajor &&
    !oppThreatenedMajor
  ) {
    return {
      budgetMs: Math.round(baseBudgetMs * 0.75),
      multiplier: 0.75,
    };
  }

  if (legalMoves.length >= 65) {
    let isCriticalClash = ownThreatenedMajor || oppThreatenedMajor;
    if (!isCriticalClash) {
      let tacticalCaptures = 0;
      for (let i = 0; i < legalMoves.length; i++) {
        const m = legalMoves[i];
        if (
          m.captured &&
          evaluateMoveSEE(state.board, m, side) >= -SMALL_SEE_TOLERANCE
        ) {
          tacticalCaptures += 1;
          if (tacticalCaptures >= 6) {
            isCriticalClash = true;
            break;
          }
        }
      }
    }
    if (isCriticalClash) {
      return {
        budgetMs: Math.round(baseBudgetMs * 1.35),
        multiplier: 1.35,
      };
    }
  }

  return {budgetMs: baseBudgetMs, multiplier: 1.0};
}


/**
 * Finds all squares holding a threatened high-value piece of `side`:
 *  - Always includes threatened Majors (`飛・角・龍・馬` with SEE `>= 340`).
 *  - When `includeGoldSilver` is true (Intermediate & Master), ALSO includes threatened
 *    Golds, Silvers, and promoted minors (`金・銀・と・成香・成桂・成銀` with SEE `>= 420`).
 */
export function findThreatenedHighValueSquares(
  board: Board,
  side: Side,
  includeGoldSilver = false,
  includeKnightLance = false,
): [number, number][] {
  const squares: [number, number][] = [];
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side) continue;
      if (p.type === 'R' || p.type === 'B') {
        if (
          computeEnhancedStandingSee(board, r, c) >= NULL_MOVE_MAJOR_THRESHOLD
        ) {
          squares.push([r, c]);
        }
      } else if (
        includeGoldSilver &&
        isHighValueThreatPiece(p.type, p.promoted)
      ) {
        if (computeEnhancedStandingSee(board, r, c) >= MINOR_KL_HANG_THRESHOLD) {
          squares.push([r, c]);
        }
      } else if (
        includeKnightLance &&
        !p.promoted &&
        (p.type === 'L' || p.type === 'N')
      ) {
        if (computeEnhancedStandingSee(board, r, c) >= MINOR_KL_HANG_THRESHOLD) {
          squares.push([r, c]);
        }
      }
    }
  }
  return squares;
}


/**
 * Group ③.3: Scans ALL existing on-board unpromoted `LANCE`/`KNIGHT` pieces of `defenderSide`
 * for verified hanging/capture threats (`>= threshold`), so an already-attacked piece like
 * `１五香` sitting on the board is protected just like a newly-moved piece!
 */
export function getMaxOnBoardKnightLanceThreatVerified(
  nb: Board,
  nh: Hands,
  defenderSide: Side,
  oppSide: Side,
  threshold = MINOR_KL_HANG_THRESHOLD,
): {see: number; bestCap: ShogiMove | null; givesCheck: boolean; sq: [number, number] | null} {
  let bestSee = 0;
  let bestCap: ShogiMove | null = null;
  let bestGivesCheck = false;
  let bestSq: [number, number] | null = null;

  for (let r = 0; r < 9; r++) {
    const row = nb[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== defenderSide || p.promoted) continue;
      if (p.type !== 'L' && p.type !== 'N') continue;
      const t = getVerifiedSquareRecaptureThreat(
        nb,
        nh,
        r,
        c,
        defenderSide,
        oppSide,
        threshold,
      );
      if (t.see <= 0 || t.bestCap === null) continue;
      if (
        t.see > bestSee ||
        (t.see === bestSee && t.givesCheck && !bestGivesCheck)
      ) {
        bestSee = t.see;
        bestCap = t.bestCap;
        bestGivesCheck = t.givesCheck;
        bestSq = [r, c];
      }
    }
  }

  return {see: bestSee, bestCap, givesCheck: bestGivesCheck, sq: bestSq};
}


interface VerifiedPieceThreat {
  maxMajorSee: number;
  maxAnySee: number;
  threatenedSquare: [number, number] | null;
  bestOppCapture: ShogiMove | null;
  bestOppCaptureGivesCheck: boolean;
  /** Highest-SEE legal opponent capture specifically targeting a friendly Major (R/+R/B/+B). */
  bestMajorCapture: ShogiMove | null;
  bestMajorCaptureGivesCheck: boolean;
}


/**
 * Verifies the highest net positive SEE gain `oppSide` can LEGALLY win right now
 * against ALL 10 high-value piece types (`飛・角・龍・馬・金・銀・成銀・成桂・成香・と`)
 * of `defenderSide` on `(nb, nh)` (verifying the capturing piece is NOT pinned to `oppKing`),
 * accurately accounting for Knight attacks & promotion-zone captures (e.g. `105. ▲５三桂成 [王手]`)!
 * When multiple legal captures win >= threshold, prefers a checking capture (`givesCheck`)
 * so counter-capture exemptions NEVER ignore tempo-winning checks like `▲５三桂成 [王手]`.
 */
export function getMaxPieceSeeThreatVerified(
  nb: Board,
  nh: Hands,
  defenderSide: Side,
  oppSide: Side,
  includeGoldSilver = true,
): VerifiedPieceThreat {
  const quick = getMaxPieceSeeThreat(nb, defenderSide);
  if (
    quick.maxMajorSee < NULL_MOVE_MAJOR_THRESHOLD &&
    (!includeGoldSilver || quick.maxAnySee < MINOR_KL_HANG_THRESHOLD)
  ) {
    return {
      maxMajorSee: quick.maxMajorSee,
      maxAnySee: quick.maxAnySee,
      threatenedSquare: quick.threatenedSquare,
      bestOppCapture: null,
      bestOppCaptureGivesCheck: false,
      bestMajorCapture: null,
      bestMajorCaptureGivesCheck: false,
    };
  }

  let maxMajorSee = 0;
  let maxAnySee = 0;
  let threatenedSquare: [number, number] | null = null;
  let bestOppCapture: ShogiMove | null = null;
  let bestOppCaptureGivesCheck = false;
  let bestMajorCapture: ShogiMove | null = null;
  let bestMajorCaptureGivesCheck = false;

  for (let r = 0; r < 9; r++) {
    const row = nb[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== defenderSide) continue;
      const isMajor = p.type === 'R' || p.type === 'B';
      if (
        !isMajor &&
        (!includeGoldSilver || !isHighValueThreatPiece(p.type, p.promoted))
      ) {
        continue;
      }

      const threshold = isMajor
        ? NULL_MOVE_MAJOR_THRESHOLD
        : MINOR_KL_HANG_THRESHOLD;
      const rawSee = computeEnhancedStandingSee(nb, r, c);
      if (rawSee < threshold) continue;
      if (
        rawSee < maxAnySee &&
        (!isMajor || rawSee < maxMajorSee) &&
        bestOppCaptureGivesCheck
      ) {
        continue;
      }

      // Inspect ALL direct attackers of `(r, c)` (O(1) via findCheckingSquares — covers Knights,
      // Pawns, Silvers, Golds, Majors, promoted captures & pins without full getLegalMoves!)
      const attackers = findCheckingSquares(nb, r, c, oppSide);
      let verifiedSee = 0;
      let verifiedMove: ShogiMove | null = null;
      let verifiedGivesCheck = false;

      for (let k = 0; k < attackers.length; k++) {
        const [attR, attC] = attackers[k];
        const attPiece = nb[attR]?.[attC];
        if (!attPiece || attPiece.side !== oppSide) continue;

        const eligiblePromo =
          !attPiece.promoted &&
          canPromotePieceType(attPiece.type) &&
          (isInPromotionZone(attR, oppSide) || isInPromotionZone(r, oppSide));
        const forcedPromo =
          !attPiece.promoted && mustPromote(attPiece.type, r, oppSide);

        const variants: boolean[] = forcedPromo
          ? [true]
          : eligiblePromo
            ? [true, false]
            : [false];

        for (let v = 0; v < variants.length; v++) {
          const promoteFlag = variants[v];
          const testCap: ShogiMove = {
            isDrop: false,
            fromRow: attR,
            fromCol: attC,
            toRow: r,
            toCol: c,
            pieceType: attPiece.type,
            promote: promoteFlag,
            captured: p,
          };
          const {board: afterCap} = applyMoveRaw(nb, nh, testCap, oppSide);
          if (isInCheck(afterCap, oppSide)) {
            // Pinned piece: neither variant is legal
            break;
          }
          const capSee = evaluateMoveSEE(nb, testCap, oppSide);
          if (capSee <= 0) continue;
          const givesCheck = isInCheck(afterCap, defenderSide);

          const isBetter =
            verifiedMove === null ||
            (capSee >= threshold &&
              givesCheck &&
              !verifiedGivesCheck &&
              capSee >= verifiedSee - SMALL_SEE_TOLERANCE) ||
            (givesCheck === verifiedGivesCheck && capSee > verifiedSee) ||
            (capSee > verifiedSee + SMALL_SEE_TOLERANCE);

          if (isBetter) {
            verifiedSee = capSee;
            verifiedMove = testCap;
            verifiedGivesCheck = givesCheck;
          }
        }
      }

      if (verifiedSee <= 0 || verifiedMove === null) continue;

      if (
        isMajor &&
        (verifiedSee > maxMajorSee ||
          (verifiedSee === maxMajorSee &&
            verifiedGivesCheck &&
            !bestMajorCaptureGivesCheck))
      ) {
        maxMajorSee = verifiedSee;
        bestMajorCapture = verifiedMove;
        bestMajorCaptureGivesCheck = verifiedGivesCheck;
      }
      if (
        verifiedSee > maxAnySee ||
        (verifiedSee === maxAnySee &&
          verifiedGivesCheck &&
          !bestOppCaptureGivesCheck) ||
        (isMajor &&
          verifiedSee >= MAJOR_HANG_THRESHOLD &&
          bestOppCapture !== null &&
          bestOppCapture.captured?.type !== 'R' &&
          bestOppCapture.captured?.type !== 'B' &&
          verifiedSee >= maxAnySee - SMALL_SEE_TOLERANCE)
      ) {
        maxAnySee = verifiedSee;
        threatenedSquare = [r, c];
        bestOppCapture = verifiedMove;
        bestOppCaptureGivesCheck = verifiedGivesCheck;
      }
    }
  }

  return {
    maxMajorSee,
    maxAnySee,
    threatenedSquare,
    bestOppCapture,
    bestOppCaptureGivesCheck,
    bestMajorCapture,
    bestMajorCaptureGivesCheck,
  };
}


/**
 * Computes the best valid counter-capture SEE `side` can immediately win on a DIFFERENT
 * square (`!(r === excludeR && c === excludeC)`) after opponent captures `bestOppCap`
 * (strictly excluding the threatened square itself so recaptures already counted by SEE
 * are NEVER double-counted!).
 * When `boardBeforeMove` is provided (for suicidal-check verification), ignores any enemy
 * piece that was ALREADY hanging on `boardBeforeMove` for comparable value so throwing away
 * a Gold/Silver/Major on an empty check is NEVER excused by an unrelated pre-existing hanging piece!
 */
export function computeCounterCaptureGainAfterOppCapture(
  nb: Board,
  nh: Hands,
  bestOppCap: ShogiMove | null,
  side: Side,
  opp: Side,
  boardBeforeMove?: Board,
): number {
  if (!bestOppCap) return 0;
  const {board: afterOppB, hands: afterOppH} = applyMoveRaw(
    nb,
    nh,
    bestOppCap,
    opp,
  );
  // If opponent's capture ALSO gives check, we cannot counter-capture freely
  if (isInCheck(afterOppB, side)) return 0;

  const exclR = bestOppCap.toRow;
  const exclC = bestOppCap.toCol;
  let bestCounterSee = 0;

  for (let r = 0; r < 9; r++) {
    const row = afterOppB[r];
    for (let c = 0; c < 9; c++) {
      if (r === exclR && c === exclC) continue;
      const p = row[c];
      if (!p || p.side !== opp || !isHighValueThreatPiece(p.type, p.promoted)) {
        continue;
      }
      const rawSee = computeEnhancedStandingSee(afterOppB, r, c);
      if (rawSee <= bestCounterSee || rawSee < GOLD_SILVER_HANG_THRESHOLD) {
        continue;
      }

      if (boardBeforeMove) {
        const prevPiece = boardBeforeMove[r]?.[c];
        if (
          prevPiece &&
          prevPiece.side === opp &&
          prevPiece.type === p.type &&
          prevPiece.promoted === p.promoted &&
          computeEnhancedStandingSee(boardBeforeMove, r, c) >=
            rawSee - FREE_PAWN_SEE_THRESHOLD
        ) {
          // Already hanging before our checking move — does NOT justify sacrificing a piece first!
          continue;
        }
      }

      const firstPacked = findCheapestAttackerPacked(afterOppB, r, c, side, null);
      if (firstPacked < 0) continue;
      const attSq = firstPacked & 127;
      const attR = Math.floor(attSq / 9);
      const attC = attSq % 9;
      const attP = afterOppB[attR]?.[attC];
      if (attP && attP.side === side) {
        const testCounter: ShogiMove = {
          isDrop: false,
          fromRow: attR,
          fromCol: attC,
          toRow: r,
          toCol: c,
          pieceType: attP.type,
          promote: false,
          captured: p,
        };
        const {board: afterCounterB} = applyMoveRaw(
          afterOppB,
          afterOppH,
          testCounter,
          side,
        );
        if (!isInCheck(afterCounterB, side)) {
          bestCounterSee = rawSee;
        }
      }
    }
  }

  return bestCounterSee;
}


/**
 * Fix 4 — Check-Evasion Capture & Suicidal-Check Blunder Detector (`76. △６八金 [王手] → 77. ▲同玉` & `77. ▲４二金 [王手] → 78. △６五飛` 型対策):
 * When our candidate move gives Check (`isInCheck(nb, opp)`), tests ALL legal check-evading
 * captures by `opp` — explicitly INCLUDING `KING` capturing the checking piece (`▲同玉` where
 * recapture of King is impossible, so exact `netLoss = getSeePieceValue(captured)`)!
 * Returns any unrefuted high-SEE capturing evasion (`>= 360` Major or `>= 430` Gold/Silver/promoted minor),
 * exempting ONLY when:
 *  1. `opp` has 0 legal evasions (immediate checkmate), OR
 *  2. Playing the capturing evasion walks into a forced mate (1–5 / bounded 7-ply) or
 *     immediate unstoppable Hisshi for `side`, OR
 *  3. `side` captured `>= netLoss - 80` on `candidateMove` itself (or created a genuinely NEW
 *     deflection/fork counter-capture netting `>= netLoss - 80`).
 */
/**
 * Fix 3 Helper: Verifies the highest net positive SEE gain `oppSide` can LEGALLY win
 * by immediately recapturing `defenderSide`'s own moved/dropped piece at `(r, c)`.
 * Used to catch free-capture `KNIGHT` (`340`) & `LANCE` (`320`) suicides (`netSee >= 310`)
 * like `40. △３七桂不成 → 41. ▲同桂` without touching `PAWN` (`100`) sacrifices!
 */
export function getVerifiedSquareRecaptureThreat(
  nb: Board,
  nh: Hands,
  r: number,
  c: number,
  defenderSide: Side,
  oppSide: Side,
  threshold = MINOR_KL_HANG_THRESHOLD,
): {see: number; bestCap: ShogiMove | null; givesCheck: boolean} {
  const target = nb[r]?.[c];
  if (!target || target.side !== defenderSide || target.type === 'K') {
    return {see: 0, bestCap: null, givesCheck: false};
  }
  const rawSee = computeEnhancedStandingSee(nb, r, c);
  if (rawSee < threshold) {
    return {see: 0, bestCap: null, givesCheck: false};
  }

  const attackers = findCheckingSquares(nb, r, c, oppSide);
  let bestSee = 0;
  let bestCap: ShogiMove | null = null;
  let bestGivesCheck = false;

  for (let k = 0; k < attackers.length; k++) {
    const [attR, attC] = attackers[k];
    const attPiece = nb[attR]?.[attC];
    if (!attPiece || attPiece.side !== oppSide) continue;

    const eligiblePromo =
      !attPiece.promoted &&
      canPromotePieceType(attPiece.type) &&
      (isInPromotionZone(attR, oppSide) || isInPromotionZone(r, oppSide));
    const forcedPromo =
      !attPiece.promoted && mustPromote(attPiece.type, r, oppSide);
    const variants: boolean[] = forcedPromo
      ? [true]
      : eligiblePromo
        ? [true, false]
        : [false];

    for (let v = 0; v < variants.length; v++) {
      const testCap: ShogiMove = {
        isDrop: false,
        fromRow: attR,
        fromCol: attC,
        toRow: r,
        toCol: c,
        pieceType: attPiece.type,
        promote: variants[v],
        captured: target,
      };
      const {board: afterCap} = applyMoveRaw(nb, nh, testCap, oppSide);
      if (isInCheck(afterCap, oppSide)) {
        break; // Pinned attacker
      }
      const capSee =
        attPiece.type === 'K'
          ? getCaptureValue(target.type, target.promoted)
          : evaluateMoveSEE(nb, testCap, oppSide);
      if (capSee < threshold) continue;
      const givesCheck = isInCheck(afterCap, defenderSide);

      if (
        bestCap === null ||
        (givesCheck &&
          !bestGivesCheck &&
          capSee >= bestSee - SMALL_SEE_TOLERANCE) ||
        (givesCheck === bestGivesCheck && capSee > bestSee) ||
        capSee > bestSee + SMALL_SEE_TOLERANCE
      ) {
        bestSee = capSee;
        bestCap = testCap;
        bestGivesCheck = givesCheck;
      }
    }
  }

  return {see: bestSee, bestCap, givesCheck: bestGivesCheck};
}


export function evaluateCheckEvasionBlunderThreat(
  state: ShogiState,
  nb: Board,
  nh: Hands,
  side: Side,
  opp: Side,
  ownCapturedGain: number,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  deadline: number,
  isCancelled: () => boolean,
  movedSquare?: [number, number],
  movedIsKnightOrLance = false,
): {
  isCheckmate: boolean;
  unrefutedLoss: number;
  isMajorLoss: boolean;
  isKnightLanceLoss: boolean;
} {
  const evasions = generateEvasionMoves(nb, nh, opp);
  if (evasions.length === 0) {
    return {
      isCheckmate: true,
      unrefutedLoss: 0,
      isMajorLoss: false,
      isKnightLanceLoss: false,
    };
  }

  const checkGoldSilver = difficulty !== 'beginner';
  const riskyCaptures: {
    move: ShogiMove;
    see: number;
    isMajor: boolean;
    isKnightLance: boolean;
    isKingCap: boolean;
  }[] = [];

  for (let i = 0; i < evasions.length; i++) {
    const ev = evasions[i];
    const capTarget =
      ev.captured ?? (nb[ev.toRow]?.[ev.toCol] ?? null);
    if (!capTarget || capTarget.side !== side) continue;
    const isMajor = capTarget.type === 'R' || capTarget.type === 'B';
    const isMovedKL = Boolean(
      movedIsKnightOrLance &&
        movedSquare &&
        ev.toRow === movedSquare[0] &&
        ev.toCol === movedSquare[1] &&
        !capTarget.promoted &&
        (capTarget.type === 'N' || capTarget.type === 'L'),
    );
    if (
      !isMajor &&
      !isMovedKL &&
      (!checkGoldSilver ||
        !isHighValueThreatPiece(capTarget.type, capTarget.promoted))
    ) {
      continue;
    }

    // Legal `KING` capture (`▲同玉`) is guaranteed safe on `afterEvB` (we can NEVER recapture the King!),
    // so exact net loss is unconditionally the full captureValue of the captured checking piece!
    const isKingCap = ev.pieceType === 'K';
    const evSee = isKingCap
      ? getCaptureValue(capTarget.type, capTarget.promoted)
      : evaluateMoveSEE(nb, ev, opp);
    const threshold = isMajor
      ? NULL_MOVE_MAJOR_THRESHOLD
      : MINOR_KL_HANG_THRESHOLD;
    if (evSee >= threshold) {
      riskyCaptures.push({
        move: ev.captured ? ev : {...ev, captured: capTarget},
        see: evSee,
        isMajor,
        isKnightLance: isMovedKL,
        isKingCap,
      });
    }
  }

  if (riskyCaptures.length === 0) {
    return {
      isCheckmate: false,
      unrefutedLoss: 0,
      isMajorLoss: false,
      isKnightLanceLoss: false,
    };
  }

  // Test highest-SEE capturing evasions first (preferring clean `KING` captures on ties)
  riskyCaptures.sort(
    (a, b) =>
      b.see - a.see || (a.isKingCap === b.isKingCap ? 0 : a.isKingCap ? -1 : 1),
  );
  const maxInspectEv = Math.min(riskyCaptures.length, 6);

  for (let i = 0; i < maxInspectEv; i++) {
    const rc = riskyCaptures[i];
    const rcThreshold = rc.isMajor
      ? NULL_MOVE_MAJOR_THRESHOLD
      : MINOR_KL_HANG_THRESHOLD;
    if (Math.max(0, rc.see - ownCapturedGain) < rcThreshold) {
      continue; // Net trade balance after candidate's immediate capture is NOT a blunder!
    }
    const newCounterGain = computeCounterCaptureGainAfterOppCapture(
      nb,
      nh,
      rc.move,
      side,
      opp,
      state.board,
    );
    const netEvLoss = Math.max(0, rc.see - ownCapturedGain - newCounterGain);
    if (netEvLoss < rcThreshold) {
      continue; // Genuine newly created fork / deflection / winning exchange
    }

    // Apply opponent's check-evading capture (`77. ▲同玉` / `78. △６五飛`) -> now `side` to move!
    const {board: afterEvB, hands: afterEvH} = applyMoveRaw(
      nb,
      nh,
      rc.move,
      opp,
    );

    // Exemption 1: Does `side` immediately have a forced mate (1–5 / bounded 7-ply) after `rc.move`?
    if (findOnePlyMate(afterEvB, afterEvH, side)) {
      continue; // Capturing evasion walks straight into 1-ply mate -> refuted!
    }

    const remMs = deadline - performance.now();
    if (difficulty !== 'beginner' && remMs > 1.5 && !isCancelled()) {
      const afterEvState: ShogiState = {
        ...state,
        board: afterEvB,
        hands: afterEvH,
        turn: side,
        resolution: {type: 'ONGOING'},
      };
      const mateReply = findForcedMate(afterEvState, {
        minPlies: 3,
        maxPlies: difficulty === 'master' ? 5 : 3,
        maxTimeMs: Math.min(4.5, remMs),
        maxNodes: difficulty === 'master' ? 1100 : 650,
      });
      if (mateReply.hasMate) {
        continue; // Capturing evasion refuted by forced mate!
      }

      if (
        difficulty === 'master' &&
        engineOpts.useEndgameSpecialty &&
        deadline - performance.now() > 3 &&
        shouldTriggerSevenPlyMate(afterEvB, afterEvH, side)
      ) {
        const mate7Reply = findBoundedSevenPlyMate(afterEvB, afterEvH, side, {
          maxNodes: 550,
          maxMs: Math.min(5, Math.max(2, deadline - performance.now())),
          skipTriggerGate: true,
          isCancelled,
        });
        if (mate7Reply.hasMate) {
          continue; // Capturing evasion refuted by bounded 7-ply mate!
        }
      }

      // Preserve genuine Knight/Lance mating-net sacrifices (like `113. ▲９三桂不成`) when
      // opponent's capture leaves them with <= 2 safe escapes in endgame and we keep direct attack!
      if (rc.isKnightLance && countKingSafeEscapes(afterEvB, opp) <= 2) {
        const oppKAfter = findKing(afterEvB, opp);
        if (oppKAfter) {
          const ringAfter = evaluateKingRingPressure(
            afterEvB,
            oppKAfter,
            side,
            afterEvH[side],
            1.0,
            1.0,
          );
          if (ringAfter.attackedRingSquares >= 3) {
            continue;
          }
        }
      }
    }

    // Opponent has a clean, unrefuted check-evading capture netting `netEvLoss` with NO forced mate!
    return {
      isCheckmate: false,
      unrefutedLoss: netEvLoss,
      isMajorLoss: rc.isMajor,
      isKnightLanceLoss: rc.isKnightLance,
    };
  }

  return {
    isCheckmate: false,
    unrefutedLoss: 0,
    isMajorLoss: false,
    isKnightLanceLoss: false,
  };
}


/**
 * Collects legal escape / rescue / defense moves for currently threatened high-value pieces:
 *  1. Moving the threatened piece away (safe retreat / repositioning),
 *  2. Capturing the opponent attacker cleanly,
 *  3. Blocking an enemy sliding ray (`飛・龍・角・馬・香`) threatening the piece,
 *  4. Adding a defender when the threatened piece is undefended.
 */
export function collectThreatenedMajorRescueMoves(
  state: ShogiState,
  legalMoves: ShogiMove[],
  threatenedSquares: [number, number][],
): {moves: ShogiMove[]; safeRescueKeys: Set<string>} {
  const safeRescueKeys = new Set<string>();
  if (threatenedSquares.length === 0) return {moves: [], safeRescueKeys};
  const side = state.turn;
  const opp = oppositeSide(side);
  const attackerSqSet = new Set<number>();
  const sliderBlockSqSet = new Set<number>();
  const undefendedThreatSquares: [number, number][] = [];

  for (const [tr, tc] of threatenedSquares) {
    const attackers = findCheckingSquares(state.board, tr, tc, opp);
    for (const [ar, ac] of attackers) {
      attackerSqSet.add(ar * 9 + ac);
      const attP = state.board[ar]?.[ac];
      if (
        attP &&
        (attP.type === 'R' ||
          attP.type === 'B' ||
          (attP.type === 'L' && !attP.promoted))
      ) {
        const dr = tr - ar;
        const dc = tc - ac;
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        if (
          dist >= 2 &&
          (dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))
        ) {
          const sr = Math.sign(dr);
          const sc = Math.sign(dc);
          let rr = ar + sr;
          let cc = ac + sc;
          while (rr !== tr || cc !== tc) {
            sliderBlockSqSet.add(rr * 9 + cc);
            rr += sr;
            cc += sc;
          }
        }
      }
    }
    if (!isSquareAttackedBy(state.board, tr, tc, side)) {
      undefendedThreatSquares.push([tr, tc]);
    }
  }

  const rescues: ShogiMove[] = [];
  const seen = new Set<string>();
  const pushUnique = (m: ShogiMove, markSafeIfClean = false) => {
    const k = getDefenseMoveKey(m);
    if (!seen.has(k)) {
      seen.add(k);
      rescues.push(m);
    }
    if (markSafeIfClean && evaluateMoveSEE(state.board, m, side) >= 0) {
      safeRescueKeys.add(k);
    }
  };

  for (let i = 0; i < legalMoves.length; i++) {
    const m = legalMoves[i];
    // 1. Direct escape / safe repositioning of the threatened piece itself
    if (!m.isDrop && m.fromRow !== undefined && m.fromCol !== undefined) {
      for (let t = 0; t < threatenedSquares.length; t++) {
        if (
          m.fromRow === threatenedSquares[t][0] &&
          m.fromCol === threatenedSquares[t][1]
        ) {
          pushUnique(m, true);
          break;
        }
      }
    }
    // 2. Capturing the opponent piece attacking our threatened piece
    if (m.captured && attackerSqSet.has(m.toRow * 9 + m.toCol)) {
      pushUnique(m, true);
    }
    // 3. Blocking a sliding attacker (`飛・龍・角・馬・香`) aimed at our threatened piece
    if (sliderBlockSqSet.has(m.toRow * 9 + m.toCol)) {
      pushUnique(m, true);
    }
    // 4. Defending an undefended threatened piece (adjacent non-drop/drop guard)
    if (undefendedThreatSquares.length > 0 && rescues.length < 24) {
      for (let t = 0; t < undefendedThreatSquares.length; t++) {
        const [tr, tc] = undefendedThreatSquares[t];
        const dist = Math.max(Math.abs(m.toRow - tr), Math.abs(m.toCol - tc));
        if (dist <= 2 && !(m.toRow === tr && m.toCol === tc)) {
          const {board: nb} = applyMoveRaw(state.board, state.hands, m, side);
          if (isSquareAttackedBy(nb, tr, tc, side)) {
            pushUnique(m, true);
            break;
          }
        }
      }
    }
  }

  return {moves: rescues, safeRescueKeys};
}
