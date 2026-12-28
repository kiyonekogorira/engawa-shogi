import {Info, Shield, Sparkles, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {
  AITacticalFocus,
  AIThinkingMode,
  AssistMode,
  THEME,
  THINKING_MODE_PROFILE,
  TimeControlMode,
} from './constants';
import {
  MaximPieceGroup,
  PieceMaximConfig,
  resolveMaximGroupFromIds,
} from './pieceMaxims';
import {getResignChipStyle} from './resignDiagnosis';
import {
  HintKind,
  KingCommanderDirective,
  ProposalCategory,
  ResignEvidenceChip,
  ResignTurningPoint,
} from './shogiAI';
import {
  AdoptedProposalInfo,
  AttackAssistThreatSummary,
  CastleDetection,
  formatWaivedResignLabel,
  HAND_ORDER,
  HandPieceType,
  KifuEntry,
  KingThreatLevel,
  MateTsumeroAnalysis,
  NyugyokuStatus,
  PIECE_KANJI,
  Side,
} from './shogiEngine';
import {
  formatPerspectiveStatus,
  KingStatusPosition,
} from './shogiRenderer';
import {
  GameHighlightItem,
  getHighlightToneStyles,
  getKifuTransitionBadgeClass,
  KifuTagInfo,
} from './ShogiModals';

export interface ClockDisplayValue {
  mainSec: number;
  byoyomiSec: number;
  inByoyomi: boolean;
}

export interface SideStrategyPillInfo {
  attackLabel: string;
  castleTargetLabel: string;
  tacticalFocus?: AITacticalFocus;
  tacticalFocusLabel?: string;
  thinkingMode?: AIThinkingMode;
  thinkingModeBadge?: string;
  thinkingModeLabel?: string;
  isAutoAttack?: boolean;
  isAutoCastle?: boolean;
  isAutoTacticalFocus?: boolean;
  isAutoThinkingMode?: boolean;
}

function getTacticalFocusPillClass(focus?: AITacticalFocus): string {
  switch (focus) {
    case 'attack_race':
      return 'bg-[#FEE2E2] border-[#BA2B20]/45 text-[#991B1B]';
    case 'castle_first':
      return 'bg-[#E0F2F1] border-[#1E4B56]/45 text-[#134E4A]';
    case 'tenacious_defense':
      return 'bg-[#D1FAE5] border-[#059669]/45 text-[#065F46]';
    case 'balanced':
    default:
      return 'bg-[#FEF3C7] border-[#B45309]/45 text-[#78350F]';
  }
}

function formatClockDisplay(clock: ClockDisplayValue): string {
  if (clock.inByoyomi) {
    return `秒読み ${Math.ceil(Math.max(0, clock.byoyomiSec))}秒`;
  }
  const s = Math.ceil(Math.max(0, clock.mainSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

/**
 * Tier 1 — 棋士・打ち方パネル (Symmetric across Left & Right Outer Columns).
 * Displays Side mark/status, Clock, Player/AI name, live Castle badge or Nyugyoku progress,
 * and AI strategy/style pill (`攻め棋風・囲い`) or human player tag with identical height on both sides.
 */
function getDirectiveStripClass(
  mode: KingCommanderDirective['mode'],
  category?: ProposalCategory,
): string {
  switch (category) {
    case 'endgame_close':
      return 'bg-[#FEF3C7] border-[#D97706]/60 text-[#78350F]';
    case 'trap_major':
      return 'bg-[#FDF2F8] border-[#BE185D]/50 text-[#9D174D]';
    case 'defend_intercept':
      return 'bg-[#FFF7ED] border-[#EA580C]/55 text-[#9A3412]';
    case 'fortify_link':
      return 'bg-[#F0FDFA] border-[#0D9488]/50 text-[#115E59]';
    case 'activate_support':
      return 'bg-[#F0F9FF] border-[#0284C7]/50 text-[#0C4A6E]';
    case 'nyugyoku_push':
      return 'bg-[#ECFDF5] border-[#059669]/55 text-[#065F46]';
    case 'breakthrough':
      return 'bg-[#EEF2FF] border-[#6366F1]/50 text-[#312E81]';
    default:
      break;
  }
  switch (mode) {
    case 'all_out':
      return 'bg-[#FEF3C7] border-[#D97706]/55 text-[#78350F]';
    case 'defend':
      return 'bg-[#FFF7ED] border-[#EA580C]/50 text-[#9A3412]';
    case 'fortify':
      return 'bg-[#F0FDFA] border-[#0D9488]/45 text-[#115E59]';
    case 'breakthrough':
    default:
      return 'bg-[#EEF2FF] border-[#6366F1]/50 text-[#312E81]';
  }
}

export function SideNameplateCard({
  side,
  label,
  isActiveTurn,
  aiThinking,
  isPaused,
  endBadge,
  timeMode,
  clock,
  nyugyoku,
  castle,
  strategyPill,
  commanderDirective = null,
  adoptedProposal = null,
  maximConfig = null,
  onOpenMaximGuide,
  isHuman = false,
  testId,
}: {
  side: Side;
  label: string;
  isActiveTurn: boolean;
  aiThinking: boolean;
  isPaused: boolean;
  endBadge: string | null;
  timeMode: TimeControlMode;
  clock: ClockDisplayValue;
  nyugyoku: NyugyokuStatus;
  castle: CastleDetection | null;
  strategyPill?: SideStrategyPillInfo | null;
  commanderDirective?: KingCommanderDirective | null;
  adoptedProposal?: AdoptedProposalInfo | null;
  maximConfig?: PieceMaximConfig | null;
  onOpenMaximGuide?: (group: MaximPieceGroup | 'ALL') => void;
  isHuman?: boolean;
  testId?: string;
}) {
  const isWinner = endBadge === '勝利';
  const sideMark = side === 'SENTE' ? '▲ 先手' : '△ 後手';
  const lowTime =
    timeMode !== 'unlimited' &&
    ((clock.inByoyomi && clock.byoyomiSec <= 10) ||
      (!clock.inByoyomi && clock.mainSec <= 30));

  const isThinkingActive = Boolean(isActiveTurn && aiThinking && !isPaused && !endBadge);
  const statusText = endBadge
    ? endBadge
    : isActiveTurn
      ? isPaused
        ? '一時停止'
        : aiThinking
          ? '思考中…'
          : '手番'
      : null;

  return (
    <div
      data-testid={testId}
      className={`w-full shrink-0 h-auto rounded-xl px-2.5 pt-1.5 pb-2 [@media(max-height:450px)]:py-1 border-2 shadow-md ${
        isWinner || isActiveTurn
          ? 'bg-[#FFF9ED] border-amber-600/80 ring-1 ring-amber-500/40'
          : 'bg-[#F8F1E4] border-[#C8B290]'
      }`}>
      {/* Row 1: Side mark + steady active/thinking badge + clock (fixed height prevents vertical jitter!) */}
      <div className="flex items-center justify-between gap-1.5 h-[22px] [@media(max-height:450px)]:h-[20px] text-xs [@media(max-height:450px)]:text-[11.5px] leading-tight shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`font-extrabold whitespace-nowrap ${
              isWinner
                ? 'text-[#92400E]'
                : isActiveTurn
                  ? isPaused
                    ? 'text-[#92400E]'
                    : 'text-[#B45309]'
                  : 'text-[#4A392B]'
            }`}>
            {sideMark}
          </span>
          {statusText &&
            (isThinkingActive ? (
              <span
                data-testid={testId ? `${testId}-thinking-badge` : undefined}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full border-2 border-amber-300 border-t-amber-700 motion-safe:animate-spin shrink-0"
                />
                <span>{statusText}</span>
              </span>
            ) : (
              <span
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                  isWinner
                    ? 'bg-[#B45309] border-[#92400E] text-[#FFFBEB]'
                    : endBadge
                      ? 'bg-[#6E4D2D] border-[#5A3F26] text-[#FFFBEB]'
                      : isPaused
                        ? 'bg-amber-100 border-amber-400 text-amber-900'
                        : 'bg-[#BA2B20] border-[#9E2219] text-[#FFFBEB]'
                }`}>
                {statusText}
              </span>
            ))}
        </div>
        <span
          className={`font-bold whitespace-nowrap tabular-nums shrink-0 ${
            timeMode === 'unlimited'
              ? 'text-[#4A392B] text-[11.5px]'
              : lowTime
                ? 'text-[#BA2B20] font-extrabold'
                : 'text-[#2A1F16]'
          }`}>
          {timeMode === 'unlimited' ? '無制限' : formatClockDisplay(clock)}
        </span>
      </div>

      {/* Row 2: Name + Castle badge / Nyugyoku progress */}
      <div className="mt-1 [@media(max-height:450px)]:mt-0.5 flex flex-wrap items-center justify-between gap-1 min-h-[24px] [@media(max-height:450px)]:min-h-[20px]">
        <span
          className="text-sm [@media(max-height:450px)]:text-xs font-extrabold text-[#2A1F16] truncate min-w-0"
          style={{fontFamily: THEME.fontSerif}}>
          {label}
        </span>
        {nyugyoku.kingInZone ? (
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] font-extrabold leading-tight whitespace-nowrap shrink-0 tabular-nums border ${
              nyugyoku.eligible
                ? 'bg-[#ECFDF5] border-[#059669] text-[#065F46]'
                : 'bg-[#FEF3C7] border-[#D97706] text-[#92400E]'
            }`}>
            入玉 {nyugyoku.points}/{nyugyoku.requiredPoints}
          </span>
        ) : castle ? (
          <span
            data-testid={testId ? `${testId}-castle` : undefined}
            className="px-1.5 py-0.5 rounded bg-[#E6F4F1] border border-[#1E4B56]/50 text-[#134E4A] text-[11px] font-extrabold leading-tight whitespace-nowrap shrink-0">
            囲い: {castle.name}
          </span>
        ) : null}
      </div>

      {/* Row 3: Symmetric Strategy / Style Pill Row (hidden on <=450px height) */}
      <div
        data-testid={testId ? `${testId}-strategy` : undefined}
        title={
          strategyPill
            ? `攻め：${strategyPill.isAutoAttack ? 'おまかせ（' + strategyPill.attackLabel + '）' : strategyPill.attackLabel} ／ 囲い：${strategyPill.isAutoCastle ? 'おまかせ（' + strategyPill.castleTargetLabel + '）' : strategyPill.castleTargetLabel}${strategyPill.tacticalFocusLabel ? ` ／ 思考傾向：${strategyPill.isAutoTacticalFocus ? 'おまかせ（' + strategyPill.tacticalFocusLabel + '）' : strategyPill.tacticalFocusLabel}` : ''}${strategyPill.thinkingModeLabel ? ` ／ 思考方式：${strategyPill.isAutoThinkingMode ? 'おまかせ（' + strategyPill.thinkingModeLabel + '）' : strategyPill.thinkingModeLabel}` : ''}`
            : undefined
        }
        className="mt-1 pt-1 border-t border-[#D5C3A3] flex flex-wrap items-center gap-1 min-h-[22px] [@media(max-height:450px)]:hidden">
        {strategyPill ? (
          <>
            {strategyPill.thinkingModeBadge && (
              <span
                data-testid={testId ? `${testId}-thinking-mode` : undefined}
                title={`思考方式：${strategyPill.isAutoThinkingMode ? 'おまかせ（' + (strategyPill.thinkingModeLabel ?? strategyPill.thinkingModeBadge) + '）' : (strategyPill.thinkingModeLabel ?? strategyPill.thinkingModeBadge)}`}
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${
                  strategyPill.thinkingMode === 'king_commander'
                    ? 'bg-[#E0E7FF] border-[#6366F1]/60 text-[#312E81]'
                    : strategyPill.thinkingMode === 'piece_autonomy'
                      ? 'bg-[#CCFBF1] border-[#0D9488]/65 text-[#115E59]'
                      : 'bg-[#F2E7D3] border-[#C8B290] text-[#3A2C21]'
                }`}>
                {strategyPill.thinkingModeBadge}
              </span>
            )}
            <span className="px-1.5 py-0.5 rounded bg-[#F2E7D3] border border-[#C8B290] text-[#4A2E14] text-[11px] font-extrabold leading-none whitespace-nowrap">
              <span className="hidden 2xl:inline">攻め:</span>
              <span className="2xl:hidden">攻:</span>
              {strategyPill.isAutoAttack ? '任・' : ''}
              {strategyPill.attackLabel}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#E6F4F1] border border-[#1E4B56]/40 text-[#134E4A] text-[11px] font-extrabold leading-none whitespace-nowrap">
              <span className="hidden 2xl:inline">囲い:</span>
              <span className="2xl:hidden">囲:</span>
              {strategyPill.isAutoCastle ? '任・' : ''}
              {strategyPill.castleTargetLabel}
            </span>
            {strategyPill.tacticalFocusLabel && (
              <span
                data-testid={testId ? `${testId}-tactical-focus` : undefined}
                title={`思考傾向：${strategyPill.isAutoTacticalFocus ? 'おまかせ（' + strategyPill.tacticalFocusLabel + '）' : strategyPill.tacticalFocusLabel}`}
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap ${getTacticalFocusPillClass(strategyPill.tacticalFocus)}`}>
                {strategyPill.isAutoTacticalFocus ? '任・' : ''}
                {strategyPill.tacticalFocusLabel}
              </span>
            )}
          </>
        ) : isHuman ? (
          <>
            <span className="px-1.5 py-0.5 rounded bg-[#F2E7D3] border border-[#C8B290] text-[#4A2E14] text-[11px] font-extrabold leading-none whitespace-nowrap">
              手動対局
            </span>
            <span className="text-[11.5px] font-bold text-[#4A392B] leading-snug break-words">
              {castle ? `${castle.name}で堅陣` : '自由な棋風で指し回し'}
            </span>
          </>
        ) : null}
      </div>

      {/* Row 4: AI-Synced Actual Adopted Proposal Line (flexible height, 11.5–12.5px Noto Sans JP, zero clipping) */}
      {(() => {
        const isCommanderMode =
          strategyPill?.thinkingMode === 'king_commander' ||
          strategyPill?.thinkingMode === 'piece_autonomy';
        const activeAdopted = isCommanderMode
          ? (adoptedProposal ?? null)
          : null;
        const activePreview =
          isCommanderMode && !activeAdopted
            ? (commanderDirective ?? null)
            : null;
        const moveThinkingMode =
          activeAdopted?.thinkingMode ?? strategyPill?.thinkingMode;
        // R1-3: 対局中に別方式へ切り替えた瞬間、直前手の旧方式チップ・リスク注記を即非表示にする
        const isAutonomyMove =
          strategyPill?.thinkingMode === 'piece_autonomy' &&
          moveThinkingMode === 'piece_autonomy';
        const activeCategory = activeAdopted
          ? activeAdopted.category
          : activePreview
            ? activePreview.primaryProposal?.category
            : undefined;
        const memberText = activeAdopted
          ? !activeAdopted.isTacticalFallback &&
            activeAdopted.partnerLabels.length > 0
            ? [
                activeAdopted.proposerLabel,
                ...activeAdopted.partnerLabels,
              ].join('・')
            : activeAdopted.proposerLabel
          : '';
        const adoptedPrimaryText = activeAdopted
          ? `${activeAdopted.label}（${memberText}）`
          : '';
        const showSynergyBadge = activeAdopted
          ? !activeAdopted.isTacticalFallback &&
            activeAdopted.multiCount >= 2 &&
            activeAdopted.partnerLabels.length >= 1
          : Boolean(activePreview?.secondaryTag);
        const hasMatchedMaxims = Boolean(
          activeAdopted &&
            ((activeAdopted.matchedMaximIds &&
              activeAdopted.matchedMaximIds.length > 0) ||
              (activeAdopted.matchedMaximTitlesJa &&
                activeAdopted.matchedMaximTitlesJa.length > 0)),
        );
        const allMaximsOff = Boolean(activeAdopted?.allMatchedMaximsDisabled);
        const showMaximChip = Boolean(
          isAutonomyMove &&
            onOpenMaximGuide &&
            activeAdopted &&
            (hasMatchedMaxims || allMaximsOff),
        );
        const showRiskNote = Boolean(
          isAutonomyMove && activeAdopted?.riskNoteJa,
        );
        const modeTitlePrefix =
          moveThinkingMode === 'piece_autonomy'
            ? '駒の自立'
            : '玉司令・駒連携';

        return (
          <div
            data-testid={testId ? `${testId}-directive` : undefined}
            data-directive-mode={
              isCommanderMode && commanderDirective
                ? commanderDirective.mode
                : strategyPill
                  ? 'holistic'
                  : 'human'
            }
            data-proposal-source={
              activeAdopted ? 'adopted' : activePreview ? 'preview' : undefined
            }
            data-proposal-thinking-mode={
              activeAdopted ? moveThinkingMode : undefined
            }
            data-proposal-category={activeCategory}
            data-proposal-fallback={
              activeAdopted?.isTacticalFallback ? 'true' : undefined
            }
            data-proposal-risk={
              isAutonomyMove
                ? activeAdopted?.riskSignals?.seeRisk !== 'none'
                  ? activeAdopted?.riskSignals?.seeRisk
                  : activeAdopted?.riskSignals?.discoveredHangRisk
                    ? 'hang'
                    : activeAdopted?.riskSignals?.selfBlockRisk
                      ? 'self_block'
                      : undefined
                : undefined
            }
            data-reading-holds={
              isAutonomyMove && activeAdopted?.readingHolds !== undefined
                ? String(activeAdopted.readingHolds)
                : undefined
            }
            title={
              activeAdopted
                ? `${modeTitlePrefix}｜${adoptedPrimaryText}\n${activeAdopted.reasonJa}${
                    showRiskNote && activeAdopted.riskNoteJa
                      ? `\n予測注意：${activeAdopted.riskNoteJa}`
                      : ''
                  }${
                    isAutonomyMove &&
                    activeAdopted.matchedMaximTitlesJa &&
                    activeAdopted.matchedMaximTitlesJa.length > 0
                      ? `\n関連格言：${activeAdopted.matchedMaximTitlesJa.join('・')}`
                      : ''
                  }`
                : activePreview
                  ? strategyPill?.thinkingMode === 'piece_autonomy'
                    ? activePreview.detailTooltip.replace(
                        /^玉司令・駒連携/,
                        '駒の自立',
                      )
                    : activePreview.detailTooltip
                  : strategyPill
                    ? THINKING_MODE_PROFILE[
                        strategyPill.thinkingMode ?? 'holistic'
                      ].compareTooltipJa
                    : 'あなたの手番で盤上の駒や持ち駒をタップして着手します'
            }
            style={{
              fontFamily: THEME.fontUi,
              overflowWrap: 'break-word',
            }}
            className={`mt-1 min-h-[28px] h-auto px-2 py-1 rounded-md border flex flex-col gap-0.5 text-[12px] sm:text-[12.5px] leading-snug [@media(max-height:450px)]:hidden ${
              activeAdopted || activePreview
                ? getDirectiveStripClass(
                    commanderDirective?.mode ?? 'breakthrough',
                    activeCategory,
                  )
                : 'bg-[#F2E7D3] border-[#D5C3A3] text-[#2A1F16]'
            }`}>
            {activeAdopted ? (
              <>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                  <span
                    className="font-extrabold break-words min-w-0"
                    style={{overflowWrap: 'break-word'}}>
                    {adoptedPrimaryText}
                  </span>
                  {strategyPill?.tacticalFocus &&
                    strategyPill.tacticalFocus !== 'balanced' &&
                    strategyPill.tacticalFocusLabel && (
                      <span
                        data-testid={
                          testId ? `${testId}-tactical-focus-badge` : undefined
                        }
                        title={`戦術傾向：${strategyPill.tacticalFocusLabel}（守り：${strategyPill.castleTargetLabel}）`}
                        className={`px-1.5 py-0.5 rounded border text-[10.5px] font-extrabold leading-none whitespace-nowrap shrink-0 ${getTacticalFocusPillClass(
                          strategyPill.tacticalFocus,
                        )}`}>
                        {strategyPill.tacticalFocusLabel}
                      </span>
                    )}
                  {showSynergyBadge && (
                    <span
                      title="複数の駒連携が同時に成立"
                      className="px-1.5 py-0.5 rounded bg-white/90 border border-[#C8B290] text-[#2A1F16] text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                      ＋連携
                    </span>
                  )}
                  {showMaximChip && onOpenMaximGuide && activeAdopted && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMaximGuide(
                          resolveMaximGroupFromIds(
                            activeAdopted.matchedMaximIds,
                            maximConfig,
                          ),
                        )
                      }
                      data-testid={
                        testId ? `${testId}-open-maxim-guide` : undefined
                      }
                      title={
                        activeAdopted.matchedMaximTitlesJa &&
                        activeAdopted.matchedMaximTitlesJa.length > 0
                          ? `駒の知恵帳を開く（${activeAdopted.matchedMaximTitlesJa.join('・')}）`
                          : '駒の知恵帳を開く'
                      }
                      className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 transition-colors ${
                        allMaximsOff
                          ? 'bg-stone-100 hover:bg-stone-200 border-stone-300 text-stone-500'
                          : 'bg-[#CCFBF1] hover:bg-[#99F6E4] border-[#0D9488]/60 text-[#115E59]'
                      }`}>
                      {allMaximsOff ? '知恵帳(OFF)' : '知恵帳'}
                    </button>
                  )}
                </div>
                {activeAdopted.reasonJa && (
                  <span
                    data-testid={testId ? `${testId}-proposal-reason` : undefined}
                    className="text-[11.5px] sm:text-[12px] font-bold text-[#4A392B] break-words leading-snug"
                    style={{overflowWrap: 'break-word'}}>
                    {activeAdopted.reasonJa}
                  </span>
                )}
                {showRiskNote && activeAdopted.riskNoteJa && (
                  <span
                    data-testid={testId ? `${testId}-risk-note` : undefined}
                    className="text-[11px] font-bold text-[#0F766E] break-words leading-snug"
                    style={{overflowWrap: 'break-word'}}>
                    ※ {activeAdopted.riskNoteJa}
                  </span>
                )}
                {isAutonomyMove && activeAdopted.altCandidateNoteJa && (
                  <span
                    data-testid={testId ? `${testId}-alt-note` : undefined}
                    className="text-[11px] font-medium text-[#6B5B4B] break-words leading-snug"
                    style={{overflowWrap: 'break-word'}}>
                    {activeAdopted.altCandidateNoteJa}
                  </span>
                )}
              </>
            ) : activePreview ? (
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                <span
                  className="font-extrabold break-words min-w-0"
                  style={{overflowWrap: 'break-word'}}>
                  {activePreview.proposalLabel ?? activePreview.summaryLabel}
                </span>
                {showSynergyBadge && (
                  <span
                    title={
                      activePreview.secondaryProposal
                        ? `副提案：${activePreview.secondaryProposal.label}（${activePreview.secondaryProposal.pieces.join('・')}）`
                        : '複数の提案が同時連動中'
                    }
                    className="px-1.5 py-0.5 rounded bg-white/90 border border-[#C8B290] text-[#2A1F16] text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                    {activePreview.secondaryTag}
                  </span>
                )}
              </div>
            ) : strategyPill ? (
              <span className="font-bold text-[#2A1F16] break-words min-w-0">
                方式：総合評価（盤面総合採点）
              </span>
            ) : (
              <span className="font-bold text-[#2A1F16] break-words min-w-0">
                {isActiveTurn && !endBadge
                  ? '手番操作：あなた（着手可）'
                  : '手番操作：あなた'}
              </span>
            )}
          </div>
        );
      })()}
    </div>
  );
}

/**
 * Traditional Japanese Board-Flanking Wooden Komadai Tray (盤面わき木製駒台・置台).
 * Renders the authentic `assets/images/komadai_tray.png` keyaki-wood stand artwork behind
 * captured pieces with crisp 3D beveled wood framing, drop shadow, and high-contrast `×N` badges.
 */
export function BoardFlankKomadai({
  side,
  hand,
  isOpponentVisual,
  isActiveTurn,
  interactive,
  selectedHand,
  hintHand,
  hintKind,
  previewDropPiece = null,
  defenseDropPieces,
  attackDropPieces,
  resignHighlightPieces,
  widthPx,
  maxHeightPx,
  inPocketColumn = false,
  onSelectPiece,
  testId,
}: {
  side: Side;
  hand: Record<HandPieceType, number>;
  isOpponentVisual: boolean;
  isActiveTurn: boolean;
  interactive: boolean;
  selectedHand: HandPieceType | null;
  hintHand: HandPieceType | null;
  hintKind: HintKind | null;
  previewDropPiece?: HandPieceType | null;
  defenseDropPieces?: Set<HandPieceType> | null;
  attackDropPieces?: Set<HandPieceType> | null;
  resignHighlightPieces?: Set<HandPieceType> | null;
  widthPx: number;
  maxHeightPx: number;
  inPocketColumn?: boolean;
  onSelectPiece?: (pt: HandPieceType) => void;
  testId?: string;
}) {
  const [trayImgFailed, setTrayImgFailed] = useState(false);
  const [komaImgFailed, setKomaImgFailed] = useState(false);

  const heldPieces = HAND_ORDER.filter((pt) => hand[pt] > 0);
  const useTwoColumns = widthPx >= 96;
  const roomy = widthPx >= 116 && maxHeightPx >= 320;
  const compact = widthPx < 86 || maxHeightPx < 250;
  const headerLabel =
    widthPx >= 102
      ? side === 'SENTE'
        ? '▲ 持ち駒'
        : '△ 持ち駒'
      : side === 'SENTE'
        ? '▲持駒'
        : '△持駒';
  const showActiveRing = interactive && isActiveTurn;

  // Authentic wooden Komadai generous vertical span so the keyaki-wood stand feels substantial
  // When stacked alongside SideMateStatusCard (`inPocketColumn`), keep minHeight flexible so the
  // status card and diagonal pockets are never clipped or pushed off-screen.
  const trayMinHeight = inPocketColumn
    ? Math.min(maxHeightPx, Math.max(compact ? 64 : 88, Math.round(maxHeightPx * 0.38)))
    : Math.min(maxHeightPx, Math.max(compact ? 114 : 186, Math.round(maxHeightPx * 0.48)));

  // Dynamically size captured piece tiles to take full advantage of wider 2-column wooden Komadai
  const headerH = compact ? 22 : 26;
  const gridPad = roomy ? 6 : 4;
  const gridGap = roomy ? 6 : 4;
  const usableH = Math.max(90, maxHeightPx - headerH - gridPad * 2 - 6);
  const innerW = Math.max(52, widthPx - 6 - gridPad * 2);

  let tileHeight: number;
  let komaH: number;
  let komaW: number;
  if (useTwoColumns) {
    const tileW = Math.floor((innerW - gridGap) / 2);
    const rows = Math.max(1, Math.ceil(heldPieces.length / 2));
    const maxRowH = Math.floor(
      (usableH - gridGap * Math.max(0, rows - 1)) / Math.max(3, rows),
    );
    const idealTileH = Math.round(tileW * 1.14);
    tileHeight = Math.max(40, Math.min(68, Math.min(idealTileH, maxRowH)));
    komaH = Math.max(
      32,
      Math.min(tileHeight - 6, Math.floor((tileW - 4) / 0.94)),
    );
    komaW = Math.round(komaH * 0.94);
  } else {
    tileHeight = compact
      ? Math.max(34, Math.min(44, Math.floor(usableH / Math.max(4, heldPieces.length))))
      : Math.max(40, Math.min(54, Math.floor(usableH / Math.max(4, heldPieces.length))));
    komaH = Math.max(28, Math.min(tileHeight - 5, Math.floor((innerW - 8) / 0.94)));
    komaW = Math.round(komaH * 0.94);
  }
  const kanjiFontPx = Math.max(14, Math.round(komaH * 0.54));

  return (
    <div
      data-testid={testId}
      data-komadai-side={side}
      data-komadai-art="komadai_tray"
      data-komadai-columns={useTwoColumns ? '2' : '1'}
      style={{
        width: inPocketColumn ? '100%' : `${widthPx}px`,
        minHeight: inPocketColumn ? undefined : `${trayMinHeight}px`,
        maxHeight: inPocketColumn
          ? `${Math.max(56, maxHeightPx)}px`
          : `${Math.max(112, maxHeightPx)}px`,
        backgroundImage: trayImgFailed
          ? 'repeating-linear-gradient(92deg, rgba(255,224,175,0.06) 0px, rgba(255,224,175,0.06) 2px, transparent 2px, transparent 7px), linear-gradient(145deg, #9A6B43 0%, #7C5230 50%, #5B391E 100%)'
          : undefined,
      }}
      className={`relative ${
        inPocketColumn
          ? 'shrink min-h-[100px] [@media(max-height:450px)]:min-h-[56px]'
          : 'shrink-0'
      } rounded-xl border-[3px] bg-[#7A5130] overflow-hidden flex flex-col select-none transition-shadow shadow-md shadow-[inset_0_1px_0_rgba(255,232,185,0.48),inset_0_-2px_5px_rgba(26,14,5,0.55),0_6px_16px_rgba(24,14,6,0.42)] ${
        inPocketColumn
          ? ''
          : isOpponentVisual
            ? 'self-start'
            : 'self-end'
      } ${
        showActiveRing
          ? 'border-[#E5C27D] ring-2 ring-[#F59E0B]/55'
          : 'border-[#5E3A1E]'
      }`}>
      {/* Authentic Wooden Komadai (`欅の駒台`) artwork surface */}
      {!trayImgFailed && (
        <img
          src="assets/images/komadai_tray.png"
          alt="木製駒台"
          aria-hidden="true"
          onError={() => setTrayImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-100 pointer-events-none"
        />
      )}
      {/* Subtle beveled inner wooden frame highlight for 3D depth without dulling wood grain */}
      <div className="absolute inset-0 rounded-[9px] ring-1 ring-inset ring-[#F6D99C]/35 bg-gradient-to-b from-[#FFF3D6]/10 via-transparent to-[#1E1108]/25 pointer-events-none" />

      {/* Crisp wooden nameplate header strip */}
      <div
        className={`relative z-10 shrink-0 px-1.5 py-1.5 text-center border-b border-[#3A2210]/85 ${
          showActiveRing
            ? 'bg-[#3C2411]/90 text-[#FDE68A]'
            : 'bg-[#2B190C]/80 text-[#F7EBD2]'
        }`}>
        <span
          className={`block font-extrabold tracking-wide leading-none whitespace-nowrap drop-shadow-sm ${
            compact ? 'text-[11px]' : roomy ? 'text-[12.5px]' : 'text-xs'
          }`}
          style={{fontFamily: THEME.fontSerif}}>
          {headerLabel}
        </span>
      </div>

      {/* Captured pieces tray */}
      {heldPieces.length === 0 ? (
        <div className="relative z-10 flex-1 flex items-center justify-center px-1.5 py-2">
          <span
            className="px-2.5 py-1 rounded-md bg-[#2B190C]/70 text-xs font-bold text-[#FAF3E3] tracking-widest border border-[#E5C27D]/40 whitespace-nowrap"
            style={{fontFamily: THEME.fontSerif}}>
            {widthPx >= 104 ? '持ち駒なし' : 'なし'}
          </span>
        </div>
      ) : (
        <div
          style={{padding: `${gridPad}px`, gap: `${gridGap}px`}}
          className={`relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain ${
            useTwoColumns
              ? 'grid grid-cols-2 content-start'
              : 'flex flex-col items-center'
          }`}>
          {heldPieces.map((pt) => {
            const count = hand[pt];
            const isSelected = selectedHand === pt;
            const isHint = hintHand === pt;
            const isPreviewDrop = previewDropPiece === pt;
            const isDefenseDrop = Boolean(defenseDropPieces?.has(pt));
            const isAttackDrop = Boolean(attackDropPieces?.has(pt));
            const isResignGlow = Boolean(resignHighlightPieces?.has(pt));
            const hintRingClass =
              hintKind === 'MATE' ||
              hintKind === 'ATTACK_MATE' ||
              hintKind === 'ATTACK_HISSHI'
                ? 'bg-[#10B981]/40 border-[#FBBF24]'
                : hintKind === 'ATTACK_TSUMERO' ||
                    hintKind === 'ATTACK_NITESUKI'
                  ? 'bg-[#0D9488]/40 border-[#2DD4BF]'
                  : hintKind === 'TSUMERO_NOGARE'
                    ? 'bg-[#D97706]/45 border-[#FACC15]'
                    : hintKind === 'TSUMERO_DEFENSE' ||
                        hintKind === 'CHECK_DEFENSE'
                      ? 'bg-[#EA580C]/40 border-[#FB923C]'
                      : 'bg-[#0E7490]/40 border-[#38BDF8]';

            return (
              <button
                key={pt}
                type="button"
                disabled={!interactive}
                onClick={() => {
                  if (interactive && onSelectPiece) {
                    onSelectPiece(pt);
                  }
                }}
                style={{height: `${tileHeight}px`}}
                data-testid={testId ? `${testId}-${pt}` : undefined}
                title={`${PIECE_KANJI[pt].unpromoted}（${count}枚）${
                  isAttackDrop
                    ? '・攻め打ち候補あり'
                    : isDefenseDrop
                      ? '・受け打ち候補あり'
                      : ''
                }`}
                data-preview-drop={isPreviewDrop ? 'true' : undefined}
                className={`relative w-full shrink-0 rounded-lg border-2 flex items-center justify-center transition-transform ${
                  isPreviewDrop
                    ? 'bg-[#F59E0B]/55 border-[#FEF08A] ring-2 ring-[#F59E0B] -translate-y-0.5 scale-[1.08] animate-pulse shadow-lg'
                    : isSelected
                      ? 'bg-[#D97706]/50 border-[#FCD34D] -translate-y-0.5 scale-[1.04] shadow-md'
                      : isHint
                        ? `${hintRingClass} animate-pulse`
                        : isResignGlow
                          ? 'bg-[#F59E0B]/45 border-[#FEF08A] ring-2 ring-[#F59E0B] animate-pulse shadow-md'
                          : isAttackDrop
                            ? 'bg-[#0D9488]/35 border-[#FCD34D] hover:bg-[#0D9488]/45 cursor-pointer'
                            : isDefenseDrop
                              ? 'bg-[#059669]/35 border-[#6EE7B7] hover:bg-[#059669]/45 cursor-pointer'
                              : interactive
                                ? 'border-transparent hover:bg-[#FFF8E1]/20 active:scale-95 cursor-pointer'
                                : 'border-transparent cursor-default'
                }`}>
                <div
                  style={{width: `${komaW}px`, height: `${komaH}px`}}
                  className={`relative flex items-center justify-center drop-shadow-[0_2px_3px_rgba(20,10,4,0.58)] ${
                    isOpponentVisual ? 'rotate-180' : ''
                  }`}>
                  {!komaImgFailed ? (
                    <img
                      src="assets/images/koma_wood_blank.png"
                      alt=""
                      aria-hidden="true"
                      onError={() => setKomaImgFailed(true)}
                      className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                    />
                  ) : (
                    <svg
                      viewBox="0 0 60 66"
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full pointer-events-none">
                      <polygon
                        points="30,3 52,14 57,63 3,63 8,14"
                        fill="#F2DDA8"
                        stroke="#7A542A"
                        strokeWidth="3"
                      />
                    </svg>
                  )}
                  <span
                    style={{
                      fontFamily: THEME.fontSerif,
                      fontSize: `${kanjiFontPx}px`,
                    }}
                    className="relative z-10 font-black text-[#1D140D] leading-none translate-y-[1.5px]">
                    {PIECE_KANJI[pt].unpromoted}
                  </span>
                </div>

                {/* High-contrast count badge (×2 etc.) scaled proportionally with roomy tiles */}
                {count > 1 && (
                  <span
                    className={`absolute bottom-0.5 right-0.5 rounded-full bg-[#1A110A] border-[1.5px] border-[#FFFBEB] text-[#FFFBEB] font-extrabold leading-none flex items-center justify-center tabular-nums shadow-md ${
                      roomy
                        ? 'min-w-[24px] h-[20px] px-1 text-[11.5px]'
                        : 'min-w-[22px] h-[18px] px-1 text-[11px]'
                    }`}>
                    ×{count}
                  </span>
                )}

                {/* Subtle Attack/Defense Assist drop dot */}
                {(isAttackDrop || isDefenseDrop) && !isSelected && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-0.5 left-0.5 rounded-full shadow-sm ${
                      roomy ? 'w-3 h-3' : 'w-2.5 h-2.5'
                    } ${
                      isAttackDrop
                        ? 'bg-[#0D9488] border border-[#FEF08A]'
                        : 'bg-[#10B981] border border-[#ECFDF5]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface RowStyleTokens {
  row: string;
  pill: string;
  text: string;
}

export function getAttackRowStyles(level: KingThreatLevel): RowStyleTokens {
  switch (level) {
    case 'checkmated':
      return {
        row: 'bg-gradient-to-r from-amber-200 to-yellow-100 border-amber-500 ring-1 ring-inset ring-amber-400/60',
        pill: 'bg-amber-600 text-amber-50',
        text: 'text-amber-950',
      };
    case 'mate':
      return {
        row: 'bg-gradient-to-r from-amber-100 via-amber-50 to-emerald-100 border-amber-500 ring-1 ring-inset ring-emerald-400/45',
        pill: 'bg-gradient-to-r from-amber-500 to-emerald-600 text-white',
        text: 'text-amber-950',
      };
    case 'hisshi':
      return {
        row: 'bg-gradient-to-r from-amber-50 to-emerald-100 border-amber-500',
        pill: 'bg-emerald-700 text-amber-100',
        text: 'text-emerald-950',
      };
    case 'tsumero':
      return {
        row: 'bg-emerald-100 border-emerald-500',
        pill: 'bg-emerald-600 text-white',
        text: 'text-emerald-950',
      };
    case 'check':
      return {
        row: 'bg-emerald-50 border-emerald-400',
        pill: 'bg-teal-600 text-white',
        text: 'text-emerald-900',
      };
    case 'hisshi_chance':
      return {
        row: 'bg-gradient-to-r from-teal-100 via-emerald-50 to-amber-100 border-teal-500 ring-1 ring-inset ring-amber-400/50',
        pill: 'bg-gradient-to-r from-teal-600 to-amber-600 text-white',
        text: 'text-teal-950',
      };
    case 'nitesuki':
      return {
        row: 'bg-teal-50 border-teal-300',
        pill: 'bg-teal-600 text-teal-50',
        text: 'text-teal-900',
      };
    case 'safe':
    default:
      return {
        row: 'bg-[#f3ebd8] border-[#d6c7ad]',
        pill: 'bg-[#7d6b56] text-[#faf4e8]',
        text: 'text-[#4a3a2b]',
      };
  }
}

export function getDefenseRowStyles(level: KingThreatLevel): RowStyleTokens & {
  hpFill: string;
  hpEmpty: string;
} {
  switch (level) {
    case 'checkmated':
      return {
        row: 'bg-red-200/90 border-red-700 ring-1 ring-inset ring-red-500/40',
        pill: 'bg-red-800 text-white',
        text: 'text-red-950',
        hpFill: 'bg-red-700 border-red-800',
        hpEmpty: 'bg-red-100 border-red-300',
      };
    case 'mate':
      return {
        row: 'bg-red-100 border-red-600 ring-1 ring-inset ring-red-400/50',
        pill: 'bg-red-600 text-white',
        text: 'text-red-950',
        hpFill: 'bg-red-600 border-red-700',
        hpEmpty: 'bg-red-100 border-red-300',
      };
    case 'hisshi':
      return {
        row: 'bg-red-100/90 border-red-500',
        pill: 'bg-red-600 text-white',
        text: 'text-red-950',
        hpFill: 'bg-red-600 border-red-700',
        hpEmpty: 'bg-red-100 border-red-300',
      };
    case 'tsumero':
      return {
        row: 'bg-orange-100 border-orange-500',
        pill: 'bg-orange-600 text-white',
        text: 'text-orange-950',
        hpFill: 'bg-orange-500 border-orange-600',
        hpEmpty: 'bg-orange-100 border-orange-300',
      };
    case 'check':
      return {
        row: 'bg-orange-50 border-orange-400',
        pill: 'bg-orange-500 text-white',
        text: 'text-orange-950',
        hpFill: 'bg-orange-500 border-orange-600',
        hpEmpty: 'bg-orange-100 border-orange-300',
      };
    case 'hisshi_chance':
      return {
        row: 'bg-gradient-to-r from-amber-100 to-orange-100 border-amber-500',
        pill: 'bg-amber-600 text-white',
        text: 'text-amber-950',
        hpFill: 'bg-amber-500 border-amber-600',
        hpEmpty: 'bg-amber-100 border-amber-300',
      };
    case 'nitesuki':
      return {
        row: 'bg-amber-50 border-amber-300',
        pill: 'bg-amber-500 text-white',
        text: 'text-amber-900',
        hpFill: 'bg-amber-400 border-amber-500',
        hpEmpty: 'bg-amber-100 border-amber-300',
      };
    case 'safe':
    default:
      return {
        row: 'bg-[#f3ebd8] border-[#d6c7ad]',
        pill: 'bg-[#7d6b56] text-[#faf4e8]',
        text: 'text-[#4a3a2b]',
        hpFill: 'bg-[#8b7961] border-[#75644e]',
        hpEmpty: 'bg-[#e8decb] border-[#d6c7ad]',
      };
  }
}

/**
 * Tier 2 — ゆとりあるミラー対称「攻／守」戦況パネル.
 * Uses `h-auto min-h-[120px]` (and `min-h-[84px]` on short landscape) with comfortable bottom padding
 * and NO `overflow-hidden` clipping so the header, `攻` row, `守` row, 5-segment King HP gauge,
 * and bottom border ALWAYS render 100% intact across all Japanese OS fonts and layout modes.
 * Guaranteed mirror invariant: Left.攻 === Right.守 and Left.守 === Right.攻 ALWAYS!
 */
export function SideMateStatusCard({
  position,
  perspectiveSide,
  analysis,
  checkmatedSide,
  inCheckSide,
  attackAssist = null,
  mateContinuationAttacker = null,
  resignedTagLabel = null,
  mateCheckEnabled,
  showForReview,
  placement = 'column',
  flankWidthPx,
  testId,
}: {
  position: KingStatusPosition;
  perspectiveSide: Side;
  analysis: MateTsumeroAnalysis | null;
  checkmatedSide: Side | null;
  inCheckSide: Side | null;
  attackAssist?: AttackAssistThreatSummary | null;
  mateContinuationAttacker?: Side | null;
  resignedTagLabel?: string | null;
  mateCheckEnabled: boolean;
  showForReview: boolean;
  placement?: 'column' | 'flank';
  flankWidthPx?: number;
  testId?: string;
}) {
  const display = formatPerspectiveStatus({
    perspectiveSide,
    position,
    analysis,
    checkmatedSide,
    inCheckSide,
    attackAssist,
    mateContinuationAttacker,
  });

  const isFlank = placement === 'flank';
  const isNarrowFlank =
    isFlank && flankWidthPx !== undefined && flankWidthPx < 126;
  const compactHeaderLabel = isFlank
    ? isNarrowFlank
      ? `${perspectiveSide === 'SENTE' ? '▲先' : '△後'}戦況`
      : `${perspectiveSide === 'SENTE' ? '▲先手' : '△後手'}の戦況`
    : display.headerLabel;

  if (
    !mateCheckEnabled &&
    !showForReview &&
    checkmatedSide === null &&
    !resignedTagLabel
  ) {
    return (
      <div
        data-testid={testId}
        data-perspective-position={position}
        data-perspective-side={perspectiveSide}
        data-placement={placement}
        className={`w-full shrink-0 h-auto rounded-xl border border-[#c8b290] bg-[#FAF4E8] text-[#2A1F16] flex flex-col justify-between ${
          isFlank
            ? 'min-h-[68px] [@media(max-height:450px)]:min-h-[54px] px-1.5 py-1.5 [@media(max-height:450px)]:py-1 gap-1 shadow-[0_4px_12px_rgba(24,14,6,0.34)]'
            : 'min-h-[128px] [@media(max-height:450px)]:min-h-[88px] px-2.5 pt-2 pb-2.5 [@media(max-height:450px)]:pt-1 [@media(max-height:450px)]:pb-1.5 gap-1.5 shadow-sm'
        }`}>
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] leading-tight font-extrabold">
          <span className="truncate">{compactHeaderLabel}</span>
          <span className="px-1.5 py-0.5 rounded bg-[#E8DEC5] border border-[#C8B290] text-[#3A2A1D] text-[10.5px] font-extrabold leading-none shrink-0">
            OFF
          </span>
        </div>
        <div
          className={`${isFlank ? 'text-[11px]' : 'text-[12.5px]'} font-bold text-[#5c4b37] break-words my-auto leading-snug`}
          style={{fontFamily: THEME.fontSerif, overflowWrap: 'break-word'}}>
          {isFlank ? '判定 OFF' : '詰み・詰めろ判定 OFF'}
        </div>
      </div>
    );
  }

  const atkStyle = getAttackRowStyles(display.attack.level);
  const defStyle = getDefenseRowStyles(display.defense.level);

  const isDefenseCritical =
    display.defense.level === 'mate' ||
    display.defense.level === 'hisshi' ||
    display.defense.level === 'checkmated';
  const isAttackCritical =
    display.attack.level === 'mate' ||
    display.attack.level === 'hisshi' ||
    display.attack.level === 'checkmated';

  const cardBorderClass = isDefenseCritical
    ? 'border-red-500 ring-1 ring-red-400/40'
    : isAttackCritical
      ? 'border-amber-500 ring-1 ring-emerald-400/40'
      : display.defense.level === 'hisshi_chance'
        ? 'border-amber-500'
        : display.attack.level === 'hisshi_chance'
          ? 'border-teal-500'
          : 'border-[#c7b089]';

  return (
    <div
      data-testid={testId}
      data-perspective-position={position}
      data-perspective-side={perspectiveSide}
      data-placement={placement}
      data-attack-level={display.attack.level}
      data-defense-level={display.defense.level}
      data-king-hp={display.defense.hpSegments}
      title={`${display.headerLabel}｜攻：${display.attack.text} ／ 守：${resignedTagLabel ?? display.defense.text}`}
      className={`w-full shrink-0 h-auto rounded-xl border-2 bg-[#FAF4E8] flex flex-col justify-between ${
        isFlank
          ? `${isNarrowFlank ? 'px-1.5 py-1.5 gap-1' : 'px-2 py-1.5 gap-1'} min-h-[82px] [@media(max-height:450px)]:min-h-[60px] [@media(max-height:450px)]:py-1 [@media(max-height:450px)]:gap-0.5 shadow-[0_5px_14px_rgba(24,14,6,0.40)]`
          : 'min-h-[128px] [@media(max-height:450px)]:min-h-[88px] px-2.5 pt-2 pb-2.5 [@media(max-height:450px)]:pt-1 [@media(max-height:450px)]:pb-1.5 gap-1.5 [@media(max-height:450px)]:gap-1 shadow-md'
      } ${cardBorderClass}`}>
      {/* Header Row: Perspective label + crisp 5-segment own King HP gauge */}
      <div
        className={`flex items-center justify-between shrink-0 min-h-[16px] [@media(max-height:450px)]:min-h-[13px] ${
          isFlank ? 'flex-wrap gap-x-1 gap-y-0.5' : 'gap-1.5'
        }`}>
        <span
          className={`leading-tight font-extrabold text-[#3a2a1d] whitespace-nowrap truncate min-w-0 ${
            isFlank
              ? isNarrowFlank
                ? 'text-[10.5px]'
                : 'text-[11px]'
              : 'text-xs [@media(max-height:450px)]:text-[11px]'
          }`}>
          {compactHeaderLabel}
        </span>
        <div
          data-testid={testId ? `${testId}-hp-gauge` : undefined}
          aria-label={`自玉安全度 ${display.defense.hpSegments}/5`}
          title={`守（玉安全度） ${display.defense.hpSegments}/5`}
          className={`flex items-center shrink-0 ${
            isFlank ? 'gap-[2px]' : 'gap-[2.5px]'
          }`}>
          {[0, 1, 2, 3, 4].map((idx) => (
            <span
              key={idx}
              className={`rounded-[2px] border transition-colors ${
                isFlank
                  ? isNarrowFlank
                    ? 'w-[7px] h-[7px]'
                    : 'w-2 h-2'
                  : 'w-2.5 h-2.5 [@media(max-height:450px)]:w-2 [@media(max-height:450px)]:h-2'
              } ${
                idx < display.defense.hpSegments
                  ? defStyle.hpFill
                  : defStyle.hpEmpty
              }`}
            />
          ))}
        </div>
      </div>

      {/* Row 1: 攻 (Attacking opponent's King — Teal/Gold) */}
      <div
        data-testid={testId ? `${testId}-attack-row` : undefined}
        title={`攻：${display.attack.text}`}
        className={`flex items-center h-auto rounded-lg border shrink-0 transition-colors ${
          isFlank
            ? `${isNarrowFlank ? 'gap-1 px-1 py-0.5 min-h-[24px]' : 'gap-1.5 px-1.5 py-1 min-h-[28px]'} [@media(max-height:450px)]:min-h-[21px] [@media(max-height:450px)]:py-0.5`
            : 'gap-1.5 sm:gap-2 min-h-[36px] [@media(max-height:450px)]:min-h-[26px] py-1 [@media(max-height:450px)]:py-0.5 px-2'
        } ${atkStyle.row}`}>
        <span
          className={`rounded font-black leading-none inline-flex items-center justify-center shrink-0 ${
            isFlank
              ? `${isNarrowFlank ? 'w-[17px] h-[17px] text-[10px]' : 'w-[20px] h-[19px] text-[11px]'} [@media(max-height:450px)]:w-[16px] [@media(max-height:450px)]:h-[16px] [@media(max-height:450px)]:text-[10px]`
              : 'w-[24px] h-[22px] [@media(max-height:450px)]:w-[20px] [@media(max-height:450px)]:h-[18px] text-xs [@media(max-height:450px)]:text-[11px]'
          } ${atkStyle.pill}`}>
          攻
        </span>
        <span
          className={`font-extrabold leading-snug break-words min-w-0 ${
            isFlank
              ? `${isNarrowFlank ? 'text-[10.5px]' : 'text-[11.5px]'} [@media(max-height:450px)]:text-[10px]`
              : 'text-[11.5px] lg:text-xs xl:text-[13px] [@media(max-height:450px)]:text-[11px]'
          } ${atkStyle.text}`}
          style={{fontFamily: THEME.fontSerif, overflowWrap: 'break-word'}}>
          {display.attack.text}
        </span>
      </div>

      {/* Row 2: 守 (Defending own King — Orange/Red; flexible wrapping preserves full readability) */}
      <div
        data-testid={testId ? `${testId}-defense-row` : undefined}
        title={
          resignedTagLabel
            ? `守：${display.defense.text}｜${resignedTagLabel}`
            : `守：${display.defense.text}`
        }
        className={`flex items-center h-auto rounded-lg border shrink-0 transition-colors ${
          isFlank
            ? `${isNarrowFlank ? 'gap-1 px-1 py-0.5 min-h-[24px]' : 'gap-1.5 px-1.5 py-1 min-h-[28px]'} [@media(max-height:450px)]:min-h-[21px] [@media(max-height:450px)]:py-0.5`
            : 'gap-1.5 sm:gap-2 min-h-[36px] [@media(max-height:450px)]:min-h-[26px] py-1 [@media(max-height:450px)]:py-0.5 px-2'
        } ${
          resignedTagLabel && display.defense.level === 'safe'
            ? 'bg-amber-100/90 border-[#B45309]/70'
            : defStyle.row
        }`}>
        <span
          className={`rounded font-black leading-none inline-flex items-center justify-center shrink-0 ${
            isFlank
              ? `${isNarrowFlank ? 'w-[17px] h-[17px] text-[10px]' : 'w-[20px] h-[19px] text-[11px]'} [@media(max-height:450px)]:w-[16px] [@media(max-height:450px)]:h-[16px] [@media(max-height:450px)]:text-[10px]`
              : 'w-[24px] h-[22px] [@media(max-height:450px)]:w-[20px] [@media(max-height:450px)]:h-[18px] text-xs [@media(max-height:450px)]:text-[11px]'
          } ${
            resignedTagLabel && display.defense.level === 'safe'
              ? 'bg-[#92400E] text-[#FEF9C3]'
              : defStyle.pill
          }`}>
          守
        </span>
        <span
          data-testid={
            resignedTagLabel && testId ? `${testId}-resign-tag` : undefined
          }
          className={`font-extrabold leading-snug break-words min-w-0 ${
            isFlank
              ? `${isNarrowFlank ? 'text-[10.5px]' : 'text-[11.5px]'} [@media(max-height:450px)]:text-[10px]`
              : 'text-[11.5px] lg:text-xs xl:text-[13px] [@media(max-height:450px)]:text-[11px]'
          } ${
            resignedTagLabel && display.defense.level === 'safe'
              ? 'text-[#78350F]'
              : defStyle.text
          }`}
          style={{fontFamily: THEME.fontSerif, overflowWrap: 'break-word'}}>
          {resignedTagLabel ?? display.defense.text}
        </span>
      </div>
    </div>
  );
}

/**
 * Tier 3 Calm Minimal Placeholder — keeps Left & Right outer columns 100% visually symmetric
 * and balanced whenever Attack/Defense Assist is OFF or in standby for that side.
 */
export function DefenseAssistIdleCard({
  side,
  position,
  isSpectatorMode,
  isHuman = false,
  assistMode = 'both',
  onEnableAssist,
  testId,
}: {
  side: Side;
  position: 'top' | 'bottom';
  isSpectatorMode: boolean;
  isHuman?: boolean;
  assistMode?: AssistMode;
  onEnableAssist?: () => void;
  testId?: string;
}) {
  const sideMark = side === 'SENTE' ? '▲先手' : '△後手';
  const roleTag = isSpectatorMode
    ? position === 'top'
      ? '上側'
      : '下側'
    : isHuman
      ? '自分側'
      : '相手側';

  const headerTitle =
    assistMode === 'defense'
      ? `受けアシスト（${sideMark}）`
      : `攻防アシスト（${sideMark}）`;

  const idleMessage =
    assistMode === 'off'
      ? '攻防アシストOFF（設定で切替）'
      : assistMode === 'defense'
        ? '現在、受けが必要な詰めろ・王手はありません'
        : '攻め・受けの要所はまだありません';

  return (
    <section
      data-testid={testId}
      data-defense-idle-side={position}
      data-assist-mode={assistMode}
      className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-xl border border-[#5A3F26]/85 bg-[#2B2017] text-[#D8C7A8] shadow-inner">
      <div className="shrink-0 px-2.5 py-1.5 border-b border-[#4A3625]/80 bg-[#231A12]/80 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5">
        <div className="flex items-center gap-1 min-w-0">
          {assistMode === 'defense' ? (
            <Shield size={13} className="text-[#D8C7A8] shrink-0" />
          ) : (
            <Sparkles size={13} className="text-[#E5C27D] shrink-0" />
          )}
          <span
            className="text-xs font-extrabold text-[#F3E6CC] leading-snug whitespace-nowrap"
            style={{fontFamily: THEME.fontSerif}}>
            {headerTitle}
          </span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-[#3A2B1F] border border-[#8D5B2B]/70 text-[11px] font-bold text-[#E5D5B5] whitespace-nowrap shrink-0">
          {roleTag}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2.5 flex flex-col items-center justify-center text-center gap-2">
        <p className="text-[12.5px] leading-relaxed text-[#E5D5B5] font-medium break-words">
          {idleMessage}
        </p>
        {assistMode === 'off' && onEnableAssist && (
          <button
            type="button"
            onClick={onEnableAssist}
            className="px-2.5 py-1.5 rounded-lg bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7]/70 text-[#ECFDF5] text-xs font-bold transition-colors">
            攻防アシストをONにする
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Vertically scrolls a child row inside ONLY its own scroll container (`scrollTop` only).
 * Never uses `Element.scrollIntoView`, preventing browsers from horizontally scrolling
 * ancestor containers (`scrollLeft`) when scrolling inside right-aligned drawers/modals.
 */
function scrollKifuRowVertically(
  container: HTMLElement | null,
  row: HTMLElement | null,
  mode: 'center' | 'nearest',
  behavior: ScrollBehavior = 'smooth',
): void {
  if (!container || !row) return;
  const cRect = container.getBoundingClientRect();
  const rRect = row.getBoundingClientRect();
  if (cRect.height <= 0 || rRect.height <= 0) return;

  const curTop = container.scrollTop;
  const rowTopInContent = rRect.top - cRect.top + curTop;
  const rowHeight = rRect.height;

  if (mode === 'center') {
    const targetTop = Math.max(
      0,
      rowTopInContent - (container.clientHeight - rowHeight) / 2,
    );
    container.scrollTo({top: targetTop, behavior});
    return;
  }

  const rowBottomInContent = rowTopInContent + rowHeight;
  if (rowTopInContent < curTop) {
    container.scrollTo({top: Math.max(0, rowTopInContent - 8), behavior});
  } else if (rowBottomInContent > curTop + container.clientHeight) {
    container.scrollTo({
      top: Math.max(0, rowBottomInContent - container.clientHeight + 8),
      behavior,
    });
  }
}

/**
 * Scrollable Kifu Move List + Tactical Jump Buttons (`必至へ` / `詰めろへ` / `詰み筋へ`).
 * Used inside the Non-Blocking Right-Side Kifu Slide-Over Drawer.
 */
export interface ResignDrawerSummary {
  summaryLine: string;
  chips: ResignEvidenceChip[];
  turningPoints: ResignTurningPoint[];
  activeChipId: string | null;
  resignPly: number;
  isAtResignPly: boolean;
  onToggleChip: (chip: ResignEvidenceChip) => void;
  onClearChip: () => void;
  onJumpToResignPly: () => void;
}

export function InlineKifuTabContent({
  isOpen = true,
  kifu,
  leftSide = 'GOTE',
  rightSide = 'SENTE',
  activePly,
  focusedPly = null,
  focusNonce = 0,
  mateStartPly,
  tagsByPly,
  highlights,
  hisshiPlies,
  decisiveHisshiPly = null,
  tsumeroPlies,
  decisiveTsumeroPly,
  mateJumpPlies,
  closingFooterText = null,
  exportResultSummary = null,
  resignSummary = null,
  onSelectPly,
  onFocusPly,
  onJumpToHisshi,
  onJumpToTsumero,
  onJumpToMate,
  isMidGame,
}: {
  isOpen?: boolean;
  kifu: KifuEntry[];
  leftSide?: Side;
  rightSide?: Side;
  activePly: number | null;
  focusedPly?: number | null;
  focusNonce?: number;
  mateStartPly: number | null;
  tagsByPly: Record<number, KifuTagInfo>;
  highlights: GameHighlightItem[];
  hisshiPlies: number[];
  decisiveHisshiPly?: number | null;
  tsumeroPlies: number[];
  decisiveTsumeroPly: number | null;
  mateJumpPlies: number[];
  closingFooterText?: string | null;
  exportResultSummary?: string | null;
  resignSummary?: ResignDrawerSummary | null;
  onSelectPly: (ply: number) => void;
  onFocusPly?: (ply: number) => void;
  onJumpToHisshi: () => void;
  onJumpToTsumero: () => void;
  onJumpToMate: () => void;
  isMidGame: boolean;
}) {
  const leftSideLabel = leftSide === 'SENTE' ? '▲ 先手' : '△ 後手';
  const rightSideLabel = rightSide === 'SENTE' ? '▲ 先手' : '△ 後手';
  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const kifuRowRefs = useRef<Map<number, HTMLElement>>(new Map());
  const [copied, setCopied] = useState(false);
  const [pulsingPly, setPulsingPly] = useState<number | null>(null);

  const turnPairs: Array<{
    turnIndex: number;
    leftEntry: KifuEntry | null;
    rightEntry: KifuEntry | null;
  }> = [];
  for (let i = 0; i < kifu.length; i += 2) {
    const senteEntry = kifu[i] ?? null;
    const goteEntry = kifu[i + 1] ?? null;
    turnPairs.push({
      turnIndex: i / 2,
      leftEntry: leftSide === 'SENTE' ? senteEntry : goteEntry,
      rightEntry: leftSide === 'SENTE' ? goteEntry : senteEntry,
    });
  }

  // Step 1 focus scroll: smoothly center the targeted move cell inside scrollBoxRef ONLY (never ancestor scrollLeft)
  useEffect(() => {
    if (!isOpen || focusedPly === null) {
      setPulsingPly(null);
      return;
    }
    const targetEl =
      kifuRowRefs.current.get(focusedPly) ??
      scrollBoxRef.current?.querySelector<HTMLElement>(
        `[data-kifu-ply="${focusedPly}"]`,
      ) ??
      null;
    scrollKifuRowVertically(scrollBoxRef.current, targetEl, 'center', 'smooth');
    setPulsingPly(focusedPly);
    const timer = window.setTimeout(() => {
      setPulsingPly((cur) => (cur === focusedPly ? null : cur));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [isOpen, focusedPly, focusNonce]);

  // Auto-follow activePly / latest move strictly when drawer is open and no 勝敗の分かれ目 row is focused
  useEffect(() => {
    if (!isOpen || focusedPly !== null) return;
    const box = scrollBoxRef.current;
    if (!box) return;
    const activeEl =
      activePly !== null
        ? (kifuRowRefs.current.get(activePly) ??
          box.querySelector<HTMLElement>(`[data-kifu-ply="${activePly}"]`) ??
          null)
        : null;
    if (activeEl) {
      scrollKifuRowVertically(box, activeEl, 'nearest', 'auto');
    } else {
      box.scrollTop = box.scrollHeight;
    }
  }, [isOpen, activePly, focusedPly, kifu.length]);

  const hisshiCount = hisshiPlies.length;
  const activeHisshiIdx =
    activePly !== null ? hisshiPlies.indexOf(activePly) : -1;
  const primaryHisshiPly =
    decisiveHisshiPly ?? (hisshiCount > 0 ? hisshiPlies[0] : null);

  const tsumeroCount = tsumeroPlies.length;
  const activeTsumeroIdx =
    activePly !== null ? tsumeroPlies.indexOf(activePly) : -1;
  const primaryTsumeroPly =
    decisiveTsumeroPly ?? (tsumeroCount > 0 ? tsumeroPlies[0] : null);

  const targetMatePly =
    mateStartPly ??
    (mateJumpPlies.length > 0
      ? mateJumpPlies[mateJumpPlies.length - 1]
      : null);

  const handleCopy = () => {
    const text = kifu
      .map((e) => {
        const tag = tagsByPly[e.moveNumber];
        const labels: string[] = [];
        if (tag?.isCheckmate) {
          labels.push('詰み');
        } else if (tag?.autonomousMateDiscovery) {
          labels.push(
            tag.autonomousMateDiscovery.kind === 'shorter_mate'
              ? '最短詰み'
              : '読み切り',
          );
        } else if (tag?.transition) {
          labels.push(tag.transition.label);
        } else if (tag?.isMateContinuation) {
          const isOppMateCont = Boolean(
            tag.mateAttacker && tag.mateAttacker !== e.side,
          );
          labels.push(isOppMateCont ? '相手の詰み筋継続' : '詰み筋継続');
        } else if (tag?.isHisshiContinuation) {
          const isOppHisshiCont = Boolean(
            tag.tsumeroAttacker && tag.tsumeroAttacker !== e.side,
          );
          labels.push(isOppHisshiCont ? '相手の必至継続' : '必至継続');
        } else if (tag?.isCheck) {
          labels.push('王手');
        }
        const suffix = labels.length > 0 ? ` [${labels.join('・')}]` : '';
        const waivedLabel = formatWaivedResignLabel(e);
        const waived = waivedLabel ? `（${waivedLabel}）` : '';
        return `${e.moveNumber}. ${e.notation}${waived}${suffix}`;
      })
      .join('\n');
    const closingLine = exportResultSummary ?? closingFooterText;
    const fullText = closingLine ? `${text}\n${closingLine}` : text;
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(fullText)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        })
        .catch(() => {});
    }
  };

  const renderMoveCell = (
    entry: KifuEntry | null,
    colPosition: 'left' | 'right',
    keySuffix: string,
  ) => {
    if (!entry) {
      return (
        <div
          key={`empty-${keySuffix}`}
          aria-hidden="true"
          data-empty-slot="true"
          data-col={colPosition}
          className="min-h-[26px] rounded-md bg-[#E8DEC5]/30 border border-dashed border-[#C7B089]/35"
        />
      );
    }

    const ply = entry.moveNumber;
    const isSelected = activePly === ply;
    const isFocused = focusedPly === ply;
    const isPulsing = pulsingPly === ply;
    const tag = tagsByPly[ply];
    const isCheckmate = Boolean(tag?.isCheckmate);
    const autoMate = !isCheckmate
      ? (tag?.autonomousMateDiscovery ?? null)
      : null;
    const transition =
      !isCheckmate && !autoMate ? (tag?.transition ?? null) : null;
    const isMateCont = Boolean(
      !isCheckmate && !autoMate && !transition && tag?.isMateContinuation,
    );
    const isOppMateCont = Boolean(
      isMateCont && tag?.mateAttacker && tag.mateAttacker !== entry.side,
    );
    const isHisshiCont = Boolean(
      !isCheckmate &&
        !autoMate &&
        !transition &&
        !isMateCont &&
        tag?.isHisshiContinuation,
    );
    const isOppHisshiCont = Boolean(
      isHisshiCont &&
        tag?.tsumeroAttacker &&
        tag.tsumeroAttacker !== entry.side,
    );
    const isCheckOnly = Boolean(
      !isCheckmate &&
        !autoMate &&
        !transition &&
        !isMateCont &&
        !isHisshiCont &&
        tag?.isCheck,
    );
    const waivedLabel = formatWaivedResignLabel(entry);

    const hasBadges =
      (isSelected && !isFocused) ||
      waivedLabel !== null ||
      isCheckmate ||
      autoMate !== null ||
      transition !== null ||
      isMateCont ||
      isHisshiCont ||
      isCheckOnly;

    const surfaceToneClass = isFocused
      ? `bg-amber-100 ring-2 ring-amber-500 border-amber-500 shadow-sm ${
          isPulsing ? 'animate-pulse' : ''
        }`
      : isSelected
        ? 'bg-[#FDE68A]/70 ring-1 ring-[#8D5B2B] border-[#8D5B2B]'
        : isCheckmate
          ? 'bg-[#FEE2E2] hover:bg-[#FECACA] border-[#BA2B20]/45'
          : autoMate
            ? 'bg-gradient-to-r from-[#FEF3C7] to-[#FEE2E2] hover:from-[#FDE68A] hover:to-[#FECACA] border-[#D97706]'
            : transition?.isOpponentThreat
              ? transition.tier >= 3
                ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#F87171]/60'
                : 'bg-[#FFF7ED] hover:bg-[#FFEDD5] border-[#FB923C]/60'
              : transition?.kind === 'check_escaped'
                ? transition.tier >= 4
                  ? 'bg-[#ECFDF5] hover:bg-[#D1FAE5] border-[#6EE7B7]/80'
                  : transition.tier === 3
                    ? 'bg-[#F5F3FF] hover:bg-[#EDE9FE] border-[#C4B5FD]/80'
                    : 'bg-[#F0FDFA] hover:bg-[#CCFBF1] border-[#2DD4BF]/50'
                : transition?.kind === 'escaped' &&
                    transition.alsoEscapedCheck &&
                    transition.tier <= 2
                  ? 'bg-[#F0FDFA] hover:bg-[#CCFBF1] border-[#2DD4BF]/50'
                  : transition?.kind === 'escaped'
                    ? 'bg-[#ECFDF5] hover:bg-[#D1FAE5] border-[#10B981]/50'
                    : transition?.kind === 'reversal'
                      ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#BA2B20]/55'
                      : transition?.kind === 'escalate'
                        ? 'bg-[#FFEDD5] hover:bg-[#FED7AA] border-[#EA580C]/45'
                        : transition?.kind === 'reestablished'
                          ? 'bg-[#EEF2FF] hover:bg-[#E0E7FF] border-[#6366F1]/45'
                          : transition?.kind === 'initial'
                            ? transition.tier === 4
                              ? 'bg-[#D1FAE5] hover:bg-[#A7F3D0] border-[#065F46]/40'
                              : transition.tier === 3
                                ? 'bg-[#FFE4E6] hover:bg-[#FECDD3] border-[#9F1239]/45'
                                : transition.tier === 2
                                  ? 'bg-[#FEF3C7] hover:bg-[#FDE68A] border-[#D97706]/50'
                                  : 'bg-[#CCFBF1] hover:bg-[#99F6E4] border-[#0F766E]/40'
                            : isMateCont
                              ? isOppMateCont
                                ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#FCA5A5]'
                                : 'bg-[#ECFDF5] hover:bg-[#D1FAE5] border-[#6EE7B7]/80'
                              : isHisshiCont
                                ? isOppHisshiCont
                                  ? 'bg-[#FFF1F2] hover:bg-[#FFE4E6] border-[#FDA4AF]'
                                  : 'bg-[#F5F3FF] hover:bg-[#EDE9FE] border-[#C4B5FD]/70'
                                : 'bg-[#F7F1E3] hover:bg-[#E7DAC0] border-[#D6C4A4]';

    return (
      <div
        key={ply}
        ref={(el) => {
          if (el) {
            kifuRowRefs.current.set(ply, el);
          } else {
            kifuRowRefs.current.delete(ply);
          }
        }}
        data-kifu-ply={ply}
        data-ply={ply}
        data-side={entry.side}
        data-col={colPosition}
        data-focused={isFocused ? 'true' : 'false'}
        data-active={isSelected ? 'true' : 'false'}
        className={`min-w-0 flex flex-col justify-center rounded-md border px-1 py-0.5 min-h-[26px] transition-colors ${surfaceToneClass}`}>
        <button
          type="button"
          onClick={() => onSelectPly(ply)}
          data-kifu-ply={ply}
          data-testid={`inline-kifu-entry-${ply}`}
          title={isFocused ? `${ply}手目の盤面へ移動` : `${ply}手目の局面を確認`}
          className="w-full min-w-0 flex items-center gap-0.5 text-left">
          <span className="text-[11px] text-[#5C4430] shrink-0 tabular-nums font-medium">
            {ply}.
          </span>
          <span
            className={`text-xs xl:text-[12.5px] truncate leading-tight ${
              entry.side === 'SENTE'
                ? 'text-[#1D140D] font-bold'
                : 'text-[#3F2A1A] font-bold'
            }`}
            style={{fontFamily: THEME.fontSerif}}>
            {entry.notation}
          </span>
        </button>

        {hasBadges && (
          <div className="mt-0.5 flex flex-wrap items-center gap-0.5 min-w-0">
            {isSelected && !isFocused && (
              <span
                aria-label="盤面表示中"
                className="px-1.5 py-0.5 rounded bg-[#E8DEC5] text-[#4A2E14] border border-[#8D5B2B]/50 text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                表示
              </span>
            )}
            {waivedLabel && (
              <span
                data-testid={`inline-kifu-waived-resign-${ply}`}
                className="px-1 py-0.5 rounded bg-amber-100/95 text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold leading-none whitespace-nowrap shrink-0">
                （{waivedLabel}）
              </span>
            )}
            {isCheckmate ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                data-testid={`inline-kifu-mate-btn-${ply}`}
                className="px-1.5 py-0.5 rounded border border-[#FCA5A5] bg-[#BA2B20] text-[#FFFBEB] text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                詰み
              </button>
            ) : autoMate ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                title={
                  autoMate.kind === 'shorter_mate'
                    ? autoMate.previousMatePlies
                      ? `${ply}手目：最短詰み（${autoMate.previousMatePlies}手詰 → ${autoMate.matePlies}手詰へ短縮）`
                      : autoMate.matePlies
                        ? `${ply}手目：最短詰み（より短い${autoMate.matePlies}手詰を発見）`
                        : `${ply}手目：最短詰み（より短い詰みを発見）`
                    : autoMate.matePlies
                      ? `${ply}手目：読み切り（深読みで${autoMate.matePlies}手詰を発見）`
                      : `${ply}手目：読み切り（深読みで詰みを発見）`
                }
                data-testid={`inline-kifu-autonomous-mate-btn-${ply}`}
                className="px-1.5 py-0.5 rounded border border-[#FDE047] bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] text-[#FEF9C3] text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 max-w-full">
                {autoMate.kind === 'shorter_mate' ? '最短詰み' : '読み切り'}
              </button>
            ) : transition ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                title={transition.tooltip}
                data-testid={`inline-kifu-transition-btn-${ply}`}
                data-transition-kind={transition.kind}
                data-transition-tier={transition.tier}
                data-opponent-threat={
                  transition.isOpponentThreat ? 'true' : 'false'
                }
                data-also-escaped-check={
                  transition.alsoEscapedCheck ? 'true' : 'false'
                }
                className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none max-w-full break-words text-left ${getKifuTransitionBadgeClass(transition.kind, transition.tier, transition.isOpponentThreat, transition.alsoEscapedCheck)}`}>
                {transition.label}
              </button>
            ) : isMateCont ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                title={
                  isOppMateCont
                    ? tag?.matePlies
                      ? `${ply}手目：相手の詰み筋継続（残り${tag.matePlies}手詰）`
                      : `${ply}手目：相手の詰み筋継続（継続中）`
                    : tag?.matePlies
                      ? `${ply}手目：詰み筋継続（残り${tag.matePlies}手詰）`
                      : `${ply}手目：詰み筋継続`
                }
                data-testid={`inline-kifu-mate-cont-btn-${ply}`}
                className={`px-1.5 py-0.5 rounded border text-[11px] font-bold leading-none max-w-full break-words text-left ${
                  isOppMateCont
                    ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                    : 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                }`}>
                {isOppMateCont ? '相手の詰み筋継続' : '詰み筋継続'}
              </button>
            ) : isHisshiCont ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                title={
                  isOppHisshiCont
                    ? tag?.hisshiStartPly
                      ? `${ply}手目：相手の必至継続（${tag.hisshiStartPly}手目で成立）`
                      : `${ply}手目：相手の必至継続（継続中）`
                    : tag?.hisshiStartPly
                      ? `${ply}手目：必至継続（${tag.hisshiStartPly}手目で成立した必至が継続中）`
                      : `${ply}手目：必至継続`
                }
                data-testid={`inline-kifu-hisshi-cont-btn-${ply}`}
                className={`px-1.5 py-0.5 rounded border text-[11px] font-bold leading-none max-w-full break-words text-left ${
                  isOppHisshiCont
                    ? 'bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]'
                    : 'bg-[#EDE9FE] border-[#C4B5FD] text-[#5B21B6]'
                }`}>
                {isOppHisshiCont ? '相手の必至継続' : '必至継続'}
              </button>
            ) : isCheckOnly ? (
              <button
                type="button"
                onClick={() => onSelectPly(ply)}
                title={
                  tag?.isDelayingCheck
                    ? `${ply}手目：延命の王手（相手の必至は継続中）`
                    : `${ply}手目（王手）`
                }
                data-testid={`inline-kifu-check-btn-${ply}`}
                className={`px-1.5 py-0.5 rounded border text-[11px] font-bold leading-none whitespace-nowrap shrink-0 ${
                  tag?.isDelayingCheck
                    ? 'bg-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
                    : 'bg-[#BA2B20]/15 border-[#BA2B20]/45 text-[#991B1B]'
                }`}>
                王手
              </button>
            ) : null}
          </div>
        )}

        {/* Step 2 Action Cue Badge when focused from 勝敗の分かれ目 */}
        {isFocused && (
          <button
            type="button"
            onClick={() => onSelectPly(ply)}
            data-testid={`kifu-drawer-focus-cue-${ply}`}
            className="mt-0.5 pt-0.5 border-t border-amber-400/70 w-full flex items-center justify-end">
            <span className="px-1.5 py-0.5 rounded bg-[#B45309] hover:bg-[#92400E] border border-[#FDE68A] text-[#FFFBEB] text-[11px] font-extrabold leading-none whitespace-nowrap shadow-sm">
              盤面へ →
            </span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid="right-kifu-panel"
      className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Compact Resignation Diagnosis Chips & Turning-Point Jumps (ZERO numeric evals) */}
      {resignSummary && (
        <div
          data-testid="kifu-drawer-resign-summary"
          className="shrink-0 px-2.5 py-2 border-b border-[#D97706]/50 bg-[#FFFBF0] flex flex-col gap-1.5">
          <p
            className="text-xs font-bold text-[#4A2E14] leading-relaxed break-words"
            style={{fontFamily: THEME.fontSerif}}>
            {resignSummary.summaryLine}
          </p>
          {resignSummary.chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {resignSummary.chips.map((chip) => {
                const st = getResignChipStyle(chip.highlightType);
                const isActive = resignSummary.activeChipId === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => resignSummary.onToggleChip(chip)}
                    aria-pressed={isActive}
                    data-testid={`kifu-drawer-resign-chip-${chip.id}`}
                    className={`px-2 py-0.5 rounded border text-[11px] font-extrabold leading-snug break-words text-left transition-colors ${
                      isActive ? st.active : st.idle
                    }`}>
                    {chip.label}
                  </button>
                );
              })}
              {resignSummary.activeChipId && (
                <button
                  type="button"
                  onClick={resignSummary.onClearChip}
                  className="px-2 py-0.5 rounded border border-[#C7B089] bg-[#EFE5CE] text-[#2E2117] text-[11px] font-bold leading-snug whitespace-nowrap">
                  強調解除
                </button>
              )}
            </div>
          )}
          {resignSummary.turningPoints.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {resignSummary.turningPoints.map((tp) => (
                <button
                  key={`${tp.moveNumber}-${tp.reasonLabel}`}
                  type="button"
                  onClick={() => onSelectPly(tp.moveNumber)}
                  data-testid={`kifu-drawer-tp-${tp.moveNumber}`}
                  className="px-2 py-0.5 rounded border border-[#D97706]/60 bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#78350F] text-[11px] font-bold leading-snug max-w-full break-words text-left">
                  {tp.displayText}へ
                </button>
              ))}
              {!resignSummary.isAtResignPly && (
                <button
                  type="button"
                  onClick={resignSummary.onJumpToResignPly}
                  className="px-2 py-0.5 rounded border border-[#92400E] bg-[#92400E] text-[#FEF9C3] text-[11px] font-extrabold leading-snug whitespace-nowrap">
                  投了局面へ戻る
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Fixed Mini Turning-Point Summary Strip (勝敗の分かれ目・タップで該当手へ) */}
      {highlights.length > 0 ? (
        <div
          data-testid="kifu-drawer-highlights"
          className="shrink-0 px-2 py-1.5 border-b border-[#C7B089] bg-[#FAF5E9] flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5">
            <span
              className="text-xs font-extrabold text-[#5C3A1E] leading-tight"
              style={{fontFamily: THEME.fontSerif}}>
              勝敗の分かれ目（タップで該当手へ）
            </span>
            <span className="text-[11px] font-bold text-[#5C4430] tabular-nums whitespace-nowrap">
              {highlights.length}件
            </span>
          </div>
          <div className="flex flex-col gap-1 max-h-[138px] [@media(max-height:450px)]:max-h-[82px] overflow-y-auto overscroll-contain">
            {highlights.map((item) => {
              const isResignHighlight = item.label === '投了終局';
              const isFocused = !isResignHighlight && focusedPly === item.ply;
              const isCurrent = activePly === item.ply;
              const toneCls = getHighlightToneStyles(item.tone);
              return (
                <button
                  key={`${item.ply}-${item.label}`}
                  type="button"
                  onClick={() =>
                    isResignHighlight
                      ? onSelectPly(item.ply)
                      : onFocusPly
                        ? onFocusPly(item.ply)
                        : onSelectPly(item.ply)
                  }
                  aria-pressed={isFocused}
                  aria-current={isCurrent ? 'true' : undefined}
                  data-focused={isFocused ? 'true' : 'false'}
                  data-active={isCurrent ? 'true' : 'false'}
                  data-testid={
                    isResignHighlight
                      ? 'kifu-drawer-highlight-resign'
                      : `kifu-drawer-highlight-${item.ply}`
                  }
                  title={
                    item.customSummary
                      ? `${item.customSummary}${item.detail ? `（${item.detail}）` : ''} — 最終局面へ移動`
                      : `${item.ply}手目 ${item.notation}（${item.label}${item.detail ? `・${item.detail}` : ''}）を棋譜で選択`
                  }
                  className={`w-full min-h-[28px] px-1.5 py-1 rounded-md border flex flex-wrap items-center justify-between gap-1 text-left transition-colors ${
                    isFocused
                      ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-500 shadow-sm'
                      : isCurrent
                        ? 'bg-[#F7F1E3] border-[#8D5B2B] ring-1 ring-[#8D5B2B]/80'
                        : toneCls.row
                  }`}>
                  {item.customSummary ? (
                    <span
                      className="text-[11.5px] font-extrabold text-[#1D140D] break-words min-w-0 leading-snug"
                      style={{fontFamily: THEME.fontSerif}}>
                      {item.customSummary}
                    </span>
                  ) : (
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[11px] font-extrabold text-[#5C3A1E] tabular-nums whitespace-nowrap shrink-0">
                        {item.ply}手
                      </span>
                      <span
                        className="text-xs font-extrabold text-[#1D140D] truncate"
                        style={{fontFamily: THEME.fontSerif}}>
                        {item.notation}
                      </span>
                    </div>
                  )}
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0 ${toneCls.pill}`}>
                    {item.badgeLabel ?? item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (hisshiCount > 0 || tsumeroCount > 0 || targetMatePly !== null) ? (
        <div
          data-testid="right-kifu-shortcuts"
          className="shrink-0 px-2 py-1.5 border-b border-[#C7B089] bg-[#FAF5E9] flex flex-wrap items-center gap-1">
          {tsumeroCount > 0 && primaryTsumeroPly !== null && (
            <button
              type="button"
              onClick={onJumpToTsumero}
              data-testid="right-kifu-tsumero-btn"
              title={`有効な詰めろ局面へ（勝敗の分岐点：${primaryTsumeroPly}手目・全${tsumeroCount}件）`}
              className="h-[28px] px-2 rounded bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-[11.5px] font-extrabold whitespace-nowrap tabular-nums transition-colors">
              {activeTsumeroIdx >= 0 && tsumeroCount > 1
                ? `詰めろ ${activeTsumeroIdx + 1}/${tsumeroCount}`
                : '詰めろへ'}
            </button>
          )}
          {hisshiCount > 0 && primaryHisshiPly !== null && (
            <button
              type="button"
              onClick={onJumpToHisshi}
              data-testid="right-kifu-hisshi-btn"
              title={`必至確定局面へ（${primaryHisshiPly}手目・全${hisshiCount}件）`}
              className="h-[28px] px-2 rounded bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-[11.5px] font-extrabold whitespace-nowrap tabular-nums transition-colors">
              {activeHisshiIdx >= 0 && hisshiCount > 1
                ? `必至 ${activeHisshiIdx + 1}/${hisshiCount}`
                : '必至へ'}
            </button>
          )}
          {targetMatePly !== null && (
            <button
              type="button"
              onClick={onJumpToMate}
              data-testid="right-kifu-mate-btn"
              title={`${targetMatePly}手目の詰み筋局面へ`}
              className="h-[28px] px-2 rounded bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-[11.5px] font-extrabold inline-flex items-center gap-0.5 whitespace-nowrap transition-colors">
              <Sparkles size={11} className="shrink-0" />
              詰み筋へ
            </button>
          )}
        </div>
      ) : null}

      {/* Minimal Board-Synced 2-Column Header (aligned directly to the 2 move columns; updates on 盤面反転) */}
      <div
        data-testid="kifu-drawer-side-header"
        data-left-side={leftSide}
        data-right-side={rightSide}
        className="shrink-0 px-1.5 py-1 border-b border-[#C7B089] bg-[#E8DEC5] grid grid-cols-2 gap-1.5 text-center">
        <span
          data-testid="kifu-drawer-left-label"
          className="text-xs font-extrabold text-[#3A2C21] leading-tight whitespace-nowrap truncate"
          style={{fontFamily: THEME.fontSerif}}>
          {leftSideLabel}
        </span>
        <span
          data-testid="kifu-drawer-right-label"
          className="text-xs font-extrabold text-[#3A2C21] leading-tight whitespace-nowrap truncate"
          style={{fontFamily: THEME.fontSerif}}>
          {rightSideLabel}
        </span>
      </div>

      {/* Scrollable Compact 2-Column Kifu Grid (Left/Right column order synced with board players) */}
      <div
        ref={scrollBoxRef}
        className="relative flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-1.5 bg-[#EFE5CE]">
        {kifu.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-3 py-4 gap-1.5 text-[#4E3E2E]">
            <Info size={18} className="opacity-75" />
            <p className="text-[13px] font-bold">まだ着手はありません</p>
            <p className="text-xs leading-relaxed">
              対局が進むと盤面の左右に合わせた2列で公式棋譜が記録されます
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {/* Ply 0 (開始局面) — Full-width top button */}
            <button
              type="button"
              ref={(el) => {
                if (el) {
                  kifuRowRefs.current.set(0, el);
                } else {
                  kifuRowRefs.current.delete(0);
                }
              }}
              onClick={() => onSelectPly(0)}
              data-kifu-ply={0}
              data-ply={0}
              data-active={activePly === 0 ? 'true' : 'false'}
              data-testid="inline-kifu-entry-0"
              title="開始局面（0手目）を確認"
              className={`col-span-2 w-full min-h-[28px] px-2 py-1 rounded-md border flex items-center justify-center gap-1.5 text-xs font-bold transition-colors ${
                activePly === 0
                  ? 'bg-[#D97706]/20 ring-1 ring-[#8D5B2B] border-[#8D5B2B] text-[#1D140D]'
                  : 'bg-[#F7F1E3]/85 hover:bg-[#E2D3B2] border-[#C7B089] text-[#4A3828]'
              }`}>
              <span className="text-[11px] text-[#5C4430] tabular-nums">
                0.
              </span>
              <span style={{fontFamily: THEME.fontSerif}}>開始局面</span>
              {activePly === 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#E8DEC5] text-[#4A2E14] border border-[#8D5B2B]/45 text-[11px] font-extrabold leading-none whitespace-nowrap">
                  表示中
                </span>
              )}
            </button>

            {turnPairs.map(({turnIndex, leftEntry, rightEntry}) => (
              <React.Fragment key={turnIndex}>
                {renderMoveCell(leftEntry, 'left', `${turnIndex}-l`)}
                {renderMoveCell(rightEntry, 'right', `${turnIndex}-r`)}
              </React.Fragment>
            ))}

            {closingFooterText && (
              <div
                data-testid="kifu-drawer-closing-footer"
                className="col-span-2 w-full px-2 py-1.5 rounded-md border border-[#D97706]/60 bg-amber-50/95 text-center text-xs font-extrabold text-[#78350F] leading-relaxed break-words"
                style={{fontFamily: THEME.fontSerif}}>
                {closingFooterText}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Copy Bar when moves exist */}
      {kifu.length > 0 && (
        <div className="shrink-0 px-2 py-1.5 border-t border-[#C7B089] bg-[#F7F1E3] flex items-center justify-between gap-1.5 text-[11.5px]">
          <span
            className={`leading-tight ${
              focusedPly !== null
                ? 'text-[#92400E] font-extrabold'
                : 'text-[#523E2D]'
            }`}>
            {focusedPly !== null
              ? '選択中の手を押すと盤面へ移動'
              : isMidGame
                ? '手を押して局面確認'
                : '手を押して振り返り'}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="px-2 py-1 rounded bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#C7B089] text-[#1D140D] text-xs font-bold whitespace-nowrap shrink-0 transition-colors">
            {copied ? 'コピー済' : '棋譜コピー'}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Non-Blocking Right-Side Kifu Slide-Over Drawer.
 * Anchored strictly over the Right outer panel area (`position: absolute`, `right-0`, `z-30`)
 * with NO blocking backdrop so the center 9x9 Shogi board and BOTH wooden Komadai remain
 * 100% unobstructed and interactive at all times!
 */
export function KifuSlideDrawer({
  isOpen,
  drawerRef,
  kifu,
  leftSide = 'GOTE',
  rightSide = 'SENTE',
  activePly,
  focusedPly = null,
  focusNonce = 0,
  totalPlies,
  isReviewing,
  isMidGame,
  mateStartPly,
  tagsByPly,
  highlights,
  hisshiPlies,
  decisiveHisshiPly = null,
  tsumeroPlies,
  decisiveTsumeroPly,
  mateJumpPlies,
  closingFooterText = null,
  exportResultSummary = null,
  resignSummary = null,
  onSelectPly,
  onFocusPly,
  onStep,
  onReturnLatest,
  onJumpToHisshi,
  onJumpToTsumero,
  onJumpToMate,
  onClose,
}: {
  isOpen: boolean;
  drawerRef: React.RefObject<HTMLDivElement>;
  kifu: KifuEntry[];
  leftSide?: Side;
  rightSide?: Side;
  activePly: number | null;
  focusedPly?: number | null;
  focusNonce?: number;
  totalPlies: number;
  isReviewing: boolean;
  isMidGame: boolean;
  mateStartPly: number | null;
  tagsByPly: Record<number, KifuTagInfo>;
  highlights: GameHighlightItem[];
  hisshiPlies: number[];
  decisiveHisshiPly?: number | null;
  tsumeroPlies: number[];
  decisiveTsumeroPly: number | null;
  mateJumpPlies: number[];
  closingFooterText?: string | null;
  exportResultSummary?: string | null;
  resignSummary?: ResignDrawerSummary | null;
  onSelectPly: (ply: number) => void;
  onFocusPly?: (ply: number) => void;
  onStep: (delta: -1 | 1) => void;
  onReturnLatest: () => void;
  onJumpToHisshi: () => void;
  onJumpToTsumero: () => void;
  onJumpToMate: () => void;
  onClose: () => void;
}) {
  const currentStepPly = isReviewing && activePly !== null ? activePly : totalPlies;
  const canStepPrev = currentStepPly > 0;
  const canStepNext = isReviewing && activePly !== null && activePly < totalPlies;

  // Blur any focused button inside the drawer when closing so off-screen focus never triggers horizontal scroll
  useEffect(() => {
    if (!isOpen && drawerRef.current) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && drawerRef.current.contains(active)) {
        active.blur();
      }
    }
  }, [isOpen, drawerRef]);

  return (
    <div
      ref={drawerRef}
      role="region"
      aria-label="公式棋譜ドロワー"
      aria-hidden={!isOpen}
      data-testid="kifu-slide-drawer"
      data-open={isOpen ? 'true' : 'false'}
      className={`absolute top-0 bottom-0 right-0 z-30 w-[168px] sm:w-[178px] md:w-[196px] lg:w-[216px] xl:w-[244px] 2xl:w-[262px] p-1.5 xl:p-2 [@media(max-height:450px)]:p-1 transition-all duration-200 ease-out ${
        isOpen
          ? 'translate-x-0 opacity-100 pointer-events-auto visible'
          : 'translate-x-full opacity-0 pointer-events-none invisible'
      }`}>
      <div className="w-full h-full flex flex-col rounded-xl bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] shadow-2xl overflow-hidden">
        {/* Drawer Header */}
        <div className="shrink-0 px-2.5 py-2 [@media(max-height:450px)]:py-1.5 bg-[#2E2117] text-[#F7F1E3] border-b border-[#8D5B2B] flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Info size={14} className="text-[#E5C27D] shrink-0" />
            <h3
              className="text-xs sm:text-sm font-extrabold truncate"
              style={{fontFamily: THEME.fontSerif}}>
              公式棋譜（{kifu.length}手）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="kifu-drawer-close"
            aria-label="棋譜ドロワーを閉じる"
            className="w-7 h-7 rounded-lg bg-[#4A3625] hover:bg-[#5E4530] border border-[#8D5B2B] text-[#FFFBEB] flex items-center justify-center shrink-0 transition-colors">
            <X size={15} />
          </button>
        </div>

        {/* Step Navigation Row (◀ / ▶ / 対局へ・最新へ) — Fixed 3-column grid so ◀/▶ NEVER shift when entering/exiting review */}
        <div className="shrink-0 px-1.5 lg:px-2 py-1.5 bg-[#FAF5E9] border-b border-[#C7B089] grid grid-cols-[1fr_1fr_50px] lg:grid-cols-[1fr_1fr_56px] items-center gap-1">
          <button
            type="button"
            onClick={() => onStep(-1)}
            disabled={!canStepPrev}
            data-testid="kifu-drawer-prev"
            title="1手戻る (←)"
            className="w-full h-[30px] px-0.5 rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] lg:text-[11.5px] font-extrabold whitespace-nowrap transition-colors">
            ◀ <span className="hidden lg:inline">1手</span>戻る
          </button>
          <button
            type="button"
            onClick={() => onStep(1)}
            disabled={!canStepNext}
            data-testid="kifu-drawer-next"
            title="1手進む (→)"
            className="w-full h-[30px] px-0.5 rounded-lg bg-[#EFE5CE] hover:bg-[#E2D3B2] disabled:opacity-40 border border-[#8D5B2B] text-[#1D140D] text-[11px] lg:text-[11.5px] font-extrabold whitespace-nowrap transition-colors">
            ▶ <span className="hidden lg:inline">1手</span>進む
          </button>
          <button
            type="button"
            onClick={onReturnLatest}
            disabled={!isReviewing}
            data-testid="kifu-drawer-return"
            title={isMidGame ? '最新局面へ戻って対局を再開' : '最終局面へ戻る'}
            className="w-full h-[30px] rounded-lg bg-[#BA2B20] hover:bg-[#9E2219] disabled:bg-[#DFD2B5] disabled:text-[#5C4430] disabled:opacity-65 text-[#FFFBEB] text-[11px] font-extrabold whitespace-nowrap transition-colors">
            {isMidGame ? '対局へ' : '最新へ'}
          </button>
        </div>

        {/* Full Scrollable Kifu List + Turning-Point Mini Summary + Attacker Badges */}
        <InlineKifuTabContent
          isOpen={isOpen}
          kifu={kifu}
          leftSide={leftSide}
          rightSide={rightSide}
          activePly={activePly}
          focusedPly={focusedPly}
          focusNonce={focusNonce}
          mateStartPly={mateStartPly}
          tagsByPly={tagsByPly}
          highlights={highlights}
          hisshiPlies={hisshiPlies}
          decisiveHisshiPly={decisiveHisshiPly}
          tsumeroPlies={tsumeroPlies}
          decisiveTsumeroPly={decisiveTsumeroPly}
          mateJumpPlies={mateJumpPlies}
          closingFooterText={closingFooterText}
          exportResultSummary={exportResultSummary}
          resignSummary={resignSummary}
          onSelectPly={onSelectPly}
          onFocusPly={onFocusPly}
          onJumpToHisshi={onJumpToHisshi}
          onJumpToTsumero={onJumpToTsumero}
          onJumpToMate={onJumpToMate}
          isMidGame={isMidGame}
        />
      </div>
    </div>
  );
}
