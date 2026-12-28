import {AIDefenseTactic, AIStyle} from './constants';
import {
  applyMoveRaw,
  BasePieceType,
  Board,
  findCheckingSquares,
  getBoardValue,
  getLegalMoves,
  isInCheck,
  isSquareAttackedBy,
  KING_SEE_SENTINEL,
  oppositeSide,
  ShogiMove,
  ShogiState,
  Side,
} from './shogiEngine';

/**
 * Expanded Shogi Opening Book (拡充・序盤定跡ブック) for BOTH SENTE (▲) & GOTE (△),
 * covering up to ~12–16+ plies across authentic Ibisha & Furibisha lines matched to
 * AIStyle (`居飛車・攻め` / `振り飛車・さばき` / `バランス` / `受け重視`) and
 * Castle (`美濃囲い` / `矢倉囲い` / `穴熊囲い` / `雁木囲い`).
 *
 * All lines are authored in canonical SENTE coordinates:
 * - File 9..1 -> col 0..8 (`col = 9 - file`)
 * - Rank 一..九 -> row 0..8 (`row = rank - 1`)
 * For GOTE, every move is automatically rotated 180 degrees (`r -> 8 - r`, `c -> 8 - c`),
 * guaranteeing authentic mirrored lines (e.g. ▲7六歩 <-> △3四歩, ▲2六歩 <-> △8四歩,
 * ▲6八飛 <-> △4二飛, ▲4八玉 <-> △6二玉, ▲6八銀 <-> △4二銀, ▲7八金 <-> △3二金).
 */

interface BookStep {
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  pieceType: BasePieceType;
  promote?: boolean;
  /** True when the step is an intentional exchange (e.g. 角換わり ▲2二角成, 相掛かり ▲2四歩/同飛) */
  allowExchange?: boolean;
}

interface OpeningLine {
  id: string;
  name: string;
  family: 'ibisha' | 'furibisha';
  castle: Exclude<AIDefenseTactic, 'auto'> | 'general';
  weights: Record<AIStyle, number>;
  steps: BookStep[];
}

function sq(file: number, rank: number): [number, number] {
  return [rank - 1, 9 - file];
}

function step(
  fromFile: number,
  fromRank: number,
  toFile: number,
  toRank: number,
  pieceType: BasePieceType,
  opts?: {promote?: boolean; allowExchange?: boolean},
): BookStep {
  const [fromRow, fromCol] = sq(fromFile, fromRank);
  const [toRow, toCol] = sq(toFile, toRank);
  return {
    fromRow,
    fromCol,
    toRow,
    toCol,
    pieceType,
    promote: opts?.promote ?? false,
    allowExchange: opts?.allowExchange ?? false,
  };
}

const OPENING_LINES: OpeningLine[] = [
  // ==========================================================================
  // 居飛車（IBISHA）OPENING REPERTOIRE
  // ==========================================================================

  // 1. 矢倉（Yagura — Classic 6六歩→6八銀→7七銀→7八金→6九玉→5八金→6七金右→8八玉）
  {
    id: 'yagura_classic',
    name: '矢倉囲い',
    family: 'ibisha',
    castle: 'yagura',
    weights: {
      balanced: 24,
      ibisha_attack: 26,
      furibisha_sabaki: 0,
      defense_focus: 38,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 7, 7, 'S'), // ▲7七銀 / △3三銀
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(5, 9, 6, 9, 'K'), // ▲6九玉 / △4一玉
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
      step(5, 8, 6, 7, 'G'), // ▲6七金右 / △4三金右
      step(8, 8, 7, 9, 'B'), // ▲7九角 / △3一角
      step(7, 9, 6, 8, 'B'), // ▲6八角 / △4二角
      step(6, 9, 7, 9, 'K'), // ▲7九玉 / △3一玉
      step(7, 9, 8, 8, 'K'), // ▲8八玉 / △2二玉
    ],
  },

  // 2. 矢倉・早銀型（Yagura Early Silver — ▲7六歩→▲6八銀→▲6六歩→▲7八金…）
  {
    id: 'yagura_early_silver',
    name: '矢倉・堅陣',
    family: 'ibisha',
    castle: 'yagura',
    weights: {
      balanced: 18,
      ibisha_attack: 20,
      furibisha_sabaki: 0,
      defense_focus: 34,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
      step(6, 8, 7, 7, 'S'), // ▲7七銀 / △3三銀
      step(5, 8, 6, 7, 'G'), // ▲6七金右 / △4三金右
      step(5, 9, 6, 9, 'K'), // ▲6九玉 / △4一玉
      step(8, 8, 7, 9, 'B'), // ▲7九角 / △3一角
      step(7, 9, 6, 8, 'B'), // ▲6八角 / △4二角
      step(6, 9, 7, 9, 'K'), // ▲7九玉 / △3一玉
      step(7, 9, 8, 8, 'K'), // ▲8八玉 / △2二玉
    ],
  },

  // 3. 角換わり（Kakugawari — ▲2六歩→▲7六歩→▲2五歩→▲7七角→▲8八銀→▲7七銀→▲6八玉→▲7八金→▲4八銀）
  {
    id: 'kakugawari_77b',
    name: '角換わり',
    family: 'ibisha',
    castle: 'general',
    weights: {
      balanced: 22,
      ibisha_attack: 34,
      furibisha_sabaki: 0,
      defense_focus: 8,
    },
    steps: [
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(8, 8, 7, 7, 'B'), // ▲7七角 / △3三角
      step(7, 9, 8, 8, 'S'), // ▲8八銀 / △2二銀
      step(7, 7, 2, 2, 'B', {promote: true, allowExchange: true}), // ▲2二角成 / △8八角成
      step(8, 8, 7, 7, 'S'), // ▲7七銀 / △3三銀
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(6, 8, 7, 9, 'K'), // ▲7九玉 / △3一玉
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
    ],
  },

  // 4. 角換わり・直行型（Kakugawari Direct Exchange — ▲7六歩→▲2六歩→▲2二角成→▲8八銀→▲7七銀…）
  {
    id: 'kakugawari_direct',
    name: '角換わり・早繰り',
    family: 'ibisha',
    castle: 'general',
    weights: {
      balanced: 14,
      ibisha_attack: 26,
      furibisha_sabaki: 0,
      defense_focus: 0,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(8, 8, 2, 2, 'B', {promote: true, allowExchange: true}), // ▲2二角成 / △8八角成
      step(7, 9, 8, 8, 'S'), // ▲8八銀 / △2二銀
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(8, 8, 7, 7, 'S'), // ▲7七銀 / △3三銀
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
      step(3, 7, 3, 6, 'P'), // ▲3六歩 / △7四歩
    ],
  },

  // 5. 相掛かり（Aigakari — ▲2六歩→▲2五歩→▲7八金→▲2四歩→▲同飛→▲2六飛→▲3八銀→▲6八玉）
  {
    id: 'aigakari',
    name: '相掛かり',
    family: 'ibisha',
    castle: 'general',
    weights: {
      balanced: 18,
      ibisha_attack: 34,
      furibisha_sabaki: 0,
      defense_focus: 4,
    },
    steps: [
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(2, 5, 2, 4, 'P', {allowExchange: true}), // ▲2四歩 / △8六歩
      step(2, 8, 2, 4, 'R', {allowExchange: true}), // ▲同飛 / △同飛
      step(2, 4, 2, 6, 'R'), // ▲2六飛 / △8四飛
      step(3, 9, 3, 8, 'S'), // ▲3八銀 / △7二銀
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
      step(3, 7, 3, 6, 'P'), // ▲3六歩 / △7四歩
    ],
  },

  // 6. 棒銀（Bougin — Classic Aggressive Climbing Silver）
  {
    id: 'bougin',
    name: '棒銀',
    family: 'ibisha',
    castle: 'general',
    weights: {
      balanced: 16,
      ibisha_attack: 36,
      furibisha_sabaki: 0,
      defense_focus: 0,
    },
    steps: [
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(3, 9, 3, 8, 'S'), // ▲3八銀 / △7二銀
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(3, 8, 2, 7, 'S'), // ▲2七銀 / △8三銀
      step(2, 7, 2, 6, 'S'), // ▲2六銀 / △8四銀
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(4, 9, 5, 8, 'G'), // ▲5八金 / △5二金
      step(6, 8, 7, 9, 'K'), // ▲7九玉 / △3一玉
    ],
  },

  // 7. 雁木囲い（Gangi — ▲7六歩→▲6六歩→▲6八銀→▲6七銀→▲5八金右→▲7八金→▲6九玉→▲5六歩）
  {
    id: 'gangi_classic',
    name: '雁木囲い',
    family: 'ibisha',
    castle: 'gangi',
    weights: {
      balanced: 22,
      ibisha_attack: 22,
      furibisha_sabaki: 0,
      defense_focus: 28,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 6, 7, 'S'), // ▲6七銀 / △4三銀
      step(4, 9, 5, 8, 'G'), // ▲5八金右 / △5二金右
      step(6, 9, 7, 8, 'G'), // ▲7八金 / △3二金
      step(5, 9, 6, 9, 'K'), // ▲6九玉 / △4一玉
      step(5, 7, 5, 6, 'P'), // ▲5六歩 / △5四歩
      step(6, 9, 7, 9, 'K'), // ▲7九玉 / △3一玉
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(4, 8, 5, 7, 'S'), // ▲5七銀 / △5三銀
    ],
  },

  // 8. 雁木・7八玉型（Modern Gangi with 6八玉→7八玉 & Twin Silvers）
  {
    id: 'gangi_78king',
    name: '現代雁木',
    family: 'ibisha',
    castle: 'gangi',
    weights: {
      balanced: 18,
      ibisha_attack: 18,
      furibisha_sabaki: 0,
      defense_focus: 24,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 6, 7, 'S'), // ▲6七銀 / △4三銀
      step(4, 9, 5, 8, 'G'), // ▲5八金右 / △5二金右
      step(5, 7, 5, 6, 'P'), // ▲5六歩 / △5四歩
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(6, 8, 7, 8, 'K'), // ▲7八玉 / △3二玉
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(4, 8, 5, 7, 'S'), // ▲5七銀 / △5三銀
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
    ],
  },

  // 9. 対振り飛車 舟囲い（Ibisha Funagakoi — Rapid Anti-Furibisha Setup）
  {
    id: 'ibisha_funagakoi',
    name: '舟囲い・居飛車',
    family: 'ibisha',
    castle: 'general',
    weights: {
      balanced: 22,
      ibisha_attack: 30,
      furibisha_sabaki: 0,
      defense_focus: 16,
    },
    steps: [
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(6, 8, 7, 8, 'K'), // ▲7八玉 / △3二玉
      step(4, 9, 5, 8, 'G'), // ▲5八金右 / △5二金右
      step(5, 7, 5, 6, 'P'), // ▲5六歩 / △5四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 5, 7, 'S'), // ▲5七銀 / △5三銀
    ],
  },

  // 10. 居飛車穴熊（Ibisha Anaguma — ▲2六歩→▲7六歩→▲4八銀→▲6八玉→▲7八玉→▲5八金右→▲5六歩→▲7七角→▲8八玉→▲9八香→▲9九玉）
  {
    id: 'ibisha_anaguma',
    name: '居飛車穴熊',
    family: 'ibisha',
    castle: 'anaguma',
    weights: {
      balanced: 14,
      ibisha_attack: 16,
      furibisha_sabaki: 0,
      defense_focus: 38,
    },
    steps: [
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(6, 8, 7, 8, 'K'), // ▲7八玉 / △3二玉
      step(4, 9, 5, 8, 'G'), // ▲5八金右 / △5二金右
      step(5, 7, 5, 6, 'P'), // ▲5六歩 / △5四歩
      step(8, 8, 7, 7, 'B'), // ▲7七角 / △3三角
      step(7, 8, 8, 8, 'K'), // ▲8八玉 / △2二玉
      step(9, 9, 9, 8, 'L'), // ▲9八香 / △1二香
      step(8, 8, 9, 9, 'K'), // ▲9九玉 / △1一玉
      step(7, 9, 8, 8, 'S'), // ▲8八銀 / △2二銀
      step(6, 9, 7, 9, 'G'), // ▲7九金 / △3一金
    ],
  },

  // 10b. 居飛車穴熊・角道重視型（▲7六歩→▲2六歩→▲2五歩→▲6八玉→▲7八玉→▲4八銀→▲5八金右→▲7七角→▲8八玉→▲9八香→▲9九玉→▲8八銀→▲7九金）
  {
    id: 'ibisha_anaguma_76p',
    name: '居飛車穴熊・角道型',
    family: 'ibisha',
    castle: 'anaguma',
    weights: {
      balanced: 14,
      ibisha_attack: 18,
      furibisha_sabaki: 0,
      defense_focus: 36,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(2, 7, 2, 6, 'P'), // ▲2六歩 / △8四歩
      step(2, 6, 2, 5, 'P'), // ▲2五歩 / △8五歩
      step(5, 9, 6, 8, 'K'), // ▲6八玉 / △4二玉
      step(6, 8, 7, 8, 'K'), // ▲7八玉 / △3二玉
      step(3, 9, 4, 8, 'S'), // ▲4八銀 / △6二銀
      step(4, 9, 5, 8, 'G'), // ▲5八金右 / △5二金右
      step(8, 8, 7, 7, 'B'), // ▲7七角 / △3三角
      step(7, 8, 8, 8, 'K'), // ▲8八玉 / △2二玉
      step(9, 9, 9, 8, 'L'), // ▲9八香 / △1二香
      step(8, 8, 9, 9, 'K'), // ▲9九玉 / △1一玉
      step(7, 9, 8, 8, 'S'), // ▲8八銀 / △2二銀
      step(6, 9, 7, 9, 'G'), // ▲7九金 / △3一金
    ],
  },

  // ==========================================================================
  // 振り飛車（FURIBISHA）OPENING REPERTOIRE
  // ==========================================================================

  // 11. 四間飛車＋美濃囲い（Shikenbisha + Mino Castle）
  {
    id: 'shikenbisha_mino',
    name: '四間飛車・美濃囲い',
    family: 'furibisha',
    castle: 'mino',
    weights: {
      balanced: 26,
      ibisha_attack: 0,
      furibisha_sabaki: 48,
      defense_focus: 28,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(2, 8, 6, 8, 'R'), // ▲6八飛 / △4二飛
      step(5, 9, 4, 8, 'K'), // ▲4八玉 / △6二玉
      step(4, 8, 3, 8, 'K'), // ▲3八玉 / △7二玉
      step(3, 8, 2, 8, 'K'), // ▲2八玉 / △8二玉
      step(3, 9, 3, 8, 'S'), // ▲3八銀 / △7二銀
      step(6, 9, 5, 8, 'G'), // ▲5八金左 / △5二金左
      step(7, 9, 7, 8, 'S'), // ▲7八銀 / △3二銀
      step(7, 8, 6, 7, 'S'), // ▲6七銀 / △4三銀
      step(8, 8, 7, 7, 'B'), // ▲7七角 / △3三角
      step(4, 7, 4, 6, 'P'), // ▲4六歩 / △6四歩（高美濃発展）
    ],
  },

  // 12. 中飛車＋美濃囲い（Gokigen / Sente Nakabisha + Mino Castle）
  {
    id: 'nakabisha_mino',
    name: '中飛車・美濃囲い',
    family: 'furibisha',
    castle: 'mino',
    weights: {
      balanced: 18,
      ibisha_attack: 0,
      furibisha_sabaki: 40,
      defense_focus: 8,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(5, 7, 5, 6, 'P'), // ▲5六歩 / △5四歩
      step(2, 8, 5, 8, 'R'), // ▲5八飛 / △5二飛
      step(5, 9, 4, 8, 'K'), // ▲4八玉 / △6二玉
      step(4, 8, 3, 8, 'K'), // ▲3八玉 / △7二玉
      step(3, 8, 2, 8, 'K'), // ▲2八玉 / △8二玉
      step(3, 9, 3, 8, 'S'), // ▲3八銀 / △7二銀
      step(5, 6, 5, 5, 'P', {allowExchange: true}), // ▲5五歩 / △5五歩
      step(6, 9, 5, 9, 'G'), // ▲5九金左 / △5一金左
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 5, 7, 'S'), // ▲5七銀 / △5三銀
    ],
  },

  // 13. 三間飛車＋美濃囲い（Sankenbisha / Ishida-ryu + Mino Castle）
  {
    id: 'sankenbisha_mino',
    name: '三間飛車・美濃囲い',
    family: 'furibisha',
    castle: 'mino',
    weights: {
      balanced: 16,
      ibisha_attack: 0,
      furibisha_sabaki: 36,
      defense_focus: 14,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(7, 6, 7, 5, 'P'), // ▲7五歩 / △3五歩
      step(2, 8, 7, 8, 'R'), // ▲7八飛 / △3二飛
      step(5, 9, 4, 8, 'K'), // ▲4八玉 / △6二玉
      step(4, 8, 3, 8, 'K'), // ▲3八玉 / △7二玉
      step(3, 8, 2, 8, 'K'), // ▲2八玉 / △8二玉
      step(3, 9, 3, 8, 'S'), // ▲3八銀 / △7二銀
      step(6, 9, 5, 8, 'G'), // ▲5八金左 / △5二金左
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(7, 9, 6, 8, 'S'), // ▲6八銀 / △4二銀
      step(6, 8, 6, 7, 'S'), // ▲6七銀 / △4三銀
    ],
  },

  // 14. 振り飛車穴熊（Furibisha Anaguma — ▲6八飛→▲4八玉→▲3八玉→▲2八玉→▲1八香→▲1九玉→▲2八銀→▲3九金）
  {
    id: 'furibisha_anaguma',
    name: '振り飛車穴熊',
    family: 'furibisha',
    castle: 'anaguma',
    weights: {
      balanced: 12,
      ibisha_attack: 0,
      furibisha_sabaki: 26,
      defense_focus: 36,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(2, 8, 6, 8, 'R'), // ▲6八飛 / △4二飛
      step(5, 9, 4, 8, 'K'), // ▲4八玉 / △6二玉
      step(4, 8, 3, 8, 'K'), // ▲3八玉 / △7二玉
      step(3, 8, 2, 8, 'K'), // ▲2八玉 / △8二玉
      step(1, 9, 1, 8, 'L'), // ▲1八香 / △9二香
      step(2, 8, 1, 9, 'K'), // ▲1九玉 / △9一玉
      step(3, 9, 2, 8, 'S'), // ▲2八銀 / △8二銀
      step(4, 9, 3, 9, 'G'), // ▲3九金 / △7一金
      step(6, 9, 5, 8, 'G'), // ▲5八金左 / △5二金左
      step(5, 8, 4, 8, 'G'), // ▲4八金 / △6二金
      step(4, 8, 3, 8, 'G'), // ▲3八金 / △7二金
    ],
  },

  // 15. 三間飛車穴熊（Sankenbisha Anaguma — ▲7六歩→▲7五歩→▲7八飛→▲6六歩→▲4八玉→▲3八玉→▲2八玉→▲1八香→▲1九玉→▲2八銀→▲3九金）
  {
    id: 'furibisha_anaguma_sanken',
    name: '三間飛車穴熊',
    family: 'furibisha',
    castle: 'anaguma',
    weights: {
      balanced: 12,
      ibisha_attack: 0,
      furibisha_sabaki: 24,
      defense_focus: 34,
    },
    steps: [
      step(7, 7, 7, 6, 'P'), // ▲7六歩 / △3四歩
      step(7, 6, 7, 5, 'P'), // ▲7五歩 / △3五歩
      step(2, 8, 7, 8, 'R'), // ▲7八飛 / △3二飛
      step(6, 7, 6, 6, 'P'), // ▲6六歩 / △4四歩
      step(5, 9, 4, 8, 'K'), // ▲4八玉 / △6二玉
      step(4, 8, 3, 8, 'K'), // ▲3八玉 / △7二玉
      step(3, 8, 2, 8, 'K'), // ▲2八玉 / △8二玉
      step(1, 9, 1, 8, 'L'), // ▲1八香 / △9二香
      step(2, 8, 1, 9, 'K'), // ▲1九玉 / △9一玉
      step(3, 9, 2, 8, 'S'), // ▲2八銀 / △8二銀
      step(4, 9, 3, 9, 'G'), // ▲3九金 / △7一金
      step(6, 9, 5, 8, 'G'), // ▲5八金左 / △5二金左
    ],
  },
];

function getPieceTacticalVal(type: BasePieceType, promoted: boolean): number {
  if (type === 'K') return KING_SEE_SENTINEL;
  return getBoardValue(type, promoted);
}

/**
 * Distance from `side`'s back rank (0 = 9段目/1段目, 2 = 7段目/3段目 camp border, 3 = 6段目/4段目).
 */
function distFromOwnBack(row: number, side: Side): number {
  return side === 'SENTE' ? 8 - row : row;
}

/**
 * Finds the cheapest opponent piece directly attacking `(row, col)` on `board`.
 * Returns `Infinity` if no opponent piece attacks `(row, col)`.
 */
function findCheapestAttackerValue(
  board: Board,
  row: number,
  col: number,
  attackerSide: Side,
): number {
  const attackers = findCheckingSquares(board, row, col, attackerSide);
  if (attackers.length === 0) return Infinity;
  let minVal = Infinity;
  for (let i = 0; i < attackers.length; i++) {
    const [ar, ac] = attackers[i];
    const p = board[ar]?.[ac];
    if (!p) continue;
    const val = getPieceTacticalVal(p.type, p.promoted);
    if (val < minVal) minVal = val;
  }
  return minVal;
}

/**
 * Checks whether an opponent piece is approaching or crossing own camp's 3rd rank:
 * - Any enemy non-pawn piece reaches own 4th rank or deeper (`distFromOwnBack <= 3`), OR
 * - Any enemy pawn reaches own 3rd rank / camp border or deeper (`distFromOwnBack <= 2`).
 */
function hasEnemyApproachingOwnCamp(board: Board, side: Side): boolean {
  const opp = oppositeSide(side);
  for (let r = 0; r < 9; r++) {
    const dBack = distFromOwnBack(r, side);
    if (dBack > 3) continue;
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== opp) continue;
      if (p.type === 'P' && !p.promoted) {
        if (dBack <= 2) return true;
      } else {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks whether any own major piece (`飛・角・龍・馬`) is threatened by a cheaper
 * opponent piece, OR any own Gold/Silver is threatened by a Pawn/Lance/Knight, OR
 * any valuable own piece (`飛・角・金・銀`) is hanging undefended.
 */
function hasCheaperAttackerOnValuablePiece(
  board: Board,
  side: Side,
  allowEqualBishopExchange = false,
): boolean {
  const opp = oppositeSide(side);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const p = board[r][c];
      if (!p || p.side !== side) continue;
      if (
        p.type !== 'R' &&
        p.type !== 'B' &&
        p.type !== 'G' &&
        p.type !== 'S'
      ) {
        continue;
      }

      const cheapestOpp = findCheapestAttackerValue(board, r, c, opp);
      if (cheapestOpp === Infinity) continue;

      const ownVal = getPieceTacticalVal(p.type, p.promoted);
      const isDefended = isSquareAttackedBy(board, r, c, side);

      // Undefended major/gold/silver under immediate attack -> exit book immediately!
      if (!isDefended) {
        return true;
      }

      // Major piece (飛・角・龍・馬) threatened by a strictly cheaper opponent piece
      if (p.type === 'R' || p.type === 'B') {
        if (cheapestOpp < ownVal) {
          return true;
        }
        // Unbooked direct major-piece collision:
        // - Enemy Rook directly colliding with our Rook/Bishop on an open file/rank
        // - Enemy Bishop off its home square directly targeting our Rook/Bishop
        if (!allowEqualBishopExchange) {
          const attackers = findCheckingSquares(board, r, c, opp);
          const oppBishopHomeR = opp === 'SENTE' ? 7 : 1;
          const oppBishopHomeC = opp === 'SENTE' ? 1 : 7;
          for (let i = 0; i < attackers.length; i++) {
            const [ar, ac] = attackers[i];
            const ap = board[ar]?.[ac];
            if (!ap) continue;
            if (ap.type === 'R') {
              return true; // Direct Rook clash (飛車先衝突)
            }
            if (
              ap.type === 'B' &&
              (ar !== oppBishopHomeR || ac !== oppBishopHomeC || p.type === 'R')
            ) {
              return true; // Active enemy Bishop directly clashing with our major piece
            }
          }
        }
      } else {
        // Gold/Silver attacked by Pawn/Lance/Knight (board value <= Knight 380)
        if (cheapestOpp <= getBoardValue('N', false)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Checks if opponent pushed an edge pawn (1筋 / 9筋) past rank 5 toward our camp
 * (`distFromOwnBack <= 3`, i.e., 1六/9六 for Sente or 1四/9四 for Gote).
 * Returns the threatened edge column (`0` or `8`), or `-1` if none.
 */
function findOpponentDeepEdgePawnCol(board: Board, side: Side): number {
  const opp = oppositeSide(side);
  const edgeCols = [0, 8];
  for (let i = 0; i < edgeCols.length; i++) {
    const col = edgeCols[i];
    for (let r = 0; r < 9; r++) {
      if (distFromOwnBack(r, side) > 3) continue;
      const p = board[r][col];
      if (p && p.side === opp && p.type === 'P' && !p.promoted) {
        return col;
      }
    }
  }
  return -1;
}

/**
 * Enhanced Opening Book Tactical Auto-Exit Guard (`定跡の戦術的自動解除`).
 * Immediately exits the opening book to let full search handle sharp positions when ANY occur:
 * 1. Own King is in check or an immediate free/profitable capture exists.
 * 2. Enemy non-pawn reaches own 4th rank or deeper, or enemy pawn reaches own 3rd rank.
 * 3. A cheaper enemy piece threatens our major piece (`飛・角・龍・馬`) or `P/L/N` threatens `G/S`,
 *    or an active direct major-piece clash (`飛車先衝突・角衝突`) is occurring.
 */
/**
 * 相手の大駒（未成の角・飛車）が次の1手で自陣へ合法に成り込める（馬・龍になれる）
 * 差し迫った戦術的脅威を検出する。
 * 例：3局目 16手目 △３五角 → 次 △５七角成（馬作り＋飛車素抜き）の定跡盲点を防ぐ。
 */
function hasEnemyMajorPromotionThreat(state: ShogiState): boolean {
  const side = state.turn;
  const opp = oppositeSide(side);
  const oppMoves = getLegalMoves(state.board, state.hands, opp);
  for (const m of oppMoves) {
    if (m.isDrop || !m.promote) continue;
    if (m.pieceType !== 'B' && m.pieceType !== 'R') continue;
    // 移動先に味方の利きがない（無防備に馬・龍を作られる）場合のみ定跡を解除。
    // ※ 通常の角交換（例：▲７六歩△３四歩後の△８八角成）は自陣銀で守られており解除しない。
    const defendedByUs = isSquareAttackedBy(state.board, m.toRow, m.toCol, side);
    if (!defendedByUs) {
      return true;
    }
  }
  return false;
}

/**
 * 相手の歩が次の1手で自陣へ無防備に成り込める（と金を作られる）
 * 差し迫った戦術的脅威を検出する。
 * 例：G3 16手目 △８六歩 → 次 △８七歩成（飛車先の無防備な突破）の定跡盲点を防ぐ。
 */
function hasEnemyPawnPromotionThreat(state: ShogiState): boolean {
  const side = state.turn;
  const opp = oppositeSide(side);
  const oppMoves = getLegalMoves(state.board, state.hands, opp);
  for (const m of oppMoves) {
    if (m.isDrop || !m.promote || m.pieceType !== 'P') continue;
    if (!isSquareAttackedBy(state.board, m.toRow, m.toCol, side)) {
      return true;
    }
  }
  return false;
}

export function shouldExitOpeningBook(
  state: ShogiState,
  legalMoves: ShogiMove[],
): boolean {
  const side = state.turn;
  if (isInCheck(state.board, side)) return true;
  if (hasUrgentTacticalCapture(state, legalMoves)) return true;
  if (hasEnemyApproachingOwnCamp(state.board, side)) return true;
  if (hasEnemyMajorPromotionThreat(state)) return true;
  if (hasEnemyPawnPromotionThreat(state)) return true;
  if (hasCheaperAttackerOnValuablePiece(state.board, side, false)) return true;
  return false;
}

function orientStep(s: BookStep, side: Side): BookStep {
  if (side === 'SENTE') return s;
  return {
    fromRow: 8 - s.fromRow,
    fromCol: 8 - s.fromCol,
    toRow: 8 - s.toRow,
    toCol: 8 - s.toCol,
    pieceType: s.pieceType,
    promote: s.promote,
    allowExchange: s.allowExchange,
  };
}

function matchesBookStep(move: ShogiMove, target: BookStep): boolean {
  if (move.isDrop) return false;
  return (
    move.fromRow === target.fromRow &&
    move.fromCol === target.fromCol &&
    move.toRow === target.toRow &&
    move.toCol === target.toCol &&
    move.pieceType === target.pieceType &&
    move.promote === Boolean(target.promote)
  );
}

function moveStepSignature(move: ShogiMove): string {
  return `${move.pieceType}:${move.fromRow ?? -1},${move.fromCol ?? -1}->${move.toRow},${move.toCol}:${move.promote ? 1 : 0}`;
}

function bookStepSignature(s: BookStep): string {
  return `${s.pieceType}:${s.fromRow},${s.fromCol}->${s.toRow},${s.toCol}:${s.promote ? 1 : 0}`;
}

/**
 * Returns true if the current side has a clear tactical capture of an undefended
 * piece or a profitable capture (e.g. SEE >= 180), so the opening book NEVER passes up
 * an immediate free piece or blunder punishment.
 */
function hasUrgentTacticalCapture(
  state: ShogiState,
  legalMoves: ShogiMove[],
): boolean {
  const side = state.turn;
  const opp = oppositeSide(side);
  for (const m of legalMoves) {
    if (!m.captured) continue;
    const victimVal = getBoardValue(m.captured.type, m.captured.promoted);
    const {board: nb} = applyMoveRaw(state.board, state.hands, m, side);
    const recapturable = isSquareAttackedBy(nb, m.toRow, m.toCol, opp);
    // Never ignore an undefended piece (even a free Lance/Knight/Silver/Gold/Bishop/Rook or promoted piece)
    if (!recapturable && victimVal >= 180) {
      return true;
    }
    const attackerVal = getBoardValue(m.pieceType, false);
    // Never ignore a winning capture like Pawn taking Lance/Knight/Silver/Gold/Bishop/Rook!
    if (victimVal - attackerVal >= 180) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether the opponent has launched an early Rook-file attack (e.g. △8五歩 for Gote /
 * ▲2五歩 for Sente) threatening our Bishop head (`8六`/`2六`) so we don't ignore urgent defense.
 */
function isRookHeadThreatened(
  board: ShogiState['board'],
  side: Side,
): boolean {
  const opp = oppositeSide(side);
  // In SENTE perspective: enemy rook pawn at 8五 = (4, 1), threatening 8六 = (5, 1) and 8七 = (6, 1)
  const threatPawnR = side === 'SENTE' ? 4 : 4;
  const threatCol = side === 'SENTE' ? 1 : 7;
  const headR = side === 'SENTE' ? 5 : 3;
  const basePawnR = side === 'SENTE' ? 6 : 2;
  const bishopHomeR = side === 'SENTE' ? 7 : 1;

  const enemyPawn = board[threatPawnR]?.[threatCol];
  if (!enemyPawn || enemyPawn.side !== opp || enemyPawn.type !== 'P') {
    return false;
  }
  // Check if opponent's Rook is still aligned on that file
  let oppRookOnFile = false;
  for (let r = 0; r < 9; r++) {
    const p = board[r]?.[threatCol];
    if (p && p.side === opp && p.type === 'R') {
      oppRookOnFile = true;
      break;
    }
  }
  if (!oppRookOnFile) return false;

  // Check if our 8七/2三 pawn is still there and how many pieces defend 8六/2六
  const ownBasePawn = board[basePawnR]?.[threatCol];
  const ownBishopHome = board[bishopHomeR]?.[threatCol];
  if (!ownBasePawn || ownBasePawn.side !== side) return false;

  // If 8六/2六 is NOT defended by a Silver/Gold/Bishop (e.g. 7八金 / 7七角 / 7七銀 not yet played),
  // moving the Bishop away or ignoring the head is dangerous!
  const headDefended = isSquareAttackedBy(board, headR, threatCol, side);
  const baseDefendedByNonBishop =
    isSquareAttackedBy(board, basePawnR, threatCol, side) &&
    !(
      ownBishopHome &&
      ownBishopHome.side === side &&
      ownBishopHome.type === 'B'
    );
  return !headDefended && !baseDefendedByNonBishop;
}

/**
 * Ensures the book move itself does not step into an immediate losing capture,
 * leave the Bishop diagonal / Rook head exposed to an active opponent attack, or
 * leave a valuable piece hanging for free.
 */
function isBookMoveSafe(
  state: ShogiState,
  move: ShogiMove,
  allowExchange: boolean,
): boolean {
  const side = state.turn;
  const opp = oppositeSide(side);

  // 0. If opponent pushed an edge pawn (1筋/9筋) past rank 5 and this book move ignores that edge file, exit book!
  const deepEdgeCol = findOpponentDeepEdgePawnCol(state.board, side);
  if (deepEdgeCol >= 0 && move.toCol !== deepEdgeCol && !allowExchange) {
    return false;
  }

  const {board: nb} = applyMoveRaw(state.board, state.hands, move, side);

  // 1. If the piece we just moved can be captured immediately on an undefended square or by a cheaper piece
  const cheapestOnMoved = findCheapestAttackerValue(
    nb,
    move.toRow,
    move.toCol,
    opp,
  );
  if (cheapestOnMoved < Infinity && !allowExchange) {
    const defended = isSquareAttackedBy(nb, move.toRow, move.toCol, side);
    const movedVal = getPieceTacticalVal(move.pieceType, move.promote);
    if (!defended && movedVal >= 300) {
      return false;
    }
    if (cheapestOnMoved < movedVal) {
      return false;
    }
    // Even if defended, don't walk Rook or Bishop into an unbooked capture
    if (movedVal >= getBoardValue('B', false)) {
      return false;
    }
  }

  // 2. If opponent is threatening our Rook head (△8五歩 / ▲2五歩), don't leave 8七/2三 unprotected
  if (isRookHeadThreatened(state.board, side) && !allowExchange) {
    const threatCol = side === 'SENTE' ? 1 : 7;
    const headR = side === 'SENTE' ? 5 : 3;
    const basePawnR = side === 'SENTE' ? 6 : 2;
    const stillDefendsHead = isSquareAttackedBy(nb, headR, threatCol, side);
    const baseStillDefended = isSquareAttackedBy(nb, basePawnR, threatCol, side);
    // Reject moves that vacate protection of the base pawn without defending 8六/2六
    if (!baseStillDefended && !stillDefendsHead) {
      return false;
    }
  }

  // 3. Ensure NO own major piece (飛・角・龍・馬) is left vulnerable to a cheaper piece or direct clash,
  //    and NO Gold/Silver is left hanging or threatened by Pawn/Lance/Knight
  if (hasCheaperAttackerOnValuablePiece(nb, side, allowExchange)) {
    return false;
  }

  return true;
}

/**
 * Checks whether an opening line is consistent with `myPastMoves` (exact prefix OR
 * smooth transposition where all past moves belong to the line's step set) and
 * returns the next unplayed, legal step in that line without ever repeating a move.
 */
function findNextLineStep(
  line: OpeningLine,
  side: Side,
  myPastMoves: ShogiMove[],
  pastMoveSigs: Set<string>,
  state: ShogiState,
  legalMoves: ShogiMove[],
): {move: ShogiMove; allowExchange: boolean; exactPrefix: boolean} | null {
  const orientedSteps = line.steps.map((s) => orientStep(s, side));
  const lineStepSigs = new Set(orientedSteps.map(bookStepSignature));

  // Verify every past move by this side belongs to this line's plan (allowing minor transpositions
  // or 1 forced tactical recapture like 同銀 / 同飛)
  let exactPrefix = true;
  let nonLineMoves = 0;
  for (let i = 0; i < myPastMoves.length; i++) {
    const pm = myPastMoves[i];
    if (i >= orientedSteps.length || !matchesBookStep(pm, orientedSteps[i])) {
      exactPrefix = false;
    }
    if (!lineStepSigs.has(moveStepSignature(pm))) {
      // Allow up to 1 forced recapture (e.g. 同銀 after opponent initiated Kakugawari)
      if (pm.captured && nonLineMoves === 0) {
        nonLineMoves += 1;
      } else {
        return null;
      }
    }
  }

  // First try exact sequential step if we are still on exact prefix
  if (exactPrefix && myPastMoves.length < orientedSteps.length) {
    const nextStep = orientedSteps[myPastMoves.length];
    const sig = bookStepSignature(nextStep);
    if (!pastMoveSigs.has(sig)) {
      const matched = legalMoves.find((lm) => matchesBookStep(lm, nextStep));
      if (matched) {
        return {
          move: matched,
          allowExchange: Boolean(nextStep.allowExchange),
          exactPrefix: true,
        };
      }
    }
  }

  // Transposition-friendly scan: pick the earliest unplayed step whose destination isn't already
  // occupied by that exact piece and which is currently legal
  for (let i = 0; i < orientedSteps.length; i++) {
    const candidateStep = orientedSteps[i];
    const sig = bookStepSignature(candidateStep);
    if (pastMoveSigs.has(sig)) continue;

    // Skip if the target piece is already standing on the destination square
    const destOcc = state.board[candidateStep.toRow]?.[candidateStep.toCol];
    if (
      destOcc &&
      destOcc.side === side &&
      destOcc.type === candidateStep.pieceType &&
      destOcc.promoted === Boolean(candidateStep.promote)
    ) {
      continue;
    }

    const matched = legalMoves.find((lm) => matchesBookStep(lm, candidateStep));
    if (matched) {
      return {
        move: matched,
        allowExchange: Boolean(candidateStep.allowExchange),
        exactPrefix: false,
      };
    }
  }

  return null;
}

/**
 * Looks up a verified, tactically safe opening book move for the current position,
 * `AIStyle`, and selected `AIDefenseTactic` (おまかせ / 美濃 / 矢倉 / 穴熊 / 雁木).
 * Always validates against `legalMoves`, avoids repeating moves, responds to early
 * Rook-head threats, and returns null once out of book, in check, or when an immediate
 * tactical capture (`SEE >= 180`) is available.
 */
export function lookupOpeningBookMove(
  state: ShogiState,
  style: AIStyle,
  legalMoves: ShogiMove[],
  defenseTactic: AIDefenseTactic = 'auto',
): {move: ShogiMove; lineName: string} | null {
  const maxBookPly = defenseTactic === 'auto' ? 16 : 22;
  if (state.moveCount >= maxBookPly) return null;
  if (state.resolution.type !== 'ONGOING') return null;

  const side = state.turn;
  if (shouldExitOpeningBook(state, legalMoves)) return null;

  // Extract this side's own previous moves from Kifu
  const myPastMoves = state.kifu
    .filter((entry) => entry.side === side)
    .map((entry) => entry.move);

  const stepIndex = myPastMoves.length;
  const maxSteps = defenseTactic === 'auto' ? 8 : 11;
  if (stepIndex >= maxSteps) return null;

  const pastMoveSigs = new Set(myPastMoves.map(moveStepSignature));
  const rookHeadThreat = isRookHeadThreatened(state.board, side);
  const headCol = side === 'SENTE' ? 1 : 7;
  const headRow = side === 'SENTE' ? 5 : 3;

  const candidates: {move: ShogiMove; weight: number; lineName: string}[] = [];

  for (const line of OPENING_LINES) {
    let weight: number;
    if (defenseTactic !== 'auto') {
      // Strictly guide opening lines toward the explicitly chosen castle formation
      if (line.castle !== defenseTactic) continue;
      // Never force opposite-family opening book lines on incompatible style/castle pairings
      // (e.g. ibisha_attack + mino, furibisha_sabaki + yagura/gangi, or mismatched anaguma).
      // Falling back to AI search keeps Rook placement and castle choice mutually consistent.
      if (style === 'ibisha_attack' && line.family !== 'ibisha') continue;
      if (style === 'furibisha_sabaki' && line.family !== 'furibisha') continue;
      weight = line.weights[style] > 0 ? line.weights[style] * 2 : 0;
      if (
        defenseTactic === 'anaguma' &&
        style === 'ibisha_attack' &&
        line.family === 'ibisha'
      ) {
        weight += 70;
      } else if (
        defenseTactic === 'anaguma' &&
        style === 'furibisha_sabaki' &&
        line.family === 'furibisha'
      ) {
        weight += 70;
      }
    } else {
      weight = line.weights[style];
    }
    if (weight <= 0) continue;

    const found = findNextLineStep(
      line,
      side,
      myPastMoves,
      pastMoveSigs,
      state,
      legalMoves,
    );
    if (!found) continue;

    if (!isBookMoveSafe(state, found.move, found.allowExchange)) {
      continue;
    }

    // Prefer exact prefix continuation slightly over transposed fallback
    let finalWeight = found.exactPrefix ? weight * 1.25 : weight * 0.75;

    // Responsive early defense: when opponent pushed Rook pawn to 8五/2五,
    // boost moves that immediately defend 8六/2六 (e.g. ▲7八金, ▲7七角, ▲7七銀, ▲6六歩)
    if (rookHeadThreat) {
      const {board: nb} = applyMoveRaw(state.board, state.hands, found.move, side);
      if (isSquareAttackedBy(nb, headRow, headCol, side)) {
        finalWeight *= 2.4;
      }
    }

    candidates.push({
      move: found.move,
      weight: finalWeight,
      lineName: line.name,
    });
  }

  if (candidates.length === 0) return null;

  // Weighted random selection so both Human vs AI and AI vs AI play rich, varied openings
  const totalWeight = candidates.reduce((acc, c) => acc + c.weight, 0);
  let r = Math.random() * totalWeight;
  for (const c of candidates) {
    r -= c.weight;
    if (r <= 0) {
      return {move: c.move, lineName: c.lineName};
    }
  }
  const last = candidates[candidates.length - 1];
  return {move: last.move, lineName: last.lineName};
}
