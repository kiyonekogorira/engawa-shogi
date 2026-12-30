// 縁側将棋 AI モジュール: src/ai/search.ts（shogiAI.ts から責務分離）
import {
  AIEngineOptions,
  DEFAULT_AI_ENGINE_OPTIONS,
  Difficulty,
} from '../constants';
import {
  findBoundedSevenPlyMate,
  shouldTriggerSevenPlyMate,
} from '../endgameAnalyzer';
import {
  Board,
  Hands,
  MateTsumeroAnalysis,
  ShogiMove,
  ShogiState,
  Side,
  applyMoveRaw,
  computeHandClosePower,
  describeMoveReason,
  evaluateMoveSEE,
  findForcedMate,
  findHisshi,
  findKing,
  findOnePlyMate,
  findTsumero,
  generateEvasionMoves,
  generateTacticalMoves,
  getBoardValue,
  getMoveKey as getDefenseMoveKey,
  getLegalMoves,
  isInCheck,
  isSquareAttackedBy,
  makeMoveInPlace,
  oppositeSide,
  unmakeMoveInPlace,
} from '../shogiEngine';
import {
  analyzeDefenseAssist,
} from './defenseAssist';
import {
  computeKingSafetyScore,
  countEnemyPiecesAdjacentToKing,
  estimateBoardRealityPhase,
  evaluatePosition,
  hasNonPawnBoardMaterial,
  hasThreatenedMajorPiece,
  isLmrExemptQuietMoveFast,
  recordCounterMove,
  recordHistory,
  recordKiller,
  scoreMoveForOrdering,
} from './eval';
import type {
  SituationalContext,
} from './eval';
import {
  chooseAIMove,
  findCheckEscapeMove,
  findTsumeroDefenseMove,
} from './guards';
import type {
  KingCommanderDirective,
} from './kingCommander';
import {
  FREE_PAWN_SEE_THRESHOLD,
  MATE_BOUND,
  MATE_SCORE,
  TINY_SEE_TOLERANCE,
  Z_TURN_HI,
  Z_TURN_LO,
  combineHash,
  evaluateSymmetric,
  filterSensibleAiMoves,
  scoreFromTT,
  storeTT,
  updateHashForMove,
} from './tt';
import type {
  TTEntry,
  TTFlag,
} from './tt';


export interface SearchContext {
  perspective: Side;
  difficulty: Difficulty;
  engineOpts: AIEngineOptions;
  situational: SituationalContext;
  commanderDirective: KingCommanderDirective | null;
  ttTable: Map<number, TTEntry>;
  hashLo: number;
  hashHi: number;
  ttHits: number;
  moveCount: number;
  deadlineMs: number;
  isCancelled: () => boolean;
  aborted: boolean;
  nodes: number;
  killers: [string | null, string | null][];
  /** Counter-Move Table (`${side}|${prevOpponentMoveKey}` -> best quiet refutation moveKey). */
  counterMoves: Map<string, string>;
  history: Int32Array;
  /** フェーズ3 (R3-1): piece_autonomy の格言一致・軽い捨て駒・両取り・建設的ブロック候補（最大6手）。
   * 探索スコアの水増しをせず、ルート探索でフルウィンドウ（LMR免除相当）で深く読むためだけに使う。 */
  exemptRootMoveKeys?: Set<string>;
}


/**
 * Pure Negamax Quiescence Search (静止探索, zero-clone in-place):
 * - Always returns side-to-move-relative score for `currentSide`!
 * - Resolves captures, recaptures, promotions, early forcing checks (`qPly < 2`),
 *   AND full legal check evasions whenever in check (never stand-pat in check!).
 * - Uses fast `generateTacticalMoves` when not in check (skips all quiet moves & non-checking drops).
 */
function quiescenceSearch(
  board: Board,
  hands: Hands,
  alpha: number,
  beta: number,
  currentSide: Side,
  qDepth: number,
  ply: number,
  ctx: SearchContext,
  lastToRow = -1,
  lastToCol = -1,
  qPly = 0,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0) {
    if (ctx.isCancelled() || performance.now() > ctx.deadlineMs) {
      ctx.aborted = true;
      return 0;
    }
  }

  const opp = oppositeSide(currentSide);
  const ownKing = findKing(board, currentSide);
  const inCheckNow =
    ownKing !== null && isSquareAttackedBy(board, ownKing[0], ownKing[1], opp);

  let standPat = -MATE_SCORE;
  if (!inCheckNow) {
    standPat = evaluateSymmetric(
      board,
      hands,
      currentSide,
      ctx.difficulty,
      ctx.engineOpts.useEndgameSpecialty,
      ctx.moveCount + ply,
    );
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0) return standPat;
  } else if (qPly >= 6) {
    // Hard safety cap against infinite perpetual-check loops in qSearch
    return evaluateSymmetric(
      board,
      hands,
      currentSide,
      ctx.difficulty,
      ctx.engineOpts.useEndgameSpecialty,
      ctx.moveCount + ply,
    );
  }

  const oppKingQ = !inCheckNow && qPly < 2 ? findKing(board, opp) : null;
  const tacticalMoves = inCheckNow
    ? generateEvasionMoves(board, hands, currentSide)
    : generateTacticalMoves(board, hands, currentSide, qPly < 2, oppKingQ);

  if (inCheckNow && tacticalMoves.length === 0) {
    return -MATE_SCORE + ply;
  }
  if (tacticalMoves.length === 0) {
    return standPat;
  }

  const scoredTactical: {move: ShogiMove; prio: number}[] = [];

  if (inCheckNow) {
    // Under check: search ALL legal evasions ordered by SEE (never stand-pat or prune checks!)
    for (let i = 0; i < tacticalMoves.length; i++) {
      const m = tacticalMoves[i];
      const see =
        m.isDrop && !isSquareAttackedBy(board, m.toRow, m.toCol, opp)
          ? 0
          : evaluateMoveSEE(board, m, currentSide);
      let prio = see;
      if (m.captured) prio += 4000;
      if (m.pieceType === 'K') prio += 600;
      scoredTactical.push({move: m, prio});
    }
  } else {
    const quietChecks: {move: ShogiMove; prio: number}[] = [];

    for (let i = 0; i < tacticalMoves.length; i++) {
      const m = tacticalMoves[i];
      const isCaptureOrPromo = Boolean(m.captured || m.promote);
      if (isCaptureOrPromo) {
        const see = evaluateMoveSEE(board, m, currentSide);
        const ownDistQ = ownKing
          ? Math.max(
              Math.abs(m.toRow - ownKing[0]),
              Math.abs(m.toCol - ownKing[1]),
            )
          : 9;
        // Group ③.1a: Never drop adjacent promoted-piece recaptures near ownKing in qSearch!
        const isAdjPromotedKingCap = Boolean(
          m.captured?.promoted && ownDistQ <= 2,
        );
        if (see < -FREE_PAWN_SEE_THRESHOLD && !isAdjPromotedKingCap) continue;

        const isRecapture = m.toRow === lastToRow && m.toCol === lastToCol;
        const victimVal = m.captured
          ? getBoardValue(m.captured.type, m.captured.promoted)
          : 0;
        const attackerVal = getBoardValue(m.pieceType, false);
        const mvvLva = m.captured ? victimVal * 4 - attackerVal * 0.25 : 0;

        let prio = see * 3 + mvvLva;
        if (isRecapture) prio += 26000;
        if (m.captured) {
          prio += see >= 0 ? 18000 : isAdjPromotedKingCap ? 14000 : 8000;
        }
        if (m.promote) prio += 3200;
        scoredTactical.push({move: m, prio});
      } else {
        const see =
          m.isDrop && !isSquareAttackedBy(board, m.toRow, m.toCol, opp)
            ? 0
            : evaluateMoveSEE(board, m, currentSide);
        if (see < -TINY_SEE_TOLERANCE) continue;
        const dist = oppKingQ
          ? Math.max(
              Math.abs(m.toRow - oppKingQ[0]),
              Math.abs(m.toCol - oppKingQ[1]),
            )
          : 4;
        quietChecks.push({
          move: m,
          prio: 6000 + see * 2 + (dist <= 1 ? 1200 : 400),
        });
      }
    }

    if (quietChecks.length > 0) {
      quietChecks.sort((a, b) => b.prio - a.prio);
      const checkCap = Math.min(quietChecks.length, qPly === 0 ? 4 : 2);
      for (let i = 0; i < checkCap; i++) {
        scoredTactical.push(quietChecks[i]);
      }
    }
  }

  if (scoredTactical.length === 0) {
    return standPat;
  }

  scoredTactical.sort((a, b) => b.prio - a.prio);
  const limit = Math.min(scoredTactical.length, inCheckNow ? 10 : 12);

  let best = inCheckNow ? -MATE_SCORE : standPat;
  for (let i = 0; i < limit; i++) {
    const m = scoredTactical[i].move;
    const undo = makeMoveInPlace(board, hands, m, currentSide);
    const val = -quiescenceSearch(
      board,
      hands,
      -beta,
      -alpha,
      opp,
      qDepth - 1,
      ply + 1,
      ctx,
      m.toRow,
      m.toCol,
      qPly + 1,
    );
    unmakeMoveInPlace(board, hands, m, currentSide, undo);
    if (ctx.aborted) return 0;
    if (val > best) best = val;
    if (best > alpha) {
      alpha = best;
      if (alpha >= beta) break;
    }
  }
  return best;
}


/**
 * Pure Negamax Alpha-Beta Search (zero-clone in-place + incremental Zobrist + persistent TT):
 * - Always returns side-to-move-relative score (`+` = good for `currentSide`)!
 * - Persistent TT entries are 100% perspective- & style-independent with ply-adjusted mate scores.
 * - Features Check Extension (`王手延長`), Safe Null-Move Pruning (`NULL_MOVE_MAJOR_THRESHOLD`),
 *   Principal Variation Search (PVS), LMR with tactical exemptions, Killer / Counter-Move / History,
 *   and full tactical Quiescence Search (captures, recaptures, promotions & check evasions).
 */
export function enhancedAlphaBeta(
  board: Board,
  hands: Hands,
  depth: number,
  ply: number,
  alpha: number,
  beta: number,
  currentSide: Side,
  ctx: SearchContext,
  lastToRow = -1,
  lastToCol = -1,
  extensionsUsed = 0,
  allowNull = true,
  prevMoveKey: string | null = null,
  isPv = false,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0) {
    if (ctx.isCancelled() || performance.now() > ctx.deadlineMs) {
      ctx.aborted = true;
      return 0;
    }
  }

  const opp = oppositeSide(currentSide);
  const ownKing = findKing(board, currentSide);
  const inCheckNow =
    ownKing !== null && isSquareAttackedBy(board, ownKing[0], ownKing[1], opp);

  // Check Extension (`王手延長`): extend forcing check sequences by +1 ply (up to 2 extensions)
  let effectiveDepth = depth;
  let nextExtensions = extensionsUsed;
  if (inCheckNow && ctx.engineOpts.useEnhancedSearch && extensionsUsed < 2) {
    effectiveDepth += 1;
    nextExtensions += 1;
  }

  if (effectiveDepth <= 0) {
    // 難易度ごとに静止探索の深さも階段化（初級:1 / 中級:3 / 上級:4）
    const qDepthForDiff =
      ctx.difficulty === 'beginner'
        ? 1
        : ctx.difficulty === 'intermediate'
          ? 3
          : 4;
    return quiescenceSearch(
      board,
      hands,
      alpha,
      beta,
      currentSide,
      qDepthForDiff,
      ply,
      ctx,
      lastToRow,
      lastToCol,
      0,
    );
  }

  const origAlpha = alpha;
  const hash = combineHash(ctx.hashLo, ctx.hashHi);
  const ttEntry = ctx.ttTable.get(hash);
  let ttBestKey: string | null = null;

  if (ttEntry) {
    ctx.ttHits += 1;
    ttBestKey = ttEntry.bestMoveKey;
    if (ttEntry.depth >= effectiveDepth && (!isPv || ttEntry.flag === 'EXACT')) {
      const ttScore = scoreFromTT(ttEntry.score, ply);
      if (ttEntry.flag === 'EXACT') return ttScore;
      if (ttEntry.flag === 'LOWER') {
        if (ttScore > alpha) alpha = ttScore;
      } else if (ttEntry.flag === 'UPPER') {
        if (ttScore < beta) beta = ttScore;
      }
      if (alpha >= beta) return ttScore;
    }
  }

  const oppKing = findKing(board, opp);

  // Safe Null-Move Pruning (`パス手枝刈り`, R = 2):
  // Strictly disabled in check, in PV/root, on mate-bound windows, in low-material endgame
  // zugzwang risk, or when any own Major piece faces a net-positive SEE threat (`NULL_MOVE_MAJOR_THRESHOLD`).
  if (
    ctx.engineOpts.useEnhancedSearch &&
    allowNull &&
    !isPv &&
    ply > 0 &&
    effectiveDepth >= 3 &&
    !inCheckNow &&
    beta < MATE_BOUND - 1000 &&
    alpha > -(MATE_BOUND - 1000) &&
    hasNonPawnBoardMaterial(board, currentSide) &&
    !hasThreatenedMajorPiece(board, currentSide)
  ) {
    const ownSafety = computeKingSafetyScore(board, currentSide, ownKing);
    if (
      ownSafety >= 24 &&
      countEnemyPiecesAdjacentToKing(board, currentSide, ownKing) === 0 &&
      (computeHandClosePower(hands[opp]) < 3.0 ||
        !findOnePlyMate(board, hands, opp))
    ) {
      const nullDepth = Math.max(1, effectiveDepth - 1 - 2);
      const prevLo = ctx.hashLo;
      const prevHi = ctx.hashHi;
      ctx.hashLo = prevLo ^ Z_TURN_LO;
      ctx.hashHi = prevHi ^ Z_TURN_HI;
      const nullVal = -enhancedAlphaBeta(
        board,
        hands,
        nullDepth,
        ply + 1,
        -beta,
        -beta + 1,
        opp,
        ctx,
        -1,
        -1,
        nextExtensions,
        false,
        null,
        false,
      );
      ctx.hashLo = prevLo;
      ctx.hashHi = prevHi;
      if (ctx.aborted) return 0;
      if (nullVal >= beta) return beta;
    }
  }

  const rawMovesAB = inCheckNow
    ? generateEvasionMoves(board, hands, currentSide)
    : getLegalMoves(board, hands, currentSide);
  const moves = filterSensibleAiMoves(board, rawMovesAB);
  if (moves.length === 0) {
    return -MATE_SCORE + ply;
  }

  const plyKillers = ply < ctx.killers.length ? ctx.killers[ply] : undefined;
  const counterMoveKey = prevMoveKey
    ? (ctx.counterMoves.get(`${currentSide}|${prevMoveKey}`) ?? null)
    : null;
  const fastInterior = effectiveDepth <= 1 && ply >= 2;
  // 通常ノードでは盤面実態フェーズをノードあたり 1 回のみ事前計算し、fastInterior 時は省略して高速化
  const nodePhase = fastInterior
    ? undefined
    : estimateBoardRealityPhase(board, hands);

  // Pre-score once per move (fastInterior skips heavy drop/support scans at depth 1)
  const scoredMoves = moves.map((move) => {
    const moveKey = getDefenseMoveKey(move);
    return {
      move,
      moveKey,
      order: scoreMoveForOrdering(
        move,
        board,
        oppKing,
        ttBestKey,
        plyKillers,
        ownKing,
        currentSide,
        ctx.history,
        moveKey,
        undefined,
        false,
        'balanced',
        ctx.moveCount + ply,
        counterMoveKey,
        null,
        hands,
        fastInterior,
        null,
        nodePhase,
      ),
    };
  });
  scoredMoves.sort((a, b) => b.order - a.order);

  const maxBranch =
    ctx.difficulty === 'master'
      ? effectiveDepth >= 3
        ? 30
        : effectiveDepth === 2
          ? 24
          : 18
      : effectiveDepth >= 2
        ? 22
        : 16;
  const limit = Math.min(scoredMoves.length, maxBranch);

  const allowLMR =
    ctx.engineOpts.useEnhancedSearch && effectiveDepth >= 3 && !inCheckNow;
  let best = -MATE_SCORE - 10;
  let bestMoveKey: string | null = null;

  for (let i = 0; i < limit; i++) {
    const {move: m, moveKey: mKey} = scoredMoves[i];
    const isTTBest = ttBestKey !== null && mKey === ttBestKey;
    const isKiller = Boolean(
      plyKillers && (mKey === plyKillers[0] || mKey === plyKillers[1]),
    );
    const isCounterMove = counterMoveKey !== null && mKey === counterMoveKey;
    const isQuiet = !m.captured && !m.promote;

    const prevLo = ctx.hashLo;
    const prevHi = ctx.hashHi;
    updateHashForMove(ctx, board, hands, m, currentSide);
    const undo = makeMoveInPlace(board, hands, m, currentSide);

    let val: number;
    if (i === 0) {
      // First move (PV candidate): full window
      val = -enhancedAlphaBeta(
        board,
        hands,
        effectiveDepth - 1,
        ply + 1,
        -beta,
        -alpha,
        opp,
        ctx,
        m.toRow,
        m.toCol,
        nextExtensions,
        true,
        mKey,
        isPv,
      );
    } else {
      const oppInCheck =
        oppKing !== null &&
        isSquareAttackedBy(board, oppKing[0], oppKing[1], currentSide);

      if (
        allowLMR &&
        i >= 4 &&
        isQuiet &&
        !isTTBest &&
        !oppInCheck &&
        !isLmrExemptQuietMoveFast(
          board,
          m,
          currentSide,
          ownKing,
          oppKing,
          isKiller,
          isCounterMove,
        )
      ) {
        const reduction = effectiveDepth >= 4 && i >= 10 ? 2 : 1;
        const reducedDepth = Math.max(1, effectiveDepth - 1 - reduction);
        val = -enhancedAlphaBeta(
          board,
          hands,
          reducedDepth,
          ply + 1,
          -alpha - 1,
          -alpha,
          opp,
          ctx,
          m.toRow,
          m.toCol,
          nextExtensions,
          true,
          mKey,
          false,
        );
        if (!ctx.aborted && val > alpha) {
          // Re-search at full depth with full window when reduced search raises alpha
          val = -enhancedAlphaBeta(
            board,
            hands,
            effectiveDepth - 1,
            ply + 1,
            -beta,
            -alpha,
            opp,
            ctx,
            m.toRow,
            m.toCol,
            nextExtensions,
            true,
            mKey,
            isPv,
          );
        }
      } else {
        // PVS (Principal Variation Search) null-window scout search
        val = -enhancedAlphaBeta(
          board,
          hands,
          effectiveDepth - 1,
          ply + 1,
          -alpha - 1,
          -alpha,
          opp,
          ctx,
          m.toRow,
          m.toCol,
          nextExtensions,
          true,
          mKey,
          false,
        );
        if (!ctx.aborted && val > alpha && val < beta) {
          val = -enhancedAlphaBeta(
            board,
            hands,
            effectiveDepth - 1,
            ply + 1,
            -beta,
            -alpha,
            opp,
            ctx,
            m.toRow,
            m.toCol,
            nextExtensions,
            true,
            mKey,
            isPv,
          );
        }
      }
    }

    unmakeMoveInPlace(board, hands, m, currentSide, undo);
    ctx.hashLo = prevLo;
    ctx.hashHi = prevHi;

    if (ctx.aborted) return 0;

    if (val > best) {
      best = val;
      bestMoveKey = mKey;
    }
    if (best > alpha) alpha = best;
    if (alpha >= beta) {
      if (isQuiet) {
        recordKiller(ctx, ply, mKey);
        recordCounterMove(ctx, currentSide, prevMoveKey, mKey);
        recordHistory(ctx, currentSide, m, effectiveDepth);
      }
      break;
    }
  }

  if (!ctx.aborted) {
    let flag: TTFlag = 'EXACT';
    if (best <= origAlpha) flag = 'UPPER';
    else if (best >= beta) flag = 'LOWER';
    storeTT(
      ctx.ttTable,
      hash,
      effectiveDepth,
      best,
      ply,
      flag,
      bestMoveKey ?? ttBestKey,
    );
  }

  return best;
}


/**
 * Lightweight fixed-depth Alpha-Beta fallback (no TT, no Quiescence Search)
 * used when the player toggles `useEnhancedSearch` OFF so the difference is genuinely felt.
 */
export function basicAlphaBeta(
  board: Board,
  hands: Hands,
  depth: number,
  alpha: number,
  beta: number,
  currentSide: Side,
  ctx: SearchContext,
): number {
  ctx.nodes += 1;
  if ((ctx.nodes & 31) === 0) {
    if (ctx.isCancelled() || performance.now() > ctx.deadlineMs) {
      ctx.aborted = true;
      return evaluatePosition(
        board,
        hands,
        ctx.perspective,
        ctx.difficulty,
        ctx.engineOpts,
        currentSide,
        ctx.situational,
        ctx.moveCount,
        currentSide === ctx.perspective ? ctx.commanderDirective : null,
      );
    }
  }
  if (depth <= 0) {
    return evaluatePosition(
      board,
      hands,
      ctx.perspective,
      ctx.difficulty,
      ctx.engineOpts,
      currentSide,
      ctx.situational,
      ctx.moveCount,
      currentSide === ctx.perspective ? ctx.commanderDirective : null,
    );
  }

  const moves = filterSensibleAiMoves(
    board,
    getLegalMoves(board, hands, currentSide),
  );
  if (moves.length === 0) {
    return currentSide === ctx.perspective
      ? -100000 - depth * 100
      : 100000 + depth * 100;
  }

  const opp = oppositeSide(currentSide);
  const oppKing = findKing(board, opp);
  const ownKing = findKing(board, currentSide);
  const isPerspNode = currentSide === ctx.perspective;
  // ノードあたり 1 回のみ盤面実態フェーズを事前計算する（fastInterior = false 経路）
  const nodePhase = estimateBoardRealityPhase(board, hands);
  const scoredMoves = moves.map((move) => ({
    move,
    order: scoreMoveForOrdering(
      move,
      board,
      oppKing,
      null,
      undefined,
      ownKing,
      currentSide,
      undefined,
      undefined,
      ctx.situational,
      isPerspNode,
      ctx.engineOpts.tacticalBias,
      ctx.moveCount,
      null,
      isPerspNode ? ctx.commanderDirective : null,
      hands,
      false,
      null,
      nodePhase,
    ),
  }));
  scoredMoves.sort((a, b) => b.order - a.order);

  const maxBranch =
    ctx.difficulty === 'master' ? (depth >= 2 ? 24 : 16) : depth >= 2 ? 18 : 14;
  const limit = Math.min(scoredMoves.length, maxBranch);

  const isMax = currentSide === ctx.perspective;
  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < limit; i++) {
      const m = scoredMoves[i].move;
      const {board: nb, hands: nh} = applyMoveRaw(board, hands, m, currentSide);
      const val = basicAlphaBeta(nb, nh, depth - 1, alpha, beta, opp, ctx);
      if (ctx.aborted) return 0;
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < limit; i++) {
      const m = scoredMoves[i].move;
      const {board: nb, hands: nh} = applyMoveRaw(board, hands, m, currentSide);
      const val = basicAlphaBeta(nb, nh, depth - 1, alpha, beta, opp, ctx);
      if (ctx.aborted) return 0;
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (alpha >= beta) break;
    }
    return best;
  }
}


export type HintKind =
  | 'MATE'
  | 'TSUMERO_NOGARE'
  | 'CHECK_DEFENSE'
  | 'TSUMERO_DEFENSE'
  | 'ATTACK_MATE'
  | 'ATTACK_HISSHI'
  | 'ATTACK_TSUMERO'
  | 'ATTACK_NITESUKI'
  | 'STANDARD';


export interface HintResult {
  move: ShogiMove | null;
  kind: HintKind;
  mateInPlies: 1 | 3 | 5 | 7 | null;
  /** Concise Shogi-authentic one-phrase reason label explaining why this hint move is good. */
  reason: string | null;
}


/**
 * Computes a strong recommended hint move for the human player.
 * Priority:
 * 1) Immediate forced mate (詰み筋: 1/3/5手詰)
 * 2) Mate-escaping check evasion (受け手) when currently in check
 * 3) 詰めろ逃れの詰めろ (counter-tsumero defense) when facing Tsumero
 * 4) Tsumero defense (詰めろ受け) when defender's King is in Tsumero
 * 5) Standard AI best move
 */
export function computeHintMove(
  state: ShogiState,
  existingAnalysis?: MateTsumeroAnalysis | null,
): HintResult {
  const cachedMate =
    existingAnalysis?.immediateMate.attacker === state.turn
      ? existingAnalysis.immediateMate
      : null;

  const mate =
    cachedMate ?? findForcedMate(state, {maxPlies: 5, maxTimeMs: 30});
  if (mate.hasMate && mate.firstMove) {
    const reason = describeMoveReason(
      state.board,
      state.hands,
      state.turn,
      mate.firstMove,
      'hint',
      {
        attackLevel: 'mate',
        isImmediateCheckmate: mate.mateInPlies === 1,
      },
    );
    return {
      move: mate.firstMove,
      kind: 'MATE',
      mateInPlies: mate.mateInPlies,
      reason,
    };
  }

  // Shared bounded 7-ply mate check for Hints
  if (shouldTriggerSevenPlyMate(state.board, state.hands, state.turn)) {
    const mate7 = findBoundedSevenPlyMate(
      state.board,
      state.hands,
      state.turn,
      {maxNodes: 850, maxMs: 18, skipTriggerGate: true},
    );
    if (mate7.hasMate && mate7.firstMove && mate7.mateInPlies) {
      const reason = describeMoveReason(
        state.board,
        state.hands,
        state.turn,
        mate7.firstMove,
        'hint',
        {
          attackLevel: 'mate',
          isImmediateCheckmate: mate7.mateInPlies === 1,
        },
      );
      return {
        move: mate7.firstMove,
        kind: 'MATE',
        mateInPlies: mate7.mateInPlies,
        reason,
      };
    }
  }

  const inChk = isInCheck(state.board, state.turn);
  const cachedTsumero =
    !inChk && existingAnalysis?.tsumero.defender === state.turn
      ? existingAnalysis.tsumero
      : null;
  const tsumero = inChk
    ? null
    : (cachedTsumero ?? findTsumero(state, {maxPlies: 3, maxTimeMs: 20}));

  // Delegate Check & Tsumero defense hints to the strict 1/3/5-ply verified analyzeDefenseAssist
  // so 「ヒント / 受け手」 is 100% consistent with 「受け解説」 and never walks into a drop mate!
  if (inChk || tsumero?.isTsumero) {
    const assist = analyzeDefenseAssist(
      state,
      state.turn,
      existingAnalysis,
      72,
    );
    if (assist && assist.recommendations.length > 0) {
      const top = assist.recommendations[0];
      if (top.category === 'tsumero_nogare') {
        return {
          move: top.move,
          kind: 'TSUMERO_NOGARE',
          mateInPlies: top.counterThreatPlies,
          reason: top.reason,
        };
      }
      return {
        move: top.move,
        kind: inChk ? 'CHECK_DEFENSE' : 'TSUMERO_DEFENSE',
        mateInPlies: null,
        reason: top.reason,
      };
    }

    // If analyzeDefenseAssist already proved 0 true defenses (必至 / 逃れなし), skip redundant fallback
    if (!assist || assist.timedOut) {
      if (inChk) {
        const escapeMove = findCheckEscapeMove(state);
        if (escapeMove) {
          return {
            move: escapeMove,
            kind: 'CHECK_DEFENSE',
            mateInPlies: null,
            reason: describeMoveReason(
              state.board,
              state.hands,
              state.turn,
              escapeMove,
              'hint',
              {isDefendingThreat: true},
            ),
          };
        }
      } else if (tsumero?.isTsumero) {
        const defenseRes = findTsumeroDefenseMove(state, tsumero);
        if (defenseRes) {
          return {
            move: defenseRes.move,
            kind: defenseRes.isTsumeroNogare
              ? 'TSUMERO_NOGARE'
              : 'TSUMERO_DEFENSE',
            mateInPlies: defenseRes.isTsumeroNogare
              ? defenseRes.counterThreatPlies
              : null,
            reason: describeMoveReason(
              state.board,
              state.hands,
              state.turn,
              defenseRes.move,
              'hint',
              {
                isDefendingThreat: true,
                isCounterTsumero: defenseRes.isTsumeroNogare,
              },
            ),
          };
        }
      }
    }
  }

  const decision = chooseAIMove(state, 'intermediate', false, {
    knownAnalysis: existingAnalysis,
    engineOptions: DEFAULT_AI_ENGINE_OPTIONS,
    skipResignTracking: true,
  });
  const bestMove =
    decision.action === 'MOVE' && decision.move ? decision.move : null;
  if (!bestMove) {
    return {
      move: null,
      kind: 'STANDARD',
      mateInPlies: null,
      reason: null,
    };
  }

  const side = state.turn;
  const opp = oppositeSide(side);
  const applied = applyMoveRaw(state.board, state.hands, bestMove, side);
  const seeScore = evaluateMoveSEE(state.board, bestMove, side);

  // Detect if this general hint move actually creates a 必至 / 詰めろ so it receives an attack reason label
  let detectedAttackLevel: 'hisshi' | 'tsumero' | null = null;
  const oppKing = findKing(state.board, opp);
  const distToOpp = oppKing
    ? Math.max(
        Math.abs(bestMove.toRow - oppKing[0]),
        Math.abs(bestMove.toCol - oppKing[1]),
      )
    : 9;
  if (!isInCheck(applied.board, opp) && distToOpp <= 3) {
    const afterState: ShogiState = {
      ...state,
      board: applied.board,
      hands: applied.hands,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };
    const tsAfter = findTsumero(afterState, {
      maxPlies: 3,
      maxTimeMs: 5,
      maxNodes: 900,
    });
    if (tsAfter.isTsumero && tsAfter.threatMatePlies) {
      const hsAfter = findHisshi(afterState, tsAfter, {
        maxTimeMs: 7,
        maxPlies: 3,
        delayBudget: 1,
      });
      detectedAttackLevel = hsAfter.isHisshi ? 'hisshi' : 'tsumero';
    }
  }

  const reason = describeMoveReason(
    state.board,
    state.hands,
    side,
    bestMove,
    'hint',
    {
      attackLevel: detectedAttackLevel,
      seeScore,
      preApplied: {board: applied.board, hands: applied.hands},
    },
  );

  return {
    move: bestMove,
    kind: 'STANDARD',
    mateInPlies: null,
    reason,
  };
}
