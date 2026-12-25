import {
  ArrowLeft,
  HelpCircle,
  Info,
  Pause,
  Play,
  RotateCw,
  Shield,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {THEME} from './constants';
import {
  countActiveMaxims,
  createCustomMaximId,
  createDefaultPieceMaximConfig,
  CustomPieceMaximEntry,
  getPieceMaximsByGroup,
  isBuiltInMaximModified,
  isCustomPieceMaximEntry,
  MAXIM_CUSTOM_NOTE_MAX_LEN,
  MAXIM_CUSTOM_TITLE_MAX_LEN,
  MAXIM_PHASE_LABELS_JA,
  MAXIM_PHASE_ORDER,
  MAXIM_PIECE_GROUP_LABELS_JA,
  MAXIM_PIECE_GROUP_ORDER,
  MAXIM_ROLE_LABELS_JA,
  MAXIM_ROLE_ORDER,
  MAXIM_WEIGHT_LABELS_JA,
  MAXIM_WEIGHT_ORDER,
  MaximPhase,
  MaximPieceGroup,
  MaximRole,
  MaximWeight,
  PIECE_MAXIM_BY_ID,
  PIECE_MAXIMS,
  PieceMaximConfig,
  PieceMaximEntry,
  PieceMaximOverride,
  resolveMaximEnabled,
  resolveMaximNoteJa,
  resolveMaximWeight,
} from './pieceMaxims';
import {AutonomousMateDiscovery, DefenseSafetyKind} from './shogiAI';
import {
  BasePieceType,
  formatWaivedResignLabel,
  KifuEntry,
  PIECE_KANJI,
  Side,
} from './shogiEngine';
import {MenuOverlay} from './utils/helper';

export type GuideTab = 'visual' | 'pieces' | 'maxims' | 'rules';

export type KifuTransitionKind =
  | 'initial'
  | 'escalate'
  | 'reestablished'
  | 'reversal'
  | 'escaped'
  | 'check_escaped';

export interface KifuTransitionInfo {
  kind: KifuTransitionKind;
  tier: 0 | 1 | 2 | 3 | 4;
  /** Compact Japanese pill label displayed on Kifu rows (e.g. '詰めろ回避', '王手回避', '逆転・必至', '昇格・詰み筋', '被・詰み筋', '再・詰めろ'). */
  label: string;
  /** Descriptive Japanese tooltip. */
  tooltip: string;
  /** Side that holds the resulting threat (or executed the escape). */
  attacker?: Side;
  /** Side that played the move on this ply. */
  mover?: Side;
  /** True when the mover's own move allowed the opponent to establish, escalate, or re-enter a threat (`attacker !== mover`). */
  isOpponentThreat?: boolean;
  /** True when this move also immediately answered a check on the mover's King. */
  alsoEscapedCheck?: boolean;
}

export function getKifuTransitionBadgeClass(
  kind: KifuTransitionKind,
  tier: 0 | 1 | 2 | 3 | 4,
  isOpponentThreat = false,
  alsoEscapedCheck = false,
): string {
  if (kind === 'check_escaped') {
    if (tier >= 4) {
      return isOpponentThreat
        ? 'bg-[#991B1B] hover:bg-[#7F1D1D] border-[#FCA5A5] text-[#FEF2F2]'
        : 'bg-[#065F46] hover:bg-[#047857] border-[#6EE7B7] text-[#ECFDF5]';
    }
    if (tier === 3) {
      return isOpponentThreat
        ? 'bg-[#BE123C] hover:bg-[#9F1239] border-[#FDA4AF] text-[#FFF1F2]'
        : 'bg-[#5B21B6] hover:bg-[#4C1D95] border-[#C4B5FD] text-[#F5F3FF]';
    }
    if (isOpponentThreat && tier >= 1) {
      return tier === 2
        ? 'bg-[#C2410C] hover:bg-[#9A3412] border-[#FDBA74] text-[#FFF7ED]'
        : 'bg-[#B45309] hover:bg-[#92400E] border-[#FCD34D] text-[#FFFBEB]';
    }
    return 'bg-[#0F766E] hover:bg-[#115E59] border-[#5EEAD4] text-[#F0FDFA]';
  }
  if (kind === 'escaped') {
    if (alsoEscapedCheck && tier <= 2) {
      return 'bg-[#0F766E] hover:bg-[#115E59] border-[#5EEAD4] text-[#F0FDFA]';
    }
    return 'bg-[#047857] hover:bg-[#065F46] border-[#6EE7B7] text-[#ECFDF5]';
  }
  if (isOpponentThreat) {
    // Clear defensive/warning palette when the mover's move exposed an OPPONENT threat (`被・○○`)
    if (tier >= 4) {
      return 'bg-[#991B1B] hover:bg-[#7F1D1D] border-[#FCA5A5] text-[#FEF2F2]';
    }
    if (tier === 3) {
      return 'bg-[#BE123C] hover:bg-[#9F1239] border-[#FDA4AF] text-[#FFF1F2]';
    }
    if (tier === 2) {
      return 'bg-[#C2410C] hover:bg-[#9A3412] border-[#FDBA74] text-[#FFF7ED]';
    }
    return 'bg-[#B45309] hover:bg-[#92400E] border-[#FCD34D] text-[#FFFBEB]';
  }
  if (kind === 'reversal') {
    return 'bg-gradient-to-r from-[#991B1B] via-[#BA2B20] to-[#B45309] hover:from-[#7F1D1D] hover:to-[#92400E] border-[#FDE047] text-[#FEF9C3]';
  }
  if (kind === 'escalate') {
    return 'bg-gradient-to-r from-[#C2410C] to-[#BA2B20] hover:from-[#9A3412] hover:to-[#991B1B] border-[#FDBA74] text-[#FFF7ED]';
  }
  if (kind === 'reestablished') {
    return 'bg-[#4338CA] hover:bg-[#3730A3] border-[#C7D2FE] text-[#EEF2FF]';
  }
  // kind === 'initial'
  if (tier === 4) {
    return 'bg-[#065F46] hover:bg-[#047857] border-[#6EE7B7] text-[#ECFDF5]';
  }
  if (tier === 3) {
    return 'bg-[#9F1239] hover:bg-[#881337] border-[#FDA4AF] text-[#FFF1F2]';
  }
  if (tier === 2) {
    return 'bg-[#B45309] hover:bg-[#92400E] border-[#FCD34D] text-[#FFFBEB]';
  }
  return 'bg-[#0F766E] hover:bg-[#115E59] border-[#5EEAD4] text-[#F0FDFA]';
}

export interface KifuTagInfo {
  ply: number;
  /** True ONLY on the establishing move of an unbroken Hisshi chain (必至成立・確定). */
  isHisshi: boolean;
  /** True on subsequent attacker moves of an already-established unbroken Hisshi chain (e.g. after opponent's delaying checks). */
  isHisshiContinuation?: boolean;
  /** The establishing ply (N) of the unbroken Hisshi chain this move belongs to. */
  hisshiStartPly?: number | null;
  /** True on the establishing move of the decisive unbroken Hisshi chain. */
  isDecisiveHisshi?: boolean;
  isTsumeroNogare: boolean;
  isTsumero: boolean;
  /** True on subsequent attacker moves where the same Tsumero threat continues unbroken. */
  isTsumeroContinuation?: boolean;
  /** The establishing ply of the unbroken Tsumero chain this move belongs to. */
  tsumeroStartPly?: number | null;
  isDecisiveTsumero?: boolean;
  isNitesuki: boolean;
  /** True on subsequent attacker moves where the same Nitesuki threat continues unbroken. */
  isNitesukiContinuation?: boolean;
  /** The establishing ply of the unbroken Nitesuki chain this move belongs to. */
  nitesukiStartPly?: number | null;
  /** True when the move gave check (王手) without a higher tactical tag. */
  isCheck?: boolean;
  /** True when this check was a delaying check (延命の王手) inside an unbroken Hisshi chain. */
  isDelayingCheck?: boolean;
  tsumeroPlies: 1 | 3 | null;
  tsumeroAttacker: Side | null;
  tsumeroDefender: Side | null;
  hasMate: boolean;
  /** True on subsequent plies inside an already-active unbroken forced mate sequence. */
  isMateContinuation?: boolean;
  /** The establishing ply of the unbroken forced mate chain this move belongs to. */
  mateStartPly?: number | null;
  matePlies: number | null;
  mateAttacker: Side | null;
  isMateStart: boolean;
  isCheckmate: boolean;
  /** Populated when AI autonomously discovered a strictly shorter or brand-new forced mate on this ply. */
  autonomousMateDiscovery?: AutonomousMateDiscovery | null;
  /** Deterministic tactical transition badge derived from the shared continuity engine. */
  transition?: KifuTransitionInfo | null;
}

export type GameHighlightTone =
  | 'amber'
  | 'emerald'
  | 'orange'
  | 'crimson'
  | 'teal';

export interface GameHighlightItem {
  ply: number;
  notation: string;
  label:
    | '最初の詰めろ'
    | '逆転の攻防'
    | '必至成立'
    | '詰み開始'
    | '二手すき'
    | '決着の一手'
    | '投了終局';
  /** Optional concise note (e.g. '連続王手2回後も継続') for tooltip / compact detail. */
  detail?: string;
  tone: GameHighlightTone;
  /** Optional full summary text for special terminal items (e.g. resignation). */
  customSummary?: string;
  /** Optional compact badge label override (defaults to `label`). */
  badgeLabel?: string;
}

export function getHighlightToneStyles(tone: GameHighlightTone): {
  pill: string;
  row: string;
} {
  switch (tone) {
    case 'emerald':
      return {
        pill: 'bg-[#047857] text-[#ECFDF5] border-[#6EE7B7]',
        row: 'bg-[#ECFDF5]/90 hover:bg-[#D1FAE5] border-[#059669]/45',
      };
    case 'orange':
      return {
        pill: 'bg-[#C2410C] text-[#FFF7ED] border-[#FDBA74]',
        row: 'bg-[#FFF7ED]/95 hover:bg-[#FFEDD5] border-[#EA580C]/45',
      };
    case 'crimson':
      return {
        pill: 'bg-[#9F1239] text-[#FEF9C3] border-[#FCD34D]',
        row: 'bg-[#FFF1F2]/95 hover:bg-[#FFE4E6] border-[#BA2B20]/45',
      };
    case 'teal':
      return {
        pill: 'bg-[#0F766E] text-[#F0FDFA] border-[#5EEAD4]',
        row: 'bg-[#F0FDFA]/95 hover:bg-[#CCFBF1] border-[#0D9488]/45',
      };
    case 'amber':
    default:
      return {
        pill: 'bg-[#B45309] text-[#FFFBEB] border-[#FCD34D]',
        row: 'bg-[#FFFBEB]/95 hover:bg-[#FEF3C7] border-[#D97706]/45',
      };
  }
}

interface PieceGuideItem {
  type: BasePieceType;
  promoted: boolean;
  label: string;
  desc: string;
  /** 5x5 grid centered at (2,2): '.' empty, 'o' step, 's' slide, 'k' knight jump */
  grid: string[];
}

const PIECE_GUIDES: PieceGuideItem[] = [
  {
    type: 'K',
    promoted: false,
    label: '玉将 / 王将',
    desc: '全方向に1マス移動。取られると負け。',
    grid: ['.....', '.ooo.', '.oXo.', '.ooo.', '.....'],
  },
  {
    type: 'R',
    promoted: false,
    label: '飛車（飛）',
    desc: '縦横に何マスでも直進できる大駒。',
    grid: ['..s..', '..s..', 'ssXss', '..s..', '..s..'],
  },
  {
    type: 'R',
    promoted: true,
    label: '龍王（龍）',
    desc: '飛車の動き＋斜め1マス。最強の攻め駒。',
    grid: ['..s..', '.oso.', 'ssXss', '.oso.', '..s..'],
  },
  {
    type: 'B',
    promoted: false,
    label: '角行（角）',
    desc: '斜め4方向に何マスでも進める大駒。',
    grid: ['s...s', '.s.s.', '..X..', '.s.s.', 's...s'],
  },
  {
    type: 'B',
    promoted: true,
    label: '龍馬（馬）',
    desc: '角行の動き＋縦横1マス。攻守の要。',
    grid: ['s...s', '.sos.', '.oXo.', '.sos.', 's...s'],
  },
  {
    type: 'G',
    promoted: false,
    label: '金将（金）',
    desc: '斜め後ろ以外の6方向に1マス。成りなし。',
    grid: ['.....', '.ooo.', '.oXo.', '..o..', '.....'],
  },
  {
    type: 'S',
    promoted: false,
    label: '銀将（銀）',
    desc: '前3方向と斜め後ろ2方向に1マス。成ると金と同じ。',
    grid: ['.....', '.ooo.', '..X..', '.o.o.', '.....'],
  },
  {
    type: 'N',
    promoted: false,
    label: '桂馬（桂）',
    desc: '2マス前・左右1マスへ飛び越え。成ると金と同じ。',
    grid: ['.k.k.', '.....', '..X..', '.....', '.....'],
  },
  {
    type: 'L',
    promoted: false,
    label: '香車（香）',
    desc: '前方に何マスでも直進。成ると金と同じ。',
    grid: ['..s..', '..s..', '..X..', '.....', '.....'],
  },
  {
    type: 'P',
    promoted: false,
    label: '歩兵（歩 → と）',
    desc: '前に1マス。敵陣で「と金」に成ると金と同じ。',
    grid: ['.....', '..o..', '..X..', '.....', '.....'],
  },
];

/**
 * Miniature wooden Shogi piece rendered with the real wooden koma asset
 * (with a crisp SVG pentagon fallback so it never breaks).
 */
function MiniKomaVisual({
  kanji,
  promoted = false,
  rotated = false,
  sizeClass = 'w-9 h-10',
  lifted = false,
}: {
  kanji: string;
  promoted?: boolean;
  rotated?: boolean;
  sizeClass?: string;
  lifted?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = promoted
    ? 'assets/images/koma_promoted_blank.png'
    : 'assets/images/koma_wood_blank.png';

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${sizeClass} ${
        rotated ? 'rotate-180' : ''
      } ${lifted ? '-translate-y-0.5 scale-105 drop-shadow-md' : 'drop-shadow-sm'}`}>
      {!imgFailed ? (
        <img
          src={src}
          alt=""
          aria-hidden="true"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-contain pointer-events-none"
        />
      ) : (
        <svg
          viewBox="0 0 60 66"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none">
          <polygon
            points="30,3 52,14 57,63 3,63 8,14"
            fill={promoted ? '#E5A852' : '#F2DDA8'}
            stroke={promoted ? '#BA2B20' : '#7A542A'}
            strokeWidth="3"
          />
        </svg>
      )}
      <span
        className={`relative z-10 font-black leading-none translate-y-[2px] text-[17px] ${
          promoted ? 'text-[#BA2B20]' : 'text-[#1D140D]'
        }`}
        style={{fontFamily: THEME.fontSerif}}>
        {kanji}
      </span>
    </div>
  );
}

/**
 * Miniature Kaya-wood board square tile matching the real shogi_board_wood canvas look.
 */
function MiniKayaSquare({
  children,
  className = '',
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-md border-[1.5px] border-[#3A2715] overflow-hidden flex items-center justify-center shrink-0 shadow-inner ${className}`}
      style={{
        backgroundColor: THEME.kayaWoodFallback,
        backgroundImage:
          'linear-gradient(135deg, rgba(247, 224, 165, 0.42) 0%, rgba(214, 163, 86, 0.25) 55%, rgba(180, 125, 52, 0.28) 100%)',
      }}>
      {children}
    </div>
  );
}

/**
 * Illustrated SVG diagram showing traditional board-flanking Komadai placement
 * (upper-left flank = topSide Komadai, lower-right flank = bottomSide Komadai)
 * and mirrored Left/Right 攻／守 Perspective Status Cards.
 */
function ScreenLayoutDiagram() {
  return (
    <div className="w-full rounded-xl bg-[#EFE5CE] border border-[#C7B089] p-2.5 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
        <span
          className="text-xs sm:text-sm font-extrabold text-[#2E2117]"
          style={{fontFamily: THEME.fontSerif}}>
          画面配置図（左右2段＋縦長アシスト・駒台わき戦況＋選べる3種レイアウト）
        </span>
        <span className="text-[11.5px] font-bold px-2 py-0.5 rounded bg-[#E2D3B2] text-[#4A3828]">
          標準：最下部バー（設定で切替可）
        </span>
      </div>

      <svg
        viewBox="0 0 600 296"
        role="img"
        aria-label="左右外側は①棋士・打ち方と②縦長の攻防アシストの2段対称、中央の9x9将棋盤の左上わきには上側攻／守戦況とその下に上側木製駒台、右下わきには下側木製駒台とその下に下側攻／守戦況、下部に棋譜ドロワー展開ボタンと操作バーを配置した画面構成図"
        className="w-full h-auto block rounded-lg border border-[#B59A72] bg-[#241C15] shadow-inner">
        <defs>
          <linearGradient id="guide-kaya" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E9C379" />
            <stop offset="100%" stopColor="#D3A252" />
          </linearGradient>
          <linearGradient id="guide-tray" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8C5F3C" />
            <stop offset="100%" stopColor="#5C3B22" />
          </linearGradient>
          <linearGradient id="guide-atk-gold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#D1FAE5" />
          </linearGradient>
        </defs>

        {/* Dark wood backdrop */}
        <rect x="0" y="0" width="600" height="296" fill="#241C15" />

        {/* === OUTER LEFT PANEL (2-Tier Tall Assist): topSide (△後手・上側) === */}
        <rect x="8" y="8" width="114" height="248" rx="8" fill="#2B2118" stroke="#5A3F26" strokeWidth="1.2" />

        {/* Tier 1: 棋士・打ち方パネル */}
        <rect x="14" y="14" width="102" height="46" rx="6" fill="#EFE5CE" stroke="#B59A72" strokeWidth="1.4" />
        <text x="19" y="27" fontSize="8.6" fontWeight="800" fill="#4A3828" fontFamily={THEME.fontUi}>
          ① △後手（上側）棋士
        </text>
        <text x="19" y="39" fontSize="8" fontWeight="600" fill="#5C4430" fontFamily={THEME.fontUi}>
          時計・囲い・棋風
        </text>
        <rect x="19" y="43" width="54" height="12" rx="2.5" fill="#8D5B2B" fillOpacity="0.2" />
        <text x="46" y="52" textAnchor="middle" fontSize="7.8" fontWeight="800" fill="#4A2E14" fontFamily={THEME.fontUi}>連携</text>

        {/* Tier 2: 縦長・攻防アシストパネル (Left = topSide attack / defense) */}
        <rect x="14" y="66" width="102" height="184" rx="7" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.6" />
        <text x="20" y="81" fontSize="8.6" fontWeight="800" fill="#0F766E" fontFamily={THEME.fontSerif}>
          ② 攻防アシスト
        </text>
        <rect x="20" y="89" width="90" height="20" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="1" />
        <text x="24" y="102.5" fontSize="8.2" fontWeight="800" fill="#92400E" fontFamily={THEME.fontUi}>1手詰 △3八金打</text>
        <rect x="20" y="114" width="90" height="20" rx="4" fill="#CCFBF1" stroke="#5EEAD4" strokeWidth="1" />
        <text x="24" y="127.5" fontSize="7.8" fontWeight="700" fill="#115E59" fontFamily={THEME.fontUi}>手順・理由を縦長表示</text>
        <rect x="20" y="139" width="90" height="20" rx="4" fill="#CCFBF1" stroke="#5EEAD4" strokeWidth="1" />
        <text x="24" y="152.5" fontSize="7.8" fontWeight="700" fill="#115E59" fontFamily={THEME.fontUi}>候補をゆったり確認</text>
        <text x="65" y="236" textAnchor="middle" fontSize="7.8" fontWeight="700" fill="#0F766E" fontFamily={THEME.fontUi}>
          [攻め][受け]タブ切替
        </text>

        {/* === BOARD-LEFT FLANK: △攻／守 戦況 → 木製置台 (△持駒) === */}
        {/* △ 攻／守戦況 panel directly ABOVE top-left Komadai */}
        <rect x="130" y="14" width="58" height="58" rx="6" fill="#FAF4E8" stroke="#F59E0B" strokeWidth="1.6" />
        <text x="134" y="25" fontSize="7" fontWeight="800" fill="#3A2A1D" fontFamily={THEME.fontUi}>△戦況</text>
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={161 + i * 5} y="19.5" width="3.8" height="3.8" rx="0.8" fill="#8B7961" />
        ))}
        <rect x="133" y="29" width="52" height="17" rx="3" fill="url(#guide-atk-gold)" stroke="#F59E0B" strokeWidth="1" />
        <text x="159" y="40.5" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#451A03" fontFamily={THEME.fontSerif}>攻:1手詰</text>
        <rect x="133" y="50" width="52" height="17" rx="3" fill="#F3EBD8" stroke="#D6C7AD" strokeWidth="0.9" />
        <text x="159" y="61.5" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#4A3A2B" fontFamily={THEME.fontSerif}>守:安全</text>
        <rect x="130" y="78" width="58" height="108" rx="6" fill="url(#guide-tray)" stroke="#8D5B2B" strokeWidth="2" />
        <rect x="132" y="80" width="54" height="16" rx="3.5" fill="#2C1B0E" fillOpacity="0.88" />
        <text x="159" y="91.5" textAnchor="middle" fontSize="8.6" fontWeight="800" fill="#F3E6CC" fontFamily={THEME.fontUi}>
          △持駒
        </text>
        <g transform="translate(147, 118)">
          <polygon points="0,-10 8,-6 10,10 -10,10 -8,-6" fill="#F2DDA8" stroke="#7A542A" strokeWidth="1" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>金</text>
        </g>
        <g transform="translate(171, 118)">
          <polygon points="0,-10 8,-6 10,10 -10,10 -8,-6" fill="#F2DDA8" stroke="#7A542A" strokeWidth="1" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>銀</text>
        </g>
        <g transform="translate(159, 150)">
          <polygon points="0,-10 8,-6 10,10 -10,10 -8,-6" fill="#F2DDA8" stroke="#7A542A" strokeWidth="1" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>歩</text>
        </g>

        {/* === CENTER: 9x9 KAYA SHOGI BOARD === */}
        <rect x="194" y="14" width="212" height="236" rx="6" fill="url(#guide-kaya)" stroke="#7A4C22" strokeWidth="2.4" />
        <g transform="translate(209, 36)">
          <rect x="0" y="0" width="182" height="182" fill="none" stroke="#1D140D" strokeWidth="1.5" />
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <React.Fragment key={i}>
              <line x1={(182 / 9) * i} y1="0" x2={(182 / 9) * i} y2="182" stroke="#1D140D" strokeWidth="0.7" strokeOpacity="0.75" />
              <line x1="0" y1={(182 / 9) * i} x2="182" y2={(182 / 9) * i} stroke="#1D140D" strokeWidth="0.7" strokeOpacity="0.75" />
            </React.Fragment>
          ))}
          {[[3, 3], [3, 6], [6, 3], [6, 6]].map(([r, c]) => (
            <circle key={`${r}-${c}`} cx={(182 / 9) * c} cy={(182 / 9) * r} r="2" fill="#1D140D" />
          ))}
          <circle cx={(182 / 9) * 4.5} cy={(182 / 9) * 7.5} r="9" fill="none" stroke="#BA2B20" strokeWidth="2" />
          <text x={(182 / 9) * 4.5} y={(182 / 9) * 7.5 + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>玉</text>
          <text x={(182 / 9) * 4.5} y={(182 / 9) * 1.5 + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>王</text>
        </g>
        <text x="300" y="29.5" textAnchor="middle" fontSize="9.2" fontWeight="700" fill="#2E2117" fontFamily={THEME.fontSerif}>
          ９ ８ ７ ６ ５ ４ ３ ２ １
        </text>
        <text x="300" y="240" textAnchor="middle" fontSize="8.2" fontWeight="700" fill="#2E2117" fontFamily={THEME.fontUi}>
          攻／守は各駒台のすぐそばへ配置
        </text>

        {/* === BOARD-RIGHT FLANK: 木製置台 (▲持駒) → ▲攻／守 戦況 === */}
        <rect x="412" y="78" width="58" height="108" rx="6" fill="url(#guide-tray)" stroke="#E5C27D" strokeWidth="2.2" />
        <rect x="414" y="80" width="54" height="16" rx="3.5" fill="#3A2413" fillOpacity="0.92" />
        <text x="441" y="91.5" textAnchor="middle" fontSize="8.6" fontWeight="800" fill="#FDE68A" fontFamily={THEME.fontUi}>
          ▲持駒
        </text>
        <g transform="translate(429, 118)">
          <polygon points="0,-10 8,-6 10,10 -10,10 -8,-6" fill="#F2DDA8" stroke="#7A542A" strokeWidth="1" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>桂</text>
        </g>
        <g transform="translate(453, 118)">
          <polygon points="0,-10 8,-6 10,10 -10,10 -8,-6" fill="#F2DDA8" stroke="#7A542A" strokeWidth="1" />
          <text x="0" y="3.5" textAnchor="middle" fontSize="10" fontWeight="800" fill="#1D140D" fontFamily={THEME.fontSerif}>歩</text>
          <rect x="2" y="3" width="16" height="11" rx="4" fill="#1D140D" stroke="#F7F1E3" strokeWidth="0.9" />
          <text x="10" y="11" textAnchor="middle" fontSize="7.8" fontWeight="800" fill="#F7F1E3">×2</text>
        </g>
        {/* ▲ 攻／守戦況 panel directly BELOW bottom-right Komadai */}
        <rect x="412" y="192" width="58" height="58" rx="6" fill="#FAF4E8" stroke="#EF4444" strokeWidth="1.6" />
        <text x="416" y="203" fontSize="7" fontWeight="800" fill="#3A2A1D" fontFamily={THEME.fontUi}>▲戦況</text>
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={443 + i * 5} y="197.5" width="3.8" height="3.8" rx="0.8" fill={i < 1 ? '#DC2626' : '#FEE2E2'} stroke={i < 1 ? '#DC2626' : '#FCA5A5'} strokeWidth="0.6" />
        ))}
        <rect x="415" y="207" width="52" height="17" rx="3" fill="#F3EBD8" stroke="#D6C7AD" strokeWidth="0.9" />
        <text x="441" y="218.5" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#4A3A2B" fontFamily={THEME.fontSerif}>攻:詰なし</text>
        <rect x="415" y="228" width="52" height="17" rx="3" fill="#FEE2E2" stroke="#DC2626" strokeWidth="1" />
        <text x="441" y="239.5" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#7F1D1D" fontFamily={THEME.fontSerif}>守:危機</text>

        {/* === OUTER RIGHT PANEL (2-Tier Tall Assist): bottomSide (▲先手・下側) === */}
        <rect x="478" y="8" width="114" height="248" rx="8" fill="#2B2118" stroke="#5A3F26" strokeWidth="1.2" />

        {/* Tier 1: 棋士・打ち方パネル */}
        <rect x="484" y="14" width="102" height="46" rx="6" fill="#F7F1E3" stroke="#BA2B20" strokeWidth="1.8" />
        <text x="489" y="27" fontSize="8.6" fontWeight="800" fill="#BA2B20" fontFamily={THEME.fontUi}>
          ① ▲先手（下側）棋士
        </text>
        <text x="489" y="39" fontSize="8" fontWeight="600" fill="#4A3828" fontFamily={THEME.fontUi}>
          手番・時計・囲い
        </text>
        <rect x="489" y="43" width="48" height="12" rx="2.5" fill="#8D5B2B" fillOpacity="0.2" />
        <text x="513" y="52" textAnchor="middle" fontSize="7.8" fontWeight="800" fill="#4A2E14" fontFamily={THEME.fontUi}>手動対局</text>

        {/* Tier 2: 縦長・攻防アシストパネル (Right = active bottomSide attack/defense; Kifu opens as drawer!) */}
        <rect x="484" y="66" width="102" height="184" rx="7" fill="#FDF6EC" stroke="#EA580C" strokeWidth="1.6" />
        <text x="490" y="81" fontSize="8.6" fontWeight="800" fill="#9A3412" fontFamily={THEME.fontSerif}>
          ② 攻防アシスト
        </text>
        <rect x="490" y="89" width="90" height="20" rx="4" fill="#FEF3C7" stroke="#D97706" strokeWidth="1" />
        <text x="494" y="102.5" fontSize="8.2" fontWeight="800" fill="#B45309" fontFamily={THEME.fontUi}>★ 逆転の攻防</text>
        <rect x="490" y="114" width="90" height="20" rx="4" fill="#ECFDF5" stroke="#6EE7B7" strokeWidth="1" />
        <text x="494" y="127.5" fontSize="7.8" fontWeight="800" fill="#047857" fontFamily={THEME.fontUi}>○防げる4手 ×詰み</text>
        <rect x="490" y="139" width="90" height="20" rx="4" fill="#FEF2F2" stroke="#FECACA" strokeWidth="1" />
        <text x="494" y="152.5" fontSize="7.6" fontWeight="700" fill="#991B1B" fontFamily={THEME.fontUi}>縦に広く読みやすい</text>
        <text x="535" y="236" textAnchor="middle" fontSize="7.4" fontWeight="700" fill="#5C4430" fontFamily={THEME.fontUi}>
          攻防両方／受けのみ／OFF
        </text>

        {/* === UNIFIED BOTTOM BAR (Mode B Default) === */}
        <rect x="8" y="262" width="584" height="26" rx="6" fill="#2A1F16" stroke="#8D5B2B" strokeWidth="1.4" />
        <rect x="14" y="265" width="64" height="20" rx="4" fill="#B45309" stroke="#FDE68A" strokeWidth="0.8" />
        <text x="46" y="278.5" textAnchor="middle" fontSize="8.8" fontWeight="800" fill="#FFFBEB" fontFamily={THEME.fontUi}>棋譜 (42) ▾</text>
        <text x="86" y="278.5" fontSize="8.8" fontWeight="700" fill="#F3E6CC" fontFamily={THEME.fontSerif}>42手目 ▲3二金 [詰めろ]</text>
        <rect x="206" y="266" width="34" height="18" rx="3.5" fill="#3A2B1F" stroke="#8D5B2B" strokeWidth="0.8" />
        <text x="223" y="278.5" textAnchor="middle" fontSize="8.6" fontWeight="800" fill="#F7F1E3" fontFamily={THEME.fontUi}>◀  ▶</text>
        <rect x="245" y="266" width="48" height="18" rx="3.5" fill="#B45309" />
        <text x="269" y="278.5" textAnchor="middle" fontSize="8.6" fontWeight="800" fill="#FFFBEB" fontFamily={THEME.fontUi}>詰めろへ</text>
        <text x="582" y="278.5" textAnchor="end" fontSize="8.8" fontWeight="700" fill="#F3E6CC" fontFamily={THEME.fontUi}>
          待った・ヒント・盤面反転・投了
        </text>
      </svg>

      {/* 3 Selectable Landscape Layout Modes Summary */}
      <div
        data-testid="guide-layout-modes"
        className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-xs">
        <div className="rounded-lg bg-[#FAF5E9] border border-[#C7B089] px-2.5 py-2">
          <div className="font-extrabold text-[#8D5B2B]">
            最下部バー（標準）
          </div>
          <p className="text-[#3A2C21] leading-relaxed mt-0.5">
            左右は①棋士・②縦長アシストの2段。左は上側駒台の上、右は下側駒台の下に攻／守戦況を配置。
          </p>
        </div>
        <div className="rounded-lg bg-[#FAF5E9] border border-[#C7B089] px-2.5 py-2">
          <div className="font-extrabold text-[#8D5B2B]">上下バー</div>
          <p className="text-[#3A2C21] leading-relaxed mt-0.5">
            中央の盤面上に棋譜バー、盤面下に操作バーを分離配置。
          </p>
        </div>
        <div className="rounded-lg bg-[#FAF5E9] border border-[#C7B089] px-2.5 py-2">
          <div className="font-extrabold text-[#8D5B2B]">盤面最大</div>
          <p className="text-[#3A2C21] leading-relaxed mt-0.5">
            上下バーを無くし盤面を最大化。左は戦況→駒台→操作、右は棋譜→駒台→戦況を収納。
          </p>
        </div>
      </div>

      <p className="text-[12.5px] text-[#4A3828] mt-2.5 leading-relaxed">
        ※対局中の右上<strong>「設定」→「盤面レイアウト」</strong>から3つの配置をいつでも切り替えられます。左右外パネルは<strong>①棋士・打ち方 → ②縦長の攻防アシスト</strong>の完全対称2段構成とし、ミラー対称の<strong>「攻／守」戦況パネルは左右それぞれの木製駒台のそば（左フランク＝上側駒台の上／右フランク＝下側駒台の下）</strong>へ配置してアシスト欄を広く縦に伸ばしています。<strong>「棋譜 (N)」</strong>ボタンを押すと<strong>右パネル上に棋譜ドロワーがスライド展開</strong>し、中央の9×9盤面と駒台を隠さずに着手・局面振り返りができます。2列表示の棋譜は<strong>左右の列を盤面の左側・右側対局者の並びに揃えて表示</strong>し、<strong>「盤面反転」</strong>とも自動で連動します。
      </p>
    </div>
  );
}

/**
 * Live-styled miniature preview of a Mirrored 2-Row Attack/Defense (攻／守) Perspective Status Card
 * matching SideMateStatusCard & shogiRenderer.ts colors 100%.
 */
function SamplePerspectiveCard({
  headerLabel,
  hpSegments,
  hpFillClass,
  hpEmptyClass,
  cardBorderClass,
  attackText,
  attackRowClass,
  attackPillClass,
  attackTextClass,
  defenseText,
  defenseRowClass,
  defensePillClass,
  defenseTextClass,
  caption,
}: {
  headerLabel: string;
  hpSegments: 0 | 1 | 2 | 3 | 4 | 5;
  hpFillClass: string;
  hpEmptyClass: string;
  cardBorderClass: string;
  attackText: string;
  attackRowClass: string;
  attackPillClass: string;
  attackTextClass: string;
  defenseText: string;
  defenseRowClass: string;
  defensePillClass: string;
  defenseTextClass: string;
  caption?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div
        className={`rounded-xl px-2.5 pt-2 pb-2.5 border-2 bg-[#faf4e8] shadow-sm flex flex-col gap-1.5 ${cardBorderClass}`}>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs leading-tight font-extrabold text-[#3a2a1d] truncate">
            {headerLabel}
          </span>
          <div className="flex items-center gap-[2px] shrink-0">
            {[0, 1, 2, 3, 4].map((idx) => (
              <span
                key={idx}
                className={`w-2.5 h-2 rounded-[2px] border ${
                  idx < hpSegments ? hpFillClass : hpEmptyClass
                }`}
              />
            ))}
          </div>
        </div>
        <div
          className={`flex items-center gap-1.5 min-h-[32px] h-auto py-1 px-1.5 rounded-lg border ${attackRowClass}`}>
          <span
            className={`w-[22px] h-[20px] rounded text-[11.5px] font-black leading-none inline-flex items-center justify-center shrink-0 ${attackPillClass}`}>
            攻
          </span>
          <span
            className={`text-[13px] font-extrabold leading-snug break-words ${attackTextClass}`}
            style={{fontFamily: THEME.fontSerif}}>
            {attackText}
          </span>
        </div>
        <div
          className={`flex items-center gap-1.5 min-h-[32px] h-auto py-1 px-1.5 rounded-lg border ${defenseRowClass}`}>
          <span
            className={`w-[22px] h-[20px] rounded text-[11.5px] font-black leading-none inline-flex items-center justify-center shrink-0 ${defensePillClass}`}>
            守
          </span>
          <span
            className={`text-[13px] font-extrabold leading-snug break-words ${defenseTextClass}`}
            style={{fontFamily: THEME.fontSerif}}>
            {defenseText}
          </span>
        </div>
      </div>
      {caption && (
        <p className="text-xs text-[#4A3828] leading-relaxed px-0.5">{caption}</p>
      )}
    </div>
  );
}

/**
 * Rich illustrated Visual Guide tab (「画面の見方・図解」).
 */
function VisualGuideTab() {
  const mirrorTableRows: {
    attack: string;
    attackBadge: string;
    defense: string;
    defenseBadge: string;
    hp: string;
  }[] = [
    {
      attack: '詰みなし',
      attackBadge: 'bg-[#f3ebd8] text-[#6d5b47] border-[#d6c7ad]',
      defense: '安全',
      defenseBadge: 'bg-[#f3ebd8] text-[#5c4b37] border-[#d6c7ad]',
      hp: '5/5',
    },
    {
      attack: '詰めろ狙い（二手すき）',
      attackBadge: 'bg-teal-50 text-teal-900 border-teal-300',
      defense: '二手すき（余裕2手）',
      defenseBadge: 'bg-amber-50 text-amber-900 border-amber-300',
      hp: '4/5',
    },
    {
      attack: '必至狙い（決め手あり）',
      attackBadge:
        'bg-gradient-to-r from-teal-100 via-emerald-50 to-amber-100 text-teal-950 border-teal-500',
      defense: '必至警戒（次で受けなし）',
      defenseBadge:
        'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-950 border-amber-500',
      hp: '3/5',
    },
    {
      attack: '王手中',
      attackBadge: 'bg-emerald-50 text-emerald-900 border-emerald-400',
      defense: '王手（受け必要）',
      defenseBadge: 'bg-orange-50 text-orange-950 border-orange-400',
      hp: '2/5',
    },
    {
      attack: '詰めろ中',
      attackBadge: 'bg-emerald-100 text-emerald-950 border-emerald-500',
      defense: '被詰めろ（放置で詰み）',
      defenseBadge: 'bg-orange-100 text-orange-950 border-orange-500',
      hp: '2/5',
    },
    {
      attack: '必至（勝ち確定圏）',
      attackBadge: 'bg-gradient-to-r from-amber-50 to-emerald-100 text-emerald-950 border-amber-500',
      defense: '必至（受けなし）',
      defenseBadge: 'bg-red-100 text-red-950 border-red-500',
      hp: '1/5',
    },
    {
      attack: 'N手詰あり！',
      attackBadge: 'bg-gradient-to-r from-amber-100 to-emerald-100 text-amber-950 border-amber-500',
      defense: 'N手詰の危機',
      defenseBadge: 'bg-red-100 text-red-950 border-red-600',
      hp: '1/5',
    },
    {
      attack: '詰ませた（勝利）',
      attackBadge: 'bg-gradient-to-r from-amber-200 to-yellow-100 text-amber-950 border-amber-500',
      defense: '詰み（敗北）',
      defenseBadge: 'bg-red-200 text-red-950 border-red-700',
      hp: '0/5',
    },
  ];

  return (
    <div
      data-testid="visual-guide-content"
      className="flex flex-col gap-4 text-[#1D140D]">
      {/* SECTION 1: Mirrored Attack/Defense (攻／守) Perspective Status Cards & Layout */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 border-l-4 border-[#BA2B20] pl-2.5">
          <div>
            <h3
              className="text-sm sm:text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              1. 盤面わき駒台と「攻／守」ミラー戦況カードの見方
            </h3>
            <p className="text-[12.5px] text-[#4A3828] leading-relaxed">
              左右のカードは厳密に鏡合わせ（左の攻＝右の守・左の守＝右の攻）。どちらが攻めていてどちらが危ないか絶対に迷いません
            </p>
          </div>
        </div>

        {/* Illustrated tabletop diagram */}
        <ScreenLayoutDiagram />

        {/* Mirrored Principle Summary Box */}
        <div
          data-testid="king-status-4-principles"
          className="rounded-xl bg-[#FAF5E9] border-2 border-[#B59A72] p-2.5 sm:p-3 shadow-sm flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Sparkles size={15} className="text-[#B45309] shrink-0" />
            <span
              className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              鏡合わせ（ミラー対称）の読み方ルール（対局・AI観戦共通）
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[12.5px] text-[#2E2117] leading-relaxed">
            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2">
              <strong>① 左の「攻」＝右の「守」／左の「守」＝右の「攻」</strong>
              ：左カードは上側視点、右カードは下側視点で、同じ局面を必ず対称に表示します。
            </div>
            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2">
              <strong>② 攻＝青緑・金／守＝橙・赤（左右共通色ルール）</strong>
              ：どちらのカードでも「攻めチャンスは青緑・金」「自玉のピンチは橙・赤＋5段階HP」で統一。
            </div>
            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2">
              <strong>③ 駒台わき戦況＋縦長アシスト＋棋譜ドロワー</strong>
              ：木製置台のすぐそば（左フランク＝上側駒台の上／右フランク＝下側駒台の下）に攻／守戦況を配置し、左右外パネルは①棋士・②縦長アシストの対称2段構成。棋譜は右パネル上に非遮蔽ドロワー展開します。
            </div>
            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2">
              <strong>④ 棋譜バッジは「指した手（攻め側）」基準</strong>
              ：棋譜の [詰めろ] [逃れ詰めろ] [必至] [詰み筋] [二手すき] [詰み] はその脅威を作った手に付きます。
            </div>
          </div>
        </div>

        {/* Live Mirrored Real Samples (Example 1: △後手 has 1手詰; Example 2: ▲先手 Checkmated △後手) */}
        <div className="flex flex-col gap-2 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span
              className="text-xs sm:text-[13px] font-extrabold text-[#2E2117]"
              style={{fontFamily: THEME.fontSerif}}>
              実物サンプル①：△後手（上側）が1手詰を握っている局面
            </span>
            <span className="text-[11.5px] font-extrabold text-[#065F46] bg-[#ECFDF5] border border-[#6EE7B7] px-2 py-0.5 rounded">
              左の攻（1手詰あり！） ⇔ 右の守（1手詰の危機）
            </span>
          </div>
          <div
            data-testid="guide-mirror-sample-mate"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <SamplePerspectiveCard
              headerLabel="△後手（上側）の戦況"
              hpSegments={5}
              hpFillClass="bg-[#9c8a72] border-[#84725b]"
              hpEmptyClass="bg-[#e8decb] border-[#d6c7ad]"
              cardBorderClass="border-amber-500 ring-1 ring-emerald-400/35"
              attackText="1手詰あり！"
              attackRowClass="bg-gradient-to-r from-amber-100 via-amber-50 to-emerald-100 border-amber-500"
              attackPillClass="bg-gradient-to-r from-amber-500 to-emerald-600 text-white"
              attackTextClass="text-amber-950"
              defenseText="安全"
              defenseRowClass="bg-[#f3ebd8] border-[#d6c7ad]"
              defensePillClass="bg-[#8d7b66] text-[#faf4e8]"
              defenseTextClass="text-[#5c4b37]"
            />
            <SamplePerspectiveCard
              headerLabel="▲先手（下側）の戦況"
              hpSegments={1}
              hpFillClass="bg-red-600 border-red-700"
              hpEmptyClass="bg-red-100 border-red-300"
              cardBorderClass="border-red-500 ring-1 ring-red-400/35"
              attackText="詰みなし"
              attackRowClass="bg-[#f3ebd8] border-[#d6c7ad]"
              attackPillClass="bg-[#8d7b66] text-[#faf4e8]"
              attackTextClass="text-[#6d5b47]"
              defenseText="1手詰の危機"
              defenseRowClass="bg-red-100 border-red-600"
              defensePillClass="bg-red-600 text-white"
              defenseTextClass="text-red-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1 pt-2 border-t border-[#C7B089]">
            <span
              className="text-xs sm:text-[13px] font-extrabold text-[#2E2117]"
              style={{fontFamily: THEME.fontSerif}}>
              実物サンプル②：▲先手（下側）が相手玉を詰ませた終局
            </span>
            <span className="text-[11.5px] font-extrabold text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B] px-2 py-0.5 rounded">
              右の攻（詰ませた） ⇔ 左の守（詰み・敗北）
            </span>
          </div>
          <div
            data-testid="guide-mirror-sample-checkmate"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <SamplePerspectiveCard
              headerLabel="△後手（上側）の戦況"
              hpSegments={0}
              hpFillClass="bg-red-700 border-red-800"
              hpEmptyClass="bg-red-100 border-red-300"
              cardBorderClass="border-red-500 ring-1 ring-red-400/35"
              attackText="詰みなし"
              attackRowClass="bg-[#f3ebd8] border-[#d6c7ad]"
              attackPillClass="bg-[#8d7b66] text-[#faf4e8]"
              attackTextClass="text-[#6d5b47]"
              defenseText="詰み（敗北）"
              defenseRowClass="bg-red-200/90 border-red-700"
              defensePillClass="bg-red-800 text-white"
              defenseTextClass="text-red-950"
            />
            <SamplePerspectiveCard
              headerLabel="▲先手（下側）の戦況"
              hpSegments={5}
              hpFillClass="bg-[#9c8a72] border-[#84725b]"
              hpEmptyClass="bg-[#e8decb] border-[#d6c7ad]"
              cardBorderClass="border-amber-500 ring-1 ring-emerald-400/35"
              attackText="詰ませた（勝利）"
              attackRowClass="bg-gradient-to-r from-amber-200 to-yellow-100 border-amber-500"
              attackPillClass="bg-amber-600 text-amber-50"
              attackTextClass="text-amber-950"
              defenseText="安全"
              defenseRowClass="bg-[#f3ebd8] border-[#d6c7ad]"
              defensePillClass="bg-[#8d7b66] text-[#faf4e8]"
              defenseTextClass="text-[#5c4b37]"
            />
          </div>
        </div>

        {/* Complete 8-State Mirrored Wording & Color Table (100% synced with Tier-3 攻めアシスト) */}
        <div
          data-testid="guide-mirror-wording-table"
          className="rounded-xl bg-[#FAF5E9] border border-[#C7B089] overflow-hidden shadow-sm">
          <div className="px-2.5 py-1.5 bg-[#EFE5CE] border-b border-[#C7B089] flex flex-wrap items-center justify-between gap-1">
            <span
              className="text-xs sm:text-[13px] font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              「攻」と「守」の8段階対応一覧（攻めアシスト完全連動）
            </span>
            <span className="text-[11.5px] font-bold text-[#4A3828]">
              攻＝相手玉への脅威 ／ 守＝自玉の危機＋HP
            </span>
          </div>
          <div className="divide-y divide-[#DFD2B5] text-xs">
            {mirrorTableRows.map((row) => (
              <div
                key={row.attack}
                className="px-2 py-1.5 grid grid-cols-[1fr_auto_1fr_auto] items-center gap-1.5">
                <span
                  className={`px-1.5 py-0.5 rounded border font-extrabold text-center break-words leading-snug ${row.attackBadge}`}
                  style={{fontFamily: THEME.fontSerif}}>
                  攻：{row.attack}
                </span>
                <span className="text-xs font-extrabold text-[#8D5B2B]">
                  ⇔
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded border font-extrabold text-center break-words leading-snug ${row.defenseBadge}`}
                  style={{fontFamily: THEME.fontSerif}}>
                  守：{row.defense}
                </span>
                <span className="text-[11.5px] font-bold text-[#4A3828] tabular-nums whitespace-nowrap">
                  HP {row.hp}
                </span>
              </div>
            ))}
          </div>
          <div className="px-2.5 py-2 bg-[#F0FDFA] border-t border-[#99F6E4] text-[12.5px] font-bold text-[#115E59] leading-relaxed">
            ※ 駒台わきの<strong>「攻／守」戦況パネル</strong>と外側2段目の<strong>「攻めアシスト」</strong>は100%連動しています。攻めアシストが候補（詰み手順の初手・必至の決め手・詰めろをかける手・二手すき）を出しているときは、その側の戦況パネル「攻」行も必ず対応する攻め状態（<strong>N手詰あり！／必至狙い（決め手あり）／詰めろ狙い（二手すき）</strong>等）になり、相手側の「守」行と1対1で鏡合わせ表示されます（<code>詰みなし</code>と矛盾しません）。
          </div>
        </div>

        {/* Endgame Terminology Perspective Memo Box */}
        <div
          data-testid="endgame-terminology-memo"
          className="rounded-xl bg-[#FAF5E9] border-2 border-[#B59A72] p-3 shadow-sm flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <Info size={16} className="text-[#8D5B2B] shrink-0" />
            <span
              className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              終盤用語メモ（攻め側・守り側の違い）
            </span>
          </div>

          <div className="flex flex-col gap-1.5 text-[12.5px] sm:text-[13px] text-[#2E2117]">
            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:w-[176px] sm:shrink-0">
                <span
                  className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  詰み筋
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#065F46] border border-[#059669]/50 text-[11px] font-extrabold leading-none whitespace-nowrap">
                  攻め側
                </span>
              </div>
              <p className="flex-1 min-w-0 leading-relaxed">
                <strong>攻め側</strong>
                が持つ「詰ませる手順（ルート）」を指します（例：「後手に詰み筋がある」）。
              </p>
            </div>

            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:w-[176px] sm:shrink-0">
                <span
                  className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  二手すき
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#EEF2FF] text-[#312E81] border border-[#4338CA]/45 text-[11px] font-extrabold leading-none whitespace-nowrap">
                  守り側
                </span>
              </div>
              <p className="flex-1 min-w-0 leading-relaxed">
                <strong>守り側の玉の状態（余裕度）</strong>
                を指します。あと2手攻められると詰む状態です（例：「先手玉は二手すき」）。
              </p>
            </div>

            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:w-[176px] sm:shrink-0">
                <span
                  className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  詰み
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#FEF2F2] text-[#991B1B] border border-[#BA2B20]/45 text-[11px] font-extrabold leading-none whitespace-nowrap">
                  守り側の結末
                </span>
              </div>
              <p className="flex-1 min-w-0 leading-relaxed">
                玉がどう逃げても逃れられない状態・決着を指します（例：「先手玉に詰みあり」）。
              </p>
            </div>

            <div className="rounded-lg bg-[#EFE5CE]/80 border border-[#DFD2B5] px-2.5 py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:w-[176px] sm:shrink-0">
                <span
                  className="text-[13px] font-extrabold text-[#1D140D] whitespace-nowrap"
                  style={{fontFamily: THEME.fontSerif}}>
                  詰めろ・必至
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#FFFBEB] text-[#92400E] border border-[#D97706]/55 text-[11px] font-extrabold leading-none whitespace-nowrap">
                  攻守両方
                </span>
              </div>
              <p className="flex-1 min-w-0 leading-relaxed">
                <strong>攻め側</strong>
                が「かける」手でもあり、<strong>守り側の玉</strong>
                に「かかっている」状態も表します（受けあり＝詰めろ／受けなし＝必至）。
              </p>
            </div>
          </div>

          <p className="rounded-lg bg-[#EFE5CE] border border-[#C7B089] px-2.5 py-2 text-[12.5px] font-bold text-[#3A2C21] leading-relaxed">
            左右の「攻／守」戦況カードは<strong>左の攻＝右の守・左の守＝右の攻</strong>で常に鏡合わせに表示し、棋譜の各種バッジ（[詰めろ] [逃れ詰めろ] [必至] [詰み筋] [二手すき] [詰み]）は<strong>その脅威を作った指し手（攻め側）</strong>に付与することで、攻め・守りの主語を明確に区別しています。また「詰めろ逃れの詰めろ」は盤上速報帯・棋譜バッジ [逃れ詰めろ]・受けアシストの ★ 逆転の攻防で分かりやすく強調します。
          </p>
        </div>
      </section>

      {/* SECTION 2: Board Highlights, Rings & Piece Legend */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 border-l-4 border-[#15803D] pl-2.5">
          <div>
            <h3
              className="text-sm sm:text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              2. 盤上のハイライト・リング・駒の見分け方
            </h3>
            <p className="text-[12.5px] text-[#4A3828] leading-relaxed">
              榧（かや）盤に表示される枠やリングの意味をひと目で確認できます
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* 1. Selected square (Amber frame) */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <MiniKayaSquare>
              <div className="absolute inset-[2px] bg-[#D97706]/35 border-[2.5px] border-[#D97706] rounded-sm" />
              <MiniKomaVisual kanji="飛" lifted sizeClass="w-8 h-9" />
            </MiniKayaSquare>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#92400E]">
                琥珀色の選択枠
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                現在選択中の駒（盤上または持ち駒）がわずかに浮き上がります。
              </p>
            </div>
          </div>

          {/* 2. Legal move dot & capture brackets (Jade) */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div className="flex items-center gap-1 shrink-0">
              <MiniKayaSquare className="!w-10 !h-10 sm:!w-11 sm:!h-11">
                <div className="absolute inset-0 bg-[#168048]/15" />
                <span className="w-3.5 h-3.5 rounded-full bg-[#15803D]/90 shadow-sm" />
              </MiniKayaSquare>
              <MiniKayaSquare className="!w-10 !h-10 sm:!w-11 sm:!h-11">
                <div className="absolute inset-0 bg-[#15803D]/15" />
                <MiniKomaVisual kanji="歩" rotated sizeClass="w-7 h-8" />
                {/* 4 Jade corner capture brackets */}
                <span className="absolute top-1 left-1 w-2.5 h-2.5 border-t-[2.5px] border-l-[2.5px] border-[#15803D]" />
                <span className="absolute top-1 right-1 w-2.5 h-2.5 border-t-[2.5px] border-r-[2.5px] border-[#15803D]" />
                <span className="absolute bottom-1 left-1 w-2.5 h-2.5 border-b-[2.5px] border-l-[2.5px] border-[#15803D]" />
                <span className="absolute bottom-1 right-1 w-2.5 h-2.5 border-b-[2.5px] border-r-[2.5px] border-[#15803D]" />
              </MiniKayaSquare>
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#15803D]">
                翡翠ドット／捕獲枠
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                丸ドットは動ける・打てる合法マス、四隅の枠は敵駒を取れるマスです。
              </p>
            </div>
          </div>

          {/* 3. Last move (Pale gold frame) */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <MiniKayaSquare>
              <div className="absolute inset-[2px] bg-[#EAB308]/35 border-2 border-[#CA8A04] rounded-sm" />
              <MiniKomaVisual kanji="銀" sizeClass="w-8 h-9" />
            </MiniKayaSquare>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#A16207]">
                淡い金色枠（直前の手）
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                直前に着手された駒の移動元・移動先を淡い金色で示します。
              </p>
            </div>
          </div>

          {/* 4. King in Check (Pulsing vermilion ring) */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <MiniKayaSquare>
              <span className="absolute inset-1 rounded-full border-[3px] border-[#BA2B20] animate-pulse" />
              <MiniKomaVisual kanji="玉" sizeClass="w-8 h-9" />
            </MiniKayaSquare>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#BA2B20]">
                朱紅の脈動リング（王手）
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                王手がかかっている玉に表示。王手を外す合法手のみ選べます。
              </p>
            </div>
          </div>

          {/* 5. Tsumero / Hisshi warning ring */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <MiniKayaSquare>
              <span className="absolute inset-1 rounded-full border-[3px] border-dashed border-[#D9460F]" />
              <span className="absolute inset-2 rounded-full border-[1.5px] border-[#9F1239]" />
              <MiniKomaVisual kanji="玉" sizeClass="w-8 h-9" />
            </MiniKayaSquare>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#C2410C]">
                警戒リング（詰めろ／必至）
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                「詰めろ」は琥珀の破線リング、受けなしの「必至」は深紅の二重リングで玉を警告します。
              </p>
            </div>
          </div>

          {/* 6. Hint highlight & badges */}
          <div className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <MiniKayaSquare>
              <div className="absolute inset-[1.5px] bg-[#15803D]/20 border-[2.5px] border-[#D97706] rounded-sm" />
              <span className="absolute top-0.5 left-0.5 z-10 px-1 py-0.5 rounded bg-[#065F46] border border-[#FDE68A] text-[11px] font-extrabold text-[#FEF3C7] leading-none">
                詰み
              </span>
              <div className="absolute bottom-0.5 right-0.5 flex gap-0.5">
                <span className="px-0.5 rounded bg-[#9A3412] text-[10.5px] font-bold text-[#FEF3C7] leading-tight">
                  受
                </span>
                <span className="px-0.5 rounded bg-[#0E7490] text-[10.5px] font-bold text-[#F0FDFA] leading-tight">
                  推
                </span>
              </div>
            </MiniKayaSquare>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#065F46]">
                ヒント枠＋ひとこと理由ラベル（詰み・逃れ・受け・推奨）
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                マスの外周枠＋左上タグで表示しつつ、<strong>「ヒント：▲２四歩（大駒を取る）」</strong>のように<strong>ひとこと理由ラベル</strong>で好手の根拠を案内します。右下の攻防アシストマーカーや駒の文字と重なりません。
              </p>
            </div>
          </div>

          {/* 6b. Attack & Defense Assist (攻防アシスト：3段階設定・タブ切替・攻め4段階＆受け検証) */}
          <div
            data-testid="guide-attack-defense-assist"
            className="sm:col-span-2 flex flex-col gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            {/* 3-Way Setting + Auto-Priority & Mutual Attack Race Tab Switching */}
            <div className="w-full min-w-0 rounded-lg bg-[#FAF5E9] border border-[#0D9488]/60 px-2.5 py-2 flex flex-col gap-1.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <Sparkles size={15} className="text-[#0D9488] shrink-0" />
                  <h4
                    className="text-xs sm:text-[13px] font-extrabold text-[#1D140D]"
                    style={{fontFamily: THEME.fontSerif}}>
                    攻防アシスト（3段階設定・自動切替・攻め合いタブ比較）
                  </h4>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-extrabold">
                  <span className="px-1.5 py-0.5 rounded bg-[#065F46] text-[#FEF3C7] border border-[#F59E0B]">
                    攻防両方
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#C2410C] text-[#FFF7ED] border border-[#FDBA74]">
                    受けのみ
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#E2D3B2] text-[#3A2C21] border border-[#C7B089]">
                    OFF
                  </span>
                </div>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[12.5px] sm:text-[13px] text-[#2E2117] leading-relaxed break-words">
                <li>
                  <strong>3段階設定（攻防両方／受けのみ／OFF）</strong>
                  ：タイトル画面および対局中「設定」から切替可能。初期値は
                  <strong className="text-[#065F46]">「攻防両方」</strong>
                  です。攻め筋や詰み筋を自力で見つけたいときは
                  <strong className="text-[#C2410C]">「受けのみ」</strong>
                  を選ぶと攻めアシストを完全に隠せます。
                </li>
                <li>
                  <strong>将棋の鉄則に基づく自動切替＆攻め合い時の [ 攻め ] [ 受け ] タブ</strong>
                  ：相手玉に即詰み（1〜5手詰＋軽量7手詰）があれば
                  <strong className="text-[#0F766E]">「攻め」</strong>
                  を最優先表示、そうでなく自玉が王手・詰めろ・必至なら
                  <strong className="text-[#C2410C]">「受け」</strong>
                  を優先表示します。双方の玉が危ない
                  <strong>攻め合い</strong>
                  のときはパネル右上の
                  <strong className="text-[#0F766E]"> [ 攻め ]</strong>・
                  <strong className="text-[#C2410C]">[ 受け ]</strong>
                  タブで両方を自由に切り替えて比較でき、盤上マーカーも連動します。
                </li>
                <li>
                  <strong>実戦的な狙い筋の抽出（軽量7手詰共有＆見かけだけの詰めろ・二手すき除外）</strong>
                  ：戦況パネル・攻防アシスト・棋譜バッジ・AIが軽量7手詰検出までを共通化し、タダ取りや自玉頓死で消える「見かけだけの詰めろ・二手すき」や飛・角・歩の無意味な不成を除外して実戦的な狙い筋だけを抽出します。
                </li>
                <li>
                  <strong>短い読み筋の併記＆安全な受け手の優先表示</strong>
                  ：攻め候補や放置時の狙い筋には
                  <strong className="text-[#0F766E]">「放置なら ▲○○ までN手詰」</strong>
                  <strong className="text-[#92400E]">「手順：▲○○→△同○…（7手詰）」</strong>
                  などの短い読み筋を1行併記し、受けアシストでは駒損の大きい捨て合駒より安全な受け手を優先表示します。
                </li>
                <li>
                  <strong>ひとこと理由ラベルで「なぜ良い手か」を即理解</strong>
                  ：攻めアシスト・受けアシスト・ヒントの各推奨手には、実際の盤面から判定した簡潔な
                  <strong className="text-[#0F766E]">ひとこと理由ラベル</strong>
                  （例：
                  <span className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-teal-50 text-teal-900 border border-teal-300 text-[11.5px] font-bold leading-none">
                    退路を塞ぐ
                  </span>
                  <span className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-amber-50 text-amber-950 border border-amber-300 text-[11.5px] font-bold leading-none">
                    合駒で利きを遮断
                  </span>
                  <span className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-amber-50 text-amber-950 border border-amber-300 text-[11.5px] font-bold leading-none">
                    大駒を取る
                  </span>
                  <span className="inline-block px-1.5 py-0.5 mx-0.5 rounded bg-amber-50 text-amber-950 border border-amber-300 text-[11.5px] font-bold leading-none">
                    早逃げで退路確保
                  </span>
                  ）が付くため、初心者でも一目で狙いを理解できます。
                </li>
              </ul>
            </div>

            {/* Attack Assist 4 Levels + Board Markers (詰 / 必 / 迫 / 狙) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 bg-[#F0FDFA]/90 border border-[#5EEAD4] rounded-lg p-2.5">
              <div className="flex items-center gap-1.5 shrink-0">
                {/* 詰 Mate */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#F59E0B]/25 border-2 border-[#D97706] rounded-sm" />
                  <span className="w-3 h-3 rounded-full bg-[#B45309]/85" />
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#B45309] border border-[#FEF08A] text-[11px] font-black text-[#FEF9C3] flex items-center justify-center leading-none">
                    詰
                  </span>
                </MiniKayaSquare>
                {/* 必 Hisshi */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#10B981]/22 border-2 border-[#059669] rounded-sm" />
                  <span className="w-3 h-3 rounded-full bg-[#047857]/85" />
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#047857] border border-[#FDE68A] text-[11px] font-black text-[#FEF3C7] flex items-center justify-center leading-none">
                    必
                  </span>
                </MiniKayaSquare>
                {/* 迫 Tsumero */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#0D9488]/20 border-2 border-[#0D9488] rounded-sm" />
                  <span className="w-3 h-3 rounded-full bg-[#0D9488]/85" />
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#0F766E] border border-[#99F6E4] text-[11px] font-black text-[#F0FDFA] flex items-center justify-center leading-none">
                    迫
                  </span>
                </MiniKayaSquare>
                {/* 狙 Nitesuki */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#14B8A6]/15 border-[1.5px] border-dashed border-[#0D9488] rounded-sm" />
                  <span className="w-3 h-3 rounded-full bg-[#0D9488]/75" />
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#115E59] border border-[#99F6E4] text-[11px] font-black text-[#F0FDFA] flex items-center justify-center leading-none">
                    狙
                  </span>
                </MiniKayaSquare>
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-[#134E4A]">
                  攻めアシストの4段階表示（青緑・金／右下マーカー：詰・必・迫・狙）
                </div>
                <p className="text-[12.5px] text-[#115E59] leading-relaxed mt-0.5">
                  <strong className="text-[#92400E]">詰（詰み手順の初手・1〜7手詰）</strong>・
                  <strong className="text-[#047857]">必（必至の決め手・受けても次で詰み）</strong>・
                  <strong className="text-[#0F766E]">迫（詰めろをかける手・受けなければ詰み）</strong>・
                  <strong className="text-[#115E59]">狙（二手すき・詰めろ狙い）</strong>
                  の4段階で候補を最大3手提示し、すべての攻め候補に
                  <strong>どこからどこへ（例：３三→２二／駒台→２二）</strong>
                  の経路・ひとこと理由ラベル・短い読み筋を併記します。また駒台わきの<strong>「攻／守」戦況パネルと100%同期</strong>します。
                </p>
                <p className="text-[12.5px] text-[#312E81] bg-[#EEF2FF]/90 border border-dashed border-[#6366F1]/70 rounded-md px-2.5 py-1.5 leading-relaxed mt-1.5">
                  <strong>必至成立・放置時の狙い筋（どこからどこへ・何手詰）</strong>
                  ：相手手番であっても、攻め側が<strong>必至</strong>なら
                  <strong className="text-[#047857]">「必至成立・次の詰み筋（どの受けでも次で詰み・無駄王手除外）」</strong>、
                  <strong>詰めろ中</strong>なら
                  <strong>「放置時の狙い筋（相手が受けなければ○手詰）」</strong>、
                  <strong>二手すき</strong>なら
                  <strong>「放置時の狙い筋（放置なら2手で詰み圏：①→②）」</strong>
                  を破線枠で表示します。タップすると相手番のプレビューとして盤上に移動元（発）・狙い先（詰／狙①・②）がハイライトされます。
                </p>
              </div>
            </div>

            {/* Defense Assist Markers (★ / ○ / ×) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="flex items-center gap-1.5 shrink-0">
                {/* ★ Counter-Tsumero */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#F59E0B]/30 border-[2.5px] border-[#D97706] rounded-sm" />
                  <span className="relative z-10 text-lg font-black text-[#B45309] drop-shadow-sm">
                    ★
                  </span>
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#B45309] border border-[#FEF08A] text-[11px] font-black text-[#FEF9C3] flex items-center justify-center leading-none">
                    ★
                  </span>
                </MiniKayaSquare>
                {/* ○ Safe defense */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#10B981]/20 border-2 border-[#059669] rounded-sm" />
                  <span className="relative z-10 w-5 h-5 rounded-full border-[3px] border-[#047857]" />
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#059669] border border-[#D1FAE5] text-[11px] font-black text-[#ECFDF5] flex items-center justify-center leading-none">
                    ○
                  </span>
                </MiniKayaSquare>
                {/* × Danger */}
                <MiniKayaSquare className="!w-11 !h-11 sm:!w-12 sm:!h-12">
                  <div className="absolute inset-[2px] bg-[#DC2626]/18 border-[1.5px] border-dashed border-[#B91C1C]/75 rounded-sm" />
                  <span className="relative z-10 text-sm font-black text-[#B91C1C]/80">
                    ×
                  </span>
                  <span className="absolute bottom-0.5 right-0.5 w-[18px] h-[18px] rounded-full bg-[#B91C1C] border border-[#FECACA] text-[11px] font-black text-[#FEF2F2] flex items-center justify-center leading-none">
                    ×
                  </span>
                </MiniKayaSquare>
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-[#1D140D]">
                  受けアシスト（橙・赤／盤上右下マーカー＆おすすめ受け候補）
                </div>
                <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                  自玉が<strong>詰めろ・王手・必至</strong>のとき駒を選ぶと、移動先に
                  <strong className="text-[#B45309]"> ★ 逆転の攻防（詰めろ逃れの詰めろ）</strong>・
                  <strong className="text-[#047857]"> ○ 防げる手</strong>・
                  <strong className="text-[#B91C1C]"> × 次で詰む手</strong>
                  を表示し、横画面では<strong>左右外パネル下段の縦長アシスト欄（左＝上側／右＝下側）</strong>（縦画面は盤面の上側／下側）に重なりなく広く表示します。
                  <strong>終局後や棋譜からの振り返り（AI観戦を含む）</strong>
                  でも攻め・受け双方の候補表示と駒タップ確認に対応しています。
                </p>
              </div>
            </div>

            {/* Defense Assist Verification Specification Box */}
            <div
              data-testid="defense-assist-verification-spec"
              className="w-full min-w-0 rounded-lg bg-[#FAF5E9] border border-[#B59A72] px-2.5 py-2 flex flex-col gap-1.5 shadow-sm">
              <div className="flex items-start gap-1.5 min-w-0">
                <Shield
                  size={15}
                  className="text-[#059669] shrink-0 mt-0.5"
                />
                <h4
                  className="text-xs sm:text-[13px] font-extrabold text-[#1D140D] leading-snug min-w-0 break-words"
                  style={{fontFamily: THEME.fontSerif}}>
                  「○ 防げる手」「× 次で詰む手」の判定基準（駒打ち詰みの検証）
                </h4>
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[12.5px] sm:text-[13px] text-[#2E2117] leading-relaxed break-words">
                <li>
                  <strong>駒打ちを含む1〜5手詰の多段階検証</strong>
                  ：次の相手番の
                  <strong>全駒打ち（金・銀・飛・角・桂・香打）</strong>
                  を含む1手詰の全探索 → 3手詰 → 5手詰まで検証し、詰まない手だけを
                  <strong className="text-[#047857]">「○ 防げる手」</strong>
                  ・推奨候補に表示します（次の相手番で詰む手は
                  <strong className="text-[#B91C1C]">「× 次で詰む手」</strong>）。
                </li>
                <li>
                  <strong>受けなし（必至）の明示と失敗理由</strong>
                  ：すべての合法手で1〜5手詰（駒打ち含む）を防げない場合は、誤った推奨を出さず
                  <strong className="text-[#9F1239]">
                    「必至・受けなし（どの受けでも次で詰み）」
                  </strong>
                  と明示し、代表的な<strong>× 次で詰む手</strong>の失敗理由（
                  <strong>返しの1手詰あり／逃げても○手詰あり／取っても○手詰が残る／無駄王手（取られて次で詰み）</strong>
                  等）を併記します。
                </li>
                <li>
                  <strong>無駄王手（延命王手）の除外</strong>
                  ：無駄王手（取られたり回避されると再び詰みになる延命王手）は「防げる手」に含めず、最初から正しく
                  <strong className="text-[#9F1239]">「必至（受けなし）」</strong>
                  と判定します。
                </li>
                <li>
                  <strong>成／不成の区別</strong>
                  ：同じマスへの移動でも「成」と「不成」で結果が異なる場合は、どちらが防げる手かも明示します。
                </li>
              </ul>
              <p className="text-xs text-[#4A3828] leading-relaxed pt-1 border-t border-[#DFD2B5] break-words">
                ※ 7手以上の長い詰み筋や、その次の手で改めて必至をかけられる展開までは5手詰探索の範囲外となる場合があります。
              </p>
            </div>
          </div>

          {/* 7. Unpromoted (Sumi) vs Promoted (Vermilion) pieces */}
          <div className="sm:col-span-2 flex flex-wrap sm:flex-nowrap items-center gap-3 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div className="flex items-center gap-2 shrink-0 bg-[#E4D5B5] border border-[#C7B089] rounded-lg px-2.5 py-1.5">
              <div className="flex flex-col items-center">
                <MiniKomaVisual kanji="飛" promoted={false} sizeClass="w-9 h-10" />
                <span className="text-[11.5px] font-bold text-[#1D140D] mt-0.5">
                  未成（墨字）
                </span>
              </div>
              <span className="text-base font-extrabold text-[#8D5B2B]">→</span>
              <div className="flex flex-col items-center">
                <MiniKomaVisual kanji="龍" promoted={true} sizeClass="w-9 h-10" />
                <span className="text-[11.5px] font-bold text-[#BA2B20] mt-0.5">
                  成り（朱字）
                </span>
              </div>
              <div className="h-9 w-px bg-[#C7B089] mx-0.5" />
              <div className="flex flex-col items-center">
                <MiniKomaVisual kanji="と" promoted={true} sizeClass="w-9 h-10" />
                <span className="text-[11.5px] font-bold text-[#BA2B20] mt-0.5">
                  歩 → と金
                </span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold text-[#1D140D]">
                未成駒（墨文字）と成り駒（朱文字）
              </div>
              <p className="text-[12.5px] text-[#3A2C21] leading-relaxed mt-0.5">
                未成駒は漆黒の墨文字、敵陣3段目で成った駒（龍・馬・全・圭・杏・と）は朱文字と朱枠の駒で一目で判別できます。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: AI Spectator Mode & Post-Game Mate Review */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 border-l-4 border-[#8D5B2B] pl-2.5">
          <div>
            <h3
              className="text-sm sm:text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              3. AI観戦モード＆終局後の詰み筋振り返り
            </h3>
            <p className="text-[12.5px] text-[#4A3828] leading-relaxed">
              AI同士の熱戦鑑賞から、決着後の詰み手順チェックまで直感的に操作できます
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* AI Spectator Card */}
          <div className="flex flex-col gap-2 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="w-6 h-6 rounded-lg bg-[#8D5B2B] text-[#FFFBEB] flex items-center justify-center shrink-0">
                <Play size={13} />
              </span>
              <span
                className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
                style={{fontFamily: THEME.fontSerif}}>
                AI観戦モード（AI vs AI）
              </span>
            </div>

            {/* Miniature UI preview of Spectator controls + Mate auto-pause bar */}
            <div className="rounded-lg bg-[#2A1F16] border border-[#6E4D2D] p-2 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                <span className="px-1.5 py-0.5 rounded bg-[#8D5B2B] text-[#FFFBEB] inline-flex items-center gap-0.5">
                  <Pause size={10} /> 一時停止
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#1E4B56] text-[#F0FDFA]">
                  1手進める
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#B45309] text-[#FFFBEB]">
                  遅 / 標 / 速
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#4A3625] text-[#F7F1E3] inline-flex items-center gap-0.5">
                  <RotateCw size={10} /> 反転
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#065F46] border border-[#6EE7B7]/60 text-[#ECFDF5]">
                  詰み停止:ON
                </span>
              </div>
              <div className="rounded bg-[#065F46] border border-[#6EE7B7]/60 px-2 py-1 flex items-center justify-between gap-1">
                <span className="text-[11px] font-extrabold text-[#ECFDF5] truncate">
                  詰み筋検出で一時停止
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#F59E0B] text-[#1D140D] text-[11px] font-extrabold shrink-0 inline-flex items-center gap-0.5">
                  <Sparkles size={10} /> 詰み初手
                </span>
              </div>
            </div>

            <ul className="list-disc pl-4 space-y-1 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>先手AI・後手AIの棋力（初級／中級／上級）・攻め棋風（4種＋おまかせ）・囲い（4種＋おまかせ）・思考傾向（4種＋おまかせ）を個別に選択して観戦できます。</li>
              <li>一時停止（Space）／1手進める／速度切替（遅い・標準・速い）／盤面反転に対応。</li>
              <li>
                <strong>詰み筋で一時停止（初期値OFF・設定でON切替可）</strong>をONにすると詰み筋検出時に自動一時停止し、
                <strong>「詰み初手」</strong>で初手を盤上プレビューできます。
              </li>
            </ul>
          </div>

          {/* Post-Game Aftermath & Mate Rewind Card */}
          <div className="flex flex-col gap-2 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="w-6 h-6 rounded-lg bg-[#065F46] text-[#ECFDF5] flex items-center justify-center shrink-0">
                <Trophy size={13} />
              </span>
              <span
                className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
                style={{fontFamily: THEME.fontSerif}}>
                終局後の余韻＆詰み筋振り返り
              </span>
            </div>

            {/* Miniature UI preview of Aftermath & Review bar + Kifu tactical badges */}
            <div className="rounded-lg bg-[#F7F1E3] border border-[#8D5B2B] p-2 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-extrabold">
                <span className="px-1.5 py-0.5 rounded bg-[#065F46] text-[#ECFDF5] inline-flex items-center gap-0.5">
                  <Sparkles size={10} /> 詰み筋
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#9F1239] text-[#FFF1F2]">
                  必至
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#EDE9FE] border border-[#C4B5FD] text-[#5B21B6] font-bold">
                  必至継続
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#D97706] text-[#FFFBEB]">
                  逃れ詰めろ
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#B45309] text-[#FFFBEB]">
                  詰めろ
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#4338CA] text-[#EEF2FF]">
                  二手すき
                </span>
              </div>
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#4A3828]">
                <span className="inline-flex items-center gap-0.5">
                  <ArrowLeft size={10} /> 必至へ・詰めろへ・←/→対応
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#BA2B20] text-[#FFFBEB] font-extrabold shrink-0">
                  結果を見る
                </span>
              </div>
            </div>

            <ul className="list-disc pl-4 space-y-1 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>決着後もすぐ結果画面に飛ばず、最終盤面・駒台の余韻をじっくり鑑賞できます。</li>
              <li>
                <strong>「詰めろへ」</strong>はまず受けが残っていた最後の有効な詰めろ（<strong>勝敗の分岐点</strong>）へ移動し、もう一度押すと過去の有効な詰めろ局面へ順に遡れます（<strong>「必至へ」「詰み筋へ」</strong>と独立）。
              </li>
              <li>
                棋譜の各手（<strong>指した攻め側の手基準</strong>）に<strong>「詰み筋」「必至」「必至継続」「逃れ詰めろ」「詰めろ」「二手すき」「王手」「詰み」</strong>バッジボタンが付き、対局中・終局後いつでも該当局面を確認できます。
              </li>
              <li>
                <strong>必至確定（必至）と「必至継続」</strong>：必至をかけた後に相手から連続王手で進んでも必至が途切れなかった場合、最初に成立させた一手が<strong>「必至」（必至確定）</strong>、以降の王手回避手は控えめな<strong>「必至継続」</strong>で表示され、<strong>「勝敗の分かれ目」</strong>と<strong>「必至へ」</strong>も最初の必至確定の一手へ直接移動します。
              </li>
              <li>
                振り返り中に<strong>攻め・受けの要所（詰み筋・必至・詰めろ・王手・二手すき）</strong>へ戻ると、AI観戦を含め<strong>「攻防アシスト」</strong>が自動表示され、盤上の駒や持ち駒をタップして攻め筋（詰・必・迫・狙）や受け筋（★／○／×）を安全に研究できます。
              </li>
              <li>
                <strong>「勝敗の分かれ目」ハイライト要約</strong>：対局結果画面と棋譜ドロワーの上部に<strong>「最初の詰めろ」「逆転の攻防」「必至成立」「詰み開始」</strong>などの要所が自動でまとまります。対局結果画面からは1タップで直接局面へ移動でき、棋譜画面ではタップすると棋譜一覧の該当手へスクロール選択され、その手を押すと盤面へ移動します。
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 4: AI Styles & Configurable AI Engine Options */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 border-l-4 border-[#B45309] pl-2.5">
          <div>
            <h3
              className="text-sm sm:text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              4. AI棋風（個性）＆ AI思考エンジン設定
            </h3>
            <p className="text-[12.5px] text-[#4A3828] leading-relaxed">
              タイトル画面や対局中の右上「設定」から、AIの戦法・強さの特徴を自由にカスタマイズできます
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div
              className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              選べる4つのAI棋風（観戦は先後個別）
            </div>
            <ul className="space-y-1.5 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#8D5B2B] text-[#FFFBEB] text-[11px] font-extrabold">
                  バランス
                </span>
                居飛車・振り飛車を状況に応じて指し分ける均衡型。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#BA2B20] text-[#FFFBEB] text-[11px] font-extrabold">
                  居飛車・攻め
                </span>
                棒銀・矢倉・角換わりから鋭く寄せを狙う攻撃型。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#065F46] text-[#ECFDF5] text-[11px] font-extrabold">
                  振り飛車
                </span>
                四間飛車・中飛車＋美濃囲いで軽快にさばく棋風。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#1E4B56] text-[#F0FDFA] text-[11px] font-extrabold">
                  受け重視
                </span>
                堅い囲い・早逃げ・受けの駒打ちを最優先する守備型。
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-1.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div
              className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              AI思考エンジン設定（ON/OFF・即時反映）
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>
                <strong>序盤定跡ブック（戦術的自動解除付き）</strong>：矢倉・角換わり・相掛かり・雁木・穴熊・四間／中／三間飛車など本格定跡を棋風と囲いに合わせて指し分け、相手の大駒狙い・自陣3段目付近への接近・端攻め・有利な駒取り時は自動で定跡解除して実戦読みへ切り替えます。
              </li>
              <li>
                <strong>探索強化（静止探索・王手延長・パス手枝刈り・LMR免除・応手記憶）</strong>：反復深化・置換表・静止探索（取り合い／成り／王手）・王手延長・安全なパス手枝刈り（Null-Move Pruning）・急所手のLMR免除・応手記憶（Counter-Move）・Killer/History手並びにより、見落としを防ぎつつ深く鋭く読み切ります。
              </li>
              <li>
                <strong>終盤特化・フェーズ補間＆軽量7手詰チェック</strong>：序盤〜終盤の進行度に応じたフェーズ補間評価とボーナス上限管理により、囲い重視から終盤の寄せへ自然に移行。さらに上級AIは玉の退路が狭い鋭い終盤で<strong>軽量7手詰チェック</strong>も連動し、攻守ともに詰み筋を逃しません。
              </li>
              <li>
                <strong>思考方式（2×2切替：おまかせ／玉司令・駒連携／駒の自立〔既定〕／総合評価）</strong>：先手・後手・対戦AIごとに4択から選べます。<strong>「駒の自立」</strong>（学び＆カスタム派・既定）は格言34項目（駒の知恵帳）・囲いの性格・リスク予測・見送り理由まで連動し、「手動」送り観戦と好相性です。<strong>「玉司令・駒連携」</strong>（シンプル派）は損を避けて堅実に連携するため、情報量を抑えてサクサク指したい人向けです。<strong>「総合評価」</strong>は駒得・玉安全を均等に読む正統派（比較基準）、<strong>「おまかせ」</strong>は3方式から毎局ランダムに選出します。
              </li>
              <li>
                <strong>採択された駒連携ミニ表示（棋士カード最下段）</strong>：<strong>「玉司令・駒連携」</strong>および<strong>「駒の自立」</strong>では、1段目の棋士カード下部に実際に採択された手の駒提案・連携（例：<code>侵入角迎撃（龍・金）</code>・<code>突破の足場（飛・歩）</code>・<code>退路封鎖（龍・桂）</code>）＋連携理由と<code>＋連携</code>バッジをリアルタイム表示し、棋譜振り返り中も連動します（着手前は<code>提案：…</code>で予告表示）。さらに<strong>「駒の自立」</strong>では<code>知恵帳</code>チップと事前リスク・後押しメモ（<code>〜しそう</code>）もあわせて確認できます。
              </li>
              <li>
                <strong>思考傾向（おまかせ＋標準／攻め合い／囲い重視／粘り受け・初期値：おまかせ）</strong>：起動時は4種からランダムに選出され、タイトル画面や対局中の右上「設定」からいつでも切り替え・再抽選できます。AI観戦モードでは先手AI・後手AIそれぞれ個別に設定でき、終盤の寄せ重視・堅陣構築・粘り受けの組み合わせを楽しめます。
              </li>
              <li>
                <strong>思考時間（じっくり／標準・初期値：じっくり）</strong>：画面を止めずに非同期分割思考で読みの深さを切り替えられます。
              </li>
              <li>
                <strong>実戦将棋の作法＆AI入玉宣言（27点法）</strong>：AIは飛・角・歩の無意味な不成や無目的な往復・遊び駒の放置を避けて相手玉の退路を絞る寄せを行い、公式27点法を満たした場合はAIも自動で<strong>入玉宣言（トライ勝利）</strong>を宣言します。
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* SECTION 5: Defensive Strategies (Castles & Mid/Endgame Tesuji) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 border-l-4 border-[#1E4B56] pl-2.5">
          <div>
            <h3
              className="text-sm sm:text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              5. 守りの戦術（囲いと受けの手筋）
            </h3>
            <p className="text-[12.5px] text-[#4A3828] leading-relaxed">
              AIの囲い選択・実戦での囲い自動判定バッジ・受けアシストの手筋解説に対応しています
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div className="flex items-center justify-between gap-1">
              <span
                className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
                style={{fontFamily: THEME.fontSerif}}>
                選べる4つの囲い（＋囲い判定）
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#1E4B56]/15 border border-[#1E4B56]/55 text-[#134E4A] text-[11px] font-extrabold whitespace-nowrap">
                囲い: 美濃囲い
              </span>
            </div>
            <ul className="space-y-1.5 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#065F46] text-[#ECFDF5] text-[11px] font-extrabold">
                  美濃囲い
                </span>
                素早く組めて横からの攻めに強い。高美濃・銀冠へ発展します。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#8D5B2B] text-[#FFFBEB] text-[11px] font-extrabold">
                  矢倉囲い
                </span>
                金銀と歩の壁で上部・中央からの攻めに鉄壁を誇る王道囲い。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#92400E] text-[#FFFBEB] text-[11px] font-extrabold">
                  穴熊囲い
                </span>
                端の奥に玉を潜らせて金銀で固める、終盤戦で無類の堅陣。
              </li>
              <li>
                <span className="inline-block px-1.5 py-0.5 mr-1 rounded bg-[#1E4B56] text-[#F0FDFA] text-[11px] font-extrabold">
                  雁木囲い
                </span>
                金銀の柔軟な厚みと鋭い反撃力を両立する現代流の構え。
              </li>
            </ul>
            <p className="text-xs text-[#4A3828] leading-relaxed">
              ※対局中はあなた・AI双方の名札枠内に成立した囲い（穴熊・銀冠・高美濃・美濃囲い・矢倉・雁木・舟囲い）が自動表示されます。
            </p>
          </div>

          <div className="flex flex-col gap-1.5 bg-[#EFE5CE] border border-[#C7B089] rounded-xl p-2.5">
            <div
              className="text-xs sm:text-sm font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              中終盤の受けの手筋（AI・受けアシスト連動）
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[12.5px] text-[#2E2117] leading-relaxed">
              <li>
                <strong>底歩（そこふ）</strong>：自陣最下段（九段目／一段目）に歩を打って龍・飛・香の縦攻めを止める堅実な受け。
              </li>
              <li>
                <strong>合駒（あいごま）</strong>：飛・龍・角・馬・香の王手筋に歩・香・銀など安価な駒を挟んで攻めを遮断。
              </li>
              <li>
                <strong>早逃げ／上部脱出</strong>：自陣が危ういときに玉を広い上部へ脱出させ、詰み筋や入玉へ導く受け。
              </li>
              <li>
                <strong>詰めろ逃れの詰めろ</strong>：自玉の詰みを外しながら相手玉に詰めろを掛け返す最強の攻防手。
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

function getMaximRoleBadgeClass(role: MaximRole): string {
  switch (role) {
    case 'attack':
      return 'bg-[#FEE2E2] border-[#BA2B20]/45 text-[#991B1B]';
    case 'defense':
      return 'bg-[#E6F4F1] border-[#1E4B56]/45 text-[#134E4A]';
    case 'link':
      return 'bg-[#EEF2FF] border-[#6366F1]/45 text-[#312E81]';
    case 'risk':
    default:
      return 'bg-[#FEF3C7] border-[#B45309]/50 text-[#78350F]';
  }
}

function PieceWisdomBookTab({
  config,
  onChangeConfig,
  initialGroupFilter = 'ALL',
}: {
  config: PieceMaximConfig;
  onChangeConfig: (next: PieceMaximConfig) => void;
  initialGroupFilter?: MaximPieceGroup | 'ALL';
}) {
  const [groupFilter, setGroupFilter] = useState<MaximPieceGroup | 'ALL'>(
    initialGroupFilter,
  );
  const [roleFilter, setRoleFilter] = useState<MaximRole | 'ALL'>('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [feedbackJa, setFeedbackJa] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [addGroup, setAddGroup] = useState<MaximPieceGroup>(
    initialGroupFilter !== 'ALL' ? initialGroupFilter : 'PAWN',
  );
  const addGroupBuiltIns = getPieceMaximsByGroup(addGroup);
  const [addBaseConditionId, setAddBaseConditionId] = useState<string>(
    addGroupBuiltIns[0]?.id ?? PIECE_MAXIMS[0]?.id ?? '',
  );
  const [addRole, setAddRole] = useState<MaximRole>(
    addGroupBuiltIns[0]?.role ?? 'attack',
  );
  const [addPhase, setAddPhase] = useState<MaximPhase>(
    addGroupBuiltIns[0]?.phase ?? 'midgame',
  );
  const [addWeight, setAddWeight] = useState<MaximWeight>('normal');
  const [addTitleJa, setAddTitleJa] = useState('');
  const [addNoteJa, setAddNoteJa] = useState('');
  const [addErrorJa, setAddErrorJa] = useState<string | null>(null);

  const feedbackTimerRef = useRef<number | null>(null);
  const showFeedback = (msg: string) => {
    setFeedbackJa(msg);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedbackJa(null);
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setGroupFilter(initialGroupFilter);
    if (initialGroupFilter !== 'ALL') {
      setAddGroup(initialGroupFilter);
      const list = getPieceMaximsByGroup(initialGroupFilter);
      if (list[0]) {
        setAddBaseConditionId(list[0].id);
        setAddRole(list[0].role);
        setAddPhase(list[0].phase);
      }
    }
  }, [initialGroupFilter]);

  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 3500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 3500);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  const counts = countActiveMaxims(config);

  const updateBuiltInOverride = (
    entry: PieceMaximEntry,
    patch: PieceMaximOverride,
  ) => {
    const prev = config.overrides[entry.id] ?? {};
    const merged: PieceMaximOverride = {...prev, ...patch};
    if (merged.enabled === entry.enabledByDefault) {
      delete merged.enabled;
    }
    if (merged.weight === entry.defaultWeight) {
      delete merged.weight;
    }
    if (
      merged.customNoteJa !== undefined &&
      (merged.customNoteJa.trim().length === 0 ||
        merged.customNoteJa.trim() === entry.shortRuleJa)
    ) {
      delete merged.customNoteJa;
    }
    const nextOverrides = {...config.overrides};
    if (
      merged.enabled === undefined &&
      merged.weight === undefined &&
      merged.customNoteJa === undefined
    ) {
      delete nextOverrides[entry.id];
    } else {
      nextOverrides[entry.id] = merged;
    }
    onChangeConfig({...config, overrides: nextOverrides});
  };

  const updateCustomEntry = (
    id: string,
    patch: Partial<CustomPieceMaximEntry>,
  ) => {
    const nextCustom = config.customEntries.map((item) =>
      item.id === id ? {...item, ...patch} : item,
    );
    onChangeConfig({...config, customEntries: nextCustom});
  };

  const handleToggleEnabled = (
    entry: PieceMaximEntry | CustomPieceMaximEntry,
  ) => {
    const nextEnabled = !resolveMaximEnabled(entry, config);
    if (isCustomPieceMaximEntry(entry)) {
      updateCustomEntry(entry.id, {enabled: nextEnabled});
    } else {
      updateBuiltInOverride(entry, {enabled: nextEnabled});
    }
    showFeedback(
      nextEnabled
        ? `「${entry.titleJa}」をONにしました（次手から反映）`
        : `「${entry.titleJa}」をOFFにしました（次手から反映）`,
    );
  };

  const handleChangeWeight = (
    entry: PieceMaximEntry | CustomPieceMaximEntry,
    weight: MaximWeight,
  ) => {
    if (isCustomPieceMaximEntry(entry)) {
      updateCustomEntry(entry.id, {weight});
    } else {
      updateBuiltInOverride(entry, {weight});
    }
    showFeedback(
      `「${entry.titleJa}」の重視度を「${MAXIM_WEIGHT_LABELS_JA[weight]}」にしました`,
    );
  };

  const handleStartEdit = (entry: PieceMaximEntry | CustomPieceMaximEntry) => {
    setEditingId(entry.id);
    setEditDraft(resolveMaximNoteJa(entry, config));
    setConfirmDeleteId(null);
  };

  const handleSaveEdit = (entry: PieceMaximEntry | CustomPieceMaximEntry) => {
    const trimmed = editDraft.trim().slice(0, MAXIM_CUSTOM_NOTE_MAX_LEN);
    if (!trimmed) return;
    if (isCustomPieceMaximEntry(entry)) {
      updateCustomEntry(entry.id, {shortRuleJa: trimmed});
    } else {
      updateBuiltInOverride(entry, {customNoteJa: trimmed});
    }
    setEditingId(null);
    setEditDraft('');
    showFeedback('解説を保存しました。');
  };

  const handleResetNote = (entryId: string) => {
    const builtIn = PIECE_MAXIM_BY_ID[entryId];
    if (!builtIn) return;
    updateBuiltInOverride(builtIn, {customNoteJa: ''});
    setEditingId(null);
    setEditDraft('');
    showFeedback('解説を初期文に戻しました。');
  };

  const handleDeleteCustom = (entryId: string, titleJa: string) => {
    if (confirmDeleteId !== entryId) {
      setConfirmDeleteId(entryId);
      return;
    }
    const nextCustom = config.customEntries.filter((c) => c.id !== entryId);
    onChangeConfig({...config, customEntries: nextCustom});
    setConfirmDeleteId(null);
    if (editingId === entryId) {
      setEditingId(null);
      setEditDraft('');
    }
    showFeedback(`「${titleJa}」を削除しました。`);
  };

  const handleResetAll = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    onChangeConfig(createDefaultPieceMaximConfig());
    setConfirmReset(false);
    setEditingId(null);
    setEditDraft('');
    setConfirmDeleteId(null);
    showFeedback('初期値に戻しました。次の手からAIに反映されます。');
  };

  const handleAddGroupChange = (nextGroup: MaximPieceGroup) => {
    setAddGroup(nextGroup);
    const groupBuiltIns = getPieceMaximsByGroup(nextGroup);
    if (groupBuiltIns[0]) {
      setAddBaseConditionId(groupBuiltIns[0].id);
      setAddRole(groupBuiltIns[0].role);
      setAddPhase(groupBuiltIns[0].phase);
    }
  };

  const handleSubmitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = addTitleJa.trim().slice(0, MAXIM_CUSTOM_TITLE_MAX_LEN);
    const note = addNoteJa.trim().slice(0, MAXIM_CUSTOM_NOTE_MAX_LEN);
    if (!title) {
      setAddErrorJa('名前を入力してください（最大24文字）。');
      return;
    }
    if (!note) {
      setAddErrorJa('初心者向け解説を入力してください（最大160文字）。');
      return;
    }
    if (!PIECE_MAXIM_BY_ID[addBaseConditionId]) {
      setAddErrorJa('連動する条件を選択してください。');
      return;
    }
    const newEntry: CustomPieceMaximEntry = {
      id: createCustomMaximId(),
      pieceGroup: addGroup,
      role: addRole,
      phase: addPhase,
      baseConditionId: addBaseConditionId,
      titleJa: title,
      shortRuleJa: note,
      weight: addWeight,
      enabled: true,
    };
    onChangeConfig({
      ...config,
      customEntries: [newEntry, ...config.customEntries],
    });
    setAddTitleJa('');
    setAddNoteJa('');
    setAddWeight('normal');
    setAddErrorJa(null);
    setIsAddOpen(false);
    showFeedback(`「${title}」を追加しました。次の手からAIに反映されます。`);
  };

  const allEntries: (PieceMaximEntry | CustomPieceMaximEntry)[] = [
    ...config.customEntries,
    ...PIECE_MAXIMS,
  ];
  const filteredEntries = allEntries.filter((entry) => {
    if (groupFilter !== 'ALL' && entry.pieceGroup !== groupFilter) return false;
    if (roleFilter !== 'ALL' && entry.role !== roleFilter) return false;
    return true;
  });

  const hasAnyCustomOrOverride =
    Object.keys(config.overrides).length > 0 ||
    config.customEntries.length > 0;

  return (
    <div
      data-testid="piece-wisdom-book-tab"
      className="flex flex-col gap-3 text-[#2A1F16]"
      style={{fontFamily: THEME.fontUi, overflowWrap: 'break-word'}}>
      {/* Compact Intro Line */}
      <div className="rounded-xl bg-[#FFF9ED] border border-[#C8B290] px-3 py-2.5 shadow-sm flex flex-col gap-1">
        <p className="text-[12.5px] font-bold text-[#2A1F16] leading-relaxed break-words">
          ON/OFF・重視度・追加した知恵は、思考方式『駒の自立』のときに次の手から反映されます（玉司令・駒連携／総合評価では参照しません）。
        </p>
        <p className="text-[11.5px] font-medium text-[#4A392B] leading-relaxed break-words">
          各駒の格言・常識を初心者向け解説として確認でき、詰み・必至・大ポカ防止は常に最優先です。
        </p>
      </div>

      {/* Summary + Add + 2-Step Reset Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            data-testid="maxim-active-count"
            className="px-2.5 py-1 rounded-md bg-[#F8F1E4] border border-[#C8B290] text-[12px] font-extrabold text-[#2A1F16] tabular-nums whitespace-nowrap">
            有効 {counts.active} / {counts.total} 件
          </span>
          {counts.customTotal > 0 && (
            <span className="px-2 py-1 rounded-md bg-[#EEF2FF] border border-[#6366F1]/50 text-[11.5px] font-extrabold text-[#312E81] tabular-nums whitespace-nowrap">
              追加 {counts.customTotal}件
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setIsAddOpen((prev) => !prev);
              setAddErrorJa(null);
            }}
            data-testid="maxim-toggle-add-form"
            aria-expanded={isAddOpen}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[12px] font-extrabold whitespace-nowrap transition-colors ${
              isAddOpen
                ? 'bg-[#312E81] border-[#1E1B4B] text-[#EEF2FF]'
                : 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
            }`}>
            {isAddOpen ? '追加フォームを閉じる' : '＋ 新しい知恵を追加'}
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleResetAll}
                data-testid="maxim-reset-confirm"
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#9E2219] bg-[#BA2B20] hover:bg-[#9E2219] text-[#FFFBEB] text-[12px] font-extrabold whitespace-nowrap transition-colors">
                もう一度押して戻す
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="min-h-[34px] px-2 py-1 rounded-lg border border-[#C8B290] bg-[#F8F1E4] hover:bg-[#EFE5CE] text-[#4A392B] text-[12px] font-bold whitespace-nowrap transition-colors">
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleResetAll}
              disabled={!hasAnyCustomOrOverride}
              data-testid="maxim-reset-button"
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#C8B290] bg-[#F8F1E4] hover:bg-[#EFE5CE] disabled:opacity-45 text-[#4A392B] text-[12px] font-bold whitespace-nowrap transition-colors">
              初期値に戻す
            </button>
          )}
        </div>
      </div>

      {/* Inline Feedback Toast */}
      {feedbackJa && (
        <div
          role="status"
          aria-live="polite"
          data-testid="maxim-feedback-toast"
          className="rounded-lg bg-[#ECFDF5] border border-[#059669]/60 px-3 py-1.5 text-[12px] font-extrabold text-[#065F46]">
          {feedbackJa}
        </div>
      )}

      {/* Collapsible 「＋ 新しい知恵を追加」 Form */}
      {isAddOpen && (
        <form
          onSubmit={handleSubmitAdd}
          data-testid="maxim-add-form"
          className="rounded-xl bg-[#FFF9ED] border-2 border-[#8D5B2B] p-3 flex flex-col gap-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#C8B290] pb-1.5">
            <span
              className="text-[13px] font-extrabold text-[#2A1F16]"
              style={{fontFamily: THEME.fontSerif}}>
              新しい知恵を追加（既存のAI条件に連動）
            </span>
            <span className="text-[11px] font-bold text-[#4A392B]">
              次の手から反映
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
              <span>駒区分</span>
              <select
                value={addGroup}
                onChange={(e) =>
                  handleAddGroupChange(e.target.value as MaximPieceGroup)
                }
                data-testid="maxim-add-group"
                className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-2 text-[12.5px] font-bold text-[#2A1F16]">
                {MAXIM_PIECE_GROUP_ORDER.map((g) => (
                  <option key={g} value={g}>
                    {MAXIM_PIECE_GROUP_LABELS_JA[g]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
              <span>連動する条件</span>
              <select
                value={addBaseConditionId}
                onChange={(e) => setAddBaseConditionId(e.target.value)}
                data-testid="maxim-add-base-condition"
                className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-2 text-[12.5px] font-bold text-[#2A1F16]">
                {addGroupBuiltIns.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.titleJa}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
              <span>役割</span>
              <select
                value={addRole}
                onChange={(e) => setAddRole(e.target.value as MaximRole)}
                data-testid="maxim-add-role"
                className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-1.5 text-[12px] font-bold text-[#2A1F16]">
                {MAXIM_ROLE_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {MAXIM_ROLE_LABELS_JA[r]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
              <span>局面</span>
              <select
                value={addPhase}
                onChange={(e) => setAddPhase(e.target.value as MaximPhase)}
                data-testid="maxim-add-phase"
                className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-1.5 text-[12px] font-bold text-[#2A1F16]">
                {MAXIM_PHASE_ORDER.map((p) => (
                  <option key={p} value={p}>
                    {MAXIM_PHASE_LABELS_JA[p]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
              <span>重視度</span>
              <select
                value={addWeight}
                onChange={(e) => setAddWeight(e.target.value as MaximWeight)}
                data-testid="maxim-add-weight"
                className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-1.5 text-[12px] font-bold text-[#2A1F16]">
                {MAXIM_WEIGHT_ORDER.map((w) => (
                  <option key={w} value={w}>
                    {MAXIM_WEIGHT_LABELS_JA[w]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
            <span>名前（最大{MAXIM_CUSTOM_TITLE_MAX_LEN}文字）</span>
            <input
              type="text"
              value={addTitleJa}
              maxLength={MAXIM_CUSTOM_TITLE_MAX_LEN}
              onChange={(e) => {
                setAddTitleJa(e.target.value);
                setAddErrorJa(null);
              }}
              placeholder="例：端の歩は相手の様子を見て"
              data-testid="maxim-add-title"
              className="min-h-[36px] rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-2.5 text-[12.5px] font-bold text-[#2A1F16]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11.5px] font-extrabold text-[#4A392B]">
            <span>初心者向け解説（最大{MAXIM_CUSTOM_NOTE_MAX_LEN}文字）</span>
            <textarea
              value={addNoteJa}
              maxLength={MAXIM_CUSTOM_NOTE_MAX_LEN}
              rows={2}
              onChange={(e) => {
                setAddNoteJa(e.target.value);
                setAddErrorJa(null);
              }}
              placeholder="例：この条件の場面で思い出したい自分用のメモを入力してください。"
              data-testid="maxim-add-note"
              className="rounded-lg border border-[#C8B290] bg-[#F8F1E4] px-2.5 py-1.5 text-[12.5px] font-medium text-[#2A1F16] leading-relaxed resize-y"
            />
          </label>

          {addErrorJa && (
            <p className="text-[12px] font-extrabold text-[#BA2B20]">
              {addErrorJa}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                setIsAddOpen(false);
                setAddErrorJa(null);
              }}
              className="min-h-[36px] px-3 py-1 rounded-lg border border-[#C8B290] bg-[#F8F1E4] hover:bg-[#EFE5CE] text-[#4A392B] text-[12px] font-bold">
              キャンセル
            </button>
            <button
              type="submit"
              data-testid="maxim-add-submit"
              className="min-h-[36px] px-4 py-1 rounded-lg border border-[#047857] bg-[#065F46] hover:bg-[#047857] text-[#ECFDF5] text-[12.5px] font-extrabold">
              追加する
            </button>
          </div>
        </form>
      )}

      {/* Filter Chips: Piece Group & Role */}
      <div className="flex flex-col gap-1.5 rounded-xl bg-[#F8F1E4] border border-[#C8B290] p-2.5">
        <div
          role="group"
          aria-label="駒区分フィルタ"
          className="flex flex-wrap items-center gap-1">
          <span className="text-[11.5px] font-extrabold text-[#4A392B] mr-1 whitespace-nowrap">
            駒：
          </span>
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            aria-pressed={groupFilter === 'ALL'}
            data-testid="maxim-filter-group-ALL"
            className={`min-h-[30px] px-2 py-0.5 rounded-md border text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
              groupFilter === 'ALL'
                ? 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB]'
                : 'bg-[#FFF9ED] hover:bg-[#EFE5CE] border-[#C8B290] text-[#4A392B]'
            }`}>
            すべて
          </button>
          {MAXIM_PIECE_GROUP_ORDER.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGroupFilter(g)}
              aria-pressed={groupFilter === g}
              data-testid={`maxim-filter-group-${g}`}
              className={`min-h-[30px] px-2 py-0.5 rounded-md border text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                groupFilter === g
                  ? 'bg-[#8D5B2B] border-[#6E441D] text-[#FFFBEB]'
                  : 'bg-[#FFF9ED] hover:bg-[#EFE5CE] border-[#C8B290] text-[#4A392B]'
              }`}>
              {MAXIM_PIECE_GROUP_LABELS_JA[g]}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="役割フィルタ"
          className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-[#C8B290]/60">
          <span className="text-[11.5px] font-extrabold text-[#4A392B] mr-1 whitespace-nowrap">
            役割：
          </span>
          <button
            type="button"
            onClick={() => setRoleFilter('ALL')}
            aria-pressed={roleFilter === 'ALL'}
            data-testid="maxim-filter-role-ALL"
            className={`min-h-[30px] px-2 py-0.5 rounded-md border text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
              roleFilter === 'ALL'
                ? 'bg-[#312E81] border-[#1E1B4B] text-[#EEF2FF]'
                : 'bg-[#FFF9ED] hover:bg-[#EFE5CE] border-[#C8B290] text-[#4A392B]'
            }`}>
            すべて
          </button>
          {MAXIM_ROLE_ORDER.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              aria-pressed={roleFilter === r}
              data-testid={`maxim-filter-role-${r}`}
              className={`min-h-[30px] px-2 py-0.5 rounded-md border text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                roleFilter === r
                  ? 'bg-[#312E81] border-[#1E1B4B] text-[#EEF2FF]'
                  : 'bg-[#FFF9ED] hover:bg-[#EFE5CE] border-[#C8B290] text-[#4A392B]'
              }`}>
              {MAXIM_ROLE_LABELS_JA[r]}
            </button>
          ))}
        </div>
      </div>

      {/* Maxim Cards List */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-xl bg-[#F8F1E4] border border-[#C8B290] px-4 py-6 text-center text-[12.5px] font-bold text-[#4A392B]">
          条件に合う知恵が見つかりませんでした。
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2">
          {filteredEntries.map((entry) => {
            const isCustom = isCustomPieceMaximEntry(entry);
            const isEnabled = resolveMaximEnabled(entry, config);
            const weight = resolveMaximWeight(entry, config);
            const noteText = resolveMaximNoteJa(entry, config);
            const isModified =
              !isCustomPieceMaximEntry(entry) &&
              isBuiltInMaximModified(entry, config);
            const hasEditedNote =
              !isCustom &&
              Boolean(config.overrides[entry.id]?.customNoteJa?.trim());
            const baseEntry = isCustomPieceMaximEntry(entry)
              ? PIECE_MAXIM_BY_ID[entry.baseConditionId]
              : undefined;
            const isEditing = editingId === entry.id;

            return (
              <div
                key={entry.id}
                data-testid={`maxim-card-${entry.id}`}
                data-enabled={isEnabled ? 'true' : 'false'}
                className={`rounded-xl border p-2.5 sm:p-3 flex flex-col gap-2 transition-colors ${
                  isEnabled
                    ? 'bg-[#FFF9ED] border-[#C8B290] shadow-sm'
                    : 'bg-[#F8F1E4] border-[#C8B290]/75 opacity-85'
                }`}>
                {/* Card Header: Badges + Title + ON/OFF Toggle */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-[#E7DAC0] border border-[#C8B290] text-[11px] font-extrabold text-[#2A1F16] whitespace-nowrap">
                        {MAXIM_PIECE_GROUP_LABELS_JA[entry.pieceGroup]}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[11px] font-extrabold whitespace-nowrap ${getMaximRoleBadgeClass(entry.role)}`}>
                        {MAXIM_ROLE_LABELS_JA[entry.role]}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#F8F1E4] border border-[#C8B290] text-[11px] font-bold text-[#4A392B] whitespace-nowrap">
                        {MAXIM_PHASE_LABELS_JA[entry.phase]}
                      </span>
                      {isCustom && (
                        <span className="px-1.5 py-0.5 rounded bg-[#312E81] border border-[#1E1B4B] text-[11px] font-extrabold text-[#EEF2FF] whitespace-nowrap">
                          追加
                        </span>
                      )}
                      {isModified && (
                        <span className="px-1.5 py-0.5 rounded bg-[#B45309] border border-[#78350F] text-[11px] font-extrabold text-[#FFFBEB] whitespace-nowrap">
                          調整済
                        </span>
                      )}
                    </div>
                    <h4
                      className="text-[13px] font-extrabold text-[#2A1F16] leading-snug break-words"
                      style={{fontFamily: THEME.fontSerif}}>
                      {entry.titleJa}
                    </h4>
                    {baseEntry && (
                      <span className="text-[11px] font-bold text-[#4A392B]">
                        連動条件：{baseEntry.titleJa}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleEnabled(entry)}
                    aria-pressed={isEnabled}
                    data-testid={`maxim-toggle-${entry.id}`}
                    className={`min-w-[54px] min-h-[32px] px-2.5 py-1 rounded-lg border text-[12px] font-extrabold shrink-0 transition-colors ${
                      isEnabled
                        ? 'bg-[#065F46] hover:bg-[#047857] border-[#047857] text-[#ECFDF5]'
                        : 'bg-[#F8F1E4] hover:bg-[#E7DAC0] border-[#C8B290] text-[#4A392B]'
                    }`}>
                    {isEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* Note Body / Inline Editor */}
                {isEditing ? (
                  <div className="flex flex-col gap-1.5 bg-[#F8F1E4] border border-[#C8B290] rounded-lg p-2">
                    <textarea
                      value={editDraft}
                      maxLength={MAXIM_CUSTOM_NOTE_MAX_LEN}
                      rows={2}
                      onChange={(e) => setEditDraft(e.target.value)}
                      data-testid={`maxim-note-input-${entry.id}`}
                      className="w-full rounded-md border border-[#C8B290] bg-[#FFF9ED] px-2 py-1.5 text-[12.5px] text-[#2A1F16] leading-relaxed resize-y"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-bold text-[#4A392B] tabular-nums">
                        {editDraft.length}/{MAXIM_CUSTOM_NOTE_MAX_LEN}
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        {!isCustom && hasEditedNote && (
                          <button
                            type="button"
                            onClick={() => handleResetNote(entry.id)}
                            className="min-h-[30px] px-2 py-0.5 rounded border border-[#C8B290] bg-[#FFF9ED] hover:bg-[#EFE5CE] text-[11.5px] font-bold text-[#4A392B]">
                            初期文に戻す
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditDraft('');
                          }}
                          className="min-h-[30px] px-2.5 py-0.5 rounded border border-[#C8B290] bg-[#FFF9ED] hover:bg-[#EFE5CE] text-[11.5px] font-bold text-[#4A392B]">
                          キャンセル
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(entry)}
                          data-testid={`maxim-note-save-${entry.id}`}
                          disabled={editDraft.trim().length === 0}
                          className="min-h-[30px] px-3 py-0.5 rounded border border-[#047857] bg-[#065F46] hover:bg-[#047857] disabled:opacity-45 text-[11.5px] font-extrabold text-[#ECFDF5]">
                          保存
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[12.5px] font-medium text-[#4A392B] leading-relaxed break-words">
                    {noteText}
                  </p>
                )}

                {/* Footer Controls: Weight Segmented Buttons + Edit Note + Delete (Custom) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#C8B290]/60">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11.5px] font-extrabold text-[#4A392B] whitespace-nowrap">
                      重視度：
                    </span>
                    <div
                      role="group"
                      aria-label={`${entry.titleJa}の重視度`}
                      className="inline-flex rounded-lg border border-[#C8B290] bg-[#F8F1E4] p-0.5 gap-0.5">
                      {MAXIM_WEIGHT_ORDER.map((w) => {
                        const selected = weight === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => handleChangeWeight(entry, w)}
                            aria-pressed={selected}
                            data-testid={`maxim-weight-${entry.id}-${w}`}
                            className={`min-w-[40px] min-h-[28px] px-2 py-0.5 rounded text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                              selected
                                ? w === 'high'
                                  ? 'bg-[#BA2B20] text-[#FFFBEB]'
                                  : w === 'low'
                                    ? 'bg-[#4A392B] text-[#FFFBEB]'
                                    : 'bg-[#8D5B2B] text-[#FFFBEB]'
                                : 'text-[#4A392B] hover:bg-[#EFE5CE]'
                            }`}>
                            {MAXIM_WEIGHT_LABELS_JA[w]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(entry)}
                        data-testid={`maxim-note-edit-${entry.id}`}
                        className="min-h-[30px] px-2.5 py-0.5 rounded-lg border border-[#C8B290] bg-[#F8F1E4] hover:bg-[#EFE5CE] text-[11.5px] font-bold text-[#2A1F16] whitespace-nowrap">
                        解説を編集
                      </button>
                    )}
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteCustom(entry.id, entry.titleJa)
                        }
                        data-testid={`maxim-delete-${entry.id}`}
                        className={`min-h-[30px] px-2.5 py-0.5 rounded-lg border text-[11.5px] font-extrabold whitespace-nowrap transition-colors ${
                          confirmDeleteId === entry.id
                            ? 'bg-[#BA2B20] border-[#9E2219] text-[#FFFBEB]'
                            : 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                        }`}>
                        {confirmDeleteId === entry.id ? 'もう一度押して削除' : '削除'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function HowToPlayModal({
  onClose,
  initialTab = 'visual',
  initialMaximGroup = 'ALL',
  maximConfig,
  onChangeMaximConfig,
  zIndex = 60,
}: {
  onClose: () => void;
  initialTab?: GuideTab;
  initialMaximGroup?: MaximPieceGroup | 'ALL';
  maximConfig?: PieceMaximConfig;
  onChangeMaximConfig?: (next: PieceMaximConfig) => void;
  zIndex?: number;
}) {
  const [tab, setTab] = useState<GuideTab>(initialTab);
  const [localMaximConfig, setLocalMaximConfig] = useState<PieceMaximConfig>(
    () => maximConfig ?? createDefaultPieceMaximConfig(),
  );
  const effectiveMaximConfig = maximConfig ?? localMaximConfig;
  const handleMaximConfigChange = (next: PieceMaximConfig) => {
    if (onChangeMaximConfig) {
      onChangeMaximConfig(next);
    } else {
      setLocalMaximConfig(next);
    }
  };

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <MenuOverlay
      tone="neutral"
      zIndex={zIndex}
      layout="fill"
      backdropClassName="bg-black/80">
      <div
        className="min-h-full w-full flex flex-col items-center p-2 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}>
        <div
          className="m-auto w-full max-w-2xl max-h-[calc(100dvh-16px)] flex flex-col bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-2xl shadow-2xl overflow-hidden"
          style={{fontFamily: THEME.fontUi}}
          onClick={(e) => e.stopPropagation()}>
          {/* Sticky Header + 4-Tab Switcher (2x2 on 360px portrait, 1 row on sm:+) */}
          <div className="shrink-0 bg-[#F7F1E3] border-b border-[#C7B089] px-3 sm:px-5 pt-3 sm:pt-4 pb-2.5 [@media(max-height:450px)]:py-2 flex flex-col gap-2 [@media(max-height:450px)]:gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <HelpCircle size={20} className="text-[#BA2B20] shrink-0" />
                <h2
                  className="text-base sm:text-xl [@media(max-height:450px)]:text-base font-extrabold truncate"
                  style={{fontFamily: THEME.fontSerif}}>
                  縁側将棋 ガイド・画面の見方
                </h2>
              </div>
              <button
                onClick={onClose}
                aria-label="閉じる"
                data-testid="guide-close-x"
                className="min-w-[44px] min-h-[44px] [@media(max-height:450px)]:min-w-[38px] [@media(max-height:450px)]:min-h-[38px] flex items-center justify-center rounded-lg bg-[#E7DAC0] hover:bg-[#D8C5A0] text-[#1D140D] transition-colors shrink-0">
                <X size={20} />
              </button>
            </div>

            {/* 4-Tab Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                onClick={() => setTab('visual')}
                data-testid="guide-tab-visual"
                className={`min-h-[40px] [@media(max-height:450px)]:min-h-[34px] px-1.5 py-1 rounded-lg font-extrabold text-xs sm:text-[13px] border transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                  tab === 'visual'
                    ? 'bg-[#065F46] text-[#ECFDF5] border-[#047857] shadow-sm'
                    : 'bg-[#EFE5CE] text-[#3A2C21] border-[#C7B089] hover:bg-[#E5D6B7]'
                }`}>
                <Info size={13} className="max-[400px]:hidden shrink-0" />
                <span>画面の見方</span>
              </button>
              <button
                onClick={() => setTab('pieces')}
                data-testid="guide-tab-pieces"
                className={`min-h-[40px] [@media(max-height:450px)]:min-h-[34px] px-1.5 py-1 rounded-lg font-bold text-xs sm:text-[13px] border transition-colors whitespace-nowrap ${
                  tab === 'pieces'
                    ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                    : 'bg-[#EFE5CE] text-[#3A2C21] border-[#C7B089] hover:bg-[#E5D6B7]'
                }`}>
                駒の動き
              </button>
              <button
                onClick={() => setTab('maxims')}
                data-testid="guide-tab-maxims"
                className={`min-h-[40px] [@media(max-height:450px)]:min-h-[34px] px-1.5 py-1 rounded-lg font-extrabold text-xs sm:text-[13px] border transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                  tab === 'maxims'
                    ? 'bg-[#312E81] text-[#EEF2FF] border-[#1E1B4B] shadow-sm'
                    : 'bg-[#EFE5CE] text-[#3A2C21] border-[#C7B089] hover:bg-[#E5D6B7]'
                }`}>
                <Sparkles size={13} className="max-[400px]:hidden shrink-0" />
                <span>駒の知恵帳</span>
              </button>
              <button
                onClick={() => setTab('rules')}
                data-testid="guide-tab-rules"
                className={`min-h-[40px] [@media(max-height:450px)]:min-h-[34px] px-1.5 py-1 rounded-lg font-bold text-xs sm:text-[13px] border transition-colors whitespace-nowrap ${
                  tab === 'rules'
                    ? 'bg-[#8D5B2B] text-[#FFFBEB] border-[#6E441D] shadow-sm'
                    : 'bg-[#EFE5CE] text-[#3A2C21] border-[#C7B089] hover:bg-[#E5D6B7]'
                }`}>
                公式ルール
              </button>
            </div>
          </div>

          {/* Internally Scrollable Content Region */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-3 sm:py-4">
            {tab === 'visual' ? (
              <VisualGuideTab />
            ) : tab === 'maxims' ? (
              <PieceWisdomBookTab
                config={effectiveMaximConfig}
                onChangeConfig={handleMaximConfigChange}
                initialGroupFilter={initialMaximGroup}
              />
            ) : tab === 'pieces' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12.5px]">
                {PIECE_GUIDES.map((g) => (
                  <div
                    key={`${g.type}-${g.promoted ? 'p' : 'u'}`}
                    className="flex items-center gap-2.5 bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                    {/* 5x5 movement diagram */}
                    <div className="grid grid-cols-5 gap-[2px] bg-[#C7B089] p-[2px] rounded shrink-0">
                      {g.grid.map((rowStr, rIdx) =>
                        rowStr.split('').map((ch, cIdx) => {
                          const isCenter = ch === 'X';
                          const isMove = ch === 'o' || ch === 's' || ch === 'k';
                          return (
                            <div
                              key={`${rIdx}-${cIdx}`}
                              className={`w-[18px] h-[18px] flex items-center justify-center text-[11px] font-bold ${
                                isCenter
                                  ? 'bg-[#E5C27D]'
                                  : isMove
                                    ? 'bg-[#D7E9D6]'
                                    : 'bg-[#F8F3E8]'
                              }`}>
                              {isCenter ? (
                                <span
                                  className={
                                    g.promoted
                                      ? 'text-[#BA2B20]'
                                      : 'text-[#1D140D]'
                                  }
                                  style={{fontFamily: THEME.fontSerif}}>
                                  {g.promoted
                                    ? PIECE_KANJI[g.type].promoted
                                    : PIECE_KANJI[g.type].unpromoted}
                                </span>
                              ) : ch === 's' ? (
                                <span className="text-[#15803D]">●</span>
                              ) : ch === 'o' ? (
                                <span className="text-[#15803D]">•</span>
                              ) : ch === 'k' ? (
                                <span className="text-[#B45309]">★</span>
                              ) : null}
                            </div>
                          );
                        }),
                      )}
                    </div>
                    <div className="min-w-0">
                      <div
                        className={`font-extrabold text-sm ${
                          g.promoted ? 'text-[#BA2B20]' : 'text-[#1D140D]'
                        }`}
                        style={{fontFamily: THEME.fontSerif}}>
                        {g.label}
                      </div>
                      <p className="text-[#3A2C21] leading-relaxed mt-0.5">
                        {g.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-2.5 text-[13px] sm:text-sm text-[#2E2117] leading-relaxed">
                <div className="bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                  <div className="font-bold text-[#8D5B2B] mb-1">操作方法</div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>
                      盤上の自駒や駒台の持ち駒をタップ／クリックし、緑色の合法マスへ着手します。
                    </li>
                    <li>
                      キーボード: 矢印／WASDでカーソル移動、Enter／Spaceで選択・着手、Zで待った、Hでヒント、Escでメニュー。
                    </li>
                    <li>
                      <strong>AI観戦モード（AI vs AI）</strong>:
                      タイトル画面で「観戦（AI vs AI）」を選ぶと、先手AI・後手AIそれぞれの棋力を選んで対局を観戦できます。Spaceキーまたはボタンで一時停止／再開でき、一時停止中は「1手進める」で1手ずつ局面を鑑賞できます。対局速度の切替・盤面反転・詰み筋自動一時停止にも対応しています。
                    </li>
                    <li>
                      <strong>詰み・必至・詰めろ判定（ON/OFF切替可）</strong>:
                      着手ごとに1・3・5手詰・必至（受けなし）・詰めろ逃れの詰めろ・詰めろ・二手すきを自動解析してお知らせします。ヒント実行時は「詰み筋」→「王手受け」→「詰めろ逃れの詰めろ」→「詰めろ受け」の順で優先表示します。
                    </li>
                  </ul>
                </div>
                <div className="bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                  <div className="font-bold text-[#8D5B2B] mb-1">
                    AIの棋力と詰み読み
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>
                      <strong>初級（見習い棋士）</strong>:
                      1手詰のみ考慮し、時折うっかり見落とすこともあります。入門・練習向け。
                    </li>
                    <li>
                      <strong>中級（街場の強豪）</strong>:
                      1手詰・3手詰を確実に読み切り、1手詰のうっかりも回避する堅実な棋風です。
                    </li>
                    <li>
                      <strong>上級（縁側の師範）</strong>:
                      1・3・5手詰を正確に読み切り、王手や詰めろへの受けも的確に選ぶ本格AIです。
                    </li>
                  </ul>
                </div>
                <div className="bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                  <div className="font-bold text-[#8D5B2B] mb-1">
                    成り・持ち駒
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>
                      相手陣3段目以内に入る・出る・内で動くと「成り」を選択可能（金・玉王除く）。
                    </li>
                    <li>
                      取った相手駒は駒台へ移り、自手番で空きマスへ「打ち込み」できます。
                    </li>
                  </ul>
                </div>
                <div className="bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                  <div className="font-bold text-[#BA2B20] mb-1">
                    公式反則（自動ガード）
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>
                      <strong>二歩</strong>:
                      未成の「歩」がある筋には歩を打てません（「と金」の筋は合法）。
                    </li>
                    <li>
                      <strong>打ち歩詰め</strong>:
                      持ち駒の歩を打って即詰みさせる手は禁止（盤上の歩を進める突き歩詰めは合法）。
                    </li>
                    <li>
                      <strong>行き所のない駒</strong>:
                      歩・香の最終段、桂の最終2段には打てず、移動時は強制成りとなります。
                    </li>
                  </ul>
                </div>
                <div className="bg-[#EFE5CE] border border-[#C7B089] rounded-lg p-2.5">
                  <div className="font-bold text-[#15803D] mb-1">
                    千日手・入玉宣言法（27点法）
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    <li>
                      <strong>千日手</strong>:
                      盤面・持ち駒・手番が完全一致する局面が4回出ると引き分け。連続王手を続けていた場合は王手側の反則負け。
                    </li>
                    <li>
                      <strong>入玉宣言</strong>:
                      自玉が敵陣3段目以内で王手されておらず、玉以外の敵陣内自駒が10枚以上、大駒5点・小駒1点の合計が先手28点／後手27点以上で勝利宣言できます（条件を満たすとAIも自動で入玉宣言を行います）。
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* Sticky Compact Footer */}
          <div className="shrink-0 bg-[#F7F1E3] border-t border-[#C7B089] px-3 sm:px-5 py-2.5 [@media(max-height:450px)]:py-1.5">
            <button
              onClick={onClose}
              autoFocus
              className="w-full min-h-[44px] [@media(max-height:450px)]:min-h-[38px] rounded-xl bg-[#8D5B2B] hover:bg-[#744820] text-[#FFFBEB] font-bold text-sm sm:text-base transition-colors">
              閉じる
            </button>
          </div>
        </div>
      </div>
    </MenuOverlay>
  );
}

export function KifuModal({
  kifu,
  leftSide = 'GOTE',
  rightSide = 'SENTE',
  timeControlLabel,
  resultSummary = null,
  closingFooterText = null,
  onClose,
  zIndex = 55,
  onSelectPly,
  onFocusPly,
  activePly = null,
  focusedPly = null,
  focusNonce = 0,
  mateStartPly = null,
  tagsByPly = {},
  highlights = [],
  hisshiPlies = [],
  decisiveHisshiPly = null,
  tsumeroPlies = [],
  decisiveTsumeroPly = null,
  mateJumpPlies = [],
  onJumpToHisshi,
  onJumpToTsumero,
  onJumpToMate,
  isMidGame = false,
}: {
  kifu: KifuEntry[];
  leftSide?: Side;
  rightSide?: Side;
  timeControlLabel?: string;
  resultSummary?: string | null;
  closingFooterText?: string | null;
  onClose: () => void;
  zIndex?: number;
  onSelectPly?: (ply: number) => void;
  onFocusPly?: (ply: number) => void;
  activePly?: number | null;
  focusedPly?: number | null;
  focusNonce?: number;
  mateStartPly?: number | null;
  tagsByPly?: Record<number, KifuTagInfo>;
  highlights?: GameHighlightItem[];
  /** Priority-ordered cycle list for 「必至へ」: [decisiveHisshiPly, ...earlier chain-start plies]. */
  hisshiPlies?: number[];
  decisiveHisshiPly?: number | null;
  /** Priority-ordered cycle list for 「詰めろへ」: [decisiveTsumeroPly, ...earlier plies]. */
  tsumeroPlies?: number[];
  decisiveTsumeroPly?: number | null;
  mateJumpPlies?: number[];
  onJumpToHisshi?: () => void;
  onJumpToTsumero?: () => void;
  onJumpToMate?: () => void;
  isMidGame?: boolean;
}) {
  const leftSideLabel = leftSide === 'SENTE' ? '▲ 先手' : '△ 後手';
  const rightSideLabel = rightSide === 'SENTE' ? '▲ 先手' : '△ 後手';
  const [copied, setCopied] = useState(false);
  const scrollBoxRef = useRef<HTMLDivElement>(null);
  const kifuRowRefs = useRef<Map<number, HTMLElement>>(new Map());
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

  const scrollRowVertically = (
    row: HTMLElement | null,
    mode: 'center' | 'nearest',
    behavior: ScrollBehavior,
  ) => {
    const container = scrollBoxRef.current;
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
  };

  // Step 1 focus scroll: smoothly center the targeted move cell inside scrollBoxRef ONLY (never ancestor scrollLeft)
  useEffect(() => {
    if (focusedPly === null) {
      setPulsingPly(null);
      return;
    }
    const targetEl =
      kifuRowRefs.current.get(focusedPly) ??
      scrollBoxRef.current?.querySelector<HTMLElement>(
        `[data-kifu-ply="${focusedPly}"]`,
      ) ??
      null;
    scrollRowVertically(targetEl, 'center', 'smooth');
    setPulsingPly(focusedPly);
    const timer = window.setTimeout(() => {
      setPulsingPly((cur) => (cur === focusedPly ? null : cur));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [focusedPly, focusNonce]);

  useEffect(() => {
    if (focusedPly !== null) return;
    const activeEl =
      activePly !== null
        ? (kifuRowRefs.current.get(activePly) ??
          scrollBoxRef.current?.querySelector<HTMLElement>(
            `[data-kifu-ply="${activePly}"]`,
          ) ??
          null)
        : null;
    scrollRowVertically(activeEl, 'nearest', 'auto');
  }, [activePly, focusedPly]);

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
          labels.push(isOppMateCont ? '被・詰み筋継続' : '詰み筋継続');
        } else if (tag?.isHisshiContinuation) {
          const isOppHisshiCont = Boolean(
            tag.tsumeroAttacker && tag.tsumeroAttacker !== e.side,
          );
          labels.push(isOppHisshiCont ? '被・必至継続' : '必至継続');
        } else if (tag?.isCheck) {
          labels.push('王手');
        }
        const suffix = labels.length > 0 ? ` [${labels.join('・')}]` : '';
        const waivedLabel = formatWaivedResignLabel(e);
        const waived = waivedLabel ? `（${waivedLabel}）` : '';
        return `${e.moveNumber}. ${e.notation}${waived}${suffix}`;
      })
      .join('\n');
    const closingLine = resultSummary ?? closingFooterText;
    const fullText = closingLine ? `${text}\n${closingLine}` : text;
    if (navigator.clipboard) {
      navigator.clipboard
        .writeText(fullText)
        .then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        })
        .catch(() => {});
    }
  };

  const hisshiCount = hisshiPlies.length;
  const activeHisshiIdx =
    activePly !== null ? hisshiPlies.indexOf(activePly) : -1;
  const primaryHisshiPly =
    decisiveHisshiPly ?? (hisshiCount > 0 ? hisshiPlies[0] : null);
  const nextCycleHisshiPly =
    hisshiCount > 0
      ? activeHisshiIdx >= 0
        ? hisshiPlies[(activeHisshiIdx + 1) % hisshiCount]
        : hisshiPlies[0]
      : null;

  const tsumeroCount = tsumeroPlies.length;
  const activeTsumeroIdx =
    activePly !== null ? tsumeroPlies.indexOf(activePly) : -1;
  const primaryTsumeroPly =
    decisiveTsumeroPly ?? (tsumeroCount > 0 ? tsumeroPlies[0] : null);
  const nextCycleTsumeroPly =
    tsumeroCount > 0
      ? activeTsumeroIdx >= 0
        ? tsumeroPlies[(activeTsumeroIdx + 1) % tsumeroCount]
        : tsumeroPlies[0]
      : null;

  const targetMatePly =
    mateStartPly ??
    (mateJumpPlies.length > 0
      ? mateJumpPlies[mateJumpPlies.length - 1]
      : null);

  return (
    <MenuOverlay
      tone="neutral"
      zIndex={zIndex}
      layout="fill"
      backdropClassName="bg-black/80">
      <div
        className="min-h-full w-full flex flex-col items-center p-2 sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}>
        <div
          className="m-auto w-full max-w-lg max-h-[calc(100dvh-16px)] flex flex-col bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-xl shadow-2xl overflow-hidden"
          style={{fontFamily: THEME.fontUi}}
          onClick={(e) => e.stopPropagation()}>
          {/* Sticky Header + Quick-Jump Shortcut Bar */}
          <div className="shrink-0 px-3.5 sm:px-5 pt-3 sm:pt-4 pb-2.5 [@media(max-height:450px)]:py-2 border-b border-[#C7B089] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Info size={20} className="text-[#8D5B2B] shrink-0" />
                <div className="min-w-0">
                  <h2
                    className="text-base sm:text-lg font-extrabold leading-tight truncate"
                    style={{fontFamily: THEME.fontSerif}}>
                    公式棋譜（全{kifu.length}手）
                  </h2>
                  {timeControlLabel && (
                    <div className="text-xs font-bold text-[#5C3A1E] mt-0.5">
                      持ち時間：{timeControlLabel}
                    </div>
                  )}
                  {resultSummary && (
                    <div
                      data-testid="kifu-result-summary"
                      className="text-xs font-extrabold text-[#BA2B20] mt-0.5 leading-snug break-words"
                      style={{fontFamily: THEME.fontSerif}}>
                      {resultSummary}
                    </div>
                  )}
                  {onSelectPly && kifu.length > 0 && (
                    <div className="text-xs text-[#047857] font-bold mt-0.5 leading-snug">
                      {isMidGame
                        ? '手や「必至」「逃れ詰めろ」「詰めろ」「二手すき」「詰み筋」で過去局面を確認できます'
                        : '手や「必至」「逃れ詰めろ」「詰めろ」「二手すき」「詰み筋」を押すとその局面へ戻れます'}
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={onClose}
                aria-label="閉じる"
                data-testid="kifu-close-x"
                className="min-w-[44px] min-h-[44px] [@media(max-height:450px)]:min-w-[38px] [@media(max-height:450px)]:min-h-[38px] flex items-center justify-center rounded-lg bg-[#E7DAC0] hover:bg-[#D8C5A0] shrink-0 transition-colors">
                <X size={20} />
              </button>
            </div>

            {/* Fixed Turning-Point Summary Strip (勝敗の分かれ目・タップで該当手へ) powered by shared gameHighlights */}
            {highlights.length > 0 && onSelectPly && (
              <div
                data-testid="kifu-modal-highlights"
                className="w-full rounded-lg bg-[#FAF5E9] border border-[#C7B089] p-1.5 flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 px-0.5">
                  <span
                    className="text-xs font-extrabold text-[#5C3A1E]"
                    style={{fontFamily: THEME.fontSerif}}>
                    勝敗の分かれ目（タップで該当手へ）
                  </span>
                  <span className="text-[11.5px] font-bold text-[#5C4430]">
                    選択後、手を押すと盤面へ
                  </span>
                </div>
                <div className="flex flex-col gap-1 max-h-[144px] [@media(max-height:450px)]:max-h-[88px] overflow-y-auto overscroll-contain">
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
                            ? 'kifu-modal-highlight-resign'
                            : `kifu-modal-highlight-${item.ply}`
                        }
                        title={
                          item.customSummary
                            ? `${item.customSummary}${item.detail ? `（${item.detail}）` : ''} — 最終局面へ移動`
                            : `${item.ply}手目 ${item.notation}（${item.label}${item.detail ? `・${item.detail}` : ''}）を棋譜で選択`
                        }
                        className={`w-full min-h-[32px] px-2 py-1 rounded-md border flex flex-wrap items-center justify-between gap-1.5 text-left transition-colors ${
                          isFocused
                            ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-500 shadow-sm'
                            : isCurrent
                              ? 'bg-[#F7F1E3] border-[#8D5B2B] ring-1 ring-[#8D5B2B]/80'
                              : toneCls.row
                        }`}>
                        {item.customSummary ? (
                          <span
                            className="text-xs sm:text-[13px] font-extrabold text-[#1D140D] break-words min-w-0 leading-snug"
                            style={{fontFamily: THEME.fontSerif}}>
                            {item.customSummary}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11.5px] font-extrabold text-[#5C3A1E] tabular-nums whitespace-nowrap shrink-0">
                              {item.ply}手
                            </span>
                            <span
                              className="text-[12.5px] font-extrabold text-[#1D140D] truncate"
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
            )}

            {/* Quick-Jump Shortcuts in Kifu Header (shown only if no turning-point highlights exist) */}
            {highlights.length === 0 &&
              (hisshiCount > 0 || tsumeroCount > 0 || targetMatePly !== null) &&
              onSelectPly && (
                <div
                  data-testid="kifu-header-shortcuts"
                  className="flex flex-wrap items-center gap-1.5 min-w-0">
                  {hisshiCount > 0 && primaryHisshiPly !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onJumpToHisshi) {
                          onJumpToHisshi();
                        } else {
                          onSelectPly(primaryHisshiPly);
                        }
                      }}
                      title={
                        hisshiCount > 1 && nextCycleHisshiPly !== null
                          ? `必至確定局面へ戻る（全${hisshiCount}件・次は${nextCycleHisshiPly}手目）`
                          : `${primaryHisshiPly}手目の必至確定局面へ戻る`
                      }
                      data-testid="kifu-header-hisshi-button"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#9F1239] hover:bg-[#881337] border border-[#FDA4AF] text-[#FFF1F2] text-xs font-extrabold flex items-center gap-1 shadow-sm whitespace-nowrap transition-colors">
                      <span>
                        {activeHisshiIdx >= 0 && hisshiCount > 1
                          ? `必至へ ${activeHisshiIdx + 1}/${hisshiCount}`
                          : '必至へ'}
                      </span>
                      <span className="max-[400px]:hidden text-[#FFE4E6] font-bold">
                        （
                        {activeHisshiIdx >= 0 && nextCycleHisshiPly !== null
                          ? `次${nextCycleHisshiPly}手目`
                          : `${primaryHisshiPly}手目`}
                        {hisshiCount > 1 && activeHisshiIdx < 0
                          ? `・全${hisshiCount}件`
                          : ''}
                        ）
                      </span>
                    </button>
                  )}

                  {tsumeroCount > 0 && primaryTsumeroPly !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onJumpToTsumero) {
                          onJumpToTsumero();
                        } else {
                          onSelectPly(primaryTsumeroPly);
                        }
                      }}
                      title={
                        tsumeroCount > 1 && nextCycleTsumeroPly !== null
                          ? `有効な詰めろ局面へ戻る（勝敗の分岐点から遡る・全${tsumeroCount}件・次は${nextCycleTsumeroPly}手目）`
                          : `${primaryTsumeroPly}手目の有効な詰めろ局面へ戻る`
                      }
                      data-testid="kifu-header-tsumero-button"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#B45309] hover:bg-[#92400E] border border-[#FCD34D] text-[#FFFBEB] text-xs font-extrabold flex items-center gap-1 shadow-sm whitespace-nowrap transition-colors">
                      <span>
                        {activeTsumeroIdx >= 0 && tsumeroCount > 1
                          ? `詰めろへ ${activeTsumeroIdx + 1}/${tsumeroCount}`
                          : '詰めろへ'}
                      </span>
                      <span className="max-[400px]:hidden text-[#FEF3C7] font-bold">
                        （
                        {activeTsumeroIdx >= 0 && nextCycleTsumeroPly !== null
                          ? `次${nextCycleTsumeroPly}手目`
                          : `${primaryTsumeroPly}手目`}
                        {tsumeroCount > 1 && activeTsumeroIdx < 0
                          ? `・全${tsumeroCount}件`
                          : ''}
                        ）
                      </span>
                    </button>
                  )}

                  {targetMatePly !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onJumpToMate) {
                          onJumpToMate();
                        } else {
                          onSelectPly(targetMatePly);
                        }
                      }}
                      title={`${targetMatePly}手目の詰み筋局面へ戻る`}
                      data-testid="kifu-header-mate-button"
                      className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7] text-[#ECFDF5] text-xs font-extrabold flex items-center gap-1 shadow-sm whitespace-nowrap transition-colors">
                      <Sparkles size={13} className="shrink-0" />
                      <span>詰み筋へ</span>
                      <span className="max-[400px]:hidden text-[#D1FAE5] font-bold">
                        （{targetMatePly}手目）
                      </span>
                    </button>
                  )}
                </div>
              )}
          </div>

          {/* Minimal Board-Synced 2-Column Header (aligned directly to the 2 move columns; updates on 盤面反転) */}
          <div
            data-testid="kifu-modal-side-header"
            data-left-side={leftSide}
            data-right-side={rightSide}
            className="shrink-0 px-2.5 sm:px-3.5 py-1.5 border-b border-[#C7B089] bg-[#E8DEC5] grid grid-cols-2 gap-1.5 text-center">
            <span
              data-testid="kifu-modal-left-label"
              className="text-xs font-extrabold text-[#3A2C21] leading-tight whitespace-nowrap truncate"
              style={{fontFamily: THEME.fontSerif}}>
              {leftSideLabel}
            </span>
            <span
              data-testid="kifu-modal-right-label"
              className="text-xs font-extrabold text-[#3A2C21] leading-tight whitespace-nowrap truncate"
              style={{fontFamily: THEME.fontSerif}}>
              {rightSideLabel}
            </span>
          </div>

          {/* Scrollable Compact 2-Column Kifu Grid (Left/Right column order synced with board players) */}
          <div
            ref={scrollBoxRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-2.5 sm:p-3.5 bg-[#EFE5CE]">
            {kifu.length === 0 ? (
              <p className="text-sm text-[#6B5A48] text-center py-6">
                まだ着手はありません。
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 text-sm font-medium">
                {/* Ply 0 (開始局面) — Full-width top button */}
                {onSelectPly ? (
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
                    data-testid="kifu-entry-0"
                    title="開始局面（0手目）へ戻る"
                    className={`col-span-2 w-full min-h-[32px] px-3 py-1 rounded-lg border flex items-center justify-center gap-2 text-xs font-bold transition-colors ${
                      activePly === 0
                        ? 'bg-[#D97706]/20 ring-1 ring-[#8D5B2B] border-[#8D5B2B] text-[#1D140D]'
                        : 'bg-[#F7F1E3]/85 hover:bg-[#E2D3B2] border-[#C7B089] text-[#5C4430]'
                    }`}>
                    <span className="text-xs text-[#5C4430] tabular-nums">
                      0.
                    </span>
                    <span style={{fontFamily: THEME.fontSerif}}>開始局面</span>
                    {activePly === 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#E8DEC5] text-[#4A2E14] border border-[#8D5B2B]/50 text-[11px] font-extrabold leading-none whitespace-nowrap">
                        表示中
                      </span>
                    )}
                  </button>
                ) : (
                  <div
                    data-kifu-ply={0}
                    data-ply={0}
                    className="col-span-2 w-full min-h-[32px] px-3 py-1 rounded-lg border border-[#DFD2B5] bg-[#F7F1E3]/75 flex items-center justify-center gap-2 text-xs font-bold text-[#4A3828]">
                    <span className="text-xs text-[#5C4430] tabular-nums">
                      0.
                    </span>
                    <span style={{fontFamily: THEME.fontSerif}}>開始局面</span>
                  </div>
                )}

                {turnPairs.map(({turnIndex, leftEntry, rightEntry}) => {
                  const renderModalCell = (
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
                          className="min-h-[34px] rounded-lg bg-[#E8DEC5]/30 border border-dashed border-[#C7B089]/35"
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
                      !isCheckmate && !autoMate
                        ? (tag?.transition ?? null)
                        : null;
                    const isMateCont = Boolean(
                      !isCheckmate &&
                        !autoMate &&
                        !transition &&
                        tag?.isMateContinuation,
                    );
                    const isOppMateCont = Boolean(
                      isMateCont &&
                        tag?.mateAttacker &&
                        tag.mateAttacker !== entry.side,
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

                    if (onSelectPly) {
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
                          className={`min-w-0 flex flex-col justify-center rounded-lg border px-1.5 sm:px-2 py-1 min-h-[34px] overflow-hidden transition-colors ${surfaceToneClass}`}>
                          <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectPly(ply)}
                              data-kifu-ply={ply}
                              data-testid={`kifu-entry-${ply}`}
                              title={
                                isFocused
                                  ? `${ply}手目の盤面へ移動`
                                  : `${ply}手目の局面へ戻る`
                              }
                              className="flex-1 min-w-[68px] flex items-center gap-1 text-left py-0.5">
                              <span className="text-xs text-[#5C4430] shrink-0 tabular-nums font-medium">
                                {ply}.
                              </span>
                              <span
                                className={`text-[12.5px] sm:text-sm truncate ${
                                  entry.side === 'SENTE'
                                    ? 'text-[#1D140D] font-bold'
                                    : 'text-[#3F2A1A] font-bold'
                                }`}
                                style={{fontFamily: THEME.fontSerif}}>
                                {entry.notation}
                              </span>
                            </button>

                            <div className="flex flex-wrap items-center justify-end gap-0.5 min-w-0 max-w-full">
                              {isSelected && !isFocused && (
                                <span
                                  aria-label="盤面表示中"
                                  className="px-1.5 py-0.5 rounded bg-[#E8DEC5] text-[#4A2E14] border border-[#8D5B2B]/50 text-[11px] font-extrabold leading-none whitespace-nowrap shrink-0">
                                  表示
                                </span>
                              )}
                              {(() => {
                                const waivedLabel =
                                  formatWaivedResignLabel(entry);
                                if (!waivedLabel) return null;
                                return (
                                  <span
                                    data-testid={`kifu-waived-resign-${ply}`}
                                    className="px-1.5 py-0.5 rounded bg-amber-100/95 text-[#78350F] border border-[#D97706]/50 text-[11px] font-bold leading-none whitespace-nowrap shrink-0">
                                    （{waivedLabel}）
                                  </span>
                                );
                              })()}
                              {isCheckmate ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPly(ply)}
                                  title={`${ply}手目の詰み（終局）局面へ戻る`}
                                  data-testid={`kifu-mate-btn-${ply}`}
                                  className="min-h-[24px] px-1.5 py-0.5 rounded bg-[#BA2B20] hover:bg-[#9E2219] border border-[#FCA5A5] text-[#FFFBEB] text-[11.5px] font-extrabold leading-none whitespace-nowrap shrink-0 shadow-sm transition-colors">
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
                                  data-testid={`kifu-autonomous-mate-btn-${ply}`}
                                  className="min-h-[24px] px-1.5 py-0.5 rounded bg-gradient-to-r from-[#B45309] via-[#BA2B20] to-[#D97706] hover:from-[#92400E] hover:to-[#B45309] border border-[#FDE047] text-[#FEF9C3] text-[11.5px] font-extrabold leading-none whitespace-nowrap shrink-0 shadow-sm transition-colors">
                                  {autoMate.kind === 'shorter_mate'
                                    ? '最短詰み'
                                    : '読み切り'}
                                </button>
                              ) : transition ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPly(ply)}
                                  title={transition.tooltip}
                                  data-testid={`kifu-transition-btn-${ply}`}
                                  data-transition-kind={transition.kind}
                                  data-transition-tier={transition.tier}
                                  data-opponent-threat={
                                    transition.isOpponentThreat
                                      ? 'true'
                                      : 'false'
                                  }
                                  data-also-escaped-check={
                                    transition.alsoEscapedCheck
                                      ? 'true'
                                      : 'false'
                                  }
                                  className={`min-h-[24px] max-w-full px-1.5 py-0.5 rounded border text-[11.5px] font-extrabold leading-none break-words text-left shadow-sm transition-colors ${getKifuTransitionBadgeClass(transition.kind, transition.tier, transition.isOpponentThreat, transition.alsoEscapedCheck)}`}>
                                  {transition.label}
                                </button>
                              ) : isMateCont ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPly(ply)}
                                  title={
                                    isOppMateCont
                                      ? tag?.matePlies
                                        ? `${ply}手目：被・詰み筋継続（相手の詰み筋・残り${tag.matePlies}手詰）`
                                        : `${ply}手目：被・詰み筋継続（相手の詰み筋が継続中）`
                                      : tag?.matePlies
                                        ? `${ply}手目：詰み筋継続（残り${tag.matePlies}手詰）`
                                        : `${ply}手目：詰み筋継続`
                                  }
                                  data-testid={`kifu-mate-cont-btn-${ply}`}
                                  data-opponent-threat={
                                    isOppMateCont ? 'true' : 'false'
                                  }
                                  className={`min-h-[24px] max-w-full px-1.5 py-0.5 rounded border text-[11.5px] font-bold leading-none break-words text-left transition-colors ${
                                    isOppMateCont
                                      ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                                      : 'bg-[#ECFDF5] hover:bg-[#D1FAE5] border-[#6EE7B7] text-[#065F46]'
                                  }`}>
                                  {isOppMateCont ? '被・詰み筋継続' : '詰み筋継続'}
                                </button>
                              ) : isHisshiCont ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPly(ply)}
                                  title={
                                    isOppHisshiCont
                                      ? tag?.hisshiStartPly
                                        ? `${ply}手目：被・必至継続（${tag.hisshiStartPly}手目で成立した相手の必至が継続中）`
                                        : `${ply}手目：被・必至継続（相手の必至が継続中）`
                                      : tag?.hisshiStartPly
                                        ? `${ply}手目：必至継続（${tag.hisshiStartPly}手目で成立した必至が継続中）`
                                        : `${ply}手目：必至継続（王手回避後も必至が継続中）`
                                  }
                                  data-testid={`kifu-hisshi-cont-btn-${ply}`}
                                  data-opponent-threat={
                                    isOppHisshiCont ? 'true' : 'false'
                                  }
                                  className={`min-h-[24px] max-w-full px-1.5 py-0.5 rounded border text-[11.5px] font-bold leading-none break-words text-left transition-colors ${
                                    isOppHisshiCont
                                      ? 'bg-[#FFF1F2] hover:bg-[#FFE4E6] border-[#FDA4AF] text-[#9F1239]'
                                      : 'bg-[#EDE9FE] hover:bg-[#DDD6FE] border-[#C4B5FD] text-[#5B21B6]'
                                  }`}>
                                  {isOppHisshiCont ? '被・必至継続' : '必至継続'}
                                </button>
                              ) : isCheckOnly ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectPly(ply)}
                                  title={
                                    tag?.isDelayingCheck
                                      ? `${ply}手目：延命の王手（相手の必至は継続中）`
                                      : `${ply}手目の王手局面へ戻る`
                                  }
                                  data-testid={`kifu-check-btn-${ply}`}
                                  className={`min-h-[24px] px-1.5 py-0.5 rounded border text-[11.5px] font-bold leading-none whitespace-nowrap shrink-0 transition-colors ${
                                    tag?.isDelayingCheck
                                      ? 'bg-[#FEF2F2] hover:bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                                      : 'bg-[#BA2B20]/15 hover:bg-[#BA2B20]/25 border-[#BA2B20]/45 text-[#991B1B]'
                                  }`}>
                                  王手
                                </button>
                              ) : null}
                            </div>
                          </div>

                          {/* Step 2 Action Cue Badge when focused from 勝敗の分かれ目 */}
                          {isFocused && (
                            <button
                              type="button"
                              onClick={() => onSelectPly(ply)}
                              data-testid={`kifu-modal-focus-cue-${ply}`}
                              className="mt-1 pt-1 border-t border-amber-400/70 w-full flex items-center justify-between gap-1 text-left">
                              <span className="text-[11.5px] font-extrabold text-[#92400E] truncate">
                                {isSelected ? '表示中' : '選択中'}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-[#B45309] hover:bg-[#92400E] border border-[#FDE68A] text-[#FFFBEB] text-[11.5px] font-extrabold leading-none whitespace-nowrap shrink-0 shadow-sm">
                                盤面へ →
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={ply}
                        data-kifu-ply={ply}
                        data-ply={ply}
                        data-side={entry.side}
                        data-col={colPosition}
                        className={`min-w-0 flex flex-wrap items-center gap-1 rounded-lg border px-2 py-1 min-h-[34px] ${surfaceToneClass}`}>
                        <span className="text-xs text-[#5C4430] shrink-0 tabular-nums font-medium">
                          {ply}.
                        </span>
                        <span
                          className={`text-[12.5px] sm:text-sm truncate ${
                            entry.side === 'SENTE'
                              ? 'text-[#1D140D] font-bold'
                              : 'text-[#3F2A1A] font-bold'
                          }`}
                          style={{fontFamily: THEME.fontSerif}}>
                          {entry.notation}
                        </span>
                        {(() => {
                          const waivedLabel = formatWaivedResignLabel(entry);
                          if (!waivedLabel) return null;
                          return (
                            <span className="text-[11px] font-bold text-[#78350F] whitespace-nowrap">
                              （{waivedLabel}）
                            </span>
                          );
                        })()}
                      </div>
                    );
                  };

                  return (
                    <React.Fragment key={turnIndex}>
                      {renderModalCell(leftEntry, 'left', `${turnIndex}-l`)}
                      {renderModalCell(rightEntry, 'right', `${turnIndex}-r`)}
                    </React.Fragment>
                  );
                })}

                {closingFooterText && (
                  <div
                    data-testid="kifu-modal-closing-footer"
                    className="col-span-2 w-full px-2.5 py-1.5 rounded-lg border border-[#D97706]/60 bg-amber-50/95 text-center text-xs font-extrabold text-[#78350F] leading-snug"
                    style={{fontFamily: THEME.fontSerif}}>
                    {closingFooterText}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="shrink-0 px-3.5 sm:px-5 py-2.5 [@media(max-height:450px)]:py-2 border-t border-[#C7B089] bg-[#F7F1E3] grid grid-cols-2 gap-2">
            <button
              onClick={handleCopy}
              disabled={kifu.length === 0}
              className="min-h-[44px] [@media(max-height:450px)]:min-h-[38px] rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] disabled:opacity-50 border border-[#C7B089] text-[#1D140D] font-bold text-sm flex items-center justify-center gap-1.5">
              <Sparkles size={16} />
              {copied ? 'コピー済' : '棋譜コピー'}
            </button>
            <button
              onClick={onClose}
              autoFocus
              className="min-h-[44px] [@media(max-height:450px)]:min-h-[38px] rounded-xl bg-[#8D5B2B] hover:bg-[#744820] text-[#FFFBEB] font-bold text-sm">
              閉じる
            </button>
          </div>
        </div>
      </div>
    </MenuOverlay>
  );
}

function renderSafetyBadge(safety?: DefenseSafetyKind | null) {
  if (!safety) return null;
  if (safety === 'tsumero_nogare') {
    return (
      <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#B45309] text-[#FEF9C3] border border-[#FEF08A] text-[11.5px] font-extrabold leading-none">
        ★ 逆転の攻防（防げる）
      </span>
    );
  }
  if (safety === 'safe') {
    return (
      <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#059669] text-[#ECFDF5] border border-[#A7F3D0] text-[11.5px] font-extrabold leading-none">
        ○ 防げる手
      </span>
    );
  }
  return (
    <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#B91C1C] text-[#FEF2F2] border border-[#FECACA] text-[11.5px] font-extrabold leading-none">
      × 次で詰む手
    </span>
  );
}

export function PromotionModal({
  pieceType,
  onChoose,
  promoteSafety,
  unpromoteSafety,
}: {
  pieceType: BasePieceType;
  onChoose: (promote: boolean) => void;
  promoteSafety?: DefenseSafetyKind | null;
  unpromoteSafety?: DefenseSafetyKind | null;
}) {
  const info = PIECE_KANJI[pieceType];
  return (
    <MenuOverlay
      tone="neutral"
      zIndex={50}
      backdropClassName="bg-black/60">
      <div
        className="w-full max-w-xs bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] rounded-xl p-4 shadow-2xl flex flex-col items-center gap-3"
        style={{fontFamily: THEME.fontUi}}>
        <h2
          className="text-lg font-extrabold text-center"
          style={{fontFamily: THEME.fontSerif}}>
          成りますか？
        </h2>
        <div className="w-full grid grid-cols-2 gap-3">
          <button
            onClick={() => onChoose(true)}
            autoFocus
            className="min-h-[88px] py-2 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border-2 border-[#BA2B20] flex flex-col items-center justify-center gap-1 shadow transition-transform active:scale-95">
            <span
              className="text-3xl font-black text-[#BA2B20]"
              style={{fontFamily: THEME.fontSerif}}>
              {info.promoted}
            </span>
            <span className="text-xs font-bold text-[#BA2B20]">
              成る（{info.promotedName}）
            </span>
            {renderSafetyBadge(promoteSafety)}
          </button>
          <button
            onClick={() => onChoose(false)}
            className="min-h-[88px] py-2 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border-2 border-[#8D5B2B] flex flex-col items-center justify-center gap-1 shadow transition-transform active:scale-95">
            <span
              className="text-3xl font-black text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              {info.unpromoted}
            </span>
            <span className="text-xs font-bold text-[#3A2C21]">
              成らず（{info.name}）
            </span>
            {renderSafetyBadge(unpromoteSafety)}
          </button>
        </div>
      </div>
    </MenuOverlay>
  );
}
