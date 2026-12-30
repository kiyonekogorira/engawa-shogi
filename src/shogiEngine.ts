/**
 * Official Japanese Shogi Rules Engine (日本将棋連盟公式ルール準拠)
 *
 * Canonical board coordinates:
 * - row 0..8: Rank 一 (0) at top to Rank 九 (8) at bottom
 * - col 0..8: File ９ (0) at left to File １ (8) at right
 * - SENTE (先手, ▲) starts at rows 6..8 and advances UP (row decreasing toward 0).
 * - GOTE  (後手, △) starts at rows 0..2 and advances DOWN (row increasing toward 8).
 */

export type Side = 'SENTE' | 'GOTE';

export type BasePieceType = 'K' | 'R' | 'B' | 'G' | 'S' | 'N' | 'L' | 'P';
export type HandPieceType = Exclude<BasePieceType, 'K'>;

export interface Piece {
  type: BasePieceType;
  side: Side;
  promoted: boolean;
}

export type Board = (Piece | null)[][];

export type Hands = Record<Side, Record<HandPieceType, number>>;

export interface ShogiMove {
  isDrop: boolean;
  fromRow?: number;
  fromCol?: number;
  toRow: number;
  toCol: number;
  pieceType: BasePieceType;
  promote: boolean;
  /** True if promotion was an optional choice for this move (used for official Kifu formatting). */
  couldPromote?: boolean;
  captured?: Piece | null;
}

export type ProposalCategory =
  | 'endgame_close'
  | 'breakthrough'
  | 'trap_major'
  | 'defend_intercept'
  | 'fortify_link'
  | 'activate_support'
  | 'nyugyoku_push';

export type ProposalSeeRisk = 'none' | 'mild_sac' | 'heavy_loss';

export interface ProposalRiskSignals {
  /** Prospective material exchange risk tier evaluated before the move is played. */
  seeRisk: ProposalSeeRisk;
  /** Raw SEE value for internal King arbitration only (never shown directly to players). */
  seeValue: number;
  /** True when a friendly piece loses its defender or an enemy slider ray opens toward own King/piece. */
  discoveredHangRisk: boolean;
  /** Prospective Japanese risk phrases (e.g. '金の紐が外れそう', '飛の利きが通りそう'). */
  hangRiskNotesJa: string[];
  /** True when moving/dropping onto the destination blocks an active friendly major-piece ray. */
  selfBlockRisk: boolean;
  /** True when the self-block serves a genuine defensive, interposition, check-evasion, or castle step. */
  selfBlockConstructive: boolean;
  /** Short glyphs of blocked friendly major pieces (e.g. ['飛']). */
  blockedMajorGlyphs: string[];
  /** True when this candidate is a mild tactical sacrifice (e.g. 叩き, 垂れ歩, 割り打ち, check, fork). */
  isTacticalSac?: boolean;
}

export interface AdoptedProposalInfo {
  moveKey: string;
  category: ProposalCategory;
  /** All genuine cooperation categories that fired on this move (for 一石二鳥). */
  categories: ProposalCategory[];
  /** Concise Japanese category label (e.g. '大駒封じ', '突破の足場', '囲い・連結'). */
  label: string;
  /** Exact short Japanese piece glyph for the proposer (玉/飛/龍/角/馬/金/銀/桂/香/歩/と/杏/圭/全). */
  proposerLabel: string;
  /** Deduplicated short Japanese glyphs of cooperating partner pieces (up to 3). */
  partnerLabels: string[];
  /** Concise Japanese cooperation description (ZERO numeric scores). */
  reasonJa: string;
  /** Normalized arbitration score used for Top-K ranking and ordering. */
  score: number;
  /** True when the chosen move was forced by a tactical emergency/mate/book without an active autonomous proposal. */
  isTacticalFallback?: boolean;
  /** Count of distinct categories that genuinely fired on this move. */
  multiCount: number;
  /** Optional Shogi file numbers (1..9) involved. */
  files?: number[];
  /** Matched maxim IDs from single-source `pieceMaxims.ts` dictionary. */
  matchedMaximIds?: string[];
  /** Matched Japanese maxim titles from `pieceMaxims.ts` (ZERO numeric scores). */
  matchedMaximTitlesJa?: string[];
  /** Resolved weight multiplier from user's Piece Maxim settings (internal King arbitration only). */
  maximWeightMultiplier?: number;
  /** ユーザーが設定した注意（risk）系格言の重み倍率（有効な注意格言が一致した場合のみ付与、内部判定用） */
  maximRiskWeightMultiplier?: number;
  /** フェーズ5 (R5-4): 駒の自立モード専用。選ばれた手以外の惜しかった次善手と見送り理由（数値なし1行）。 */
  altCandidateNoteJa?: string;
  /** True when all matched maxims on this proposal were explicitly disabled by the user. */
  allMatchedMaximsDisabled?: boolean;
  /** Prospective pre-move risk signals computed before the move is played. */
  riskSignals?: ProposalRiskSignals;
  /** Concise prospective Japanese risk note (ZERO numeric scores). */
  riskNoteJa?: string;
  /** Whether the King's multi-ply reading validated a risky/sacrifice candidate. */
  readingHolds?: boolean;
  /** Exact AI thinking mode that produced this move ('king_commander' | 'piece_autonomy' | 'holistic'). */
  thinkingMode?: 'holistic' | 'king_commander' | 'piece_autonomy';
}

export interface KifuEntry {
  moveNumber: number;
  side: Side;
  notation: string;
  move: ShogiMove;
  /** Exact side whose AI resignation was waived for continuation ('SENTE' | 'GOTE'). */
  waivedResignSide?: Side;
  /** Optional soft note recorded when an AI resignation was waived for continuation (e.g. '投了見送り'). */
  waivedResignNote?: string;
  /** Optional actual adopted piece-cooperation proposal that produced this move (king_commander mode). */
  adoptedProposal?: AdoptedProposalInfo;
}

/**
 * Formats a subject-explicit Japanese waive note (e.g. '▲投了見送り' / '△投了見送り'),
 * remaining compatible with legacy entries that only stored `waivedResignNote`.
 */
export function formatWaivedResignLabel(entry: KifuEntry): string | null {
  if (!entry.waivedResignNote && !entry.waivedResignSide) return null;
  const base = entry.waivedResignNote ?? '投了見送り';
  if (base.startsWith('▲') || base.startsWith('△')) {
    return base;
  }
  const targetSide = entry.waivedResignSide ?? null;
  if (targetSide) {
    return `${targetSide === 'SENTE' ? '▲' : '△'}${base}`;
  }
  return base;
}

export interface PositionRecord {
  posKey: string;
  /** The side that delivered check on the move resulting in this position, or null. */
  checker: Side | null;
}

export type GameResolution =
  | {type: 'ONGOING'}
  | {
      type: 'WIN';
      winner: Side;
      reason:
        | 'CHECKMATE'
        | 'RESIGN'
        | 'TIMEOUT'
        | 'NYUGYOKU'
        | 'PERPETUAL_CHECK_FOUL';
    }
  | {
      type: 'DRAW';
      reason: 'SENNICHITE';
    };

export interface ShogiState {
  board: Board;
  hands: Hands;
  turn: Side;
  moveCount: number;
  lastMove: ShogiMove | null;
  kifu: KifuEntry[];
  history: PositionRecord[];
  resolution: GameResolution;
}

export interface NyugyokuStatus {
  eligible: boolean;
  kingInZone: boolean;
  notInCheck: boolean;
  piecesInZone: number;
  points: number;
  requiredPoints: number;
}

export const HAND_ORDER: HandPieceType[] = ['R', 'B', 'G', 'S', 'N', 'L', 'P'];

export const FULLWIDTH_FILES = ['９', '８', '７', '６', '５', '４', '３', '２', '１'];
export const KANJI_RANKS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

export const PIECE_KANJI: Record<
  BasePieceType,
  {unpromoted: string; promoted: string; name: string; promotedName: string}
> = {
  K: {unpromoted: '玉', promoted: '玉', name: '玉将', promotedName: '玉将'},
  R: {unpromoted: '飛', promoted: '龍', name: '飛車', promotedName: '龍王'},
  B: {unpromoted: '角', promoted: '馬', name: '角行', promotedName: '龍馬'},
  G: {unpromoted: '金', promoted: '金', name: '金将', promotedName: '金将'},
  S: {unpromoted: '銀', promoted: '全', name: '銀将', promotedName: '成銀'},
  N: {unpromoted: '桂', promoted: '圭', name: '桂馬', promotedName: '成桂'},
  L: {unpromoted: '香', promoted: '杏', name: '香車', promotedName: '成香'},
  P: {unpromoted: '歩', promoted: 'と', name: '歩兵', promotedName: 'と金'},
};

/** Relative scale for authentic Shogi koma size hierarchy. */
export const PIECE_SIZE_SCALE: Record<BasePieceType, number> = {
  K: 1.0,
  R: 0.98,
  B: 0.98,
  G: 0.94,
  S: 0.94,
  N: 0.9,
  L: 0.9,
  P: 0.85,
};

export function oppositeSide(side: Side): Side {
  return side === 'SENTE' ? 'GOTE' : 'SENTE';
}

/**
 * Canonical move key shared by AI, Attack Assist, and Defense Assist.
 */
export function getMoveKey(move: ShogiMove): string {
  if (move.isDrop) {
    return `D:${move.pieceType}:${move.toRow},${move.toCol}`;
  }
  return `M:${move.fromRow},${move.fromCol}:${move.toRow},${move.toCol}:${move.promote ? 1 : 0}`;
}

/**
 * Prunes senseless unpromoted Rook (`飛`), Bishop (`角`), and Pawn (`歩`) moves whenever
 * the exact same `(fromRow, fromCol) -> (toRow, toCol)` with `promote: true` is also present.
 * Promoted R/B/P (`龍`・`馬`・`と`) are strict movement supersets in Shogi.
 * Preserves unpromoted Silver (`銀`), Knight (`桂`), and Lance (`香`) options intact.
 */
export function filterSensibleMoves(moves: ShogiMove[]): ShogiMove[] {
  if (moves.length <= 1) return moves;

  let hasSupersetPromo = false;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (
      !m.isDrop &&
      m.promote &&
      (m.pieceType === 'R' || m.pieceType === 'B' || m.pieceType === 'P')
    ) {
      hasSupersetPromo = true;
      break;
    }
  }
  if (!hasSupersetPromo) return moves;

  const promotedKeys = new Set<string>();
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (
      !m.isDrop &&
      m.promote &&
      (m.pieceType === 'R' || m.pieceType === 'B' || m.pieceType === 'P')
    ) {
      promotedKeys.add(
        `${m.fromRow},${m.fromCol}:${m.toRow},${m.toCol}:${m.pieceType}`,
      );
    }
  }

  return moves.filter((m) => {
    if (
      !m.isDrop &&
      !m.promote &&
      (m.pieceType === 'R' || m.pieceType === 'B' || m.pieceType === 'P')
    ) {
      const key = `${m.fromRow},${m.fromCol}:${m.toRow},${m.toCol}:${m.pieceType}`;
      if (promotedKeys.has(key)) {
        return false;
      }
    }
    return true;
  });
}

// ============================================================================
// UNIFIED STANDARD SHOGI PIECE VALUES (BOARD vs HAND) & ZERO-GC SEE
// ============================================================================

/**
 * Unified standard Shogi unpromoted board piece values (single source of truth).
 * King is 0 in material eval (infinite in mate).
 */
export const BOARD_PIECE_VALUE: Record<BasePieceType, number> = {
  P: 100,
  L: 330,
  N: 380,
  S: 520,
  G: 600,
  B: 850,
  R: 1000,
  K: 0,
};

/**
 * Unified standard Shogi promoted board piece values (single source of truth).
 * DRAGON (1320) > HORSE (1150), TOKIN (620) > GOLD (600) on board while demoting to PAWN (115) in hand.
 */
export const PROMOTED_PIECE_VALUE: Record<BasePieceType, number> = {
  P: 620,
  L: 580,
  N: 590,
  S: 600,
  G: 600,
  B: 1150,
  R: 1320,
  K: 0,
};

/**
 * Unified standard Shogi hand piece values (drop flexibility premium over board value).
 * Capturing any piece yields its unpromoted base piece in hand.
 */
export const HAND_PIECE_VALUE: Record<BasePieceType, number> = {
  P: 115,
  L: 360,
  N: 420,
  S: 570,
  G: 650,
  B: 940,
  R: 1100,
  K: 0,
};

/** Sentinel SEE value for King so King is always ordered last and terminates exchanges. */
export const KING_SEE_SENTINEL = 30000;

/**
 * Returns the board value of a piece (0 for King).
 */
export function getBoardValue(
  type: BasePieceType,
  promoted = false,
): number {
  return promoted ? PROMOTED_PIECE_VALUE[type] : BOARD_PIECE_VALUE[type];
}

/**
 * Returns the hand value of a piece (base unpromoted drop value; 0 for King).
 */
export function getHandValue(type: BasePieceType): number {
  return HAND_PIECE_VALUE[type];
}

/**
 * Exact Shogi zero-sum material swing when capturing `type` (promoted or unpromoted) off the board:
 *   `captureValue(target) = boardValue(target) + handValue(unpromote(target))`.
 * Examples (matching `evalAfter - evalBefore` identically):
 *   - Pawn (100) -> 100 + 115 = 215
 *   - Tokin (+P, 620) -> 620 + 115 = 735
 *   - Gold (600) -> 600 + 650 = 1250
 *   - Silver (520) -> 520 + 570 = 1090
 *   - Bishop (850) -> 850 + 940 = 1790
 *   - Rook (1000) -> 1000 + 1100 = 2100
 *   - Tokin x Gold = 1250 - 735 = +515; Gold x Tokin = 735 - 1250 = -515.
 */
export function getCaptureValue(
  type: BasePieceType,
  promoted = false,
): number {
  if (type === 'K') return KING_SEE_SENTINEL;
  return getBoardValue(type, promoted) + getHandValue(type);
}

/**
 * Legacy-compatible alias returning the exact Shogi captureValue (`boardValue + handValue(base)`).
 */
export function getSeePieceValue(
  type: BasePieceType,
  promoted: boolean,
): number {
  return getCaptureValue(type, promoted);
}

/**
 * Computes close-range mating & invasion power held on a side's Komadai.
 */
export function computeHandClosePower(hand: Hands[Side]): number {
  return (
    hand.G * 2.0 +
    hand.S * 1.4 +
    hand.N * 0.9 +
    hand.R * 2.4 +
    hand.B * 1.9 +
    hand.L * 0.6 +
    hand.P * 0.25
  );
}

const SHARED_SEE_USED = new Uint8Array(81);
const SHARED_SEE_GAINS = new Int32Array(24);

/**
 * Finds the cheapest unused piece of `attackerSide` currently attacking `(targetR, targetC)`.
 * Returns packed `(value << 7) | squareIndex`, or `-1` if no attacker exists.
 */
export function findCheapestAttackerPacked(
  board: Board,
  targetR: number,
  targetC: number,
  attackerSide: Side,
  usedMask: Uint8Array | null,
): number {
  const backDir = attackerSide === 'SENTE' ? 1 : -1;
  const pawnCapVal = getCaptureValue('P', false);
  const lanceCapVal = getCaptureValue('L', false);
  const knightCapVal = getCaptureValue('N', false);
  let bestVal = 1000000;
  let bestSq = -1;

  // 1. Unpromoted Pawn (cheapest captureValue = 215 -> immediate return)
  const pr = targetR + backDir;
  if (inBounds(pr, targetC)) {
    const sqIdx = pr * 9 + targetC;
    if (!usedMask || usedMask[sqIdx] === 0) {
      const p = board[pr][targetC];
      if (p && p.side === attackerSide && !p.promoted && p.type === 'P') {
        return (pawnCapVal << 7) | sqIdx;
      }
    }
  }

  // 2. Unpromoted Knight (captureValue = 800; Tokin = 735 & Lance = 690 are cheaper!)
  const nr = targetR + 2 * backDir;
  if (inBounds(nr, targetC - 1)) {
    const sqIdx = nr * 9 + (targetC - 1);
    if (!usedMask || usedMask[sqIdx] === 0) {
      const p = board[nr][targetC - 1];
      if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
        if (knightCapVal < bestVal) {
          bestVal = knightCapVal;
          bestSq = sqIdx;
        }
      }
    }
  }
  if (inBounds(nr, targetC + 1)) {
    const sqIdx = nr * 9 + (targetC + 1);
    if (!usedMask || usedMask[sqIdx] === 0) {
      const p = board[nr][targetC + 1];
      if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
        if (knightCapVal < bestVal) {
          bestVal = knightCapVal;
          bestSq = sqIdx;
        }
      }
    }
  }

  // 3. Adjacent 8 squares (sorted by exact captureValue so Tokin (735) < Silver (1090) < Gold (1250) < King)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc)) continue;
      const sqIdx = rr * 9 + cc;
      if (usedMask && usedMask[sqIdx] !== 0) continue;
      const p = board[rr][cc];
      if (!p || p.side !== attackerSide) continue;

      const fdr = -dr * backDir;
      const isOrtho = dr === 0 || dc === 0;
      const isDiag = !isOrtho;

      let canHit = false;
      if (p.type === 'K') {
        canHit = true;
      } else if (p.promoted) {
        if (p.type === 'R') canHit = isDiag;
        else if (p.type === 'B') canHit = isOrtho;
        else canHit = !(fdr === 1 && isDiag);
      } else {
        if (p.type === 'G') canHit = !(fdr === 1 && isDiag);
        else if (p.type === 'S') canHit = fdr === -1 || (fdr === 1 && isDiag);
      }

      if (canHit) {
        const val = getCaptureValue(p.type, p.promoted);
        if (val < bestVal) {
          bestVal = val;
          bestSq = sqIdx;
        }
      }
    }
  }

  // 4. Orthogonal sliding rays: Lance (690), Rook (2100), Dragon (2420)
  for (let d = 0; d < 4; d++) {
    const dr = ORTHO_DIRS[d][0];
    const dc = ORTHO_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const sqIdx = rr * 9 + cc;
      if (!usedMask || usedMask[sqIdx] === 0) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === attackerSide) {
            if (p.type === 'R') {
              const val = getCaptureValue('R', p.promoted);
              if (val < bestVal) {
                bestVal = val;
                bestSq = sqIdx;
              }
            } else if (
              !p.promoted &&
              p.type === 'L' &&
              dr === backDir &&
              dc === 0
            ) {
              if (lanceCapVal < bestVal) {
                bestVal = lanceCapVal;
                bestSq = sqIdx;
              }
            }
          }
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  // 5. Diagonal sliding rays: Bishop (1790), Horse (2090)
  for (let d = 0; d < 4; d++) {
    const dr = DIAG_DIRS[d][0];
    const dc = DIAG_DIRS[d][1];
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const sqIdx = rr * 9 + cc;
      if (!usedMask || usedMask[sqIdx] === 0) {
        const p = board[rr][cc];
        if (p) {
          if (p.side === attackerSide && p.type === 'B') {
            const val = getCaptureValue('B', p.promoted);
            if (val < bestVal) {
              bestVal = val;
              bestSq = sqIdx;
            }
          }
          break;
        }
      }
      rr += dr;
      cc += dc;
    }
  }

  return bestSq < 0 ? -1 : (bestVal << 7) | bestSq;
}

/**
 * Exact Shogi Static Exchange Evaluation (SEE — 静的交換評価) with demotion math & x-ray battery support.
 * Returns the exact zero-sum material swing (`evalAfter - evalBefore`) using:
 *   `captureValue(target) = boardValue(target) + handValue(unpromote(target))`.
 * When `isPromotionMove` is true, adds `boardValue(promoted) - boardValue(unpromoted)` to the
 * capturer's gain and updates the standing piece to its promoted `captureValue` for recapture cost.
 */
export function evaluateSquareExchange(
  board: Board,
  row: number,
  col: number,
  moverSide: Side,
  movingPieceType: BasePieceType,
  movingPromoted = false,
  fromRow?: number,
  fromCol?: number,
  isPromotionMove = false,
): number {
  const initialTarget = board[row]?.[col];
  const capturedVal =
    initialTarget && initialTarget.side !== moverSide
      ? getCaptureValue(initialTarget.type, initialTarget.promoted)
      : 0;

  const beforeBoardVal = getBoardValue(
    movingPieceType,
    isPromotionMove ? false : movingPromoted,
  );
  const afterBoardVal = getBoardValue(
    movingPieceType,
    isPromotionMove ? true : movingPromoted,
  );
  const promoGain = isPromotionMove
    ? Math.max(0, afterBoardVal - beforeBoardVal)
    : 0;

  SHARED_SEE_USED.fill(0);
  if (fromRow !== undefined && fromCol !== undefined) {
    SHARED_SEE_USED[fromRow * 9 + fromCol] = 1;
  }

  let depth = 0;
  SHARED_SEE_GAINS[depth++] = capturedVal + promoGain;

  let pieceOnSquareVal = getCaptureValue(
    movingPieceType,
    isPromotionMove ? true : movingPromoted,
  );
  let sideToCapture = oppositeSide(moverSide);

  while (depth < 22) {
    const packed = findCheapestAttackerPacked(
      board,
      row,
      col,
      sideToCapture,
      SHARED_SEE_USED,
    );
    if (packed < 0) break;

    const attackerVal = packed >> 7;
    const attackerSq = packed & 127;
    SHARED_SEE_USED[attackerSq] = 1;

    SHARED_SEE_GAINS[depth] = pieceOnSquareVal - SHARED_SEE_GAINS[depth - 1];
    depth += 1;

    if (pieceOnSquareVal >= KING_SEE_SENTINEL) break;
    pieceOnSquareVal = attackerVal;
    sideToCapture = oppositeSide(sideToCapture);
  }

  for (let d = depth - 1; d > 0; d--) {
    SHARED_SEE_GAINS[d - 1] = -Math.max(
      -SHARED_SEE_GAINS[d - 1],
      SHARED_SEE_GAINS[d],
    );
  }

  return SHARED_SEE_GAINS[0];
}

export function evaluateMoveSEE(
  board: Board,
  move: ShogiMove,
  moverSide: Side,
): number {
  if (move.isDrop) {
    return evaluateSquareExchange(
      board,
      move.toRow,
      move.toCol,
      moverSide,
      move.pieceType,
      false,
      undefined,
      undefined,
      false,
    );
  }
  const fromPiece =
    move.fromRow !== undefined && move.fromCol !== undefined
      ? board[move.fromRow]?.[move.fromCol]
      : null;
  const alreadyPromoted = Boolean(fromPiece?.promoted);
  const isPromotionMove = Boolean(!alreadyPromoted && move.promote);
  const promotedAfter = alreadyPromoted || move.promote;
  return evaluateSquareExchange(
    board,
    move.toRow,
    move.toCol,
    moverSide,
    move.pieceType,
    promotedAfter,
    move.fromRow,
    move.fromCol,
    isPromotionMove,
  );
}

/**
 * Evaluates whether an existing standing piece at `(row, col)` is hanging (en prise).
 * Returns the net material (>= 0) the opponent wins by initiating a capture on `(row, col)` now.
 */
export function evaluateStandingPieceVulnerability(
  board: Board,
  row: number,
  col: number,
  preFirstPacked?: number,
): number {
  const piece = board[row]?.[col];
  if (!piece || piece.type === 'K') return 0;

  const opp = oppositeSide(piece.side);
  const firstPacked =
    preFirstPacked !== undefined
      ? preFirstPacked
      : findCheapestAttackerPacked(board, row, col, opp, null);
  if (firstPacked < 0) return 0;

  SHARED_SEE_USED.fill(0);
  const firstVal = firstPacked >> 7;
  const firstSq = firstPacked & 127;
  SHARED_SEE_USED[firstSq] = 1;

  let depth = 0;
  SHARED_SEE_GAINS[depth++] = getCaptureValue(piece.type, piece.promoted);

  let pieceOnSquareVal = firstVal;
  let sideToCapture: Side = piece.side;

  while (depth < 22) {
    const packed = findCheapestAttackerPacked(
      board,
      row,
      col,
      sideToCapture,
      SHARED_SEE_USED,
    );
    if (packed < 0) break;

    const attackerVal = packed >> 7;
    const attackerSq = packed & 127;
    SHARED_SEE_USED[attackerSq] = 1;

    SHARED_SEE_GAINS[depth] = pieceOnSquareVal - SHARED_SEE_GAINS[depth - 1];
    depth += 1;

    if (pieceOnSquareVal >= KING_SEE_SENTINEL) break;
    pieceOnSquareVal = attackerVal;
    sideToCapture = oppositeSide(sideToCapture);
  }

  for (let d = depth - 1; d > 0; d--) {
    SHARED_SEE_GAINS[d - 1] = -Math.max(
      -SHARED_SEE_GAINS[d - 1],
      SHARED_SEE_GAINS[d],
    );
  }

  return SHARED_SEE_GAINS[0] > 0 ? SHARED_SEE_GAINS[0] : 0;
}

export function createEmptyHands(): Hands {
  return {
    SENTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
    GOTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
  };
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? {...cell} : null)));
}

export function cloneHands(hands: Hands): Hands {
  return {
    SENTE: {...hands.SENTE},
    GOTE: {...hands.GOTE},
  };
}

export function cloneState(state: ShogiState): ShogiState {
  return {
    board: cloneBoard(state.board),
    hands: cloneHands(state.hands),
    turn: state.turn,
    moveCount: state.moveCount,
    lastMove: state.lastMove ? {...state.lastMove} : null,
    kifu: state.kifu.map((k) => ({...k, move: {...k.move}})),
    history: state.history.map((h) => ({...h})),
    resolution: {...state.resolution},
  };
}

/**
 * Generates canonical position key for Sennichite (千日手) detection:
 * exact board placement + both hands + side to move.
 */
export function computePositionKey(
  board: Board,
  hands: Hands,
  turn: Side,
): string {
  let key = turn === 'SENTE' ? 'S|' : 'G|';
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p) {
        key += '.';
      } else {
        const ch = p.side === 'SENTE' ? p.type : p.type.toLowerCase();
        key += p.promoted ? `+${ch}` : ch;
      }
    }
  }
  key += '|';
  for (const t of HAND_ORDER) {
    key += `${hands.SENTE[t]},`;
  }
  key += '|';
  for (const t of HAND_ORDER) {
    key += `${hands.GOTE[t]},`;
  }
  return key;
}

/**
 * Standard initial 9x9 Shogi setup.
 */
export function createInitialState(): ShogiState {
  const board: Board = Array.from({length: 9}, () => Array(9).fill(null));

  const backRank: BasePieceType[] = ['L', 'N', 'S', 'G', 'K', 'G', 'S', 'N', 'L'];

  // GOTE (top, rows 0..2)
  for (let c = 0; c < 9; c++) {
    board[0][c] = {type: backRank[c], side: 'GOTE', promoted: false};
    board[2][c] = {type: 'P', side: 'GOTE', promoted: false};
  }
  board[1][1] = {type: 'R', side: 'GOTE', promoted: false}; // 8二飛
  board[1][7] = {type: 'B', side: 'GOTE', promoted: false}; // 2二角

  // SENTE (bottom, rows 6..8)
  for (let c = 0; c < 9; c++) {
    board[8][c] = {type: backRank[c], side: 'SENTE', promoted: false};
    board[6][c] = {type: 'P', side: 'SENTE', promoted: false};
  }
  board[7][1] = {type: 'B', side: 'SENTE', promoted: false}; // 8八角
  board[7][7] = {type: 'R', side: 'SENTE', promoted: false}; // 2八飛

  const hands = createEmptyHands();
  const posKey = computePositionKey(board, hands, 'SENTE');

  return {
    board,
    hands,
    turn: 'SENTE',
    moveCount: 0,
    lastMove: null,
    kifu: [],
    history: [{posKey, checker: null}],
    resolution: {type: 'ONGOING'},
  };
}

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 9 && c >= 0 && c < 9;
}

export function isInPromotionZone(row: number, side: Side): boolean {
  return side === 'SENTE' ? row <= 2 : row >= 6;
}

export function canPromotePieceType(type: BasePieceType): boolean {
  return type !== 'K' && type !== 'G';
}

export function mustPromote(
  type: BasePieceType,
  toRow: number,
  side: Side,
): boolean {
  if (type === 'P' || type === 'L') {
    return side === 'SENTE' ? toRow === 0 : toRow === 8;
  }
  if (type === 'N') {
    return side === 'SENTE' ? toRow <= 1 : toRow >= 7;
  }
  return false;
}

const GOLD_DELTAS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, 0],
];

const SILVER_DELTAS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const KING_DELTAS: [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

const ORTHO_DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const DIAG_DIRS: [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/**
 * Generates pseudo-legal board destination squares (ignoring check on own king).
 */
export function getPseudoBoardTargets(
  board: Board,
  r: number,
  c: number,
): [number, number][] {
  const piece = board[r][c];
  if (!piece) return [];
  const targets: [number, number][] = [];
  const dir = piece.side === 'SENTE' ? 1 : -1; // SENTE forward is -1*dir = -1

  const addSteps = (deltas: [number, number][]) => {
    for (const [dr, dc] of deltas) {
      const nr = r + dr * dir;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const occupant = board[nr][nc];
      if (!occupant || occupant.side !== piece.side) {
        targets.push([nr, nc]);
      }
    }
  };

  const addSlides = (dirs: [number, number][]) => {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const occupant = board[nr][nc];
        if (!occupant) {
          targets.push([nr, nc]);
        } else {
          if (occupant.side !== piece.side) {
            targets.push([nr, nc]);
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  };

  if (piece.promoted) {
    if (piece.type === 'R') {
      addSlides(ORTHO_DIRS);
      addSteps(DIAG_DIRS);
    } else if (piece.type === 'B') {
      addSlides(DIAG_DIRS);
      addSteps(ORTHO_DIRS);
    } else {
      // +S, +N, +L, +P all move like Gold
      addSteps(GOLD_DELTAS);
    }
    return targets;
  }

  switch (piece.type) {
    case 'K':
      addSteps(KING_DELTAS);
      break;
    case 'R':
      addSlides(ORTHO_DIRS);
      break;
    case 'B':
      addSlides(DIAG_DIRS);
      break;
    case 'G':
      addSteps(GOLD_DELTAS);
      break;
    case 'S':
      addSteps(SILVER_DELTAS);
      break;
    case 'N':
      addSteps([
        [-2, -1],
        [-2, 1],
      ]);
      break;
    case 'L':
      addSlides([[-1 * dir, 0]]);
      break;
    case 'P':
      addSteps([[-1, 0]]);
      break;
  }

  return targets;
}

export function findKing(board: Board, side: Side): [number, number] | null {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.type === 'K') {
        return [r, c];
      }
    }
  }
  return null;
}

/**
 * Fast, exact check detection: returns true if `side`'s king is attacked by `oppositeSide(side)`.
 */
export function isSquareAttackedBy(
  board: Board,
  targetR: number,
  targetC: number,
  attackerSide: Side,
): boolean {
  // attacker forward direction: SENTE moves row-1, so from target's perspective SENTE attacks from row+1.
  const backDir = attackerSide === 'SENTE' ? 1 : -1;

  // 1. Pawn attack (1 step behind target relative to attacker)
  const pr = targetR + backDir;
  if (inBounds(pr, targetC)) {
    const p = board[pr][targetC];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'P') {
      return true;
    }
  }

  // 2. Knight attack
  const nr = targetR + 2 * backDir;
  if (inBounds(nr, targetC - 1)) {
    const p = board[nr][targetC - 1];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
      return true;
    }
  }
  if (inBounds(nr, targetC + 1)) {
    const p = board[nr][targetC + 1];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
      return true;
    }
  }

  // 3. Adjacent 8 squares: King, Gold/Promoted-Minor, Silver, Promoted-Rook/Bishop
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== attackerSide) continue;

      // Vector from attacker (rr, cc) to target (targetR, targetC) is (-dr, -dc).
      // Normalize so forward for attacker is -1:
      const fdr = -dr * backDir; // -1 = attacker moving forward
      const isOrtho = dr === 0 || dc === 0;
      const isDiag = !isOrtho;

      if (p.type === 'K') return true;
      if (p.promoted) {
        if (p.type === 'R' && isDiag) return true;
        if (p.type === 'B' && isOrtho) return true;
        if (p.type !== 'R' && p.type !== 'B') {
          // Gold movement: forward 3, side 2, back-center 1 (not back-diag)
          if (!(fdr === 1 && isDiag)) return true;
        }
      } else {
        if (p.type === 'G') {
          if (!(fdr === 1 && isDiag)) return true;
        } else if (p.type === 'S') {
          if (fdr === -1 || (fdr === 1 && isDiag)) return true;
        }
      }
    }
  }

  // 4. Orthogonal sliding: Rook, +Rook, and Lance (from behind)
  for (const [dr, dc] of ORTHO_DIRS) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === attackerSide) {
          if (p.type === 'R') return true;
          // Lance attacks strictly forward (so attacker sits at dr === backDir, dc === 0)
          if (!p.promoted && p.type === 'L' && dr === backDir && dc === 0) {
            return true;
          }
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  // 5. Diagonal sliding: Bishop, +Bishop
  for (const [dr, dc] of DIAG_DIRS) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === attackerSide && p.type === 'B') return true;
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  return false;
}

export function isInCheck(board: Board, side: Side): boolean {
  const kingPos = findKing(board, side);
  if (!kingPos) return true;
  return isSquareAttackedBy(board, kingPos[0], kingPos[1], oppositeSide(side));
}

/**
 * Applies a move onto a cloned board + hands (fast helper for legality & AI search).
 */
// Pre-allocated immutable piece flyweights (zero heap allocation & zero shared mutation inside makeMoveInPlace)
const PIECE_FLYWEIGHTS: Record<Side, Record<BasePieceType, [Piece, Piece]>> = {
  SENTE: {
    K: [
      {type: 'K', side: 'SENTE', promoted: false},
      {type: 'K', side: 'SENTE', promoted: false},
    ],
    R: [
      {type: 'R', side: 'SENTE', promoted: false},
      {type: 'R', side: 'SENTE', promoted: true},
    ],
    B: [
      {type: 'B', side: 'SENTE', promoted: false},
      {type: 'B', side: 'SENTE', promoted: true},
    ],
    G: [
      {type: 'G', side: 'SENTE', promoted: false},
      {type: 'G', side: 'SENTE', promoted: false},
    ],
    S: [
      {type: 'S', side: 'SENTE', promoted: false},
      {type: 'S', side: 'SENTE', promoted: true},
    ],
    N: [
      {type: 'N', side: 'SENTE', promoted: false},
      {type: 'N', side: 'SENTE', promoted: true},
    ],
    L: [
      {type: 'L', side: 'SENTE', promoted: false},
      {type: 'L', side: 'SENTE', promoted: true},
    ],
    P: [
      {type: 'P', side: 'SENTE', promoted: false},
      {type: 'P', side: 'SENTE', promoted: true},
    ],
  },
  GOTE: {
    K: [
      {type: 'K', side: 'GOTE', promoted: false},
      {type: 'K', side: 'GOTE', promoted: false},
    ],
    R: [
      {type: 'R', side: 'GOTE', promoted: false},
      {type: 'R', side: 'GOTE', promoted: true},
    ],
    B: [
      {type: 'B', side: 'GOTE', promoted: false},
      {type: 'B', side: 'GOTE', promoted: true},
    ],
    G: [
      {type: 'G', side: 'GOTE', promoted: false},
      {type: 'G', side: 'GOTE', promoted: false},
    ],
    S: [
      {type: 'S', side: 'GOTE', promoted: false},
      {type: 'S', side: 'GOTE', promoted: true},
    ],
    N: [
      {type: 'N', side: 'GOTE', promoted: false},
      {type: 'N', side: 'GOTE', promoted: true},
    ],
    L: [
      {type: 'L', side: 'GOTE', promoted: false},
      {type: 'L', side: 'GOTE', promoted: true},
    ],
    P: [
      {type: 'P', side: 'GOTE', promoted: false},
      {type: 'P', side: 'GOTE', promoted: true},
    ],
  },
};

const DROP_FLYWEIGHTS: Record<Side, Record<HandPieceType, Piece>> = {
  SENTE: {
    R: PIECE_FLYWEIGHTS.SENTE.R[0],
    B: PIECE_FLYWEIGHTS.SENTE.B[0],
    G: PIECE_FLYWEIGHTS.SENTE.G[0],
    S: PIECE_FLYWEIGHTS.SENTE.S[0],
    N: PIECE_FLYWEIGHTS.SENTE.N[0],
    L: PIECE_FLYWEIGHTS.SENTE.L[0],
    P: PIECE_FLYWEIGHTS.SENTE.P[0],
  },
  GOTE: {
    R: PIECE_FLYWEIGHTS.GOTE.R[0],
    B: PIECE_FLYWEIGHTS.GOTE.B[0],
    G: PIECE_FLYWEIGHTS.GOTE.G[0],
    S: PIECE_FLYWEIGHTS.GOTE.S[0],
    N: PIECE_FLYWEIGHTS.GOTE.N[0],
    L: PIECE_FLYWEIGHTS.GOTE.L[0],
    P: PIECE_FLYWEIGHTS.GOTE.P[0],
  },
};

export interface UndoMoveRecord {
  captured: Piece | null;
  prevPiece: Piece | null;
}

/**
 * Zero-allocation in-place move application for hot synchronous search & legality checks.
 * Uses immutable piece flyweights so `Piece` objects are NEVER mutated!
 * MUST ALWAYS be paired with `unmakeMoveInPlace` on the exact same `board` and `hands`
 * before returning or yielding to the event loop!
 */
export function makeMoveInPlace(
  board: Board,
  hands: Hands,
  move: ShogiMove,
  side: Side,
): UndoMoveRecord {
  if (move.isDrop) {
    const hType = move.pieceType as HandPieceType;
    hands[side][hType] -= 1;
    board[move.toRow][move.toCol] = DROP_FLYWEIGHTS[side][hType];
    return {captured: null, prevPiece: null};
  }
  const fromR = move.fromRow!;
  const fromC = move.fromCol!;
  const moving = board[fromR][fromC]!;
  const captured = board[move.toRow][move.toCol];
  board[fromR][fromC] = null;
  board[move.toRow][move.toCol] =
    move.promote && !moving.promoted
      ? PIECE_FLYWEIGHTS[moving.side][moving.type][1]
      : moving;
  if (captured && captured.type !== 'K') {
    hands[side][captured.type as HandPieceType] += 1;
  }
  return {captured, prevPiece: moving};
}

/**
 * Exact inverse of `makeMoveInPlace`, restoring `board` and `hands` bit-for-bit.
 */
export function unmakeMoveInPlace(
  board: Board,
  hands: Hands,
  move: ShogiMove,
  side: Side,
  undo: UndoMoveRecord,
): void {
  if (move.isDrop) {
    const hType = move.pieceType as HandPieceType;
    board[move.toRow][move.toCol] = null;
    hands[side][hType] += 1;
    return;
  }
  const fromR = move.fromRow!;
  const fromC = move.fromCol!;
  board[fromR][fromC] = undo.prevPiece;
  board[move.toRow][move.toCol] = undo.captured;
  if (undo.captured && undo.captured.type !== 'K') {
    hands[side][undo.captured.type as HandPieceType] -= 1;
  }
}

/**
 * Fast zero-allocation legality test for a board move `(fromR, fromC) -> (toR, toC)`.
 * Returns `true` iff `side`'s own King is NOT attacked after moving the piece.
 */
function isBoardMoveKingSafe(
  board: Board,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number,
  side: Side,
  opp: Side,
  ownKingR: number,
  ownKingC: number,
): boolean {
  const moving = board[fromR][fromC]!;
  const captured = board[toR][toC];
  board[fromR][fromC] = null;
  board[toR][toC] = moving;
  const kr = moving.type === 'K' ? toR : ownKingR;
  const kc = moving.type === 'K' ? toC : ownKingC;
  const safe = !isSquareAttackedBy(board, kr, kc, opp);
  board[fromR][fromC] = moving;
  board[toR][toC] = captured;
  return safe;
}

/**
 * Applies a move onto a cloned board + hands (fast helper for legality & AI search).
 */
export function applyMoveRaw(
  board: Board,
  hands: Hands,
  move: ShogiMove,
  side: Side,
): {board: Board; hands: Hands; captured: Piece | null} {
  const nextBoard = cloneBoard(board);
  const nextHands = cloneHands(hands);
  let captured: Piece | null = null;

  if (move.isDrop) {
    const hType = move.pieceType as HandPieceType;
    nextHands[side][hType] = Math.max(0, nextHands[side][hType] - 1);
    nextBoard[move.toRow][move.toCol] = {
      type: move.pieceType,
      side,
      promoted: false,
    };
  } else {
    const fromR = move.fromRow!;
    const fromC = move.fromCol!;
    const moving = nextBoard[fromR][fromC]!;
    captured = nextBoard[move.toRow][move.toCol];
    nextBoard[fromR][fromC] = null;
    nextBoard[move.toRow][move.toCol] = {
      type: moving.type,
      side: moving.side,
      promoted: moving.promoted || move.promote,
    };
    if (captured && captured.type !== 'K') {
      const capType = captured.type as HandPieceType;
      nextHands[side][capType] += 1;
    }
  }

  return {board: nextBoard, hands: nextHands, captured};
}

/**
 * Checks whether a side has an unpromoted pawn on column `col` (for Nifu / 二歩 check).
 */
export function hasUnpromotedPawnInCol(
  board: Board,
  col: number,
  side: Side,
): boolean {
  for (let r = 0; r < 9; r++) {
    const p = board[r][col];
    if (p && p.side === side && p.type === 'P' && !p.promoted) {
      return true;
    }
  }
  return false;
}

/**
 * Checks if `side` has ANY legal move (used for checkmate & Uchifuzume detection).
 * Note: `checkUchifuzume` can be false when checking opponent's responses to a pawn drop
 * because a pawn drop cannot legally be countered by an illegal pawn drop anyway,
 * and skipping nested Uchifuzume checks avoids redundant recursion.
 */
export function hasAnyLegalMove(
  board: Board,
  hands: Hands,
  side: Side,
  checkUchifuzume = true,
): boolean {
  const ownKing = findKing(board, side);
  if (!ownKing) return false;
  const [kr, kc] = ownKing;
  const opp = oppositeSide(side);

  // 1. Board moves (zero-allocation in-place check)
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side) continue;
      const targets = getPseudoBoardTargets(board, r, c);
      for (let i = 0; i < targets.length; i++) {
        const tr = targets[i][0];
        const tc = targets[i][1];
        if (isBoardMoveKingSafe(board, r, c, tr, tc, side, opp, kr, kc)) {
          return true;
        }
      }
    }
  }

  // 2. Drop moves (zero-allocation in-place check)
  const oppKing = checkUchifuzume ? findKing(board, opp) : null;
  for (let hi = 0; hi < HAND_ORDER.length; hi++) {
    const hType = HAND_ORDER[hi];
    if (hands[side][hType] <= 0) continue;
    const fw = DROP_FLYWEIGHTS[side][hType];
    for (let r = 0; r < 9; r++) {
      if (mustPromote(hType, r, side)) continue;
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        if (row[c] !== null) continue;
        if (hType === 'P' && hasUnpromotedPawnInCol(board, c, side)) continue;
        row[c] = fw;
        hands[side][hType] -= 1;
        const selfSafe = !isSquareAttackedBy(board, kr, kc, opp);
        let legal = selfSafe;
        if (
          selfSafe &&
          checkUchifuzume &&
          hType === 'P' &&
          oppKing !== null &&
          isSquareAttackedBy(board, oppKing[0], oppKing[1], side)
        ) {
          if (!hasAnyLegalMove(board, hands, opp, false)) {
            legal = false;
          }
        }
        row[c] = null;
        hands[side][hType] += 1;
        if (legal) return true;
      }
    }
  }

  return false;
}

/**
 * Generates ALL strictly legal moves for `side`, enforcing:
 * - Own king safety (王手放置・自殺手禁止)
 * - Mandatory promotion on dead ranks (行き所のない駒禁止)
 * - Nifu (二歩禁止, と金筋は合法)
 * - Uchifuzume (打ち歩詰め禁止, 突き歩詰めは合法)
 */
export function getLegalMoves(
  board: Board,
  hands: Hands,
  side: Side,
): ShogiMove[] {
  const ownKing = findKing(board, side);
  if (!ownKing) return [];
  const [kr, kc] = ownKing;
  const opp = oppositeSide(side);
  const oppKing = findKing(board, opp);
  const moves: ShogiMove[] = [];

  // 1. On-board moves (zero-allocation in-place king-safety check)
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side) continue;
      const targets = getPseudoBoardTargets(board, r, c);
      for (let i = 0; i < targets.length; i++) {
        const tr = targets[i][0];
        const tc = targets[i][1];
        if (!isBoardMoveKingSafe(board, r, c, tr, tc, side, opp, kr, kc)) {
          continue;
        }
        const eligiblePromo =
          !p.promoted &&
          canPromotePieceType(p.type) &&
          (isInPromotionZone(r, side) || isInPromotionZone(tr, side));
        const forcedPromo = !p.promoted && mustPromote(p.type, tr, side);
        const captured = board[tr][tc];
        if (forcedPromo) {
          moves.push({
            isDrop: false,
            fromRow: r,
            fromCol: c,
            toRow: tr,
            toCol: tc,
            pieceType: p.type,
            promote: true,
            couldPromote: false,
            captured,
          });
        } else if (eligiblePromo) {
          moves.push({
            isDrop: false,
            fromRow: r,
            fromCol: c,
            toRow: tr,
            toCol: tc,
            pieceType: p.type,
            promote: true,
            couldPromote: true,
            captured,
          });
          moves.push({
            isDrop: false,
            fromRow: r,
            fromCol: c,
            toRow: tr,
            toCol: tc,
            pieceType: p.type,
            promote: false,
            couldPromote: true,
            captured,
          });
        } else {
          moves.push({
            isDrop: false,
            fromRow: r,
            fromCol: c,
            toRow: tr,
            toCol: tc,
            pieceType: p.type,
            promote: false,
            couldPromote: false,
            captured,
          });
        }
      }
    }
  }

  // 2. Drops (zero-allocation in-place king-safety & Uchifuzume check)
  const sideHand = hands[side];
  for (let hi = 0; hi < HAND_ORDER.length; hi++) {
    const hType = HAND_ORDER[hi];
    if (sideHand[hType] <= 0) continue;
    const fw = DROP_FLYWEIGHTS[side][hType];
    for (let r = 0; r < 9; r++) {
      if (mustPromote(hType, r, side)) continue;
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        if (row[c] !== null) continue;
        if (hType === 'P' && hasUnpromotedPawnInCol(board, c, side)) continue;

        row[c] = fw;
        sideHand[hType] -= 1;
        const selfSafe = !isSquareAttackedBy(board, kr, kc, opp);
        let legal = selfSafe;
        if (
          selfSafe &&
          hType === 'P' &&
          oppKing !== null &&
          isSquareAttackedBy(board, oppKing[0], oppKing[1], side)
        ) {
          if (!hasAnyEvasion(board, hands, opp)) {
            legal = false;
          }
        }
        row[c] = null;
        sideHand[hType] += 1;
        if (!legal) continue;

        moves.push({
          isDrop: true,
          toRow: r,
          toCol: c,
          pieceType: hType,
          promote: false,
          couldPromote: false,
          captured: null,
        });
      }
    }
  }

  return moves;
}

/**
 * Ultra-fast tactical move generator for Quiescence Search (静止探索):
 * Generates strictly legal captures, recaptures, promotions, and (optionally)
 * direct or discovered checking moves/drops — skipping all quiet non-checking
 * moves and non-checking drops so qSearch runs ~5x–10x faster with zero missed tactics!
 */
export function generateTacticalMoves(
  board: Board,
  hands: Hands,
  side: Side,
  includeChecks: boolean,
  preOppKing?: [number, number] | null,
): ShogiMove[] {
  const ownKing = findKing(board, side);
  if (!ownKing) return [];
  const [kr, kc] = ownKing;
  const opp = oppositeSide(side);
  const oppKing = preOppKing !== undefined ? preOppKing : findKing(board, opp);
  const hasOppKing = oppKing !== null;
  const okr = hasOppKing ? oppKing[0] : -9;
  const okc = hasOppKing ? oppKing[1] : -9;
  const moves: ShogiMove[] = [];

  // 1. On-board captures, promotions & (optionally) quiet checks
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== side) continue;
      const fromAlignedWithOppKing =
        includeChecks &&
        hasOppKing &&
        (r === okr || c === okc || Math.abs(r - okr) === Math.abs(c - okc));
      const targets = getPseudoBoardTargets(board, r, c);
      for (let i = 0; i < targets.length; i++) {
        const tr = targets[i][0];
        const tc = targets[i][1];
        const captured = board[tr][tc];
        const eligiblePromo =
          !p.promoted &&
          canPromotePieceType(p.type) &&
          (isInPromotionZone(r, side) || isInPromotionZone(tr, side));
        const forcedPromo = !p.promoted && mustPromote(p.type, tr, side);

        if (captured || eligiblePromo || forcedPromo) {
          if (!isBoardMoveKingSafe(board, r, c, tr, tc, side, opp, kr, kc)) {
            continue;
          }
          if (forcedPromo || eligiblePromo) {
            moves.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: true,
              couldPromote: !forcedPromo,
              captured,
            });
            // Preserve unpromoted Silver/Knight/Lance options for exact tactics (skip R/B/P strict-superset duplicates)
            if (
              !forcedPromo &&
              p.type !== 'R' &&
              p.type !== 'B' &&
              p.type !== 'P'
            ) {
              moves.push({
                isDrop: false,
                fromRow: r,
                fromCol: c,
                toRow: tr,
                toCol: tc,
                pieceType: p.type,
                promote: false,
                couldPromote: true,
                captured,
              });
            }
          } else {
            moves.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: false,
              couldPromote: false,
              captured,
            });
          }
        } else if (includeChecks && hasOppKing) {
          const nearOrAligned =
            fromAlignedWithOppKing ||
            (Math.abs(tr - okr) <= 2 && Math.abs(tc - okc) <= 2) ||
            tr === okr ||
            tc === okc ||
            Math.abs(tr - okr) === Math.abs(tc - okc);
          if (!nearOrAligned) continue;

          board[r][c] = null;
          board[tr][tc] = p;
          const myKr = p.type === 'K' ? tr : kr;
          const myKc = p.type === 'K' ? tc : kc;
          const isLegalAndCheck =
            !isSquareAttackedBy(board, myKr, myKc, opp) &&
            isSquareAttackedBy(board, okr, okc, side);
          board[r][c] = p;
          board[tr][tc] = null;
          if (isLegalAndCheck) {
            moves.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: false,
              couldPromote: false,
              captured: null,
            });
          }
        }
      }
    }
  }

  // 2. Checking drops (only when includeChecks is true)
  if (includeChecks && hasOppKing) {
    const dir = side === 'SENTE' ? 1 : -1;
    const backDir = dir;
    const sideHand = hands[side];
    for (let hi = 0; hi < HAND_ORDER.length; hi++) {
      const hType = HAND_ORDER[hi];
      if (sideHand[hType] <= 0) continue;
      if (hType === 'P') continue; // Pawn drops in qSearch are usually futile / illegal Uchifuzume
      const fw = DROP_FLYWEIGHTS[side][hType];
      const dropSquares: [number, number][] = [];
      if (hType === 'N') {
        dropSquares.push([okr + 2 * backDir, okc - 1], [okr + 2 * backDir, okc + 1]);
      } else if (hType === 'G') {
        for (const [dr, dc] of GOLD_DELTAS) {
          dropSquares.push([okr - dr * dir, okc - dc]);
        }
      } else if (hType === 'S') {
        for (const [dr, dc] of SILVER_DELTAS) {
          dropSquares.push([okr - dr * dir, okc - dc]);
        }
      } else if (hType === 'L') {
        let rr = okr + backDir;
        while (inBounds(rr, okc) && board[rr][okc] === null) {
          dropSquares.push([rr, okc]);
          rr += backDir;
        }
      } else if (hType === 'R') {
        for (const [dr, dc] of ORTHO_DIRS) {
          let rr = okr + dr;
          let cc = okc + dc;
          while (inBounds(rr, cc) && board[rr][cc] === null) {
            dropSquares.push([rr, cc]);
            rr += dr;
            cc += dc;
          }
        }
      } else if (hType === 'B') {
        for (const [dr, dc] of DIAG_DIRS) {
          let rr = okr + dr;
          let cc = okc + dc;
          while (inBounds(rr, cc) && board[rr][cc] === null) {
            dropSquares.push([rr, cc]);
            rr += dr;
            cc += dc;
          }
        }
      }
      for (let i = 0; i < dropSquares.length; i++) {
        const r = dropSquares[i][0];
        const c = dropSquares[i][1];
        if (!inBounds(r, c) || board[r][c] !== null) continue;
        if (mustPromote(hType, r, side)) continue;
        board[r][c] = fw;
        const safe = !isSquareAttackedBy(board, kr, kc, opp);
        board[r][c] = null;
        if (safe) {
          moves.push({
            isDrop: true,
            toRow: r,
            toCol: c,
            pieceType: hType,
            promote: false,
            couldPromote: false,
            captured: null,
          });
        }
      }
    }
  }

  return moves;
}

/**
 * Formats a move in official Japanese Kifu notation (▲７六歩, △同銀, ▲２二角成, ▲４五歩打).
 */
/**
 * 公式棋譜用の成り駒表記を返す（龍・馬・と・成銀・成桂・成香）。
 * 駒説明UI用の PIECE_KANJI.promotedName（龍王・龍馬・と金）には影響させない。
 */
function getKifuPromotedPieceName(type: BasePieceType): string {
  switch (type) {
    case 'R':
      return '龍';
    case 'B':
      return '馬';
    case 'P':
      return 'と';
    default:
      return PIECE_KANJI[type].promotedName;
  }
}

/**
 * 同じ移動先・同じ駒種（成り状態含む）で別のマスから動ける味方の合法手がある場合に、
 * 日本将棋連盟の標準ルールに従って動作修飾子（右 / 左 / 直 / 上 / 引 / 寄 等）を返す。
 */
function resolveMoveDisambiguator(
  stateBefore: ShogiState,
  move: ShogiMove,
  side: Side,
  movingPiece: Piece,
): string {
  if (
    move.isDrop ||
    move.fromRow === undefined ||
    move.fromCol === undefined ||
    movingPiece.type === 'K'
  ) {
    return '';
  }

  const legal = getLegalMoves(stateBefore.board, stateBefore.hands, side);
  const peers = legal.filter((m) => {
    if (m.isDrop || m.fromRow === undefined || m.fromCol === undefined) {
      return false;
    }
    if (m.toRow !== move.toRow || m.toCol !== move.toCol) return false;
    const p = stateBefore.board[m.fromRow]?.[m.fromCol];
    if (!p || p.side !== side) return false;
    return p.type === movingPiece.type && p.promoted === movingPiece.promoted;
  });
  if (peers.length <= 1) return '';

  // 同じ移動先・同じ駒種でも、同一マスからの「成／不成」だけの重複は1駒として扱う
  const uniqueOrigins = new Map<string, ShogiMove>();
  for (const m of peers) {
    const key = `${m.fromRow},${m.fromCol}`;
    if (!uniqueOrigins.has(key)) uniqueOrigins.set(key, m);
  }
  const originPeers = Array.from(uniqueOrigins.values());
  if (originPeers.length <= 1) return '';

  // 手番側から見た相対方向・相対左右座標に変換
  // 先手: 前進は row 減 / 右は col 増（9筋=col0 〜 1筋=col8）
  // 後手: 上下左右が逆
  const dirSign = side === 'SENTE' ? -1 : 1;
  const rightSign = side === 'SENTE' ? 1 : -1;

  const getMotion = (m: ShogiMove): '上' | '寄' | '引' => {
    const forward = (m.toRow - m.fromRow!) * dirSign;
    if (forward > 0) return '上';
    if (forward === 0) return '寄';
    return '引';
  };

  const myMotion = getMotion(move);
  const myRightCoord = move.fromCol * rightSign;

  // 1. 動作方向（上 / 寄 / 引）だけで一意に決まる場合
  const sameMotionPeers = originPeers.filter((m) => getMotion(m) === myMotion);
  if (sameMotionPeers.length === 1) {
    return myMotion;
  }

  // 2. 金・銀・成銀・成桂・成香・と金で「直」（真後ろから1マス前進）の判定
  const canUseChoku =
    movingPiece.type === 'G' ||
    movingPiece.type === 'S' ||
    (movingPiece.promoted &&
      (movingPiece.type === 'P' ||
        movingPiece.type === 'L' ||
        movingPiece.type === 'N'));
  const isStraightForward =
    move.fromCol === move.toCol && (move.toRow - move.fromRow) * dirSign === 1;
  if (canUseChoku && isStraightForward && sameMotionPeers.length >= 2) {
    return '直';
  }

  // 3. 同じ動作方向の中で左右だけで決まるか、同筋衝突により「右/左＋動作」が必要かを判定
  const isRightmostInMotion = sameMotionPeers.every(
    (m) => m.fromCol! * rightSign <= myRightCoord,
  );
  const isLeftmostInMotion = sameMotionPeers.every(
    (m) => m.fromCol! * rightSign >= myRightCoord,
  );
  const hasSameFileOtherMotion = originPeers.some(
    (m) =>
      (m.fromRow !== move.fromRow || m.fromCol !== move.fromCol) &&
      m.fromCol === move.fromCol &&
      getMotion(m) !== myMotion,
  );
  const sidePeersCount = isRightmostInMotion
    ? originPeers.filter((m) => m.fromCol! * rightSign > myRightCoord).length
    : originPeers.filter((m) => m.fromCol! * rightSign < myRightCoord).length;

  // 同じ動作方向が2枚以上あり、自分がその方向の右端／左端なら「右」／「左」
  if (isRightmostInMotion && !isLeftmostInMotion) {
    // 同じ筋に別方向の駒もいる場合は「右＋動作」で一意化する
    if (hasSameFileOtherMotion && sidePeersCount === 0 && sameMotionPeers.length >= 2) {
      // 同一側に別動作駒があるか再確認（例：右に2枚以上ある場合のみ複合表記）
      const sameColPeersAll = originPeers.filter(
        (m) => m.fromCol === move.fromCol,
      );
      if (sameColPeersAll.length >= 2 && originPeers.length >= 3) {
        return `右${myMotion}`;
      }
    }
    return '右';
  }
  if (isLeftmostInMotion && !isRightmostInMotion) {
    if (hasSameFileOtherMotion && sidePeersCount === 0 && sameMotionPeers.length >= 2) {
      const sameColPeersAll = originPeers.filter(
        (m) => m.fromCol === move.fromCol,
      );
      if (sameColPeersAll.length >= 2 && originPeers.length >= 3) {
        return `左${myMotion}`;
      }
    }
    return '左';
  }

  return myMotion;
}

export function formatKifuNotation(
  stateBefore: ShogiState,
  move: ShogiMove,
  side: Side,
): string {
  const mark = side === 'SENTE' ? '▲' : '△';
  const prev = stateBefore.lastMove;
  const isSameSquare =
    prev !== null && prev.toRow === move.toRow && prev.toCol === move.toCol;
  const destStr = isSameSquare
    ? '同'
    : `${FULLWIDTH_FILES[move.toCol]}${KANJI_RANKS[move.toRow]}`;

  let pieceName: string;
  let disambiguator = '';
  if (move.isDrop) {
    pieceName = PIECE_KANJI[move.pieceType].unpromoted;
  } else {
    const piece = stateBefore.board[move.fromRow!]?.[move.fromCol!];
    if (piece?.promoted) {
      pieceName = getKifuPromotedPieceName(move.pieceType);
    } else if (move.pieceType === 'K') {
      pieceName = '玉';
    } else {
      pieceName = PIECE_KANJI[move.pieceType].unpromoted;
    }
    if (piece) {
      disambiguator = resolveMoveDisambiguator(stateBefore, move, side, piece);
    }
  }

  let suffix = '';
  if (move.isDrop) {
    // 初心者にも分かりやすく、持ち駒から打つ手は常に「打」を明記する
    suffix = '打';
  } else if (move.promote) {
    suffix = '成';
  } else if (move.couldPromote) {
    suffix = '不成';
  }

  return `${mark}${destStr}${pieceName}${disambiguator}${suffix}`;
}

/**
 * Evaluates Official 27-Point Nyugyoku Declaration Rule (入玉宣言法).
 */
export function evaluateNyugyoku(
  state: ShogiState,
  side: Side,
): NyugyokuStatus {
  const kingPos = findKing(state.board, side);
  const kingInZone = kingPos !== null && isInPromotionZone(kingPos[0], side);
  const notInCheck = !isInCheck(state.board, side);

  let piecesInZone = 0;
  let points = 0;

  for (let r = 0; r < 9; r++) {
    if (!isInPromotionZone(r, side)) continue;
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (!p || p.side !== side || p.type === 'K') continue;
      piecesInZone += 1;
      points += p.type === 'R' || p.type === 'B' ? 5 : 1;
    }
  }

  // Add hand pieces to points
  for (const hType of HAND_ORDER) {
    const count = state.hands[side][hType];
    if (count > 0) {
      points += count * (hType === 'R' || hType === 'B' ? 5 : 1);
    }
  }

  const requiredPoints = side === 'SENTE' ? 28 : 27;
  const eligible =
    state.resolution.type === 'ONGOING' &&
    state.turn === side &&
    kingInZone &&
    notInCheck &&
    piecesInZone >= 10 &&
    points >= requiredPoints;

  return {
    eligible,
    kingInZone,
    notInCheck,
    piecesInZone,
    points,
    requiredPoints,
  };
}

/**
 * Boolean shorthand for the official 27-point Nyugyoku Declaration rule (入玉宣言法).
 */
export function canDeclareNyugyoku(state: ShogiState, side: Side): boolean {
  return evaluateNyugyoku(state, side).eligible;
}

/**
 * Executes a validated move, updating Kifu, Sennichite / Perpetual Check Foul,
 * and Checkmate detection.
 */
export function executeMove(state: ShogiState, move: ShogiMove): ShogiState {
  const side = state.turn;
  const nextTurn = oppositeSide(side);
  const notation = formatKifuNotation(state, move, side);
  const {board: nextBoard, hands: nextHands, captured} = applyMoveRaw(
    state.board,
    state.hands,
    move,
    side,
  );

  const nextMoveCount = state.moveCount + 1;
  const gaveCheck = isInCheck(nextBoard, nextTurn);
  const posKey = computePositionKey(nextBoard, nextHands, nextTurn);

  const nextHistory: PositionRecord[] = [
    ...state.history,
    {posKey, checker: gaveCheck ? side : null},
  ];

  const moveRecord: ShogiMove = {...move, captured};
  const nextKifu: KifuEntry[] = [
    ...state.kifu,
    {
      moveNumber: nextMoveCount,
      side,
      notation,
      move: moveRecord,
    },
  ];

  let resolution: GameResolution = {type: 'ONGOING'};

  // 1. Check Checkmate / No legal moves for opponent
  if (!hasAnyLegalMove(nextBoard, nextHands, nextTurn, true)) {
    resolution = {type: 'WIN', winner: side, reason: 'CHECKMATE'};
  } else {
    // 2. Check Sennichite (同一局面4回出現) & Perpetual Check Foul (連続王手の千日手)
    const matchingIndices: number[] = [];
    for (let i = 0; i < nextHistory.length; i++) {
      if (nextHistory[i].posKey === posKey) {
        matchingIndices.push(i);
      }
    }
    if (matchingIndices.length >= 4) {
      const firstIdx = matchingIndices[0];
      const lastIdx = matchingIndices[matchingIndices.length - 1];
      // Check if one side gave check on EVERY one of their moves from firstIdx+1 to lastIdx
      let senteAllCheck = true;
      let senteHasMove = false;
      let goteAllCheck = true;
      let goteHasMove = false;

      for (let i = firstIdx + 1; i <= lastIdx; i++) {
        // Odd/even index in history corresponds to who moved to reach i:
        // history[0] is initial (before move 1). history[i] was reached by SENTE if i%2===1, GOTE if i%2===0.
        const mover: Side = i % 2 === 1 ? 'SENTE' : 'GOTE';
        if (mover === 'SENTE') {
          senteHasMove = true;
          if (nextHistory[i].checker !== 'SENTE') senteAllCheck = false;
        } else {
          goteHasMove = true;
          if (nextHistory[i].checker !== 'GOTE') goteAllCheck = false;
        }
      }

      if (senteHasMove && senteAllCheck) {
        resolution = {
          type: 'WIN',
          winner: 'GOTE',
          reason: 'PERPETUAL_CHECK_FOUL',
        };
      } else if (goteHasMove && goteAllCheck) {
        resolution = {
          type: 'WIN',
          winner: 'SENTE',
          reason: 'PERPETUAL_CHECK_FOUL',
        };
      } else {
        resolution = {type: 'DRAW', reason: 'SENNICHITE'};
      }
    }
  }

  return {
    board: nextBoard,
    hands: nextHands,
    turn: nextTurn,
    moveCount: nextMoveCount,
    lastMove: moveRecord,
    kifu: nextKifu,
    history: nextHistory,
    resolution,
  };
}

/**
 * Calculates remaining material points for score calculation.
 */
export function calculateMaterialScore(state: ShogiState, side: Side): number {
  const weights: Record<BasePieceType, number> = {
    K: 0,
    R: 150,
    B: 130,
    G: 80,
    S: 75,
    N: 55,
    L: 50,
    P: 15,
  };
  let total = 0;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = state.board[r][c];
      if (!p || p.side !== side) continue;
      total += weights[p.type] + (p.promoted ? 35 : 0);
    }
  }
  for (const hType of HAND_ORDER) {
    total += state.hands[side][hType] * (weights[hType] + 10);
  }
  return total;
}

// ============================================================================
// TSUME-SHOGI FORCED MATE SOLVER (1手詰・3手詰・5手詰)
// ============================================================================

export interface MateAnalysis {
  hasMate: boolean;
  mateInPlies: 1 | 3 | 5 | 7 | null;
  attacker: Side;
  firstMove?: ShogiMove;
  /** Optional Principal Variation starting from `firstMove` for short continuation display. */
  pv?: ShogiMove[];
  timedOut?: boolean;
  nodesUsed?: number;
}

export interface MateSearchOptions {
  /** Minimum ply depth to start searching at (1, 3, or 5). Defaults to 1. */
  minPlies?: 1 | 3 | 5;
  maxPlies?: 1 | 3 | 5;
  maxTimeMs?: number;
  maxNodes?: number;
  /** Optional killer first checking move to try at index 0 for faster re-verification. */
  hintFirstMove?: ShogiMove;
}

type SearchResult = 'MATE' | 'NO_MATE' | 'TIMEOUT';

interface MateSearchCtx {
  nodes: number;
  maxNodes: number;
  deadline: number;
  timedOut: boolean;
  tt: Map<string, 'MATE' | 'NO_MATE'>;
}

/**
 * Finds all squares containing pieces of `attackerSide` that directly attack `(targetR, targetC)`.
 * Each attacking piece is listed at most once (disjoint non-sliding & sliding checks).
 */
export function findCheckingSquares(
  board: Board,
  targetR: number,
  targetC: number,
  attackerSide: Side,
): [number, number][] {
  const checkers: [number, number][] = [];
  const backDir = attackerSide === 'SENTE' ? 1 : -1;

  // 1. Unpromoted Pawn
  const pr = targetR + backDir;
  if (inBounds(pr, targetC)) {
    const p = board[pr][targetC];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'P') {
      checkers.push([pr, targetC]);
    }
  }

  // 2. Unpromoted Knight
  const nr = targetR + 2 * backDir;
  if (inBounds(nr, targetC - 1)) {
    const p = board[nr][targetC - 1];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
      checkers.push([nr, targetC - 1]);
    }
  }
  if (inBounds(nr, targetC + 1)) {
    const p = board[nr][targetC + 1];
    if (p && p.side === attackerSide && !p.promoted && p.type === 'N') {
      checkers.push([nr, targetC + 1]);
    }
  }

  // 3. Adjacent 8 squares (non-sliding attacks only; sliding attacks are found in steps 4-5)
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = targetR + dr;
      const cc = targetC + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (!p || p.side !== attackerSide) continue;

      const fdr = -dr * backDir;
      const isOrtho = dr === 0 || dc === 0;
      const isDiag = !isOrtho;

      if (p.type === 'K') {
        checkers.push([rr, cc]);
      } else if (p.promoted) {
        if (p.type === 'R' && isDiag) {
          checkers.push([rr, cc]);
        } else if (p.type === 'B' && isOrtho) {
          checkers.push([rr, cc]);
        } else if (p.type !== 'R' && p.type !== 'B') {
          if (!(fdr === 1 && isDiag)) checkers.push([rr, cc]);
        }
      } else {
        if (p.type === 'G') {
          if (!(fdr === 1 && isDiag)) checkers.push([rr, cc]);
        } else if (p.type === 'S') {
          if (fdr === -1 || (fdr === 1 && isDiag)) checkers.push([rr, cc]);
        }
      }
    }
  }

  // 4. Orthogonal sliding: Rook, +Rook, and Lance (from behind)
  for (const [dr, dc] of ORTHO_DIRS) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === attackerSide) {
          if (p.type === 'R') {
            checkers.push([rr, cc]);
          } else if (!p.promoted && p.type === 'L' && dr === backDir && dc === 0) {
            checkers.push([rr, cc]);
          }
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  // 5. Diagonal sliding: Bishop, +Bishop
  for (const [dr, dc] of DIAG_DIRS) {
    let rr = targetR + dr;
    let cc = targetC + dc;
    while (inBounds(rr, cc)) {
      const p = board[rr][cc];
      if (p) {
        if (p.side === attackerSide && p.type === 'B') {
          checkers.push([rr, cc]);
        }
        break;
      }
      rr += dr;
      cc += dc;
    }
  }

  return checkers;
}

/**
 * Returns all empty squares strictly between king (kr, kc) and a sliding checker (cr, cc).
 */
function getInterposeSquares(
  kr: number,
  kc: number,
  cr: number,
  cc: number,
): [number, number][] {
  const dr = cr - kr;
  const dc = cc - kc;
  const dist = Math.max(Math.abs(dr), Math.abs(dc));
  if (dist <= 1) return [];
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return [];

  const stepR = Math.sign(dr);
  const stepC = Math.sign(dc);
  const squares: [number, number][] = [];
  let r = kr + stepR;
  let c = kc + stepC;
  while (r !== cr || c !== cc) {
    squares.push([r, c]);
    r += stepR;
    c += stepC;
  }
  return squares;
}

function scoreCheckingMove(
  move: ShogiMove,
  kr: number,
  kc: number,
): number {
  let score = 0;
  const dist = Math.max(Math.abs(move.toRow - kr), Math.abs(move.toCol - kc));
  if (dist === 1) score += 280;
  else if (dist === 2) score += 110;

  // Strongly prioritize close piece drops & Knight drop checks (cannot be interposed!)
  // so forced drop mates (金打・銀打・飛打・角打・桂打・香打) are discovered immediately.
  if (move.isDrop) {
    if (move.pieceType === 'P') {
      score -= 80;
    } else if (move.pieceType === 'N') {
      score += 240; // Knight checks cannot be blocked by 合駒
    } else if (dist === 1) {
      if (move.pieceType === 'G') score += 210;
      else if (move.pieceType === 'R' || move.pieceType === 'B') score += 185;
      else if (move.pieceType === 'S') score += 170;
      else if (move.pieceType === 'L') score += 135;
    } else if (dist === 2) {
      if (move.pieceType === 'R' || move.pieceType === 'B') score += 95;
      else if (move.pieceType === 'L') score += 70;
    } else {
      if (move.pieceType === 'R' || move.pieceType === 'B') score += 35;
    }
  } else {
    if (move.captured) score += dist <= 1 ? 210 : 140;
    if (move.promote) score += dist <= 1 ? 190 : 110;
    if (
      move.pieceType === 'G' ||
      move.pieceType === 'R' ||
      move.pieceType === 'B'
    ) {
      score += 80;
    } else if (move.pieceType === 'S') {
      score += 60;
    }
  }
  return score;
}

/**
 * Generates all pseudo-checking legal moves for `attacker` (respecting own king safety,
 * Nifu, and mandatory promotions; Uchifuzume is verified on defender evasion count).
 */
export function generateCheckingMoves(
  board: Board,
  hands: Hands,
  attacker: Side,
  allowPawnDrop: boolean,
): ShogiMove[] {
  const defender = oppositeSide(attacker);
  const defKing = findKing(board, defender);
  if (!defKing) return [];
  const [kr, kc] = defKing;
  const dir = attacker === 'SENTE' ? 1 : -1;
  const backDir = dir;

  const moves: ShogiMove[] = [];

  // 1. On-board checking moves (direct checks + discovered checks)
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== attacker) continue;
      const alignedFrom =
        r === kr || c === kc || Math.abs(r - kr) === Math.abs(c - kc);
      const targets = getPseudoBoardTargets(board, r, c);
      for (const [tr, tc] of targets) {
        const canDirectlyCheck =
          (Math.abs(tr - kr) <= 2 && Math.abs(tc - kc) <= 2) ||
          tr === kr ||
          tc === kc ||
          Math.abs(tr - kr) === Math.abs(tc - kc);
        if (!alignedFrom && !canDirectlyCheck) continue;

        const eligiblePromo =
          !p.promoted &&
          canPromotePieceType(p.type) &&
          (isInPromotionZone(r, attacker) || isInPromotionZone(tr, attacker));
        const forcedPromo = !p.promoted && mustPromote(p.type, tr, attacker);
        const captured = board[tr][tc];

        const testMoveVariants: {promote: boolean; couldPromote: boolean}[] =
          forcedPromo
            ? [{promote: true, couldPromote: false}]
            : eligiblePromo
              ? [
                  {promote: true, couldPromote: true},
                  {promote: false, couldPromote: true},
                ]
              : [{promote: false, couldPromote: false}];

        let checkedOwnSafety = false;
        let ownKingSafe = true;

        for (const variant of testMoveVariants) {
          const candidate: ShogiMove = {
            isDrop: false,
            fromRow: r,
            fromCol: c,
            toRow: tr,
            toCol: tc,
            pieceType: p.type,
            promote: variant.promote,
            couldPromote: variant.couldPromote,
            captured,
          };
          const {board: nb} = applyMoveRaw(board, hands, candidate, attacker);
          if (!checkedOwnSafety) {
            checkedOwnSafety = true;
            ownKingSafe = !isInCheck(nb, attacker);
          }
          if (!ownKingSafe) break;
          if (isInCheck(nb, defender)) {
            moves.push(candidate);
          }
        }
      }
    }
  }

  // 2. Drop checking moves (only squares geometrically attacking defender's king)
  for (const hType of HAND_ORDER) {
    if (hands[attacker][hType] <= 0) continue;
    if (hType === 'P' && !allowPawnDrop) continue;

    const dropSquares: [number, number][] = [];
    if (hType === 'P') {
      dropSquares.push([kr + backDir, kc]);
    } else if (hType === 'N') {
      dropSquares.push([kr + 2 * backDir, kc - 1], [kr + 2 * backDir, kc + 1]);
    } else if (hType === 'G') {
      for (const [dr, dc] of GOLD_DELTAS) {
        dropSquares.push([kr - dr * dir, kc - dc]);
      }
    } else if (hType === 'S') {
      for (const [dr, dc] of SILVER_DELTAS) {
        dropSquares.push([kr - dr * dir, kc - dc]);
      }
    } else if (hType === 'L') {
      let rr = kr + backDir;
      while (inBounds(rr, kc) && board[rr][kc] === null) {
        dropSquares.push([rr, kc]);
        rr += backDir;
      }
    } else if (hType === 'R') {
      for (const [dr, dc] of ORTHO_DIRS) {
        let rr = kr + dr;
        let cc = kc + dc;
        while (inBounds(rr, cc) && board[rr][cc] === null) {
          dropSquares.push([rr, cc]);
          rr += dr;
          cc += dc;
        }
      }
    } else if (hType === 'B') {
      for (const [dr, dc] of DIAG_DIRS) {
        let rr = kr + dr;
        let cc = kc + dc;
        while (inBounds(rr, cc) && board[rr][cc] === null) {
          dropSquares.push([rr, cc]);
          rr += dr;
          cc += dc;
        }
      }
    }

    for (const [r, c] of dropSquares) {
      if (!inBounds(r, c) || board[r][c] !== null) continue;
      if (mustPromote(hType, r, attacker)) continue;
      if (hType === 'P' && hasUnpromotedPawnInCol(board, c, attacker)) continue;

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
      if (isInCheck(nb, attacker)) continue;
      moves.push(dropMove);
    }
  }

  if (moves.length > 1) {
    moves.sort(
      (a, b) => scoreCheckingMove(b, kr, kc) - scoreCheckingMove(a, kr, kc),
    );
  }
  return moves;
}

/**
 * Generates ALL strictly legal check-evasion moves for `defender` when in check.
 * Exact equivalent of `getLegalMoves` when in check, optimized to skip impossible drops/moves.
 */
export function generateEvasionMoves(
  board: Board,
  hands: Hands,
  defender: Side,
): ShogiMove[] {
  const defKing = findKing(board, defender);
  if (!defKing) return [];
  const [kr, kc] = defKing;
  const attacker = oppositeSide(defender);
  const checkers = findCheckingSquares(board, kr, kc, attacker);

  if (checkers.length === 0) {
    return getLegalMoves(board, hands, defender);
  }

  const evasions: ShogiMove[] = [];

  // 1. King escape / capture moves (valid even under double check, zero-alloc in-place)
  const kingTargets = getPseudoBoardTargets(board, kr, kc);
  for (let i = 0; i < kingTargets.length; i++) {
    const tr = kingTargets[i][0];
    const tc = kingTargets[i][1];
    if (!isBoardMoveKingSafe(board, kr, kc, tr, tc, defender, attacker, kr, kc)) {
      continue;
    }
    evasions.push({
      isDrop: false,
      fromRow: kr,
      fromCol: kc,
      toRow: tr,
      toCol: tc,
      pieceType: 'K',
      promote: false,
      couldPromote: false,
      captured: board[tr][tc],
    });
  }

  // 2. Single-check captures & interpositions
  if (checkers.length === 1) {
    const [cr, cc] = checkers[0];
    const interpose = getInterposeSquares(kr, kc, cr, cc);
    const allowed = new Uint8Array(81);
    allowed[cr * 9 + cc] = 1;
    for (let i = 0; i < interpose.length; i++) {
      allowed[interpose[i][0] * 9 + interpose[i][1]] = 1;
    }

    // 2a. Non-king board moves landing on checker or interposition squares (zero-alloc in-place)
    for (let r = 0; r < 9; r++) {
      const row = board[r];
      for (let c = 0; c < 9; c++) {
        const p = row[c];
        if (!p || p.side !== defender || p.type === 'K') continue;
        const targets = getPseudoBoardTargets(board, r, c);
        for (let i = 0; i < targets.length; i++) {
          const tr = targets[i][0];
          const tc = targets[i][1];
          if (!allowed[tr * 9 + tc]) continue;
          if (!isBoardMoveKingSafe(board, r, c, tr, tc, defender, attacker, kr, kc)) {
            continue;
          }

          const eligiblePromo =
            !p.promoted &&
            canPromotePieceType(p.type) &&
            (isInPromotionZone(r, defender) || isInPromotionZone(tr, defender));
          const forcedPromo = !p.promoted && mustPromote(p.type, tr, defender);
          const captured = board[tr][tc];
          if (forcedPromo) {
            evasions.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: true,
              couldPromote: false,
              captured,
            });
          } else if (eligiblePromo) {
            evasions.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: true,
              couldPromote: true,
              captured,
            });
            evasions.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: false,
              couldPromote: true,
              captured,
            });
          } else {
            evasions.push({
              isDrop: false,
              fromRow: r,
              fromCol: c,
              toRow: tr,
              toCol: tc,
              pieceType: p.type,
              promote: false,
              couldPromote: false,
              captured,
            });
          }
        }
      }
    }

    // 2b. Interposition drops (合駒) on squares strictly between king and sliding checker
    if (interpose.length > 0) {
      const attKing = findKing(board, attacker);
      const defHand = hands[defender];
      for (let hi = 0; hi < HAND_ORDER.length; hi++) {
        const hType = HAND_ORDER[hi];
        if (defHand[hType] <= 0) continue;
        const fw = DROP_FLYWEIGHTS[defender][hType];
        for (let i = 0; i < interpose.length; i++) {
          const ir = interpose[i][0];
          const ic = interpose[i][1];
          if (board[ir][ic] !== null) continue;
          if (mustPromote(hType, ir, defender)) continue;
          if (hType === 'P' && hasUnpromotedPawnInCol(board, ic, defender)) {
            continue;
          }
          board[ir][ic] = fw;
          defHand[hType] -= 1;
          const selfSafe = !isSquareAttackedBy(board, kr, kc, attacker);
          let legal = selfSafe;
          if (
            selfSafe &&
            hType === 'P' &&
            attKing !== null &&
            isSquareAttackedBy(board, attKing[0], attKing[1], defender)
          ) {
            if (!hasAnyLegalMove(board, hands, attacker, false)) {
              legal = false;
            }
          }
          board[ir][ic] = null;
          defHand[hType] += 1;
          if (!legal) continue;

          evasions.push({
            isDrop: true,
            toRow: ir,
            toCol: ic,
            pieceType: hType,
            promote: false,
            couldPromote: false,
            captured: null,
          });
        }
      }
    }
  }

  // Order refutation-likely evasions first: captures of checker > king moves > board blocks > drops
  if (evasions.length > 1) {
    evasions.sort((a, b) => {
      const rank = (m: ShogiMove) => {
        if (m.captured) return 300;
        if (m.pieceType === 'K') return 200;
        if (!m.isDrop) return 100;
        return 20;
      };
      return rank(b) - rank(a);
    });
  }

  return evasions;
}

/**
 * Ultra-fast, exact checkmate test: returns `true` immediately on the VERY FIRST legal
 * check evasion found for `defender`, or `false` if and only if `defender` is checkmated.
 * Zero-allocation in-place king-safety check!
 */
export function hasAnyEvasion(
  board: Board,
  hands: Hands,
  defender: Side,
): boolean {
  const defKing = findKing(board, defender);
  if (!defKing) return false;
  const [kr, kc] = defKing;
  const attacker = oppositeSide(defender);
  const checkers = findCheckingSquares(board, kr, kc, attacker);

  if (checkers.length === 0) {
    return hasAnyLegalMove(board, hands, defender, true);
  }

  // 1. King escape / capture moves (valid even under double check)
  const kingTargets = getPseudoBoardTargets(board, kr, kc);
  for (let i = 0; i < kingTargets.length; i++) {
    if (
      isBoardMoveKingSafe(
        board,
        kr,
        kc,
        kingTargets[i][0],
        kingTargets[i][1],
        defender,
        attacker,
        kr,
        kc,
      )
    ) {
      return true;
    }
  }

  // Under double check, only King moves are legal
  if (checkers.length > 1) {
    return false;
  }

  // 2. Single-check captures & interpositions
  const [cr, cc] = checkers[0];
  const interpose = getInterposeSquares(kr, kc, cr, cc);
  const allowed = new Uint8Array(81);
  allowed[cr * 9 + cc] = 1;
  for (let i = 0; i < interpose.length; i++) {
    allowed[interpose[i][0] * 9 + interpose[i][1]] = 1;
  }

  // 2a. Non-king board moves landing on checker or interposition squares
  for (let r = 0; r < 9; r++) {
    const row = board[r];
    for (let c = 0; c < 9; c++) {
      const p = row[c];
      if (!p || p.side !== defender || p.type === 'K') continue;
      const targets = getPseudoBoardTargets(board, r, c);
      for (let i = 0; i < targets.length; i++) {
        const tr = targets[i][0];
        const tc = targets[i][1];
        if (!allowed[tr * 9 + tc]) continue;
        if (isBoardMoveKingSafe(board, r, c, tr, tc, defender, attacker, kr, kc)) {
          return true;
        }
      }
    }
  }

  // 2b. Interposition drops (合駒) on squares strictly between king and sliding checker
  if (interpose.length > 0) {
    const attKing = findKing(board, attacker);
    const defHand = hands[defender];
    for (let hi = 0; hi < HAND_ORDER.length; hi++) {
      const hType = HAND_ORDER[hi];
      if (defHand[hType] <= 0) continue;
      const fw = DROP_FLYWEIGHTS[defender][hType];
      for (let i = 0; i < interpose.length; i++) {
        const ir = interpose[i][0];
        const ic = interpose[i][1];
        if (board[ir][ic] !== null) continue;
        if (mustPromote(hType, ir, defender)) continue;
        if (hType === 'P' && hasUnpromotedPawnInCol(board, ic, defender)) {
          continue;
        }
        board[ir][ic] = fw;
        defHand[hType] -= 1;
        const selfSafe = !isSquareAttackedBy(board, kr, kc, attacker);
        let legal = selfSafe;
        // Official rule: pawn-drop interposition cannot be illegal 打ち歩詰め
        if (
          selfSafe &&
          hType === 'P' &&
          attKing !== null &&
          isSquareAttackedBy(board, attKing[0], attKing[1], defender)
        ) {
          if (!hasAnyLegalMove(board, hands, attacker, false)) {
            legal = false;
          }
        }
        board[ir][ic] = null;
        defHand[hType] += 1;
        if (legal) return true;
      }
    }
  }

  return false;
}

/**
 * Exhaustive, ZERO-PRUNING 1-ply forced mate detector (1手詰).
 * Checks ALL legal checking moves including ALL piece drops (金打・銀打・飛打・角打・桂打・香打)
 * and ALL board captures/promotions/discovered checks (strictly excluding illegal 打ち歩詰め).
 * Runs in < 0.2ms using fast short-circuiting `hasAnyEvasion` with zero node/time cutoff,
 * guaranteeing 100% zero false-safes against 1-ply drop mates or board mates.
 */
export function findOnePlyMate(
  board: Board,
  hands: Hands,
  attacker: Side,
): ShogiMove | null {
  const defender = oppositeSide(attacker);
  // Pawn drops are excluded at 1-ply because a 1-ply pawn drop checkmate is illegal 打ち歩詰め
  const checks = generateCheckingMoves(board, hands, attacker, false);
  for (const move of checks) {
    const {board: nb, hands: nh} = applyMoveRaw(board, hands, move, attacker);
    if (!hasAnyEvasion(nb, nh, defender)) {
      return move;
    }
  }
  return null;
}

function searchAttackerMate(
  board: Board,
  hands: Hands,
  attacker: Side,
  remPlies: number,
  ctx: MateSearchCtx,
): SearchResult {
  ctx.nodes += 1;
  if (
    ctx.nodes > ctx.maxNodes ||
    ((ctx.nodes & 31) === 0 && performance.now() > ctx.deadline)
  ) {
    ctx.timedOut = true;
    return 'TIMEOUT';
  }

  // Fast exact 1-ply leaf check using short-circuiting `hasAnyEvasion`
  if (remPlies <= 1) {
    const m1 = findOnePlyMate(board, hands, attacker);
    return m1 ? 'MATE' : 'NO_MATE';
  }

  const cacheKey = `${remPlies}|${computePositionKey(board, hands, attacker)}`;
  const cached = ctx.tt.get(cacheKey);
  if (cached) return cached;

  const defender = oppositeSide(attacker);
  const checks = generateCheckingMoves(board, hands, attacker, true);

  for (const move of checks) {
    if (
      ctx.nodes > ctx.maxNodes ||
      ((ctx.nodes & 15) === 0 && performance.now() > ctx.deadline)
    ) {
      ctx.timedOut = true;
      return 'TIMEOUT';
    }
    const {board: nb, hands: nh} = applyMoveRaw(board, hands, move, attacker);
    const evasions = generateEvasionMoves(nb, nh, defender);

    if (evasions.length === 0) {
      // Official rule: Uchifuzume (打ち歩詰め) is illegal!
      if (move.isDrop && move.pieceType === 'P') {
        continue;
      }
      ctx.tt.set(cacheKey, 'MATE');
      return 'MATE';
    }

    let allMated = true;
    for (const ev of evasions) {
      const {board: nb2, hands: nh2} = applyMoveRaw(nb, nh, ev, defender);
      const sub = searchAttackerMate(nb2, nh2, attacker, remPlies - 2, ctx);
      if (sub === 'TIMEOUT') {
        return 'TIMEOUT';
      }
      if (sub === 'NO_MATE') {
        allMated = false;
        break;
      }
    }

    if (allMated) {
      ctx.tt.set(cacheKey, 'MATE');
      return 'MATE';
    }
  }

  ctx.tt.set(cacheKey, 'NO_MATE');
  return 'NO_MATE';
}

/**
 * Time-bounded, rules-exact Tsume-Shogi solver (1手詰・3手詰・5手詰) using iterative deepening.
 * Always runs an exhaustive, zero-pruning 1-ply check (when `minPlies <= 1`) before searching
 * 3-ply and 5-ply sequences, with drop-first move ordering and fast `hasAnyEvasion` leaf checks.
 * Respects 二歩, 打ち歩詰め (while permitting 突き歩詰め), 行き所のない駒, and 王手放置.
 */
export function findForcedMate(
  state: ShogiState,
  options?: MateSearchOptions,
): MateAnalysis {
  const attacker = state.turn;
  if (state.resolution.type !== 'ONGOING') {
    return {hasMate: false, mateInPlies: null, attacker, timedOut: false};
  }

  const minPlies = options?.minPlies ?? 1;
  const maxPlies = options?.maxPlies ?? 5;
  const maxTimeMs = options?.maxTimeMs ?? 38;
  const maxNodes = options?.maxNodes ?? 7500;
  const defender = oppositeSide(attacker);

  // Step 1: ALWAYS run exhaustive, zero-pruning 1-ply mate check first (if minPlies <= 1)
  if (minPlies <= 1) {
    const onePly = findOnePlyMate(state.board, state.hands, attacker);
    if (onePly) {
      return {
        hasMate: true,
        mateInPlies: 1,
        attacker,
        firstMove: onePly,
        timedOut: false,
      };
    }
    if (maxPlies <= 1) {
      return {hasMate: false, mateInPlies: null, attacker, timedOut: false};
    }
  }

  const ctx: MateSearchCtx = {
    nodes: 0,
    maxNodes,
    deadline: performance.now() + maxTimeMs,
    timedOut: false,
    tt: new Map(),
  };

  const plyTargets: (3 | 5)[] = [3, 5];
  const rootChecks = generateCheckingMoves(
    state.board,
    state.hands,
    attacker,
    true,
  );

  if (options?.hintFirstMove && rootChecks.length > 1) {
    const hm = options.hintFirstMove;
    const hIdx = rootChecks.findIndex(
      (m) =>
        m.isDrop === hm.isDrop &&
        m.pieceType === hm.pieceType &&
        m.toRow === hm.toRow &&
        m.toCol === hm.toCol &&
        m.promote === hm.promote &&
        (m.isDrop || (m.fromRow === hm.fromRow && m.fromCol === hm.fromCol)),
    );
    if (hIdx > 0) {
      const [found] = rootChecks.splice(hIdx, 1);
      rootChecks.unshift(found);
    }
  }

  for (const plies of plyTargets) {
    if (plies < minPlies) continue;
    if (plies > maxPlies) break;
    if (performance.now() > ctx.deadline || ctx.nodes > ctx.maxNodes) {
      ctx.timedOut = true;
      break;
    }

    for (const move of rootChecks) {
      if (performance.now() > ctx.deadline || ctx.nodes > ctx.maxNodes) {
        ctx.timedOut = true;
        break;
      }

      const {board: nb, hands: nh} = applyMoveRaw(
        state.board,
        state.hands,
        move,
        attacker,
      );
      const evasions = generateEvasionMoves(nb, nh, defender);

      if (evasions.length === 0) {
        // Reject illegal Uchifuzume (打ち歩詰め)
        if (move.isDrop && move.pieceType === 'P') {
          continue;
        }
        return {
          hasMate: true,
          mateInPlies: 1,
          attacker,
          firstMove: move,
          timedOut: false,
          nodesUsed: ctx.nodes,
        };
      }

      let allMated = true;
      for (const ev of evasions) {
        const {board: nb2, hands: nh2} = applyMoveRaw(nb, nh, ev, defender);
        const sub = searchAttackerMate(nb2, nh2, attacker, plies - 2, ctx);
        if (sub === 'TIMEOUT') {
          allMated = false;
          ctx.timedOut = true;
          break;
        }
        if (sub === 'NO_MATE') {
          allMated = false;
          break;
        }
      }

      if (ctx.timedOut) break;
      if (allMated) {
        return {
          hasMate: true,
          mateInPlies: plies,
          attacker,
          firstMove: move,
          timedOut: false,
          nodesUsed: ctx.nodes,
        };
      }
    }

    if (ctx.timedOut) break;
  }

  return {
    hasMate: false,
    mateInPlies: null,
    attacker,
    timedOut: ctx.timedOut,
    nodesUsed: ctx.nodes,
  };
}

// ============================================================================
// TSUMERO (詰めろ / MATE THREAT) DETECTION
// ============================================================================

export interface TsumeroInfo {
  isTsumero: boolean;
  /** The side currently to move whose King is threatened with forced mate next turn. */
  defender: Side;
  /** The opponent who threatens forced mate if defender does not respond. */
  attacker: Side;
  /** Ply depth of the threatened forced mate after a null move (1 or 3). */
  threatMatePlies: 1 | 3 | null;
  /** The threatening first move the attacker would play if defender passes. */
  threatMove?: ShogiMove;
  /** Optional PV for the threatened mate sequence. */
  threatPv?: ShogiMove[];
  timedOut?: boolean;
}

export interface TsumeroSearchOptions {
  maxPlies?: 1 | 3;
  maxTimeMs?: number;
  maxNodes?: number;
}

export interface HisshiInfo {
  isHisshi: boolean;
  /** The side currently to move whose King is in unstoppable brinkmate (必至). */
  defender: Side;
  /** The opponent who delivered 必至. */
  attacker: Side;
  /** Ply depth of the underlying tsumero threat (1 or 3). */
  threatMatePlies: 1 | 3 | null;
  /** True when at least one legal move was rejected specifically as a futile delaying check (無駄王手). */
  hadFutileCheck?: boolean;
  timedOut: boolean;
}

export interface TsumeroNogareInfo {
  isTsumeroNogare: boolean;
  /** The mover who escaped an opponent's tsumero/hisshi while counter-threatening mate. */
  attacker: Side;
  /** The opponent whose King is now under counter-tsumero / hisshi. */
  defender: Side;
  /** Ply depth of the counter-tsumero mate threat (1 or 3). */
  threatMatePlies: 1 | 3 | null;
  /** True when the counter-threat is also unstoppable 必至. */
  isCounterHisshi: boolean;
}

export interface NitesukiInfo {
  isNitesuki: boolean;
  /** The side currently to move whose King faces a 2-move mate threat (二手すき). */
  defender: Side;
  /** The opponent who can force mate if given two consecutive free moves. */
  attacker: Side;
  /** First non-checking setup move establishing the mating threat on free turn 2. */
  setupMove?: ShogiMove;
  /** Ply depth of the mate found on free turn 2 (1 or 3). */
  followUpMatePlies: 1 | 3 | null;
  timedOut: boolean;
}

export type SideThreatKind =
  | 'NONE'
  | 'NITESUKI'
  | 'HISSHI_CHANCE'
  | 'CHECK_WITH_ESCAPE'
  | 'TSUMERO'
  | 'TSUMERO_NOGARE'
  | 'HISSHI'
  | 'CHECK_NO_ESCAPE'
  | 'FORCED_MATE';

export interface SideThreatStatus {
  kind: SideThreatKind;
  /** Ply count for FORCED_MATE (1|3|5 or longer), HISSHI/TSUMERO_NOGARE/TSUMERO/HISSHI_CHANCE/NITESUKI (1|3), or CHECK_NO_ESCAPE. */
  plies: number | null;
  /** True when in check with at least one safe escape, while some other evasions still walk into mate. */
  someEvasionsMate?: boolean;
  /** Key first move (for FORCED_MATE) or a verified mate-escaping evasion (for CHECK_WITH_ESCAPE). */
  keyMove?: ShogiMove;
  /** For TSUMERO / TSUMERO_NOGARE / HISSHI / HISSHI_CHANCE / NITESUKI, the threatening or setup move. */
  threatMove?: ShogiMove;
  /** True when this status was also achieved via 詰めろ逃れの詰めろ (e.g. counter-必至). */
  isTsumeroNogare?: boolean;
}

export type KingThreatLevel =
  | 'safe'
  | 'nitesuki'
  | 'hisshi_chance'
  | 'check'
  | 'tsumero'
  | 'hisshi'
  | 'mate'
  | 'checkmated';

export interface ResolvedKingThreat {
  level: KingThreatLevel;
  matePlies: number | null;
  isTsumeroNogare?: boolean;
}

/**
 * Lightweight structural summary of Attack Assist output used by `getKingThreatLevel`
 * to guarantee 100% parity between Tier-2 戦況パネル and Tier-3 攻めアシスト
 * without introducing circular imports between `shogiEngine` and `endgameAnalyzer`.
 */
export interface AttackAssistThreatSummary {
  active: boolean;
  attackerSide: Side;
  level: 'mate' | 'hisshi' | 'tsumero' | 'nitesuki';
  isUndefendedThreat?: boolean;
  candidates?: {matePlies: number | null}[];
}

export interface MateTsumeroAnalysis {
  /** Forced mate available right now for state.turn (1/3/5手詰). */
  immediateMate: MateAnalysis;
  /** Whether state.turn's King is currently in Tsumero (詰めろ) from the previous move. */
  tsumero: TsumeroInfo;
  /** Whether state.turn's King is in unstoppable brinkmate (必至). */
  hisshi: HisshiInfo;
  /** Whether the move that produced `state` was 詰めろ逃れの詰めろ. */
  tsumeroNogare: TsumeroNogareInfo;
  /** Whether state.turn's King is under a 2-move mate threat (二手すき). */
  nitesuki: NitesukiInfo;
  /**
   * Canonical side-indexed threat map (orientation-independent!):
   * `kingThreats[S]` = exact threat currently facing `S`'s King (attacked by `oppositeSide(S)`).
   */
  kingThreats: Record<Side, SideThreatStatus>;
  /** Player's offensive threat against the opponent's King (`kingThreats[oppositeSide(playerSide)]`). */
  playerAttack: SideThreatStatus;
  /** Opponent's offensive threat against the player's King (`kingThreats[playerSide]`). */
  opponentThreat: SideThreatStatus;
}

/**
 * Pure, orientation-independent threat resolver for `targetKingSide`'s King
 * (being attacked by `oppositeSide(targetKingSide)`).
 * Guarantees strict mirror symmetry between any two opposing perspective cards:
 *   `Left.attack === Right.defense` and `Left.defense === Right.attack`,
 * AND 100% synchronization with Tier-3 `攻めアシスト` (`attackAssist`).
 */
export function getKingThreatLevel(
  analysis: MateTsumeroAnalysis | null | undefined,
  targetKingSide: Side,
  checkmatedSide: Side | null = null,
  inCheckSide: Side | null = null,
  attackAssist: AttackAssistThreatSummary | null = null,
): ResolvedKingThreat {
  if (checkmatedSide === targetKingSide) {
    return {level: 'checkmated', matePlies: null};
  }

  const raw: SideThreatStatus | null =
    analysis?.kingThreats?.[targetKingSide] ?? null;

  let resolved: ResolvedKingThreat;
  if (!raw || raw.kind === 'NONE') {
    resolved =
      inCheckSide === targetKingSide
        ? {level: 'check', matePlies: null}
        : {level: 'safe', matePlies: null};
  } else {
    switch (raw.kind) {
      case 'FORCED_MATE':
        resolved = {
          level: 'mate',
          matePlies: raw.plies !== null && raw.plies > 0 ? raw.plies : null,
        };
        break;
      case 'CHECK_NO_ESCAPE':
        resolved = {
          level: 'mate',
          matePlies: null,
        };
        break;
      case 'HISSHI':
        resolved = {
          level: 'hisshi',
          matePlies: raw.plies,
          isTsumeroNogare: raw.isTsumeroNogare,
        };
        break;
      case 'TSUMERO':
      case 'TSUMERO_NOGARE':
        resolved = {
          level: 'tsumero',
          matePlies: raw.plies,
          isTsumeroNogare: raw.kind === 'TSUMERO_NOGARE',
        };
        break;
      case 'CHECK_WITH_ESCAPE':
        resolved = {level: 'check', matePlies: null};
        break;
      case 'HISSHI_CHANCE':
        resolved = {level: 'hisshi_chance', matePlies: raw.plies};
        break;
      case 'NITESUKI':
        resolved = {level: 'nitesuki', matePlies: raw.plies};
        break;
      default:
        resolved = {level: 'safe', matePlies: null};
        break;
    }
  }

  // Sync Attack Assist level symmetrically when `targetKingSide` is NOT already in
  // check / tsumero / hisshi / mate / checkmated (guarantees Tier-2 攻 row NEVER says
  // `詰みなし` while Tier-3 攻めアシスト displays an active attacking candidate!).
  const attackerSide = oppositeSide(targetKingSide);
  if (
    attackAssist?.active &&
    !attackAssist.isUndefendedThreat &&
    attackAssist.attackerSide === attackerSide
  ) {
    const topPlies = attackAssist.candidates?.[0]?.matePlies ?? null;
    if (
      attackAssist.level === 'mate' &&
      resolved.level !== 'mate' &&
      resolved.level !== 'checkmated'
    ) {
      return {
        level: 'mate',
        matePlies: topPlies !== null && topPlies > 0 ? topPlies : null,
      };
    }
    if (
      resolved.level === 'safe' ||
      resolved.level === 'nitesuki' ||
      resolved.level === 'hisshi_chance'
    ) {
      if (attackAssist.level === 'hisshi') {
        return {
          level: 'hisshi_chance',
          matePlies: topPlies ?? resolved.matePlies,
        };
      }
      if (
        (attackAssist.level === 'tsumero' ||
          attackAssist.level === 'nitesuki') &&
        resolved.level === 'safe'
      ) {
        return {
          level: 'nitesuki',
          matePlies: topPlies,
        };
      }
    }
  }

  return resolved;
}

export interface MateTsumeroSearchOptions {
  mateMaxPlies?: 1 | 3 | 5;
  mateMaxTimeMs?: number;
  mateMaxNodes?: number;
  tsumeroMaxPlies?: 1 | 3;
  tsumeroMaxTimeMs?: number;
  tsumeroMaxNodes?: number;
  evasionMaxTimeMs?: number;
  hisshiMaxTimeMs?: number;
  nitesukiMaxTimeMs?: number;
  skipHisshi?: boolean;
  skipNitesuki?: boolean;
  /** Tactical analysis from the immediately preceding ply (used to detect 詰めろ逃れの詰めろ). */
  prevAnalysis?: MateTsumeroAnalysis | null;
}

export interface CheckEvasionAnalysis {
  inCheck: boolean;
  allEvasionsMated: boolean;
  someEvasionsMate: boolean;
  maxMatePlies: 1 | 3 | null;
  safeEvasion?: ShogiMove;
  timedOut: boolean;
}

/**
 * Fast, time-bounded inspection of legal check evasions for `state.turn` while in check.
 * Checks whether ALL legal evasions still leave the opponent with a forced mate (1–3 plies),
 * or whether at least one legal evasion escapes forced mate.
 * Conservatively avoids false `allEvasionsMated` when the time budget expires.
 */
export function analyzeCheckEvasions(
  state: ShogiState,
  options?: {maxPlies?: 1 | 3; maxTimeMs?: number; maxNodesPerMove?: number},
): CheckEvasionAnalysis {
  const defender = state.turn;
  const attacker = oppositeSide(defender);

  if (state.resolution.type !== 'ONGOING' || !isInCheck(state.board, defender)) {
    return {
      inCheck: false,
      allEvasionsMated: false,
      someEvasionsMate: false,
      maxMatePlies: null,
      timedOut: false,
    };
  }

  const evasions = generateEvasionMoves(state.board, state.hands, defender);
  if (evasions.length === 0) {
    return {
      inCheck: true,
      allEvasionsMated: true,
      someEvasionsMate: true,
      maxMatePlies: 1,
      timedOut: false,
    };
  }

  const maxPlies: 1 | 3 = options?.maxPlies ?? 3;
  const maxTimeMs = options?.maxTimeMs ?? 20;
  const maxNodesPerMove = options?.maxNodesPerMove ?? 1400;
  const deadline = performance.now() + maxTimeMs;

  let safeEvasion: ShogiMove | undefined;
  let someEvasionsMate = false;
  let maxMatePlies: 1 | 3 | null = null;
  let timedOut = false;
  let inspected = 0;

  for (const ev of evasions) {
    const remainingMs = deadline - performance.now();
    if (remainingMs <= 0.5) {
      timedOut = true;
      break;
    }

    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      ev,
      defender,
    );

    // If this evasion itself delivers immediate checkmate, attacker cannot mate
    if (!hasAnyLegalMove(nb, nh, attacker, true)) {
      safeEvasion = ev;
      inspected += 1;
      break;
    }

    const perMoveBudget = Math.max(
      2,
      Math.min(8, remainingMs / Math.max(1, Math.min(4, evasions.length - inspected))),
    );
    const nextState: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: attacker,
      resolution: {type: 'ONGOING'},
    };

    const oppMate = findForcedMate(nextState, {
      maxPlies,
      maxTimeMs: perMoveBudget,
      maxNodes: maxNodesPerMove,
    });
    inspected += 1;

    if (oppMate.hasMate && (oppMate.mateInPlies === 1 || oppMate.mateInPlies === 3)) {
      someEvasionsMate = true;
      if (maxMatePlies === null || oppMate.mateInPlies > maxMatePlies) {
        maxMatePlies = oppMate.mateInPlies;
      }
    } else {
      if (!safeEvasion) {
        safeEvasion = ev;
      }
      // Once we have a verified escape AND either saw a mating branch or checked enough, stop early
      if (someEvasionsMate || inspected >= 3) {
        break;
      }
    }
  }

  const allChecked = inspected === evasions.length && !timedOut;
  const allEvasionsMated = allChecked && !safeEvasion && someEvasionsMate;

  return {
    inCheck: true,
    allEvasionsMated,
    someEvasionsMate,
    maxMatePlies: allEvasionsMated ? maxMatePlies : null,
    safeEvasion,
    timedOut,
  };
}

/**
 * Strictly checks Shogi Tsumero (詰めろ) on the side currently to move (`state.turn`).
 * By official Shogi definition:
 * - The game must be ONGOING and `state.turn` must NOT currently be in check (check is 王手, not 詰めろ).
 * - Simulate a null move (switch side-to-move to opponent without changing board or hands).
 * - If the opponent has a forced mate within `maxPlies` (1手詰 or 3手詰), then `state.turn` is in 詰めろ.
 */
export function findTsumero(
  state: ShogiState,
  options?: TsumeroSearchOptions,
): TsumeroInfo {
  const defender = state.turn;
  const attacker = oppositeSide(defender);

  if (state.resolution.type !== 'ONGOING' || isInCheck(state.board, defender)) {
    return {
      isTsumero: false,
      defender,
      attacker,
      threatMatePlies: null,
      timedOut: false,
    };
  }

  const nullMoveState: ShogiState = {
    ...state,
    turn: attacker,
  };

  const maxPlies: 1 | 3 = options?.maxPlies ?? 3;
  const maxTimeMs = options?.maxTimeMs ?? 20;
  const maxNodes = options?.maxNodes ?? 4200;

  const threat = findForcedMate(nullMoveState, {
    maxPlies,
    maxTimeMs,
    maxNodes,
  });

  if (
    threat.hasMate &&
    (threat.mateInPlies === 1 || threat.mateInPlies === 3)
  ) {
    return {
      isTsumero: true,
      defender,
      attacker,
      threatMatePlies: threat.mateInPlies,
      threatMove: threat.firstMove,
      timedOut: false,
    };
  }

  return {
    isTsumero: false,
    defender,
    attacker,
    threatMatePlies: null,
    timedOut: Boolean(threat.timedOut),
  };
}

// ============================================================================
// AUTHENTIC SHOGI 必至 / 無駄王手 (FUTILE CHECK) VERIFICATION ENGINE
// Shared Single Source of Truth for findHisshi, analyzeDefenseAssist & AI
// ============================================================================

export interface DefenseVerifyResult {
  /** True ONLY if this move genuinely breaks attacker's threat (not mated within mateDepth, and not a futile check). */
  isTrueDefense: boolean;
  /** True if this move checkmates or forces a counter-mate against attackerSide. */
  isCounterMate: boolean;
  /** True if this move failed specifically because it was a futile delaying check (無駄王手). */
  isFutileCheck: boolean;
  /** Forced mate ply depth attacker achieves if this defense fails (1 | 3 | 5), or null. */
  matePlies: 1 | 3 | 5 | null;
  /** True if time or node budget expired before full mathematical proof. */
  timedOut: boolean;
}

interface MateMemoEntry {
  hasMate: boolean;
  mateInPlies: 1 | 3 | 5 | null;
  firstMove?: ShogiMove;
}

export interface DefenseVerifyContext {
  deadline: number;
  nodes: number;
  maxNodes: number;
  mateMemo: Map<string, MateMemoEntry>;
  noDefenseMemo: Map<string, boolean>;
  lastKillerMate1?: ShogiMove;
  lastKillerMate3?: ShogiMove;
}

export interface DefenseVerifyOptions {
  /** Mate verification depth (default 5: consistently checks 1 -> 3 -> 5 plies). */
  mateDepth?: 1 | 3 | 5;
  /** Maximum consecutive futile delaying checks to refute (default 2). */
  delayBudget?: number;
  /** Time budget in ms when no shared ctx is supplied (default 42). */
  maxTimeMs?: number;
  /** Shared node budget when no shared ctx is supplied (default 18000). */
  maxNodes?: number;
  /** Optional known tsumero threatMove for fast killer-mate checking. */
  hintThreatMove?: ShogiMove;
  /** Optional pre-applied `(board, hands)` after `move` to avoid redundant board cloning. */
  preApplied?: {board: Board; hands: Hands};
  /** Optional shared memoization & budget context across moves of a position. */
  ctx?: DefenseVerifyContext;
}

// Bounded LRU cache of deterministic (non-timed-out) per-move defense verifications
// so findHisshi and analyzeDefenseAssist share O(1) exact results on the same position!
const MAX_DEFENSE_VERIFY_CACHE = 512;
const defenseVerifyLru = new Map<string, DefenseVerifyResult>();

export function clearDefenseVerifyCache(): void {
  defenseVerifyLru.clear();
}

function getMoveSigCompact(move: ShogiMove): string {
  if (move.isDrop) {
    return `D:${move.pieceType}:${move.toRow},${move.toCol}`;
  }
  return `M:${move.fromRow},${move.fromCol}:${move.toRow},${move.toCol}:${move.promote ? 1 : 0}`;
}

function getCachedDefenseVerify(key: string): DefenseVerifyResult | undefined {
  const val = defenseVerifyLru.get(key);
  if (val === undefined) return undefined;
  defenseVerifyLru.delete(key);
  defenseVerifyLru.set(key, val);
  return val;
}

function setCachedDefenseVerify(key: string, val: DefenseVerifyResult): void {
  if (val.timedOut) return;
  if (defenseVerifyLru.has(key)) {
    defenseVerifyLru.delete(key);
  } else if (defenseVerifyLru.size >= MAX_DEFENSE_VERIFY_CACHE) {
    const oldest = defenseVerifyLru.keys().next().value;
    if (oldest !== undefined) {
      defenseVerifyLru.delete(oldest);
    }
  }
  defenseVerifyLru.set(key, val);
}

export function createDefenseVerifyContext(
  maxTimeMs = 42,
  maxNodes = 18000,
  hintThreatMove?: ShogiMove,
): DefenseVerifyContext {
  return {
    deadline: performance.now() + maxTimeMs,
    nodes: 0,
    maxNodes,
    mateMemo: new Map(),
    noDefenseMemo: new Map(),
    lastKillerMate1: hintThreatMove,
  };
}

/**
 * Ultra-fast (< 0.01ms) killer-move check: tests if `killerMove` is still legal on `(board, hands)`
 * for `attacker` and immediately delivers 1-ply checkmate (excluding illegal 打ち歩詰め).
 */
function tryQuickOnePlyKillerMate(
  board: Board,
  hands: Hands,
  attacker: Side,
  killerMove?: ShogiMove,
): ShogiMove | null {
  if (!killerMove) return null;
  if (killerMove.isDrop && killerMove.pieceType === 'P') return null;

  const defender = oppositeSide(attacker);
  if (killerMove.isDrop) {
    const hType = killerMove.pieceType as HandPieceType;
    if (hands[attacker][hType] <= 0) return null;
    if (board[killerMove.toRow]?.[killerMove.toCol] !== null) return null;
    if (mustPromote(hType, killerMove.toRow, attacker)) return null;
  } else {
    if (killerMove.fromRow === undefined || killerMove.fromCol === undefined) {
      return null;
    }
    const p = board[killerMove.fromRow]?.[killerMove.fromCol];
    if (!p || p.side !== attacker || p.type !== killerMove.pieceType) {
      return null;
    }
    const targets = getPseudoBoardTargets(
      board,
      killerMove.fromRow,
      killerMove.fromCol,
    );
    let reachable = false;
    for (let i = 0; i < targets.length; i++) {
      if (
        targets[i][0] === killerMove.toRow &&
        targets[i][1] === killerMove.toCol
      ) {
        reachable = true;
        break;
      }
    }
    if (!reachable) return null;
    if (
      killerMove.promote &&
      (p.promoted ||
        !canPromotePieceType(p.type) ||
        (!isInPromotionZone(killerMove.fromRow, attacker) &&
          !isInPromotionZone(killerMove.toRow, attacker)))
    ) {
      return null;
    }
    if (
      !killerMove.promote &&
      !p.promoted &&
      mustPromote(p.type, killerMove.toRow, attacker)
    ) {
      return null;
    }
  }

  const {board: nb, hands: nh} = applyMoveRaw(
    board,
    hands,
    killerMove,
    attacker,
  );
  if (isInCheck(nb, attacker) || !isInCheck(nb, defender)) {
    return null;
  }
  if (!hasAnyEvasion(nb, nh, defender)) {
    return killerMove;
  }
  return null;
}

/**
 * Memoized, consistent `1 -> 3 -> 5` ply forced-mate test for `attacker` on `(board, hands)`.
 */
function checkAttackerForcedMateConsistent(
  board: Board,
  hands: Hands,
  attacker: Side,
  mateDepth: 1 | 3 | 5,
  ctx: DefenseVerifyContext,
  hintMove?: ShogiMove,
): {
  hasMate: boolean;
  mateInPlies: 1 | 3 | 5 | null;
  firstMove?: ShogiMove;
  timedOut: boolean;
} {
  const posKey = computePositionKey(board, hands, attacker);
  const fullKey = `${posKey}|${mateDepth}`;
  const exactMemo = ctx.mateMemo.get(fullKey);
  if (exactMemo) {
    return {...exactMemo, timedOut: false};
  }
  // Check if a shallower cached search already found a forced mate!
  if (mateDepth >= 3) {
    const m1Cached = ctx.mateMemo.get(`${posKey}|1`);
    if (m1Cached?.hasMate) {
      return {...m1Cached, timedOut: false};
    }
  }
  if (mateDepth >= 5) {
    const m3Cached = ctx.mateMemo.get(`${posKey}|3`);
    if (m3Cached?.hasMate) {
      return {...m3Cached, timedOut: false};
    }
  }

  // Step 1: Exhaustive, zero-pruning 1-ply mate check (killer move first!)
  ctx.nodes += 1;
  const quick1 =
    tryQuickOnePlyKillerMate(board, hands, attacker, ctx.lastKillerMate1) ??
    (hintMove && hintMove !== ctx.lastKillerMate1
      ? tryQuickOnePlyKillerMate(board, hands, attacker, hintMove)
      : null);
  const mate1 = quick1 ?? findOnePlyMate(board, hands, attacker);
  if (mate1) {
    ctx.lastKillerMate1 = mate1;
    const entry: MateMemoEntry = {
      hasMate: true,
      mateInPlies: 1,
      firstMove: mate1,
    };
    ctx.mateMemo.set(`${posKey}|1`, entry);
    ctx.mateMemo.set(fullKey, entry);
    return {...entry, timedOut: false};
  }
  ctx.mateMemo.set(`${posKey}|1`, {hasMate: false, mateInPlies: null});

  if (mateDepth <= 1) {
    return {hasMate: false, mateInPlies: null, timedOut: false};
  }

  const remMs3 = ctx.deadline - performance.now();
  const remNodes3 = ctx.maxNodes - ctx.nodes;
  if (remMs3 <= 0.4 || remNodes3 <= 40) {
    return {hasMate: false, mateInPlies: null, timedOut: true};
  }

  const tempState: ShogiState = {
    board,
    hands,
    turn: attacker,
    moveCount: 0,
    lastMove: null,
    kifu: [],
    history: [],
    resolution: {type: 'ONGOING'},
  };

  // Step 2: 3-ply forced mate check (skip if already proven NO_MATE at depth 3)
  const cached3 = ctx.mateMemo.get(`${posKey}|3`);
  if (!cached3) {
    const mate3 = findForcedMate(tempState, {
      minPlies: 3,
      maxPlies: 3,
      maxTimeMs: Math.min(8.5, remMs3),
      maxNodes: Math.min(2600, remNodes3),
      hintFirstMove: ctx.lastKillerMate3 ?? hintMove,
    });
    ctx.nodes += mate3.nodesUsed ?? 1;
    if (mate3.hasMate) {
      ctx.lastKillerMate3 = mate3.firstMove;
      const entry: MateMemoEntry = {
        hasMate: true,
        mateInPlies: 3,
        firstMove: mate3.firstMove,
      };
      ctx.mateMemo.set(`${posKey}|3`, entry);
      ctx.mateMemo.set(fullKey, entry);
      return {...entry, timedOut: false};
    }
    if (mate3.timedOut) {
      return {hasMate: false, mateInPlies: null, timedOut: true};
    }
    ctx.mateMemo.set(`${posKey}|3`, {hasMate: false, mateInPlies: null});
  }

  if (mateDepth <= 3) {
    return {hasMate: false, mateInPlies: null, timedOut: false};
  }

  const remMs5 = ctx.deadline - performance.now();
  const remNodes5 = ctx.maxNodes - ctx.nodes;
  if (remMs5 <= 0.6 || remNodes5 <= 80) {
    return {hasMate: false, mateInPlies: null, timedOut: true};
  }

  // Step 3: 5-ply forced mate check
  const mate5 = findForcedMate(tempState, {
    minPlies: 5,
    maxPlies: 5,
    maxTimeMs: Math.min(14, remMs5),
    maxNodes: Math.min(4800, remNodes5),
    hintFirstMove: ctx.lastKillerMate3 ?? hintMove,
  });
  ctx.nodes += mate5.nodesUsed ?? 1;
  if (mate5.hasMate) {
    const entry: MateMemoEntry = {
      hasMate: true,
      mateInPlies: 5,
      firstMove: mate5.firstMove,
    };
    ctx.mateMemo.set(fullKey, entry);
    return {...entry, timedOut: false};
  }
  if (mate5.timedOut) {
    return {hasMate: false, mateInPlies: null, timedOut: true};
  }

  ctx.mateMemo.set(fullKey, {hasMate: false, mateInPlies: null});
  return {hasMate: false, mateInPlies: null, timedOut: false};
}

/**
 * Orders legal defensive moves of `defender` so likely real defenses (King escapes,
 * threat-square blocks, captures near King, adjacent guards) are tested first.
 */
function scoreDefenseMoveOrder(
  m: ShogiMove,
  defKing: [number, number] | null,
  threatMove?: ShogiMove,
): number {
  let prio = 0;
  if (m.pieceType === 'K') prio += 420;
  if (
    threatMove &&
    m.toRow === threatMove.toRow &&
    m.toCol === threatMove.toCol
  ) {
    prio += 390;
  }
  if (
    threatMove &&
    !threatMove.isDrop &&
    threatMove.fromRow !== undefined &&
    threatMove.fromCol !== undefined &&
    m.toRow === threatMove.fromRow &&
    m.toCol === threatMove.fromCol
  ) {
    prio += 360;
  }
  if (defKing) {
    const toDist = Math.max(
      Math.abs(m.toRow - defKing[0]),
      Math.abs(m.toCol - defKing[1]),
    );
    if (m.captured && toDist <= 2) prio += 310;
    if (toDist <= 1) prio += 230;
    else if (toDist <= 2) prio += 110;
    if (!m.isDrop && m.fromRow !== undefined && m.fromCol !== undefined) {
      const fromDist = Math.max(
        Math.abs(m.fromRow - defKing[0]),
        Math.abs(m.fromCol - defKing[1]),
      );
      if (fromDist === 1) prio += 180;
    }
  }
  if (m.captured) prio += 80;
  return prio;
}

/**
 * Tests whether `defender` has ANY genuine defense in `(board, hands)` against `attacker`'s
 * threat (checking non-check defenses FIRST for fail-fast speed, then checking moves within
 * `delayBudget`).
 */
function hasAnyTrueDefenseInPosition(
  board: Board,
  hands: Hands,
  defender: Side,
  mateDepth: 1 | 3 | 5,
  delayBudget: number,
  hintThreatMove: ShogiMove | undefined,
  ctx: DefenseVerifyContext,
): {hasDefense: boolean; timedOut: boolean} {
  const posKey = computePositionKey(board, hands, defender);
  const memoKey = `${posKey}|${mateDepth}|${delayBudget}`;
  const memoVal = ctx.noDefenseMemo.get(memoKey);
  if (memoVal !== undefined) {
    return {hasDefense: memoVal, timedOut: false};
  }

  const attacker = oppositeSide(defender);
  const legalMoves = isInCheck(board, defender)
    ? generateEvasionMoves(board, hands, defender)
    : getLegalMoves(board, hands, defender);

  if (legalMoves.length === 0) {
    ctx.noDefenseMemo.set(memoKey, false);
    return {hasDefense: false, timedOut: false};
  }

  const defKing = findKing(board, defender);
  const nonChecks: {
    move: ShogiMove;
    nb: Board;
    nh: Hands;
    prio: number;
  }[] = [];
  const checks: {
    move: ShogiMove;
    nb: Board;
    nh: Hands;
    prio: number;
  }[] = [];

  for (let i = 0; i < legalMoves.length; i++) {
    const m = legalMoves[i];
    const {board: nb, hands: nh} = applyMoveRaw(board, hands, m, defender);
    const prio = scoreDefenseMoveOrder(m, defKing, hintThreatMove);
    if (isInCheck(nb, attacker)) {
      checks.push({move: m, nb, nh, prio});
    } else {
      nonChecks.push({move: m, nb, nh, prio});
    }
  }

  nonChecks.sort((a, b) => b.prio - a.prio);

  // 1. Test ALL non-check moves FIRST (fail-fast: exits in ~1ms if any real defense exists)
  for (let i = 0; i < nonChecks.length; i++) {
    if (performance.now() > ctx.deadline || ctx.nodes >= ctx.maxNodes) {
      return {hasDefense: true, timedOut: true};
    }
    const item = nonChecks[i];
    const mateRes = checkAttackerForcedMateConsistent(
      item.nb,
      item.nh,
      attacker,
      mateDepth,
      ctx,
      hintThreatMove,
    );
    if (mateRes.timedOut) {
      return {hasDefense: true, timedOut: true};
    }
    if (!mateRes.hasMate) {
      ctx.noDefenseMemo.set(memoKey, true);
      return {hasDefense: true, timedOut: false};
    }
  }

  // 2. All non-check moves failed! Now evaluate checking moves:
  //    - Immediate checkmate against attacker is ALWAYS a genuine winning defense.
  //    - If delayBudget > 0, recursively verify remaining checks with delayBudget - 1.
  //    - If delayBudget === 0, require immediate checkmate / forced counter-mate (already checked above).
  for (let i = 0; i < checks.length; i++) {
    const item = checks[i];
    if (!hasAnyEvasion(item.nb, item.nh, attacker)) {
      // Official rule check: pawn drop mate is already excluded by getLegalMoves, so valid checkmate!
      ctx.noDefenseMemo.set(memoKey, true);
      return {hasDefense: true, timedOut: false};
    }
    if (delayBudget > 0) {
      if (performance.now() > ctx.deadline || ctx.nodes >= ctx.maxNodes) {
        return {hasDefense: true, timedOut: true};
      }
      const subRes = verifyDefenseMoveAgainstTsumero(
        board,
        hands,
        defender,
        item.move,
        {
          mateDepth,
          delayBudget,
          hintThreatMove,
          preApplied: {board: item.nb, hands: item.nh},
          ctx,
        },
      );
      if (subRes.timedOut) {
        return {hasDefense: true, timedOut: true};
      }
      if (subRes.isTrueDefense) {
        ctx.noDefenseMemo.set(memoKey, true);
        return {hasDefense: true, timedOut: false};
      }
    }
  }

  ctx.noDefenseMemo.set(memoKey, false);
  return {hasDefense: false, timedOut: false};
}

/**
 * Shared authentic Shogi defense verifier for BOTH `findHisshi` and `analyzeDefenseAssist`.
 *
 * - Case A (non-checking move): checks `attacker` forced mate consistently at `1 -> 3 -> 5` plies.
 * - Case B (checking move): checks if `move` checkmates or forces counter-mate on `attacker`;
 *   otherwise searches for a clean refuting evasion `r` by `attacker` after which `defender`
 *   still cannot mate `attacker` AND still has NO true defense (peeling up to `delayBudget`
 *   consecutive futile delaying checks / 無駄王手).
 */
export function verifyDefenseMoveAgainstTsumero(
  board: Board,
  hands: Hands,
  defenderSide: Side,
  move: ShogiMove,
  options?: DefenseVerifyOptions,
): DefenseVerifyResult {
  const mateDepth: 1 | 3 | 5 = options?.mateDepth ?? 5;
  const delayBudget = options?.delayBudget ?? 2;
  const attackerSide = oppositeSide(defenderSide);

  const posKey = computePositionKey(board, hands, defenderSide);
  const cacheKey = `${posKey}|${getMoveSigCompact(move)}|${mateDepth}|${delayBudget}`;
  const cached = getCachedDefenseVerify(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const ctx =
    options?.ctx ??
    createDefenseVerifyContext(
      options?.maxTimeMs ?? 42,
      options?.maxNodes ?? 18000,
      options?.hintThreatMove,
    );

  const {board: nb, hands: nh} =
    options?.preApplied ?? applyMoveRaw(board, hands, move, defenderSide);

  // If `move` checkmates `attackerSide` outright -> genuine winning defense!
  const givesCheck = isInCheck(nb, attackerSide);
  if (givesCheck) {
    if (!hasAnyEvasion(nb, nh, attackerSide)) {
      const winRes: DefenseVerifyResult = {
        isTrueDefense: true,
        isCounterMate: true,
        isFutileCheck: false,
        matePlies: null,
        timedOut: false,
      };
      setCachedDefenseVerify(cacheKey, winRes);
      return winRes;
    }
  } else if (!hasAnyLegalMove(nb, nh, attackerSide, true)) {
    const winRes: DefenseVerifyResult = {
      isTrueDefense: true,
      isCounterMate: true,
      isFutileCheck: false,
      matePlies: null,
      timedOut: false,
    };
    setCachedDefenseVerify(cacheKey, winRes);
    return winRes;
  }

  // ==========================================================================
  // CASE A: `move` does NOT give check to `attackerSide`
  // ==========================================================================
  if (!givesCheck) {
    const mateRes = checkAttackerForcedMateConsistent(
      nb,
      nh,
      attackerSide,
      mateDepth,
      ctx,
      options?.hintThreatMove,
    );
    if (mateRes.hasMate) {
      const failRes: DefenseVerifyResult = {
        isTrueDefense: false,
        isCounterMate: false,
        isFutileCheck: false,
        matePlies: mateRes.mateInPlies,
        timedOut: false,
      };
      setCachedDefenseVerify(cacheKey, failRes);
      return failRes;
    }
    const okRes: DefenseVerifyResult = {
      isTrueDefense: true,
      isCounterMate: false,
      isFutileCheck: false,
      matePlies: null,
      timedOut: mateRes.timedOut,
    };
    if (!okRes.timedOut) {
      setCachedDefenseVerify(cacheKey, okRes);
    }
    return okRes;
  }

  // ==========================================================================
  // CASE B: `move` GIVES CHECK to `attackerSide` — Futile Check (無駄王手) Test
  // ==========================================================================
  const evasions = generateEvasionMoves(nb, nh, attackerSide);
  if (evasions.length === 0) {
    const winRes: DefenseVerifyResult = {
      isTrueDefense: true,
      isCounterMate: true,
      isFutileCheck: false,
      matePlies: null,
      timedOut: false,
    };
    setCachedDefenseVerify(cacheKey, winRes);
    return winRes;
  }

  const defKing = findKing(nb, defenderSide);
  const checkR = move.toRow;
  const checkC = move.toCol;

  // Sort attacker's evasions so the cleanest refutations (safe captures of the checking
  // piece and safe King sidesteps that don't disturb attacker's mating net) are tested FIRST!
  const sortedEvasions = evasions
    .map((r) => {
      let prio = 0;
      const capturesChecker = r.toRow === checkR && r.toCol === checkC;
      if (capturesChecker) {
        prio += r.pieceType === 'K' ? 430 : 520;
        if (!r.isDrop && r.fromRow !== undefined && r.fromCol !== undefined && defKing) {
          const fromDistDef = Math.max(
            Math.abs(r.fromRow - defKing[0]),
            Math.abs(r.fromCol - defKing[1]),
          );
          if (fromDistDef >= 3) prio += 70; // Doesn't pull an attacker away from defender's King
        }
      } else if (r.pieceType === 'K') {
        prio += 380; // Clean King sidestep: zero hand change, zero defender-King-area change!
      } else if (!r.isDrop) {
        prio += 200;
      } else {
        prio += r.pieceType === 'P' ? 120 : 90;
      }
      return {r, prio};
    })
    .sort((a, b) => b.prio - a.prio);

  const maxEvasionsToTest = Math.min(sortedEvasions.length, 10);
  let allTestedEvasionsCounterMated = true;
  let sawTimeout = false;

  for (let i = 0; i < maxEvasionsToTest; i++) {
    if (performance.now() > ctx.deadline || ctx.nodes >= ctx.maxNodes) {
      sawTimeout = true;
      break;
    }

    const r = sortedEvasions[i].r;
    const {board: rb, hands: rh} = applyMoveRaw(nb, nh, r, attackerSide);

    // 1. Did attacker's evasion itself checkmate defender?
    const defInCheckAfterR = isInCheck(rb, defenderSide);
    if (defInCheckAfterR) {
      if (!hasAnyEvasion(rb, rh, defenderSide)) {
        const refuted: DefenseVerifyResult = {
          isTrueDefense: false,
          isCounterMate: false,
          isFutileCheck: true,
          matePlies: 1,
          timedOut: false,
        };
        setCachedDefenseVerify(cacheKey, refuted);
        return refuted;
      }
    } else if (!hasAnyLegalMove(rb, rh, defenderSide, true)) {
      const refuted: DefenseVerifyResult = {
        isTrueDefense: false,
        isCounterMate: false,
        isFutileCheck: true,
        matePlies: 1,
        timedOut: false,
      };
      setCachedDefenseVerify(cacheKey, refuted);
      return refuted;
    }

    // 2. Does defender have an immediate counter-mate (<= 3 plies) against attacker in (rb, rh)?
    const defCounter1 = findOnePlyMate(rb, rh, defenderSide);
    if (defCounter1) {
      continue;
    }
    const remCounterMs = ctx.deadline - performance.now();
    if (remCounterMs > 1.2 && ctx.nodes < ctx.maxNodes) {
      const counterState: ShogiState = {
        board: rb,
        hands: rh,
        turn: defenderSide,
        moveCount: 0,
        lastMove: r,
        kifu: [],
        history: [],
        resolution: {type: 'ONGOING'},
      };
      const defCounter3 = findForcedMate(counterState, {
        minPlies: 3,
        maxPlies: 3,
        maxTimeMs: Math.min(3.8, remCounterMs),
        maxNodes: Math.min(900, Math.max(100, ctx.maxNodes - ctx.nodes)),
      });
      ctx.nodes += defCounter3.nodesUsed ?? 1;
      if (defCounter3.hasMate) {
        continue;
      }
    }
    allTestedEvasionsCounterMated = false;

    // 3. If attacker's evasion put defender in check, verify whether ALL defender evasions still fail!
    if (defInCheckAfterR) {
      const stillDef = hasAnyTrueDefenseInPosition(
        rb,
        rh,
        defenderSide,
        mateDepth,
        Math.max(0, delayBudget - 1),
        options?.hintThreatMove,
        ctx,
      );
      if (stillDef.timedOut) {
        sawTimeout = true;
        continue;
      }
      if (!stillDef.hasDefense) {
        const refuted: DefenseVerifyResult = {
          isTrueDefense: false,
          isCounterMate: false,
          isFutileCheck: true,
          matePlies: 1,
          timedOut: false,
        };
        setCachedDefenseVerify(cacheKey, refuted);
        return refuted;
      }
      continue;
    }

    // 4. Defender is NOT in check: check whether attacker STILL has a forced mate if defender passes (詰めろ)
    const stillTsumero = checkAttackerForcedMateConsistent(
      rb,
      rh,
      attackerSide,
      mateDepth,
      ctx,
      options?.hintThreatMove,
    );
    if (stillTsumero.timedOut) {
      sawTimeout = true;
      continue;
    }
    if (!stillTsumero.hasMate) {
      // Attacker's evasion broke attacker's own mate threat -> this evasion does NOT refute `move`
      continue;
    }

    // 5. Attacker STILL threatens mate -> check whether defender STILL has NO real defense in (rb, rh)!
    const defAfterR = hasAnyTrueDefenseInPosition(
      rb,
      rh,
      defenderSide,
      mateDepth,
      Math.max(0, delayBudget - 1),
      stillTsumero.firstMove ?? options?.hintThreatMove,
      ctx,
    );
    if (defAfterR.timedOut) {
      sawTimeout = true;
      continue;
    }
    if (!defAfterR.hasDefense) {
      // Attacker has a clean refuting evasion `r` preserving unstoppable mate -> futile check (無駄王手)!
      const refuted: DefenseVerifyResult = {
        isTrueDefense: false,
        isCounterMate: false,
        isFutileCheck: true,
        matePlies: stillTsumero.mateInPlies,
        timedOut: false,
      };
      setCachedDefenseVerify(cacheKey, refuted);
      return refuted;
    }
  }

  // No refuting evasion found -> genuine saving check (or forced counter-mate)!
  const isCounterMate =
    !sawTimeout &&
    allTestedEvasionsCounterMated &&
    maxEvasionsToTest === evasions.length;
  const okRes: DefenseVerifyResult = {
    isTrueDefense: true,
    isCounterMate,
    isFutileCheck: false,
    matePlies: null,
    timedOut: sawTimeout,
  };
  if (!sawTimeout) {
    setCachedDefenseVerify(cacheKey, okRes);
  }
  return okRes;
}

/**
 * Boolean helper shared across `findHisshi`, `analyzeDefenseAssist`, and `endgameAnalyzer`:
 * returns `true` IF AND ONLY IF `move` by `defenderSide` genuinely breaks `attackerSide`'s
 * Tsumero threat (checking `1 -> 3 -> 5` plies consistently and refuting futile checks / 無駄王手).
 */
export function isTrueDefenseAgainstTsumero(
  board: Board,
  hands: Hands,
  defenderSide: Side,
  move: ShogiMove,
  mateDepth: 1 | 3 | 5 = 5,
  delayBudget = 2,
  options?: Omit<DefenseVerifyOptions, 'mateDepth' | 'delayBudget'>,
): boolean {
  return verifyDefenseMoveAgainstTsumero(board, hands, defenderSide, move, {
    ...options,
    mateDepth,
    delayBudget,
  }).isTrueDefense;
}

/**
 * Strict, fail-fast, authentic Shogi Brinkmate (必至) detector.
 * Shares the EXACT `verifyDefenseMoveAgainstTsumero` helper (`1 -> 3 -> 5` plies + `無駄王手`
 * exclusion with `delayBudget = 2`) with `analyzeDefenseAssist` so `戦況パネル`, `棋譜バッジ`,
 * and `受けアシスト` are guaranteed to agree as a single source of truth.
 *
 * Performance: orders non-check defenses BEFORE checking moves so non-必至 positions fail-fast
 * in ~1-3ms without ever entering futile-check recursion, and shares a bounded LRU cache.
 */
export function findHisshi(
  state: ShogiState,
  tsumero: TsumeroInfo,
  options?: {
    maxTimeMs?: number;
    maxPlies?: 1 | 3 | 5;
    delayBudget?: number;
    ctx?: DefenseVerifyContext;
  },
): HisshiInfo {
  const defender = state.turn;
  const attacker = oppositeSide(defender);

  if (
    state.resolution.type !== 'ONGOING' ||
    !tsumero.isTsumero ||
    tsumero.defender !== defender ||
    isInCheck(state.board, defender)
  ) {
    return {
      isHisshi: false,
      defender,
      attacker,
      threatMatePlies: null,
      hadFutileCheck: false,
      timedOut: false,
    };
  }

  const legalMoves = getLegalMoves(state.board, state.hands, defender);
  if (legalMoves.length === 0) {
    return {
      isHisshi: false,
      defender,
      attacker,
      threatMatePlies: null,
      hadFutileCheck: false,
      timedOut: false,
    };
  }

  const defKing = findKing(state.board, defender);
  const threatMove = tsumero.threatMove;

  // Partition legal moves into non-checks (tested FIRST for ~1-3ms fail-fast exit) and checks (tested LAST)
  const nonChecks: {move: ShogiMove; nb: Board; nh: Hands; prio: number}[] = [];
  const checks: {move: ShogiMove; nb: Board; nh: Hands; prio: number}[] = [];

  for (let i = 0; i < legalMoves.length; i++) {
    const m = legalMoves[i];
    const {board: nb, hands: nh} = applyMoveRaw(
      state.board,
      state.hands,
      m,
      defender,
    );
    const prio = scoreDefenseMoveOrder(m, defKing, threatMove);
    if (isInCheck(nb, attacker)) {
      checks.push({move: m, nb, nh, prio});
    } else {
      nonChecks.push({move: m, nb, nh, prio});
    }
  }

  nonChecks.sort((a, b) => b.prio - a.prio);
  checks.sort((a, b) => b.prio - a.prio);

  const maxTimeMs = options?.maxTimeMs ?? 42;
  const maxPlies: 1 | 3 | 5 = options?.maxPlies ?? 5;
  const delayBudget = options?.delayBudget ?? 2;
  const ctx =
    options?.ctx ?? createDefenseVerifyContext(maxTimeMs, 18000, threatMove);

  // 1. Test non-check moves FIRST
  for (let i = 0; i < nonChecks.length; i++) {
    if (performance.now() > ctx.deadline || ctx.nodes >= ctx.maxNodes) {
      return {
        isHisshi: false,
        defender,
        attacker,
        threatMatePlies: null,
        hadFutileCheck: false,
        timedOut: true,
      };
    }
    const item = nonChecks[i];
    const ver = verifyDefenseMoveAgainstTsumero(
      state.board,
      state.hands,
      defender,
      item.move,
      {
        mateDepth: maxPlies,
        delayBudget,
        hintThreatMove: threatMove,
        preApplied: {board: item.nb, hands: item.nh},
        ctx,
      },
    );
    if (ver.isTrueDefense || ver.timedOut) {
      return {
        isHisshi: false,
        defender,
        attacker,
        threatMatePlies: null,
        hadFutileCheck: false,
        timedOut: ver.timedOut,
      };
    }
  }

  // 2. All non-check moves failed! Verify checking moves (excluding 無駄王手 / futile delaying checks)
  let hadFutileCheck = false;
  for (let i = 0; i < checks.length; i++) {
    if (performance.now() > ctx.deadline || ctx.nodes >= ctx.maxNodes) {
      return {
        isHisshi: false,
        defender,
        attacker,
        threatMatePlies: null,
        hadFutileCheck,
        timedOut: true,
      };
    }
    const item = checks[i];
    const ver = verifyDefenseMoveAgainstTsumero(
      state.board,
      state.hands,
      defender,
      item.move,
      {
        mateDepth: maxPlies,
        delayBudget,
        hintThreatMove: threatMove,
        preApplied: {board: item.nb, hands: item.nh},
        ctx,
      },
    );
    if (ver.isFutileCheck) {
      hadFutileCheck = true;
    }
    if (ver.isTrueDefense || ver.timedOut) {
      return {
        isHisshi: false,
        defender,
        attacker,
        threatMatePlies: null,
        hadFutileCheck,
        timedOut: ver.timedOut,
      };
    }
  }

  return {
    isHisshi: true,
    defender,
    attacker,
    threatMatePlies: tsumero.threatMatePlies,
    hadFutileCheck,
    timedOut: false,
  };
}

/**
 * Generates top high-priority non-checking attacking moves for `attacker` near `defKing`
 * (landings/drops within Chebyshev distance <= 2, or captures/promotions within distance <= 3)
 * for fast 二手すき (2-move mate threat) detection.
 */
function generateNitesukiCandidates(
  board: Board,
  hands: Hands,
  attacker: Side,
  defKing: [number, number],
  maxCandidates = 18,
): ShogiMove[] {
  const defender = oppositeSide(attacker);
  const [kr, kc] = defKing;
  const scored: {move: ShogiMove; score: number}[] = [];

  // 1. On-board attacking moves near defender's King
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== attacker) continue;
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
        if (isInCheck(nb, attacker)) continue;
        if (isInCheck(nb, defender)) continue; // Non-checking setup moves only

        let s = 0;
        if (dist === 1) s += 260;
        else if (dist === 2) s += 140;
        else s += 60;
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

  // 2. Drops within Chebyshev distance <= 2 of defender's King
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
        if (isInCheck(nb, attacker)) continue;
        if (isInCheck(nb, defender)) continue; // Non-checking setup moves only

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
  return scored.slice(0, maxCandidates).map((x) => x.move);
}

/**
 * Fast, time-bounded 二手すき (2-move mate threat / two-tempo threat) detector.
 * Only runs when `state.turn` (defender `D`) is NOT in check, NOT in immediate mate,
 * NOT in 詰めろ, and NOT in 必至.
 * Simulates defender passing turn 1, tries top ~18 high-priority non-checking setup moves
 * near `D`'s King, simulates defender passing turn 2, and checks for a fast 1-ply forced mate
 * (plus 3-ply on top candidates if budget remains). Fails fast on the first winning setup move.
 */
export function findNitesuki(
  state: ShogiState,
  options?: {maxTimeMs?: number; maxCandidates?: number},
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

  const maxTimeMs = options?.maxTimeMs ?? 16;
  const maxCandidates = options?.maxCandidates ?? 18;
  const deadline = performance.now() + maxTimeMs;

  const candidates = generateNitesukiCandidates(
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
      timedOut: false,
    };
  }

  const applied: {move: ShogiMove; board: Board; hands: Hands}[] = [];
  let timedOut = false;

  // Pass 1: Fast 1-ply mate check on free turn 2 across all candidate setup moves
  for (const cand of candidates) {
    const remaining = deadline - performance.now();
    if (remaining <= 0.4) {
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

    const pass2State: ShogiState = {
      ...state,
      board: nb,
      hands: nh,
      turn: attacker,
      resolution: {type: 'ONGOING'},
    };
    const mate1 = findForcedMate(pass2State, {
      maxPlies: 1,
      maxTimeMs: Math.min(2.2, remaining),
      maxNodes: 300,
    });
    if (mate1.hasMate) {
      return {
        isNitesuki: true,
        defender,
        attacker,
        setupMove: cand,
        followUpMatePlies: 1,
        timedOut: false,
      };
    }
  }

  // Pass 2: 3-ply mate check on top setup candidates only if ample budget remains
  const pass2Limit = Math.min(applied.length, 6);
  for (let i = 0; i < pass2Limit; i++) {
    const remaining = deadline - performance.now();
    if (remaining <= 2.5) {
      timedOut = true;
      break;
    }
    const item = applied[i];
    const pass2State: ShogiState = {
      ...state,
      board: item.board,
      hands: item.hands,
      turn: attacker,
      resolution: {type: 'ONGOING'},
    };
    const mate3 = findForcedMate(pass2State, {
      maxPlies: 3,
      maxTimeMs: Math.min(3.5, remaining),
      maxNodes: 620,
    });
    if (mate3.hasMate && (mate3.mateInPlies === 1 || mate3.mateInPlies === 3)) {
      return {
        isNitesuki: true,
        defender,
        attacker,
        setupMove: item.move,
        followUpMatePlies: mate3.mateInPlies,
        timedOut: false,
      };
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

/**
 * Combined, time-bounded real-time analysis run after every move (and Undo),
 * returning symmetric, independent status for BOTH:
 * - `playerAttack`: Player's offensive mate/hisshi/tsumero-nogare/tsumero/nitesuki against opponent's King
 * - `opponentThreat`: Opponent's offensive mate/hisshi/tsumero-nogare/tsumero/nitesuki/check threat against player's King
 *
 * Priority per side card:
 * 詰みあり (FORCED_MATE / CHECK_NO_ESCAPE) > 必至 (HISSHI) > 詰めろ逃れの詰めろ (TSUMERO_NOGARE)
 * > 詰めろ (TSUMERO) > 王手（受けあり） (CHECK_WITH_ESCAPE) > 二手すき (NITESUKI) > 詰み・詰めろなし (NONE)
 */
export function analyzeMateAndTsumero(
  state: ShogiState,
  playerSide: Side = 'SENTE',
  options?: MateTsumeroSearchOptions,
): MateTsumeroAnalysis {
  const defender = state.turn;
  const attacker = oppositeSide(defender);

  const immediateMate = findForcedMate(state, {
    maxPlies: options?.mateMaxPlies ?? 5,
    maxTimeMs: options?.mateMaxTimeMs ?? 22,
    maxNodes: options?.mateMaxNodes ?? 5500,
  });

  const tsumero = findTsumero(state, {
    maxPlies: options?.tsumeroMaxPlies ?? 3,
    maxTimeMs: options?.tsumeroMaxTimeMs ?? 20,
    maxNodes: options?.tsumeroMaxNodes ?? 4200,
  });

  const defenderInCheck =
    state.resolution.type === 'ONGOING' && isInCheck(state.board, defender);

  // 1. 必至 (Hisshi): only evaluate when defender is NOT in check, has no immediate forced mate, and IS in confirmed 詰めろ
  //    Uses the exact same 1->3->5 ply + 無駄王手 exclusion standard as analyzeDefenseAssist!
  const hisshi: HisshiInfo =
    state.resolution.type === 'ONGOING' &&
    !defenderInCheck &&
    !immediateMate.hasMate &&
    tsumero.isTsumero &&
    !options?.skipHisshi
      ? findHisshi(state, tsumero, {
          maxTimeMs: options?.hisshiMaxTimeMs ?? 42,
          maxPlies: 5,
          delayBudget: 2,
        })
      : {
          isHisshi: false,
          defender,
          attacker,
          threatMatePlies: null,
          hadFutileCheck: false,
          timedOut: false,
        };

  // 2. 詰めろ逃れの詰めろ (Tsumero-Nogare-no-Tsumero):
  //    (a) Immediately before this move, `attacker` (the mover) was facing 詰めろ or 必至
  //    (b) After this move, `defender` (to move) does NOT have an immediate forced mate against `attacker`
  //    (c) This move puts `defender`'s King into 詰めろ or 必至
  const prev = options?.prevAnalysis ?? null;
  const moverWasUnderTsumero = Boolean(
    prev &&
      ((prev.tsumero.isTsumero && prev.tsumero.defender === attacker) ||
        (prev.hisshi?.isHisshi && prev.hisshi.defender === attacker)),
  );
  const isTsumeroNogare = Boolean(
    state.resolution.type === 'ONGOING' &&
      moverWasUnderTsumero &&
      !immediateMate.hasMate &&
      tsumero.isTsumero &&
      tsumero.defender === defender,
  );
  const tsumeroNogare: TsumeroNogareInfo = {
    isTsumeroNogare,
    attacker,
    defender,
    threatMatePlies: isTsumeroNogare ? tsumero.threatMatePlies : null,
    isCounterHisshi: isTsumeroNogare && hisshi.isHisshi,
  };

  // 3. 二手すき (Nitesuki): only evaluate when NOT in check, NOT in immediate mate, NOT in 詰めろ, NOT in 必至
  const nitesuki: NitesukiInfo =
    state.resolution.type === 'ONGOING' &&
    !defenderInCheck &&
    !immediateMate.hasMate &&
    !tsumero.isTsumero &&
    !hisshi.isHisshi &&
    !options?.skipNitesuki
      ? findNitesuki(state, {
          maxTimeMs: options?.nitesukiMaxTimeMs ?? 16,
          maxCandidates: 18,
        })
      : {
          isNitesuki: false,
          defender,
          attacker,
          followUpMatePlies: null,
          timedOut: false,
        };

  // Canonical, orientation-independent threat map indexed strictly by target King side (`SENTE` | `GOTE`).
  // - `defender` (`state.turn`) is to move now: `immediateMate` attacks `attacker`'s King (`oppositeSide(defender)`).
  // - `attacker` (previous mover) threatens `defender`'s King (`state.turn`) via check / hisshi / tsumero / nitesuki.
  const kingThreats: Record<Side, SideThreatStatus> = {
    SENTE: {kind: 'NONE', plies: null},
    GOTE: {kind: 'NONE', plies: null},
  };

  if (state.resolution.type === 'ONGOING') {
    // 1. Immediate forced mate by `defender` (`state.turn`) directly threatens `attacker`'s King
    if (
      immediateMate.hasMate &&
      immediateMate.mateInPlies &&
      immediateMate.attacker === defender
    ) {
      kingThreats[attacker] = {
        kind: 'FORCED_MATE',
        plies: immediateMate.mateInPlies,
        keyMove: immediateMate.firstMove,
      };
    }

    // 2. Threat facing `defender`'s King (from `attacker`'s last move)
    // Strictly identical budget & output for both SENTE and GOTE (zero side asymmetry!)
    if (defenderInCheck) {
      const ev = analyzeCheckEvasions(state, {
        maxPlies: 3,
        maxTimeMs: options?.evasionMaxTimeMs ?? 18,
        maxNodesPerMove: 1400,
      });
      if (ev.allEvasionsMated) {
        kingThreats[defender] = {
          kind: 'CHECK_NO_ESCAPE',
          plies: ev.maxMatePlies,
          someEvasionsMate: true,
        };
      } else {
        kingThreats[defender] = {
          kind: 'CHECK_WITH_ESCAPE',
          plies: null,
          someEvasionsMate: ev.someEvasionsMate,
          keyMove: ev.safeEvasion,
        };
      }
    } else if (hisshi.isHisshi) {
      kingThreats[defender] = {
        kind: 'HISSHI',
        plies: hisshi.threatMatePlies,
        threatMove: tsumero.threatMove,
        isTsumeroNogare: tsumeroNogare.isTsumeroNogare,
      };
    } else if (tsumeroNogare.isTsumeroNogare && tsumero.threatMatePlies) {
      kingThreats[defender] = {
        kind: 'TSUMERO_NOGARE',
        plies: tsumero.threatMatePlies,
        threatMove: tsumero.threatMove,
        isTsumeroNogare: true,
      };
    } else if (tsumero.isTsumero && tsumero.threatMatePlies) {
      kingThreats[defender] = {
        kind: 'TSUMERO',
        plies: tsumero.threatMatePlies,
        threatMove: tsumero.threatMove,
      };
    } else if (nitesuki.isNitesuki) {
      kingThreats[defender] = {
        kind: 'NITESUKI',
        plies: nitesuki.followUpMatePlies,
        threatMove: nitesuki.setupMove,
      };
    }
  }

  const oppOfPlayer = oppositeSide(playerSide);
  const playerAttack = kingThreats[oppOfPlayer];
  const opponentThreat = kingThreats[playerSide];

  return {
    immediateMate,
    tsumero,
    hisshi,
    tsumeroNogare,
    nitesuki,
    kingThreats,
    playerAttack,
    opponentThreat,
  };
}

// ============================================================================
// REAL-TIME CASTLE FORMATION DETECTOR (囲い判定)
// ============================================================================

export type CastleId =
  | 'anaguma'
  | 'ginkanmuri'
  | 'takamino'
  | 'mino'
  | 'yagura'
  | 'gangi'
  | 'funagakoi';

export interface CastleDetection {
  id: CastleId;
  name: string;
  shortName: string;
  /** Distinguishes 本美濃 (2 Golds) vs 片美濃 (1 Gold) when id === 'mino'. */
  variant?: 'honmino' | 'katamino';
}

/**
 * Inspects a square in SENTE-normalized `(file 1..9, rank 1..9)` coordinates
 * (automatically rotated 180° for GOTE so `2八` maps to GOTE's `8二`, etc.).
 */
function getNormalizedPiece(
  board: Board,
  side: Side,
  file: number,
  rank: number,
): Piece | null {
  const row = side === 'SENTE' ? rank - 1 : 9 - rank;
  const col = side === 'SENTE' ? 9 - file : file - 1;
  if (!inBounds(row, col)) return null;
  const p = board[row]?.[col];
  return p && p.side === side ? p : null;
}

function hasNormPiece(
  board: Board,
  side: Side,
  file: number,
  rank: number,
  types: BasePieceType[],
  unpromotedOnly = false,
): boolean {
  const p = getNormalizedPiece(board, side, file, rank);
  if (!p) return false;
  if (unpromotedOnly && p.promoted) return false;
  return types.includes(p.type);
}

/**
 * Detects classic Shogi castle formations (囲い) in real time for both SENTE and GOTE
 * (supports both standard and mirrored flanks, e.g. 居飛車穴熊 / 振り飛車穴熊 / 左美濃).
 * Returns null at ply 0 or when no recognized castle structure is formed.
 */
export function detectCastleFormation(
  board: Board,
  side: Side,
): CastleDetection | null {
  const kingPos = findKing(board, side);
  if (!kingPos) return null;

  // Normalize King coordinates to SENTE file (1..9) & rank (1..9)
  const kFile = side === 'SENTE' ? 9 - kingPos[1] : kingPos[1] + 1;
  const kRank = side === 'SENTE' ? kingPos[0] + 1 : 9 - kingPos[0];

  // Castles reside in home camp (ranks 7..9)
  if (kRank < 7) return null;

  const isGS = (f: number, r: number) => hasNormPiece(board, side, f, r, ['G', 'S']);
  const isG = (f: number, r: number) => hasNormPiece(board, side, f, r, ['G'], true);
  const isS = (f: number, r: number) => hasNormPiece(board, side, f, r, ['S'], true);

  // 1. 穴熊 (Anaguma): King tucked deeply in corner (1九 or 9九) with adjacent Gold/Silver fortress
  if (kRank === 9 && (kFile === 1 || kFile === 9)) {
    const isRight = kFile === 1;
    const f2 = isRight ? 2 : 8;
    const f3 = isRight ? 3 : 7;
    const closeGuard = isGS(f2, 8) || isGS(f2, 9);
    let wallCount = 0;
    if (isGS(f2, 8)) wallCount += 1;
    if (isGS(f2, 9)) wallCount += 1;
    if (isGS(f3, 9)) wallCount += 1;
    if (isGS(f3, 8)) wallCount += 1;
    if (isGS(f2, 7)) wallCount += 1;
    if (closeGuard && wallCount >= 2) {
      return {id: 'anaguma', name: '穴熊', shortName: '穴熊'};
    }
  }

  // 2. 銀冠 (Ginkanmuri): Mino-side King + Silver crown on 2七 (or mirror 8七) + >= 2 Gold support
  for (const isRight of [true, false]) {
    const f2 = isRight ? 2 : 8;
    const f1 = isRight ? 1 : 9;
    const f3 = isRight ? 3 : 7;
    const f4 = isRight ? 4 : 6;
    const kingOk =
      (kFile === f2 && (kRank === 8 || kRank === 9)) ||
      (kFile === f1 && kRank === 8);
    if (kingOk && isS(f2, 7)) {
      let goldCount = 0;
      if (isG(f3, 8)) goldCount += 1;
      if (isG(f3, 9)) goldCount += 1;
      if (isG(f3, 7)) goldCount += 1;
      if (isG(f4, 8)) goldCount += 1;
      if (isG(f4, 7)) goldCount += 1;
      if (isG(f4, 9)) goldCount += 1;
      if (isG(5, 8)) goldCount += 1;
      if (goldCount >= 2) {
        return {id: 'ginkanmuri', name: '銀冠', shortName: '銀冠'};
      }
    }
  }

  // 3. 高美濃 (Takamino): Mino King (2八/2九) + 3八銀 + 4七金 + 2nd Gold support (or mirror)
  for (const isRight of [true, false]) {
    const f2 = isRight ? 2 : 8;
    const f3 = isRight ? 3 : 7;
    const f4 = isRight ? 4 : 6;
    const kingOk = kFile === f2 && (kRank === 8 || kRank === 9);
    if (
      kingOk &&
      isS(f3, 8) &&
      isG(f4, 7) &&
      (isG(f4, 9) || isG(5, 8) || isG(f3, 9) || isG(f4, 8))
    ) {
      return {id: 'takamino', name: '高美濃', shortName: '高美濃'};
    }
  }

  // 4. 美濃囲い (Mino / 左美濃): Differentiate 本美濃 (2 Golds) vs 片美濃 (1 Gold)
  // Requires King committed to the fortress flank, Rook NOT parked on that same flank,
  // and (for Left Mino with unmoved ７九銀) at least one real Mino Gold move beyond initial squares
  // so Yagura/Gangi/Kakugawari opening shapes (▲７九銀 + ▲６九金 + ▲７八金) are never misclassified.
  const hasOwnRookOnFlank = (isRightFlank: boolean): boolean => {
    const fStart = isRightFlank ? 1 : 7;
    const fEnd = isRightFlank ? 3 : 9;
    for (let f = fStart; f <= fEnd; f++) {
      for (let r = 7; r <= 9; r++) {
        if (hasNormPiece(board, side, f, r, ['R'], true)) {
          return true;
        }
      }
    }
    return false;
  };

  for (const isRight of [true, false]) {
    if (hasOwnRookOnFlank(isRight)) continue;
    const f2 = isRight ? 2 : 8;
    const f3 = isRight ? 3 : 7;
    const f4 = isRight ? 4 : 6;
    const kingOk = isRight
      ? kFile === f2 && (kRank === 8 || kRank === 9)
      : (kFile === f2 && (kRank === 7 || kRank === 8 || kRank === 9)) ||
        (kFile === f3 && kRank === 8);
    if (!kingOk) continue;

    const hasClassicMinoSilver = isS(f3, 8);
    // Classic Left Mino (左美濃) may keep Silver on ７九 (mirrored ３一 for Gote),
    // but ONLY counts as Mino once a genuine Mino Gold (６八金 / ５八金) has moved into place.
    const hasLeftMinoBackSilver = !isRight && isS(f3, 9);

    if (hasClassicMinoSilver) {
      let minoGoldCount = 0;
      if (isG(5, 8)) minoGoldCount += 1;
      if (isG(f4, 8)) minoGoldCount += 1;
      if (isG(f4, 9)) minoGoldCount += 1;
      if (isG(f3, 9)) minoGoldCount += 1;
      if (minoGoldCount >= 2) {
        return {
          id: 'mino',
          name: '本美濃',
          shortName: '本美濃',
          variant: 'honmino',
        };
      }
      if (minoGoldCount === 1) {
        return {
          id: 'mino',
          name: '片美濃',
          shortName: '片美濃',
          variant: 'katamino',
        };
      }
    } else if (hasLeftMinoBackSilver) {
      const hasMovedLeftMinoGold = isG(5, 8) || isG(f4, 8);
      if (!hasMovedLeftMinoGold) continue;
      let minoGoldCount = 0;
      if (isG(5, 8)) minoGoldCount += 1;
      if (isG(f4, 8)) minoGoldCount += 1;
      if (isG(f4, 9)) minoGoldCount += 1;
      if (minoGoldCount >= 2) {
        return {
          id: 'mino',
          name: '本美濃',
          shortName: '本美濃',
          variant: 'honmino',
        };
      }
      if (minoGoldCount === 1) {
        return {
          id: 'mino',
          name: '片美濃',
          shortName: '片美濃',
          variant: 'katamino',
        };
      }
    }
  }

  // 5. 矢倉 (Yagura): King on 8八/7九/8九 + 7七銀 + 7八金 + 6七金 (or mirror Right Yagura)
  for (const isLeft of [true, false]) {
    const f8 = isLeft ? 8 : 2;
    const f7 = isLeft ? 7 : 3;
    const f6 = isLeft ? 6 : 4;
    const kingOk =
      (kFile === f8 && (kRank === 8 || kRank === 9)) ||
      (kFile === f7 && kRank === 9);
    if (kingOk && isS(f7, 7) && isG(f7, 8) && isG(f6, 7)) {
      return {id: 'yagura', name: '矢倉', shortName: '矢倉'};
    }
  }

  // 6. 雁木 (Gangi): Diagonal Silver/Gold wall (6七銀 + 7八金 + 5八金, or twin Silvers 6七+5七 + Gold)
  for (const isLeft of [true, false]) {
    const f7 = isLeft ? 7 : 3;
    const f6 = isLeft ? 6 : 4;
    const kingOk = kRank >= 8 && Math.abs(kFile - f6) <= 2;
    if (
      kingOk &&
      isS(f6, 7) &&
      ((isG(f7, 8) && isG(5, 8)) ||
        (isS(5, 7) && (isG(f7, 8) || isG(5, 8))))
    ) {
      return {id: 'gangi', name: '雁木', shortName: '雁木'};
    }
  }

  // 7. 舟囲い (Funagakoi): King on 7八/6八/6九 + 5八金 + 6八銀/7九銀 (or mirror)
  for (const isLeft of [true, false]) {
    const f7 = isLeft ? 7 : 3;
    const f6 = isLeft ? 6 : 4;
    const kingOk =
      (kFile === f7 && kRank === 8) ||
      (kFile === f6 && (kRank === 8 || kRank === 9));
    if (
      kingOk &&
      (isG(5, 8) || isG(f6, 9)) &&
      (isS(f6, 8) || isS(f7, 9)) &&
      (isG(5, 8) || isG(f7, 8))
    ) {
      return {id: 'funagakoi', name: '舟囲い', shortName: '舟囲い'};
    }
  }

  return null;
}

/**
 * Helper to detect if a defender is currently in check by a single sliding piece
 * (Rook / Dragon / Bishop / Horse / Lance) at distance >= 2 and `move` interposes
 * strictly between the King and that sliding checker (合駒).
 */
export function isSlidingCheckInterposition(
  board: Board,
  defender: Side,
  move: ShogiMove,
): boolean {
  if (move.pieceType === 'K' || move.captured) return false;
  const kingPos = findKing(board, defender);
  if (!kingPos) return false;
  const [kr, kc] = kingPos;
  const attacker = oppositeSide(defender);
  const checkers = findCheckingSquares(board, kr, kc, attacker);
  if (checkers.length !== 1) return false;

  const [cr, cc] = checkers[0];
  const checkerPiece = board[cr]?.[cc];
  if (!checkerPiece) return false;
  const isSlider =
    checkerPiece.type === 'R' ||
    checkerPiece.type === 'B' ||
    (checkerPiece.type === 'L' && !checkerPiece.promoted);
  if (!isSlider) return false;

  const between = getInterposeSquares(kr, kc, cr, cc);
  return between.some(([ir, ic]) => ir === move.toRow && ic === move.toCol);
}

// ============================================================================
// CONCISE SHOGI-AUTHENTIC MOVE REASON CLASSIFIER (ひとこと理由ラベル)
// Pure, fast, 100% side-symmetric across SENTE & GOTE for Attack / Defense / Hint
// ============================================================================

export type MoveReasonContext = 'attack' | 'defense' | 'hint';

export interface DescribeMoveReasonExtra {
  /** Attack tier when context === 'attack' or when a hint creates mate/hisshi/tsumero/nitesuki. */
  attackLevel?: 'mate' | 'hisshi' | 'tsumero' | 'nitesuki' | null;
  /** True when the defensive move also creates a counter-tsumero (★ 逆転の攻防). */
  isCounterTsumero?: boolean;
  /** True when the defensive move forces a winning counter-mate against the attacker. */
  isCounterMate?: boolean;
  /** True when the move delivers immediate checkmate on opponent's King. */
  isImmediateCheckmate?: boolean;
  /** True when the hint move is specifically defending against a check or tsumero threat. */
  isDefendingThreat?: boolean;
  /** True when this defense move FAILS (× 次で詰む手) and still allows forced mate next turn. */
  isFailingDefense?: boolean;
  /** Forced mate ply count (1 | 3 | 5) the opponent achieves after a failing defense move. */
  failedMatePlies?: 1 | 3 | 5 | null;
  /** True when a failing defense move failed specifically because it was a futile check (無駄王手). */
  isFutileCheck?: boolean;
  /** Optional Static Exchange Evaluation (SEE) score for capture profitability checks. */
  seeScore?: number;
  /** Optional pre-applied post-move board & hands to avoid redundant cloning. */
  preApplied?: {board: Board; hands: Hands};
}

function isMajorPieceType(type: BasePieceType): boolean {
  return type === 'R' || type === 'B';
}

function isPromotedMinorPiece(piece: Piece): boolean {
  return piece.promoted && piece.type !== 'R' && piece.type !== 'B';
}

function chebDist(r1: number, c1: number, r2: number, c2: number): number {
  return Math.max(Math.abs(r1 - r2), Math.abs(c1 - c2));
}

function toRelRow(row: number, side: Side): number {
  return side === 'SENTE' ? row : 8 - row;
}

/**
 * Returns true strictly when the enemy piece at `(row, col)` is actually defending `kingPos`:
 * either directly adjacent to `kingPos` (Chebyshev distance <= 1), OR directly controlling
 * at least one square adjacent to `kingPos` (excluding unrelated distant pieces).
 */
function isKingDefenderPiece(
  board: Board,
  row: number,
  col: number,
  kingPos: [number, number] | null,
  defSide: Side,
): boolean {
  if (!kingPos) return false;
  const [kr, kc] = kingPos;
  const d = chebDist(row, col, kr, kc);
  if (d <= 1) return true;
  if (d > 3) return false;
  const p = board[row]?.[col];
  if (!p || p.side !== defSide || p.type === 'K') return false;
  const targets = getPseudoBoardTargets(board, row, col);
  for (const [tr, tc] of targets) {
    if (chebDist(tr, tc, kr, kc) <= 1) {
      return true;
    }
  }
  return false;
}

/**
 * Computes minimum Chebyshev distance from `kingPos` to the closest enemy non-King piece,
 * used to verify whether a King move genuinely flees away from the primary attacker.
 */
function getMinEnemyAttackerDist(
  board: Board,
  kingPos: [number, number] | null,
  ownSide: Side,
): number {
  if (!kingPos) return 9;
  const [kr, kc] = kingPos;
  const opp = oppositeSide(ownSide);
  let minDist = 9;
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== opp || p.type === 'K') continue;
      const d = chebDist(r, c, kr, kc);
      if (d < minDist) minDist = d;
    }
  }
  return minDist;
}

/**
 * Checks whether an enemy vertical slider (`飛` / `龍` / `香`) threatens `col` against `defenderSide`.
 */
function hasEnemyVerticalSliderOnCol(
  board: Board,
  col: number,
  defenderSide: Side,
): boolean {
  const opp = oppositeSide(defenderSide);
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
 * Counts how many adjacent squares `kingSide`'s King can legally step to without being in check.
 * Pure & fast (clones at most 2 rows on the fly so sliding checks through the King's current square
 * are evaluated accurately without mutating `board`).
 */
export function countKingSafeEscapes(board: Board, kingSide: Side): number {
  const kingPos = findKing(board, kingSide);
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  const kingPiece = board[kr][kc]!;
  const attacker = oppositeSide(kingSide);
  let safe = 0;

  board[kr][kc] = null;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = kr + dr;
      const nc = kc + dc;
      if (!inBounds(nr, nc)) continue;
      const occ = board[nr][nc];
      if (occ && occ.side === kingSide) continue;

      board[nr][nc] = kingPiece;
      if (!isSquareAttackedBy(board, nr, nc, attacker)) {
        safe += 1;
      }
      board[nr][nc] = occ;
    }
  }
  board[kr][kc] = kingPiece;
  return safe;
}

/**
 * Counts how many of the 8 squares surrounding `targetKingSide`'s King are controlled by `attackerSide`.
 */
function countKingRingControl(
  board: Board,
  targetKingSide: Side,
  attackerSide: Side,
): number {
  const kingPos = findKing(board, targetKingSide);
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  let controlled = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = kr + dr;
      const nc = kc + dc;
      if (!inBounds(nr, nc)) continue;
      if (isSquareAttackedBy(board, nr, nc, attackerSide)) {
        controlled += 1;
      }
    }
  }
  return controlled;
}

/**
 * Tests whether placing a piece on `(move.toRow, move.toCol)` blocks an enemy sliding piece
 * (`R`/`+R`/`B`/`+B`/`L`) whose ray was aimed at `defenderSide`'s King or its immediate 8-square ring.
 */
function blocksEnemySliderNearKing(
  boardBefore: Board,
  defenderSide: Side,
  move: ShogiMove,
): boolean {
  if (move.pieceType === 'K') return false;
  const ownKing = findKing(boardBefore, defenderSide);
  if (!ownKing) return false;
  const [kr, kc] = ownKing;
  const attacker = oppositeSide(defenderSide);
  const attackerBackDir = attacker === 'SENTE' ? 1 : -1;
  const r = move.toRow;
  const c = move.toCol;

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

      let rr = r + er;
      let cc = c + ec;
      let hasEnemySlider = false;
      while (inBounds(rr, cc)) {
        const p = boardBefore[rr][cc];
        if (p) {
          if (p.side === attacker) {
            if (p.type === 'R') {
              hasEnemySlider = true;
            } else if (
              !p.promoted &&
              p.type === 'L' &&
              er === attackerBackDir &&
              ec === 0
            ) {
              hasEnemySlider = true;
            }
          }
          break;
        }
        rr += er;
        cc += ec;
      }
      if (!hasEnemySlider) continue;

      rr = r + fr;
      cc = c + fc;
      while (inBounds(rr, cc)) {
        if (chebDist(rr, cc, kr, kc) <= 1) {
          return true;
        }
        if (boardBefore[rr][cc] !== null) break;
        rr += fr;
        cc += fc;
      }
    }
  }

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
        const p = boardBefore[rr][cc];
        if (p) {
          if (p.side === attacker && p.type === 'B') {
            hasEnemyBishop = true;
          }
          break;
        }
        rr += er;
        cc += ec;
      }
      if (!hasEnemyBishop) continue;

      rr = r + fr;
      cc = c + fc;
      while (inBounds(rr, cc)) {
        if (chebDist(rr, cc, kr, kc) <= 1) {
          return true;
        }
        if (boardBefore[rr][cc] !== null) break;
        rr += fr;
        cc += fc;
      }
    }
  }

  return false;
}

/**
 * Pure, side-symmetric tactical reason classifier (`ひとこと理由ラベル`) for
 * Attack Assist (`context === 'attack'`), Defense Assist (`context === 'defense'`),
 * and General Hints (`context === 'hint'`).
 * Every phrase strictly matches verified before/after board geometry and solver output.
 */
export function describeMoveReason(
  board: Board,
  hands: Hands,
  side: Side,
  move: ShogiMove,
  context: MoveReasonContext,
  extraInfo?: DescribeMoveReasonExtra,
): string {
  const opp = oppositeSide(side);
  const ownKingBefore = findKing(board, side);
  const oppKingBefore = findKing(board, opp);
  const applied = extraInfo?.preApplied ?? applyMoveRaw(board, hands, move, side);
  const nb = applied.board;
  const nh = applied.hands;

  const captured: Piece | null =
    move.captured ??
    (!move.isDrop ? (board[move.toRow]?.[move.toCol] ?? null) : null);
  const movingPieceBefore: Piece | null =
    !move.isDrop && move.fromRow !== undefined && move.fromCol !== undefined
      ? (board[move.fromRow]?.[move.fromCol] ?? null)
      : null;

  const deliversCheck = isInCheck(nb, opp);
  const deliversCheckmate =
    extraInfo?.isImmediateCheckmate ??
    (deliversCheck && !hasAnyEvasion(nb, nh, opp));
  const inCheckBefore = isInCheck(board, side);
  const backRank = side === 'SENTE' ? 8 : 0;

  // =========================================================================
  // 1. DEFENSE REASON LABELS (`context === 'defense'`)
  // =========================================================================
  if (context === 'defense') {
    // 1a. FAILING DEFENSE MOVE (`× 次で詰む手`) — NEVER emit a misleadingly positive reason!
    if (extraInfo?.isFailingDefense) {
      const mPlies = extraInfo.failedMatePlies ?? null;
      if (extraInfo.isFutileCheck) {
        const checkerCanBeCaptured = isSquareAttackedBy(
          nb,
          move.toRow,
          move.toCol,
          opp,
        );
        if (checkerCanBeCaptured) {
          return '無駄王手（取られて次で詰み）';
        }
        return mPlies
          ? `王手で延命しても回避後に${mPlies}手詰`
          : '王手で延命しても詰み';
      }
      if (move.pieceType === 'K') {
        return mPlies ? `逃げても${mPlies}手詰あり` : '逃げても次で詰み';
      }
      if (captured) {
        return mPlies ? `取っても${mPlies}手詰が残る` : '取っても次で詰みが残る';
      }
      if (mPlies === 1) {
        return '返しの1手詰あり';
      }
      if (mPlies) {
        return `受けても${mPlies}手詰が残る`;
      }
      return '次で詰みを防げず';
    }

    if (deliversCheckmate) {
      return '詰みを防ぎ逆転即詰み！';
    }
    if (extraInfo?.isCounterMate) {
      return '詰みを防ぎ逆転の詰み筋';
    }
    if (extraInfo?.isCounterTsumero) {
      return captured
        ? '駒取り＋詰めろ逃れの詰めろ'
        : '詰みを防ぎつつ反撃の詰めろ';
    }

    // 1b. Escaping an active check (`inCheckBefore === true`)
    if (inCheckBefore) {
      const checkers = ownKingBefore
        ? findCheckingSquares(board, ownKingBefore[0], ownKingBefore[1], opp)
        : [];
      const capturesChecker = Boolean(
        captured &&
          checkers.some(([cr, cc]) => cr === move.toRow && cc === move.toCol),
      );

      if (move.pieceType === 'K') {
        if (capturesChecker || captured) {
          return '玉で王手駒を取る';
        }
        return '玉を逃げて王手回避';
      }

      if (captured) {
        if (isMajorPieceType(captured.type)) {
          return '大駒の王手を消す';
        }
        return '王手駒を取り除く';
      }

      if (isSlidingCheckInterposition(board, side, move)) {
        if (move.isDrop) {
          if (
            move.pieceType === 'P' &&
            (move.toRow === backRank || toRelRow(move.toRow, side) >= 6)
          ) {
            return '歩の合駒で利きを遮断';
          }
          return '合駒で利きを遮断';
        }
        return '移動合いで利きを遮断';
      }

      return '王手を防ぎ詰み回避';
    }

    // 1c. Defending against a non-check mate threat (`詰めろ`)
    if (move.pieceType === 'K') {
      const oldSafeEscapes = countKingSafeEscapes(board, side);
      const newSafeEscapes = countKingSafeEscapes(nb, side);
      const newKingPos: [number, number] = [move.toRow, move.toCol];
      const oldEnemyDist = getMinEnemyAttackerDist(board, ownKingBefore, side);
      const newEnemyDist = getMinEnemyAttackerDist(nb, newKingPos, side);
      if (
        newSafeEscapes > oldSafeEscapes ||
        (newEnemyDist > oldEnemyDist && newSafeEscapes >= oldSafeEscapes)
      ) {
        return '早逃げで退路確保';
      }
      return '玉をずらして逃れる';
    }

    const distToOwnKing = ownKingBefore
      ? chebDist(move.toRow, move.toCol, ownKingBefore[0], ownKingBefore[1])
      : 9;

    if (captured && distToOwnKing <= 3) {
      if (isMajorPieceType(captured.type)) {
        return '迫る大駒を消す';
      }
      if (isPromotedMinorPiece(captured)) {
        return '迫る成り駒を消す';
      }
      if (captured.type === 'G' || captured.type === 'S') {
        return '迫る金銀を取り除く';
      }
      return '攻め駒を取り除く';
    }

    if (
      move.isDrop &&
      move.pieceType === 'P' &&
      move.toRow === backRank &&
      ((ownKingBefore !== null &&
        Math.abs(move.toCol - ownKingBefore[1]) <= 3 &&
        toRelRow(ownKingBefore[0], side) >= 5) ||
        hasEnemyVerticalSliderOnCol(board, move.toCol, side) ||
        blocksEnemySliderNearKing(board, side, move))
    ) {
      return '底歩で下段を守る';
    }

    if (blocksEnemySliderNearKing(board, side, move)) {
      return move.isDrop ? '駒打ちで利きを遮断' : '移動で利きを遮断';
    }

    if (move.isDrop && distToOwnKing <= 2) {
      return '持ち駒で玉を守る';
    }

    if (!move.isDrop && distToOwnKing <= 2) {
      if (move.pieceType === 'G' || move.pieceType === 'S') {
        return '金銀を寄せて補強';
      }
      if (isMajorPieceType(move.pieceType)) {
        return movingPieceBefore?.promoted || move.promote
          ? '龍馬を寄せて守り'
          : '大駒を寄せて守り';
      }
      if (movingPieceBefore?.promoted || move.promote) {
        return '成り駒を寄せて守り';
      }
      return '自玉まわりを補強';
    }

    if (deliversCheck) {
      return '王手で攻めを崩す';
    }

    if (captured) {
      if (isMajorPieceType(captured.type)) {
        return '大駒を取り攻めを断つ';
      }
      if (captured.type === 'G' || captured.type === 'S') {
        return '金銀を取り攻めを断つ';
      }
      if (isPromotedMinorPiece(captured)) {
        return '成り駒を取り攻めを断つ';
      }
      return '攻め駒を取り除く';
    }

    return move.isDrop ? '持ち駒で詰み筋を防ぐ' : '詰み筋を先手で防ぐ';
  }

  // =========================================================================
  // 2. ATTACK REASON LABELS (`context === 'attack'`)
  // =========================================================================
  if (context === 'attack') {
    const level = extraInfo?.attackLevel ?? 'tsumero';
    const distToEnemyKing = oppKingBefore
      ? chebDist(move.toRow, move.toCol, oppKingBefore[0], oppKingBefore[1])
      : 9;
    const escapesBefore = countKingSafeEscapes(board, opp);
    const escapesAfter = countKingSafeEscapes(nb, opp);
    const ringControlBefore = countKingRingControl(board, opp, side);
    const ringControlAfter = countKingRingControl(nb, opp, side);
    const capturedKingDefender = Boolean(
      captured &&
        isKingDefenderPiece(board, move.toRow, move.toCol, oppKingBefore, opp),
    );

    if (level === 'mate') {
      if (
        capturedKingDefender &&
        captured &&
        (captured.type === 'G' ||
          captured.type === 'S' ||
          isMajorPieceType(captured.type) ||
          captured.promoted)
      ) {
        return '守り駒を剥がす詰み';
      }
      if (
        move.isDrop &&
        oppKingBefore &&
        distToEnemyKing === 1 &&
        (move.pieceType === 'G' ||
          move.pieceType === 'S' ||
          move.pieceType === 'R' ||
          move.pieceType === 'B')
      ) {
        const [okr, okc] = oppKingBefore;
        const oppForward = opp === 'SENTE' ? -1 : 1;
        if (move.toCol === okc && move.toRow === okr + oppForward) {
          return '玉頭への決め打ち';
        }
        if (move.toRow === okr && Math.abs(move.toCol - okc) === 1) {
          return '玉の腹への決め打ち';
        }
        if (move.toCol === okc && move.toRow === okr - oppForward) {
          return '玉の尻への決め打ち';
        }
        return '急所への決め打ち';
      }
      if (move.isDrop) {
        return '詰みへ導く王手打ち';
      }
      if (move.promote && distToEnemyKing <= 3) {
        return '成って詰みへ';
      }
      if (escapesAfter < escapesBefore) {
        return '退路を塞ぐ詰み';
      }
      return '逃れぬ詰み手順';
    }

    // level === 'hisshi' | 'tsumero' | 'nitesuki'
    if (captured && isMajorPieceType(captured.type)) {
      return '大駒を取りつつ迫る';
    }
    if (capturedKingDefender) {
      return '玉の守り駒を剥がす';
    }
    if (captured && (captured.type === 'G' || captured.type === 'S')) {
      return '金銀を取りつつ迫る';
    }
    if (move.promote) {
      return '成って玉へ迫る';
    }
    if (escapesAfter < escapesBefore) {
      const isDragonOrHorseAfter =
        !move.isDrop &&
        isMajorPieceType(move.pieceType) &&
        Boolean(movingPieceBefore?.promoted);
      return isDragonOrHorseAfter ? '龍馬で退路を塞ぐ' : '退路を塞ぐ';
    }
    if (move.isDrop && distToEnemyKing <= 2) {
      if (move.pieceType === 'G' || move.pieceType === 'S') {
        return '金銀打ちで包囲';
      }
      if (move.pieceType === 'R' || move.pieceType === 'B') {
        return '大駒打ちで寄せ';
      }
      if (move.pieceType === 'P') {
        return '歩打ちで拠点作り';
      }
      if (move.pieceType === 'N' || move.pieceType === 'L') {
        return '桂香打ちで急所狙い';
      }
    }
    if (move.isDrop) {
      return isMajorPieceType(move.pieceType)
        ? '大駒打ちで玉へ迫る'
        : '持ち駒打ちで迫る';
    }

    const isDragonOrHorseAfter =
      isMajorPieceType(move.pieceType) &&
      (Boolean(movingPieceBefore?.promoted) || move.promote);
    if (
      !move.isDrop &&
      isDragonOrHorseAfter &&
      oppKingBefore &&
      move.fromRow !== undefined &&
      move.fromCol !== undefined
    ) {
      const fromDist = chebDist(
        move.fromRow,
        move.fromCol,
        oppKingBefore[0],
        oppKingBefore[1],
      );
      if (distToEnemyKing < fromDist && ringControlAfter > ringControlBefore) {
        return '龍馬で玉へ迫る';
      }
    }

    if (ringControlAfter > ringControlBefore) {
      return '玉まわりを包囲';
    }

    return '玉へ寄せる一手';
  }

  // =========================================================================
  // 3. HINT REASON LABELS (`context === 'hint'`)
  // =========================================================================
  if (deliversCheckmate) {
    return '即詰み！';
  }

  if (extraInfo?.attackLevel === 'mate') {
    return describeMoveReason(board, hands, side, move, 'attack', {
      ...extraInfo,
      attackLevel: 'mate',
      preApplied: applied,
    });
  }

  if (
    extraInfo?.isCounterTsumero ||
    extraInfo?.isCounterMate ||
    extraInfo?.isDefendingThreat ||
    inCheckBefore
  ) {
    return describeMoveReason(board, hands, side, move, 'defense', {
      ...extraInfo,
      isImmediateCheckmate: false,
      preApplied: applied,
    });
  }

  if (
    extraInfo?.attackLevel === 'hisshi' ||
    extraInfo?.attackLevel === 'tsumero'
  ) {
    return describeMoveReason(board, hands, side, move, 'attack', {
      ...extraInfo,
      preApplied: applied,
    });
  }

  // Opening / Middlegame general hint reasons
  const seeOk = extraInfo?.seeScore === undefined || extraInfo.seeScore >= 0;
  if (captured) {
    if (isMajorPieceType(captured.type)) {
      return '大駒を取る';
    }
    if (isKingDefenderPiece(board, move.toRow, move.toCol, oppKingBefore, opp)) {
      return '玉の守り駒を剥がす';
    }
    if (captured.type === 'G' || captured.type === 'S') {
      return '金銀を取る';
    }
    if (captured.promoted) {
      return '成り駒を取る';
    }
    if (seeOk) {
      return '目の前の駒を取る';
    }
  }

  if (move.promote) {
    return '成って戦力強化';
  }

  if (move.isDrop) {
    if (
      move.pieceType === 'P' &&
      move.toRow === backRank &&
      ownKingBefore !== null &&
      Math.abs(move.toCol - ownKingBefore[1]) <= 3 &&
      toRelRow(ownKingBefore[0], side) >= 5
    ) {
      return '底歩で下段を守る';
    }
    if (
      move.pieceType === 'R' ||
      move.pieceType === 'B' ||
      move.pieceType === 'G' ||
      move.pieceType === 'S'
    ) {
      return '持ち駒で好所打ち';
    }
    return '持ち駒で拠点作り';
  }

  if (move.pieceType === 'K') {
    const toRel = toRelRow(move.toRow, side);
    if (toRel >= 6) {
      return '玉を囲って安全に';
    }
  }

  if (
    !move.isDrop &&
    (move.pieceType === 'G' || move.pieceType === 'S') &&
    ownKingBefore &&
    chebDist(move.toRow, move.toCol, ownKingBefore[0], ownKingBefore[1]) <= 2
  ) {
    return '囲いを固める';
  }

  if (
    !move.isDrop &&
    move.fromRow !== undefined &&
    (move.pieceType === 'P' ||
      move.pieceType === 'S' ||
      move.pieceType === 'R' ||
      move.pieceType === 'B') &&
    toRelRow(move.toRow, side) < toRelRow(move.fromRow, side)
  ) {
    return '攻めの形を作る';
  }

  return '形勢を整える好手';
}



