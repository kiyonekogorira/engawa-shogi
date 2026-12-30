// 縁側将棋 AI モジュール: src/ai/guards.ts（shogiAI.ts から責務分離）
import {
  AIEngineOptions,
  AIStyle,
  AITacticalFocus,
  AIThinkingMode,
  DEFAULT_AI_ENGINE_OPTIONS,
  Difficulty,
  THINKING_MODE_PROFILE,
} from '../constants';
import {
  AttackAssistResult,
  AttackCandidate,
  PositionEndgameAnalysis,
  SharedDefenseCandidate,
  analyzeAttackAssist,
  analyzeEndgamePosition,
  findBoundedSevenPlyMate,
  findPracticalNitesuki,
  isPracticalTsumeroMove,
  shouldTriggerSevenPlyMate,
} from '../endgameAnalyzer';
import {
  lookupOpeningBookMove,
  shouldExitOpeningBook,
} from '../openingBook';
import {
  PieceMaximConfig,
} from '../pieceMaxims';
import {
  AdoptedProposalInfo,
  BasePieceType,
  Board,
  HAND_ORDER,
  Hands,
  MateAnalysis,
  MateTsumeroAnalysis,
  ShogiMove,
  ShogiState,
  Side,
  TsumeroInfo,
  applyMoveRaw,
  computePositionKey,
  countKingSafeEscapes,
  createDefenseVerifyContext,
  evaluateMoveSEE,
  evaluateNyugyoku,
  evaluateStandingPieceVulnerability,
  findCheapestAttackerPacked,
  findForcedMate,
  findHisshi,
  findKing,
  findOnePlyMate,
  findTsumero,
  generateEvasionMoves,
  getBoardValue,
  getCaptureValue,
  getMoveKey as getDefenseMoveKey,
  getLegalMoves,
  hasAnyLegalMove,
  inBounds,
  isInCheck,
  isInPromotionZone,
  isSquareAttackedBy,
  oppositeSide,
  verifyDefenseMoveAgainstTsumero,
} from '../shogiEngine';
import {
  analyzeDefenseAssist,
} from './defenseAssist';
import type {
  DefenseAssistResult,
  DefenseMoveInfo,
} from './defenseAssist';
import {
  DIAG_DIRS,
  ORTHO_DIRS,
  RESIGN_REASON_DEFICIT,
  RESIGN_REASON_HISSHI,
  RESIGN_REASON_MATE,
  ageHistory,
  checkAchievesConcreteValue,
  clampNumber,
  collectPieceAutonomyLmrExemptKeys,
  collectThreatenedMajorRescueMoves,
  computeCounterCaptureGainAfterOppCapture,
  computeDynamicTimeAllocation,
  computeEnhancedStandingSee,
  computeSituationalContext,
  countEnemyPiecesNearKing,
  countMajorKingRingControl,
  countPieceKingRingAttacks,
  countSquareDefenders,
  createHistoryTable,
  estimateBoardRealityPhase,
  evaluateCheckEvasionBlunderThreat,
  evaluateDropTesuji,
  evaluateKingRingPressure,
  evaluatePosition,
  evaluateUnprovokedBottomPawnDropRestraint,
  findMatchingLegalMove,
  findThreatenedHighValueSquares,
  getMaxOnBoardKnightLanceThreatVerified,
  getMaxPieceSeeThreat,
  getMaxPieceSeeThreatVerified,
  getSearchSchedule,
  getVerifiedSquareRecaptureThreat,
  hasEnemyThreatNearOwnKing,
  hasFriendlyMajorSupport,
  hasVerifiedKingCrisisFromAnalysis,
  isCoordinatedAttackPiece,
  isPromotedSmallPiece,
  majorGuardsKingVicinity,
  moveGivesDirectCheck,
  scoreMoveForOrdering,
  yieldToMain,
} from './eval';
import type {
  SituationalContext,
} from './eval';
import {
  aiResignHopelessCounters,
  analyzeOwnKingDefensiveMap,
  applyKingCommanderRootAutonomy,
  applySoftPrefWithCombinedCap,
  blocksEnemySliderIntoOwnCamp,
  buildAltCandidateNoteJa,
  buildFallbackAdoptedProposal,
  collectKingCommanderCrisisLmrExemptKeys,
  computeKingCommanderDirective,
  computeUnifiedKingCrisisStatus,
  countAdjacentKingGuardsSimple,
  countRecentPieceSquareVisits,
  detectImminentCampCrisis,
  enforceStyleAutonomyPawnCap,
  finalizeRecordedDecision,
  generateAutonomousPieceProposals,
  getRecentSidePawnDrops,
  getRecentSidePieceMoves,
  isTatakiOrTsugiPawnMove,
  pawnDropLuresCapturerOffDefense,
  recentPositionHashBuffer,
  resetAIResignCounters,
  resolveAdoptedProposalForMove,
  syncRecentPieceHistory,
} from './kingCommander';
import type {
  KingCommanderDirective,
  PieceProposalPlan,
} from './kingCommander';
import {
  basicAlphaBeta,
  enhancedAlphaBeta,
} from './search';
import type {
  SearchContext,
} from './search';
import {
  DEFENSE_BLUNDER_THRESHOLD,
  FREE_PAWN_SEE_THRESHOLD,
  GOLD_SILVER_HANG_THRESHOLD,
  MAJOR_HANG_THRESHOLD,
  MATE_BOUND,
  MATE_SCORE,
  MATE_SCORE_GUARD,
  MAX_STYLE_PAWN_LAG,
  MINOR_KL_HANG_THRESHOLD,
  NEAR_EQUAL_STYLE_GATE,
  NULL_MOVE_MAJOR_THRESHOLD,
  PIECE_AUTONOMY_BEGINNER_EQUAL_BAND,
  PIECE_AUTONOMY_EQUAL_BAND,
  TACTICAL_BIAS_WEIGHTS,
  TINY_SEE_TOLERANCE,
  combineHash,
  computeFastHashPair,
  computePureStyleDelta,
  computeStyledTsumeroBonus,
  createEmptySafetyGateStats,
  evaluateSymmetric,
  filterSensibleAiMoves,
  getTTGeneration,
  getTTProfileId,
  isCommanderThinkingMode,
  isPieceAutonomyThinkingMode,
  prepareTTForSearch,
  resolveAIOptions,
  setLastSafetyGateStats,
  setLastSearchStats,
  storeTT,
  ttTables,
  type SafetyGateStats,
} from './tt';


export type ResignReasonCode =
  | 'hisshi_no_defense'
  | 'mate_no_defense'
  | 'hopeless_deficit';


export interface ResignSquare {
  row: number;
  col: number;
}


export type ResignHighlightType =
  | 'enemy_infiltrated_majors'
  | 'major_balance'
  | 'minor_loss'
  | 'king_exposure'
  | 'no_attack_targets'
  | 'threat_zone';


export interface ResignEvidenceChip {
  id: string;
  label: string;
  highlightType: ResignHighlightType;
  squares: ResignSquare[];
  highlightHandSides?: {side: Side; pieces: Exclude<BasePieceType, 'K'>[]}[];
}


export interface ResignTurningPoint {
  moveNumber: number;
  kifuText: string;
  reasonLabel: string;
  displayText: string;
}


export interface ResignReasonInfo {
  code: ResignReasonCode;
  shortLabel: string;
  detail: string;
  /** Concise 1-line Shogi-language diagnosis (ZERO numeric eval scores). */
  summaryLine?: string;
  /** Dignified Engawa-style single-sentence remark (ZERO numeric eval scores). */
  quoteLine?: string;
  /** Interactive evidence chips highlighting exact board squares / Komadai pieces. */
  chips?: ResignEvidenceChip[];
  /** Up to 2-3 historical turning-point plies extracted from the actual move history. */
  turningPoints?: ResignTurningPoint[];
}


export interface AutonomousMateDiscovery {
  /** Exact forced-mate ply count discovered autonomously by the AI's own search. */
  matePlies: number;
  /** Previous forced-mate ply count from sharedAnalysis, or null when sharedAnalysis saw no mate. */
  previousMatePlies: number | null;
  /** 'shorter_mate' when AI found a strictly faster mate; 'new_mate' when AI found a mate missed by sharedAnalysis. */
  kind: 'shorter_mate' | 'new_mate';
}


export interface AIDecision {
  action: 'MOVE' | 'NYUGYOKU' | 'RESIGN';
  move?: ShogiMove;
  /** Actual adopted autonomous piece-cooperation proposal for the chosen move (king_commander mode). */
  adoptedProposal?: AdoptedProposalInfo;
  /** Populated whenever the AI's own search autonomously finds a strictly shorter or brand-new forced mate. */
  autonomousMateDiscovery?: AutonomousMateDiscovery;
  /** Side-to-move's root alpha-beta evaluation in centipawn-like points. */
  evalScore?: number;
  /** Recommended graceful resignation flag (strictly non-premature, respects 1–3 move mate finishes). */
  shouldResign?: boolean;
  /** Structured resignation reason populated whenever `shouldResign` is true (or `action === 'RESIGN'`). */
  resignReason?: ResignReasonInfo;
}


export interface ChooseAIMoveOptions {
  /** Cached forced-mate analysis for the current position (e.g., from real-time banner / auto-pause). */
  knownMate?: MateAnalysis | null;
  /** Cached combined mate/tsumero analysis for the current position. */
  knownAnalysis?: MateTsumeroAnalysis | null;
  /** Single-brain unified tactical analysis from `endgameAnalyzer.ts` shared with UI Status Cards, Assist & Kifu. */
  sharedAnalysis?: PositionEndgameAnalysis | null;
  /** Pre-computed active-turn Attack Assist candidates (optional; also read from `sharedAnalysis`). */
  sharedAttackAssist?: AttackAssistResult | null;
  /** Pre-computed active-turn Defense Assist result (optional; also read from `sharedAnalysis`). */
  sharedDefenseAssist?: DefenseAssistResult | null;
  /** Configurable AI engine options (opening book, enhanced search, endgame specialty, style, think mode). */
  engineOptions?: Partial<AIEngineOptions>;
  /** Optional user-customized Piece Wisdom Book (`駒の知恵帳`) config (never enters TT or `evaluateSymmetric()`). */
  maximConfig?: PieceMaximConfig | null;
  /** Cancellation predicate checked across async time-sliced yields & search nodes. */
  isCancelled?: () => boolean;
  /** Recent moves from Kifu history (optional; falls back cleanly to `state.kifu`). */
  recentMoves?: ShogiMove[];
  /** Immediately preceding move played by the AI side to move (optional; falls back cleanly to `state.kifu`). */
  lastOwnMove?: ShogiMove | null;
  /** Recent board+hands+turn position keys (last 20–24 plies) for stagnation & repetition avoidance. */
  recentPositionKeys?: string[];
  /** When true (e.g. Hint generation), do not mutate the per-side resignation counter. */
  skipResignTracking?: boolean;
  /** When true (e.g. continuation preview), do not mutate global piece/drop/position history buffers. */
  skipHistoryRecording?: boolean;
}


/**
 * Extracts structured, safest-first `★ 逆転の攻防` and `○ 安全な受け` candidate arrays
 * from a `DefenseAssistResult` so they can be embedded cleanly onto `PositionEndgameAnalysis`.
 */
export function extractSharedDefenseCandidates(
  assist: DefenseAssistResult | null | undefined,
): {
  active: boolean;
  totalSafeMoves: number;
  threatMatePlies: number | null;
  counterAttackDefenseMoves: SharedDefenseCandidate[];
  safeDefenseMoves: SharedDefenseCandidate[];
} | null {
  if (!assist || !assist.active) return null;
  const counterAttackDefenseMoves: SharedDefenseCandidate[] = [];
  const safeDefenseMoves: SharedDefenseCandidate[] = [];

  for (const info of assist.moveSafetyMap.values()) {
    if (info.safety === 'tsumero_nogare') {
      counterAttackDefenseMoves.push({
        move: info.move,
        moveKey: info.moveKey,
        safety: 'tsumero_nogare',
        category: info.category,
        evalScore: info.evalScore,
        counterThreatPlies: info.counterThreatPlies,
      });
    } else if (info.safety === 'safe') {
      safeDefenseMoves.push({
        move: info.move,
        moveKey: info.moveKey,
        safety: 'safe',
        category: info.category,
        evalScore: info.evalScore,
        counterThreatPlies: null,
      });
    }
  }

  counterAttackDefenseMoves.sort((a, b) => b.evalScore - a.evalScore);
  safeDefenseMoves.sort((a, b) => b.evalScore - a.evalScore);

  return {
    active: true,
    totalSafeMoves: assist.totalSafeMoves,
    threatMatePlies: assist.threatMatePlies,
    counterAttackDefenseMoves,
    safeDefenseMoves,
  };
}


/**
 * 同期版（chooseAIMove）・非同期版（chooseAIMoveAsync）で完全共通の
 * ルート後処理パイプライン：
 *   1. rawSearchScore / bestNonMateSearchScore の記録
 *   2. styleDelta (±45) の付与（TTの外側）
 *   3. king_commander / piece_autonomy 調停 (±55、互角帯ゲート 40cp / 初級65cp)
 *   4. enforceStyleAutonomyPawnCap (合算上限 ±95)
 *   5. pendingCheckBonus の上限付き適用
 *
 * 今後の思考方式追加・調整を1箇所に集約し、同期／非同期の二重修正バグを防ぐ。
 */
function applyRootStyleAndAutonomyPipeline(
  state: ShogiState,
  scoredInput: RootScoredMove[],
  bestNonMateSearchScore: number,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  situational: SituationalContext,
  isCommander: boolean,
  commanderDirective: KingCommanderDirective | null,
  pieceProposalPlan: PieceProposalPlan | null,
  options?: ChooseAIMoveOptions,
): RootScoredMove[] {
  const side = state.turn;
  const opp = oppositeSide(side);
  let scored = scoredInput;

  const isUnverifiedFailLow = (e: RootScoredMove) =>
    Boolean(e.isFailLow) &&
    !e.isSeeBlunder &&
    !e.sharedHisshi &&
    !e.createdTsumero;

  // Pure, clamped style & positional tie-breakers ([-45, +45], strictly OUTSIDE persistent TT!)
  if (
    engineOpts.useEndgameSpecialty &&
    (engineOpts.style !== 'balanced' ||
      engineOpts.defenseTactic !== 'auto' ||
      engineOpts.tacticalBias !== 'balanced' ||
      isCommander ||
      situational.gear !== 'neutral')
  ) {
    const styleLimit = Math.min(scored.length, 20);
    for (let i = 0; i < styleLimit; i++) {
      const entry = scored[i];
      if (
        entry.isFailLow ||
        Math.abs(entry.score) > MATE_SCORE_GUARD ||
        entry.isSeeBlunder
      ) {
        continue;
      }
      if (
        bestNonMateSearchScore > -MATE_SCORE_GUARD &&
        bestNonMateSearchScore - (entry.rawSearchScore ?? entry.score) >
          NEAR_EQUAL_STYLE_GATE
      ) {
        continue;
      }
      const {board: sb, hands: sh} = applyMoveRaw(
        state.board,
        state.hands,
        entry.move,
        side,
      );
      const styleDelta = computePureStyleDelta(
        sb,
        sh,
        side,
        opp,
        difficulty,
        engineOpts,
        situational,
        state.moveCount + 1,
        commanderDirective,
      );
      entry.stylePrefDelta = styleDelta;
      entry.score = (entry.rawSearchScore ?? entry.score) + styleDelta;
    }
    scored.sort((a, b) => {
      if (
        !a.isSeeBlunder &&
        !b.isSeeBlunder &&
        !a.sharedHisshi &&
        !b.sharedHisshi &&
        !a.createdTsumero &&
        !b.createdTsumero
      ) {
        const failDiff =
          (isUnverifiedFailLow(a) ? 1 : 0) - (isUnverifiedFailLow(b) ? 1 : 0);
        if (failDiff !== 0) return failDiff;
      }
      return b.score - a.score;
    });
  }

  const autonomyEqualBand =
    difficulty === 'beginner'
      ? PIECE_AUTONOMY_BEGINNER_EQUAL_BAND
      : PIECE_AUTONOMY_EQUAL_BAND;

  // `king_commander` / `piece_autonomy` root autonomy tie-breaker ([-55, +55], combined [-95, +95]) — strictly BEFORE safety & free-capture guards!
  if (isCommander && commanderDirective) {
    scored = applyKingCommanderRootAutonomy(
      state,
      scored,
      commanderDirective,
      {...options, engineOptions: engineOpts},
      pieceProposalPlan,
      autonomyEqualBand,
    );
  }
  enforceStyleAutonomyPawnCap(
    scored,
    bestNonMateSearchScore,
    engineOpts.thinkingMode === 'piece_autonomy'
      ? autonomyEqualBand
      : MAX_STYLE_PAWN_LAG,
  );
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (e.pendingCheckBonus && e.pendingCheckBonus > 0) {
      applySoftPrefWithCombinedCap(e, e.pendingCheckBonus);
    }
  }
  return scored;
}


/**
 * 同期版（`chooseAIMove`）と非同期版（`chooseAIMoveAsync`）で完全に同一の順序・条件を保つための
 * 探索後ガード共通パイプライン。二重配線による挙動乖離・修正漏れを防ぐ。
 */
function applyPostSearchSafetyGuards(
  state: ShogiState,
  scoredInput: RootScoredMove[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  assistOn: boolean,
  completedDepth: number,
  engineOpts: AIEngineOptions,
  situational: SituationalContext,
  commanderDirective: KingCommanderDirective | null,
  activeShared: PositionEndgameAnalysis | null,
  defenseGuidance: DefenseGuidanceContext | null | undefined,
  isCancelled: () => boolean,
  options?: ChooseAIMoveOptions,
): RootScoredMove[] | null {
  const side = state.turn;
  const underKnownDefThreat = hasVerifiedKingCrisisFromAnalysis(
    activeShared,
    side,
    defenseGuidance != null,
  );

  let scored = applyRootAntiBlunderAndVariety(
    state,
    scoredInput,
    difficulty,
    completedDepth,
    engineOpts.useEnhancedSearch,
    engineOpts.tacticalBias,
    underKnownDefThreat,
    engineOpts.thinkingMode,
    commanderDirective,
  );

  // 反復・足踏み解消＆タダ取り見落とし防止
  scored = applyAntiStallingAndFreeCaptureGuard(
    state,
    scored,
    legalMoves,
    difficulty,
    engineOpts,
    situational,
    options,
  );

  // 大駒危機・1手頓死SEE安全ゲート
  scored = applyRootBlunderSafetyGate(
    state,
    scored,
    legalMoves,
    difficulty,
    engineOpts,
    situational,
    isCancelled,
    commanderDirective,
  );
  if (isCancelled()) return null;

  // 受けアシスト連携の最終防御層（★逆転の攻防／○安全な受け）
  if (defenseGuidance) {
    applySearchGuidedDefenseLayer(
      state,
      scored,
      defenseGuidance,
      difficulty,
      engineOpts,
      situational,
      commanderDirective,
    );
  }

  // 安全ゲート・受け防衛層をすべて通過した後の僅差手にタイブレークジッターを適用して最終ソート
  applyRootTieBreakJitter(scored, difficulty, assistOn);
  return scored;
}


/** 安全ゲート §1: 王手候補の自殺王手・非捕獲回避時の大駒放置を検証（挙動不変抽出） */
function inspectSafetyGateCheckMove(
  state: ShogiState,
  entry: RootScoredMove,
  m: ShogiMove,
  nb: Board,
  nh: Hands,
  side: Side,
  opp: Side,
  ownCapturedGain: number,
  movedIsKnightOrLance: boolean,
  majorCrisisThreshold: number,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  tsumeroDeadline: number,
  isCancelled: () => boolean,
  hasSafeMajorEscape: () => boolean,
): void {
  const checkThreat = evaluateCheckEvasionBlunderThreat(
    state,
    nb,
    nh,
    side,
    opp,
    ownCapturedGain,
    difficulty,
    engineOpts,
    tsumeroDeadline,
    isCancelled,
    [m.toRow, m.toCol],
    movedIsKnightOrLance,
  );
  if (checkThreat.isCheckmate) return;
  if (checkThreat.unrefutedLoss > 0) {
    entry.isSeeBlunder = true;
    if (checkThreat.isMajorLoss) {
      entry.score -= Math.round(checkThreat.unrefutedLoss * 1.35) + 320;
    } else if (checkThreat.isKnightLanceLoss) {
      entry.score -= Math.round(checkThreat.unrefutedLoss * 1.15) + 160;
    } else {
      entry.score -= Math.round(checkThreat.unrefutedLoss * 1.25) + 220;
    }
    return;
  }
  if (!entry.createdTsumero && hasSafeMajorEscape()) {
    const preCheckMajorThreat = getMaxPieceSeeThreatVerified(nb, nh, side, opp, false);
    if (
      preCheckMajorThreat.maxMajorSee >= majorCrisisThreshold &&
      Math.max(0, preCheckMajorThreat.maxMajorSee - ownCapturedGain) >= majorCrisisThreshold
    ) {
      const checkEvasions = generateEvasionMoves(nb, nh, opp);
      let bestEvHangingMajorLoss = 0;
      const maxEvCheck = Math.min(checkEvasions.length, 6);
      for (let ei = 0; ei < maxEvCheck; ei++) {
        const ev = checkEvasions[ei];
        if (ev.captured) continue;
        const {board: evB, hands: evH} = applyMoveRaw(nb, nh, ev, opp);
        if (findOnePlyMate(evB, evH, side)) continue;
        const evMaj = getMaxPieceSeeThreatVerified(evB, evH, side, opp, false);
        const evNetLoss = Math.max(0, evMaj.maxMajorSee - ownCapturedGain);
        if (evNetLoss < majorCrisisThreshold) continue;
        const remEvMs = tsumeroDeadline - performance.now();
        if (difficulty !== 'beginner' && remEvMs > 1.5 && !isCancelled()) {
          const evMate3 = findForcedMate(
            {...state, board: evB, hands: evH, turn: side, resolution: {type: 'ONGOING'}},
            {minPlies: 3, maxPlies: 3, maxTimeMs: Math.min(3.5, remEvMs), maxNodes: 700},
          );
          if (evMate3.hasMate) continue;
        }
        if (evNetLoss > bestEvHangingMajorLoss) bestEvHangingMajorLoss = evNetLoss;
      }
      if (bestEvHangingMajorLoss >= majorCrisisThreshold) {
        entry.isSeeBlunder = true;
        entry.score -= Math.round(bestEvHangingMajorLoss * 1.35) + 320;
      }
    }
  }
}

/** 安全ゲート §2: 大駒・金銀・桂香危機のない局面での無目的タダ捨て歩突き検証（挙動不変抽出） */
function inspectSafetyGateFreePawnPush(
  state: ShogiState,
  scored: RootScoredMove[],
  entry: RootScoredMove,
  m: ShogiMove,
  nb: Board,
  nh: Hands,
  side: Side,
  opp: Side,
  ownCapturedGain: number,
  difficulty: Difficulty,
  gateStats: SafetyGateStats,
): void {
      if (
        difficulty !== 'beginner' &&
        !m.isDrop &&
        m.pieceType === 'P' &&
        !m.promote &&
        !entry.createdTsumero &&
        ownCapturedGain === 0
      ) {
        const pawnRecap = getVerifiedSquareRecaptureThreat(
          nb,
          nh,
          m.toRow,
          m.toCol,
          side,
          opp,
          FREE_PAWN_SEE_THRESHOLD,
        );
        const netPawnLoss = Math.max(0, pawnRecap.see - ownCapturedGain);
        if (netPawnLoss >= FREE_PAWN_SEE_THRESHOLD) {
          const ownKingP = findKing(state.board, side);
          const oppKingP = findKing(state.board, opp);
          const toRelP = side === 'SENTE' ? m.toRow : 8 - m.toRow;
          const distOppP = oppKingP
            ? Math.max(
                Math.abs(m.toRow - oppKingP[0]),
                Math.abs(m.toCol - oppKingP[1]),
              )
            : 9;
          const defendsOwnKing =
            blocksEnemySliderIntoOwnCamp(
              state.board,
              m.toRow,
              m.toCol,
              side,
              ownKingP,
            ) ||
            (ownKingP !== null &&
              Math.max(
                Math.abs(m.toRow - ownKingP[0]),
                Math.abs(m.toCol - ownKingP[1]),
              ) <= 1 &&
              isSquareAttackedBy(state.board, m.toRow, m.toCol, opp));
          const isTatakiOrDeflection =
            isTatakiOrTsugiPawnMove(state.board, m, side, oppKingP).isTataki ||
            pawnDropLuresCapturerOffDefense(
              state.board,
              state.hands,
              m,
              side,
              oppKingP,
            );
          const isSupportedTarefu =
            toRelP === 3 &&
            distOppP <= 3 &&
            countSquareDefenders(nb, m.toRow, m.toCol, side) >= 1;

          // Do not blindly block purposeful pawn sacrifices confirmed by deep search
          let bestQuietAltScore = -Infinity;
          for (let qi = 0; qi < Math.min(scored.length, 10); qi++) {
            const alt = scored[qi];
            if (alt === entry || alt.isSeeBlunder) continue;
            if (
              !alt.move.isDrop &&
              alt.move.pieceType === 'P' &&
              !alt.move.promote &&
              alt.move.captured === null
            ) {
              continue;
            }
            if (alt.score > bestQuietAltScore) {
              bestQuietAltScore = alt.score;
            }
          }
          const confirmedDeepSacrifice =
            bestQuietAltScore > -Infinity &&
            entry.score >= bestQuietAltScore + 180;

          if (
            !defendsOwnKing &&
            !isTatakiOrDeflection &&
            !isSupportedTarefu &&
            !confirmedDeepSacrifice
          ) {
            const pawnBlunderPen = Math.min(
              280,
              Math.max(
                195,
                195 + Math.round((netPawnLoss - FREE_PAWN_SEE_THRESHOLD) * 0.5),
              ),
            );
            entry.score -= pawnBlunderPen;
            gateStats.freePawnPenalized += 1;
          }
        }
      }
}

/** 安全ゲート §4: 相手の最善取り込み直後に即詰みが残る真の捨て駒免除判定（挙動不変抽出） */
function hasSafetyGateMateAfterOppCapture(
  state: ShogiState,
  nb: Board,
  nh: Hands,
  side: Side,
  opp: Side,
  activeOppCapture: ShogiMove | null,
  difficulty: Difficulty,
  tsumeroDeadline: number,
  isCancelled: () => boolean,
): boolean {
  if (!activeOppCapture) return false;
  const {board: afterCapB, hands: afterCapH} = applyMoveRaw(nb, nh, activeOppCapture, opp);
  if (isInCheck(afterCapB, side)) {
    return Boolean(findOnePlyMate(afterCapB, afterCapH, side));
  }
  if (findOnePlyMate(afterCapB, afterCapH, side)) return true;
  const remCapMs = tsumeroDeadline - performance.now();
  if (difficulty !== 'beginner' && remCapMs > 1.5 && !isCancelled()) {
    const afterCapState: ShogiState = {
      ...state,
      board: afterCapB,
      hands: afterCapH,
      turn: side,
      resolution: {type: 'ONGOING'},
    };
    const m3 = findForcedMate(afterCapState, {
      minPlies: 3,
      maxPlies: 3,
      maxTimeMs: Math.min(3.5, remCapMs),
      maxNodes: 750,
    });
    if (m3.hasMate) return true;
  }
  return false;
}

/** 安全ゲート §3: 大駒・金銀・桂香の純収支損失（取り返し二重計上防止含む）算出（挙動不変抽出） */
function computeSafetyGateNetBlunder(
  state: ShogiState,
  m: ShogiMove,
  nb: Board,
  nh: Hands,
  side: Side,
  opp: Side,
  ownCapturedGain: number,
  movedIsKnightOrLance: boolean,
  verifiedThreat: ReturnType<typeof getMaxPieceSeeThreatVerified>,
  effectiveKlThreat: {see: number; bestCap: ShogiMove | null; givesCheck: boolean; sq?: [number, number] | null},
  rawTriggersMajorCrisis: boolean,
  rawTriggersHighValueBlunder: boolean,
  rawTriggersKnightLanceBlunder: boolean,
  majorCrisisThreshold: number,
  highValueThreshold: number,
  knightLanceThreshold: number,
  hasSafeMajorEscape: () => boolean,
): {
  activeOppCapture: ShogiMove | null;
  triggersMajorCrisis: boolean;
  triggersHighValueBlunder: boolean;
  triggersKnightLanceBlunder: boolean;
  netBlunderLoss: number;
} | null {
    const activeOppCapture =
      rawTriggersMajorCrisis && verifiedThreat.bestMajorCapture
        ? verifiedThreat.bestMajorCapture
        : rawTriggersMajorCrisis || rawTriggersHighValueBlunder
          ? verifiedThreat.bestOppCapture
          : effectiveKlThreat.bestCap;
    const activeOppCaptureGivesCheck =
      rawTriggersMajorCrisis && verifiedThreat.bestMajorCapture
        ? verifiedThreat.bestMajorCaptureGivesCheck
        : rawTriggersMajorCrisis || rawTriggersHighValueBlunder
          ? verifiedThreat.bestOppCaptureGivesCheck
          : effectiveKlThreat.givesCheck;

    // Upgrade 3 — Strict Hanging Major Verification (`52. △９四歩` leaving `７二飛` hanging to `53. ▲７二と金`!):
    // 1. When an own Major (`R`/`+R`/`B`/`+B`) is hanging (`rawTriggersMajorCrisis`) AND a safe escape
    //    exists (`hasSafeMajorEscape()`), NEVER let a mere next-ply counter-attack threat
    //    (`counterCaptureGain` on a non-capture move like `△９四歩` threatening `９五角`) excuse
    //    abandoning the Major! Only `ownCapturedGain` (actual material captured on THIS ply!) offsets it!
    // 2. Even when trapped (`!hasSafeMajorEscape()`) or for non-Major pieces, fix recapture double-counting:
    //    if `activeOppCapture` landed on a square defended by `side`, skipping the recapture to
    //    counter-capture elsewhere leaves opponent keeping the FULL value of the captured piece!
    const rawCounterCaptureGain = activeOppCaptureGivesCheck
      ? 0
      : computeCounterCaptureGainAfterOppCapture(
          nb,
          nh,
          activeOppCapture,
          side,
          opp,
          state.board,
        );

    const computeEffectiveNetLoss = (
      replyLoss: number,
      allowNextPlyCounter: boolean,
    ): number => {
      const lossAfterOwnCap = Math.max(0, replyLoss - ownCapturedGain);
      if (
        !allowNextPlyCounter ||
        rawCounterCaptureGain <= 0 ||
        !activeOppCapture
      ) {
        return lossAfterOwnCap;
      }
      const capTarget = nb[activeOppCapture.toRow]?.[activeOppCapture.toCol];
      const squareDefendedBySide = isSquareAttackedBy(
        nb,
        activeOppCapture.toRow,
        activeOppCapture.toCol,
        side,
      );
      if (squareDefendedBySide && capTarget && capTarget.side === side) {
        // Skipping recapture to take on another square loses the full captureValue of `capTarget`
        // (plus any opponent promotion board-value gain) instead of the recaptured SEE!
        const fullTargetVal = getCaptureValue(
          capTarget.type,
          capTarget.promoted,
        );
        const oppPromoGain =
          activeOppCapture.promote && activeOppCapture.fromRow !== undefined
            ? Math.max(
                0,
                getBoardValue(activeOppCapture.pieceType, true) -
                  getBoardValue(activeOppCapture.pieceType, false),
              )
            : 0;
        const fullNoRecaptureLoss = Math.max(
          replyLoss,
          fullTargetVal + oppPromoGain,
        );
        const counterLineLoss = Math.max(
          0,
          fullNoRecaptureLoss - ownCapturedGain - rawCounterCaptureGain,
        );
        return Math.min(lossAfterOwnCap, counterLineLoss);
      }
      return Math.max(0, replyLoss - ownCapturedGain - rawCounterCaptureGain);
    };

    const allowMajorNextPlyCounter = rawTriggersMajorCrisis
      ? !hasSafeMajorEscape()
      : true;
    const netMajorLoss = computeEffectiveNetLoss(
      verifiedThreat.maxMajorSee,
      allowMajorNextPlyCounter,
    );
    const netAnyLoss = computeEffectiveNetLoss(
      verifiedThreat.maxAnySee,
      allowMajorNextPlyCounter,
    );
    // Fix ②.1: NEVER set allowNextPlyCounter=true blindly for Knights/Lances!
    // Block speculative counter-capture math whenever the Lance/Knight itself is walked into
    // capture (e.g. `53. ▲９八香 → 54. △同龍馬`), captured by an enemy Major/Promoted Major,
    // paired with a Major/G/S crisis, or lacking a real counter-capture of equal/greater value.
    const klSqCheck = effectiveKlThreat.sq ?? [m.toRow, m.toCol];
    const klMovedIntoCapture = Boolean(
      movedIsKnightOrLance &&
        klSqCheck[0] === m.toRow &&
        klSqCheck[1] === m.toCol,
    );
    const klCapturedByMajor = Boolean(
      effectiveKlThreat.bestCap &&
        (effectiveKlThreat.bestCap.pieceType === 'R' ||
          effectiveKlThreat.bestCap.pieceType === 'B'),
    );
    const klCounterGain =
      !rawTriggersKnightLanceBlunder ||
      klMovedIntoCapture ||
      klCapturedByMajor ||
      effectiveKlThreat.givesCheck
        ? 0
        : activeOppCapture === effectiveKlThreat.bestCap
          ? rawCounterCaptureGain
          : computeCounterCaptureGainAfterOppCapture(
              nb,
              nh,
              effectiveKlThreat.bestCap,
              side,
              opp,
              state.board,
            );
    const allowKlNextPlyCounter =
      !klMovedIntoCapture &&
      !klCapturedByMajor &&
      !rawTriggersMajorCrisis &&
      !rawTriggersHighValueBlunder &&
      klCounterGain >= effectiveKlThreat.see;
    const netKlLoss = computeEffectiveNetLoss(
      effectiveKlThreat.see,
      allowKlNextPlyCounter,
    );
    const triggersMajorCrisis =
      rawTriggersMajorCrisis && netMajorLoss >= majorCrisisThreshold;
    const triggersHighValueBlunder =
      rawTriggersHighValueBlunder && netAnyLoss >= highValueThreshold;
    const triggersKnightLanceBlunder =
      rawTriggersKnightLanceBlunder && netKlLoss >= knightLanceThreshold;

    const klSq = effectiveKlThreat.sq ?? [m.toRow, m.toCol];
    const klOnSameSquareAsMajor = Boolean(
      verifiedThreat.bestMajorCapture &&
        verifiedThreat.bestMajorCapture.toRow === klSq[0] &&
        verifiedThreat.bestMajorCapture.toCol === klSq[1],
    );
    const klOnSameSquareAsAnyThreat = Boolean(
      verifiedThreat.threatenedSquare &&
        verifiedThreat.threatenedSquare[0] === klSq[0] &&
        verifiedThreat.threatenedSquare[1] === klSq[1],
    );
    const baseWorstLoss = rawTriggersMajorCrisis
      ? Math.max(netMajorLoss, netAnyLoss)
      : rawTriggersHighValueBlunder
        ? netAnyLoss
        : netKlLoss;
    const extraKlCompoundLoss =
      triggersKnightLanceBlunder &&
      (triggersMajorCrisis || triggersHighValueBlunder) &&
      !klOnSameSquareAsMajor &&
      !klOnSameSquareAsAnyThreat
        ? Math.round(netKlLoss * 0.85)
        : 0;
    const netBlunderLoss =
      Math.max(baseWorstLoss, netKlLoss) + extraKlCompoundLoss;

    if (
      !triggersMajorCrisis &&
      !triggersHighValueBlunder &&
      !triggersKnightLanceBlunder
    ) {
      return null;
    }
  return {
    activeOppCapture,
    triggersMajorCrisis,
    triggersHighValueBlunder,
    triggersKnightLanceBlunder,
    netBlunderLoss,
  };
}

/**
 * Principle 2 — Layer C + Fix 1 & Fix 2 Root Final 1-Ply Blunder & Abandonment Safety Gate:
 *  - Evaluates `afterThreat` in ABSOLUTE terms (NOT `after - before`!) so abandoning an
 *    ALREADY-threatened piece (`46. △７五歩` leaving `４六金`, `67. ▲５六歩` leaving `９五角`)
 *    OR removing a piece's defender (`61. ▲９五角` leaving `４六飛`) is decisively caught!
 *  - Intermediate & Master: guards ALL Majors (`maxMajorSee >= 360`) AND Golds/Silvers/promoted
 *    minors (`maxAnySee >= 430`). Beginner: Major-only (`maxMajorSee >= 360`).
 *  - Fix 2: NEVER blindly exempts a move just because `isCheck === true` (`77. ▲４二金 [王手]` 型)!
 *    Verifies opponent's legal check-evading captures via SEE (`78. △６五飛`) and exempts ONLY
 *    when the check is a forced mate, Hisshi/practical tsumero, nets equal/greater material,
 *    or has zero unrefuted high-SEE capturing evasions!
 *  - Decisive penalty `-Math.round(afterThreat * 1.45) - 180` scales proportionally with
 *    `afterThreat`, so even in an unavoidable fork the AI always saves the higher-value piece!
 */
function applyRootBlunderSafetyGate(
  state: ShogiState,
  scored: RootScoredMove[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  situational: SituationalContext,
  isCancelled: () => boolean,
  commanderDirective: KingCommanderDirective | null = null,
): RootScoredMove[] {
  if (scored.length === 0) {
    setLastSafetyGateStats(createEmptySafetyGateStats());
    return scored;
  }

  // フェーズ4 (R4-1): 安全ゲート発動観測（挙動完全不変）
  const gateStats = createEmptySafetyGateStats();
  const preGateTopEntry = scored[0];
  const preGateTopKey = getDefenseMoveKey(preGateTopEntry.move);
  const preGateTopRawScore =
    preGateTopEntry.rawSearchScore ?? preGateTopEntry.score;
  const preGateTopHadExempt = Boolean(
    preGateTopEntry.createdTsumero ||
      preGateTopEntry.createdNitesuki ||
      preGateTopEntry.sharedHisshi,
  );

  const side = state.turn;
  const opp = oppositeSide(side);
  // Calibrated in exact captureValue (board + hand) units:
  // Major: B*0.45 = 806, Gold/Silver/Tokin-vs-Gold: L*0.65 = 449 (catches Tokin×G = 515 & S/G hangs = 1090/1250),
  // Knight/Lance: L*0.65 = 449, Free Pawn push: P*0.85 = 183.
  const majorCrisisThreshold =
    difficulty === 'beginner'
      ? MAJOR_HANG_THRESHOLD
      : NULL_MOVE_MAJOR_THRESHOLD;
  const highValueThreshold =
    difficulty === 'beginner' ? Infinity : MINOR_KL_HANG_THRESHOLD;
  const knightLanceThreshold = MINOR_KL_HANG_THRESHOLD;
  const includeGoldSilver = difficulty !== 'beginner';
  const phase = estimateBoardRealityPhase(state.board, state.hands);
  // Separate fast SEE verification (ALWAYS runs on top moves, rescue moves & `scored[0]`!)
  // from the expensive `findTsumero` sacrifice-exemption budget so `scored[0]` NEVER slips
  // through uninspected when `findTsumero` consumes the time budget!
  const tsumeroDeadline =
    performance.now() +
    (difficulty === 'master' ? 24 : difficulty === 'intermediate' ? 16 : 8);

  const scoredByKey = new Map<string, RootScoredMove>();
  for (let i = 0; i < scored.length; i++) {
    scoredByKey.set(getDefenseMoveKey(scored[i].move), scored[i]);
  }

  // Ensure legal escape/defense/block moves for ANY currently threatened Major, Gold/Silver, OR on-board Lance/Knight are represented
  const threatenedSquares = findThreatenedHighValueSquares(
    state.board,
    side,
    includeGoldSilver,
    includeGoldSilver,
  );
  const rescueEntries: RootScoredMove[] = [];
  if (threatenedSquares.length > 0) {
    const {moves: rawRescueMoves, safeRescueKeys} =
      collectThreatenedMajorRescueMoves(state, legalMoves, threatenedSquares);
    // Prioritize SEE-safe Major-piece (R/B) escapes FIRST so minor rescues never crowd them out of cap!
    const rescueMoves = [...rawRescueMoves].sort((a, b) => {
      const aSafe = safeRescueKeys.has(getDefenseMoveKey(a)) ? 2 : 0;
      const bSafe = safeRescueKeys.has(getDefenseMoveKey(b)) ? 2 : 0;
      const aMaj = a.pieceType === 'R' || a.pieceType === 'B' ? 1 : 0;
      const bMaj = b.pieceType === 'R' || b.pieceType === 'B' ? 1 : 0;
      return bSafe + bMaj - (aSafe + aMaj);
    });
    const hasMajorThreatNow = threatenedSquares.some(([tr, tc]) => {
      const tp = state.board[tr]?.[tc];
      return tp && (tp.type === 'R' || tp.type === 'B');
    });
    const rescueAddCap = hasMajorThreatNow ? 24 : 14;
    let addedNew = 0;
    for (let i = 0; i < rescueMoves.length; i++) {
      const rm = rescueMoves[i];
      const key = getDefenseMoveKey(rm);
      const existing = scoredByKey.get(key);
      if (existing) {
        rescueEntries.push(existing);
      } else if (addedNew < rescueAddCap) {
        const {board: rnb, hands: rnh} = applyMoveRaw(
          state.board,
          state.hands,
          rm,
          side,
        );
        const evalScore = evaluatePosition(
          rnb,
          rnh,
          side,
          difficulty,
          engineOpts,
          opp,
          situational,
          state.moveCount + 1,
          commanderDirective,
        );
        const added: RootScoredMove = {move: rm, score: evalScore};
        scored.push(added);
        scoredByKey.set(key, added);
        rescueEntries.push(added);
        addedNew += 1;
      }
    }
  }

  // Upgrade 3 Helper + Fix 1.5: Lazily verifies whether ANY legal rescue/root/Major-escape move
  // safely resolves a Major-piece hanging crisis (without being fooled by narrow 14+18 truncation!).
  let cachedHasSafeMajorEscape: boolean | null = null;
  const hasSafeMajorEscape = (): boolean => {
    if (cachedHasSafeMajorEscape !== null) return cachedHasSafeMajorEscape;
    const testedMoves = new Set<string>();
    const testCandidateMove = (mv: ShogiMove): boolean => {
      const mk = getDefenseMoveKey(mv);
      if (testedMoves.has(mk)) return false;
      testedMoves.add(mk);
      const {board: cb, hands: ch} = applyMoveRaw(
        state.board,
        state.hands,
        mv,
        side,
      );
      if (findOnePlyMate(cb, ch, opp)) return false;
      const t = getMaxPieceSeeThreatVerified(cb, ch, side, opp, false);
      return t.maxMajorSee < majorCrisisThreshold;
    };

    for (let i = 0; i < rescueEntries.length; i++) {
      if (testCandidateMove(rescueEntries[i].move)) {
        cachedHasSafeMajorEscape = true;
        return true;
      }
    }
    const topSliceLen = Math.min(scored.length, 24);
    for (let i = 0; i < topSliceLen; i++) {
      if (testCandidateMove(scored[i].move)) {
        cachedHasSafeMajorEscape = true;
        return true;
      }
    }
    // Fix 1.5: Fallback scan across ALL remaining legal Major moves & captures so an obvious
    // escape is NEVER missed due to rescue/root truncation!
    let extraChecked = 0;
    for (let i = 0; i < legalMoves.length && extraChecked < 40; i++) {
      const lm = legalMoves[i];
      if (
        !lm.isDrop &&
        (lm.pieceType === 'R' || lm.pieceType === 'B' || lm.captured !== null)
      ) {
        if (testedMoves.has(getDefenseMoveKey(lm))) continue;
        extraChecked += 1;
        if (testCandidateMove(lm)) {
          cachedHasSafeMajorEscape = true;
          return true;
        }
      }
    }
    cachedHasSafeMajorEscape = false;
    return false;
  };

  const inspected = new Set<RootScoredMove>();
  const inspectCandidate = (entry: RootScoredMove): void => {
    if (inspected.has(entry)) return;
    inspected.add(entry);
    entry.seeGateInspected = true;

    // Exemption 1 (Fix 1.4): Do NOT alter real forced mate scores (winning >= MATE_BOUND
    // or negative losing-mate survival < -MATE_SCORE_GUARD). Non-mate tactical bonuses
    // inside (10000, 90000) MUST still be checked for catastrophic Major blunders!
    if (entry.score >= MATE_BOUND || entry.score < -MATE_SCORE_GUARD) return;

    const m = entry.move;
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      m,
      side,
    );

    const capturedPiece =
      m.captured ??
      (!m.isDrop ? (state.board[m.toRow]?.[m.toCol] ?? null) : null);
    const ownCapturedGain =
      capturedPiece && capturedPiece.side === opp
        ? getCaptureValue(capturedPiece.type, capturedPiece.promoted)
        : 0;

    const movedIsKnightOrLance = m.pieceType === 'N' || m.pieceType === 'L';

    // Fix 4 + Fix 3: Strict Suicidal-Check & Check-Evasion Verification — NEVER blindly exempt `isCheck === true`!
    // Checks ALL legal check-evading captures including `KING` capturing the checking piece (`76. △６八金 → 77. ▲同玉`)
    // AND free-capture Knight/Lance checks (`>= 310`)!
    if (isInCheck(nb, opp)) {
      inspectSafetyGateCheckMove(
        state, entry, m, nb, nh, side, opp, ownCapturedGain,
        movedIsKnightOrLance, majorCrisisThreshold, difficulty, engineOpts,
        tsumeroDeadline, isCancelled, hasSafeMajorEscape,
      );
      return;
    }

    // Fix 1 + Upgrade 3 + Net-Balance Major-Piece Exchange Check (`大駒差し違えの純収支判定`):
    // Inspect ALL Majors (>= 360) & Golds/Silvers/Promoted-Minors (>= 430) on `nb` (covering BOTH
    // `movedPiece` recapture loss AND `otherFriendlyPiece` hanging loss via SEE), crediting
    // `ownCapturedGain` (immediate capture value of `candidateMove` itself, e.g. `61. ▲８四歩`
    // taking `８四飛` = +1050 vs opponent taking `６五角` = -950 -> `netBlunderLoss = 0`!).
    const verifiedThreat = getMaxPieceSeeThreatVerified(
      nb,
      nh,
      side,
      opp,
      includeGoldSilver,
    );
    const rawNetMajorLoss = Math.max(
      0,
      verifiedThreat.maxMajorSee - ownCapturedGain,
    );
    const rawNetAnyLoss = Math.max(
      0,
      verifiedThreat.maxAnySee - ownCapturedGain,
    );
    const rawTriggersMajorCrisis =
      verifiedThreat.maxMajorSee >= majorCrisisThreshold &&
      rawNetMajorLoss >= majorCrisisThreshold;
    const rawTriggersHighValueBlunder =
      includeGoldSilver &&
      verifiedThreat.maxAnySee >= highValueThreshold &&
      rawNetAnyLoss >= highValueThreshold;

    // Fix 4 + Group ③.3: ALWAYS verify BOTH moved/dropped `KNIGHT`/`LANCE` free-capture threat
    // AND existing on-board threatened `LANCE`/`KNIGHT` (e.g. `79. ▲１五香 → 80. △１四香`)!
    const movedKlThreat: {
      see: number;
      bestCap: ShogiMove | null;
      givesCheck: boolean;
      sq?: [number, number] | null;
    } = movedIsKnightOrLance
      ? {
          ...getVerifiedSquareRecaptureThreat(
            nb,
            nh,
            m.toRow,
            m.toCol,
            side,
            opp,
            knightLanceThreshold,
          ),
          sq: [m.toRow, m.toCol],
        }
      : {see: 0, bestCap: null, givesCheck: false, sq: null};
    const onBoardKlThreat =
      difficulty !== 'beginner'
        ? getMaxOnBoardKnightLanceThreatVerified(
            nb,
            nh,
            side,
            opp,
            knightLanceThreshold,
          )
        : {see: 0, bestCap: null, givesCheck: false, sq: null};
    const effectiveKlThreat =
      onBoardKlThreat.see > movedKlThreat.see ? onBoardKlThreat : movedKlThreat;
    const rawNetKlLoss = Math.max(0, effectiveKlThreat.see - ownCapturedGain);
    const rawTriggersKnightLanceBlunder =
      effectiveKlThreat.see >= knightLanceThreshold &&
      rawNetKlLoss >= knightLanceThreshold;

    if (
      !rawTriggersMajorCrisis &&
      !rawTriggersHighValueBlunder &&
      !rawTriggersKnightLanceBlunder
    ) {
      // Fix 1.1 — Free Aimless Pawn-Push Blunder Check (in captureValue units: free P = 215 >= 183)
      inspectSafetyGateFreePawnPush(
        state, scored, entry, m, nb, nh, side, opp, ownCapturedGain, difficulty, gateStats,
      );
      return;
    }

    // Fix 1.2: Always anchor `activeOppCapture` to `bestMajorCapture` when a Major is hanging
    // (so `hasImmediateMateAfterOppCapture` verifies against the Rook/Bishop capture itself,
    // NOT an unrelated Gold capture with slightly higher SEE!).
    const netRes = computeSafetyGateNetBlunder(
      state, m, nb, nh, side, opp, ownCapturedGain, movedIsKnightOrLance,
      verifiedThreat, effectiveKlThreat, rawTriggersMajorCrisis,
      rawTriggersHighValueBlunder, rawTriggersKnightLanceBlunder,
      majorCrisisThreshold, highValueThreshold, knightLanceThreshold,
      hasSafeMajorEscape,
    );
    if (!netRes) return;
    const {
      activeOppCapture,
      triggersMajorCrisis,
      triggersHighValueBlunder,
      triggersKnightLanceBlunder,
      netBlunderLoss,
    } = netRes;

    // Direct refutation check against `activeOppCapture` (e.g. `105. ▲５三桂成 [王手]`):
    // When facing a Major-piece crisis (`maxMajorSee >= 360`), NEVER trust an unverified
    // `createdTsumero` flag or a timed-out `isPracticalTsumeroMove` — verify directly that
    // `side` actually has an immediate forced mate right AFTER `activeOppCapture`!
    const hasImmediateMateAfterOppCapture = (): boolean =>
      hasSafetyGateMateAfterOppCapture(
        state, nb, nh, side, opp, activeOppCapture, difficulty, tsumeroDeadline, isCancelled,
      );

    // Pruning ④ — Strict Threat Exemption:
    // ONLY forced mate (`entry.score >= 15000`), proven Hisshi, or a genuine practical tsumero
    // that ACTUALLY SURVIVES `activeOppCapture` (`hasImmediateMateAfterOppCapture()`) can EVER
    // exempt leaving an own Major (`>= 360`) or Gold/Silver (`>= 430`) hanging!
    // (`createdNitesuki` alone and distant drops like `206. △４三金打` are STRICTLY never exempt!)
    if (entry.createdTsumero) {
      if (hasImmediateMateAfterOppCapture()) {
        return;
      }
    }

    // Exemption 3: Endgame sacrifice check — does `m` establish genuine forced mate right after `activeOppCapture`?
    const remMs = tsumeroDeadline - performance.now();
    if (
      difficulty !== 'beginner' &&
      remMs > 1.5 &&
      (phase >= 0.45 || countKingSafeEscapes(nb, opp) <= 3)
    ) {
      const afterState: ShogiState = {
        ...state,
        board: nb,
        hands: nh,
        turn: opp,
        resolution: {type: 'ONGOING'},
      };
      const ts = findTsumero(afterState, {
        maxPlies: 3,
        maxTimeMs: Math.min(4.5, remMs),
        maxNodes: 850,
      });
      if (ts.isTsumero && ts.threatMatePlies) {
        if (hasImmediateMateAfterOppCapture()) {
          entry.createdTsumero = true;
          return; // Genuine sacrifice: opponent taking our hanging piece walks straight into forced mate!
        }
        // Only Knight/Lance (`< 430`, non-Major, non-G/S) can use general practical-tsumero exemption
        if (
          !triggersMajorCrisis &&
          !triggersHighValueBlunder &&
          isPracticalTsumeroMove(state.board, state.hands, side, m, nb, nh, 3, {
            skipSelfMateCheck: true,
            budgetMs: Math.min(
              3.5,
              Math.max(1.2, tsumeroDeadline - performance.now()),
            ),
          })
        ) {
          entry.createdTsumero = true;
          return;
        }
      }
    }

    // Decisive net-balance abandonment/blunder penalty proportional to `netBlunderLoss` (captureValue units):
    // If an unverified non-mate Hisshi bonus pushed this blunder into (10000, 90000), revert it cleanly!
    if (entry.hisshiBonusApplied && entry.hisshiBonusApplied > 0) {
      entry.score -= entry.hisshiBonusApplied;
      entry.hisshiBonusApplied = 0;
      entry.sharedHisshi = false;
      entry.createdTsumero = false;
    }
    entry.isSeeBlunder = true;
    if (triggersMajorCrisis) {
      entry.score -= Math.round(netBlunderLoss * 1.35) + 320;
      gateStats.majorPenalized += 1;
    } else if (triggersHighValueBlunder) {
      entry.score -= Math.round(netBlunderLoss * 1.25) + 220;
      gateStats.highValPenalized += 1;
    } else {
      entry.score -= Math.round(netBlunderLoss * 1.15) + 160;
      gateStats.knightLancePenalized += 1;
    }
  };

  // Inspect top 18 root candidates + ALL threatened-piece rescue candidates unconditionally (fast SEE)
  const topN = Math.min(scored.length, 18);
  for (let i = 0; i < topN; i++) {
    if (isCancelled()) break;
    inspectCandidate(scored[i]);
  }
  for (let i = 0; i < rescueEntries.length; i++) {
    if (isCancelled()) break;
    inspectCandidate(rescueEntries[i]);
  }

  scored.sort((a, b) => b.score - a.score);

  // Guarantee `scored[0]` (whichever move rises to #1!) is ALWAYS SEE-verified (never skipped on tsumeroDeadline!)
  const maxExtraChecks = Math.min(scored.length, 48);
  while (
    scored.length > 0 &&
    !inspected.has(scored[0]) &&
    inspected.size < maxExtraChecks &&
    !isCancelled()
  ) {
    inspectCandidate(scored[0]);
    scored.sort((a, b) => b.score - a.score);
  }

  const postGateTopEntry = scored[0];
  const postGateTopKey = postGateTopEntry
    ? getDefenseMoveKey(postGateTopEntry.move)
    : null;
  if (postGateTopKey && postGateTopKey !== preGateTopKey) {
    const postRaw = postGateTopEntry.rawSearchScore ?? postGateTopEntry.score;
    gateStats.top1Changed = true;
    gateStats.replacedTopMoveKey = preGateTopKey;
    gateStats.replacedByMoveKey = postGateTopKey;
    gateStats.replacedScoreDiffCp = Math.round(preGateTopRawScore - postRaw);
    gateStats.replacedWasTacticalExemptCandidate = preGateTopHadExempt;
  }
  setLastSafetyGateStats(gateStats);

  return scored;
}



/**
 * 受けアシスト候補（DefenseMoveInfo / SharedDefenseCandidate）に対して
 * AIスタイル（AIStyle）と戦術志向（AITacticalFocus）に応じた共通スコア補正を計算する。
 */
function scoreStyledDefenseCandidate(
  cand: {
    evalScore: number;
    safety: string;
    category: string | null;
    counterThreatPlies?: number | null;
  },
  style: AIStyle,
  tacticalBias: AITacticalFocus,
  penalizeUnsafeTsumeroNogare = false,
): number {
  const biasW = TACTICAL_BIAS_WEIGHTS[tacticalBias];
  let s = cand.evalScore;
  if (cand.safety === 'tsumero_nogare') {
    if (penalizeUnsafeTsumeroNogare) {
      s -= 650;
    } else {
      if (style === 'ibisha_attack') s += 4200;
      else if (style === 'balanced' || style === 'furibisha_sabaki') {
        s += 3200;
      } else {
        s += 1600;
      }
      s += biasW.counterTsumeroDefenseBonus;
      if (cand.counterThreatPlies === 1) s += 450;
    }
  } else if (style === 'defense_focus') {
    if (cand.category === 'soko_fu') s += 320;
    else if (cand.category === 'aigoma') s += 280;
    else if (cand.category === 'escape_king') s += 260;
    else if (cand.category === 'capture_attacker') s += 240;
    else if (cand.category === 'guard_drop') s += 190;
  } else if (style === 'furibisha_sabaki') {
    if (cand.category === 'capture_attacker') s += 180;
    else if (cand.category === 'soko_fu' || cand.category === 'aigoma') {
      s += 160;
    } else if (cand.category === 'escape_king') s += 135;
  } else if (cand.category === 'soko_fu' || cand.category === 'aigoma') {
    s += 130;
  }

  // `tenacious_defense`（粘り受け）時は安全な受け手の粘り強さをさらに加点
  if (tacticalBias === 'tenacious_defense' && cand.safety === 'safe') {
    if (cand.category === 'soko_fu') s += 280;
    else if (cand.category === 'aigoma') s += 260;
    else if (cand.category === 'escape_king') s += 250;
    else if (cand.category === 'capture_attacker') s += 170;
    else if (cand.category === 'guard_drop') s += 160;
  }
  return s;
}


/**
 * Selects the best defensive move from `analyzeDefenseAssist` tailored by `AIStyle`:
 * - `ibisha_attack` / `balanced`: strongly prioritizes `詰めろ逃れの詰めろ` first!
 * - `defense_focus`: prioritizes safest `早逃げ` / `攻め駒取り` / `受け駒打ち` & solid `詰めろ逃れの詰めろ`.
 * - `furibisha_sabaki`: prioritizes `詰めろ逃れの詰めろ`, `攻め駒取り`, or active `早逃げ`.
 */
function pickStyledDefenseMove(
  assist: DefenseAssistResult,
  style: AIStyle,
  legalMoves: ShogiMove[],
  tacticalBias: AITacticalFocus = 'balanced',
): ShogiMove | null {
  const safeMoves: DefenseMoveInfo[] = [];
  for (const info of assist.moveSafetyMap.values()) {
    if (info.safety === 'safe' || info.safety === 'tsumero_nogare') {
      safeMoves.push(info);
    }
  }
  if (safeMoves.length === 0) return null;

  safeMoves.sort(
    (a, b) =>
      scoreStyledDefenseCandidate(b, style, tacticalBias) -
      scoreStyledDefenseCandidate(a, style, tacticalBias),
  );
  for (const best of safeMoves) {
    const matched = findMatchingLegalMove(best.move, legalMoves);
    if (matched) return matched;
  }
  return null;
}


/**
 * Endgame offensive linkage: when `useEndgameSpecialty` is ON and no immediate forced mate
 * exists, checks top root candidates near opponent's King for 必至 (highest priority) or
 * 詰めろ (strong style-weighted bonus) while verifying the move doesn't blunder mate.
 */
export interface RootScoredMove {
  move: ShogiMove;
  score: number;
  rawSearchScore?: number;
  /** ルート PVS 探索で alpha 以下（fail-low：上限値のみで真の敗着幅は未確定）だった手。 */
  isFailLow?: boolean;
  stylePrefDelta?: number;
  autonomyPrefDelta?: number;
  softHeuristicDelta?: number;
  pendingCheckBonus?: number;
  lagCapped?: boolean;
  rawBacktrackPenalty?: number;
  createdTsumero?: boolean;
  createdNitesuki?: boolean;
  isSeeBlunder?: boolean;
  /** 安全ゲート（applyRootBlunderSafetyGate）で検査済みかどうか。 */
  seeGateInspected?: boolean;
  sharedHisshi?: boolean;
  hisshiBonusApplied?: number;
  sharedTsumero?: boolean;
  sharedNitesuki?: boolean;
  backtrackPenalized?: boolean;
}


/**
 * Picks the best defensive move directly from `PositionEndgameAnalysis`'s structured
 * `counterAttackDefenseMoves` (`★ 逆転の攻防`) and `safeDefenseMoves` (`○ 安全な受け`,
 * already sorted safest first by continuous `defenseQualityScore`) so AI defense aligns
 * naturally with Defense Assist even without recomputing `analyzeDefenseAssist`.
 */
function pickFromSharedDefenseCandidates(
  state: ShogiState,
  counterMoves: SharedDefenseCandidate[],
  safeMoves: SharedDefenseCandidate[],
  style: AIStyle,
  legalMoves: ShogiMove[],
  tacticalBias: AITacticalFocus = 'balanced',
): ShogiMove | null {
  const combined: SharedDefenseCandidate[] = [...counterMoves, ...safeMoves];
  if (combined.length === 0) return null;

  const side = state.turn;

  const scoreCand = (c: SharedDefenseCandidate): number => {
    let penalizeUnsafe = false;
    if (c.safety === 'tsumero_nogare' && safeMoves.length > 0) {
      const isCounterMate = c.evalScore >= 85000;
      if (
        !isCounterMate &&
        evaluateMoveSEE(state.board, c.move, side) < -GOLD_SILVER_HANG_THRESHOLD
      ) {
        penalizeUnsafe = true;
      }
    }
    return scoreStyledDefenseCandidate(c, style, tacticalBias, penalizeUnsafe);
  };

  combined.sort((a, b) => scoreCand(b) - scoreCand(a));
  for (const best of combined) {
    const matched = findMatchingLegalMove(best.move, legalMoves);
    if (matched) return matched;
  }
  return null;
}


/**
 * Unified Single-Brain Attack Priority Layer for BOTH `king_commander` AND `holistic`
 * (calibrated strictly to `intermediate` and `master` — NEVER runs for `beginner`!):
 *  1. Shared `必至` (`hisshiMoves`): hard tactical priority below forced mate when own King is safe from immediate mate,
 *  2. Shared `実戦詰めろ` (`tsumeroMoves` — 4-condition practical tsumero): disciplined search-guided bonus (`+75..+115`)
 *     ONLY when search-competitive (`searchScore >= bestSearchScore - 180`) and clean SEE (no negative-exchange drop spam!),
 *  3. Shared `二手すき` (`nitesukiMoves` — 4-condition practical nitesuki): light nudge (`+20..+40`) ONLY when
 *     search-competitive (`searchScore >= bestSearchScore - 140`) and own King is safe (never overriding stronger moves).
 */
function applySharedBrainAttackPriorities(
  state: ShogiState,
  scored: RootScoredMove[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  isCancelled: () => boolean,
  situational?: SituationalContext,
  commanderDirective?: KingCommanderDirective | null,
  options?: ChooseAIMoveOptions,
  bestSearchScoreRef?: number,
): void {
  if (!engineOpts.useEndgameSpecialty || difficulty === 'beginner') return;
  if (scored.length === 0 || isCancelled()) return;
  if (scored[0].score >= 80000 || scored[0].score < -MATE_SCORE_GUARD) return;

  const side = state.turn;
  const opp = oppositeSide(side);
  if (isInCheck(state.board, side)) return;

  const sharedAnalysis =
    options?.sharedAnalysis ??
    (options?.knownAnalysis as PositionEndgameAnalysis | null | undefined) ??
    null;

  const ownThreatKind = sharedAnalysis?.kingThreats?.[side]?.kind ?? 'NONE';
  const ownKingUnderThreat = Boolean(
    ownThreatKind === 'HISSHI' ||
      ownThreatKind === 'TSUMERO' ||
      ownThreatKind === 'TSUMERO_NOGARE' ||
      ownThreatKind === 'CHECK_NO_ESCAPE' ||
      ownThreatKind === 'CHECK_WITH_ESCAPE' ||
      (sharedAnalysis?.tsumero?.isTsumero &&
        sharedAnalysis.tsumero.defender === side) ||
      (sharedAnalysis?.hisshi?.isHisshi &&
        sharedAnalysis.hisshi.defender === side),
  );

  let activeAtk: AttackAssistResult | null = null;
  if (
    options?.sharedAttackAssist?.active &&
    !options.sharedAttackAssist.isUndefendedThreat &&
    options.sharedAttackAssist.attackerSide === side
  ) {
    activeAtk = options.sharedAttackAssist;
  } else if (
    sharedAnalysis?.attackAssist?.active &&
    !sharedAnalysis.attackAssist.isUndefendedThreat &&
    sharedAnalysis.attackAssist.attackerSide === side
  ) {
    activeAtk = sharedAnalysis.attackAssist;
  }

  let hisshiMoves: AttackCandidate[] =
    sharedAnalysis?.hisshiMoves && sharedAnalysis.hisshiMoves.length > 0
      ? sharedAnalysis.hisshiMoves
      : activeAtk?.hisshiMoves && activeAtk.hisshiMoves.length > 0
        ? activeAtk.hisshiMoves
        : activeAtk && activeAtk.level === 'hisshi'
          ? activeAtk.candidates
          : [];

  let tsumeroMoves: AttackCandidate[] =
    sharedAnalysis?.tsumeroMoves && sharedAnalysis.tsumeroMoves.length > 0
      ? sharedAnalysis.tsumeroMoves
      : activeAtk?.tsumeroMoves && activeAtk.tsumeroMoves.length > 0
        ? activeAtk.tsumeroMoves
        : activeAtk && activeAtk.level === 'tsumero'
          ? activeAtk.candidates
          : [];

  let nitesukiMoves: AttackCandidate[] =
    sharedAnalysis?.nitesukiMoves && sharedAnalysis.nitesukiMoves.length > 0
      ? sharedAnalysis.nitesukiMoves
      : activeAtk?.nitesukiMoves && activeAtk.nitesukiMoves.length > 0
        ? activeAtk.nitesukiMoves
        : activeAtk && activeAtk.level === 'nitesuki'
          ? activeAtk.candidates
          : [];

  if (
    hisshiMoves.length === 0 &&
    tsumeroMoves.length === 0 &&
    nitesukiMoves.length === 0 &&
    !activeAtk &&
    sharedAnalysis?.attackAssist === undefined
  ) {
    const computedAtk = analyzeAttackAssist(state.board, state.hands, side, 3, {
      knownAnalysis: sharedAnalysis,
      currentTurn: side,
      budgetMs: difficulty === 'master' ? 22 : 14,
    });
    if (computedAtk?.active && !computedAtk.isUndefendedThreat) {
      hisshiMoves =
        computedAtk.hisshiMoves ??
        computedAtk.candidates.filter((c) => c.level === 'hisshi');
      tsumeroMoves =
        computedAtk.tsumeroMoves ??
        computedAtk.candidates.filter((c) => c.level === 'tsumero');
      nitesukiMoves =
        computedAtk.nitesukiMoves ??
        computedAtk.candidates.filter((c) => c.level === 'nitesuki');
    }
  }

  if (
    hisshiMoves.length === 0 &&
    tsumeroMoves.length === 0 &&
    nitesukiMoves.length === 0
  ) {
    return;
  }

  const scoredByKey = new Map<string, RootScoredMove>();
  for (let i = 0; i < scored.length; i++) {
    scoredByKey.set(getDefenseMoveKey(scored[i].move), scored[i]);
  }

  const ensureEntry = (
    legalMove: ShogiMove,
    nb: Board,
    nh: Hands,
  ): RootScoredMove => {
    const key = getDefenseMoveKey(legalMove);
    const existing = scoredByKey.get(key);
    if (existing) return existing;
    const baseEval = evaluatePosition(
      nb,
      nh,
      side,
      difficulty,
      engineOpts,
      opp,
      situational,
      state.moveCount + 1,
      commanderDirective,
    );
    const created: RootScoredMove = {move: legalMove, score: baseEval};
    scored.push(created);
    scoredByKey.set(key, created);
    return created;
  };

  const isOwnKingSafeFromImmediateMate = (nb: Board, nh: Hands): boolean => {
    if (findOnePlyMate(nb, nh, opp)) return false;
    const afterState: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };
    const oppMate3 = findForcedMate(afterState, {
      minPlies: 3,
      maxPlies: difficulty === 'master' ? 5 : 3,
      maxTimeMs: difficulty === 'master' ? 6 : 4,
      maxNodes: difficulty === 'master' ? 1400 : 750,
    });
    return !oppMate3.hasMate;
  };

  const biasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];
  const matLead = situational?.matDiff ?? 0;
  const conversionUrgency =
    matLead >= 500
      ? Math.min(1.5, 1.25 + clampNumber((matLead - 500) / 1000, 0, 1) * 0.25)
      : 1.0;
  const bestSearchScore = bestSearchScoreRef ?? scored[0].score;
  const oppKing = findKing(state.board, opp);
  const oppEscapesBefore = oppKing ? countKingSafeEscapes(state.board, opp) : 8;

  let appliedHisshi = false;
  if (hisshiMoves.length > 0) {
    for (let i = 0; i < hisshiMoves.length; i++) {
      if (isCancelled()) return;
      const matched = findMatchingLegalMove(hisshiMoves[i].move, legalMoves);
      if (!matched) continue;
      const {board: nb, hands: nh} = applyMoveRaw(
        state.board,
        state.hands,
        matched,
        side,
      );
      if (!isOwnKingSafeFromImmediateMate(nb, nh)) continue;
      const entry = ensureEntry(matched, nb, nh);
      // Fix 1.4: Never corrupt winning or negative losing-mate scores
      if (Math.abs(entry.score) > MATE_SCORE_GUARD) continue;

      // Fix 1.4: Verify that a negative-SEE / piece-hanging Hisshi candidate (like `109. ▲４三龍馬`)
      // STILL forces immediate mate even after the opponent captures it (`110. △同金`)!
      const moveSeeH = evaluateMoveSEE(state.board, matched, side);
      const capPieceH =
        matched.captured ??
        (!matched.isDrop
          ? (state.board[matched.toRow]?.[matched.toCol] ?? null)
          : null);
      const ownCapGainH =
        capPieceH && capPieceH.side === opp
          ? getCaptureValue(capPieceH.type, capPieceH.promoted)
          : 0;
      const threatAfterH = getMaxPieceSeeThreatVerified(nb, nh, side, opp, true);
      const hangsPieceOnHisshi =
        moveSeeH < -MINOR_KL_HANG_THRESHOLD ||
        Math.max(0, threatAfterH.maxMajorSee - ownCapGainH) >=
          MAJOR_HANG_THRESHOLD ||
        Math.max(0, threatAfterH.maxAnySee - ownCapGainH) >=
          MINOR_KL_HANG_THRESHOLD;
      if (hangsPieceOnHisshi) {
        let verifiedSacrificeMate = false;
        const refCap = threatAfterH.bestMajorCapture ?? threatAfterH.bestOppCapture;
        if (refCap) {
          const {board: afterCapB, hands: afterCapH} = applyMoveRaw(
            nb,
            nh,
            refCap,
            opp,
          );
          if (findOnePlyMate(afterCapB, afterCapH, side)) {
            verifiedSacrificeMate = true;
          } else if (!isInCheck(afterCapB, side)) {
            const m3 = findForcedMate(
              {
                ...state,
                board: afterCapB,
                hands: afterCapH,
                turn: side,
                resolution: {type: 'ONGOING'},
              },
              {minPlies: 3, maxPlies: 3, maxTimeMs: 5, maxNodes: 900},
            );
            if (m3.hasMate) verifiedSacrificeMate = true;
          }
        }
        if (!verifiedSacrificeMate) continue;
      }

      if (!entry.sharedHisshi) {
        const hisshiBonus = Math.round(
          18500 *
            (biasW.tsumeroBonusMul > 1 ? 1.05 : 1) *
            (conversionUrgency > 1 ? 1.06 : 1),
        );
        entry.createdTsumero = true;
        entry.sharedHisshi = true;
        entry.hisshiBonusApplied = hisshiBonus;
        entry.score += hisshiBonus;
      }
      appliedHisshi = true;
    }
  }

  let appliedTsumero = false;
  if (!appliedHisshi && tsumeroMoves.length > 0) {
    for (let i = 0; i < tsumeroMoves.length; i++) {
      if (isCancelled()) return;
      const cand = tsumeroMoves[i];
      const matched = findMatchingLegalMove(cand.move, legalMoves);
      if (!matched) continue;

      // Reject negative-exchange drops/moves just for an easily-plugged threat
      const moveSee = evaluateMoveSEE(state.board, matched, side);
      if (matched.isDrop ? moveSee < 0 : moveSee < -TINY_SEE_TOLERANCE) {
        continue;
      }

      const {board: nb, hands: nh} = applyMoveRaw(
        state.board,
        state.hands,
        matched,
        side,
      );
      if (!isOwnKingSafeFromImmediateMate(nb, nh)) continue;

      const capPiece =
        matched.captured ??
        (!matched.isDrop
          ? (state.board[matched.toRow]?.[matched.toCol] ?? null)
          : null);
      const ownCapGain =
        capPiece && capPiece.side === opp
          ? getCaptureValue(capPiece.type, capPiece.promoted)
          : 0;
      const majThreat = getMaxPieceSeeThreatVerified(nb, nh, side, opp, true);
      const netMajLoss = Math.max(0, majThreat.maxMajorSee - ownCapGain);
      const netAnyLoss = Math.max(0, majThreat.maxAnySee - ownCapGain);
      if (
        netMajLoss >= MAJOR_HANG_THRESHOLD ||
        netAnyLoss >= MINOR_KL_HANG_THRESHOLD
      ) {
        let refutedByImmediateMate = false;
        if (majThreat.bestOppCapture) {
          const {board: afterCapB, hands: afterCapH} = applyMoveRaw(
            nb,
            nh,
            majThreat.bestOppCapture,
            opp,
          );
          if (findOnePlyMate(afterCapB, afterCapH, side)) {
            refutedByImmediateMate = true;
          } else if (!isInCheck(afterCapB, side)) {
            const m3 = findForcedMate(
              {
                ...state,
                board: afterCapB,
                hands: afterCapH,
                turn: side,
                resolution: {type: 'ONGOING'},
              },
              {minPlies: 3, maxPlies: 3, maxTimeMs: 4, maxNodes: 800},
            );
            if (m3.hasMate) refutedByImmediateMate = true;
          }
        }
        if (!refutedByImmediateMate) continue;
      }

      const entry = ensureEntry(matched, nb, nh);
      const rawBaseTs = entry.rawSearchScore ?? entry.score;
      if (
        Math.abs(rawBaseTs) > MATE_SCORE_GUARD ||
        Math.abs(entry.score) > MATE_SCORE_GUARD
      ) {
        continue;
      }
      // Search-confirmed gate: compare cleanly against the raw search baseline!
      if (rawBaseTs < bestSearchScore - 160) continue;

      if (!entry.sharedTsumero) {
        entry.createdTsumero = true;
        entry.sharedTsumero = true;
        const escapesAfter = oppKing ? countKingSafeEscapes(nb, opp) : 8;
        const shrinksEscapes = escapesAfter < oppEscapesBefore;
        const isMinorDrop =
          matched.isDrop &&
          (matched.pieceType === 'G' ||
            matched.pieceType === 'S' ||
            matched.pieceType === 'N' ||
            matched.pieceType === 'L');
        // P1 #1 & P3 #10: Apply tsumero bonus cleanly against raw search baseline (no compounding on style shift!)
        const tsumeroBonus = computeStyledTsumeroBonus(
          engineOpts,
          cand.matePlies,
          shrinksEscapes,
          isMinorDrop && !shrinksEscapes,
        );
        const baselineWithLoop = rawBaseTs + (entry.rawBacktrackPenalty ?? 0);
        entry.score = baselineWithLoop + tsumeroBonus;
      }
      appliedTsumero = true;
    }
  }

  if (
    !appliedHisshi &&
    !appliedTsumero &&
    !ownKingUnderThreat &&
    nitesukiMoves.length > 0 &&
    scored[0].score < 12000
  ) {
    const topMoveSee = evaluateMoveSEE(state.board, scored[0].move, side);
    const topIsMaterialWin = Boolean(
      scored[0].move.captured && topMoveSee >= FREE_PAWN_SEE_THRESHOLD,
    );
    if (!topIsMaterialWin) {
      for (let i = 0; i < nitesukiMoves.length; i++) {
        if (isCancelled()) return;
        const cand = nitesukiMoves[i];
        const matched = findMatchingLegalMove(cand.move, legalMoves);
        if (!matched) continue;
        const moveSee = evaluateMoveSEE(state.board, matched, side);
        if (moveSee < 0) continue;
        const {board: nb, hands: nh} = applyMoveRaw(
          state.board,
          state.hands,
          matched,
          side,
        );
        if (findOnePlyMate(nb, nh, opp)) continue;

        const capPiece =
          matched.captured ??
          (!matched.isDrop
            ? (state.board[matched.toRow]?.[matched.toCol] ?? null)
            : null);
        const ownCapGain =
          capPiece && capPiece.side === opp
            ? getCaptureValue(capPiece.type, capPiece.promoted)
            : 0;
        const threatAfter = getMaxPieceSeeThreatVerified(
          nb,
          nh,
          side,
          opp,
          true,
        );
        if (
          Math.max(0, threatAfter.maxMajorSee - ownCapGain) >=
            MAJOR_HANG_THRESHOLD ||
          Math.max(0, threatAfter.maxAnySee - ownCapGain) >=
            MINOR_KL_HANG_THRESHOLD
        ) {
          continue;
        }

        const entry = ensureEntry(matched, nb, nh);
        const rawBaseNt = entry.rawSearchScore ?? entry.score;
        if (
          Math.abs(rawBaseNt) > MATE_SCORE_GUARD ||
          Math.abs(entry.score) > MATE_SCORE_GUARD
        ) {
          continue;
        }
        // Light tie-breaker nudge ONLY when already search-competitive against raw baseline
        if (rawBaseNt < bestSearchScore - 120) continue;
        if (!entry.sharedNitesuki && !entry.isSeeBlunder) {
          entry.createdNitesuki = true;
          entry.sharedNitesuki = true;
          const rawNiteBonus =
            (cand.matePlies === 1 ? 24 : 18) +
            (engineOpts.tacticalBias === 'attack_race' ? 4 : 0);
          applySoftPrefWithCombinedCap(
            entry,
            clampNumber(rawNiteBonus, 15, 30),
          );
        }
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
}


function applyEndgameTacticalBonuses(
  state: ShogiState,
  scored: RootScoredMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  budgetMs: number,
  isCancelled: () => boolean,
  situational?: SituationalContext,
  bestSearchScoreRef?: number,
): void {
  if (!engineOpts.useEndgameSpecialty || difficulty === 'beginner') return;
  if (scored.length === 0 || Math.abs(scored[0].score) > MATE_SCORE_GUARD) return;

  const side = state.turn;
  const opp = oppositeSide(side);
  const oppKing = findKing(state.board, opp);
  if (!oppKing) return;
  const atkGearMul = situational?.dynamicAttackMul ?? 1.0;
  const bestSearchScore = bestSearchScoreRef ?? scored[0].score;

  // Measure current enemy King ring state so we reward moves that actively tighten the net
  const beforeRing = evaluateKingRingPressure(
    state.board,
    oppKing,
    side,
    state.hands[side],
    1.0,
    1.0,
  );

  // Trigger whenever attacking pieces, promoted pieces, or hand pieces make endgame tactics plausible
  let handCount = 0;
  for (const hType of HAND_ORDER) {
    handCount += state.hands[side][hType];
  }

  const maxCandidates = difficulty === 'master' ? 10 : 7;
  const topWindow = Math.min(scored.length, difficulty === 'master' ? 14 : 10);
  const nearCandidates: number[] = [];
  for (let i = 0; i < topWindow && nearCandidates.length < maxCandidates; i++) {
    const m = scored[i].move;
    const dist = Math.max(
      Math.abs(m.toRow - oppKing[0]),
      Math.abs(m.toCol - oppKing[1]),
    );
    const see = evaluateMoveSEE(state.board, m, side);
    // Do not waste tactical budget on negative-SEE blunders (unless top 2 moves)
    if (i >= 2 && see < -FREE_PAWN_SEE_THRESHOLD) continue;
    if (
      dist <= 3 ||
      handCount >= 2 ||
      m.promote ||
      beforeRing.attackedRingSquares >= 2
    ) {
      nearCandidates.push(i);
    }
  }
  if (nearCandidates.length === 0) return;

  const deadline = performance.now() + budgetMs;
  const biasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];
  const matLead = situational?.matDiff ?? 0;
  const rootMatUrgency =
    matLead >= 500
      ? 1.25 + clampNumber((matLead - 500) / 1000, 0, 1) * 0.25
      : 1.0;
  const rootPlyUrgency =
    isCommanderThinkingMode(engineOpts.thinkingMode)
      ? state.moveCount >= 60
        ? 1.0 + clampNumber((state.moveCount - 60) / 100, 0, 1) * 0.3
        : 1.0
      : state.moveCount >= 100
        ? 1.25 + clampNumber((state.moveCount - 100) / 80, 0, 1) * 0.25
        : 1.0;
  const conversionUrgency = Math.min(
    1.5,
    Math.max(rootMatUrgency, rootPlyUrgency),
  );

  for (const idx of nearCandidates) {
    if (isCancelled() || performance.now() > deadline) break;
    const entry = scored[idx];
    if (
      Math.abs(entry.score) > MATE_SCORE_GUARD ||
      entry.sharedHisshi ||
      entry.sharedTsumero
    ) {
      continue;
    }
    const see = evaluateMoveSEE(state.board, entry.move, side);
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      entry.move,
      side,
    );

    const afterState: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };

    // Ensure opponent doesn't immediately mate us first!
    if (findOnePlyMate(nb, nh, opp)) {
      entry.score -= 38000;
      continue;
    }
    if (difficulty === 'master' || difficulty === 'intermediate') {
      // 中級・上級とも自玉 3手詰み検査を行い、先に詰まされる手への必至ボーナス誤付与を防ぐ
      const oppImmMate = findForcedMate(afterState, {
        minPlies: 3,
        maxPlies: 3,
        maxTimeMs: difficulty === 'master' ? 4 : 2.5,
        maxNodes: difficulty === 'master' ? 650 : 400,
      });
      if (oppImmMate.hasMate) {
        entry.score -= 35000;
        continue;
      }
    }

    // Net-tightening bonus for non-blunder moves that shrink enemy King's escape squares
    // (For `king_commander`, escape-square reduction is scored ONCE cleanly in `evaluateMovePurposeAutonomy`
    //  under Pillar 2 to prevent double-counting; `holistic` stays 100% untouched!)
    if (
      !isCommanderThinkingMode(engineOpts.thinkingMode) &&
      see >= -FREE_PAWN_SEE_THRESHOLD
    ) {
      const afterOppKing = findKing(nb, opp);
      const afterRing = evaluateKingRingPressure(
        nb,
        afterOppKing,
        side,
        nh[side],
        1.0,
        1.0,
      );
      if (
        afterRing.attackedRingSquares >= 2 &&
        afterRing.safeEscapeSquares < beforeRing.safeEscapeSquares
      ) {
        applySoftPrefWithCombinedCap(
          entry,
          Math.min(
            40,
            Math.round(
              (beforeRing.safeEscapeSquares - afterRing.safeEscapeSquares) *
                16 *
                atkGearMul *
                biasW.escapeRestrictMul *
                conversionUrgency,
            ),
          ),
        );
      }
    }

    // Checks are already handled by mate search; gate safe-check nudge strictly on concrete tactical value
    if (isInCheck(nb, opp)) {
      if (
        see >= 0 &&
        checkAchievesConcreteValue(
          state.board,
          nb,
          nh,
          entry.move,
          side,
          opp,
          see,
        )
      ) {
        applySoftPrefWithCombinedCap(
          entry,
          Math.min(28, Math.round(18 * atkGearMul * biasW.tsumeroBonusMul)),
        );
      }
      continue;
    }

    // Do not reward creating a Tsumero by blundering a major/minor piece for nothing
    if (see < -MINOR_KL_HANG_THRESHOLD) continue;

    const remMs = deadline - performance.now();
    if (remMs <= 2) break;

    const ts = findTsumero(afterState, {
      maxPlies: 3,
      maxTimeMs: Math.min(7, remMs),
      maxNodes: 1150,
    });
    if (ts.isTsumero && ts.threatMatePlies) {
      // Check for unstoppable 必至 first (always genuine!)
      let isHisshiMove = false;
      const remHisshi = deadline - performance.now();
      if (remHisshi > 6) {
        const hs = findHisshi(afterState, ts, {
          maxTimeMs: Math.min(difficulty === 'master' ? 12 : 8, remHisshi),
          maxPlies: 3,
          delayBudget: 1,
        });
        isHisshiMove = hs.isHisshi;
      }

      // Sync with Upgrade 1 practical real-tsumero standard: reject hollow fake tsumero
      // (like `▲７二龍馬` captured for free/gain dissolving the threat)
      const isRealTsumero =
        isHisshiMove ||
        isPracticalTsumeroMove(
          state.board,
          state.hands,
          side,
          entry.move,
          nb,
          nh,
          3,
          {
            skipSelfMateCheck: true,
            budgetMs: Math.min(4.0, Math.max(1.5, deadline - performance.now())),
          },
        );

      if (isRealTsumero) {
        entry.createdTsumero = true;

        if (isHisshiMove) {
          const hisshiBonus = Math.round(
            18000 *
              (biasW.tsumeroBonusMul > 1 ? 1.05 : 1) *
              (conversionUrgency > 1 ? 1.08 : 1),
          );
          entry.hisshiBonusApplied = hisshiBonus;
          entry.score += hisshiBonus;
          break; // Found unstoppable brinkmate!
        }

        // P1 #1 & P3 #10: Apply search-confirmed Tsumero bonus cleanly against raw search baseline
        // (never compounding on top of already-shifted style/autonomy scores!).
        const cleanSeeForTsumero = entry.move.isDrop
          ? see >= 0
          : see >= -TINY_SEE_TOLERANCE;
        const rawBaseEnd = entry.rawSearchScore ?? entry.score;
        if (cleanSeeForTsumero && rawBaseEnd >= bestSearchScore - 160) {
          const tsumeroBonus = computeStyledTsumeroBonus(
            engineOpts,
            ts.threatMatePlies,
            false,
            false,
          );
          entry.score =
            rawBaseEnd + (entry.rawBacktrackPenalty ?? 0) + tsumeroBonus;
        }
      }
    } else if (
      conversionUrgency >= 1.25 &&
      idx < 4 &&
      see >= 0 &&
      entry.score >= bestSearchScore - 120
    ) {
      // Light tie-breaker nudge (+15..+30) for practical 二手すき
      const remNite = deadline - performance.now();
      if (remNite > 7) {
        const ns = findPracticalNitesuki(afterState, {
          maxTimeMs: Math.min(6, remNite - 2),
          maxCandidates: 10,
        });
        if (ns.isNitesuki) {
          entry.createdNitesuki = true;
          applySoftPrefWithCombinedCap(
            entry,
            clampNumber(Math.round(18 * conversionUrgency), 15, 30),
          );
        }
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
}


/**
 * Upgrade 1 — Practical 4-Condition Tsumero (`実戦詰めろ`) Root Priority (`king_commander` ONLY):
 * Connects the shared `endgameAnalyzer.ts` practical 4-condition tsumero verification directly
 * into root selection for `king_commander` (`medium`/`hard`) so genuine practical tsumero moves
 * (such as `60. △３九角打` threatening `△２八銀打` mate + attacking `４八金`) cleanly outrank
 * quiet distant moves (such as `60. △７九角打`), while staying fast & strictly below forced mate
 * and Hisshi, and respecting own-King defense if own King faces immediate mate or tsumero!
 */
function applyKingCommanderPracticalTsumeroPriority(
  state: ShogiState,
  scored: RootScoredMove[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  budgetMs: number,
  isCancelled: () => boolean,
  situational?: SituationalContext,
  commanderDirective?: KingCommanderDirective | null,
  options?: ChooseAIMoveOptions,
  bestSearchScoreRef?: number,
): void {
  if (
    !isCommanderThinkingMode(engineOpts.thinkingMode) ||
    !engineOpts.useEndgameSpecialty ||
    difficulty === 'beginner'
  ) {
    return;
  }
  if (scored.length === 0) return;
  // Already have a forced mate (winning or losing) or unstoppable Hisshi at root
  if (scored[0].score >= 15000 || scored[0].score < -MATE_SCORE_GUARD) return;

  const side = state.turn;
  const opp = oppositeSide(side);
  const oppKing = findKing(state.board, opp);
  if (!oppKing) return;
  // Do not prioritize offensive tsumero while own King is currently in check
  if (isInCheck(state.board, side)) return;
  const bestSearchScore = bestSearchScoreRef ?? scored[0].score;
  const oppEscapesBefore = countKingSafeEscapes(state.board, opp);

  const ownKingInTsumero = Boolean(
    options?.knownAnalysis?.tsumero?.isTsumero &&
      options.knownAnalysis.tsumero.defender === side,
  );
  const deadline = performance.now() + budgetMs;
  const biasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];
  const atkGearMul = situational?.dynamicAttackMul ?? 1.0;
  const matLead = situational?.matDiff ?? 0;
  const conversionUrgency =
    matLead >= 500
      ? Math.min(1.5, 1.25 + clampNumber((matLead - 500) / 1000, 0, 1) * 0.25)
      : 1.0;

  // 1. Fast self-mate safety sweep on top 4 search candidates so suicidal top moves are caught immediately
  const topSelfCheck = Math.min(scored.length, 4);
  for (let i = 0; i < topSelfCheck; i++) {
    if (isCancelled() || performance.now() > deadline - 4) break;
    const entry = scored[i];
    if (Math.abs(entry.score) > MATE_SCORE_GUARD) continue;
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      entry.move,
      side,
    );
    if (findOnePlyMate(nb, nh, opp)) {
      entry.score -= 38000;
      continue;
    }
    if (difficulty === 'master' && performance.now() < deadline - 6) {
      const oppImm3 = findForcedMate(
        {
          ...state,
          board: nb,
          hands: nh,
          turn: opp,
          resolution: {type: 'ONGOING'},
        },
        {
          minPlies: 3,
          maxPlies: 3,
          maxTimeMs: 3.5,
          maxNodes: 600,
        },
      );
      if (oppImm3.hasMate) {
        entry.score -= 35000;
      }
    }
  }

  // 2. Collect tight forcing candidate pool near `oppKing` (up to 16 for master, 12 for intermediate):
  //    - Drops or moves landing within Chebyshev distance <= 3 of `oppKing`, OR
  //    - Slider moves/drops (`R`/`B`/`+R`/`+B`/`L`) whose ray directly hits `oppKing`'s 8-ring!
  interface ForcingCand {
    entry: RootScoredMove;
    fromLegalOnly: boolean;
    prio: number;
    see: number;
  }
  const scoredByKey = new Map<string, RootScoredMove>();
  for (let i = 0; i < scored.length; i++) {
    scoredByKey.set(getDefenseMoveKey(scored[i].move), scored[i]);
  }

  const forcingPool: ForcingCand[] = [];
  const seenKeys = new Set<string>();

  const considerMove = (
    m: ShogiMove,
    existingEntry: RootScoredMove | null,
  ): void => {
    const mKey = getDefenseMoveKey(m);
    if (seenKeys.has(mKey)) return;
    if (
      existingEntry &&
      (existingEntry.isSeeBlunder ||
        Math.abs(existingEntry.score) > MATE_SCORE_GUARD)
    ) {
      return;
    }
    const dist = Math.max(
      Math.abs(m.toRow - oppKing[0]),
      Math.abs(m.toCol - oppKing[1]),
    );
    const fromR = m.isDrop ? -1 : (m.fromRow ?? -1);
    const fromC = m.isDrop ? -1 : (m.fromCol ?? -1);
    const fromP =
      !m.isDrop && fromR >= 0 && fromC >= 0 ? state.board[fromR]?.[fromC] : null;
    const promotedAfter = Boolean(fromP?.promoted || m.promote);
    const isSlider =
      m.pieceType === 'R' ||
      m.pieceType === 'B' ||
      (m.pieceType === 'L' && !promotedAfter);

    let ringHits = 0;
    if (dist <= 3 || isSlider) {
      ringHits = countPieceKingRingAttacks(
        state.board,
        m.toRow,
        m.toCol,
        m.pieceType,
        promotedAfter,
        side,
        oppKing,
        fromR,
        fromC,
      );
    }
    const qualifies = dist <= 3 || (isSlider && ringHits > 0);
    if (!qualifies) return;

    const see = evaluateMoveSEE(state.board, m, side);
    if (see < -MINOR_KL_HANG_THRESHOLD) return;

    let prio = 0;
    if (dist === 1) prio += 320;
    else if (dist === 2) prio += 220;
    else if (dist === 3) prio += 130;
    else prio += 80;

    if (ringHits > 0) prio += 140 + Math.min(3, ringHits) * 35;
    if (m.isDrop) {
      if (m.pieceType === 'R' || m.pieceType === 'B') prio += 125;
      else if (m.pieceType === 'G' || m.pieceType === 'S') prio += 115;
      else if (m.pieceType === 'N') prio += 70;
    } else {
      if (m.promote) prio += 120;
      if (fromP?.promoted) prio += 75;
    }
    if (m.captured) prio += 90;
    if (see < -FREE_PAWN_SEE_THRESHOLD) prio -= 90;
    if (existingEntry) {
      prio += clampNumber(existingEntry.score, -900, 900) * 0.14;
    } else {
      prio -= 30;
    }

    seenKeys.add(mKey);
    forcingPool.push({
      entry: existingEntry ?? {move: m, score: 0},
      fromLegalOnly: existingEntry === null,
      prio,
      see,
    });
  };

  for (let i = 0; i < scored.length; i++) {
    considerMove(scored[i].move, scored[i]);
  }
  // Also include up to 4 high-priority near-King forcing drops (`R`/`B`/`G`/`S`) from `legalMoves`
  // in case a killer drop like `△３九角打` was ever truncated outside `rootCandidates`
  let extraLegalDrops = 0;
  for (let i = 0; i < legalMoves.length && extraLegalDrops < 8; i++) {
    const lm = legalMoves[i];
    if (
      !lm.isDrop ||
      (lm.pieceType !== 'R' &&
        lm.pieceType !== 'B' &&
        lm.pieceType !== 'G' &&
        lm.pieceType !== 'S')
    ) {
      continue;
    }
    const k = getDefenseMoveKey(lm);
    if (scoredByKey.has(k)) continue;
    const d = Math.max(
      Math.abs(lm.toRow - oppKing[0]),
      Math.abs(lm.toCol - oppKing[1]),
    );
    if (d <= 3 || ((lm.pieceType === 'R' || lm.pieceType === 'B') && d <= 4)) {
      considerMove(lm, null);
      extraLegalDrops += 1;
    }
  }

  if (forcingPool.length === 0) return;
  forcingPool.sort((a, b) => b.prio - a.prio);

  const maxCandidates = difficulty === 'master' ? 16 : 12;
  const inspectCount = Math.min(forcingPool.length, maxCandidates);
  const mateCheckPly = difficulty === 'master' ? 5 : 3;

  let foundHisshi = false;
  let foundPracticalTsumero = false;
  const nitesukiFallback: {
    entry: RootScoredMove;
    afterState: ShogiState;
  }[] = [];

  for (let i = 0; i < inspectCount; i++) {
    if (isCancelled() || performance.now() > deadline) break;
    const cand = forcingPool[i];
    if (cand.entry.sharedHisshi || cand.entry.sharedTsumero) {
      if (cand.entry.sharedHisshi) foundHisshi = true;
      if (cand.entry.sharedTsumero) foundPracticalTsumero = true;
      continue;
    }
    const m = cand.entry.move;
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      m,
      side,
    );

    // Self-mate guard: never reward a move that lets opponent mate us immediately!
    if (findOnePlyMate(nb, nh, opp)) {
      if (!cand.fromLegalOnly) cand.entry.score -= 38000;
      continue;
    }

    const afterState: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };

    // Checking moves are already handled by forced-mate search; gate safe-check nudge strictly on concrete tactical value
    if (isInCheck(nb, opp)) {
      if (
        !cand.fromLegalOnly &&
        cand.see >= 0 &&
        checkAchievesConcreteValue(state.board, nb, nh, m, side, opp, cand.see)
      ) {
        applySoftPrefWithCombinedCap(
          cand.entry,
          Math.min(26, Math.round(16 * atkGearMul * biasW.tsumeroBonusMul)),
        );
      }
      continue;
    }

    const remMs = deadline - performance.now();
    if (remMs <= 2.0) break;

    const ts = findTsumero(afterState, {
      maxPlies: 3,
      maxTimeMs: Math.min(difficulty === 'master' ? 5.5 : 4.0, remMs),
      maxNodes: difficulty === 'master' ? 1050 : 750,
    });

    if (ts.isTsumero && ts.threatMatePlies) {
      // Check unstoppable Hisshi first
      let isHisshiMove = false;
      const remHisshi = deadline - performance.now();
      if (remHisshi > 5.0) {
        const hs = findHisshi(afterState, ts, {
          maxTimeMs: Math.min(difficulty === 'master' ? 10 : 7, remHisshi),
          maxPlies: 3,
          delayBudget: 1,
        });
        isHisshiMove = hs.isHisshi;
      }

      // Strictly verify ALL 4 practical conditions from `endgameAnalyzer.ts`
      // (Condition ① not refuted by free/profitable capture of moved/dropped piece,
      //  Condition ② doesn't hang another friendly Major/Gold/Silver dissolving threat,
      //  Condition ③ doesn't leave own King in immediate 1/3/5-ply mate — also handles ownKingInTsumero!)
      const remPrac = deadline - performance.now();
      let isGenuinePractical = false;
      if (isHisshiMove) {
        // Even for Hisshi, verify Condition ③ (own King not in immediate mate!)
        const oppCounterMate =
          remPrac > 1.5
            ? findForcedMate(afterState, {
                minPlies: 3,
                maxPlies: ownKingInTsumero ? 5 : 3,
                maxTimeMs: Math.min(4.0, remPrac),
                maxNodes: 750,
              })
            : {hasMate: false};
        isGenuinePractical = !oppCounterMate.hasMate;
      } else {
        isGenuinePractical = isPracticalTsumeroMove(
          state.board,
          state.hands,
          side,
          m,
          nb,
          nh,
          mateCheckPly,
          {
            skipSelfMateCheck: false,
            budgetMs: Math.min(5.0, Math.max(2.0, remPrac)),
            mode: 'tsumero',
          },
        );
      }

      if (isGenuinePractical) {
        if (cand.fromLegalOnly) {
          cand.entry.score = evaluatePosition(
            nb,
            nh,
            side,
            difficulty,
            engineOpts,
            opp,
            situational,
            state.moveCount + 1,
            commanderDirective,
          );
          cand.entry.rawSearchScore = cand.entry.score;
          scored.push(cand.entry);
          scoredByKey.set(getDefenseMoveKey(m), cand.entry);
        }

        cand.entry.createdTsumero = true;
        foundPracticalTsumero = true;

        if (isHisshiMove) {
          foundHisshi = true;
          const hisshiBonus = Math.round(
            18000 *
              (biasW.tsumeroBonusMul > 1 ? 1.05 : 1) *
              (conversionUrgency > 1 ? 1.08 : 1),
          );
          cand.entry.hisshiBonusApplied = hisshiBonus;
          cand.entry.score += hisshiBonus;
          break; // Unstoppable brinkmate takes top priority below forced mate!
        }

        // P1 #1 & P3 #10: Apply search-confirmed practical Tsumero bonus cleanly against
        // the raw search baseline (never compounding on top of already-shifted style/autonomy!).
        const cleanSee = m.isDrop
          ? cand.see >= 0
          : cand.see >= -TINY_SEE_TOLERANCE;
        const rawBaseKcTs = cand.entry.rawSearchScore ?? cand.entry.score;
        if (
          cleanSee &&
          Math.abs(rawBaseKcTs) <= MATE_SCORE_GUARD &&
          rawBaseKcTs >= bestSearchScore - 160
        ) {
          const escapesAfter = countKingSafeEscapes(nb, opp);
          const shrinksEscapes = escapesAfter < oppEscapesBefore;
          const isMinorDrop =
            m.isDrop &&
            (m.pieceType === 'G' ||
              m.pieceType === 'S' ||
              m.pieceType === 'N' ||
              m.pieceType === 'L');
          const tsumeroBonus = computeStyledTsumeroBonus(
            engineOpts,
            ts.threatMatePlies,
            shrinksEscapes,
            isMinorDrop && !shrinksEscapes,
          );
          cand.entry.score =
            rawBaseKcTs + (cand.entry.rawBacktrackPenalty ?? 0) + tsumeroBonus;
        }
      }
    } else if (
      !foundHisshi &&
      !foundPracticalTsumero &&
      !ownKingInTsumero &&
      conversionUrgency >= 1.25 &&
      !cand.fromLegalOnly &&
      cand.see >= 0 &&
      cand.entry.score >= bestSearchScore - 120 &&
      nitesukiFallback.length < 4
    ) {
      nitesukiFallback.push({
        entry: cand.entry,
        afterState,
      });
    }
  }

  // Light 二手すき nudge (+15..+30) ONLY when already search-competitive (never overrides stronger attacks)
  if (!foundHisshi && !foundPracticalTsumero && nitesukiFallback.length > 0) {
    for (let i = 0; i < nitesukiFallback.length; i++) {
      const remNite = deadline - performance.now();
      if (isCancelled() || remNite <= 6) break;
      const item = nitesukiFallback[i];
      const ns = findPracticalNitesuki(item.afterState, {
        maxTimeMs: Math.min(5.5, remNite - 2),
        maxCandidates: 10,
      });
      if (ns.isNitesuki) {
        item.entry.createdNitesuki = true;
        applySoftPrefWithCombinedCap(
          item.entry,
          clampNumber(Math.round(18 * conversionUrgency), 15, 30),
        );
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
}


/**
 * Anti-Stalling & Root Missed-Free-Capture Guard:
 * 1. Anti-Stalling when winning: penalizes repeating recent board positions (`state.history`)
 *    and aimless back-and-forth shuffling when ahead (`> +150`) so the AI converts advantages
 *    into clean checkmates instead of shuffling promoted pieces.
 * 2. Missed-Free-Capture Guard: ensures that when no forced mate / 必至 is found, the AI NEVER
 *    passes up a huge positive-SEE free capture (e.g. a Pawn capturing a Rook/Bishop/Dragon/Horse/Gold
 *    right in front of it) for an inferior passive move due to shallow cutoff or search noise.
 */
function resolveRecentOwnMoves(
  state: ShogiState,
  side: Side,
  options?: ChooseAIMoveOptions,
): {
  lastOwnMove: ShogiMove | null;
  recentOwnMoves: ShogiMove[];
  earlyRookMoves: number;
} {
  const recentOwnMoves: ShogiMove[] = [];
  let earlyRookMoves = 0;

  if (state.kifu.length > 0) {
    for (let i = state.kifu.length - 1; i >= 0; i--) {
      const k = state.kifu[i];
      if (k.side !== side) continue;
      if (recentOwnMoves.length < 4) {
        recentOwnMoves.push(k.move);
      }
      if (
        k.moveNumber <= 30 &&
        !k.move.isDrop &&
        k.move.pieceType === 'R' &&
        !k.move.captured
      ) {
        earlyRookMoves += 1;
      }
    }
  } else if (options?.recentMoves && options.recentMoves.length > 0) {
    // Fallback when caller supplies `recentMoves` without full `state.kifu`
    for (let i = options.recentMoves.length - 2; i >= 0; i -= 2) {
      const m = options.recentMoves[i];
      if (m) {
        recentOwnMoves.push(m);
        if (!m.isDrop && m.pieceType === 'R' && !m.captured) {
          earlyRookMoves += 1;
        }
      }
      if (recentOwnMoves.length >= 4) break;
    }
  }

  const lastOwnMove =
    options?.lastOwnMove !== undefined
      ? options.lastOwnMove
      : (recentOwnMoves[0] ?? null);

  return {lastOwnMove, recentOwnMoves, earlyRookMoves};
}


function applyAntiStallingAndFreeCaptureGuard(
  state: ShogiState,
  scored: RootScoredMove[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  situational?: SituationalContext,
  options?: ChooseAIMoveOptions,
): RootScoredMove[] {
  if (scored.length === 0) return scored;

  const side = state.turn;
  const opp = oppositeSide(side);
  const topBaseScore = scored[0].score;
  const inCheckNow = isInCheck(state.board, side);
  const underKnownTsumero = Boolean(
    options?.knownAnalysis?.tsumero?.isTsumero &&
      options.knownAnalysis.tsumero.defender === side,
  );
  const ownKing = findKing(state.board, side);
  const oppKing = findKing(state.board, opp);

  const posCounts = new Map<string, number>();
  for (const rec of state.history) {
    posCounts.set(rec.posKey, (posCounts.get(rec.posKey) ?? 0) + 1);
  }

  // Recent 40-ply position-hash map (Group ②.1: expanded from 20 to 40 plies!)
  const recentPosCounts = new Map<string, number>();
  const recentKeySource: string[] =
    options?.recentPositionKeys && options.recentPositionKeys.length > 0
      ? options.recentPositionKeys.slice(-40)
      : state.history.length > 0
        ? state.history.slice(-40).map((h) => h.posKey)
        : recentPositionHashBuffer.slice(-40).map((e) => e.key);
  for (let rk = 0; rk < recentKeySource.length; rk++) {
    const k = recentKeySource[rk];
    recentPosCounts.set(k, (recentPosCounts.get(k) ?? 0) + 1);
  }

  // Recent 12-ply same-side PAWN drop map (for Same-Square Offensive Pawn-Drop Loop Breaker!)
  const recentPawnDrops = getRecentSidePawnDrops(state, side, options, 12);
  const recentPawnDropSqCounts = new Map<number, number>();
  for (let di = 0; di < recentPawnDrops.length; di++) {
    const sq = recentPawnDrops[di].toRow * 9 + recentPawnDrops[di].toCol;
    recentPawnDropSqCounts.set(sq, (recentPawnDropSqCounts.get(sq) ?? 0) + 1);
  }

  const {lastOwnMove, recentOwnMoves, earlyRookMoves} = resolveRecentOwnMoves(
    state,
    side,
    options,
  );
  // Fix 2.2: 12-ply per-piece square-visit history (catches 3-square cycles like `８八金→７八金→６八金→８八金` for BOTH modes)
  if (!options?.skipHistoryRecording) {
    syncRecentPieceHistory(side, state.moveCount);
  }
  const recentSideMovesForCycle = getRecentSidePieceMoves(state, side, options);
  let ownKingSolidCastleNoCrisis = false;
  if (ownKing !== null && !inCheckNow && !underKnownTsumero) {
    const crisis = detectImminentCampCrisis(state.board, side, state.hands);
    if (
      !crisis.hasKingFlankPromotionCrisis &&
      !crisis.hasKingFlankMajorEntryCrisis &&
      !crisis.hasRookBackedCampBreakCrisis &&
      !crisis.hasEnemyCloseGeneralThreat
    ) {
      const [okrC, okcC] = ownKing;
      let gsCnt = 0;
      for (let rr = Math.max(0, okrC - 2); rr <= Math.min(8, okrC + 2); rr++) {
        for (let cc = Math.max(0, okcC - 2); cc <= Math.min(8, okcC + 2); cc++) {
          const pp = state.board[rr][cc];
          if (pp && pp.side === side && (pp.type === 'G' || pp.type === 'S')) {
            gsCnt += 1;
          }
        }
      }
      ownKingSolidCastleNoCrisis = gsCnt >= 3;
    }
  }
  const rootPhase = estimateBoardRealityPhase(state.board, state.hands);

  // Precompute cornered-King state (enemy King on back 2 ranks with <= 2 safe escapes, e.g. １一玉)
  const oppKingRelRow = oppKing
    ? opp === 'SENTE'
      ? oppKing[0]
      : 8 - oppKing[0]
    : 4;
  const oppSafeEscapesBefore = oppKing
    ? countKingSafeEscapes(state.board, opp)
    : 8;
  const oppCornered =
    oppKing !== null && oppKingRelRow >= 7 && oppSafeEscapesBefore <= 2;

  // Precompute own-King ring attack count before move (for dangerous forward King walk guard)
  const ownRingAttacksBefore = ownKing
    ? analyzeOwnKingDefensiveMap(state.board, side, ownKing).threatenedRingCount
    : 0;

  let hasDirectCornerClosingMove = false;
  if (oppCornered && oppKing) {
    const checkWindow = Math.min(scored.length, 16);
    for (let j = 0; j < checkWindow; j++) {
      const cm = scored[j].move;
      if (evaluateMoveSEE(state.board, cm, side) < -40) continue;
      const dOpp = Math.max(
        Math.abs(cm.toRow - oppKing[0]),
        Math.abs(cm.toCol - oppKing[1]),
      );
      if (dOpp <= 2 && cm.pieceType !== 'K') {
        hasDirectCornerClosingMove = true;
        break;
      }
    }
  }

  // --- 1. ANTI-STALLING, ANTI-PING-PONG, BACK-RANK PACING, KING MARCH & CORNERED-KING FINISHING ---
  const inspectCount = Math.min(scored.length, 20);
  for (let i = 0; i < inspectCount; i++) {
    const entry = scored[i];
    if (Math.abs(entry.score) > MATE_SCORE_GUARD) continue; // Never adjust forced mate (positive or negative) or 必至

    const m = entry.move;
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      m,
      side,
    );

    // 1a. Recent Position-Hash Anti-Repetition & Sennichite Avoidance (Group ②.2: active whenever NOT in negative forced-mate band!)
    const givesCheckNow = isInCheck(nb, opp);
    const isDesperateKingCheckEvasion = inCheckNow && m.pieceType === 'K';
    if (state.history.length >= 2 || recentKeySource.length >= 2) {
      const nextKey = computePositionKey(nb, nh, opp);
      const totalSeenCount = posCounts.get(nextKey) ?? 0;
      const recentSeenCount = recentPosCounts.get(nextKey) ?? 0;

      if (totalSeenCount >= 3) {
        // 4th occurrence triggers Sennichite draw or Perpetual Check Foul loss!
        if (givesCheckNow) {
          entry.score -= 42000;
        } else if (
          topBaseScore > -MATE_SCORE_GUARD &&
          !isDesperateKingCheckEvasion
        ) {
          entry.score -= 3500;
        }
      } else if (
        recentSeenCount >= 1 &&
        topBaseScore > -MATE_SCORE_GUARD &&
        !entry.sharedHisshi &&
        !isDesperateKingCheckEvasion
      ) {
        // Decisive stagnation / repetition-avoidance penalty even on 1st repeat within last 40 plies!
        entry.score -= recentSeenCount >= 2 ? 340 : 180;
      } else if (
        totalSeenCount >= 1 &&
        topBaseScore > -MATE_SCORE_GUARD &&
        !entry.sharedHisshi &&
        !isDesperateKingCheckEvasion
      ) {
        entry.score -= 180;
      }
    }

    // 1a-2. Same-Square Offensive Pawn-Drop Loop Breaker (`25〜41手目 ▲２四歩打→△同歩→▲同飛` 連続ループ根絶):
    // Strictly scoped to offensive pawn drops OUTSIDE our own 3-rank camp (`toRow <= 5` SENTE / `toRow >= 3` GOTE)
    // so defensive Rook-head blocks inside our own 3-rank camp (e.g. `27. ▲８七歩打` -> `35. ▲８七歩打`) are NEVER penalized!
    const isOffensivePawnDrop =
      m.isDrop &&
      m.pieceType === 'P' &&
      (side === 'SENTE' ? m.toRow <= 5 : m.toRow >= 3);
    if (
      !inCheckNow &&
      !givesCheckNow &&
      !entry.sharedHisshi &&
      isOffensivePawnDrop
    ) {
      const dropSq = m.toRow * 9 + m.toCol;
      const prevSameSqPawnDrops = recentPawnDropSqCounts.get(dropSq) ?? 0;
      if (prevSameSqPawnDrops >= 1) {
        entry.score -= prevSameSqPawnDrops >= 2 ? 180 : 150;
      }
    }

    if (
      !inCheckNow &&
      !underKnownTsumero &&
      !m.isDrop &&
      !m.captured &&
      !m.promote &&
      !entry.createdTsumero &&
      m.fromRow !== undefined &&
      m.fromCol !== undefined
    ) {
      const escapingThreat =
        evaluateStandingPieceVulnerability(state.board, m.fromRow, m.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;
      const givesCheck = isInCheck(nb, opp);

      // 1b. Group ②.3: Decisive Anti-Ping-Pong & 38-Ply Multi-Square Cycle Penalty
      //     (Applies to BOTH `holistic` AND `king_commander` whenever not already penalized
      //      by `evaluateMovePurposeAutonomy`, preventing double-counting!)
      if (!entry.backtrackPenalized && !escapingThreat && !givesCheck) {
        const isImmediatePingPong = Boolean(
          lastOwnMove &&
            !lastOwnMove.isDrop &&
            lastOwnMove.fromRow !== undefined &&
            lastOwnMove.fromCol !== undefined &&
            m.fromRow === lastOwnMove.toRow &&
            m.fromCol === lastOwnMove.toCol &&
            m.toRow === lastOwnMove.fromRow &&
            m.toCol === lastOwnMove.fromCol,
        );
        if (isImmediatePingPong) {
          entry.score -= 140;
        } else {
          const fromPieceCycle = state.board[m.fromRow]?.[m.fromCol];
          const priorSqVisits = countRecentPieceSquareVisits(
            recentSideMovesForCycle,
            m.pieceType,
            Boolean(fromPieceCycle?.promoted),
            m.toRow * 9 + m.toCol,
          );
          if (priorSqVisits >= 1) {
            const isBackRankGoldCycle =
              m.pieceType === 'G' &&
              (side === 'SENTE'
                ? m.fromRow >= 7 && m.toRow >= 7
                : m.fromRow <= 1 && m.toRow <= 1);
            if (isBackRankGoldCycle && ownKingSolidCastleNoCrisis) {
              entry.score -= priorSqVisits >= 2 ? 110 : 95;
            } else {
              entry.score -= priorSqVisits >= 2 ? 105 : 80;
            }
          } else if (recentOwnMoves.length >= 2) {
            // Fallback check for short-window loop
            for (let rIdx = 1; rIdx < Math.min(recentOwnMoves.length, 3); rIdx++) {
              const prevM = recentOwnMoves[rIdx];
              if (
                !prevM.isDrop &&
                prevM.pieceType === m.pieceType &&
                prevM.fromRow === m.toRow &&
                prevM.fromCol === m.toCol
              ) {
                entry.score -= 75;
                break;
              }
            }
          }
        }
      }

      // 1c. Group ②.3: Suppress aimless promoted-minor sideways/back-rank pacing (`98⇔89⇔99`, `4八→5九→6九→7九`)
      const fromPiece = state.board[m.fromRow]?.[m.fromCol];
      if (
        !escapingThreat &&
        !givesCheck &&
        fromPiece &&
        fromPiece.promoted &&
        fromPiece.type !== 'R' &&
        fromPiece.type !== 'B'
      ) {
        const toDistOpp = oppKing
          ? Math.max(Math.abs(m.toRow - oppKing[0]), Math.abs(m.toCol - oppKing[1]))
          : 9;
        const toDistOwn = ownKing
          ? Math.max(Math.abs(m.toRow - ownKing[0]), Math.abs(m.toCol - ownKing[1]))
          : 9;
        const fromManhOpp = oppKing
          ? Math.abs(m.fromRow - oppKing[0]) + Math.abs(m.fromCol - oppKing[1])
          : 12;
        const toManhOpp = oppKing
          ? Math.abs(m.toRow - oppKing[0]) + Math.abs(m.toCol - oppKing[1])
          : 12;
        const toRelRow = side === 'SENTE' ? m.toRow : 8 - m.toRow;

        if (toDistOpp >= 3 && toDistOwn >= 3 && toManhOpp >= fromManhOpp) {
          if (m.fromRow === m.toRow) {
            entry.score -= 95;
            if (toRelRow === 0) entry.score -= 45;
            if (
              lastOwnMove &&
              !lastOwnMove.isDrop &&
              lastOwnMove.toRow === m.fromRow &&
              lastOwnMove.toCol === m.fromCol
            ) {
              entry.score -= 40;
            }
          } else if (toRelRow <= 1) {
            entry.score -= toRelRow === 0 ? 95 : 80;
          }
        }
      }

      // 1d. Opening Lateral Rook Style Discipline (P2 #5: allow 右四間飛車 relCol === 5 under ibisha_attack)
      if (
        m.pieceType === 'R' &&
        !fromPiece?.promoted &&
        !escapingThreat &&
        !givesCheck &&
        state.moveCount < 30 &&
        m.fromRow === m.toRow &&
        m.fromCol !== m.toCol
      ) {
        const toRelCol = side === 'SENTE' ? m.toCol : 8 - m.toCol;
        if (engineOpts.style === 'ibisha_attack' && toRelCol < 5) {
          entry.score -= 28;
        }
        if (
          !isCommanderThinkingMode(engineOpts.thinkingMode) &&
          earlyRookMoves >= 1
        ) {
          entry.score -= 24;
        }
      }

      // 1d-2. P3 #12: Mild shape penalty when an early Knight jump steps directly onto
      //       own unmoved initial Bishop's open diagonal (Sente ７七桂 blocking ８八角;
      //       Gote ３三桂 blocking ２二角), unless capturing, checking, defending an
      //       immediate threat, or executing an active attack/counter!
      if (
        m.pieceType === 'N' &&
        !fromPiece?.promoted &&
        !escapingThreat &&
        !givesCheck &&
        state.moveCount < 40
      ) {
        const bishopHomeR = side === 'SENTE' ? 7 : 1;
        const bishopHomeC = side === 'SENTE' ? 1 : 7;
        const blockR = side === 'SENTE' ? 6 : 2;
        const blockC = side === 'SENTE' ? 2 : 6;
        const bHome = state.board[bishopHomeR]?.[bishopHomeC];
        if (
          m.toRow === blockR &&
          m.toCol === blockC &&
          bHome &&
          bHome.side === side &&
          bHome.type === 'B' &&
          !bHome.promoted
        ) {
          const fwdDir = side === 'SENTE' ? -1 : 1;
          const nAttR = blockR + 2 * fwdDir;
          const attacksEnemy = Boolean(
            (inBounds(nAttR, blockC - 1) &&
              nb[nAttR][blockC - 1]?.side === opp) ||
              (inBounds(nAttR, blockC + 1) &&
                nb[nAttR][blockC + 1]?.side === opp),
          );
          const defendsImmediateThreat = Boolean(
            isSquareAttackedBy(state.board, blockR, blockC, opp) ||
              blocksEnemySliderIntoOwnCamp(
                state.board,
                blockR,
                blockC,
                side,
                ownKing,
              ) ||
              (ownKing !== null &&
                Math.max(
                  Math.abs(blockR - ownKing[0]),
                  Math.abs(blockC - ownKing[1]),
                ) <= 2 &&
                countEnemyPiecesNearKing(state.board, side, ownKing) >= 1),
          );
          if (!attacksEnemy && !defendsImmediateThreat) {
            entry.score -= 34;
          }
        }
      }

      // 1f. Upgrade 2: Dangerous Forward King March Guard (`47. ▲３七玉` 型対策)
      // Penalizes own King walking forward out of back 2 ranks into enemy Gold/Silver/Major concentration
      // while King-ring enemy attack pressure increases (applies cleanly to BOTH modes, extra-strong in king_commander!)
      if (m.pieceType === 'K') {
        const fromRelK = side === 'SENTE' ? m.fromRow : 8 - m.fromRow;
        const toRelK = side === 'SENTE' ? m.toRow : 8 - m.toRow;
        if (fromRelK >= 7 && toRelK <= 6 && toRelK >= 3) {
          const afterDef = analyzeOwnKingDefensiveMap(nb, side, [
            m.toRow,
            m.toCol,
          ]);
          if (
            afterDef.enemyStrongWithin2 >= 1 &&
            afterDef.threatenedRingCount >= 2 &&
            afterDef.threatenedRingCount >= ownRingAttacksBefore
          ) {
            entry.score -= 95;
          }
        }
      }
    }

    // 1g. Upgrade 3: Sharper Cornered-King Conversion (`114手目以降の寄せ加速` against cornered １一玉 etc.)
    // Audit Fix ②: Scoped strictly to `holistic` (`thinkingMode !== 'king_commander'`) so `king_commander`
    // has ZERO double-counting with its `'all_out'` Escape-Square Reduction (`退路封鎖`) & Major Retreat discipline!
    // また PVS の fail-low 手には寄せ加速ボーナスを付けない（真の評価が alpha 以下と上限しか判明していないため）。
    if (
      !entry.isFailLow &&
      !isCommanderThinkingMode(engineOpts.thinkingMode) &&
      oppCornered &&
      oppKing &&
      !inCheckNow
    ) {
      const mSee = evaluateMoveSEE(state.board, m, side);
      const toDistOpp = Math.max(
        Math.abs(m.toRow - oppKing[0]),
        Math.abs(m.toCol - oppKing[1]),
      );
      const fromDistOpp =
        !m.isDrop && m.fromRow !== undefined && m.fromCol !== undefined
          ? Math.max(
              Math.abs(m.fromRow - oppKing[0]),
              Math.abs(m.fromCol - oppKing[1]),
            )
          : 9;
      const fromP =
        !m.isDrop && m.fromRow !== undefined && m.fromCol !== undefined
          ? state.board[m.fromRow]?.[m.fromCol]
          : null;
      const promotedAfter = Boolean(fromP?.promoted || m.promote);

      if (mSee >= -TINY_SEE_TOLERANCE) {
        const afterOppEscapes = countKingSafeEscapes(nb, opp);
        if (afterOppEscapes < oppSafeEscapesBefore) {
          entry.score += 45;
        }
        const isClosingPiece =
          m.pieceType === 'G' ||
          m.pieceType === 'S' ||
          (promotedAfter && m.pieceType !== 'K');
        if (isClosingPiece && toDistOpp <= 2 && (m.isDrop || toDistOpp < fromDistOpp)) {
          entry.score += 26;
        }
      }

      // Suppress passive back-rank Rook shuffling (e.g. `▲８六飛 → ▲８八飛`) when a direct closing net is available
      if (
        hasDirectCornerClosingMove &&
        !m.isDrop &&
        !m.captured &&
        !m.promote &&
        m.pieceType === 'R' &&
        !isInCheck(nb, opp) &&
        fromDistOpp >= 4 &&
        toDistOpp >= 4
      ) {
        const toRelR = side === 'SENTE' ? m.toRow : 8 - m.toRow;
        const escapingMajor =
          m.fromRow !== undefined &&
          m.fromCol !== undefined &&
          evaluateStandingPieceVulnerability(state.board, m.fromRow, m.fromCol) >=
            MINOR_KL_HANG_THRESHOLD;
        if (!escapingMajor && toRelR >= 5) {
          entry.score -= 65;
        }
      }
    }
  }
  scored.sort((a, b) => b.score - a.score);

  // --- 2. ROOT MISSED-FREE-CAPTURE GUARD ---
  // If we already found a forced mate (winning or losing) or unstoppable 必至, keep it!
  if (Math.abs(scored[0].score) > MATE_SCORE_GUARD) {
    return scored;
  }

  const freeCapThreshold =
    difficulty === 'beginner'
      ? GOLD_SILVER_HANG_THRESHOLD
      : FREE_PAWN_SEE_THRESHOLD;
  const scoredByKey = new Map<string, RootScoredMove>();
  for (const item of scored) {
    scoredByKey.set(getDefenseMoveKey(item.move), item);
  }

  // Find the highest-SEE legal capture across ALL legal moves (even if truncated from rootCandidates)
  let bestCapMove: ShogiMove | null = null;
  let bestCapSee = -Infinity;
  let bestCapPriority = -Infinity;

  for (const m of legalMoves) {
    if (!m.captured) continue;
    const see = evaluateMoveSEE(state.board, m, side);
    if (see < freeCapThreshold) continue;
    let prio = see * 10 + (m.promote ? 120 : 0);
    if (ownKing) {
      const dOwn = Math.max(
        Math.abs(m.toRow - ownKing[0]),
        Math.abs(m.toCol - ownKing[1]),
      );
      if (dOwn <= 3) prio += 350;
    }
    if (prio > bestCapPriority) {
      bestCapPriority = prio;
      bestCapSee = see;
      bestCapMove = m;
    }
  }

  if (!bestCapMove) {
    return scored;
  }

  const topEntry = scored[0];
  const topSee = evaluateMoveSEE(state.board, topEntry.move, side);

  // If top move is ALREADY a comparable/better capture, nothing to override!
  if (
    topEntry.move.captured &&
    topSee >= bestCapSee - FREE_PAWN_SEE_THRESHOLD
  ) {
    return scored;
  }

  // PLUS/MINUS 3 + Fix 4: Do NOT let the free-capture guard yank an active King-zone attack
  // or own-King defense away solely to nibble an unpromoted opposite-corner Pawn/Lance/Knight!
  if (
    oppKing &&
    bestCapMove.captured &&
    !bestCapMove.captured.promoted &&
    (bestCapMove.captured.type === 'P' ||
      bestCapMove.captured.type === 'L' ||
      bestCapMove.captured.type === 'N')
  ) {
    const capDistOpp = Math.max(
      Math.abs(bestCapMove.toRow - oppKing[0]),
      Math.abs(bestCapMove.toCol - oppKing[1]),
    );
    const capDistOwn = ownKing
      ? Math.max(
          Math.abs(bestCapMove.toRow - ownKing[0]),
          Math.abs(bestCapMove.toCol - ownKing[1]),
        )
      : 9;
    const topDistOpp = Math.max(
      Math.abs(topEntry.move.toRow - oppKing[0]),
      Math.abs(topEntry.move.toCol - oppKing[1]),
    );
    const topDistOwn = ownKing
      ? Math.max(
          Math.abs(topEntry.move.toRow - ownKing[0]),
          Math.abs(topEntry.move.toCol - ownKing[1]),
        )
      : 9;
    if (
      capDistOpp >= 5 &&
      capDistOwn >= 4 &&
      (topDistOpp <= 3 || topDistOwn <= 3) &&
      topSee >= 0 &&
      rootPhase >= 0.4
    ) {
      return scored;
    }

    // Group ②.5a: Never let Free-Capture Guard yank a Dragon/Horse/Rook strictly farther
    // from `enemyKing` (`capDistOpp > capFromDistOpp && capDistOpp >= 3`) just to pick up
    // a lone Pawn/Lance/Knight (`<= 380`) while an active King-zone attack is selected!
    if (
      !bestCapMove.isDrop &&
      bestCapMove.fromRow !== undefined &&
      bestCapMove.fromCol !== undefined &&
      (bestCapMove.pieceType === 'R' ||
        (bestCapMove.pieceType === 'B' &&
          state.board[bestCapMove.fromRow]?.[bestCapMove.fromCol]?.promoted)) &&
      getBoardValue(
        bestCapMove.captured.type,
        bestCapMove.captured.promoted,
      ) <= getBoardValue('N', false) &&
      capDistOpp >= 3 &&
      topDistOpp <= 3 &&
      topSee >= 0 &&
      rootPhase >= 0.4
    ) {
      const capFromDistOpp = Math.max(
        Math.abs(bestCapMove.fromRow - oppKing[0]),
        Math.abs(bestCapMove.fromCol - oppKing[1]),
      );
      if (capDistOpp > capFromDistOpp) {
        return scored;
      }
    }
  }

  // Compute post-move state for `topEntry.move` so we can verify whether it ACTUALLY rescues
  // a bigger hanging own piece (fixing the unrelated floating-piece skip bug!).
  const {board: topNb, hands: topNh} = applyMoveRaw(
    state.board,
    state.hands,
    topEntry.move,
    side,
  );

  // ONLY skip the free-capture guard if an own piece hanging >= bestCapSee + FREE_PAWN_SEE_THRESHOLD
  // is ACTUALLY rescued (reduced vulnerability) by `topEntry.move`!
  // An unrelated quiet move elsewhere (e.g. `85. ▲８六歩`) leaving that floating piece untouched
  // must NEVER skip capturing a free enemy piece (e.g. `84. △２三香`).
  const biggerHangThreshold = bestCapSee + FREE_PAWN_SEE_THRESHOLD;
  let topActuallyRescuedBiggerPiece = false;
  for (let r = 0; r < 9 && !topActuallyRescuedBiggerPiece; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (!p || p.side !== side || p.type === 'K') continue;
      const vBefore = evaluateStandingPieceVulnerability(state.board, r, c);
      if (vBefore < biggerHangThreshold) continue;

      const movedThisPiece =
        !topEntry.move.isDrop &&
        topEntry.move.fromRow === r &&
        topEntry.move.fromCol === c;
      const vAfter = movedThisPiece
        ? evaluateStandingPieceVulnerability(
            topNb,
            topEntry.move.toRow,
            topEntry.move.toCol,
          )
        : evaluateStandingPieceVulnerability(topNb, r, c);

      if (
        vAfter < vBefore - FREE_PAWN_SEE_THRESHOLD &&
        vAfter < vBefore * 0.6
      ) {
        topActuallyRescuedBiggerPiece = true;
        break;
      }
    }
  }
  if (topActuallyRescuedBiggerPiece) {
    // `topEntry` genuinely rescues an even bigger own piece (e.g. saving our Rook vs taking a Silver)
    return scored;
  }

  // Verify the free capture does NOT allow opponent an immediate forced mate!
  const {board: capNb, hands: capNh} = applyMoveRaw(
    state.board,
    state.hands,
    bestCapMove,
    side,
  );
  if (findOnePlyMate(capNb, capNh, opp)) {
    return scored;
  }
  if (difficulty !== 'beginner') {
    const capAfterState: ShogiState = {
      ...state,
      board: capNb,
      hands: capNh,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };
    const oppMate3 = findForcedMate(capAfterState, {
      minPlies: 3,
      maxPlies: 3,
      maxTimeMs: 5,
      maxNodes: 900,
    });
    if (oppMate3.hasMate) {
      return scored;
    }
  }

  // Verify the capture's post-move static eval isn't dramatically worse (e.g. stepping into a huge fork)
  const capStatic = evaluatePosition(
    capNb,
    capNh,
    side,
    difficulty,
    engineOpts,
    opp,
    situational,
    state.moveCount + 1,
  );
  const topStatic = evaluatePosition(
    topNb,
    topNh,
    side,
    difficulty,
    engineOpts,
    opp,
    situational,
    state.moveCount + 1,
  );

  const capKey = getDefenseMoveKey(bestCapMove);
  const existingCap = scoredByKey.get(capKey);
  // Never promote a capture that deep search proved leads directly to our own checkmate
  if (existingCap && existingCap.score < -30000) {
    return scored;
  }

  const isMajorFreeCap = bestCapSee >= GOLD_SILVER_HANG_THRESHOLD;
  // 既に探索（PVS + qSearch）が検証済み（確定値または alpha 未満が証明された fail-low）で
  // 安全なトップ手より明確に劣っている駒取りは、0 手目の静的評価（capStatic）で上書きしない。
  // 候補外（!existingCap）やトップ手が SEE 悪手・僅差のときのみタダ取り漏れを救う。
  if (
    existingCap &&
    existingCap !== topEntry &&
    !topEntry.isSeeBlunder &&
    topEntry.rawSearchScore !== undefined &&
    existingCap.rawSearchScore !== undefined
  ) {
    const maxAllowedRawGap = isMajorFreeCap ? 150 : 80;
    if (existingCap.rawSearchScore < topEntry.rawSearchScore - maxAllowedRawGap) {
      return scored;
    }
  }

  // If the capture is clearly better statically (or wasn't even inferior when ignoring a free major/general piece!)
  if (capStatic >= topStatic - (isMajorFreeCap ? 260 : 80)) {
    const promotedScore = Math.max(topEntry.score + 85, capStatic);
    if (existingCap) {
      if (existingCap !== topEntry && !existingCap.isSeeBlunder) {
        existingCap.score = promotedScore;
        scored.sort((a, b) => b.score - a.score);
      }
    } else {
      scored.unshift({move: bestCapMove, score: promotedScore});
    }
  }

  return scored;
}



/**
 * Applies Root Anti-Blunder / Anti-Lone-Charge Guard, Shogi Drop Tesuji clarity,
 * and difficulty-calibrated safe tie-break jitter:
 * - Hard (上級): tiny tie-break jitter (<= 6 pts) only among near-equal top moves (within 25 pts) — NEVER picks a blunder!
 * - Medium (中級): moderate variety only within a safe threshold of best score — NEVER picks a negative-SEE blunder!
 * - Easy (初級): approachable for beginners while strictly filtering out absurd self-sabotaging blunders
 *   (e.g. dropping Rook/Bishop/Gold/Silver/Knight/Lance onto an undefended enemy-controlled square for free).
 */
function applyRootAntiBlunderAndVariety(
  state: ShogiState,
  scored: RootScoredMove[],
  difficulty: Difficulty,
  completedDepth: number,
  useEnhancedSearch: boolean,
  tacticalBias: AITacticalFocus = 'balanced',
  underDefensiveThreat = false,
  thinkingMode: AIThinkingMode = 'holistic',
  commanderDirective: KingCommanderDirective | null = null,
): RootScoredMove[] {
  if (scored.length === 0) return scored;

  const side = state.turn;
  const opp = oppositeSide(side);
  const ownKing = findKing(state.board, side);
  const oppKing = findKing(state.board, opp);
  const biasW = TACTICAL_BIAS_WEIGHTS[tacticalBias];
  const phase = estimateBoardRealityPhase(state.board, state.hands);
  const inCheckNow = isInCheck(state.board, side);

  // Measure whether a coordinated King-zone attack is already underway (for anti-detour restraint)
  let attackersNearOppKing = 0;
  if (oppKing) {
    const rMin = Math.max(0, oppKing[0] - 3);
    const rMax = Math.min(8, oppKing[0] + 3);
    const cMin = Math.max(0, oppKing[1] - 3);
    const cMax = Math.min(8, oppKing[1] + 3);
    for (let rr = rMin; rr <= rMax; rr++) {
      for (let cc = cMin; cc <= cMax; cc++) {
        const p = state.board[rr][cc];
        if (p && p.side === side && p.type !== 'K') {
          attackersNearOppKing += 1;
        }
      }
    }
  }
  const oppSafeEscapes = oppKing ? countKingSafeEscapes(state.board, opp) : 8;
  const attackUnderway =
    phase >= 0.45 &&
    oppKing !== null &&
    (attackersNearOppKing >= 2 || oppSafeEscapes <= 3);
  const ownUnderAttack =
    ownKing !== null &&
    (countEnemyPiecesNearKing(state.board, side, ownKing) >= 2 ||
      analyzeOwnKingDefensiveMap(state.board, side, ownKing)
        .threatenedRingCount >= 1);
  const ownHasCampCrisis =
    underDefensiveThreat ||
    ownUnderAttack ||
    hasEnemyThreatNearOwnKing(state.board, side, ownKing, 3);

  // Pass 1: compute SEE, purposeful drop tesuji clarity, and best non-blunder reference score
  const meta = scored.map((entry) => {
    const see = evaluateMoveSEE(state.board, entry.move, side);
    const dropTesuji = entry.move.isDrop
      ? evaluateDropTesuji(
          state.board,
          entry.move,
          side,
          ownKing,
          oppKing,
          see,
          isCommanderThinkingMode(thinkingMode) ? commanderDirective : null,
        )
      : 0;
    const isTacticalException =
      Math.abs(entry.score) > MATE_SCORE_GUARD || Boolean(entry.createdTsumero);
    return {entry, see, dropTesuji, isTacticalException};
  });

  // Reference score of the best solid (see >= -FREE_PAWN_SEE_THRESHOLD) candidate
  let bestSolidScore = -Infinity;
  for (const item of meta) {
    if (
      item.see >= -FREE_PAWN_SEE_THRESHOLD &&
      item.entry.score > bestSolidScore
    ) {
      bestSolidScore = item.entry.score;
    }
  }

  let hasDirectKingZoneMove = false;
  if (attackUnderway && oppKing && bestSolidScore > -Infinity) {
    for (const item of meta) {
      const m = item.entry.move;
      const dOpp = Math.max(
        Math.abs(m.toRow - oppKing[0]),
        Math.abs(m.toCol - oppKing[1]),
      );
      if (
        dOpp <= 3 &&
        item.see >= -TINY_SEE_TOLERANCE &&
        item.entry.score >= bestSolidScore - 220
      ) {
        hasDirectKingZoneMove = true;
        break;
      }
    }
  }

  // Pass 2: PLUS coordinated attack bonus, MINUS 2 opposite-side drop restraint,
  // MINUS 3 King-zone anti-detour, & negative-SEE blunder suppression
  for (const item of meta) {
    const {entry, see, dropTesuji, isTacticalException} = item;
    const m = entry.move;
    const distOpp = oppKing
      ? Math.max(Math.abs(m.toRow - oppKing[0]), Math.abs(m.toCol - oppKing[1]))
      : 9;
    const distOwn = ownKing
      ? Math.max(Math.abs(m.toRow - ownKing[0]), Math.abs(m.toCol - ownKing[1]))
      : 9;

    // PLUS — Root Coordinated Attack on Supported Squares near Enemy King (`味方の利き先・紐付き拠点攻め`)
    if (see >= 0 && !isTacticalException && oppKing && distOpp >= 1 && distOpp <= 3) {
      const fromR = m.isDrop ? -1 : (m.fromRow ?? -1);
      const fromC = m.isDrop ? -1 : (m.fromCol ?? -1);
      const fromP =
        !m.isDrop && fromR >= 0 && fromC >= 0
          ? state.board[fromR]?.[fromC]
          : null;
      const promotedAfter = Boolean(fromP?.promoted || m.promote);
      if (
        isCoordinatedAttackPiece(m.pieceType, promotedAfter) &&
        countSquareDefenders(state.board, m.toRow, m.toCol, side, fromR, fromC) >= 1
      ) {
        let coordBonus = distOpp === 1 ? 26 : distOpp === 2 ? 20 : 12;
        if (hasFriendlyMajorSupport(state.board, m.toRow, m.toCol, side, fromR, fromC)) {
          coordBonus += 10;
        }
        if (
          countPieceKingRingAttacks(
            state.board,
            m.toRow,
            m.toCol,
            m.pieceType,
            promotedAfter,
            side,
            oppKing,
            fromR,
            fromC,
          ) > 0
        ) {
          coordBonus += 14;
        }
        applySoftPrefWithCombinedCap(
          entry,
          Math.min(24, Math.round(coordBonus * 0.42 * biasW.attackMul)),
        );
      }
    }

    // Phase 2: 逆サイド打ち・香後ろ香打ち・隅角打ちの抑制は eval.ts 側へ一本化済み（香裏香=0・隅角打=0維持）。
    // 底歩打ち（evaluateUnprovokedBottomPawnDropRestraint）のみベンチで 1→4 増が確認されたためガードを維持する。
    let suppressedByBottomPawn = false;
    if (
      m.isDrop &&
      !isTacticalException &&
      m.pieceType === 'P' &&
      m.toRow === (side === 'SENTE' ? 8 : 0)
    ) {
      const bottomPawnRestraint = evaluateUnprovokedBottomPawnDropRestraint(
        state.board,
        state.hands,
        m,
        side,
        ownKing,
        inCheckNow,
        underDefensiveThreat,
      );
      if (bottomPawnRestraint < 0) {
        suppressedByBottomPawn = true;
        entry.score += bottomPawnRestraint;
      }
    }
    if (
      m.isDrop &&
      see >= 0 &&
      !isTacticalException &&
      dropTesuji > 0 &&
      !suppressedByBottomPawn
    ) {
      const nearBoost = distOpp <= 2 ? biasW.dropNearKingMul : 1.0;
      applySoftPrefWithCombinedCap(
        entry,
        Math.min(
          Math.round(20 * nearBoost),
          Math.round(dropTesuji * 0.14 * nearBoost),
        ),
      );
    }

    // Group ②.5a — Relative-Distance Promoted Major Anti-Detour Restraint
    // (Closes the `distOpp >= 5` / `Math.abs(toCol - oppKing.col) >= 5` blind spot so snatching
    //  corner pawns like `91/92/81/82` when `oppKing` is at `６一` doesn't outscore mating net tightening!)
    if (
      phase >= 0.4 &&
      !inCheckNow &&
      !isTacticalException &&
      !m.isDrop &&
      m.fromRow !== undefined &&
      m.fromCol !== undefined &&
      (m.pieceType === 'B' || m.pieceType === 'R') &&
      oppKing !== null &&
      !moveGivesDirectCheck(state.board, m, side, oppKing)
    ) {
      const movingPiece = state.board[m.fromRow]?.[m.fromCol];
      const fromDistOppMaj = Math.max(
        Math.abs(m.fromRow - oppKing[0]),
        Math.abs(m.fromCol - oppKing[1]),
      );
      if (
        movingPiece?.promoted &&
        distOpp > fromDistOppMaj &&
        distOpp >= 3 &&
        distOwn >= 3
      ) {
        const isCrisisPromotedSmallDetour = Boolean(
          underDefensiveThreat &&
            distOwn >= 3 &&
            isPromotedSmallPiece(m.captured),
        );
        const capturesImportantPiece = Boolean(
          m.captured &&
            !isCrisisPromotedSmallDetour &&
            (m.captured.type === 'R' ||
              m.captured.type === 'B' ||
              m.captured.type === 'G' ||
              m.captured.type === 'S' ||
              m.captured.promoted),
        );
        const escapingMajorThreat =
          evaluateStandingPieceVulnerability(state.board, m.fromRow, m.fromCol) >=
          MINOR_KL_HANG_THRESHOLD;
        if (!capturesImportantPiece && !escapingMajorThreat) {
          const {board: afterDetourB} = applyMoveRaw(
            state.board,
            state.hands,
            m,
            side,
          );
          const dirs = m.pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
          const coversOwnRing = Boolean(
            ownKing &&
              ownUnderAttack &&
              majorGuardsKingVicinity(
                afterDetourB,
                m.toRow,
                m.toCol,
                ownKing,
                dirs,
              ),
          );
          const ringBeforeDetour = countMajorKingRingControl(
            state.board,
            m.fromRow,
            m.fromCol,
            m.pieceType,
            true,
            oppKing,
          );
          const ringAfterDetour = countMajorKingRingControl(
            afterDetourB,
            m.toRow,
            m.toCol,
            m.pieceType,
            true,
            oppKing,
          );
          if (
            !coversOwnRing &&
            ringAfterDetour <= ringBeforeDetour &&
            !isInCheck(afterDetourB, opp)
          ) {
            const isCornerMinorNibble = Boolean(
              m.captured &&
                ((!m.captured.promoted &&
                  (m.captured.type === 'L' ||
                    m.captured.type === 'N' ||
                    m.captured.type === 'P')) ||
                  isCrisisPromotedSmallDetour),
            );
            const distJumpPen = Math.min(3, distOpp - fromDistOppMaj) * 18;
            if (isCornerMinorNibble) {
              entry.score -=
                (ownUnderAttack ? 50 : attackUnderway || phase >= 0.55 ? 40 : 25) +
                distJumpPen;
            } else if (!m.captured) {
              entry.score -=
                (ownUnderAttack || phase >= 0.55 ? 35 : 22) + distJumpPen;
            }
          }
        }
      }
    }

    // PLUS/MINUS 3 — Endgame King-Zone Concentration / Anti-Detour (`holistic` only; `king_commander`
    // scores `'all_out'` distant detours/minor promotions/edge pickups ONCE in `evaluateMovePurposeAutonomy`!)
    if (
      !isCommanderThinkingMode(thinkingMode) &&
      attackUnderway &&
      hasDirectKingZoneMove &&
      !inCheckNow &&
      !isTacticalException &&
      distOpp >= 5 &&
      distOwn >= 4 &&
      m.pieceType !== 'R' &&
      m.pieceType !== 'B' &&
      !(oppKing && moveGivesDirectCheck(state.board, m, side, oppKing))
    ) {
      const isMinorEdgeNibble = Boolean(
        m.captured &&
          ((!m.captured.promoted &&
            (m.captured.type === 'P' ||
              m.captured.type === 'L' ||
              m.captured.type === 'N')) ||
            (underDefensiveThreat && isPromotedSmallPiece(m.captured))),
      );
      const isQuietDetour = !m.captured;
      if (isMinorEdgeNibble || isQuietDetour) {
        const rescuingHangingPiece =
          !m.isDrop &&
          m.fromRow !== undefined &&
          m.fromCol !== undefined &&
          evaluateStandingPieceVulnerability(state.board, m.fromRow, m.fromCol) >=
            MINOR_KL_HANG_THRESHOLD;
        if (!rescuingHangingPiece && !m.isDrop) {
          entry.score -= isMinorEdgeNibble ? 70 : 50;
        }
      }
    }

    if (see < -FREE_PAWN_SEE_THRESHOLD && !isTacticalException) {
      // Allow a deep-search-verified tactical sacrifice for intermediate/master at depth >= 3
      // ONLY when not fail-low and beating the best solid move by a decisive margin (drops must give check)
      let isValidatedDeepTactic = false;
      if (
        difficulty !== 'beginner' &&
        !entry.isFailLow &&
        useEnhancedSearch &&
        completedDepth >= 3 &&
        bestSolidScore > -Infinity &&
        entry.score >= bestSolidScore + 260
      ) {
        if (!m.isDrop) {
          isValidatedDeepTactic = true;
        } else {
          const {board: nb} = applyMoveRaw(state.board, state.hands, m, side);
          if (isInCheck(nb, opp) && entry.score >= bestSolidScore + 320) {
            isValidatedDeepTactic = true;
          }
        }
      }

      // Do NOT double-penalize a board move that escapes/rescues an even bigger hanging own piece
      // (e.g. saving a Dragon/Rook while making a minor negative-SEE trade).
      let isForcedMajorRescue = false;
      if (!m.isDrop && m.fromRow !== undefined && m.fromCol !== undefined) {
        const fromVuln = computeEnhancedStandingSee(
          state.board,
          m.fromRow,
          m.fromCol,
        );
        if (
          fromVuln >= MAJOR_HANG_THRESHOLD &&
          fromVuln > Math.abs(see) + FREE_PAWN_SEE_THRESHOLD
        ) {
          isForcedMajorRescue = true;
        }
      }

      if (!isValidatedDeepTactic && !isForcedMajorRescue) {
        entry.isSeeBlunder = true;
        // Strong anti-blunder penalty: never let R/B/G/S/N/L jump/drop onto undefended enemy fire for nothing!
        const extraDropPen = m.isDrop ? 260 : 180;
        entry.score += Math.round(see * 0.9) - extraDropPen;
      }
    }
  }

  // Unified score-descending sort (breaking exact ties in favor of non-blunder moves):
  // NEVER blindly demotes a forced Major-escape / least-bad survival trade below a catastrophic
  // non-flagged move that loses an entire Dragon/Rook or gets mated!
  scored.sort((a, b) => {
    if (Boolean(a.isSeeBlunder) !== Boolean(b.isSeeBlunder)) {
      return a.isSeeBlunder ? 1 : -1;
    }
    if (
      !a.isSeeBlunder &&
      !b.isSeeBlunder &&
      !a.sharedHisshi &&
      !b.sharedHisshi &&
      !a.createdTsumero &&
      !b.createdTsumero &&
      Boolean(a.isFailLow) !== Boolean(b.isFailLow)
    ) {
      return a.isFailLow ? 1 : -1;
    }
    return b.score - a.score;
  });
  return scored;
}


/**
 * 探索後安全ゲートおよび受けアシスト層を通過した後の僅差手に対して、
 * 難易度・アシスト設定に応じた安全なタイブレークジッターを付与し最終順位を確定する。
 * 悪手（isSeeBlunder）・fail-low・詰み評価（|score| > MATE_SCORE_GUARD）には適用しない。
 */
function applyRootTieBreakJitter(
  scored: RootScoredMove[],
  difficulty: Difficulty,
  assistOn: boolean,
): void {
  if (scored.length === 0) return;

  // 受け防衛層・安全ゲート後のスコア基準で安全な候補プールを降順に並べて topScore を取得
  const solidPool = scored
    .filter(
      (item) =>
        !item.isSeeBlunder &&
        !item.isFailLow &&
        Math.abs(item.score) <= MATE_SCORE_GUARD,
    )
    .sort((a, b) => b.score - a.score);

  const topScore = solidPool.length > 0 ? solidPool[0].score : 0;
  let bestBlunderScore = -Infinity;
  for (const item of scored) {
    if (item.isSeeBlunder && item.score > bestBlunderScore) {
      bestBlunderScore = item.score;
    }
  }

  if (solidPool.length > 0) {
    const applyJitter = (windowPts: number, maxJitter: number, limit: number) => {
      for (let i = 0; i < Math.min(solidPool.length, limit); i++) {
        const item = solidPool[i];
        if (topScore - item.score <= windowPts) {
          const jittered = item.score + (Math.random() - 0.5) * maxJitter * 2;
          // ジッターによって安全な手が悪手（isSeeBlunder）より下に落ちないよう保証
          item.score =
            item.score > bestBlunderScore
              ? Math.max(bestBlunderScore + 1, jittered)
              : jittered;
        }
      }
    };

    if (difficulty === 'master') {
      applyJitter(assistOn ? 45 : 25, assistOn ? 14 : 6, solidPool.length);
    } else if (difficulty === 'intermediate') {
      applyJitter(assistOn ? 95 : 55, assistOn ? 34 : 18, solidPool.length);
    } else {
      applyJitter(assistOn ? 190 : 135, assistOn ? 75 : 50, 5);
    }
  }

  // 最終統一ソート（悪手は必ず後ろへ回し、非悪手・非詰み手では fail-low を後回しにする）
  scored.sort((a, b) => {
    if (Boolean(a.isSeeBlunder) !== Boolean(b.isSeeBlunder)) {
      return a.isSeeBlunder ? 1 : -1;
    }
    if (
      !a.isSeeBlunder &&
      !b.isSeeBlunder &&
      !a.sharedHisshi &&
      !b.sharedHisshi &&
      !a.createdTsumero &&
      !b.createdTsumero &&
      Boolean(a.isFailLow) !== Boolean(b.isFailLow)
    ) {
      return a.isFailLow ? 1 : -1;
    }
    return b.score - a.score;
  });
}


/**
 * 安全ゲート（applyRootBlunderSafetyGate）の検査窓から漏れた未検査候補（!entry.seeGateInspected）に対し、
 * 着手後の盤面 (nb, nh) を用いてオンデマンドで SEE 安全性を検証する共有ヘルパー（Stage 10 / Stage 11 共用）。
 */
function inspectUninspectedCandidateSeeSafety(
  state: ShogiState,
  entry: {
    move: ShogiMove;
    score: number;
    isSeeBlunder?: boolean;
    seeGateInspected?: boolean;
  },
  nb: Board,
  nh: Hands,
  opts: {
    /** 金銀・成駒（MINOR_KL_HANG_THRESHOLD）まで検証するか（Stage 11: true, Stage 10: false） */
    includeGoldSilver: boolean;
    /** 着手自身の SEE 悪手判定閾値（正の値: 指定時は moveSee <= -threshold でも悪手判定） */
    selfMoveBlunderThreshold?: number;
    /** 相手玉が即詰み（!hasAnyLegalMove）のとき盤上放置チェックを免除するか */
    exemptCheckmate?: boolean;
    /** 負の詰み確定帯（inProvenLosingMate）のとき検証をスキップするか */
    skipIfProvenLosingMate?: boolean;
    /** 検証完了時に entry.seeGateInspected = true を記録するか */
    markInspected: boolean;
  },
): {isSeeBlunder: boolean; moveSee: number | null} {
  if (opts.skipIfProvenLosingMate) {
    return {isSeeBlunder: false, moveSee: null};
  }
  const side = state.turn;
  const opp = oppositeSide(side);
  const mv = entry.move;
  const moveSee =
    opts.selfMoveBlunderThreshold !== undefined
      ? evaluateMoveSEE(state.board, mv, side)
      : null;

  if (entry.isSeeBlunder) {
    return {isSeeBlunder: true, moveSee};
  }
  if (Math.abs(entry.score) > MATE_SCORE_GUARD) {
    return {isSeeBlunder: false, moveSee};
  }

  if (
    moveSee !== null &&
    opts.selfMoveBlunderThreshold !== undefined &&
    moveSee <= -opts.selfMoveBlunderThreshold
  ) {
    entry.isSeeBlunder = true;
    if (opts.markInspected) {
      entry.seeGateInspected = true;
    }
    return {isSeeBlunder: true, moveSee};
  }

  if (entry.seeGateInspected) {
    return {isSeeBlunder: false, moveSee};
  }

  if (
    isInCheck(nb, opp) ||
    (opts.exemptCheckmate && !hasAnyLegalMove(nb, nh, opp, true))
  ) {
    return {isSeeBlunder: false, moveSee};
  }

  const cap =
    mv.captured ??
    (!mv.isDrop ? (state.board[mv.toRow]?.[mv.toCol] ?? null) : null);
  const ownGain =
    cap && cap.side === opp ? getCaptureValue(cap.type, cap.promoted) : 0;
  const threat = getMaxPieceSeeThreatVerified(
    nb,
    nh,
    side,
    opp,
    opts.includeGoldSilver,
  );
  const netMajor = Math.max(0, threat.maxMajorSee - ownGain);
  const majorBlunder =
    threat.maxMajorSee >= NULL_MOVE_MAJOR_THRESHOLD &&
    netMajor >= NULL_MOVE_MAJOR_THRESHOLD;
  const anyBlunder =
    opts.includeGoldSilver &&
    threat.maxAnySee >= MINOR_KL_HANG_THRESHOLD &&
    Math.max(0, threat.maxAnySee - ownGain) >= MINOR_KL_HANG_THRESHOLD;

  if (majorBlunder || anyBlunder) {
    entry.isSeeBlunder = true;
  }
  if (opts.markInspected) {
    entry.seeGateInspected = true;
  }
  return {isSeeBlunder: Boolean(entry.isSeeBlunder), moveSee};
}



/**
 * Defensive blunder-avoidance filter shared by sync and async AI choosers.
 */
function filterMateBlunders(
  state: ShogiState,
  scored: {
    move: ShogiMove;
    score: number;
    isSeeBlunder?: boolean;
    seeGateInspected?: boolean;
  }[],
  legalMoves: ShogiMove[],
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  isCancelled: () => boolean,
  situational?: SituationalContext,
): ShogiMove | null {
  if (difficulty !== 'master' && difficulty !== 'intermediate') {
    return null;
  }
  const side = state.turn;
  const opp = oppositeSide(side);
  const checkMaxPlies: 1 | 3 = difficulty === 'master' ? 3 : 1;
  const filterDeadline =
    performance.now() + (difficulty === 'master' ? 52 : 26);
  const maxInspect = Math.min(
    scored.length,
    difficulty === 'master' ? 14 : 18,
  );
  // Preserve longest-survival ordering when root search already proved losing mate
  const inProvenLosingMate = scored.length > 0 && scored[0].score < -MATE_BOUND;
  let deferredBlunderSurvivor: ShogiMove | null = null;
  let fallbackSafeAvoids1Ply: ShogiMove | null = null;
  let fallbackBlunderAvoids1Ply: ShogiMove | null = null;
  let topCandidateAllowedMate = false;

  const recordFallbackAvoids1Ply = (
    mv: ShogiMove,
    isBlunder: boolean,
  ): void => {
    if (!isBlunder) {
      if (!fallbackSafeAvoids1Ply) fallbackSafeAvoids1Ply = mv;
    } else if (!fallbackBlunderAvoids1Ply) {
      fallbackBlunderAvoids1Ply = mv;
    }
  };

  for (let i = 0; i < maxInspect; i++) {
    if (isCancelled()) return null;
    if (i > 0 && performance.now() > filterDeadline) break;
    const candEntry = scored[i];
    const candMove = candEntry.move;
    let candIsBlunder = Boolean(candEntry.isSeeBlunder) && !inProvenLosingMate;
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      candMove,
      side,
    );
    // 安全ゲートの検査窓から漏れた未検査手（!candEntry.seeGateInspected）を
    // 「安全な手」と誤認して大駒・金銀放置（例：G4 45手目 ▲５五角/▲９八香）を選ばないようオンデマンド検証
    if (!candIsBlunder) {
      const safety = inspectUninspectedCandidateSeeSafety(
        state,
        candEntry,
        nb,
        nh,
        {
          includeGoldSilver: true,
          skipIfProvenLosingMate: inProvenLosingMate,
          markInspected: true,
        },
      );
      if (safety.isSeeBlunder) {
        candIsBlunder = true;
      }
    }
    const nextState: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: opp,
      resolution: {type: 'ONGOING'},
    };
    // Exhaustive 1-ply check first (zero pruning against drop mates)
    if (findOnePlyMate(nb, nh, opp)) {
      if (i === 0) topCandidateAllowedMate = true;
      continue;
    }

    if (checkMaxPlies <= 1) {
      if (!candIsBlunder) return candMove;
      if (!deferredBlunderSurvivor) deferredBlunderSurvivor = candMove;
      continue;
    }

    const oppMate = findForcedMate(nextState, {
      minPlies: 3,
      maxPlies: 3,
      maxTimeMs: difficulty === 'master' ? 9 : 5,
      maxNodes: difficulty === 'master' ? 2200 : 800,
    });

    if (!oppMate.hasMate) {
      // Master also verifies 5-ply mate (and bounded 7-ply mate in narrow-escape endgames)
      if (difficulty === 'master' && performance.now() < filterDeadline) {
        const oppMate5 = findForcedMate(nextState, {
          minPlies: 5,
          maxPlies: 5,
          maxTimeMs: 10,
          maxNodes: 2600,
        });
        if (!oppMate5.hasMate) {
          if (
            engineOpts.useEndgameSpecialty &&
            i < 3 &&
            performance.now() < filterDeadline - 6 &&
            shouldTriggerSevenPlyMate(nb, nh, opp)
          ) {
            const oppMate7 = findBoundedSevenPlyMate(nb, nh, opp, {
              maxNodes: 850,
              maxMs: Math.min(
                18,
                Math.max(4, filterDeadline - performance.now()),
              ),
              skipTriggerGate: true,
              isCancelled,
            });
            if (oppMate7.hasMate) {
              if (i === 0) topCandidateAllowedMate = true;
              recordFallbackAvoids1Ply(candMove, candIsBlunder);
              continue;
            }
          }
          if (!candIsBlunder) return candMove;
          if (!deferredBlunderSurvivor) deferredBlunderSurvivor = candMove;
          continue;
        }
        if (i === 0) topCandidateAllowedMate = true;
        recordFallbackAvoids1Ply(candMove, candIsBlunder);
        continue;
      }
      if (!candIsBlunder) return candMove;
      if (!deferredBlunderSurvivor) deferredBlunderSurvivor = candMove;
      continue;
    }

    if (i === 0) topCandidateAllowedMate = true;
    if (difficulty === 'master' && oppMate.mateInPlies === 3) {
      recordFallbackAvoids1Ply(candMove, candIsBlunder);
    }
  }

  // Fix 1.2: Never prefer a non-mate isSeeBlunder survivor over a safe surviving move
  if (deferredBlunderSurvivor && !topCandidateAllowedMate) {
    return deferredBlunderSurvivor;
  }

  if (topCandidateAllowedMate && legalMoves.length > maxInspect) {
    const ownKing = findKing(state.board, side);
    const checkedSet = new Set(scored.slice(0, maxInspect).map((s) => s.move));
    const remaining = legalMoves
      .filter((m) => !checkedSet.has(m))
      .map((move) => {
        let defPriority = 0;
        if (move.pieceType === 'K') defPriority += 260;
        if (move.captured) defPriority += 140;
        if (ownKing) {
          const dist = Math.max(
            Math.abs(move.toRow - ownKing[0]),
            Math.abs(move.toCol - ownKing[1]),
          );
          if (dist <= 1) defPriority += 180;
          else if (dist <= 2) defPriority += 80;
        }
        return {move, defPriority};
      })
      .sort((a, b) => b.defPriority - a.defPriority);

    const extraDeadline =
      performance.now() + (difficulty === 'master' ? 32 : 20);
    let bestSafeMove: ShogiMove | null = null;
    let bestSafeEval = -Infinity;

    for (const {move} of remaining) {
      if (isCancelled() || performance.now() > extraDeadline) break;
      const {board: nb, hands: nh} = applyMoveRaw(
        state.board,
        state.hands,
        move,
        side,
      );
      const nextState: ShogiState = {
        ...state,
        board: nb,
        hands: nh,
        turn: opp,
        resolution: {type: 'ONGOING'},
      };
      const oppMate = findForcedMate(nextState, {
        maxPlies: checkMaxPlies,
        maxTimeMs: difficulty === 'master' ? 7 : 4,
        maxNodes: difficulty === 'master' ? 1200 : 550,
      });
      if (!oppMate.hasMate) {
        const ev = evaluatePosition(
          nb,
          nh,
          side,
          difficulty,
          engineOpts,
          opp,
          situational,
          state.moveCount + 1,
        );
        if (ev > bestSafeEval) {
          bestSafeEval = ev;
          bestSafeMove = move;
        }
      } else if (difficulty === 'master' && oppMate.mateInPlies === 3) {
        recordFallbackAvoids1Ply(move, false);
      }
    }

    if (bestSafeMove) return bestSafeMove;
  }

  return (
    deferredBlunderSurvivor ?? fallbackSafeAvoids1Ply ?? fallbackBlunderAvoids1Ply
  );
}


interface DefenseGuidanceContext {
  trigger: 'CHECK' | 'TSUMERO';
  counterAttackByKey: Map<string, SharedDefenseCandidate>;
  safeDefenseByKey: Map<string, SharedDefenseCandidate>;
  dangerKeys: Set<string>;
  allVerifiedSafeMoves: ShogiMove[];
  totalSafeMoves: number;
  timedOut: boolean;
  /** Phase 2 の予算上限打ち切りにより未検証の候補が残っている場合 true */
  partialVerification: boolean;
}


/**
 * Search-Guided Tsumero / Check Defense Layer (`受け埋め専念` 防止 — 攻防バランス調整):
 * Replaces blind pre-search passive defense-stuffing when defending `詰めろ` (not yet mate/Hisshi):
 *  - Filters out proven mate-blundering (`× 次で詰む手`) moves whenever at least 1 safe defense exists,
 *  - Strongly prefers `★ 逆転の攻防` (`counterAttackDefenseMoves`: `+160..+220`) to fight back sharply,
 *  - Applies only a modest preference (`+60..+100`) to plain `○ 安全な受け` (`safeDefenseMoves`),
 *    favoring active captures / escapes (`+80..+100`) over passive drop stuffing (`+60..+70`),
 *    so full alpha-beta search leads the choice!
 */
function applySearchGuidedDefenseLayer(
  state: ShogiState,
  scored: RootScoredMove[],
  guidance: DefenseGuidanceContext | null | undefined,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  situational?: SituationalContext,
  commanderDirective?: KingCommanderDirective | null,
): void {
  if (!guidance || difficulty === 'beginner' || scored.length === 0) return;
  if (scored[0].score < -MATE_SCORE_GUARD) return;

  const side = state.turn;
  const opp = oppositeSide(side);
  const scoredByKey = new Map<string, RootScoredMove>();
  for (let i = 0; i < scored.length; i++) {
    scoredByKey.set(getDefenseMoveKey(scored[i].move), scored[i]);
  }

  const ROOK_FOR_BISHOP_LOSS_THRESHOLD = -280;
  const isRookForBishopExchangeBlunder = (
    mv: ShogiMove,
    nb: Board,
    mvSee: number,
  ): boolean => {
    if (mv.pieceType !== 'R' || mvSee > ROOK_FOR_BISHOP_LOSS_THRESHOLD) {
      return false;
    }
    if (mv.captured?.type === 'B') {
      return true;
    }
    const oppFirstPacked = findCheapestAttackerPacked(
      nb,
      mv.toRow,
      mv.toCol,
      opp,
      null,
    );
    if (oppFirstPacked >= 0) {
      const attSq = oppFirstPacked & 127;
      const attP = nb[Math.floor(attSq / 9)]?.[attSq % 9];
      if (attP && attP.side === opp && attP.type === 'B') {
        return true;
      }
    }
    return false;
  };

  // Precompute metadata for verified defense candidates and find best non-blunder
  // raw search score so a Rook-for-Bishop sacrifice is ONLY exempted when search
  // confirms clear tactical gain (`>= bestNonBlunderSafeRaw + 260`).
  const rookForBishopKeys = new Set<string>();
  let bestNonBlunderSafeRaw = -Infinity;

  // Ensure verified counter-attack & top safe defense moves are present in `scored`
  // AND verify that playing `sm` does NOT leave any already-on-board friendly Major hanging!
  for (let i = 0; i < Math.min(guidance.allVerifiedSafeMoves.length, 16); i++) {
    const sm = guidance.allVerifiedSafeMoves[i];
    const k = getDefenseMoveKey(sm);
    if (!scoredByKey.has(k)) {
      const {board: nb, hands: nh} = applyMoveRaw(state.board, state.hands, sm, side);
      const baseEval = evaluatePosition(
        nb,
        nh,
        side,
        difficulty,
        engineOpts,
        opp,
        situational,
        state.moveCount + 1,
        commanderDirective,
      );
      const created: RootScoredMove = {
        move: sm,
        score: baseEval,
      };
      const safety = inspectUninspectedCandidateSeeSafety(
        state,
        created,
        nb,
        nh,
        {
          includeGoldSilver: false,
          selfMoveBlunderThreshold: DEFENSE_BLUNDER_THRESHOLD,
          exemptCheckmate: true,
          markInspected: false,
        },
      );
      const smSee = safety.moveSee ?? evaluateMoveSEE(state.board, sm, side);
      const rForBLoss = isRookForBishopExchangeBlunder(sm, nb, smSee);
      if (rForBLoss) {
        rookForBishopKeys.add(k);
      }
      if (!created.isSeeBlunder && !rForBLoss && baseEval > bestNonBlunderSafeRaw) {
        bestNonBlunderSafeRaw = baseEval;
      }
      scored.push(created);
      scoredByKey.set(k, created);
    }
  }

  // Also ensure any ALREADY-present defense candidate in `scored` that slipped past
  // `applyRootBlunderSafetyGate`'s top-18 window is checked for leaving an on-board Major hanging
  // or committing a Rook-for-Bishop exchange blunder BEFORE computing `hasNonBlunderSafeDefense`!
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (e.isSeeBlunder || Math.abs(e.score) > MATE_SCORE_GUARD) continue;
    const k = getDefenseMoveKey(e.move);
    if (
      !guidance.counterAttackByKey.has(k) &&
      !guidance.safeDefenseByKey.has(k)
    ) {
      continue;
    }
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      e.move,
      side,
    );
    const safety = inspectUninspectedCandidateSeeSafety(
      state,
      e,
      nb,
      nh,
      {
        includeGoldSilver: false,
        selfMoveBlunderThreshold: DEFENSE_BLUNDER_THRESHOLD,
        exemptCheckmate: true,
        markInspected: false,
      },
    );
    if (safety.isSeeBlunder) {
      continue;
    }
    const eSee = safety.moveSee ?? evaluateMoveSEE(state.board, e.move, side);
    const rForBLoss = isRookForBishopExchangeBlunder(e.move, nb, eSee);
    if (rForBLoss) {
      rookForBishopKeys.add(k);
    } else {
      const rawS = e.rawSearchScore ?? e.score;
      if (rawS > bestNonBlunderSafeRaw) {
        bestNonBlunderSafeRaw = rawS;
      }
    }
  }

  // Mark Rook-for-Bishop (-280+) exchange-loss defenses as blunders UNLESS search
  // confirms clear tactical gain (`raw >= bestNonBlunderSafeRaw + 260`).
  if (rookForBishopKeys.size > 0) {
    for (let i = 0; i < scored.length; i++) {
      const e = scored[i];
      if (e.isSeeBlunder || Math.abs(e.score) > MATE_SCORE_GUARD) continue;
      const k = getDefenseMoveKey(e.move);
      if (!rookForBishopKeys.has(k)) continue;
      const rawS = e.rawSearchScore ?? e.score;
      const hasClearTacticalGain =
        bestNonBlunderSafeRaw > -MATE_SCORE_GUARD &&
        rawS >= bestNonBlunderSafeRaw + 260;
      if (!hasClearTacticalGain) {
        e.isSeeBlunder = true;
      }
    }
  }

  // Fix 1.1: Check whether at least one verified defense candidate is NOT a catastrophic SEE blunder
  let hasNonBlunderSafeDefense = false;
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (e.isSeeBlunder) continue;
    const k = getDefenseMoveKey(e.move);
    if (guidance.counterAttackByKey.has(k) || guidance.safeDefenseByKey.has(k)) {
      hasNonBlunderSafeDefense = true;
      break;
    }
  }

  const hasSafeAlternative = guidance.totalSafeMoves > 0;
  for (let i = 0; i < scored.length; i++) {
    const entry = scored[i];
    const mKey = getDefenseMoveKey(entry.move);
    // 自玉が先に詰まされる危険手に付与された必至ボーナスを巻き戻し、dangerKeys カットを素通りさせない
    if (
      entry.hisshiBonusApplied &&
      entry.hisshiBonusApplied > 0 &&
      guidance.dangerKeys.has(mKey)
    ) {
      entry.score -= entry.hisshiBonusApplied;
      entry.hisshiBonusApplied = 0;
    }
    if (Math.abs(entry.score) > MATE_SCORE_GUARD) continue; // Never touch forced mate (positive or negative)

    const counterCand = guidance.counterAttackByKey.get(mKey);
    if (counterCand) {
      if (counterCand.evalScore >= 85000) {
        entry.score += 18500; // Verified immediate counter-mate!
      } else {
        const moveSee = evaluateMoveSEE(state.board, entry.move, side);
        if (
          (moveSee <= -DEFENSE_BLUNDER_THRESHOLD || entry.isSeeBlunder) &&
          hasNonBlunderSafeDefense
        ) {
          // Fix ②.1: Do NOT boost a free Major/Gold/Silver/Knight/Lance blunder counter-tsumero above safe defenses
        } else {
          let counterBonus = counterCand.counterThreatPlies === 1 ? 175 : 155;
          if (
            engineOpts.style === 'ibisha_attack' ||
            engineOpts.tacticalBias === 'attack_race' ||
            engineOpts.tacticalBias === 'tenacious_defense'
          ) {
            counterBonus += 12;
          } else if (engineOpts.style === 'defense_focus') {
            counterBonus -= 10;
          }
          entry.score += clampNumber(counterBonus, 140, 190);
        }
      }
      continue;
    }

    const safeCand = guidance.safeDefenseByKey.get(mKey);
    if (safeCand) {
      // Fix 1.1: Do NOT treat an isSeeBlunder === true move as a valid safeDefenseByKey
      // candidate when a safe non-blunder defense exists!
      if (entry.isSeeBlunder && hasNonBlunderSafeDefense) {
        continue;
      }
      // Modest safety preference (+40..+65): favor active captures/escapes over passive drop-stuffing
      let safeBonus = 50;
      if (safeCand.category === 'capture_attacker') {
        safeBonus = 65;
      } else if (safeCand.category === 'escape_king') {
        safeBonus = 58;
      } else if (safeCand.category === 'guard_move') {
        safeBonus = 52;
      } else if (
        safeCand.category === 'soko_fu' ||
        safeCand.category === 'aigoma'
      ) {
        safeBonus = 46;
      } else if (safeCand.category === 'guard_drop') {
        safeBonus = 40;
      }
      entry.score += clampNumber(safeBonus, 40, 65);
      continue;
    }

    // Safety filter: avoid walking into immediate mate when a verified safe defense exists!
    // Fix 1.1: Never push a safe non-blunder out-of-set move -32000 below a catastrophic isSeeBlunder move!
    if (
      hasSafeAlternative &&
      (guidance.dangerKeys.has(mKey) ||
        (!guidance.timedOut &&
          !guidance.partialVerification &&
          (hasNonBlunderSafeDefense || entry.isSeeBlunder)))
    ) {
      entry.score -= 32000;
    }
  }

  scored.sort((a, b) => b.score - a.score);
}


/**
 * Shared pre-search decision steps:
 * 0. Nyugyoku check & Legal move generation
 * 1. Difficulty-scaled forced-mate execution (5/3/1-ply)
 * 2. Curated Opening Book (when `useOpeningBook` is ON and ply < 12)
 * 3. Immediate Mate / Hisshi Defense (hard priority ONLY for Hisshi / forced check-mate / single-evasion check);
 *    plain `詰めろ` & multi-evasion checks flow into alpha-beta search with `defenseGuidance` (`★ 逆転の攻防` +160..+220 /
 *    `○ 安全な受け` +60..+100 safety filter); `二手すき` applies ZERO forced defense override!
 */
function runPreSearchTactics(
  state: ShogiState,
  difficulty: Difficulty,
  engineOpts: AIEngineOptions,
  options?: ChooseAIMoveOptions,
): {
  immediateDecision?: AIDecision;
  immediateKind?: 'mate' | 'book' | 'defense' | 'nyugyoku' | 'none';
  bookLineName?: string;
  isHardDefenseImmediate?: boolean;
  legalMoves: ShogiMove[];
  resolvedAnalysis: PositionEndgameAnalysis | null;
  hadExplicitSharedAnalysis: boolean;
  defenseGuidance?: DefenseGuidanceContext | null;
} {
  const side = state.turn;

  // 0. Nyugyoku victory declaration
  const nyu = evaluateNyugyoku(state, side);
  if (nyu.eligible) {
    return {
      immediateDecision: {action: 'NYUGYOKU'},
      immediateKind: 'nyugyoku',
      legalMoves: [],
      resolvedAnalysis: null,
      hadExplicitSharedAnalysis: false,
    };
  }

  const rawLegalMoves = getLegalMoves(state.board, state.hands, side);
  if (rawLegalMoves.length === 0) {
    return {
      immediateDecision: {
        action: 'RESIGN',
        shouldResign: true,
        resignReason: RESIGN_REASON_MATE,
      },
      immediateKind: 'none',
      legalMoves: [],
      resolvedAnalysis: null,
      hadExplicitSharedAnalysis: false,
    };
  }
  // Fix 1: Prune senseless unpromoted 飛・角・歩 from AI candidate moves
  const legalMoves = filterSensibleAiMoves(state.board, rawLegalMoves);

  // Single-Brain Tactical Truth: consume passed `sharedAnalysis` directly (zero recomputation),
  // falling back gracefully to `knownAnalysis` or an internal `analyzeEndgamePosition` call.
  const hadExplicitSharedAnalysis = Boolean(
    options?.sharedAnalysis || options?.knownAnalysis,
  );
  const resolvedAnalysis: PositionEndgameAnalysis | null =
    options?.sharedAnalysis ??
    (options?.knownAnalysis
      ? (options.knownAnalysis as PositionEndgameAnalysis)
      : difficulty !== 'beginner' && engineOpts.useEndgameSpecialty
        ? analyzeEndgamePosition(state, side, {
            mateMaxPlies: difficulty === 'master' ? 5 : 3,
            mateMaxTimeMs: difficulty === 'master' ? 18 : 12,
            mateMaxNodes: difficulty === 'master' ? 4500 : 2500,
            sevenPlyMaxTimeMs: 12,
            sevenPlyMaxNodes: 700,
            skipSevenPly: difficulty !== 'master',
          })
        : null);

  // 1. Difficulty-Calibrated Forced-Mate Execution + Autonomous Shorter/Better Mate Discovery
  const sharedMateObj: MateAnalysis | null =
    options?.knownMate?.hasMate && options.knownMate.attacker === side
      ? options.knownMate
      : resolvedAnalysis?.immediateMate?.hasMate &&
          resolvedAnalysis.immediateMate.attacker === side
        ? resolvedAnalysis.immediateMate
        : null;

  const sharedMatePlies: number | null =
    sharedMateObj?.mateInPlies ??
    (resolvedAnalysis?.mateAttacker === side
      ? (resolvedAnalysis.matePlies ?? null)
      : null);

  const resolvedMateMove: ShogiMove | undefined =
    resolvedAnalysis?.mateAttacker === side && resolvedAnalysis.mateMove
      ? resolvedAnalysis.mateMove
      : undefined;

  const sharedAssistMateMove: ShogiMove | undefined =
    options?.sharedAttackAssist?.active &&
    !options.sharedAttackAssist.isUndefendedThreat &&
    options.sharedAttackAssist.attackerSide === side &&
    options.sharedAttackAssist.level === 'mate'
      ? options.sharedAttackAssist.candidates[0]?.move
      : undefined;

  const sharedMateCandidate: ShogiMove | undefined =
    sharedMateObj?.firstMove ?? resolvedMateMove ?? sharedAssistMateMove;

  const sharedMateMove = findMatchingLegalMove(sharedMateCandidate, legalMoves);
  let forcedMateMove: ShogiMove | null = null;

  if (difficulty === 'beginner') {
    let onePlyMove: ShogiMove | null =
      sharedMateMove && sharedMatePlies === 1 ? sharedMateMove : null;
    if (!onePlyMove) {
      const m1 = findOnePlyMate(state.board, state.hands, side);
      if (m1) {
        onePlyMove = findMatchingLegalMove(m1, legalMoves);
      }
    }
    if (onePlyMove && Math.random() < 0.7) {
      return {
        immediateDecision: {action: 'MOVE', move: onePlyMove},
        immediateKind: 'mate',
        legalMoves,
        resolvedAnalysis,
        hadExplicitSharedAnalysis,
      };
    }
  } else {
    if (sharedMateMove && sharedMatePlies !== null) {
      if (sharedMatePlies >= 3 && !(options?.isCancelled?.())) {
        const shorterCap: 1 | 3 | 5 =
          sharedMatePlies <= 3 ? 1 : sharedMatePlies <= 5 ? 3 : 5;
        const ownShorter = findForcedMate(state, {
          maxPlies: shorterCap,
          maxTimeMs: difficulty === 'master' ? 26 : 16,
          maxNodes: difficulty === 'master' ? 7000 : 4000,
        });
        if (
          ownShorter.hasMate &&
          ownShorter.firstMove &&
          ownShorter.mateInPlies !== null &&
          ownShorter.mateInPlies < sharedMatePlies
        ) {
          const matchedShorter = findMatchingLegalMove(
            ownShorter.firstMove,
            legalMoves,
          );
          if (matchedShorter) {
            return {
              immediateDecision: {
                action: 'MOVE',
                move: matchedShorter,
                autonomousMateDiscovery: {
                  matePlies: ownShorter.mateInPlies,
                  previousMatePlies: sharedMatePlies,
                  kind: 'shorter_mate',
                },
              },
              immediateKind: 'mate',
              legalMoves,
              resolvedAnalysis,
              hadExplicitSharedAnalysis,
            };
          }
        }
      }

      return {
        immediateDecision: {action: 'MOVE', move: sharedMateMove},
        immediateKind: 'mate',
        legalMoves,
        resolvedAnalysis,
        hadExplicitSharedAnalysis,
      };
    }

    let autonomousMatePlies: number | null = null;
    if (!(options?.isCancelled?.())) {
      const mateBudget =
        difficulty === 'master'
          ? {maxPlies: 5 as const, maxTimeMs: 52, maxNodes: 13500}
          : {maxPlies: 3 as const, maxTimeMs: 30, maxNodes: 8000};
      const mate = findForcedMate(state, mateBudget);
      if (mate.hasMate && mate.firstMove && mate.mateInPlies !== null) {
        forcedMateMove = findMatchingLegalMove(mate.firstMove, legalMoves);
        if (forcedMateMove) {
          autonomousMatePlies = mate.mateInPlies;
        }
      }
    }

    if (
      !forcedMateMove &&
      difficulty === 'master' &&
      engineOpts.useEndgameSpecialty &&
      !(options?.isCancelled?.())
    ) {
      const mate7 = findBoundedSevenPlyMate(state.board, state.hands, side, {
        maxNodes: 1400,
        maxMs: 45,
        isCancelled: options?.isCancelled,
      });
      if (mate7.hasMate && mate7.firstMove && mate7.mateInPlies !== null) {
        forcedMateMove = findMatchingLegalMove(mate7.firstMove, legalMoves);
        if (forcedMateMove) {
          autonomousMatePlies = mate7.mateInPlies;
        }
      }
    }

    if (forcedMateMove && autonomousMatePlies !== null) {
      return {
        immediateDecision: {
          action: 'MOVE',
          move: forcedMateMove,
          ...(hadExplicitSharedAnalysis
            ? {
                autonomousMateDiscovery: {
                  matePlies: autonomousMatePlies,
                  previousMatePlies: null,
                  kind: 'new_mate' as const,
                },
              }
            : {}),
        },
        immediateKind: 'mate',
        legalMoves,
        resolvedAnalysis,
        hadExplicitSharedAnalysis,
      };
    }
  }

  // 2. Expanded Shogi Opening Book with Enhanced Tactical Auto-Exit (`定跡の戦術的自動解除`)
  // フェーズ6 (R6-1): 初級（beginner）は学びUIを残しつつ最大10手へ短縮し、中級との強さの階段を作る
  const bookMaxPly =
    difficulty === 'beginner'
      ? 10
      : engineOpts.defenseTactic === 'auto'
        ? 16
        : 22;
  if (engineOpts.useOpeningBook && state.moveCount < bookMaxPly) {
    const hasKnownThreat = Boolean(
      (resolvedAnalysis?.tsumero?.isTsumero &&
        resolvedAnalysis.tsumero.defender === side) ||
        (resolvedAnalysis?.hisshi?.isHisshi &&
          resolvedAnalysis.hisshi.defender === side),
    );
    const hasProfitableCapture = legalMoves.some(
      (m) =>
        m.captured &&
        evaluateMoveSEE(state.board, m, side) >= FREE_PAWN_SEE_THRESHOLD,
    );
    if (
      !hasKnownThreat &&
      !hasProfitableCapture &&
      !shouldExitOpeningBook(state, legalMoves)
    ) {
      const bookHit = lookupOpeningBookMove(
        state,
        engineOpts.style,
        legalMoves,
        engineOpts.defenseTactic,
      );
      if (bookHit) {
        // Extra SEE post-move safety verification: never allow book move to lose a major piece (SEE < 0)
        const bookSee = evaluateMoveSEE(state.board, bookHit.move, side);
        const {board: nbBook} = applyMoveRaw(
          state.board,
          state.hands,
          bookHit.move,
          side,
        );
        let leavesMajorVulnerable = false;
        for (let r = 0; r < 9 && !leavesMajorVulnerable; r++) {
          for (let c = 0; c < 9; c++) {
            const p = nbBook[r][c];
            if (!p || p.side !== side) continue;
            if (
              (p.type === 'R' || p.type === 'B') &&
              evaluateStandingPieceVulnerability(nbBook, r, c) > 0
            ) {
              leavesMajorVulnerable = true;
              break;
            }
          }
        }
        if (bookSee >= 0 && !leavesMajorVulnerable) {
          return {
            immediateDecision: {action: 'MOVE', move: bookHit.move},
            immediateKind: 'book',
            bookLineName: bookHit.lineName,
            legalMoves,
            resolvedAnalysis,
            hadExplicitSharedAnalysis,
          };
        }
      }
    }
  }

  // 3. Calibrated Single-Brain Defense Layer:
  //    - Hard pre-search priority ONLY for Immediate Mate / Hisshi Defense (opponent holds Hisshi / CHECK_NO_ESCAPE / single forced evasion).
  //    - When defending `詰めろ` (not yet mate/Hisshi) or multi-evasion check: DO NOT passively drop-stuff before search!
  //      Pass verified `defenseGuidance` into alpha-beta search so `★ 逆転の攻防` (+160..+220) and active safe defenses (+80..+100)
  //      lead via full search instead of passive drop-stuffing (`+60`).
  //    - When ONLY under `二手すき`: ZERO defense override!
  let defenseGuidance: DefenseGuidanceContext | null = null;
  if (engineOpts.useEndgameSpecialty && difficulty !== 'beginner') {
    const inChk = isInCheck(state.board, side);
    const cachedTsumero =
      resolvedAnalysis?.tsumero?.defender === side
        ? resolvedAnalysis.tsumero
        : null;
    const cachedHisshi = Boolean(
      resolvedAnalysis?.hisshi?.isHisshi &&
        resolvedAnalysis.hisshi.defender === side,
    );
    const oppHoldsImmediateCheckMate = Boolean(
      inChk && resolvedAnalysis?.kingThreats?.[side]?.kind === 'CHECK_NO_ESCAPE',
    );
    let tsumero =
      inChk
        ? null
        : (cachedTsumero ??
            findTsumero(state, {
              maxPlies: 3,
              maxTimeMs: difficulty === 'master' ? 16 : 10,
              maxNodes: difficulty === 'master' ? 3200 : 1800,
            }));

    if (
      !inChk &&
      tsumero?.isTsumero &&
      !cachedTsumero &&
      !cachedHisshi &&
      !isPracticalTsumeroMove(
        null,
        null,
        oppositeSide(side),
        state.lastMove,
        state.board,
        state.hands,
        3,
        {skipSelfMateCheck: true, budgetMs: 4.5},
      )
    ) {
      tsumero = null;
    }

    if (inChk || cachedHisshi || tsumero?.isTsumero) {
      let activeDefAssist: DefenseAssistResult | null =
        options?.sharedDefenseAssist?.active &&
        options.sharedDefenseAssist.defenderSide === side
          ? options.sharedDefenseAssist
          : null;

      const sharedCounterDefs =
        resolvedAnalysis?.counterAttackDefenseMoves ?? [];
      const sharedSafeDefs = resolvedAnalysis?.safeDefenseMoves ?? [];
      const hasSharedDefenseLists = Boolean(
        resolvedAnalysis?.defenseActive ||
          sharedCounterDefs.length > 0 ||
          sharedSafeDefs.length > 0,
      );

      if (!activeDefAssist && !hasSharedDefenseLists) {
        const synthAnalysis: MateTsumeroAnalysis | null =
          resolvedAnalysis ??
          (tsumero?.isTsumero
            ? {
                immediateMate: {
                  hasMate: false,
                  mateInPlies: null,
                  attacker: side,
                },
                tsumero,
                hisshi: {
                  isHisshi: false,
                  defender: side,
                  attacker: oppositeSide(side),
                  threatMatePlies: null,
                  timedOut: false,
                },
                tsumeroNogare: {
                  isTsumeroNogare: false,
                  attacker: oppositeSide(side),
                  defender: side,
                  threatMatePlies: null,
                  isCounterHisshi: false,
                },
                nitesuki: {
                  isNitesuki: false,
                  defender: side,
                  attacker: oppositeSide(side),
                  followUpMatePlies: null,
                  timedOut: false,
                },
                kingThreats: {
                  SENTE:
                    side === 'SENTE'
                      ? {
                          kind: 'TSUMERO',
                          plies: tsumero.threatMatePlies,
                          threatMove: tsumero.threatMove,
                        }
                      : {kind: 'NONE', plies: null},
                  GOTE:
                    side === 'GOTE'
                      ? {
                          kind: 'TSUMERO',
                          plies: tsumero.threatMatePlies,
                          threatMove: tsumero.threatMove,
                        }
                      : {kind: 'NONE', plies: null},
                },
                playerAttack: {kind: 'NONE', plies: null},
                opponentThreat: {kind: 'NONE', plies: null},
              }
            : null);

        activeDefAssist = analyzeDefenseAssist(
          state,
          side,
          synthAnalysis,
          difficulty === 'master' ? 44 : 28,
        );
      }

      const counterAttackByKey = new Map<string, SharedDefenseCandidate>();
      const safeDefenseByKey = new Map<string, SharedDefenseCandidate>();
      const dangerKeys = new Set<string>();
      const verifiedSafeMoves: ShogiMove[] = [];
      const seenSafeKeys = new Set<string>();
      let totalSafeMoves = 0;
      let defTimedOut = false;
      let defPartialVerification = false;

      if (activeDefAssist) {
        totalSafeMoves = activeDefAssist.totalSafeMoves;
        defTimedOut = activeDefAssist.timedOut;
        defPartialVerification = Boolean(activeDefAssist.partialVerification);
        const extracted = extractSharedDefenseCandidates(activeDefAssist);
        if (extracted) {
          for (const c of extracted.counterAttackDefenseMoves) {
            const matched = findMatchingLegalMove(c.move, legalMoves);
            if (!matched) continue;
            const k = getDefenseMoveKey(matched);
            counterAttackByKey.set(k, {...c, move: matched, moveKey: k});
            if (!seenSafeKeys.has(k)) {
              seenSafeKeys.add(k);
              verifiedSafeMoves.push(matched);
            }
          }
          for (const s of extracted.safeDefenseMoves) {
            const matched = findMatchingLegalMove(s.move, legalMoves);
            if (!matched) continue;
            const k = getDefenseMoveKey(matched);
            safeDefenseByKey.set(k, {...s, move: matched, moveKey: k});
            if (!seenSafeKeys.has(k)) {
              seenSafeKeys.add(k);
              verifiedSafeMoves.push(matched);
            }
          }
        }
        for (const info of activeDefAssist.moveSafetyMap.values()) {
          if (info.safety === 'danger') {
            dangerKeys.add(info.moveKey);
          }
        }
      } else if (hasSharedDefenseLists) {
        totalSafeMoves =
          resolvedAnalysis?.defenseTotalSafeMoves ??
          sharedCounterDefs.length + sharedSafeDefs.length;
        for (const c of sharedCounterDefs) {
          const matched = findMatchingLegalMove(c.move, legalMoves);
          if (!matched) continue;
          const k = getDefenseMoveKey(matched);
          counterAttackByKey.set(k, {...c, move: matched, moveKey: k});
          if (!seenSafeKeys.has(k)) {
            seenSafeKeys.add(k);
            verifiedSafeMoves.push(matched);
          }
        }
        for (const s of sharedSafeDefs) {
          const matched = findMatchingLegalMove(s.move, legalMoves);
          if (!matched) continue;
          const k = getDefenseMoveKey(matched);
          safeDefenseByKey.set(k, {...s, move: matched, moveKey: k});
          if (!seenSafeKeys.has(k)) {
            seenSafeKeys.add(k);
            verifiedSafeMoves.push(matched);
          }
        }
      }

      // Hard pre-search override ONLY when opponent holds Hisshi / immediate mate in check
      // OR when there is a single forced safe check evasion!
      const isHardDefenseSituation =
        cachedHisshi ||
        oppHoldsImmediateCheckMate ||
        (inChk && totalSafeMoves <= 1);

      // Fix ②.1: Guard instant defense override against blindly accepting a clear free
      // Major, Gold/Silver, Knight, or Lance blunder (<= -DEFENSE_BLUNDER_THRESHOLD = -607,
      // catching free Lance -690 like `53. ▲９八香 → 54. △同龍馬`), unless it delivers
      // forced mate or is the sole legal move preventing immediate mate.
      const isSevereFreeMajorBlunder = (mv: ShogiMove): boolean => {
        const oppSide = oppositeSide(side);
        const {board: nbMv, hands: nhMv} = applyMoveRaw(
          state.board,
          state.hands,
          mv,
          side,
        );
        if (!hasAnyLegalMove(nbMv, nhMv, oppSide, true)) return false;
        if (findOnePlyMate(nbMv, nhMv, side)) return false;
        if (evaluateMoveSEE(state.board, mv, side) <= -DEFENSE_BLUNDER_THRESHOLD) {
          return true;
        }
        const capPiece =
          mv.captured ??
          (!mv.isDrop ? (state.board[mv.toRow]?.[mv.toCol] ?? null) : null);
        const ownCapGain =
          capPiece && capPiece.side === oppSide
            ? getCaptureValue(capPiece.type, capPiece.promoted)
            : 0;
        const pieceThreat = getMaxPieceSeeThreatVerified(
          nbMv,
          nhMv,
          side,
          oppSide,
          true,
        );
        if (
          pieceThreat.maxMajorSee >= DEFENSE_BLUNDER_THRESHOLD &&
          Math.max(0, pieceThreat.maxMajorSee - ownCapGain) >=
            DEFENSE_BLUNDER_THRESHOLD
        ) {
          return true;
        }
        if (
          pieceThreat.maxAnySee >= DEFENSE_BLUNDER_THRESHOLD &&
          Math.max(0, pieceThreat.maxAnySee - ownCapGain) >=
            DEFENSE_BLUNDER_THRESHOLD
        ) {
          return true;
        }
        const klThreat = getMaxOnBoardKnightLanceThreatVerified(
          nbMv,
          nhMv,
          side,
          oppSide,
          DEFENSE_BLUNDER_THRESHOLD,
        );
        return (
          klThreat.see >= DEFENSE_BLUNDER_THRESHOLD &&
          Math.max(0, klThreat.see - ownCapGain) >= DEFENSE_BLUNDER_THRESHOLD
        );
      };
      const isSoleImmediateMatePreventer =
        inChk &&
        totalSafeMoves === 1 &&
        !defTimedOut &&
        !defPartialVerification &&
        verifiedSafeMoves.length <= 1;

      if (isHardDefenseSituation) {
        let pickedCandidate: ShogiMove | null = null;
        if (activeDefAssist) {
          pickedCandidate = pickStyledDefenseMove(
            activeDefAssist,
            engineOpts.style,
            legalMoves,
            engineOpts.tacticalBias,
          );
        } else if (sharedCounterDefs.length > 0 || sharedSafeDefs.length > 0) {
          pickedCandidate = pickFromSharedDefenseCandidates(
            state,
            sharedCounterDefs,
            sharedSafeDefs,
            engineOpts.style,
            legalMoves,
            engineOpts.tacticalBias,
          );
        }

        if (pickedCandidate) {
          if (
            isSoleImmediateMatePreventer ||
            !isSevereFreeMajorBlunder(pickedCandidate)
          ) {
            return {
              immediateDecision: {action: 'MOVE', move: pickedCandidate},
              immediateKind: 'defense',
              isHardDefenseImmediate: true,
              legalMoves,
              resolvedAnalysis,
              hadExplicitSharedAnalysis,
            };
          }
          // Try a non-blunder safe alternative from verifiedSafeMoves before falling back to full search
          const safeAlt = verifiedSafeMoves.find(
            (mv) => !isSevereFreeMajorBlunder(mv),
          );
          if (safeAlt) {
            return {
              immediateDecision: {action: 'MOVE', move: safeAlt},
              immediateKind: 'defense',
              isHardDefenseImmediate: true,
              legalMoves,
              resolvedAnalysis,
              hadExplicitSharedAnalysis,
            };
          }
          // Otherwise fall through to full alpha-beta search + root safety gates with defenseGuidance!
          defenseGuidance = {
            trigger: inChk ? 'CHECK' : 'TSUMERO',
            counterAttackByKey,
            safeDefenseByKey,
            dangerKeys,
            allVerifiedSafeMoves: verifiedSafeMoves,
            totalSafeMoves,
            timedOut: defTimedOut,
            partialVerification: defPartialVerification,
          };
        }
      } else if (
        counterAttackByKey.size > 0 ||
        safeDefenseByKey.size > 0 ||
        dangerKeys.size > 0
      ) {
        // Defending Tsumero (not yet mate/Hisshi) or multi-evasion check:
        // guide alpha-beta search instead of bypassing it with passive drop-stuffing!
        defenseGuidance = {
          trigger: inChk ? 'CHECK' : 'TSUMERO',
          counterAttackByKey,
          safeDefenseByKey,
          dangerKeys,
          allVerifiedSafeMoves: verifiedSafeMoves,
          totalSafeMoves,
          timedOut: defTimedOut,
          partialVerification: defPartialVerification,
        };
      }
    }
  } else if (difficulty === 'master') {
    if (isInCheck(state.board, side)) {
      const escapeMove = findCheckEscapeMove(state, 'master', 65, engineOpts);
      const legalEscape = findMatchingLegalMove(
        escapeMove ?? undefined,
        legalMoves,
      );
      if (legalEscape) {
        return {
          immediateDecision: {action: 'MOVE', move: legalEscape},
          immediateKind: 'defense',
          legalMoves,
          resolvedAnalysis,
          hadExplicitSharedAnalysis,
        };
      }
    }
  }

  return {
    legalMoves,
    resolvedAnalysis,
    hadExplicitSharedAnalysis,
    defenseGuidance,
  };
}


/**
 * Plan A Comeback-Seed Sensor (`攻めの手掛かり判定`) — Single Source of Truth shared with
 * `resignDiagnosis.ts` so diagnosis chips (`攻め筋なし`) never contradict resignation decisions!
 * Returns all friendly squares holding live attacking foothold pressure against `enemyKing`:
 *  1. Promoted Major (`+R`/`+B`) within Chebyshev distance `<= 4` of `enemyKing`, OR inside
 *     the enemy 3-rank camp paired with attacking hand pieces (`R`/`B`/`G`/`S`/`N`) or directly
 *     controlling `enemyKing`'s 8-square ring;
 *  2. Unpromoted Major (`R`/`B`) already inside the enemy 3-rank camp (within Chebyshev `<= 4`
 *     of `enemyKing`, e.g. `△４九飛打` vs `▲８八玉`, OR paired with attacking hand pieces, OR
 *     aiming directly at `enemyKing`'s 8-square ring) — or right outside camp at Chebyshev `<= 3`
 *     aiming directly at `enemyKing`'s 8-square ring;
 *  3. Promoted minor (`+P`/`+S`/`+N`/`+L`) within Chebyshev `<= 3` (or `<= 4` and Manhattan `<= 5`)
 *     of `enemyKing`, OR inside the enemy camp with attacking hand pieces against an exposed King;
 *  4. Unpromoted `G`/`S`/`N` inside the enemy camp at Chebyshev `<= 3` with attacking hand pieces
 *     against an exposed enemy King (`<= 1` adjacent guard or off back 2 ranks).
 */
export function getAttackingFootholdSquares(
  board: Board,
  hands: Hands,
  side: Side,
): ResignSquare[] {
  const opp = oppositeSide(side);
  const enemyKing = findKing(board, opp);
  const ownHand = hands[side];
  const hasAttackingPieceInHand =
    ownHand.R > 0 ||
    ownHand.B > 0 ||
    ownHand.G > 0 ||
    ownHand.S > 0 ||
    ownHand.N > 0;
  const enemyKingExposed =
    enemyKing !== null &&
    (countAdjacentKingGuardsSimple(board, enemyKing, opp) <= 1 ||
      (opp === 'SENTE' ? enemyKing[0] : 8 - enemyKing[0]) <= 6);

  const squares: ResignSquare[] = [];

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side || p.type === 'K') continue;

      const isPromotedMajor =
        p.promoted && (p.type === 'R' || p.type === 'B');
      const isUnpromotedMajor =
        !p.promoted && (p.type === 'R' || p.type === 'B');
      const isPromotedMinor =
        p.promoted &&
        (p.type === 'P' ||
          p.type === 'S' ||
          p.type === 'N' ||
          p.type === 'L');
      const inEnemyCamp = isInPromotionZone(r, side);

      const dr = enemyKing !== null ? Math.abs(r - enemyKing[0]) : 9;
      const dc = enemyKing !== null ? Math.abs(c - enemyKing[1]) : 9;
      const cheb = Math.max(dr, dc);
      const manh = dr + dc;

      let qualifies = false;

      if (isPromotedMajor) {
        if (
          (enemyKing !== null && cheb <= 4) ||
          (inEnemyCamp && hasAttackingPieceInHand) ||
          (inEnemyCamp &&
            enemyKing !== null &&
            majorGuardsKingVicinity(
              board,
              r,
              c,
              enemyKing,
              p.type === 'R' ? ORTHO_DIRS : DIAG_DIRS,
            ))
        ) {
          qualifies = true;
        }
      } else if (isUnpromotedMajor) {
        const aimsAtKingZone =
          enemyKing !== null &&
          majorGuardsKingVicinity(
            board,
            r,
            c,
            enemyKing,
            p.type === 'R' ? ORTHO_DIRS : DIAG_DIRS,
          );
        if (
          inEnemyCamp &&
          ((enemyKing !== null && cheb <= 4) ||
            hasAttackingPieceInHand ||
            aimsAtKingZone)
        ) {
          qualifies = true;
        } else if (!inEnemyCamp && enemyKing !== null && cheb <= 3 && aimsAtKingZone) {
          qualifies = true;
        }
      } else if (isPromotedMinor) {
        if (
          (enemyKing !== null && (cheb <= 3 || (cheb <= 4 && manh <= 5))) ||
          (inEnemyCamp && hasAttackingPieceInHand && enemyKingExposed)
        ) {
          qualifies = true;
        }
      } else if (
        inEnemyCamp &&
        enemyKing !== null &&
        enemyKingExposed &&
        hasAttackingPieceInHand &&
        (p.type === 'G' || p.type === 'S' || p.type === 'N') &&
        cheb <= 3
      ) {
        qualifies = true;
      }

      if (qualifies) {
        squares.push({row: r, col: c});
      }
    }
  }

  return squares;
}


export function hasAttackingFootholdNearEnemyKing(
  board: Board,
  hands: Hands,
  side: Side,
): boolean {
  return getAttackingFootholdSquares(board, hands, side).length > 0;
}


/**
 * Pillar 2 — Clean, Non-Premature Graceful AI Resignation Judgment (`AIの投了` / Plan A):
 * Returns `shouldResign: true` ONLY when ALL strict conditions hold:
 *  1. `ply >= 56` (NEVER resign in opening or early middlegame),
 *  2. Our side is NOT eligible for `入玉宣言`,
 *  3. Our side has NO forced mate, NO Hisshi, NO practical tsumero, and NO `★ 逆転の攻防`,
 *  4. Opponent does NOT already have an immediate 1-ply or 3-ply forced mate on the very next
 *     turn (`opponentMatePlies <= 3` lets the crisp checkmate play out on the board!),
 *  5. Hopeless garbage-time trigger:
 *     (a) Patterns ① & ② — Prolonged Crushing Deficit: `evalScore <= -2600` for 3 consecutive
 *         AI turns OR `evalScore <= -3400` for 2 consecutive AI turns, STRICTLY gated on Plan A
 *         comeback-seed guards (ZERO own `二手すき` AND ZERO attacking foothold near `enemyKing`), OR
 *     (b) Pattern ③ — Hopeless `受けなし` Long Mate / Unstoppable Hisshi: opponent holds verified
 *         `必至` or forced mate (`>= 5` plies, or `受けなし` with zero legal safe moves) AND
 *         `evalScore <= -1800` for 2 consecutive AI turns!
 */
function evaluateGracefulResignation(
  state: ShogiState,
  chosenMove: ShogiMove,
  evalScore: number,
  sharedAnalysis: PositionEndgameAnalysis | null,
  defenseGuidance: DefenseGuidanceContext | null | undefined,
  options?: ChooseAIMoveOptions,
): ResignReasonInfo | null {
  if (options?.skipResignTracking) return null;

  const side = state.turn;
  const opp = oppositeSide(side);
  const ply = state.moveCount;
  const counter = aiResignHopelessCounters[side];

  if (ply <= 2 || ply < counter.lastPly) {
    resetAIResignCounters();
  }

  // Never resign in opening or early middlegame (`ply < 56`)
  if (ply < 56) {
    counter.crushingDeficitTurns = 0;
    counter.extremeCollapseTurns = 0;
    counter.hopelessNoEscapeTurns = 0;
    counter.lastPly = ply;
    return null;
  }

  // Never resign if eligible for official 27-point Nyugyoku Declaration
  if (evaluateNyugyoku(state, side).eligible) {
    counter.crushingDeficitTurns = 0;
    counter.extremeCollapseTurns = 0;
    counter.hopelessNoEscapeTurns = 0;
    counter.lastPly = ply;
    return null;
  }

  // Never resign if our side holds ANY forced mate, Hisshi, practical tsumero, or `★ 逆転の攻防`
  const oppKingThreat = sharedAnalysis?.kingThreats?.[opp];
  const ownHasMate = Boolean(
    (sharedAnalysis?.immediateMate?.hasMate &&
      sharedAnalysis.immediateMate.attacker === side) ||
      (sharedAnalysis?.mateAttacker === side && sharedAnalysis.mateMove) ||
      oppKingThreat?.kind === 'FORCED_MATE' ||
      oppKingThreat?.kind === 'CHECK_NO_ESCAPE' ||
      (sharedAnalysis?.attackAssist?.active &&
        !sharedAnalysis.attackAssist.isUndefendedThreat &&
        sharedAnalysis.attackAssist.attackerSide === side &&
        sharedAnalysis.attackAssist.level === 'mate') ||
      (options?.sharedAttackAssist?.active &&
        !options.sharedAttackAssist.isUndefendedThreat &&
        options.sharedAttackAssist.attackerSide === side &&
        options.sharedAttackAssist.level === 'mate'),
  );
  const ownHasHisshi = Boolean(
    (sharedAnalysis?.hisshi?.isHisshi &&
      sharedAnalysis.hisshi.attacker === side) ||
      oppKingThreat?.kind === 'HISSHI' ||
      oppKingThreat?.kind === 'HISSHI_CHANCE' ||
      (sharedAnalysis?.hisshiMoves && sharedAnalysis.hisshiMoves.length > 0) ||
      (sharedAnalysis?.attackAssist?.active &&
        !sharedAnalysis.attackAssist.isUndefendedThreat &&
        sharedAnalysis.attackAssist.attackerSide === side &&
        sharedAnalysis.attackAssist.level === 'hisshi') ||
      (options?.sharedAttackAssist?.active &&
        !options.sharedAttackAssist.isUndefendedThreat &&
        options.sharedAttackAssist.attackerSide === side &&
        options.sharedAttackAssist.level === 'hisshi'),
  );
  const ownHasPracticalTsumero = Boolean(
    (sharedAnalysis?.tsumero?.isTsumero &&
      sharedAnalysis.tsumero.attacker === side) ||
      oppKingThreat?.kind === 'TSUMERO' ||
      oppKingThreat?.kind === 'TSUMERO_NOGARE' ||
      (sharedAnalysis?.tsumeroMoves && sharedAnalysis.tsumeroMoves.length > 0) ||
      (sharedAnalysis?.attackAssist?.active &&
        !sharedAnalysis.attackAssist.isUndefendedThreat &&
        sharedAnalysis.attackAssist.attackerSide === side &&
        sharedAnalysis.attackAssist.level === 'tsumero') ||
      (options?.sharedAttackAssist?.active &&
        !options.sharedAttackAssist.isUndefendedThreat &&
        options.sharedAttackAssist.attackerSide === side &&
        options.sharedAttackAssist.level === 'tsumero'),
  );
  const ownHasCounterAttackDefense = Boolean(
    (sharedAnalysis?.counterAttackDefenseMoves &&
      sharedAnalysis.counterAttackDefenseMoves.length > 0) ||
      (defenseGuidance && defenseGuidance.counterAttackByKey.size > 0) ||
      (options?.sharedDefenseAssist?.active &&
        options.sharedDefenseAssist.defenderSide === side &&
        options.sharedDefenseAssist.totalCounterMoves > 0),
  );

  if (
    ownHasMate ||
    ownHasHisshi ||
    ownHasPracticalTsumero ||
    ownHasCounterAttackDefense
  ) {
    counter.crushingDeficitTurns = 0;
    counter.extremeCollapseTurns = 0;
    counter.hopelessNoEscapeTurns = 0;
    counter.lastPly = ply;
    return null;
  }

  // Plan A Comeback-Seed Guards for evaluation-deficit resignation (Patterns ① & ②):
  // 1. Our side still holds `二手すき` (`myThreatTier >= 1` / `nitesukiMoves.length > 0`)
  // 2. Live attacking foothold pieces remain near `enemyKing` (or Dragon/Horse in enemy camp + R/B/G/S in hand)
  const ownHasNitesuki = Boolean(
    (sharedAnalysis?.nitesuki?.isNitesuki &&
      sharedAnalysis.nitesuki.attacker === side) ||
      oppKingThreat?.kind === 'NITESUKI' ||
      (sharedAnalysis?.nitesukiMoves &&
        sharedAnalysis.nitesukiMoves.length > 0) ||
      (sharedAnalysis?.attackAssist?.active &&
        !sharedAnalysis.attackAssist.isUndefendedThreat &&
        sharedAnalysis.attackAssist.attackerSide === side &&
        (sharedAnalysis.attackAssist.level === 'nitesuki' ||
          (sharedAnalysis.attackAssist.nitesukiMoves?.length ?? 0) > 0)) ||
      (options?.sharedAttackAssist?.active &&
        !options.sharedAttackAssist.isUndefendedThreat &&
        options.sharedAttackAssist.attackerSide === side &&
        (options.sharedAttackAssist.level === 'nitesuki' ||
          (options.sharedAttackAssist.nitesukiMoves?.length ?? 0) > 0)),
  );
  const hasDeficitComebackSeed =
    ownHasNitesuki ||
    hasAttackingFootholdNearEnemyKing(state.board, state.hands, side);

  // Determine whether opponent holds verified `必至` / forced mate (`>= 5` plies) / `受けなし` (0 safe moves)
  const ownKingThreat = sharedAnalysis?.kingThreats?.[side];
  const oppHasVerifiedHisshi = Boolean(
    (sharedAnalysis?.hisshi?.isHisshi &&
      sharedAnalysis.hisshi.defender === side) ||
      ownKingThreat?.kind === 'HISSHI',
  );
  const hasZeroSafeMoves = Boolean(
    (sharedAnalysis?.defenseActive &&
      (sharedAnalysis.defenseTotalSafeMoves ?? 1) === 0) ||
      (options?.sharedDefenseAssist?.active &&
        options.sharedDefenseAssist.defenderSide === side &&
        options.sharedDefenseAssist.totalSafeMoves === 0) ||
      (defenseGuidance && defenseGuidance.totalSafeMoves === 0 && !defenseGuidance.timedOut) ||
      ownKingThreat?.kind === 'CHECK_NO_ESCAPE',
  );
  const oppHasLongForcedMate = Boolean(
    ownKingThreat?.kind === 'CHECK_NO_ESCAPE' &&
      (ownKingThreat.plies === null || ownKingThreat.plies >= 5),
  );
  const isHopelessNoEscapeState =
    oppHasVerifiedHisshi || oppHasLongForcedMate || hasZeroSafeMoves;

  // Plan A: always reset evaluation-deficit counters while `二手すき` or attacking foothold remains
  if (hasDeficitComebackSeed) {
    counter.crushingDeficitTurns = 0;
    counter.extremeCollapseTurns = 0;
  }

  // Update consecutive hopeless-turn counters (only once per ply)
  if (counter.lastPly !== ply) {
    if (!hasDeficitComebackSeed) {
      counter.crushingDeficitTurns =
        evalScore <= -2600 ? counter.crushingDeficitTurns + 1 : 0;
      counter.extremeCollapseTurns =
        evalScore <= -3400 ? counter.extremeCollapseTurns + 1 : 0;
    }
    // Pattern ③ remains intact whenever opponent holds verified `必至` / forced long mate / `受けなし`
    // and we have zero `詰み/必至/詰めろ/★逆転の攻防`.
    counter.hopelessNoEscapeTurns =
      isHopelessNoEscapeState && evalScore <= -1800
        ? counter.hopelessNoEscapeTurns + 1
        : 0;
    counter.lastPly = ply;
  }

  const meetsDeficitRule =
    !hasDeficitComebackSeed &&
    (counter.crushingDeficitTurns >= 3 || counter.extremeCollapseTurns >= 2);
  const meetsNoEscapeRule = counter.hopelessNoEscapeTurns >= 2;
  if (!meetsDeficitRule && !meetsNoEscapeRule) {
    return null;
  }

  // Do NOT steal a crisp 1–3 move checkmate right on the board:
  // If opponent ALREADY has an immediate 1-ply or 3-ply forced mate on the very next turn
  // (or right now in check), let the dramatic checkmate finish play out on the board!
  if (
    ownKingThreat?.kind === 'CHECK_NO_ESCAPE' &&
    ownKingThreat.plies !== null &&
    ownKingThreat.plies <= 3
  ) {
    return null;
  }

  const {board: afterB, hands: afterH} = applyMoveRaw(
    state.board,
    state.hands,
    chosenMove,
    side,
  );
  // If our chosen move checkmates opponent outright, obviously never resign!
  if (!hasAnyLegalMove(afterB, afterH, opp, true)) {
    return null;
  }
  // Check opponent's immediate 1-ply mate on the very next turn
  if (findOnePlyMate(afterB, afterH, opp) !== null) {
    return null;
  }
  // Check opponent's immediate 3-ply mate on the very next turn
  const afterState: ShogiState = {
    ...state,
    board: afterB,
    hands: afterH,
    turn: opp,
    resolution: {type: 'ONGOING'},
  };
  const oppNextMate3 = findForcedMate(afterState, {
    minPlies: 3,
    maxPlies: 3,
    maxTimeMs: 4.5,
    maxNodes: 950,
  });
  if (
    oppNextMate3.hasMate &&
    oppNextMate3.mateInPlies !== null &&
    oppNextMate3.mateInPlies <= 3
  ) {
    return null;
  }

  if (meetsNoEscapeRule) {
    return oppHasVerifiedHisshi ? RESIGN_REASON_HISSHI : RESIGN_REASON_MATE;
  }
  return RESIGN_REASON_DEFICIT;
}


/**
 * Non-blocking, time-sliced async Shogi AI move chooser.
 * Yields to the browser event loop between iterative deepening depths and every ~12-15ms
 * during root evaluation, checking `isCancelled()` immediately so UI controls, clock ticks,
 * pause, undo, and Kifu preview remain silky-smooth with ZERO frame freeze.
 */
export async function chooseAIMoveAsync(
  state: ShogiState,
  difficulty: Difficulty,
  assistOn = false,
  options?: ChooseAIMoveOptions,
): Promise<AIDecision | null> {
  const isCancelled = options?.isCancelled ?? (() => false);
  if (isCancelled()) return null;

  setLastSafetyGateStats(createEmptySafetyGateStats());
  const engineOpts = resolveAIOptions(options?.engineOptions);
  const side = state.turn;
  const opp = oppositeSide(side);
  const skipHistory = Boolean(options?.skipHistoryRecording);
  if (!skipHistory) {
    syncRecentPieceHistory(side, state.moveCount);
  }

  // Yield once before heavy work so button click/animation frames paint smoothly
  await yieldToMain();
  if (isCancelled()) return null;

  const pre = runPreSearchTactics(state, difficulty, engineOpts, options);
  if (isCancelled()) return null;
  const isCommanderAsync = isCommanderThinkingMode(engineOpts.thinkingMode);
  const isPieceAutonomyAsync = isPieceAutonomyThinkingMode(
    engineOpts.thinkingMode,
  );
  if (pre.immediateDecision) {
    const immDec = pre.immediateDecision;
    const immKind =
      pre.isHardDefenseImmediate || pre.immediateKind === 'defense'
        ? 'defense'
        : pre.immediateKind === 'book'
          ? 'book'
          : pre.immediateKind === 'nyugyoku'
            ? 'nyugyoku'
            : 'mate';
    const immProp =
      isCommanderAsync && immDec.action === 'MOVE' && immDec.move
        ? buildFallbackAdoptedProposal(
            state.board,
            immDec.move,
            side,
            immKind,
            engineOpts.thinkingMode,
            immKind === 'book' ? pre.bookLineName : undefined,
          )
        : isCommanderAsync && immDec.action === 'NYUGYOKU'
          ? buildFallbackAdoptedProposal(
              state.board,
              {
                isDrop: false,
                toRow: 0,
                toCol: 4,
                pieceType: 'K',
                promote: false,
              },
              side,
              'nyugyoku',
              engineOpts.thinkingMode,
            )
          : undefined;
    if (pre.isHardDefenseImmediate && immDec.action === 'MOVE' && immDec.move) {
      const immEval = Math.round(
        evaluatePosition(
          state.board,
          state.hands,
          side,
          difficulty,
          engineOpts,
          side,
          undefined,
          state.moveCount,
        ),
      );
      const immResignReason = evaluateGracefulResignation(
        state,
        immDec.move,
        immEval,
        pre.resolvedAnalysis,
        pre.defenseGuidance,
        options,
      );
      return finalizeRecordedDecision(
        state,
        {
          ...immDec,
          evalScore: immEval,
          ...(immProp ? {adoptedProposal: immProp} : {}),
          ...(immResignReason
            ? {shouldResign: true, resignReason: immResignReason}
            : {}),
        },
        skipHistory,
      );
    }
    return finalizeRecordedDecision(
      state,
      {
        ...immDec,
        ...(immProp ? {adoptedProposal: immProp} : {}),
      },
      skipHistory,
    );
  }

  const legalMoves = pre.legalMoves;
  const oppKing = findKing(state.board, opp);
  const situational = computeSituationalContext(
    state.board,
    state.hands,
    side,
    difficulty,
  );
  const activeSharedAsync = pre.resolvedAnalysis;
  const knownHasMateOrHisshiAsync = Boolean(
    (options?.knownMate?.hasMate && options.knownMate.attacker === side) ||
      (activeSharedAsync?.immediateMate.hasMate &&
        activeSharedAsync.immediateMate.attacker === side) ||
      (activeSharedAsync?.hisshi?.isHisshi &&
        activeSharedAsync.hisshi.attacker === side) ||
      (activeSharedAsync?.hisshiMoves && activeSharedAsync.hisshiMoves.length > 0),
  );
  const knownHasForcingThreatAsync = Boolean(
    knownHasMateOrHisshiAsync ||
      (activeSharedAsync?.tsumero?.isTsumero &&
        activeSharedAsync.tsumero.attacker === side) ||
      (activeSharedAsync?.tsumeroMoves && activeSharedAsync.tsumeroMoves.length > 0),
  );
  const crisisAsync = computeUnifiedKingCrisisStatus(
    activeSharedAsync,
    side,
    isInCheck(state.board, side),
    pre.defenseGuidance != null,
  );
  const ownKing = findKing(state.board, side);
  const commanderDirective = isCommanderAsync
    ? computeKingCommanderDirective(
        state.board,
        state.hands,
        side,
        state.moveCount,
        {
          updateHysteresis: !skipHistory,
          hasImmediateForcingThreat: knownHasForcingThreatAsync,
          hasImmediateMateOrHisshi: knownHasMateOrHisshiAsync,
          hasVerifiedKingCrisis: crisisAsync.hasVerifiedCrisis,
          kingThreatKind: crisisAsync.threatKind,
          inCheck: crisisAsync.inCheck,
          style: engineOpts.style,
          tacticalBias: engineOpts.tacticalBias,
          defenseStyle: isPieceAutonomyAsync
            ? engineOpts.defenseTactic
            : 'auto',
        },
      )
    : null;

  // Stage 1: Compute per-piece Top-K autonomous proposal plan ONCE per root decision
  const pieceProposalPlan: PieceProposalPlan | null =
    commanderDirective?.snapshot
      ? generateAutonomousPieceProposals(
          state.board,
          state.hands,
          side,
          commanderDirective.snapshot,
          {
            ownKing,
            oppKing,
            legalMoves,
            mode: engineOpts.thinkingMode,
            maximConfig: isPieceAutonomyAsync
              ? (options?.maximConfig ?? null)
              : null,
          },
        )
      : null;

  const {maxDepth, minGuaranteedDepth, budgetMs: baseBudgetMs} =
    getSearchSchedule(
      difficulty,
      engineOpts.thinkMode,
      assistOn,
      engineOpts.useEnhancedSearch,
    );
  const {budgetMs} = computeDynamicTimeAllocation(
    state,
    legalMoves,
    difficulty,
    baseBudgetMs,
  );
  const searchStartMs = performance.now();
  const deadlineMs = searchStartMs + budgetMs;
  const hardDeadlineMs = Math.max(
    deadlineMs,
    searchStartMs + (difficulty === 'master' ? 1400 : 800),
  );

  const activeTTTable = engineOpts.useEnhancedSearch
    ? prepareTTForSearch(difficulty, engineOpts.useEndgameSpecialty)
    : ttTables[getTTProfileId(difficulty, engineOpts.useEndgameSpecialty)];
  const rootHashPair = engineOpts.useEnhancedSearch
    ? computeFastHashPair(state.board, state.hands, side)
    : {lo: 0, hi: 0};
  const rootHash = engineOpts.useEnhancedSearch
    ? combineHash(rootHashPair.lo, rootHashPair.hi)
    : 0;
  let rootTTBestKey = engineOpts.useEnhancedSearch
    ? (activeTTTable.get(rootHash)?.bestMoveKey ?? null)
    : null;

  // Upgrade 1 + Fix 1: Detect Major & Gold/Silver Crisis BEFORE root ordering & boost safe rescue moves
  const beforePieceThreatAsync = getMaxPieceSeeThreat(state.board, side);
  const rootThreatSquares = findThreatenedHighValueSquares(
    state.board,
    side,
    difficulty !== 'beginner',
  );
  const rootRescueBundle =
    rootThreatSquares.length > 0
      ? collectThreatenedMajorRescueMoves(state, legalMoves, rootThreatSquares)
      : {moves: [] as ShogiMove[], safeRescueKeys: new Set<string>()};
  const boostMajorCrisisAsync =
    beforePieceThreatAsync.maxMajorSee >= MAJOR_HANG_THRESHOLD;
  const boostHighValCrisisAsync =
    difficulty !== 'beginner' &&
    beforePieceThreatAsync.maxAnySee >= MINOR_KL_HANG_THRESHOLD;

  // B-1: ルート局面の進行フェーズをループ直前で 1 回だけ算出し、並び替えへ渡す
  const rootPhaseForOrder = estimateBoardRealityPhase(state.board, state.hands);
  const preOrdered = legalMoves.map((move) => {
    const mKey = getDefenseMoveKey(move);
    let order = scoreMoveForOrdering(
      move,
      state.board,
      oppKing,
      rootTTBestKey,
      undefined,
      ownKing,
      side,
      undefined,
      mKey,
      situational,
      true,
      engineOpts.tacticalBias,
      state.moveCount,
      null,
      commanderDirective,
      state.hands,
      false,
      pieceProposalPlan?.byMoveKey ?? null,
      rootPhaseForOrder,
    );
    if (rootRescueBundle.safeRescueKeys.has(mKey)) {
      if (boostMajorCrisisAsync) order += 55000;
      else if (boostHighValCrisisAsync) order += 32000;
    }
    return {move, order};
  });
  preOrdered.sort((a, b) => b.order - a.order);

  const rootLimit =
    difficulty === 'master' ? 36 : difficulty === 'intermediate' ? 30 : 24;
  const rootCandidates: ShogiMove[] = [];
  const rootCandKeys = new Set<string>();
  for (let i = 0; i < Math.min(preOrdered.length, rootLimit); i++) {
    const m = preOrdered[i].move;
    rootCandidates.push(m);
    rootCandKeys.add(getDefenseMoveKey(m));
  }
  // Guarantee ALL legal capture moves are ALWAYS included in rootCandidates (never truncated!)
  for (let i = rootLimit; i < preOrdered.length; i++) {
    const m = preOrdered[i].move;
    if (m.captured) {
      const k = getDefenseMoveKey(m);
      if (!rootCandKeys.has(k)) {
        rootCandidates.push(m);
        rootCandKeys.add(k);
      }
    }
  }
  // Also guarantee legal escape/defense/block moves for any currently threatened major piece
  if (rootRescueBundle.moves.length > 0) {
    for (const rm of rootRescueBundle.moves) {
      const k = getDefenseMoveKey(rm);
      if (!rootCandKeys.has(k)) {
        rootCandidates.push(rm);
        rootCandKeys.add(k);
      }
    }
  }
  // Guarantee verified Tsumero/check safe & counter-attack defenses enter full alpha-beta search
  if (pre.defenseGuidance && pre.defenseGuidance.allVerifiedSafeMoves.length > 0) {
    const defSafeList = pre.defenseGuidance.allVerifiedSafeMoves;
    for (let i = 0; i < Math.min(defSafeList.length, 16); i++) {
      const dm = defSafeList[i];
      const k = getDefenseMoveKey(dm);
      if (!rootCandKeys.has(k)) {
        rootCandidates.push(dm);
        rootCandKeys.add(k);
      }
    }
  }

  // フェーズ3 (R3-1): THINKING_MODE_PROFILE.usePieceMaxims が有効な方式（piece_autonomy）の格言一致・軽い捨て駒・両取り・建設的ブロック候補（最大6手）を保証＆LMR免除対象へ登録
  // フェーズ4 (R4-2): 全3方式共通で、大駒危機（boostMajorCrisisAsync）時は安全な大駒救出手（最大4手）もフルウィンドウ対象へ吸収
  let exemptRootMoveKeysAsync =
    THINKING_MODE_PROFILE[engineOpts.thinkingMode].usePieceMaxims
      ? collectPieceAutonomyLmrExemptKeys(pieceProposalPlan, 6)
      : undefined;
  if (boostMajorCrisisAsync && rootRescueBundle.safeRescueKeys.size > 0) {
    if (!exemptRootMoveKeysAsync) exemptRootMoveKeysAsync = new Set<string>();
    let addedRescue = 0;
    for (const k of rootRescueBundle.safeRescueKeys) {
      if (addedRescue >= 4) break;
      exemptRootMoveKeysAsync.add(k);
      addedRescue += 1;
    }
  }
  // フェーズD (D-2): 玉司令（useClassicSynergy）有効かつ初級以外のとき、危機対応候補（最大3手）を LMR 免除・フルウィンドウ探索枠へ統合（非同期版）
  if (
    difficulty !== 'beginner' &&
    THINKING_MODE_PROFILE[engineOpts.thinkingMode].useClassicSynergy &&
    commanderDirective
  ) {
    const crisisExemptKeysAsync = collectKingCommanderCrisisLmrExemptKeys(
      state.board,
      state.hands,
      side,
      legalMoves,
      commanderDirective,
      3,
    );
    if (crisisExemptKeysAsync && crisisExemptKeysAsync.size > 0) {
      if (!exemptRootMoveKeysAsync) exemptRootMoveKeysAsync = new Set<string>();
      for (const k of crisisExemptKeysAsync) {
        exemptRootMoveKeysAsync.add(k);
      }
    }
  }
  if (exemptRootMoveKeysAsync && exemptRootMoveKeysAsync.size > 0) {
    for (let i = rootLimit; i < preOrdered.length; i++) {
      const m = preOrdered[i].move;
      const k = getDefenseMoveKey(m);
      if (exemptRootMoveKeysAsync.has(k) && !rootCandKeys.has(k)) {
        rootCandidates.push(m);
        rootCandKeys.add(k);
      }
    }
  }

  const ctx: SearchContext = {
    perspective: side,
    difficulty,
    engineOpts,
    situational,
    commanderDirective,
    ttTable: activeTTTable,
    hashLo: rootHashPair.lo,
    hashHi: rootHashPair.hi,
    ttHits: 0,
    moveCount: state.moveCount,
    deadlineMs,
    isCancelled,
    aborted: false,
    nodes: 0,
    killers: Array.from({length: 24}, () => [null, null]),
    counterMoves: new Map<string, string>(),
    history: createHistoryTable(),
    exemptRootMoveKeys: exemptRootMoveKeysAsync,
  };
  const rootBiasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];

  let bestCompletedScored: RootScoredMove[] = [];
  let completedDepth = 0;
  const prevDepthScoreByKey = new Map<string, number>();
  let lastYieldMs = performance.now();

  {
    if (engineOpts.useEnhancedSearch) {
      // --- ITERATIVE DEEPENING + PERSISTENT NEGAMAX TT + PVS + NMP + CHECK EXT + LMR + QSEARCH ---
      let orderedCandidates = [...rootCandidates];

      for (let depth = 1; depth <= maxDepth; depth++) {
        if (isCancelled()) return null;
        const isGuaranteedDepth = depth <= minGuaranteedDepth;
        ctx.deadlineMs = isGuaranteedDepth ? hardDeadlineMs : deadlineMs;
        if (!isGuaranteedDepth && performance.now() > deadlineMs - 10) break;
        if (depth > 1) ageHistory(ctx);

        ctx.aborted = false;
        const iterScored: RootScoredMove[] = [];
        let alpha = -MATE_SCORE - 10;

        for (let i = 0; i < orderedCandidates.length; i++) {
          const move = orderedCandidates[i];
          const moveKey = getDefenseMoveKey(move);
          const {board: nb, hands: nh} = applyMoveRaw(
            state.board,
            state.hands,
            move,
            side,
          );
          const childHash = computeFastHashPair(nb, nh, opp);
          ctx.hashLo = childHash.lo;
          ctx.hashHi = childHash.hi;

          let score: number;
          let isFailLow = false;
          if (depth === 1) {
            // Depth 1: exact score for ALL root candidates (zero alpha cutoff mixing)
            score = -enhancedAlphaBeta(
              nb,
              nh,
              0,
              1,
              -MATE_SCORE - 10,
              MATE_SCORE + 10,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              i === 0,
            );
          } else if (
            i === 0 ||
            Boolean(ctx.exemptRootMoveKeys?.has(moveKey))
          ) {
            score = -enhancedAlphaBeta(
              nb,
              nh,
              depth - 1,
              1,
              -MATE_SCORE - 10,
              -alpha,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              i === 0 || Boolean(ctx.exemptRootMoveKeys?.has(moveKey)),
            );
            if (!ctx.aborted && i > 0 && score <= alpha) {
              isFailLow = true;
            }
          } else {
            // Root PVS null-window scout + full re-search on improvement
            score = -enhancedAlphaBeta(
              nb,
              nh,
              depth - 1,
              1,
              -alpha - 1,
              -alpha,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              false,
            );
            if (!ctx.aborted && score > alpha) {
              score = -enhancedAlphaBeta(
                nb,
                nh,
                depth - 1,
                1,
                -MATE_SCORE - 10,
                -alpha,
                opp,
                ctx,
                move.toRow,
                move.toCol,
                0,
                true,
                moveKey,
                true,
              );
              if (!ctx.aborted && score <= alpha) {
                isFailLow = true;
              }
            } else if (!ctx.aborted) {
              isFailLow = true;
            }
          }

          if (ctx.aborted) {
            if (isCancelled()) return null;
            if (depth === 1) {
              // Recover gracefully on Depth 1 so ALL legal root moves still complete
              ctx.aborted = false;
              score = evaluateSymmetric(
                nb,
                nh,
                side,
                difficulty,
                engineOpts.useEndgameSpecialty,
                state.moveCount + 1,
              );
            } else {
              // Strictly discard incomplete depth-D iteration!
              break;
            }
          }

          if (isFailLow && depth >= 2) {
            const prevScore = prevDepthScoreByKey.get(moveKey);
            if (prevScore !== undefined) {
              const failLowCap =
                Math.abs(alpha) <= MATE_SCORE_GUARD ? alpha - 1 : alpha;
              score = Math.min(prevScore, failLowCap);
            }
          }

          let pendingCheckBonus = 0;
          if (
            rootBiasW.rootCheckBonus > 0 &&
            Math.abs(score) <= MATE_SCORE_GUARD &&
            isInCheck(nb, opp)
          ) {
            const checkSee = evaluateMoveSEE(state.board, move, side);
            if (
              checkSee >= -TINY_SEE_TOLERANCE &&
              checkAchievesConcreteValue(
                state.board,
                nb,
                nh,
                move,
                side,
                opp,
                checkSee,
              )
            ) {
              pendingCheckBonus = rootBiasW.rootCheckBonus;
            }
          }

          iterScored.push({move, score, pendingCheckBonus, isFailLow});
          if (depth >= 2 && score > alpha) {
            alpha = score;
          }

          // Cooperative time-slice yield every ~13ms so canvas stays 60fps
          const now = performance.now();
          if (now - lastYieldMs >= 13) {
            await yieldToMain();
            lastYieldMs = performance.now();
            if (isCancelled()) return null;
            if (!isGuaranteedDepth && lastYieldMs > deadlineMs) {
              ctx.aborted = true;
              break;
            }
            if (isGuaranteedDepth && lastYieldMs > hardDeadlineMs) {
              ctx.aborted = true;
              break;
            }
          }
        }

        // Strictly commit ONLY fully completed depth D (NEVER mix half depth-D / half depth-(D-1)!)
        const completedFullIteration =
          !ctx.aborted && iterScored.length === orderedCandidates.length;
        if (completedFullIteration || (depth === 1 && iterScored.length > 0)) {
          iterScored.sort(
            (a, b) =>
              b.score - a.score ||
              (Boolean(a.isFailLow) === Boolean(b.isFailLow)
                ? 0
                : a.isFailLow
                  ? 1
                  : -1),
          );
          bestCompletedScored = iterScored;
          completedDepth = depth;
          prevDepthScoreByKey.clear();
          for (let j = 0; j < iterScored.length; j++) {
            prevDepthScoreByKey.set(
              getDefenseMoveKey(iterScored[j].move),
              iterScored[j].score,
            );
          }
          rootTTBestKey = getDefenseMoveKey(iterScored[0].move);
          storeTT(
            activeTTTable,
            rootHash,
            depth,
            iterScored[0].score,
            0,
            'EXACT',
            rootTTBestKey,
          );
          // Re-order next depth's root candidates with PV move first!
          orderedCandidates = iterScored.map((s) => s.move);
        }

        if (ctx.aborted) break;

        // Early exit if a decisive forced mate score was found in search
        if (
          bestCompletedScored.length > 0 &&
          bestCompletedScored[0].score > MATE_BOUND - 1000
        ) {
          break;
        }

        // Yield cleanly between iterative deepening depths
        await yieldToMain();
        lastYieldMs = performance.now();
        if (isCancelled()) return null;
      }

      setLastSearchStats({
        completedDepth,
        nodes: ctx.nodes,
        ttHits: ctx.ttHits,
        ttSize: activeTTTable.size,
        ttGeneration: getTTGeneration(),
        evalProfileId: getTTProfileId(difficulty, engineOpts.useEndgameSpecialty),
        safetyGate: createEmptySafetyGateStats(),
      });
    } else {
      // --- LIGHTWEIGHT FIXED-DEPTH ALPHA-BETA FALLBACK (no TT / no Quiescence) ---
      let fixedDepth =
        difficulty === 'beginner' ? 1 : difficulty === 'intermediate' ? 2 : 3;
      if (assistOn && fixedDepth > 1) fixedDepth -= 1;
      completedDepth = fixedDepth;
      if (engineOpts.thinkMode === 'deep' && difficulty === 'master') {
        ctx.deadlineMs = searchStartMs + 320;
      } else {
        ctx.deadlineMs =
          searchStartMs +
          (difficulty === 'master' ? 175 : difficulty === 'intermediate' ? 120 : 60);
      }

      const scored: RootScoredMove[] = [];
      let alpha = -Infinity;

      for (const move of rootCandidates) {
        if (isCancelled()) return null;
        const {board: nb, hands: nh} = applyMoveRaw(
          state.board,
          state.hands,
          move,
          side,
        );
        let score = basicAlphaBeta(
          nb,
          nh,
          fixedDepth - 1,
          alpha,
          Infinity,
          opp,
          ctx,
        );
        if (ctx.aborted) {
          if (isCancelled()) return null;
          if (scored.length > 0) break;
          ctx.aborted = false;
          score = evaluateSymmetric(
            nb,
            nh,
            side,
            difficulty,
            engineOpts.useEndgameSpecialty,
            state.moveCount + 1,
          );
        }
        if (!Number.isFinite(score)) {
          score = evaluateSymmetric(
            nb,
            nh,
            side,
            difficulty,
            engineOpts.useEndgameSpecialty,
            state.moveCount + 1,
          );
        }
        let pendingCheckBonus = 0;
        if (
          rootBiasW.rootCheckBonus > 0 &&
          Math.abs(score) <= MATE_SCORE_GUARD &&
          isInCheck(nb, opp)
        ) {
          const checkSee = evaluateMoveSEE(state.board, move, side);
          if (
            checkSee >= -TINY_SEE_TOLERANCE &&
            checkAchievesConcreteValue(
              state.board,
              nb,
              nh,
              move,
              side,
              opp,
              checkSee,
            )
          ) {
            pendingCheckBonus = rootBiasW.rootCheckBonus;
          }
        }
        scored.push({move, score, pendingCheckBonus});
        if (score > alpha && difficulty !== 'beginner') {
          alpha = score;
        }
        const now = performance.now();
        if (now - lastYieldMs >= 13) {
          await yieldToMain();
          lastYieldMs = performance.now();
          if (isCancelled()) return null;
        }
        if (fixedDepth > 1 && now > ctx.deadlineMs) break;
      }

      scored.sort((a, b) => b.score - a.score);
      bestCompletedScored = scored;
    }

    if (isCancelled()) return null;

    if (bestCompletedScored.length === 0) {
      const fbMove = rootCandidates[0];
      const fbProp = isCommanderAsync
        ? resolveAdoptedProposalForMove(
            state.board,
            fbMove,
            side,
            pieceProposalPlan,
            false,
            engineOpts.thinkingMode,
          )
        : undefined;
      return finalizeRecordedDecision(
        state,
        {
          action: 'MOVE',
          move: fbMove,
          ...(fbProp ? {adoptedProposal: fbProp} : {}),
        },
        skipHistory,
      );
    }

    // === Step 3A: "Search Leads, Heuristics Follow" (`読みが主・格言は従`) Post-Search Pipeline ===
    // 1. Primary truth: completed Negamax/PVS search score (captured BEFORE any post-search nudges)
    const rawRootEvalAsync = Math.round(bestCompletedScored[0].score);
    const bestSearchScoreAsync = bestCompletedScored[0].score;
    let bestNonMateSearchScoreAsync = -Infinity;
    for (let i = 0; i < bestCompletedScored.length; i++) {
      const e = bestCompletedScored[i];
      e.rawSearchScore = e.score;
      if (
        Math.abs(e.score) <= MATE_SCORE_GUARD &&
        !e.isSeeBlunder &&
        !e.isFailLow &&
        e.score > bestNonMateSearchScoreAsync
      ) {
        bestNonMateSearchScoreAsync = e.score;
      }
    }

    // 2. 同期／非同期共通のルート後処理パイプライン（styleDelta → autonomy → pawnCap → pendingCheckBonus）
    bestCompletedScored = applyRootStyleAndAutonomyPipeline(
      state,
      bestCompletedScored,
      bestNonMateSearchScoreAsync,
      difficulty,
      engineOpts,
      situational,
      isCommanderAsync,
      commanderDirective,
      pieceProposalPlan,
      options,
    );

    // Search-confirmed tactical nudges (`tsumero` +45..+75, `nitesuki` +15..+30, verified `必至` +18500)
    if (engineOpts.useEndgameSpecialty && difficulty !== 'beginner') {
      await yieldToMain();
      if (isCancelled()) return null;
      applySharedBrainAttackPriorities(
        state,
        bestCompletedScored,
        legalMoves,
        difficulty,
        engineOpts,
        isCancelled,
        situational,
        commanderDirective,
        {...options, sharedAnalysis: activeSharedAsync},
        bestSearchScoreAsync,
      );
      if (isCancelled()) return null;
      if (isCommanderAsync) {
        applyKingCommanderPracticalTsumeroPriority(
          state,
          bestCompletedScored,
          legalMoves,
          difficulty,
          engineOpts,
          difficulty === 'master' ? 38 : 24,
          isCancelled,
          situational,
          commanderDirective,
          {...options, knownAnalysis: activeSharedAsync},
          bestSearchScoreAsync,
        );
      } else {
        applyEndgameTacticalBonuses(
          state,
          bestCompletedScored,
          difficulty,
          engineOpts,
          difficulty === 'master' ? 42 : 26,
          isCancelled,
          situational,
          bestSearchScoreAsync,
        );
      }
      if (isCancelled()) return null;
    }

    // 同期／非同期共通の探索後ガードパイプライン（variety → anti-stalling → SEE safety → defense guidance）
    const guardedAsync = applyPostSearchSafetyGuards(
      state,
      bestCompletedScored,
      legalMoves,
      difficulty,
      assistOn,
      completedDepth,
      engineOpts,
      situational,
      commanderDirective,
      activeSharedAsync,
      pre.defenseGuidance,
      isCancelled,
      options,
    );
    if (!guardedAsync) return null;
    bestCompletedScored = guardedAsync;

    // Defensive mate-blunder-avoidance filter
    let chosenMove = bestCompletedScored[0].move;
    let forcedByMateFilter = false;
    if (difficulty === 'master' || difficulty === 'intermediate') {
      await yieldToMain();
      if (isCancelled()) return null;
      const safeMove = filterMateBlunders(
        state,
        bestCompletedScored,
        legalMoves,
        difficulty,
        engineOpts,
        isCancelled,
        situational,
      );
      if (isCancelled()) return null;
      if (safeMove) {
        if (getDefenseMoveKey(safeMove) !== getDefenseMoveKey(chosenMove)) {
          forcedByMateFilter = true;
        }
        chosenMove = safeMove;
      }
    }

    let searchMateDiscovery: AutonomousMateDiscovery | undefined;
    if (
      difficulty !== 'beginner' &&
      pre.hadExplicitSharedAnalysis &&
      !(activeSharedAsync?.immediateMate?.hasMate &&
        activeSharedAsync.immediateMate.attacker === side)
    ) {
      const {board: finalB, hands: finalH} = applyMoveRaw(
        state.board,
        state.hands,
        chosenMove,
        side,
      );
      if (!hasAnyLegalMove(finalB, finalH, opp, true)) {
        searchMateDiscovery = {
          matePlies: 1,
          previousMatePlies: null,
          kind: 'new_mate',
        };
      }
    }

    const adoptedProposal = isCommanderAsync
      ? resolveAdoptedProposalForMove(
          state.board,
          chosenMove,
          side,
          pieceProposalPlan,
          forcedByMateFilter || pre.defenseGuidance != null,
          engineOpts.thinkingMode,
        )
      : undefined;
    if (
      adoptedProposal &&
      THINKING_MODE_PROFILE[engineOpts.thinkingMode].showAltCandidateNote
    ) {
      const altNote = buildAltCandidateNoteJa(
        state,
        side,
        chosenMove,
        bestCompletedScored,
        pieceProposalPlan,
      );
      if (altNote) adoptedProposal.altCandidateNoteJa = altNote;
    }

    const resignReasonAsync = evaluateGracefulResignation(
      state,
      chosenMove,
      rawRootEvalAsync,
      activeSharedAsync,
      pre.defenseGuidance,
      options,
    );

    return finalizeRecordedDecision(
      state,
      {
        action: 'MOVE',
        move: chosenMove,
        evalScore: rawRootEvalAsync,
        ...(adoptedProposal ? {adoptedProposal} : {}),
        ...(resignReasonAsync
          ? {shouldResign: true, resignReason: resignReasonAsync}
          : {}),
        ...(searchMateDiscovery
          ? {autonomousMateDiscovery: searchMateDiscovery}
          : {}),
      },
      skipHistory,
    );
  }
}


/**
 * Synchronous AI move chooser (preserved for fast hint generation & backwards compatibility).
 */
export function chooseAIMove(
  state: ShogiState,
  difficulty: Difficulty,
  assistOn = false,
  options?: ChooseAIMoveOptions,
): AIDecision {
  setLastSafetyGateStats(createEmptySafetyGateStats());
  const engineOpts = resolveAIOptions(options?.engineOptions);
  const side = state.turn;
  const opp = oppositeSide(side);
  const skipHistory = Boolean(options?.skipHistoryRecording);
  if (!skipHistory) {
    syncRecentPieceHistory(side, state.moveCount);
  }
  const neverCancelled = () => false;

  const pre = runPreSearchTactics(state, difficulty, engineOpts, options);
  const isCommanderSync = isCommanderThinkingMode(engineOpts.thinkingMode);
  const isPieceAutonomySync = isPieceAutonomyThinkingMode(
    engineOpts.thinkingMode,
  );
  if (pre.immediateDecision) {
    const immDec = pre.immediateDecision;
    const immKind =
      pre.isHardDefenseImmediate || pre.immediateKind === 'defense'
        ? 'defense'
        : pre.immediateKind === 'book'
          ? 'book'
          : pre.immediateKind === 'nyugyoku'
            ? 'nyugyoku'
            : 'mate';
    const immProp =
      isCommanderSync && immDec.action === 'MOVE' && immDec.move
        ? buildFallbackAdoptedProposal(
            state.board,
            immDec.move,
            side,
            immKind,
            engineOpts.thinkingMode,
            immKind === 'book' ? pre.bookLineName : undefined,
          )
        : isCommanderSync && immDec.action === 'NYUGYOKU'
          ? buildFallbackAdoptedProposal(
              state.board,
              {
                isDrop: false,
                toRow: 0,
                toCol: 4,
                pieceType: 'K',
                promote: false,
              },
              side,
              'nyugyoku',
              engineOpts.thinkingMode,
            )
          : undefined;
    if (pre.isHardDefenseImmediate && immDec.action === 'MOVE' && immDec.move) {
      const immEval = Math.round(
        evaluatePosition(
          state.board,
          state.hands,
          side,
          difficulty,
          engineOpts,
          side,
          undefined,
          state.moveCount,
        ),
      );
      const immResignReason = evaluateGracefulResignation(
        state,
        immDec.move,
        immEval,
        pre.resolvedAnalysis,
        pre.defenseGuidance,
        options,
      );
      return finalizeRecordedDecision(
        state,
        {
          ...immDec,
          evalScore: immEval,
          ...(immProp ? {adoptedProposal: immProp} : {}),
          ...(immResignReason
            ? {shouldResign: true, resignReason: immResignReason}
            : {}),
        },
        skipHistory,
      );
    }
    return finalizeRecordedDecision(
      state,
      {
        ...immDec,
        ...(immProp ? {adoptedProposal: immProp} : {}),
      },
      skipHistory,
    );
  }

  const legalMoves = pre.legalMoves;
  const oppKing = findKing(state.board, opp);
  const situational = computeSituationalContext(
    state.board,
    state.hands,
    side,
    difficulty,
  );
  const activeSharedSync = pre.resolvedAnalysis;
  const knownHasMateOrHisshiSync = Boolean(
    (options?.knownMate?.hasMate && options.knownMate.attacker === side) ||
      (activeSharedSync?.immediateMate.hasMate &&
        activeSharedSync.immediateMate.attacker === side) ||
      (activeSharedSync?.hisshi?.isHisshi &&
        activeSharedSync.hisshi.attacker === side) ||
      (activeSharedSync?.hisshiMoves && activeSharedSync.hisshiMoves.length > 0),
  );
  const knownHasForcingThreatSync = Boolean(
    knownHasMateOrHisshiSync ||
      (activeSharedSync?.tsumero?.isTsumero &&
        activeSharedSync.tsumero.attacker === side) ||
      (activeSharedSync?.tsumeroMoves && activeSharedSync.tsumeroMoves.length > 0),
  );
  const crisisSync = computeUnifiedKingCrisisStatus(
    activeSharedSync,
    side,
    isInCheck(state.board, side),
    pre.defenseGuidance != null,
  );
  const ownKing = findKing(state.board, side);
  const commanderDirective = isCommanderSync
    ? computeKingCommanderDirective(
        state.board,
        state.hands,
        side,
        state.moveCount,
        {
          updateHysteresis: !skipHistory,
          hasImmediateForcingThreat: knownHasForcingThreatSync,
          hasImmediateMateOrHisshi: knownHasMateOrHisshiSync,
          hasVerifiedKingCrisis: crisisSync.hasVerifiedCrisis,
          kingThreatKind: crisisSync.threatKind,
          inCheck: crisisSync.inCheck,
          style: engineOpts.style,
          tacticalBias: engineOpts.tacticalBias,
          defenseStyle: isPieceAutonomySync
            ? engineOpts.defenseTactic
            : 'auto',
        },
      )
    : null;

  // Stage 1: Compute per-piece Top-K autonomous proposal plan ONCE per root decision
  const pieceProposalPlan: PieceProposalPlan | null =
    commanderDirective?.snapshot
      ? generateAutonomousPieceProposals(
          state.board,
          state.hands,
          side,
          commanderDirective.snapshot,
          {
            ownKing,
            oppKing,
            legalMoves,
            mode: engineOpts.thinkingMode,
            maximConfig: isPieceAutonomySync
              ? (options?.maximConfig ?? null)
              : null,
          },
        )
      : null;

  const {maxDepth, minGuaranteedDepth, budgetMs: baseBudgetMs} =
    getSearchSchedule(
      difficulty,
      engineOpts.thinkMode,
      assistOn,
      engineOpts.useEnhancedSearch,
    );
  const {budgetMs, multiplier: timeMultiplier} = computeDynamicTimeAllocation(
    state,
    legalMoves,
    difficulty,
    baseBudgetMs,
  );
  const syncStartMs = performance.now();
  const deadlineMs =
    syncStartMs + Math.min(budgetMs, Math.round(180 * timeMultiplier));
  const syncHardDeadlineMs = Math.max(
    deadlineMs,
    syncStartMs + (difficulty === 'master' ? 650 : 380),
  );

  const activeTTTable = engineOpts.useEnhancedSearch
    ? prepareTTForSearch(difficulty, engineOpts.useEndgameSpecialty)
    : ttTables[getTTProfileId(difficulty, engineOpts.useEndgameSpecialty)];
  const rootHashPair = engineOpts.useEnhancedSearch
    ? computeFastHashPair(state.board, state.hands, side)
    : {lo: 0, hi: 0};
  const rootHash = engineOpts.useEnhancedSearch
    ? combineHash(rootHashPair.lo, rootHashPair.hi)
    : 0;
  const rootTTBestKey = engineOpts.useEnhancedSearch
    ? (activeTTTable.get(rootHash)?.bestMoveKey ?? null)
    : null;

  const beforePieceThreatSync = getMaxPieceSeeThreat(state.board, side);
  const syncThreatSquares = findThreatenedHighValueSquares(
    state.board,
    side,
    difficulty !== 'beginner',
  );
  const syncRescueBundle =
    syncThreatSquares.length > 0
      ? collectThreatenedMajorRescueMoves(state, legalMoves, syncThreatSquares)
      : {moves: [] as ShogiMove[], safeRescueKeys: new Set<string>()};
  const boostMajorCrisisSync =
    beforePieceThreatSync.maxMajorSee >= MAJOR_HANG_THRESHOLD;
  const boostHighValCrisisSync =
    difficulty !== 'beginner' &&
    beforePieceThreatSync.maxAnySee >= MINOR_KL_HANG_THRESHOLD;

  // B-1: ルート局面の進行フェーズをループ直前で 1 回だけ算出し、並び替えへ渡す
  const rootPhaseForOrder = estimateBoardRealityPhase(state.board, state.hands);
  const preOrdered = legalMoves.map((move) => {
    const mKey = getDefenseMoveKey(move);
    let order = scoreMoveForOrdering(
      move,
      state.board,
      oppKing,
      rootTTBestKey,
      undefined,
      ownKing,
      side,
      undefined,
      mKey,
      situational,
      true,
      engineOpts.tacticalBias,
      state.moveCount,
      null,
      commanderDirective,
      state.hands,
      false,
      pieceProposalPlan?.byMoveKey ?? null,
      rootPhaseForOrder,
    );
    if (syncRescueBundle.safeRescueKeys.has(mKey)) {
      if (boostMajorCrisisSync) order += 55000;
      else if (boostHighValCrisisSync) order += 32000;
    }
    return {move, order};
  });
  preOrdered.sort((a, b) => b.order - a.order);

  const rootLimit =
    difficulty === 'master' ? 32 : difficulty === 'intermediate' ? 28 : 24;
  const candidates: ShogiMove[] = [];
  const candKeys = new Set<string>();
  for (let i = 0; i < Math.min(preOrdered.length, rootLimit); i++) {
    const m = preOrdered[i].move;
    candidates.push(m);
    candKeys.add(getDefenseMoveKey(m));
  }
  for (let i = rootLimit; i < preOrdered.length; i++) {
    const m = preOrdered[i].move;
    if (m.captured) {
      const k = getDefenseMoveKey(m);
      if (!candKeys.has(k)) {
        candidates.push(m);
        candKeys.add(k);
      }
    }
  }
  if (syncRescueBundle.moves.length > 0) {
    for (const rm of syncRescueBundle.moves) {
      const k = getDefenseMoveKey(rm);
      if (!candKeys.has(k)) {
        candidates.push(rm);
        candKeys.add(k);
      }
    }
  }
  if (pre.defenseGuidance && pre.defenseGuidance.allVerifiedSafeMoves.length > 0) {
    const defSafeList = pre.defenseGuidance.allVerifiedSafeMoves;
    for (let i = 0; i < Math.min(defSafeList.length, 16); i++) {
      const dm = defSafeList[i];
      const k = getDefenseMoveKey(dm);
      if (!candKeys.has(k)) {
        candidates.push(dm);
        candKeys.add(k);
      }
    }
  }

  // フェーズ3 (R3-1): THINKING_MODE_PROFILE.usePieceMaxims が有効な方式（piece_autonomy）の格言一致・軽い捨て駒・両取り・建設的ブロック候補（最大6手）を保証＆LMR免除対象へ登録（同期版）
  // フェーズ4 (R4-2): 全3方式共通で、大駒危機（boostMajorCrisisSync）時は安全な大駒救出手（最大4手）もフルウィンドウ対象へ吸収
  let exemptRootMoveKeysSync =
    THINKING_MODE_PROFILE[engineOpts.thinkingMode].usePieceMaxims
      ? collectPieceAutonomyLmrExemptKeys(pieceProposalPlan, 6)
      : undefined;
  if (boostMajorCrisisSync && syncRescueBundle.safeRescueKeys.size > 0) {
    if (!exemptRootMoveKeysSync) exemptRootMoveKeysSync = new Set<string>();
    let addedRescue = 0;
    for (const k of syncRescueBundle.safeRescueKeys) {
      if (addedRescue >= 4) break;
      exemptRootMoveKeysSync.add(k);
      addedRescue += 1;
    }
  }
  // フェーズD (D-2): 玉司令（useClassicSynergy）有効かつ初級以外のとき、危機対応候補（最大3手）を LMR 免除・フルウィンドウ探索枠へ統合（同期版）
  if (
    difficulty !== 'beginner' &&
    THINKING_MODE_PROFILE[engineOpts.thinkingMode].useClassicSynergy &&
    commanderDirective
  ) {
    const crisisExemptKeysSync = collectKingCommanderCrisisLmrExemptKeys(
      state.board,
      state.hands,
      side,
      legalMoves,
      commanderDirective,
      3,
    );
    if (crisisExemptKeysSync && crisisExemptKeysSync.size > 0) {
      if (!exemptRootMoveKeysSync) exemptRootMoveKeysSync = new Set<string>();
      for (const k of crisisExemptKeysSync) {
        exemptRootMoveKeysSync.add(k);
      }
    }
  }
  if (exemptRootMoveKeysSync && exemptRootMoveKeysSync.size > 0) {
    for (let i = rootLimit; i < preOrdered.length; i++) {
      const m = preOrdered[i].move;
      const k = getDefenseMoveKey(m);
      if (exemptRootMoveKeysSync.has(k) && !candKeys.has(k)) {
        candidates.push(m);
        candKeys.add(k);
      }
    }
  }

  const ctx: SearchContext = {
    perspective: side,
    difficulty,
    engineOpts,
    situational,
    commanderDirective,
    ttTable: activeTTTable,
    hashLo: rootHashPair.lo,
    hashHi: rootHashPair.hi,
    ttHits: 0,
    moveCount: state.moveCount,
    deadlineMs,
    isCancelled: neverCancelled,
    aborted: false,
    nodes: 0,
    killers: Array.from({length: 24}, () => [null, null]),
    counterMoves: new Map<string, string>(),
    history: createHistoryTable(),
    exemptRootMoveKeys: exemptRootMoveKeysSync,
  };
  const rootBiasW = TACTICAL_BIAS_WEIGHTS[engineOpts.tacticalBias];

  let scored: RootScoredMove[] = [];
  let completedDepth = 0;
  const prevDepthScoreByKey = new Map<string, number>();

  {
    if (engineOpts.useEnhancedSearch) {
      let ordered = [...candidates];
      const cappedDepth = Math.min(maxDepth, 5);
      const syncMinDepth = Math.min(minGuaranteedDepth, difficulty === 'master' ? 3 : 2);
      for (let depth = 1; depth <= cappedDepth; depth++) {
        const isGuaranteedDepth = depth <= syncMinDepth;
        ctx.deadlineMs = isGuaranteedDepth ? syncHardDeadlineMs : deadlineMs;
        if (!isGuaranteedDepth && performance.now() > deadlineMs - 10) break;
        if (depth > 1) ageHistory(ctx);
        ctx.aborted = false;
        const iterScored: RootScoredMove[] = [];
        let alpha = -MATE_SCORE - 10;
        for (let i = 0; i < ordered.length; i++) {
          const move = ordered[i];
          const moveKey = getDefenseMoveKey(move);
          const {board: nb, hands: nh} = applyMoveRaw(
            state.board,
            state.hands,
            move,
            side,
          );
          const childHash = computeFastHashPair(nb, nh, opp);
          ctx.hashLo = childHash.lo;
          ctx.hashHi = childHash.hi;

          let val: number;
          let isFailLow = false;
          if (depth === 1) {
            val = -enhancedAlphaBeta(
              nb,
              nh,
              0,
              1,
              -MATE_SCORE - 10,
              MATE_SCORE + 10,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              i === 0,
            );
          } else if (
            i === 0 ||
            Boolean(ctx.exemptRootMoveKeys?.has(moveKey))
          ) {
            val = -enhancedAlphaBeta(
              nb,
              nh,
              depth - 1,
              1,
              -MATE_SCORE - 10,
              -alpha,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              i === 0 || Boolean(ctx.exemptRootMoveKeys?.has(moveKey)),
            );
            if (!ctx.aborted && i > 0 && val <= alpha) {
              isFailLow = true;
            }
          } else {
            val = -enhancedAlphaBeta(
              nb,
              nh,
              depth - 1,
              1,
              -alpha - 1,
              -alpha,
              opp,
              ctx,
              move.toRow,
              move.toCol,
              0,
              true,
              moveKey,
              false,
            );
            if (!ctx.aborted && val > alpha) {
              val = -enhancedAlphaBeta(
                nb,
                nh,
                depth - 1,
                1,
                -MATE_SCORE - 10,
                -alpha,
                opp,
                ctx,
                move.toRow,
                move.toCol,
                0,
                true,
                moveKey,
                true,
              );
              if (!ctx.aborted && val <= alpha) {
                isFailLow = true;
              }
            } else if (!ctx.aborted) {
              isFailLow = true;
            }
          }
          if (ctx.aborted) {
            if (depth === 1) {
              ctx.aborted = false;
              val = evaluateSymmetric(
                nb,
                nh,
                side,
                difficulty,
                engineOpts.useEndgameSpecialty,
                state.moveCount + 1,
              );
            } else {
              break;
            }
          }
          if (isFailLow && depth >= 2) {
            const prevScore = prevDepthScoreByKey.get(moveKey);
            if (prevScore !== undefined) {
              const failLowCap =
                Math.abs(alpha) <= MATE_SCORE_GUARD ? alpha - 1 : alpha;
              val = Math.min(prevScore, failLowCap);
            }
          }
          let pendingCheckBonus = 0;
          if (
            rootBiasW.rootCheckBonus > 0 &&
            Math.abs(val) <= MATE_SCORE_GUARD &&
            isInCheck(nb, opp)
          ) {
            const checkSee = evaluateMoveSEE(state.board, move, side);
            if (
              checkSee >= -TINY_SEE_TOLERANCE &&
              checkAchievesConcreteValue(
                state.board,
                nb,
                nh,
                move,
                side,
                opp,
                checkSee,
              )
            ) {
              pendingCheckBonus = rootBiasW.rootCheckBonus;
            }
          }
          iterScored.push({move, score: val, pendingCheckBonus, isFailLow});
          if (depth >= 2 && val > alpha) alpha = val;
        }
        // Strictly discard incomplete depth-D iterations!
        if (!ctx.aborted && iterScored.length === ordered.length) {
          iterScored.sort(
            (a, b) =>
              b.score - a.score ||
              (Boolean(a.isFailLow) === Boolean(b.isFailLow)
                ? 0
                : a.isFailLow
                  ? 1
                  : -1),
          );
          scored = iterScored;
          completedDepth = depth;
          prevDepthScoreByKey.clear();
          for (let j = 0; j < iterScored.length; j++) {
            prevDepthScoreByKey.set(
              getDefenseMoveKey(iterScored[j].move),
              iterScored[j].score,
            );
          }
          storeTT(
            activeTTTable,
            rootHash,
            depth,
            iterScored[0].score,
            0,
            'EXACT',
            getDefenseMoveKey(iterScored[0].move),
          );
          ordered = iterScored.map((s) => s.move);
        } else if (depth === 1 && iterScored.length > 0 && scored.length === 0) {
          iterScored.sort((a, b) => b.score - a.score);
          scored = iterScored;
          completedDepth = 1;
          ordered = iterScored.map((s) => s.move);
        }
        if (ctx.aborted) break;
        if (scored.length > 0 && scored[0].score > MATE_BOUND - 1000) break;
      }

      setLastSearchStats({
        completedDepth,
        nodes: ctx.nodes,
        ttHits: ctx.ttHits,
        ttSize: activeTTTable.size,
        ttGeneration: getTTGeneration(),
        evalProfileId: getTTProfileId(difficulty, engineOpts.useEndgameSpecialty),
        safetyGate: createEmptySafetyGateStats(),
      });
    } else {
      let searchDepth =
        difficulty === 'beginner' ? 1 : difficulty === 'intermediate' ? 2 : 3;
      if (assistOn && searchDepth > 1) searchDepth -= 1;
      completedDepth = searchDepth;
      let alpha = -Infinity;
      for (const move of candidates) {
        const {board: nb, hands: nh} = applyMoveRaw(
          state.board,
          state.hands,
          move,
          side,
        );
        let val = basicAlphaBeta(
          nb,
          nh,
          searchDepth - 1,
          alpha,
          Infinity,
          opp,
          ctx,
        );
        if (ctx.aborted) {
          if (scored.length > 0) break;
          ctx.aborted = false;
          val = evaluateSymmetric(
            nb,
            nh,
            side,
            difficulty,
            engineOpts.useEndgameSpecialty,
            state.moveCount + 1,
          );
        }
        if (!Number.isFinite(val)) {
          val = evaluateSymmetric(
            nb,
            nh,
            side,
            difficulty,
            engineOpts.useEndgameSpecialty,
            state.moveCount + 1,
          );
        }
        // R1-4: 非同期版と同様に !useEnhancedSearch 時も pendingCheckBonus を統一計算
        let pendingCheckBonus = 0;
        if (
          rootBiasW.rootCheckBonus > 0 &&
          Math.abs(val) <= MATE_SCORE_GUARD &&
          isInCheck(nb, opp)
        ) {
          const checkSee = evaluateMoveSEE(state.board, move, side);
          if (
            checkSee >= -TINY_SEE_TOLERANCE &&
            checkAchievesConcreteValue(
              state.board,
              nb,
              nh,
              move,
              side,
              opp,
              checkSee,
            )
          ) {
            pendingCheckBonus = rootBiasW.rootCheckBonus;
          }
        }
        scored.push({move, score: val, pendingCheckBonus});
        if (val > alpha && difficulty !== 'beginner') alpha = val;
        if (searchDepth > 1 && ctx.aborted) break;
      }
      scored.sort((a, b) => b.score - a.score);
    }

    if (scored.length === 0) {
      const fbMove = candidates[0];
      const fbProp = isCommanderSync
        ? resolveAdoptedProposalForMove(
            state.board,
            fbMove,
            side,
            pieceProposalPlan,
            false,
            engineOpts.thinkingMode,
          )
        : undefined;
      return finalizeRecordedDecision(
        state,
        {
          action: 'MOVE',
          move: fbMove,
          ...(fbProp ? {adoptedProposal: fbProp} : {}),
        },
        skipHistory,
      );
    }

    // === Step 3A: "Search Leads, Heuristics Follow" (`読みが主・格言は従`) Post-Search Pipeline ===
    // 1. Primary truth: completed Negamax/PVS search score
    const rawRootEvalSync = Math.round(scored[0].score);
    const bestSearchScoreSync = scored[0].score;
    let bestNonMateSearchScoreSync = -Infinity;
    for (let i = 0; i < scored.length; i++) {
      const e = scored[i];
      e.rawSearchScore = e.score;
      if (
        Math.abs(e.score) <= MATE_SCORE_GUARD &&
        !e.isSeeBlunder &&
        !e.isFailLow &&
        e.score > bestNonMateSearchScoreSync
      ) {
        bestNonMateSearchScoreSync = e.score;
      }
    }

    // 2. 同期／非同期共通のルート後処理パイプライン（styleDelta → autonomy → pawnCap → pendingCheckBonus）
    scored = applyRootStyleAndAutonomyPipeline(
      state,
      scored,
      bestNonMateSearchScoreSync,
      difficulty,
      engineOpts,
      situational,
      isCommanderSync,
      commanderDirective,
      pieceProposalPlan,
      options,
    );

    // Search-confirmed tactical nudges (`tsumero` +45..+75, `nitesuki` +15..+30, verified `必至` +18500)
    if (engineOpts.useEndgameSpecialty && difficulty !== 'beginner') {
      applySharedBrainAttackPriorities(
        state,
        scored,
        legalMoves,
        difficulty,
        engineOpts,
        neverCancelled,
        situational,
        commanderDirective,
        {...options, sharedAnalysis: activeSharedSync},
        bestSearchScoreSync,
      );
      if (isCommanderSync) {
        applyKingCommanderPracticalTsumeroPriority(
          state,
          scored,
          legalMoves,
          difficulty,
          engineOpts,
          difficulty === 'master' ? 26 : 16,
          neverCancelled,
          situational,
          commanderDirective,
          {...options, knownAnalysis: activeSharedSync},
          bestSearchScoreSync,
        );
      } else {
        applyEndgameTacticalBonuses(
          state,
          scored,
          difficulty,
          engineOpts,
          difficulty === 'master' ? 28 : 18,
          neverCancelled,
          situational,
          bestSearchScoreSync,
        );
      }
    }

    // 同期／非同期共通の探索後ガードパイプライン（variety → anti-stalling → SEE safety → defense guidance）
    scored =
      applyPostSearchSafetyGuards(
        state,
        scored,
        legalMoves,
        difficulty,
        assistOn,
        completedDepth,
        engineOpts,
        situational,
        commanderDirective,
        activeSharedSync,
        pre.defenseGuidance,
        neverCancelled,
        options,
      ) ?? scored;

    const safeMove = filterMateBlunders(
      state,
      scored,
      legalMoves,
      difficulty,
      engineOpts,
      neverCancelled,
      situational,
    );
    const chosenMove = safeMove ?? scored[0].move;
    const forcedByMateFilter =
      safeMove !== null &&
      getDefenseMoveKey(safeMove) !== getDefenseMoveKey(scored[0].move);

    let searchMateDiscovery: AutonomousMateDiscovery | undefined;
    if (
      difficulty !== 'beginner' &&
      pre.hadExplicitSharedAnalysis &&
      !(activeSharedSync?.immediateMate?.hasMate &&
        activeSharedSync.immediateMate.attacker === side)
    ) {
      const {board: finalB, hands: finalH} = applyMoveRaw(
        state.board,
        state.hands,
        chosenMove,
        side,
      );
      if (!hasAnyLegalMove(finalB, finalH, opp, true)) {
        searchMateDiscovery = {
          matePlies: 1,
          previousMatePlies: null,
          kind: 'new_mate',
        };
      }
    }

    const adoptedProposal = isCommanderSync
      ? resolveAdoptedProposalForMove(
          state.board,
          chosenMove,
          side,
          pieceProposalPlan,
          forcedByMateFilter || pre.defenseGuidance != null,
          engineOpts.thinkingMode,
        )
      : undefined;
    if (
      adoptedProposal &&
      THINKING_MODE_PROFILE[engineOpts.thinkingMode].showAltCandidateNote
    ) {
      const altNote = buildAltCandidateNoteJa(
        state,
        side,
        chosenMove,
        scored,
        pieceProposalPlan,
      );
      if (altNote) adoptedProposal.altCandidateNoteJa = altNote;
    }

    const resignReasonSync = evaluateGracefulResignation(
      state,
      chosenMove,
      rawRootEvalSync,
      activeSharedSync,
      pre.defenseGuidance,
      options,
    );

    return finalizeRecordedDecision(
      state,
      {
        action: 'MOVE',
        move: chosenMove,
        evalScore: rawRootEvalSync,
        ...(adoptedProposal ? {adoptedProposal} : {}),
        ...(resignReasonSync
          ? {shouldResign: true, resignReason: resignReasonSync}
          : {}),
        ...(searchMateDiscovery
          ? {autonomousMateDiscovery: searchMateDiscovery}
          : {}),
      },
      skipHistory,
    );
  }
}


/** Clean single-brain aliases preserving 100% backwards compatibility with `chooseAIMove` / `chooseAIMoveAsync`. */
export const chooseBestMove = chooseAIMove;

export const chooseBestMoveAsync = chooseAIMoveAsync;


/**
 * When defender is in check, finds the strongest legal evasion that avoids opponent's
 * immediate forced mate (up to 3 plies). Returns null if no evasion escapes forced mate.
 */
export function findCheckEscapeMove(
  state: ShogiState,
  evalDifficulty: Difficulty = 'intermediate',
  budgetMs = 120,
  engineOpts: AIEngineOptions = DEFAULT_AI_ENGINE_OPTIONS,
): ShogiMove | null {
  const defender = state.turn;
  const attacker = oppositeSide(defender);
  if (!isInCheck(state.board, defender)) return null;

  const legalMoves = filterSensibleAiMoves(
    state.board,
    getLegalMoves(state.board, state.hands, defender),
  );
  if (legalMoves.length === 0) return null;

  const candidates = legalMoves.map((move) => {
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      move,
      defender,
    );
    const baseEval = evaluatePosition(
      nb,
      nh,
      defender,
      evalDifficulty,
      engineOpts,
      attacker,
    );
    let orderBonus = 0;
    if (move.captured) orderBonus += 240;
    if (move.pieceType === 'K') orderBonus += 140;
    if (!move.isDrop) orderBonus += 60;
    return {move, nb, nh, baseEval, orderScore: baseEval + orderBonus};
  });

  candidates.sort((a, b) => b.orderScore - a.orderScore);

  const deadline = performance.now() + budgetMs;
  const safeMoves: {
    move: ShogiMove;
    nb: Board;
    nh: Hands;
    baseEval: number;
    certain: boolean;
  }[] = [];

  for (const cand of candidates) {
    if (performance.now() > deadline) break;
    const nextState: ShogiState = {
      ...state,
      board: cand.nb,
      hands: cand.nh,
      turn: attacker,
      resolution: {type: 'ONGOING'},
    };
    const oppMate = findForcedMate(nextState, {
      maxPlies: 3,
      maxTimeMs: 12,
      maxNodes: 2000,
    });
    if (!oppMate.hasMate) {
      safeMoves.push({
        move: cand.move,
        nb: cand.nb,
        nh: cand.nh,
        baseEval: cand.baseEval,
        certain: !oppMate.timedOut,
      });
    }
  }

  if (safeMoves.length === 0) return null;

  const certainPool = safeMoves.filter((s) => s.certain);
  const pool = certainPool.length > 0 ? certainPool : safeMoves;
  pool.sort((a, b) => b.baseEval - a.baseEval);

  const refineCount = Math.min(pool.length, 8);
  const refineDeadline = performance.now() + 50;
  const refineCtx: SearchContext = {
    perspective: defender,
    difficulty: evalDifficulty,
    engineOpts,
    situational: computeSituationalContext(
      state.board,
      state.hands,
      defender,
      evalDifficulty,
    ),
    commanderDirective: null,
    ttTable: ttTables[getTTProfileId(evalDifficulty, engineOpts.useEndgameSpecialty)],
    hashLo: 0,
    hashHi: 0,
    ttHits: 0,
    moveCount: state.moveCount,
    deadlineMs: refineDeadline,
    isCancelled: () => false,
    aborted: false,
    nodes: 0,
    killers: Array.from({length: 6}, () => [null, null]),
    counterMoves: new Map<string, string>(),
    history: createHistoryTable(),
  };

  let bestMove = pool[0].move;
  let bestScore = -Infinity;

  for (let i = 0; i < refineCount; i++) {
    const item = pool[i];
    const val = basicAlphaBeta(
      item.nb,
      item.nh,
      1,
      -Infinity,
      Infinity,
      attacker,
      refineCtx,
    );
    if (val > bestScore) {
      bestScore = val;
      bestMove = item.move;
    }
  }

  return bestMove;
}


interface TsumeroDefenseResult {
  move: ShogiMove;
  isTsumeroNogare: boolean;
  counterThreatPlies: 1 | 3 | null;
}


/**
 * Searches for a legal move that neutralizes an active Tsumero (詰めろ受け),
 * prioritizing 詰めろ逃れの詰めろ when available.
 */
export function findTsumeroDefenseMove(
  state: ShogiState,
  tsumero: TsumeroInfo,
  evalDifficulty: Difficulty = 'intermediate',
  budgetMs = 150,
  engineOpts: AIEngineOptions = DEFAULT_AI_ENGINE_OPTIONS,
): TsumeroDefenseResult | null {
  const defender = state.turn;
  const attacker = oppositeSide(defender);
  const legalMoves = filterSensibleAiMoves(
    state.board,
    getLegalMoves(state.board, state.hands, defender),
  );
  if (legalMoves.length === 0) return null;

  const ownKing = findKing(state.board, defender);
  const oppKing = findKing(state.board, attacker);
  const threatMove = tsumero.threatMove;

  interface CandidateMove {
    move: ShogiMove;
    nb: Board;
    nh: Hands;
    baseEval: number;
    orderScore: number;
    oppKingDist: number;
  }

  const candidates: CandidateMove[] = legalMoves.map((move) => {
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      move,
      defender,
    );
    const baseEval = evaluatePosition(
      nb,
      nh,
      defender,
      evalDifficulty,
      engineOpts,
      attacker,
    );
    let bonus = 0;

    if (move.pieceType === 'K') {
      bonus += 260;
    }
    if (
      threatMove &&
      move.toRow === threatMove.toRow &&
      move.toCol === threatMove.toCol
    ) {
      bonus += 320;
    }
    if (
      threatMove &&
      !threatMove.isDrop &&
      threatMove.fromRow !== undefined &&
      threatMove.fromCol !== undefined &&
      move.toRow === threatMove.fromRow &&
      move.toCol === threatMove.fromCol
    ) {
      bonus += 300;
    }
    if (ownKing) {
      const dist = Math.max(
        Math.abs(move.toRow - ownKing[0]),
        Math.abs(move.toCol - ownKing[1]),
      );
      if (dist <= 1) bonus += 180;
      else if (dist <= 2) bonus += 95;
      if (move.captured && dist <= 2) bonus += 200;
    }
    let oppKingDist = 9;
    if (oppKing) {
      oppKingDist = Math.max(
        Math.abs(move.toRow - oppKing[0]),
        Math.abs(move.toCol - oppKing[1]),
      );
      if (oppKingDist <= 2) bonus += 115;
    }

    return {move, nb, nh, baseEval, orderScore: baseEval + bonus, oppKingDist};
  });

  candidates.sort((a, b) => b.orderScore - a.orderScore);

  const deadline = performance.now() + budgetMs;
  const verifyCtx = createDefenseVerifyContext(
    budgetMs,
    22000,
    threatMove,
  );
  const maxCheck = Math.min(candidates.length, 48);
  const safeMoves: {
    move: ShogiMove;
    nb: Board;
    nh: Hands;
    baseEval: number;
    certain: boolean;
    oppKingDist: number;
  }[] = [];

  for (let i = 0; i < maxCheck; i++) {
    if (performance.now() > deadline) break;
    const cand = candidates[i];
    const ver = verifyDefenseMoveAgainstTsumero(
      state.board,
      state.hands,
      defender,
      cand.move,
      {
        mateDepth: 5,
        delayBudget: 2,
        hintThreatMove: threatMove,
        preApplied: {board: cand.nb, hands: cand.nh},
        ctx: verifyCtx,
      },
    );
    if (ver.isTrueDefense) {
      safeMoves.push({
        move: cand.move,
        nb: cand.nb,
        nh: cand.nh,
        baseEval: cand.baseEval,
        certain: !ver.timedOut,
        oppKingDist: cand.oppKingDist,
      });
      const certainCount = safeMoves.filter((s) => s.certain).length;
      if (i >= 22 && certainCount >= 10) break;
    }
  }

  if (safeMoves.length === 0) return null;

  const certainSafe = safeMoves.filter((s) => s.certain);
  const pool = certainSafe.length > 0 ? certainSafe : safeMoves;

  const counterCandidates = [...pool].sort((a, b) => {
    const aScore = (a.oppKingDist <= 2 ? 400 : 0) + a.baseEval;
    const bScore = (b.oppKingDist <= 2 ? 400 : 0) + b.baseEval;
    return bScore - aScore;
  });
  const counterDeadline = performance.now() + Math.min(55, budgetMs * 0.45);
  const counterLimit = Math.min(counterCandidates.length, 10);
  let bestCounter: {
    move: ShogiMove;
    plies: 1 | 3;
    baseEval: number;
  } | null = null;

  for (let i = 0; i < counterLimit; i++) {
    const rem = counterDeadline - performance.now();
    if (rem <= 1) break;
    const item = counterCandidates[i];
    if (isInCheck(item.nb, attacker)) continue;
    const afterState: ShogiState = {
      ...state,
      board: item.nb,
      hands: item.nh,
      turn: attacker,
      resolution: {type: 'ONGOING'},
    };
    const counterTs = findTsumero(afterState, {
      maxPlies: 3,
      maxTimeMs: Math.min(7, rem),
      maxNodes: 1100,
    });
    if (counterTs.isTsumero && counterTs.threatMatePlies) {
      const better =
        !bestCounter ||
        counterTs.threatMatePlies < bestCounter.plies ||
        (counterTs.threatMatePlies === bestCounter.plies &&
          item.baseEval > bestCounter.baseEval);
      if (better) {
        bestCounter = {
          move: item.move,
          plies: counterTs.threatMatePlies,
          baseEval: item.baseEval,
        };
      }
    }
  }

  if (bestCounter) {
    return {
      move: bestCounter.move,
      isTsumeroNogare: true,
      counterThreatPlies: bestCounter.plies,
    };
  }

  pool.sort((a, b) => b.baseEval - a.baseEval);

  const refineCount = Math.min(pool.length, 8);
  const refineDeadline = performance.now() + 60;
  const refineCtx: SearchContext = {
    perspective: defender,
    difficulty: evalDifficulty,
    engineOpts,
    situational: computeSituationalContext(
      state.board,
      state.hands,
      defender,
      evalDifficulty,
    ),
    commanderDirective: null,
    ttTable: ttTables[getTTProfileId(evalDifficulty, engineOpts.useEndgameSpecialty)],
    hashLo: 0,
    hashHi: 0,
    ttHits: 0,
    moveCount: state.moveCount,
    deadlineMs: refineDeadline,
    isCancelled: () => false,
    aborted: false,
    nodes: 0,
    killers: Array.from({length: 6}, () => [null, null]),
    counterMoves: new Map<string, string>(),
    history: createHistoryTable(),
  };

  let bestMove = pool[0].move;
  let bestScore = -Infinity;

  for (let i = 0; i < refineCount; i++) {
    const item = pool[i];
    const val = basicAlphaBeta(
      item.nb,
      item.nh,
      1,
      -Infinity,
      Infinity,
      attacker,
      refineCtx,
    );
    if (val > bestScore) {
      bestScore = val;
      bestMove = item.move;
    }
  }

  return {
    move: bestMove,
    isTsumeroNogare: false,
    counterThreatPlies: null,
  };
}
