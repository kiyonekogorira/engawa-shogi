import {getConfig, MatchMode, THEME, TimeControlMode} from './constants';
import {AttackAssistLevel} from './endgameAnalyzer';
import {
  DefenseSafetyKind,
  HintKind,
  ResignHighlightType,
  ResignSquare,
} from './shogiAI';
import {
  AttackAssistThreatSummary,
  BasePieceType,
  CastleDetection,
  detectCastleFormation,
  getKingThreatLevel,
  HAND_ORDER,
  HandPieceType,
  isInCheck,
  KingThreatLevel,
  MateTsumeroAnalysis,
  NyugyokuStatus,
  oppositeSide,
  PIECE_KANJI,
  PIECE_SIZE_SCALE,
  ResolvedKingThreat,
  ShogiMove,
  ShogiState,
  Side,
  FULLWIDTH_FILES,
  KANJI_RANKS,
} from './shogiEngine';
import {drawAsset} from './utils/helper';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HandSlotRect extends Rect {
  pieceType: HandPieceType;
}

export interface BoardLayout {
  isPortrait: boolean;
  /** True when Landscape renders side columns as dedicated DOM panels and canvas renders only the 1:1 Kaya board. */
  boardOnly: boolean;
  canvasWidth: number;
  canvasHeight: number;
  boardRect: Rect;
  gridRect: Rect;
  cellSize: number;
  oppTrayRect: Rect;
  playerTrayRect: Rect;
  oppHandSlots: HandSlotRect[];
  playerHandSlots: HandSlotRect[];
  oppCardRect: Rect;
  playerCardRect: Rect;
  oppMateCardRect: Rect;
  playerMateCardRect: Rect;
  teacupRect: Rect | null;
}

export interface MoveAnimation {
  pieceType: BasePieceType;
  side: Side;
  promotedBefore: boolean;
  promotedAfter: boolean;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  toRow: number;
  toCol: number;
  elapsed: number;
  duration: number;
  isPromotion: boolean;
  isCapture: boolean;
  isDrop?: boolean;
  fromRow?: number;
  fromCol?: number;
  capturedPieceType?: BasePieceType;
  capturedPromoted?: boolean;
  capturedSide?: Side;
}

export interface KifuPreviewOrigin {
  side: Side;
  isDrop: boolean;
  pieceType: BasePieceType;
  fromRow?: number;
  fromCol?: number;
  toRow: number;
  toCol: number;
}

export interface LandingGlint {
  row: number;
  col: number;
  elapsed: number;
  duration: number;
  isPromotion: boolean;
  isCapture: boolean;
  isDrop: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  rotation: number;
  vRot: number;
  gravity?: number;
  sway?: number;
}

export interface CalloutBanner {
  text: string;
  subtext?: string;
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
  elapsed: number;
  duration: number;
  isEndBanner?: boolean;
  /** 'top' docks the notice cleanly near the upper rim of the board without blocking central squares. */
  placement?: 'center' | 'top';
}

export interface AftermathCanvasInfo {
  outcome: 'WIN' | 'LOSS' | 'DRAW';
  shortTitle: string;
  reasonLabel: string;
  moves: number;
}

export interface ReviewCanvasInfo {
  ply: number;
  totalPlies: number;
  isMateStart: boolean;
  isHisshi?: boolean;
  isTsumeroNogare?: boolean;
  isTsumero?: boolean;
  isNitesuki?: boolean;
  tsumeroPlies?: 1 | 3 | null;
  matePlies?: number | null;
  isMidGamePreview?: boolean;
}

export interface FurigomaAnim {
  active: boolean;
  elapsed: number;
  duration: number;
  /** true = 歩 (表 / Sente), false = と (裏 / Gote) */
  results: boolean[];
  resolvedSide: Side;
  completed: boolean;
}

export interface LegalTargetRenderInfo {
  row: number;
  col: number;
  isCapture: boolean;
  defenseSafety?: DefenseSafetyKind | null;
  attackLevel?: AttackAssistLevel | null;
}

export interface ResignBoardHighlight {
  highlightType: ResignHighlightType;
  squares: ResignSquare[];
  highlightHandSides?: {side: Side; pieces: HandPieceType[]}[];
}

export interface RenderContextState {
  shogi: ShogiState;
  matchMode: MatchMode;
  /** Visual bottom side on screen (changes when 盤面反転 is toggled). */
  playerSide: Side;
  /** Actual human-controlled side in vs_ai (defaults to playerSide when not flipped). */
  humanSide?: Side;
  selectedSquare: {row: number; col: number} | null;
  selectedHand: HandPieceType | null;
  selectedHandSide?: Side | null;
  legalTargets: LegalTargetRenderInfo[];
  hintMove: ShogiMove | null;
  hintKind: HintKind | null;
  hintMatePlies: 1 | 3 | 5 | 7 | null;
  /** Canonical owner side of `hintMove` (allows highlighting attacker's Komadai even on opponent's turn). */
  hintOwnerSide?: Side | null;
  /** Optional step-2 follow-up move for 2-step attack paths (`① → ②` on the board). */
  hintFollowUpMove?: ShogiMove | null;
  /** True when `hintMove` previews a non-turn undefended threat (`放置時の狙い筋`). */
  hintIsUndefendedThreat?: boolean;
  mateCheckEnabled: boolean;
  mateAnalysis: MateTsumeroAnalysis | null;
  mateContinuationAttacker?: Side | null;
  attackAssist?: AttackAssistThreatSummary | null;
  missedMatePlies: 1 | 3 | 5 | 7 | null;
  cursor: {row: number; col: number} | null;
  hoverSquare: {row: number; col: number} | null;
  hoverHand: HandPieceType | null;
  hoverHandSide?: Side | null;
  reviewInspectActive?: boolean;
  aiThinking: boolean;
  spectatorPaused: boolean;
  opponentLabel: string;
  playerLabel: string;
  timeMode: TimeControlMode;
  clocks: Record<Side, {mainSec: number; byoyomiSec: number; inByoyomi: boolean}>;
  nyugyokuPlayer: NyugyokuStatus;
  nyugyokuAi: NyugyokuStatus;
  moveAnim: MoveAnimation | null;
  previewOrigin?: KifuPreviewOrigin | null;
  landingGlint?: LandingGlint | null;
  particles: Particle[];
  callout: CalloutBanner | null;
  furigoma: FurigomaAnim | null;
  aftermathInfo: AftermathCanvasInfo | null;
  reviewInfo?: ReviewCanvasInfo | null;
  /** Active interactive highlight from a tapped resignation diagnosis evidence chip. */
  resignHighlight?: ResignBoardHighlight | null;
  shakeTime: number;
  shakeMag: number;
  elapsedTime: number;
  /** Hides the lower-left decorative teacup when Landscape Left-column Defense Assist occupies that slot. */
  hideTeacup?: boolean;
}

/**
 * Converts canonical (row, col) <-> visual (vRow, vCol) taking player perspective into account.
 * When player is GOTE, board flips 180° so player's camp is always at the bottom!
 */
export function toVisualCoords(
  row: number,
  col: number,
  playerSide: Side,
): {vRow: number; vCol: number} {
  if (playerSide === 'SENTE') {
    return {vRow: row, vCol: col};
  }
  return {vRow: 8 - row, vCol: 8 - col};
}

export function fromVisualCoords(
  vRow: number,
  vCol: number,
  playerSide: Side,
): {row: number; col: number} {
  if (playerSide === 'SENTE') {
    return {row: vRow, col: vCol};
  }
  return {row: 8 - vRow, col: 8 - vCol};
}

/**
 * Computes exact layout geometry for both landscape (1376x768) and portrait (768x1152).
 * All asset aspect ratios are respected strictly from constants.ts.
 */
export function computeBoardLayout(
  canvasWidth: number,
  canvasHeight: number,
): BoardLayout {
  const isPortrait = canvasHeight > canvasWidth;
  const boardOnly = canvasWidth === canvasHeight;
  const boardAspect = getConfig('assetShogiBoardAspectRatio');
  const trayAspect = getConfig('assetKomadaiAspectRatio');

  if (boardOnly) {
    // Landscape 3-column mode: dedicated aspect-locked 1:1 Kaya board canvas flanked by DOM side columns
    // Slight 5.5% margin (~21px/side) ensures the board's drop shadow fades smoothly onto the unified DOM tatami backdrop
    const boardH = Math.floor(canvasHeight * 0.945);
    const boardW = Math.floor(boardH * boardAspect);
    const boardX = Math.floor((canvasWidth - boardW) / 2);
    const boardY = Math.floor((canvasHeight - boardH) / 2);

    const gridInset = Math.floor(boardW * 0.095);
    const gridSize = boardW - gridInset * 2;
    const cellSize = gridSize / 9;
    const gridRect: Rect = {
      x: boardX + gridInset,
      y: boardY + gridInset,
      w: gridSize,
      h: gridSize,
    };

    const emptyRect: Rect = {x: 0, y: 0, w: 0, h: 0};
    return {
      isPortrait: false,
      boardOnly: true,
      canvasWidth,
      canvasHeight,
      boardRect: {x: boardX, y: boardY, w: boardW, h: boardH},
      gridRect,
      cellSize,
      oppTrayRect: emptyRect,
      playerTrayRect: emptyRect,
      oppHandSlots: [],
      playerHandSlots: [],
      oppCardRect: emptyRect,
      playerCardRect: emptyRect,
      oppMateCardRect: emptyRect,
      playerMateCardRect: emptyRect,
      teacupRect: null,
    };
  }

  if (!isPortrait) {
    // Landscape: Board centered, Opponent left, Player right, Teacup upper-right accent
    const boardH = Math.floor(canvasHeight * 0.91);
    const boardW = Math.floor(boardH * boardAspect);
    const boardX = Math.floor((canvasWidth - boardW) / 2);
    const boardY = Math.floor((canvasHeight - boardH) / 2);

    const gridInset = Math.floor(boardW * 0.095);
    const gridSize = boardW - gridInset * 2;
    const cellSize = gridSize / 9;
    const gridRect: Rect = {
      x: boardX + gridInset,
      y: boardY + gridInset,
      w: gridSize,
      h: gridSize,
    };

    const sideMargin = boardX;
    const traySize = Math.min(Math.floor(sideMargin * 0.78), 236);
    const trayW = Math.floor(traySize * trayAspect);
    const trayH = traySize;

    const leftCenterX = Math.floor(boardX / 2);
    const rightCenterX = Math.floor(boardX + boardW + (canvasWidth - (boardX + boardW)) / 2);

    // Opponent Column (left): Nameplate -> Opponent Komadai -> Opponent Threat Status Card -> Teacup
    const sideCardH = 92;
    const colGap = 10;
    const mateCardH = 104;
    const oppCardRect: Rect = {
      x: leftCenterX - Math.floor(trayW / 2),
      y: boardY + 10,
      w: trayW,
      h: sideCardH,
    };
    const oppTrayRect: Rect = {
      x: leftCenterX - Math.floor(trayW / 2),
      y: oppCardRect.y + oppCardRect.h + colGap,
      w: trayW,
      h: trayH,
    };
    // Symmetric Opponent Threat Card directly beneath Opponent's Komadai (zero overlap)
    const oppMateCardRect: Rect = {
      x: leftCenterX - Math.floor(trayW / 2),
      y: oppTrayRect.y + oppTrayRect.h + colGap,
      w: trayW,
      h: mateCardH,
    };

    // Player Column (right): Upper space reserved for Defense Assist -> Player Attack Card -> Player Komadai -> Nameplate
    const playerCardRect: Rect = {
      x: rightCenterX - Math.floor(trayW / 2),
      y: boardY + boardH - sideCardH - 10,
      w: trayW,
      h: sideCardH,
    };
    const playerTrayRect: Rect = {
      x: rightCenterX - Math.floor(trayW / 2),
      y: playerCardRect.y - trayH - colGap,
      w: trayW,
      h: trayH,
    };
    // Symmetric Player Attack Card directly above Player's Komadai
    const playerMateCardRect: Rect = {
      x: rightCenterX - Math.floor(trayW / 2),
      y: playerTrayRect.y - mateCardH - colGap,
      w: trayW,
      h: mateCardH,
    };

    // Yunomi teacup decorative prop (lower-left corner on tatami, cleanly clear below oppMateCardRect)
    const teacupSize = Math.min(106, Math.floor(sideMargin * 0.34));
    const teacupAspect = getConfig('assetYunomiAspectRatio');
    const teacupRect: Rect = {
      x: leftCenterX - Math.floor((teacupSize * teacupAspect) / 2),
      y: boardY + boardH - teacupSize - 18,
      w: Math.floor(teacupSize * teacupAspect),
      h: teacupSize,
    };

    const oppHandSlots = computeHandSlots(oppTrayRect, false);
    const playerHandSlots = computeHandSlots(playerTrayRect, false);

    return {
      isPortrait: false,
      boardOnly: false,
      canvasWidth,
      canvasHeight,
      boardRect: {x: boardX, y: boardY, w: boardW, h: boardH},
      gridRect,
      cellSize,
      oppTrayRect,
      playerTrayRect,
      oppHandSlots,
      playerHandSlots,
      oppCardRect,
      playerCardRect,
      oppMateCardRect,
      playerMateCardRect,
      teacupRect,
    };
  } else {
    // Portrait (768 x 1152): Aspect-locked board in middle with roomier Top & Bottom wooden Komadai trays
    // Both Opponent & Player rows place a compact Status Card directly beside their spacious Komadai!
    const boardW = Math.floor(canvasWidth * 0.92);
    const boardH = Math.floor(boardW / boardAspect);
    const boardX = Math.floor((canvasWidth - boardW) / 2);
    const boardY = Math.floor((canvasHeight - boardH) / 2);

    const gridInset = Math.floor(boardW * 0.095);
    const gridSize = boardW - gridInset * 2;
    const cellSize = gridSize / 9;
    const gridRect: Rect = {
      x: boardX + gridInset,
      y: boardY + gridInset,
      w: gridSize,
      h: gridSize,
    };

    const topSpace = boardY - 8;
    const bandH = Math.min(208, topSpace - 4);
    const cardW = Math.floor(boardW * 0.36);
    const trayGap = 10;
    const trayW = boardW - cardW - trayGap;
    const stackGap = 6;
    const infoCardH = Math.floor((bandH - stackGap) * 0.45);
    const statusCardH = bandH - stackGap - infoCardH;

    const topBandY = boardY - bandH - 8;
    const oppCardRect: Rect = {
      x: boardX,
      y: topBandY,
      w: cardW,
      h: infoCardH,
    };
    const oppMateCardRect: Rect = {
      x: boardX,
      y: topBandY + infoCardH + stackGap,
      w: cardW,
      h: statusCardH,
    };
    const oppTrayRect: Rect = {
      x: boardX + cardW + trayGap,
      y: topBandY,
      w: trayW,
      h: bandH,
    };

    const botBandY = boardY + boardH + 8;
    const playerTrayRect: Rect = {
      x: boardX,
      y: botBandY,
      w: trayW,
      h: bandH,
    };
    const playerMateCardRect: Rect = {
      x: boardX + trayW + trayGap,
      y: botBandY,
      w: cardW,
      h: statusCardH,
    };
    const playerCardRect: Rect = {
      x: boardX + trayW + trayGap,
      y: botBandY + statusCardH + stackGap,
      w: cardW,
      h: infoCardH,
    };

    const oppHandSlots = computeHandSlots(oppTrayRect, true);
    const playerHandSlots = computeHandSlots(playerTrayRect, true);

    return {
      isPortrait: true,
      boardOnly: false,
      canvasWidth,
      canvasHeight,
      boardRect: {x: boardX, y: boardY, w: boardW, h: boardH},
      gridRect,
      cellSize,
      oppTrayRect,
      playerTrayRect,
      oppHandSlots,
      playerHandSlots,
      oppCardRect,
      playerCardRect,
      oppMateCardRect,
      playerMateCardRect,
      teacupRect: null,
    };
  }
}

function computeHandSlots(tray: Rect, wideMode: boolean): HandSlotRect[] {
  const padX = Math.floor(tray.w * (wideMode ? 0.065 : 0.1));
  const padY = Math.floor(tray.h * (wideMode ? 0.075 : 0.1));
  const innerX = tray.x + padX;
  const innerY = tray.y + padY;
  const innerW = tray.w - padX * 2;
  const innerH = tray.h - padY * 2;

  const slots: HandSlotRect[] = [];
  if (wideMode) {
    // 4 on top row, 3 on bottom row
    const cols = 4;
    const rows = 2;
    const cw = innerW / cols;
    const ch = innerH / rows;
    HAND_ORDER.forEach((pt, idx) => {
      const r = idx < 4 ? 0 : 1;
      const c = idx < 4 ? idx : idx - 4;
      const rowOffset = r === 1 ? cw * 0.5 : 0;
      slots.push({
        pieceType: pt,
        x: innerX + c * cw + rowOffset,
        y: innerY + r * ch,
        w: cw,
        h: ch,
      });
    });
  } else {
    // Square tray: 3-2-2 or 3-3-1 neat grid (4+3 in 3x3 layout: R,B,G / S,N,L / P centered)
    const rows = 3;
    const cols = 3;
    const cw = innerW / cols;
    const ch = innerH / rows;
    const positions: [number, number][] = [
      [0, 0],
      [0, 1],
      [0, 2],
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 1], // 歩 centered at bottom
    ];
    HAND_ORDER.forEach((pt, idx) => {
      const [r, c] = positions[idx];
      slots.push({
        pieceType: pt,
        x: innerX + c * cw,
        y: innerY + r * ch,
        w: cw,
        h: ch,
      });
    });
  }
  return slots;
}

export function getSquareCenter(
  layout: BoardLayout,
  row: number,
  col: number,
  playerSide: Side,
): {x: number; y: number} {
  const {vRow, vCol} = toVisualCoords(row, col, playerSide);
  return {
    x: layout.gridRect.x + (vCol + 0.5) * layout.cellSize,
    y: layout.gridRect.y + (vRow + 0.5) * layout.cellSize,
  };
}

export type CanvasHitResult =
  | {kind: 'BOARD'; row: number; col: number}
  | {kind: 'PLAYER_HAND'; pieceType: HandPieceType}
  | {kind: 'OPP_HAND'; pieceType: HandPieceType}
  | {kind: 'OUTSIDE'};

/**
 * Exact pointer/touch hit-test against board squares and both Komadai hand trays.
 * On touch (`generousTouch = true`), adds a subtle 4px ergonomic margin around hand slots.
 */
export function hitTestCanvas(
  x: number,
  y: number,
  layout: BoardLayout,
  playerSide: Side,
  generousTouch = false,
): CanvasHitResult {
  const {gridRect, cellSize} = layout;
  if (
    x >= gridRect.x &&
    x <= gridRect.x + gridRect.w &&
    y >= gridRect.y &&
    y <= gridRect.y + gridRect.h
  ) {
    const vCol = Math.min(8, Math.max(0, Math.floor((x - gridRect.x) / cellSize)));
    const vRow = Math.min(8, Math.max(0, Math.floor((y - gridRect.y) / cellSize)));
    const {row, col} = fromVisualCoords(vRow, vCol, playerSide);
    return {kind: 'BOARD', row, col};
  }

  const pad = generousTouch ? 6 : 0;
  for (const slot of layout.playerHandSlots) {
    if (
      x >= slot.x - pad &&
      x <= slot.x + slot.w + pad &&
      y >= slot.y - pad &&
      y <= slot.y + slot.h + pad
    ) {
      return {kind: 'PLAYER_HAND', pieceType: slot.pieceType};
    }
  }

  for (const slot of layout.oppHandSlots) {
    if (
      x >= slot.x - pad &&
      x <= slot.x + slot.w + pad &&
      y >= slot.y - pad &&
      y <= slot.y + slot.h + pad
    ) {
      return {kind: 'OPP_HAND', pieceType: slot.pieceType};
    }
  }

  return {kind: 'OUTSIDE'};
}

function formatClockText(clock: {
  mainSec: number;
  byoyomiSec: number;
  inByoyomi: boolean;
}): string {
  if (clock.inByoyomi) {
    return `秒読み ${Math.ceil(Math.max(0, clock.byoyomiSec))}秒`;
  }
  const s = Math.ceil(Math.max(0, clock.mainSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws a single Shogi wooden piece preserving the exact aspect ratio of koma_wood_blank / koma_promoted_blank.
 */
function drawShogiPiece(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  cx: number,
  cy: number,
  maxCellSize: number,
  pieceType: BasePieceType,
  promoted: boolean,
  isOpponentVisual: boolean,
  isAiOwner: boolean,
  scaleMult = 1,
  flipScaleX = 1,
  alpha = 1,
  lifted = false,
) {
  const aspect = promoted
    ? getConfig('assetKomaPromotedAspectRatio')
    : getConfig('assetKomaWoodAspectRatio');
  const sizeRatio = PIECE_SIZE_SCALE[pieceType] ?? 0.92;
  const h = Math.max(10, maxCellSize * 0.9 * sizeRatio * scaleMult);
  const w = h * aspect;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(cx, cy);
  if (isOpponentVisual) {
    ctx.rotate(Math.PI);
  }
  ctx.scale(flipScaleX, 1);

  // Soft wooden contact shadow
  ctx.save();
  ctx.shadowColor = lifted ? 'rgba(20, 12, 5, 0.45)' : 'rgba(20, 12, 5, 0.30)';
  ctx.shadowBlur = lifted ? 12 : 4;
  ctx.shadowOffsetX = lifted ? 3 : 1.5;
  ctx.shadowOffsetY = lifted ? 6 : 2.5;

  const img = promoted ? assets['koma_promoted_blank'] : assets['koma_wood_blank'];
  drawAsset(ctx, img, -w / 2, -h / 2, w, h, (fctx) => {
    // Fallback pentagonal wooden piece
    fctx.fillStyle = promoted ? '#E5A852' : '#F2DDA8';
    fctx.strokeStyle = promoted ? THEME.vermilion : '#7A542A';
    fctx.lineWidth = 2;
    fctx.beginPath();
    fctx.moveTo(0, -h * 0.48);
    fctx.lineTo(w * 0.36, -h * 0.34);
    fctx.lineTo(w * 0.48, h * 0.48);
    fctx.lineTo(-w * 0.48, h * 0.48);
    fctx.lineTo(-w * 0.36, -h * 0.34);
    fctx.closePath();
    fctx.fill();
    fctx.stroke();
  });
  ctx.restore();

  // Calligraphy Kanji overlay
  let kanji: string;
  if (pieceType === 'K') {
    kanji = isAiOwner ? '王' : '玉';
  } else {
    kanji = promoted
      ? PIECE_KANJI[pieceType].promoted
      : PIECE_KANJI[pieceType].unpromoted;
  }

  const fontSize = Math.floor(h * 0.56);
  ctx.font = `800 ${fontSize}px ${THEME.fontSerif}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = promoted ? THEME.vermilion : THEME.sumiInk;
  // Slightly lower than geometric center to sit harmoniously inside the pentagon face
  ctx.fillText(kanji, 0, h * 0.065);

  ctx.restore();
}

/**
 * Draws the Engawa tatami background using aspect-preserving cover scaling (never stretched!).
 */
function drawEngawaBackground(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  cw: number,
  ch: number,
) {
  const bg = assets['bg_engawa_tatami'];
  if (bg && bg.complete && bg.naturalWidth > 0) {
    const bgAspect = getConfig('assetBgEngawaAspectRatio');
    const canvasAspect = cw / ch;
    let drawW = cw;
    let drawH = ch;
    let dx = 0;
    let dy = 0;
    if (canvasAspect > bgAspect) {
      drawW = cw;
      drawH = cw / bgAspect;
      dy = (ch - drawH) / 2;
    } else {
      drawH = ch;
      drawW = ch * bgAspect;
      dx = (cw - drawW) / 2;
    }
    ctx.drawImage(bg, dx, dy, drawW, drawH);
  } else {
    ctx.fillStyle = THEME.tatamiFallback;
    ctx.fillRect(0, 0, cw, ch);
  }

  // Subtle warm vignette around edges for high focus on the Kaya board
  const grad = ctx.createRadialGradient(
    cw * 0.5,
    ch * 0.5,
    Math.min(cw, ch) * 0.25,
    cw * 0.5,
    ch * 0.5,
    Math.max(cw, ch) * 0.72,
  );
  grad.addColorStop(0, 'rgba(255, 248, 232, 0.04)');
  grad.addColorStop(1, 'rgba(30, 20, 12, 0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);
}

/**
 * Main canvas render entrypoint called every animation frame.
 */
export function renderShogiScene(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  layout: BoardLayout,
  rs: RenderContextState,
) {
  const {canvasWidth: cw, canvasHeight: ch} = layout;
  ctx.clearRect(0, 0, cw, ch);

  // 1. Background: In Landscape (`boardOnly`) and Portrait modes, the unified Engawa tatami
  // backdrop is rendered in the DOM stage container spanning Left Komadai + Shogi Board + Right Komadai
  // (and Top/Bottom Komadai in Portrait) so the canvas stays transparent with zero rectangular seam.
  const useUnifiedDomBackdrop = layout.boardOnly || layout.isPortrait;
  if (!useUnifiedDomBackdrop) {
    drawEngawaBackground(ctx, assets, cw, ch);
  }

  // Calm settling dusk atmosphere on defeat/draw aftermath (handled by DOM overlay when using unified backdrop)
  const isReviewMode = Boolean(rs.reviewInfo);
  const isHistoricalReview = Boolean(
    rs.reviewInfo && rs.reviewInfo.ply < rs.reviewInfo.totalPlies,
  );
  if (
    !useUnifiedDomBackdrop &&
    rs.aftermathInfo &&
    !isHistoricalReview &&
    (rs.aftermathInfo.outcome === 'LOSS' || rs.aftermathInfo.outcome === 'DRAW')
  ) {
    ctx.save();
    const calmGrad = ctx.createRadialGradient(
      cw * 0.5,
      ch * 0.5,
      Math.min(cw, ch) * 0.28,
      cw * 0.5,
      ch * 0.5,
      Math.max(cw, ch) * 0.72,
    );
    calmGrad.addColorStop(0, 'rgba(30, 22, 16, 0.0)');
    calmGrad.addColorStop(1, 'rgba(22, 15, 10, 0.24)');
    ctx.fillStyle = calmGrad;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  ctx.save();
  // Subtle micro-shake on captures & check
  if (rs.shakeTime > 0 && rs.shakeMag > 0) {
    const decay = Math.min(1, rs.shakeTime / 0.16);
    const sx = (Math.random() - 0.5) * 2 * rs.shakeMag * decay;
    const sy = (Math.random() - 0.5) * 2 * rs.shakeMag * decay;
    ctx.translate(sx, sy);
  }

  // 2. Atmospheric Yunomi teacup prop (only when canvas owns side columns)
  if (!layout.boardOnly && layout.teacupRect && !rs.hideTeacup) {
    const tr = layout.teacupRect;
    ctx.save();
    ctx.shadowColor = 'rgba(25, 16, 8, 0.34)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 4;
    ctx.shadowOffsetY = 6;
    drawAsset(ctx, assets['yunomi_teacup'], tr.x, tr.y, tr.w, tr.h, (fctx) => {
      fctx.fillStyle = '#4B3621';
      fctx.beginPath();
      fctx.arc(tr.x + tr.w / 2, tr.y + tr.h / 2, tr.w * 0.45, 0, Math.PI * 2);
      fctx.fill();
      fctx.fillStyle = '#84A955';
      fctx.beginPath();
      fctx.arc(tr.x + tr.w / 2, tr.y + tr.h / 2, tr.w * 0.3, 0, Math.PI * 2);
      fctx.fill();
    });
    ctx.restore();

    // Gentle rising tea steam wisps
    const t = rs.elapsedTime;
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const phase = (t * 0.45 + i * 0.5) % 1;
      const sx = tr.x + tr.w * 0.5 + Math.sin(t * 1.4 + i * 2) * 8;
      const sy = tr.y + tr.h * 0.45 - phase * 26;
      const radius = Math.max(0, 6 + phase * 10);
      ctx.fillStyle = `rgba(255, 252, 244, ${(1 - phase) * 0.16})`;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Draw Komadai Trays & Nameplate Cards
  const oppSide: Side = rs.playerSide === 'SENTE' ? 'GOTE' : 'SENTE';
  const isSpectator = rs.matchMode === 'ai_vs_ai';
  const oppEndBadge =
    rs.shogi.resolution.type === 'WIN'
      ? rs.shogi.resolution.winner === oppSide
        ? '勝利'
        : '終局'
      : rs.shogi.resolution.type === 'DRAW'
        ? '引分'
        : null;
  const playerEndBadge =
    rs.shogi.resolution.type === 'WIN'
      ? rs.shogi.resolution.winner === rs.playerSide
        ? '勝利'
        : '終局'
      : rs.shogi.resolution.type === 'DRAW'
        ? '引分'
        : null;
  const oppIsActive =
    rs.shogi.turn === oppSide && rs.shogi.resolution.type === 'ONGOING';
  const playerIsActive =
    rs.shogi.turn === rs.playerSide && rs.shogi.resolution.type === 'ONGOING';
  const activeHumanSideForCards = rs.humanSide ?? rs.playerSide;
  const oppThinking = isReviewMode
    ? false
    : isSpectator
      ? oppIsActive && !rs.spectatorPaused
      : oppSide !== activeHumanSideForCards && rs.aiThinking;
  const playerThinking = isReviewMode
    ? false
    : isSpectator
      ? playerIsActive && !rs.spectatorPaused
      : rs.playerSide !== activeHumanSideForCards && rs.aiThinking;
  const showMateCardsForReview = Boolean(
    (rs.reviewInfo?.isMateStart ||
      rs.reviewInfo?.isHisshi ||
      rs.reviewInfo?.isTsumeroNogare ||
      rs.reviewInfo?.isTsumero ||
      rs.reviewInfo?.isNitesuki ||
      Boolean(rs.attackAssist?.active) ||
      rs.reviewInfo?.isMidGamePreview) &&
      (rs.mateAnalysis !== null || Boolean(rs.attackAssist?.active)),
  );

  if (!layout.boardOnly) {
    const oppCastle = detectCastleFormation(rs.shogi.board, oppSide);
    const playerCastle = detectCastleFormation(rs.shogi.board, rs.playerSide);
    drawSideCard(
      ctx,
      layout.oppCardRect,
      oppSide,
      rs.opponentLabel,
      oppIsActive,
      oppThinking,
      rs.timeMode,
      rs.clocks[oppSide],
      rs.nyugyokuAi,
      rs.elapsedTime,
      true,
      oppEndBadge,
      !isReviewMode && isSpectator && rs.spectatorPaused && oppIsActive,
      oppCastle,
    );
    drawSideCard(
      ctx,
      layout.playerCardRect,
      rs.playerSide,
      rs.playerLabel,
      playerIsActive,
      playerThinking,
      rs.timeMode,
      rs.clocks[rs.playerSide],
      rs.nyugyokuPlayer,
      rs.elapsedTime,
      false,
      playerEndBadge,
      !isReviewMode && isSpectator && rs.spectatorPaused && playerIsActive,
      playerCastle,
    );

    // Mirrored Attack/Defense (攻／守) Perspective Status Cards beside BOTH Komadai
    // Mathematically guaranteed mirror symmetry:
    //   Top.攻 === Bottom.守   AND   Top.守 === Bottom.攻
    const portraitCheckmatedSide: Side | null =
      rs.shogi.resolution.type === 'WIN' &&
      rs.shogi.resolution.reason === 'CHECKMATE'
        ? oppositeSide(rs.shogi.resolution.winner)
        : null;
    const portraitInCheckSide: Side | null =
      rs.shogi.resolution.type === 'ONGOING' &&
      isInCheck(rs.shogi.board, rs.shogi.turn)
        ? rs.shogi.turn
        : null;
    const showActiveKingCards =
      rs.mateCheckEnabled ||
      showMateCardsForReview ||
      portraitCheckmatedSide !== null;

    drawSideMateCard(
      ctx,
      layout.oppMateCardRect,
      'top',
      oppSide,
      rs.mateAnalysis,
      portraitCheckmatedSide,
      portraitInCheckSide,
      rs.attackAssist ?? null,
      showActiveKingCards,
      rs.elapsedTime,
      layout.isPortrait,
      rs.mateContinuationAttacker ?? null,
    );
    drawSideMateCard(
      ctx,
      layout.playerMateCardRect,
      'bottom',
      rs.playerSide,
      rs.mateAnalysis,
      portraitCheckmatedSide,
      portraitInCheckSide,
      rs.attackAssist ?? null,
      showActiveKingCards,
      rs.elapsedTime,
      layout.isPortrait,
      rs.mateContinuationAttacker ?? null,
    );

    const resolvedSelectedHandSide: Side | null = rs.selectedHand
      ? (rs.selectedHandSide ?? rs.playerSide)
      : null;
    const resolvedHoverHandSide: Side | null = rs.hoverHand
      ? (rs.hoverHandSide ?? rs.playerSide)
      : null;

    const resolvedHintSide: Side = rs.hintOwnerSide ?? rs.shogi.turn;

    const getResignHandSet = (targetSide: Side): Set<HandPieceType> | null => {
      const list = rs.resignHighlight?.highlightHandSides;
      if (!list || list.length === 0) return null;
      const found = list.find((item) => item.side === targetSide);
      return found && found.pieces.length > 0 ? new Set(found.pieces) : null;
    };

    const previewDropSide: Side | null = rs.previewOrigin?.isDrop
      ? rs.previewOrigin.side
      : null;
    const previewDropPiece: HandPieceType | null = rs.previewOrigin?.isDrop
      ? (rs.previewOrigin.pieceType as HandPieceType)
      : null;

    drawKomadaiTray(
      ctx,
      assets,
      layout.oppTrayRect,
      layout.oppHandSlots,
      rs.shogi.hands[oppSide],
      true,
      true,
      resolvedSelectedHandSide === oppSide ? rs.selectedHand : null,
      resolvedHoverHandSide === oppSide ? rs.hoverHand : null,
      rs.hintMove && resolvedHintSide === oppSide && rs.hintMove.isDrop
        ? (rs.hintMove.pieceType as HandPieceType)
        : null,
      rs.hintKind,
      rs.elapsedTime,
      getResignHandSet(oppSide),
      previewDropSide === oppSide ? previewDropPiece : null,
    );
    drawKomadaiTray(
      ctx,
      assets,
      layout.playerTrayRect,
      layout.playerHandSlots,
      rs.shogi.hands[rs.playerSide],
      false,
      false,
      resolvedSelectedHandSide === rs.playerSide ? rs.selectedHand : null,
      resolvedHoverHandSide === rs.playerSide ? rs.hoverHand : null,
      rs.hintMove && resolvedHintSide === rs.playerSide && rs.hintMove.isDrop
        ? (rs.hintMove.pieceType as HandPieceType)
        : null,
      rs.hintKind,
      rs.elapsedTime,
      getResignHandSet(rs.playerSide),
      previewDropSide === rs.playerSide ? previewDropPiece : null,
    );
  }

  // 4. Draw Golden Kaya Shogi Board
  const {boardRect, gridRect, cellSize} = layout;
  ctx.save();
  ctx.shadowColor = 'rgba(20, 12, 6, 0.44)';
  ctx.shadowBlur = useUnifiedDomBackdrop ? 15 : 22;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = useUnifiedDomBackdrop ? 6 : 10;
  drawAsset(
    ctx,
    assets['shogi_board_wood'],
    boardRect.x,
    boardRect.y,
    boardRect.w,
    boardRect.h,
    (fctx) => {
      fctx.fillStyle = THEME.kayaWoodFallback;
      fctx.fillRect(boardRect.x, boardRect.y, boardRect.w, boardRect.h);
      fctx.strokeStyle = THEME.kayaWoodBorder;
      fctx.lineWidth = 5;
      fctx.strokeRect(boardRect.x, boardRect.y, boardRect.w, boardRect.h);
    },
  );
  ctx.restore();

  // 5. Board Highlights (below grid lines & pieces)
  const pulse = 0.5 + 0.5 * Math.sin(rs.elapsedTime * 5.2);

  // Last move highlight (enhanced with subtle origin ring & directional trace on from -> to)
  if (rs.shogi.lastMove) {
    const lm = rs.shogi.lastMove;
    const drawLastSq = (r: number, c: number, stronger: boolean) => {
      const {vRow, vCol} = toVisualCoords(r, c, rs.playerSide);
      const sx = gridRect.x + vCol * cellSize;
      const sy = gridRect.y + vRow * cellSize;
      ctx.fillStyle = stronger
        ? THEME.goldLastMove
        : 'rgba(234, 179, 8, 0.18)';
      ctx.fillRect(sx + 1, sy + 1, cellSize - 2, cellSize - 2);
      if (stronger) {
        ctx.strokeStyle = THEME.goldStroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 2, sy + 2, cellSize - 4, cellSize - 4);
      } else {
        // Subtle warm amber dashed ring on the origin square so users can always tell where the piece came from
        ctx.save();
        ctx.strokeStyle = 'rgba(180, 83, 9, 0.62)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(
          sx + cellSize * 0.5,
          sy + cellSize * 0.5,
          Math.max(1, cellSize * 0.34),
          0,
          Math.PI * 2,
        );
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    };
    if (!lm.isDrop && lm.fromRow !== undefined && lm.fromCol !== undefined) {
      drawLastSq(lm.fromRow, lm.fromCol, false);
    }
    drawLastSq(lm.toRow, lm.toCol, true);
  }

  // Phase 1 Pre-Move Preview Highlight (shows origin square before the piece slides, or subtle target cue)
  if (rs.previewOrigin) {
    const po = rs.previewOrigin;
    const previewPulse = 0.5 + 0.5 * Math.sin(rs.elapsedTime * 10.5);
    const toPt = getSquareCenter(layout, po.toRow, po.toCol, rs.playerSide);
    const {vRow: toVRow, vCol: toVCol} = toVisualCoords(
      po.toRow,
      po.toCol,
      rs.playerSide,
    );

    if (!po.isDrop && po.fromRow !== undefined && po.fromCol !== undefined) {
      const {vRow: fVRow, vCol: fVCol} = toVisualCoords(
        po.fromRow,
        po.fromCol,
        rs.playerSide,
      );
      const fx = gridRect.x + fVCol * cellSize;
      const fy = gridRect.y + fVRow * cellSize;
      const fCenter = getSquareCenter(layout, po.fromRow, po.fromCol, rs.playerSide);

      ctx.save();
      ctx.fillStyle = `rgba(245, 158, 11, ${0.24 + previewPulse * 0.16})`;
      ctx.fillRect(fx + 1.5, fy + 1.5, cellSize - 3, cellSize - 3);
      ctx.strokeStyle = `rgba(180, 83, 9, ${0.78 + previewPulse * 0.2})`;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(fx + 2, fy + 2, cellSize - 4, cellSize - 4);
      // Soft faint trace preview toward destination
      const dx = toPt.x - fCenter.x;
      const dy = toPt.y - fCenter.y;
      const dist = Math.hypot(dx, dy);
      if (dist > cellSize * 0.35) {
        ctx.strokeStyle = `rgba(180, 83, 9, ${0.32 + previewPulse * 0.16})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(fCenter.x, fCenter.y);
        ctx.lineTo(toPt.x, toPt.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // Gentle destination outline so eye anticipates where the move is heading
    ctx.save();
    ctx.strokeStyle = `rgba(217, 119, 6, ${0.42 + previewPulse * 0.24})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(
      gridRect.x + toVCol * cellSize + 3,
      gridRect.y + toVRow * cellSize + 3,
      cellSize - 6,
      cellSize - 6,
    );
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Selected square highlight
  if (rs.selectedSquare) {
    const {vRow, vCol} = toVisualCoords(
      rs.selectedSquare.row,
      rs.selectedSquare.col,
      rs.playerSide,
    );
    ctx.fillStyle = THEME.amberSelect;
    ctx.fillRect(
      gridRect.x + vCol * cellSize + 1,
      gridRect.y + vRow * cellSize + 1,
      cellSize - 2,
      cellSize - 2,
    );
    ctx.strokeStyle = THEME.amberStroke;
    ctx.lineWidth = 3;
    ctx.strokeRect(
      gridRect.x + vCol * cellSize + 2,
      gridRect.y + vRow * cellSize + 2,
      cellSize - 4,
      cellSize - 4,
    );
  }

  // Hover highlight
  if (rs.hoverSquare) {
    const {vRow, vCol} = toVisualCoords(
      rs.hoverSquare.row,
      rs.hoverSquare.col,
      rs.playerSide,
    );
    ctx.fillStyle = 'rgba(255, 250, 235, 0.18)';
    ctx.fillRect(
      gridRect.x + vCol * cellSize + 1,
      gridRect.y + vRow * cellSize + 1,
      cellSize - 2,
      cellSize - 2,
    );
  }

  // Coordinate Hint and Attack/Defense Assist squares so borders & badges NEVER collide or obscure pieces
  const defenseTargetKeys = new Set<string>();
  if (getConfig('enableMoveHints') && rs.legalTargets.length > 0) {
    for (const target of rs.legalTargets) {
      if (target.defenseSafety || target.attackLevel) {
        defenseTargetKeys.add(`${target.row},${target.col}`);
      }
    }
  }
  const hintDestKey = rs.hintMove
    ? `${rs.hintMove.toRow},${rs.hintMove.toCol}`
    : null;
  const isAttackMateHint = rs.hintKind === 'ATTACK_MATE';
  const isAttackHisshiHint = rs.hintKind === 'ATTACK_HISSHI';
  const isAttackTsumeroHint = rs.hintKind === 'ATTACK_TSUMERO';
  const isAttackNitesukiHint = rs.hintKind === 'ATTACK_NITESUKI';
  const isAttackPreviewHint =
    isAttackMateHint ||
    isAttackHisshiHint ||
    isAttackTsumeroHint ||
    isAttackNitesukiHint;
  const isTsumeroNogareHint = rs.hintKind === 'TSUMERO_NOGARE';
  const isMateHint =
    !isTsumeroNogareHint &&
    !isAttackPreviewHint &&
    (rs.hintKind === 'MATE' || rs.hintMatePlies !== null);
  const isTsumeroDefenseHint =
    !isMateHint &&
    !isTsumeroNogareHint &&
    !isAttackPreviewHint &&
    rs.hintKind === 'TSUMERO_DEFENSE';
  const isCheckDefenseHint =
    !isMateHint &&
    !isTsumeroNogareHint &&
    !isAttackPreviewHint &&
    rs.hintKind === 'CHECK_DEFENSE';
  const isDefenseHint = isTsumeroDefenseHint || isCheckDefenseHint;

  const hintStyle = {
    fill:
      isMateHint || isAttackMateHint
        ? `rgba(21, 128, 61, ${0.2 + pulse * 0.14})`
        : isAttackHisshiHint
          ? `rgba(5, 150, 105, ${0.2 + pulse * 0.14})`
          : isAttackTsumeroHint || isAttackNitesukiHint
            ? `rgba(13, 148, 136, ${0.18 + pulse * 0.14})`
            : isTsumeroNogareHint
              ? `rgba(217, 119, 6, ${0.22 + pulse * 0.14})`
              : isDefenseHint
                ? `rgba(194, 65, 12, ${0.18 + pulse * 0.14})`
                : `rgba(14, 116, 144, ${0.18 + pulse * 0.14})`,
    stroke:
      isMateHint || isAttackMateHint
        ? '#D97706'
        : isAttackHisshiHint
          ? '#059669'
          : isAttackTsumeroHint || isAttackNitesukiHint
            ? '#0D9488'
            : isTsumeroNogareHint
              ? '#F59E0B'
              : isDefenseHint
                ? '#EA580C'
                : THEME.hintStroke,
    badgeBg:
      isMateHint || isAttackMateHint
        ? '#065F46'
        : isAttackHisshiHint
          ? '#047857'
          : isAttackTsumeroHint
            ? '#0F766E'
            : isAttackNitesukiHint
              ? '#115E59'
              : isTsumeroNogareHint
                ? '#B45309'
                : isDefenseHint
                  ? '#9A3412'
                  : '#0E7490',
    badgeBorder:
      isMateHint || isAttackMateHint || isAttackHisshiHint
        ? '#FDE68A'
        : isAttackTsumeroHint || isAttackNitesukiHint
          ? '#99F6E4'
          : isTsumeroNogareHint
            ? '#FEF08A'
            : isDefenseHint
              ? '#FED7AA'
              : '#BAE6FD',
    badgeText: isDefenseHint
      ? '#FFF7ED'
      : isMateHint ||
          isAttackMateHint ||
          isAttackHisshiHint ||
          isTsumeroNogareHint
        ? '#FEF3C7'
        : '#F0FDFA',
    badgeLabel:
      isMateHint || isAttackMateHint
        ? '詰み'
        : isAttackHisshiHint
          ? '必至'
          : isAttackTsumeroHint
            ? '詰めろ'
            : isAttackNitesukiHint
              ? '狙い'
              : isTsumeroNogareHint
                ? '逃れ'
                : isDefenseHint
                  ? '受け'
                  : '推奨',
  };

  // Hint move underlay (cell fill + crisp outer perimeter frame; compact top-left badge is drawn in Step 9b)
  if (rs.hintMove) {
    const hm = rs.hintMove;
    const drawHintUnderlay = (r: number, c: number, isDest: boolean) => {
      const {vRow, vCol} = toVisualCoords(r, c, rs.playerSide);
      const sx = gridRect.x + vCol * cellSize;
      const sy = gridRect.y + vRow * cellSize;
      const hasDefenseOnDest =
        isDest && defenseTargetKeys.has(`${r},${c}`);
      ctx.save();
      if (!hasDefenseOnDest) {
        ctx.fillStyle = hintStyle.fill;
        ctx.fillRect(sx + 2, sy + 2, cellSize - 4, cellSize - 4);
      }
      // Outer perimeter frame hugging the cell boundary (1.5px inset) so nested Defense Assist frames stay clear
      ctx.strokeStyle = hintStyle.stroke;
      ctx.lineWidth = isDest ? 2.8 : 2.5;
      if (!isDest) {
        ctx.setLineDash([6, 3]);
      }
      ctx.strokeRect(sx + 1.5, sy + 1.5, cellSize - 3, cellSize - 3);
      ctx.restore();
    };
    if (!hm.isDrop && hm.fromRow !== undefined && hm.fromCol !== undefined) {
      drawHintUnderlay(hm.fromRow, hm.fromCol, false);
    }
    drawHintUnderlay(hm.toRow, hm.toCol, true);
  }

  // 6. Crisp Sumi Ink 9x9 Grid Lines, Star Points (星), and Traditional Coordinates
  ctx.save();
  ctx.strokeStyle = THEME.sumiInk;
  ctx.lineWidth = 1.4;
  for (let i = 1; i < 9; i++) {
    const x = gridRect.x + i * cellSize;
    const y = gridRect.y + i * cellSize;
    ctx.beginPath();
    ctx.moveTo(x, gridRect.y);
    ctx.lineTo(x, gridRect.y + gridRect.h);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gridRect.x, y);
    ctx.lineTo(gridRect.x + gridRect.w, y);
    ctx.stroke();
  }
  ctx.lineWidth = 2.6;
  ctx.strokeRect(gridRect.x, gridRect.y, gridRect.w, gridRect.h);

  // 4 Star points (星) at 3x3 intersections
  ctx.fillStyle = THEME.sumiInk;
  const stars: [number, number][] = [
    [3, 3],
    [3, 6],
    [6, 3],
    [6, 6],
  ];
  for (const [sr, sc] of stars) {
    ctx.beginPath();
    ctx.arc(
      gridRect.x + sc * cellSize,
      gridRect.y + sr * cellSize,
      Math.max(2.5, cellSize * 0.065),
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  // Coordinates: File numbers along top, Kanji ranks along right
  const coordFontSize = Math.max(13, Math.floor(cellSize * 0.27));
  ctx.font = `700 ${coordFontSize}px ${THEME.fontSerif}`;
  ctx.fillStyle = THEME.sumiInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let vCol = 0; vCol < 9; vCol++) {
    const canonicalCol = rs.playerSide === 'SENTE' ? vCol : 8 - vCol;
    const cx = gridRect.x + (vCol + 0.5) * cellSize;
    const cy = gridRect.y - Math.max(12, cellSize * 0.26);
    ctx.fillText(FULLWIDTH_FILES[canonicalCol], cx, cy);
  }
  for (let vRow = 0; vRow < 9; vRow++) {
    const canonicalRow = rs.playerSide === 'SENTE' ? vRow : 8 - vRow;
    const cx = gridRect.x + gridRect.w + Math.max(12, cellSize * 0.28);
    const cy = gridRect.y + (vRow + 0.5) * cellSize;
    ctx.fillText(KANJI_RANKS[canonicalRow], cx, cy);
  }
  ctx.restore();

  // 6b. Faint Directional Trace for Settled Last Move (drawn above grid lines, below pieces)
  if (
    rs.shogi.lastMove &&
    !rs.shogi.lastMove.isDrop &&
    rs.shogi.lastMove.fromRow !== undefined &&
    rs.shogi.lastMove.fromCol !== undefined &&
    !rs.previewOrigin
  ) {
    const lm = rs.shogi.lastMove;
    const fPt = getSquareCenter(layout, lm.fromRow!, lm.fromCol!, rs.playerSide);
    const tPt = getSquareCenter(layout, lm.toRow, lm.toCol, rs.playerSide);
    const dx = tPt.x - fPt.x;
    const dy = tPt.y - fPt.y;
    const dist = Math.hypot(dx, dy);
    if (dist > cellSize * 0.2) {
      const ux = dx / dist;
      const uy = dy / dist;
      const endX = tPt.x - ux * (cellSize * 0.34);
      const endY = tPt.y - uy * (cellSize * 0.34);
      const startX = fPt.x + ux * (cellSize * 0.14);
      const startY = fPt.y + uy * (cellSize * 0.14);
      ctx.save();
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.38)';
      ctx.lineWidth = 2.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
      // Tiny directional arrowhead toward `to`
      const headLen = Math.max(5, cellSize * 0.1);
      ctx.fillStyle = 'rgba(180, 83, 9, 0.45)';
      ctx.beginPath();
      ctx.moveTo(endX + ux * 2, endY + uy * 2);
      ctx.lineTo(
        endX - ux * headLen - uy * (headLen * 0.58),
        endY - uy * headLen + ux * (headLen * 0.58),
      );
      ctx.lineTo(
        endX - ux * headLen + uy * (headLen * 0.58),
        endY - uy * headLen - ux * (headLen * 0.58),
      );
      ctx.closePath();
      ctx.fill();
      // Subtle center origin dot
      ctx.beginPath();
      ctx.arc(fPt.x, fPt.y, Math.max(2.5, cellSize * 0.055), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 7. King-in-Check Pulsing Ring, Tsumero Dashed Ring, or Dignified Checkmate Glow
  const checkmatedSide: Side | null =
    rs.shogi.resolution.type === 'WIN' &&
    rs.shogi.resolution.reason === 'CHECKMATE'
      ? rs.shogi.resolution.winner === 'SENTE'
        ? 'GOTE'
        : 'SENTE'
      : null;

  for (const checkSide of ['SENTE', 'GOTE'] as Side[]) {
    const isCheckmatedKing = checkmatedSide === checkSide;
    const inChk =
      !isCheckmatedKing &&
      rs.shogi.resolution.type === 'ONGOING' &&
      isInCheck(rs.shogi.board, checkSide);
    const analysisActive =
      (rs.mateCheckEnabled || isReviewMode || showMateCardsForReview) &&
      (rs.shogi.resolution.type === 'ONGOING' || showMateCardsForReview);
    const inHisshi =
      !isCheckmatedKing &&
      !inChk &&
      analysisActive &&
      Boolean(
        rs.mateAnalysis?.hisshi?.isHisshi &&
          rs.mateAnalysis.hisshi.defender === checkSide,
      );
    const inTsumero =
      !isCheckmatedKing &&
      !inChk &&
      !inHisshi &&
      analysisActive &&
      Boolean(
        rs.mateAnalysis?.tsumero.isTsumero &&
          rs.mateAnalysis.tsumero.defender === checkSide,
      );
    if (isCheckmatedKing || inChk || inHisshi || inTsumero) {
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < 9; c++) {
          const p = rs.shogi.board[r][c];
          if (p && p.side === checkSide && p.type === 'K') {
            const center = getSquareCenter(layout, r, c, rs.playerSide);
            ctx.save();
            if (isCheckmatedKing) {
              // Dignified steady crimson-and-gold aura on the checkmated King
              const calmBreath = 0.85 + 0.15 * Math.sin(rs.elapsedTime * 1.8);
              const {vRow, vCol} = toVisualCoords(r, c, rs.playerSide);
              const sqX = gridRect.x + vCol * cellSize;
              const sqY = gridRect.y + vRow * cellSize;

              const aura = ctx.createRadialGradient(
                center.x,
                center.y,
                Math.max(1, cellSize * 0.1),
                center.x,
                center.y,
                Math.max(2, cellSize * 0.62),
              );
              aura.addColorStop(0, `rgba(186, 43, 32, ${0.34 * calmBreath})`);
              aura.addColorStop(0.65, `rgba(217, 119, 6, ${0.22 * calmBreath})`);
              aura.addColorStop(1, 'rgba(217, 119, 6, 0)');
              ctx.fillStyle = aura;
              ctx.fillRect(
                sqX - cellSize * 0.18,
                sqY - cellSize * 0.18,
                cellSize * 1.36,
                cellSize * 1.36,
              );

              // Steady outer crimson frame & inner gold hairline
              ctx.strokeStyle = `rgba(186, 43, 32, ${0.84 * calmBreath})`;
              ctx.lineWidth = 3.2;
              ctx.strokeRect(sqX + 2, sqY + 2, cellSize - 4, cellSize - 4);

              ctx.strokeStyle = `rgba(234, 179, 8, ${0.78 * calmBreath})`;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(
                center.x,
                center.y,
                Math.max(1, cellSize * 0.44),
                0,
                Math.PI * 2,
              );
              ctx.stroke();
            } else if (inHisshi) {
              // High-urgency deep rose/crimson-purple double ring for unstoppable 必至
              ctx.strokeStyle = `rgba(159, 18, 57, ${0.62 + pulse * 0.36})`;
              ctx.lineWidth = 3.8;
              ctx.beginPath();
              ctx.arc(
                center.x,
                center.y,
                Math.max(1, cellSize * (0.44 + pulse * 0.03)),
                0,
                Math.PI * 2,
              );
              ctx.stroke();

              ctx.strokeStyle = `rgba(244, 114, 182, ${0.55 + pulse * 0.35})`;
              ctx.lineWidth = 1.8;
              ctx.setLineDash([5, 4]);
              ctx.beginPath();
              ctx.arc(
                center.x,
                center.y,
                Math.max(1, cellSize * 0.37),
                0,
                Math.PI * 2,
              );
              ctx.stroke();
            } else {
              if (inChk) {
                ctx.strokeStyle = `rgba(186, 43, 32, ${0.55 + pulse * 0.45})`;
                ctx.lineWidth = 4;
              } else {
                const isPlayerKing = checkSide === rs.playerSide;
                ctx.strokeStyle = isPlayerKing
                  ? `rgba(217, 70, 15, ${0.55 + pulse * 0.4})`
                  : `rgba(217, 119, 6, ${0.5 + pulse * 0.4})`;
                ctx.lineWidth = 3.2;
                ctx.setLineDash([7, 5]);
              }
              ctx.beginPath();
              ctx.arc(
                center.x,
                center.y,
                Math.max(1, cellSize * (0.43 + pulse * 0.035)),
                0,
                Math.PI * 2,
              );
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }
    }
  }

  // 7b. Interactive Resignation Diagnosis Highlight Underlay (soft watercolor wash below pieces)
  if (rs.resignHighlight && rs.resignHighlight.squares.length > 0) {
    const rh = rs.resignHighlight;
    const fillByType: Record<ResignHighlightType, string> = {
      enemy_infiltrated_majors: `rgba(225, 29, 72, ${0.18 + pulse * 0.12})`,
      major_balance: `rgba(217, 119, 6, ${0.2 + pulse * 0.12})`,
      minor_loss: `rgba(194, 65, 12, ${0.18 + pulse * 0.1})`,
      king_exposure: `rgba(190, 24, 93, ${0.16 + pulse * 0.1})`,
      no_attack_targets: `rgba(71, 85, 105, ${0.18 + pulse * 0.08})`,
      threat_zone: `rgba(185, 28, 28, ${0.18 + pulse * 0.11})`,
    };
    ctx.save();
    ctx.fillStyle = fillByType[rh.highlightType];
    for (const sq of rh.squares) {
      if (sq.row < 0 || sq.row > 8 || sq.col < 0 || sq.col > 8) continue;
      const {vRow, vCol} = toVisualCoords(sq.row, sq.col, rs.playerSide);
      ctx.fillRect(
        gridRect.x + vCol * cellSize + 1.5,
        gridRect.y + vRow * cellSize + 1.5,
        cellSize - 3,
        cellSize - 3,
      );
    }
    ctx.restore();
  }

  // 8. Draw All Static Board Pieces (skip destination of currently flying piece)
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = rs.shogi.board[r][c];
      if (!p) continue;
      if (
        rs.moveAnim &&
        rs.moveAnim.toRow === r &&
        rs.moveAnim.toCol === c
      ) {
        continue;
      }
      const center = getSquareCenter(layout, r, c, rs.playerSide);
      const isSelected =
        rs.selectedSquare?.row === r && rs.selectedSquare?.col === c;
      const activeHumanSide = rs.humanSide ?? rs.playerSide;
      const isHover = rs.reviewInspectActive
        ? rs.hoverSquare?.row === r &&
          rs.hoverSquare?.col === c &&
          p.side === rs.shogi.turn
        : !isSpectator &&
          rs.shogi.resolution.type === 'ONGOING' &&
          rs.hoverSquare?.row === r &&
          rs.hoverSquare?.col === c &&
          p.side === activeHumanSide &&
          rs.shogi.turn === activeHumanSide;
      const lifted = isSelected || isHover;
      const scaleMult = isSelected ? 1.07 : isHover ? 1.035 : 1.0;
      const yLift = isSelected ? -3 : isHover ? -1.5 : 0;
      const isKingOsho = isSpectator
        ? p.side === 'GOTE'
        : p.side !== activeHumanSide;

      drawShogiPiece(
        ctx,
        assets,
        center.x,
        center.y + yLift,
        cellSize,
        p.type,
        p.promoted,
        p.side !== rs.playerSide,
        isKingOsho,
        scaleMult,
        1,
        1,
        lifted,
      );
    }
  }

  // 8b. Subtle bottom-left 「打」 badge on settled last drop move (never collides with top-left hint or bottom-right assist badges)
  if (
    rs.shogi.lastMove?.isDrop &&
    !rs.previewOrigin &&
    !(
      rs.moveAnim &&
      rs.moveAnim.toRow === rs.shogi.lastMove.toRow &&
      rs.moveAnim.toCol === rs.shogi.lastMove.toCol
    )
  ) {
    const lm = rs.shogi.lastMove;
    const {vRow, vCol} = toVisualCoords(lm.toRow, lm.toCol, rs.playerSide);
    const sx = gridRect.x + vCol * cellSize;
    const sy = gridRect.y + vRow * cellSize;
    const tagSize = Math.max(14, Math.min(18, Math.floor(cellSize * 0.24)));
    const bx = sx + 2.5;
    const by = sy + cellSize - tagSize - 2.5;
    ctx.save();
    drawRoundedRect(ctx, bx, by, tagSize, tagSize, 3.5);
    ctx.fillStyle = 'rgba(146, 64, 14, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.95)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = `900 ${Math.max(10.5, Math.floor(tagSize * 0.72))}px ${THEME.fontUi}`;
    ctx.fillStyle = '#FFFBEB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('打', bx + tagSize / 2, by + tagSize / 2 + 0.5);
    ctx.restore();
  }

  // 9. Legal Move Indicators (with Defense Assist safety color-coding & bottom-right corner badges!)
  // Defense Assist badges sit strictly in the BOTTOM-RIGHT corner so they NEVER cover the top
  // apex/kanji of pieces and NEVER collide with the top-left Hint badge!
  if (getConfig('enableMoveHints') && rs.legalTargets.length > 0) {
    const drawCornerBadge = (
      bx: number,
      by: number,
      radius: number,
      bg: string,
      border: string,
      symbol: string,
      textColor: string,
    ) => {
      const r = Math.max(7, radius);
      ctx.save();
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = `900 ${Math.max(10.5, Math.floor(r * 1.28))}px ${THEME.fontUi}`;
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(symbol, bx, by + 0.5);
      ctx.restore();
    };

    for (const target of rs.legalTargets) {
      const {vRow, vCol} = toVisualCoords(target.row, target.col, rs.playerSide);
      const sqX = gridRect.x + vCol * cellSize;
      const sqY = gridRect.y + vRow * cellSize;
      const cx = sqX + cellSize * 0.5;
      const cy = sqY + cellSize * 0.5;
      const hasHintOverlap = hintDestKey === `${target.row},${target.col}`;

      // Tucked cleanly in the BOTTOM-RIGHT cell margin (away from piece top edge, kanji, & top-left Hint badge)
      const badgeR = Math.max(7.5, Math.min(11, cellSize * 0.155));
      const badgeX = sqX + cellSize - badgeR - 2.5;
      const badgeY = sqY + cellSize - badgeR - 2.5;

      // Nest Defense Assist frame cleanly INSIDE the outer Hint border when both appear on the same cell
      const fillInset = hasHintOverlap ? 4.5 : 2;
      const frameInset = hasHintOverlap ? 5.5 : 3;
      const centerSymY = hasHintOverlap ? cy + 2 : cy;

      ctx.save();
      if (target.defenseSafety === 'tsumero_nogare') {
        // Vivid gold/amber counter-tsumero (詰めろ逃れの詰めろ) + golden ★ icon
        ctx.fillStyle = `rgba(245, 158, 11, ${0.2 + pulse * 0.12})`;
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = hasHintOverlap ? 2.2 : 3.0;
        ctx.strokeRect(
          sqX + frameInset,
          sqY + frameInset,
          cellSize - frameInset * 2,
          cellSize - frameInset * 2,
        );
        if (!hasHintOverlap) {
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.7 + pulse * 0.25})`;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(sqX + 5.5, sqY + 5.5, cellSize - 11, cellSize - 11);
        }

        if (!target.isCapture) {
          ctx.font = `900 ${Math.max(15, Math.floor(cellSize * (hasHintOverlap ? 0.34 : 0.4)))}px ${THEME.fontUi}`;
          ctx.fillStyle = '#B45309';
          ctx.strokeStyle = '#FEF9C3';
          ctx.lineWidth = 2.4;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.strokeText('★', cx, centerSymY + 1);
          ctx.fillText('★', cx, centerSymY + 1);
        }
        drawCornerBadge(
          badgeX,
          badgeY,
          badgeR,
          '#B45309',
          '#FEF08A',
          '★',
          '#FEF9C3',
        );
      } else if (target.defenseSafety === 'safe') {
        // Clear emerald/jade safe defense + crisp ○ icon
        ctx.fillStyle = `rgba(16, 185, 129, ${0.16 + pulse * 0.1})`;
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        if (target.isCapture) {
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = hasHintOverlap ? 2.4 : 3.0;
          const b = cellSize * (hasHintOverlap ? 0.18 : 0.21);
          const inset = hasHintOverlap ? 6 : 4;
          const corners: [number, number, number, number][] = [
            [sqX + inset, sqY + inset, 1, 1],
            [sqX + cellSize - inset, sqY + inset, -1, 1],
            [sqX + inset, sqY + cellSize - inset, 1, -1],
            [sqX + cellSize - inset, sqY + cellSize - inset, -1, -1],
          ];
          for (const [x0, y0, dx, dy] of corners) {
            ctx.beginPath();
            ctx.moveTo(x0, y0 + dy * b);
            ctx.lineTo(x0, y0);
            ctx.lineTo(x0 + dx * b, y0);
            ctx.stroke();
          }
        } else {
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = hasHintOverlap ? 2.0 : 2.4;
          ctx.strokeRect(
            sqX + frameInset,
            sqY + frameInset,
            cellSize - frameInset * 2,
            cellSize - frameInset * 2,
          );
          ctx.strokeStyle = '#047857';
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.arc(
            cx,
            centerSymY,
            Math.max(4.5, cellSize * ((hasHintOverlap ? 0.165 : 0.19) + pulse * 0.018)),
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
        drawCornerBadge(
          badgeX,
          badgeY,
          badgeR,
          '#059669',
          '#D1FAE5',
          '○',
          '#ECFDF5',
        );
      } else if (target.defenseSafety === 'danger') {
        // Subtle translucent crimson tint + crisp × badge in bottom-right corner (still fully clickable)
        ctx.fillStyle = 'rgba(220, 38, 38, 0.14)';
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        ctx.strokeStyle = 'rgba(185, 28, 28, 0.68)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(
          sqX + frameInset,
          sqY + frameInset,
          cellSize - frameInset * 2,
          cellSize - frameInset * 2,
        );
        ctx.setLineDash([]);

        if (!target.isCapture) {
          const xHalf = Math.max(4, cellSize * (hasHintOverlap ? 0.095 : 0.11));
          ctx.strokeStyle = 'rgba(185, 28, 28, 0.58)';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(cx - xHalf, centerSymY - xHalf);
          ctx.lineTo(cx + xHalf, centerSymY + xHalf);
          ctx.moveTo(cx + xHalf, centerSymY - xHalf);
          ctx.lineTo(cx - xHalf, centerSymY + xHalf);
          ctx.stroke();
        }
        drawCornerBadge(
          badgeX,
          badgeY,
          Math.max(6, badgeR * 0.92),
          '#B91C1C',
          '#FECACA',
          '×',
          '#FEF2F2',
        );
      } else if (target.attackLevel) {
        // Teal / Gold Attack Assist destination markers (`詰` / `必` / `迫` / `狙`) in safe bottom-right corner
        const lvl = target.attackLevel;
        const isGoldTier = lvl === 'mate' || lvl === 'hisshi';
        ctx.fillStyle =
          lvl === 'mate'
            ? `rgba(245, 158, 11, ${0.22 + pulse * 0.12})`
            : lvl === 'hisshi'
              ? `rgba(16, 185, 129, ${0.2 + pulse * 0.12})`
              : lvl === 'tsumero'
                ? `rgba(13, 148, 136, ${0.18 + pulse * 0.1})`
                : `rgba(20, 184, 166, ${0.14 + pulse * 0.08})`;
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        ctx.strokeStyle =
          lvl === 'mate'
            ? '#D97706'
            : lvl === 'hisshi'
              ? '#059669'
              : '#0D9488';
        ctx.lineWidth = hasHintOverlap ? 2.2 : isGoldTier ? 3.0 : 2.4;
        if (lvl === 'nitesuki') {
          ctx.setLineDash([5, 3]);
        }
        ctx.strokeRect(
          sqX + frameInset,
          sqY + frameInset,
          cellSize - frameInset * 2,
          cellSize - frameInset * 2,
        );
        ctx.setLineDash([]);
        if (isGoldTier && !hasHintOverlap) {
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.72 + pulse * 0.24})`;
          ctx.lineWidth = 1.4;
          ctx.strokeRect(sqX + 5.5, sqY + 5.5, cellSize - 11, cellSize - 11);
        }
        if (!target.isCapture) {
          ctx.fillStyle =
            lvl === 'mate'
              ? 'rgba(180, 83, 9, 0.85)'
              : lvl === 'hisshi'
                ? 'rgba(4, 120, 87, 0.85)'
                : 'rgba(13, 148, 136, 0.82)';
          ctx.beginPath();
          ctx.arc(
            cx,
            centerSymY,
            Math.max(3.5, cellSize * (0.145 + pulse * 0.022)),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        const atkSymbol =
          lvl === 'mate'
            ? '詰'
            : lvl === 'hisshi'
              ? '必'
              : lvl === 'tsumero'
                ? '迫'
                : '狙';
        const atkBg =
          lvl === 'mate'
            ? '#B45309'
            : lvl === 'hisshi'
              ? '#047857'
              : lvl === 'tsumero'
                ? '#0F766E'
                : '#115E59';
        const atkBorder = isGoldTier ? '#FEF08A' : '#99F6E4';
        const atkText = isGoldTier ? '#FEF9C3' : '#F0FDFA';
        drawCornerBadge(
          badgeX,
          badgeY,
          badgeR,
          atkBg,
          atkBorder,
          atkSymbol,
          atkText,
        );
      } else if (target.isCapture) {
        // Classic high-contrast jade target brackets for capturable piece
        ctx.fillStyle = `rgba(21, 128, 61, ${0.14 + pulse * 0.1})`;
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        ctx.strokeStyle = THEME.jadeCaptureStroke;
        ctx.lineWidth = hasHintOverlap ? 2.4 : 3.2;
        const b = cellSize * (hasHintOverlap ? 0.18 : 0.22);
        const inset = hasHintOverlap ? 6 : 4;
        const corners: [number, number, number, number][] = [
          [sqX + inset, sqY + inset, 1, 1],
          [sqX + cellSize - inset, sqY + inset, -1, 1],
          [sqX + inset, sqY + cellSize - inset, 1, -1],
          [sqX + cellSize - inset, sqY + cellSize - inset, -1, -1],
        ];
        for (const [x0, y0, dx, dy] of corners) {
          ctx.beginPath();
          ctx.moveTo(x0, y0 + dy * b);
          ctx.lineTo(x0, y0);
          ctx.lineTo(x0 + dx * b, y0);
          ctx.stroke();
        }
      } else {
        // Classic breathing jade dot + subtle soft tint
        ctx.fillStyle = `rgba(22, 128, 72, ${0.12 + pulse * 0.08})`;
        ctx.fillRect(
          sqX + fillInset,
          sqY + fillInset,
          cellSize - fillInset * 2,
          cellSize - fillInset * 2,
        );
        ctx.fillStyle = THEME.jadeDot;
        ctx.beginPath();
        ctx.arc(
          cx,
          centerSymY,
          Math.max(3, cellSize * (0.14 + pulse * 0.025)),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 9b. Hint Origin/Destination Route Frames & Compact Corner Pills (drawn AFTER pieces & Defense Assist)
  // Strictly tucked into the TOP-LEFT corner so they NEVER collide with bottom-right Defense Assist
  // badges and NEVER cover any piece's top apex or kanji!
  if (rs.hintMove) {
    const hm = rs.hintMove;
    const hasStep2 = Boolean(
      rs.hintFollowUpMove &&
        (isAttackPreviewHint || rs.hintIsUndefendedThreat),
    );
    const showOriginRouteBadge = Boolean(
      !hm.isDrop &&
        hm.fromRow !== undefined &&
        hm.fromCol !== undefined &&
        (isAttackPreviewHint || rs.hintIsUndefendedThreat),
    );

    // 1. Origin square pulsing ring + compact 「発」 pill for explicit どこからどこへ route visualization
    if (
      showOriginRouteBadge &&
      hm.fromRow !== undefined &&
      hm.fromCol !== undefined
    ) {
      const {vRow: fRow, vCol: fCol} = toVisualCoords(
        hm.fromRow,
        hm.fromCol,
        rs.playerSide,
      );
      const fx = gridRect.x + fCol * cellSize;
      const fy = gridRect.y + fRow * cellSize;
      const fcx = fx + cellSize * 0.5;
      const fcy = fy + cellSize * 0.5;
      ctx.save();
      ctx.strokeStyle =
        isAttackMateHint || isAttackHisshiHint
          ? `rgba(217, 119, 6, ${0.65 + pulse * 0.32})`
          : `rgba(13, 148, 136, ${0.65 + pulse * 0.32})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(
        fcx,
        fcy,
        Math.max(4, cellSize * (0.41 + pulse * 0.025)),
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      const oTagW = Math.max(18, Math.min(23, Math.floor(cellSize * 0.3)));
      const oTagH = Math.max(15, Math.min(18, Math.floor(cellSize * 0.24)));
      const otx = fx + 2.5;
      const oty = fy + 2.5;
      drawRoundedRect(ctx, otx, oty, oTagW, oTagH, 3.5);
      ctx.fillStyle =
        isAttackMateHint || isAttackHisshiHint ? '#B45309' : '#0F766E';
      ctx.fill();
      ctx.strokeStyle =
        isAttackMateHint || isAttackHisshiHint ? '#FEF08A' : '#99F6E4';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = `900 ${Math.max(10.5, Math.min(12, Math.floor(cellSize * 0.165)))}px ${THEME.fontUi}`;
      ctx.fillStyle = '#FFFBEB';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('発', otx + oTagW / 2, oty + oTagH / 2 + 0.5);
      ctx.restore();
    }

    // 2. Destination square vivid target ring + crisp outer frame + compact corner pill
    const {vRow, vCol} = toVisualCoords(hm.toRow, hm.toCol, rs.playerSide);
    const sx = gridRect.x + vCol * cellSize;
    const sy = gridRect.y + vRow * cellSize;
    ctx.save();
    ctx.strokeStyle = hintStyle.stroke;
    ctx.lineWidth = 2.8;
    if (rs.hintIsUndefendedThreat) {
      ctx.setLineDash([7, 3]);
    }
    ctx.strokeRect(sx + 1.5, sy + 1.5, cellSize - 3, cellSize - 3);
    ctx.setLineDash([]);

    if (isAttackPreviewHint || rs.hintIsUndefendedThreat) {
      ctx.strokeStyle =
        isAttackMateHint || isAttackHisshiHint
          ? `rgba(217, 119, 6, ${0.55 + pulse * 0.35})`
          : `rgba(13, 148, 136, ${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(
        sx + cellSize * 0.5,
        sy + cellSize * 0.5,
        Math.max(4, cellSize * (0.42 + pulse * 0.02)),
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Compact Hint pill tucked neatly into the TOP-LEFT margin (explicitly marks 成/不 when optional promotion differs!)
    const promoSuffix =
      !hm.isDrop && hm.couldPromote ? (hm.promote ? '成' : '不') : '';
    const shortAttackTag = isAttackMateHint
      ? '詰'
      : isAttackHisshiHint
        ? '必'
        : isAttackTsumeroHint
          ? '迫'
          : isAttackNitesukiHint
            ? '狙'
            : hintStyle.badgeLabel;
    const pillLabel = hasStep2
      ? `${shortAttackTag}①${promoSuffix}`
      : rs.hintIsUndefendedThreat
        ? `${shortAttackTag}${promoSuffix}`
        : `${hintStyle.badgeLabel}${promoSuffix}`;
    const fontSize = Math.max(10.5, Math.min(12, Math.floor(cellSize * 0.165)));
    ctx.font = `800 ${fontSize}px ${THEME.fontUi}`;
    const labelW = ctx.measureText(pillLabel).width;
    const tagW = Math.min(cellSize * 0.74, Math.max(22, Math.ceil(labelW) + 9));
    const tagH = Math.max(15, Math.min(18, Math.floor(cellSize * 0.24)));
    const tx = sx + 2.5;
    const ty = sy + 2.5;
    drawRoundedRect(ctx, tx, ty, tagW, tagH, 3.5);
    ctx.fillStyle = hintStyle.badgeBg;
    ctx.fill();
    ctx.strokeStyle = hintStyle.badgeBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = hintStyle.badgeText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      pillLabel,
      tx + tagW / 2,
      ty + tagH / 2 + 0.5,
      tagW - 4,
    );
    ctx.restore();

    // 3. Subtle secondary dashed target outline + tiny `②` badge on step-2 destination square (① → ②)
    if (hasStep2 && rs.hintFollowUpMove) {
      const f2 = rs.hintFollowUpMove;
      const {vRow: r2, vCol: c2} = toVisualCoords(
        f2.toRow,
        f2.toCol,
        rs.playerSide,
      );
      const sx2 = gridRect.x + c2 * cellSize;
      const sy2 = gridRect.y + r2 * cellSize;
      const sameAsStep1Dest = f2.toRow === hm.toRow && f2.toCol === hm.toCol;
      ctx.save();
      if (!sameAsStep1Dest) {
        ctx.fillStyle = `rgba(67, 56, 202, ${0.12 + pulse * 0.08})`;
        ctx.fillRect(sx2 + 3, sy2 + 3, cellSize - 6, cellSize - 6);
        ctx.strokeStyle = `rgba(67, 56, 202, ${0.72 + pulse * 0.22})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(sx2 + 2.5, sy2 + 2.5, cellSize - 5, cellSize - 5);
        ctx.setLineDash([]);
      }
      const b2W = Math.max(17, Math.min(21, Math.floor(cellSize * 0.28)));
      const b2H = Math.max(15, Math.min(18, Math.floor(cellSize * 0.24)));
      const b2X = sameAsStep1Dest ? sx2 + cellSize - b2W - 2.5 : sx2 + 2.5;
      const b2Y = sy2 + 2.5;
      drawRoundedRect(ctx, b2X, b2Y, b2W, b2H, 3.5);
      ctx.fillStyle = '#3730A3';
      ctx.fill();
      ctx.strokeStyle = '#C7D2FE';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = `900 ${Math.max(10.5, Math.min(12, Math.floor(cellSize * 0.165)))}px ${THEME.fontUi}`;
      ctx.fillStyle = '#EEF2FF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('②', b2X + b2W / 2, b2Y + b2H / 2 + 0.5);
      ctx.restore();
    }
  }

  // 9c. Interactive Resignation Diagnosis Highlight Frames (color-blind-safe distinct stroke patterns)
  if (rs.resignHighlight && rs.resignHighlight.squares.length > 0) {
    const rh = rs.resignHighlight;
    ctx.save();
    for (const sq of rh.squares) {
      if (sq.row < 0 || sq.row > 8 || sq.col < 0 || sq.col > 8) continue;
      const {vRow, vCol} = toVisualCoords(sq.row, sq.col, rs.playerSide);
      const sx = gridRect.x + vCol * cellSize;
      const sy = gridRect.y + vRow * cellSize;
      const scx = sx + cellSize * 0.5;
      const scy = sy + cellSize * 0.5;

      if (rh.highlightType === 'enemy_infiltrated_majors') {
        // Warm vermilion/amber double ring + crisp outer box
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(190, 18, 60, ${0.78 + pulse * 0.22})`;
        ctx.lineWidth = 3.2;
        ctx.strokeRect(sx + 2, sy + 2, cellSize - 4, cellSize - 4);
        ctx.strokeStyle = `rgba(245, 158, 11, ${0.75 + pulse * 0.25})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(
          scx,
          scy,
          Math.max(1, cellSize * (0.42 + pulse * 0.025)),
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else if (rh.highlightType === 'major_balance') {
        // Rich gold solid thick frame with inner hairline
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(180, 83, 9, ${0.85 + pulse * 0.15})`;
        ctx.lineWidth = 3.2;
        ctx.strokeRect(sx + 2, sy + 2, cellSize - 4, cellSize - 4);
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(sx + 5, sy + 5, cellSize - 10, cellSize - 10);
      } else if (rh.highlightType === 'king_exposure') {
        // Soft slate-rose dashed halo around exposed King ring
        ctx.strokeStyle = `rgba(157, 23, 77, ${0.7 + pulse * 0.26})`;
        ctx.lineWidth = 2.8;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(sx + 2.5, sy + 2.5, cellSize - 5, cellSize - 5);
        ctx.beginPath();
        ctx.arc(
          scx,
          scy,
          Math.max(1, cellSize * (0.4 + pulse * 0.02)),
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      } else if (rh.highlightType === 'minor_loss') {
        // Copper/ochre dotted border
        ctx.strokeStyle = '#C2410C';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(sx + 2.5, sy + 2.5, cellSize - 5, cellSize - 5);
      } else if (rh.highlightType === 'no_attack_targets') {
        // Calm slate-sumi dashed ring
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.82)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(scx, scy, Math.max(1, cellSize * 0.42), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // threat_zone: crimson-amber alternating dashed border
        ctx.strokeStyle = `rgba(153, 27, 27, ${0.74 + pulse * 0.24})`;
        ctx.lineWidth = 2.8;
        ctx.setLineDash([8, 3, 2, 3]);
        ctx.strokeRect(sx + 2, sy + 2, cellSize - 4, cellSize - 4);
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 10. Keyboard Navigation Cursor
  if (rs.cursor) {
    const {vRow, vCol} = toVisualCoords(
      rs.cursor.row,
      rs.cursor.col,
      rs.playerSide,
    );
    ctx.save();
    ctx.strokeStyle = THEME.cursorStroke;
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(
      gridRect.x + vCol * cellSize + 3,
      gridRect.y + vRow * cellSize + 3,
      cellSize - 6,
      cellSize - 6,
    );
    ctx.restore();
  }

  // 11. Active Animated Moving Piece (with source ghost, capture fade-out, drop settle, and promotion flip)
  if (rs.moveAnim) {
    const a = rs.moveAnim;
    const rawT = Math.min(1, Math.max(0, a.elapsed / Math.max(0.01, a.duration)));
    // Ease-out cubic
    const t = 1 - Math.pow(1 - rawT, 3);
    const animHumanSide = rs.humanSide ?? rs.playerSide;

    // 11a. Source ghost & fading captured piece at `to`
    if (!a.isDrop && a.fromRow !== undefined && a.fromCol !== undefined) {
      const ghostFade = Math.max(0, 1 - rawT * 0.85);
      drawShogiPiece(
        ctx,
        assets,
        a.fromX,
        a.fromY,
        cellSize,
        a.pieceType,
        a.promotedBefore,
        a.side !== rs.playerSide,
        isSpectator ? a.side === 'GOTE' : a.side !== animHumanSide,
        0.95,
        1,
        0.22 * ghostFade,
        false,
      );
    }

    if (
      a.isCapture &&
      a.capturedPieceType &&
      a.capturedSide &&
      rawT < 0.96
    ) {
      const capFadeProgress = Math.max(0, (rawT - 0.18) / 0.78);
      const capAlpha = Math.max(0, 1 - Math.pow(capFadeProgress, 1.55));
      const capScale = 1 - 0.18 * capFadeProgress;
      drawShogiPiece(
        ctx,
        assets,
        a.toX,
        a.toY,
        cellSize,
        a.capturedPieceType,
        Boolean(a.capturedPromoted),
        a.capturedSide !== rs.playerSide,
        isSpectator ? a.capturedSide === 'GOTE' : a.capturedSide !== animHumanSide,
        capScale,
        1,
        capAlpha,
        false,
      );
    }

    // 11b. Moving piece trajectory: Drop settle (`1.28 -> 1.0`, opacity fade-in) vs Slide arc
    let curX = a.fromX + (a.toX - a.fromX) * t;
    let curY = a.fromY + (a.toY - a.fromY) * t - Math.sin(rawT * Math.PI) * cellSize * 0.22;
    let scale = 1 + Math.sin(rawT * Math.PI) * 0.14;
    let pieceAlpha = 1;

    if (a.isDrop) {
      curX = a.toX;
      // Gentle vertical descent & crisp settle onto target square
      const dropLift = (1 - t) * cellSize * 0.28;
      curY = a.toY - dropLift;
      scale = 1.28 - 0.28 * t;
      pieceAlpha = Math.min(1, 0.25 + 0.75 * Math.min(1, rawT * 1.9));
    }

    let flipScaleX = 1;
    let showPromoted = a.promotedAfter;
    if (a.isPromotion) {
      // Show unpromoted piece in flight, then flip smoothly into promoted face around midpoint
      flipScaleX = Math.max(0.08, Math.abs(Math.cos(rawT * Math.PI)));
      showPromoted = rawT >= 0.5;
    }

    drawShogiPiece(
      ctx,
      assets,
      curX,
      curY,
      cellSize,
      a.pieceType,
      showPromoted,
      a.side !== rs.playerSide,
      isSpectator ? a.side === 'GOTE' : a.side !== animHumanSide,
      scale,
      flipScaleX,
      pieceAlpha,
      true,
    );
  }

  // 11c. Crisp Subtle Landing Glint (Promotion gold glint / Capture ripple / Drop settle)
  if (rs.landingGlint) {
    const g = rs.landingGlint;
    const p = Math.min(1, Math.max(0, g.elapsed / Math.max(0.01, g.duration)));
    const eased = 1 - Math.pow(1 - p, 2.2);
    const alpha = Math.max(0, 1 - p);
    const gc = getSquareCenter(layout, g.row, g.col, rs.playerSide);
    ctx.save();
    if (g.isPromotion) {
      // Subtle golden glint ring + crisp rotating 4-point gleam
      const rad = Math.max(2, cellSize * (0.28 + eased * 0.34));
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.85 * alpha})`;
      ctx.lineWidth = Math.max(1, 3.2 * alpha);
      ctx.beginPath();
      ctx.arc(gc.x, gc.y, rad, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(254, 249, 195, ${0.9 * alpha})`;
      ctx.lineWidth = Math.max(0.8, 1.8 * alpha);
      const innerR = Math.max(1, cellSize * (0.18 + eased * 0.22));
      ctx.beginPath();
      ctx.arc(gc.x, gc.y, innerR, 0, Math.PI * 2);
      ctx.stroke();

      const gleamX = gc.x + cellSize * 0.2;
      const gleamY = gc.y - cellSize * 0.2;
      const starR = Math.max(1, cellSize * 0.19 * Math.sin(p * Math.PI));
      ctx.translate(gleamX, gleamY);
      ctx.fillStyle = `rgba(254, 249, 195, ${0.95 * alpha})`;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const r = i % 2 === 0 ? starR : starR * 0.24;
        if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
        else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else if (g.isCapture) {
      const rad = Math.max(2, cellSize * (0.24 + eased * 0.3));
      ctx.strokeStyle = `rgba(217, 119, 6, ${0.72 * alpha})`;
      ctx.lineWidth = Math.max(1, 2.5 * alpha);
      ctx.beginPath();
      ctx.arc(gc.x, gc.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    } else if (g.isDrop) {
      const rad = Math.max(2, cellSize * (0.22 + eased * 0.26));
      ctx.strokeStyle = `rgba(180, 83, 9, ${0.58 * alpha})`;
      ctx.lineWidth = Math.max(1, 2.1 * alpha);
      ctx.beginPath();
      ctx.arc(gc.x, gc.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 12. Gold Leaf & Capture Particles
  for (const pt of rs.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.alpha);
    ctx.translate(pt.x, pt.y);
    ctx.rotate(pt.rotation);
    ctx.fillStyle = pt.color;
    ctx.fillRect(-pt.size / 2, -pt.size * 0.35, pt.size, pt.size * 0.7);
    ctx.restore();
  }

  // 13. Furigoma (振り駒) Tabletop Toss Overlay
  if (rs.furigoma && rs.furigoma.active) {
    drawFurigomaOverlay(ctx, assets, layout, rs.furigoma);
  }

  // 14. Washi Calligraphy Callout Banner (王手 / 成り / 詰み / 入玉宣言)
  if (rs.callout) {
    drawCalloutBanner(ctx, layout, rs.callout);
  }

  ctx.restore();
}

function drawKomadaiTray(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  tray: Rect,
  slots: HandSlotRect[],
  hand: Record<HandPieceType, number>,
  isOpponentVisual: boolean,
  isAiOwner: boolean,
  selectedHand: HandPieceType | null,
  hoverHand: HandPieceType | null,
  hintHand: HandPieceType | null,
  hintKind: HintKind | null,
  elapsedTime: number,
  resignHighlightPieces: Set<HandPieceType> | null = null,
  previewDropPiece: HandPieceType | null = null,
) {
  ctx.save();
  ctx.shadowColor = 'rgba(20, 12, 6, 0.36)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  drawAsset(ctx, assets['komadai_tray'], tray.x, tray.y, tray.w, tray.h, (fctx) => {
    fctx.fillStyle = THEME.komadaiFallback;
    drawRoundedRect(fctx, tray.x, tray.y, tray.w, tray.h, 8);
    fctx.fill();
    fctx.strokeStyle = '#3B2514';
    fctx.lineWidth = 3;
    fctx.stroke();
  });
  ctx.restore();

  const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.2);

  // Subtle tray label when empty
  const totalInHand = HAND_ORDER.reduce((acc, t) => acc + hand[t], 0);
  if (totalInHand === 0) {
    ctx.save();
    ctx.font = `700 18px ${THEME.fontSerif}`;
    ctx.fillStyle = 'rgba(250, 243, 227, 0.88)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('持ち駒なし', tray.x + tray.w / 2, tray.y + tray.h / 2);
    ctx.restore();
    return;
  }

  for (const slot of slots) {
    const count = hand[slot.pieceType];
    if (count <= 0) continue;

    const isSelected = selectedHand === slot.pieceType;
    const isHover = hoverHand === slot.pieceType;
    const isHint = hintHand === slot.pieceType;
    const isPreviewDrop = previewDropPiece === slot.pieceType;
    const isResignGlow = Boolean(resignHighlightPieces?.has(slot.pieceType));
    const dropPulse = 0.5 + 0.5 * Math.sin(elapsedTime * 11);
    const cx = slot.x + slot.w / 2;
    const cy = slot.y + slot.h / 2;
    const cellRef = Math.min(slot.w, slot.h);

    if (isPreviewDrop || isSelected || isHint || isResignGlow) {
      ctx.save();
      drawRoundedRect(ctx, slot.x + 2, slot.y + 2, slot.w - 4, slot.h - 4, 8);
      ctx.fillStyle = isPreviewDrop
        ? `rgba(245, 158, 11, ${0.38 + dropPulse * 0.22})`
        : isSelected
          ? 'rgba(217, 119, 6, 0.36)'
          : isResignGlow && !isHint
            ? `rgba(245, 158, 11, ${0.28 + pulse * 0.2})`
            : hintKind === 'MATE' ||
                hintKind === 'ATTACK_MATE' ||
                hintKind === 'ATTACK_HISSHI'
              ? `rgba(16, 185, 129, ${0.26 + pulse * 0.2})`
              : hintKind === 'ATTACK_TSUMERO' || hintKind === 'ATTACK_NITESUKI'
                ? `rgba(13, 148, 136, ${0.26 + pulse * 0.2})`
                : hintKind === 'TSUMERO_NOGARE'
                  ? `rgba(217, 119, 6, ${0.28 + pulse * 0.2})`
                  : hintKind === 'TSUMERO_DEFENSE' || hintKind === 'CHECK_DEFENSE'
                    ? `rgba(234, 88, 12, ${0.26 + pulse * 0.2})`
                    : `rgba(14, 116, 144, ${0.25 + pulse * 0.2})`;
      ctx.fill();
      ctx.strokeStyle = isPreviewDrop
        ? '#FEF08A'
        : isSelected
          ? '#F59E0B'
          : isResignGlow && !isHint
            ? '#FDE047'
            : hintKind === 'MATE' ||
                hintKind === 'ATTACK_MATE' ||
                hintKind === 'ATTACK_HISSHI'
              ? '#FBBF24'
              : hintKind === 'ATTACK_TSUMERO' || hintKind === 'ATTACK_NITESUKI'
                ? '#2DD4BF'
                : hintKind === 'TSUMERO_NOGARE'
                  ? '#FACC15'
                  : hintKind === 'TSUMERO_DEFENSE' || hintKind === 'CHECK_DEFENSE'
                    ? '#FB923C'
                    : '#38BDF8';
      ctx.lineWidth = isPreviewDrop ? 3.2 : isResignGlow && !isHint ? 3.0 : 2.5;
      ctx.stroke();
      ctx.restore();
    } else if (isHover) {
      ctx.save();
      drawRoundedRect(ctx, slot.x + 2, slot.y + 2, slot.w - 4, slot.h - 4, 8);
      ctx.fillStyle = 'rgba(255, 248, 225, 0.16)';
      ctx.fill();
      ctx.restore();
    }

    drawShogiPiece(
      ctx,
      assets,
      cx,
      cy + (isPreviewDrop ? -2.5 : isSelected ? -2 : 0),
      cellRef * 1.02,
      slot.pieceType,
      false,
      isOpponentVisual,
      isAiOwner,
      isPreviewDrop ? 1.09 : isSelected ? 1.07 : isHover ? 1.03 : 1,
      1,
      1,
      isPreviewDrop || isSelected,
    );

    if (count > 1) {
      const badgeR = Math.max(11, Math.min(14, cellRef * 0.15));
      const bx = slot.x + slot.w - badgeR - 3;
      const by = slot.y + slot.h - badgeR - 3;
      ctx.save();
      ctx.fillStyle = THEME.sumiInk;
      ctx.strokeStyle = THEME.washiPaper;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = `800 ${Math.round(badgeR * 1.15)}px ${THEME.fontUi}`;
      ctx.fillStyle = THEME.washiPaper;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${count}`, bx, by + 0.5, badgeR * 1.75);
      ctx.restore();
    }
  }
}

function drawSideCard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  side: Side,
  name: string,
  isActiveTurn: boolean,
  aiThinking: boolean,
  timeMode: TimeControlMode,
  clock: {mainSec: number; byoyomiSec: number; inByoyomi: boolean},
  nyugyoku: NyugyokuStatus,
  elapsedTime: number,
  _isOpponent: boolean,
  endBadge: string | null = null,
  isPaused = false,
  castle: CastleDetection | null = null,
) {
  ctx.save();
  const isWinnerCard = endBadge === '勝利';
  // Washi card container with sumi/gold border
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fillStyle =
    isActiveTurn || isWinnerCard
      ? 'rgba(247, 241, 227, 0.96)'
      : 'rgba(235, 225, 204, 0.85)';
  ctx.fill();

  ctx.strokeStyle = isWinnerCard
    ? '#B45309'
    : isActiveTurn
      ? isPaused
        ? '#B45309'
        : THEME.vermilion
      : THEME.washiBorder;
  ctx.lineWidth = isActiveTurn || isWinnerCard ? 3 : 1.5;
  ctx.stroke();

  const pad = 11;
  const sideMark = side === 'SENTE' ? '▲ 先手' : '△ 後手';

  // Top row: Side mark + active / end-of-match indicator
  ctx.font = `700 13px ${THEME.fontUi}`;
  ctx.fillStyle = isWinnerCard
    ? '#B45309'
    : isActiveTurn
      ? isPaused
        ? '#B45309'
        : THEME.vermilion
      : THEME.sumiSoft;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(sideMark, rect.x + pad, rect.y + 8);

  if (endBadge) {
    ctx.textAlign = 'right';
    ctx.fillStyle = isWinnerCard ? '#B45309' : '#6E4D2D';
    ctx.fillText(endBadge, rect.x + rect.w - pad, rect.y + 8);
  } else if (isActiveTurn) {
    ctx.textAlign = 'right';
    ctx.fillStyle = isPaused ? '#B45309' : THEME.vermilion;
    ctx.fillText(
      isPaused ? '一時停止' : aiThinking ? '思考中…' : '手番',
      rect.x + rect.w - pad,
      rect.y + 8,
    );
  }

  const compact = rect.h < 92;
  // Name
  ctx.textAlign = 'left';
  ctx.font = `800 ${compact ? 16.5 : 17.5}px ${THEME.fontSerif}`;
  ctx.fillStyle = THEME.sumiInk;
  ctx.fillText(
    name,
    rect.x + pad,
    rect.y + (compact ? 23 : 26),
    rect.w - pad * 2,
  );

  // Clock or Time Mode
  const clockY = rect.y + (compact ? 44 : 49);
  if (timeMode === 'unlimited') {
    ctx.font = `700 13px ${THEME.fontUi}`;
    ctx.fillStyle = '#4A3828';
    ctx.fillText('持ち時間: 無制限', rect.x + pad, clockY, rect.w - pad * 2);
  } else {
    const lowTime =
      (clock.inByoyomi && clock.byoyomiSec <= 10) ||
      (!clock.inByoyomi && clock.mainSec <= 30);
    ctx.font = `700 ${compact ? 15 : 16}px ${THEME.fontUi}`;
    ctx.fillStyle = lowTime ? THEME.vermilion : THEME.sumiInk;
    ctx.fillText(formatClockText(clock), rect.x + pad, clockY, rect.w - pad * 2);
  }

  // Fixed-height bottom status slot: Nyugyoku progress OR live detected Castle pill (0px layout shift!)
  if (nyugyoku.kingInZone) {
    ctx.font = `700 12.5px ${THEME.fontUi}`;
    ctx.fillStyle = nyugyoku.eligible ? '#15803D' : '#92400E';
    ctx.fillText(
      `入玉 ${nyugyoku.points}/${nyugyoku.requiredPoints}点・敵陣${nyugyoku.piecesInZone}/10枚`,
      rect.x + pad,
      rect.y + rect.h - (compact ? 18 : 20),
      rect.w - pad * 2,
    );
  } else if (castle) {
    const pillText = `囲い: ${castle.name}`;
    const pillFontSize = 12;
    ctx.font = `800 ${pillFontSize}px ${THEME.fontUi}`;
    const maxPillW = Math.max(60, rect.w - pad * 2 - (aiThinking && !isPaused ? 28 : 0));
    const measuredW = ctx.measureText(pillText).width;
    const pillW = Math.min(maxPillW, measuredW + 14);
    const pillH = compact ? 18 : 19;
    const pillX = rect.x + pad;
    const pillY = rect.y + rect.h - pillH - (compact ? 4 : 5);

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 5);
    ctx.fillStyle = 'rgba(30, 75, 86, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 75, 86, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#1E4B56';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      pillText,
      pillX + 7,
      pillY + pillH / 2 + 0.5,
      Math.max(40, pillW - 14),
    );
  }

  // Gentle ink ripple indicator when AI is thinking
  if (aiThinking && !isPaused) {
    const rx = rect.x + rect.w - 22;
    const ry = rect.y + rect.h - 20;
    const rPhase = (elapsedTime * 1.4) % 1;
    ctx.strokeStyle = `rgba(186, 43, 32, ${(1 - rPhase) * 0.7})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(rx, ry, Math.max(2, 4 + rPhase * 11), 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawFurigomaOverlay(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  layout: BoardLayout,
  f: FurigomaAnim,
) {
  const {boardRect} = layout;
  const cx = boardRect.x + boardRect.w / 2;
  const cy = boardRect.y + boardRect.h / 2;
  const panelW = Math.min(boardRect.w * 0.86, 460);
  const panelH = 210;

  ctx.save();
  drawRoundedRect(ctx, cx - panelW / 2, cy - panelH / 2, panelW, panelH, 14);
  ctx.fillStyle = 'rgba(247, 241, 227, 0.97)';
  ctx.fill();
  ctx.strokeStyle = '#8D5B2B';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = `800 24px ${THEME.fontSerif}`;
  ctx.fillStyle = THEME.sumiInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('振り駒（手番決定）', cx, cy - panelH / 2 + 16);

  // 5 tumbling pawns
  const settleT = Math.min(1, f.elapsed / 0.95);
  const spacing = Math.min(72, (panelW - 60) / 5);
  const startX = cx - spacing * 2;
  const pieceY = cy + 4;

  for (let i = 0; i < 5; i++) {
    const px = startX + i * spacing;
    const localT = Math.min(1, Math.max(0, settleT * 1.25 - i * 0.08));
    const bounce = Math.abs(Math.sin(localT * Math.PI * 2.5)) * (1 - localT) * 32;
    const flip = localT < 1 ? Math.max(0.12, Math.abs(Math.cos(localT * Math.PI * 5))) : 1;
    const isFu = f.results[i]; // true = 歩 (unpromoted), false = と (promoted)
    drawShogiPiece(
      ctx,
      assets,
      px,
      pieceY - bounce,
      62,
      'P',
      !isFu,
      false,
      false,
      1,
      flip,
      1,
      localT < 1,
    );
  }

  if (f.elapsed >= 0.95) {
    const fuCount = f.results.filter(Boolean).length;
    const toCount = 5 - fuCount;
    ctx.font = `800 18px ${THEME.fontSerif}`;
    ctx.fillStyle = THEME.vermilion;
    ctx.textBaseline = 'bottom';
    const sideText =
      f.resolvedSide === 'SENTE'
        ? `歩 ${fuCount}枚・と ${toCount}枚 → あなたが先手 ▲`
        : `歩 ${fuCount}枚・と ${toCount}枚 → あなたが後手 △`;
    ctx.fillText(sideText, cx, cy + panelH / 2 - 16);
  }
  ctx.restore();
}

export type KingStatusPosition = 'top' | 'bottom';

export interface PerspectiveStatusDisplay {
  /** Fixed concise header: △後手（上側）の戦況 / ▲先手（上側）の戦況 / ▲先手（下側）の戦況 / △後手（下側）の戦況 */
  headerLabel: string;
  perspectiveSide: Side;
  position: KingStatusPosition;
  /** Row 1 (攻): Attacking opposite(perspectiveSide)'s King — Teal/Gold */
  attack: {
    threat: ResolvedKingThreat;
    level: KingThreatLevel;
    text: string;
  };
  /** Row 2 (守): Defending perspectiveSide's own King — Orange/Red + 5-segment King HP gauge */
  defense: {
    threat: ResolvedKingThreat;
    level: KingThreatLevel;
    text: string;
    hpSegments: 0 | 1 | 2 | 3 | 4 | 5;
  };
}

export function formatAttackRowText(
  threat: ResolvedKingThreat,
  isMateContinuation = false,
): string {
  switch (threat.level) {
    case 'checkmated':
      return '詰ませた（勝利）';
    case 'mate':
      if (isMateContinuation) {
        return threat.matePlies
          ? `詰み筋継続（残り${threat.matePlies}手詰）`
          : '詰み筋継続';
      }
      return threat.matePlies ? `${threat.matePlies}手詰あり！` : '詰み筋あり！';
    case 'hisshi':
      return '必至（勝ち確定圏）';
    case 'tsumero':
      return '詰めろ中';
    case 'check':
      return '王手中';
    case 'hisshi_chance':
      return '必至狙い（決め手あり）';
    case 'nitesuki':
      return '詰めろ狙い（二手すき）';
    case 'safe':
    default:
      return '詰みなし';
  }
}

export function formatDefenseRowInfo(
  threat: ResolvedKingThreat,
  isMateContinuation = false,
): {
  text: string;
  hpSegments: 0 | 1 | 2 | 3 | 4 | 5;
} {
  switch (threat.level) {
    case 'checkmated':
      return {text: '詰み（敗北）', hpSegments: 0};
    case 'mate':
      if (isMateContinuation) {
        return {
          text: threat.matePlies
            ? `詰み筋継続（残り${threat.matePlies}手詰の危機）`
            : '詰み筋継続（回避不能）',
          hpSegments: 1,
        };
      }
      return {
        text: threat.matePlies
          ? `${threat.matePlies}手詰の危機`
          : '詰み筋の危機',
        hpSegments: 1,
      };
    case 'hisshi':
      return {text: '必至（受けなし）', hpSegments: 1};
    case 'tsumero':
      return {text: '相手の詰めろ（放置で詰み）', hpSegments: 2};
    case 'check':
      return {text: '王手（受け必要）', hpSegments: 2};
    case 'hisshi_chance':
      return {text: '必至警戒（次で受けなし）', hpSegments: 3};
    case 'nitesuki':
      return {text: '二手すき（余裕2手）', hpSegments: 4};
    case 'safe':
    default:
      return {text: '安全', hpSegments: 5};
  }
}

/**
 * Single source of truth for the strictly mirror-symmetric Attack/Defense (攻／守)
 * Perspective Status Card across Landscape DOM, Portrait canvas, header badge,
 * board-top tactical strip, and Visual Guide samples.
 *
 * Mathematical mirror invariant:
 *   For opp = oppositeSide(perspectiveSide):
 *     attack  = getKingThreatLevel(analysis, opp, checkmatedSide, inCheckSide, attackAssist)
 *     defense = getKingThreatLevel(analysis, perspectiveSide, checkmatedSide, inCheckSide, attackAssist)
 *   => Left.攻 === Right.守  AND  Left.守 === Right.攻 ALWAYS!
 */
export function formatPerspectiveStatus({
  perspectiveSide,
  position,
  analysis,
  checkmatedSide = null,
  inCheckSide = null,
  attackAssist = null,
  mateContinuationAttacker = null,
}: {
  perspectiveSide: Side;
  position: KingStatusPosition;
  analysis: MateTsumeroAnalysis | null | undefined;
  checkmatedSide?: Side | null;
  inCheckSide?: Side | null;
  attackAssist?: AttackAssistThreatSummary | null;
  mateContinuationAttacker?: Side | null;
}): PerspectiveStatusDisplay {
  const sideMark = perspectiveSide === 'SENTE' ? '▲先手' : '△後手';
  const posTag = position === 'top' ? '上側' : '下側';
  const headerLabel = `${sideMark}（${posTag}）の戦況`;

  const oppSide = oppositeSide(perspectiveSide);
  const rawAttackThreat = getKingThreatLevel(
    analysis,
    oppSide,
    checkmatedSide,
    inCheckSide,
    attackAssist,
  );
  const rawDefenseThreat = getKingThreatLevel(
    analysis,
    perspectiveSide,
    checkmatedSide,
    inCheckSide,
    attackAssist,
  );

  // Preserve exact remaining mate plies on defender-in-check turns (`CHECK_NO_ESCAPE`),
  // eliminating oscillation between `5手詰あり` and generic `詰み筋あり`!
  const oppRawPlies = analysis?.kingThreats?.[oppSide]?.plies ?? null;
  const selfRawPlies = analysis?.kingThreats?.[perspectiveSide]?.plies ?? null;
  const attackThreat: ResolvedKingThreat =
    rawAttackThreat.level === 'mate' &&
    rawAttackThreat.matePlies === null &&
    oppRawPlies !== null &&
    oppRawPlies > 0
      ? {...rawAttackThreat, matePlies: oppRawPlies}
      : rawAttackThreat;
  const defenseThreat: ResolvedKingThreat =
    rawDefenseThreat.level === 'mate' &&
    rawDefenseThreat.matePlies === null &&
    selfRawPlies !== null &&
    selfRawPlies > 0
      ? {...rawDefenseThreat, matePlies: selfRawPlies}
      : rawDefenseThreat;

  const isAttackMateCont =
    attackThreat.level === 'mate' &&
    mateContinuationAttacker === perspectiveSide;
  const isDefenseMateCont =
    defenseThreat.level === 'mate' &&
    mateContinuationAttacker === oppSide;
  const defenseInfo = formatDefenseRowInfo(defenseThreat, isDefenseMateCont);

  return {
    headerLabel,
    perspectiveSide,
    position,
    attack: {
      threat: attackThreat,
      level: attackThreat.level,
      text: formatAttackRowText(attackThreat, isAttackMateCont),
    },
    defense: {
      threat: defenseThreat,
      level: defenseThreat.level,
      text: defenseInfo.text,
      hpSegments: defenseInfo.hpSegments,
    },
  };
}

/**
 * Renders the strictly mirror-symmetric 2-row Attack/Defense (攻／守) Perspective Status Card
 * on the Portrait canvas so Portrait and Landscape modes share 100% identical wording & colors.
 */
function drawSideMateCard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  position: KingStatusPosition,
  perspectiveSide: Side,
  analysis: MateTsumeroAnalysis | null,
  checkmatedSide: Side | null,
  inCheckSide: Side | null,
  attackAssist: AttackAssistThreatSummary | null,
  active: boolean,
  elapsedTime: number,
  isPortrait: boolean,
  mateContinuationAttacker: Side | null = null,
) {
  const display = formatPerspectiveStatus({
    perspectiveSide,
    position,
    analysis,
    checkmatedSide,
    inCheckSide,
    attackAssist,
    mateContinuationAttacker,
  });

  const pad = isPortrait ? 8 : 10;
  ctx.save();

  if (!active) {
    drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fillStyle = 'rgba(250, 244, 232, 0.9)';
    ctx.fill();
    ctx.strokeStyle = '#d6c7ad';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `800 12.5px ${THEME.fontUi}`;
    ctx.fillStyle = '#4a3828';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      display.headerLabel,
      rect.x + pad,
      rect.y + 6,
      rect.w - pad * 2 - 40,
    );

    drawRoundedRect(ctx, rect.x + rect.w - pad - 36, rect.y + 6, 36, 17, 4);
    ctx.fillStyle = 'rgba(110, 77, 45, 0.18)';
    ctx.fill();
    ctx.fillStyle = '#4A3828';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 11.5px ${THEME.fontUi}`;
    ctx.fillText('OFF', rect.x + rect.w - pad - 18, rect.y + 14.5);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 13.5px ${THEME.fontSerif}`;
    ctx.fillStyle = '#5c4b37';
    ctx.fillText(
      '詰み・詰めろ判定 OFF',
      rect.x + pad,
      rect.y + rect.h * 0.64,
      rect.w - pad * 2,
    );
    ctx.restore();
    return;
  }

  const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 5.0);
  const atkLvl = display.attack.level;
  const defLvl = display.defense.level;

  const isCriticalDef =
    defLvl === 'mate' || defLvl === 'hisshi' || defLvl === 'checkmated';
  const isCriticalAtk =
    atkLvl === 'mate' || atkLvl === 'hisshi' || atkLvl === 'checkmated';

  // Outer washi card container (highlights crimson on defense crisis, gold on attack mate/win)
  drawRoundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fillStyle = '#faf4e8';
  ctx.fill();
  ctx.strokeStyle = isCriticalDef
    ? `rgba(220, 38, 38, ${0.78 + pulse * 0.22})`
    : isCriticalAtk
      ? `rgba(217, 119, 6, ${0.78 + pulse * 0.22})`
      : '#c7b089';
  ctx.lineWidth = isCriticalDef || isCriticalAtk ? 2.5 : 1.6;
  ctx.stroke();

  // Header Row: Perspective label (left) + 5-segment King HP Gauge (right)
  const segW = 9;
  const segH = 7;
  const segGap = 2.5;
  const gaugeTotalW = segW * 5 + segGap * 4;
  const gaugeX = rect.x + rect.w - pad - gaugeTotalW;
  const gaugeY = rect.y + 8;

  ctx.font = `800 12.5px ${THEME.fontUi}`;
  ctx.fillStyle = '#3a2a1d';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    display.headerLabel,
    rect.x + pad,
    rect.y + 5,
    Math.max(48, rect.w - pad * 2 - gaugeTotalW - 6),
  );

  // HP gauge colors track own King defense threat level
  const hpFill =
    defLvl === 'safe'
      ? '#9c8a72'
      : defLvl === 'nitesuki'
        ? '#fbbf24'
        : defLvl === 'hisshi_chance'
          ? '#f59e0b'
          : defLvl === 'check' || defLvl === 'tsumero'
            ? '#f97316'
            : '#dc2626';
  const hpEmpty =
    defLvl === 'safe'
      ? '#e8decb'
      : defLvl === 'nitesuki' || defLvl === 'hisshi_chance'
        ? '#fef3c7'
        : defLvl === 'check' || defLvl === 'tsumero'
          ? '#ffedd5'
          : '#fee2e2';
  const hpBorder =
    defLvl === 'safe'
      ? '#c7b089'
      : defLvl === 'nitesuki'
        ? '#fcd34d'
        : defLvl === 'hisshi_chance'
          ? '#f59e0b'
          : defLvl === 'check' || defLvl === 'tsumero'
            ? '#fdba74'
            : '#fca5a5';

  for (let i = 0; i < 5; i++) {
    const sx = gaugeX + i * (segW + segGap);
    const filled = i < display.defense.hpSegments;
    drawRoundedRect(ctx, sx, gaugeY, segW, segH, 2);
    ctx.fillStyle = filled ? hpFill : hpEmpty;
    ctx.fill();
    ctx.strokeStyle = filled ? hpFill : hpBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Compute exact 2-row geometry inside the card with guaranteed bottom breathing room
  const headerH = isPortrait ? 22 : 23;
  const bottomPad = isPortrait ? 8 : 9;
  const rowsTop = rect.y + headerH;
  const rowGap = 4;
  const rowH = Math.max(
    18,
    Math.floor((rect.h - headerH - bottomPad - rowGap) / 2),
  );
  const rowW = rect.w - pad * 2;
  const rowX = rect.x + pad;

  // --- ROW 1: 攻 (Attack — Teal / Gold) ---
  let atkBg: string | CanvasGradient = '#f3ebd8';
  let atkBorder = '#d6c7ad';
  let atkPillBg = '#84725b';
  let atkPillText = '#faf4e8';
  let atkTextColor = '#6d5b47';

  if (atkLvl === 'nitesuki') {
    atkBg = '#f0fdfa';
    atkBorder = '#5eead4';
    atkPillBg = '#0d9488';
    atkPillText = '#f0fdfa';
    atkTextColor = '#134e4a';
  } else if (atkLvl === 'hisshi_chance') {
    const grad = ctx.createLinearGradient(rowX, rowsTop, rowX + rowW, rowsTop);
    grad.addColorStop(0, '#ccfbf1');
    grad.addColorStop(1, '#fef3c7');
    atkBg = grad;
    atkBorder = '#0d9488';
    atkPillBg = '#0f766e';
    atkPillText = '#fef3c7';
    atkTextColor = '#134e4a';
  } else if (atkLvl === 'check') {
    atkBg = '#ecfdf5';
    atkBorder = '#34d399';
    atkPillBg = '#059669';
    atkPillText = '#ffffff';
    atkTextColor = '#065f46';
  } else if (atkLvl === 'tsumero') {
    atkBg = '#d1fae5';
    atkBorder = '#10b981';
    atkPillBg = '#047857';
    atkPillText = '#ffffff';
    atkTextColor = '#022c22';
  } else if (atkLvl === 'hisshi' || atkLvl === 'mate') {
    const grad = ctx.createLinearGradient(rowX, rowsTop, rowX + rowW, rowsTop);
    grad.addColorStop(0, '#fef3c7');
    grad.addColorStop(1, '#d1fae5');
    atkBg = grad;
    atkBorder = '#f59e0b';
    atkPillBg = '#d97706';
    atkPillText = '#fffbeb';
    atkTextColor = '#451a03';
  } else if (atkLvl === 'checkmated') {
    const grad = ctx.createLinearGradient(rowX, rowsTop, rowX + rowW, rowsTop);
    grad.addColorStop(0, '#fde68a');
    grad.addColorStop(1, '#fef9c3');
    atkBg = grad;
    atkBorder = '#d97706';
    atkPillBg = '#b45309';
    atkPillText = '#fffbeb';
    atkTextColor = '#451a03';
  }

  drawRoundedRect(ctx, rowX, rowsTop, rowW, rowH, 6);
  ctx.fillStyle = atkBg;
  ctx.fill();
  ctx.strokeStyle = atkBorder;
  ctx.lineWidth = atkLvl === 'safe' ? 1.1 : 1.7;
  ctx.stroke();

  const pillW = 24;
  const pillH = Math.max(16, Math.min(22, rowH - 5));
  drawRoundedRect(ctx, rowX + 4, rowsTop + (rowH - pillH) / 2, pillW, pillH, 4);
  ctx.fillStyle = atkPillBg;
  ctx.fill();
  ctx.font = `900 12px ${THEME.fontUi}`;
  ctx.fillStyle = atkPillText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('攻', rowX + 4 + pillW / 2, rowsTop + rowH / 2 + 0.5);

  ctx.textAlign = 'left';
  ctx.font = `800 ${isPortrait ? 13.5 : 13}px ${THEME.fontSerif}`;
  ctx.fillStyle = atkTextColor;
  ctx.fillText(
    display.attack.text,
    rowX + 4 + pillW + 6,
    rowsTop + rowH / 2 + 0.5,
    Math.max(40, rowW - pillW - 14),
  );

  // --- ROW 2: 守 (Defense — Orange / Red) ---
  const row2Y = rowsTop + rowH + rowGap;
  let defBg = '#f3ebd8';
  let defBorder = '#d6c7ad';
  let defPillBg = '#84725b';
  let defPillText = '#faf4e8';
  let defTextColor = '#5c4b37';

  if (defLvl === 'nitesuki') {
    defBg = '#fffbeb';
    defBorder = '#fcd34d';
    defPillBg = '#f59e0b';
    defPillText = '#fffbeb';
    defTextColor = '#78350f';
  } else if (defLvl === 'hisshi_chance') {
    defBg = '#fef3c7';
    defBorder = '#f59e0b';
    defPillBg = '#d97706';
    defPillText = '#ffffff';
    defTextColor = '#78350f';
  } else if (defLvl === 'check') {
    defBg = '#fff7ed';
    defBorder = '#fb923c';
    defPillBg = '#ea580c';
    defPillText = '#ffffff';
    defTextColor = '#7c2d12';
  } else if (defLvl === 'tsumero') {
    defBg = '#ffedd5';
    defBorder = '#f97316';
    defPillBg = '#ea580c';
    defPillText = '#ffffff';
    defTextColor = '#431407';
  } else if (defLvl === 'hisshi' || defLvl === 'mate') {
    defBg = '#fee2e2';
    defBorder = '#ef4444';
    defPillBg = '#dc2626';
    defPillText = '#ffffff';
    defTextColor = '#7f1d1d';
  } else if (defLvl === 'checkmated') {
    defBg = '#fecaca';
    defBorder = '#b91c1c';
    defPillBg = '#991b1b';
    defPillText = '#ffffff';
    defTextColor = '#450a0a';
  }

  drawRoundedRect(ctx, rowX, row2Y, rowW, rowH, 6);
  ctx.fillStyle = defBg;
  ctx.fill();
  ctx.strokeStyle = defBorder;
  ctx.lineWidth = defLvl === 'safe' ? 1.1 : 1.7;
  ctx.stroke();

  drawRoundedRect(ctx, rowX + 4, row2Y + (rowH - pillH) / 2, pillW, pillH, 4);
  ctx.fillStyle = defPillBg;
  ctx.fill();
  ctx.font = `900 12px ${THEME.fontUi}`;
  ctx.fillStyle = defPillText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('守', rowX + 4 + pillW / 2, row2Y + rowH / 2 + 0.5);

  ctx.textAlign = 'left';
  ctx.font = `800 ${isPortrait ? 13.5 : 13}px ${THEME.fontSerif}`;
  ctx.fillStyle = defTextColor;
  ctx.fillText(
    display.defense.text,
    rowX + 4 + pillW + 6,
    row2Y + rowH / 2 + 0.5,
    Math.max(40, rowW - pillW - 14),
  );

  ctx.restore();
}

function drawCalloutBanner(
  ctx: CanvasRenderingContext2D,
  layout: BoardLayout,
  c: CalloutBanner,
) {
  const {boardRect} = layout;
  const isTopNotice = c.placement === 'top' && !c.isEndBanner;
  const p = Math.min(1, c.elapsed / Math.max(0.05, c.duration));
  let alpha = 1;
  let scale = 1;
  let yOffset = 0;

  if (c.isEndBanner) {
    // Graceful entrance, serene hold, and soft cubic fade-out (never snaps away)
    if (p < 0.14) {
      const t = p / 0.14;
      const eased = 1 - Math.pow(1 - t, 3);
      alpha = eased;
      scale = 0.9 + 0.1 * eased;
      yOffset = (1 - eased) * 8;
    } else if (p > 0.62) {
      const t = (p - 0.62) / 0.38;
      const eased = 1 - Math.pow(t, 2.2);
      alpha = Math.max(0, eased);
      yOffset = -t * 6;
    }
  } else if (isTopNotice) {
    // Readable ~2.8s upper-rim notice: gentle 10% fade-in, long 70% steady read window, soft 20% fade-out
    if (p < 0.1) {
      const t = p / 0.1;
      const eased = 1 - Math.pow(1 - t, 3);
      alpha = eased;
      scale = 0.95 + 0.05 * eased;
      yOffset = (1 - eased) * -8;
    } else if (p > 0.8) {
      const t = (p - 0.8) / 0.2;
      alpha = Math.max(0, 1 - Math.pow(t, 1.8));
      yOffset = -t * 6;
    }
  } else {
    if (p < 0.18) alpha = p / 0.18;
    else if (p > 0.72) alpha = Math.max(0, (1 - p) / 0.28);
    scale = p < 0.18 ? 0.85 + 0.15 * (p / 0.18) : 1;
  }

  const cx = boardRect.x + boardRect.w / 2;
  const cy = isTopNotice
    ? boardRect.y + Math.max(50, boardRect.h * 0.115) + yOffset
    : boardRect.y + boardRect.h * 0.48 + yOffset;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const titleFontSize = isTopNotice ? 22 : c.isEndBanner ? 30 : 32;
  const subFontSize = isTopNotice ? 14.5 : 14;
  ctx.font = `900 ${titleFontSize}px ${THEME.fontSerif}`;
  const titleW = ctx.measureText(c.text).width;
  let subW = 0;
  if (c.subtext) {
    ctx.font = `700 ${subFontSize}px ${THEME.fontUi}`;
    subW = ctx.measureText(c.subtext).width;
  }

  const w = Math.min(
    boardRect.w * 0.92,
    Math.max(
      isTopNotice ? 300 : c.isEndBanner ? 310 : 270,
      Math.max(titleW, subW) + (isTopNotice ? 56 : 64),
    ),
  );
  const h = c.subtext
    ? isTopNotice
      ? 76
      : c.isEndBanner
        ? 98
        : 90
    : isTopNotice
      ? 52
      : 68;

  ctx.save();
  if (c.isEndBanner) {
    ctx.shadowColor = 'rgba(20, 12, 6, 0.32)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
  }
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 10);
  ctx.fillStyle =
    c.tone === 'emerald' || c.tone === 'topChanceEmerald'
      ? 'rgba(236, 253, 245, 0.96)'
      : c.tone === 'topChanceGold' || c.tone === 'goldDouble'
        ? 'rgba(255, 251, 235, 0.97)'
        : c.tone === 'bottomDangerRed'
          ? 'rgba(254, 242, 242, 0.97)'
          : c.tone === 'bottomDangerOrange' || c.tone === 'amberRed'
            ? 'rgba(255, 247, 237, 0.96)'
            : c.tone === 'roseCrimson'
              ? 'rgba(253, 242, 248, 0.97)'
              : 'rgba(247, 241, 227, 0.96)';
  ctx.fill();
  ctx.restore();

  const strokeColor =
    c.tone === 'vermilion' || c.tone === 'bottomDangerRed'
      ? '#DC2626'
      : c.tone === 'bottomDangerOrange'
        ? '#EA580C'
        : c.tone === 'topChanceGold'
          ? '#D97706'
          : c.tone === 'topChanceEmerald' || c.tone === 'emerald'
            ? '#059669'
            : c.tone === 'roseCrimson'
              ? '#9F1239'
              : c.tone === 'goldDouble' || c.tone === 'gold'
                ? '#B45309'
                : c.tone === 'amberRed'
                  ? '#C2410C'
                  : THEME.sumiInk;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 3.5;
  drawRoundedRect(ctx, -w / 2, -h / 2, w, h, 10);
  ctx.stroke();

  if (c.isEndBanner || c.tone === 'roseCrimson' || c.tone === 'goldDouble') {
    // Inner traditional washi hairline border for match conclusion, 必至, and 詰めろ逃れの詰めろ plaques
    ctx.strokeStyle =
      c.tone === 'goldDouble'
        ? 'rgba(234, 179, 8, 0.78)'
        : c.tone === 'roseCrimson'
          ? 'rgba(225, 29, 72, 0.45)'
          : c.tone === 'gold'
            ? 'rgba(180, 120, 24, 0.45)'
            : c.tone === 'vermilion'
              ? 'rgba(186, 43, 32, 0.35)'
              : 'rgba(92, 68, 48, 0.35)';
    ctx.lineWidth = c.tone === 'goldDouble' ? 1.6 : 1.2;
    drawRoundedRect(ctx, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 7);
    ctx.stroke();
  }

  ctx.font = `900 ${titleFontSize}px ${THEME.fontSerif}`;
  ctx.fillStyle =
    c.tone === 'vermilion' || c.tone === 'bottomDangerRed'
      ? '#991B1B'
      : c.tone === 'bottomDangerOrange' || c.tone === 'amberRed'
        ? '#9A3412'
        : c.tone === 'topChanceGold' || c.tone === 'goldDouble' || c.tone === 'gold'
          ? '#92400E'
          : c.tone === 'topChanceEmerald' || c.tone === 'emerald'
            ? '#065F46'
            : c.tone === 'roseCrimson'
              ? '#881337'
              : THEME.sumiInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.text, 0, c.subtext ? (isTopNotice ? -13 : -12) : 2, w - 32);

  if (c.subtext) {
    ctx.font = `700 ${subFontSize}px ${THEME.fontUi}`;
    ctx.fillStyle =
      c.tone === 'emerald' || c.tone === 'topChanceEmerald' || c.tone === 'topChanceGold'
        ? '#064E3B'
        : c.tone === 'roseCrimson'
          ? '#6B1030'
          : c.tone === 'goldDouble' || c.tone === 'gold'
            ? '#78350F'
            : c.tone === 'amberRed' || c.tone === 'bottomDangerOrange'
              ? '#7C2D12'
              : c.tone === 'vermilion' || c.tone === 'bottomDangerRed'
                ? '#7F1D1D'
                : THEME.sumiSoft;
    ctx.fillText(c.subtext, 0, isTopNotice ? 17 : 24, w - 32);
  }
  ctx.restore();
}
