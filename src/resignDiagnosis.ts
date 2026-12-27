/**
 * Pure, deterministic Shogi-language-only resignation diagnosis helpers
 * (ZERO numeric evaluation scores!).
 */
import {
  getAttackingFootholdSquares,
  ResignEvidenceChip,
  ResignHighlightType,
  ResignReasonCode,
  ResignSquare,
  ResignTurningPoint,
} from './shogiAI';
import {
  BasePieceType,
  Board,
  detectCastleFormation,
  findKing,
  HandPieceType,
  Hands,
  inBounds,
  isInPromotionZone,
  KifuEntry,
  oppositeSide,
  ShogiState,
  Side,
} from './shogiEngine';
import {KifuTagInfo} from './ShogiModals';

export interface ResignDiagnosisResult {
  summaryLine: string;
  quoteLine: string;
  chips: ResignEvidenceChip[];
  turningPoints: ResignTurningPoint[];
}

const MAJOR_LABELS: Record<'R' | 'B', {base: string; promo: string}> = {
  R: {base: '飛車', promo: '龍'},
  B: {base: '角', promo: '馬'},
};

const MINOR_LABELS: Record<'G' | 'S' | 'N' | 'L', string> = {
  G: '金',
  S: '銀',
  N: '桂',
  L: '香',
};

function sidePlainName(side: Side): string {
  return side === 'SENTE' ? '先手' : '後手';
}

function squareKey(r: number, c: number): string {
  return `${r},${c}`;
}

function pushUniqueSquare(list: ResignSquare[], r: number, c: number): void {
  if (!inBounds(r, c)) return;
  const k = squareKey(r, c);
  for (let i = 0; i < list.length; i++) {
    if (squareKey(list[i].row, list[i].col) === k) return;
  }
  list.push({row: r, col: c});
}

function getKingRingSquares(
  kingPos: [number, number] | null,
): ResignSquare[] {
  if (!kingPos) return [];
  const [kr, kc] = kingPos;
  const squares: ResignSquare[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (inBounds(kr + dr, kc + dc)) {
        squares.push({row: kr + dr, col: kc + dc});
      }
    }
  }
  return squares;
}

function countOwnedPieces(
  board: Board,
  hands: Hands,
  side: Side,
): {
  boardRooks: ResignSquare[];
  boardDragons: ResignSquare[];
  boardBishops: ResignSquare[];
  boardHorses: ResignSquare[];
  handRooks: number;
  handBishops: number;
  totalR: number;
  totalB: number;
  minorCounts: Record<'G' | 'S' | 'N' | 'L', number>;
} {
  const boardRooks: ResignSquare[] = [];
  const boardDragons: ResignSquare[] = [];
  const boardBishops: ResignSquare[] = [];
  const boardHorses: ResignSquare[] = [];
  const minorCounts: Record<'G' | 'S' | 'N' | 'L', number> = {
    G: hands[side].G,
    S: hands[side].S,
    N: hands[side].N,
    L: hands[side].L,
  };

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== side) continue;
      if (p.type === 'R') {
        if (p.promoted) boardDragons.push({row: r, col: c});
        else boardRooks.push({row: r, col: c});
      } else if (p.type === 'B') {
        if (p.promoted) boardHorses.push({row: r, col: c});
        else boardBishops.push({row: r, col: c});
      } else if (
        p.type === 'G' ||
        p.type === 'S' ||
        p.type === 'N' ||
        p.type === 'L'
      ) {
        minorCounts[p.type] += 1;
      }
    }
  }

  return {
    boardRooks,
    boardDragons,
    boardBishops,
    boardHorses,
    handRooks: hands[side].R,
    handBishops: hands[side].B,
    totalR: boardRooks.length + boardDragons.length + hands[side].R,
    totalB: boardBishops.length + boardHorses.length + hands[side].B,
    minorCounts,
  };
}

function getAdjacentOwnGuards(
  board: Board,
  side: Side,
  kingPos: [number, number] | null,
): number {
  if (!kingPos) return 0;
  const [kr, kc] = kingPos;
  let guards = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const rr = kr + dr;
      const cc = kc + dc;
      if (!inBounds(rr, cc)) continue;
      const p = board[rr][cc];
      if (
        p &&
        p.side === side &&
        (p.type === 'G' ||
          p.type === 'S' ||
          (p.promoted && p.type !== 'R' && p.type !== 'B'))
      ) {
        guards += 1;
      }
    }
  }
  return guards;
}

function getEnemyInfiltratedPieces(
  board: Board,
  resignedSide: Side,
): {
  dragons: ResignSquare[];
  horses: ResignSquare[];
  others: ResignSquare[];
} {
  const opp = oppositeSide(resignedSide);
  const dragons: ResignSquare[] = [];
  const horses: ResignSquare[] = [];
  const others: ResignSquare[] = [];

  for (let r = 0; r < 9; r++) {
    // Resigned side's own 3-rank camp = opponent's promotion zone
    if (!isInPromotionZone(r, opp)) continue;
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== opp) continue;
      if (p.type === 'R' && p.promoted) dragons.push({row: r, col: c});
      else if (p.type === 'B' && p.promoted) horses.push({row: r, col: c});
      else if (p.promoted || p.type === 'R' || p.type === 'B' || p.type === 'G' || p.type === 'S') {
        others.push({row: r, col: c});
      }
    }
  }
  return {dragons, horses, others};
}

function getOwnAttackSquaresNearOppKing(
  board: Board,
  hands: Hands,
  resignedSide: Side,
): ResignSquare[] {
  // Single source of truth with AI's `hasAttackingFootholdNearEnemyKing()` so diagnosis chips
  // (`攻め筋なし`) never contradict the resignation decision.
  return getAttackingFootholdSquares(board, hands, resignedSide);
}

/**
 * Extracts up to 3 concrete historical turning-point plies from the actual kifu:
 *  (a) Major-piece loss / trade imbalance capture (`飛車損失`, `角損失`, `飛角損失`)
 *  (b) Enemy `龍` / `馬` promotion or entry into the resigning side's camp (`龍づくり`, `馬づくり`, `自陣侵入`)
 *  (c) First verified `必至` / `詰み筋` / `詰めろ` move against the resigning side
 * ZERO numeric evaluations anywhere!
 */
function extractResignTurningPoints(
  kifu: KifuEntry[],
  resignedSide: Side,
  tagsByPly?: Record<number, KifuTagInfo>,
  mateStartPly?: number | null,
): ResignTurningPoint[] {
  const opp = oppositeSide(resignedSide);
  const byPly = new Map<number, {priority: number; tp: ResignTurningPoint}>();

  const add = (
    entry: KifuEntry,
    reasonLabel: string,
    priority: number,
  ) => {
    const existing = byPly.get(entry.moveNumber);
    if (existing && existing.priority >= priority) return;
    const kifuText = `${entry.moveNumber}. ${entry.notation}`;
    byPly.set(entry.moveNumber, {
      priority,
      tp: {
        moveNumber: entry.moveNumber,
        kifuText,
        reasonLabel,
        displayText: `${kifuText}（${reasonLabel}）`,
      },
    });
  };

  let lostRookEntry: KifuEntry | null = null;
  let lostBishopEntry: KifuEntry | null = null;
  let dragonPromoEntry: KifuEntry | null = null;
  let horsePromoEntry: KifuEntry | null = null;
  let campEntryEntry: KifuEntry | null = null;
  let firstHisshiEntry: KifuEntry | null = null;
  let firstMateEntry: KifuEntry | null = null;
  let firstTsumeroEntry: KifuEntry | null = null;

  for (let i = 0; i < kifu.length; i++) {
    const entry = kifu[i];
    const m = entry.move;
    if (entry.side === opp) {
      // (a) Opponent captured resigning side's Rook or Bishop
      if (m.captured && m.captured.side === resignedSide) {
        if (m.captured.type === 'R' && !lostRookEntry) {
          lostRookEntry = entry;
        } else if (m.captured.type === 'B' && !lostBishopEntry) {
          lostBishopEntry = entry;
        }
      }
      // (b) Opponent promoted to Dragon / Horse
      if (m.promote) {
        if (m.pieceType === 'R' && !dragonPromoEntry) {
          dragonPromoEntry = entry;
        } else if (m.pieceType === 'B' && !horsePromoEntry) {
          horsePromoEntry = entry;
        }
      }
      // (b2) Opponent moved/dropped an existing major into resigning side's camp
      if (
        !campEntryEntry &&
        (m.pieceType === 'R' || m.pieceType === 'B') &&
        isInPromotionZone(m.toRow, opp) &&
        !(m.fromRow !== undefined && isInPromotionZone(m.fromRow, opp))
      ) {
        campEntryEntry = entry;
      }
    }

    // (c) First verified Hisshi / Mate / Tsumero against resignedSide
    const tag = tagsByPly?.[entry.moveNumber];
    if (tag) {
      if (
        !firstHisshiEntry &&
        tag.isHisshi &&
        (tag.tsumeroDefender === resignedSide || entry.side === opp)
      ) {
        firstHisshiEntry = entry;
      }
      if (
        !firstMateEntry &&
        (tag.hasMate || (mateStartPly !== null && mateStartPly === entry.moveNumber)) &&
        (tag.mateAttacker === opp || entry.side === opp)
      ) {
        firstMateEntry = entry;
      }
      if (
        !firstTsumeroEntry &&
        tag.isTsumero &&
        (tag.tsumeroDefender === resignedSide || entry.side === opp)
      ) {
        firstTsumeroEntry = entry;
      }
    }
  }

  if (lostRookEntry && lostBishopEntry && lostRookEntry.moveNumber === lostBishopEntry.moveNumber) {
    add(lostRookEntry, '飛角損失', 100);
  } else {
    if (lostRookEntry) add(lostRookEntry, '飛車損失', 95);
    if (lostBishopEntry) add(lostBishopEntry, '角損失', 90);
  }

  if (dragonPromoEntry) {
    add(dragonPromoEntry, '龍づくり', 85);
  }
  if (horsePromoEntry) {
    add(horsePromoEntry, '馬づくり', 80);
  }
  if (
    campEntryEntry &&
    campEntryEntry !== dragonPromoEntry &&
    campEntryEntry !== horsePromoEntry
  ) {
    add(campEntryEntry, '自陣侵入', 75);
  }

  if (firstMateEntry) {
    add(firstMateEntry, '詰み筋', 88);
  } else if (firstHisshiEntry) {
    add(firstHisshiEntry, '必至', 86);
  } else if (firstTsumeroEntry) {
    add(firstTsumeroEntry, '詰めろ', 70);
  }

  // Pick top 3 highest-priority entries, then present chronologically
  return Array.from(byPly.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3)
    .sort((a, b) => a.tp.moveNumber - b.tp.moveNumber)
    .map((x) => x.tp);
}

function toFullwidthDigits(num: number): string {
  return String(num).replace(/\d/g, (d) =>
    String.fromCharCode(d.charCodeAt(0) + 0xfee0),
  );
}

/**
 * Computes a complete, deterministic, Shogi-language-only resignation diagnosis
 * (summaryLine, quoteLine, interactive chips, turningPoints) with ZERO numeric evals!
 */
export function buildResignDiagnosis(
  state: ShogiState,
  resignedSide: Side,
  code: ResignReasonCode = 'hopeless_deficit',
  tagsByPly?: Record<number, KifuTagInfo>,
  mateStartPly?: number | null,
): ResignDiagnosisResult {
  const opp = oppositeSide(resignedSide);
  const sName = sidePlainName(resignedSide);
  const oName = sidePlainName(opp);
  const ply = state.moveCount;
  const board = state.board;
  const hands = state.hands;

  const ownKing = findKing(board, resignedSide);
  const oppKing = findKing(board, opp);
  const ownCounts = countOwnedPieces(board, hands, resignedSide);
  const oppCounts = countOwnedPieces(board, hands, opp);
  const infiltrated = getEnemyInfiltratedPieces(board, resignedSide);
  const ownGuards = getAdjacentOwnGuards(board, resignedSide, ownKing);
  const ownCastle = detectCastleFormation(board, resignedSide);
  const ownAttackSquares = getOwnAttackSquaresNearOppKing(
    board,
    hands,
    resignedSide,
  );

  const hasEnemyDragonIn = infiltrated.dragons.length > 0;
  const hasEnemyHorseIn = infiltrated.horses.length > 0;
  const lostRook = ownCounts.totalR === 0 && oppCounts.totalR > 0;
  const lostBishop = ownCounts.totalB === 0 && oppCounts.totalB > 0;
  const majorBalanceDiff =
    oppCounts.totalR -
    ownCounts.totalR +
    (oppCounts.totalB - ownCounts.totalB);
  const majorDeficit = majorBalanceDiff > 0;
  const oppHasDragon = oppCounts.boardDragons.length > 0;
  const oppHasHorse = oppCounts.boardHorses.length > 0;
  const ownKingInEnemyCamp =
    ownKing !== null && isInPromotionZone(ownKing[0], resignedSide);
  const kingExposed = ownGuards <= 1 && !ownKingInEnemyCamp;

  // Minor piece loss comparison
  // 大駒でリードしている場合や、小駒の合計枚数が互角（実質トレード）の場合は誤解を避けて「〜損」チップを抑える
  const ownMinorTotal =
    ownCounts.minorCounts.G +
    ownCounts.minorCounts.S +
    ownCounts.minorCounts.N +
    ownCounts.minorCounts.L;
  const oppMinorTotal =
    oppCounts.minorCounts.G +
    oppCounts.minorCounts.S +
    oppCounts.minorCounts.N +
    oppCounts.minorCounts.L;
  const hasRealMinorDeficit =
    majorBalanceDiff >= 0 && oppMinorTotal - ownMinorTotal >= 1;
  const minorLostLabels: string[] = [];
  if (hasRealMinorDeficit) {
    for (const mt of ['G', 'S', 'N', 'L'] as const) {
      if (oppCounts.minorCounts[mt] - ownCounts.minorCounts[mt] >= 1) {
        minorLostLabels.push(MINOR_LABELS[mt]);
      }
    }
  }

  // 1. Build interactive evidence chips
  const chips: ResignEvidenceChip[] = [];

  if (code === 'hisshi_no_defense') {
    const zone = getKingRingSquares(ownKing);
    for (const sq of infiltrated.others) pushUniqueSquare(zone, sq.row, sq.col);
    for (const sq of infiltrated.dragons) pushUniqueSquare(zone, sq.row, sq.col);
    for (const sq of infiltrated.horses) pushUniqueSquare(zone, sq.row, sq.col);
    chips.push({
      id: 'threat_hisshi',
      label: '必至・受けなし',
      highlightType: 'threat_zone',
      squares: zone,
    });
  } else if (code === 'mate_no_defense') {
    const zone = getKingRingSquares(ownKing);
    for (const sq of infiltrated.others) pushUniqueSquare(zone, sq.row, sq.col);
    for (const sq of infiltrated.dragons) pushUniqueSquare(zone, sq.row, sq.col);
    for (const sq of infiltrated.horses) pushUniqueSquare(zone, sq.row, sq.col);
    chips.push({
      id: 'threat_mate',
      label: '詰み筋・受けなし',
      highlightType: 'threat_zone',
      squares: zone,
    });
  }

  if (hasEnemyDragonIn || hasEnemyHorseIn) {
    const majSquares: ResignSquare[] = [
      ...infiltrated.dragons,
      ...infiltrated.horses,
    ];
    const label =
      hasEnemyDragonIn && hasEnemyHorseIn
        ? '龍・馬の自陣侵入'
        : hasEnemyDragonIn
          ? '龍の自陣侵入'
          : '馬の自陣侵入';
    chips.push({
      id: 'enemy_infiltrated_majors',
      label,
      highlightType: 'enemy_infiltrated_majors',
      squares: majSquares,
    });
  }

  if (lostRook || lostBishop || majorDeficit) {
    const squares: ResignSquare[] = [
      ...oppCounts.boardDragons,
      ...oppCounts.boardHorses,
      ...oppCounts.boardRooks,
      ...oppCounts.boardBishops,
      ...ownCounts.boardRooks,
      ...ownCounts.boardBishops,
    ];
    const highlightHandSides: {side: Side; pieces: HandPieceType[]}[] = [];
    const oppHandMaj: HandPieceType[] = [];
    if (oppCounts.handRooks > 0) oppHandMaj.push('R');
    if (oppCounts.handBishops > 0) oppHandMaj.push('B');
    if (oppHandMaj.length > 0) {
      highlightHandSides.push({side: opp, pieces: oppHandMaj});
    }
    const label =
      lostRook && lostBishop
        ? '飛角なし・大駒差'
        : lostRook
          ? oppHasDragon
            ? '飛車なし・龍あり'
            : '飛車なし'
          : lostBishop
            ? oppHasHorse
              ? '角なし・馬あり'
              : '角なし'
            : '大駒の差';
    chips.push({
      id: 'major_balance',
      label,
      highlightType: 'major_balance',
      squares,
      highlightHandSides:
        highlightHandSides.length > 0 ? highlightHandSides : undefined,
    });
  }

  if (minorLostLabels.length > 0 && chips.length < 4) {
    const handPieces: HandPieceType[] = [];
    for (const mt of ['G', 'S', 'N', 'L'] as const) {
      if (hands[opp][mt] > hands[resignedSide][mt]) {
        handPieces.push(mt);
      }
    }
    const label =
      minorLostLabels.length >= 2
        ? `${minorLostLabels[0]}・${minorLostLabels[1]}損`
        : `${minorLostLabels[0]}損`;
    chips.push({
      id: 'minor_loss',
      label,
      highlightType: 'minor_loss',
      squares: [],
      highlightHandSides:
        handPieces.length > 0
          ? [{side: opp, pieces: handPieces}]
          : undefined,
    });
  }

  if (!ownKingInEnemyCamp && (kingExposed || !ownCastle) && ownKing && chips.length < 5) {
    chips.push({
      id: 'king_exposure',
      label: !ownCastle && ownGuards === 0 ? '囲い崩壊' : '自玉の露出',
      highlightType: 'king_exposure',
      squares: getKingRingSquares(ownKing),
    });
  }

  if (ownAttackSquares.length === 0 && chips.length < 5) {
    chips.push({
      id: 'no_attack_targets',
      label: '攻め筋なし',
      highlightType: 'no_attack_targets',
      squares: getKingRingSquares(oppKing),
    });
  }

  // Always include concise ply marker chip
  chips.push({
    id: 'resign_ply',
    label: `${toFullwidthDigits(ply)}手目で投了`,
    highlightType: 'threat_zone',
    squares: state.lastMove
      ? [{row: state.lastMove.toRow, col: state.lastMove.toCol}]
      : ownKing
        ? [{row: ownKing[0], col: ownKing[1]}]
        : [],
  });

  // 2. Concise 1-line Shogi explanation (summaryLine) & dignified Engawa-style quoteLine
  let summaryLine: string;
  let quoteLine: string;

  if (code === 'hisshi_no_defense') {
    summaryLine = `${sName}：必至が掛かって受けがなく、逆転の王手・攻め筋もないため投了`;
    quoteLine = '「受けのない形となりました。参りました。」';
  } else if (code === 'mate_no_defense') {
    summaryLine = `${sName}：自玉の詰み筋が避けられないため投了`;
    quoteLine = '「詰み筋が避けられません。参りました。」';
  } else if (lostRook && hasEnemyDragonIn) {
    summaryLine = `${sName}：飛車を失って相手の龍に自陣へ入られ、有効な攻め筋も尽きたため投了`;
    quoteLine = '「龍に自陣へ深く入られ、攻め筋も尽きました。参りました。」';
  } else if (lostBishop && hasEnemyHorseIn) {
    summaryLine = `${sName}：角を失って大駒の差が開き、${oName}の馬に自陣を荒らされて反撃の筋がないため投了`;
    quoteLine = '「馬に自陣を荒らされ、反撃の筋が見当たりません。参りました。」';
  } else if ((lostRook || lostBishop) && (hasEnemyDragonIn || hasEnemyHorseIn)) {
    const lostLabel = lostRook ? MAJOR_LABELS.R.base : MAJOR_LABELS.B.base;
    const enemyPromoted = hasEnemyDragonIn
      ? MAJOR_LABELS.R.promo
      : MAJOR_LABELS.B.promo;
    summaryLine = `${sName}：${lostLabel}を失って大駒の差が開き、${oName}の${enemyPromoted}に自陣へ深く入られて立て直す手がないため投了`;
    quoteLine = `「${enemyPromoted}に自陣へ深く入られ、立て直す手がありません。参りました。」`;
  } else if (lostRook || lostBishop || majorDeficit) {
    const lostText = lostRook
      ? '飛車を失って'
      : lostBishop
        ? '角を失って'
        : '大駒の差が開き、';
    summaryLine = `${sName}：${lostText}大駒の働きに大差がつき、有効な反撃筋が尽きたため投了`;
    quoteLine = '「大駒の働きに差がつき、立て直す手がありません。参りました。」';
  } else if (kingExposed) {
    summaryLine = `${sName}：囲いが崩れて自玉が露出しており、${oName}の寄せを受け止める手段が尽きたため投了`;
    quoteLine = '「自玉を支えきれなくなりました。参りました。」';
  } else {
    summaryLine = `${sName}：攻めの手掛かりが消え、${oName}の寄せを凌ぐ見込みがなくなったため投了`;
    quoteLine = '「攻め筋も尽き、凌ぎきれません。参りました。」';
  }

  // 3. Extract up to 2–3 concrete historical turning points from actual kifu
  const turningPoints = extractResignTurningPoints(
    state.kifu,
    resignedSide,
    tagsByPly,
    mateStartPly,
  );

  return {
    summaryLine,
    quoteLine,
    chips,
    turningPoints,
  };
}

/**
 * Provides clean fallback Shogi-language diagnosis fields if legacy/partial state
 * lacks optional `summaryLine` / `quoteLine` / `chips` / `turningPoints`.
 */
export function buildFallbackResignDiagnosis(
  resignedSide: Side,
  code?: ResignReasonCode,
  moveCount = 0,
): ResignDiagnosisResult {
  const sName = sidePlainName(resignedSide);
  const plyChip: ResignEvidenceChip = {
    id: 'resign_ply',
    label: `${toFullwidthDigits(moveCount)}手目で投了`,
    highlightType: 'threat_zone',
    squares: [],
  };

  if (code === 'hisshi_no_defense') {
    return {
      summaryLine: `${sName}：必至が掛かって受けがなく、逆転の王手・攻め筋もないため投了`,
      quoteLine: '「受けのない形となりました。参りました。」',
      chips: [
        {
          id: 'threat_hisshi',
          label: '必至・受けなし',
          highlightType: 'threat_zone',
          squares: [],
        },
        plyChip,
      ],
      turningPoints: [],
    };
  }
  if (code === 'mate_no_defense') {
    return {
      summaryLine: `${sName}：自玉の詰み筋が避けられないため投了`,
      quoteLine: '「詰み筋が避けられません。参りました。」',
      chips: [
        {
          id: 'threat_mate',
          label: '詰み筋・受けなし',
          highlightType: 'threat_zone',
          squares: [],
        },
        plyChip,
      ],
      turningPoints: [],
    };
  }
  return {
    summaryLine: `${sName}：攻めの手掛かりが消え、逆転の見込みがなくなったため投了`,
    quoteLine: '「攻め筋も尽き、立て直す手がありません。参りました。」',
    chips: [
      {
        id: 'no_attack_targets',
        label: '攻め筋なし',
        highlightType: 'no_attack_targets',
        squares: [],
      },
      plyChip,
    ],
    turningPoints: [],
  };
}

/**
 * UI badge & highlight palette for each resignation chip highlightType.
 * Harmonious Engawa watercolor palette + color-blind safe stroke cues.
 */
export function getResignChipStyle(highlightType: ResignHighlightType): {
  idle: string;
  active: string;
  dot: string;
} {
  switch (highlightType) {
    case 'enemy_infiltrated_majors':
      return {
        idle: 'bg-[#FFF1F2] hover:bg-[#FFE4E6] border-[#E11D48]/50 text-[#9F1239]',
        active:
          'bg-[#BE123C] border-[#FDE68A] text-[#FFF1F2] ring-2 ring-[#F59E0B]/80 shadow-sm',
        dot: 'bg-[#E11D48]',
      };
    case 'major_balance':
      return {
        idle: 'bg-[#FFFBEB] hover:bg-[#FEF3C7] border-[#D97706]/55 text-[#92400E]',
        active:
          'bg-[#B45309] border-[#FEF08A] text-[#FFFBEB] ring-2 ring-[#F59E0B]/80 shadow-sm',
        dot: 'bg-[#D97706]',
      };
    case 'minor_loss':
      return {
        idle: 'bg-[#FFF7ED] hover:bg-[#FFEDD5] border-[#C2410C]/45 text-[#9A3412]',
        active:
          'bg-[#C2410C] border-[#FED7AA] text-[#FFF7ED] ring-2 ring-[#FB923C]/80 shadow-sm',
        dot: 'bg-[#EA580C]',
      };
    case 'king_exposure':
      return {
        idle: 'bg-[#FDF2F8] hover:bg-[#FCE7F3] border-[#BE185D]/45 text-[#9D174D]',
        active:
          'bg-[#9D174D] border-[#FBCFE8] text-[#FDF2F8] ring-2 ring-[#F472B6]/80 shadow-sm',
        dot: 'bg-[#DB2777]',
      };
    case 'no_attack_targets':
      return {
        idle: 'bg-[#F1F5F9] hover:bg-[#E2E8F0] border-[#475569]/45 text-[#334155]',
        active:
          'bg-[#334155] border-[#CBD5E1] text-[#F8FAFC] ring-2 ring-[#94A3B8]/80 shadow-sm',
        dot: 'bg-[#475569]',
      };
    case 'threat_zone':
    default:
      return {
        idle: 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#B91C1C]/45 text-[#991B1B]',
        active:
          'bg-[#991B1B] border-[#FCA5A5] text-[#FEF2F2] ring-2 ring-[#F87171]/80 shadow-sm',
        dot: 'bg-[#DC2626]',
      };
  }
}

// Keep unused imports clean for strict TS
export type {BasePieceType};
