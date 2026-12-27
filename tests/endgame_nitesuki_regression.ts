import assert from 'node:assert/strict';
import {buildResignDiagnosis} from '../src/resignDiagnosis';
import {
  analyzeAttackAssist,
  analyzeEndgamePosition,
} from '../src/endgameAnalyzer';
import {
  BasePieceType,
  Board,
  createInitialState,
  formatKifuNotation,
  getLegalMoves,
  Hands,
  ShogiState,
  Side,
} from '../src/shogiEngine';

/**
 * 終盤アシスト文言・判定の実盤面回帰テスト
 * - 57手目（後手番・二手すき）：△３七歩成 / △４七香打 が「まで1手詰」と誤表示されず、
 *   「詰めろ狙い → ②放置なら △４八と金 / △４八香成（次 △５九飛打 で1手詰の詰めろ）」と出ること
 * - 58手目（先手番・放置時の狙い筋）：△４八香成 の放置後 △５九飛打 まで1手詰が出ること
 */

const createEmptyBoard = (): Board =>
  Array.from({length: 9}, () => Array(9).fill(null));

function put(
  b: Board,
  file: number,
  rank: number,
  side: Side,
  type: BasePieceType,
  promoted = false,
) {
  b[rank - 1][9 - file] = {type, side, promoted};
}

/** 58手目（△４七香打 の直後・先手番） */
function buildPly58(): ShogiState {
  const b = createEmptyBoard();
  // 1段目
  put(b, 9, 1, 'GOTE', 'L');
  put(b, 8, 1, 'GOTE', 'N');
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 4, 1, 'GOTE', 'G');
  put(b, 3, 1, 'GOTE', 'S');
  put(b, 2, 1, 'GOTE', 'N');
  put(b, 1, 1, 'GOTE', 'L');
  // 2段目
  put(b, 7, 2, 'GOTE', 'S');
  put(b, 6, 2, 'GOTE', 'G');
  // 3段目
  for (const f of [9, 8, 7, 6, 5, 4, 2, 1]) put(b, f, 3, 'GOTE', 'P');
  // 4段目
  put(b, 6, 4, 'SENTE', 'P');
  put(b, 2, 4, 'GOTE', 'N');
  // 5段目
  put(b, 5, 5, 'SENTE', 'S');
  // 6段目
  put(b, 7, 6, 'SENTE', 'P');
  put(b, 5, 6, 'SENTE', 'P');
  put(b, 4, 6, 'SENTE', 'P');
  put(b, 3, 6, 'GOTE', 'P');
  put(b, 2, 6, 'GOTE', 'P', true);
  // 7段目
  put(b, 9, 7, 'SENTE', 'P');
  put(b, 8, 7, 'SENTE', 'P');
  put(b, 4, 7, 'GOTE', 'L');
  put(b, 1, 7, 'GOTE', 'R', true);
  // 8段目
  put(b, 7, 8, 'SENTE', 'G');
  put(b, 6, 8, 'SENTE', 'G');
  put(b, 4, 8, 'SENTE', 'R');
  // 9段目
  put(b, 9, 9, 'SENTE', 'L');
  put(b, 8, 9, 'SENTE', 'N');
  put(b, 6, 9, 'SENTE', 'K');
  put(b, 3, 9, 'SENTE', 'S');

  const hands: Hands = {
    SENTE: {R: 0, B: 1, G: 0, S: 0, N: 0, L: 0, P: 0},
    GOTE: {R: 0, B: 1, G: 0, S: 0, N: 0, L: 0, P: 2},
  };
  return {
    ...createInitialState(),
    board: b,
    hands,
    turn: 'SENTE',
    moveCount: 58,
  };
}

/** 57手目（▲５六同歩 の直後・後手番） */
function buildPly57(): ShogiState {
  const s = buildPly58();
  s.board[6][9 - 4] = null;
  s.hands = {
    SENTE: {R: 0, B: 1, G: 0, S: 0, N: 0, L: 0, P: 0},
    GOTE: {R: 0, B: 1, G: 0, S: 0, N: 0, L: 1, P: 2},
  };
  s.turn = 'GOTE';
  s.moveCount = 57;
  return s;
}

// --- Test 1: 57手目（後手番・二手すき） ---
const s57 = buildPly57();
const ea57 = analyzeEndgamePosition(s57, 'GOTE', {maxTimeMs: 1200});
const a57 = analyzeAttackAssist(s57.board, s57.hands, 'GOTE', 3, {
  currentTurn: 'GOTE',
  knownAnalysis: ea57,
  budgetMs: 1200,
});
assert.ok(a57 && a57.active, '57手目の攻めアシストが有効であること');
assert.equal(a57.level, 'nitesuki', '57手目は二手すき（nitesuki）であること');

const cand37 = a57.candidates.find((c) => c.kifuLabel.includes('３七歩成'));
assert.ok(cand37, '57手目の候補に △３七歩成 が含まれること');
assert.ok(
  cand37.followUpLine?.includes('①詰めろ狙い'),
  `57手目 △３七歩成 は「①詰めろ狙い」で始まること: ${cand37.followUpLine}`,
);
assert.ok(
  !cand37.followUpLine?.includes('まで1手詰'),
  `57手目 △３七歩成 は「まで1手詰」を含まないこと: ${cand37.followUpLine}`,
);
assert.ok(
  cand37.followUpLine?.includes('△４八と') &&
    !cand37.followUpLine?.includes('と金') &&
    cand37.followUpLine?.includes('△５九飛打'),
  `57手目 △３七歩成 に △４八と と次 △５九飛打 が併記されること: ${cand37.followUpLine}`,
);

const cand47 = a57.candidates.find((c) => c.kifuLabel.includes('４七香打'));
assert.ok(cand47, '57手目の候補に △４七香打 が含まれること');
assert.ok(
  cand47.followUpLine?.includes('△４八香成') &&
    cand47.followUpLine?.includes('△５九飛打'),
  `57手目 △４七香打 に △４八香成 と次 △５九飛打 が併記されること: ${cand47.followUpLine}`,
);

// --- Test 2: 58手目（先手番・後手の放置時の狙い筋） ---
const s58 = buildPly58();
const ea58 = analyzeEndgamePosition(s58, 'SENTE', {maxTimeMs: 1200});
const u58 = analyzeAttackAssist(s58.board, s58.hands, 'GOTE', 3, {
  currentTurn: 'SENTE',
  knownAnalysis: ea58,
  budgetMs: 1200,
});
assert.ok(u58 && u58.active, '58手目の放置時狙い筋が有効であること');
assert.equal(u58.isUndefendedThreat, true);

const cand48 = u58.candidates.find((c) => c.kifuLabel.includes('４八香成'));
assert.ok(cand48, '58手目の候補に △４八香成 が含まれること');
assert.ok(
  cand48.followUpLine?.includes('△５九飛打 まで1手詰'),
  `58手目 △４八香成 の放置後 △５九飛打 まで1手詰が出ること: ${cand48.followUpLine}`,
);

console.log('PASS: tests/endgame_nitesuki_regression.ts');
console.log('  57手目 △３七歩成:', cand37.followUpLine);
console.log('  57手目 △４七香打:', cand47.followUpLine);
console.log('  58手目 △４八香成:', cand48.followUpLine);

// --- Test 3: 公式棋譜表記（龍・馬・と / 「打」明記 / 右・左・直・上・引・寄 / 後手反転） ---
const emptyHands = (): Hands => ({
  SENTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
  GOTE: {R: 0, B: 0, G: 0, S: 0, N: 0, L: 0, P: 0},
});
function makeState(
  setup: (b: Board) => void,
  turn: Side = 'SENTE',
): ShogiState {
  const b = createEmptyBoard();
  setup(b);
  return {
    ...createInitialState(),
    board: b,
    hands: emptyHands(),
    turn,
    lastMove: null,
  };
}
function findNotation(
  st: ShogiState,
  fromFile: number,
  fromRank: number,
  toFile: number,
  toRank: number,
): string {
  const m = getLegalMoves(st.board, st.hands, st.turn).find(
    (mv) =>
      !mv.isDrop &&
      mv.fromRow === fromRank - 1 &&
      mv.fromCol === 9 - fromFile &&
      mv.toRow === toRank - 1 &&
      mv.toCol === 9 - toFile,
  );
  assert.ok(m, `合法手が見つかりません: ${fromFile}${fromRank}->${toFile}${toRank}`);
  return formatKifuNotation(st, m, st.turn);
}

// 3a. 先手：金 右 / 左
const sGoldRL = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 6, 8, 'SENTE', 'G');
  put(b, 4, 8, 'SENTE', 'G');
});
assert.equal(findNotation(sGoldRL, 4, 8, 5, 8), '▲５八金右');
assert.equal(findNotation(sGoldRL, 6, 8, 5, 8), '▲５八金左');

// 3b. 先手：金 左 / 直 / 右
const sGoldChoku = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 1, 9, 'SENTE', 'K');
  put(b, 6, 9, 'SENTE', 'G');
  put(b, 5, 9, 'SENTE', 'G');
  put(b, 4, 9, 'SENTE', 'G');
});
assert.equal(findNotation(sGoldChoku, 4, 9, 5, 8), '▲５八金右');
assert.equal(findNotation(sGoldChoku, 5, 9, 5, 8), '▲５八金直');
assert.equal(findNotation(sGoldChoku, 6, 9, 5, 8), '▲５八金左');

// 3c. 先手：金 上 / 寄 / 引（動作方向だけで一意）
const sGoldMotion = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 1, 9, 'SENTE', 'K');
  put(b, 4, 9, 'SENTE', 'G');
  put(b, 4, 8, 'SENTE', 'G');
  put(b, 5, 7, 'SENTE', 'G');
});
assert.equal(findNotation(sGoldMotion, 4, 9, 5, 8), '▲５八金上');
assert.equal(findNotation(sGoldMotion, 4, 8, 5, 8), '▲５八金寄');
assert.equal(findNotation(sGoldMotion, 5, 7, 5, 8), '▲５八金引');

// 3d. 後手視点反転：2筋の金が「左」、4筋の金が「右」（先手と逆！）
const sGoteGold = makeState((b) => {
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 4, 2, 'GOTE', 'G');
  put(b, 2, 2, 'GOTE', 'G');
}, 'GOTE');
assert.equal(findNotation(sGoteGold, 4, 2, 3, 2), '△３二金右');
assert.equal(findNotation(sGoteGold, 2, 2, 3, 2), '△３二金左');

// 3e. 成り駒短縮（龍・馬・と）
const sPromoted = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 3, 5, 'SENTE', 'R', true);
  put(b, 7, 5, 'SENTE', 'B', true);
  put(b, 5, 4, 'SENTE', 'P', true);
});
assert.equal(findNotation(sPromoted, 3, 5, 3, 4), '▲３四龍');
assert.equal(findNotation(sPromoted, 7, 5, 6, 4), '▲６四馬');
assert.equal(findNotation(sPromoted, 5, 4, 5, 3), '▲５三と');

console.log('PASS: 公式棋譜表記テスト（龍・馬・と／右・左・直・上・引・寄／後手反転）');

// --- Test 4: resignDiagnosis の minor_loss チップ（大駒リード・互角トレード抑止） ---
// 4a. 先手が飛車を1枚多く持つ（大駒リード）かつ金だけ1枚少ない → 「金損」を出さない
const sMajorLead = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 2, 8, 'SENTE', 'R');
  put(b, 4, 2, 'GOTE', 'G');
});
const dMajorLead = buildResignDiagnosis(sMajorLead, 'SENTE', 'hopeless_deficit');
assert.ok(
  !dMajorLead.chips.some((c) => c.id === 'minor_loss'),
  '大駒リード時は minor_loss チップを出さないこと',
);

// 4b. 大駒同数・先手が金1枚少ない代わりに銀1枚多い（小駒合計枚数互角）→ 「金損」を出さない
const sEvenTrade = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 6, 8, 'SENTE', 'S');
  put(b, 4, 2, 'GOTE', 'G');
});
const dEvenTrade = buildResignDiagnosis(sEvenTrade, 'SENTE', 'hopeless_deficit');
assert.ok(
  !dEvenTrade.chips.some((c) => c.id === 'minor_loss'),
  '小駒合計枚数が互角のトレード時は minor_loss チップを出さないこと',
);

// 4c. 大駒同数・後手だけ金1枚多い（明確な小駒損）→ 「金損」を出す
const sRealMinorLoss = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K');
  put(b, 4, 2, 'GOTE', 'G');
});
const dRealMinorLoss = buildResignDiagnosis(
  sRealMinorLoss,
  'SENTE',
  'hopeless_deficit',
);
assert.ok(
  dRealMinorLoss.chips.some((c) => c.id === 'minor_loss' && c.label === '金損'),
  '明確な金銀・桂香の枚数損時は minor_loss チップ（金損）を出すこと',
);

console.log('PASS: 投了診断 minor_loss チップ抑止テスト（大駒リード／互角トレード／実損）');

// --- Test 5: 入玉中（敵陣にいる玉）では「囲い崩壊」「自玉の露出」を出さない ---
const sEnteredKing = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 3, 2, 'SENTE', 'K'); // 先手玉が敵陣（2段目）へ入玉
});
const dEnteredKing = buildResignDiagnosis(
  sEnteredKing,
  'SENTE',
  'hopeless_deficit',
);
assert.ok(
  !dEnteredKing.chips.some((c) => c.id === 'king_exposure'),
  '入玉中の玉には king_exposure（囲い崩壊／自玉の露出）チップを出さないこと',
);

const sOwnCampExposed = makeState((b) => {
  put(b, 5, 1, 'GOTE', 'K');
  put(b, 5, 9, 'SENTE', 'K'); // 先手玉が自陣（9段目）で守りゼロ
});
const dOwnCampExposed = buildResignDiagnosis(
  sOwnCampExposed,
  'SENTE',
  'hopeless_deficit',
);
assert.ok(
  dOwnCampExposed.chips.some(
    (c) => c.id === 'king_exposure' && c.label === '囲い崩壊',
  ),
  '自陣で守りゼロの玉には「囲い崩壊」チップを出すこと',
);

console.log('PASS: 投了診断 king_exposure チップ抑止テスト（入玉中／自陣崩壊）');
