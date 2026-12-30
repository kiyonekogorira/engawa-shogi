// 縁側将棋 AI モジュール: src/ai/defenseAssist.ts（shogiAI.ts から責務分離）
import {
  DEFAULT_AI_ENGINE_OPTIONS,
} from '../constants';
import {
  computeDefenseQualityScore,
  isPracticalTsumeroMove,
} from '../endgameAnalyzer';
import {
  Board,
  Hands,
  MateTsumeroAnalysis,
  ShogiMove,
  ShogiState,
  Side,
  TsumeroInfo,
  applyMoveRaw,
  createDefenseVerifyContext,
  describeMoveReason,
  filterSensibleMoves,
  findKing,
  findOnePlyMate,
  findTsumero,
  formatKifuNotation,
  getMoveKey as getDefenseMoveKey,
  getLegalMoves,
  hasAnyLegalMove,
  isInCheck,
  isSlidingCheckInterposition,
  oppositeSide,
  verifyDefenseMoveAgainstTsumero,
} from '../shogiEngine';
import {
  evaluatePosition,
  hasEnemyVerticalThreatOnCol,
} from './eval';


// ============================================================================
// TSUMERO / CHECK DEFENSE ASSIST (詰めろ受けアシスト)
// ============================================================================

export type DefenseSafetyKind = 'tsumero_nogare' | 'safe' | 'danger';


export type DefenseCategory =
  | 'tsumero_nogare'
  | 'soko_fu'
  | 'aigoma'
  | 'escape_king'
  | 'capture_attacker'
  | 'guard_drop'
  | 'guard_move';


export interface DefenseMoveInfo {
  move: ShogiMove;
  moveKey: string;
  safety: DefenseSafetyKind;
  category: DefenseCategory | null;
  categoryLabel: string;
  shortCategoryLabel: string;
  /** Concise Shogi-authentic reason (for failing × moves, strictly explains WHY it fails). */
  reason: string;
  /** Forced mate ply count the opponent achieves when safety === 'danger', else null. */
  matePlies?: 1 | 3 | 5 | null;
  /** True when this move failed specifically because it was a futile delaying check (無駄王手). */
  isFutileCheck?: boolean;
  counterThreatPlies: 1 | 3 | null;
  evalScore: number;
}


export interface DefenseFailureSample {
  move: ShogiMove;
  moveKey: string;
  kifuLabel: string;
  reason: string;
  matePlies: 1 | 3 | 5 | null;
  isFutileCheck: boolean;
}


export interface DefenseRecommendation {
  move: ShogiMove;
  moveKey: string;
  kifuLabel: string;
  category: DefenseCategory;
  categoryLabel: string;
  shortCategoryLabel: string;
  /** Concise Shogi-authentic one-phrase reason label explaining why this defensive move works. */
  reason: string;
  description: string;
  /** Explicit caution when this optional promotion move's sibling (成/不成) gets mated. */
  promotionVariantNote?: string | null;
  counterThreatPlies: 1 | 3 | null;
  evalScore: number;
}


export interface DefenseAssistResult {
  active: boolean;
  defenderSide: Side;
  triggerReason: 'CHECK' | 'TSUMERO' | 'HISSHI';
  /** Threatened forced-mate ply count (1 | 3 | 5) against defender, if known. */
  threatMatePlies: 1 | 3 | 5 | null;
  moveSafetyMap: Map<string, DefenseMoveInfo>;
  recommendations: DefenseRecommendation[];
  /** Up to 2 representative failing moves with accurate failure reasons when no safe defense exists. */
  failureSamples: DefenseFailureSample[];
  totalSafeMoves: number;
  totalCounterMoves: number;
  totalDangerMoves: number;
  /** Count of legal moves classified as danger specifically because they are futile checks (無駄王手). */
  futileCheckCount: number;
  timedOut: boolean;
  /** Phase 2 の予算上限（totalDeadline）到達により残余候補の検証を打ち切った場合 true */
  partialVerification?: boolean;
}


export function getDefenseCategoryLabels(category: DefenseCategory): {
  label: string;
  shortLabel: string;
  description: string;
} {
  switch (category) {
    case 'tsumero_nogare':
      return {
        label: '詰めろ逃れの詰めろ（攻防手）',
        shortLabel: '攻防手',
        description: '自玉の詰みを防ぎつつ相手玉へ詰めろを返します',
      };
    case 'soko_fu':
      return {
        label: '底歩の受け',
        shortLabel: '底歩の受け',
        description: '自陣最下段に歩を打って龍・飛・香の縦攻めを止めます',
      };
    case 'aigoma':
      return {
        label: '合駒の受け',
        shortLabel: '合駒の受け',
        description: '飛・龍・角・馬・香の王手筋に駒を挟んで遮断します',
      };
    case 'escape_king':
      return {
        label: '上部脱出・早逃げ',
        shortLabel: '上部脱出',
        description: '玉を広い上部や安全地帯へ逃がして詰み筋を外します',
      };
    case 'capture_attacker':
      return {
        label: '攻め駒取り',
        shortLabel: '攻め駒取り',
        description: '相手の攻め駒を清算して詰み筋を断ちます',
      };
    case 'guard_drop':
      return {
        label: '受けの駒打ち',
        shortLabel: '受け駒打ち',
        description: '持ち駒を急所に打って玉の守りを固めます',
      };
    case 'guard_move':
    default:
      return {
        label: '守り駒で受け',
        shortLabel: '守り駒',
        description: '盤上の守り駒を寄せて玉の守りを固めます',
      };
  }
}


function classifySafeDefenseCategory(
  board: Board,
  defenderSide: Side,
  move: ShogiMove,
  inCheck: boolean,
): DefenseCategory {
  if (move.pieceType === 'K') return 'escape_king';
  const ownKing = findKing(board, defenderSide);
  const distToOwnKing = ownKing
    ? Math.max(
        Math.abs(move.toRow - ownKing[0]),
        Math.abs(move.toCol - ownKing[1]),
      )
    : 9;
  if (move.captured) {
    if (
      inCheck ||
      distToOwnKing <= 3 ||
      move.captured.promoted ||
      move.captured.type === 'R' ||
      move.captured.type === 'B' ||
      move.captured.type === 'G' ||
      move.captured.type === 'S'
    ) {
      return 'capture_attacker';
    }
    return 'guard_move';
  }
  const backRank = defenderSide === 'SENTE' ? 8 : 0;
  if (inCheck && isSlidingCheckInterposition(board, defenderSide, move)) {
    return 'aigoma';
  }
  if (move.isDrop && move.pieceType === 'P' && move.toRow === backRank) {
    const kingRelRow = ownKing
      ? defenderSide === 'SENTE'
        ? ownKing[0]
        : 8 - ownKing[0]
      : 8;
    const nearCamp =
      ownKing !== null &&
      Math.abs(move.toCol - ownKing[1]) <= 3 &&
      kingRelRow >= 5;
    if (nearCamp || hasEnemyVerticalThreatOnCol(board, move.toCol, defenderSide)) {
      return 'soko_fu';
    }
    return 'guard_drop';
  }
  if (move.isDrop) return 'guard_drop';
  return 'guard_move';
}


/**
 * Strict, multi-stage Tsumero / Check / Hisshi Defense Assist analyzer (1手詰・3手詰・5手詰).
 * Runs ONCE per active turn or reviewed historical ply under 王手 / 詰めろ / 逃れ詰めろ / 必至
 * and caches O(1) move safety classifications + up to 3 categorized defensive recommendations.
 *
 * Zero-false-safe architecture (consistent with analyzeMateAndTsumero & Master AI up to 5手詰):
 * - Phase 1: Exhaustive, zero-pruning 1-ply mate check (`findOnePlyMate`) across 100% of legal
 *   moves (including ALL piece drops 金/銀/飛/角/桂/香 and board moves), instantly rejecting any
 *   move that allows a 1-ply drop/board mate.
 * - Phase 2: Generous 3-ply mate check (`maxNodes: 2600`) on all Phase 1 survivors. Timed-out
 *   moves are NEVER blindly classified as safe.
 * - Phase 3: Strict 5-ply mate verification (`maxNodes: 4800+`) guaranteed on ALL recommendation
 *   candidates (and on all remaining survivors within budget), immediately demoting any move
 *   that allows a 5-ply drop/board mate to `'danger'`.
 * - Phase 4: Counter-tsumero (`詰めろ逃れの詰めろ`) detection exclusively on 5-ply-verified moves.
 * - Phase 5: Exact Safe/Danger recount & explicit promotion-variant (`成`/`不成`) safety notes.
 */
export function analyzeDefenseAssist(
  state: ShogiState,
  defenderSide: Side,
  existingAnalysis?: MateTsumeroAnalysis | null,
  budgetMs = 60,
): DefenseAssistResult | null {
  if (state.resolution.type !== 'ONGOING' || state.turn !== defenderSide) {
    return null;
  }

  const rawLegalMoves = getLegalMoves(state.board, state.hands, defenderSide);
  if (rawLegalMoves.length === 0) {
    return null;
  }
  // Upgrade 2: Filter senseless unpromoted `飛・角・歩` moves from Defense Assist scanning & slots
  // while preserving Silver (`銀`), Knight (`桂`), and Lance (`香`) unpromoted options intact!
  const legalMoves = filterSensibleMoves(rawLegalMoves);

  const inChk = isInCheck(state.board, defenderSide);
  const isHisshi = Boolean(
    !inChk &&
      existingAnalysis?.hisshi?.isHisshi &&
      existingAnalysis.hisshi.defender === defenderSide,
  );
  const isTsumeroNogare = Boolean(
    !inChk &&
      existingAnalysis?.tsumeroNogare?.isTsumeroNogare &&
      existingAnalysis.tsumeroNogare.defender === defenderSide,
  );
  let fallbackTsumero: TsumeroInfo | null = null;
  let isTsumero = Boolean(
    !inChk &&
      (isHisshi ||
        isTsumeroNogare ||
        (existingAnalysis?.tsumero?.isTsumero &&
          existingAnalysis.tsumero.defender === defenderSide)),
  );

  if (!inChk && !isTsumero && !isHisshi && !existingAnalysis) {
    fallbackTsumero = findTsumero(state, {
      maxPlies: 3,
      maxTimeMs: 14,
      maxNodes: 2800,
    });
    if (fallbackTsumero.isTsumero && fallbackTsumero.defender === defenderSide) {
      isTsumero = true;
    }
  }

  if (!inChk && !isTsumero && !isHisshi) {
    return null;
  }

  let triggerReason: 'CHECK' | 'TSUMERO' | 'HISSHI' = inChk
    ? 'CHECK'
    : isHisshi
      ? 'HISSHI'
      : 'TSUMERO';

  const attacker = oppositeSide(defenderSide);
  const moveSafetyMap = new Map<string, DefenseMoveInfo>();

  const makeDangerInfo = (
    move: ShogiMove,
    moveKey: string,
    matePlies?: 1 | 3 | 5 | null,
    isFutileCheck = false,
    preApplied?: {board: Board; hands: Hands},
  ): DefenseMoveInfo => {
    const failureReason = describeMoveReason(
      state.board,
      state.hands,
      defenderSide,
      move,
      'defense',
      {
        isFailingDefense: true,
        failedMatePlies: matePlies ?? null,
        isFutileCheck,
        preApplied,
      },
    );
    return {
      move,
      moveKey,
      safety: 'danger',
      category: null,
      categoryLabel: failureReason,
      shortCategoryLabel: '次で詰み',
      reason: failureReason,
      matePlies: matePlies ?? null,
      isFutileCheck,
      counterThreatPlies: null,
      evalScore: -50000,
    };
  };

  const ownKing = findKing(state.board, defenderSide);
  const oppKing = findKing(state.board, attacker);
  const threatMove =
    existingAnalysis?.tsumero?.threatMove ?? fallbackTsumero?.threatMove;

  const ordered = legalMoves
    .map((move) => {
      let prio = 0;
      if (move.pieceType === 'K') prio += 420;
      if (
        threatMove &&
        move.toRow === threatMove.toRow &&
        move.toCol === threatMove.toCol
      ) {
        prio += 380;
      }
      if (
        threatMove &&
        !threatMove.isDrop &&
        threatMove.fromRow !== undefined &&
        threatMove.fromCol !== undefined &&
        move.toRow === threatMove.fromRow &&
        move.toCol === threatMove.fromCol
      ) {
        prio += 350;
      }
      let ownDist = 9;
      if (ownKing) {
        ownDist = Math.max(
          Math.abs(move.toRow - ownKing[0]),
          Math.abs(move.toCol - ownKing[1]),
        );
        if (move.captured && ownDist <= 2) prio += 310;
        if (ownDist <= 1) prio += 230;
        else if (ownDist <= 2) prio += 130;
        if (
          !move.isDrop &&
          move.fromRow !== undefined &&
          move.fromCol !== undefined
        ) {
          const fromDist = Math.max(
            Math.abs(move.fromRow - ownKing[0]),
            Math.abs(move.fromCol - ownKing[1]),
          );
          if (fromDist === 1) prio += 170;
        }
      }
      let oppDist = 9;
      if (oppKing) {
        oppDist = Math.max(
          Math.abs(move.toRow - oppKing[0]),
          Math.abs(move.toCol - oppKing[1]),
        );
        if (oppDist <= 2) prio += 160;
      }
      if (move.captured) {
        prio +=
          move.captured.promoted ||
          move.captured.type === 'R' ||
          move.captured.type === 'B' ||
          move.captured.type === 'G' ||
          move.captured.type === 'S'
            ? 260
            : 120;
      }
      if (move.promote) prio += 55;
      return {move, prio, ownDist, oppDist};
    })
    .sort((a, b) => b.prio - a.prio);

  const startMs = performance.now();
  const totalDeadline = startMs + budgetMs;
  // Hard cap protects frame smoothness even while strictly 5-ply & futile-check verifying candidates
  const hardVerifyBudgetMs = Math.max(budgetMs * 2.2, 130);
  const hardVerifyDeadline = startMs + hardVerifyBudgetMs;

  // Shared DefenseVerifyContext reuses the exact same 1->3->5 ply + 無駄王手 verification helper
  // and LRU cache as `findHisshi` so 戦況パネル, 棋譜バッジ & 受けアシスト NEVER disagree!
  const sharedVerifyCtx = createDefenseVerifyContext(
    hardVerifyBudgetMs,
    36000,
    threatMove,
  );

  const knownCounterMateKey =
    existingAnalysis?.immediateMate?.hasMate &&
    existingAnalysis.immediateMate.attacker === defenderSide &&
    existingAnalysis.immediateMate.firstMove
      ? getDefenseMoveKey(existingAnalysis.immediateMate.firstMove)
      : null;

  interface Pass1Item {
    move: ShogiMove;
    moveKey: string;
    nb: Board;
    nh: Hands;
    oppDist: number;
    givesCheck: boolean;
  }

  interface SafeCandidate {
    info: DefenseMoveInfo;
    nb: Board;
    nh: Hands;
    oppDist: number;
    givesCheck: boolean;
    verified3: boolean;
    checked5: boolean;
    verified5: boolean;
    isImmediateMateByDefender: boolean;
    /** Continuous real-Shogi defense quality score (`defenseQualityScore`) for strict within-tier ranking. */
    defenseQualityScore: number;
  }

  const pass1NonCheckSurvivors: Pass1Item[] = [];
  const pass1CheckMoves: Pass1Item[] = [];
  const verifiedSafeEntries: SafeCandidate[] = [];
  let timedOut = false;
  let partialVerification = false;

  const buildSafeInfo = (
    move: ShogiMove,
    moveKey: string,
    nb: Board,
    nh: Hands,
    givesCheck: boolean,
  ): {info: DefenseMoveInfo; defenseQualityScore: number} => {
    const cat = classifySafeDefenseCategory(
      state.board,
      defenderSide,
      move,
      inChk,
    );
    const catMeta = getDefenseCategoryLabels(cat);
    let resolvedLabel = catMeta.label;
    let resolvedShortLabel = catMeta.shortLabel;
    if (cat === 'escape_king') {
      if (inChk) {
        resolvedLabel = '玉を逃げて王手回避';
        resolvedShortLabel = '王手回避';
      } else {
        const fromRel =
          move.fromRow !== undefined
            ? defenderSide === 'SENTE'
              ? move.fromRow
              : 8 - move.fromRow
            : 8;
        const toRel =
          defenderSide === 'SENTE' ? move.toRow : 8 - move.toRow;
        if (toRel < fromRel) {
          resolvedLabel = '上部脱出・早逃げ';
          resolvedShortLabel = '上部脱出';
        } else {
          resolvedLabel = '早逃げの受け';
          resolvedShortLabel = '早逃げ';
        }
      }
    }
    const basePosEval = evaluatePosition(
      nb,
      nh,
      defenderSide,
      'intermediate',
      DEFAULT_AI_ENGINE_OPTIONS,
      attacker,
    );
    const quality = computeDefenseQualityScore(
      state.board,
      nb,
      nh,
      defenderSide,
      move,
      {
        basePositionEval: basePosEval,
        category: cat,
        givesCheck,
      },
    );

    const info: DefenseMoveInfo = {
      move,
      moveKey,
      safety: 'safe',
      category: cat,
      categoryLabel: resolvedLabel,
      shortCategoryLabel: resolvedShortLabel,
      reason: '',
      matePlies: null,
      counterThreatPlies: null,
      evalScore: quality.defenseQualityScore,
    };
    return {info, defenseQualityScore: quality.defenseQualityScore};
  };

  // ==========================================================================
  // PHASE 1: EXHAUSTIVE 1-PLY MATE & CHECK PARTITION (100% of legal moves)
  // ==========================================================================
  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    const move = item.move;
    const moveKey = getDefenseMoveKey(move);
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      move,
      defenderSide,
    );

    // 1. Immediate checkmate or known forced counter-mate against attacker is unconditionally safe!
    if (
      !hasAnyLegalMove(nb, nh, attacker, true) ||
      (knownCounterMateKey !== null && moveKey === knownCounterMateKey)
    ) {
      const catMeta = getDefenseCategoryLabels('tsumero_nogare');
      const isImm1 = !hasAnyLegalMove(nb, nh, attacker, true);
      const info: DefenseMoveInfo = {
        move,
        moveKey,
        safety: 'tsumero_nogare',
        category: 'tsumero_nogare',
        categoryLabel: catMeta.label,
        shortCategoryLabel: catMeta.shortLabel,
        reason: isImm1 ? '詰みを防ぎ逆転即詰み！' : '詰みを防ぎ逆転の詰み筋',
        matePlies: null,
        counterThreatPlies: isImm1 ? 1 : 3,
        evalScore: isImm1 ? 95000 : 92000,
      };
      moveSafetyMap.set(moveKey, info);
      verifiedSafeEntries.push({
        info,
        nb,
        nh,
        oppDist: item.oppDist,
        givesCheck: true,
        verified3: true,
        checked5: true,
        verified5: true,
        isImmediateMateByDefender: true,
        defenseQualityScore: info.evalScore,
      });
      continue;
    }

    const givesCheck = isInCheck(nb, attacker);
    if (givesCheck) {
      // Checking moves MUST go through `verifyDefenseMoveAgainstTsumero` (無駄王手 refutation!)
      pass1CheckMoves.push({
        move,
        moveKey,
        nb,
        nh,
        oppDist: item.oppDist,
        givesCheck: true,
      });
      continue;
    }

    // Non-checking move: exhaustive 1-ply mate check first (zero pruning, ALL drops included)
    if (findOnePlyMate(nb, nh, attacker)) {
      moveSafetyMap.set(
        moveKey,
        makeDangerInfo(move, moveKey, 1, false, {board: nb, hands: nh}),
      );
      continue;
    }

    pass1NonCheckSurvivors.push({
      move,
      moveKey,
      nb,
      nh,
      oppDist: item.oppDist,
      givesCheck: false,
    });
  }

  // ==========================================================================
  // PHASE 2: STRICT 1->3->5 PLY VERIFICATION ON NON-CHECK SURVIVORS (via shared helper)
  // ==========================================================================
  const categoryPriority: DefenseCategory[] = [
    'tsumero_nogare',
    'soko_fu',
    'aigoma',
    'escape_king',
    'capture_attacker',
    'guard_drop',
    'guard_move',
  ];
  const moveSquareSig = (m: ShogiMove) =>
    m.isDrop
      ? `D:${m.pieceType}:${m.toRow},${m.toCol}`
      : `M:${m.fromRow},${m.fromCol}:${m.toRow},${m.toCol}`;

  const distinctVerified5Sigs = new Set<string>(
    verifiedSafeEntries.map((e) => moveSquareSig(e.info.move)),
  );

  // First pre-score non-check survivors by continuous `defenseQualityScore` so the best
  // real-Shogi defenses (e.g. `▲３七同桂`, `▲３七同銀`) are ALWAYS verified FIRST!
  const nonCheckScored = pass1NonCheckSurvivors.map((item) => {
    const built = buildSafeInfo(
      item.move,
      item.moveKey,
      item.nb,
      item.nh,
      false,
    );
    return {
      item,
      info: built.info,
      defenseQualityScore: built.defenseQualityScore,
    };
  });
  nonCheckScored.sort((a, b) => b.defenseQualityScore - a.defenseQualityScore);

  const nonCheckOrder: typeof nonCheckScored = [];
  const queuedKeys = new Set<string>();
  const topQualitySlice = nonCheckScored.slice(0, 6);
  for (const c of topQualitySlice) {
    nonCheckOrder.push(c);
    queuedKeys.add(c.item.moveKey);
  }
  for (const cat of categoryPriority) {
    const match = nonCheckScored.find(
      (c) => c.info.category === cat && !queuedKeys.has(c.item.moveKey),
    );
    if (match) {
      nonCheckOrder.push(match);
      queuedKeys.add(match.item.moveKey);
    }
  }
  const nearOpp = nonCheckScored
    .filter((c) => !queuedKeys.has(c.item.moveKey) && c.item.oppDist <= 2)
    .slice(0, 4);
  for (const c of nearOpp) {
    nonCheckOrder.push(c);
    queuedKeys.add(c.item.moveKey);
  }
  for (const c of nonCheckScored) {
    if (!queuedKeys.has(c.item.moveKey)) {
      nonCheckOrder.push(c);
      queuedKeys.add(c.item.moveKey);
    }
  }

  for (let i = 0; i < nonCheckOrder.length; i++) {
    const {item, info, defenseQualityScore} = nonCheckOrder[i];
    const now = performance.now();
    const needMoreRecs = distinctVerified5Sigs.size < 3;

    if (now > hardVerifyDeadline) {
      timedOut = true;
      break;
    }
    if (!needMoreRecs && now > totalDeadline) {
      partialVerification = true;
      break;
    }

    const ver = verifyDefenseMoveAgainstTsumero(
      state.board,
      state.hands,
      defenderSide,
      item.move,
      {
        mateDepth: 5,
        delayBudget: 2,
        hintThreatMove: threatMove,
        preApplied: {board: item.nb, hands: item.nh},
        ctx: sharedVerifyCtx,
      },
    );

    if (!ver.isTrueDefense) {
      moveSafetyMap.set(
        item.moveKey,
        makeDangerInfo(item.move, item.moveKey, ver.matePlies, false, {
          board: item.nb,
          hands: item.nh,
        }),
      );
      continue;
    }

    if (ver.timedOut) {
      timedOut = true;
      // Never blindly mark an unverified timed-out move as safe!
      continue;
    }

    moveSafetyMap.set(item.moveKey, info);
    verifiedSafeEntries.push({
      info,
      nb: item.nb,
      nh: item.nh,
      oppDist: item.oppDist,
      givesCheck: false,
      verified3: true,
      checked5: true,
      verified5: true,
      isImmediateMateByDefender: false,
      defenseQualityScore,
    });
    distinctVerified5Sigs.add(moveSquareSig(item.move));
  }

  // ==========================================================================
  // PHASE 3: AUTHENTIC FUTILE-CHECK (無駄王手) VERIFICATION ON ALL CHECKING MOVES
  // ==========================================================================
  for (let i = 0; i < pass1CheckMoves.length; i++) {
    const item = pass1CheckMoves[i];
    const now = performance.now();
    if (now > hardVerifyDeadline) {
      timedOut = true;
      break;
    }

    const ver = verifyDefenseMoveAgainstTsumero(
      state.board,
      state.hands,
      defenderSide,
      item.move,
      {
        mateDepth: 5,
        delayBudget: 2,
        hintThreatMove: threatMove,
        preApplied: {board: item.nb, hands: item.nh},
        ctx: sharedVerifyCtx,
      },
    );

    if (!ver.isTrueDefense) {
      moveSafetyMap.set(
        item.moveKey,
        makeDangerInfo(
          item.move,
          item.moveKey,
          ver.matePlies,
          ver.isFutileCheck,
          {board: item.nb, hands: item.nh},
        ),
      );
      continue;
    }

    if (ver.timedOut) {
      timedOut = true;
      continue;
    }

    if (ver.isCounterMate) {
      const catMeta = getDefenseCategoryLabels('tsumero_nogare');
      const counterInfo: DefenseMoveInfo = {
        move: item.move,
        moveKey: item.moveKey,
        safety: 'tsumero_nogare',
        category: 'tsumero_nogare',
        categoryLabel: catMeta.label,
        shortCategoryLabel: catMeta.shortLabel,
        reason: '詰みを防ぎ逆転の詰み筋',
        matePlies: null,
        counterThreatPlies: 3,
        evalScore: 91000,
      };
      moveSafetyMap.set(item.moveKey, counterInfo);
      verifiedSafeEntries.push({
        info: counterInfo,
        nb: item.nb,
        nh: item.nh,
        oppDist: item.oppDist,
        givesCheck: true,
        verified3: true,
        checked5: true,
        verified5: true,
        isImmediateMateByDefender: true,
        defenseQualityScore: counterInfo.evalScore,
      });
      distinctVerified5Sigs.add(moveSquareSig(item.move));
    } else {
      const builtChk = buildSafeInfo(
        item.move,
        item.moveKey,
        item.nb,
        item.nh,
        true,
      );
      moveSafetyMap.set(item.moveKey, builtChk.info);
      verifiedSafeEntries.push({
        info: builtChk.info,
        nb: item.nb,
        nh: item.nh,
        oppDist: item.oppDist,
        givesCheck: true,
        verified3: true,
        checked5: true,
        verified5: true,
        isImmediateMateByDefender: false,
        defenseQualityScore: builtChk.defenseQualityScore,
      });
      distinctVerified5Sigs.add(moveSquareSig(item.move));
    }
  }

  // ==========================================================================
  // PHASE 4: COUNTER-TSUMERO (詰めろ逃れの詰めろ) ON 5-PLY-VERIFIED SAFE MOVES ONLY
  // ==========================================================================
  const nogareDeadline = Math.max(totalDeadline, performance.now() + 10);
  if (verifiedSafeEntries.length > 0 && performance.now() < nogareDeadline) {
    const counterCandidates = verifiedSafeEntries
      .filter((e) => e.info.safety !== 'tsumero_nogare' && !e.givesCheck)
      .sort((a, b) => {
        const aScore = (a.oppDist <= 2 ? 420 : 0) + a.info.evalScore;
        const bScore = (b.oppDist <= 2 ? 420 : 0) + b.info.evalScore;
        return bScore - aScore;
      })
      .slice(0, 8);

    const nogareMeta = getDefenseCategoryLabels('tsumero_nogare');
    for (const entry of counterCandidates) {
      const rem = nogareDeadline - performance.now();
      if (rem <= 1.2) break;

      const afterState: ShogiState = {
        ...state,
        board: entry.nb,
        hands: entry.nh,
        turn: attacker,
        resolution: {type: 'ONGOING'},
      };
      const counterTs = findTsumero(afterState, {
        maxPlies: 3,
        maxTimeMs: Math.min(3.5, rem),
        maxNodes: 700,
      });
      if (
        counterTs.isTsumero &&
        counterTs.threatMatePlies &&
        isPracticalTsumeroMove(
          state.board,
          state.hands,
          defenderSide,
          entry.info.move,
          entry.nb,
          entry.nh,
          3,
          {
            skipSelfMateCheck: true,
            budgetMs: Math.min(3.0, Math.max(1.2, nogareDeadline - performance.now())),
            mode: 'tsumero',
          },
        )
      ) {
        entry.info.safety = 'tsumero_nogare';
        entry.info.category = 'tsumero_nogare';
        entry.info.categoryLabel = nogareMeta.label;
        entry.info.shortCategoryLabel = nogareMeta.shortLabel;
        entry.info.counterThreatPlies = counterTs.threatMatePlies;
        const counterBonus = counterTs.threatMatePlies === 1 ? 650 : 480;
        entry.info.evalScore += counterBonus;
        entry.defenseQualityScore += counterBonus;
        moveSafetyMap.set(entry.info.moveKey, entry.info);
      }
    }
  }

  // ==========================================================================
  // PHASE 5: EXACT SAFE/DANGER RECOUNT, TRUE 必至 & RECOMMENDATION SELECTION
  // ==========================================================================
  let totalSafeMoves = 0;
  let totalCounterMoves = 0;
  let totalDangerMoves = 0;
  let futileCheckCount = 0;
  for (const info of moveSafetyMap.values()) {
    if (info.safety === 'danger') {
      totalDangerMoves += 1;
      if (info.isFutileCheck) {
        futileCheckCount += 1;
      }
    } else {
      totalSafeMoves += 1;
      if (info.safety === 'tsumero_nogare') {
        totalCounterMoves += 1;
      }
    }
  }

  // Single Source of Truth for 必至 vs 詰めろ:
  // If 0 true defenses exist after excluding futile delaying checks -> HISSHI;
  // if >= 1 verified true defense exists -> TSUMERO (not HISSHI)!
  if (!inChk) {
    triggerReason = totalSafeMoves === 0 ? 'HISSHI' : 'TSUMERO';
  }

  // Only recommend moves that passed strict 5-ply verification (`verifiedSafeEntries`).
  // Keep strict tier order (`★ 逆転の攻防` > `○ 防げる手` > `× 次で詰む手`),
  // and within each tier sort strictly by continuous `defenseQualityScore` descending
  // so top-3 recommendations reflect true Shogi defensive intuition (e.g. `▲３七同桂` #1,
  // `▲３七同銀` #2, strictly above Pawn-losing `▲３六歩打` and Gold-losing `▲２八金`).
  const sortedVerified = [...verifiedSafeEntries].sort((a, b) => {
    if (a.verified5 !== b.verified5) return a.verified5 ? -1 : 1;
    if (
      a.info.safety === 'tsumero_nogare' &&
      b.info.safety !== 'tsumero_nogare'
    ) {
      return -1;
    }
    if (
      b.info.safety === 'tsumero_nogare' &&
      a.info.safety !== 'tsumero_nogare'
    ) {
      return 1;
    }
    return b.defenseQualityScore - a.defenseQualityScore;
  });

  const picked: DefenseMoveInfo[] = [];
  const pickedKeys = new Set<string>();
  const pickedSquareSig = new Set<string>();

  for (const entry of sortedVerified) {
    if (picked.length >= 3) break;
    if (pickedKeys.has(entry.info.moveKey)) continue;
    const sig = moveSquareSig(entry.info.move);
    if (pickedSquareSig.has(sig)) continue;
    picked.push(entry.info);
    pickedKeys.add(entry.info.moveKey);
    pickedSquareSig.add(sig);
  }

  const verifiedByKey = new Map<string, SafeCandidate>();
  for (const entry of verifiedSafeEntries) {
    verifiedByKey.set(entry.info.moveKey, entry);
  }

  const recommendations: DefenseRecommendation[] = picked.map((info) => {
    const cat = info.category ?? 'guard_move';
    const meta = getDefenseCategoryLabels(cat);
    const matchedEntry = verifiedByKey.get(info.moveKey);

    // Check optional promotion sibling (成 vs 不成) so player never clicks the mating variant!
    let promotionVariantNote: string | null = null;
    if (!info.move.isDrop && info.move.couldPromote) {
      const siblingKey = getDefenseMoveKey({
        ...info.move,
        promote: !info.move.promote,
      });
      const siblingInfo = moveSafetyMap.get(siblingKey);
      if (siblingInfo && siblingInfo.safety === 'danger') {
        promotionVariantNote = info.move.promote
          ? '「成」のみ安全（不成は詰み）'
          : '「不成」のみ安全（成は詰み）';
      }
    }

    const isCounterMate = Boolean(matchedEntry?.isImmediateMateByDefender);
    const reason = describeMoveReason(
      state.board,
      state.hands,
      defenderSide,
      info.move,
      'defense',
      {
        isCounterTsumero: cat === 'tsumero_nogare',
        isCounterMate,
        preApplied: matchedEntry
          ? {board: matchedEntry.nb, hands: matchedEntry.nh}
          : undefined,
      },
    );
    info.reason = reason;

    const baseDesc =
      isCounterMate && info.counterThreatPlies
        ? `自玉の詰みを防ぎつつ相手玉を${info.counterThreatPlies}手詰で逆転勝利`
        : cat === 'tsumero_nogare' && info.counterThreatPlies
          ? `自玉の詰みを防ぎつつ相手玉へ次${info.counterThreatPlies}手詰の詰めろ返し`
          : meta.description;

    return {
      move: info.move,
      moveKey: info.moveKey,
      kifuLabel: formatKifuNotation(state, info.move, defenderSide),
      category: cat,
      categoryLabel: info.categoryLabel,
      shortCategoryLabel: info.shortCategoryLabel,
      reason,
      description: promotionVariantNote
        ? `${baseDesc}（${promotionVariantNote}）`
        : baseDesc,
      promotionVariantNote,
      counterThreatPlies: info.counterThreatPlies,
      evalScore: info.evalScore,
    };
  });

  // Compute threatened mate ply depth for accurate Defense Assist headers
  let threatMatePlies: 1 | 3 | 5 | null = null;
  if (inChk) {
    if (totalSafeMoves === 0) {
      let maxDangerPlies: 1 | 3 | 5 | null = null;
      for (const info of moveSafetyMap.values()) {
        if (info.safety === 'danger' && info.matePlies) {
          if (maxDangerPlies === null || info.matePlies > maxDangerPlies) {
            maxDangerPlies = info.matePlies;
          }
        }
      }
      threatMatePlies = maxDangerPlies;
    }
  } else {
    const rawPlies =
      existingAnalysis?.hisshi?.threatMatePlies ??
      existingAnalysis?.tsumero?.threatMatePlies ??
      fallbackTsumero?.threatMatePlies ??
      null;
    threatMatePlies =
      rawPlies === 1 || rawPlies === 3 ? rawPlies : null;
  }

  // Collect up to 2 representative failing moves when no safe defense exists (受けなし)
  // so players see accurate, Shogi-authentic failure reasons instead of guessing why moves fail
  const failureSamples: DefenseFailureSample[] = [];
  if (totalSafeMoves === 0 && totalDangerMoves > 0) {
    const seenFailSig = new Set<string>();
    const dangerOrdered: DefenseMoveInfo[] = [];
    for (const item of ordered) {
      const mKey = getDefenseMoveKey(item.move);
      const info = moveSafetyMap.get(mKey);
      if (!info || info.safety !== 'danger') continue;
      const sig = moveSquareSig(info.move);
      if (seenFailSig.has(sig)) continue;
      seenFailSig.add(sig);
      dangerOrdered.push(info);
      if (dangerOrdered.length >= 6) break;
    }
    // Prioritize showing a futile check example if one exists, plus the most intuitive King/capture/block attempt
    const futileFirst = dangerOrdered.find((d) => d.isFutileCheck);
    const nonFutileFirst = dangerOrdered.find((d) => !d.isFutileCheck);
    const chosen: DefenseMoveInfo[] = [];
    if (nonFutileFirst) chosen.push(nonFutileFirst);
    if (futileFirst && chosen.length < 2) chosen.push(futileFirst);
    for (const d of dangerOrdered) {
      if (chosen.length >= 2) break;
      if (!chosen.includes(d)) chosen.push(d);
    }
    for (const d of chosen) {
      failureSamples.push({
        move: d.move,
        moveKey: d.moveKey,
        kifuLabel: formatKifuNotation(state, d.move, defenderSide),
        reason: d.reason,
        matePlies: d.matePlies ?? null,
        isFutileCheck: Boolean(d.isFutileCheck),
      });
    }
  }

  return {
    active: true,
    defenderSide,
    triggerReason,
    threatMatePlies,
    moveSafetyMap,
    recommendations,
    failureSamples,
    totalSafeMoves,
    totalCounterMoves,
    totalDangerMoves,
    futileCheckCount,
    timedOut,
    partialVerification,
  };
}
