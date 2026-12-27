// 縁側将棋 AI 公開窓口（実装は src/ai/ 配下へ責務分割済み）
export {
  findBoundedSevenPlyMate,
  shouldTriggerSevenPlyMate,
} from './endgameAnalyzer';
export {
  PIECE_MAXIMS,
  PIECE_MAXIM_BY_ID,
  getPieceMaxim,
  getPieceMaximsByIds,
} from './pieceMaxims';
export {
  evaluateMoveSEE,
  evaluateSquareExchange,
  getBoardValue,
  getCaptureValue,
  getHandValue,
  getMoveKey as getDefenseMoveKey,
} from './shogiEngine';
export type {
  AIDefenseTactic,
  AIEngineOptions,
  AIStyle,
  AITacticalFocus,
  AIThinkMode,
  AIThinkingMode,
  AIThinkingModeSelection,
} from './constants';
export type {
  BoundedSevenPlyMateOptions,
  BoundedSevenPlyMateResult,
} from './endgameAnalyzer';
export type {
  PieceMaximConfig,
  PieceMaximEntry,
} from './pieceMaxims';
export type {
  AdoptedProposalInfo,
  ProposalCategory,
  ProposalRiskSignals,
  ProposalSeeRisk,
} from './shogiEngine';
export {
  filterSensibleAiMoves,
  getLastSearchStats,
} from './ai/tt';
export type {
  SafetyGateStats,
} from './ai/tt';
export {
  computeKingSafetyScore,
  computeSituationalContext,
  estimateBoardRealityPhase,
  evaluateHangingThreat,
  getMaxMajorSeeThreat,
  getMaxPieceSeeThreat,
  hasThreatenedMajorPiece,
} from './ai/eval';
export type {
  MajorSeeThreat,
  PieceSeeThreat,
  SituationalContext,
  SituationalGear,
} from './ai/eval';
export {
  computeCommanderRiskTolerance,
  computeKingCommanderDirective,
  computeUnifiedKingCrisisStatus,
  detectImminentCampCrisis,
  evaluateBoard,
  evaluateMaximPushEligibility,
  generateAutonomousPieceProposals,
  getMidTermPlanSnapshot,
  resetAIResignCounters,
  resetKingCommanderHistory,
} from './ai/kingCommander';
export type {
  AutonomousProposal,
  CommanderContextFactors,
  CommanderRiskTolerance,
  ImminentCampCrisis,
  ImminentPromotionThreat,
  KingCommanderDirective,
  KingCommanderDirectiveOptions,
  KingCommanderMode,
  KingCommanderSnapshot,
  MaximPushDecision,
  MaximPushTier,
  NyugyokuProgress,
  PieceProposalPlan,
  RookHeadPawnStrike,
  TrappedEnemyMajor,
  UnifiedKingCrisisStatus,
  UniversalTesujiResult,
} from './ai/kingCommander';
export {
  computeHintMove,
} from './ai/search';
export type {
  HintKind,
  HintResult,
} from './ai/search';
export {
  chooseAIMove,
  chooseAIMoveAsync,
  chooseBestMove,
  chooseBestMoveAsync,
  extractSharedDefenseCandidates,
  getAttackingFootholdSquares,
  hasAttackingFootholdNearEnemyKing,
} from './ai/guards';
export type {
  AIDecision,
  AutonomousMateDiscovery,
  ChooseAIMoveOptions,
  ResignEvidenceChip,
  ResignHighlightType,
  ResignReasonCode,
  ResignReasonInfo,
  ResignSquare,
  ResignTurningPoint,
  RootScoredMove,
} from './ai/guards';
export {
  analyzeDefenseAssist,
  getDefenseCategoryLabels,
} from './ai/defenseAssist';
export type {
  DefenseAssistResult,
  DefenseCategory,
  DefenseFailureSample,
  DefenseMoveInfo,
  DefenseRecommendation,
  DefenseSafetyKind,
} from './ai/defenseAssist';
