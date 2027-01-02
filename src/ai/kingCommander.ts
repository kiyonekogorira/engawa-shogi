// 縁側将棋 AI モジュール: src/ai/kingCommander.ts（shogiAI.ts から責務分離）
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
  PositionEndgameAnalysis,
} from '../endgameAnalyzer';
import {
  PieceMaximConfig,
  getPieceMaxim,
  getPieceMaximsByIds,
  resolveMaximConditionEffectiveness,
} from '../pieceMaxims';
import {
  AdoptedProposalInfo,
  BasePieceType,
  Board,
  HAND_ORDER,
  Hands,
  MateTsumeroAnalysis,
  PIECE_KANJI,
  ProposalCategory,
  ProposalRiskSignals,
  ProposalSeeRisk,
  ShogiMove,
  ShogiState,
  Side,
  applyMoveRaw,
  computeHandClosePower,
  computePositionKey,
  countKingSafeEscapes,
  detectCastleFormation,
  evaluateMoveSEE,
  evaluateSquareExchange,
  findCheapestAttackerPacked,
  findCheckingSquares,
  findKing,
  findOnePlyMate,
  formatKifuNotation,
  getBoardValue,
  getCaptureValue,
  getMoveKey as getDefenseMoveKey,
  getLegalMoves,
  inBounds,
  isInCheck,
  isInPromotionZone,
  isSquareAttackedBy,
  makeMoveInPlace,
  oppositeSide,
  unmakeMoveInPlace,
} from '../shogiEngine';
import {
  DIAG_DIRS,
  GOLD_STEP_DELTAS,
  ORTHO_DIRS,
  SILVER_STEP_DELTAS,
  clampNumber,
  computeEnhancedStandingSee,
  computeKingSafetyScore,
  countDropForkTargets,
  countEnemyPiecesNearKing,
  countMajorKingRingControl,
  countNearbyAttackingCompanions,
  countPieceKingRingAttacks,
  countSquareDefenders,
  estimateBoardRealityPhase,
  evaluateKingRingPressure,
  evaluateLineBlockDrop,
  evaluatePosition,
  evaluateUnprovokedBottomPawnDropRestraint,
  getOwnPawnRelRowOnCol,
  hasActiveEnemyVerticalSliderToBackRank,
  hasBlockingOwnPawnAheadOnCol,
  hasEdgePawnAdvanceReason,
  hasFriendlyMajorSupport,
  hasOwnPawnOnCol,
  hasVerifiedKingCrisisFromAnalysis,
  isHighValueThreatPiece,
  isPromotedSmallPiece,
  isSquareTargetedByPromotingEnemyMajor,
  isTatakiNoFu,
  isTrappedCornerBishopDrop,
  isTuckedAnagumaCornerKing,
  majorGuardsKingVicinity,
  moveGivesDirectCheck,
} from './eval';
import type {
  KingRingStats,
  SituationalContext,
} from './eval';
import type {
  AIDecision,
  ChooseAIMoveOptions,
  RootScoredMove,
} from './guards';
import {
  CAP_LANCE,
  CAP_PAWN,
  COMBINED_PREF_CAP,
  FREE_PAWN_SEE_THRESHOLD,
  GOLD_SILVER_HANG_THRESHOLD,
  KC_AUTONOMY_CLAMP,
  KC_AUTONOMY_SCALE,
  MATERIAL_BASE,
  MATE_BOUND,
  MATE_SCORE_GUARD,
  MAX_STYLE_PAWN_LAG,
  MINOR_KL_HANG_THRESHOLD,
  NEAR_EQUAL_STYLE_GATE,
  PIECE_AUTONOMY_EQUAL_BAND,
  TINY_SEE_TOLERANCE,
  filterSensibleAiMoves,
  resolveTargetCastle,
} from './tt';


// ============================================================================
// KING-COMMANDER × AUTONOMOUS PIECE COORDINATION ENGINE (`玉司令・駒連携`)
// ============================================================================

export type KingCommanderMode =
  | 'defend'
  | 'fortify'
  | 'breakthrough'
  | 'all_out';


export interface PieceProposalPlan {
  /** O(1) lookup from canonical moveKey (`getDefenseMoveKey(move)`) to the move's autonomous proposal. */
  byMoveKey: Map<string, AdoptedProposalInfo>;
  /** Top coordinated multi-piece proposals sorted descending by arbitration score. */
  topPlans: AdoptedProposalInfo[];
  /** Smooth continuous King arbitration context factors used to rank proposals. */
  contextFactors: CommanderContextFactors;
  /** Category weights derived from `contextFactors`. */
  arbWeights: Record<ProposalCategory, number>;
}


export interface AutonomousProposal {
  category: ProposalCategory;
  /** Concise Japanese proposal label, e.g. '侵入角の封鎖', '突破の足場', '退路封鎖'. */
  label: string;
  /** Short Japanese piece glyphs participating in this proposal (e.g. ['龍', '金']). */
  pieces: string[];
  /** Optional relevant Shogi file numbers (1..9). */
  files?: number[];
  /** Normalized proposal urgency/strength in [0..1]. */
  strength: number;
  /** Continuous King-arbitrated priority weight (used for ranking & HUD sync). */
  arbitratedScore: number;
  /** Detailed Japanese tooltip text. */
  detail: string;
}


export interface CommanderRiskTolerance {
  /** Multiplier for mild/heavy SEE-loss risk penalties (lower = more tolerant of reading-validated sacrifices). */
  seePenaltyMul: number;
  /** Multiplier for discovered-hang / newly exposed enemy ray risk penalties. */
  hangPenaltyMul: number;
  /** Multiplier for aimless self-block risk penalties (constructive defensive blocks remain tolerated). */
  selfBlockPenaltyMul: number;
  /** Multiplier for reading-validated tactical sacrifice bonuses. */
  sacBonusMul: number;
  /** Additive tolerance offset (in cp) applied to mild-sacrifice PVS gap windows. */
  sacToleranceGapDelta?: number;
  /** Resolved Shogi castle posture key (`mino` / `yagura` / `anaguma` / `gangi` / `auto`). */
  defenseStyle?: AIDefenseTactic;
  /** Short Japanese label describing the castle posture modifier (ZERO numeric eval scores). */
  defenseStyleNoteJa?: string;
}


export interface CommanderContextFactors {
  /** [0..1] derived continuously from unified own-King crisis / threats / check / castle exposure. */
  ownDanger: number;
  /** [0..1] derived continuously from enemy King danger / endgame progress / attacking foothold. */
  enemyProximity: number;
  /** [0..1] continuous progression once own King approaches/enters enemy camp (NO < 22 dead zone). */
  nyugyokuLikelihood: number;
  /** Risk-tolerance multipliers reflecting the King's current offensive/defensive tactic (`玉の攻守戦法`). */
  riskTolerance?: CommanderRiskTolerance;
}


/**
 * Computes smooth tactic-fit risk-tolerance multipliers driven by
 * `(ownDanger, enemyProximity, nyugyokuLikelihood, mode, style, tacticalBias, defenseStyle)`.
 */
export function computeCommanderRiskTolerance(
  factors: CommanderContextFactors,
  mode: KingCommanderMode,
  style: AIStyle = 'balanced',
  tacticalBias: AITacticalFocus = 'balanced',
  defenseStyle: AIDefenseTactic = 'auto',
): CommanderRiskTolerance {
  const {ownDanger, enemyProximity, nyugyokuLikelihood} = factors;
  const resolvedCastle = resolveTargetCastle(style, defenseStyle);
  let seePenaltyMul = 1.0;
  let hangPenaltyMul = 1.0;
  let selfBlockPenaltyMul = 1.0;
  let sacBonusMul = 1.0;
  let sacToleranceGapDelta = 0;
  let defenseStyleNoteJa: string | undefined;

  // 1. Aggressive / closing / mate-attacking posture
  if (mode === 'all_out' || enemyProximity >= 0.65) {
    const aggStrength = clampNumber(
      (mode === 'all_out' ? 0.55 : 0.25) + Math.max(0, enemyProximity - 0.5),
      0,
      1,
    );
    seePenaltyMul -= 0.34 * aggStrength;
    hangPenaltyMul -= 0.26 * aggStrength;
    selfBlockPenaltyMul += 0.24 * aggStrength;
    sacBonusMul += 0.26 * aggStrength;
  }

  // 2. Defensive / king-crisis posture
  if (mode === 'defend' || ownDanger >= 0.55) {
    const defStrength = clampNumber(
      (mode === 'defend' ? 0.6 : 0.25) + Math.max(0, ownDanger - 0.45),
      0,
      1,
    );
    seePenaltyMul += 0.28 * defStrength;
    hangPenaltyMul += 0.36 * defStrength;
    selfBlockPenaltyMul -= 0.32 * defStrength;
    sacBonusMul -= 0.2 * defStrength;
  }

  // 3. Nyugyoku / steady castle posture
  if (nyugyokuLikelihood >= 0.55 || mode === 'fortify') {
    const steadyStrength = clampNumber(
      (mode === 'fortify' ? 0.45 : 0) + Math.max(0, nyugyokuLikelihood - 0.45),
      0,
      1,
    );
    seePenaltyMul += 0.22 * steadyStrength;
    hangPenaltyMul += 0.22 * steadyStrength;
    sacBonusMul -= 0.18 * steadyStrength;
  }

  // 4. Gentle AIStyle / AITacticalFocus alignment
  if (style === 'ibisha_attack' || tacticalBias === 'attack_race') {
    seePenaltyMul -= 0.1;
    hangPenaltyMul -= 0.08;
    selfBlockPenaltyMul += 0.1;
    sacBonusMul += 0.12;
  } else if (
    style === 'defense_focus' ||
    tacticalBias === 'tenacious_defense' ||
    tacticalBias === 'castle_first'
  ) {
    seePenaltyMul += 0.12;
    hangPenaltyMul += 0.14;
    sacBonusMul -= 0.1;
  }

  // 5. Authentic Shogi castle risk-tolerance modifiers (`defenseStyle`: 穴熊・矢倉・雁木・美濃)
  // Soften Anaguma's sacrifice tightness once the game enters decisive `all_out` closing attack
  // so Tier 1 / sharp closing sacrifices remain crisp.
  const isClosingAllOut = mode === 'all_out' && enemyProximity >= 0.72;
  if (resolvedCastle === 'anaguma') {
    const shelterScale = isClosingAllOut ? 0.35 : 1.0;
    seePenaltyMul += 0.14 * shelterScale;
    hangPenaltyMul += 0.16 * shelterScale;
    selfBlockPenaltyMul -= 0.12; // More forgiving of constructive sealing/tucking
    sacBonusMul -= 0.12 * shelterScale;
    sacToleranceGapDelta -= Math.round(12 * shelterScale);
    defenseStyleNoteJa = '穴熊重視';
  } else if (resolvedCastle === 'yagura') {
    seePenaltyMul += 0.04;
    hangPenaltyMul += 0.1; // Protects connected gold/silver linkage shape
    sacBonusMul -= 0.04;
    sacToleranceGapDelta -= 4;
    defenseStyleNoteJa = '矢倉重視';
  } else if (resolvedCastle === 'gangi') {
    hangPenaltyMul += 0.08; // Modestly careful with shape
    selfBlockPenaltyMul -= 0.02; // Flexible counter-defense
    sacBonusMul += 0.06; // Slightly open to defensive counter-strike tempo (叩きの歩・逆襲)
    sacToleranceGapDelta += 4;
    defenseStyleNoteJa = '雁木重視';
  } else if (resolvedCastle === 'mino') {
    seePenaltyMul -= 0.08; // Slightly looser tolerance for reading-sound mild_sac tempo pushes
    hangPenaltyMul -= 0.04;
    selfBlockPenaltyMul += 0.12; // Stricter on aimless self-blocks to keep counterattacks open
    sacBonusMul += 0.1;
    sacToleranceGapDelta += 10;
    defenseStyleNoteJa = '美濃重視';
  }

  return {
    seePenaltyMul: clampNumber(seePenaltyMul, 0.5, 1.6),
    hangPenaltyMul: clampNumber(hangPenaltyMul, 0.55, 1.65),
    selfBlockPenaltyMul: clampNumber(selfBlockPenaltyMul, 0.45, 1.55),
    sacBonusMul: clampNumber(sacBonusMul, 0.7, 1.45),
    sacToleranceGapDelta: clampNumber(sacToleranceGapDelta, -20, 20),
    defenseStyle: resolvedCastle,
    ...(defenseStyleNoteJa ? {defenseStyleNoteJa} : {}),
  };
}


export type MaximPushTier = 'tier1_tactical' | 'tier2_maxim_push' | 'blocked';


export interface MaximPushDecision {
  tier: MaximPushTier;
  eligible: boolean;
  /** True when multi-ply tactical proof (Tier 1) or near-equal posture-fit reading (Tier 2) backs the move. */
  readingHolds: boolean;
  /** Internal PVS tolerance gap (cp) — NEVER exposed in player-facing Japanese text. */
  allowedGapCp: number;
  /** Actual PVS gap vs best non-mate search baseline move (cp). */
  pvGapCp: number;
  /** True when `defenseStyle` castle posture specifically held back a mild sacrifice or risky move. */
  heldByCastle: boolean;
  /** True when the proposal matched at least one `pieceMaxims` entry. */
  hasMatchedMaxim: boolean;
  /** Semantic reason key mapped to honest prospective Japanese copy. */
  noteKind?:
    | 'tactical_confirmed'
    | 'maxim_push_equal'
    | 'castle_hold'
    | 'hang_hold'
    | 'self_block_hold'
    | 'heavy_loss_hold'
    | 'gap_hold';
}


const GANGI_COUNTER_MAXIM_IDS = new Set<string>([
  'pawn_tataki_tsugi',
  'pawn_rook_file_break',
  'silver_wariuchi_fork',
  'knight_fork_fundoshi',
  'drop_fork_tesuji',
  'drop_line_block',
]);


/**
 * Checks whether a proposal aligns cleanly with the King's current posture
 * (`ownDanger` / `enemyProximity` / `nyugyokuLikelihood` / `mode` / `defenseStyle`).
 */
function doesProposalFitKingPosture(
  moveProp: AdoptedProposalInfo,
  factors: CommanderContextFactors,
  mode: KingCommanderMode,
  defenseStyle: AIDefenseTactic,
  gaveCheck: boolean,
): boolean {
  const cat = moveProp.category;
  const {ownDanger, enemyProximity, nyugyokuLikelihood} = factors;
  const isMildSac = moveProp.riskSignals?.seeRisk === 'mild_sac';
  const hasGangiCounterMaxim = Boolean(
    moveProp.matchedMaximIds?.some((id) => GANGI_COUNTER_MAXIM_IDS.has(id)),
  );

  if (cat === 'fortify_link' || cat === 'defend_intercept') {
    if (
      ownDanger >= 0.32 ||
      mode === 'defend' ||
      mode === 'fortify' ||
      defenseStyle === 'anaguma' ||
      defenseStyle === 'yagura'
    ) {
      return true;
    }
    return enemyProximity < 0.58;
  }

  if (cat === 'nyugyoku_push') {
    return nyugyokuLikelihood >= 0.22;
  }

  if (cat === 'endgame_close') {
    return enemyProximity >= 0.32 || mode === 'all_out' || gaveCheck;
  }

  // `breakthrough`, `activate_support`, `trap_major`, or tactical `mild_sac`
  if (mode === 'defend' && ownDanger >= 0.68 && !gaveCheck) {
    // Allow trapping an intruding Major near own King even during defense
    return cat === 'trap_major' || (defenseStyle === 'gangi' && hasGangiCounterMaxim);
  }
  if (
    enemyProximity >= 0.32 ||
    mode === 'breakthrough' ||
    mode === 'all_out' ||
    defenseStyle === 'mino'
  ) {
    return true;
  }
  if (defenseStyle === 'gangi' && (gaveCheck || hasGangiCounterMaxim || isMildSac)) {
    return true;
  }
  return ownDanger < 0.55;
}


/**
 * Disciplined two-tier maxim arbitration (`読みが主・格言は従`):
 * - **Tier 1 (`tier1_tactical`)**: Forced winning mate / `必至` / practical `詰めろ` / `二手すき`
 *   (no negative-mate collapse) always stays eligible regardless of `defenseStyle`.
 * - **Tier 2 (`tier2_maxim_push`)**: Even without a forcing threat yet, allows matched `pieceMaxims`
 *   proposals to push cleanly ONLY when ALL hold:
 *   1. No `heavy_loss` (`seeRisk !== 'heavy_loss'`), no negative-mate collapse, no SEE blunder, and PVS gap
 *      stays within a tight near-equal tolerance:
 *        - Low-risk structural maxims: up to `34–40cp` when posture-fit (`<= 20cp` otherwise)
 *        - `mild_sac` tactical maxims: base `22cp` scaled by `computeCommanderRiskTolerance()` incl. `defenseStyle` (`[10, 32]cp`)
 *   2. Zero reckless `discoveredHangRisk` unless compensated by check, fork, or active high-danger defense.
 *   3. Fits the King's current posture (`ownDanger`, `enemyProximity`, `nyugyokuLikelihood`, `defenseStyle`).
 */
export function evaluateMaximPushEligibility(
  moveProp: AdoptedProposalInfo,
  rawBase: number,
  bestNonMateSearchScore: number,
  entry: RootScoredMove,
  factors: CommanderContextFactors,
  mode: KingCommanderMode,
  riskTolerance: CommanderRiskTolerance,
  tacticalBias: AITacticalFocus = 'balanced',
  gaveCheck = false,
  isFork = false,
  isDefenseEvadeOrBlock = false,
): MaximPushDecision {
  const rs = moveProp.riskSignals;
  const hasMatchedMaxim = Boolean(
    moveProp.matchedMaximIds && moveProp.matchedMaximIds.length > 0,
  );
  const resolvedDefense: AIDefenseTactic = riskTolerance.defenseStyle ?? 'auto';
  const hasBaseline = bestNonMateSearchScore > -MATE_SCORE_GUARD;
  const pvGapCp = hasBaseline
    ? Math.max(0, bestNonMateSearchScore - rawBase)
    : 0;

  // Hard stop: collapsing into a losing mate or flagged SEE blunder never pushes
  if (rawBase < -MATE_SCORE_GUARD || entry.isSeeBlunder) {
    return {
      tier: 'blocked',
      eligible: false,
      readingHolds: false,
      allowedGapCp: 0,
      pvGapCp,
      heldByCastle: false,
      hasMatchedMaxim,
      noteKind: 'heavy_loss_hold',
    };
  }

  // Tier 1 — Tactical threat override (読みで確定裏付け): always eligible regardless of defenseStyle!
  if (
    rawBase >= MATE_BOUND ||
    entry.sharedHisshi ||
    entry.createdTsumero ||
    entry.createdNitesuki
  ) {
    return {
      tier: 'tier1_tactical',
      eligible: true,
      readingHolds: true,
      allowedGapCp: 0,
      pvGapCp,
      heldByCastle: false,
      hasMatchedMaxim,
      noteKind: 'tactical_confirmed',
    };
  }

  // Tier 2 — Condition 1a: heavy_loss is NEVER eligible for pure-maxim push
  if (rs?.seeRisk === 'heavy_loss') {
    return {
      tier: 'blocked',
      eligible: false,
      readingHolds: false,
      allowedGapCp: 0,
      pvGapCp,
      heldByCastle: false,
      hasMatchedMaxim,
      noteKind: 'heavy_loss_hold',
    };
  }

  // Tier 2 — Condition 2: zero reckless discoveredHangRisk unless compensated
  const hangCompensated =
    gaveCheck || isFork || (isDefenseEvadeOrBlock && factors.ownDanger >= 0.5);
  if (rs?.discoveredHangRisk && !hangCompensated) {
    const castleStrictOnHang =
      riskTolerance.hangPenaltyMul > 1.04 &&
      (resolvedDefense === 'anaguma' ||
        resolvedDefense === 'yagura' ||
        resolvedDefense === 'gangi');
    return {
      tier: 'blocked',
      eligible: false,
      readingHolds: false,
      allowedGapCp: 0,
      pvGapCp,
      heldByCastle: castleStrictOnHang,
      hasMatchedMaxim,
      noteKind: castleStrictOnHang ? 'castle_hold' : 'hang_hold',
    };
  }

  // Tier 2 — Condition 3: King posture fit
  const fitsPosture = doesProposalFitKingPosture(
    moveProp,
    factors,
    mode,
    resolvedDefense,
    gaveCheck,
  );
  const isAggressive =
    mode === 'all_out' ||
    factors.enemyProximity >= 0.65 ||
    tacticalBias === 'attack_race';
  const isDefensiveOrSteady =
    mode === 'defend' ||
    mode === 'fortify' ||
    factors.ownDanger >= 0.55 ||
    factors.nyugyokuLikelihood >= 0.55;
  const castleGapDelta = riskTolerance.sacToleranceGapDelta ?? 0;

  // Tier 2 — Condition 1b: tight near-equal PVS tolerance scaled by defenseStyle & posture
  let allowedGapCp: number;
  if (rs?.seeRisk === 'mild_sac') {
    const baseSacGap = 22;
    const postureDelta = isAggressive ? 4 : isDefensiveOrSteady ? -4 : 0;
    const castleScaled = Math.round(castleGapDelta * 0.65);
    allowedGapCp = clampNumber(
      baseSacGap + postureDelta + castleScaled + (fitsPosture ? 0 : -6),
      10,
      32,
    );
    // Check if the castle modifier alone made the difference between pass and hold
    const neutralGap = clampNumber(
      baseSacGap + postureDelta + (fitsPosture ? 0 : -6),
      10,
      32,
    );
    const eligible = !hasBaseline || pvGapCp <= allowedGapCp;
    const heldByCastle =
      !eligible &&
      castleScaled < 0 &&
      hasBaseline &&
      pvGapCp <= neutralGap;
    return {
      tier: eligible ? 'tier2_maxim_push' : 'blocked',
      eligible,
      readingHolds: eligible,
      allowedGapCp,
      pvGapCp,
      heldByCastle,
      hasMatchedMaxim,
      noteKind: eligible
        ? 'tactical_confirmed'
        : heldByCastle
          ? 'castle_hold'
          : 'gap_hold',
    };
  }

  if (rs?.selfBlockRisk) {
    if (rs.selfBlockConstructive) {
      const constructiveBase =
        isDefensiveOrSteady ||
        resolvedDefense === 'anaguma' ||
        resolvedDefense === 'yagura'
          ? 38
          : 28;
      allowedGapCp = clampNumber(
        constructiveBase + (fitsPosture ? 2 : -10),
        16,
        40,
      );
    } else {
      // Aimless self-block: tighter window, further tightened for Mino fast counterattacks
      const blockMul = Math.max(0.75, riskTolerance.selfBlockPenaltyMul);
      allowedGapCp = clampNumber(Math.round(16 / blockMul), 8, 18);
    }
    const eligible = !hasBaseline || pvGapCp <= allowedGapCp;
    const heldByCastle =
      !eligible &&
      !rs.selfBlockConstructive &&
      resolvedDefense === 'mino' &&
      hasBaseline &&
      pvGapCp <= 16;
    return {
      tier: eligible ? 'tier2_maxim_push' : 'blocked',
      eligible,
      readingHolds: eligible,
      allowedGapCp,
      pvGapCp,
      heldByCastle,
      hasMatchedMaxim,
      noteKind: eligible
        ? 'tactical_confirmed'
        : heldByCastle
          ? 'castle_hold'
          : 'self_block_hold',
    };
  }

  if (rs?.discoveredHangRisk && hangCompensated) {
    // Compensated hang risk stays strictly bounded inside near-equal tactical tolerance
    allowedGapCp = clampNumber(
      (isAggressive ? 28 : 20) + Math.round(castleGapDelta * 0.35),
      12,
      30,
    );
    const eligible = !hasBaseline || pvGapCp <= allowedGapCp;
    return {
      tier: eligible ? 'tier2_maxim_push' : 'blocked',
      eligible,
      readingHolds: eligible,
      allowedGapCp,
      pvGapCp,
      heldByCastle: !eligible && castleGapDelta < 0,
      hasMatchedMaxim,
      noteKind: eligible
        ? 'tactical_confirmed'
        : castleGapDelta < 0
          ? 'castle_hold'
          : 'hang_hold',
    };
  }

  // Low-risk structural maxims (castle/link/Rook-file/Bishop-line/idle-activation/nyugyoku)
  allowedGapCp = fitsPosture ? (isAggressive ? 34 : 38) : 20;
  allowedGapCp = clampNumber(allowedGapCp, 0, 40);
  const eligible = !hasBaseline || pvGapCp <= allowedGapCp;
  return {
    tier: eligible ? 'tier2_maxim_push' : 'blocked',
    eligible,
    readingHolds: eligible,
    allowedGapCp,
    pvGapCp,
    heldByCastle: false,
    hasMatchedMaxim,
    noteKind: eligible
      ? hasMatchedMaxim
        ? 'maxim_push_equal'
        : undefined
      : 'gap_hold',
  };
}


/**
 * Formats a concise, strictly prospective Japanese pre-move risk / push note
 * (ZERO past tense, ZERO fake certainty, ZERO numeric eval scores).
 */
function formatProspectiveRiskNoteJa(
  riskSignals: ProposalRiskSignals,
  proposerLabel: string,
  readingHolds?: boolean,
  decision?: MaximPushDecision,
  castleNoteJa?: string,
): string | undefined {
  const clauses: string[] = [];
  if (riskSignals.seeRisk === 'heavy_loss') {
    clauses.push('大きな駒損になりそう');
  } else if (riskSignals.seeRisk === 'mild_sac') {
    clauses.push(
      proposerLabel === '歩'
        ? '歩の捨て駒になりそう'
        : `${proposerLabel}の捨て駒になりそう`,
    );
  }
  if (riskSignals.discoveredHangRisk && riskSignals.hangRiskNotesJa.length > 0) {
    clauses.push(riskSignals.hangRiskNotesJa[0]);
  }
  if (riskSignals.selfBlockRisk && riskSignals.blockedMajorGlyphs.length > 0) {
    clauses.push(`味方${riskSignals.blockedMajorGlyphs[0]}の道を塞ぎそう`);
  }

  if (clauses.length === 0) {
    if (
      decision?.tier === 'tier2_maxim_push' &&
      decision.eligible &&
      decision.hasMatchedMaxim
    ) {
      return '格言の後押し（互角帯）';
    }
    return undefined;
  }

  const head = clauses.slice(0, 2).join('・');
  if (decision?.heldByCastle) {
    // 採用済み本手に付いた場合でも「指したのに見送り」と矛盾しない表現にする
    return `${head}（${castleNoteJa ?? '囲い重視'}・要注意）`;
  }
  if (
    riskSignals.selfBlockRisk &&
    riskSignals.selfBlockConstructive &&
    clauses.length === 1 &&
    readingHolds !== false
  ) {
    return `${head}（受け優先）`;
  }
  if (readingHolds === true) {
    return `${head}（読みで裏付け）`;
  }
  if (readingHolds === false) {
    // 採用済み提案に付いた場合でも「指したのに見送り」という矛盾が起きない表現にする
    return `${head}（要注意）`;
  }
  if (riskSignals.seeRisk === 'mild_sac') {
    return `${head}（狙い次第）`;
  }
  return head;
}


// (Removed dead code `evaluateRiskReadingHolds`: replaced by `evaluateMaximPushEligibility`)

export interface TrappedEnemyMajor {
  row: number;
  col: number;
  type: 'R' | 'B';
  promoted: boolean;
  safeEscapes: number;
  glyph: string;
}


export interface UnifiedKingCrisisStatus {
  hasVerifiedCrisis: boolean;
  inCheck: boolean;
  threatKind: string;
  severity: number; // [0..1]
}


export interface KingCommanderSnapshot {
  defMap: OwnKingDefensiveMap;
  crisisStatus: UnifiedKingCrisisStatus;
  campCrisis: ImminentCampCrisis;
  intrudingMajors: [number, number][];
  trappedEnemyMajors: TrappedEnemyMajor[];
  breakthroughScores: number[];
  breakthroughPrimaryCol: number;
  breakthroughLinkedCol: number;
  nyuProgress: NyugyokuProgress;
  factors: CommanderContextFactors;
  proposals: AutonomousProposal[];
  endgameReadiness: number;
}


export interface KingCommanderDirective {
  thinkingMode?: AIThinkingMode;
  mode: KingCommanderMode;
  modeLabel: string;
  /** 1-2 Shogi file numbers (1..9, where file 9 = col 0 and file 1 = col 8). */
  targetFiles: number[];
  /** 0-indexed board columns matching targetFiles (`col = 9 - file`). */
  targetCols: number[];
  /** Focal square (enemy castle lid / コビン for attack, or threatened own-King square for defense). */
  focusSquare: {row: number; col: number};
  /** Concise Japanese HUD label (synced with primary proposal). */
  summaryLabel: string;
  /** Formatted bottom-up proposal line: '提案：{ラベル}（{参加駒}）'. */
  proposalLabel?: string;
  /** Optional compact synergy/secondary tag when 2+ strong proposals align (e.g. '＋連携'). */
  secondaryTag?: string;
  /** Active highest-priority proposal after continuous King arbitration. */
  primaryProposal?: AutonomousProposal;
  /** Active second-priority proposal when applicable. */
  secondaryProposal?: AutonomousProposal;
  /** All emitted autonomous proposals sorted by arbitrated priority. */
  proposals?: AutonomousProposal[];
  /** Normalized continuous arbitration context factors. */
  factors?: CommanderContextFactors;
  /** Shared single-pass sensor snapshot (reused across root autonomy & HUD). */
  snapshot?: KingCommanderSnapshot;
  /** Full Japanese detail string for hover tooltip. */
  detailTooltip: string;
  /** Board-reality Middlegame -> Endgame convergence readiness score (`>= 4` triggers `'all_out'`). */
  endgameReadiness?: number;
}


export interface KingCommanderDirectiveOptions {
  /** Whether to update the per-side middlegame battlefront continuity cache (default: true). */
  updateHysteresis?: boolean;
  /** Live known forcing threat for `side` (check / tsumero / hisshi / mate). */
  hasImmediateForcingThreat?: boolean;
  /** True when `side` already holds an immediate forced mate or unstoppable Hisshi. */
  hasImmediateMateOrHisshi?: boolean;
  /** True when sharedAnalysis / tactical verification confirms own King is under forced mate, Hisshi, or practical tsumero. */
  hasVerifiedKingCrisis?: boolean;
  /** Optional unified threat kind from `analyzeEndgamePosition().kingThreats[side].kind`. */
  kingThreatKind?: string;
  /** Optional live check flag if already computed by caller. */
  inCheck?: boolean;
  /** Active AI playstyle forwarded into `computeCommanderRiskTolerance()`. */
  style?: AIStyle;
  /** Active tactical bias forwarded into `computeCommanderRiskTolerance()`. */
  tacticalBias?: AITacticalFocus;
  /** Active castle defense style (`mino` / `yagura` / `anaguma` / `gangi` / `auto`). */
  defenseStyle?: AIDefenseTactic;
}


/**
 * Single unified helper computing own-King crisis status consistently for BOTH AI and HUD.
 */
export function computeUnifiedKingCrisisStatus(
  analysis: PositionEndgameAnalysis | MateTsumeroAnalysis | null | undefined,
  side: Side,
  inCheckNow: boolean,
  hasDefenseGuidance = false,
): UnifiedKingCrisisStatus {
  const threatKind = analysis?.kingThreats?.[side]?.kind ?? 'NONE';
  const hisshiActive = Boolean(
    threatKind === 'HISSHI' ||
      (analysis?.hisshi?.isHisshi && analysis.hisshi.defender === side),
  );
  const mateActive = Boolean(
    threatKind === 'FORCED_MATE' || threatKind === 'CHECK_NO_ESCAPE',
  );
  const tsumeroActive = Boolean(
    threatKind === 'TSUMERO' ||
      threatKind === 'TSUMERO_NOGARE' ||
      (analysis?.tsumero?.isTsumero && analysis.tsumero.defender === side),
  );
  const nitesukiActive = Boolean(
    threatKind === 'NITESUKI' ||
      threatKind === 'HISSHI_CHANCE' ||
      (analysis?.nitesuki?.isNitesuki && analysis.nitesuki.defender === side),
  );

  const hasVerifiedCrisis = Boolean(
    inCheckNow ||
      hasDefenseGuidance ||
      mateActive ||
      hisshiActive ||
      tsumeroActive ||
      nitesukiActive,
  );

  let severity = 0;
  if (mateActive) severity = 1.0;
  else if (hisshiActive) severity = 0.96;
  else if (inCheckNow) severity = 0.9;
  else if (tsumeroActive) severity = 0.82;
  else if (threatKind === 'HISSHI_CHANCE') severity = 0.56;
  else if (nitesukiActive) severity = 0.42;
  else if (hasDefenseGuidance) severity = 0.72;

  return {
    hasVerifiedCrisis,
    inCheck: inCheckNow,
    threatKind,
    severity,
  };
}


function pieceShortGlyph(type: BasePieceType, promoted: boolean): string {
  const entry = PIECE_KANJI[type];
  return promoted ? entry.promoted : entry.unpromoted;
}


function uniqueGlyphs(glyphs: string[], maxCount = 3): string[] {
  const out: string[] = [];
  for (let i = 0; i < glyphs.length && out.length < maxCount; i++) {
    const g = glyphs[i];
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}


/**
 * Continuous Nyugyoku likelihood factor in [0..1] with NO `< 22 points` dead zone.
 * Smoothly emits proportional progression signals as own King approaches & enters enemy camp.
 */
function computeContinuousNyugyokuLikelihood(
  nyu: NyugyokuProgress,
  ownKing: [number, number] | null,
  side: Side,
): number {
  if (!ownKing) return 0;
  const relRow = side === 'SENTE' ? ownKing[0] : 8 - ownKing[0];
  const ptRatio = clampNumber(nyu.points / Math.max(1, nyu.requiredPoints), 0, 1.2);
  const pieceRatio = clampNumber(nyu.piecesInEnemyCamp / 10, 0, 1);

  if (nyu.isKingEntered) {
    // Eliminates the < 22 dead zone: even at 10-21 pts emits smooth proportional progression!
    const baseEntry = 0.28 + ptRatio * 0.44 + pieceRatio * 0.2;
    const finishRamp =
      nyu.points >= 22
        ? clampNumber((nyu.points - 21) / Math.max(1, nyu.requiredPoints - 21), 0, 1) * 0.22
        : 0;
    return clampNumber(baseEntry + finishRamp, 0.25, 1.0);
  }

  // Approaching enemy camp (4th or 5th rank)
  if (relRow === 3) {
    return clampNumber(0.12 + ptRatio * 0.34 + pieceRatio * 0.14, 0, 0.56);
  }
  if (relRow === 4 && nyu.points >= 12) {
    return clampNumber((ptRatio - 0.3) * 0.38 + pieceRatio * 0.1, 0, 0.34);
  }
  return 0;
}


export interface NyugyokuProgress {
  isKingEntered: boolean;
  piecesInEnemyCamp: number;
  points: number;
  requiredPoints: number;
}


/**
 * Computes official 27-point Nyugyoku progress (`enemyCampAndHandBig*5 + small*1`,
 * 10 pieces in enemy 3-rank camp + 28 pts Sente / 27 pts Gote) matching `shogiEngine.ts`.
 */
export function computeNyugyokuProgress(
  board: Board,
  hands: Hands,
  side: Side,
  ownKing: [number, number] | null = findKing(board, side),
): NyugyokuProgress {
  const isKingEntered = Boolean(
    ownKing !== null &&
      (side === 'SENTE' ? ownKing[0] <= 2 : ownKing[0] >= 6),
  );
  let piecesInEnemyCamp = 0;
  let points = 0;
  const rStart = side === 'SENTE' ? 0 : 6;
  const rEnd = side === 'SENTE' ? 2 : 8;
  for (let r = rStart; r <= rEnd; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side || p.type === 'K') continue;
      piecesInEnemyCamp += 1;
      points += p.type === 'R' || p.type === 'B' ? 5 : 1;
    }
  }
  for (let i = 0; i < HAND_ORDER.length; i++) {
    const hType = HAND_ORDER[i];
    const cnt = hands[side][hType];
    if (cnt > 0) {
      points += cnt * (hType === 'R' || hType === 'B' ? 5 : 1);
    }
  }
  const requiredPoints = side === 'SENTE' ? 28 : 27;
  return {isKingEntered, piecesInEnemyCamp, points, requiredPoints};
}


const lastBreakthroughColCache: Record<Side, {col: number; ply: number}> = {
  SENTE: {col: -1, ply: -1},
  GOTE: {col: -1, ply: -1},
};


const lastAllOutModeCache: Record<Side, boolean> = {
  SENTE: false,
  GOTE: false,
};


function formatShogiFilesRange(files: number[]): string {
  const uniq = Array.from(
    new Set(files.map((f) => Math.max(1, Math.min(9, Math.round(f))))),
  ).sort((a, b) => a - b);
  if (uniq.length === 0) return '中央';
  if (uniq.length === 1) return `${uniq[0]}筋`;
  if (uniq.length === 2) {
    // Always join two files with `・` (e.g. `5・7筋`, NEVER `5〜7筋`!)
    return `${uniq[0]}・${uniq[1]}筋`;
  }
  let contiguous = true;
  for (let i = 1; i < uniq.length; i++) {
    if (uniq[i] !== uniq[i - 1] + 1) {
      contiguous = false;
      break;
    }
  }
  return contiguous
    ? `${uniq[0]}〜${uniq[uniq.length - 1]}筋`
    : `${uniq.join('・')}筋`;
}


/**
 * Counts direct attackers of `side` targeting `(targetR, targetC)`, split into
 * Major (`飛・龍・角・馬`) and Minor (`金・銀・桂・香・歩・成小駒`, excluding `玉`).
 * Zero heap allocations for fast use inside alpha-beta leaves.
 */
function countSquareAttackersByClass(
  board: Board,
  targetR: number,
  targetC: number,
  side: Side,
): {major: number; minor: number} {
  const backDir = side === 'SENTE' ? 1 : -1;
  let major = 0;
  let minor = 0;

  // 1. Unpromoted Pawn
  const pr = targetR + backDir;
  if (inBounds(pr, targetC)) {
    const p = board[pr][targetC];
    if (p && p.side === side && !p.promoted && p.type === 'P') minor += 1;
  }

  // 2. Unpromoted Knight
  const nr = targetR + 2 * backDir;
  if (inBounds(nr, targetC - 1)) {
    const p = board[nr][targetC - 1];
    if (p && p.side === side && !p.promoted && p.type === 'N') minor += 1;
  }
  if (inBounds(nr, targetC + 1)) {
    const p = board[nr][targetC + 1];
    if (p && p.side === side && !p.promoted && p.type === 'N') minor += 1;
  }

  // 3. Adjacent 8 squares (non-sliding attacks only; exclude K)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== side || p.type === 'K') continue;
      const fdr = -dr * backDir;
      const isOrtho = dr === 0 || dc === 0;
      const isDiag = !isOrtho;

      if (p.promoted) {
        if (p.type === 'R' && isDiag) major += 1;
        else if (p.type === 'B' && isOrtho) major += 1;
        else if (p.type !== 'R' && p.type !== 'B' && !(fdr === 1 && isDiag)) {
          minor += 1;
        }
      } else {
        if (p.type === 'G' && !(fdr === 1 && isDiag)) minor += 1;
        else if (p.type === 'S' && (fdr === -1 || (fdr === 1 && isDiag))) {
          minor += 1;
        }
      }
    }
  }

  // 4. Orthogonal sliding rays (Rook / Dragon = major, Lance = minor)
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === side) {
          if (p.type === 'R') major += 1;
          else if (!p.promoted && p.type === 'L' && dr === backDir && dc === 0) {
            minor += 1;
          }
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  // 5. Diagonal sliding rays (Bishop / Horse = major)
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DIRS[d][0];
    const dc = DIAG_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === side && p.type === 'B') major += 1;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  return {major, minor};
}


/**
 * Checks whether a Bishop / Horse at `(r, c)` aims diagonally through `(targetR, targetC)`:
 * returns `2` if unobstructed, `1` if blocked by only a single unpromoted pawn, else `0`.
 */
export function bishopDiagonalAimStrength(
  board: Board,
  r: number,
  c: number,
  targetR: number,
  targetC: number,
): 0 | 1 | 2 {
  const dr = targetR - r;
  const dc = targetC - c;
  if (dr === 0 || Math.abs(dr) !== Math.abs(dc)) return 0;
  const sr = dr > 0 ? 1 : -1;
  const sc = dc > 0 ? 1 : -1;
  let rr = r + sr;
  let cc = c + sc;
  let pawnBlockers = 0;
  while (rr !== targetR || cc !== targetC) {
    const p = board[rr][cc];
    if (p) {
      if (p.type === 'P' && !p.promoted && pawnBlockers === 0) {
        pawnBlockers += 1;
      } else {
        return 0;
      }
    }
    rr += sr;
    cc += sc;
  }
  return pawnBlockers === 0 ? 2 : 1;
}


/**
 * Own-King Defensive Critical Map (`自玉側の急所マップ`):
 * Mirrors the offensive critical-square map around own King's 8-square ring and
 * adjacent Gold/Silver castle guards, plus enemy long-range sliders (`R`/`+R`/`B`/`+B`/`L`)
 * aiming into own King's 3×3 zone.
 */
interface OwnKingDefensiveMap {
  threatenedRingCount: number;
  majorThreatRingCount: number;
  unpluggedWeakCount: number;
  pluggedThreatCount: number;
  doubleGuardedThreatCount: number;
  tripleGuardedThreatCount: number;
  unprotectedMajorThreatCount: number;
  threatenedGuardCount: number;
  reinforcedGuardCount: number;
  enemySlidersAimingAtZone: number;
  enemySliderSquares: [number, number][];
  threatenedRingSquares: [number, number][];
  mostThreatenedSquare: {row: number; col: number} | null;
  enemyStrongWithin2: number;
  enemyStrongWithin3: number;
  enemyCentroidR: number;
  enemyCentroidC: number;
}


export function analyzeOwnKingDefensiveMap(
  board: Board,
  side: Side,
  ownKing: [number, number] | null,
): OwnKingDefensiveMap {
  const result: OwnKingDefensiveMap = {
    threatenedRingCount: 0,
    majorThreatRingCount: 0,
    unpluggedWeakCount: 0,
    pluggedThreatCount: 0,
    doubleGuardedThreatCount: 0,
    tripleGuardedThreatCount: 0,
    unprotectedMajorThreatCount: 0,
    threatenedGuardCount: 0,
    reinforcedGuardCount: 0,
    enemySlidersAimingAtZone: 0,
    enemySliderSquares: [],
    threatenedRingSquares: [],
    mostThreatenedSquare: null,
    enemyStrongWithin2: 0,
    enemyStrongWithin3: 0,
    enemyCentroidR: 0,
    enemyCentroidC: 0,
  };
  if (!ownKing) return result;

  const opp = oppositeSide(side);
  const [okr, okc] = ownKing;
  let bestDangerScore = 0;

  // 1. Inspect own King's 8-square ring + adjacent Gold/Silver guards
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = okr + dr;
      const cc = okc + dc;
      if (!inBounds(rr, cc)) continue;

      const enemyAtt = countSquareAttackersByClass(board, rr, cc, opp);
      const enemyTotal = enemyAtt.major + enemyAtt.minor;
      // Exclude own King itself when checking double-guard stability
      const ownDefNoKing = countSquareDefenders(board, rr, cc, side, okr, okc);

      const occ = board[rr][cc];
      const isOwnGuard = Boolean(
        occ &&
          occ.side === side &&
          (occ.type === 'G' ||
            occ.type === 'S' ||
            (occ.promoted && occ.type !== 'R' && occ.type !== 'B')),
      );

      if (enemyTotal > 0) {
        result.threatenedRingCount += 1;
        result.threatenedRingSquares.push([rr, cc]);
        if (enemyAtt.major > 0) {
          result.majorThreatRingCount += 1;
        }
        if (ownDefNoKing >= enemyTotal) {
          result.pluggedThreatCount += 1;
          if (ownDefNoKing >= 3) {
            result.tripleGuardedThreatCount += 1;
          } else if (ownDefNoKing >= 2) {
            result.doubleGuardedThreatCount += 1;
          }
        } else {
          result.unpluggedWeakCount += 1;
          if (enemyAtt.major > 0 && ownDefNoKing === 0) {
            result.unprotectedMajorThreatCount += 1;
          }
        }

        if (isOwnGuard) {
          result.threatenedGuardCount += 1;
          if (ownDefNoKing >= enemyTotal) {
            result.reinforcedGuardCount += 1;
          }
        }

        const dangerScore =
          enemyTotal * 3 +
          enemyAtt.major * 3 +
          (isOwnGuard ? 2 : 0) -
          ownDefNoKing * 2;
        if (dangerScore > bestDangerScore || !result.mostThreatenedSquare) {
          bestDangerScore = dangerScore;
          result.mostThreatenedSquare = {row: rr, col: cc};
        }
      }
    }
  }

  // 2. Scan nearby enemy strong pieces (within Chebyshev dist 2 & threatening camp dist 3) & enemy long-range sliders aiming into 3×3 zone
  const oppForwardDir = opp === 'SENTE' ? -1 : 1;
  const ownCampRowMin = side === 'SENTE' ? 6 : 0;
  const ownCampRowMax = side === 'SENTE' ? 8 : 2;
  let strongCount = 0;
  let strongWithin3Count = 0;
  let sumR = 0;
  let sumC = 0;

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== opp || p.type === 'K') continue;

      const cheb = Math.max(Math.abs(r - okr), Math.abs(c - okc));
      const isStrongPiece =
        p.type === 'G' ||
        p.type === 'S' ||
        p.type === 'R' ||
        p.type === 'B' ||
        p.promoted;
      if (cheb <= 2 && isStrongPiece) {
        strongCount += 1;
        strongWithin3Count += 1;
        sumR += r;
        sumC += c;
      } else if (
        cheb === 3 &&
        isStrongPiece &&
        r >= ownCampRowMin &&
        r <= ownCampRowMax
      ) {
        strongWithin3Count += 1;
      }

      // Check enemy long-range sliders (`R`/`+R`/`B`/`+B`/`L`) aiming into own King's 3×3 zone
      if (p.type === 'R') {
        if (majorGuardsKingVicinity(board, r, c, ownKing, ORTHO_DIRS)) {
          result.enemySlidersAimingAtZone += 1;
          result.enemySliderSquares.push([r, c]);
        }
      } else if (p.type === 'B') {
        if (majorGuardsKingVicinity(board, r, c, ownKing, DIAG_DIRS)) {
          result.enemySlidersAimingAtZone += 1;
          result.enemySliderSquares.push([r, c]);
        }
      } else if (p.type === 'L' && !p.promoted && Math.abs(c - okc) <= 1) {
        let rr = r + oppForwardDir;
        while (inBounds(rr, c)) {
          if (Math.max(Math.abs(rr - okr), Math.abs(c - okc)) <= 1) {
            result.enemySlidersAimingAtZone += 1;
            result.enemySliderSquares.push([r, c]);
            break;
          }
          if (board[rr][c] !== null) break;
          rr += oppForwardDir;
        }
      }
    }
  }

  result.enemyStrongWithin2 = strongCount;
  result.enemyStrongWithin3 = strongWithin3Count;
  if (strongCount > 0) {
    result.enemyCentroidR = sumR / strongCount;
    result.enemyCentroidC = sumC / strongCount;
  }

  return result;
}


/**
 * Checks whether a friendly Major piece (`R`/`+R`/`B`/`+B`) at `(r, c)` directly attacks
 * any square in `targetSquares` (e.g. own King's threatened ring squares or enemy sliders).
 */
function countMajorSquareCoverage(
  board: Board,
  r: number,
  c: number,
  type: 'R' | 'B',
  promoted: boolean,
  targetSquares: [number, number][],
): number {
  if (targetSquares.length === 0) return 0;
  let hits = 0;

  for (let i = 0; i < targetSquares.length; i++) {
    const [tr, tc] = targetSquares[i];
    if (tr === r && tc === c) continue;
    const dr = tr - r;
    const dc = tc - c;
    const absR = Math.abs(dr);
    const absC = Math.abs(dc);

    if (promoted) {
      if (type === 'R' && absR === 1 && absC === 1) {
        hits += 1;
        continue;
      }
      if (type === 'B' && absR + absC === 1) {
        hits += 1;
        continue;
      }
    }

    if (type === 'R') {
      if (dr !== 0 && dc !== 0) continue;
    } else {
      if (absR !== absC) continue;
    }

    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let rr = r + sr;
    let cc = c + sc;
    let clear = true;
    while (rr !== tr || cc !== tc) {
      if (board[rr][cc] !== null) {
        clear = false;
        break;
      }
      rr += sr;
      cc += sc;
    }
    if (clear) hits += 1;
  }

  return hits;
}


// ============================================================================
// ENGINE 1: UNIFIED 1-PLY PROMOTION & BREAKTHROUGH CRISIS SENSOR
// (`成り込み1手前・玉頭直通危機センサー` + `例外つき飛車先受け`)
// ============================================================================

export interface RookHeadPawnStrike {
  /** Enemy striking pawn on our 4th rank (row 5 Sente / row 3 Gote, e.g. △８六歩 / △２六歩). */
  pawnRow: number;
  pawnCol: number;
  /** Our 3rd-rank defense square (row 6 Sente / row 2 Gote, e.g. ▲８七歩 / ▲２七歩). */
  defenseRow: number;
  /** Unobstructed backing enemy Rook row on `pawnCol`. */
  rookRow: number;
  /** True when our own unpromoted Pawn currently stands on `(defenseRow, pawnCol)` (`▲同歩` eligible). */
  hasOwnPawnOnDefenseSquare: boolean;
  /** Friendly defenders covering `(defenseRow, pawnCol)` (excluding the pawn standing on it). */
  defenseSquareFriendlyDefenders: number;
  /** True when enemy promoting on `(defenseRow, pawnCol)` is NOT a free Tokin gift (Exception 2 false). */
  promotionIsDangerous: boolean;
  /** True when `|pawnCol - ownKing.col| <= 2`. */
  nearOwnKing: boolean;
}


export interface ImminentPromotionThreat {
  attackerRow: number;
  attackerCol: number;
  targetRow: number;
  targetCol: number;
  attackerType: BasePieceType;
  seeGain: number;
  nearOwnKing: boolean;
}


export interface ImminentCampCrisis {
  hasImminentCampPromotion: boolean;
  hasKingFlankPromotionCrisis: boolean;
  hasKingFlankMajorEntryCrisis: boolean;
  /** True when an enemy 4th-rank Pawn backed directly by an unobstructed enemy Rook threatens dangerous 1-ply promotion on ANY file 0..8. */
  hasRookBackedCampBreakCrisis: boolean;
  hasOpenEnemyRookNearKing: boolean;
  hasKingHeadInvasionHole: boolean;
  /** True when an enemy Gold or Silver within Chebyshev distance <= 2 of ownKing has a legal move next ply into ownKing's 8-ring (check or under-defended camp invasion). */
  hasEnemyCloseGeneralThreat: boolean;
  promotionThreats: ImminentPromotionThreat[];
  rookHeadStrikes: RookHeadPawnStrike[];
  rookBackedBreakCols: number[];
  primaryCrisisSquare: {row: number; col: number} | null;
  crisisCols: number[];
}


/**
 * Checks whether an unobstructed enemy Rook/Dragon sits directly behind `(pawnRow, col)`
 * along `-oppForwardDir` (e.g. Gote `８二飛` behind `８六歩`, or Sente `２八飛` behind `２四歩`).
 * Returns the Rook's row index, or `-1` if none.
 */
export function findBackingEnemyRookRow(
  board: Board,
  pawnRow: number,
  col: number,
  opp: Side,
): number {
  const oppBackDir = opp === 'SENTE' ? 1 : -1;
  let r = pawnRow + oppBackDir;
  while (inBounds(r, col)) {
    const p = board[r][col];
    if (p) {
      return p.side === opp && p.type === 'R' ? r : -1;
    }
    r += oppBackDir;
  }
  return -1;
}


/**
 * Checks whether `opp` has at least one backing attacker (`R`/`+R`/`B`/`+B`/`S`/`G`/`L`/promoted)
 * controlling `(targetR, targetC)` when passing through `(pawnRow, pawnCol)` (x-ray aware).
 */
function hasEnemyPromotionBacker(
  board: Board,
  targetR: number,
  targetC: number,
  pawnRow: number,
  pawnCol: number,
  opp: Side,
): boolean {
  return (
    countSquareDefenders(board, targetR, targetC, opp, pawnRow, pawnCol) >= 1
  );
}


/**
 * Engine 1 Core Sensor (`成り込み1手前・玉頭直通危機センサー`):
 * Detects 1-ply opponent promotion threats into our 3-rank camp with safe/positive SEE:
 *  - Enemy `PAWN` on our 4th rank (`row 5` Sente / `row 3` Gote, e.g. `34. △８六歩` -> `△８七歩成`)
 *    backed by enemy `ROOK`/`SILVER`/`GOLD`/`BISHOP` or landing on an undefended camp square;
 *  - Enemy `ROOK`/`BISHOP` with an unobstructed camp entry square near `ownKing` (`|col - ownKing.col| <= 2`);
 *  - Open enemy Rook files on our King's flank (`|col - ownKing.col| <= 1` with own pawn gone);
 *  - Rook-head pawn strikes (`△８六歩` backed by `△８二飛` vs `▲８七歩`) for textbook `▲同歩 → △同飛 → ▲受け歩打`.
 */
export function detectImminentCampCrisis(
  board: Board,
  side: Side,
  hands?: Hands | null,
): ImminentCampCrisis {
  const opp = oppositeSide(side);
  const ownKing = findKing(board, side);
  const isOwnKingEntered = Boolean(
    ownKing !== null &&
      (side === 'SENTE' ? ownKing[0] <= 2 : ownKing[0] >= 6),
  );
  const fourthRankRow = side === 'SENTE' ? 5 : 3;
  const campFrontRow = side === 'SENTE' ? 6 : 2;
  const campSecondRow = side === 'SENTE' ? 7 : 1;
  const okc = ownKing ? ownKing[1] : -9;
  const okr = ownKing ? ownKing[0] : -9;

  const promotionThreats: ImminentPromotionThreat[] = [];
  const rookHeadStrikes: RookHeadPawnStrike[] = [];
  const rookBackedBreakCols: number[] = [];
  const crisisColSet = new Set<number>();

  let hasImminentCampPromotion = false;
  let hasKingFlankPromotionCrisis = false;
  let hasKingFlankMajorEntryCrisis = false;
  let hasRookBackedCampBreakCrisis = false;
  let hasOpenEnemyRookNearKing = false;
  let hasKingHeadInvasionHole = false;
  let hasEnemyCloseGeneralThreat = false;
  let primaryCrisisSquare: {row: number; col: number} | null = null;
  let bestCrisisPrio = -1;

  const recordCrisisSquare = (r: number, c: number, prio: number) => {
    crisisColSet.add(c);
    if (prio > bestCrisisPrio || !primaryCrisisSquare) {
      bestCrisisPrio = prio;
      primaryCrisisSquare = {row: r, col: c};
    }
  };

  // 1. Scan enemy 4th-rank (`row 5` Sente / `row 3` Gote) AND 3rd-rank (`row 6` Sente / `row 2` Gote,
  //    e.g. `36. △８七歩打` -> `△８八歩成`) Pawns threatening 1-ply Tokin promotion on ANY file `0..8`.
  const pawnPromoPairs: [number, number][] = [
    [fourthRankRow, campFrontRow],
    [campFrontRow, campSecondRow],
  ];
  for (let pi = 0; pi < pawnPromoPairs.length; pi++) {
    const pawnRow = pawnPromoPairs[pi][0];
    const targetRow = pawnPromoPairs[pi][1];
    const inCampAlready = pawnRow === campFrontRow;

    for (let c = 0; c < 9; c++) {
      const ep = board[pawnRow][c];
      if (!ep || ep.side !== opp || ep.promoted || ep.type !== 'P') continue;

      const targetCell = board[targetRow][c];
      if (targetCell && targetCell.side === opp) continue; // Blocked by opponent's own piece

      const nearOwnKing =
        !isOwnKingEntered && ownKing !== null && Math.abs(c - okc) <= 2;
      const chebPawnToKing =
        ownKing !== null
          ? Math.max(Math.abs(pawnRow - okr), Math.abs(c - okc))
          : 9;
      const defCount = countSquareDefenders(board, targetRow, c, side);
      const backingRookRow = findBackingEnemyRookRow(board, pawnRow, c, opp);
      const hasBacker =
        backingRookRow !== -1 ||
        hasEnemyPromotionBacker(board, targetRow, c, pawnRow, c, opp);

      const promoMove: ShogiMove = {
        isDrop: false,
        fromRow: pawnRow,
        fromCol: c,
        toRow: targetRow,
        toCol: c,
        pieceType: 'P',
        promote: true,
        captured: targetCell,
      };
      const promoSee = evaluateMoveSEE(board, promoMove, opp);

      // Exception 2 check (Free Tokin Capture):
      // When target square is EMPTY (`targetCell === null`) AND we can recapture safely (`promoSee < 0`
      // and `defCount >= 2` with no Rook-promotion loss), opponent promoting is just a free pawn gift.
      // When already entrenched on our 3rd rank right beside our King (`inCampAlready && nearOwnKing`),
      // or when target holds our friendly piece/pawn (`▲８七歩`/`▲８八歩`/`▲２七歩`) OR `defCount === 0`
      // OR `promoSee > 0` OR backed by an unobstructed enemy Rook, promotion IS dangerous!
      const isFriendlyShieldOnTarget = Boolean(
        targetCell && targetCell.side === side,
      );
      const hasOwnPawnOnDefenseSquare = Boolean(
        targetCell &&
          targetCell.side === side &&
          targetCell.type === 'P' &&
          !targetCell.promoted,
      );
      const promotionIsDangerous =
        defCount === 0 ||
        promoSee > 0 ||
        (inCampAlready &&
          nearOwnKing &&
          (chebPawnToKing <= 1 || isFriendlyShieldOnTarget || promoSee >= 0)) ||
        (backingRookRow !== -1 &&
          (isFriendlyShieldOnTarget || defCount <= 1 || promoSee >= 0)) ||
        (hasBacker &&
          (promoSee >= 0 || isFriendlyShieldOnTarget || defCount <= 1)) ||
        (!inCampAlready && targetCell === null && defCount <= 1);

      if (backingRookRow !== -1 && promotionIsDangerous) {
        hasRookBackedCampBreakCrisis = true;
        if (!rookBackedBreakCols.includes(c)) {
          rookBackedBreakCols.push(c);
        }
        rookHeadStrikes.push({
          pawnRow,
          pawnCol: c,
          defenseRow: targetRow,
          rookRow: backingRookRow,
          hasOwnPawnOnDefenseSquare,
          defenseSquareFriendlyDefenders: defCount,
          promotionIsDangerous,
          nearOwnKing,
        });
      }

      if (promotionIsDangerous) {
        hasImminentCampPromotion = true;
        promotionThreats.push({
          attackerRow: pawnRow,
          attackerCol: c,
          targetRow,
          targetCol: c,
          attackerType: 'P',
          seeGain: Math.max(0, promoSee),
          nearOwnKing,
        });
        if (nearOwnKing) {
          hasKingFlankPromotionCrisis = true;
          const prio =
            (inCampAlready ? 96 : backingRookRow !== -1 ? 90 : 70) +
            (Math.abs(c - okc) <= 1 ? 15 : 0) +
            (defCount <= 1 ? 15 : 0);
          recordCrisisSquare(targetRow, c, prio);
        }
      }
    }
  }

  // 2. Scan enemy Rooks & Bishops for open files and unobstructed 1-ply camp promotion entries near ownKing
  const campRows = side === 'SENTE' ? [6, 7, 8] : [0, 1, 2];
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const ep = row[c];
      if (!ep || ep.side !== opp) continue;

      if (ep.type === 'R' && ownKing !== null && !isOwnKingEntered) {
        if (Math.abs(c - okc) <= 1 && !hasOwnPawnOnCol(board, c, side)) {
          hasOpenEnemyRookNearKing = true;
          recordCrisisSquare(campFrontRow, c, 85);
        }

        // Group ③.2b: Pawn-buffered vertical Rook files (enemy Rook behind 1 advancing pawn into our camp)
        const oppFwdR = opp === 'SENTE' ? -1 : 1;
        let scanR = r + oppFwdR;
        let oppPawnsBetween = 0;
        let ownPawnsBetween = 0;
        let nonPawnBlocker = false;
        let bufferPawnRow = -1;
        while (inBounds(scanR, c)) {
          const scanRel = side === 'SENTE' ? scanR : 8 - scanR;
          const occ = board[scanR][c];
          if (occ) {
            if (occ.type === 'P' && !occ.promoted) {
              if (occ.side === opp) {
                oppPawnsBetween += 1;
                bufferPawnRow = scanR;
              } else {
                ownPawnsBetween += 1;
              }
            } else if (scanRel < 6) {
              nonPawnBlocker = true;
              break;
            } else {
              break;
            }
          }
          if (scanRel >= 6) break;
          scanR += oppFwdR;
        }
        if (
          !nonPawnBlocker &&
          oppPawnsBetween === 1 &&
          ownPawnsBetween <= 1 &&
          bufferPawnRow !== -1
        ) {
          const bufRel = side === 'SENTE' ? bufferPawnRow : 8 - bufferPawnRow;
          if (bufRel >= 4 || Math.abs(c - okc) <= 2) {
            if (Math.abs(c - okc) <= 1) {
              hasOpenEnemyRookNearKing = true;
            }
            if (bufRel >= 4) {
              hasRookBackedCampBreakCrisis = true;
              if (!rookBackedBreakCols.includes(c)) {
                rookBackedBreakCols.push(c);
              }
            }
            if (Math.abs(c - okc) <= 2 || bufRel >= 5) {
              recordCrisisSquare(campFrontRow, c, 82);
            }
          }
        }

        // Group ③.2b: Horizontal Rook/Dragon rays across camp / front battle ranks (e.g. `32. △５五飛` vs `８五歩`)
        const rookRankInFrontZone = side === 'SENTE' ? r >= 4 : r <= 4;
        if (rookRankInFrontZone) {
          for (let dIdx = 0; dIdx < 2; dIdx++) {
            const dc = dIdx === 0 ? -1 : 1;
            let nc = c + dc;
            while (inBounds(r, nc)) {
              const occ = board[r][nc];
              if (occ) {
                if (occ.side === side && occ.type !== 'K') {
                  const latCap: ShogiMove = {
                    isDrop: false,
                    fromRow: r,
                    fromCol: c,
                    toRow: r,
                    toCol: nc,
                    pieceType: 'R',
                    promote: !ep.promoted && isInPromotionZone(r, opp),
                    captured: occ,
                  };
                  const latSee = evaluateMoveSEE(board, latCap, opp);
                  const targetUndef = !isSquareAttackedBy(board, r, nc, side);
                  const nearKingLat = Math.abs(nc - okc) <= 2;
                  const inOurCampLat =
                    r === campRows[0] || r === campRows[1] || r === campRows[2];
                  if (latSee >= 0 || (targetUndef && (inOurCampLat || nearKingLat))) {
                    hasImminentCampPromotion = true;
                    if (nearKingLat || inOurCampLat) {
                      hasKingFlankMajorEntryCrisis = true;
                      hasKingFlankPromotionCrisis = true;
                    }
                    promotionThreats.push({
                      attackerRow: r,
                      attackerCol: c,
                      targetRow: r,
                      targetCol: nc,
                      attackerType: 'R',
                      seeGain: Math.max(0, latSee),
                      nearOwnKing: nearKingLat,
                    });
                    recordCrisisSquare(r, nc, nearKingLat ? 88 : 80);
                  }
                }
                break;
              }
              nc += dc;
            }
          }
        }
      }

      if (ep.promoted || (ep.type !== 'R' && ep.type !== 'B')) continue;
      if (ownKing === null || isOwnKingEntered) continue;

      const dirs = ep.type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
      for (let d = 0; d < 4; d++) {
        const dr = dirs[d][0];
        const dc = dirs[d][1];
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const occ = board[nr][nc];
          if (occ && occ.side === opp) break;

          const inOurCamp =
            nr === campRows[0] || nr === campRows[1] || nr === campRows[2];
          const isCampCorner =
            nr === (side === 'SENTE' ? 8 : 0) && (nc === 0 || nc === 8);
          const isNearKing = Math.abs(nc - okc) <= 2;
          if (inOurCamp && (isNearKing || isCampCorner)) {
            const majorPromoMove: ShogiMove = {
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: nr,
              toCol: nc,
              pieceType: ep.type,
              promote: true,
              captured: occ,
            };
            const mSee = evaluateMoveSEE(board, majorPromoMove, opp);
            if (mSee >= 0) {
              hasImminentCampPromotion = true;
              if (isNearKing) {
                hasKingFlankMajorEntryCrisis = true;
                hasKingFlankPromotionCrisis = true;
              }
              promotionThreats.push({
                attackerRow: r,
                attackerCol: c,
                targetRow: nr,
                targetCol: nc,
                attackerType: ep.type,
                seeGain: mSee,
                nearOwnKing: isNearKing,
              });
              const dK = Math.max(Math.abs(nr - okr), Math.abs(nc - okc));
              recordCrisisSquare(
                nr,
                nc,
                isCampCorner ? 84 : 80 + (dK <= 2 ? 12 : 0),
              );
              if (!occ) break; // One verified camp entry along this ray is sufficient
            }
          }
          if (occ) break;
          nr += dr;
          nc += dc;
        }
      }
    }
  }

  // 2b. Scan enemy unpromoted Lances (`香車`) close to our camp (`row >= 4` sente / `row <= 4` gote,
  //     especially within file distance `<= 2` of `ownKing` or aimed straight at `ownKing`'s file)
  //     threatening 1-ply promotion (`香成`) or direct check (`王手`) — e.g. `２六香` -> `２七香成 [王手]`.
  if (ownKing !== null && !isOwnKingEntered) {
    const oppLanceDir = opp === 'SENTE' ? -1 : 1;
    for (let r = 0; r < 9; r++) {
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        const ep = row[c];
        if (!ep || ep.side !== opp || ep.promoted || ep.type !== 'L') continue;

        const closeToCamp = side === 'SENTE' ? r >= 4 : r <= 4;
        const nearKingFile = Math.abs(c - okc) <= 2;
        if (!closeToCamp && !nearKingFile) continue;

        let nr = r + oppLanceDir;
        while (inBounds(nr, c)) {
          const occ = board[nr][c];
          if (occ && occ.side === opp) break;

          const inOurCamp =
            nr === campRows[0] || nr === campRows[1] || nr === campRows[2];
          const isDirectKingFile =
            c === okc && (occ === null || occ.side === side);
          const isAdjToKing =
            Math.max(Math.abs(nr - okr), Math.abs(c - okc)) <= 1;

          // After promoting to `成香` (moves like Gold), check if `(nr, c)` gives direct check to `ownKing`
          const fdrToKing = (okr - nr) * oppLanceDir;
          const promoAttacksKing =
            isAdjToKing && !(fdrToKing === -1 && Math.abs(c - okc) === 1);
          let directFileCheck = false;
          if (isDirectKingFile) {
            if (occ?.side === side && occ.type === 'K') {
              directFileCheck = true;
            } else if (!occ && (nr - okr) * oppLanceDir < 0) {
              let clearToKing = true;
              for (
                let kr = nr + oppLanceDir;
                kr !== okr;
                kr += oppLanceDir
              ) {
                if (!inBounds(kr, c) || board[kr][c] !== null) {
                  clearToKing = false;
                  break;
                }
              }
              directFileCheck = clearToKing;
            }
          }

          if (inOurCamp && (nearKingFile || isDirectKingFile)) {
            const lancePromoMove: ShogiMove = {
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: nr,
              toCol: c,
              pieceType: 'L',
              promote: true,
              captured: occ,
            };
            const lSee = evaluateMoveSEE(board, lancePromoMove, opp);
            const targetDefCount = countSquareDefenders(
              board,
              nr,
              c,
              side,
              okr,
              okc,
            );
            const givesCheckNextPly = promoAttacksKing || directFileCheck;
            const isDangerousLance =
              (closeToCamp &&
                (givesCheckNextPly ||
                  lSee >= -FREE_PAWN_SEE_THRESHOLD ||
                  targetDefCount <= 1 ||
                  (occ !== null && occ.side === side))) ||
              (givesCheckNextPly &&
                nearKingFile &&
                lSee >= -Math.round(CAP_LANCE * 0.5)) ||
              (occ?.side === side && occ.type === 'K');

            if (isDangerousLance) {
              hasImminentCampPromotion = true;
              hasKingFlankPromotionCrisis = true;
              promotionThreats.push({
                attackerRow: r,
                attackerCol: c,
                targetRow: nr,
                targetCol: c,
                attackerType: 'L',
                seeGain: Math.max(0, lSee),
                nearOwnKing: true,
              });
              const dK = Math.max(Math.abs(nr - okr), Math.abs(c - okc));
              const prio =
                (givesCheckNextPly ? 99 : 84) +
                (dK <= 1 ? 14 : dK === 2 ? 8 : 0) +
                (c === okc ? 10 : 0);
              recordCrisisSquare(nr, c, prio);
              if (givesCheckNextPly || !occ) break;
            }
          } else if (
            c === okc &&
            nr === okr &&
            occ?.side === side &&
            occ.type === 'K'
          ) {
            hasEnemyCloseGeneralThreat = true;
            recordCrisisSquare(nr, c, 96);
          }

          if (occ) break;
          nr += oppLanceDir;
        }
      }
    }
  }

  // 3. Detect open rank-5 King-head invasion hole when enemy has hand S/G/N or poised invader
  if (ownKing !== null && !isOwnKingEntered) {
    const oppHand = hands ? hands[opp] : null;
    const hasHandInvader = Boolean(
      oppHand && (oppHand.S > 0 || oppHand.G > 0 || oppHand.N > 0),
    );
    if (hasHandInvader) {
      const cMin = Math.max(0, okc - 2);
      const cMax = Math.min(8, okc + 2);
      for (let c = cMin; c <= cMax; c++) {
        const p5 = board[4][c];
        if (p5 && p5.side === opp && p5.type === 'P' && !p5.promoted) {
          const ourCampSq = board[campFrontRow][c];
          if (
            !hasOwnPawnOnCol(board, c, side) &&
            ourCampSq === null &&
            countSquareDefenders(board, campFrontRow, c, side, okr, okc) <= 1
          ) {
            hasKingHeadInvasionHole = true;
            crisisColSet.add(c);
          }
        }
      }
    }

    // 4. Fix 3.2 — Enemy Gold / Silver within Chebyshev distance <= 2 of ownKing threatening
    //    a direct checking or under-defended camp invasion next ply (e.g. `62. △５六銀 → 64. △６七銀不成 [王手]`)
    const oppStepDir = opp === 'SENTE' ? 1 : -1;
    const dummyHands: Hands = hands ?? {
      SENTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
      GOTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
    };
    const rMinG = Math.max(0, okr - 2);
    const rMaxG = Math.min(8, okr + 2);
    const cMinG = Math.max(0, okc - 2);
    const cMaxG = Math.min(8, okc + 2);
    for (let r = rMinG; r <= rMaxG; r++) {
      const row = board[r];
      for (let c = cMinG; c <= cMaxG; c++) {
        const ep = row[c];
        if (!ep || ep.side !== opp) continue;
        // Group ③.2a: Include promoted small pieces (`と金`・`成銀`・`成桂`・`成香`) as well as G/S!
        const isPromotedMinor =
          ep.promoted && ep.type !== 'R' && ep.type !== 'B' && ep.type !== 'K';
        const isUnpromotedGS = !ep.promoted && (ep.type === 'G' || ep.type === 'S');
        if (!isPromotedMinor && !isUnpromotedGS) continue;
        const deltas =
          !ep.promoted && ep.type === 'S'
            ? SILVER_STEP_DELTAS
            : GOLD_STEP_DELTAS;
        for (let di = 0; di < deltas.length; di++) {
          const tr = r + deltas[di][0] * oppStepDir;
          const tc = c + deltas[di][1];
          if (!inBounds(tr, tc)) continue;
          if (Math.max(Math.abs(tr - okr), Math.abs(tc - okc)) !== 1) continue;
          const occ = board[tr][tc];
          if (occ && occ.side === opp) continue;

          const canPromo =
            !ep.promoted &&
            ep.type === 'S' &&
            (isInPromotionZone(r, opp) || isInPromotionZone(tr, opp));
          const promoVariants: boolean[] = canPromo ? [false, true] : [false];
          const targetDefCount = countSquareDefenders(
            board,
            tr,
            tc,
            side,
            okr,
            okc,
          );

          for (let vi = 0; vi < promoVariants.length; vi++) {
            const promoFlag = promoVariants[vi];
            const testMove: ShogiMove = {
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: ep.type,
              promote: promoFlag,
              captured: occ,
            };
            const {board: afterInv} = applyMoveRaw(
              board,
              dummyHands,
              testMove,
              opp,
            );
            if (isInCheck(afterInv, opp)) {
              break;
            }
            const givesCheck = isInCheck(afterInv, side);
            const invSee = evaluateMoveSEE(board, testMove, opp);
            const isThreateningInvasion =
              (givesCheck && invSee >= -Math.round(CAP_PAWN * 1.6)) ||
              ((targetDefCount <= 1 || occ !== null || promoFlag) &&
                invSee >= -FREE_PAWN_SEE_THRESHOLD);
            if (isThreateningInvasion) {
              hasEnemyCloseGeneralThreat = true;
              if (promoFlag && invSee >= 0) {
                hasImminentCampPromotion = true;
                promotionThreats.push({
                  attackerRow: r,
                  attackerCol: c,
                  targetRow: tr,
                  targetCol: tc,
                  attackerType: ep.type,
                  seeGain: invSee,
                  nearOwnKing: true,
                });
              }
              recordCrisisSquare(tr, tc, givesCheck ? 98 : 84);
              if (givesCheck) break;
            }
          }
        }
      }
    }
  }

  return {
    hasImminentCampPromotion,
    hasKingFlankPromotionCrisis,
    hasKingFlankMajorEntryCrisis,
    hasRookBackedCampBreakCrisis,
    hasOpenEnemyRookNearKing,
    hasKingHeadInvasionHole,
    hasEnemyCloseGeneralThreat,
    promotionThreats,
    rookHeadStrikes,
    rookBackedBreakCols,
    primaryCrisisSquare,
    crisisCols: Array.from(crisisColSet),
  };
}


/**
 * Engine 1 Exception 3 (`△同飛の横利き狙いチェック`):
 * Simulates `▲同歩` (capturing `strike`'s pawn at `(pawnRow, pawnCol)`) followed by
 * `△同飛` (enemy Rook capturing back at `(pawnRow, pawnCol)`). Returns `true` if the
 * enemy Rook on `(pawnRow, pawnCol)` immediately threatens another friendly Major/Gold/Silver
 * laterally along `pawnRow` with `SEE >= 360`!
 */
function hasLateralRookRaidAfterSamePawnCapture(
  board: Board,
  hands: Hands,
  strike: RookHeadPawnStrike,
  side: Side,
): boolean {
  const opp = oppositeSide(side);
  const {pawnRow, pawnCol, defenseRow, rookRow} = strike;
  const ourPawn = board[defenseRow]?.[pawnCol];
  const oppPawn = board[pawnRow]?.[pawnCol];
  const oppRook = board[rookRow]?.[pawnCol];
  if (
    !ourPawn ||
    ourPawn.side !== side ||
    ourPawn.type !== 'P' ||
    ourPawn.promoted ||
    !oppPawn ||
    oppPawn.side !== opp ||
    !oppRook ||
    oppRook.side !== opp ||
    oppRook.type !== 'R'
  ) {
    return false;
  }

  const capPawnMove: ShogiMove = {
    isDrop: false,
    fromRow: defenseRow,
    fromCol: pawnCol,
    toRow: pawnRow,
    toCol: pawnCol,
    pieceType: 'P',
    promote: false,
    captured: oppPawn,
  };
  const {board: b1, hands: h1} = applyMoveRaw(board, hands, capPawnMove, side);
  if (isInCheck(b1, side)) return true;

  const rookRecapMove: ShogiMove = {
    isDrop: false,
    fromRow: rookRow,
    fromCol: pawnCol,
    toRow: pawnRow,
    toCol: pawnCol,
    pieceType: 'R',
    promote: isInPromotionZone(pawnRow, opp),
    captured: b1[pawnRow][pawnCol],
  };
  // If opponent's Rook cannot profitably recapture (e.g. `７八玉` defends `８七`), there is no Rook raid!
  if (evaluateMoveSEE(b1, rookRecapMove, opp) < -Math.round(CAP_PAWN * 1.2)) {
    return false;
  }
  const {board: b2} = applyMoveRaw(b1, h1, rookRecapMove, opp);
  if (isInCheck(b2, opp)) return false;

  // Scan laterally left & right along `pawnRow` from `(pawnRow, pawnCol)`
  for (let dIdx = 0; dIdx < 2; dIdx++) {
    const dc = dIdx === 0 ? -1 : 1;
    let cc = pawnCol + dc;
    while (inBounds(pawnRow, cc)) {
      const occ = b2[pawnRow][cc];
      if (occ) {
        if (occ.side === side && isHighValueThreatPiece(occ.type, occ.promoted)) {
          const latCap: ShogiMove = {
            isDrop: false,
            fromRow: pawnRow,
            fromCol: pawnCol,
            toRow: pawnRow,
            toCol: cc,
            pieceType: 'R',
            promote: false,
            captured: occ,
          };
          if (evaluateMoveSEE(b2, latCap, opp) >= MINOR_KL_HANG_THRESHOLD) {
            return true;
          }
        }
        break;
      }
      cc += dc;
    }
  }
  return false;
}


/**
 * Engine 1 Unified Self-Opening Prevention (`玉頭自爆歩の統一防止`, `-80`):
 * Replaces the fragmented 3-condition castle-head pawn push checks with ONE sensor-backed check:
 * penalizes non-capture pawn pushes on our castled King's flank (`|col - ownKing.col| <= 2`)
 * that newly create an imminent enemy Rook-file opening, 1-ply Tokin threat, or hand-Silver/Gold
 * invasion hole on our King's head!
 */
export function evaluateSelfOpeningCampCrisisPenalty(
  boardBefore: Board,
  boardAfter: Board | null,
  hands: Hands | null,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  phase: number,
  crisisBefore: ImminentCampCrisis | null,
  inCheckNow: boolean,
): number {
  if (
    phase >= 0.68 ||
    inCheckNow ||
    !ownKing ||
    move.isDrop ||
    move.captured !== null ||
    move.promote ||
    move.pieceType !== 'P' ||
    move.fromRow === undefined ||
    move.fromCol === undefined
  ) {
    return 0;
  }

  const [okr, okc] = ownKing;
  const ownKingRel = side === 'SENTE' ? okr : 8 - okr;
  if (ownKingRel < 7 || okc === 4) return 0;

  const col = move.toCol;
  if (Math.abs(col - okc) > 2) return 0;

  const isRank4Push =
    side === 'SENTE'
      ? move.fromRow === 6 && move.toRow === 5
      : move.fromRow === 2 && move.toRow === 3;
  const isRank5Push =
    side === 'SENTE'
      ? move.fromRow === 5 && move.toRow === 4
      : move.fromRow === 3 && move.toRow === 4;
  if (!isRank4Push && !isRank5Push) return 0;

  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const oppForwardDir = -forwardDir;

  // Exempt if pawn is already under attack or our own Rook sits on `col` launching a counter-break
  if (isSquareAttackedBy(boardBefore, move.fromRow, col, opp)) return 0;
  for (let rr = 0; rr < 9; rr++) {
    const fp = boardBefore[rr][col];
    if (fp && fp.side === side && fp.type === 'R') return 0;
  }

  // 1. Sensor check: did pushing this pawn newly create a King-flank 1-ply promotion / Rook-head crisis?
  if (boardAfter !== null) {
    const crisisAfter = detectImminentCampCrisis(boardAfter, side, hands);
    const createdNewFlankPromo =
      crisisAfter.hasKingFlankPromotionCrisis &&
      !(crisisBefore?.hasKingFlankPromotionCrisis ?? false);
    const createdNewHeadHole =
      crisisAfter.hasKingHeadInvasionHole &&
      !(crisisBefore?.hasKingHeadInvasionHole ?? false);
    if (createdNewFlankPromo || createdNewHeadHole) {
      return -80;
    }
  }

  // 2. Unified facing-pawn & enemy-aim check (covers Rook-file self-break, rank-5 hand-Silver/Gold
  //    invasion hole, and rank-4 weakening under enemy Rook/Bishop/Silver aim in one pass)
  const faceRow = move.toRow + forwardDir;
  const facePiece = inBounds(faceRow, col) ? boardBefore[faceRow][col] : null;
  const hasFacingEnemyPawn = Boolean(
    facePiece &&
      facePiece.side === opp &&
      facePiece.type === 'P' &&
      !facePiece.promoted,
  );
  const strikeR2 = move.toRow + 2 * forwardDir;
  const p2 = inBounds(strikeR2, col) ? boardBefore[strikeR2][col] : null;
  const hasReadyStrikePawn = Boolean(
    hasFacingEnemyPawn ||
      (isRank4Push &&
        p2 &&
        p2.side === opp &&
        p2.type === 'P' &&
        !p2.promoted),
  );
  if (!hasReadyStrikePawn) return 0;

  let enemyRookThreat = false;
  let poisedInvader = false;
  let enemyPressure = 0;

  for (let r = 0; r < 9; r++) {
    const row = boardBefore[r];
    for (let c = 0; c < 9; c++) {
      const ep = row[c];
      if (!ep || ep.side !== opp) continue;
      if (ep.type === 'R') {
        if (
          c === col ||
          (Math.abs(c - col) === 1 &&
            (isPieceAtSquareAttackingTarget(boardBefore, r, c, move.toRow, col) ||
              isPieceAtSquareAttackingTarget(boardBefore, r, c, move.fromRow, col) ||
              isPieceAtSquareAttackingTarget(boardBefore, r, c, faceRow, col)))
        ) {
          enemyRookThreat = true;
          enemyPressure += 2;
        }
      } else if (ep.type === 'B') {
        if (
          bishopDiagonalAimStrength(boardBefore, r, c, move.toRow, col) > 0 ||
          bishopDiagonalAimStrength(boardBefore, r, c, move.fromRow, col) > 0 ||
          (inBounds(faceRow, col) &&
            bishopDiagonalAimStrength(boardBefore, r, c, faceRow, col) > 0)
        ) {
          poisedInvader = true;
          enemyPressure += 2;
        } else if (
          Math.abs(c - col) <= 2 &&
          (side === 'SENTE' ? r <= 4 : r >= 4)
        ) {
          enemyPressure += 1;
        }
      } else if (ep.type === 'S' && !ep.promoted) {
        if (
          Math.abs(c - col) <= 1 &&
          Math.abs(r - faceRow) <= 2 &&
          (opp === 'SENTE' ? r >= move.toRow : r <= move.toRow)
        ) {
          poisedInvader = true;
          enemyPressure += 1;
        }
      } else if (ep.type === 'N' && !ep.promoted) {
        const leapR = r + 2 * oppForwardDir;
        if (
          Math.abs(c - col) === 1 &&
          (leapR === move.toRow || leapR === move.fromRow)
        ) {
          poisedInvader = true;
          enemyPressure += 1;
        }
      }
    }
  }

  // Case A: Facing enemy pawn directly into enemy Rook file or rank-5 invasion hole
  if (hasFacingEnemyPawn) {
    if (enemyRookThreat) return -80;
    const oppHand = hands ? hands[opp] : null;
    const enemyHasInvasionHand = Boolean(
      oppHand && (oppHand.S > 0 || oppHand.G > 0 || oppHand.N > 0),
    );
    if (faceRow === 4 && (enemyHasInvasionHand || poisedInvader)) {
      return -80;
    }
  }

  // Case B: Rank-4 castle-head push where enemy pressure exceeds local defenders
  if (isRank4Push && phase < 0.6 && enemyPressure > 0) {
    const ownDefTo = countSquareDefenders(
      boardBefore,
      move.toRow,
      col,
      side,
      move.fromRow,
      col,
    );
    const ownDefFrom = countSquareDefenders(
      boardBefore,
      move.fromRow,
      col,
      side,
      move.fromRow,
      col,
    );
    if (enemyPressure > ownDefTo || enemyPressure > ownDefFrom) {
      return -80;
    }
  }

  return 0;
}


/**
 * Part 1 of `玉司令・駒連携` (`king_commander`):
 * Evaluates own King safety, Engine 1's 1-Ply Imminent Camp Crisis Sensor,
 * own-King defensive critical map, the 4 board-reality Middlegame -> Endgame
 * convergence signals (`endgameReadiness`), and the All-9-File Middlegame Breakthrough
 * Potential Scorer to produce a Shogi-idiomatic strategic directive
 * (`自玉防衛` / `囲い固め` / `主戦場突破` / `総攻撃`).
 */
export function computeKingCommanderDirective(
  board: Board,
  hands: Hands,
  side: Side,
  plyCount = 40,
  opts?: KingCommanderDirectiveOptions,
): KingCommanderDirective {
  const opp = oppositeSide(side);
  const ownKing = findKing(board, side);
  const oppKing = findKing(board, opp);
  const inCheckNow = isInCheck(board, side);
  const oppInCheckNow = isInCheck(board, opp);
  const ownForwardDir = side === 'SENTE' ? -1 : 1;
  const oppForwardDir = opp === 'SENTE' ? -1 : 1;
  const updateHysteresis = opts?.updateHysteresis !== false;

  // Reset battlefront continuity cache cleanly at game start (ply <= 2) or backward review
  if (updateHysteresis) {
    if (plyCount <= 2) {
      lastBreakthroughColCache.SENTE = {col: -1, ply: -1};
      lastBreakthroughColCache.GOTE = {col: -1, ply: -1};
      lastAllOutModeCache.SENTE = false;
      lastAllOutModeCache.GOTE = false;
    } else if (plyCount < lastBreakthroughColCache[side].ply) {
      lastBreakthroughColCache[side] = {col: -1, ply: -1};
      lastAllOutModeCache[side] = false;
    }
  }

  // 1. Inspect own King guard density & Own-King Defensive Critical Map (`自玉側の急所マップ`)
  let adjacentGuardCount = 0;
  if (ownKing) {
    const [okr, okc] = ownKing;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = okr + dr;
        const cc = okc + dc;
        if (!inBounds(rr, cc)) continue;
        const p = board[rr][cc];
        if (
          p &&
          p.side === side &&
          (p.type === 'G' ||
            p.type === 'S' ||
            (p.promoted && p.type !== 'R' && p.type !== 'B'))
        ) {
          adjacentGuardCount += 1;
        }
      }
    }
  }
  const defMap = analyzeOwnKingDefensiveMap(board, side, ownKing);
  const enemyRingAttackCount = defMap.threatenedRingCount;
  const enemyNearOwnKing = countEnemyPiecesNearKing(board, side, ownKing);
  const ownSafety = computeKingSafetyScore(board, side, ownKing);
  const oppSafety = computeKingSafetyScore(board, opp, oppKing);
  const oppHandThreat = computeHandClosePower(hands[opp]);

  // 2. Single-pass board scan for Endgame Readiness (4 signals), Rooks, Supporting Firepower & Infiltration
  let oppAdjGuards = 0;
  let ownAttackersNearOpp = 0;
  let ownAttackersWithin2OfOpp = 0;
  let hasOwnPromotedMajor = false;
  let infiltratedMinorCount = 0;
  let oppHasPromotedMajor = false;
  let oppHasPromotedMajorInOwnCamp = false;
  let enemyAttackersNearOwnCount = 0;
  let hasOpenRookFileClash = false;

  const ownRookPositions: {row: number; col: number; promoted: boolean}[] = [];
  const hasOwnRookOnCol = new Uint8Array(9);
  const hasOwnInfiltratedOnCol = new Uint8Array(9);
  const supportingAttackers: {row: number; col: number}[] = [];
  const ownCloseAttackGlyphs: string[] = [];
  const ownIdleGlyphs: string[] = [];
  const ownDefenseGlyphs: string[] = [];
  const ownCampGlyphs: string[] = [];

  if (oppKing) {
    const [ekr, ekc] = oppKing;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = ekr + dr;
        const cc = ekc + dc;
        if (!inBounds(rr, cc)) continue;
        const p = board[rr][cc];
        if (
          p &&
          p.side === opp &&
          (p.type === 'G' ||
            p.type === 'S' ||
            (p.promoted && p.type !== 'R' && p.type !== 'B'))
        ) {
          oppAdjGuards += 1;
        }
      }
    }
  }

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.type === 'K') continue;

      if (p.side === side) {
        const relRow = side === 'SENTE' ? r : 8 - r;
        if (p.type === 'R') {
          ownRookPositions.push({row: r, col: c, promoted: p.promoted});
          hasOwnRookOnCol[c] = 1;
          if (p.promoted) {
            hasOwnPromotedMajor = true;
            supportingAttackers.push({row: r, col: c});
          } else if (
            r === (side === 'SENTE' ? 7 : 1) &&
            c === (side === 'SENTE' ? 7 : 1) &&
            hasBlockingOwnPawnAheadOnCol(board, r, c, side)
          ) {
            ownIdleGlyphs.push('飛');
          }
        } else if (p.type === 'B') {
          if (p.promoted) hasOwnPromotedMajor = true;
          else if (isInitialSquareBishop(r, c, side)) {
            if (countBishopActiveForwardTargets(board, r, c, side) <= 2) {
              ownIdleGlyphs.push('角');
            }
          }
          supportingAttackers.push({row: r, col: c});
        } else if (p.type === 'S' || p.type === 'N') {
          if (!p.promoted) {
            supportingAttackers.push({row: r, col: c});
          }
        }

        if (
          relRow <= 2 &&
          (p.promoted || p.type === 'G' || p.type === 'S' || p.type === 'N' || p.type === 'R' || p.type === 'B')
        ) {
          if (p.promoted || p.type === 'G' || p.type === 'S' || p.type === 'N') {
            hasOwnInfiltratedOnCol[c] = 1;
            if (p.type !== 'R' && p.type !== 'B') {
              infiltratedMinorCount += 1;
            }
          }
          ownCampGlyphs.push(pieceShortGlyph(p.type, p.promoted));
        }

        if (ownKing) {
          const chebOwnScan = Math.max(
            Math.abs(r - ownKing[0]),
            Math.abs(c - ownKing[1]),
          );
          if (
            chebOwnScan <= 2 &&
            (p.type === 'G' ||
              p.type === 'S' ||
              p.type === 'R' ||
              p.type === 'B' ||
              p.promoted)
          ) {
            ownDefenseGlyphs.push(pieceShortGlyph(p.type, p.promoted));
          }
        }

        if (oppKing) {
          const chebOpp = Math.max(
            Math.abs(r - oppKing[0]),
            Math.abs(c - oppKing[1]),
          );
          const chebOwnForIdle = ownKing
            ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
            : 9;
          if (
            chebOpp >= 4 &&
            chebOwnForIdle >= 4 &&
            (p.promoted ||
              p.type === 'G' ||
              p.type === 'S' ||
              (opts?.defenseStyle !== 'auto' && p.type === 'N' && relRow <= 6))
          ) {
            ownIdleGlyphs.push(pieceShortGlyph(p.type, p.promoted));
          }
          if (
            chebOpp <= 3 &&
            (p.type !== 'P' || p.promoted || chebOpp <= 2)
          ) {
            ownAttackersNearOpp += 1;
            ownCloseAttackGlyphs.push(pieceShortGlyph(p.type, p.promoted));
          }
          if (
            chebOpp <= 2 &&
            (p.type !== 'P' || p.promoted || chebOpp <= 1)
          ) {
            ownAttackersWithin2OfOpp += 1;
          }
        }
      } else {
        if (p.promoted && (p.type === 'R' || p.type === 'B')) {
          oppHasPromotedMajor = true;
          const oppInOurCamp = side === 'SENTE' ? r >= 6 : r <= 2;
          if (oppInOurCamp) {
            oppHasPromotedMajorInOwnCamp = true;
          }
        }
        if (ownKing) {
          const chebOwn = Math.max(
            Math.abs(r - ownKing[0]),
            Math.abs(c - ownKing[1]),
          );
          if (
            chebOwn <= 3 &&
            (p.type !== 'P' || p.promoted || chebOwn <= 2)
          ) {
            enemyAttackersNearOwnCount += 1;
          }
        }
      }

      if (!hasOpenRookFileClash && p.type === 'R') {
        if (!hasOwnPawnOnCol(board, c, p.side)) {
          hasOpenRookFileClash = true;
        } else {
          const rFwd = p.side === 'SENTE' ? -1 : 1;
          for (let pr = 1; pr < 8; pr++) {
            const sp = board[pr][c];
            if (sp && sp.side === p.side && sp.type === 'P' && !sp.promoted) {
              const ep = board[pr + rFwd]?.[c];
              if (ep && ep.side !== p.side && ep.type === 'P' && !ep.promoted) {
                hasOpenRookFileClash = true;
              }
              break;
            }
          }
        }
      }
    }
  }

  // Upgrade 1: Principled Autonomous Middlegame -> Endgame Convergence Score (`endgameReadiness`)
  // Signal 1: 突破の完遂 (`breakthroughAchieved`)
  const breakthroughScore = hasOwnPromotedMajor
    ? 2
    : infiltratedMinorCount >= 2
      ? 2
      : infiltratedMinorCount >= 1
        ? 1
        : 0;

  // Signal 2: 持ち駒の弾薬 (`handAmmo`)
  const handAttackValue =
    hands[side].R * MATERIAL_BASE.R +
    hands[side].B * MATERIAL_BASE.B +
    hands[side].G * MATERIAL_BASE.G +
    hands[side].S * MATERIAL_BASE.S +
    hands[side].N * MATERIAL_BASE.N +
    hands[side].L * MATERIAL_BASE.L +
    hands[side].P * MATERIAL_BASE.P;
  const handAmmoScore =
    hands[side].R > 0 || hands[side].B > 0 || handAttackValue >= 900
      ? 2
      : handAttackValue >= 500
        ? 1
        : 0;

  // Signal 3: 相手囲いの崩壊・玉の露出 (`enemyKingExposed`) + Live Forcing Threat
  const hasOnePlyMateNow =
    !inCheckNow &&
    (ownAttackersNearOpp >= 1 || handAmmoScore >= 1 || hasOwnPromotedMajor) &&
    findOnePlyMate(board, hands, side) !== null;
  const hasLiveMateOrHisshi = Boolean(
    opts?.hasImmediateMateOrHisshi || hasOnePlyMateNow,
  );
  const hasLiveForcingThreat = Boolean(
    opts?.hasImmediateForcingThreat || oppInCheckNow || hasLiveMateOrHisshi,
  );

  let guardExposureScore = 0;
  if (oppKing) {
    const oppKingRelRow = opp === 'SENTE' ? oppKing[0] : 8 - oppKing[0];
    if (oppAdjGuards === 0 || oppKingRelRow <= 6) {
      guardExposureScore = 2;
    } else if (oppAdjGuards <= 1) {
      guardExposureScore = 1;
    }
  }
  const closeAttackersScore = ownAttackersWithin2OfOpp >= 2 ? 2 : 0;
  const forcingThreatScore = hasLiveMateOrHisshi
    ? 4
    : hasLiveForcingThreat
      ? 3
      : 0;
  const enemyKingExposedScore = Math.max(
    guardExposureScore + closeAttackersScore,
    forcingThreatScore,
  );

  // Signal 4: 寄せ合い・速度勝負突入 (`speedRaceActive`)
  // Recognize classic Shogi speed-race: enemy Dragon/Horse (`龍王`/`龍馬`) already inside our
  // 3-rank camp while we hold at least one Major (`飛`/`角`) + at least one Gold/Silver in hand!
  const hasMajorAndGeneralInHand =
    hands[side].R + hands[side].B >= 1 &&
    hands[side].G + hands[side].S >= 1;
  const enemyPromotedMajorCampRace =
    oppHasPromotedMajorInOwnCamp && hasMajorAndGeneralInHand;
  const speedRaceScore = enemyPromotedMajorCampRace
    ? 2
    : oppHasPromotedMajor ||
        enemyAttackersNearOwnCount >= 2 ||
        defMap.enemyStrongWithin2 >= 2
      ? 1
      : 0;

  const endgameReadiness =
    breakthroughScore +
    handAmmoScore +
    enemyKingExposedScore +
    speedRaceScore;

  // 3. Engine 1: Unified 1-Ply Promotion & Breakthrough Crisis Sensor + Own-King Crisis Detection
  //    Immediately switches to `'defend'` the moment an imminent Tokin / Major promotion threatens
  //    our King's flank (`|col - ownKing.col| <= 2`, e.g. `34. △８六歩` threatening `36. △８七歩成`!)
  //    so defenders like `７六銀` do NOT desert BEFORE the Tokin is even made!
  //    Pillar 1 Fix: When `ownKing` has already entered the enemy's 3-rank camp (`isOwnKingEntered`),
  //    do NOT trigger `'defend'` merely because enemy pieces stand near `ownKing` in their own camp!
  const nyuProgress = computeNyugyokuProgress(board, hands, side, ownKing);
  const isOwnKingEntered = nyuProgress.isKingEntered;
  const campCrisis = detectImminentCampCrisis(board, side, hands);
  // Single-pass unified crisis status + intruding enemy Majors (INCLUDING unpromoted `角`!) + trapped enemy Majors
  const resolvedInCheck = opts?.inCheck ?? inCheckNow;
  const threatKindOpt = opts?.kingThreatKind ?? 'NONE';
  const crisisStatus: UnifiedKingCrisisStatus = {
    hasVerifiedCrisis: Boolean(
      resolvedInCheck ||
        opts?.hasVerifiedKingCrisis ||
        threatKindOpt === 'FORCED_MATE' ||
        threatKindOpt === 'CHECK_NO_ESCAPE' ||
        threatKindOpt === 'HISSHI' ||
        threatKindOpt === 'TSUMERO' ||
        threatKindOpt === 'TSUMERO_NOGARE' ||
        threatKindOpt === 'HISSHI_CHANCE' ||
        threatKindOpt === 'NITESUKI',
    ),
    inCheck: resolvedInCheck,
    threatKind: threatKindOpt,
    severity:
      threatKindOpt === 'FORCED_MATE' || threatKindOpt === 'CHECK_NO_ESCAPE'
        ? 1.0
        : threatKindOpt === 'HISSHI'
          ? 0.96
          : resolvedInCheck
            ? 0.9
            : threatKindOpt === 'TSUMERO' || threatKindOpt === 'TSUMERO_NOGARE'
              ? 0.82
              : opts?.hasVerifiedKingCrisis
                ? 0.78
                : threatKindOpt === 'HISSHI_CHANCE'
                  ? 0.56
                  : threatKindOpt === 'NITESUKI'
                    ? 0.42
                    : 0,
  };
  const intrudingMajors = !isOwnKingEntered
    ? findIntrudingEnemyMajorsNearOwnKing(board, side, ownKing)
    : [];
  const trappedEnemyMajors = findTrappedEnemyMajors(board, side);
  let hasIntrudingEnemyMajorNearOwnKing = intrudingMajors.length > 0;
  let hasEnemyCloseInfiltratorNearOwnKing = false;
  let hasOpenEnemyRookFileNearOwnKing = campCrisis.hasOpenEnemyRookNearKing;
  let distinctEnemyRingPressurers = 0;
  const openEnemyRookCols: number[] = [...campCrisis.crisisCols];
  let primaryCloseInfiltrator: {row: number; col: number} | null = null;
  let bestCloseInfiltratorDist = 9;

  if (ownKing && !isOwnKingEntered) {
    const [okr, okc] = ownKing;
    const seenPressurers = new Set<number>();
    for (let r = 0; r < 9; r++) {
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        const ep = row[c];
        if (!ep || ep.side !== opp || ep.type === 'K') continue;
        const cheb = Math.max(Math.abs(r - okr), Math.abs(c - okc));
        if (cheb <= 3 && (ep.type === 'R' || ep.type === 'B')) {
          hasIntrudingEnemyMajorNearOwnKing = true;
        }
        const epInOwnCamp = side === 'SENTE' ? r >= 6 : r <= 2;
        if (
          (cheb <= 2 ||
            (cheb === 3 && epInOwnCamp && Boolean(opts?.hasVerifiedKingCrisis))) &&
          (ep.type === 'G' ||
            ep.type === 'S' ||
            (ep.promoted && ep.type !== 'R' && ep.type !== 'B'))
        ) {
          hasEnemyCloseInfiltratorNearOwnKing = true;
          if (cheb < bestCloseInfiltratorDist || !primaryCloseInfiltrator) {
            bestCloseInfiltratorDist = cheb;
            primaryCloseInfiltrator = {row: r, col: c};
          }
        }
        if (
          ep.type === 'R' &&
          Math.abs(c - okc) <= 1 &&
          !hasOwnPawnOnCol(board, c, side)
        ) {
          hasOpenEnemyRookFileNearOwnKing = true;
          if (!openEnemyRookCols.includes(c)) {
            openEnemyRookCols.push(c);
          }
        }
      }
    }
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = okr + dr;
        const cc = okc + dc;
        if (!inBounds(rr, cc)) continue;
        const attackers = findCheckingSquares(board, rr, cc, opp);
        for (let k = 0; k < attackers.length; k++) {
          const [ar, ac] = attackers[k];
          seenPressurers.add(ar * 9 + ac);
        }
      }
    }
    distinctEnemyRingPressurers = seenPressurers.size;
  }

  // Helper: pick 1-2 board columns & focal square for defending/fortifying `ownKing`
  const pickOwnSector = (): {
    cols: number[];
    focus: {row: number; col: number};
  } => {
    if (!ownKing) {
      return {cols: [4], focus: {row: side === 'SENTE' ? 7 : 1, col: 4}};
    }
    const [okr, okc] = ownKing;
    const lidRow = Math.max(0, Math.min(8, okr + ownForwardDir));

    const scoreThreatCol = (tc: number): number => {
      if (tc < 0 || tc > 8) return -999;
      let sc = 0;
      if (openEnemyRookCols.includes(tc)) {
        sc += 34; // Open enemy Rook file straight onto own King's head (e.g. `29. ▲２五同歩`!)
      }
      if (primaryCloseInfiltrator && primaryCloseInfiltrator.col === tc) {
        sc += 28; // Enemy Tokin / Gold / Silver right beside own King (e.g. `33. ▲２三歩成`!)
      }
      for (let rr = Math.max(0, okr - 2); rr <= Math.min(8, okr + 2); rr++) {
        const p = board[rr][tc];
        if (p && p.side === opp && p.type !== 'K') {
          sc += p.promoted || p.type === 'R' || p.type === 'B' ? 20 : 12;
        }
        if (isSquareAttackedBy(board, rr, tc, opp)) {
          sc += 6;
        }
      }
      if (Math.abs(tc - 4) < Math.abs(okc - 4)) sc += 4;
      return sc;
    };

    const leftC = okc - 1;
    const rightC = okc + 1;
    const threatenedAdj =
      scoreThreatCol(leftC) >= scoreThreatCol(rightC)
        ? leftC >= 0
          ? leftC
          : rightC
        : rightC <= 8
          ? rightC
          : leftC;

    if (campCrisis.primaryCrisisSquare) {
      const cCol = campCrisis.primaryCrisisSquare.col;
      const cols =
        cCol !== okc
          ? [okc, cCol]
          : threatenedAdj >= 0 && threatenedAdj <= 8
            ? [okc, threatenedAdj]
            : [okc];
      return {
        cols,
        focus: campCrisis.primaryCrisisSquare,
      };
    }

    if (defMap.mostThreatenedSquare) {
      const mCol = defMap.mostThreatenedSquare.col;
      const cols =
        mCol !== okc
          ? [okc, mCol]
          : threatenedAdj >= 0 && threatenedAdj <= 8
            ? [okc, threatenedAdj]
            : [okc];
      return {
        cols,
        focus: defMap.mostThreatenedSquare,
      };
    }

    if (primaryCloseInfiltrator) {
      const iCol = primaryCloseInfiltrator.col;
      const cols =
        iCol !== okc
          ? [okc, iCol]
          : threatenedAdj >= 0 && threatenedAdj <= 8
            ? [okc, threatenedAdj]
            : [okc];
      return {
        cols,
        focus: primaryCloseInfiltrator,
      };
    }

    if (openEnemyRookCols.length > 0) {
      const rCol = openEnemyRookCols[0];
      const cols =
        rCol !== okc
          ? [okc, rCol]
          : threatenedAdj >= 0 && threatenedAdj <= 8
            ? [okc, threatenedAdj]
            : [okc];
      return {
        cols,
        focus: {row: lidRow, col: rCol},
      };
    }

    const cols =
      threatenedAdj >= 0 && threatenedAdj <= 8 ? [okc, threatenedAdj] : [okc];
    return {
      cols,
      focus: {row: lidRow, col: threatenedAdj >= 0 ? threatenedAdj : okc},
    };
  };

  // Upgrade 1 Endgame Convergence Sector (`総攻撃`):
  // Converges `targetFiles` directly onto `oppKing.col` + its weakest adjacent escape/guard file!
  const pickEndgameConvergenceSector = (): {
    cols: number[];
    focus: {row: number; col: number};
  } => {
    if (!oppKing) {
      return {cols: [4], focus: {row: side === 'SENTE' ? 2 : 6, col: 4}};
    }
    const [ekr, ekc] = oppKing;
    const lidRow = Math.max(0, Math.min(8, ekr + oppForwardDir));

    const scoreEndgameFlank = (fc: number): number => {
      if (fc < 0 || fc > 8) return -999;
      let sc = 0;
      const rMin = Math.max(0, ekr - 1);
      const rMax = Math.min(8, ekr + 2);
      let enemyGuardsOnFile = 0;
      let openEscapeSquares = 0;

      for (let rr = rMin; rr <= rMax; rr++) {
        const p = board[rr][fc];
        if (
          p &&
          p.side === opp &&
          (p.type === 'G' ||
            p.type === 'S' ||
            (p.promoted && p.type !== 'R' && p.type !== 'B'))
        ) {
          enemyGuardsOnFile += 1;
        } else if (p && p.side === side && p.type !== 'K') {
          sc += p.promoted || p.type === 'R' || p.type === 'B' ? 20 : 14;
        }
        if (Math.abs(rr - ekr) <= 1) {
          const occ = board[rr][fc];
          if (
            (!occ || occ.side === side) &&
            !isSquareAttackedBy(board, rr, fc, side)
          ) {
            openEscapeSquares += 1;
          }
        }
      }

      // Strongly prefer the weaker-guarded adjacent escape/guard file
      sc -= enemyGuardsOnFile * 22;
      sc += openEscapeSquares * 14;

      const pRel = getOwnPawnRelRowOnCol(board, fc, side);
      if (pRel === -1) sc += 16;
      else if (pRel <= 4) sc += 12;

      if (hasOwnRookOnCol[fc]) sc += 18;
      if (hasOwnInfiltratedOnCol[fc]) sc += 16;

      if ((fc === 0 && ekc <= 1) || (fc === 8 && ekc >= 7)) {
        sc += pRel === -1 || pRel <= 5 ? 14 : 6;
      } else if (Math.abs(fc - 4) < Math.abs(ekc - 4)) {
        sc += 6;
      }
      return sc;
    };

    const leftC = ekc - 1;
    const rightC = ekc + 1;
    const leftScore = scoreEndgameFlank(leftC);
    const rightScore = scoreEndgameFlank(rightC);
    const bestFlank =
      leftScore >= rightScore
        ? leftC >= 0
          ? leftC
          : rightC
        : rightC <= 8
          ? rightC
          : leftC;

    const cols = bestFlank >= 0 && bestFlank <= 8 ? [ekc, bestFlank] : [ekc];
    const ekcPawnRel = getOwnPawnRelRowOnCol(board, ekc, side);
    const focusCol =
      hasOwnRookOnCol[ekc] ||
      ekcPawnRel === -1 ||
      ekcPawnRel <= 4 ||
      oppAdjGuards === 0
        ? ekc
        : bestFlank >= 0 && bestFlank <= 8
          ? bestFlank
          : ekc;
    return {
      cols,
      focus: {row: lidRow, col: focusCol},
    };
  };

  // Upgrade 2: All-9-File Middlegame Breakthrough Potential Scorer (`中盤は全9筋を採点し、本当に突破すべき戦場を選ぶ`)
  const pickBreakthroughSector = (): {
    cols: number[];
    focus: {row: number; col: number};
    primaryCol: number;
    linkedCol: number;
    scores: number[];
  } => {
    const totalScores = new Array<number>(9).fill(0);
    const breakZoneRows = side === 'SENTE' ? [2, 3, 4] : [6, 5, 4];
    const prevBreakCol =
      lastBreakthroughColCache[side].col >= 0 &&
      plyCount >= lastBreakthroughColCache[side].ply &&
      plyCount - lastBreakthroughColCache[side].ply <= 12
        ? lastBreakthroughColCache[side].col
        : -1;

    for (let col = 0; col < 9; col++) {
      let sc = 0;

      // Criterion 1: 自飛車の配置と開通度 (`Rook Highway Potential`)
      let bestRookHighway = 0;
      for (let ri = 0; ri < ownRookPositions.length; ri++) {
        const rp = ownRookPositions[ri];
        if (rp.col !== col) continue;
        let blockedByOwnNonPawn = false;
        let pawnRelRow = -1;
        let scanR = rp.row + ownForwardDir;
        while (inBounds(scanR, col)) {
          const occ = board[scanR][col];
          if (occ && occ.side === side) {
            const occRel = side === 'SENTE' ? scanR : 8 - scanR;
            if (occ.type === 'P' && !occ.promoted) {
              pawnRelRow = occRel;
              break;
            }
            if (occRel >= 3) {
              blockedByOwnNonPawn = true;
              break;
            }
          }
          scanR += ownForwardDir;
        }

        let highway = 0;
        if (blockedByOwnNonPawn) {
          highway = 8;
        } else if (pawnRelRow === -1) {
          highway = 68; // Open file (no own unpromoted pawn ahead)
        } else if (pawnRelRow <= 4) {
          highway = 56; // 5th-rank pawn ready to break (or further advanced)
        } else if (pawnRelRow === 5) {
          highway = 38; // Advanced pawn (row 5 sente / row 3 gote)
        } else {
          highway = 22; // Unmoved pawn (row 6 sente / row 2 gote)
        }
        if (highway > bestRookHighway) {
          bestRookHighway = highway;
        }
      }
      sc += bestRookHighway;

      // Criterion 2: 進行中の接触戦・敵陣突破度 (`Live Clash & Infiltration`)
      let hasEnemyPawnOnCol = false;
      let hasDirectPawnClash = false;
      for (let r = 0; r < 9; r++) {
        const occ = board[r][col];
        if (!occ || occ.promoted || occ.type !== 'P') continue;
        if (occ.side === opp) {
          hasEnemyPawnOnCol = true;
        } else if (occ.side === side) {
          const frontR = r + ownForwardDir;
          const frontP = inBounds(frontR, col) ? board[frontR][col] : null;
          if (frontP && frontP.side === opp && frontP.type === 'P' && !frontP.promoted) {
            hasDirectPawnClash = true;
          }
        }
      }
      if (!hasEnemyPawnOnCol || hasDirectPawnClash) {
        sc += 32;
      }

      if (hasOwnInfiltratedOnCol[col]) {
        sc += 40;
      } else if (
        (col > 0 && hasOwnInfiltratedOnCol[col - 1]) ||
        (col < 8 && hasOwnInfiltratedOnCol[col + 1])
      ) {
        sc += 14;
      }

      // Criterion 3: 味方攻め駒の利き集中 (`Supporting Firepower` on ranks 3-5 of enemy side)
      let supportCount = 0;
      for (let ai = 0; ai < supportingAttackers.length && supportCount < 3; ai++) {
        const att = supportingAttackers[ai];
        for (let bi = 0; bi < 3; bi++) {
          if (
            isPieceAtSquareAttackingTarget(
              board,
              att.row,
              att.col,
              breakZoneRows[bi],
              col,
            )
          ) {
            supportCount += 1;
            break;
          }
        }
      }
      sc += Math.min(45, supportCount * 15);

      // Criterion 4: 相手玉との近さ（中盤は補助点・飛車を上書きしない） & Edge-file restraint
      const ownPawnRel = getOwnPawnRelRowOnCol(board, col, side);
      const distOppFile = oppKing ? Math.abs(col - oppKing[1]) : 9;
      if (oppKing) {
        if (distOppFile <= 1) {
          sc += 24;
          let enemyFileGuards = 0;
          const grMin = Math.max(0, oppKing[0] - 2);
          const grMax = Math.min(8, oppKing[0] + 2);
          for (let gr = grMin; gr <= grMax; gr++) {
            const gp = board[gr][col];
            if (
              gp &&
              gp.side === opp &&
              (gp.type === 'G' ||
                gp.type === 'S' ||
                (gp.promoted && gp.type !== 'R' && gp.type !== 'B'))
            ) {
              enemyFileGuards += 1;
            }
          }
          if (enemyFileGuards <= 1) {
            sc += 10;
          }
        } else if (distOppFile === 2) {
          sc += 10;
        }
      }

      if (col === 0 || col === 8) {
        const hasValidEdgeActivity =
          hasOwnRookOnCol[col] === 1 ||
          (ownPawnRel !== -1 && ownPawnRel <= 4) ||
          distOppFile <= 1;
        if (!hasValidEdgeActivity) {
          sc -= 20;
        }
      }

      // Criterion 5: 自玉真上での無理攻めブレーキ (`Own-King Head Safety Brake`)
      if (
        ownKing !== null &&
        Math.abs(col - ownKing[1]) <= 1 &&
        hasOwnRookOnCol[col] === 0
      ) {
        sc -= 48;
      }

      // Criterion 6: 中盤作戦の継続性ヒステリシス (`Battlefront Continuity`)
      let finalSc = sc;
      if (col === prevBreakCol && sc >= 28) {
        finalSc += 18;
      }
      totalScores[col] = finalSc;
    }

    // Select `primaryCol` = highest-scoring file among 0..8
    let primaryCol = 4;
    let bestScore = -Infinity;
    for (let col = 0; col < 9; col++) {
      const sc = totalScores[col];
      const isTieBetter =
        sc === bestScore &&
        (oppKing
          ? Math.abs(col - oppKing[1]) < Math.abs(primaryCol - oppKing[1]) ||
            (Math.abs(col - oppKing[1]) === Math.abs(primaryCol - oppKing[1]) &&
              Math.abs(col - 4) < Math.abs(primaryCol - 4))
          : Math.abs(col - 4) < Math.abs(primaryCol - 4));
      if (sc > bestScore || isTieBetter) {
        bestScore = sc;
        primaryCol = col;
      }
    }

    // Select `linkedCol` = higher-scoring adjacent file (`primaryCol - 1` or `primaryCol + 1`, clamped `0..8`)
    let linkedCol: number;
    if (primaryCol === 0) {
      linkedCol = 1;
    } else if (primaryCol === 8) {
      linkedCol = 7;
    } else {
      const leftC = primaryCol - 1;
      const rightC = primaryCol + 1;
      if (totalScores[leftC] > totalScores[rightC]) {
        linkedCol = leftC;
      } else if (totalScores[rightC] > totalScores[leftC]) {
        linkedCol = rightC;
      } else if (oppKing) {
        linkedCol =
          Math.abs(leftC - oppKing[1]) <= Math.abs(rightC - oppKing[1])
            ? leftC
            : rightC;
      } else {
        linkedCol =
          Math.abs(leftC - 4) <= Math.abs(rightC - 4) ? leftC : rightC;
      }
    }

    const primPawnRel = getOwnPawnRelRowOnCol(board, primaryCol, side);
    const focusRelRow =
      primPawnRel === -1 ? 2 : Math.max(2, Math.min(4, primPawnRel - 1));
    const focusRow = side === 'SENTE' ? focusRelRow : 8 - focusRelRow;

    return {
      cols: [primaryCol, linkedCol],
      focus: {row: focusRow, col: primaryCol},
      primaryCol,
      linkedCol,
      scores: totalScores,
    };
  };

  // 4. Bottom-Up Sensor Snapshot: Compute Breakthrough, Own Sector, Endgame Sector & Continuous Factors ONCE
  const ownCastle = detectCastleFormation(board, side);
  const btSector = pickBreakthroughSector();
  const ownSector = pickOwnSector();
  const endgameSector = pickEndgameConvergenceSector();
  const oppEscapesForFactors = oppKing ? countKingSafeEscapes(board, opp) : 8;

  const rawNeedsDefense = isOwnKingEntered
    ? inCheckNow ||
      Boolean(opts?.hasVerifiedKingCrisis) ||
      findOnePlyMate(board, hands, opp) !== null
    : inCheckNow ||
      Boolean(opts?.hasVerifiedKingCrisis) ||
      campCrisis.hasKingFlankPromotionCrisis ||
      campCrisis.hasKingFlankMajorEntryCrisis ||
      campCrisis.hasEnemyCloseGeneralThreat ||
      hasIntrudingEnemyMajorNearOwnKing ||
      hasEnemyCloseInfiltratorNearOwnKing ||
      hasOpenEnemyRookFileNearOwnKing ||
      distinctEnemyRingPressurers >= 2 ||
      enemyRingAttackCount >= 2 ||
      (defMap.unpluggedWeakCount >= 1 &&
        (defMap.majorThreatRingCount >= 1 ||
          defMap.enemyStrongWithin2 >= 1 ||
          oppHandThreat >= 2.6)) ||
      (defMap.enemySlidersAimingAtZone >= 1 &&
        (enemyRingAttackCount >= 1 || adjacentGuardCount <= 1)) ||
      (enemyNearOwnKing >= 2 &&
        (adjacentGuardCount <= 2 || ownSafety < oppSafety - 8)) ||
      (ownSafety <= 18 && (enemyNearOwnKing >= 1 || oppHandThreat >= 3.2));

  // Smooth continuous context factors in [0..1] (NO hard-zeroed modes!)
  const structuralDanger = isOwnKingEntered
    ? inCheckNow
      ? 0.9
      : 0.1
    : clampNumber(
        (campCrisis.hasKingFlankPromotionCrisis ? 0.34 : 0) +
          (campCrisis.hasKingFlankMajorEntryCrisis ? 0.32 : 0) +
          (campCrisis.hasEnemyCloseGeneralThreat ? 0.28 : 0) +
          (hasIntrudingEnemyMajorNearOwnKing ? 0.32 : 0) +
          (hasEnemyCloseInfiltratorNearOwnKing ? 0.25 : 0) +
          (hasOpenEnemyRookFileNearOwnKing ? 0.22 : 0) +
          defMap.unpluggedWeakCount * 0.14 +
          defMap.threatenedRingCount * 0.08 +
          (ownSafety < 24 ? (24 - ownSafety) / 48 : 0),
        0,
        0.92,
      );
  const ownDanger = clampNumber(
    Math.max(
      crisisStatus.severity,
      structuralDanger,
    ) * (hasLiveMateOrHisshi && !inCheckNow ? 0.45 : 1.0),
    0,
    1.0,
  );
  const enemyProximity = clampNumber(
    Math.max(
      hasLiveMateOrHisshi ? 1.0 : hasLiveForcingThreat ? 0.85 : 0,
      endgameReadiness / 7.5 +
        (oppEscapesForFactors <= 4 ? (5 - oppEscapesForFactors) * 0.08 : 0) +
        (ownAttackersWithin2OfOpp >= 2 ? 0.16 : 0) +
        (hasOwnPromotedMajor ? 0.1 : 0),
    ),
    0,
    1.0,
  );
  const nyugyokuLikelihood = computeContinuousNyugyokuLikelihood(
    nyuProgress,
    ownKing,
    side,
  );
  const factors: CommanderContextFactors = {
    ownDanger,
    enemyProximity,
    nyugyokuLikelihood,
  };
  const arbWeights = computeProposalArbitrationWeights(factors);

  // 5. Emit ALL 7 Parallel Autonomous Proposal Categories (every applicable piece proposes!)
  const proposals: AutonomousProposal[] = [];
  const pushProposal = (
    category: ProposalCategory,
    label: string,
    pieces: string[],
    strength: number,
    detail: string,
    files?: number[],
  ) => {
    const s = clampNumber(strength, 0.05, 1.0);
    const arbitratedScore = s * arbWeights[category];
    proposals.push({
      category,
      label,
      pieces: uniqueGlyphs(pieces.length > 0 ? pieces : ['玉'], 3),
      files,
      strength: s,
      arbitratedScore,
      detail,
    });
  };

  // (1) endgame_close — 寄せ・退路封鎖
  if (
    oppKing !== null &&
    (endgameReadiness >= 2 ||
      hasLiveForcingThreat ||
      ownAttackersNearOpp >= 1 ||
      oppEscapesForFactors <= 4)
  ) {
    const endFiles = Array.from(new Set(endgameSector.cols))
      .map((c) => 9 - c)
      .sort((a, b) => a - b);
    const endFilesStr = formatShogiFilesRange(endFiles);
    const closeGlyphs = uniqueGlyphs(
      [
        ...ownCloseAttackGlyphs,
        ...(hands[side].G > 0 ? ['金'] : []),
        ...(hands[side].S > 0 ? ['銀'] : []),
        ...(hands[side].R > 0 ? ['飛'] : []),
        ...(hands[side].B > 0 ? ['角'] : []),
      ],
      3,
    );
    const closeStrength = clampNumber(
      (hasLiveMateOrHisshi ? 1.0 : hasLiveForcingThreat ? 0.88 : 0.35) +
        (oppEscapesForFactors <= 3 ? 0.25 : oppEscapesForFactors <= 5 ? 0.12 : 0) +
        Math.min(0.28, ownAttackersWithin2OfOpp * 0.12) +
        (endgameReadiness >= 4 ? 0.15 : 0),
      0.2,
      1.0,
    );
    pushProposal(
      'endgame_close',
      oppEscapesForFactors <= 3 ? '退路封鎖' : '寄せ・挟撃',
      closeGlyphs.length > 0 ? closeGlyphs : ['飛', '角'],
      closeStrength,
      `${endFilesStr}の相手玉の退路を絞り、連携して寄せ切ります。`,
      endFiles,
    );
  }

  // (2) breakthrough — 突破・足場づくり
  {
    const btColsUniq = Array.from(new Set(btSector.cols)).sort((a, b) => a - b);
    const btFiles = btColsUniq.map((c) => 9 - c).sort((a, b) => a - b);
    const btFilesStr = formatShogiFilesRange(btFiles);
    const btScoreMax = btSector.scores[btSector.primaryCol] ?? 0;
    const btGlyphs: string[] = [];
    for (let ri = 0; ri < ownRookPositions.length; ri++) {
      if (btColsUniq.includes(ownRookPositions[ri].col)) {
        btGlyphs.push(ownRookPositions[ri].promoted ? '龍' : '飛');
      }
    }
    if (btGlyphs.length === 0 && ownRookPositions.length > 0) {
      btGlyphs.push(ownRookPositions[0].promoted ? '龍' : '飛');
    }
    if (hands[side].P > 0 || btColsUniq.some((c) => getOwnPawnRelRowOnCol(board, c, side) <= 5)) {
      btGlyphs.push('歩');
    }
    for (let ai = 0; ai < supportingAttackers.length && btGlyphs.length < 3; ai++) {
      const sp = board[supportingAttackers[ai].row]?.[supportingAttackers[ai].col];
      if (sp && sp.side === side && sp.type !== 'R') {
        btGlyphs.push(pieceShortGlyph(sp.type, sp.promoted));
      }
    }
    const btStrength = clampNumber(
      0.32 + Math.max(0, btScoreMax) / 210 + (hasOpenRookFileClash ? 0.14 : 0),
      0.2,
      0.92,
    );
    pushProposal(
      'breakthrough',
      `突破の足場（${btFilesStr}）`,
      btGlyphs.length > 0 ? btGlyphs : ['飛', '歩'],
      btStrength,
      `${btFilesStr}を軸に飛車先開通・垂れ歩・叩きで突破の足場を作ります。`,
      btFiles,
    );
  }

  // (3) trap_major — 大駒封じ (INCLUDING unpromoted `角`, `飛`, `馬`, AND `龍` with safe escapes <= 2!)
  if (trappedEnemyMajors.length > 0) {
    const targetMaj = trappedEnemyMajors[0];
    const majFile = 9 - targetMaj.col;
    const trapGlyphs = collectParticipatingGlyphsForSquare(
      board,
      side,
      targetMaj.row,
      targetMaj.col,
      3,
    );
    const isNearOwn =
      ownKing !== null &&
      Math.max(
        Math.abs(targetMaj.row - ownKing[0]),
        Math.abs(targetMaj.col - ownKing[1]),
      ) <= 3;
    const trapLabel = isNearOwn
      ? `侵入${targetMaj.glyph}の封鎖`
      : `大駒封じ（${targetMaj.glyph}）`;
    const trapStrength = clampNumber(
      (targetMaj.safeEscapes === 0 ? 0.94 : targetMaj.safeEscapes === 1 ? 0.8 : 0.66) +
        (isNearOwn ? 0.12 : 0),
      0.55,
      1.0,
    );
    pushProposal(
      'trap_major',
      trapLabel,
      trapGlyphs.length > 0 ? trapGlyphs : ['金', '銀'],
      trapStrength,
      `相手${targetMaj.glyph}（${majFile}筋・安全退路${targetMaj.safeEscapes}マス）の働きを封じて捕獲・無力化を狙います。`,
      [majFile],
    );
  }

  // (4) defend_intercept — 自玉の守り・迎撃 (includes unpromoted `角` intrusion!)
  if (rawNeedsDefense || ownDanger >= 0.22 || intrudingMajors.length > 0) {
    const defColsUniq = Array.from(new Set(ownSector.cols)).sort((a, b) => a - b);
    const defFiles = defColsUniq.map((c) => 9 - c).sort((a, b) => a - b);
    const defFilesStr = formatShogiFilesRange(defFiles);
    let interceptLabel = `自玉の守り`;
    const defGlyphs: string[] = [...ownDefenseGlyphs];
    if (intrudingMajors.length > 0) {
      const firstIm = intrudingMajors[0];
      const imPiece = board[firstIm[0]]?.[firstIm[1]];
      if (imPiece) {
        const imGlyph = pieceShortGlyph(imPiece.type, imPiece.promoted);
        interceptLabel = `侵入${imGlyph}の迎撃`;
        defGlyphs.unshift(
          ...collectParticipatingGlyphsForSquare(
            board,
            side,
            firstIm[0],
            firstIm[1],
            3,
          ),
        );
      }
    } else if (campCrisis.hasKingFlankPromotionCrisis) {
      interceptLabel = `成り込み阻止`;
    } else if (campCrisis.hasOpenEnemyRookNearKing) {
      interceptLabel = `飛車先の受け`;
    }
    if (hands[side].P > 0 && campCrisis.hasOpenEnemyRookNearKing) {
      defGlyphs.push('歩');
    }
    if (defGlyphs.length === 0) {
      defGlyphs.push('玉', '金');
    }
    pushProposal(
      'defend_intercept',
      interceptLabel,
      defGlyphs,
      clampNumber(Math.max(ownDanger, intrudingMajors.length > 0 ? 0.72 : 0.35), 0.25, 1.0),
      `${defFilesStr}を中心に自玉の危機・成り込み・侵入駒を迎え撃ちます。`,
      defFiles,
    );
  }

  // (5) fortify_link — 囲い・連結 (横連結＞縦連結＞斜め連結)
  if (!isOwnKingEntered) {
    const fortStrength = clampNumber(
      (!ownCastle ? 0.52 : 0.28) +
        (adjacentGuardCount < 2 ? 0.32 : adjacentGuardCount === 2 ? 0.14 : 0) +
        (1 - endgameReadiness / 8) * 0.18,
      0.18,
      0.9,
    );
    const fortGlyphs = uniqueGlyphs(
      ['玉', ...ownDefenseGlyphs.filter((g) => g === '金' || g === '銀'), '金', '銀'],
      3,
    );
    pushProposal(
      'fortify_link',
      ownCastle ? '金銀の連結' : '囲い・連結',
      fortGlyphs,
      fortStrength,
      '玉の囲いを整え、横連結＞縦連結＞斜め連結の厚みを保ちます。',
      ownKing ? [9 - ownKing[1]] : undefined,
    );
  }

  // (6) activate_support — 駒働き向上・応援
  if (ownIdleGlyphs.length > 0 || ownAttackersNearOpp < 2) {
    const actGlyphs = uniqueGlyphs(
      ownIdleGlyphs.length > 0 ? ownIdleGlyphs : ['飛', '角', '銀'],
      3,
    );
    const actStrength = clampNumber(
      0.24 + ownIdleGlyphs.length * 0.16,
      0.2,
      0.78,
    );
    pushProposal(
      'activate_support',
      '駒働き向上',
      actGlyphs,
      actStrength,
      '眠っている駒・遊び駒を主戦場や利き連携へ参加させて応援に回します。',
    );
  }

  // (7) nyugyoku_push — 入玉推進 (NO < 22 dead zone!)
  if (nyugyokuLikelihood > 0.08) {
    const nyuGlyphs = uniqueGlyphs(['玉', ...ownCampGlyphs], 3);
    const nyuLabel =
      isOwnKingEntered && nyuProgress.points >= 22
        ? '入玉宣言完成'
        : '入玉推進';
    pushProposal(
      'nyugyoku_push',
      nyuLabel,
      nyuGlyphs,
      clampNumber(nyugyokuLikelihood, 0.12, 1.0),
      `入玉27点法ルート（敵陣${nyuProgress.piecesInEnemyCamp}/10枚・${nyuProgress.points}/${nyuProgress.requiredPoints}点）へ進めます。`,
    );
  }

  proposals.sort((a, b) => b.arbitratedScore - a.arbitratedScore);
  const primaryProposal = proposals[0];
  const secondaryProposal =
    proposals.length >= 2 && proposals[1].arbitratedScore >= primaryProposal.arbitratedScore * 0.62
      ? proposals[1]
      : undefined;

  // Map winning proposal back to legacy `mode` for 100% compatibility
  const needsDefense = rawNeedsDefense && !(hasLiveMateOrHisshi && !inCheckNow);
  const allOutThreshold = lastAllOutModeCache[side] ? 3 : 4;
  let mode: KingCommanderMode;
  if (
    primaryProposal.category === 'defend_intercept' ||
    (needsDefense && ownDanger >= 0.72)
  ) {
    mode = 'defend';
  } else if (primaryProposal.category === 'fortify_link') {
    mode = 'fortify';
  } else if (
    primaryProposal.category === 'endgame_close' ||
    primaryProposal.category === 'nyugyoku_push' ||
    endgameReadiness >= allOutThreshold ||
    isOwnKingEntered
  ) {
    mode = 'all_out';
  } else {
    mode = 'breakthrough';
  }

  let sector: {cols: number[]; focus: {row: number; col: number}};
  if (mode === 'defend' || mode === 'fortify') {
    sector = ownSector;
  } else if (mode === 'all_out') {
    sector = endgameSector;
  } else {
    sector = btSector;
    if (updateHysteresis) {
      lastBreakthroughColCache[side] = {
        col: btSector.primaryCol,
        ply: plyCount,
      };
    }
  }
  if (updateHysteresis) {
    lastAllOutModeCache[side] = mode === 'all_out';
  }

  const targetCols = Array.from(new Set(sector.cols)).sort((a, b) => a - b);
  const targetFiles = targetCols.map((c) => 9 - c).sort((a, b) => a - b);

  const primaryPiecesText = primaryProposal.pieces.join('・');
  const proposalLabel = `提案：${primaryProposal.label}（${primaryPiecesText}）`;
  const secondaryTag = secondaryProposal ? '＋連携' : undefined;

  const summaryLabel = proposalLabel;
  const secondaryDetail = secondaryProposal
    ? `\n副提案：${secondaryProposal.label}（${secondaryProposal.pieces.join('・')}）— ${secondaryProposal.detail}`
    : '';
  const detailTooltip = `玉司令・駒連携｜${proposalLabel}\n${primaryProposal.detail}${secondaryDetail}`;

  let modeLabel: string;
  if (mode === 'defend') {
    modeLabel = '自玉防衛';
  } else if (mode === 'fortify') {
    modeLabel = '囲い固め';
  } else if (mode === 'all_out') {
    modeLabel = isOwnKingEntered && nyuProgress.points >= 22 ? '総攻撃・入玉' : '総攻撃';
  } else {
    modeLabel = '主戦場突破';
  }

  const snapshot: KingCommanderSnapshot = {
    defMap,
    crisisStatus,
    campCrisis,
    intrudingMajors,
    trappedEnemyMajors,
    breakthroughScores: btSector.scores,
    breakthroughPrimaryCol: btSector.primaryCol,
    breakthroughLinkedCol: btSector.linkedCol,
    nyuProgress,
    factors,
    proposals,
    endgameReadiness,
  };

  return {
    mode,
    modeLabel,
    targetFiles,
    targetCols,
    focusSquare: sector.focus,
    summaryLabel,
    proposalLabel,
    secondaryTag,
    primaryProposal,
    secondaryProposal,
    proposals,
    factors: {
      ...factors,
      riskTolerance: computeCommanderRiskTolerance(
        factors,
        mode,
        opts?.style ?? 'balanced',
        opts?.tacticalBias ?? 'balanced',
        opts?.defenseStyle ?? 'auto',
      ),
    },
    snapshot: {
      ...snapshot,
      factors: {
        ...factors,
        riskTolerance: computeCommanderRiskTolerance(
          factors,
          mode,
          opts?.style ?? 'balanced',
          opts?.tacticalBias ?? 'balanced',
          opts?.defenseStyle ?? 'auto',
        ),
      },
    },
    detailTooltip,
    endgameReadiness,
  };
}


interface RookForwardSightline {
  blockedByOwnNonPawn: boolean;
  ownPawnCount: number;
  ownPawnRelRow: number;
  aimsAtEnemyKing: boolean;
  aimsAtEnemyMajor: boolean;
}


/**
 * Inspects an unpromoted Rook's forward file sightline toward the enemy camp (`歩の陰から相手玉筋を睨むX線`):
 * - Detects whether any own non-pawn piece (`N`/`S`/`G`/`B`/`L`/`K`/promoted) blocks ahead of the Rook
 *   (e.g. `３七桂` blocking `３八飛`).
 * - Counts own unpromoted Pawns ahead on the file (and records `ownPawnRelRow`, e.g. `4` for `２五歩`).
 * - Detects whether `enemyKing` or an enemy `BISHOP`/`ROOK` (e.g. `２一玉`・`２二角`) sits ahead on this file!
 */
export function analyzeRookForwardSightline(
  board: Board,
  rookR: number,
  rookC: number,
  side: Side,
  enemyKing: [number, number] | null,
): RookForwardSightline {
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  let blockedByOwnNonPawn = false;
  let ownPawnCount = 0;
  let ownPawnRelRow = -1;
  let aimsAtEnemyKing = false;
  let aimsAtEnemyMajor = false;

  let r = rookR + forwardDir;
  while (inBounds(r, rookC)) {
    const p = board[r][rookC];
    if (p) {
      if (p.side === side) {
        if (p.type === 'P' && !p.promoted) {
          ownPawnCount += 1;
          ownPawnRelRow = side === 'SENTE' ? r : 8 - r;
        } else {
          // Own Knight / Silver / Gold / Bishop / Lance / King / promoted piece clogs the file
          // before reaching enemy camp (`relRow > 2`)
          const relR = side === 'SENTE' ? r : 8 - r;
          if (relR >= 2) {
            blockedByOwnNonPawn = true;
          }
        }
      } else if (p.side === opp) {
        if (p.type === 'K') {
          aimsAtEnemyKing = true;
        } else if (p.type === 'B' || p.type === 'R') {
          aimsAtEnemyMajor = true;
        }
      }
    }
    r += forwardDir;
  }

  if (
    enemyKing &&
    enemyKing[1] === rookC &&
    (side === 'SENTE' ? enemyKing[0] < rookR : enemyKing[0] > rookR)
  ) {
    aimsAtEnemyKing = true;
  }

  return {
    blockedByOwnNonPawn,
    ownPawnCount,
    ownPawnRelRow,
    aimsAtEnemyKing,
    aimsAtEnemyMajor,
  };
}


/**
 * Upgrade 2 — 4-Purpose Autonomy Verification for ANY advanced blocked Lance (`香車` 全段対応):
 * Checks whether an unpromoted `LANCE` at `(r, c)` (off its back rank, with own unpromoted `PAWN`
 * still blocking ahead on file `c`) serves ANY of the 4 genuine Shogi purposes:
 *  1. Own King shelter/tuck (`自玉の潜り・囲い`): `|ownKing.col - c| <= 2` and 1 step off back rank (`relRow === 7`).
 *  2. Enemy-King-side edge attack coordination (`相手玉側への端攻め連動`): `|oppKing.col - c| <= 2` AND
 *     pushed edge Pawn (`relRow <= 4`) or friendly Rook/Silver actively pressing that edge.
 *  3. Back-rank Major highway (`最下段の大駒横道づくり`): own `ROOK`/`PROMOTED_ROOK` is on own back rank
 *     and benefits from horizontal clearance.
 *  4. Crisis evasion / active defense (`危機回避・自玉受け`): back-rank square `(backRow, c)` is attacked
 *     by an enemy piece (e.g. Bishop diagonal), OR the Lance currently defends an attacked friendly piece,
 *     OR blocks a direct sliding threat to own King.
 * Returns `false` if NONE of these 4 purposes holds -> triggers clear `-95` zero-purpose penalty!
 */
/**
 * Detects a blocked unpromoted enemy Rook sitting ahead on the exact same outer edge file `c`
 * (e.g. `26. △９二飛` behind `９三歩` and/or `９七歩`). Lifting our opposite-flank corner Lance
 * (`relRow === 7`, `fileDist >= 3`) directly into that file exposes it to future pins/attacks
 * while vacating the back-rank corner with zero defensive help to our King.
 */
function hasBlockedEnemyRookOnEdgeFile(
  board: Board,
  lanceR: number,
  c: number,
  side: Side,
): boolean {
  if (c !== 0 && c !== 8) return false;
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  let blockers = 0;
  let rr = lanceR + forwardDir;
  while (inBounds(rr, c)) {
    const p = board[rr][c];
    if (p) {
      if (p.side === opp && p.type === 'R' && !p.promoted) {
        return blockers >= 1;
      }
      blockers += 1;
    }
    rr += forwardDir;
  }
  return false;
}


/** 香移動の目的判定 Purpose 1: 自玉の隅潜り・穴熊囲い（挙動不変抽出） */
function hasBlockedLanceCornerTuckPurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  opp: Side,
  backRow: number,
  forwardDir: number,
  relRow: number,
  ownKing: [number, number] | null,
  allowAnagumaTactic: boolean,
): boolean {
  // Purpose 1: Own King genuinely tucking into that corner (`自玉の潜り・穴熊囲い` — e.g. △１二香 with ２二玉/１一玉)
  // Fix 2.3 & P2 #9: Neither `colDiff === 2` nor `colDiff === 1` (e.g. Mino `２八玉`) alone may
  // exempt useless corner-lance moves (`１八香` / `９八香`) without an Anaguma Gold/Silver shell or tactic!
  if (
    ownKing === null ||
    (c !== 0 && c !== 8) ||
    Math.abs(ownKing[1] - c) > 2 ||
    relRow !== 7
  ) {
    return false;
  }
  const ownKingRel = side === 'SENTE' ? ownKing[0] : 8 - ownKing[0];
  const cornerOcc = board[backRow][c];
  const cornerBlockedByOwnNonKing = Boolean(
    cornerOcc && cornerOcc.side === side && cornerOcc.type !== 'K',
  );
  const cornerUnderAttack = isSquareAttackedBy(board, backRow, c, opp);
  if (ownKingRel < 7 || cornerBlockedByOwnNonKing) {
    return false;
  }
  const colDiff = Math.abs(ownKing[1] - c);
  if (colDiff === 0) {
    return true; // King already tucked inside this corner!
  }
  if (colDiff === 1 && !cornerUnderAttack) {
    const adjCol = ownKing[1];
    const hasCornerAnagumaShell =
      allowAnagumaTactic ||
      Boolean(
        (inBounds(backRow, adjCol) &&
          board[backRow][adjCol]?.side === side &&
          (board[backRow][adjCol]?.type === 'G' ||
            board[backRow][adjCol]?.type === 'S')) ||
          (inBounds(r, adjCol) &&
            board[r][adjCol]?.side === side &&
            (board[r][adjCol]?.type === 'G' ||
              board[r][adjCol]?.type === 'S')),
      );
    if (hasCornerAnagumaShell) {
      return true;
    }
  }
  if (colDiff === 2 && !cornerUnderAttack) {
    // Require completely open tuck lane (`!backWalled && !lanceWalled`, e.g. NOT blocked by `２二角`)
    // AND real Anaguma sheltering support (or explicit Anaguma tactic).
    const midCol = (c + ownKing[1]) >> 1;
    const midBack = board[backRow][midCol];
    const midLance = board[r][midCol];
    const backWalled = Boolean(
      midBack && midBack.side === side && midBack.type !== 'K',
    );
    const lanceWalled = Boolean(
      midLance && midLance.side === side && midLance.type !== 'K',
    );
    if (!backWalled && !lanceWalled) {
      let hasCornerShellSupport = allowAnagumaTactic;
      for (let dr = -1; dr <= 1 && !hasCornerShellSupport; dr++) {
        const rr = backRow + dr * forwardDir;
        if (!inBounds(rr, 0)) continue;
        for (const sc of [c, midCol]) {
          const sp = board[rr]?.[sc];
          if (sp && sp.side === side && (sp.type === 'G' || sp.type === 'S')) {
            hasCornerShellSupport = true;
            break;
          }
        }
      }
      if (hasCornerShellSupport) {
        return true;
      }
    }
  }
  return false;
}

/** 香移動の目的判定 Purpose 2 & 2b: 連携端攻め・同筋味方飛龍の後方支援（挙動不変抽出） */
function hasBlockedLanceEdgeAttackPurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  opp: Side,
  forwardDir: number,
  relRow: number,
  isOppositeFlank: boolean,
  blockedEnemyRookAhead: boolean,
  oppKing: [number, number] | null,
): boolean {
  // Purpose 2: Coordinated edge attack aligned with enemy King & ACTIVE attacking Rook
  // Fix 2.2 + Loophole 1 fix: Do NOT treat a stagnant friendly edge pawn stopped at rank 5
  // (`▲１五歩` / `▲９五歩` etc.) as an active breakthrough warranting an edge-lance advance!
  // Require open edge file (`-1`), penetration past rank 5 (`<= 3`), active pawn clash/tension,
  // or an active Rook/Major operating on that edge file.
  const ownPawnRelEdge = getOwnPawnRelRowOnCol(board, c, side);
  const isActiveEdgeAttackingRook = (
    rr: number,
    cc: number,
    promoted: boolean,
  ): boolean => {
    const rrRel = side === 'SENTE' ? rr : 8 - rr;
    if (promoted) return true;
    if (rrRel <= 4) return true;
    return !hasBlockingOwnPawnAheadOnCol(board, rr, cc, side);
  };
  let hasActiveOwnRookOnEdgeFile = false;
  for (let rr = 0; rr < 9; rr++) {
    const fpEdge = board[rr][c];
    if (
      fpEdge &&
      fpEdge.side === side &&
      fpEdge.type === 'R' &&
      isActiveEdgeAttackingRook(rr, c, fpEdge.promoted)
    ) {
      hasActiveOwnRookOnEdgeFile = true;
      break;
    }
  }
  const hasRank5EdgeTension = (() => {
    if (ownPawnRelEdge !== 4) return false;
    const pawnR = side === 'SENTE' ? 4 : 4; // rank 5 is row 4 for both sides
    const frontR = pawnR + forwardDir;
    if (inBounds(frontR, c)) {
      const oppFront = board[frontR][c];
      if (oppFront && oppFront.side === opp) return true; // Matching pawn clash / immediate piece contact
    }
    if (isSquareAttackedBy(board, pawnR, c, opp)) return true; // Actively contested pawn
    return hasActiveOwnRookOnEdgeFile;
  })();
  const hasOpenOrPushedEdgeBreak =
    ownPawnRelEdge === -1 || ownPawnRelEdge <= 3 || hasRank5EdgeTension;
  const isDormantLowRankEdgeLance =
    relRow === 7 &&
    (!hasOpenOrPushedEdgeBreak || (isOppositeFlank && blockedEnemyRookAhead));

  if (
    !isDormantLowRankEdgeLance &&
    hasActiveOwnRookOnEdgeFile &&
    oppKing !== null &&
    Math.abs(oppKing[1] - c) <= 2
  ) {
    return true;
  }
  // Purpose 2b: Real direct friendly Rook/Dragon support on the same edge file
  // (e.g. `▲１八香` directly backing own `▲１七飛` when open, promoted, or under attack).
  if (c === 0 || c === 8) {
    let scanRookR = r + forwardDir;
    while (inBounds(scanRookR, c)) {
      const occR = board[scanRookR][c];
      if (occR) {
        if (
          occR.side === side &&
          occR.type === 'R' &&
          (occR.promoted ||
            isSquareAttackedBy(board, scanRookR, c, opp) ||
            !hasBlockingOwnPawnAheadOnCol(board, scanRookR, c, side))
        ) {
          return true;
        }
        break;
      }
      scanRookR += forwardDir;
    }
  }
  if (
    !isDormantLowRankEdgeLance &&
    oppKing !== null &&
    Math.abs(oppKing[1] - c) <= 1
  ) {
    const cMin = Math.max(0, c - 1);
    const cMax = Math.min(8, c + 1);
    let edgeAttackers = 0;
    for (let rr = 0; rr < 9; rr++) {
      const rrRel = side === 'SENTE' ? rr : 8 - rr;
      if (rrRel > 5) continue;
      for (let cc = cMin; cc <= cMax; cc++) {
        const fp = board[rr][cc];
        if (!fp || fp.side !== side) continue;
        if (
          fp.type === 'R' &&
          isActiveEdgeAttackingRook(rr, cc, fp.promoted) &&
          (cc === c || rrRel <= 4)
        ) {
          return true;
        }
        if (rrRel <= 4 && fp.type === 'N' && hasOpenOrPushedEdgeBreak) {
          return true; // Advanced Knight spearhead paired with active edge break
        }
        if (
          (fp.type === 'R' && isActiveEdgeAttackingRook(rr, cc, fp.promoted)) ||
          fp.type === 'S' ||
          (fp.type === 'B' && (fp.promoted || rrRel <= 4)) ||
          (fp.promoted && fp.type !== 'K')
        ) {
          edgeAttackers += 1;
        }
      }
    }
    if ((hasOpenOrPushedEdgeBreak && edgeAttackers >= 1) || edgeAttackers >= 2) {
      return true;
    }
  }
  return false;
}

/** 香移動の目的判定 Purpose 3: 危機にある飛車の退路確保（挙動不変抽出） */
function hasBlockedLanceRookEscapePurpose(
  board: Board,
  c: number,
  side: Side,
  opp: Side,
  backRow: number,
  isOppositeFlank: boolean,
  blockedEnemyRookAhead: boolean,
): boolean {
  // Purpose 3 (Loophole 3 fix): Back-rank Rook escape highway ONLY when that Rook faces a
  // real profitable attack right now (NOT a zero-gain Rook poke!), and NEVER treat lifting
  // an opposite-flank corner Lance directly into a blocked enemy Rook's file (`△９二飛`) as a safe escape!
  if (isOppositeFlank && blockedEnemyRookAhead) {
    return false;
  }
  for (let rc = 0; rc < 9; rc++) {
    if (rc === c) continue;
    const bp = board[backRow][rc];
    if (!bp || bp.side !== side || bp.type !== 'R') continue;
    if (!isSquareAttackedBy(board, backRow, rc, opp)) continue;
    if (computeEnhancedStandingSee(board, backRow, rc) < FREE_PAWN_SEE_THRESHOLD) {
      continue;
    }
    const step = rc < c ? 1 : -1;
    let cc = rc + step;
    let walled = false;
    while (cc !== c) {
      const mid = board[backRow][cc];
      if (mid && mid.side === side && mid.type !== 'K') {
        walled = true;
        break;
      }
      cc += step;
    }
    if (!walled) {
      return true;
    }
  }
  return false;
}

/** 香移動の目的判定 Purpose 4a/4b & Fix 2.1: 危機回避・直進利き防御・新規防御利きの増加（挙動不変抽出） */
function hasBlockedLanceDefensePurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  opp: Side,
  backRow: number,
  forwardDir: number,
  relRow: number,
  ownKing: [number, number] | null,
): boolean {
  // Purpose 4a (Loophole 3 & self-cancellation fix): Crisis evasion (`危機回避`).
  // Strictly distinguishes:
  //  - Unpromoted enemy `B`/`R` attacking the corner `(backRow, c)`: vacating the corner
  //    gifts a free `馬`/`龍` promotion (`▲９一角成` / `▲１一飛成`), so NEVER exempt!
  //  - Already-promoted enemy `馬`/`龍` directly attacking `(backRow, c)` with NO unpromoted
  //    enemy `B`/`R` able to promote onto that corner AND safe landing (`SEE === 0`):
  //    genuine crisis evasion of the Lance (no longer self-cancelled!).
  const isCornerSquare = c === 0 || c === 8;
  const backCornerAttackedByPromotedMajor = (() => {
    const attackers = findCheckingSquares(board, backRow, c, opp);
    for (let i = 0; i < attackers.length; i++) {
      const [ar, ac] = attackers[i];
      const ap = board[ar]?.[ac];
      if (
        ap &&
        ap.side === opp &&
        ap.promoted &&
        (ap.type === 'R' || ap.type === 'B')
      ) {
        return true;
      }
    }
    return false;
  })();
  if (
    backCornerAttackedByPromotedMajor &&
    !(isCornerSquare &&
      isSquareTargetedByPromotingEnemyMajor(board, backRow, c, side)) &&
    computeEnhancedStandingSee(board, r, c) === 0
  ) {
    return true;
  }
  if (
    ownKing !== null &&
    Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1])) <= 1
  ) {
    // Fix ②.2 (Purpose 4b): A Shogi Lance moves strictly straight forward and CANNOT defend
    // diagonally or sideways (e.g. `57. ▲１七香` beside `２八玉`). Exempt ONLY when:
    //  (a) It occupies a genuine Anaguma edge-King fortress slot directly ahead of ownKing
    //      tucked on that corner edge file (`１九`/`９九`/`１一`/`９一`), OR
    //  (b) It blocks an active enemy sliding ray toward ownKing, OR
    //  (c) Its straight forward ray directly attacks an enemy piece threatening ownKing's ring
    //      or defends an attacked own-King-adjacent square/piece on the same file.
    const isAnagumaCornerFortressSlot =
      (c === 0 || c === 8) &&
      relRow === 7 &&
      ownKing[0] === backRow &&
      ownKing[1] === c;
    if (isAnagumaCornerFortressSlot) {
      return true;
    }
    if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
      return true;
    }
    let scanKr = r + forwardDir;
    while (inBounds(scanKr, c)) {
      const sqPiece = board[scanKr][c];
      const adjOwnK =
        Math.max(Math.abs(scanKr - ownKing[0]), Math.abs(c - ownKing[1])) <= 1;
      if (sqPiece) {
        if (sqPiece.side === opp) {
          const distOppToOwnK = Math.max(
            Math.abs(scanKr - ownKing[0]),
            Math.abs(c - ownKing[1]),
          );
          if (
            distOppToOwnK <= 2 &&
            (adjOwnK ||
              isPieceAtSquareAttackingTarget(
                board,
                scanKr,
                c,
                ownKing[0],
                ownKing[1],
              ))
          ) {
            return true;
          }
        } else if (
          sqPiece.side === side &&
          adjOwnK &&
          isSquareAttackedBy(board, scanKr, c, opp)
        ) {
          return true;
        }
        break;
      }
      if (adjOwnK && isSquareAttackedBy(board, scanKr, c, opp)) {
        return true;
      }
      scanKr += forwardDir;
    }
  }
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
    return true; // Blocking direct enemy sliding threat to own King
  }
  // Fix 2.1: Grant forward-ray defense exemption ONLY if advancing creates STRICTLY NEW defense
  // compared to staying on the home rank (i.e. NOT merely moving 1 square along the same empty file
  // while continuing to defend the exact same edge pawn!).
  let hasBlockerBehindFromHome = false;
  let backScan = backRow + forwardDir;
  while (backScan !== r && inBounds(backScan, c)) {
    if (board[backScan][c] !== null) {
      hasBlockerBehindFromHome = true;
      break;
    }
    backScan += forwardDir;
  }
  if (hasBlockerBehindFromHome) {
    let scanR = r + forwardDir;
    while (inBounds(scanR, c)) {
      const ahead = board[scanR][c];
      if (ahead) {
        if (ahead.side === side && isSquareAttackedBy(board, scanR, c, opp)) {
          return true;
        }
        break;
      }
      scanR += forwardDir;
    }
  }
  return false;
}

export function hasGenuineBlockedLancePurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  allowAnagumaTactic = false,
): boolean {
  const opp = oppositeSide(side);
  const backRow = side === 'SENTE' ? 8 : 0;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const relRow = side === 'SENTE' ? r : 8 - r;
  const isOppositeFlank =
    ownKing !== null && Math.abs(ownKing[1] - c) >= 3;
  const blockedEnemyRookAhead =
    (c === 0 || c === 8) && hasBlockedEnemyRookOnEdgeFile(board, r, c, side);

  if (
    hasBlockedLanceCornerTuckPurpose(
      board,
      r,
      c,
      side,
      opp,
      backRow,
      forwardDir,
      relRow,
      ownKing,
      allowAnagumaTactic,
    )
  ) {
    return true;
  }
  if (
    hasBlockedLanceEdgeAttackPurpose(
      board,
      r,
      c,
      side,
      opp,
      forwardDir,
      relRow,
      isOppositeFlank,
      blockedEnemyRookAhead,
      oppKing,
    )
  ) {
    return true;
  }
  if (
    hasBlockedLanceRookEscapePurpose(
      board,
      c,
      side,
      opp,
      backRow,
      isOppositeFlank,
      blockedEnemyRookAhead,
    )
  ) {
    return true;
  }
  return hasBlockedLanceDefensePurpose(
    board,
    r,
    c,
    side,
    opp,
    backRow,
    forwardDir,
    relRow,
    ownKing,
  );
}


/**
 * Unified corner/edge-lance purposelessness detector (closes Loophole b — missing edge pawn):
 * Returns `true` when an unpromoted edge Lance (`c === 0 || c === 8`) lifted off its true
 * home rank (`relRow < 8`) is EITHER:
 *  - blocked by an own unpromoted pawn ahead (`blockedByOwnPawn`), OR
 *  - lifted one rank (`relRow === 7`, e.g. `▲１八香`/`△１二香`/`▲９八香`/`△９二香`) on the
 *    opposite flank from own King (`fileDist >= 3`) even when the edge pawn is gone/captured,
 * AND serves NO genuine tactical, Rook-file support, Anaguma, or crisis-defense purpose.
 */
export function isUnpurposefulCornerOrBlockedLance(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  allowAnagumaTactic = false,
): boolean {
  if (c !== 0 && c !== 8) return false;
  const relRow = side === 'SENTE' ? r : 8 - r;
  if (relRow >= 8) return false;

  const isOppositeFlank = ownKing !== null && Math.abs(ownKing[1] - c) >= 3;
  const blockedByOwnPawn = hasBlockingOwnPawnAheadOnCol(board, r, c, side);
  const oppositeFlankLifted = isOppositeFlank && relRow === 7;
  if (!blockedByOwnPawn && !oppositeFlankLifted) return false;

  if (
    hasGenuineBlockedLancePurpose(
      board,
      r,
      c,
      side,
      ownKing,
      oppKing,
      allowAnagumaTactic,
    )
  ) {
    return false;
  }

  // If the edge pawn is gone (`!blockedByOwnPawn`), still exempt an opposite-flank lifted
  // Lance that directly targets an immediate valuable enemy piece / King along the open file
  // (without handing the opponent a free corner promotion via an unpromoted R/B ray).
  if (!blockedByOwnPawn) {
    const opp = oppositeSide(side);
    const backRow = side === 'SENTE' ? 8 : 0;
    const forwardDir = side === 'SENTE' ? -1 : 1;
    const opensCornerToPromo = isSquareTargetedByPromotingEnemyMajor(
      board,
      backRow,
      c,
      side,
    );
    if (!opensCornerToPromo) {
      let rr = r + forwardDir;
      while (inBounds(rr, c)) {
        const occ = board[rr][c];
        if (occ) {
          if (occ.side === opp) {
            const isValuableTarget =
              occ.type === 'K' ||
              occ.type === 'R' ||
              occ.type === 'B' ||
              occ.type === 'G' ||
              occ.type === 'S' ||
              occ.promoted;
            if (
              isValuableTarget &&
              (Math.abs(rr - r) <= 3 || !isSquareAttackedBy(board, rr, c, opp))
            ) {
              return false;
            }
          }
          break;
        }
        rr += forwardDir;
      }
    }
  }

  return true;
}


/**
 * Upgrade 1 Helper (`玉の序中盤の安全規律`):
 * Returns true when own King's back-2-rank sector faces a genuine active mate/check-zone
 * crisis (check, 2+ attacked ring squares, unplugged Major ring threat, or 2+ enemy strong
 * pieces invading within distance 2) that justifies early escape (`早逃げ`).
 */
export function hasBackTwoRankKingCrisis(
  board: Board,
  side: Side,
  ownKing: [number, number] | null,
  defMap: OwnKingDefensiveMap,
): boolean {
  if (!ownKing) return false;
  if (isInCheck(board, side)) return true;
  if (defMap.threatenedRingCount >= 2) return true;
  if (defMap.majorThreatRingCount >= 1 && defMap.unpluggedWeakCount >= 1) {
    return true;
  }
  if (defMap.enemyStrongWithin2 >= 2) return true;
  if (
    defMap.threatenedRingCount >= 1 &&
    countKingSafeEscapes(board, side) <= 1
  ) {
    return true;
  }
  return false;
}


/**
 * Finds a safe corner column (`0` or `8`) where `side`'s corner Lance has stepped up 1 rank
 * for Anaguma tuck (`１二香`/`９二香` for GOTE, `９八香`/`１八香` for SENTE) and the corner
 * behind it is empty or holds own King without immediate enemy pieces within distance 2.
 * Returns `-1` if no safe Anaguma corner Lance is present.
 */
export function findAnagumaCornerLanceCol(
  board: Board,
  side: Side,
  ownKing: [number, number] | null,
): number {
  const opp = oppositeSide(side);
  const backRow = side === 'SENTE' ? 8 : 0;
  const lanceRow = side === 'SENTE' ? 7 : 1;
  let bestCol = -1;
  let bestDist = 99;

  for (let ci = 0; ci < 2; ci++) {
    const lCol = ci === 0 ? 0 : 8;
    // Fix 2A: Strictly match Anaguma corner Lance to ownKing's flank AND require fileDist <= 2
    // so a King at `４一` (`fileDist = 3`) never authorizes `１二香` as an Anaguma lance!
    if (ownKing !== null) {
      if (ownKing[1] <= 3 && lCol === 8) continue;
      if (ownKing[1] >= 5 && lCol === 0) continue;
      if (Math.abs(ownKing[1] - lCol) > 2) continue;
    }
    const lp = board[lanceRow][lCol];
    if (!lp || lp.side !== side || lp.type !== 'L' || lp.promoted) continue;
    const cornerOcc = board[backRow][lCol];
    const cornerFreeOrKing =
      cornerOcc === null ||
      (cornerOcc.side === side && cornerOcc.type === 'K');
    if (!cornerFreeOrKing) continue;

    let cornerThreatened = false;
    const crMin = Math.max(0, backRow - 2);
    const crMax = Math.min(8, backRow + 2);
    const ccMin = Math.max(0, lCol - 2);
    const ccMax = Math.min(8, lCol + 2);
    for (let rr = crMin; rr <= crMax && !cornerThreatened; rr++) {
      for (let cc = ccMin; cc <= ccMax; cc++) {
        const ep = board[rr][cc];
        if (ep && ep.side === opp && ep.type !== 'K') {
          cornerThreatened = true;
          break;
        }
      }
    }
    if (cornerThreatened) continue;

    if (ownKing && Math.abs(ownKing[1] - lCol) === 2) {
      const midCol = (lCol + ownKing[1]) >> 1;
      const mb = board[backRow][midCol];
      const ml = board[lanceRow][midCol];
      if (
        mb &&
        mb.side === side &&
        mb.type !== 'K' &&
        ml &&
        ml.side === side &&
        ml.type !== 'K'
      ) {
        continue; // Corner walled off from King by own pieces on intermediate file
      }
    }

    const kDist = ownKing ? Math.abs(ownKing[1] - lCol) : 4;
    if (kDist < bestDist) {
      bestDist = kDist;
      bestCol = lCol;
    }
  }
  return bestCol;
}


/**
 * Checks whether the single piece standing at `(r, c)` directly attacks/covers `(targetR, targetC)`.
 * Zero heap allocations. Used for Fix 2 (precious drop verification) & Fix 3 (intruder eviction).
 */
export function isPieceAtSquareAttackingTarget(
  board: Board,
  r: number,
  c: number,
  targetR: number,
  targetC: number,
): boolean {
  const p = board[r]?.[c];
  if (!p || (r === targetR && c === targetC)) return false;
  const dr = targetR - r;
  const dc = targetC - c;
  const absR = Math.abs(dr);
  const absC = Math.abs(dc);
  const forwardDir = p.side === 'SENTE' ? -1 : 1;
  const fdr = dr * forwardDir;

  if (p.type === 'K') {
    return absR <= 1 && absC <= 1;
  }

  if (!p.promoted) {
    if (p.type === 'P') return fdr === 1 && dc === 0;
    if (p.type === 'N') return fdr === 2 && absC === 1;
    if (p.type === 'G') {
      return absR <= 1 && absC <= 1 && !(fdr === -1 && absC === 1);
    }
    if (p.type === 'S') {
      return (
        absR <= 1 &&
        absC <= 1 &&
        (fdr === 1 || (fdr === -1 && absC === 1))
      );
    }
    if (p.type === 'L') {
      if (dc !== 0 || fdr <= 0) return false;
      let rr = r + forwardDir;
      while (rr !== targetR) {
        if (board[rr][c] !== null) return false;
        rr += forwardDir;
      }
      return true;
    }
  } else if (p.type !== 'R' && p.type !== 'B') {
    return absR <= 1 && absC <= 1 && !(fdr === -1 && absC === 1);
  }

  if (p.type === 'R') {
    if (p.promoted && absR === 1 && absC === 1) return true;
    if (dr !== 0 && dc !== 0) return false;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let rr = r + sr;
    let cc = c + sc;
    while (rr !== targetR || cc !== targetC) {
      if (board[rr][cc] !== null) return false;
      rr += sr;
      cc += sc;
    }
    return true;
  }

  if (p.type === 'B') {
    if (p.promoted && absR + absC === 1) return true;
    if (absR !== absC) return false;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let rr = r + sr;
    let cc = c + sc;
    while (rr !== targetR || cc !== targetC) {
      if (board[rr][cc] !== null) return false;
      rr += sr;
      cc += sc;
    }
    return true;
  }

  return false;
}


/**
 * 4-Purpose Precious Drop Verification (`中空・端の金・銀・桂・香打ちの4目的検証` —
 * `52. △４五金打` / `63. ▲１四金打` / `96. △９五金打` 根絶):
 * Verifies whether a precious drop (`G`/`S` always, or `N`/`L` when `phase >= 0.30`)
 * fulfills at least ONE of the 4 genuine Shogi purposes with ACTUAL attack/defense reach:
 *  1. Direct threat to enemy King:
 *     - Edge-file (`col === 0 || col === 8`) `G`/`S` drops MUST be adjacent (`chebOpp <= 1`)
 *       or give direct check (never pass merely on `chebOpp === 2` grazing a corner square!).
 *     - Non-edge `G`/`S` drops MUST directly attack `oppKing` or an unoccupied/enemy-occupied
 *       escape/guard square inside `oppKing`'s 8-ring (never pass merely on `chebOpp <= 2`!).
 *     - `N`/`L` drops check direct check, 8-ring attack, or Knight jump-square reach.
 *  2. Tactical piece threat / fork (directly attacks enemy Major `R`/`B`/`+R`/`+B`, or an
 *     under-defended enemy `G`/`S`/promoted piece, or forks 2+ valuable targets);
 *  3. Own King defense / shield (edge `G`/`S` requires `chebOwn <= 1`, slider block, or
 *     defending an attacked friendly Major / own-King guard within `cheb <= 2`; non-edge
 *     requires `chebOwn <= 1` or `chebOwn <= 2` covering `ownKing`'s 8-ring, slider block,
 *     or defending an attacked friendly Major / own-King guard within `cheb <= 2`);
 *  4. Coordinated Major-piece spearhead (non-edge drops supported by own `R`/`B`/`+R`/`+B`
 *     within Chebyshev <= 3 of `oppKing` attacking an enemy castle piece or penetration square).
 */
export function hasGenuinePreciousDropPurpose(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  phase: number,
): boolean {
  if (!move.isDrop) return true;
  const pt = move.pieceType;
  if (pt !== 'G' && pt !== 'S' && pt !== 'N' && pt !== 'L') return true;
  if ((pt === 'N' || pt === 'L') && phase < 0.3) return true;

  const opp = oppositeSide(side);
  const r = move.toRow;
  const c = move.toCol;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const isGoldOrSilver = pt === 'G' || pt === 'S';
  const isEdgeFile = c === 0 || c === 8;

  const chebOpp = oppKing
    ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
    : 9;
  const chebOwn = ownKing
    ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
    : 9;

  // Direct Check always passes purpose verification (blunder-checked separately by suicidal-check gate)
  if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) return true;

  // Collect squares actually attacked/defended by `(pt, unpromoted, side)` at `(r, c)`
  const reachSquares: [number, number][] = [];
  const dir = side === 'SENTE' ? 1 : -1;
  if (pt === 'G') {
    for (let i = 0; i < GOLD_STEP_DELTAS.length; i++) {
      const tr = r + GOLD_STEP_DELTAS[i][0] * dir;
      const tc = c + GOLD_STEP_DELTAS[i][1];
      if (inBounds(tr, tc)) reachSquares.push([tr, tc]);
    }
  } else if (pt === 'S') {
    for (let i = 0; i < SILVER_STEP_DELTAS.length; i++) {
      const tr = r + SILVER_STEP_DELTAS[i][0] * dir;
      const tc = c + SILVER_STEP_DELTAS[i][1];
      if (inBounds(tr, tc)) reachSquares.push([tr, tc]);
    }
  } else if (pt === 'N') {
    const tr = r + 2 * forwardDir;
    if (inBounds(tr, c - 1)) reachSquares.push([tr, c - 1]);
    if (inBounds(tr, c + 1)) reachSquares.push([tr, c + 1]);
  } else if (pt === 'L') {
    let tr = r + forwardDir;
    while (inBounds(tr, c)) {
      reachSquares.push([tr, c]);
      if (board[tr][c] !== null) break;
      tr += forwardDir;
    }
  }

  // Purpose 1: Direct threat to enemy King (actual attack reach!)
  if (isGoldOrSilver) {
    if (isEdgeFile) {
      // Edge-file (`1筋`/`9筋`) G/S drops: require direct adjacency (`chebOpp <= 1`)!
      // Eliminates stranded edge drops like `63. ▲１四金打` vs `３二玉` & `96. △９五金打` vs `７四玉`.
      if (chebOpp <= 1) return true;
    } else if (oppKing) {
      // Non-edge G/S drops: require actually attacking `oppKing` or an unoccupied / enemy-occupied
      // escape/guard square inside `oppKing`'s 8-ring!
      const [ekr, ekc] = oppKing;
      for (let i = 0; i < reachSquares.length; i++) {
        const [tr, tc] = reachSquares[i];
        const dRing = Math.max(Math.abs(tr - ekr), Math.abs(tc - ekc));
        if (dRing <= 1) {
          const occRing = board[tr][tc];
          if (occRing === null || occRing.side === opp) {
            return true;
          }
        }
      }
    }
  } else {
    // Knight / Lance drops (phase >= 0.30)
    if (
      oppKing &&
      countPieceKingRingAttacks(board, r, c, pt, false, side, oppKing) > 0
    ) {
      return true;
    }
    if (pt === 'N' && oppKing) {
      const nr = r + 2 * forwardDir;
      for (let dc = -1; dc <= 1; dc += 2) {
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        const dOpp = Math.max(
          Math.abs(nr - oppKing[0]),
          Math.abs(nc - oppKing[1]),
        );
        if (dOpp <= 2) return true;
        if (
          countPieceKingRingAttacks(
            board,
            nr,
            nc,
            'N',
            isInPromotionZone(nr, side),
            side,
            oppKing,
          ) > 0
        ) {
          return true;
        }
      }
    }
  }

  // Purpose 3: Own King defense / shield
  if (chebOwn <= 1) return true;
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) return true;
  if (
    !isEdgeFile &&
    ownKing &&
    chebOwn <= 2 &&
    countPieceKingRingAttacks(board, r, c, pt, false, side, ownKing) > 0
  ) {
    return true;
  }

  // Purpose 2: Tactical piece threat / fork, Purpose 3b: Defends attacked friendly Major/King-guard,
  // Purpose 4: Coordinated Major-piece spearhead (non-edge G/S or N/L)
  let valuableEnemyHits = 0;
  const allowMajorSpearhead =
    !(isGoldOrSilver && isEdgeFile) &&
    chebOpp <= 3 &&
    hasFriendlyMajorSupport(board, r, c, side);

  for (let i = 0; i < reachSquares.length; i++) {
    const [tr, tc] = reachSquares[i];
    const occ = board[tr][tc];

    if (occ && occ.side === opp) {
      if (occ.type === 'K' || occ.type === 'R' || occ.type === 'B') {
        return true; // Direct attack on enemy King or Major!
      }
      if (occ.type === 'G' || occ.type === 'S' || occ.promoted) {
        valuableEnemyHits += 1;
        // Under-defended enemy Gold/Silver/promoted piece (or edge G/S directly attacking enemy G/S!)
        const oppDef = countSquareDefenders(board, tr, tc, opp);
        const ownAttWithDrop = countSquareDefenders(board, tr, tc, side) + 1;
        if (oppDef === 0 || ownAttWithDrop > oppDef) {
          return true;
        }
        // Purpose 4a: Major-supported drop within cheb <= 3 attacking an enemy castle piece
        if (
          allowMajorSpearhead &&
          oppKing !== null &&
          Math.max(Math.abs(tr - oppKing[0]), Math.abs(tc - oppKing[1])) <= 2
        ) {
          return true;
        }
      } else if (occ.type === 'N' || occ.type === 'L') {
        const targetDistOpp = oppKing
          ? Math.max(Math.abs(tr - oppKing[0]), Math.abs(tc - oppKing[1]))
          : 9;
        if (targetDistOpp <= 3) {
          valuableEnemyHits += 1;
        }
      }
    } else if (occ && occ.side === side) {
      // Purpose 3b: Directly defends an attacked friendly Major (`R`/`B`) OR own-King castle guard
      // within Chebyshev <= 2 of `ownKing` (never excuse edge Gold drops behind a distant `と金`!)
      const isFriendlyMajor = occ.type === 'R' || occ.type === 'B';
      const isOwnKingGuard = Boolean(
        ownKing !== null &&
          Math.max(Math.abs(tr - ownKing[0]), Math.abs(tc - ownKing[1])) <= 2 &&
          (occ.type === 'G' || occ.type === 'S' || occ.promoted),
      );
      if (
        (isFriendlyMajor || isOwnKingGuard) &&
        isSquareAttackedBy(board, tr, tc, opp)
      ) {
        return true;
      }
    }

    // Purpose 4b: Major-supported non-edge drop within cheb <= 3 attacking enemy camp penetration square
    if (allowMajorSpearhead && isInPromotionZone(tr, side)) {
      if (
        oppKing !== null &&
        Math.max(Math.abs(tr - oppKing[0]), Math.abs(tc - oppKing[1])) <= 2
      ) {
        return true;
      }
    }
  }

  if (valuableEnemyHits >= 2) return true; // Fork of 2+ valuable targets

  return false;
}


/**
 * Collects ALL intruding enemy Majors (`飛`, `龍`, `角`, `馬` — including unpromoted `BISHOP` `角`!)
 * sitting within Chebyshev distance `<= 3` of `ownKing` (e.g. `71B`, `71+B`, `82R` vs `91K`).
 */
export function findIntrudingEnemyMajorsNearOwnKing(
  board: Board,
  side: Side,
  ownKing: [number, number] | null,
): [number, number][] {
  if (!ownKing) return [];
  const opp = oppositeSide(side);
  const [okr, okc] = ownKing;
  const list: [number, number][] = [];
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== opp) continue;
      if (p.type !== 'R' && p.type !== 'B') continue;
      if (Math.max(Math.abs(r - okr), Math.abs(c - okc)) <= 3) {
        list.push([r, c]);
      }
    }
  }
  return list;
}


/**
 * Counts safe escape squares for an enemy Major (`R`, `+R`, `B`, `+B`) at `(r, c)`.
 * A reachable square counts as "safe" if `opp` can step/slide there onto an empty square
 * or capture a friendly piece of `side` without being immediately attacked by `side`
 * (or defended only by a more expensive piece).
 */
function countEnemyMajorSafeEscapes(
  board: Board,
  r: number,
  c: number,
  type: 'R' | 'B',
  promoted: boolean,
  side: Side,
): number {
  const opp = oppositeSide(side);
  const majorVal = getBoardValue(type, promoted);
  let safeEscapes = 0;

  const checkSquare = (nr: number, nc: number): boolean => {
    const occ = board[nr][nc];
    if (occ && occ.side === opp) return false;
    const cheapestAttacker = findCheapestAttackerPacked(board, nr, nc, side, null);
    if (cheapestAttacker < 0) {
      return true;
    }
    const attSq = cheapestAttacker & 127;
    const attP = board[Math.floor(attSq / 9)]?.[attSq % 9];
    const attVal = attP ? getBoardValue(attP.type, attP.promoted) : 0;
    const occVal = occ ? getBoardValue(occ.type, occ.promoted) : 0;
    // Safe only if capturing >= major value or attacker is strictly costlier & square is defended by opp
    if (occVal >= majorVal) return true;
    if (attVal > majorVal && isSquareAttackedBy(board, nr, nc, opp)) return true;
    return false;
  };

  const slideDirs = type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
  for (let d = 0; d < 4; d++) {
    const dr = slideDirs[d][0];
    const dc = slideDirs[d][1];
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const occ = board[nr][nc];
      if (occ && occ.side === opp) break;
      if (checkSquare(nr, nc)) {
        safeEscapes += 1;
        if (safeEscapes >= 3) return safeEscapes;
      }
      if (occ) break;
      nr += dr;
      nc += dc;
    }
  }

  if (promoted) {
    const stepDirs = type === 'R' ? DIAG_DIRS : ORTHO_DIRS;
    for (let d = 0; d < 4; d++) {
      const nr = r + stepDirs[d][0];
      const nc = c + stepDirs[d][1];
      if (!inBounds(nr, nc)) continue;
      if (checkSquare(nr, nc)) {
        safeEscapes += 1;
        if (safeEscapes >= 3) return safeEscapes;
      }
    }
  }

  return safeEscapes;
}


/**
 * Finds ALL enemy Major pieces (`飛`, `龍`, `角`, `馬` — including unpromoted `角` & `飛`)
 * whose safe escape squares are `<= 2`.
 */
function findTrappedEnemyMajors(
  board: Board,
  side: Side,
): TrappedEnemyMajor[] {
  const opp = oppositeSide(side);
  const trapped: TrappedEnemyMajor[] = [];
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== opp) continue;
      if (p.type !== 'R' && p.type !== 'B') continue;
      const safeEscapes = countEnemyMajorSafeEscapes(
        board,
        r,
        c,
        p.type,
        p.promoted,
        side,
      );
      if (safeEscapes <= 2) {
        trapped.push({
          row: r,
          col: c,
          type: p.type,
          promoted: p.promoted,
          safeEscapes,
          glyph: pieceShortGlyph(p.type, p.promoted),
        });
      }
    }
  }
  trapped.sort((a, b) => a.safeEscapes - b.safeEscapes);
  return trapped;
}


/**
 * Collects short Japanese glyphs of friendly pieces actively attacking/supporting a target square.
 */
function collectParticipatingGlyphsForSquare(
  board: Board,
  side: Side,
  targetR: number,
  targetC: number,
  maxRadius = 3,
): string[] {
  const glyphs: string[] = [];
  // Direct attackers first (exact piece reach)
  const attackers = findCheckingSquares(board, targetR, targetC, side);
  for (let i = 0; i < attackers.length && glyphs.length < 4; i++) {
    const [ar, ac] = attackers[i];
    const ap = board[ar]?.[ac];
    if (ap && ap.side === side && ap.type !== 'K') {
      glyphs.push(pieceShortGlyph(ap.type, ap.promoted));
    }
  }
  // Then close-range supporting pieces
  if (glyphs.length < 2) {
    const rMin = Math.max(0, targetR - maxRadius);
    const rMax = Math.min(8, targetR + maxRadius);
    const cMin = Math.max(0, targetC - maxRadius);
    const cMax = Math.min(8, targetC + maxRadius);
    for (let rr = rMin; rr <= rMax && glyphs.length < 4; rr++) {
      for (let cc = cMin; cc <= cMax && glyphs.length < 4; cc++) {
        const p = board[rr][cc];
        if (!p || p.side !== side || p.type === 'K') continue;
        glyphs.push(pieceShortGlyph(p.type, p.promoted));
      }
    }
  }
  return uniqueGlyphs(glyphs, 3);
}


/**
 * Smooth continuous arbitration weights across all 7 parallel proposal categories.
 * NEVER hard-zeroes any category so multi-purpose (`一石二鳥`) moves naturally score higher!
 */
function computeProposalArbitrationWeights(
  factors: CommanderContextFactors,
): Record<ProposalCategory, number> {
  const {ownDanger, enemyProximity, nyugyokuLikelihood} = factors;
  return {
    endgame_close: 0.25 + 0.9 * enemyProximity - 0.1 * ownDanger,
    breakthrough:
      0.34 +
      0.56 * (1 - enemyProximity * 0.55) * (1 - ownDanger * 0.4),
    trap_major:
      0.38 + 0.52 * Math.max(0.35, ownDanger * 0.85 + enemyProximity * 0.65),
    defend_intercept: 0.18 + 1.08 * ownDanger,
    fortify_link:
      0.2 +
      0.58 * (1 - enemyProximity * 0.72) * (1 - nyugyokuLikelihood * 0.55),
    activate_support:
      0.22 + 0.46 * (1 - ownDanger * 0.5) * (1 - enemyProximity * 0.3),
    nyugyoku_push: 0.14 + 1.18 * nyugyokuLikelihood,
  };
}


// (Root proposals are passed explicitly to root-level `scoreMoveForOrdering` ONLY — zero module-global leak!)

export function buildFallbackAdoptedProposal(
  board: Board,
  move: ShogiMove,
  side: Side,
  kind: 'mate' | 'book' | 'defense' | 'emergency' | 'nyugyoku' | 'search',
  thinkingMode: AIThinkingMode = 'king_commander',
  bookLineName?: string,
): AdoptedProposalInfo {
  const fromP =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? board[move.fromRow]?.[move.fromCol]
      : null;
  const proposerLabel = pieceShortGlyph(
    move.pieceType,
    Boolean(fromP?.promoted || move.promote),
  );
  const moveKey = getDefenseMoveKey(move);
  const files = [9 - move.toCol];

  if (kind === 'mate') {
    return {
      moveKey,
      category: 'endgame_close',
      categories: ['endgame_close'],
      label: '詰み筋',
      proposerLabel,
      partnerLabels: [],
      reasonJa: '詰みを優先して決着へ',
      score: 100,
      isTacticalFallback: true,
      multiCount: 1,
      files,
      thinkingMode,
    };
  }
  if (kind === 'nyugyoku') {
    return {
      moveKey,
      category: 'nyugyoku_push',
      categories: ['nyugyoku_push'],
      label: '入玉宣言',
      proposerLabel: '玉',
      partnerLabels: [],
      reasonJa: '入玉宣言の条件を達成',
      score: 100,
      isTacticalFallback: true,
      multiCount: 1,
      files,
      thinkingMode,
    };
  }
  if (kind === 'book') {
    const cleanLineName = bookLineName?.trim();
    return {
      moveKey,
      category: 'fortify_link',
      categories: ['fortify_link'],
      label: cleanLineName ? `定跡：${cleanLineName}` : '定跡・序盤構想',
      proposerLabel,
      partnerLabels: [],
      reasonJa: cleanLineName
        ? `「${cleanLineName}」に沿って駒組を進行`
        : '定跡に沿って駒組を進行',
      score: 30,
      isTacticalFallback: true,
      multiCount: 1,
      files,
      thinkingMode,
    };
  }
  if (kind === 'defense') {
    return {
      moveKey,
      category: 'defend_intercept',
      categories: ['defend_intercept'],
      label: '危機対応',
      proposerLabel,
      partnerLabels: [],
      reasonJa: '詰み・王手回避を最優先',
      score: 80,
      isTacticalFallback: true,
      multiCount: 1,
      files,
      thinkingMode,
    };
  }
  if (kind === 'emergency') {
    return {
      moveKey,
      category: 'defend_intercept',
      categories: ['defend_intercept'],
      label: '実戦最善',
      proposerLabel,
      partnerLabels: [],
      reasonJa: '読みによる安全・最善手を選択',
      score: 25,
      isTacticalFallback: true,
      multiCount: 1,
      files,
      thinkingMode,
    };
  }
  void side;
  return {
    moveKey,
    category: 'activate_support',
    categories: ['activate_support'],
    label: '実戦調整',
    proposerLabel,
    partnerLabels: [],
    reasonJa: '読みを優先して形勢を整える',
    score: 20,
    isTacticalFallback: true,
    multiCount: 1,
    files,
    thinkingMode,
  };
}


/**
 * Resolves the actual `AdoptedProposalInfo` corresponding to the chosen move.
 * Returns the exact autonomous proposal from `plan.byMoveKey` if available,
 * otherwise returns an honest tactical fallback (NEVER fabricates fake cooperation!).
 */
/**
 * フェーズ5 (R5-4): 駒の自立モード向けに、選ばれた手とは別の「次善手1手」と「見送り理由」を
 * 数値評価値ゼロの自然な日本語1行で生成する。
 */
export function buildAltCandidateNoteJa(
  state: ShogiState,
  side: Side,
  chosenMove: ShogiMove,
  scored: RootScoredMove[],
  plan: PieceProposalPlan | null,
): string | undefined {
  const chosenKey = getDefenseMoveKey(chosenMove);

  let picked: {entry: RootScoredMove; reason: string} | null = null;
  const scanLimit = Math.min(scored.length, 6);
  for (let i = 0; i < scanLimit; i++) {
    const e = scored[i];
    const k = getDefenseMoveKey(e.move);
    if (k === chosenKey) continue;
    const prop = plan?.byMoveKey.get(k);
    if (e.isSeeBlunder) {
      picked = {entry: e, reason: '取られて損になりそう'};
      break;
    }
    const rs = prop?.riskSignals;
    if (rs && !prop?.readingHolds) {
      if (rs.seeRisk === 'heavy_loss') {
        picked = {entry: e, reason: '大きな駒損になりそう'};
        break;
      }
      if (rs.seeRisk === 'mild_sac') {
        picked = {entry: e, reason: '軽い捨て駒は見送り'};
        break;
      }
      if (rs.discoveredHangRisk) {
        picked = {entry: e, reason: '味方の紐が外れそう'};
        break;
      }
      if (rs.selfBlockRisk && !rs.selfBlockConstructive) {
        const g = rs.blockedMajorGlyphs[0];
        picked = {
          entry: e,
          reason: g ? `味方${g}の利きを遮りそう` : '味方の大駒の利きを遮りそう',
        };
        break;
      }
    }
    if (!picked) {
      picked = {
        entry: e,
        reason: prop?.label ? `${prop.label}狙いだが本手を優先` : '本手を優先',
      };
    }
  }
  if (!picked) return undefined;
  return `見送り：${formatKifuNotation(state, picked.entry.move, side)}（${picked.reason}）`;
}


export function resolveAdoptedProposalForMove(
  board: Board,
  move: ShogiMove,
  side: Side,
  plan: PieceProposalPlan | null,
  isDefensiveEmergency = false,
  thinkingMode: AIThinkingMode = 'king_commander',
): AdoptedProposalInfo {
  const mKey = getDefenseMoveKey(move);
  const matched = plan?.byMoveKey.get(mKey);
  if (matched) {
    if (thinkingMode === 'piece_autonomy') {
      return {...matched, thinkingMode: 'piece_autonomy'};
    }
    // クラシック版「玉司令・駒連携」では知恵帳および事前リスク情報を出力しない
    const {
      matchedMaximIds: _mIds,
      matchedMaximTitlesJa: _mTitles,
      maximWeightMultiplier: _mWeight,
      maximRiskWeightMultiplier: _mRiskWeight,
      allMatchedMaximsDisabled: _mDisabled,
      riskSignals: _rs,
      riskNoteJa: _rn,
      readingHolds: _rh,
      altCandidateNoteJa: _ac,
      ...classicMatched
    } = matched;
    void _mIds;
    void _mTitles;
    void _mWeight;
    void _mRiskWeight;
    void _mDisabled;
    void _rs;
    void _rn;
    void _rh;
    void _ac;
    return {...classicMatched, thinkingMode: 'king_commander'};
  }
  return buildFallbackAdoptedProposal(
    board,
    move,
    side,
    isDefensiveEmergency ? 'defense' : 'emergency',
    thinkingMode,
  );
}


interface ProposalGeneratorOptions {
  ownKing?: [number, number] | null;
  oppKing?: [number, number] | null;
  legalMoves?: ShogiMove[];
  maxPerPiece?: number;
  maxMajorPerPiece?: number;
  /** Optional user-customized Piece Wisdom Book config (`駒の知恵帳` — `piece_autonomy` mode only). */
  maximConfig?: PieceMaximConfig | null;
  /** Resolved AI thinking mode separating classic `king_commander` from Phase 1+2 `piece_autonomy`. */
  mode?: AIThinkingMode;
}


/**
 * Stage 1 — True Per-Piece Autonomous Top-K Proposal Generator (`generateAutonomousPieceProposals`):
 * - In classic `'king_commander'` mode: restored pre-Phase-1 flat 7-category checklist with
 *   hard `SEE < 0` filtering (no `pieceMaxims`, no `maximConfig`, no prospective risk signals).
 * - In `'piece_autonomy'` mode: full Phase 1+2 piece-maxim dictionary, `駒の知恵帳` customization,
 *   mild tactical sacrifice shortlisting, and 3 prospective pre-move risk signals.
 * Groups legal moves by autonomous proposer (each on-board friendly piece `B:r,c` and each
 * hand piece type `D:pieceType`), inspects concrete post-move multi-piece cooperation across
 * all 7 proposal categories using zero-allocation `makeMoveInPlace`/`unmakeMoveInPlace`,
 * applies smooth continuous King arbitration weights + `一石二鳥` synergy bonuses, and keeps
 * Top-K (`K = 2`, or `K = 3` for Major pieces / high-synergy moves) proposals per piece.
 */
export function generateAutonomousPieceProposals(
  board: Board,
  hands: Hands,
  side: Side,
  snap: KingCommanderSnapshot,
  opts?: ProposalGeneratorOptions,
): PieceProposalPlan {
  const effectiveMode: AIThinkingMode = opts?.mode ?? 'piece_autonomy';
  const isPieceAutonomyMode = effectiveMode === 'piece_autonomy';
  const opp = oppositeSide(side);
  const ownKing =
    opts?.ownKing !== undefined ? opts.ownKing : findKing(board, side);
  const oppKing =
    opts?.oppKing !== undefined ? opts.oppKing : findKing(board, opp);
  const factors = snap.factors;
  const arbWeights = computeProposalArbitrationWeights(factors);
  const byMoveKey = new Map<string, AdoptedProposalInfo>();

  const rawLegal =
    opts?.legalMoves ?? filterSensibleAiMoves(board, getLegalMoves(board, hands, side));
  if (rawLegal.length === 0) {
    return {byMoveKey, topPlans: [], contextFactors: factors, arbWeights};
  }

  const oppEscapesBefore = oppKing ? countKingSafeEscapes(board, opp) : 8;
  const upperLidBefore = oppKing
    ? countUpperEscapeLidCoverage(board, side, oppKing)
    : 0;
  const nyuBefore = snap.nyuProgress;
  const btPrimaryCol = snap.breakthroughPrimaryCol;
  const btLinkedCol = snap.breakthroughLinkedCol;
  const campCrisisCols = new Set<number>(snap.campCrisis.crisisCols);
  const threatenedRingSet = new Set<number>();
  const threatenedRingDefBefore = new Map<number, number>();
  for (let i = 0; i < snap.defMap.threatenedRingSquares.length; i++) {
    const [tr, tc] = snap.defMap.threatenedRingSquares[i];
    const sqIdx = tr * 9 + tc;
    threatenedRingSet.add(sqIdx);
    threatenedRingDefBefore.set(
      sqIdx,
      ownKing
        ? countSquareDefenders(board, tr, tc, side, ownKing[0], ownKing[1])
        : countSquareDefenders(board, tr, tc, side),
    );
  }

  // Pre-collect friendly pieces & enemy Majors ONCE
  const ownBoardPieces: {
    r: number;
    c: number;
    type: BasePieceType;
    promoted: boolean;
    glyph: string;
    isIdle: boolean;
  }[] = [];
  const enemyMajorsBefore: {
    r: number;
    c: number;
    type: 'R' | 'B';
    promoted: boolean;
    glyph: string;
    safeEscapes: number;
    isIntruding: boolean;
  }[] = [];
  const campRowMin = side === 'SENTE' ? 0 : 6;
  const campRowMax = side === 'SENTE' ? 2 : 8;

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p) continue;
      if (p.side === side && p.type !== 'K') {
        const relRow = side === 'SENTE' ? r : 8 - r;
        const distOppP = oppKing
          ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
          : 9;
        const distOwnP = ownKing
          ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
          : 9;
        const isIdlePiece =
          (p.type === 'B' &&
            !p.promoted &&
            isInitialSquareBishop(r, c, side) &&
            countBishopActiveForwardTargets(board, r, c, side) <= 2) ||
          (p.type === 'R' &&
            !p.promoted &&
            hasBlockingOwnPawnAheadOnCol(board, r, c, side) &&
            relRow >= 6) ||
          (distOppP >= 4 &&
            distOwnP >= 4 &&
            (p.promoted ||
              p.type === 'G' ||
              p.type === 'S' ||
              (isPieceAutonomyMode && p.type === 'N' && relRow <= 6)));
        ownBoardPieces.push({
          r,
          c,
          type: p.type,
          promoted: p.promoted,
          glyph: pieceShortGlyph(p.type, p.promoted),
          isIdle: isIdlePiece,
        });
      } else if (p.side === opp && (p.type === 'R' || p.type === 'B')) {
        const isIntruding = Boolean(
          ownKing &&
            !nyuBefore.isKingEntered &&
            Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1])) <= 3,
        );
        enemyMajorsBefore.push({
          r,
          c,
          type: p.type,
          promoted: p.promoted,
          glyph: pieceShortGlyph(p.type, p.promoted),
          safeEscapes: countEnemyMajorSafeEscapes(
            board,
            r,
            c,
            p.type,
            p.promoted,
            side,
          ),
          isIntruding,
        });
      }
    }
  }

  // Group candidate moves by autonomous proposer (`B:r,c` or `D:pieceType`)
  const groupedProposals = new Map<string, AdoptedProposalInfo[]>();

  const findPartnerGlyphsAttackingSquare = (
    b: Board,
    targetR: number,
    targetC: number,
    excludeR: number,
    excludeC: number,
    maxPartners = 3,
  ): string[] => {
    const attackers = findCheckingSquares(b, targetR, targetC, side);
    const out: string[] = [];
    for (let i = 0; i < attackers.length && out.length < maxPartners; i++) {
      const [ar, ac] = attackers[i];
      if (ar === excludeR && ac === excludeC) continue;
      const ap = b[ar]?.[ac];
      if (!ap || ap.side !== side || ap.type === 'K') continue;
      const g = pieceShortGlyph(ap.type, ap.promoted);
      if (!out.includes(g)) out.push(g);
    }
    return out;
  };

  for (let i = 0; i < rawLegal.length; i++) {
    const m = rawLegal[i];
    const mKey = getDefenseMoveKey(m);
    const toR = m.toRow;
    const toC = m.toCol;
    const toRel = side === 'SENTE' ? toR : 8 - toR;
    const fromR = m.isDrop ? -1 : (m.fromRow ?? -1);
    const fromC = m.isDrop ? -1 : (m.fromCol ?? -1);
    const fromPiece =
      !m.isDrop && fromR >= 0 && fromC >= 0 ? board[fromR]?.[fromC] : null;
    const promotedAfter = Boolean(fromPiece?.promoted || m.promote);
    const proposerLabel = pieceShortGlyph(m.pieceType, promotedAfter);
    const distOpp = oppKing
      ? Math.max(Math.abs(toR - oppKing[0]), Math.abs(toC - oppKing[1]))
      : 9;
    const distOwn = ownKing
      ? Math.max(Math.abs(toR - ownKing[0]), Math.abs(toC - ownKing[1]))
      : 9;

    // Fast pre-filter: skip obviously pointless far drops before making move in place
    if (m.isDrop) {
      if (isTrappedCornerBishopDrop(board, m, side, ownKing, oppKing)) continue;
      if (
        m.pieceType === 'P' &&
        distOpp >= 4 &&
        distOwn >= 4 &&
        toC !== btPrimaryCol &&
        toC !== btLinkedCol &&
        !campCrisisCols.has(toC) &&
        toRel !== 3
      ) {
        continue;
      }
      if (
        (m.pieceType === 'N' || m.pieceType === 'L') &&
        distOpp >= 4 &&
        distOwn >= 4 &&
        !campCrisisCols.has(toC) &&
        enemyMajorsBefore.length === 0
      ) {
        continue;
      }
    }

    const see =
      m.isDrop && !isSquareAttackedBy(board, toR, toC, opp)
        ? 0
        : evaluateMoveSEE(board, m, side);

    // Restored classic `玉司令・駒連携`: hard filter `SEE < 0` moves (exact pre-Phase-1 style!)
    if (!isPieceAutonomyMode && see < 0) {
      continue;
    }

    // Pre-move tactical & risk context (before `makeMoveInPlace` clears origin)
    const preRookBreak = isRookFilePawnBreakMove(board, m, side, oppKing);
    const preTataki =
      m.pieceType === 'P' && !m.promote && isTatakiNoFu(board, toR, toC, side, oppKing);
    const preLineBlock = m.isDrop ? evaluateLineBlockDrop(board, toR, toC, side, ownKing) : 0;
    const preInCheck = isPieceAutonomyMode ? isInCheck(board, side) : false;
    const givesCheckPre =
      isPieceAutonomyMode &&
      oppKing !== null &&
      moveGivesDirectCheck(board, m, side, oppKing);
    const preDropFork =
      isPieceAutonomyMode && m.isDrop
        ? countDropForkTargets(board, toR, toC, m.pieceType, side, oppKing)
        : null;
    const isPreTarefu = m.pieceType === 'P' && !m.promote && toRel === 3;
    const isTacticalSac =
      isPieceAutonomyMode &&
      Boolean(
        preTataki ||
          preRookBreak ||
          givesCheckPre ||
          (isPreTarefu && (distOpp <= 4 || toC === btPrimaryCol || toC === btLinkedCol)) ||
          (preDropFork !== null &&
            (preDropFork.valuableCount >= 2 || preDropFork.hitsKing || preDropFork.hitsMajor)) ||
          (m.isDrop && m.pieceType === 'S' && distOpp <= 2),
      );

    // Risk Signal 1 — `seeRisk` (`piece_autonomy` mode only: NO blind hard-skipping of mild/tactical sacrifices!)
    let seeRisk: ProposalSeeRisk = 'none';
    if (isPieceAutonomyMode && see < 0) {
      if (see >= -250 || isTacticalSac) {
        seeRisk = 'mild_sac';
      } else {
        seeRisk = 'heavy_loss';
      }
    }

    // Pre-check friendly pieces already backed from `(fromR, fromC)` BEFORE `makeMoveInPlace` clears it
    let preBackedSet: Set<number> | null = null;
    let preBackedDefCounts: Map<number, number> | null = null;
    if (!m.isDrop && fromR >= 0 && fromC >= 0 && m.pieceType !== 'K') {
      for (let pi = 0; pi < ownBoardPieces.length; pi++) {
        const op = ownBoardPieces[pi];
        if (op.r === fromR && op.c === fromC) continue;
        if (op.type === 'P' && !op.promoted) continue;
        if (isPieceAtSquareAttackingTarget(board, fromR, fromC, op.r, op.c)) {
          const sqIdx = op.r * 9 + op.c;
          if (preBackedSet === null) {
            preBackedSet = new Set<number>();
            preBackedDefCounts = new Map<number, number>();
          }
          preBackedSet.add(sqIdx);
          preBackedDefCounts!.set(sqIdx, countSquareDefenders(board, op.r, op.c, side));
        }
      }
    }

    // Pre-check whether vacating (fromR, fromC) unblocks a friendly Rook/Dragon/Bishop/Horse!
    // Bug fix #2: Separate vertical file clearing vs horizontal rank clearing accurately!
    let unblockedMajorGlyph: string | null = null;
    if (!m.isDrop && fromR >= 0 && fromC >= 0) {
      for (let pi = 0; pi < ownBoardPieces.length; pi++) {
        const op = ownBoardPieces[pi];
        if (op.r === fromR && op.c === fromC) continue;
        if (op.type !== 'R' && op.type !== 'B') continue;
        const dr = fromR - op.r;
        const dc = fromC - op.c;
        const aligned =
          op.type === 'R'
            ? dr === 0 || dc === 0
            : Math.abs(dr) === Math.abs(dc);
        if (!aligned) continue;
        // Must have NO piece strictly between op and (fromR, fromC)
        const sr = Math.sign(dr);
        const sc = Math.sign(dc);
        let rr = op.r + sr;
        let cc = op.c + sc;
        let clearToFrom = true;
        while (rr !== fromR || cc !== fromC) {
          if (board[rr][cc] !== null) {
            clearToFrom = false;
            break;
          }
          rr += sr;
          cc += sc;
        }
        const leavesRayLine =
          op.type === 'R'
            ? dr === 0
              ? toR !== fromR
              : toC !== fromC
            : Math.abs(toR - op.r) !== Math.abs(toC - op.c) ||
              Math.sign(toR - op.r) !== sr ||
              Math.sign(toC - op.c) !== sc;
        if (clearToFrom && leavesRayLine) {
          // Verify forward direction toward enemy camp or enemy King
          const towardEnemy =
            (sr !== 0 && (side === 'SENTE' ? sr < 0 : sr > 0)) ||
            (oppKing !== null &&
              Math.abs(fromR + sr - oppKing[0]) + Math.abs(fromC + sc - oppKing[1]) <
                Math.abs(fromR - oppKing[0]) + Math.abs(fromC - oppKing[1]));
          if (towardEnemy) {
            unblockedMajorGlyph = op.glyph;
            break;
          }
        }
      }
    }

    const undo = makeMoveInPlace(board, hands, m, side);

    const matched: {
      category: ProposalCategory;
      rawScore: number;
      weightedScore: number;
      label: string;
      partners: string[];
      reasonJa: string;
      files: number[];
    }[] = [];
    const matchedMaximIds: string[] = [];
    const addMaximId = (id: string) => {
      if (
        isPieceAutonomyMode &&
        !matchedMaximIds.includes(id) &&
        getPieceMaxim(id)
      ) {
        matchedMaximIds.push(id);
      }
    };

    const addMatch = (
      category: ProposalCategory,
      rawScore: number,
      label: string,
      partners: string[],
      reasonJa: string,
      files: number[] = [9 - toC],
    ) => {
      const cleanPartners = uniqueGlyphs(
        partners.filter((g) => Boolean(g)),
        3,
      );
      // Bug fix #6: Single consolidated +6 partner boost inside `addMatch()` ONLY!
      const partnerBoost = cleanPartners.length > 0 ? 6 : 0;
      const weightedScore = (rawScore + partnerBoost) * arbWeights[category];
      matched.push({
        category,
        rawScore,
        weightedScore,
        label,
        partners: cleanPartners,
        reasonJa,
        files,
      });
    };

    let discoveredHangRisk = false;
    const hangRiskNotesJa: string[] = [];
    let selfBlockRisk = false;
    let selfBlockConstructive = false;
    const blockedMajorGlyphs: string[] = [];
    let gaveCheckAfter = false;
    let isForkAfter = false;

    try {
      // --- Pre-move Risk Signal 2 & 3 (`piece_autonomy` mode only!) ---
      if (isPieceAutonomyMode) {
        // Risk Signal 2: `discoveredHangRisk` (紐外れ・敵利き露出の事前予測)
        if (!m.isDrop && fromR >= 0 && fromC >= 0 && m.pieceType !== 'K') {
          // 2a. Friendly piece loses its defender (`紐が外れそう`)
          if (preBackedSet !== null && preBackedDefCounts !== null) {
            preBackedSet.forEach((sqIdx) => {
              if (hangRiskNotesJa.length >= 2) return;
              const br = Math.floor(sqIdx / 9);
              const bc = sqIdx % 9;
              if (br === toR && bc === toC) return;
              const bp = board[br]?.[bc];
              if (!bp || bp.side !== side || bp.type === 'K') return;
              if (bp.type === 'P' && !bp.promoted) return;
              const defNow = countSquareDefenders(board, br, bc, side);
              const defBefore = preBackedDefCounts!.get(sqIdx) ?? 0;
              const attackedByOpp = isSquareAttackedBy(board, br, bc, opp);
              if (defNow === 0 || (attackedByOpp && defNow < defBefore)) {
                discoveredHangRisk = true;
                const note = `${pieceShortGlyph(bp.type, bp.promoted)}の紐が外れそう`;
                if (!hangRiskNotesJa.includes(note)) hangRiskNotesJa.push(note);
              }
            });
          }

          // 2b. Enemy sliding ray newly exposed through `(fromR, fromC)` toward own King or valuable friendly piece
          const oppBackDir = opp === 'SENTE' ? 1 : -1;
          const axisPairs: {dirs: [[number, number], [number, number]]; diag: boolean}[] = [
            {dirs: [[-1, 0], [1, 0]], diag: false},
            {dirs: [[0, -1], [0, 1]], diag: false},
            {dirs: [[-1, -1], [1, 1]], diag: true},
            {dirs: [[-1, 1], [1, -1]], diag: true},
          ];
          for (let ai = 0; ai < axisPairs.length && hangRiskNotesJa.length < 2; ai++) {
            const {dirs: [d1, d2], diag} = axisPairs[ai];
            for (let flip = 0; flip < 2; flip++) {
              const [er, ec] = flip === 0 ? d1 : d2;
              const [fr, fc] = flip === 0 ? d2 : d1;
              let rr = fromR + er;
              let cc = fromC + ec;
              let sliderGlyph: string | null = null;
              while (inBounds(rr, cc)) {
                const occ = board[rr][cc];
                if (occ) {
                  if (occ.side === opp) {
                    if (diag && occ.type === 'B') {
                      sliderGlyph = pieceShortGlyph(occ.type, occ.promoted);
                    } else if (!diag && occ.type === 'R') {
                      sliderGlyph = pieceShortGlyph(occ.type, occ.promoted);
                    } else if (
                      !diag &&
                      !occ.promoted &&
                      occ.type === 'L' &&
                      er === oppBackDir &&
                      ec === 0
                    ) {
                      sliderGlyph = '香';
                    }
                  }
                  break;
                }
                rr += er;
                cc += ec;
              }
              if (!sliderGlyph) continue;
              rr = fromR + fr;
              cc = fromC + fc;
              while (inBounds(rr, cc)) {
                const occ = board[rr][cc];
                if (occ) {
                  if (
                    occ.side === side &&
                    (occ.type === 'K' ||
                      occ.type === 'R' ||
                      occ.type === 'B' ||
                      occ.type === 'G' ||
                      occ.type === 'S' ||
                      occ.promoted)
                  ) {
                    discoveredHangRisk = true;
                    const rayNote = `${sliderGlyph}の利きが通りそう`;
                    if (!hangRiskNotesJa.includes(rayNote)) {
                      hangRiskNotesJa.push(rayNote);
                    }
                  }
                  break;
                }
                rr += fr;
                cc += fc;
              }
            }
          }
        }

        // Risk Signal 3: `selfBlockRisk` (味方大駒の道塞ぎ予測)
        for (let pi = 0; pi < ownBoardPieces.length; pi++) {
          const op = ownBoardPieces[pi];
          if (op.r === fromR && op.c === fromC) continue;
          if (op.type !== 'R' && op.type !== 'B') continue;
          const dr = toR - op.r;
          const dc = toC - op.c;
          const aligned =
            op.type === 'R'
              ? (dr === 0 || dc === 0) && (dr !== 0 || dc !== 0)
              : dr !== 0 && Math.abs(dr) === Math.abs(dc);
          if (!aligned) continue;
          const sr = Math.sign(dr);
          const sc = Math.sign(dc);
          if (!inBounds(toR + sr, toC + sc)) continue;
          let rr = op.r + sr;
          let cc = op.c + sc;
          let clearToDest = true;
          while (rr !== toR || cc !== toC) {
            if (board[rr][cc] !== null) {
              clearToDest = false;
              break;
            }
            rr += sr;
            cc += sc;
          }
          if (!clearToDest) continue;
          if (!m.isDrop && fromR >= 0 && fromC >= 0) {
            const fdr = fromR - op.r;
            const fdc = fromC - op.c;
            if (
              Math.sign(fdr) === sr &&
              Math.sign(fdc) === sc &&
              ((op.type === 'R' && (fdr === 0 || fdc === 0)) ||
                (op.type === 'B' && Math.abs(fdr) === Math.abs(fdc))) &&
              Math.max(Math.abs(fdr), Math.abs(fdc)) <
                Math.max(Math.abs(dr), Math.abs(dc))
            ) {
              continue;
            }
          }
          let isActiveRay = false;
          let tr = toR + sr;
          let tc = toC + sc;
          while (inBounds(tr, tc)) {
            const aheadP = board[tr][tc];
            if (aheadP) {
              if (aheadP.side === opp) isActiveRay = true;
              break;
            }
            if (
              (side === 'SENTE' ? tr <= 3 : tr >= 5) ||
              (oppKing !== null &&
                Math.max(Math.abs(tr - oppKing[0]), Math.abs(tc - oppKing[1])) <= 2)
            ) {
              isActiveRay = true;
            }
            tr += sr;
            tc += sc;
          }
          if (isActiveRay) {
            selfBlockRisk = true;
            if (!blockedMajorGlyphs.includes(op.glyph)) {
              blockedMajorGlyphs.push(op.glyph);
            }
          }
        }
      }

      // --- Category 1: endgame_close (寄せ・退路封鎖) ---
      if (oppKing !== null && m.pieceType !== 'K') {
        const oppEscAfter = countKingSafeEscapes(board, opp);
        const upperLidAfter = countUpperEscapeLidCoverage(board, side, oppKing);
        const escapeDelta = oppEscapesBefore - oppEscAfter;
        const lidDelta = upperLidAfter - upperLidBefore;
        const ringHits = countPieceKingRingAttacks(
          board,
          toR,
          toC,
          m.pieceType,
          promotedAfter,
          side,
          oppKing,
        );
        const givesChk = isSquareAttackedBy(board, oppKing[0], oppKing[1], side);
        gaveCheckAfter = givesChk;
        if (
          escapeDelta > 0 ||
          lidDelta > 0 ||
          (ringHits > 0 && distOpp <= 3) ||
          (givesChk && distOpp <= 2)
        ) {
          const partners: string[] = [];
          for (let dr = -1; dr <= 1 && partners.length < 3; dr++) {
            for (let dc = -1; dc <= 1 && partners.length < 3; dc++) {
              if (dr === 0 && dc === 0) continue;
              const rr = oppKing[0] + dr;
              const cc = oppKing[1] + dc;
              if (!inBounds(rr, cc)) continue;
              const found = findPartnerGlyphsAttackingSquare(
                board,
                rr,
                cc,
                toR,
                toC,
                2,
              );
              for (const g of found) {
                if (!partners.includes(g)) partners.push(g);
              }
            }
          }
          const rawClose =
            (escapeDelta > 0 ? 28 + Math.min(2, escapeDelta) * 14 : 0) +
            (lidDelta > 0 ? 24 + Math.min(2, lidDelta) * 10 : 0) +
            Math.min(24, ringHits * 10) +
            (givesChk ? 12 : 0);
          const p0 = partners[0];
          const label =
            escapeDelta > 0 || lidDelta > 0 ? '退路封鎖' : '寄せ・挟撃';
          const reasonJa =
            lidDelta > 0
              ? p0
                ? `${p0}と上蓋を閉め退路封鎖`
                : '玉の上部を抑えて退路封鎖'
              : escapeDelta > 0
                ? p0
                  ? `${p0}と挟んで退路封鎖`
                  : '相手玉の退路を絞る'
                : p0
                  ? `${p0}と連携し相手玉を挟撃`
                  : '相手玉の急所へ迫る';
          addMatch('endgame_close', Math.min(62, rawClose), label, partners, reasonJa, [
            9 - oppKing[1],
          ]);
          if (lidDelta > 0) addMaximId('king_upper_lid');
          if (givesChk && preTataki) addMaximId('pawn_tataki_tsugi');
        }
      }

      // Check forks for dictionary maxim tagging (割り打ちの銀 / ふんどしの桂 / 両取り)
      if (m.pieceType !== 'K' && !(m.pieceType === 'P' && !promotedAfter) && seeRisk !== 'heavy_loss') {
        const postFork = countForkTargetsAfterMove(
          board,
          toR,
          toC,
          m.pieceType,
          promotedAfter,
          side,
        );
        if (postFork.qualifyingCount >= 2) {
          isForkAfter = true;
          if (m.isDrop && m.pieceType === 'S') addMaximId('silver_wariuchi_fork');
          else if (m.pieceType === 'N' && !promotedAfter) addMaximId('knight_fork_fundoshi');
          else if (m.isDrop) addMaximId('drop_fork_tesuji');
        }
      }

      // --- Category 2: breakthrough (突破・足場づくり) ---
      {
        const isTarefu =
          m.pieceType === 'P' &&
          !m.promote &&
          toRel === 3 &&
          seeRisk !== 'heavy_loss';
        const onBtFile = toC === btPrimaryCol || toC === btLinkedCol;
        // Fix `'N'` / `'L'` promotion scoring!
        const promoGain =
          m.promote &&
          (m.pieceType === 'R' ||
            m.pieceType === 'B' ||
            m.pieceType === 'P' ||
            m.pieceType === 'S' ||
            m.pieceType === 'N' ||
            m.pieceType === 'L') &&
          see >= 0;
        const pushesBtPawn =
          !m.isDrop &&
          m.pieceType === 'P' &&
          onBtFile &&
          toRel <= 4 &&
          see >= -CAP_PAWN;
        if (
          unblockedMajorGlyph !== null ||
          preRookBreak ||
          preTataki ||
          isTarefu ||
          promoGain ||
          pushesBtPawn
        ) {
          const partners: string[] = [];
          if (unblockedMajorGlyph) partners.push(unblockedMajorGlyph);
          for (let pi = 0; pi < ownBoardPieces.length && partners.length < 3; pi++) {
            const op = ownBoardPieces[pi];
            if (op.r === fromR && op.c === fromC) continue;
            if (
              op.type === 'R' &&
              (op.c === toC || Math.abs(op.c - toC) === 1) &&
              !partners.includes(op.glyph)
            ) {
              partners.push(op.glyph);
            } else if (
              (op.type === 'B' || op.type === 'S' || op.type === 'N') &&
              isPieceAtSquareAttackingTarget(board, op.r, op.c, toR, toC) &&
              !partners.includes(op.glyph)
            ) {
              partners.push(op.glyph);
            }
          }
          const promoBonus = promoGain
            ? m.pieceType === 'R' || m.pieceType === 'B'
              ? 40
              : m.pieceType === 'P' || m.pieceType === 'S'
                ? 28
                : 24
            : 0;
          const rawBt =
            (unblockedMajorGlyph ? 30 : 0) +
            (preRookBreak ? 36 : 0) +
            (preTataki ? 32 : 0) +
            (isTarefu ? 28 : 0) +
            promoBonus +
            (pushesBtPawn ? 20 : 0) +
            (onBtFile ? 8 : 0);
          const p0 = partners[0];
          const reasonJa = unblockedMajorGlyph
            ? `${unblockedMajorGlyph}の筋を開く`
            : preRookBreak
              ? p0
                ? `${p0}の突破口を開く`
                : '飛車先の突破口を開く'
              : preTataki
                ? p0
                  ? `${p0}と連動し叩きの歩`
                  : '叩きの歩で崩しにかかる'
                : isTarefu
                  ? p0
                    ? `${p0}と連携し成駒の足場づくり`
                    : '成駒の足場づくり'
                  : promoGain
                    ? p0
                      ? `${p0}と連携して成り込み突破`
                      : '敵陣へ成り込み突破'
                    : p0
                      ? `${p0}と突破の足場づくり`
                      : '突破の足場づくり';
          addMatch('breakthrough', Math.min(58, rawBt), '突破の足場', partners, reasonJa, [
            9 - toC,
          ]);
          if (preRookBreak) addMaximId('pawn_rook_file_break');
          if (preTataki) addMaximId('pawn_tataki_tsugi');
          if (isTarefu) addMaximId('pawn_tarefu');
          if (
            !m.isDrop &&
            m.pieceType === 'P' &&
            (toC === 0 || toC === 8) &&
            hasEdgePawnAdvanceReason(board, toC, side, ownKing, oppKing)
          ) {
            addMaximId('pawn_edge_reason');
          }
          if (
            !m.isDrop &&
            m.pieceType === 'N' &&
            !promotedAfter &&
            (toC === 0 || toC === 8) &&
            hasGenuineEdgeKnightPurpose(board, toR, toC, side, ownKing, oppKing, fromR, fromC)
          ) {
            addMaximId('knight_edge_purpose');
          }
          if (promoGain && m.pieceType === 'S' && toRel === 0) addMaximId('silver_rank1_promote');
          if (m.pieceType === 'R' && !promotedAfter && toRel <= 4) addMaximId('rook_open_file_push');
          if (
            !m.isDrop &&
            m.pieceType === 'S' &&
            !promotedAfter &&
            toRel < (side === 'SENTE' ? fromR : 8 - fromR)
          ) {
            addMaximId('silver_advance_pressure');
          }
        }
      }

      // --- Category 3: trap_major (大駒封じ — includes unpromoted `角`/`飛`/`馬`/`龍`!) ---
      if (enemyMajorsBefore.length > 0 && see >= -TINY_SEE_TOLERANCE) {
        let bestTrapScore = 0;
        let bestTrapInfo: {
          label: string;
          partners: string[];
          reasonJa: string;
          file: number;
          isRealTrap: boolean;
        } | null = null;
        for (let em = 0; em < enemyMajorsBefore.length; em++) {
          const maj = enemyMajorsBefore[em];
          const capturedThisMaj =
            m.captured !== null && toR === maj.r && toC === maj.c;
          if (capturedThisMaj) {
            const trapLabel = maj.isIntruding
              ? `侵入${maj.glyph}捕獲`
              : `大駒封じ`;
            bestTrapScore = 60;
            bestTrapInfo = {
              label: trapLabel,
              partners: findPartnerGlyphsAttackingSquare(board, maj.r, maj.c, toR, toC, 2),
              reasonJa: `敵${maj.glyph}を捕獲して制圧`,
              file: 9 - maj.c,
              isRealTrap: true,
            };
            break;
          }
          const attacksMaj = isPieceAtSquareAttackingTarget(
            board,
            toR,
            toC,
            maj.r,
            maj.c,
          );
          const escAfter = countEnemyMajorSafeEscapes(
            board,
            maj.r,
            maj.c,
            maj.type,
            maj.promoted,
            side,
          );
          const shrunk = escAfter < maj.safeEscapes && escAfter <= 2;
          if (attacksMaj || shrunk) {
            const partners = findPartnerGlyphsAttackingSquare(
              board,
              maj.r,
              maj.c,
              toR,
              toC,
              2,
            );
            if (partners.length < 2) {
              const sDirs = maj.type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
              for (let d = 0; d < 4 && partners.length < 3; d++) {
                const nr = maj.r + sDirs[d][0];
                const nc = maj.c + sDirs[d][1];
                if (!inBounds(nr, nc)) continue;
                const coverP = findPartnerGlyphsAttackingSquare(
                  board,
                  nr,
                  nc,
                  toR,
                  toC,
                  2,
                );
                for (const g of coverP) {
                  if (!partners.includes(g)) partners.push(g);
                }
              }
            }
            const sc =
              (shrunk ? 30 + (2 - escAfter) * 12 : 0) +
              (attacksMaj ? 24 : 0) +
              (maj.isIntruding ? 12 : 0);
            if (sc > bestTrapScore) {
              bestTrapScore = sc;
              const p0 = partners[0];
              bestTrapInfo = {
                label: maj.isIntruding ? `侵入${maj.glyph}封じ` : '大駒封じ',
                partners,
                reasonJa: shrunk
                  ? p0
                    ? `${p0}と連携し敵${maj.glyph}の退路を塞ぐ`
                    : `敵${maj.glyph}の退路を塞ぐ`
                  : p0
                    ? `${p0}と挟み撃ちで敵${maj.glyph}を圧迫`
                    : `敵${maj.glyph}を圧迫して封じる`,
                file: 9 - maj.c,
                isRealTrap: (attacksMaj && shrunk) || (shrunk && escAfter <= 1),
              };
            }
          }
        }
        if (bestTrapInfo && bestTrapScore > 0) {
          addMatch(
            'trap_major',
            Math.min(60, bestTrapScore),
            bestTrapInfo.label,
            bestTrapInfo.partners,
            bestTrapInfo.reasonJa,
            [bestTrapInfo.file],
          );
          if (bestTrapInfo.isRealTrap) {
            addMaximId('rook_trap_enemy_major');
          }
        }
      }

      // --- Category 4: defend_intercept (自玉の守り・迎撃) ---
      if (ownKing !== null && !nyuBefore.isKingEntered) {
        const [okr, okc] = ownKing;
        let defRaw = 0;
        let defLabel = '自玉の守り';
        let defReason = '自玉の急所を補強';
        let defPartners: string[] = [];
        let defFile = 9 - toC;

        // 4a. Capture / attack intruding enemy Major near own King (including unpromoted `角`!)
        for (let em = 0; em < enemyMajorsBefore.length; em++) {
          const maj = enemyMajorsBefore[em];
          if (!maj.isIntruding) continue;
          const capMaj = m.captured !== null && toR === maj.r && toC === maj.c;
          const attMaj = isPieceAtSquareAttackingTarget(
            board,
            toR,
            toC,
            maj.r,
            maj.c,
          );
          if (capMaj || attMaj) {
            defPartners = findPartnerGlyphsAttackingSquare(
              board,
              maj.r,
              maj.c,
              toR,
              toC,
              2,
            );
            defRaw = Math.max(defRaw, capMaj ? 52 : 38);
            defLabel = `侵入${maj.glyph}迎撃`;
            defReason = defPartners[0]
              ? `${defPartners[0]}と連携し侵入${maj.glyph}を迎撃`
              : `侵入${maj.glyph}を迎え撃つ`;
            defFile = 9 - maj.c;
            break;
          }
        }

        // 4b. Block enemy slider ray toward own King
        if (preLineBlock >= 72) {
          const blockPartners = findPartnerGlyphsAttackingSquare(
            board,
            toR,
            toC,
            toR,
            toC,
            2,
          );
          if (40 > defRaw) {
            defRaw = 40;
            defLabel = '利き遮断';
            defPartners = blockPartners;
            defReason = blockPartners[0]
              ? `${blockPartners[0]}と連携し王手筋を遮断`
              : '敵大駒の利きを遮断';
          }
          addMaximId('drop_line_block');
        }

        // 4c. Reinforce threatened own-King 8-ring square (二重防衛)
        // Bug fix #3: Guard with `m.pieceType !== 'K'` so moving King never self-counts its old/new square!
        if (
          m.pieceType !== 'K' &&
          threatenedRingSet.size > 0 &&
          distOwn <= 3 &&
          see >= -TINY_SEE_TOLERANCE
        ) {
          let bestGainR = -1;
          let bestGainC = -1;
          let maxDefAfter = 0;
          const ringSqs = snap.defMap.threatenedRingSquares;
          for (let ri = 0; ri < ringSqs.length; ri++) {
            const rr = ringSqs[ri][0];
            const cc = ringSqs[ri][1];
            const sqIdx = rr * 9 + cc;
            const beforeD = threatenedRingDefBefore.get(sqIdx) ?? 0;
            const afterD = countSquareDefenders(board, rr, cc, side, okr, okc);
            if (afterD > beforeD && afterD > maxDefAfter) {
              maxDefAfter = afterD;
              bestGainR = rr;
              bestGainC = cc;
            }
          }
          if (bestGainR >= 0 && bestGainC >= 0) {
            const sqPartners = findPartnerGlyphsAttackingSquare(
              board,
              bestGainR,
              bestGainC,
              toR,
              toC,
              2,
            );
            const sc = maxDefAfter >= 2 ? 36 : 26;
            if (sc > defRaw) {
              defRaw = sc;
              defPartners = sqPartners;
              defLabel = '自玉の守り';
              defReason = sqPartners[0]
                ? `${sqPartners[0]}と二重防衛で守り強化`
                : '自玉の急所を補強';
              defFile = 9 - bestGainC;
            }
          }
        }

        // 4d. Blocking pawn drop or Rook-head capture on crisis file
        if (
          defRaw === 0 &&
          campCrisisCols.has(toC) &&
          distOwn <= 3 &&
          (m.captured !== null || (m.isDrop && m.pieceType === 'P'))
        ) {
          defRaw = 34;
          defLabel = '成り込み阻止';
          defPartners = findPartnerGlyphsAttackingSquare(board, toR, toC, toR, toC, 2);
          defReason = defPartners[0]
            ? `${defPartners[0]}と連携し成り込み阻止`
            : '自陣への成り込みを阻止';
          if (m.isDrop && m.pieceType === 'P') addMaximId('pawn_sokofu_restraint');
        }

        if (defRaw > 0) {
          addMatch('defend_intercept', defRaw, defLabel, defPartners, defReason, [
            defFile,
          ]);
          if (m.pieceType === 'B' && promotedAfter && distOwn <= 3) {
            addMaximId('bishop_defensive_horse');
          }
          if (m.pieceType === 'K') addMaximId('king_early_escape_safety');
        }
      }

      // --- Category 5: fortify_link (囲い・連結: 横連結 > 縦連結 > 斜め連結) ---
      if (
        ownKing !== null &&
        !nyuBefore.isKingEntered &&
        distOwn <= 2 &&
        see >= 0 &&
        (m.pieceType === 'K' ||
          m.pieceType === 'G' ||
          m.pieceType === 'S' ||
          (promotedAfter && m.pieceType !== 'R' && m.pieceType !== 'B'))
      ) {
        if (m.pieceType === 'K' && toRel >= 7) {
          const kPartners: string[] = [];
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const adj = board[toR + dr]?.[toC + dc];
              if (adj && adj.side === side && (adj.type === 'G' || adj.type === 'S')) {
                kPartners.push(pieceShortGlyph(adj.type, adj.promoted));
              }
            }
          }
          if (kPartners.length > 0 && (toC <= 2 || toC >= 6)) {
            addMatch(
              'fortify_link',
              26 + Math.min(12, kPartners.length * 6),
              '囲い・連結',
              kPartners,
              `${kPartners[0]}の脇へ玉を囲う`,
              [9 - toC],
            );
            addMaximId('king_early_escape_safety');
          }
        } else if (m.pieceType !== 'K') {
          let bestLinkType: 0 | 1 | 2 | 3 = 0; // 3=horiz, 2=vert, 1=diag
          const linkedPartners: string[] = [];
          for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
              if (dr === 0 && dc === 0) continue;
              const rr = toR + dr;
              const cc = toC + dc;
              if (!inBounds(rr, cc)) continue;
              const adj = board[rr][cc];
              if (
                adj &&
                adj.side === side &&
                (adj.type === 'G' ||
                  adj.type === 'S' ||
                  (adj.promoted && adj.type !== 'R' && adj.type !== 'B'))
              ) {
                const lt: 1 | 2 | 3 = dr === 0 ? 3 : dc === 0 ? 2 : 1;
                if (lt > bestLinkType) bestLinkType = lt;
                linkedPartners.push(pieceShortGlyph(adj.type, adj.promoted));
              }
            }
          }
          if (bestLinkType > 0 && linkedPartners.length > 0) {
            const p0 = linkedPartners[0];
            const linkScore = bestLinkType === 3 ? 34 : bestLinkType === 2 ? 28 : 22;
            const linkReason =
              bestLinkType === 3
                ? `${p0}と横連結で守り強化`
                : bestLinkType === 2
                  ? `${p0}と縦連結で厚み確保`
                  : `${p0}と斜め連結で囲い補強`;
            addMatch('fortify_link', linkScore, '囲い・連結', linkedPartners, linkReason, [
              9 - toC,
            ]);
            addMaximId('gold_castle_linkage');
          }
        }
      }

      // --- Category 6: activate_support (駒働き向上・応援) ---
      if (see >= 0 && m.pieceType !== 'K') {
        const supportedPartners: string[] = [];
        for (let pi = 0; pi < ownBoardPieces.length && supportedPartners.length < 2; pi++) {
          const op = ownBoardPieces[pi];
          if (op.r === fromR && op.c === fromC) continue;
          if (op.type === 'P' && !op.promoted) continue;
          const nowBacks = isPieceAtSquareAttackingTarget(
            board,
            toR,
            toC,
            op.r,
            op.c,
          );
          if (!nowBacks) continue;
          const alreadyBacked =
            preBackedSet !== null && preBackedSet.has(op.r * 9 + op.c);
          if (!alreadyBacked) {
            const isNearAction =
              (oppKing !== null &&
                Math.max(Math.abs(op.r - oppKing[0]), Math.abs(op.c - oppKing[1])) <= 3) ||
              isSquareAttackedBy(board, op.r, op.c, opp);
            if (isNearAction) {
              supportedPartners.push(op.glyph);
            }
          }
        }
        const wasIdleMover =
          !m.isDrop &&
          fromR >= 0 &&
          fromC >= 0 &&
          ownBoardPieces.some((op) => op.r === fromR && op.c === fromC && op.isIdle);
        const movesCloserToOpp =
          !m.isDrop &&
          oppKing !== null &&
          fromR >= 0 &&
          fromC >= 0 &&
          Math.max(Math.abs(toR - oppKing[0]), Math.abs(toC - oppKing[1])) <
            Math.max(Math.abs(fromR - oppKing[0]), Math.abs(fromC - oppKing[1]));

        if (supportedPartners.length > 0 || (wasIdleMover && movesCloserToOpp)) {
          const rawAct =
            (supportedPartners.length > 0 ? 22 + supportedPartners.length * 6 : 0) +
            (wasIdleMover && movesCloserToOpp ? 24 : 0);
          const p0 = supportedPartners[0];
          const reasonJa =
            supportedPartners.length > 0
              ? `${p0}に紐を付けて応援`
              : '遊び駒を主戦場へ活用';
          addMatch('activate_support', Math.min(44, rawAct), '駒働き向上', supportedPartners, reasonJa, [
            9 - toC,
          ]);
          if (m.pieceType === 'B' && !promotedAfter) addMaximId('bishop_long_diagonal');
          if (m.pieceType === 'L' && supportedPartners.includes('飛')) addMaximId('lance_rook_support');
        }
      }

      // --- Category 7: nyugyoku_push (入玉推進 — pre-entry `relRow === 3` aligned 100%!) ---
      if (factors.nyugyokuLikelihood > 0.08 && ownKing !== null && see >= 0) {
        const ownKingRelBefore = side === 'SENTE' ? ownKing[0] : 8 - ownKing[0];
        const nextKingPos: [number, number] =
          m.pieceType === 'K' ? [toR, toC] : ownKing;
        const ownKingRelAfter =
          side === 'SENTE' ? nextKingPos[0] : 8 - nextKingPos[0];
        const enteredCampOrPreEntry =
          ownKingRelAfter <= 3 || nyuBefore.isKingEntered;
        if (enteredCampOrPreEntry) {
          const nyuAfter = computeNyugyokuProgress(board, hands, side, nextKingPos);
          const kingSteppedTowardCamp =
            m.pieceType === 'K' && ownKingRelAfter < ownKingRelBefore;
          const addedCampPiece =
            nyuAfter.isKingEntered &&
            nyuAfter.piecesInEnemyCamp > nyuBefore.piecesInEnemyCamp &&
            nyuBefore.piecesInEnemyCamp < 10;
          const addedPoints =
            nyuAfter.points > nyuBefore.points &&
            nyuBefore.points < nyuBefore.requiredPoints;
          const completes =
            nyuAfter.isKingEntered &&
            nyuAfter.piecesInEnemyCamp >= 10 &&
            nyuAfter.points >= nyuAfter.requiredPoints;
          const enteredPreEntrySupport =
            !nyuBefore.isKingEntered &&
            ownKingRelBefore === 3 &&
            toR >= campRowMin &&
            toR <= campRowMax &&
            m.pieceType !== 'K';

          if (
            completes ||
            kingSteppedTowardCamp ||
            addedCampPiece ||
            addedPoints ||
            enteredPreEntrySupport
          ) {
            const campPartners: string[] = [];
            for (let pi = 0; pi < ownBoardPieces.length && campPartners.length < 2; pi++) {
              const op = ownBoardPieces[pi];
              if (op.r === fromR && op.c === fromC) continue;
              if (op.r >= campRowMin && op.r <= campRowMax) {
                campPartners.push(op.glyph);
              }
            }
            let rawNyu = 0;
            let reasonJa = '入玉へ前進';
            let label = '入玉推進';
            if (completes) {
              rawNyu = 62;
              label = '入玉宣言完成';
              reasonJa = '入玉宣言の条件を達成';
            } else if (nyuAfter.isKingEntered && nyuAfter.points >= 22) {
              rawNyu = addedCampPiece ? 48 : addedPoints ? 38 : 30;
              reasonJa = campPartners[0]
                ? `${campPartners[0]}と入玉の点数を上積み`
                : '入玉宣言へあと一歩';
            } else if (nyuAfter.isKingEntered) {
              rawNyu = addedCampPiece ? 34 : kingSteppedTowardCamp ? 28 : 22;
              reasonJa = campPartners[0]
                ? `${campPartners[0]}と入玉の拠点確保`
                : '入玉圏で駒数を確保';
            } else {
              rawNyu = kingSteppedTowardCamp ? 26 : 18;
              reasonJa = campPartners[0]
                ? `${campPartners[0]}と連携し入玉へ前進`
                : '入玉へ前進';
            }
            addMatch('nyugyoku_push', rawNyu, label, campPartners, reasonJa, [
              9 - toC,
            ]);
            addMaximId('king_nyugyoku_approach');
          }
        }
      }

      // Constructive vs aimless self-block classification (`piece_autonomy` only)
      if (isPieceAutonomyMode) {
        if (selfBlockRisk) {
          const isCastleStep =
            matched.some((mm) => mm.category === 'fortify_link') && distOwn <= 2;
          selfBlockConstructive = Boolean(
            preLineBlock >= 72 ||
              preInCheck ||
              gaveCheckAfter ||
              m.captured !== null ||
              isForkAfter ||
              isCastleStep,
          );
        }
        if (discoveredHangRisk && (m.pieceType === 'G' || m.pieceType === 'S')) {
          addMaximId('gold_no_floating');
        }
        if (m.pieceType === 'B' && !promotedAfter && (toC === 0 || toC === 8) && evaluateEdgeBishopTrapWarning(board, toR, toC, side) < 0) {
          addMaximId('bishop_edge_trap_warn');
        }
        if (m.pieceType === 'N' && !promotedAfter && toRel <= 4 && evaluateStaticIsolatedHighKnightPenalty(board, hands, toR, toC, side, oppKing) < 0) {
          addMaximId('knight_high_jump_prey');
        }
        // R1-1: 未接続だった10項目の格言IDを実条件と一致させて接続（34/34 完了）
        if (m.pieceType === 'L' && !m.isDrop && !promotedAfter && (toC === 0 || toC === 8) && toRel === 7 && distOwn <= 2) {
          addMaximId('lance_anaguma_corner');
        }
        if (m.pieceType === 'L' && !promotedAfter && hasBlockingOwnPawnAheadOnCol(board, toR, toC, side)) {
          addMaximId('lance_blocked_purpose');
        }
        if (m.pieceType === 'N' && selfBlockRisk && !selfBlockConstructive) {
          addMaximId('knight_block_bishop_warn');
        }
        if (m.pieceType === 'S' && !promotedAfter && (toC === 0 || toC === 8) && !preInCheck && distOpp >= 3) {
          addMaximId('silver_wall_restraint');
        }
        if (m.pieceType === 'S' && matched.some((mm) => mm.category === 'fortify_link')) {
          addMaximId('silver_keystone_hold');
        }
        if (m.pieceType === 'G' && (toC === 0 || toC === 8) && !preInCheck && distOpp >= 3) {
          addMaximId('gold_no_wall_edge');
        }
        if ((m.pieceType === 'G' || m.pieceType === 'S') && m.captured && m.captured.type === 'P' && m.captured.promoted) {
          addMaximId('gold_tokin_exchange_rule');
        }
        if (m.isDrop && (m.pieceType === 'G' || m.pieceType === 'S') && !gaveCheckAfter && !preInCheck && distOpp >= 3 && distOwn >= 3) {
          addMaximId('gold_hand_conservation');
        }
        if (m.pieceType === 'R' && !m.isDrop && fromR === toR && fromC !== toC) {
          addMaximId('rook_lateral_no_shuffle');
        }
        if (m.isDrop && see < 0 && !gaveCheckAfter && !preInCheck && !isForkAfter && preLineBlock < 72) {
          addMaximId('drop_no_waste');
        }
      }
    } finally {
      unmakeMoveInPlace(board, hands, m, side, undo);
    }

    // Keep mild tactical sacrifices alive in `piece_autonomy` mode only
    if (matched.length === 0) {
      if (isPieceAutonomyMode && seeRisk === 'mild_sac' && isTacticalSac) {
        addMatch(
          gaveCheckAfter ? 'endgame_close' : 'breakthrough',
          preTataki ? 32 : preRookBreak ? 34 : 24,
          gaveCheckAfter ? '王手の攻め' : preTataki ? '叩きの歩' : '捨て駒の狙い',
          [],
          preTataki
            ? '叩きの歩で崩しにかかる'
            : preRookBreak
              ? '飛車先の突破口を開く'
              : gaveCheckAfter
                ? '王手で主導権を握る'
                : '読みで裏付けたい攻め筋',
          [9 - toC],
        );
        if (preTataki) addMaximId('pawn_tataki_tsugi');
        if (preRookBreak) addMaximId('pawn_rook_file_break');
      } else {
        continue;
      }
    }

    matched.sort((a, b) => b.weightedScore - a.weightedScore);
    const primary = matched[0];
    const allCategories: ProposalCategory[] = [];
    const mergedPartners: string[] = [...primary.partners];
    for (let mi = 0; mi < matched.length; mi++) {
      if (!allCategories.includes(matched[mi].category)) {
        allCategories.push(matched[mi].category);
      }
      if (mi > 0) {
        for (const pg of matched[mi].partners) {
          if (mergedPartners.length < 3 && !mergedPartners.includes(pg)) {
            mergedPartners.push(pg);
          }
        }
      }
    }

    const multiCount = allCategories.length;
    // Bug fix #6: Removed duplicate +6 `partnerSynergyBonus` (partner boost lives ONCE inside `addMatch()`!).
    const synergyBonus =
      multiCount >= 3 ? 20 : multiCount === 2 ? 12 : 0;
    const totalScore = Math.round(primary.weightedScore + synergyBonus);

    let proposal: AdoptedProposalInfo;
    if (!isPieceAutonomyMode) {
      // Restored classic `玉司令・駒連携`: crisp 7-category proposal without maxim or risk metadata!
      proposal = {
        moveKey: mKey,
        category: primary.category,
        categories: allCategories,
        label: primary.label,
        proposerLabel,
        partnerLabels: uniqueGlyphs(mergedPartners, 3),
        reasonJa: primary.reasonJa,
        score: clampNumber(totalScore, 5, 95),
        multiCount,
        files: primary.files,
        thinkingMode: 'king_commander',
      };
    } else {
      const riskSignals: ProposalRiskSignals = {
        seeRisk,
        seeValue: see,
        discoveredHangRisk,
        hangRiskNotesJa,
        selfBlockRisk,
        selfBlockConstructive,
        blockedMajorGlyphs,
        isTacticalSac,
      };
      const matchedMaximEntries = getPieceMaximsByIds(matchedMaximIds);
      const maximEff = resolveMaximConditionEffectiveness(
        matchedMaximIds,
        opts?.maximConfig,
      );
      const effectiveMaximIds =
        matchedMaximIds.length > 0
          ? maximEff.activeEntryIds
          : matchedMaximIds;
      const effectiveMaximTitlesJa =
        matchedMaximEntries.length > 0
          ? maximEff.activeTitlesJa
          : [];
      // 肯定系格言の倍率のみを基礎スコアへ反映し、リスク系格言が有効な場合は提案スコアを減衰させる
      let adjustedScore =
        maximEff.totalMatchedCount > 0 && maximEff.hasAnyEnabled
          ? Math.round(totalScore * (1 + (maximEff.weightMultiplier - 1) * 0.4))
          : totalScore;
      if (maximEff.riskWeightMultiplier > 0) {
        adjustedScore = Math.round(
          adjustedScore / (1 + 0.25 * maximEff.riskWeightMultiplier),
        );
      }
      const riskNoteJa = formatProspectiveRiskNoteJa(riskSignals, proposerLabel);

      proposal = {
        moveKey: mKey,
        category: primary.category,
        categories: allCategories,
        label: primary.label,
        proposerLabel,
        partnerLabels: uniqueGlyphs(mergedPartners, 3),
        reasonJa: primary.reasonJa,
        score: clampNumber(adjustedScore, 5, 95),
        multiCount,
        files: primary.files,
        thinkingMode: 'piece_autonomy',
        ...(effectiveMaximIds.length > 0
          ? {matchedMaximIds: effectiveMaximIds}
          : {}),
        ...(effectiveMaximTitlesJa.length > 0
          ? {matchedMaximTitlesJa: effectiveMaximTitlesJa}
          : {}),
        ...(maximEff.allDisabledByUser
          ? {allMatchedMaximsDisabled: true, maximWeightMultiplier: 0}
          : maximEff.hasAnyEnabled
            ? {maximWeightMultiplier: maximEff.weightMultiplier}
            : {}),
        ...(maximEff.riskWeightMultiplier > 0
          ? {maximRiskWeightMultiplier: maximEff.riskWeightMultiplier}
          : {}),
        riskSignals,
        ...(riskNoteJa ? {riskNoteJa} : {}),
      };
    }

    const proposerKey = m.isDrop ? `D:${m.pieceType}` : `B:${fromR},${fromC}`;
    let list = groupedProposals.get(proposerKey);
    if (!list) {
      list = [];
      groupedProposals.set(proposerKey, list);
    }
    list.push(proposal);
  }

  // Keep Top-K proposals per autonomous piece / hand piece type
  // (K = 2 default, up to 3 for Major pieces `R`/`B` or high-synergy `multiCount >= 2` moves)
  // Always keep a mild tactical sacrifice alive in the shortlist so PVS multi-ply search validates it!
  const baseK = opts?.maxPerPiece ?? 2;
  const majorK = opts?.maxMajorPerPiece ?? 3;
  const shortlisted: AdoptedProposalInfo[] = [];

  groupedProposals.forEach((list, proposerKey) => {
    list.sort((a, b) => b.score - a.score);
    const isMajorGroup =
      proposerKey.startsWith('D:R') ||
      proposerKey.startsWith('D:B') ||
      (list[0]?.proposerLabel === '飛' ||
        list[0]?.proposerLabel === '龍' ||
        list[0]?.proposerLabel === '角' ||
        list[0]?.proposerLabel === '馬');
    const keepLimit =
      isMajorGroup || list.some((item) => item.multiCount >= 2) ? majorK : baseK;
    const picked = list.slice(0, keepLimit);
    if (isPieceAutonomyMode) {
      const pickedKeys = new Set(picked.map((p) => p.moveKey));
      const bestMildSac = list.find(
        (item) =>
          item.riskSignals?.seeRisk === 'mild_sac' &&
          item.riskSignals?.isTacticalSac &&
          !pickedKeys.has(item.moveKey),
      );
      if (bestMildSac) {
        picked.push(bestMildSac);
      }
    }
    for (let i = 0; i < picked.length; i++) {
      byMoveKey.set(picked[i].moveKey, picked[i]);
      shortlisted.push(picked[i]);
    }
  });

  shortlisted.sort((a, b) => b.score - a.score);
  return {
    byMoveKey,
    topPlans: shortlisted.slice(0, 12),
    contextFactors: factors,
    arbWeights,
  };
}


// ============================================================================
// ENGINE 2: UNIVERSAL TEXTBOOK FUNDAMENTAL TESUJI (`全戦型共通の攻守基本手筋`)
// ============================================================================

/**
 * Counts qualifying high-value enemy targets (`K`, `R`, `B`, `+R`, `+B`, `G`, `S`,
 * or promoted minor) simultaneously attacked by `(pieceType, promotedAfter, side)`
 * at `(r, c)` on `boardAfter`, where attacker value <= target value OR target is
 * King / Major / undefended. Zero-allocation hot scan.
 */
function countForkTargetsAfterMove(
  boardAfter: Board,
  r: number,
  c: number,
  pieceType: BasePieceType,
  promotedAfter: boolean,
  side: Side,
): {qualifyingCount: number; hitsKing: boolean; hitsMajor: boolean} {
  if (pieceType === 'K' || (pieceType === 'P' && !promotedAfter)) {
    return {qualifyingCount: 0, hitsKing: false, hitsMajor: false};
  }
  const opp = oppositeSide(side);
  const attackerVal = getCaptureValue(pieceType, promotedAfter);
  const dir = side === 'SENTE' ? 1 : -1;
  let qualifyingCount = 0;
  let hitsKing = false;
  let hitsMajor = false;

  const inspect = (tr: number, tc: number) => {
    const occ = boardAfter[tr]?.[tc];
    if (!occ || occ.side !== opp) return;
    if (occ.type === 'K') {
      hitsKing = true;
      qualifyingCount += 1;
      return;
    }
    if (!isHighValueThreatPiece(occ.type, occ.promoted)) return;
    const targetVal = getCaptureValue(occ.type, occ.promoted);
    const isMajor = occ.type === 'R' || occ.type === 'B';
    const isUndefended = !isSquareAttackedBy(boardAfter, tr, tc, opp);
    if (isMajor || attackerVal <= targetVal || isUndefended) {
      qualifyingCount += 1;
      if (isMajor) hitsMajor = true;
    }
  };

  if (pieceType === 'N' && !promotedAfter) {
    const tr = r - 2 * dir;
    if (inBounds(tr, c - 1)) inspect(tr, c - 1);
    if (inBounds(tr, c + 1)) inspect(tr, c + 1);
  } else if (pieceType === 'S' && !promotedAfter) {
    for (let i = 0; i < SILVER_STEP_DELTAS.length; i++) {
      const tr = r + SILVER_STEP_DELTAS[i][0] * dir;
      const tc = c + SILVER_STEP_DELTAS[i][1];
      if (inBounds(tr, tc)) inspect(tr, tc);
    }
  } else if (
    pieceType === 'G' ||
    (promotedAfter && pieceType !== 'R' && pieceType !== 'B')
  ) {
    for (let i = 0; i < GOLD_STEP_DELTAS.length; i++) {
      const tr = r + GOLD_STEP_DELTAS[i][0] * dir;
      const tc = c + GOLD_STEP_DELTAS[i][1];
      if (inBounds(tr, tc)) inspect(tr, tc);
    }
  } else if (pieceType === 'L' && !promotedAfter) {
    let tr = r - dir;
    while (inBounds(tr, c)) {
      if (boardAfter[tr][c]) {
        inspect(tr, c);
        break;
      }
      tr -= dir;
    }
  } else if (pieceType === 'R' || pieceType === 'B') {
    const slideDirs = pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
    for (let d = 0; d < 4; d++) {
      const dr = slideDirs[d][0];
      const dc = slideDirs[d][1];
      let tr = r + dr;
      let tc = c + dc;
      while (inBounds(tr, tc)) {
        if (boardAfter[tr][tc]) {
          inspect(tr, tc);
          break;
        }
        tr += dr;
        tc += dc;
      }
    }
    if (promotedAfter) {
      const stepDirs = pieceType === 'R' ? DIAG_DIRS : ORTHO_DIRS;
      for (let d = 0; d < 4; d++) {
        const tr = r + stepDirs[d][0];
        const tc = c + stepDirs[d][1];
        if (inBounds(tr, tc)) inspect(tr, tc);
      }
    }
  }

  return {qualifyingCount, hitsKing, hitsMajor};
}


/**
 * Checks whether dropping or pushing an unpromoted `PAWN` onto `(toRow, toCol)` is a
 * textbook `たたきの歩・継ぎ歩` (`Tataki / Tsugi Pawn Sacrifice`) directly attacking an
 * enemy `GOLD`/`SILVER`/promoted minor guarding `enemyKing` (`dist <= 2`) while friendly
 * attacking pieces (`R`/`B`/`S`/`N`/promoted) cover the square behind or around it!
 */
export function isTatakiOrTsugiPawnMove(
  boardBefore: Board,
  move: ShogiMove,
  side: Side,
  oppKing: [number, number] | null,
): {isTataki: boolean; coverCount: number} {
  if (!oppKing || move.pieceType !== 'P' || move.promote) {
    return {isTataki: false, coverCount: 0};
  }
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const frontR = move.toRow + forwardDir;
  const col = move.toCol;
  if (!inBounds(frontR, col)) return {isTataki: false, coverCount: 0};

  const guard = boardBefore[frontR][col];
  if (!guard || guard.side !== opp) return {isTataki: false, coverCount: 0};
  const isKingGuardPiece =
    guard.type === 'G' ||
    guard.type === 'S' ||
    (guard.promoted && guard.type !== 'R' && guard.type !== 'B');
  if (!isKingGuardPiece) return {isTataki: false, coverCount: 0};

  const distGuardToKing = Math.max(
    Math.abs(frontR - oppKing[0]),
    Math.abs(col - oppKing[1]),
  );
  if (distGuardToKing > 2) return {isTataki: false, coverCount: 0};

  // Count friendly attacking pieces (`R`/`B`/`S`/`N`/promoted) covering `(toRow, col)` or `(frontR, col)`
  const exclR = move.isDrop ? -1 : (move.fromRow ?? -1);
  const exclC = move.isDrop ? -1 : (move.fromCol ?? -1);
  let coverCount = 0;
  for (let r = 0; r < 9 && coverCount < 3; r++) {
    const row = boardBefore[r];
    for (let c = 0; c < 9 && coverCount < 3; c++) {
      if (r === exclR && c === exclC) continue;
      const fp = row[c];
      if (!fp || fp.side !== side || fp.type === 'K') continue;
      if (
        fp.type !== 'R' &&
        fp.type !== 'B' &&
        fp.type !== 'S' &&
        fp.type !== 'N' &&
        !fp.promoted
      ) {
        continue;
      }
      if (
        isPieceAtSquareAttackingTarget(boardBefore, r, c, move.toRow, col) ||
        isPieceAtSquareAttackingTarget(boardBefore, r, c, frontR, col)
      ) {
        coverCount += 1;
      }
    }
  }

  return {isTataki: coverCount >= 1, coverCount};
}


export interface UniversalTesujiResult {
  bonus: number;
  isTarefu: boolean;
  isFork: boolean;
  isTataki: boolean;
  isSokofuOrIntercept: boolean;
}


/**
 * Engine 2 (`全戦型共通の攻守基本手筋`):
 * Recognizes 4 universal textbook Shogi tesuji cleanly without blunder inflation:
 *  1. 垂れ歩・拠点作り (`+35..+50`)
 *  2. 割り打ちの銀・ふんどしの桂・両取り (`+50..+75`)
 *  3. たたきの歩・継ぎ歩 (`+30..+45`, exempt from throwaway-pawn penalty!)
 *  4. 底歩・利き遮断の受け (`+45..+60`)
 */
function evaluateUniversalTextbookTesuji(
  boardBefore: Board,
  boardAfter: Board,
  move: ShogiMove,
  side: Side,
  directive: KingCommanderDirective,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  ownDefBefore: OwnKingDefensiveMap,
  see: number,
  movedSeeLoss: number,
): UniversalTesujiResult {
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const toRel = side === 'SENTE' ? move.toRow : 8 - move.toRow;
  const tc0 = directive.targetCols[0] ?? 4;
  const tc1 = directive.targetCols[1] ?? tc0;
  const onTargetCol = move.toCol === tc0 || move.toCol === tc1;
  const fromPiece =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? boardBefore[move.fromRow]?.[move.fromCol]
      : null;
  const promotedAfter = Boolean(fromPiece?.promoted || move.promote);

  const distOppCheb = oppKing
    ? Math.max(Math.abs(move.toRow - oppKing[0]), Math.abs(move.toCol - oppKing[1]))
    : 9;
  // Sharpen #3: Scope offensive `垂れ歩` & `たたきの歩` strictly by phase & crisis:
  // - `defend` (own King under acute crisis): ZERO offensive pawn tesuji bonus!
  // - `all_out` (endgame speed race): ONLY within Chebyshev distance <= 3 of `enemyKing`!
  const allowOffensivePawnTesuji =
    directive.mode !== 'defend' &&
    (directive.mode !== 'all_out' || distOppCheb <= 3);

  let bestOffenseBonus = 0;
  let bestDefenseBonus = 0;
  let isTarefu = false;
  let isFork = false;
  let isTataki = false;
  let isSokofuOrIntercept = false;

  // 1. 垂れ歩・拠点作り (Dangling / Promotion-Ready Pawn on enemy 4th rank: row 3 Sente / row 5 Gote)
  if (
    allowOffensivePawnTesuji &&
    move.pieceType === 'P' &&
    !move.promote &&
    toRel === 3
  ) {
    const nearOppFile =
      oppKing !== null && Math.abs(move.toCol - oppKing[1]) <= 2;
    if (directive.mode === 'all_out' ? distOppCheb <= 3 : onTargetCol || nearOppFile) {
      const defAfter = countSquareDefenders(
        boardAfter,
        move.toRow,
        move.toCol,
        side,
      );
      if (see >= 0 || defAfter >= 1) {
        const promoR = move.toRow + forwardDir;
        const ahead = inBounds(promoR, move.toCol)
          ? boardAfter[promoR][move.toCol]
          : null;
        if (!ahead || ahead.side === opp) {
          isTarefu = true;
          const tareBonus =
            onTargetCol && nearOppFile && defAfter >= 1
              ? 50
              : defAfter >= 1 || nearOppFile
                ? 42
                : 35;
          if (tareBonus > bestOffenseBonus) bestOffenseBonus = tareBonus;
        }
      }
    }
  }

  // 2. 割り打ちの銀・ふんどしの桂・両取り (Safe Fork / Dual-Target Attack)
  if (
    move.pieceType !== 'K' &&
    !(move.pieceType === 'P' && !promotedAfter) &&
    movedSeeLoss < MINOR_KL_HANG_THRESHOLD &&
    see >= -FREE_PAWN_SEE_THRESHOLD
  ) {
    const fork = countForkTargetsAfterMove(
      boardAfter,
      move.toRow,
      move.toCol,
      move.pieceType,
      promotedAfter,
      side,
    );
    if (fork.qualifyingCount >= 2) {
      isFork = true;
      const isClassicSN =
        !promotedAfter && (move.pieceType === 'S' || move.pieceType === 'N');
      const forkBonus =
        fork.hitsKing || fork.hitsMajor ? 75 : isClassicSN ? 62 : 50;
      if (forkBonus > bestOffenseBonus) bestOffenseBonus = forkBonus;
    }
  }

  // 3. たたきの歩・継ぎ歩 (Tataki / Tsugi Pawn Sacrifice attacking enemy King's guard)
  if (allowOffensivePawnTesuji && move.pieceType === 'P' && !move.promote) {
    const tataki = isTatakiOrTsugiPawnMove(boardBefore, move, side, oppKing);
    if (tataki.isTataki) {
      isTataki = true;
      const tatakiBonus =
        tataki.coverCount >= 2 ? 45 : see >= -CAP_PAWN ? 38 : 30;
      if (tatakiBonus > bestOffenseBonus) bestOffenseBonus = tatakiBonus;
    }
  }

  // 4. 底歩・利き遮断の受け (Soko-fu / Slider-Intercept Defense)
  if (
    move.isDrop &&
    (directive.mode === 'defend' || ownDefBefore.enemySlidersAimingAtZone > 0) &&
    (move.pieceType === 'P' || (movedSeeLoss < MINOR_KL_HANG_THRESHOLD && see >= 0))
  ) {
    const blocksKingZoneSlider =
      evaluateLineBlockDrop(boardBefore, move.toRow, move.toCol, side, ownKing) >=
        72 ||
      (toRel === 8 &&
        hasActiveEnemyVerticalSliderToBackRank(boardBefore, move.toCol, side));
    if (blocksKingZoneSlider) {
      const defAfter = countSquareDefenders(
        boardAfter,
        move.toRow,
        move.toCol,
        side,
      );
      if (defAfter >= 1) {
        isSokofuOrIntercept = true;
        // Keep `isSokofuOrIntercept = true` as a safety exemption; 底歩 itself is
        // already scored once in `evaluatePosition` (`evalCastleSafety`), so avoid stacking!
        if (move.pieceType === 'P' && toRel === 8) {
          bestDefenseBonus = 0;
        } else if (move.pieceType === 'P') {
          bestDefenseBonus = 36;
        } else {
          bestDefenseBonus = 32;
        }
      }
    }
  }

  const bonus = Math.min(85, Math.max(bestOffenseBonus, bestDefenseBonus));
  return {bonus, isTarefu, isFork, isTataki, isSokofuOrIntercept};
}


/**
 * Upgrade 2B Helper (`初期位置で眠る角の参加`):
 * Returns true if `(r, c)` is an initial-rank corner-adjacent Bishop square
 * (`(7, 1)` `８八角` / `(7, 7)` `２八角` for SENTE; `(1, 7)` `２二角` / `(1, 1)` `８二角` for GOTE).
 */
export function isInitialSquareBishop(r: number, c: number, side: Side): boolean {
  const relRow = side === 'SENTE' ? r : 8 - r;
  return relRow === 7 && (c === 1 || c === 7);
}


/**
 * Upgrade 4 Helper (`端角の前方斜め自駒詰まり検証` — `79. ▲９五角` 型):
 * Traces an outer-edge (`col === 0 || col === 8`) unpromoted Bishop's forward diagonal
 * toward the enemy camp and returns true if it is immediately blocked 1 square away
 * by a friendly piece (e.g. Sente `９五角` blocked by own `８四歩`!).
 */
export function isEdgeBishopForwardSelfBlocked(
  board: Board,
  r: number,
  c: number,
  side: Side,
  excludeR = -1,
  excludeC = -1,
): boolean {
  if (c !== 0 && c !== 8) return false;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const inwardDc = c === 0 ? 1 : -1;
  const nr = r + forwardDir;
  const nc = c + inwardDc;
  if (!inBounds(nr, nc)) return true;
  if (nr === excludeR && nc === excludeC) return false;
  const blocker = board[nr][nc];
  return Boolean(blocker && blocker.side === side);
}


/**
 * Fix 4 — Edge-Bishop Trap Awareness (`45. ▲９五角` 型対策):
 * Returns a modest positional warning (`-28..-42`, `0` when safe) when an unpromoted Bishop
 * stands on the outer edge file (`col === 0 || col === 8`) while an enemy promoted small piece
 * (`と金`・`成銀`・`成桂`・`成香`) is already advancing on that exact edge flank and the Bishop
 * has limited safe diagonal escape squares (`<= 1`).
 */
export function evaluateEdgeBishopTrapWarning(
  board: Board,
  r: number,
  c: number,
  side: Side,
  excludeR = -1,
  excludeC = -1,
): number {
  if (c !== 0 && c !== 8) return 0;
  const opp = oppositeSide(side);
  const inwardDc = c === 0 ? 1 : -1;
  const cAdj = c + inwardDc;
  const rMin = Math.max(0, r - 2);
  const rMax = Math.min(8, r + 2);

  let hasAdvancingEnemyPromotedSmall = false;
  for (let rr = rMin; rr <= rMax && !hasAdvancingEnemyPromotedSmall; rr++) {
    for (const cc of [c, cAdj]) {
      if (!inBounds(rr, cc) || (rr === excludeR && cc === excludeC)) continue;
      const ep = board[rr][cc];
      if (!ep || ep.side !== opp) continue;
      if (isPromotedSmallPiece(ep)) {
        hasAdvancingEnemyPromotedSmall = true;
        break;
      }
    }
  }
  if (!hasAdvancingEnemyPromotedSmall) return 0;

  let safeDiagExits = 0;
  for (const dr of [-1, 1]) {
    const nr = r + dr;
    const nc = c + inwardDc;
    if (!inBounds(nr, nc)) continue;
    const occ = nr === excludeR && nc === excludeC ? null : board[nr][nc];
    if (occ && occ.side === side) continue;
    if (!isSquareAttackedBy(board, nr, nc, opp)) {
      safeDiagExits += 1;
    }
  }

  if (safeDiagExits === 0) return -42;
  if (safeDiagExits === 1) return -28;
  return 0;
}


/**
 * Counts how many active forward diagonal target squares strictly BEYOND own pawn line
 * (`relRow <= 5`, i.e., `row <= 5` for SENTE / `row >= 3` for GOTE) an unpromoted Bishop at
 * `(r, c)` reaches along its two forward diagonals.
 */
export function countBishopActiveForwardTargets(
  board: Board,
  r: number,
  c: number,
  side: Side,
): number {
  const forwardDir = side === 'SENTE' ? -1 : 1;
  let targets = 0;

  for (let dIdx = 0; dIdx < 2; dIdx++) {
    const dc = dIdx === 0 ? -1 : 1;
    let nr = r + forwardDir;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const nrRel = side === 'SENTE' ? nr : 8 - nr;
      const occ = board[nr][nc];
      if (!occ) {
        if (nrRel <= 5) targets += 1;
      } else {
        if (occ.side !== side && nrRel <= 5) targets += 1;
        break;
      }
      nr += forwardDir;
      nc += dc;
    }
  }
  return targets;
}


/**
 * Upgrade 2A Helper (`飛車先の歩交換・開戦`):
 * Returns true when `move` pushes own 5th-rank unpromoted Pawn (`row === 4`, e.g. `▲２五歩` -> `▲２四歩`
 * or `△８五歩` -> `△８六歩`) directly ahead of an unobstructed own unpromoted `ROOK` on the same file,
 * breaking open the Rook file safely (`see >= 0` or `see >= -100 && defenders >= 2`).
 */
export function isRookFilePawnBreakMove(
  board: Board,
  move: ShogiMove,
  side: Side,
  oppKing: [number, number] | null,
): boolean {
  if (
    move.isDrop ||
    move.pieceType !== 'P' ||
    move.promote ||
    move.fromRow === undefined ||
    move.fromCol === undefined
  ) {
    return false;
  }
  // Must push from 5th rank (`row === 4` for BOTH Sente & Gote) to enemy 4th rank (`relRow === 3`)
  if (move.fromRow !== 4) return false;
  const toRel = side === 'SENTE' ? move.toRow : 8 - move.toRow;
  if (toRel !== 3 || move.fromCol !== move.toCol) return false;

  const col = move.toCol;
  // Non-edge files freely allowed; edge files only if enemy King is on that wing
  if (col === 0 || col === 8) {
    if (!oppKing || Math.abs(oppKing[1] - col) > 2) return false;
  }

  // Verify an own unpromoted ROOK sits directly behind the pawn on `col` with no piece between them
  const backDir = side === 'SENTE' ? 1 : -1;
  let r = move.fromRow + backDir;
  let hasSupportingRookBehind = false;
  while (inBounds(r, col)) {
    const p = board[r][col];
    if (p) {
      if (p.side === side && p.type === 'R' && !p.promoted) {
        hasSupportingRookBehind = true;
      }
      break;
    }
    r += backDir;
  }
  if (!hasSupportingRookBehind) return false;

  const see = evaluateMoveSEE(board, move, side);
  if (see >= 0) return true;
  if (see >= -CAP_PAWN) {
    const defs = countSquareDefenders(
      board,
      move.toRow,
      move.toCol,
      side,
      move.fromRow,
      move.fromCol,
    );
    return defs >= 2;
  }
  return false;
}


/**
 * Checks whether an unpromoted Rook moved to `(r, c)` has a genuine horizontal tactical or
 * defensive purpose along rank `r` (attacks a non-pawn/undefended enemy piece horizontally,
 * defends an attacked friendly piece horizontally, or shields own King's threatened ring).
 */
function hasHorizontalRookPurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
  ownDefBefore: OwnKingDefensiveMap,
): boolean {
  const opp = oppositeSide(side);
  for (let dIdx = 0; dIdx < 2; dIdx++) {
    const dc = dIdx === 0 ? -1 : 1;
    let cc = c + dc;
    while (inBounds(r, cc)) {
      const p = board[r][cc];
      if (p) {
        if (p.side === opp) {
          if (
            p.type !== 'P' ||
            p.promoted ||
            !isSquareAttackedBy(board, r, cc, opp)
          ) {
            return true;
          }
        } else if (p.side === side && isSquareAttackedBy(board, r, cc, opp)) {
          return true;
        }
        break;
      }
      cc += dc;
    }
  }
  if (
    ownKing &&
    ownDefBefore.threatenedRingCount >= 1 &&
    majorGuardsKingVicinity(board, r, c, ownKing, ORTHO_DIRS)
  ) {
    return true;
  }
  return false;
}


/**
 * Counts how many of `side`'s last 6 moves were quiet vertical moves by an unpromoted Rook
 * along the same file `rookCol` (catches 3-square closed-file vertical shuffling like
 * `△８四飛 → △８三飛 → △８二飛 → △８四飛`).
 */
function countRecentClosedFileVerticalRookMoves(
  state: ShogiState,
  side: Side,
  rookCol: number,
  options?: ChooseAIMoveOptions,
): number {
  let count = 0;
  let inspectedOwn = 0;

  if (state.kifu.length > 0) {
    for (let i = state.kifu.length - 1; i >= 0 && inspectedOwn < 6; i--) {
      const k = state.kifu[i];
      if (k.side !== side) continue;
      inspectedOwn += 1;
      const pm = k.move;
      if (
        !pm.isDrop &&
        !pm.captured &&
        !pm.promote &&
        pm.pieceType === 'R' &&
        pm.fromCol === rookCol &&
        pm.toCol === rookCol &&
        pm.fromRow !== pm.toRow
      ) {
        count += 1;
      }
    }
  } else if (options?.recentMoves && options.recentMoves.length > 0) {
    for (
      let i = options.recentMoves.length - 2;
      i >= 0 && inspectedOwn < 6;
      i -= 2
    ) {
      const pm = options.recentMoves[i];
      if (!pm) continue;
      inspectedOwn += 1;
      if (
        !pm.isDrop &&
        !pm.captured &&
        !pm.promote &&
        pm.pieceType === 'R' &&
        pm.fromCol === rookCol &&
        pm.toCol === rookCol &&
        pm.fromRow !== pm.toRow
      ) {
        count += 1;
      }
    }
  }
  return count;
}


/**
 * Upgrade 3 Helper (`桂馬の4目的基準` — `king_commander` ONLY):
 * Applies the 4-Purpose Autonomy Principle (`玉の安全・相手玉への迫り・味方との連動・危機回避`)
 * to an unpromoted `KNIGHT` on an edge file (`col === 0 || col === 8`, e.g. `42. △９三桂`,
 * `▲１七桂`, `▲９七桂`) in opening/middlegame (`phase < 0.70`).
 * Returns `true` if ANY of the 4 genuine purposes holds; `false` triggers `-65` zero-purpose penalty!
 */
export function hasGenuineEdgeKnightPurpose(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  originR?: number,
  originC?: number,
): boolean {
  if (c !== 0 && c !== 8) return true;
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const adjC = c === 0 ? 1 : 7;

  // Purpose 1: Enemy King is on that side (`|enemyKing.col - col| <= 3`)
  if (oppKing !== null && Math.abs(oppKing[1] - c) <= 3) {
    return true;
  }

  // Purpose 2: Immediately attacks an enemy piece (other than a defended unpromoted pawn)
  // OR threatens a fork / promotion square cleanly
  const attR = r + 2 * forwardDir;
  if (inBounds(attR, adjC)) {
    const target = board[attR][adjC];
    if (target && target.side === opp) {
      if (
        target.type !== 'P' ||
        target.promoted ||
        !isSquareAttackedBy(board, attR, adjC, opp)
      ) {
        return true;
      }
    } else if (!target) {
      if (
        isInPromotionZone(attR, side) &&
        (!isSquareAttackedBy(board, attR, adjC, opp) ||
          isSquareAttackedBy(board, attR, adjC, side))
      ) {
        return true;
      }
      const fork = countDropForkTargets(board, attR, adjC, 'N', side, oppKing);
      if (
        (fork.valuableCount >= 2 || fork.hitsKing) &&
        evaluateSquareExchange(
          board,
          attR,
          adjC,
          side,
          'N',
          isInPromotionZone(attR, side),
          r,
          c,
          isInPromotionZone(attR, side),
        ) >= -FREE_PAWN_SEE_THRESHOLD
      ) {
        return true;
      }
    }
  }

  // Purpose 3: Coordinated edge attack (pushed edge pawn `relRow <= 4`, OR friendly Rook/Silver
  // actively pressing that edge file `c` or breaking/pressing adjacent file `adjC`)
  const edgePawnRel = getOwnPawnRelRowOnCol(board, c, side);
  if (edgePawnRel !== -1 && edgePawnRel <= 4) {
    return true;
  }
  for (let rr = 0; rr < 9; rr++) {
    const rrRel = side === 'SENTE' ? rr : 8 - rr;
    const pEdge = board[rr][c];
    if (pEdge && pEdge.side === side) {
      if (pEdge.type === 'S' && rrRel <= 5) return true;
      if (
        pEdge.type === 'R' &&
        (pEdge.promoted ||
          rrRel <= 5 ||
          !hasBlockingOwnPawnAheadOnCol(board, rr, c, side))
      ) {
        return true;
      }
    }
    const pAdj = board[rr][adjC];
    if (pAdj && pAdj.side === side) {
      // On adjacent file (`8筋`/`2筋`), require genuinely active edge coordination
      // (advanced Silver `棒銀` at `relRow <= 4`, OR open/invading Rook — NOT a passive closed-file Rook!)
      if (pAdj.type === 'S' && rrRel <= 4) return true;
      if (
        pAdj.type === 'R' &&
        (pAdj.promoted ||
          rrRel <= 3 ||
          !hasBlockingOwnPawnAheadOnCol(board, rr, adjC, side))
      ) {
        return true;
      }
    }
  }

  // Purpose 4: Crisis evasion / active defense (home/origin square attacked, OR Knight defends
  // a threatened own-King sector / attacked friendly piece, OR blocks a direct slider to own King)
  const checkOriginR = originR ?? (side === 'SENTE' ? 8 : 0);
  const checkOriginC = originC ?? adjC;
  if (
    inBounds(checkOriginR, checkOriginC) &&
    isSquareAttackedBy(board, checkOriginR, checkOriginC, opp)
  ) {
    return true;
  }
  if (inBounds(attR, adjC) && isSquareAttackedBy(board, attR, adjC, opp)) {
    const defTarget = board[attR][adjC];
    if (defTarget && defTarget.side === side) {
      return true;
    }
    if (
      ownKing !== null &&
      Math.abs(ownKing[1] - c) <= 3 &&
      Math.max(Math.abs(attR - ownKing[0]), Math.abs(adjC - ownKing[1])) <= 1
    ) {
      return true;
    }
  }
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
    return true;
  }

  return false;
}


// ============================================================================
// UNIFIED ALL-PIECE BACKTRACK TRACKER & PURPOSE GATE, ANAGUMA KEYSTONE,
// SLEEPING/OPEN-FILE ROOK & PURPOSE-DRIVEN DROP HELPERS (`玉司令・駒連携`)
// ============================================================================

interface PieceMoveHistoryEntry {
  ply: number;
  pieceType: string; // e.g. 'K', 'R', '+R', 'B', '+B', 'G', 'S', '+S', 'N', '+N', 'L', '+L', 'P', '+P'
  fromKey: number;   // r * 9 + c
  toKey: number;     // r * 9 + c
}


interface DropHistoryEntry {
  ply: number;
  pieceType: BasePieceType;
  toRow: number;
  toCol: number;
}


interface PositionHashEntry {
  ply: number;
  key: string;
}


const recentPieceHistoryBuffer: Record<Side, PieceMoveHistoryEntry[]> = {
  SENTE: [],
  GOTE: [],
};


const recentDropHistoryBuffer: Record<Side, DropHistoryEntry[]> = {
  SENTE: [],
  GOTE: [],
};


export const recentPositionHashBuffer: PositionHashEntry[] = [];


interface ResignHopelessCounter {
  /** Consecutive turns with severe deficit (`evalScore <= -2600`). */
  crushingDeficitTurns: number;
  /** Consecutive turns with extreme collapse (`evalScore <= -3400`). */
  extremeCollapseTurns: number;
  /** Consecutive turns facing verified unstoppable Hisshi / long mate (`>= 5` plies) / `受けなし` AND `evalScore <= -1800`. */
  hopelessNoEscapeTurns: number;
  lastPly: number;
}


export const aiResignHopelessCounters: Record<Side, ResignHopelessCounter> = {
  SENTE: {
    crushingDeficitTurns: 0,
    extremeCollapseTurns: 0,
    hopelessNoEscapeTurns: 0,
    lastPly: -1,
  },
  GOTE: {
    crushingDeficitTurns: 0,
    extremeCollapseTurns: 0,
    hopelessNoEscapeTurns: 0,
    lastPly: -1,
  },
};


/**
 * Resets per-side consecutive hopeless-turn counters for graceful AI resignation
 * (called on New Game, Undo, mode changes, and ply <= 2).
 */
export function resetAIResignCounters(): void {
  aiResignHopelessCounters.SENTE = {
    crushingDeficitTurns: 0,
    extremeCollapseTurns: 0,
    hopelessNoEscapeTurns: 0,
    lastPly: -1,
  };
  aiResignHopelessCounters.GOTE = {
    crushingDeficitTurns: 0,
    extremeCollapseTurns: 0,
    hopelessNoEscapeTurns: 0,
    lastPly: -1,
  };
  midTermPlanBySide.SENTE = null;
  midTermPlanBySide.GOTE = null;
}


/**
 * フェーズ5 (R5-3): 中期の作戦メモリ（piece_autonomy 専用）。
 * 互角帯 40cp 内で方針の一貫性（囲い構築・突破・封じ等）を数手維持し、
 * 王手・詰めろ・大駒危機・戦術的フォールバック・巻き戻し・新規対局時は即リセットする。
 */
interface MidTermPlanMemory {
  category: string;
  label: string;
  ttl: number;
  lastMoveCount: number;
}


const midTermPlanBySide: Record<Side, MidTermPlanMemory | null> = {
  SENTE: null,
  GOTE: null,
};


function getActiveMidTermPlan(
  side: Side,
  moveCount: number,
  inCrisis: boolean,
): MidTermPlanMemory | null {
  const prev = midTermPlanBySide[side];
  if (!prev) return null;
  if (moveCount < prev.lastMoveCount || prev.ttl <= 0 || inCrisis) {
    midTermPlanBySide[side] = null;
    return null;
  }
  return prev;
}


function updateMidTermPlanMemory(state: ShogiState, decision: AIDecision): void {
  const side = state.turn;
  const prop = decision.adoptedProposal;
  if (!prop || !THINKING_MODE_PROFILE[prop.thinkingMode ?? 'holistic'].useMidTermPlan) {
    return;
  }
  // 王手・詰めろ受け・詰み・入玉・緊急対応などの戦術的フォールバック時は即リセット
  if (prop.isTacticalFallback) {
    midTermPlanBySide[side] = null;
    return;
  }
  const prev = midTermPlanBySide[side];
  if (prev && state.moveCount >= prev.lastMoveCount && prev.category === prop.category) {
    const nextTtl = prev.ttl - 1;
    midTermPlanBySide[side] =
      nextTtl > 0
        ? {
            category: prop.category,
            label: prop.label,
            ttl: nextTtl,
            lastMoveCount: state.moveCount,
          }
        : null;
  } else {
    midTermPlanBySide[side] = {
      category: prop.category,
      label: prop.label,
      ttl: 3,
      lastMoveCount: state.moveCount,
    };
  }
}


/**
 * Resets all module-level AI history & resignation trackers cleanly on new game, rematch, or Undo.
 */
export function resetKingCommanderHistory(): void {
  recentPieceHistoryBuffer.SENTE = [];
  recentPieceHistoryBuffer.GOTE = [];
  recentDropHistoryBuffer.SENTE = [];
  recentDropHistoryBuffer.GOTE = [];
  recentPositionHashBuffer.length = 0;
  lastBreakthroughColCache.SENTE = {col: -1, ply: -1};
  lastBreakthroughColCache.GOTE = {col: -1, ply: -1};
  lastAllOutModeCache.SENTE = false;
  lastAllOutModeCache.GOTE = false;
  resetAIResignCounters();
}


function getTrackedPieceTypeKey(
  baseType: BasePieceType,
  promoted: boolean,
): string {
  return promoted && baseType !== 'K' && baseType !== 'G'
    ? `+${baseType}`
    : baseType;
}


/**
 * Resets or trims the per-side piece, drop, and position-hash trackers cleanly
 * whenever a new game starts (`ply <= 2`) or ply moves backward (Undo / review).
 */
export function syncRecentPieceHistory(side: Side, ply: number): void {
  if (ply <= 2) {
    resetKingCommanderHistory();
    return;
  }
  const pruneSide = (s: Side) => {
    const buf = recentPieceHistoryBuffer[s];
    if (buf.length > 0) {
      if (buf[buf.length - 1].ply > ply) {
        recentPieceHistoryBuffer[s] = buf.filter((e) => e.ply <= ply);
      }
      const cur = recentPieceHistoryBuffer[s];
      while (cur.length > 20 || (cur.length > 0 && ply - cur[0].ply > 40)) {
        cur.shift();
      }
    }

    const dBuf = recentDropHistoryBuffer[s];
    if (dBuf.length > 0) {
      if (dBuf[dBuf.length - 1].ply > ply) {
        recentDropHistoryBuffer[s] = dBuf.filter((e) => e.ply <= ply);
      }
      const curD = recentDropHistoryBuffer[s];
      while (curD.length > 20 || (curD.length > 0 && ply - curD[0].ply > 40)) {
        curD.shift();
      }
    }
  };
  pruneSide(side);
  pruneSide(oppositeSide(side));

  // Reset resignation counter cleanly if game rewound (e.g. Undo)
  if (
    aiResignHopelessCounters.SENTE.lastPly > ply ||
    aiResignHopelessCounters.GOTE.lastPly > ply
  ) {
    resetAIResignCounters();
  }

  if (
    recentPositionHashBuffer.length > 0 &&
    recentPositionHashBuffer[recentPositionHashBuffer.length - 1].ply > ply
  ) {
    let keep = recentPositionHashBuffer.length;
    while (keep > 0 && recentPositionHashBuffer[keep - 1].ply > ply) {
      keep -= 1;
    }
    recentPositionHashBuffer.length = keep;
  }
  while (recentPositionHashBuffer.length > 40) {
    recentPositionHashBuffer.shift();
  }
}


/**
 * Records an executed move (board move OR drop) and the resulting position hash
 * into the module-level ring buffers for zero-progress loop breaking.
 */
function recordExecutedPieceMove(
  state: ShogiState,
  move: ShogiMove,
): void {
  const side = state.turn;
  const opp = oppositeSide(side);
  const executedPly = state.moveCount + 1;
  syncRecentPieceHistory(side, executedPly);

  // Record resulting board+hands+turn position hash (last 40 plies)
  const {board: nb, hands: nh} = applyMoveRaw(state.board, state.hands, move, side);
  const nextPosKey = computePositionKey(nb, nh, opp);
  if (
    recentPositionHashBuffer.length > 0 &&
    recentPositionHashBuffer[recentPositionHashBuffer.length - 1].ply ===
      executedPly
  ) {
    recentPositionHashBuffer[recentPositionHashBuffer.length - 1] = {
      ply: executedPly,
      key: nextPosKey,
    };
  } else {
    recentPositionHashBuffer.push({ply: executedPly, key: nextPosKey});
  }
  while (recentPositionHashBuffer.length > 40) {
    recentPositionHashBuffer.shift();
  }

  if (move.isDrop) {
    const dBuf = recentDropHistoryBuffer[side];
    const dropEntry: DropHistoryEntry = {
      ply: executedPly,
      pieceType: move.pieceType,
      toRow: move.toRow,
      toCol: move.toCol,
    };
    if (dBuf.length > 0 && dBuf[dBuf.length - 1].ply === executedPly) {
      dBuf[dBuf.length - 1] = dropEntry;
    } else {
      dBuf.push(dropEntry);
    }
    while (
      dBuf.length > 20 ||
      (dBuf.length > 0 && executedPly - dBuf[0].ply > 40)
    ) {
      dBuf.shift();
    }
    return;
  }

  if (move.fromRow === undefined || move.fromCol === undefined) {
    return;
  }

  const fromPiece = state.board[move.fromRow]?.[move.fromCol];
  const promotedAfter = Boolean(fromPiece?.promoted || move.promote);
  const pieceType = getTrackedPieceTypeKey(move.pieceType, promotedAfter);
  const fromKey = move.fromRow * 9 + move.fromCol;
  const toKey = move.toRow * 9 + move.toCol;

  const buf = recentPieceHistoryBuffer[side];
  if (buf.length > 0 && buf[buf.length - 1].ply === executedPly) {
    buf[buf.length - 1] = {ply: executedPly, pieceType, fromKey, toKey};
  } else {
    buf.push({ply: executedPly, pieceType, fromKey, toKey});
  }
  while (
    buf.length > 20 ||
    (buf.length > 0 && executedPly - buf[0].ply > 40)
  ) {
    buf.shift();
  }
}


/**
 * Collects recent PAWN drops played by `side` within the last 12 plies
 * (authoritatively from `state.kifu`, falling back to `recentDropHistoryBuffer` & `options.recentMoves`).
 */
export function getRecentSidePawnDrops(
  state: ShogiState,
  side: Side,
  options?: ChooseAIMoveOptions,
  windowPlies = 12,
): DropHistoryEntry[] {
  const currentPly = state.moveCount + 1;
  const entries: DropHistoryEntry[] = [];

  if (state.kifu.length > 0) {
    const startIdx = Math.max(0, state.kifu.length - (windowPlies + 2));
    for (let i = startIdx; i < state.kifu.length; i++) {
      const k = state.kifu[i];
      if (k.side !== side || !k.move.isDrop || k.move.pieceType !== 'P') {
        continue;
      }
      const delta = currentPly - k.moveNumber;
      if (delta < 1 || delta > windowPlies) continue;
      entries.push({
        ply: k.moveNumber,
        pieceType: 'P',
        toRow: k.move.toRow,
        toCol: k.move.toCol,
      });
    }
    return entries;
  }

  const seenSig = new Set<string>();
  const dBuf = recentDropHistoryBuffer[side];
  for (let i = 0; i < dBuf.length; i++) {
    const e = dBuf[i];
    if (e.pieceType !== 'P') continue;
    const delta = currentPly - e.ply;
    if (delta < 1 || delta > windowPlies) continue;
    const sig = `${e.ply}|${e.toRow},${e.toCol}`;
    if (!seenSig.has(sig)) {
      seenSig.add(sig);
      entries.push(e);
    }
  }

  if (options?.recentMoves && options.recentMoves.length > 0) {
    const rm = options.recentMoves;
    for (let i = rm.length - 2; i >= 0; i -= 2) {
      const pm = rm[i];
      if (!pm || !pm.isDrop || pm.pieceType !== 'P') continue;
      const pliesAgo = rm.length - i;
      if (pliesAgo < 1 || pliesAgo > windowPlies) continue;
      const estPly = currentPly - pliesAgo;
      if (estPly < 1) continue;
      const sig = `${estPly}|${pm.toRow},${pm.toCol}`;
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        entries.push({
          ply: estPly,
          pieceType: 'P',
          toRow: pm.toRow,
          toCol: pm.toCol,
        });
      }
    }
  }

  return entries;
}


export function finalizeRecordedDecision(
  state: ShogiState,
  decision: AIDecision,
  skipHistoryRecording = false,
): AIDecision {
  if (!skipHistoryRecording && decision.action === 'MOVE' && decision.move) {
    recordExecutedPieceMove(state, decision.move);
    updateMidTermPlanMemory(state, decision);
  }
  return decision;
}


/**
 * Collects chronological non-drop moves made by `side` within the last 12 plies
 * (`1 <= currentPly - entry.ply <= 12`), combining `state.kifu` (authoritative when
 * present), `options.recentMoves`, and the module-level `recentPieceHistoryBuffer`.
 */
export function getRecentSidePieceMoves(
  state: ShogiState,
  side: Side,
  options?: ChooseAIMoveOptions,
): PieceMoveHistoryEntry[] {
  const currentPly = state.moveCount + 1;
  const entries: PieceMoveHistoryEntry[] = [];
  const buf = recentPieceHistoryBuffer[side];
  const WINDOW_PLIES = 38;

  // Build quick lookup from module-level ring buffer for exact promoted-state enrichment
  const bufByKey = new Map<string, PieceMoveHistoryEntry>();
  for (let i = 0; i < buf.length; i++) {
    const e = buf[i];
    const delta = currentPly - e.ply;
    if (delta >= 1 && delta <= WINDOW_PLIES) {
      bufByKey.set(`${e.ply}|${e.fromKey}|${e.toKey}`, e);
    }
  }

  if (state.kifu.length > 0) {
    const startIdx = Math.max(0, state.kifu.length - 40);
    for (let i = startIdx; i < state.kifu.length; i++) {
      const k = state.kifu[i];
      if (
        k.side !== side ||
        k.move.isDrop ||
        k.move.fromRow === undefined ||
        k.move.fromCol === undefined
      ) {
        continue;
      }
      const delta = currentPly - k.moveNumber;
      if (delta < 1 || delta > WINDOW_PLIES) continue;
      const fromKey = k.move.fromRow * 9 + k.move.fromCol;
      const toKey = k.move.toRow * 9 + k.move.toCol;
      const exactBuf = bufByKey.get(`${k.moveNumber}|${fromKey}|${toKey}`);
      const pieceType = exactBuf
        ? exactBuf.pieceType
        : getTrackedPieceTypeKey(k.move.pieceType, k.move.promote);
      entries.push({
        ply: k.moveNumber,
        pieceType,
        fromKey,
        toKey,
      });
    }
    return entries;
  }

  // Fallback when `state.kifu` is empty: combine `recentPieceHistoryBuffer` & `options.recentMoves`
  const seenSig = new Set<string>();
  for (let i = 0; i < buf.length; i++) {
    const e = buf[i];
    const delta = currentPly - e.ply;
    if (delta < 1 || delta > WINDOW_PLIES) continue;
    const sig = `${e.ply}|${e.fromKey}|${e.toKey}`;
    if (!seenSig.has(sig)) {
      seenSig.add(sig);
      entries.push(e);
    }
  }

  if (options?.recentMoves && options.recentMoves.length > 0) {
    const rm = options.recentMoves;
    const inferred: PieceMoveHistoryEntry[] = [];
    for (let i = rm.length - 2; i >= 0; i -= 2) {
      const pm = rm[i];
      if (!pm || pm.isDrop || pm.fromRow === undefined || pm.fromCol === undefined) {
        continue;
      }
      const pliesAgo = rm.length - i;
      if (pliesAgo < 1 || pliesAgo > WINDOW_PLIES) continue;
      const estPly = currentPly - pliesAgo;
      if (estPly < 1) continue;
      const fromKey = pm.fromRow * 9 + pm.fromCol;
      const toKey = pm.toRow * 9 + pm.toCol;
      const sig = `${estPly}|${fromKey}|${toKey}`;
      if (!seenSig.has(sig)) {
        seenSig.add(sig);
        inferred.push({
          ply: estPly,
          pieceType: getTrackedPieceTypeKey(pm.pieceType, pm.promote),
          fromKey,
          toKey,
        });
      }
    }
    inferred.reverse();
    entries.push(...inferred);
    entries.sort((a, b) => a.ply - b.ply);
  }

  return entries;
}


/**
 * Counts how many distinct prior visits the SAME `pieceType` made to `toKey`
 * (`fromKey === toKey` or `toKey === toKey`) within the last 10 plies.
 * Catches BOTH 2-square (`A -> B -> A`) AND 3-square (`A -> B -> C -> A`) loops
 * across ALL piece types (`K`, `R`, `+R`, `B`, `+B`, `G`, `S`, `+S`, `N`, `+N`, `L`, `+L`, `P`, `+P`).
 */
export function countRecentPieceSquareVisits(
  recentMoves: PieceMoveHistoryEntry[],
  movingBaseType: BasePieceType,
  movingPromoted: boolean,
  toKey: number,
): number {
  const exactType = getTrackedPieceTypeKey(movingBaseType, movingPromoted);
  let visits = 0;
  let lastMatchedWasArrivalAtTo = false;

  for (let i = 0; i < recentMoves.length; i++) {
    const e = recentMoves[i];
    // Match exact `pieceType`, plus allow kifu-originated base-type entries when the piece
    // is currently promoted (since `ShogiMove` does not store `promotedBefore` in `state.kifu`)
    const matchesPiece =
      e.pieceType === exactType ||
      (movingPromoted &&
        movingBaseType !== 'K' &&
        movingBaseType !== 'G' &&
        e.pieceType === movingBaseType);
    if (!matchesPiece) continue;

    if (e.fromKey === toKey) {
      if (!lastMatchedWasArrivalAtTo) {
        visits += 1;
      }
      lastMatchedWasArrivalAtTo = false;
    } else if (e.toKey === toKey) {
      visits += 1;
      lastMatchedWasArrivalAtTo = true;
    } else {
      lastMatchedWasArrivalAtTo = false;
    }
  }

  return visits;
}


/**
 * Upgrade 1 — Unified All-Piece Backtrack Purpose Gate (`全駒種共通の「元居たマスへの戻り・往復」目的判定`):
 * Evaluates whether returning ANY piece (`K`/`R`/`B`/`G`/`S`/`+R`/`+B`/`+S` etc.) to a square
 * it occupied within the last 10 plies provides at least ONE genuine tactical/strategic reinforcement (`加勢`):
 *  1. Immediate Tactical Forcing (`詰み・必至・詰めろ・二手すき・王手` or shrinking enemy-King escapes under ring pressure);
 *  2. Capture (`駒取り`, non-blunder);
 *  3. Crisis Evasion (`危機回避`: current `from` square is threatened by immediate capture `seeLoss >= 150` or cheaper enemy attacker, or King escaping active overload crisis);
 *  4. Defensive Reinforcement (`守りへの加勢`: own King in check/crisis AND adds NEW guard/block to a threatened own-King ring square, intercepts an enemy slider aimed at own King, or attacks an intruder — shuffling a Rook along rank 9 behind closed pawns does NOT qualify!);
 *  5. Attack Reinforcement (`攻めへの加勢`: directly attacks a NEW enemy Major/Gold/Silver/promoted piece OR aims down a genuinely open/semi-open line straight at `enemyKing`'s file/8-ring without own blocking piece in front and not redundant with `from`).
 */
function hasBacktrackReinforcementPurpose(
  boardBefore: Board,
  boardAfter: Board,
  _handsAfter: Hands,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  directive: KingCommanderDirective,
  ownDefBefore: OwnKingDefensiveMap,
  _intrudingMajorsBefore: [number, number][],
  inCheckNow: boolean,
  see: number,
  entry: RootScoredMove,
  _beforeOppRing: KingRingStats | null,
): boolean {
  if (move.isDrop || move.fromRow === undefined || move.fromCol === undefined) {
    return true;
  }

  const opp = oppositeSide(side);
  const fromR = move.fromRow;
  const fromC = move.fromCol;
  const movingPiece = boardBefore[fromR]?.[fromC];
  const promotedAfter = Boolean(movingPiece?.promoted) || move.promote;

  // 1. Immediate Tactical Forcing (`詰み・必至・詰めろ・王手`)
  //    (Group ②.4: NEVER exempt a piece returning to a recently-visited square merely on
  //     `attackedRingSquares >= 2` or `nitesuki`!)
  if (
    entry.score >= 12000 ||
    entry.createdTsumero ||
    isInCheck(boardAfter, opp)
  ) {
    return true;
  }

  // 2. Capture (`駒取り`, non-blunder)
  if (move.captured !== null && see >= -TINY_SEE_TOLERANCE) {
    return true;
  }

  // 3. Crisis Evasion (`危機回避`)
  if (move.pieceType === 'K') {
    if (inCheckNow) return true;
    if (ownKing !== null) {
      const isOverloadCrisis =
        ownDefBefore.unpluggedWeakCount >= 2 ||
        (ownDefBefore.unpluggedWeakCount >= 1 &&
          ownDefBefore.enemyStrongWithin2 >= 2) ||
        ownDefBefore.enemyStrongWithin2 >= 2;
      if (isOverloadCrisis) {
        const afterDefK = analyzeOwnKingDefensiveMap(boardAfter, side, [
          move.toRow,
          move.toCol,
        ]);
        if (
          afterDefK.unpluggedWeakCount < ownDefBefore.unpluggedWeakCount ||
          afterDefK.threatenedRingCount < ownDefBefore.threatenedRingCount ||
          (ownDefBefore.enemyStrongWithin2 > 0 &&
            Math.hypot(
              move.toRow - ownDefBefore.enemyCentroidR,
              move.toCol - ownDefBefore.enemyCentroidC,
            ) >
              Math.hypot(
                ownKing[0] - ownDefBefore.enemyCentroidR,
                ownKing[1] - ownDefBefore.enemyCentroidC,
              ) +
                0.45)
        ) {
          return true;
        }
      }
    }
    return false;
  }

  // Sharpen #2a: Escapes an immediate capture threat reduced to safe!
  const fromSeeLoss = computeEnhancedStandingSee(boardBefore, fromR, fromC);
  if (fromSeeLoss >= FREE_PAWN_SEE_THRESHOLD) {
    const toSeeLoss = computeEnhancedStandingSee(
      boardAfter,
      move.toRow,
      move.toCol,
    );
    if (
      toSeeLoss < FREE_PAWN_SEE_THRESHOLD &&
      toSeeLoss < fromSeeLoss &&
      see >= 0
    ) {
      return true;
    }
  }

  // 4. Tightened Defensive Reinforcement (`守りへの加勢` — Sharpen #2):
  //    Returning to a square visited within the last 12 plies qualifies ONLY IF it actually:
  //     (a) Blocks/intercepts a live enemy slider ray aimed at `ownKing`'s 3×3 ring, OR
  //     (b) Strictly increases our defender count on a square in `ownKing`'s 8-ring currently
  //         attacked by the opponent, OR
  //     (c) Directly attacks a NEW intruding enemy piece inside our 3-rank camp or within
  //         Chebyshev distance <= 3 of `ownKing`!
  //    A pawn-blocked back-rank Rook sliding horizontally (`５九飛 ↔ ６九飛 ↔ ４九飛`) NEVER bypasses!
  if (ownKing !== null && see >= -TINY_SEE_TOLERANCE) {
    const [okr, okc] = ownKing;
    const afterDefM = analyzeOwnKingDefensiveMap(boardAfter, side, ownKing);

    // 4a. Blocks/intercepts a live enemy slider ray aimed at `ownKing`'s 3×3 ring
    if (afterDefM.enemySlidersAimingAtZone < ownDefBefore.enemySlidersAimingAtZone) {
      return true;
    }

    // 4b. Strictly increases defender count on an opponent-attacked square in `ownKing`'s 8-ring
    let addedAttackedRingDefender = false;
    let totalAttackedRingDefBefore = 0;
    let totalAttackedRingDefAfter = 0;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = okr + dr;
        const cc = okc + dc;
        if (!inBounds(rr, cc)) continue;
        if (!isSquareAttackedBy(boardBefore, rr, cc, opp)) continue;
        const defBefore = countSquareDefenders(
          boardBefore,
          rr,
          cc,
          side,
          okr,
          okc,
        );
        const defAfter = countSquareDefenders(
          boardAfter,
          rr,
          cc,
          side,
          okr,
          okc,
        );
        totalAttackedRingDefBefore += defBefore;
        totalAttackedRingDefAfter += defAfter;
        if (defAfter > defBefore) {
          addedAttackedRingDefender = true;
        }
      }
    }
    if (
      addedAttackedRingDefender &&
      totalAttackedRingDefAfter > totalAttackedRingDefBefore
    ) {
      return true;
    }

    // 4c. Directly attacks a NEW intruding enemy piece inside our 3-rank camp OR within Chebyshev <= 3 of ownKing
    const campRowMin = side === 'SENTE' ? 6 : 0;
    const campRowMax = side === 'SENTE' ? 8 : 2;
    for (let rr = 0; rr < 9; rr++) {
      const row = boardBefore[rr];
      for (let cc = 0; cc < 9; cc++) {
        const ep = row[cc];
        if (!ep || ep.side !== opp || ep.type === 'K') continue;
        const inOurCamp = rr >= campRowMin && rr <= campRowMax;
        const nearOwnK = Math.max(Math.abs(rr - okr), Math.abs(cc - okc)) <= 3;
        if (!inOurCamp && !nearOwnK) continue;
        if (
          isPieceAtSquareAttackingTarget(
            boardAfter,
            move.toRow,
            move.toCol,
            rr,
            cc,
          ) &&
          !isPieceAtSquareAttackingTarget(boardBefore, fromR, fromC, rr, cc)
        ) {
          return true;
        }
      }
    }
  }

  // 5. Attack Reinforcement (`攻めへの加勢`)
  if (see >= -TINY_SEE_TOLERANCE) {
    // 5a. Directly attacks a NEW vulnerable or higher-value enemy Major / Gold / Silver / promoted piece
    //     (In `'defend'` mode, only exempt attacking an undefended enemy Major so non-defensive shuffles can't bypass)
    const movingVal = getCaptureValue(move.pieceType, promotedAfter);
    for (let rr = 0; rr < 9; rr++) {
      const row = boardAfter[rr];
      for (let cc = 0; cc < 9; cc++) {
        const ep = row[cc];
        if (!ep || ep.side !== opp || ep.type === 'K') continue;
        const isEnemyMajor = ep.type === 'R' || ep.type === 'B';
        if (
          !isEnemyMajor &&
          ep.type !== 'G' &&
          ep.type !== 'S' &&
          !ep.promoted
        ) {
          continue;
        }
        const epUndefended = !isSquareAttackedBy(boardAfter, rr, cc, opp);
        const epVal = getCaptureValue(ep.type, ep.promoted);
        if (directive.mode === 'defend') {
          if (!(isEnemyMajor && epUndefended)) continue;
        } else if (!isEnemyMajor && !epUndefended && epVal <= movingVal) {
          continue;
        }
        if (
          isPieceAtSquareAttackingTarget(
            boardAfter,
            move.toRow,
            move.toCol,
            rr,
            cc,
          ) &&
          !isPieceAtSquareAttackingTarget(boardBefore, fromR, fromC, rr, cc)
        ) {
          return true;
        }
      }
    }

    // 5b. Aims down a genuinely open/semi-open line straight at `enemyKing`'s file/8-ring
    //     (with no own blocking piece in front, and NOT already redundant with `from`)
    if (oppKing !== null) {
      if (move.pieceType === 'R' && !promotedAfter) {
        const sightAfter = analyzeRookForwardSightline(
          boardAfter,
          move.toRow,
          move.toCol,
          side,
          oppKing,
        );
        const openOrSemiAfter =
          !sightAfter.blockedByOwnNonPawn &&
          (sightAfter.ownPawnCount === 0 ||
            (sightAfter.ownPawnCount === 1 && sightAfter.ownPawnRelRow <= 4));
        const aimsAtOppKingSector =
          sightAfter.aimsAtEnemyKing || Math.abs(move.toCol - oppKing[1]) <= 1;
        if (openOrSemiAfter && aimsAtOppKingSector) {
          const sightBefore = analyzeRookForwardSightline(
            boardBefore,
            fromR,
            fromC,
            side,
            oppKing,
          );
          const openOrSemiBefore =
            !sightBefore.blockedByOwnNonPawn &&
            (sightBefore.ownPawnCount === 0 ||
              (sightBefore.ownPawnCount === 1 &&
                sightBefore.ownPawnRelRow <= 4));
          const redundantSameFile = fromC === move.toCol && openOrSemiBefore;
          const redundantEqualOrCloserFile =
            openOrSemiBefore &&
            (sightBefore.aimsAtEnemyKing ||
              Math.abs(fromC - oppKing[1]) <= 1) &&
            Math.abs(fromC - oppKing[1]) <= Math.abs(move.toCol - oppKing[1]);
          if (!redundantSameFile && !redundantEqualOrCloserFile) {
            return true;
          }
        }
      }
      // Group ②.4: Removed `ringAfter > ringBefore` loophole on returning squares
      // (closes `258. △１八銀不成 ⇔ 260. △２七銀不成` ping-pong cycling!).
    }
  }

  return false;
}


/**
 * Returns the Anaguma keystone wall square (`(7,1)` / `(7,7)` / `(1,1)` / `(1,7)`)
 * when `ownKing` is tucked in a corner Anaguma (`(8,0)` / `(8,8)` / `(0,0)` / `(0,8)`),
 * or `null` otherwise.
 */
export function getAnagumaKeystoneSquare(
  side: Side,
  ownKing: [number, number] | null,
): [number, number] | null {
  if (!ownKing) return null;
  const [kr, kc] = ownKing;
  if (side === 'SENTE') {
    if (kr === 8 && kc === 0) return [7, 1]; // ９九玉 -> ８八
    if (kr === 8 && kc === 8) return [7, 7]; // １九玉 -> ２八
  } else {
    if (kr === 0 && kc === 0) return [1, 1]; // ９一玉 -> ８二
    if (kr === 0 && kc === 8) return [1, 7]; // １一玉 -> ２二
  }
  return null;
}


/**
 * Counts adjacent friendly Gold/Silver/Lance/promoted-minor wall guards around `kingPos`.
 */
export function countAdjacentWallGuards(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
): number {
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  let cnt = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = kr + dr;
      const cc = kc + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== side) continue;
      const isForwardLance = p.type === 'L' && cc === kc;
      if (
        p.type === 'G' ||
        p.type === 'S' ||
        isForwardLance ||
        (p.promoted && p.type !== 'R' && p.type !== 'B')
      ) {
        cnt += 1;
      }
    }
  }
  return cnt;
}


/**
 * Fix 2 Helper 1 (`眠る初期飛車の検出`):
 * Returns `{row, col, pawnRow}` when `side`'s unpromoted Rook is still parked on its
 * initial square (`(7,7)` `２八` SENTE / `(1,1)` `８二` GOTE) behind its own unmoved
 * pawn (`(6,7)` `２七` / `(2,1)` `８三`) AND `|rookCol - enemyKing.col| >= 4`.
 */
export function findSleepingInitialRook(
  board: Board,
  side: Side,
  oppKing: [number, number] | null,
): {row: number; col: number; pawnRow: number} | null {
  if (!oppKing) return null;
  const initR = side === 'SENTE' ? 7 : 1;
  const initC = side === 'SENTE' ? 7 : 1;
  const initPawnR = side === 'SENTE' ? 6 : 2;
  if (Math.abs(initC - oppKing[1]) < 4) return null;

  const rp = board[initR]?.[initC];
  if (!rp || rp.side !== side || rp.type !== 'R' || rp.promoted) return null;
  const pp = board[initPawnR]?.[initC];
  if (!pp || pp.side !== side || pp.type !== 'P' || pp.promoted) return null;

  return {row: initR, col: initC, pawnRow: initPawnR};
}


/**
 * Fix 2 Helper 2 (`こじ開けた飛車筋の検出`):
 * Finds all own unpromoted Rooks standing on a non-edge file (`1..7`) with ZERO own
 * unpromoted pawns ahead of them and no own non-pawn blocker ahead.
 */
function findOpenFileUnpromotedRooks(
  board: Board,
  side: Side,
  oppKing: [number, number] | null,
): {row: number; col: number}[] {
  const rooks: {row: number; col: number}[] = [];
  for (let r = 0; r < 9; r++) {
    for (let c = 1; c <= 7; c++) {
      const p = board[r][c];
      if (!p || p.side !== side || p.type !== 'R' || p.promoted) continue;
      const sight = analyzeRookForwardSightline(board, r, c, side, oppKing);
      if (!sight.blockedByOwnNonPawn && sight.ownPawnCount === 0) {
        rooks.push({row: r, col: c});
      }
    }
  }
  return rooks;
}


/**
 * Fix 4 Helper 1 (`桂打の目的検証` — `103. ▲７八桂打` 型根絶):
 * Verifies whether dropping a `KNIGHT` onto `(move.toRow, move.toCol)` has a genuine
 * purpose:
 *  - Rejects drops where BOTH forward landing squares `(toRow + 2*forwardDir, toCol ± 1)`
 *    are blocked by own pieces or off-board (unless blocking a direct slider to own King
 *    or rescuing an under-defended adjacent King guard).
 *  - Otherwise requires the Knight drop to either:
 *    1) Give direct check, or threaten enemy King's 8-ring / an enemy piece immediately
 *       or within 1 leap from an open landing square, OR
 *    2) Block an enemy slider aiming at own King/camp or defend an attacked friendly piece /
 *       attacked own-King ring square.
 */
export function hasGenuineKnightDropPurpose(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
): boolean {
  if (!move.isDrop || move.pieceType !== 'N') return true;
  const opp = oppositeSide(side);
  const r = move.toRow;
  const c = move.toCol;
  const forwardDir = side === 'SENTE' ? -1 : 1;

  // Direct check always passes purpose check (suicidal checks verified separately by blunder gate)
  if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) {
    return true;
  }

  // Direct slider block shielding own King / King ring (`合駒・ライン止め`)
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 72) {
    return true;
  }

  // Check whether dropping a Knight adjacent to ownKing seals one of ownKing's escape squares
  // (e.g. `96. △８一桂打` right behind `８二玉`) without blocking an active attack ray.
  const adjToOwnKing =
    ownKing !== null &&
    Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1])) === 1;

  const lr = r + 2 * forwardDir;
  const landingCols = [c - 1, c + 1];
  let usableLandings = 0;
  let rescuesUnderDefendedKingGuard = false;

  for (let i = 0; i < 2; i++) {
    const tc = landingCols[i];
    if (!inBounds(lr, tc)) continue;
    const occ = board[lr][tc];
    if (occ && occ.side === side) {
      // Blocked by own piece — only exempt if rescuing an under-defended adjacent own-King guard
      if (
        ownKing !== null &&
        Math.max(Math.abs(lr - ownKing[0]), Math.abs(tc - ownKing[1])) <= 1 &&
        isSquareAttackedBy(board, lr, tc, opp) &&
        countSquareDefenders(board, lr, tc, side) <
          countSquareDefenders(board, lr, tc, opp)
      ) {
        rescuesUnderDefendedKingGuard = true;
      }
      continue;
    }
    usableLandings += 1;
  }

  // BOTH landing squares blocked by own pieces or off-board (e.g. `103. ▲７八桂打` behind `８六金` & `６六金`)!
  if (usableLandings === 0) {
    return rescuesUnderDefendedKingGuard;
  }

  // When adjacent to ownKing (and NOT giving check or blocking an active slider ray),
  // require hitting a genuine immediate high-value threat so we never seal ownKing's escape
  // square with a useless back-rank Knight drop (e.g. `96. △８一桂打`).
  if (adjToOwnKing) {
    for (let i = 0; i < 2; i++) {
      const tc = landingCols[i];
      if (!inBounds(lr, tc)) continue;
      const occ = board[lr][tc];
      if (occ && occ.side === opp) {
        if (
          occ.type === 'K' ||
          isHighValueThreatPiece(occ.type, occ.promoted) ||
          (ownKing !== null &&
            Math.max(Math.abs(lr - ownKing[0]), Math.abs(tc - ownKing[1])) <= 2)
        ) {
          return true;
        }
      } else if (
        occ &&
        occ.side === side &&
        isSquareAttackedBy(board, lr, tc, opp) &&
        countSquareDefenders(board, lr, tc, side) <
          countSquareDefenders(board, lr, tc, opp)
      ) {
        return true;
      }
    }
    return false;
  }

  // At least 1 usable landing square exists: verify actual offensive or defensive threat within 1 leap
  for (let i = 0; i < 2; i++) {
    const tc = landingCols[i];
    if (!inBounds(lr, tc)) continue;
    const occ = board[lr][tc];

    if (occ && occ.side === side) {
      // Defends a directly attacked friendly piece
      if (isSquareAttackedBy(board, lr, tc, opp)) {
        return true;
      }
      continue;
    }

    // Immediate attack on an enemy piece on `(lr, tc)`
    if (occ && occ.side === opp) {
      return true;
    }

    // Immediate attack on enemy King's 8-ring
    if (
      oppKing !== null &&
      Math.max(Math.abs(lr - oppKing[0]), Math.abs(tc - oppKing[1])) <= 1
    ) {
      return true;
    }

    // Immediate defense of an attacked square in own King's 8-ring
    if (
      ownKing !== null &&
      Math.max(Math.abs(lr - ownKing[0]), Math.abs(tc - ownKing[1])) <= 1 &&
      isSquareAttackedBy(board, lr, tc, opp)
    ) {
      return true;
    }

    // 1-leap reach from open landing square `(lr, tc)` (checking promoted/unpromoted reach)
    const promoAtLanding = isInPromotionZone(lr, side);
    if (
      oppKing !== null &&
      countPieceKingRingAttacks(
        board,
        lr,
        tc,
        'N',
        promoAtLanding,
        side,
        oppKing,
      ) > 0
    ) {
      return true;
    }
    if (promoAtLanding) {
      const gDir = side === 'SENTE' ? 1 : -1;
      for (let g = 0; g < GOLD_STEP_DELTAS.length; g++) {
        const nr = lr + GOLD_STEP_DELTAS[g][0] * gDir;
        const nc = tc + GOLD_STEP_DELTAS[g][1];
        if (!inBounds(nr, nc)) continue;
        const tOcc = board[nr][nc];
        if (tOcc && tOcc.side === opp && (tOcc.type !== 'P' || tOcc.promoted)) {
          return true;
        }
      }
    } else {
      const nextR = lr + 2 * forwardDir;
      for (let dc2 = -1; dc2 <= 1; dc2 += 2) {
        const nextC = tc + dc2;
        if (!inBounds(nextR, nextC)) continue;
        const tOcc = board[nextR][nextC];
        if (tOcc && tOcc.side === opp && (tOcc.type !== 'P' || tOcc.promoted)) {
          return true;
        }
      }
    }
  }

  return false;
}


/**
 * Fix 4 Helper 2a: Checks whether dropping a piece at `(r, c)` blocks an enemy
 * `ROOK` / `DRAGON` / `BISHOP` / `HORSE` / `LANCE` slider aiming into own camp/King.
 */
export function blocksEnemySliderIntoOwnCamp(
  board: Board,
  r: number,
  c: number,
  side: Side,
  ownKing: [number, number] | null,
): boolean {
  if (evaluateLineBlockDrop(board, r, c, side, ownKing) >= 64) {
    return true;
  }
  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const backRow = side === 'SENTE' ? 8 : 0;

  if (r === backRow) {
    if (hasActiveEnemyVerticalSliderToBackRank(board, c, side)) {
      return true;
    }
  } else {
    // Check unobstructed enemy vertical slider (`R`/`+R`/`L`) ahead on file `c` aiming behind `(r, c)` into own camp
    let rr = r + forwardDir;
    while (inBounds(rr, c)) {
      const p = board[rr][c];
      if (p) {
        if (p.side === opp && (p.type === 'R' || (p.type === 'L' && !p.promoted))) {
          return true;
        }
        break;
      }
      rr += forwardDir;
    }
  }

  // Check unobstructed enemy diagonal slider (`B`/`+B`) aiming through `(r, c)` into own camp (ranks 7-9 / 1-3)
  for (let d = 0; d < DIAG_DIRS.length; d++) {
    const [dr, dc] = DIAG_DIRS[d];
    let rr = r + dr;
    let cc = c + dc;
    let hasEnemyBishop = false;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === opp && p.type === 'B') hasEnemyBishop = true;
        break;
      }
      rr += dr;
      cc += dc;
    }
    if (!hasEnemyBishop) continue;

    // Scan opposite direction behind `(r, c)` to verify it aims into own camp or near own King
    rr = r - dr;
    cc = c - dc;
    while (inBounds(rr, cc)) {
      const relBehind = side === 'SENTE' ? rr : 8 - rr;
      const pBehind = board[rr][cc];
      if (pBehind) {
        if (pBehind.side === side && pBehind.type !== 'P') {
          return true;
        }
        break;
      }
      if (
        relBehind >= 6 &&
        ownKing !== null &&
        Math.max(Math.abs(rr - ownKing[0]), Math.abs(cc - ownKing[1])) <= 3
      ) {
        return true;
      }
      rr -= dr;
      cc -= dc;
    }
  }

  return false;
}


/**
 * Fix 4 Helper 2b: Checks whether `(r, c)` is directly attacked by an enemy
 * Gold (`G`), Silver (`S`), or unpromoted Pawn (`P`).
 */
function isSquareAttackedByEnemyGsp(
  board: Board,
  targetR: number,
  targetC: number,
  opp: Side,
): boolean {
  const backDir = opp === 'SENTE' ? 1 : -1;

  // 1. Unpromoted Pawn
  const pr = targetR + backDir;
  if (inBounds(pr, targetC)) {
    const p = board[pr][targetC];
    if (p && p.side === opp && !p.promoted && p.type === 'P') return true;
  }

  // 2. Adjacent Gold or Silver
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== opp || p.promoted) continue;
      const fdr = -dr * backDir;
      const isDiag = dr !== 0 && dc !== 0;
      if (p.type === 'G' && !(fdr === 1 && isDiag)) return true;
      if (p.type === 'S' && (fdr === -1 || (fdr === 1 && isDiag))) return true;
    }
  }
  return false;
}


/**
 * Fix 4 Helper 2c: Checks whether an unsupported pawn drop onto `(m.toRow, m.toCol)`
 * lures the enemy capturing piece off defending an attacked higher-value enemy piece
 * or an `oppKing` 8-ring square.
 */
export function pawnDropLuresCapturerOffDefense(
  boardBefore: Board,
  handsBefore: Hands,
  move: ShogiMove,
  side: Side,
  oppKing: [number, number] | null,
): boolean {
  const opp = oppositeSide(side);
  const {board: nb, hands: nh} = applyMoveRaw(boardBefore, handsBefore, move, side);
  const attackers = findCheckingSquares(nb, move.toRow, move.toCol, opp);

  for (let i = 0; i < attackers.length; i++) {
    const [attR, attC] = attackers[i];
    const attP = nb[attR]?.[attC];
    if (!attP || attP.side !== opp || attP.promoted) continue;
    if (attP.type !== 'G' && attP.type !== 'S' && attP.type !== 'P') continue;

    const capMove: ShogiMove = {
      isDrop: false,
      fromRow: attR,
      fromCol: attC,
      toRow: move.toRow,
      toCol: move.toCol,
      pieceType: attP.type,
      promote: false,
      captured: nb[move.toRow][move.toCol],
    };
    const {board: afterCapB} = applyMoveRaw(nb, nh, capMove, opp);
    if (isInCheck(afterCapB, opp)) continue;

    // 1. Lured off defending an attacked higher-value enemy piece (`type !== 'P' || promoted`)
    const rMin = Math.max(0, attR - 1);
    const rMax = Math.min(8, attR + 1);
    const cMin = Math.max(0, attC - 1);
    const cMax = Math.min(8, attC + 1);
    for (let tr = rMin; tr <= rMax; tr++) {
      for (let tc = cMin; tc <= cMax; tc++) {
        if (tr === attR && tc === attC) continue;
        if (tr === move.toRow && tc === move.toCol) continue;
        const ep = afterCapB[tr][tc];
        if (!ep || ep.side !== opp || ep.type === 'K') continue;
        if (ep.type === 'P' && !ep.promoted) continue;
        if (!isPieceAtSquareAttackingTarget(nb, attR, attC, tr, tc)) continue;
        if (
          isSquareAttackedBy(afterCapB, tr, tc, side) &&
          computeEnhancedStandingSee(afterCapB, tr, tc) >
            computeEnhancedStandingSee(boardBefore, tr, tc)
        ) {
          return true;
        }
      }
    }

    // 2. Lured off defending an enemy King 8-ring square
    if (oppKing !== null) {
      const beforeRing = countPieceKingRingAttacks(
        nb,
        attR,
        attC,
        attP.type,
        false,
        opp,
        oppKing,
      );
      if (beforeRing > 0) {
        const afterRing = countPieceKingRingAttacks(
          afterCapB,
          move.toRow,
          move.toCol,
          attP.type,
          false,
          opp,
          oppKing,
        );
        if (afterRing < beforeRing) {
          return true;
        }
      }
    }
  }

  return false;
}


/**
 * Fix 4 Helper 2 (`歩打の目的検証` — `69. ▲３八歩打` / `78. △５七歩打` 型):
 * Evaluates non-check, non-mate, non-tsumero `PAWN` drops in `king_commander`:
 *  1. Quiet Back-Rank Empty Drop (`row >= 6` sente / `row <= 2` gote, e.g. `69. ▲３八歩打`):
 *     Returns `-65` if it does NOT defend an attacked friendly piece, does NOT block an
 *     enemy slider aiming into own camp/King, does NOT sit within Chebyshev `<= 2` of
 *     `ownKing` under threat (`底歩` defense), AND does NOT attack any enemy piece.
 *  2. Unsupported Free-Capture Throwaway Pawn Drop (`78. △５七歩打 → 79. ▲同金`):
 *     Returns `-45` if dropped onto a square attacked by enemy G/S/P with 0 friendly
 *     defenders AND not `たたきの歩` near `enemyKing` (`distToEnemyKing <= 2`) AND does
 *     not lure the capturer off defending an attacked higher-value piece or King-ring square.
 */
export function evaluatePawnDropPurposePenalty(
  board: Board,
  hands: Hands | null,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  ownDefBefore: OwnKingDefensiveMap,
  isDefenseMode: boolean,
  skipBackRankAlreadyPenalized = false,
): number {
  if (!move.isDrop || move.pieceType !== 'P') return 0;

  const opp = oppositeSide(side);
  const r = move.toRow;
  const c = move.toCol;
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const toRel = side === 'SENTE' ? r : 8 - r;
  const backRow = side === 'SENTE' ? 8 : 0;

  // Never penalize checking pawn drops here
  if (oppKing && moveGivesDirectCheck(board, move, side, oppKing)) {
    return 0;
  }

  const frontR = r + forwardDir;
  const frontPiece = inBounds(frontR, c) ? board[frontR][c] : null;
  const blocksSlider = blocksEnemySliderIntoOwnCamp(board, r, c, side, ownKing);

  // Check A: Quiet Back-Rank Empty Drop (`row >= 6` SENTE / `row <= 2` GOTE -> `toRel >= 6`)
  if (toRel >= 6) {
    const alreadyBottomPenalized =
      skipBackRankAlreadyPenalized &&
      r === backRow &&
      evaluateUnprovokedBottomPawnDropRestraint(
        board,
        hands,
        move,
        side,
        ownKing,
        false,
        false,
      ) < 0;

    if (!alreadyBottomPenalized) {
      const defendsAttackedFriend = Boolean(
        frontPiece &&
          frontPiece.side === side &&
          isSquareAttackedBy(board, frontR, c, opp),
      );
      const attacksEnemyPiece = Boolean(frontPiece && frontPiece.side === opp);
      const chebOwn = ownKing
        ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
        : 9;
      const ownUnderThreat =
        isDefenseMode ||
        ownDefBefore.threatenedRingCount >= 1 ||
        ownDefBefore.enemyStrongWithin2 >= 1 ||
        hasActiveEnemyVerticalSliderToBackRank(board, c, side);
      const isSokofuDefenseNearKing = chebOwn <= 2 && ownUnderThreat;

      if (
        !defendsAttackedFriend &&
        !blocksSlider &&
        !isSokofuDefenseNearKing &&
        !attacksEnemyPiece
      ) {
        return -65;
      }
    }
  }

  // Check B: Unsupported Free-Capture Throwaway Pawn Drop (`78. △５七歩打 → 79. ▲同金`)
  const ownDefenses = countSquareDefenders(board, r, c, side);
  if (ownDefenses === 0 && isSquareAttackedByEnemyGsp(board, r, c, opp)) {
    const distOpp = oppKing
      ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
      : 9;
    // Preserve genuine `たたきの歩` near enemy King (when NOT under acute `defend` crisis) & slider-blocking sacrifices
    if (blocksSlider || (!isDefenseMode && distOpp <= 2)) {
      return 0;
    }
    if (
      hands &&
      pawnDropLuresCapturerOffDefense(board, hands, move, side, oppKing)
    ) {
      return 0;
    }
    return -45;
  }

  // Check C (Sharpen #3): In acute `defend` crisis (`113. ▲３四歩打` while `８八玉` is surrounded),
  // penalize non-defensive, non-forcing pawn drops far from BOTH Kings!
  if (isDefenseMode) {
    const chebOwnC = ownKing
      ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
      : 9;
    const chebOppC = oppKing
      ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
      : 9;
    const defendsAttackedFriendC = Boolean(
      frontPiece &&
        frontPiece.side === side &&
        isSquareAttackedBy(board, frontR, c, opp),
    );
    const attacksEnemyMajorC = Boolean(
      frontPiece &&
        frontPiece.side === opp &&
        (frontPiece.type === 'R' || frontPiece.type === 'B'),
    );
    if (
      chebOwnC >= 4 &&
      chebOppC >= 4 &&
      !blocksSlider &&
      !defendsAttackedFriendC &&
      !attacksEnemyMajorC
    ) {
      return -65;
    }
  }

  return 0;
}


/**
 * Finds own aligned attacking Rook column on `enemyKing.col` or `directive.targetCols`
 * that has NO own non-pawn blocker ahead (`飛車筋のこじ開け連動` anchor).
 */
export function findAlignedBreakthroughRook(
  board: Board,
  side: Side,
  directive: KingCommanderDirective,
  oppKing: [number, number] | null,
): {row: number; col: number; promoted: boolean; onEnemyKingCol: boolean} | null {
  const tc0 = directive.targetCols[0] ?? 4;
  const tc1 = directive.targetCols[1] ?? tc0;
  let best: {
    row: number;
    col: number;
    promoted: boolean;
    onEnemyKingCol: boolean;
  } | null = null;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== side || p.type !== 'R') continue;
      const onEnemyKingCol = oppKing !== null && oppKing[1] === c;
      const onTargetCol = c === tc0 || c === tc1;
      if (!onEnemyKingCol && !onTargetCol) continue;

      const sight = analyzeRookForwardSightline(board, r, c, side, oppKing);
      if (sight.blockedByOwnNonPawn) continue;

      if (!best || (onEnemyKingCol && !best.onEnemyKingCol)) {
        best = {row: r, col: c, promoted: p.promoted, onEnemyKingCol};
      }
    }
  }
  return best;
}


/**
 * Pruning ② Helper — Checks whether `(row, col)` places an unpromoted Rook on an
 * open, semi-open, or break-ready file (NEVER a completely closed edge file like `▲９八飛`
 * behind an unmoved `９七歩`!).
 */
export function isRookFileOpenOrBreakReady(
  board: Board,
  row: number,
  col: number,
  side: Side,
  oppKing: [number, number] | null,
): boolean {
  const sight = analyzeRookForwardSightline(board, row, col, side, oppKing);
  if (sight.blockedByOwnNonPawn) return false;
  if (sight.ownPawnCount === 0) return true; // Open file
  if (sight.ownPawnRelRow <= 4) return true; // 5th-rank pawn ready to break
  if (col >= 1 && col <= 7 && sight.ownPawnRelRow === 5) return true; // Interior semi-open file
  if ((col === 0 || col === 8) && sight.ownPawnRelRow === 5) {
    // Edge file is break-ready ONLY if opponent's edge pawn is already pushed to clash
    const opp = oppositeSide(side);
    const ownPawnRow = side === 'SENTE' ? 5 : 3;
    const clashRow = 4;
    const oppAhead = board[clashRow]?.[col];
    const ownP = board[ownPawnRow]?.[col];
    if (
      ownP &&
      ownP.side === side &&
      ownP.type === 'P' &&
      !ownP.promoted &&
      oppAhead &&
      oppAhead.side === opp &&
      oppAhead.type === 'P' &&
      !oppAhead.promoted
    ) {
      return true;
    }
  }
  return false;
}


/**
 * Returns true when `kingPos` is castled on a wing back-2-rank square
 * (Mino `２八玉`, Yagura `８八玉`, Anaguma `１九玉`/`９九玉`, Gangi/Boat `７八玉`/`６九玉`, etc.).
 */
export function isCastledKing(
  side: Side,
  kingPos: [number, number] | null,
): boolean {
  if (!kingPos) return false;
  const relRow = side === 'SENTE' ? kingPos[0] : 8 - kingPos[0];
  return relRow >= 7 && (kingPos[1] <= 2 || kingPos[1] >= 6);
}


/**
 * Audit Fix ③ — Lightweight Static Search-Leaf Check for Isolated High-Jumping Knight
 * (`桂の高跳び歩の餌食`, zero heap allocations):
 * Evaluates an own unpromoted `KNIGHT` standing on the enemy half (`relRow <= 4`,
 * NOT attacking `enemyKing`'s 8-ring or an enemy Major/Gold/Silver/promoted piece)
 * whose two forward landing squares are off-board, own-blocked, or enemy-controlled AND
 * whose square directly in front is open (for an enemy pawn/minor trap) or occupied by
 * an enemy attacker -> returns crisp static penalty `-35` to `-45` inside alpha-beta leaves!
 */
function evaluateStaticIsolatedHighKnightPenalty(
  board: Board,
  hands: Hands,
  r: number,
  c: number,
  side: Side,
  oppKing: [number, number] | null,
): number {
  const relRow = side === 'SENTE' ? r : 8 - r;
  if (relRow > 4) return 0;

  const opp = oppositeSide(side);
  const forwardDir = side === 'SENTE' ? -1 : 1;
  const nextR = r + 2 * forwardDir;

  // Check both forward landing squares: exempt if attacking enemyKing 8-ring, enemy high-value piece, or open safe landing
  for (let dc = -1; dc <= 1; dc += 2) {
    const nc = c + dc;
    if (!inBounds(nextR, nc)) continue;
    if (
      oppKing !== null &&
      Math.max(Math.abs(nextR - oppKing[0]), Math.abs(nc - oppKing[1])) <= 1
    ) {
      return 0;
    }
    const occ = board[nextR][nc];
    if (occ && occ.side === opp && isHighValueThreatPiece(occ.type, occ.promoted)) {
      return 0;
    }
    const blockedByOwn = Boolean(occ && occ.side === side);
    if (!blockedByOwn && !isSquareAttackedBy(board, nextR, nc, opp)) {
      return 0; // Safe forward landing still available
    }
  }

  const frontR = r + forwardDir;
  if (!inBounds(frontR, c)) return 0;
  const frontOcc = board[frontR][c];

  // Already confronted directly in front by an enemy attacker
  if (frontOcc !== null) {
    return frontOcc.side === opp ? -45 : 0;
  }

  // Square directly in front is open: check if enemy can cheaply trap it via Pawn/Silver drop or push
  const ownDefFront = countSquareDefenders(board, frontR, c, side);
  const oppDefFront = countSquareDefenders(board, frontR, c, opp);
  const oppLastRank = opp === 'SENTE' ? 0 : 8;

  const canPawnDrop =
    hands[opp].P > 0 &&
    frontR !== oppLastRank &&
    !hasOwnPawnOnCol(board, c, opp) &&
    (ownDefFront === 0 || oppDefFront >= 1);
  const oppPawnFromR = frontR + forwardDir;
  const canPawnPush = Boolean(
    inBounds(oppPawnFromR, c) &&
      board[oppPawnFromR][c]?.side === opp &&
      board[oppPawnFromR][c]?.type === 'P' &&
      !board[oppPawnFromR][c]?.promoted &&
      (ownDefFront === 0 || oppDefFront >= 1),
  );
  const canMinorTrap =
    (hands[opp].S > 0 || oppDefFront >= 1) &&
    (ownDefFront === 0 || oppDefFront >= ownDefFront);

  if (canPawnDrop || canPawnPush) {
    return ownDefFront === 0 ? -45 : -40;
  }
  if (canMinorTrap) {
    return -35;
  }
  return 0;
}


/**
 * Audit Fix ③ — Lightweight Static Search-Leaf Check for Friendly Major Slider-Line Obstruction
 * (`味方大駒の退路・利き筋遮断`, zero heap allocations):
 * Evaluates an own exposed/forward (`relRow <= 5`, or directly attacked) `ROOK`/`PROMOTED_ROOK`
 * or `BISHOP`/`PROMOTED_BISHOP` whose immediate adjacent orthogonal/diagonal escape rays along
 * its own slider directions are choked (`openAdjSteps <= 1`) by own blocking pieces (`ownBlocked >= 1`)
 * -> returns crisp static penalty `-30` to `-45` inside alpha-beta leaves!
 */
function evaluateStaticMajorSliderObstructionPenalty(
  board: Board,
  r: number,
  c: number,
  type: 'R' | 'B',
  side: Side,
): number {
  const relRow = side === 'SENTE' ? r : 8 - r;
  const opp = oppositeSide(side);
  const underAttack = isSquareAttackedBy(board, r, c, opp);
  if (relRow > 5 && !underAttack) return 0;

  const dirs = type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
  let openAdjSteps = 0;
  let ownBlockedAdjSteps = 0;

  for (let d = 0; d < 4; d++) {
    const nr = r + dirs[d][0];
    const nc = c + dirs[d][1];
    if (!inBounds(nr, nc)) continue;
    const occ = board[nr][nc];
    if (!occ || occ.side !== side) {
      openAdjSteps += 1;
    } else {
      ownBlockedAdjSteps += 1;
    }
  }

  if (openAdjSteps > 1 || ownBlockedAdjSteps === 0) return 0;
  if (openAdjSteps === 0) return underAttack ? -45 : -40;
  return underAttack ? -42 : ownBlockedAdjSteps >= 2 ? -36 : -30;
}


// ============================================================================
// ENGINE 3 (HELPER 1): CONSOLIDATED PIECE EFFECTIVE-WORK & 4-PURPOSE EVALUATOR
// (`重複個別ルールを「実効働き度＋共通4大目的」へ統合整理`)
// ============================================================================

interface PieceEffectiveWorkContext {
  hands: Hands;
  endgameFactor: number;
  ownKing: [number, number] | null;
  oppKing: [number, number] | null;
  isOwnKingEntered: boolean;
  nyuProgress: NyugyokuProgress;
  defMap: OwnKingDefensiveMap;
  underActiveOwnThreat: boolean;
  anagumaLanceCol: number;
  intrudingMajors: [number, number][];
  tc0: number;
  tc1: number;
  focusR: number;
  focusC: number;
  breakZoneRows: number[];
  alignedRookCol: number;
  ownAdjGuards: number;
  ownAdjGS: number;
  majorSupportAvailable: boolean;
  enemyNearOwnCount: number;
}


interface PieceEffectiveWorkResult {
  roleDelta: number;
  xrayDelta: number;
  defenseDelta: number;
  disciplineDelta: number;
  isParticipatingAttacker: boolean;
  pincerSide: -1 | 0 | 1 | 2; // 0 = none, -1 = left, 1 = right, 2 = center (both)
  isActiveRingDefender: boolean;
}


/**
 * Engine 3 Helper 1 (`実効働き度＋共通4大目的` 統合評価関数):
 * Evaluates a single piece's real contribution across the 4 Universal Purposes
 * (`玉の安全・受け / 相手玉・主戦場への迫り / 味方との連動 / 危機回避`) in ONE place,
 * consolidating closed-edge Rooks, sleeping initial Rooks/Bishops, self-blocked edge
 * Bishops (`▲９五角`), opposite-corner Dragons/Horses (`△９九龍馬`), 4-purpose blocked
 * Lances, wall-edge Golds (`△１二金`), solo early castle-Gold marches, edge Knights
 * (`△９三桂`), and infiltrated frontline minors with ZERO double-penalization!
 */
function evaluatePieceEffectiveWork(
  board: Board,
  sq: {row: number; col: number},
  piece: {type: BasePieceType; side: Side; promoted: boolean},
  side: Side,
  directive: KingCommanderDirective,
  ctx: PieceEffectiveWorkContext,
): PieceEffectiveWorkResult {
  const {row: r, col: c} = sq;
  const opp = oppositeSide(side);
  const {
    hands,
    endgameFactor,
    ownKing,
    oppKing,
    isOwnKingEntered,
    nyuProgress,
    defMap,
    underActiveOwnThreat,
    anagumaLanceCol,
    intrudingMajors,
    tc0,
    tc1,
    focusR,
    focusC,
    breakZoneRows,
    alignedRookCol,
    ownAdjGuards,
    ownAdjGS,
    majorSupportAvailable,
    enemyNearOwnCount,
  } = ctx;

  const isBreakthroughMode = directive.mode === 'breakthrough';
  const isAllOutMode = directive.mode === 'all_out';
  const isEndgamePurified = isAllOutMode || isOwnKingEntered;
  const isNyugyokuPath = isOwnKingEntered && nyuProgress.points >= 22;
  const isAttackMode = isBreakthroughMode || isAllOutMode;
  const isDefenseMode =
    directive.mode === 'defend' || directive.mode === 'fortify';
  const isTargetCol = c === tc0 || c === tc1;

  const relRow = side === 'SENTE' ? r : 8 - r;
  const distFocus = Math.max(Math.abs(r - focusR), Math.abs(c - focusC));
  const distOpp = oppKing
    ? Math.max(Math.abs(r - oppKing[0]), Math.abs(c - oppKing[1]))
    : 9;
  const distOwn = ownKing
    ? Math.max(Math.abs(r - ownKing[0]), Math.abs(c - ownKing[1]))
    : 9;

  let roleDelta = 0;
  let xrayDelta = 0;
  let defenseDelta = 0;
  let disciplineDelta = 0;
  let isParticipatingAttacker = false;
  let pincerSide: -1 | 0 | 1 | 2 = 0;
  let isActiveRingDefender = false;

  // Attacker participation & endgame pincer tracking
  if (oppKing) {
    const isActiveNearOpp =
      distOpp <= 3 && (piece.type !== 'P' || piece.promoted || distOpp <= 2);
    const isMajorAimingOpp =
      (piece.type === 'R' &&
        majorGuardsKingVicinity(board, r, c, oppKing, ORTHO_DIRS)) ||
      (piece.type === 'B' &&
        majorGuardsKingVicinity(board, r, c, oppKing, DIAG_DIRS));
    if (isActiveNearOpp || isMajorAimingOpp) {
      isParticipatingAttacker = true;
      if (isAllOutMode && distOpp <= 3) {
        pincerSide = c < oppKing[1] ? -1 : c > oppKing[1] ? 1 : 2;
      }
    }
  } else if (isBreakthroughMode && (isTargetCol || distFocus <= 2) && relRow <= 4) {
    isParticipatingAttacker = true;
  }

  // --------------------------------------------------------------------------
  // A. SLIDERS (`ROOK`, `BISHOP`, `PROMOTED_ROOK`, `PROMOTED_BISHOP`, `LANCE`)
  // --------------------------------------------------------------------------
  if (piece.type === 'R') {
    const blockedByOwnPawnAhead = hasBlockingOwnPawnAheadOnCol(board, r, c, side);
    const edgeBlocked =
      !isEndgamePurified &&
      !piece.promoted &&
      (c === 0 || c === 8) &&
      blockedByOwnPawnAhead &&
      !isRookFileOpenOrBreakReady(board, r, c, side, oppKing);

    // Consolidated Closed-File Edge-Rook restraint (suppressed in purified endgame)
    if (edgeBlocked) {
      const attacksOppKingZone =
        distOpp <= 2 ||
        (oppKing !== null &&
          majorGuardsKingVicinity(board, r, c, oppKing, ORTHO_DIRS));
      if (!attacksOppKingZone) {
        disciplineDelta -= Math.round(145 - endgameFactor * 20);
      }
    }

    if (isAttackMode && !edgeBlocked) {
      if (!piece.promoted) {
        const sight = analyzeRookForwardSightline(board, r, c, side, oppKing);
        const onTargetOrOppKing = isTargetCol || sight.aimsAtEnemyKing;
        if (!sight.blockedByOwnNonPawn && sight.ownPawnCount <= 1 && onTargetOrOppKing) {
          if (sight.aimsAtEnemyKing) {
            xrayDelta +=
              sight.ownPawnCount === 0
                ? sight.aimsAtEnemyMajor
                  ? 85
                  : 78
                : sight.ownPawnRelRow <= 4
                  ? sight.aimsAtEnemyMajor
                    ? 85
                    : 74
                  : sight.ownPawnRelRow === 5
                    ? sight.aimsAtEnemyMajor
                      ? 72
                      : 62
                    : sight.aimsAtEnemyMajor
                      ? 62
                      : 55;
          } else if (!isEndgamePurified) {
            const btBoost = isBreakthroughMode && isTargetCol ? 8 : 0;
            xrayDelta +=
              sight.ownPawnCount === 0
                ? (sight.aimsAtEnemyMajor ? 72 : 66) + btBoost
                : sight.ownPawnRelRow <= 4
                  ? (sight.aimsAtEnemyMajor ? 68 : 60) + btBoost
                  : sight.ownPawnRelRow === 5
                    ? 54 + btBoost
                    : 38 + Math.round(btBoost * 0.5);
          }
        } else if (!isEndgamePurified && sight.blockedByOwnNonPawn) {
          xrayDelta -= 25;
        }
        if (!isEndgamePurified && !sight.blockedByOwnNonPawn && c >= 1 && c <= 7) {
          const breakMul = isBreakthroughMode && isTargetCol ? 1.25 : 1.0;
          if (sight.ownPawnCount === 0 && hands[side].P >= 1) {
            disciplineDelta += Math.round(22 * breakMul);
          } else if (sight.ownPawnCount === 1 && sight.ownPawnRelRow <= 3) {
            disciplineDelta += Math.round(20 * breakMul);
          }
        }
      } else {
        // Promoted Dragon (`龍王`) — Path A: keep locked within distance <= 3 of enemyKing!
        if (isBreakthroughMode && !isEndgamePurified) {
          roleDelta += isTargetCol || distFocus <= 2 ? 50 : 32;
        } else if (oppKing) {
          const dragonRing = countMajorKingRingControl(board, r, c, 'R', true, oppKing);
          if (distOpp <= 3) {
            roleDelta += distOpp <= 2 ? 48 : 30;
          }
          if (r === oppKing[0] || c === oppKing[1]) roleDelta += 32;
          if (dragonRing > 0) roleDelta += Math.min(3, dragonRing) * 12;
        }
      }
    } else if (isDefenseMode && ownKing) {
      if (distOwn <= 2 || majorGuardsKingVicinity(board, r, c, ownKing, ORTHO_DIRS)) {
        roleDelta += 22;
      }
      if (
        !isEndgamePurified &&
        directive.mode === 'fortify' &&
        ownAdjGuards >= 2 &&
        !piece.promoted &&
        !edgeBlocked &&
        c >= 1 &&
        c <= 7
      ) {
        const sightFort = analyzeRookForwardSightline(board, r, c, side, oppKing);
        if (!sightFort.blockedByOwnNonPawn) {
          if (sightFort.ownPawnCount === 0 && hands[side].P >= 1) {
            disciplineDelta += 18;
          } else if (sightFort.ownPawnCount === 1 && sightFort.ownPawnRelRow <= 3) {
            disciplineDelta += 16;
          }
        }
      }
    }

    // Consolidated Sleeping Initial Rook & Open-File Rook Engagement (middlegame only; pruned in endgame!)
    if (!isEndgamePurified && !piece.promoted && directive.mode !== 'defend') {
      const initRookR = side === 'SENTE' ? 7 : 1;
      const initRookC = side === 'SENTE' ? 7 : 1;
      const initPawnR = side === 'SENTE' ? 6 : 2;
      const isSleepingInitial =
        directive.mode !== 'fortify' &&
        r === initRookR &&
        c === initRookC &&
        oppKing !== null &&
        Math.abs(c - oppKing[1]) >= 4 &&
        board[initPawnR]?.[initRookC]?.side === side &&
        board[initPawnR]?.[initRookC]?.type === 'P' &&
        !board[initPawnR]?.[initRookC]?.promoted;

      if (isSleepingInitial) {
        disciplineDelta -= 40;
      } else if (c >= 1 && c <= 7) {
        const openSight = analyzeRookForwardSightline(board, r, c, side, oppKing);
        if (!openSight.blockedByOwnNonPawn && openSight.ownPawnCount === 0) {
          if (
            relRow <= 5 &&
            computeEnhancedStandingSee(board, r, c) < MINOR_KL_HANG_THRESHOLD
          ) {
            // Group ②.5c: Lower passive parking bonus; reward active pressure/battle-flank engagement!
            const activeRookPressure =
              openSight.aimsAtEnemyKing ||
              isTargetCol ||
              (oppKing !== null && Math.abs(c - oppKing[1]) <= 1) ||
              openSight.aimsAtEnemyMajor;
            disciplineDelta +=
              (relRow <= 3 ? 28 : 16) + (activeRookPressure ? 20 : 0);
          } else if (relRow === 8 && !underActiveOwnThreat) {
            disciplineDelta -= 24;
          }
        }
      }
    }

    // Consolidated Opposite-Corner / Distant Dragon Stranding (exempts Path B camp pieces when Nyugyoku active!)
    if (piece.promoted && oppKing && !(isNyugyokuPath && relRow <= 2)) {
      const ringCtrl = countMajorKingRingControl(board, r, c, 'R', true, oppKing);
      const guardsOwnRing = Boolean(
        ownKing &&
          (distOwn <= 3 || majorGuardsKingVicinity(board, r, c, ownKing, ORTHO_DIRS)),
      );
      if (ringCtrl === 0 && !guardsOwnRing && (endgameFactor >= 0.3 || isEndgamePurified)) {
        if (
          (endgameFactor >= 0.4 || isEndgamePurified) &&
          distOpp >= 5 &&
          distOwn >= 4 &&
          (c <= 1 || c >= 7) &&
          Math.abs(c - oppKing[1]) >= 5
        ) {
          const cornerT = clampNumber((endgameFactor - 0.4) / 0.6, 0, 1);
          const urgent = enemyNearOwnCount >= 2 || endgameFactor >= 0.65 ? 10 : 0;
          disciplineDelta -= 85 + Math.round(20 * cornerT) + urgent;
        } else if (distOpp >= 4) {
          disciplineDelta -= Math.round(
            (32 * (distOpp - 3) + (relRow === 0 || c === 0 || c === 8 ? 20 : 0)) *
              Math.max(0.75, endgameFactor),
          );
        }
      }
    }

    // Audit Fix ③: Lightweight search-leaf Friendly Major Slider-Line Obstruction (`味方大駒の退路・利き筋遮断`)
    const rookObstructionPen = evaluateStaticMajorSliderObstructionPenalty(
      board,
      r,
      c,
      'R',
      side,
    );
    if (rookObstructionPen < 0) {
      disciplineDelta += rookObstructionPen;
    }

    // Autonomous Defensive Major Anchor
    if (underActiveOwnThreat && ownKing) {
      const coveredThreats = countMajorSquareCoverage(
        board,
        r,
        c,
        'R',
        piece.promoted,
        defMap.threatenedRingSquares,
      );
      const countersSlider =
        countMajorSquareCoverage(board, r, c, 'R', piece.promoted, defMap.enemySliderSquares) >
        0;
      if (coveredThreats > 0) {
        const homeAnchor = relRow >= 4 ? (piece.promoted ? 24 : 18) : 10;
        defenseDelta += homeAnchor + Math.min(3, coveredThreats) * (piece.promoted ? 8 : 6);
      } else if (
        relRow >= 4 &&
        relRow <= 6 &&
        majorGuardsKingVicinity(board, r, c, ownKing, ORTHO_DIRS)
      ) {
        defenseDelta += 14;
      }
      if (countersSlider) defenseDelta += 14;
    }
  } else if (piece.type === 'B') {
    const edgeSelfBlockedB =
      !isEndgamePurified &&
      !piece.promoted &&
      isEdgeBishopForwardSelfBlocked(board, r, c, side);

    if (isAttackMode && !edgeSelfBlockedB) {
      let bestDiagAim: 0 | 1 | 2 = bishopDiagonalAimStrength(board, r, c, focusR, focusC);
      if (oppKing) {
        const [ekr, ekc] = oppKing;
        const oppFwd = opp === 'SENTE' ? -1 : 1;
        const directKingAim = bishopDiagonalAimStrength(board, r, c, ekr, ekc);
        if (directKingAim > bestDiagAim) bestDiagAim = directKingAim;
        const kobinRow = ekr + oppFwd;
        if (inBounds(kobinRow, ekc - 1)) {
          const kL = bishopDiagonalAimStrength(board, r, c, kobinRow, ekc - 1);
          if (kL > bestDiagAim) bestDiagAim = kL;
        }
        if (inBounds(kobinRow, ekc + 1)) {
          const kR = bishopDiagonalAimStrength(board, r, c, kobinRow, ekc + 1);
          if (kR > bestDiagAim) bestDiagAim = kR;
        }
      }
      if (isBreakthroughMode && !isEndgamePurified) {
        let aimBreakZone = bestDiagAim;
        for (let bi = 0; bi < 3 && aimBreakZone < 2; bi++) {
          const bAim0 = bishopDiagonalAimStrength(board, r, c, breakZoneRows[bi], tc0);
          if (bAim0 > aimBreakZone) aimBreakZone = bAim0;
          if (tc1 !== tc0 && aimBreakZone < 2) {
            const bAim1 = bishopDiagonalAimStrength(board, r, c, breakZoneRows[bi], tc1);
            if (bAim1 > aimBreakZone) aimBreakZone = bAim1;
          }
        }
        if (aimBreakZone === 2) xrayDelta += piece.promoted ? 40 : 36;
        else if (aimBreakZone === 1) xrayDelta += 22;
        if (piece.promoted) roleDelta += distFocus <= 2 ? 32 : 20;
      } else {
        if (bestDiagAim === 2) xrayDelta += piece.promoted ? 44 : 36;
        else if (bestDiagAim === 1) xrayDelta += 22;
        if (oppKing && majorGuardsKingVicinity(board, r, c, oppKing, DIAG_DIRS)) {
          roleDelta += 24;
        }
        // Path A: keep Promoted Horse (`龍馬`) locked within distance <= 3 of enemyKing!
        if (piece.promoted && oppKing) {
          const horseRing = countMajorKingRingControl(board, r, c, 'B', true, oppKing);
          if (distOpp <= 3) roleDelta += distOpp <= 2 ? 42 : 26;
          if (horseRing > 0) roleDelta += Math.min(3, horseRing) * 12;
        }
      }
    } else if (isDefenseMode && ownKing) {
      if (distOwn <= 2 || majorGuardsKingVicinity(board, r, c, ownKing, DIAG_DIRS)) {
        roleDelta += 24;
      }
    }

    // Consolidated Opposite-Corner / Distant Horse Stranding (exempts Path B camp pieces when Nyugyoku active!)
    if (piece.promoted && oppKing && !(isNyugyokuPath && relRow <= 2)) {
      const ringCtrl = countMajorKingRingControl(board, r, c, 'B', true, oppKing);
      const guardsOwnRing = Boolean(
        ownKing &&
          (distOwn <= 3 || majorGuardsKingVicinity(board, r, c, ownKing, DIAG_DIRS)),
      );
      if (ringCtrl === 0 && !guardsOwnRing && (endgameFactor >= 0.3 || isEndgamePurified)) {
        if (
          (endgameFactor >= 0.4 || isEndgamePurified) &&
          distOpp >= 5 &&
          distOwn >= 4 &&
          (c <= 1 || c >= 7) &&
          Math.abs(c - oppKing[1]) >= 5
        ) {
          const cornerT = clampNumber((endgameFactor - 0.4) / 0.6, 0, 1);
          const urgent = enemyNearOwnCount >= 2 || endgameFactor >= 0.65 ? 10 : 0;
          disciplineDelta -= 85 + Math.round(20 * cornerT) + urgent;
        } else if (distOpp >= 4) {
          disciplineDelta -= Math.round(
            (32 * (distOpp - 3) + (relRow === 0 || c === 0 || c === 8 ? 20 : 0)) *
              Math.max(0.75, endgameFactor),
          );
        }
      }
    }

    // Consolidated Sleeping Initial Bishop & Self-Blocked Edge Bishop (middlegame only; pruned in endgame!)
    if (!isEndgamePurified && !piece.promoted) {
      const activeFwdTargets = countBishopActiveForwardTargets(board, r, c, side);
      const onInitialSq = isInitialSquareBishop(r, c, side);
      if (onInitialSq) {
        const tuckCol = anagumaLanceCol === 0 ? 1 : anagumaLanceCol === 8 ? 7 : -1;
        const blocksAnagumaTuck = tuckCol !== -1 && c === tuckCol;
        const blocksKingRoute = Boolean(
          blocksAnagumaTuck ||
            (ownKing &&
              Math.abs(ownKing[1] - c) <= 2 &&
              (side === 'SENTE' ? ownKing[0] >= 7 : ownKing[0] <= 1)),
        );
        const activelyDefendingCrisis = Boolean(
          underActiveOwnThreat &&
            countMajorSquareCoverage(
              board,
              r,
              c,
              'B',
              false,
              defMap.threatenedRingSquares,
            ) > 0,
        );
        if (
          !activelyDefendingCrisis &&
          activeFwdTargets <= 2 &&
          (directive.mode !== 'fortify' ||
            endgameFactor >= 0.25 ||
            (blocksAnagumaTuck && ownAdjGuards >= 1))
        ) {
          const sleepScale = clampNumber(0.78 + endgameFactor * 0.45, 0.78, 1.0);
          const baseSleepPen = blocksAnagumaTuck ? 44 : blocksKingRoute ? 40 : 32;
          disciplineDelta -= Math.round(baseSleepPen * sleepScale);
        }
      } else if (edgeSelfBlockedB && !underActiveOwnThreat && !isDefenseMode && relRow <= 6) {
        disciplineDelta -= 45;
      } else {
        if (
          activeFwdTargets >= 3 &&
          computeEnhancedStandingSee(board, r, c) < MINOR_KL_HANG_THRESHOLD
        ) {
          const aimsAtTarget =
            isTargetCol ||
            bishopDiagonalAimStrength(board, r, c, focusR, focusC) > 0 ||
            (oppKing !== null && majorGuardsKingVicinity(board, r, c, oppKing, DIAG_DIRS));
          if (aimsAtTarget || distOpp <= 4) {
            disciplineDelta += 16;
          }
        }
      }
    }

    // Audit Fix ③: Lightweight search-leaf Friendly Major Slider-Line Obstruction (`味方大駒の退路・利き筋遮断`)
    const bishopObstructionPen = evaluateStaticMajorSliderObstructionPenalty(
      board,
      r,
      c,
      'B',
      side,
    );
    if (bishopObstructionPen < 0) {
      disciplineDelta += bishopObstructionPen;
    }

    if (underActiveOwnThreat && ownKing) {
      const coveredThreats = countMajorSquareCoverage(
        board,
        r,
        c,
        'B',
        piece.promoted,
        defMap.threatenedRingSquares,
      );
      const countersSlider =
        countMajorSquareCoverage(board, r, c, 'B', piece.promoted, defMap.enemySliderSquares) >
        0;
      if (coveredThreats > 0) {
        const homeAnchor = relRow >= 4 ? (piece.promoted ? 28 : 18) : 12;
        defenseDelta += homeAnchor + Math.min(3, coveredThreats) * (piece.promoted ? 10 : 7);
      } else if (
        piece.promoted &&
        relRow >= 5 &&
        (distOwn <= 3 || majorGuardsKingVicinity(board, r, c, ownKing, DIAG_DIRS))
      ) {
        defenseDelta += 18;
      }
      if (countersSlider) defenseDelta += 14;
    }
  } else if (piece.type === 'L' && !piece.promoted) {
    // Group ①.3: Blocked-lance structural penalty is now applied ONCE cleanly inside
    // `evaluatePosition`'s `severeIsolatedDelta` (outside `[-185, 105]` & `[-380, 380]` clamps)
    // consistently for both `king_commander` and `holistic`!
  }
  // --------------------------------------------------------------------------
  // B. CASTLE & FRONTLINE MINORS (`GOLD`, `SILVER`, `KNIGHT`, `PAWN`, promoted)
  // --------------------------------------------------------------------------
  else if (piece.type === 'G') {
    if (isDefenseMode) {
      if (distOwn === 1) roleDelta += 24;
      else if (distOwn === 2) roleDelta += 12;
      if (distFocus <= 1 || isTargetCol) roleDelta += 10;
    } else if (isAttackMode && (isEndgamePurified || (ownAdjGuards >= 2 && distOwn >= 3))) {
      if (isEndgamePurified ? distOpp <= 2 : isTargetCol || distFocus <= 2) {
        roleDelta += distOpp <= 1 ? 24 : 14;
      }
    }

    // Wall-Edge Gold (`△１二金`) & Early Solo Castle-Gold March (opening/middlegame only; pruned in purified endgame!)
    if (!isEndgamePurified && endgameFactor < 0.75 && relRow === 7 && (c === 0 || c === 8)) {
      const anagumaCornerRow = side === 'SENTE' ? 8 : 0;
      const isAnagumaCover = Boolean(
        ownKing && ownKing[0] === anagumaCornerRow && ownKing[1] === c,
      );
      if (!isAnagumaCover) {
        let hasActiveAdjThreat = false;
        const rMin = Math.max(0, r - 1);
        const rMax = Math.min(8, r + 1);
        const cMin = Math.max(0, c - 1);
        const cMax = Math.min(8, c + 1);
        for (let rr = rMin; rr <= rMax && !hasActiveAdjThreat; rr++) {
          for (let cc = cMin; cc <= cMax; cc++) {
            if (rr === r && cc === c) continue;
            const adjP = board[rr][cc];
            if (
              (adjP && adjP.side === opp && adjP.type !== 'K') ||
              (adjP && adjP.side === side && isSquareAttackedBy(board, rr, cc, opp))
            ) {
              hasActiveAdjThreat = true;
              break;
            }
          }
        }
        if (!hasActiveAdjThreat) {
          disciplineDelta -= 80;
        }
      }
    }

    if (
      !isEndgamePurified &&
      endgameFactor < 0.65 &&
      relRow <= 6 &&
      distOwn >= 3 &&
      distOpp >= 2 &&
      ownAdjGS < 2
    ) {
      const atkCompanions = countNearbyAttackingCompanions(board, r, c, side);
      if (atkCompanions < 2) {
        disciplineDelta -=
          atkCompanions === 0
            ? relRow <= 4
              ? 92
              : 85
            : relRow <= 4
              ? 82
              : 74;
      } else if (distOpp >= 4) {
        disciplineDelta -= 42;
      }
    }
  } else {
    // （Phase B-4b-3: 端桂・孤立高跳桂の探索葉静的減点は A/B 実測により悪化なし・勝率向上のため削除）

    if (isBreakthroughMode && !isEndgamePurified) {
      const onTargetSector = isTargetCol || distFocus <= 2;
      const overOwnKingHead =
        ownKing !== null &&
        Math.abs(c - ownKing[1]) <= 1 &&
        !isTargetCol &&
        alignedRookCol !== c;

      if (
        onTargetSector &&
        !overOwnKingHead &&
        relRow <= 5 &&
        !(piece.type === 'P' && !piece.promoted && relRow >= 5)
      ) {
        const backedByMajor =
          majorSupportAvailable || hasFriendlyMajorSupport(board, r, c, side);
        const baseRole = piece.promoted
          ? 18
          : piece.type === 'S'
            ? 14
            : piece.type === 'N'
              ? 12
              : 8;
        roleDelta += backedByMajor
          ? Math.round(baseRole * 1.7)
          : Math.round(baseRole * 0.7);
        if (distFocus <= 1 && isSquareAttackedBy(board, r, c, side)) roleDelta += 14;
        if (piece.promoted && relRow <= 2) roleDelta += 16;
      } else if (
        overOwnKingHead &&
        relRow <= 4 &&
        !piece.promoted &&
        (piece.type === 'P' || piece.type === 'S')
      ) {
        disciplineDelta -= 14;
      }

      if (alignedRookCol !== -1) {
        if (piece.type === 'P' && !piece.promoted && c === alignedRookCol && relRow <= 4) {
          xrayDelta += relRow <= 3 ? 24 : 14;
        } else if (
          (piece.type === 'N' || piece.type === 'S') &&
          !piece.promoted &&
          Math.abs(c - alignedRookCol) <= 1 &&
          relRow <= 4
        ) {
          xrayDelta += 20;
        }
      }
    } else if (isAllOutMode) {
      const onConvergenceZone = distOpp <= 2 || isTargetCol || distFocus <= 2;
      if (
        onConvergenceZone &&
        relRow <= 5 &&
        !(piece.type === 'P' && !piece.promoted && distOpp >= 3)
      ) {
        const backedByMajor =
          majorSupportAvailable || hasFriendlyMajorSupport(board, r, c, side);
        const baseRole = piece.promoted
          ? 18
          : piece.type === 'S'
            ? 14
            : piece.type === 'N'
              ? 11
              : 7;
        roleDelta += backedByMajor
          ? Math.round(baseRole * 1.65)
          : Math.round(baseRole * 0.85);
        if (distOpp <= 1) roleDelta += 18;
        else if (distOpp === 2 && isSquareAttackedBy(board, r, c, side)) roleDelta += 12;
      }
    }

    if (isDefenseMode && piece.type === 'S' && !piece.promoted && distOwn <= 2) {
      roleDelta += distOwn === 1 ? 22 : 11;
      if (distFocus <= 1) roleDelta += 8;
    }
  }

  // Pillar 1 Path B — Complete Official 27-Point Nyugyoku (`入玉勝利完成`):
  // When `ownKing` has entered enemy camp AND we hold >= 22 Nyugyoku points, reward
  // pieces safely advancing into enemy's 3-rank camp (`relRow <= 2`) toward the 10-piece threshold!
  if (isNyugyokuPath && relRow <= 2 && nyuProgress.piecesInEnemyCamp < 10) {
    roleDelta += piece.type === 'R' || piece.type === 'B' ? 22 : 16;
  }

  // Active Intruder-Eviction pressure in `defend` mode
  if (
    intrudingMajors.length > 0 &&
    (piece.type === 'R' ||
      piece.type === 'B' ||
      piece.type === 'G' ||
      piece.type === 'S')
  ) {
    for (let im = 0; im < intrudingMajors.length; im++) {
      const [ir, ic] = intrudingMajors[im];
      if (
        isPieceAtSquareAttackingTarget(board, r, c, ir, ic) &&
        computeEnhancedStandingSee(board, r, c) < MINOR_KL_HANG_THRESHOLD
      ) {
        defenseDelta += piece.type === 'B' || piece.type === 'R' ? 28 : 20;
        break;
      }
    }
  }

  // Active defensive ring guard counting
  if (
    ownKing &&
    defMap.threatenedRingCount > 0 &&
    distOwn <= 2 &&
    (piece.type === 'G' ||
      piece.type === 'S' ||
      (piece.promoted && piece.type !== 'R' && piece.type !== 'B'))
  ) {
    if (
      countPieceKingRingAttacks(board, r, c, piece.type, piece.promoted, side, ownKing) >
      0
    ) {
      isActiveRingDefender = true;
    }
  }

  return {
    roleDelta,
    xrayDelta,
    defenseDelta,
    disciplineDelta,
    isParticipatingAttacker,
    pincerSide,
    isActiveRingDefender,
  };
}


/**
 * Axiom 2 Helper (`玉は下段に落とせ・上部脱出封鎖`):
 * Counts how many of the 3 upper-escape squares immediately on the attacker-facing side
 * of `oppKing` (`kr + 1` for SENTE attacking GOTE King; `kr - 1` for GOTE attacking SENTE King;
 * columns `kc - 1, kc, kc + 1`) are directly attacked/covered by `attackerSide`.
 * Zero heap allocations.
 */
function countUpperEscapeLidCoverage(
  board: Board,
  attackerSide: Side,
  oppKing: [number, number] | null,
): number {
  if (!oppKing) return 0;
  const [kr, kc] = oppKing;
  const upperRow = attackerSide === 'SENTE' ? kr + 1 : kr - 1;
  if (upperRow < 0 || upperRow >= 9) return 0;

  let covered = 0;
  for (let dc = -1; dc <= 1; dc++) {
    const cc = kc + dc;
    if (cc < 0 || cc >= 9) continue;
    if (isSquareAttackedBy(board, upperRow, cc, attackerSide)) {
      covered += 1;
    }
  }
  return covered;
}


/**
 * Part 2 of `玉司令・駒連携` (`king_commander`):
 * Evaluates consolidated Piece Effective-Work (`evaluatePieceEffectiveWork`),
 * Own-King stability, & Non-Linear Concentrated Firepower (`集中砲火`),
 * bounded cleanly inside `[-235, +235]` within the `[-380, +380]` positional envelope.
 */
export function evaluateKingCommanderSynergy(
  board: Board,
  hands: Hands,
  perspective: Side,
  directive: KingCommanderDirective,
  endgameFactor: number,
  ownSafety: number,
  oppSafety: number,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
): number {
  const opp = oppositeSide(perspective);
  const isBreakthroughMode = directive.mode === 'breakthrough';
  const isAllOutMode = directive.mode === 'all_out';
  const isAttackMode = isBreakthroughMode || isAllOutMode;
  const isDefenseMode =
    directive.mode === 'defend' || directive.mode === 'fortify';
  const tc0 = directive.targetCols[0] ?? 4;
  const tc1 = directive.targetCols[1] ?? tc0;
  const isTargetCol = (c: number) => c === tc0 || c === tc1;
  const focusR = directive.focusSquare.row;
  const focusC = directive.focusSquare.col;
  const breakZoneRows = perspective === 'SENTE' ? [2, 3, 4] : [6, 5, 4];
  const nyuProgress = computeNyugyokuProgress(board, hands, perspective, ownKing);
  const isOwnKingEntered = nyuProgress.isKingEntered;
  const isEndgamePurified = isAllOutMode || isOwnKingEntered;
  const isNyugyokuPath = isOwnKingEntered && nyuProgress.points >= 22;
  const defMap = analyzeOwnKingDefensiveMap(board, perspective, ownKing);
  const underActiveOwnThreat =
    directive.mode === 'defend' ||
    (!isOwnKingEntered && defMap.threatenedRingCount >= 2);
  const anagumaLanceCol =
    !isEndgamePurified && endgameFactor < 0.72
      ? findAnagumaCornerLanceCol(board, perspective, ownKing)
      : -1;
  const isTuckedCornerAnaguma =
    !isOwnKingEntered && isTuckedAnagumaCornerKing(board, perspective, ownKing);
  const intrudingMajors =
    directive.mode === 'defend' && !isOwnKingEntered
      ? findIntrudingEnemyMajorsNearOwnKing(board, perspective, ownKing)
      : [];
  const enemyNearOwnCount = countEnemyPiecesNearKing(board, perspective, ownKing);

  let roleScore = 0;
  let defensiveCoordScore = 0;
  let xrayDirectScore = 0;
  let autonomyDisciplineScore = 0;
  let hasRookOnTarget = false;
  let hasBishopAimOnFocus = false;
  let alignedRookCol = -1;
  let ownAdjGuards = 0;
  let ownAdjGS = 0;
  let participatingAttackers = 0;
  let activeRingDefenders = 0;
  let pincerLeftAttackers = 0;
  let pincerRightAttackers = 0;

  if (ownKing) {
    const [okr, okc] = ownKing;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = okr + dr;
        const cc = okc + dc;
        if (!inBounds(rr, cc)) continue;
        const p = board[rr][cc];
        if (!p || p.side !== perspective) continue;
        if (p.type === 'G' || p.type === 'S') {
          ownAdjGuards += 1;
          ownAdjGS += 1;
        } else if (p.promoted && p.type !== 'R' && p.type !== 'B') {
          ownAdjGuards += 1;
        }
      }
    }
  }

  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== perspective || p.type === 'K') continue;
      if (p.type === 'R') {
        const edgeBlocked =
          !p.promoted &&
          (c === 0 || c === 8) &&
          hasBlockingOwnPawnAheadOnCol(board, r, c, perspective);
        const sight = analyzeRookForwardSightline(
          board,
          r,
          c,
          perspective,
          oppKing,
        );
        const onKingOrTarget =
          isTargetCol(c) || (oppKing !== null && oppKing[1] === c);
        if (
          !edgeBlocked &&
          !sight.blockedByOwnNonPawn &&
          (onKingOrTarget || (p.promoted && r === focusR))
        ) {
          hasRookOnTarget = true;
          if (
            onKingOrTarget &&
            (alignedRookCol === -1 || (oppKing && oppKing[1] === c))
          ) {
            alignedRookCol = c;
          }
        }
      } else if (p.type === 'B') {
        const aimFocus = bishopDiagonalAimStrength(board, r, c, focusR, focusC);
        const aimOppKing =
          oppKing !== null &&
          majorGuardsKingVicinity(board, r, c, oppKing, DIAG_DIRS);
        if (aimFocus > 0 || aimOppKing) {
          hasBishopAimOnFocus = true;
        }
      }
    }
  }

  const pieceWorkCtx: PieceEffectiveWorkContext = {
    hands,
    endgameFactor,
    ownKing,
    oppKing,
    isOwnKingEntered,
    nyuProgress,
    defMap,
    underActiveOwnThreat,
    anagumaLanceCol,
    intrudingMajors,
    tc0,
    tc1,
    focusR,
    focusC,
    breakZoneRows,
    alignedRookCol,
    ownAdjGuards,
    ownAdjGS,
    majorSupportAvailable: hasRookOnTarget || hasBishopAimOnFocus,
    enemyNearOwnCount,
  };

  // 1. Consolidated Piece Effective-Work Scan (`evaluatePieceEffectiveWork`)
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== perspective || p.type === 'K') continue;

      const work = evaluatePieceEffectiveWork(
        board,
        {row: r, col: c},
        p,
        perspective,
        directive,
        pieceWorkCtx,
      );
      roleScore += work.roleDelta;
      xrayDirectScore += work.xrayDelta;
      defensiveCoordScore += work.defenseDelta;
      autonomyDisciplineScore += work.disciplineDelta;
      if (work.isParticipatingAttacker) participatingAttackers += 1;
      if (work.pincerSide === -1 || work.pincerSide === 2) {
        pincerLeftAttackers += 1;
      }
      if (work.pincerSide === 1 || work.pincerSide === 2) {
        pincerRightAttackers += 1;
      }
      if (work.isActiveRingDefender) activeRingDefenders += 1;
    }
  }

  // 1b. Own-King Autonomous Defensive Coordination (`守り金銀の自律連携` & `玉の自律早逃げ・危険前進抑制`)
  // Note: Tucked-Anaguma corner bonus & Anaguma keystone wall bonus are scored ONCE in `evalCastleSafety`
  // (removed duplicate `+38/+32/-45` from here to eliminate double-counting!).
  if (ownKing) {
    const [okr, okc] = ownKing;
    const ownKingRelRow = perspective === 'SENTE' ? okr : 8 - okr;

    // Midfield King-wandering (`relRow <= 4`) and Anaguma corner-Lance tuck bonuses/penalties
    // are scored ONCE cleanly in `evaluatePosition` (`evalCastleSafety` & King placement)
    // to eliminate double-counting and preserve cross-turn TT symmetry.
    const inBackRankCrisis = hasBackTwoRankKingCrisis(
      board,
      perspective,
      ownKing,
      defMap,
    );

    // Opening/Middlegame Safety Discipline (`玉の序中盤の安全規律` — light extra guard only, pruned in purified endgame)
    if (!isEndgamePurified && endgameFactor < 0.72) {
      if (ownKingRelRow <= 6 && !inBackRankCrisis) {
        const earlyMul = clampNumber((0.72 - endgameFactor) / 0.52, 0.4, 1.0);
        const depthOvershoot = Math.min(2, 6 - ownKingRelRow);
        let strollPen = (28 + depthOvershoot * 14) * earlyMul;
        const ownPawnRelOnKingCol = getOwnPawnRelRowOnCol(
          board,
          okc,
          perspective,
        );
        if (ownPawnRelOnKingCol === -1 || ownPawnRelOnKingCol < ownKingRelRow) {
          strollPen += 10 * earlyMul;
        }
        autonomyDisciplineScore -= Math.round(strollPen);
      }
    }

    // Plugging threatened King-ring squares with non-linear multi-defender coordination bonus
    if (defMap.threatenedRingCount > 0) {
      const defWeight = directive.mode === 'defend' ? 1.25 : 0.85;
      defensiveCoordScore += Math.round(
        (defMap.pluggedThreatCount * 15 +
          defMap.doubleGuardedThreatCount * 18 +
          defMap.tripleGuardedThreatCount * 28 +
          defMap.reinforcedGuardCount * 10 -
          defMap.unpluggedWeakCount * 18 -
          defMap.unprotectedMajorThreatCount * 14) *
          defWeight,
      );
      if (activeRingDefenders >= 3) {
        defensiveCoordScore += Math.round(34 * defWeight);
      } else if (activeRingDefenders === 2) {
        defensiveCoordScore += Math.round(20 * defWeight);
      }
    }

    // Commander King Early Escape (`早逃げ`) under active threat (forward-walk-into-fire is scored ONCE in `evalCastleSafety`!)
    // Fix 1: Never penalize a snugly tucked corner Anaguma (`isTuckedCornerAnaguma`) for having <= 1 corner escape!
    if (underActiveOwnThreat && !isTuckedCornerAnaguma) {
      const ownEscapes = countKingSafeEscapes(board, perspective);
      if (ownEscapes >= 3 && ownAdjGuards >= 1) {
        defensiveCoordScore += Math.min(32, (ownEscapes - 2) * 10 + ownAdjGuards * 6);
        if (defMap.enemyStrongWithin2 > 0) {
          const awayDist = Math.hypot(
            okr - defMap.enemyCentroidR,
            okc - defMap.enemyCentroidC,
          );
          if (awayDist >= 2.2) {
            defensiveCoordScore += Math.min(20, Math.round((awayDist - 1.8) * 10));
          }
        }
      } else if (ownEscapes <= 1) {
        defensiveCoordScore -= 24;
      }
    }
  }

  if (!isOwnKingEntered) {
    if (isDefenseMode) {
      if (ownAdjGuards >= 2) roleScore += 28;
      else if (ownAdjGuards === 0) roleScore -= 42;
      else roleScore -= 18;
    } else if (isAttackMode && !isAllOutMode) {
      if (ownAdjGuards >= 2) roleScore += 14;
      else if (ownAdjGuards === 0 && endgameFactor >= 0.25) roleScore -= 24;
    }
  }

  // Hand Gold/Silver/Knight drop-coordination readiness scaled as enemy King escapes shrink
  const oppEscapes = oppKing ? countKingSafeEscapes(board, opp) : 8;
  const handG = hands[perspective].G;
  const handS = hands[perspective].S;
  const handN = hands[perspective].N;
  const handR = hands[perspective].R;
  const handB = hands[perspective].B;
  if (oppEscapes <= 4 && handG + handS + handN > 0) {
    const squeezeLevel = 5 - oppEscapes;
    const dropReady = Math.min(
      64,
      squeezeLevel * (handG * 7 + handS * 5 + handN * 3),
    );
    roleScore += isAllOutMode
      ? Math.round(dropReady * 1.2)
      : isBreakthroughMode
        ? Math.round(dropReady * 0.85)
        : Math.round(dropReady * 0.45);
  }
  if (handG + handS + handR + handB > 0) {
    participatingAttackers += Math.min(2, handG + handS + handR + handB);
  }

  // Pillar 1 Pure 2-Path Endgame Convergence (`終盤の2択純化`):
  // Path A — Finish Enemy King (`相手玉収束`): pincer, escape-squeeze & upper-escape lid (`玉は下段に落とせ`)
  if (isAllOutMode && oppKing) {
    if (pincerLeftAttackers >= 1 && pincerRightAttackers >= 1) {
      roleScore += 30;
    }
    if (oppEscapes <= 4) {
      roleScore += (5 - oppEscapes) * 16;
    }
    const upperLidCovered = countUpperEscapeLidCoverage(
      board,
      perspective,
      oppKing,
    );
    if (upperLidCovered > 0) {
      const oppKingRelRowAO =
        opp === 'SENTE' ? oppKing[0] : 8 - oppKing[0];
      const offBackRankBoost = oppKingRelRowAO <= 7 ? 12 : 0;
      roleScore += Math.min(
        65,
        upperLidCovered * 20 + (upperLidCovered >= 2 ? offBackRankBoost : 0),
      );
    }
  }
  // Path B — Complete Official 27-Point Nyugyoku (`入玉勝利完成`)
  if (isNyugyokuPath) {
    const campProgress = Math.min(10, nyuProgress.piecesInEnemyCamp) * 12;
    const ptProgress =
      Math.max(0, Math.min(nyuProgress.requiredPoints, nyuProgress.points) - 21) *
      12;
    const nearCompleteSurge =
      nyuProgress.piecesInEnemyCamp >= 9 &&
      nyuProgress.points >= nyuProgress.requiredPoints - 2
        ? 45
        : 0;
    roleScore += Math.min(185, campProgress + ptProgress + nearCompleteSurge);
  }

  // 2. Non-Linear Concentrated Firepower (`集中砲火`):
  //    - In `'breakthrough'`: concentrate onto the chosen `targetCols` frontline break zone + enemy King ring
  //    - In `'all_out'`: focus decisively onto `oppKing`'s 8-ring + adjacent enemy castle guards
  let kingFirepowerScore = 0;
  if (oppKing) {
    const [ekr, ekc] = oppKing;
    const rMin = Math.max(0, ekr - 2);
    const rMax = Math.min(8, ekr + 2);
    const cMin = Math.max(0, ekc - 2);
    const cMax = Math.min(8, ekc + 2);

    for (let tr = rMin; tr <= rMax; tr++) {
      for (let tc = cMin; tc <= cMax; tc++) {
        if (tr === ekr && tc === ekc) continue;
        const cheb = Math.max(Math.abs(tr - ekr), Math.abs(tc - ekc));
        const occ = board[tr][tc];
        const isEnemyGuard = Boolean(
          occ &&
            occ.side === opp &&
            (occ.type === 'G' ||
              occ.type === 'S' ||
              (occ.promoted && occ.type !== 'R' && occ.type !== 'B')),
        );
        if (cheb > 1 && !isEnemyGuard) continue;

        const {major, minor} = countSquareAttackersByClass(
          board,
          tr,
          tc,
          perspective,
        );
        const total = major + minor;
        if (total === 0) continue;

        let sqPower = 0;
        if (total === 1) {
          sqPower = 4;
        } else if (total === 2) {
          sqPower = 20;
        } else {
          sqPower = 40 + Math.min(2, total - 3) * 12;
        }

        if (major >= 1 && minor >= 1) {
          sqPower += 16;
        }
        if ((tr === focusR && tc === focusC) || isEnemyGuard) {
          sqPower += 6;
        }
        kingFirepowerScore += sqPower;
      }
    }
  }

  let breakthroughFirepowerScore = 0;
  if (isBreakthroughMode) {
    const btCols = tc1 !== tc0 ? [tc0, tc1] : [tc0];
    for (let ci = 0; ci < btCols.length; ci++) {
      const col = btCols[ci];
      for (let bi = 0; bi < 3; bi++) {
        const tr = breakZoneRows[bi];
        const {major, minor} = countSquareAttackersByClass(
          board,
          tr,
          col,
          perspective,
        );
        const total = major + minor;
        if (total < 2) continue;
        let sqPower = total === 2 ? 16 : 32 + Math.min(2, total - 3) * 8;
        if (major >= 1 && minor >= 1) sqPower += 14;
        if (tr === focusR && col === focusC) sqPower += 8;
        breakthroughFirepowerScore += sqPower;
      }
    }
  }

  const firepowerScore = isBreakthroughMode
    ? Math.min(135, Math.round(breakthroughFirepowerScore * 0.72 + kingFirepowerScore * 0.55))
    : Math.min(145, kingFirepowerScore);

  let participatingBonus = 0;
  if (participatingAttackers === 1) participatingBonus = 4;
  else if (participatingAttackers === 2) participatingBonus = 18;
  else if (participatingAttackers === 3) participatingBonus = 42;
  else if (participatingAttackers >= 4) participatingBonus = 66;

  // 3. Speed-Difference / Own-King-Safety Modulation (`速度差`)
  let safetyMod = 1.0;
  if (directive.mode === 'defend') {
    safetyMod = 0.55;
  } else if (directive.mode === 'fortify') {
    safetyMod = 0.72;
  } else if (ownSafety < 18) {
    safetyMod = 0.62;
  } else if (ownSafety < 34) {
    safetyMod = 0.84;
  } else if (ownSafety >= oppSafety + 20) {
    safetyMod = 1.18;
  }
  const modeAttackMul = isAllOutMode ? 1.24 : 1.0;
  const phaseAttackScale = isBreakthroughMode
    ? 0.62 + 0.38 * endgameFactor
    : 0.65 + 0.55 * endgameFactor;

  const modulatedAttackSynergy =
    (firepowerScore + participatingBonus) *
    safetyMod *
    modeAttackMul *
    phaseAttackScale;

  const clampedDefCoord = clampNumber(defensiveCoordScore, -110, 110);
  const clampedXray = clampNumber(xrayDirectScore, -45, 130);
  const clampedDiscipline = clampNumber(autonomyDisciplineScore, -185, 105);
  return clampNumber(
    Math.round(
      roleScore * 0.6 +
        clampedXray +
        clampedDiscipline +
        clampedDefCoord * 0.72 +
        modulatedAttackSynergy * 0.58,
    ),
    -235,
    235,
  );
}


// ============================================================================
// ENGINE 3 (HELPER 2): UNIFIED MOVE-PURPOSE & AUTONOMY EVALUATOR
// (`共通4大目的・手筋・危機センサー・12手往復判定を統合した着手評価ヘルパー`)
// ============================================================================

interface MovePurposeAutonomyContext {
  state: ShogiState;
  entry: RootScoredMove;
  mKey: string;
  handsAfter: Hands;
  side: Side;
  opp: Side;
  ownKing: [number, number] | null;
  oppKing: [number, number] | null;
  isOwnKingEntered: boolean;
  nyuProgressBefore: NyugyokuProgress;
  hasVerifiedCrisis: boolean;
  inCheckNow: boolean;
  rootPhase: number;
  see: number;
  movedSeeLoss: number;
  ownDefBefore: OwnKingDefensiveMap;
  crisisBefore: ImminentCampCrisis;
  activeRookStrikes: RookHeadPawnStrike[];
  inBackRankCrisisBefore: boolean;
  adjGuardsBefore: number;
  ownKingSafe: boolean;
  castleBefore: ReturnType<typeof detectCastleFormation>;
  anagumaLanceCol: number;
  isTuckedAnagumaBefore: boolean;
  anagumaKeystoneBefore: [number, number] | null;
  recentSideMoves: PieceMoveHistoryEntry[];
  hasRecentKingMovement: boolean;
  beforeOppRing: KingRingStats | null;
  alignedRook: {
    row: number;
    col: number;
    promoted: boolean;
    onEnemyKingCol: boolean;
  } | null;
  sleepingInitialRook: {row: number; col: number; pawnRow: number} | null;
  sleepingBishop: {
    row: number;
    col: number;
    fwdTargets: number;
    blocksAnagumaTuck: boolean;
  } | null;
  openFileRooks: {row: number; col: number}[];
  intrudingMajorsBefore: [number, number][];
  openEnemyRookColsDef: Set<number>;
  closeEnemyInfiltratorsDef: [number, number][];
  threatenedKingColsDef: Set<number>;
  safeRookBreakCols: Set<number>;
  infiltratedFollowThroughBonusByKey: Map<string, number>;
  infiltratedBack2SilverSquares: Set<number>;
  proposalPlan?: PieceProposalPlan | null;
  bestNonMateSearchScore: number;
  riskTolerance: CommanderRiskTolerance;
  tacticalBias: AITacticalFocus;
  isPieceAutonomyMode: boolean;
  options?: ChooseAIMoveOptions;
}


export function countAdjacentKingGuardsSimple(
  b: Board,
  kp: [number, number] | null,
  side: Side,
): number {
  if (!kp) return 0;
  const [kr, kc] = kp;
  let cnt = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = kr + dr;
      const cc = kc + dc;
      if (!inBounds(rr, cc)) continue;
      const gp = b[rr][cc];
      if (
        gp &&
        gp.side === side &&
        (gp.type === 'G' ||
          gp.type === 'S' ||
          (gp.promoted && gp.type !== 'R' && gp.type !== 'B'))
      ) {
        cnt += 1;
      }
    }
  }
  return cnt;
}


/**
 * Engine 3 Helper 2 (`着手レベルの自律・手筋・危機対応統合ヘルパー`):
 * Evaluates a single candidate move in `king_commander` across:
 *  1. Unified 12-Ply All-Piece Backtrack Purpose Gate,
 *  2. Engine 1: Imminent Camp Crisis, Textbook Rook-Head Defense (with 3 Exceptions) & Unified Self-Opening Prevention,
 *  3. Engine 2: Universal Textbook Fundamental Tesuji (垂れ歩・両取り/割り打ち/ふんどし・たたき/継ぎ歩・底歩/遮断),
 *  4. Unified 4-Purpose Drop Verification (respecting Engine 2 textbook tesuji),
 *  5. King Safety, Anaguma Keystone & Calm Stability + Defender Desertion Prevention,
 *  6. Phase-Aligned Breakthrough / Endgame Convergence & Active Piece Engagement.
 */

interface AutonomyEvalEnv {
  boardBefore: Board;
  boardAfter: Board;
  move: ShogiMove;
  side: Side;
  directive: KingCommanderDirective;
  ctx: MovePurposeAutonomyContext;
  isAttackDirective: boolean;
  isEndgamePurified: boolean;
  isNyugyokuPath: boolean;
  nyuLikelihood: number;
  ownKingRelRowBefore: number;
  preEntryNyugyoku: boolean;
  tc0: number;
  tc1: number;
  focusR: number;
  focusC: number;
  onTargetCol: boolean;
  toRel: number;
  fromRel: number;
  distOpp: number;
  distFocus: number;
  fromDistFocus: number;
  givesCheck: boolean;
  fromPieceBefore: Board[number][number];
}


/** §1: 12手往復・横揺れ・同マス反復の目的検証（挙動不変抽出） */
function evalAutonomyBacktrackGate(env: AutonomyEvalEnv): {
  delta: number;
  zeroPurposeBacktrackPen: number;
  returningToRecentSamePieceSq: boolean;
} {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = 0;
  // --------------------------------------------------------------------------
  // 1. UNIFIED 12-PLY ALL-PIECE BACKTRACK PURPOSE GATE (Core Pillar 3)
  // --------------------------------------------------------------------------
  let zeroPurposeBacktrackPen = 0;
  let returningToRecentSamePieceSq = false;
  let solidCastleNoCrisis = false;
  if (
    ownKing !== null &&
    !inCheckNow &&
    !hasVerifiedCrisis &&
    !crisisBefore.hasKingFlankPromotionCrisis &&
    !crisisBefore.hasKingFlankMajorEntryCrisis &&
    !crisisBefore.hasRookBackedCampBreakCrisis &&
    !crisisBefore.hasEnemyCloseGeneralThreat
  ) {
    const [okrS, okcS] = ownKing;
    let gsCount = 0;
    const rMinS = Math.max(0, okrS - 2);
    const rMaxS = Math.min(8, okrS + 2);
    const cMinS = Math.max(0, okcS - 2);
    const cMaxS = Math.min(8, okcS + 2);
    for (let rr = rMinS; rr <= rMaxS; rr++) {
      const rowS = boardBefore[rr];
      for (let cc = cMinS; cc <= cMaxS; cc++) {
        const pS = rowS[cc];
        if (pS && pS.side === side && (pS.type === 'G' || pS.type === 'S')) {
          gsCount += 1;
        }
      }
    }
    solidCastleNoCrisis = gsCount >= 3;
  }
  if (
    !move.isDrop &&
    !move.promote &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined &&
    fromPieceBefore &&
    fromPieceBefore.side === side
  ) {
    const toKey = move.toRow * 9 + move.toCol;
    const priorVisits = countRecentPieceSquareVisits(
      recentSideMoves,
      move.pieceType,
      fromPieceBefore.promoted,
      toKey,
    );
    const isQuietBackRankGold =
      move.pieceType === 'G' &&
      !move.captured &&
      !givesCheck &&
      fromRel >= 7 &&
      toRel >= 7 &&
      computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) <
        FREE_PAWN_SEE_THRESHOLD;
    if (priorVisits >= 1) {
      returningToRecentSamePieceSq = true;
      const hasPurpose = hasBacktrackReinforcementPurpose(
        boardBefore,
        boardAfter,
        handsAfter,
        move,
        side,
        ownKing,
        oppKing,
        directive,
        ownDefBefore,
        intrudingMajorsBefore,
        inCheckNow,
        see,
        entry,
        beforeOppRing,
      );
      if (!hasPurpose || (solidCastleNoCrisis && isQuietBackRankGold)) {
        zeroPurposeBacktrackPen = priorVisits >= 2 ? -125 : -105;
        entry.backtrackPenalized = true;
        delta += zeroPurposeBacktrackPen;
      }
    } else if (
      solidCastleNoCrisis &&
      isQuietBackRankGold &&
      !entry.createdTsumero &&
      entry.score < 12000 &&
      move.fromCol !== move.toCol
    ) {
      // Fix 2.2: Stop pointless back-rank Gold shuffling across competing castle templates
      // when ownKing already has a solid castle (>= 3 Gold/Silvers within Chebyshev <= 2) and no crisis.
      const addedDefCheck =
        ownDefBefore.threatenedRingCount > 0 &&
        analyzeOwnKingDefensiveMap(boardAfter, side, ownKing).unpluggedWeakCount <
          ownDefBefore.unpluggedWeakCount;
      if (!addedDefCheck) {
        delta -= 75;
      }
    }
  }

  return { delta, zeroPurposeBacktrackPen, returningToRecentSamePieceSq };
}

/** §2: 局面危機・飛車頭守り・自陣開きの抑制（挙動不変抽出） */
function evalAutonomyCampCrisis(env: AutonomyEvalEnv, deltaIn: number): number {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = deltaIn;
  // --------------------------------------------------------------------------
  // 2. ENGINE 1: IMMINENT CAMP CRISIS, TEXTBOOK ROOK-HEAD DEFENSE & SELF-OPENING
  // --------------------------------------------------------------------------
  // Exception 1 (Stronger Counter-Forcing): check, mate, Hisshi, tsumero, or safe capture >= GOLD_SILVER_HANG_THRESHOLD elsewhere
  const hasCounterForcingException =
    givesCheck ||
    entry.score >= 12000 ||
    Boolean(entry.createdTsumero) ||
    (move.captured !== null && see >= GOLD_SILVER_HANG_THRESHOLD);

  let handledByRookHeadDefense = false;
  if (activeRookStrikes.length > 0) {
    let bestRookHeadBonus = 0;
    let neglectedRookHeadPenalty = 0;

    for (let si = 0; si < activeRookStrikes.length; si++) {
      const strike = activeRookStrikes[si];
      const capturesStrikingPawn =
        move.captured !== null &&
        move.toRow === strike.pawnRow &&
        move.toCol === strike.pawnCol;
      const capturesBackingRook =
        move.captured !== null &&
        move.toRow === strike.rookRow &&
        move.toCol === strike.pawnCol &&
        see >= 0;
      const blocksBackingRookFile =
        move.toCol === strike.pawnCol &&
        ((opp === 'GOTE' &&
          move.toRow > strike.rookRow &&
          move.toRow < strike.pawnRow) ||
          (opp === 'SENTE' &&
            move.toRow < strike.rookRow &&
            move.toRow > strike.pawnRow));

      if (capturesStrikingPawn && see >= -TINY_SEE_TOLERANCE) {
        handledByRookHeadDefense = true;
        const capBonus =
          move.pieceType === 'P' ? (strike.nearOwnKing ? 95 : 85) : 75;
        if (capBonus > bestRookHeadBonus) bestRookHeadBonus = capBonus;
      } else if (capturesBackingRook) {
        handledByRookHeadDefense = true;
        if (55 > bestRookHeadBonus) bestRookHeadBonus = 55;
      } else if (
        blocksBackingRookFile &&
        see >= -CAP_PAWN &&
        movedSeeLoss < MINOR_KL_HANG_THRESHOLD
      ) {
        handledByRookHeadDefense = true;
        if (45 > bestRookHeadBonus) bestRookHeadBonus = 45;
      } else if (!hasCounterForcingException) {
        const defsAfter = countSquareDefenders(
          boardAfter,
          strike.defenseRow,
          strike.pawnCol,
          side,
        );
        const desertedDefenseSquare =
          defsAfter < strike.defenseSquareFriendlyDefenders;
        const reinforcedDefenseSquare =
          defsAfter > strike.defenseSquareFriendlyDefenders;
        if (desertedDefenseSquare || !reinforcedDefenseSquare) {
          neglectedRookHeadPenalty = Math.min(neglectedRookHeadPenalty, -75);
        }
      }
    }

    if (bestRookHeadBonus > 0) {
      delta += bestRookHeadBonus;
    } else if (neglectedRookHeadPenalty < 0) {
      delta += neglectedRookHeadPenalty;
    }
  }

  // Sharpen #1: General imminent 1-ply promotion crisis on King flank OR ANY Rook-backed file
  // (e.g. `70. △２六歩 → 72. △２七歩成` when `▲同歩` is unavailable or `２七` is empty/undefended!)
  if (
    !handledByRookHeadDefense &&
    activeRookStrikes.length === 0 &&
    (crisisBefore.hasKingFlankPromotionCrisis ||
      crisisBefore.hasKingFlankMajorEntryCrisis ||
      crisisBefore.hasRookBackedCampBreakCrisis ||
      crisisBefore.hasEnemyCloseGeneralThreat)
  ) {
    const crisisAfter = detectImminentCampCrisis(boardAfter, side, handsAfter);
    const hadFlankCrisis =
      crisisBefore.hasKingFlankPromotionCrisis ||
      crisisBefore.hasKingFlankMajorEntryCrisis ||
      crisisBefore.hasEnemyCloseGeneralThreat;
    const resolvedFlankPromo =
      !(
        crisisBefore.hasKingFlankPromotionCrisis ||
        crisisBefore.hasKingFlankMajorEntryCrisis
      ) ||
      (!crisisAfter.hasKingFlankPromotionCrisis &&
        !crisisAfter.hasKingFlankMajorEntryCrisis);
    const resolvedCloseGeneral =
      !crisisBefore.hasEnemyCloseGeneralThreat ||
      !crisisAfter.hasEnemyCloseGeneralThreat;
    const resolvedRookBreak =
      !crisisBefore.hasRookBackedCampBreakCrisis ||
      !crisisAfter.hasRookBackedCampBreakCrisis;
    let reinforcedUndefendedRookBreakTarget = false;
    if (!resolvedRookBreak && crisisBefore.rookHeadStrikes.length > 0) {
      for (let si = 0; si < crisisBefore.rookHeadStrikes.length; si++) {
        const stBreak = crisisBefore.rookHeadStrikes[si];
        if (
          stBreak.hasOwnPawnOnDefenseSquare &&
          stBreak.defenseSquareFriendlyDefenders === 0 &&
          countSquareDefenders(
            boardAfter,
            stBreak.defenseRow,
            stBreak.pawnCol,
            side,
          ) >= 1
        ) {
          reinforcedUndefendedRookBreakTarget = true;
          break;
        }
      }
    }
    const resolvedAll =
      resolvedFlankPromo &&
      resolvedCloseGeneral &&
      (resolvedRookBreak || reinforcedUndefendedRookBreakTarget);
    if (
      resolvedAll &&
      see >= -TINY_SEE_TOLERANCE &&
      movedSeeLoss < MINOR_KL_HANG_THRESHOLD
    ) {
      delta += hadFlankCrisis ? 55 : 50;
    } else if (!resolvedAll && !hasCounterForcingException) {
      delta -= hadFlankCrisis ? 65 : 60;
    }
  }

  // Unified Self-Opening Prevention & Blocked-Lance Middlegame Discipline (pruned in purified endgame!)
  if (!isEndgamePurified && !entry.createdTsumero && !givesCheck) {
    const selfOpenPen = evaluateSelfOpeningCampCrisisPenalty(
      boardBefore,
      boardAfter,
      state.hands,
      move,
      side,
      ownKing,
      rootPhase,
      crisisBefore,
      inCheckNow,
    );
    if (selfOpenPen < 0) {
      delta += selfOpenPen;
    }
  }

  // Blocked-Lance penalty is scored once inside `evaluatePieceEffectiveWork` during search.

  return delta;
}

/** §3: 全戦型共通の基本手筋評価（挙動不変抽出） */
function evalAutonomyTextbookTesuji(
  env: AutonomyEvalEnv,
  deltaIn: number,
  zeroPurposeBacktrackPen: number,
): { delta: number; tesuji: UniversalTesujiResult } {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = deltaIn;
  // --------------------------------------------------------------------------
  // 3. ENGINE 2: UNIVERSAL TEXTBOOK FUNDAMENTAL TESUJI (`全戦型共通の攻守基本手筋`)
  //    (Audit Fix ③: Friendly Major slider-line obstruction is now evaluated directly
  //     inside alpha-beta search leaves via `evaluatePieceEffectiveWork`!)
  // --------------------------------------------------------------------------
  const tesuji = evaluateUniversalTextbookTesuji(
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ownKing,
    oppKing,
    ownDefBefore,
    see,
    movedSeeLoss,
  );
  if (tesuji.bonus > 0 && zeroPurposeBacktrackPen === 0) {
    delta += tesuji.bonus;
  }

  return { delta, tesuji };
}

/** §4: 4目的の駒打ち検証と大駒打ち規律（挙動不変抽出） */
function evalAutonomyDropPurpose(
  env: AutonomyEvalEnv,
  deltaIn: number,
  zeroPurposeBacktrackPen: number,
  tesuji: UniversalTesujiResult,
): number {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = deltaIn;
  // --------------------------------------------------------------------------
  // 4. UNIFIED 4-PURPOSE DROP VERIFICATION (respecting Engine 2 textbook tesuji & Path B Nyugyoku!)
  // --------------------------------------------------------------------------
  const isSafeNyugyokuCampDrop = Boolean(
    isNyugyokuPath &&
      move.isDrop &&
      isInPromotionZone(move.toRow, side) &&
      nyuProgressBefore.piecesInEnemyCamp < 10 &&
      see >= 0 &&
      movedSeeLoss < FREE_PAWN_SEE_THRESHOLD,
  );
  if (move.isDrop && !entry.createdTsumero) {
    const isTextbookDropExempt =
      tesuji.isTarefu ||
      tesuji.isFork ||
      tesuji.isTataki ||
      tesuji.isSokofuOrIntercept ||
      isSafeNyugyokuCampDrop;

    if (!isTextbookDropExempt) {
      if (move.pieceType === 'N') {
        if (
          !hasGenuineKnightDropPurpose(boardBefore, move, side, ownKing, oppKing)
        ) {
          delta -= 95;
        }
      } else if (
        move.pieceType === 'G' ||
        move.pieceType === 'S' ||
        move.pieceType === 'L'
      ) {
        if (
          !hasGenuinePreciousDropPurpose(
            boardBefore,
            move,
            side,
            ownKing,
            oppKing,
            rootPhase,
          )
        ) {
          delta -= 115;
        }
      } else if (move.pieceType === 'P') {
        const pawnDropPen = evaluatePawnDropPurposePenalty(
          boardBefore,
          state.hands,
          move,
          side,
          ownKing,
          oppKing,
          ownDefBefore,
          directive.mode === 'defend',
          true,
        );
        if (pawnDropPen < 0) {
          delta += pawnDropPen;
        }
      }
    }
    // （Phase B-4b-2: 金銀とと金直交換の静的減点は A/B 実測で悪化なしのため探索判断へ統合削除）
  }

  // （Phase B: Group ①.5 隅角打ペナルティは eval.ts 側へ一本化済み・10局実測で1回/師範0回）
  // （Phase B-4b-2: 遠方大駒打の事後静的減点は A/B 実測で悪化なしのため削除し、玉周辺大駒打ち加点のみ維持）
  if (
    move.isDrop &&
    (move.pieceType === 'R' || move.pieceType === 'B') &&
    oppKing !== null &&
    distOpp <= 4
  ) {
    const majorRingHits = countMajorKingRingControl(
      boardAfter,
      move.toRow,
      move.toCol,
      move.pieceType,
      false,
      oppKing,
    );
    if (
      majorRingHits > 0 &&
      see >= 0 &&
      movedSeeLoss < MINOR_KL_HANG_THRESHOLD &&
      zeroPurposeBacktrackPen === 0
    ) {
      // 相手玉 8 近傍へ効く安全な大駒打ちへの加点（+35）
      delta += 35;
    }
  }

  return delta;
}

/** §5: 玉安全・囲い要石・守り離脱の評価（挙動不変抽出） */
function evalAutonomyKingSafety(
  env: AutonomyEvalEnv,
  deltaIn: number,
  zeroPurposeBacktrackPen: number,
  returningToRecentSamePieceSq: boolean,
  tesuji: UniversalTesujiResult,
): number {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = deltaIn;
  // --------------------------------------------------------------------------
  // 5. KING SAFETY, UNIVERSAL CASTLE-KEYSTONE PRESERVATION & DEFENDER DESERTION
  // --------------------------------------------------------------------------
  // Pruning ②: Unified Castled-King Keystone Preservation (opening/middlegame only; pruned in purified endgame!)
  if (
    !isEndgamePurified &&
    ownKing !== null &&
    !move.isDrop &&
    !entry.createdTsumero &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined &&
    fromPieceBefore &&
    fromPieceBefore.side === side &&
    (fromPieceBefore.type === 'S' ||
      fromPieceBefore.type === 'G' ||
      (fromPieceBefore.promoted &&
        fromPieceBefore.type !== 'R' &&
        fromPieceBefore.type !== 'B'))
  ) {
    const isAnagumaKeystoneMove = Boolean(
      anagumaKeystoneBefore !== null &&
        move.fromRow === anagumaKeystoneBefore[0] &&
        move.fromCol === anagumaKeystoneBefore[1],
    );
    const capturesMajorThreat = Boolean(
      move.captured &&
        (move.captured.type === 'R' ||
          move.captured.type === 'B' ||
          move.captured.promoted ||
          getBoardValue(move.captured.type, move.captured.promoted) >=
            getBoardValue('S', false)),
    );
    if (
      isAnagumaKeystoneMove &&
      !capturesMajorThreat &&
      !givesCheck &&
      countAdjacentWallGuards(boardAfter, side, ownKing) < 2
    ) {
      delta -= 105;
    } else if (
      !isAnagumaKeystoneMove &&
      (directive.mode === 'fortify' || directive.mode === 'breakthrough') &&
      !move.captured &&
      !givesCheck &&
      isCastledKing(side, ownKing)
    ) {
      const fromDistKey = Math.max(
        Math.abs(move.fromRow - ownKing[0]),
        Math.abs(move.fromCol - ownKing[1]),
      );
      const toDistKey = Math.max(
        Math.abs(move.toRow - ownKing[0]),
        Math.abs(move.toCol - ownKing[1]),
      );
      const escapingKeyThreat =
        computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;
      if (fromDistKey === 1 && toDistKey >= 2 && !escapingKeyThreat) {
        const adjAfterKey = countAdjacentKingGuardsSimple(
          boardAfter,
          ownKing,
          side,
        );
        const castleAfterKey =
          castleBefore !== null ? detectCastleFormation(boardAfter, side) : null;
        const brokeCastle = castleBefore !== null && castleAfterKey === null;
        const pulledBackward = toRel > fromRel && distOpp >= 4;
        if (adjAfterKey < adjGuardsBefore && (adjAfterKey <= 1 || brokeCastle)) {
          delta -= 90;
        } else if (adjAfterKey < adjGuardsBefore && pulledBackward) {
          delta -= 78;
        }
      }
    }
  }

  if (move.pieceType === 'K' && !move.captured) {
    const backRowK = side === 'SENTE' ? 8 : 0;
    const lanceRowK = side === 'SENTE' ? 7 : 1;
    const tuckColK =
      anagumaLanceCol === 0 ? 1 : anagumaLanceCol === 8 ? 7 : -1;

    // Midfield King-wandering (`relRow <= 4`) and Anaguma corner-Lance tuck are already
    // scored ONCE symmetrically inside `evaluatePosition`; keep only a light opening discipline nudge.
    if (!isEndgamePurified && rootPhase < 0.72) {
      if (!inBackRankCrisisBefore) {
        if (fromRel >= 7 && toRel <= 6) {
          delta -= 45;
        } else if (fromRel <= 6 && toRel <= 6) {
          delta -= toRel < fromRel ? 45 : 32;
        }
      } else if (
        !returningToRecentSamePieceSq &&
        fromRel <= 6 &&
        toRel >= 7
      ) {
        delta += 16;
      }
      if (
        anagumaLanceCol !== -1 &&
        !returningToRecentSamePieceSq &&
        !isTuckedAnagumaBefore &&
        move.toRow === backRowK &&
        move.toCol === anagumaLanceCol
      ) {
        delta += 16;
      } else if (
        !inBackRankCrisisBefore &&
        !returningToRecentSamePieceSq &&
        fromRel <= 6 &&
        toRel >= 7 &&
        tuckColK !== -1
      ) {
        delta += 16;
      }
    }

    if (!isEndgamePurified && ownKing !== null && zeroPurposeBacktrackPen === 0 && fromRel >= 7) {
      const afterDefK = analyzeOwnKingDefensiveMap(boardAfter, side, [
        move.toRow,
        move.toCol,
      ]);
      const isCornerKingBefore =
        ownKing[0] === backRowK && (ownKing[1] === 0 || ownKing[1] === 8);
      const frontCornerLance =
        isCornerKingBefore &&
        boardBefore[lanceRowK]?.[ownKing[1]]?.side === side &&
        boardBefore[lanceRowK]?.[ownKing[1]]?.type === 'L';
      const effectiveAdjGuardsBefore =
        adjGuardsBefore + (frontCornerLance ? 1 : 0);

      const isOverloadCrisisBefore =
        ownDefBefore.unpluggedWeakCount >= 2 ||
        (ownDefBefore.unpluggedWeakCount >= 1 &&
          ownDefBefore.enemyStrongWithin2 >= 2) ||
        ownDefBefore.enemyStrongWithin2 >= 2;
      const escapesOverload =
        isOverloadCrisisBefore &&
        (afterDefK.unpluggedWeakCount < ownDefBefore.unpluggedWeakCount ||
          afterDefK.threatenedRingCount < ownDefBefore.threatenedRingCount ||
          (ownDefBefore.enemyStrongWithin2 > 0 &&
            Math.hypot(
              move.toRow - ownDefBefore.enemyCentroidR,
              move.toCol - ownDefBefore.enemyCentroidC,
            ) >
              Math.hypot(
                ownKing[0] - ownDefBefore.enemyCentroidR,
                ownKing[1] - ownDefBefore.enemyCentroidC,
              ) +
                0.45));

      if (isTuckedAnagumaBefore && !escapesOverload) {
        delta -= 72;
      } else if (
        isCornerKingBefore &&
        !escapesOverload &&
        ownDefBefore.threatenedRingCount === 0 &&
        effectiveAdjGuardsBefore >= 1
      ) {
        delta -= 65;
      } else if (
        toRel >= 7 &&
        !escapesOverload &&
        (effectiveAdjGuardsBefore >= 2 ||
          (ownDefBefore.threatenedRingCount === 0 && hasRecentKingMovement) ||
          (intrudingMajorsBefore.length > 0 &&
            afterDefK.threatenedRingCount >= ownDefBefore.threatenedRingCount &&
            afterDefK.unpluggedWeakCount >= ownDefBefore.unpluggedWeakCount))
      ) {
        const castleAfterK = detectCastleFormation(boardAfter, side);
        const ownKingRelRow = side === 'SENTE' ? ownKing[0] : 8 - ownKing[0];
        const ownKingRelCol = side === 'SENTE' ? ownKing[1] : 8 - ownKing[1];
        const isStartingCenterKing =
          ownKingRelRow === 8 && ownKingRelCol === 4;
        const isCastlingFlankStepFromHome = (() => {
          if (
            !isStartingCenterKing ||
            hasRecentKingMovement ||
            toRel < 7 ||
            move.toCol === ownKing[1]
          ) {
            return false;
          }
          if (isSquareAttackedBy(boardAfter, move.toRow, move.toCol, opp)) {
            return false;
          }
          const toColDir = Math.sign(move.toCol - ownKing[1]);
          const adjClashCol = move.toCol + toColDir;
          const oppFwd = opp === 'SENTE' ? -1 : 1;
          for (let r = 0; r < 9; r++) {
            const ep = boardBefore[r][move.toCol];
            if (ep && ep.side === opp && ep.type === 'R') {
              if (!hasOwnPawnOnCol(boardBefore, move.toCol, side)) {
                return false;
              }
              for (let pr = 1; pr < 8; pr++) {
                const sp = boardBefore[pr][move.toCol];
                if (
                  sp &&
                  sp.side === opp &&
                  sp.type === 'P' &&
                  !sp.promoted &&
                  boardBefore[pr + oppFwd]?.[move.toCol]?.side === side &&
                  boardBefore[pr + oppFwd]?.[move.toCol]?.type === 'P' &&
                  !boardBefore[pr + oppFwd]?.[move.toCol]?.promoted
                ) {
                  return false;
                }
              }
            }
            if (inBounds(r, adjClashCol)) {
              const epAdj = boardBefore[r][adjClashCol];
              if (
                epAdj &&
                epAdj.side === opp &&
                epAdj.type === 'R' &&
                !hasOwnPawnOnCol(boardBefore, adjClashCol, side)
              ) {
                return false;
              }
            }
          }
          return true;
        })();
        const stepsTowardAnaguma =
          anagumaLanceCol !== -1 &&
          Math.abs(move.toCol - anagumaLanceCol) <
            Math.abs(ownKing[1] - anagumaLanceCol);
        const strictlyCompletesCastle =
          (castleBefore === null && castleAfterK !== null) ||
          (stepsTowardAnaguma && !isCornerKingBefore) ||
          isCastlingFlankStepFromHome ||
          (Math.abs(ownKing[1] - 4) <= 1 &&
            (move.toCol <= 2 || move.toCol >= 6) &&
            countAdjacentKingGuardsSimple(
              boardAfter,
              [move.toRow, move.toCol],
              side,
            ) >= adjGuardsBefore);
        if (!strictlyCompletesCastle) {
          delta -= isCornerKingBefore
            ? 70
            : hasRecentKingMovement
              ? 75
              : 62;
        }
      }
    }
  }

  // Defensive Crisis Discipline (`'defend'` mode — includes 1-ply promotion crises!)
  if (directive.mode === 'defend' && ownKing !== null && !entry.createdTsumero) {
    const [okr, okc] = ownKing;
    const toDistOwnDef = Math.max(
      Math.abs(move.toRow - okr),
      Math.abs(move.toCol - okc),
    );
    const fromDistOwnDef =
      !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
        ? Math.max(Math.abs(move.fromRow - okr), Math.abs(move.fromCol - okc))
        : 9;

    // 5a. Defender Desertion Penalty (`54. △６三銀` / `35. ▲６五銀`!)
    const isCastledDefenderPiece = Boolean(
      !move.isDrop &&
        fromPieceBefore &&
        (fromPieceBefore.type === 'G' ||
          fromPieceBefore.type === 'S' ||
          (fromPieceBefore.promoted &&
            fromPieceBefore.type !== 'R' &&
            fromPieceBefore.type !== 'B')),
    );
    if (
      isCastledDefenderPiece &&
      fromDistOwnDef <= 2 &&
      toDistOwnDef > fromDistOwnDef &&
      !givesCheck
    ) {
      const capturesAttackerNearKing = Boolean(
        move.captured &&
          (toDistOwnDef <= 3 ||
            move.captured.type === 'R' ||
            move.captured.type === 'B'),
      );
      if (!capturesAttackerNearKing) {
        delta -= toDistOwnDef >= 3 ? 105 : 85;
      }
    }

    // 5b. Irrelevant Opposite-Wing Quiet Move OR Distant Promoted Small-Piece Pickup Drag
    //     (`30. △７一銀` / `162. △４八金打 [二手すき] → 163. ▲６二成桂`)
    const isDistantPromotedSmallCapInCrisis = Boolean(
      hasVerifiedCrisis &&
        move.captured &&
        isPromotedSmallPiece(move.captured) &&
        toDistOwnDef >= 3 &&
        distOpp >= 3,
    );
    const isDistantLowValueCapInCrisis = Boolean(
      hasVerifiedCrisis &&
        move.captured &&
        !move.captured.promoted &&
        (move.captured.type === 'P' ||
          move.captured.type === 'L' ||
          move.captured.type === 'N') &&
        toDistOwnDef >= 3 &&
        distOpp >= 3,
    );
    if (
      !move.isDrop &&
      (!move.captured ||
        isDistantPromotedSmallCapInCrisis ||
        isDistantLowValueCapInCrisis) &&
      !move.promote &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      (Math.abs(move.toCol - okc) >= 4 ||
        isDistantPromotedSmallCapInCrisis ||
        isDistantLowValueCapInCrisis) &&
      (toDistOwnDef > fromDistOwnDef ||
        isDistantPromotedSmallCapInCrisis ||
        isDistantLowValueCapInCrisis) &&
      distOpp > 2 &&
      !givesCheck
    ) {
      const escapingOwnThreat =
        computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;
      if (!escapingOwnThreat) {
        const attacksOppRing =
          oppKing !== null &&
          countPieceKingRingAttacks(
            boardAfter,
            move.toRow,
            move.toCol,
            move.pieceType,
            Boolean(fromPieceBefore?.promoted),
            side,
            oppKing,
          ) > 0;
        const blocksThreatToOwnKing =
          evaluateLineBlockDrop(
            boardBefore,
            move.toRow,
            move.toCol,
            side,
            ownKing,
          ) >= 72;
        let challengesNearThreat = false;
        for (let im = 0; im < intrudingMajorsBefore.length; im++) {
          if (
            isPieceAtSquareAttackingTarget(
              boardAfter,
              move.toRow,
              move.toCol,
              intrudingMajorsBefore[im][0],
              intrudingMajorsBefore[im][1],
            )
          ) {
            challengesNearThreat = true;
            break;
          }
        }
        if (!challengesNearThreat) {
          for (let ci = 0; ci < closeEnemyInfiltratorsDef.length; ci++) {
            if (
              isPieceAtSquareAttackingTarget(
                boardAfter,
                move.toRow,
                move.toCol,
                closeEnemyInfiltratorsDef[ci][0],
                closeEnemyInfiltratorsDef[ci][1],
              )
            ) {
              challengesNearThreat = true;
              break;
            }
          }
        }
        if (!attacksOppRing && !blocksThreatToOwnKing && !challengesNearThreat) {
          const colDistOwn = Math.abs(move.toCol - okc);
          delta -= colDistOwn >= 6 ? 65 : colDistOwn === 5 ? 55 : 48;
        }
      }
    }

    // 5c. Active Defense, Intruder Eviction & Open-Rook-File Blocking Pawn Drop (`▲８七歩打` / `△２三歩打`)
    let defActiveBonus = 0;
    if (see >= -TINY_SEE_TOLERANCE) {
      const isSafeOrEvenTrade =
        movedSeeLoss < MINOR_KL_HANG_THRESHOLD ||
        countSquareDefenders(boardAfter, move.toRow, move.toCol, side) >= 1;

      if (
        !tesuji.isSokofuOrIntercept &&
        move.isDrop &&
        move.pieceType === 'P' &&
        openEnemyRookColsDef.has(move.toCol) &&
        toDistOwnDef <= 3 &&
        toRel >= 5 &&
        movedSeeLoss < MINOR_KL_HANG_THRESHOLD
      ) {
        defActiveBonus = Math.max(defActiveBonus, 48);
      }

      if (closeEnemyInfiltratorsDef.length > 0 && isSafeOrEvenTrade) {
        for (let ci = 0; ci < closeEnemyInfiltratorsDef.length; ci++) {
          const [ir, ic] = closeEnemyInfiltratorsDef[ci];
          if (move.toRow === ir && move.toCol === ic && move.captured) {
            defActiveBonus = Math.max(defActiveBonus, 54);
            break;
          }
          if (
            move.pieceType !== 'K' &&
            isPieceAtSquareAttackingTarget(
              boardAfter,
              move.toRow,
              move.toCol,
              ir,
              ic,
            )
          ) {
            defActiveBonus = Math.max(defActiveBonus, 44);
          }
        }
      }

      if (
        threatenedKingColsDef.has(move.toCol) &&
        toDistOwnDef <= 2 &&
        movedSeeLoss < MINOR_KL_HANG_THRESHOLD &&
        (move.pieceType === 'G' ||
          move.pieceType === 'S' ||
          (fromPieceBefore?.promoted &&
            fromPieceBefore.type !== 'R' &&
            fromPieceBefore.type !== 'B')) &&
        (move.isDrop || toDistOwnDef <= fromDistOwnDef)
      ) {
        defActiveBonus = Math.max(
          defActiveBonus,
          openEnemyRookColsDef.has(move.toCol) ||
            closeEnemyInfiltratorsDef.length > 0
            ? 44
            : 36,
        );
      }

      if (
        move.pieceType === 'B' ||
        move.pieceType === 'R' ||
        move.pieceType === 'G' ||
        move.pieceType === 'S' ||
        (fromPieceBefore?.promoted && fromPieceBefore.type !== 'K')
      ) {
        let challengesIntruder = false;
        let challengesPromotedIntruder = false;
        if (intrudingMajorsBefore.length > 0 && isSafeOrEvenTrade) {
          for (let im = 0; im < intrudingMajorsBefore.length; im++) {
            const [ir, ic] = intrudingMajorsBefore[im];
            if (move.toRow === ir && move.toCol === ic && move.captured) {
              challengesIntruder = true;
              challengesPromotedIntruder = Boolean(move.captured.promoted);
              break;
            }
            if (
              isPieceAtSquareAttackingTarget(
                boardAfter,
                move.toRow,
                move.toCol,
                ir,
                ic,
              )
            ) {
              challengesIntruder = true;
              if (boardBefore[ir]?.[ic]?.promoted) {
                challengesPromotedIntruder = true;
              }
            }
          }
        }
        if (challengesIntruder) {
          defActiveBonus = Math.max(
            defActiveBonus,
            challengesPromotedIntruder ? 56 : 46,
          );
        }

        if (movedSeeLoss < MINOR_KL_HANG_THRESHOLD) {
          const afterDefMap = analyzeOwnKingDefensiveMap(
            boardAfter,
            side,
            ownKing,
          );
          const fixedUnplugged =
            afterDefMap.unpluggedWeakCount < ownDefBefore.unpluggedWeakCount;
          const addedRingPlug =
            afterDefMap.pluggedThreatCount > ownDefBefore.pluggedThreatCount ||
            afterDefMap.doubleGuardedThreatCount >
              ownDefBefore.doubleGuardedThreatCount;

          let addedVitalCover = false;
          if (!fixedUnplugged && !addedRingPlug) {
            for (let dr = -1; dr <= 1 && !addedVitalCover; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (dr === 0 && dc === 0) continue;
                const rr = okr + dr;
                const cc = okc + dc;
                if (!inBounds(rr, cc)) continue;
                const defBeforeSq = countSquareDefenders(
                  boardBefore,
                  rr,
                  cc,
                  side,
                  okr,
                  okc,
                );
                const defAfterSq = countSquareDefenders(
                  boardAfter,
                  rr,
                  cc,
                  side,
                  okr,
                  okc,
                );
                if (
                  defAfterSq > defBeforeSq &&
                  (isSquareAttackedBy(boardBefore, rr, cc, opp) ||
                    defBeforeSq < 2)
                ) {
                  addedVitalCover = true;
                  break;
                }
              }
            }
          }
          if (fixedUnplugged) {
            defActiveBonus = Math.max(defActiveBonus, 46);
          } else if (addedRingPlug || addedVitalCover) {
            defActiveBonus = Math.max(defActiveBonus, 36);
          }
        }
      }
    }

    if (defActiveBonus > 0) {
      delta += defActiveBonus;
    }
  }

  return delta;
}

/** §6: 突破・終盤収束・駒参加の評価（挙動不変抽出） */
function evalAutonomyEndgameEngagement(
  env: AutonomyEvalEnv,
  deltaIn: number,
  zeroPurposeBacktrackPen: number,
): number {
  const {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  } = env;
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;
  let delta = deltaIn;
  // --------------------------------------------------------------------------
  // 6. 局面に応じた突破・終盤収束・駒参加の評価
  // （Phase B-4b-3: 敵陣1段目銀不成 -65 および端角警告 -28..-42 の事後減点は A/B 実測に基づき削除）
  // --------------------------------------------------------------------------

  // Opening / Middlegame Breakthrough & Development Heuristics (pruned cleanly in purified endgame!)
  const isHorizontalUnpromotedRookSwing = Boolean(
    !isEndgamePurified &&
      !move.isDrop &&
      move.pieceType === 'R' &&
      !fromPieceBefore?.promoted &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      move.fromRow === move.toRow &&
      move.fromCol !== move.toCol,
  );
  const rookSwingToOpenOrBreakReady = isHorizontalUnpromotedRookSwing
    ? isRookFileOpenOrBreakReady(
        boardAfter,
        move.toRow,
        move.toCol,
        side,
        oppKing,
      )
    : false;
  const isClosedEdgeRookSwing = Boolean(
    isHorizontalUnpromotedRookSwing &&
      !move.captured &&
      !givesCheck &&
      (move.toCol === 0 || move.toCol === 8) &&
      !rookSwingToOpenOrBreakReady,
  );
  const isSelfBlockedEdgeBishop =
    !isEndgamePurified &&
    move.pieceType === 'B' &&
    !move.promote &&
    !fromPieceBefore?.promoted &&
    isEdgeBishopForwardSelfBlocked(boardAfter, move.toRow, move.toCol, side);
  let isRookBreak = false;

  if (!isEndgamePurified) {
    const infilBonus = infiltratedFollowThroughBonusByKey.get(mKey) ?? 0;
    if (infilBonus > 0) {
      delta += infilBonus;
    } else if (
      infiltratedBack2SilverSquares.size > 0 &&
      directive.mode !== 'defend' &&
      !entry.createdTsumero &&
      !givesCheck &&
      !(move.captured !== null && see >= FREE_PAWN_SEE_THRESHOLD)
    ) {
      const movesInfiltratedSilver =
        !move.isDrop &&
        move.fromRow !== undefined &&
        move.fromCol !== undefined &&
        infiltratedBack2SilverSquares.has(move.fromRow * 9 + move.fromCol);
      const rescuingOwnPiece =
        !move.isDrop &&
        move.fromRow !== undefined &&
        move.fromCol !== undefined &&
        computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
          FREE_PAWN_SEE_THRESHOLD;
      if (!movesInfiltratedSilver && !rescuingOwnPiece) {
        delta -= 20;
      }
    }

    // Closed-file edge-Rook swing penalty is scored once inside `evaluatePieceEffectiveWork`.

    if (sleepingInitialRook !== null && !move.isDrop && see >= 0) {
      if (
        move.pieceType === 'R' &&
        move.fromRow === sleepingInitialRook.row &&
        move.fromCol === sleepingInitialRook.col &&
        move.toRow === sleepingInitialRook.row &&
        move.toCol !== sleepingInitialRook.col &&
        oppKing !== null
      ) {
        if (
          rookSwingToOpenOrBreakReady &&
          movedSeeLoss < MINOR_KL_HANG_THRESHOLD
        ) {
          const movesTowardEnemyKing =
            Math.abs(move.toCol - oppKing[1]) <
            Math.abs(sleepingInitialRook.col - oppKing[1]);
          if (onTargetCol || move.toCol === oppKing[1] || movesTowardEnemyKing) {
            delta += 55;
          } else {
            delta += 36;
          }
        }
      } else if (
        move.pieceType === 'P' &&
        move.fromRow === sleepingInitialRook.pawnRow &&
        move.fromCol === sleepingInitialRook.col &&
        move.toCol === sleepingInitialRook.col &&
        movedSeeLoss < FREE_PAWN_SEE_THRESHOLD
      ) {
        delta += 38;
      }
    }

    if (openFileRooks.length > 0 && !move.isDrop) {
      let openFileDelta = 0;
      for (let oi = 0; oi < openFileRooks.length; oi++) {
        const or = openFileRooks[oi];
        if (
          move.pieceType === 'R' &&
          move.fromRow === or.row &&
          move.fromCol === or.col &&
          move.toCol === or.col
        ) {
          if (
            toRel < fromRel &&
            toRel <= 5 &&
            see >= 0 &&
            movedSeeLoss < MINOR_KL_HANG_THRESHOLD
          ) {
            openFileDelta = Math.max(
              openFileDelta,
              move.captured !== null || toRel <= 3 ? 65 : 50,
            );
          } else if (
            toRel === 8 &&
            toRel > fromRel &&
            !move.captured &&
            computeEnhancedStandingSee(boardBefore, or.row, or.col) <
              FREE_PAWN_SEE_THRESHOLD
          ) {
            openFileDelta = Math.min(openFileDelta, -40);
          }
        } else if (
          (move.pieceType === 'N' ||
            move.pieceType === 'S' ||
            move.pieceType === 'B') &&
          see >= 0 &&
          movedSeeLoss < MINOR_KL_HANG_THRESHOLD
        ) {
          const breakR1 = side === 'SENTE' ? 3 : 5;
          if (
            isPieceAtSquareAttackingTarget(
              boardAfter,
              move.toRow,
              move.toCol,
              breakR1,
              or.col,
            ) ||
            isPieceAtSquareAttackingTarget(
              boardAfter,
              move.toRow,
              move.toCol,
              4,
              or.col,
            )
          ) {
            openFileDelta = Math.max(openFileDelta, 45);
          }
        }
      }
      if (openFileDelta !== 0) delta += openFileDelta;
    }

    isRookBreak =
      directive.mode !== 'defend' &&
      (isAttackDirective || adjGuardsBefore >= 2) &&
      isRookFilePawnBreakMove(boardBefore, move, side, oppKing);

    if (isRookBreak) {
      const onPriorityBreakCol =
        onTargetCol || (oppKing !== null && oppKing[1] === move.toCol);
      delta += onPriorityBreakCol ? 68 : 56;
    }

    if (
      !move.isDrop &&
      !move.captured &&
      !move.promote &&
      move.pieceType === 'R' &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      move.fromCol === move.toCol &&
      move.fromRow !== move.toRow &&
      fromPieceBefore &&
      !fromPieceBefore.promoted &&
      !givesCheck
    ) {
      const escapingRookThreat =
        computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;
      if (
        !escapingRookThreat &&
        hasBlockingOwnPawnAheadOnCol(boardAfter, move.toRow, move.toCol, side) &&
        !hasHorizontalRookPurpose(
          boardAfter,
          move.toRow,
          move.toCol,
          side,
          ownKing,
          ownDefBefore,
        )
      ) {
        const recentVertCount = countRecentClosedFileVerticalRookMoves(
          state,
          side,
          move.toCol,
          options,
        );
        const retreatingOnClosedFile = toRel > fromRel;
        const hasBreakRightNow = safeRookBreakCols.has(move.toCol);
        if (recentVertCount >= 2) delta -= 120;
        else if (recentVertCount >= 1) delta -= retreatingOnClosedFile ? 95 : 80;
        else if (retreatingOnClosedFile) delta -= hasBreakRightNow ? 75 : 65;
        else if (hasBreakRightNow) delta -= 55;
      }
    }

    if (
      sleepingBishop !== null &&
      !isSelfBlockedEdgeBishop &&
      see >= -TINY_SEE_TOLERANCE
    ) {
      if (
        !move.isDrop &&
        move.pieceType === 'B' &&
        move.fromRow === sleepingBishop.row &&
        move.fromCol === sleepingBishop.col &&
        see >= 0 &&
        movedSeeLoss < MINOR_KL_HANG_THRESHOLD
      ) {
        const afterFwd = countBishopActiveForwardTargets(
          boardAfter,
          move.toRow,
          move.toCol,
          side,
        );
        const aimsTargetAfter =
          onTargetCol ||
          bishopDiagonalAimStrength(
            boardAfter,
            move.toRow,
            move.toCol,
            focusR,
            focusC,
          ) > 0 ||
          (oppKing !== null &&
            majorGuardsKingVicinity(
              boardAfter,
              move.toRow,
              move.toCol,
              oppKing,
              DIAG_DIRS,
            ));
        if (sleepingBishop.blocksAnagumaTuck || afterFwd >= 3 || aimsTargetAfter) {
          delta += sleepingBishop.blocksAnagumaTuck
            ? 38
            : aimsTargetAfter
              ? 34
              : 28;
        }
      } else if (
        !move.isDrop &&
        move.fromRow !== undefined &&
        move.fromCol !== undefined &&
        Math.abs(move.fromRow - sleepingBishop.row) ===
          Math.abs(move.fromCol - sleepingBishop.col)
      ) {
        const afterFwd = countBishopActiveForwardTargets(
          boardAfter,
          sleepingBishop.row,
          sleepingBishop.col,
          side,
        );
        if (
          afterFwd >= sleepingBishop.fwdTargets + 2 &&
          computeEnhancedStandingSee(
            boardAfter,
            sleepingBishop.row,
            sleepingBishop.col,
          ) < MINOR_KL_HANG_THRESHOLD
        ) {
          delta += 24;
        }
      }
    }
  }

  // Phase-Aligned Breakthrough / Pure 2-Path Endgame Convergence (`相手玉収束` OR `入玉勝利完成`)
  if (directive.mode === 'breakthrough' && !isEndgamePurified) {
    if (move.promote && see >= 0) {
      if (move.pieceType === 'R' || move.pieceType === 'B') delta += 42;
      else if (move.pieceType === 'P' || move.pieceType === 'S') delta += 32;
      else if (
        isPieceAutonomyMode &&
        (move.pieceType === 'N' || move.pieceType === 'L')
      )
        delta += 26;
    }
    if (
      !isSelfBlockedEdgeBishop &&
      zeroPurposeBacktrackPen === 0 &&
      see >= 0 &&
      movedSeeLoss < MINOR_KL_HANG_THRESHOLD &&
      (move.pieceType === 'N' ||
        move.pieceType === 'S' ||
        move.pieceType === 'B') &&
      (onTargetCol || distFocus <= 2)
    ) {
      const overOwnKingHeadMove =
        ownKing !== null &&
        Math.abs(move.toCol - ownKing[1]) <= 1 &&
        !onTargetCol;
      if (!overOwnKingHeadMove && (move.isDrop || toRel <= 5)) {
        const breakR = side === 'SENTE' ? 3 : 5;
        if (
          isPieceAtSquareAttackingTarget(
            boardAfter,
            move.toRow,
            move.toCol,
            focusR,
            focusC,
          ) ||
          isPieceAtSquareAttackingTarget(
            boardAfter,
            move.toRow,
            move.toCol,
            breakR,
            tc0,
          ) ||
          isPieceAtSquareAttackingTarget(
            boardAfter,
            move.toRow,
            move.toCol,
            breakR,
            tc1,
          )
        ) {
          delta += 28;
        }
      }
    }
  } else if (isEndgamePurified && oppKing !== null) {
    // Pillar 1 Pure 2-Path Endgame Convergence (`終盤の2択純化`):
    // Path A — Finish Enemy King (`相手玉収束`): shrink safe escapes, seal upper-escape lid,
    // keep Dragons & Horses locked within distance <= 3 of `oppKing`, cut off detours!
    const afterOppRingAO = evaluateKingRingPressure(
      boardAfter,
      oppKing,
      side,
      handsAfter[side],
      1.0,
      1.0,
    );
    const escapeDelta =
      beforeOppRing !== null
        ? beforeOppRing.safeEscapeSquares - afterOppRingAO.safeEscapeSquares
        : 0;
    const ringAttackDelta =
      beforeOppRing !== null
        ? afterOppRingAO.attackedRingSquares - beforeOppRing.attackedRingSquares
        : 0;

    // Path B — Smooth Continuous Official 27-Point Nyugyoku (`入玉推進` — NO `< 22 points` dead zone & pre-entry `relRow === 3`!)
    let advancesNyugyokuGoal = false;
    if (
      nyuLikelihood > 0.08 &&
      entry.score < 12000 &&
      !entry.sharedHisshi &&
      zeroPurposeBacktrackPen === 0 &&
      see >= 0 &&
      movedSeeLoss < FREE_PAWN_SEE_THRESHOLD &&
      !entry.isSeeBlunder
    ) {
      const ownKingAfterPos: [number, number] | null =
        move.pieceType === 'K' ? [move.toRow, move.toCol] : ownKing;
      const nyuAfter = computeNyugyokuProgress(
        boardAfter,
        handsAfter,
        side,
        ownKingAfterPos,
      );
      if (nyuAfter.isKingEntered) {
        const addedCampPiece =
          nyuAfter.piecesInEnemyCamp > nyuProgressBefore.piecesInEnemyCamp &&
          nyuProgressBefore.piecesInEnemyCamp < 10;
        const addedPoints =
          nyuAfter.points > nyuProgressBefore.points &&
          nyuProgressBefore.points < nyuProgressBefore.requiredPoints;
        if (addedCampPiece || addedPoints) {
          advancesNyugyokuGoal = isNyugyokuPath;
          const completesThreshold =
            nyuAfter.piecesInEnemyCamp >= 10 &&
            nyuAfter.points >= nyuAfter.requiredPoints;
          if (completesThreshold) {
            delta += 95;
          } else if (isNyugyokuPath) {
            delta += addedCampPiece ? 65 + (addedPoints ? 15 : 0) : 45;
          } else {
            // Smooth proportional progression even when own King entered with < 22 points!
            delta += Math.round(
              (addedCampPiece ? 28 + (addedPoints ? 10 : 0) : 20) * nyuLikelihood,
            );
          }
        }
      } else if (preEntryNyugyoku && move.pieceType === 'K' && toRel < ownKingRelRowBefore) {
        delta += Math.round(24 * nyuLikelihood);
      }
    }

    if (
      zeroPurposeBacktrackPen === 0 &&
      see >= -TINY_SEE_TOLERANCE &&
      movedSeeLoss < MINOR_KL_HANG_THRESHOLD &&
      !entry.isSeeBlunder
    ) {
      if (escapeDelta > 0) {
        delta += Math.min(80, 32 * escapeDelta);
      } else if (
        ringAttackDelta > 0 &&
        (distOpp <= 3 || move.pieceType === 'R' || move.pieceType === 'B')
      ) {
        delta += Math.min(38, 20 + ringAttackDelta * 8);
      }

      // Axiom 2 (`玉は下段に落とせ・上部脱出封鎖`)
      const upperBeforeAO = countUpperEscapeLidCoverage(
        boardBefore,
        side,
        oppKing,
      );
      const upperAfterAO = countUpperEscapeLidCoverage(
        boardAfter,
        side,
        oppKing,
      );
      const upperLidDelta = upperAfterAO - upperBeforeAO;
      if (upperLidDelta > 0) {
        const oppKingRelRowAO = opp === 'SENTE' ? oppKing[0] : 8 - oppKing[0];
        const offBackRankUrgency = oppKingRelRowAO <= 7 ? 12 : 0;
        delta += Math.min(60, upperLidDelta * 24 + offBackRankUrgency);
      }

      const promotedAfterAO = Boolean(fromPieceBefore?.promoted || move.promote);
      const isMinorDropAO =
        move.isDrop &&
        (move.pieceType === 'G' ||
          move.pieceType === 'S' ||
          move.pieceType === 'N');
      const dropDefendersAO = isMinorDropAO
        ? countSquareDefenders(boardAfter, move.toRow, move.toCol, side)
        : 1;
      const dropAddsPermanentPressure =
        !isMinorDropAO ||
        escapeDelta > 0 ||
        upperLidDelta > 0 ||
        (dropDefendersAO >= 1 &&
          see >= 0 &&
          movedSeeLoss < FREE_PAWN_SEE_THRESHOLD);

      if (
        distOpp <= 2 &&
        dropAddsPermanentPressure &&
        (move.isDrop ||
          promotedAfterAO ||
          move.pieceType === 'R' ||
          move.pieceType === 'B' ||
          move.pieceType === 'G' ||
          move.pieceType === 'S')
      ) {
        delta += distOpp <= 1 ? 28 : 18;
      }
    }

    // Decisive Endgame Finishing Over Aimless Drop-Spam (`king_commander` `'all_out'`):
    // Penalize dropping Gold/Silver/Knight purely to give a single-ply easily-captured or
    // trivially-blocked check/threat without shrinking safe escapes or building supported pressure!
    if (
      move.isDrop &&
      (move.pieceType === 'G' ||
        move.pieceType === 'S' ||
        move.pieceType === 'N') &&
      entry.score < 12000 &&
      !entry.sharedHisshi
    ) {
      const upperBeforeSpam = countUpperEscapeLidCoverage(
        boardBefore,
        side,
        oppKing,
      );
      const upperAfterSpam = countUpperEscapeLidCoverage(
        boardAfter,
        side,
        oppKing,
      );
      const addedLidSpam = upperAfterSpam > upperBeforeSpam;
      const dropSupportCount = countSquareDefenders(
        boardAfter,
        move.toRow,
        move.toCol,
        side,
      );
      const isEasilyCapturedDrop =
        see < 0 || movedSeeLoss >= FREE_PAWN_SEE_THRESHOLD;
      const isTrivialSinglePlyThreat =
        escapeDelta <= 0 &&
        !addedLidSpam &&
        (givesCheck || ringAttackDelta <= 0 || dropSupportCount === 0);

      if (isEasilyCapturedDrop && escapeDelta <= 0) {
        delta -= givesCheck ? 70 : 60;
      } else if (isTrivialSinglePlyThreat) {
        delta -= givesCheck ? 58 : 48;
      }
    }

    const distOwnAO = ownKing
      ? Math.max(
          Math.abs(move.toRow - ownKing[0]),
          Math.abs(move.toCol - ownKing[1]),
        )
      : 9;
    const escapingCaptureAO =
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;

    // Pruning ③a + Axiom 1 (`終盤は駒の損得より速度・龍馬を相手玉から離して小駒を拾うな`):
    // Phase B アブレーションで `他2→他4`・`100.0→106.5手` と決着が鈍化したため維持。
    if (
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      fromPieceBefore &&
      (fromPieceBefore.type === 'R' ||
        (fromPieceBefore.type === 'B' && fromPieceBefore.promoted)) &&
      !givesCheck &&
      entry.score < 12000 &&
      !entry.createdTsumero &&
      !escapingCaptureAO &&
      escapeDelta <= 0
    ) {
      const distBeforeMaj = Math.max(
        Math.abs(move.fromRow - oppKing[0]),
        Math.abs(move.fromCol - oppKing[1]),
      );
      if (distOpp > distBeforeMaj && distOpp >= 3) {
        const capturedMajVal = move.captured
          ? getBoardValue(move.captured.type, move.captured.promoted)
          : 0;
        const isCrisisPromotedSmallDetour = Boolean(
          hasVerifiedCrisis &&
            distOwnAO >= 3 &&
            isPromotedSmallPiece(move.captured),
        );
        const capturesHighValueMaj = Boolean(
          move.captured &&
            !isCrisisPromotedSmallDetour &&
            capturedMajVal >= getBoardValue('S', false),
        );
        const isDistantLowValuePickup = Boolean(
          move.captured &&
            (capturedMajVal <= getBoardValue('N', false) ||
              isCrisisPromotedSmallDetour) &&
            distOpp >= 3 &&
            distOpp > distBeforeMaj,
        );
        const dirsMaj = fromPieceBefore.type === 'R' ? ORTHO_DIRS : DIAG_DIRS;
        const ringBeforeMaj = countMajorKingRingControl(
          boardBefore,
          move.fromRow,
          move.fromCol,
          fromPieceBefore.type,
          fromPieceBefore.promoted,
          oppKing,
        );
        const ringAfterMaj = countMajorKingRingControl(
          boardAfter,
          move.toRow,
          move.toCol,
          fromPieceBefore.type,
          Boolean(fromPieceBefore.promoted || move.promote),
          oppKing,
        );
        const ownThreatenedForRetreat =
          ownDefBefore.threatenedRingCount >= 1 ||
          ownDefBefore.enemyStrongWithin2 >= 1 ||
          ownDefBefore.enemySlidersAimingAtZone >= 1;
        const defendsOwnKingMaj = Boolean(
          ownKing !== null &&
            ownThreatenedForRetreat &&
            (distOwnAO <= 3 ||
              majorGuardsKingVicinity(
                boardAfter,
                move.toRow,
                move.toCol,
                ownKing,
                dirsMaj,
              )),
        );
        if (!capturesHighValueMaj && !defendsOwnKingMaj && !advancesNyugyokuGoal) {
          if (isDistantLowValuePickup) {
            delta -=
              85 + Math.min(2, Math.max(0, distOpp - distBeforeMaj - 2)) * 10;
          } else if (ringAfterMaj <= ringBeforeMaj) {
            delta -= 85 + Math.min(3, distOpp - distBeforeMaj) * 15;
          }
        }
      }
    }

    // Pruning ③b — Endgame Speed Focus (`終盤は駒の損得より速度`):
    // Suppress distant minor-piece promotions, distant edge pickups, and quiet detours
    // (exempting safe Path B Nyugyoku completion moves!).
    if (
      !advancesNyugyokuGoal &&
      !givesCheck &&
      entry.score < 12000 &&
      !entry.createdTsumero &&
      !escapingCaptureAO &&
      distOpp >= 4 &&
      distOwnAO >= 3 &&
      escapeDelta <= 0 &&
      ringAttackDelta <= 0
    ) {
      const isCrisisPromotedSmallAO = Boolean(
        hasVerifiedCrisis && isPromotedSmallPiece(move.captured),
      );
      const capturesImportantAO = Boolean(
        move.captured &&
          !isCrisisPromotedSmallAO &&
          (move.captured.type === 'R' ||
            move.captured.type === 'B' ||
            move.captured.type === 'G' ||
            move.captured.type === 'S' ||
            move.captured.promoted),
      );
      const isDistantMinorPromo = Boolean(
        move.promote &&
          move.pieceType !== 'R' &&
          move.pieceType !== 'B' &&
          !capturesImportantAO,
      );
      const isDistantEdgeMinorPickup = Boolean(
        move.captured != null &&
          ((!move.captured.promoted &&
            (move.captured.type === 'P' ||
              move.captured.type === 'L' ||
              move.captured.type === 'N') &&
            (move.toCol <= 1 || move.toCol >= 7 || distOpp >= 5)) ||
            isCrisisPromotedSmallAO),
      );
      if (isDistantMinorPromo) {
        delta -= distOpp >= 5 ? 105 : 85;
      } else if (isDistantEdgeMinorPickup) {
        delta -= distOpp >= 5 ? 95 : 70;
      } else if (
        !move.captured &&
        !move.promote &&
        distOpp >= 5 &&
        distOwnAO >= 4 &&
        move.pieceType !== 'R' &&
        move.pieceType !== 'B'
      ) {
        delta -= 55;
      }
    }
  }

  // Aligned Rook Breakthrough Chain (`飛車筋のこじ開け連動` — middlegame breakthrough only; pruned in purified endgame!)
  if (!isEndgamePurified && isAttackDirective && alignedRook !== null && !isRookBreak) {
    if (
      !move.isDrop &&
      move.pieceType === 'P' &&
      move.toCol === alignedRook.col &&
      see >= -CAP_PAWN &&
      (move.captured !== null || toRel <= 5)
    ) {
      if (move.captured !== null || toRel <= 3) {
        delta +=
          alignedRook.onEnemyKingCol || directive.mode === 'breakthrough'
            ? 68
            : 58;
      } else if (toRel === 4) {
        delta +=
          alignedRook.onEnemyKingCol || directive.mode === 'breakthrough'
            ? 56
            : 48;
      } else {
        delta += 45;
      }
    } else if (
      !move.isDrop &&
      (move.pieceType === 'N' || move.pieceType === 'S') &&
      Math.abs(move.toCol - alignedRook.col) <= 1 &&
      toRel < fromRel &&
      toRel <= 4 &&
      see >= -FREE_PAWN_SEE_THRESHOLD
    ) {
      const forkTargets = countDropForkTargets(
        boardBefore,
        move.toRow,
        move.toCol,
        move.pieceType,
        side,
        oppKing,
      );
      if (distOpp <= 2 || forkTargets.hitsKing || forkTargets.valuableCount >= 1) {
        delta += 55;
      } else if (distOpp <= 3 || directive.mode === 'breakthrough') {
        delta += 38;
      }
    } else if (
      move.isDrop &&
      (move.pieceType === 'P' ||
        move.pieceType === 'S' ||
        move.pieceType === 'N') &&
      move.toCol === alignedRook.col &&
      oppKing !== null &&
      distOpp <= 3 &&
      (move.pieceType === 'P' ? see >= -CAP_PAWN : see >= 0)
    ) {
      const aheadOfRook =
        side === 'SENTE'
          ? move.toRow < alignedRook.row
          : move.toRow > alignedRook.row;
      if (aheadOfRook) {
        const step = side === 'SENTE' ? -1 : 1;
        let rr = alignedRook.row + step;
        let unobstructed = true;
        while (rr !== move.toRow) {
          if (boardBefore[rr][alignedRook.col] !== null) {
            unobstructed = false;
            break;
          }
          rr += step;
        }
        if (unobstructed) {
          delta += distOpp <= 2 || alignedRook.onEnemyKingCol ? 58 : 42;
        }
      }
    }
  }

  // Campaign Coherence (`作戦の一貫性` — middlegame breakthrough only; pruned in purified endgame!)
  if (!isEndgamePurified && isAttackDirective && ownKingSafe && !entry.createdTsumero) {
    const distOwn = ownKing
      ? Math.max(
          Math.abs(move.toRow - ownKing[0]),
          Math.abs(move.toCol - ownKing[1]),
        )
      : 9;
    const fromDistOwn =
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      ownKing
        ? Math.max(
            Math.abs(move.fromRow - ownKing[0]),
            Math.abs(move.fromCol - ownKing[1]),
          )
        : 9;
    const rescuingThreat =
      !move.isDrop &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined &&
      computeEnhancedStandingSee(boardBefore, move.fromRow, move.fromCol) >=
        FREE_PAWN_SEE_THRESHOLD;
    const isDevelopingPiece =
      !move.isDrop &&
      (move.pieceType === 'R' ||
        move.pieceType === 'B' ||
        move.pieceType === 'S' ||
        move.pieceType === 'N') &&
      distFocus < fromDistFocus;

    const allowedInAllOutCoherence =
      directive.mode !== 'all_out' ||
      distOpp <= 3 ||
      rescuingThreat ||
      givesCheck ||
      Boolean(
        move.captured &&
          (move.captured.type === 'R' ||
            move.captured.type === 'B' ||
            move.captured.type === 'G' ||
            move.captured.type === 'S' ||
            move.captured.promoted),
      );
    const allowedRookSwingCoherence =
      !isHorizontalUnpromotedRookSwing || rookSwingToOpenOrBreakReady;
    if (
      !isSelfBlockedEdgeBishop &&
      !isClosedEdgeRookSwing &&
      allowedRookSwingCoherence &&
      allowedInAllOutCoherence &&
      zeroPurposeBacktrackPen === 0 &&
      see >= -TINY_SEE_TOLERANCE &&
      (onTargetCol ||
        distOpp <= 3 ||
        distFocus <= 2 ||
        isDevelopingPiece ||
        rescuingThreat ||
        move.promote ||
        (move.captured !== null && see >= 0))
    ) {
      delta += onTargetCol || distOpp <= 2 || distFocus <= 2 ? 28 : 20;
    } else if (
      !move.isDrop &&
      !move.captured &&
      !move.promote &&
      !rescuingThreat &&
      !givesCheck &&
      (move.pieceType === 'G' || move.pieceType === 'S') &&
      fromDistOwn <= 2 &&
      distOwn <= 2 &&
      distOpp >= 4 &&
      !onTargetCol
    ) {
      const adjGuardsAfter = countAdjacentKingGuardsSimple(
        boardAfter,
        ownKing,
        side,
      );
      const castleAfter = detectCastleFormation(boardAfter, side);
      const ownDefAfter = analyzeOwnKingDefensiveMap(boardAfter, side, ownKing);
      const completedNewCastle = castleBefore === null && castleAfter !== null;
      const fixedWeakness =
        ownDefAfter.unpluggedWeakCount < ownDefBefore.unpluggedWeakCount;
      if (
        adjGuardsAfter <= adjGuardsBefore &&
        !completedNewCastle &&
        !fixedWeakness
      ) {
        delta -= 32;
      }
    }
  }

  // Stage 2: King Reading-Validated Arbitration
  // - In classic `'king_commander'`: flat pre-Phase-1 bonus (NO maxim push eligibility, NO risk tolerance, NO defenseStyle risk multiplier, NO riskNoteJa).
  // - In `'piece_autonomy'`: full Phase 1+2 Tier 1 / Tier 2 `evaluateMaximPushEligibility()` + `maximConfig` + `riskTolerance` + `riskNoteJa`.
  // Bug fix #6: Removed duplicate +6 `partnerLabels` bonus (now lives strictly ONCE in `addMatch()`).
  // Strictly kept inside [-55, +55] (`KC_AUTONOMY_CLAMP`) and combined [-95, +95] (`COMBINED_PREF_CAP`)!
  const moveProp = proposalPlan?.byMoveKey.get(mKey) ?? null;
  if (moveProp) {
    if (!isPieceAutonomyMode) {
      if (
        zeroPurposeBacktrackPen === 0 &&
        !entry.isSeeBlunder &&
        see >= 0
      ) {
        delta += Math.round(clampNumber(moveProp.score * 0.55, 4, 40));
        if (moveProp.partnerLabels.length >= 1 && moveProp.categories.length >= 2) {
          delta += moveProp.categories.length >= 3 ? 20 : 12;
        }
        // 案B: クラシック版「玉司令・駒連携」にも号令の継続記憶（実効 +7cp、危機時は即リセット）を適用
        const hasImminentCrisisForKc =
          crisisBefore.hasKingFlankPromotionCrisis ||
          crisisBefore.hasKingFlankMajorEntryCrisis ||
          crisisBefore.hasRookBackedCampBreakCrisis ||
          crisisBefore.hasEnemyCloseGeneralThreat;
        const activePlanKc = getActiveMidTermPlan(
          side,
          state.moveCount,
          inCheckNow || hasVerifiedCrisis || hasImminentCrisisForKc,
        );
        if (
          activePlanKc &&
          (moveProp.category === activePlanKc.category ||
            moveProp.categories.includes(activePlanKc.category as never))
        ) {
          delta += 14;
        }
      }
    } else {
      const rs = moveProp.riskSignals;
      const hasAnyRisk = Boolean(
        rs &&
          (rs.seeRisk !== 'none' || rs.discoveredHangRisk || rs.selfBlockRisk),
      );
      const rawBaseForRisk = entry.rawSearchScore ?? entry.score;
      const factorsForRisk: CommanderContextFactors =
        directive.factors ?? proposalPlan!.contextFactors;

      const isForkMaxim = Boolean(
        moveProp.matchedMaximIds?.some(
          (id) =>
            id === 'silver_wariuchi_fork' ||
            id === 'knight_fork_fundoshi' ||
            id === 'drop_fork_tesuji',
        ),
      );
      const isDefenseEvadeOrBlock = Boolean(
        moveProp.category === 'defend_intercept' ||
          (move.isDrop &&
            evaluateLineBlockDrop(boardBefore, move.toRow, move.toCol, side, ownKing) >= 72) ||
          (move.pieceType === 'K' && inCheckNow),
      );

      const pushDecision = evaluateMaximPushEligibility(
        moveProp,
        rawBaseForRisk,
        bestNonMateSearchScore,
        entry,
        factorsForRisk,
        directive.mode,
        riskTolerance,
        tacticalBias,
        givesCheck,
        isForkMaxim,
        isDefenseEvadeOrBlock,
      );
      const maximSuppressed = Boolean(moveProp.allMatchedMaximsDisabled);
      const maximWeightMul = maximSuppressed
        ? 0
        : clampNumber(moveProp.maximWeightMultiplier ?? 1.0, 0.5, 1.45);
      // リスク系格言が一致している場合は採用時の正増幅を抑え、不採用時のペナルティを強める
      const maximRiskMul = clampNumber(
        moveProp.maximRiskWeightMultiplier ?? 0,
        0,
        1.45,
      );
      const riskDampen =
        maximRiskMul > 0 ? 1 / (1 + 0.30 * maximRiskMul) : 1.0;

      // フェーズ5 (R5-3): 中期の作戦メモリによる穏やかな一貫性後押し（実効最大 +7cp、互角帯 40cp 内のみ）
      // 王手・危機時は即リセットし、明確な探索差（>40cp）は決して覆さない。
      const hasImminentCrisisForPlan =
        crisisBefore.hasKingFlankPromotionCrisis ||
        crisisBefore.hasKingFlankMajorEntryCrisis ||
        crisisBefore.hasRookBackedCampBreakCrisis ||
        crisisBefore.hasEnemyCloseGeneralThreat;
      const activePlan = getActiveMidTermPlan(
        side,
        state.moveCount,
        inCheckNow || hasVerifiedCrisis || hasImminentCrisisForPlan,
      );
      if (
        activePlan &&
        !maximSuppressed &&
        zeroPurposeBacktrackPen === 0 &&
        !entry.isSeeBlunder &&
        rs?.seeRisk !== 'heavy_loss' &&
        (moveProp.category === activePlan.category ||
          moveProp.categories.includes(activePlan.category as never))
      ) {
        delta += 14;
      }

      if (hasAnyRisk && rs) {
        moveProp.readingHolds = pushDecision.readingHolds;
        moveProp.riskNoteJa = formatProspectiveRiskNoteJa(
          rs,
          moveProp.proposerLabel,
          pushDecision.readingHolds,
          pushDecision,
          riskTolerance.defenseStyleNoteJa,
        );

        if (pushDecision.eligible) {
          if (
            !maximSuppressed &&
            zeroPurposeBacktrackPen === 0 &&
            !entry.isSeeBlunder
          ) {
            const basePropBonus = clampNumber(moveProp.score * 0.55, 4, 40);
            const sacMul =
              rs.seeRisk === 'mild_sac' ? riskTolerance.sacBonusMul : 1.0;
            delta += Math.round(
              basePropBonus * sacMul * maximWeightMul * riskDampen,
            );
            if (moveProp.partnerLabels.length >= 1 && moveProp.categories.length >= 2) {
              delta += Math.round(
                (moveProp.categories.length >= 3 ? 20 : 12) *
                  maximWeightMul *
                  riskDampen,
              );
            }
          }
        } else {
          // Phase C: 不採用時はリスクペナルティを課さず +0（見送り＋riskNoteJa/altCandidateNoteJa 表示のみ）
          void factorsForRisk;
        }
      } else if (
        !maximSuppressed &&
        pushDecision.eligible &&
        zeroPurposeBacktrackPen === 0 &&
        !entry.isSeeBlunder &&
        see >= -TINY_SEE_TOLERANCE
      ) {
        // 互角帯（34〜40cp 以内）における低リスクな Tier 1 / Tier 2 格言の押し上げ（リスク格言一致時は減衰）
        delta += Math.round(
          clampNumber(moveProp.score * 0.55, 4, 40) *
            maximWeightMul *
            riskDampen,
        );
        if (moveProp.partnerLabels.length >= 1 && moveProp.categories.length >= 2) {
          delta += Math.round(
            (moveProp.categories.length >= 3 ? 20 : 12) *
              maximWeightMul *
              riskDampen,
          );
        }
        if (
          pushDecision.tier === 'tier2_maxim_push' &&
          pushDecision.hasMatchedMaxim
        ) {
          moveProp.readingHolds = true;
          moveProp.riskNoteJa = formatProspectiveRiskNoteJa(
            rs ?? {
              seeRisk: 'none',
              seeValue: see,
              discoveredHangRisk: false,
              hangRiskNotesJa: [],
              selfBlockRisk: false,
              selfBlockConstructive: false,
              blockedMajorGlyphs: [],
              isTacticalSac: false,
            },
            moveProp.proposerLabel,
            true,
            pushDecision,
            riskTolerance.defenseStyleNoteJa,
          );
        }
      } else if (!pushDecision.eligible) {
        moveProp.readingHolds = pushDecision.readingHolds;
      }
    }
  } else if (
    zeroPurposeBacktrackPen === 0 &&
    !entry.isSeeBlunder &&
    see >= -TINY_SEE_TOLERANCE &&
    (preEntryNyugyoku || toRel === 3) &&
    nyuLikelihood > 0.08 &&
    move.pieceType === 'K' &&
    ownKing !== null &&
    toRel < ownKingRelRowBefore
  ) {
    delta += Math.round(18 * nyuLikelihood);
  }
  return delta;
}

function evaluateMovePurposeAutonomy(
  boardBefore: Board,
  boardAfter: Board,
  move: ShogiMove,
  side: Side,
  directive: KingCommanderDirective,
  ctx: MovePurposeAutonomyContext,
): {prefDelta: number; backtrackPen: number} {
  const {
    state,
    entry,
    mKey,
    handsAfter,
    opp,
    ownKing,
    oppKing,
    isOwnKingEntered,
    nyuProgressBefore,
    hasVerifiedCrisis,
    inCheckNow,
    rootPhase,
    see,
    movedSeeLoss,
    ownDefBefore,
    crisisBefore,
    activeRookStrikes,
    inBackRankCrisisBefore,
    adjGuardsBefore,
    ownKingSafe,
    castleBefore,
    anagumaLanceCol,
    isTuckedAnagumaBefore,
    anagumaKeystoneBefore,
    recentSideMoves,
    hasRecentKingMovement,
    beforeOppRing,
    alignedRook,
    sleepingInitialRook,
    sleepingBishop,
    openFileRooks,
    intrudingMajorsBefore,
    openEnemyRookColsDef,
    closeEnemyInfiltratorsDef,
    threatenedKingColsDef,
    safeRookBreakCols,
    infiltratedFollowThroughBonusByKey,
    infiltratedBack2SilverSquares,
    proposalPlan,
    bestNonMateSearchScore,
    riskTolerance,
    tacticalBias,
    isPieceAutonomyMode,
    options,
  } = ctx;

  const isAttackDirective =
    directive.mode === 'breakthrough' || directive.mode === 'all_out';
  const isEndgamePurified = directive.mode === 'all_out' || isOwnKingEntered;
  const isNyugyokuPath = isOwnKingEntered && nyuProgressBefore.points >= 22;
  const nyuLikelihood =
    directive.factors?.nyugyokuLikelihood ??
    computeContinuousNyugyokuLikelihood(nyuProgressBefore, ownKing, side);
  const ownKingRelRowBefore = ownKing
    ? side === 'SENTE'
      ? ownKing[0]
      : 8 - ownKing[0]
    : 8;
  const preEntryNyugyoku = !isOwnKingEntered && ownKingRelRowBefore === 3;
  const tc0 = directive.targetCols[0] ?? 4;
  const tc1 = directive.targetCols[1] ?? tc0;
  const focusR = directive.focusSquare.row;
  const focusC = directive.focusSquare.col;
  const onTargetCol = move.toCol === tc0 || move.toCol === tc1;
  const toRel = side === 'SENTE' ? move.toRow : 8 - move.toRow;
  const fromRel =
    !move.isDrop && move.fromRow !== undefined
      ? side === 'SENTE'
        ? move.fromRow
        : 8 - move.fromRow
      : 9;
  const distOpp = oppKing
    ? Math.max(
        Math.abs(move.toRow - oppKing[0]),
        Math.abs(move.toCol - oppKing[1]),
      )
    : 9;
  const distFocus = Math.max(
    Math.abs(move.toRow - focusR),
    Math.abs(move.toCol - focusC),
  );
  const fromDistFocus =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? Math.max(
          Math.abs(move.fromRow - focusR),
          Math.abs(move.fromCol - focusC),
        )
      : 9;
  const givesCheck = isInCheck(boardAfter, opp);
  const fromPieceBefore =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? boardBefore[move.fromRow]?.[move.fromCol]
      : null;


  const env: AutonomyEvalEnv = {
    boardBefore,
    boardAfter,
    move,
    side,
    directive,
    ctx,
    isAttackDirective,
    isEndgamePurified,
    isNyugyokuPath,
    nyuLikelihood,
    ownKingRelRowBefore,
    preEntryNyugyoku,
    tc0,
    tc1,
    focusR,
    focusC,
    onTargetCol,
    toRel,
    fromRel,
    distOpp,
    distFocus,
    fromDistFocus,
    givesCheck,
    fromPieceBefore,
  };

  // 1. 12手往復・横揺れ抑制
  const s1 = evalAutonomyBacktrackGate(env);
  let delta = s1.delta;
  const zeroPurposeBacktrackPen = s1.zeroPurposeBacktrackPen;

  // 2. 局面危機・飛車頭守り・自開き
  delta = evalAutonomyCampCrisis(env, delta);

  // 3. 全戦型共通の基本手筋
  const s3 = evalAutonomyTextbookTesuji(env, delta, zeroPurposeBacktrackPen);
  delta = s3.delta;

  // 4. 4目的駒打ち検証・大駒打ち規律
  delta = evalAutonomyDropPurpose(env, delta, zeroPurposeBacktrackPen, s3.tesuji);

  // 5. 玉安全・囲い要石・守り離脱
  delta = evalAutonomyKingSafety(
    env,
    delta,
    zeroPurposeBacktrackPen,
    s1.returningToRecentSamePieceSq,
    s3.tesuji,
  );

  // 6. 突破・終盤収束・駒参加
  delta = evalAutonomyEndgameEngagement(env, delta, zeroPurposeBacktrackPen);


  // P1 #1: Separate pure `king_commander` autonomy preference (`[-55, +55]`) from
  // explicit anti-loop backtrack penalties (`-105/-125`) so the combined preference cap
  // (`style + autonomy` in `[-95, +95]`) never hides or bypasses loop protection!
  const deltaWithoutBacktrack = delta - zeroPurposeBacktrackPen;
  const clampedNudge = clampNumber(
    Math.round(deltaWithoutBacktrack * KC_AUTONOMY_SCALE),
    -KC_AUTONOMY_CLAMP,
    KC_AUTONOMY_CLAMP,
  );
  return {
    prefDelta: clampedNudge,
    backtrackPen: zeroPurposeBacktrackPen,
  };
}


/**
 * ルート自律・推薦適用（`king_commander` および `piece_autonomy`）。
 *
 * Phase C 改善：
 * - `evaluateMaximPushEligibility` と互角帯の基準スコアを `bestNonMateSearchScore` に統一
 * - `piece_autonomy` 不採用時の過剰 `riskPen`（`-26..-108`）を撤去し `+0` 化（見送り理由のみ表示）
 * - `piece_autonomy` 時は 36手打ち切り（`inspectLimit`）を解除し、37手目以降の互角帯/提案手も漏れなく走査
 * - 中級の浅い探索で必須となる危機対応・玉安全・駒打基盤（§1〜§5）は共有維持
 */
export function applyKingCommanderRootAutonomy(
  state: ShogiState,
  scored: RootScoredMove[],
  directive: KingCommanderDirective,
  options?: ChooseAIMoveOptions,
  proposalPlan?: PieceProposalPlan | null,
  equalBandOverride?: number,
): RootScoredMove[] {
  if (scored.length === 0) return scored;

  const side = state.turn;
  const opp = oppositeSide(side);
  const ownKing = findKing(state.board, side);
  const oppKing = findKing(state.board, opp);
  const inCheckNow = isInCheck(state.board, side);
  if (inCheckNow) {
    return scored;
  }

  const isPieceAutonomyMode =
    (options?.engineOptions?.thinkingMode ?? 'king_commander') ===
    'piece_autonomy';

  // 基準スコアを bestNonMateSearchScore（非 fail-low・非詰み・非 SEE 悪手の最善素点）に統一し、
  // 2番目の独立した手との差が 150cp を超える「確定優位手（decisiveTopLead）」を判定する
  let bestNonMateSearchScore = -Infinity;
  let bestMoveKey = '';
  for (let i = 0; i < scored.length; i++) {
    const s = scored[i];
    if (s.isFailLow || s.isSeeBlunder) continue;
    const rawS = s.rawSearchScore ?? s.score;
    if (Math.abs(rawS) <= MATE_SCORE_GUARD) {
      if (rawS > bestNonMateSearchScore) {
        bestNonMateSearchScore = rawS;
        bestMoveKey = getDefenseMoveKey(s.move);
      }
    }
  }
  let secondBestNonMateSearchScore = -Infinity;
  if (bestNonMateSearchScore > -MATE_SCORE_GUARD) {
    for (let i = 0; i < scored.length; i++) {
      const s = scored[i];
      // PVS ルート探索では 2番手以降が fail-low（上限値のみ保持）になりやすいため、
      // isSeeBlunder のみ除外し、上限値ベースで次点スコアを評価する
      if (s.isSeeBlunder) continue;
      const rawS = s.rawSearchScore ?? s.score;
      if (Math.abs(rawS) > MATE_SCORE_GUARD) continue;
      const k = getDefenseMoveKey(s.move);
      // 最善手と別 moveKey で同点の手も含めて次点とし、1手のみ突出時は rawS < best の最大値を取る
      if (rawS < bestNonMateSearchScore || k !== bestMoveKey) {
        if (rawS > secondBestNonMateSearchScore) {
          secondBestNonMateSearchScore = rawS;
        }
      }
    }
  }
  const decisiveTopLead =
    secondBestNonMateSearchScore > -MATE_SCORE_GUARD &&
    bestNonMateSearchScore - secondBestNonMateSearchScore > 150;

  if (!options?.skipHistoryRecording) {
    syncRecentPieceHistory(side, state.moveCount);
  }

  const snapRoot = directive.snapshot;
  const nyuProgressBefore =
    snapRoot?.nyuProgress ??
    computeNyugyokuProgress(state.board, state.hands, side, ownKing);
  const isOwnKingEntered = nyuProgressBefore.isKingEntered;
  const sharedAnForAutonomy =
    options?.sharedAnalysis ??
    (options?.knownAnalysis as PositionEndgameAnalysis | null | undefined) ??
    null;
  const hasVerifiedCrisis =
    snapRoot?.crisisStatus.hasVerifiedCrisis ??
    hasVerifiedKingCrisisFromAnalysis(sharedAnForAutonomy, side, false);
  const crisisBefore =
    snapRoot?.campCrisis ??
    detectImminentCampCrisis(state.board, side, state.hands);

  const activeStyleForRisk = options?.engineOptions?.style ?? 'balanced';
  const activeBiasForRisk = options?.engineOptions?.tacticalBias ?? 'balanced';
  const activeDefenseStyleForRisk =
    options?.engineOptions?.defenseTactic ?? 'auto';

  const isAttackDirective =
    directive.mode === 'breakthrough' || directive.mode === 'all_out';
  // Audit Fix ④: 100% board-reality phase for `king_commander` (zero ply/moveCount term)
  const rootPhase = estimateBoardRealityPhase(state.board, state.hands);

  const alignedRook = isAttackDirective
    ? findAlignedBreakthroughRook(state.board, side, directive, oppKing)
    : null;

  const adjGuardsBefore = countAdjacentKingGuardsSimple(
    state.board,
    ownKing,
    side,
  );
  const ownDefBefore =
    snapRoot?.defMap ??
    analyzeOwnKingDefensiveMap(state.board, side, ownKing);

  // Pre-filter active textbook Rook-head pawn strikes (`▲同歩`-eligible on ANY file 0..8)
  // using Exceptions 2 & 3 ONCE at root! (Non-`▲同歩` Rook-backed break crises are handled
  // via `crisisBefore.hasRookBackedCampBreakCrisis` in `evaluateMovePurposeAutonomy`.)
  const activeRookStrikes: RookHeadPawnStrike[] = [];
  for (let si = 0; si < crisisBefore.rookHeadStrikes.length; si++) {
    const strike = crisisBefore.rookHeadStrikes[si];
    if (
      strike.promotionIsDangerous &&
      strike.hasOwnPawnOnDefenseSquare &&
      strike.defenseSquareFriendlyDefenders >= 1 &&
      !hasLateralRookRaidAfterSamePawnCapture(
        state.board,
        state.hands,
        strike,
        side,
      )
    ) {
      activeRookStrikes.push(strike);
    }
  }

  const inBackRankCrisisBefore = hasBackTwoRankKingCrisis(
    state.board,
    side,
    ownKing,
    ownDefBefore,
  );
  const ownKingSafe =
    ownKing !== null &&
    adjGuardsBefore >= 2 &&
    ownDefBefore.threatenedRingCount <= 1;
  const castleBefore = ownKingSafe
    ? detectCastleFormation(state.board, side)
    : null;
  const anagumaLanceCol =
    rootPhase < 0.72
      ? findAnagumaCornerLanceCol(state.board, side, ownKing)
      : -1;
  const isTuckedAnagumaBefore = isTuckedAnagumaCornerKing(
    state.board,
    side,
    ownKing,
  );
  const recentSideMoves = getRecentSidePieceMoves(state, side, options);
  const hasRecentKingMovement = recentSideMoves.some(
    (e) => e.pieceType === 'K',
  );
  const beforeOppRing = oppKing
    ? evaluateKingRingPressure(
        state.board,
        oppKing,
        side,
        state.hands[side],
        1.0,
        1.0,
      )
    : null;
  const anagumaKeystoneBefore = getAnagumaKeystoneSquare(side, ownKing);
  const sleepingInitialRook =
    directive.mode === 'breakthrough'
      ? findSleepingInitialRook(state.board, side, oppKing)
      : null;
  const openFileRooks =
    directive.mode !== 'defend'
      ? findOpenFileUnpromotedRooks(state.board, side, oppKing)
      : [];
  const intrudingMajorsBefore =
    snapRoot?.intrudingMajors ??
    findIntrudingEnemyMajorsNearOwnKing(state.board, side, ownKing);

  const openEnemyRookColsDef = new Set<number>();
  const closeEnemyInfiltratorsDef: [number, number][] = [];
  const threatenedKingColsDef = new Set<number>();
  if (directive.mode === 'defend' && ownKing !== null) {
    const [okrD, okcD] = ownKing;
    for (let ti = 0; ti < directive.targetCols.length; ti++) {
      threatenedKingColsDef.add(directive.targetCols[ti]);
    }
    for (let ci = 0; ci < crisisBefore.crisisCols.length; ci++) {
      threatenedKingColsDef.add(crisisBefore.crisisCols[ci]);
    }
    for (let r = 0; r < 9; r++) {
      const row = state.board[r];
      for (let c = 0; c < 9; c++) {
        const ep = row[c];
        if (!ep || ep.side !== opp || ep.type === 'K') continue;
        const chebD = Math.max(Math.abs(r - okrD), Math.abs(c - okcD));
        if (
          ep.type === 'R' &&
          Math.abs(c - okcD) <= 1 &&
          !hasOwnPawnOnCol(state.board, c, side)
        ) {
          openEnemyRookColsDef.add(c);
          threatenedKingColsDef.add(c);
        }
        if (
          chebD <= 2 &&
          (ep.type === 'G' ||
            ep.type === 'S' ||
            (ep.promoted && ep.type !== 'R' && ep.type !== 'B'))
        ) {
          closeEnemyInfiltratorsDef.push([r, c]);
          threatenedKingColsDef.add(c);
        }
      }
    }
  }

  let sleepingBishop: {
    row: number;
    col: number;
    fwdTargets: number;
    blocksAnagumaTuck: boolean;
  } | null = null;
  if (
    directive.mode !== 'defend' &&
    directive.mode !== 'all_out' &&
    (directive.mode !== 'fortify' || rootPhase >= 0.25 || anagumaLanceCol !== -1)
  ) {
    const bRow = side === 'SENTE' ? 7 : 1;
    const bCols = side === 'SENTE' ? [1, 7] : [7, 1];
    const tuckCol = anagumaLanceCol === 0 ? 1 : anagumaLanceCol === 8 ? 7 : -1;
    for (let bi = 0; bi < bCols.length; bi++) {
      const bc = bCols[bi];
      const bp = state.board[bRow][bc];
      if (!bp || bp.side !== side || bp.type !== 'B' || bp.promoted) continue;
      const fwdTargets = countBishopActiveForwardTargets(
        state.board,
        bRow,
        bc,
        side,
      );
      const blocksAnagumaTuck = tuckCol !== -1 && bc === tuckCol;
      if (
        fwdTargets <= 2 &&
        (directive.mode !== 'fortify' ||
          rootPhase >= 0.25 ||
          (blocksAnagumaTuck && adjGuardsBefore >= 1))
      ) {
        sleepingBishop = {
          row: bRow,
          col: bc,
          fwdTargets,
          blocksAnagumaTuck,
        };
        break;
      }
    }
  }

  const safeRookBreakCols = new Set<number>();
  const infiltratedFollowThroughBonusByKey = new Map<string, number>();
  const infiltratedBack2SilverSquares = new Set<number>();
  const inspectLimit = Math.min(scored.length, 36);
  for (let i = 0; i < inspectLimit; i++) {
    const cm = scored[i].move;
    if (isRookFilePawnBreakMove(state.board, cm, side, oppKing)) {
      safeRookBreakCols.add(cm.toCol);
    }
    if (
      !cm.isDrop &&
      cm.fromRow !== undefined &&
      cm.fromCol !== undefined &&
      (cm.promote || cm.captured !== null)
    ) {
      const fromInfil = state.board[cm.fromRow]?.[cm.fromCol];
      const cmFromRel = side === 'SENTE' ? cm.fromRow : 8 - cm.fromRow;
      const cmToRel = side === 'SENTE' ? cm.toRow : 8 - cm.toRow;
      if (
        fromInfil &&
        fromInfil.side === side &&
        !fromInfil.promoted &&
        (fromInfil.type === 'S' ||
          fromInfil.type === 'G' ||
          fromInfil.type === 'N') &&
        cmFromRel <= 2 &&
        cmToRel <= 2
      ) {
        const cmSee = evaluateMoveSEE(state.board, cm, side);
        if (cmSee >= 0) {
          const {board: nbInfil} = applyMoveRaw(
            state.board,
            state.hands,
            cm,
            side,
          );
          if (
            computeEnhancedStandingSee(nbInfil, cm.toRow, cm.toCol) <
            MINOR_KL_HANG_THRESHOLD
          ) {
            const cmDistOpp = oppKing
              ? Math.max(
                  Math.abs(cm.toRow - oppKing[0]),
                  Math.abs(cm.toCol - oppKing[1]),
                )
              : 9;
            // Pruning ③: In `'all_out'`, do NOT reward distant infiltrated minor promotions/captures (`distOpp >= 4`)!
            if (directive.mode !== 'all_out' || cmDistOpp <= 3) {
              const bonus =
                cm.promote && cm.captured != null
                  ? 45
                  : (cm.captured != null && cm.captured.type !== 'P') ||
                      (cm.promote && cmDistOpp <= 3)
                    ? 38
                    : 32;
              infiltratedFollowThroughBonusByKey.set(
                getDefenseMoveKey(cm),
                bonus,
              );
              if (fromInfil.type === 'S' && cmFromRel <= 1) {
                infiltratedBack2SilverSquares.add(cm.fromRow * 9 + cm.fromCol);
              }
            }
          }
        }
      }
    }
  }

  const riskTolerance: CommanderRiskTolerance = isPieceAutonomyMode
    ? computeCommanderRiskTolerance(
        directive.factors ?? {
          ownDanger: 0,
          enemyProximity: 0,
          nyugyokuLikelihood: 0,
        },
        directive.mode,
        activeStyleForRisk,
        activeBiasForRisk,
        activeDefenseStyleForRisk,
      )
    : {
        seePenaltyMul: 1.0,
        hangPenaltyMul: 1.0,
        selfBlockPenaltyMul: 1.0,
        sacBonusMul: 1.0,
        sacToleranceGapDelta: 0,
        defenseStyle: 'auto',
      };

  const equalGateCp = isPieceAutonomyMode
    ? (equalBandOverride ?? PIECE_AUTONOMY_EQUAL_BAND)
    : NEAR_EQUAL_STYLE_GATE;
  const loopLimit = isPieceAutonomyMode
    ? scored.length
    : Math.min(scored.length, 36);

  for (let i = 0; i < loopLimit; i++) {
    const entry = scored[i];
    if (Math.abs(entry.score) > MATE_SCORE_GUARD || entry.isSeeBlunder) continue;
    // fail-low 手は PVS の上限値のみで真の評価値が未確定なため、方針補正や往復ペナルティでスコアを書き換えない
    if (entry.isFailLow) continue;

    const m = entry.move;
    const mKey = getDefenseMoveKey(m);
    const rawBase = entry.rawSearchScore ?? entry.score;
    const withinNearEqualGate =
      !entry.isFailLow &&
      (bestNonMateSearchScore <= -MATE_SCORE_GUARD ||
        bestNonMateSearchScore - rawBase <= equalGateCp);
    // 37手目以降は `piece_autonomy` で互角帯内または提案リスト該当手のみ追加走査する
    if (
      isPieceAutonomyMode &&
      i >= 36 &&
      !withinNearEqualGate &&
      !proposalPlan?.byMoveKey.has(mKey)
    ) {
      continue;
    }

    const see = evaluateMoveSEE(state.board, m, side);
    const {board: boardAfter, hands: handsAfter} = applyMoveRaw(
      state.board,
      state.hands,
      m,
      side,
    );
    const movedSeeLoss = computeEnhancedStandingSee(
      boardAfter,
      m.toRow,
      m.toCol,
    );

    const {prefDelta, backtrackPen} = evaluateMovePurposeAutonomy(
      state.board,
      boardAfter,
      m,
      side,
      directive,
      {
        state,
        entry,
        mKey,
        handsAfter,
        side,
        opp,
        ownKing,
        oppKing,
        isOwnKingEntered,
        nyuProgressBefore,
        hasVerifiedCrisis,
        inCheckNow,
        rootPhase,
        see,
        movedSeeLoss,
        ownDefBefore,
        crisisBefore,
        activeRookStrikes,
        inBackRankCrisisBefore,
        adjGuardsBefore,
        ownKingSafe,
        castleBefore,
        anagumaLanceCol,
        isTuckedAnagumaBefore,
        anagumaKeystoneBefore,
        recentSideMoves,
        hasRecentKingMovement,
        beforeOppRing,
        alignedRook,
        sleepingInitialRook,
        sleepingBishop,
        openFileRooks,
        intrudingMajorsBefore,
        openEnemyRookColsDef,
        closeEnemyInfiltratorsDef,
        threatenedKingColsDef,
        safeRookBreakCols,
        infiltratedFollowThroughBonusByKey,
        infiltratedBack2SilverSquares,
        proposalPlan,
        bestNonMateSearchScore,
        riskTolerance,
        tacticalBias: activeBiasForRisk,
        isPieceAutonomyMode,
        options,
      },
    );

    let effectiveAutoPref =
      prefDelta > 0 && !withinNearEqualGate ? 0 : prefDelta;
    // 探索が次点に 150cp 超の大差を付けた確定優位手に対し、玉司令の方針減点（prefDelta < 0）で引きずり下ろさない
    if (
      !isPieceAutonomyMode &&
      decisiveTopLead &&
      bestNonMateSearchScore > -MATE_SCORE_GUARD &&
      bestNonMateSearchScore - rawBase <= 20 &&
      effectiveAutoPref < 0
    ) {
      effectiveAutoPref = 0;
    }
    entry.autonomyPrefDelta = effectiveAutoPref;
    entry.rawBacktrackPenalty = backtrackPen;
    const combinedPref = clampNumber(
      (entry.stylePrefDelta ?? 0) + effectiveAutoPref,
      -COMBINED_PREF_CAP,
      COMBINED_PREF_CAP,
    );
    entry.score = rawBase + combinedPref + backtrackPen;
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}



/**
 * P1 #1: Guarantees combined pure `styleDelta` (`[-45, +45]`) + `king_commander` autonomy
 * (`[-55, +55]`) stays strictly inside a single Pawn (`[-95, +95]`, `< 100cp`), keeping
 * explicit anti-loop penalties (`rawBacktrackPenalty`) separate and NEVER returning early
 * when the top raw search move happens to have a loop penalty!
 */
/**
 * Adds a positive soft positional/stylistic preference bonus (e.g. `nitesuki`, `coordBonus`,
 * `dropTesuji`, `rootCheckBonus`, safe-check nudge) STRICTLY within the remaining headroom
 * of `COMBINED_PREF_CAP (+95)`, so stacked soft preferences can NEVER balloon past a Pawn!
 */
export function applySoftPrefWithCombinedCap(
  entry: RootScoredMove,
  bonus: number,
): void {
  if (bonus <= 0) return;
  if (
    entry.isFailLow ||
    entry.rawSearchScore === undefined ||
    Math.abs(entry.rawSearchScore) > MATE_SCORE_GUARD ||
    entry.isSeeBlunder ||
    entry.lagCapped ||
    entry.sharedHisshi ||
    entry.createdTsumero
  ) {
    return;
  }
  const usedPref =
    (entry.stylePrefDelta ?? 0) +
    (entry.autonomyPrefDelta ?? 0) +
    (entry.softHeuristicDelta ?? 0);
  const room = Math.max(0, COMBINED_PREF_CAP - usedPref);
  const applied = Math.min(bonus, room);
  if (applied > 0) {
    entry.softHeuristicDelta = (entry.softHeuristicDelta ?? 0) + applied;
    entry.score += applied;
  }
}


export function enforceStyleAutonomyPawnCap(
  scored: RootScoredMove[],
  bestNonMateSearchScore: number,
  maxLagCp = MAX_STYLE_PAWN_LAG,
): void {
  if (bestNonMateSearchScore <= -MATE_SCORE_GUARD) return;

  // 1. Re-enforce combined net preference cap [-95, +95] on every non-mate, non-blunder move
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (
      e.rawSearchScore !== undefined &&
      Math.abs(e.rawSearchScore) <= MATE_SCORE_GUARD &&
      !e.isSeeBlunder
    ) {
      const clampedPref = clampNumber(
        (e.stylePrefDelta ?? 0) +
          (e.autonomyPrefDelta ?? 0) +
          (e.softHeuristicDelta ?? 0),
        -COMBINED_PREF_CAP,
        COMBINED_PREF_CAP,
      );
      e.score = e.rawSearchScore + clampedPref + (e.rawBacktrackPenalty ?? 0);
    }
  }

  // 2. Measure the anchor from the true pre-loop-penalty, pre-style non-mate search baseline:
  //    Prefer non-backtrack moves within 10cp; if ALL top-10cp moves had loop penalties,
  //    fall back to the best non-backtrack move inside MAX_STYLE_PAWN_LAG (NEVER bypass the cap!).
  let bestAnchorScore = -Infinity;
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (
      e.rawSearchScore !== undefined &&
      Math.abs(e.rawSearchScore) <= MATE_SCORE_GUARD &&
      !e.isSeeBlunder &&
      !e.backtrackPenalized &&
      e.rawSearchScore >= bestNonMateSearchScore - 10
    ) {
      if (e.score > bestAnchorScore) {
        bestAnchorScore = e.score;
      }
    }
  }
  if (bestAnchorScore <= -MATE_SCORE_GUARD) {
    for (let i = 0; i < scored.length; i++) {
      const e = scored[i];
      if (
        e.rawSearchScore !== undefined &&
        Math.abs(e.rawSearchScore) <= MATE_SCORE_GUARD &&
        !e.isSeeBlunder &&
        !e.backtrackPenalized &&
        bestNonMateSearchScore - e.rawSearchScore <= maxLagCp
      ) {
        if (e.score > bestAnchorScore) {
          bestAnchorScore = e.score;
        }
      }
    }
  }

  // 3. Enforce cap strictly against the baseline even if every near-top move was loop-penalized
  const lagCeiling =
    bestAnchorScore > -MATE_SCORE_GUARD
      ? bestAnchorScore - 1
      : bestNonMateSearchScore - 1;
  for (let i = 0; i < scored.length; i++) {
    const e = scored[i];
    if (
      e.rawSearchScore !== undefined &&
      Math.abs(e.rawSearchScore) <= MATE_SCORE_GUARD &&
      !e.isSeeBlunder &&
      bestNonMateSearchScore - e.rawSearchScore > maxLagCp
    ) {
      // Moves > 95cp worse than the pre-style baseline may never overtake via positive preference
      e.lagCapped = true;
      if (e.score > lagCeiling) {
        e.score = Math.min(e.score, lagCeiling);
      }
    }
  }
  scored.sort((a, b) => b.score - a.score);
}


/**
 * 玉司令（`king_commander` / `piece_autonomy`）方針に基づく探索指し手オーダリング補正値を算出する。
 *
 * `eval.ts` の `scoreMoveForOrdering` における玉司令固有の並び替え加点・減点を責務分離したもの。
 * 大きな駒損（`see < -TINY_SEE_TOLERANCE`）を伴う手には適用せず `0` を返す。
 *
 * @param board 現在の盤面
 * @param move 評価対象の指し手
 * @param side 手番
 * @param ownKing 自玉座標（存在しない場合は `null`）
 * @param oppKing 敵玉座標（存在しない場合は `null`）
 * @param see 指し手の静的交換評価値（SEE）
 * @param commanderDirective 玉司令の現在の方針指示
 * @returns オーダリングスコアへの加算差分 `delta`
 */
export function scoreKingCommanderMoveOrdering(
  board: Board,
  move: ShogiMove,
  side: Side,
  ownKing: [number, number] | null,
  oppKing: [number, number] | null,
  see: number,
  commanderDirective: KingCommanderDirective,
): number {
  if (see < -TINY_SEE_TOLERANCE) return 0;

  let delta = 0;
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
          delta += 340;
        } else if (commanderDirective.mode === 'defend') {
          // 防衛危機時の正当な早逃げを優先順位で拾いやすくする
          delta += 220;
        }
      } else if (
        dOwn <= 2 &&
        (move.pieceType === 'G' || move.pieceType === 'S')
      ) {
        delta += dOwn <= 1 ? 420 : 240;
      } else if (
        commanderDirective.mode === 'defend' &&
        (move.pieceType === 'R' || move.pieceType === 'B')
      ) {
        const toRelM = side === 'SENTE' ? move.toRow : 8 - move.toRow;
        const dirsM = move.pieceType === 'R' ? ORTHO_DIRS : DIAG_DIRS;
        if (
          toRelM >= 4 &&
          (dOwn <= 2 ||
            majorGuardsKingVicinity(
              board,
              move.toRow,
              move.toCol,
              ownKing,
              dirsM,
            ))
        ) {
          // 守備要所へ馬・龍・飛・角を引き戻す手を優先
          delta += 360;
        }
      }

      // defend モード時の守備離脱・逆サイドへの無目的な浮き手を下げ、玉頭への合い歩・侵入大駒排除を上げる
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
            delta -= 850;
          } else if (
            Math.abs(move.toCol - ownKing[1]) >= 4 &&
            dOwn > fromDistOwn &&
            (!oppKing ||
              Math.max(
                Math.abs(move.toRow - oppKing[0]),
                Math.abs(move.toCol - oppKing[1]),
              ) > 2)
          ) {
            delta -= 480;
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
          delta += 420;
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
              delta += 480;
              break;
            }
          }
        }
      }
    }
    if (distFocus <= 1) delta += 260;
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
          delta += sightOrder.aimsAtEnemyKing
            ? 520
            : isAllOutOrd
              ? 380
              : 460;
        }
      } else {
        delta += isAllOutOrd ? 180 : 240;
      }
    }
    // 突破連鎖のオーダリング加点（飛車筋のこじ開け連動 & 龍・馬・と金作り）
    if (!isAllOutOrd && move.promote && see >= 0) {
      if (move.pieceType === 'R' || move.pieceType === 'B') delta += 460;
      else if (move.pieceType === 'P' || move.pieceType === 'S') delta += 340;
      else if (
        commanderDirective.thinkingMode === 'piece_autonomy' &&
        (move.pieceType === 'N' || move.pieceType === 'L')
      )
        delta += 280;
    }
    if (alignedRook) {
      const toRelOrd = side === 'SENTE' ? move.toRow : 8 - move.toRow;
      if (
        !move.isDrop &&
        move.pieceType === 'P' &&
        move.toCol === alignedRook.col &&
        toRelOrd <= 4
      ) {
        delta += alignedRook.onEnemyKingCol || !isAllOutOrd ? 480 : 360;
      } else if (
        !move.isDrop &&
        (move.pieceType === 'N' || move.pieceType === 'S') &&
        Math.abs(move.toCol - alignedRook.col) <= 1 &&
        toRelOrd <= 4
      ) {
        delta += isAllOutOrd ? 340 : 400;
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
        delta += 380;
      }
    }
    if (isAllOutOrd && oppKing !== null) {
      const toDistOppOrd = Math.max(
        Math.abs(move.toRow - oppKing[0]),
        Math.abs(move.toCol - oppKing[1]),
      );
      if (toDistOppOrd <= 1) {
        delta += 460;
      } else if (toDistOppOrd === 2) {
        delta += 280;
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
          // 終盤総攻撃時における無目的な大駒の後退を抑制
          delta -= 540;
        }
      }
    }
    if (distFocus <= 1) {
      delta += 320;
    } else if (distFocus === 2) {
      delta += 150;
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
      delta += 300;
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
      delta += 280;
    }
  }

  // Upgrade 1: 玉の安全規律維持（不要な上ずり抑制）と穴熊入城の優先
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
        delta -= 520;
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
          delta += 340;
        }
      }
    }
  }

  // Round 9: 玉司令・駒自立による目的ある打駒（桂・金銀香・叩き/合駒/拠点歩）の前向きオーダリング
  if (move.isDrop) {
    if (move.pieceType === 'N') {
      if (hasGenuineKnightDropPurpose(board, move, side, ownKing, oppKing)) {
        delta += 380;
      }
    } else if (
      move.pieceType === 'G' ||
      move.pieceType === 'S' ||
      move.pieceType === 'L'
    ) {
      const dropPhase =
        commanderDirective.mode === 'all_out'
          ? 0.85
          : commanderDirective.mode === 'breakthrough'
            ? 0.5
            : 0.3;
      if (
        hasGenuinePreciousDropPurpose(
          board,
          move,
          side,
          ownKing,
          oppKing,
          dropPhase,
        )
      ) {
        delta += 400;
      }
    } else if (move.pieceType === 'P') {
      const forwardDirP = side === 'SENTE' ? -1 : 1;
      const frontRP = move.toRow + forwardDirP;
      const frontPP = inBounds(frontRP, move.toCol)
        ? board[frontRP][move.toCol]
        : null;
      const isTatakiP = isTatakiOrTsugiPawnMove(board, move, side, oppKing);
      const isBlocksSliderP = blocksEnemySliderIntoOwnCamp(
        board,
        move.toRow,
        move.toCol,
        side,
        ownKing,
      );
      const isDefendFriendP = Boolean(
        frontPP &&
          frontPP.side === side &&
          isSquareAttackedBy(board, frontRP, move.toCol, oppositeSide(side)),
      );
      const dOppP = oppKing
        ? Math.max(
            Math.abs(move.toRow - oppKing[0]),
            Math.abs(move.toCol - oppKing[1]),
          )
        : 9;
      if (
        isTatakiP ||
        isBlocksSliderP ||
        isDefendFriendP ||
        (onTargetCol && dOppP <= 3)
      ) {
        delta += 300;
      }
    }
  }

  // Upgrade 2A: 安全な飛車先の歩突き（▲２四歩 / △８六歩）を優遇
  if (
    commanderDirective.mode !== 'defend' &&
    isRookFilePawnBreakMove(board, move, side, oppKing)
  ) {
    delta += 460;
  }

  // Pruning ②: 完全に閉塞した端筋への飛車横振り（▲９八飛 型）を抑制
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
    delta -= 780;
  }

  // Upgrade 4: 自駒に前方斜線を塞がれた非捕獲・非成りの端角を抑制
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
    delta -= 380;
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
      delta += edgeTrapOrd * 6;
    }
  }

  // Upgrade 2B: 初期位置で眠っている角の活用を優遇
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
      delta += 240;
    }
  }

  // Upgrade 3: 敵陣深くに打ち込んだ銀・金・桂の成り・捕獲による追撃を優遇
  if (
    !move.isDrop &&
    move.fromRow !== undefined &&
    move.fromCol !== undefined &&
    see >= 0 &&
    (move.promote || move.captured !== null)
  ) {
    const fromInfil = board[move.fromRow]?.[move.fromCol];
    const fromRelInfil = side === 'SENTE' ? move.fromRow : 8 - move.fromRow;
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
      delta += 320;
    }
  }

  // 格言「敵陣1段目の銀は成り」：1段目への銀不成を抑制
  if (
    !move.isDrop &&
    move.pieceType === 'S' &&
    !move.promote &&
    move.toRow === (side === 'SENTE' ? 0 : 8)
  ) {
    delta -= 650;
  }

  // Pruning ②: 囲った玉の要石となる金銀の離脱を抑制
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
        delta -= 650;
      }
    }
  }

  // 初期位置で眠っている飛車の活用（突破可能な筋への振り直し・飛先歩突き）および開通筋への飛車進出を優遇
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
        isRookFileOpenOrBreakReady(
          board,
          move.toRow,
          move.toCol,
          side,
          oppKing,
        ) &&
        Math.abs(move.toCol - oppKing[1]) <
          Math.abs(sleepRookOrd.col - oppKing[1])
      ) {
        delta += 320;
      } else if (
        move.pieceType === 'P' &&
        move.fromRow === sleepRookOrd.pawnRow &&
        move.fromCol === sleepRookOrd.col &&
        move.toCol === sleepRookOrd.col
      ) {
        delta += 220;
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
        delta += 480;
      }
    }
  }

  return delta;
}

/**
 * Phase D-2: 玉司令（`king_commander`）用の危機時 LMR 免除・ルート探索保証対象を収集する。
 *
 * 平常時（防衛モードでもなく自陣・玉周りの差し迫った危機もない状態）は即座に `undefined` を返し、
 * 余分な盤面走査・探索コストを一切発生させない。
 * 危機発生時のみ軽量なプレフィルタで最大 18 手程度に絞ったうえで `makeMoveInPlace` により
 * 実際の危機解消・緩和を確認し、上位 `maxCount` 手（既定 3 手）の `getDefenseMoveKey` を返す。
 *
 * @param board 現在の盤面
 * @param hands 現在の持ち駒
 * @param side 手番
 * @param legalMoves 合法手一覧
 * @param directive 玉司令の現在の方針指示
 * @param maxCount 返却する最大手数（既定 `3`）
 * @returns LMR 免除対象とする指し手キー集合（該当なし・平常時は `undefined`）
 */
export function collectKingCommanderCrisisLmrExemptKeys(
  board: Board,
  hands: Hands,
  side: Side,
  legalMoves: ShogiMove[],
  directive: KingCommanderDirective | null | undefined,
  maxCount = 3,
): Set<string> | undefined {
  if (!directive || legalMoves.length === 0 || maxCount <= 0) {
    return undefined;
  }

  const snap = directive.snapshot;
  const snapCrisis = snap?.campCrisis;
  const hasSnapCrisis = Boolean(
    snapCrisis &&
      (snapCrisis.hasKingFlankPromotionCrisis ||
        snapCrisis.hasKingFlankMajorEntryCrisis ||
        snapCrisis.hasRookBackedCampBreakCrisis ||
        snapCrisis.hasEnemyCloseGeneralThreat ||
        snapCrisis.rookHeadStrikes.length > 0),
  );
  const hasThreatenedRing = (snap?.defMap?.threatenedRingCount ?? 0) >= 1;

  // 平常時は即座に undefined を返し、計算コストゼロを保つ
  if (directive.mode !== 'defend' && !hasSnapCrisis && !hasThreatenedRing) {
    return undefined;
  }

  const opp = oppositeSide(side);
  const ownKing = findKing(board, side);
  const oppKing = findKing(board, opp);
  const crisisBefore =
    snapCrisis ?? detectImminentCampCrisis(board, side, hands);
  const intrudingMajors =
    snap?.intrudingMajors ??
    findIntrudingEnemyMajorsNearOwnKing(board, side, ownKing);
  const strikes = crisisBefore.rookHeadStrikes;

  const countCrisisFlags = (c: ImminentCampCrisis): number =>
    (c.hasKingFlankPromotionCrisis ? 1 : 0) +
    (c.hasKingFlankMajorEntryCrisis ? 1 : 0) +
    (c.hasRookBackedCampBreakCrisis ? 1 : 0) +
    (c.hasEnemyCloseGeneralThreat ? 1 : 0) +
    (c.hasOpenEnemyRookNearKing ? 1 : 0) +
    (c.hasKingHeadInvasionHole ? 1 : 0);

  const beforeFlags = countCrisisFlags(crisisBefore);
  const beforeThreats = crisisBefore.promotionThreats.length;
  const beforeStrikes = strikes.length;
  const defBeforeThreatened = snap?.defMap?.threatenedRingCount ?? 0;

  interface PreFilteredCrisisCand {
    move: ShogiMove;
    preScore: number;
    see: number;
    isRookHeadPawnCap: boolean;
    isBackingRookCap: boolean;
    isRookFileBlock: boolean;
    capturesIntrudingMajor: boolean;
    nearOwnKing: boolean;
    chebOwn: number;
    isKingMove: boolean;
    givesCheck: boolean;
    lineBlockScore: number;
  }

  const preFiltered: PreFilteredCrisisCand[] = [];
  for (let i = 0; i < legalMoves.length; i++) {
    const m = legalMoves[i];

    let isRookHeadPawnCap = false;
    let isBackingRookCap = false;
    let isRookFileBlock = false;
    for (let si = 0; si < strikes.length; si++) {
      const st = strikes[si];
      if (m.captured !== null && m.toRow === st.pawnRow && m.toCol === st.pawnCol) {
        isRookHeadPawnCap = true;
      }
      if (m.captured !== null && m.toRow === st.rookRow && m.toCol === st.pawnCol) {
        isBackingRookCap = true;
      }
      if (
        m.toCol === st.pawnCol &&
        (opp === 'GOTE'
          ? m.toRow > st.rookRow && m.toRow < st.pawnRow
          : m.toRow < st.rookRow && m.toRow > st.pawnRow)
      ) {
        isRookFileBlock = true;
      }
    }

    let capturesIntrudingMajor = false;
    if (m.captured !== null && intrudingMajors.length > 0) {
      for (let im = 0; im < intrudingMajors.length; im++) {
        if (
          m.toRow === intrudingMajors[im][0] &&
          m.toCol === intrudingMajors[im][1]
        ) {
          capturesIntrudingMajor = true;
          break;
        }
      }
    }

    const chebOwn = ownKing
      ? Math.max(Math.abs(m.toRow - ownKing[0]), Math.abs(m.toCol - ownKing[1]))
      : 99;
    const nearOwnKing = chebOwn <= 3;
    const isKingMove = m.pieceType === 'K';
    const isCapture = m.captured !== null;
    const givesCheck = moveGivesDirectCheck(board, m, side, oppKing);
    const lineBlockScore = m.isDrop
      ? evaluateLineBlockDrop(board, m.toRow, m.toCol, side, ownKing)
      : 0;

    if (
      !isRookHeadPawnCap &&
      !isBackingRookCap &&
      !isRookFileBlock &&
      !capturesIntrudingMajor &&
      !nearOwnKing &&
      !isKingMove &&
      !givesCheck &&
      !isCapture &&
      lineBlockScore < 64
    ) {
      continue;
    }

    const see = evaluateMoveSEE(board, m, side);
    const minSee = isRookHeadPawnCap ? -CAP_PAWN : -TINY_SEE_TOLERANCE;
    if (see < minSee) {
      continue;
    }

    let preScore = 0;
    if (isRookHeadPawnCap) preScore += 400;
    if (isBackingRookCap) preScore += 360;
    if (capturesIntrudingMajor) preScore += 320;
    if (isRookFileBlock) preScore += 260;
    if (lineBlockScore >= 64) preScore += 180;
    if (givesCheck) preScore += 160;
    if (isKingMove) preScore += 140;
    if (isCapture) preScore += 120 + Math.min(100, Math.round(see * 0.1));
    if (nearOwnKing) {
      preScore += chebOwn <= 1 ? 120 : chebOwn === 2 ? 90 : 60;
    }
    preScore += Math.max(-40, Math.min(80, Math.round(see * 0.05)));

    preFiltered.push({
      move: m,
      preScore,
      see,
      isRookHeadPawnCap,
      isBackingRookCap,
      isRookFileBlock,
      capturesIntrudingMajor,
      nearOwnKing,
      chebOwn,
      isKingMove,
      givesCheck,
      lineBlockScore,
    });
  }

  if (preFiltered.length === 0) {
    return undefined;
  }

  // 最大 18 手に絞ってから実際に盤面を進めて危機解消を検証する
  preFiltered.sort((a, b) => b.preScore - a.preScore);
  const verifyLimit = Math.min(preFiltered.length, 18);

  const ranked: Array<{key: string; priority: number}> = [];
  for (let i = 0; i < verifyLimit; i++) {
    const cand = preFiltered[i];
    const m = cand.move;
    let priority = 0;

    // 1. 飛車頭歩突きの直接対処
    if (
      cand.isRookHeadPawnCap ||
      cand.isBackingRookCap ||
      cand.isRookFileBlock
    ) {
      priority += 300;
    }

    // 2. 実際に指した後の危機解消・侵入大駒への圧力確認
    const undo = makeMoveInPlace(board, hands, m, side);
    try {
      const crisisAfter = detectImminentCampCrisis(board, side, hands);
      const afterFlags = countCrisisFlags(crisisAfter);
      if (beforeFlags > 0 && afterFlags === 0) {
        priority += 240;
      } else if (beforeFlags > 0 && afterFlags < beforeFlags) {
        priority += 180;
      } else if (
        beforeThreats > crisisAfter.promotionThreats.length ||
        beforeStrikes > crisisAfter.rookHeadStrikes.length
      ) {
        priority += 140;
      } else if (defBeforeThreatened >= 1) {
        const ownKingAfter =
          cand.isKingMove || !ownKing ? findKing(board, side) : ownKing;
        const defAfter = analyzeOwnKingDefensiveMap(board, side, ownKingAfter);
        if (defAfter.threatenedRingCount < defBeforeThreatened) {
          priority += 160;
        }
      }

      if (cand.capturesIntrudingMajor) {
        priority += 160;
      } else if (intrudingMajors.length > 0 && cand.see >= 0) {
        for (let im = 0; im < intrudingMajors.length; im++) {
          if (
            isPieceAtSquareAttackingTarget(
              board,
              m.toRow,
              m.toCol,
              intrudingMajors[im][0],
              intrudingMajors[im][1],
            )
          ) {
            priority += 160;
            break;
          }
        }
      }
    } finally {
      unmakeMoveInPlace(board, hands, m, side, undo);
    }

    // 3. 自玉防衛近傍（早逃げ・受け駒配置・ライン遮断）
    if (cand.nearOwnKing || cand.isKingMove || cand.lineBlockScore >= 64) {
      priority += 80;
      if (cand.chebOwn <= 2) priority += 15;
    }

    // 4. 危機時の王手反撃・安全手タイブレーク
    if (cand.givesCheck) {
      priority += 40;
    }
    if (priority > 0 && cand.see >= 0) {
      priority += 15;
    }

    if (priority > 0) {
      ranked.push({key: getDefenseMoveKey(m), priority});
    }
  }

  if (ranked.length === 0) {
    return undefined;
  }

  ranked.sort((a, b) => b.priority - a.priority);
  const result = new Set<string>();
  for (let i = 0; i < ranked.length && result.size < maxCount; i++) {
    result.add(ranked[i].key);
  }
  return result.size > 0 ? result : undefined;
}
