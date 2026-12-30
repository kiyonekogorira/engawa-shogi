/**
 * Structured Piece-Maxim & Cooperation Dictionary (Single Source of Truth).
 *
 * Used by:
 * - `shogiAI.ts` (`generateAutonomousPieceProposals` tags matched maxim IDs & Japanese titles)
 * - Phase 2 beginner guide / "駒の知恵帳" & customization UI (zero drift)
 *
 * Rules:
 * - ASCII identifiers, idiomatic Japanese (`ja`) display text.
 * - ZERO numeric evaluation scores in player-facing fields (`titleJa`, `shortRuleJa`).
 */

export type MaximPieceGroup =
  | 'PAWN'
  | 'LANCE'
  | 'KNIGHT'
  | 'SILVER'
  | 'GOLD'
  | 'BISHOP'
  | 'ROOK'
  | 'KING'
  | 'DROP';

export type PieceMaximGroup = MaximPieceGroup;

export type MaximRole = 'attack' | 'defense' | 'link' | 'risk';

export type PieceMaximRole = MaximRole;

export type MaximPhase = 'opening' | 'midgame' | 'endgame' | 'all';

export type PieceMaximPhase = MaximPhase;

export type MaximWeight = 'low' | 'normal' | 'high';

export interface PieceMaximEntry {
  id: string;
  pieceGroup: MaximPieceGroup;
  role: MaximRole;
  titleJa: string;
  shortRuleJa: string;
  phase: MaximPhase;
  defaultWeight: MaximWeight;
  enabledByDefault: true;
}

export interface PieceMaximOverride {
  enabled?: boolean;
  weight?: MaximWeight;
  customNoteJa?: string;
}

export interface CustomPieceMaximEntry {
  id: string;
  pieceGroup: MaximPieceGroup;
  role: MaximRole;
  phase: MaximPhase;
  /** Must reference an existing built-in maxim `id` from `PIECE_MAXIMS` so every custom entry maps to real AI logic. */
  baseConditionId: string;
  titleJa: string;
  shortRuleJa: string;
  weight: MaximWeight;
  enabled: boolean;
}

export interface PieceMaximConfig {
  overrides: Record<string, PieceMaximOverride>;
  customEntries: CustomPieceMaximEntry[];
}

export const STORAGE_KEY_PIECE_MAXIMS = 'engawa_shogi_piece_maxims_v1';

export const MAXIM_CUSTOM_TITLE_MAX_LEN = 24;
export const MAXIM_CUSTOM_NOTE_MAX_LEN = 160;

export const MAXIM_WEIGHT_ORDER: readonly MaximWeight[] = [
  'low',
  'normal',
  'high',
];

export const MAXIM_WEIGHT_LABELS_JA: Readonly<Record<MaximWeight, string>> = {
  low: '弱',
  normal: '標準',
  high: '強',
};

export const MAXIM_PIECE_GROUP_ORDER: readonly MaximPieceGroup[] = [
  'PAWN',
  'LANCE',
  'KNIGHT',
  'SILVER',
  'GOLD',
  'BISHOP',
  'ROOK',
  'KING',
  'DROP',
];

export const MAXIM_PIECE_GROUP_LABELS_JA: Readonly<
  Record<MaximPieceGroup, string>
> = {
  PAWN: '歩',
  LANCE: '香',
  KNIGHT: '桂',
  SILVER: '銀',
  GOLD: '金',
  BISHOP: '角・馬',
  ROOK: '飛・龍',
  KING: '玉',
  DROP: '持ち駒',
};

export const MAXIM_ROLE_ORDER: readonly MaximRole[] = [
  'attack',
  'defense',
  'link',
  'risk',
];

export const MAXIM_ROLE_LABELS_JA: Readonly<Record<MaximRole, string>> = {
  attack: '攻め',
  defense: '守り',
  link: '連携',
  risk: '注意',
};

export const MAXIM_PHASE_ORDER: readonly MaximPhase[] = [
  'opening',
  'midgame',
  'endgame',
  'all',
];

export const MAXIM_PHASE_LABELS_JA: Readonly<Record<MaximPhase, string>> = {
  opening: '序盤',
  midgame: '中盤',
  endgame: '終盤',
  all: '全局面',
};

export const PIECE_MAXIMS: readonly PieceMaximEntry[] = [
  // 1. 歩 (PAWN / TOKIN)
  {
    id: 'pawn_tataki_tsugi',
    pieceGroup: 'PAWN',
    role: 'attack',
    titleJa: '叩き・継ぎ歩',
    shortRuleJa:
      '相手の守り駒の頭や横に歩を打ち・突き、連携を乱して突破口を作ります。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'pawn_rook_file_break',
    pieceGroup: 'PAWN',
    role: 'attack',
    titleJa: '飛車筋こじ開け',
    shortRuleJa:
      '自飛車の前にある歩を交換して筋を通し、敵陣突破の道を開きます。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'pawn_edge_reason',
    pieceGroup: 'PAWN',
    role: 'link',
    titleJa: '根拠ある端歩',
    shortRuleJa:
      '相手の端歩への応答や玉の懐づくり・端攻めの準備がある時に端歩を突きます。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'pawn_tarefu',
    pieceGroup: 'PAWN',
    role: 'attack',
    titleJa: '垂れ歩の拠点',
    shortRuleJa:
      '敵陣の一段手前に安全な歩を残し、次にと金を作って迫る足場にします。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'pawn_sokofu_restraint',
    pieceGroup: 'PAWN',
    role: 'defense',
    titleJa: '底歩と無駄打ち抑制',
    shortRuleJa:
      '最下段の歩は敵の飛車・龍・香の縦攻めや王手筋を止める根拠がある時に打ちます。',
    phase: 'all',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },

  // 2. 香 (LANCE)
  {
    id: 'lance_anaguma_corner',
    pieceGroup: 'LANCE',
    role: 'defense',
    titleJa: '穴熊の端守り',
    shortRuleJa:
      '穴熊で玉を隅へ潜らせるため、端の香車を一段上げて堅い囲いの懐を作ります。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'lance_blocked_purpose',
    pieceGroup: 'LANCE',
    role: 'risk',
    titleJa: '筋詰まりの香抑止',
    shortRuleJa:
      '味方の歩に塞がれたままの端香は目的なく上げず、囲いや攻撃の根拠がある時まで温存します。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'lance_rook_support',
    pieceGroup: 'LANCE',
    role: 'link',
    titleJa: '自飛車の筋援護',
    shortRuleJa:
      '開通した端筋や敵陣を攻める味方飛車の後ろから、香車で直線圧力を支えます。',
    phase: 'midgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },

  // 3. 桂 (KNIGHT)
  {
    id: 'knight_high_jump_prey',
    pieceGroup: 'KNIGHT',
    role: 'risk',
    titleJa: '高跳びの餌食回避',
    shortRuleJa:
      '桂馬は後ろへ戻れないため、前方を塞がれて歩の餌食になりやすい高跳びを警戒します。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'knight_edge_purpose',
    pieceGroup: 'KNIGHT',
    role: 'attack',
    titleJa: '根拠ある端桂',
    shortRuleJa:
      '相手玉への迫りや飛車・銀との連動、危機回避の目的がある時に端桂を活用します。',
    phase: 'midgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'knight_fork_fundoshi',
    pieceGroup: 'KNIGHT',
    role: 'attack',
    titleJa: '両取り・ふんどしの桂',
    shortRuleJa:
      '桂馬特有の跳躍を生かし、玉や大駒・金銀を同時に狙う鋭い両取りを決めます。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'knight_block_bishop_warn',
    pieceGroup: 'KNIGHT',
    role: 'risk',
    titleJa: '初期角の道塞ぎ警戒',
    shortRuleJa:
      '序盤に初期位置の角の斜線を塞ぐ桂跳ねは、明確な攻防の狙いがあるか確かめます。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },

  // 4. 銀 (SILVER)
  {
    id: 'silver_wariuchi_fork',
    pieceGroup: 'SILVER',
    role: 'attack',
    titleJa: '割り打ちの銀',
    shortRuleJa:
      '敵の金銀や大駒の斜め後ろへ銀を打ち込み、同時に二枚を狙う基本手筋です。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'silver_advance_pressure',
    pieceGroup: 'SILVER',
    role: 'attack',
    titleJa: '棒銀・前進圧力',
    shortRuleJa:
      '飛車や味方と連携して銀を前線へ押し出し、敵陣の受けを崩して突破を図ります。',
    phase: 'midgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'silver_rank1_promote',
    pieceGroup: 'SILVER',
    role: 'attack',
    titleJa: '敵陣一段目の成銀',
    shortRuleJa:
      '敵陣一段目に入った銀は前進できないため、特別な理由がない限り成って活用します。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'silver_wall_restraint',
    pieceGroup: 'SILVER',
    role: 'risk',
    titleJa: '壁銀の抑止',
    shortRuleJa:
      '自玉の横や斜め後ろを塞いで退路を狭める壁銀の形をなるべく避けます。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'silver_keystone_hold',
    pieceGroup: 'SILVER',
    role: 'defense',
    titleJa: '囲いの要を保持',
    shortRuleJa:
      '囲いの要となる守り銀は、危機回避や決戦の根拠がない限り簡単に動かしません。',
    phase: 'opening',
    defaultWeight: 'high',
    enabledByDefault: true,
  },

  // 5. 金 (GOLD & promoted minors)
  {
    id: 'gold_castle_linkage',
    pieceGroup: 'GOLD',
    role: 'link',
    titleJa: '金銀の連結',
    shortRuleJa:
      '囲いの金銀は横連結を最も強く、次いで縦・斜め連結で隙間なく結びます。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'gold_no_floating',
    pieceGroup: 'GOLD',
    role: 'risk',
    titleJa: '浮き金銀の抑止',
    shortRuleJa:
      '味方の紐が外れて孤立した金銀は狙われやすいため、支え合いを保ちます。',
    phase: 'all',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'gold_no_wall_edge',
    pieceGroup: 'GOLD',
    role: 'risk',
    titleJa: '壁際の金抑止',
    shortRuleJa:
      '囲いや迫る脅威に無関係な端・壁際への金引きは働きが落ちるため控えます。',
    phase: 'opening',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'gold_tokin_exchange_rule',
    pieceGroup: 'GOLD',
    role: 'risk',
    titleJa: '金銀とと金の直交換規律',
    shortRuleJa:
      '手駒に戻した時の価値差が大きいため、急場の守り以外は金銀とと金の直交換を慎重に避けます。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'gold_hand_conservation',
    pieceGroup: 'GOLD',
    role: 'defense',
    titleJa: '持ち駒の温存',
    shortRuleJa:
      '金銀の持ち駒は玉への迫り・両取り・要所の受けなど明確な目的がある時に打ちます。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },

  // 6. 角・馬 (BISHOP / HORSE)
  {
    id: 'bishop_long_diagonal',
    pieceGroup: 'BISHOP',
    role: 'attack',
    titleJa: '長大斜線・遠見の角',
    shortRuleJa:
      '遠くまで届く斜線を生かし、相手玉の急所や敵大駒を離れた位置から睨みます。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'bishop_edge_trap_warn',
    pieceGroup: 'BISHOP',
    role: 'risk',
    titleJa: '端角閉じ込め警告',
    shortRuleJa:
      '端へ出た角は味方駒や敵のと金に斜線を塞がれやすいため退路を確保します。',
    phase: 'midgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
  {
    id: 'bishop_defensive_horse',
    pieceGroup: 'BISHOP',
    role: 'defense',
    titleJa: '自陣馬の攻防兼備',
    shortRuleJa:
      '自陣に引き付けた馬は玉の周りの守りと敵陣への長い利きを同時に担います。',
    phase: 'endgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },

  // 7. 飛・龍 (ROOK / DRAGON)
  {
    id: 'rook_open_file_push',
    pieceGroup: 'ROOK',
    role: 'attack',
    titleJa: '開通筋・空き段進出',
    shortRuleJa:
      '開通筋や半開通筋に飛車を据え、敵陣や空き段へ侵入して龍を目指します。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'rook_trap_enemy_major',
    pieceGroup: 'ROOK',
    role: 'attack',
    titleJa: '敵大駒の退路封鎖',
    shortRuleJa:
      '敵の飛車・角・龍・馬の逃げ道を狭めて働きを封じ、盤上の主導権を握ります。',
    phase: 'midgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'rook_lateral_no_shuffle',
    pieceGroup: 'ROOK',
    role: 'link',
    titleJa: '横利き活用・往復抑止',
    shortRuleJa:
      '飛車は横利きを生かしてさばき、閉じられた筋での無目的な往復を控えます。',
    phase: 'midgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },

  // 8. 玉 (KING)
  {
    id: 'king_early_escape_safety',
    pieceGroup: 'KING',
    role: 'defense',
    titleJa: '早逃げ・囲い安全度',
    shortRuleJa:
      '危機が迫ったら広い方へ早逃げし、平時は囲いの厚みを保って安全を守ります。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'king_upper_lid',
    pieceGroup: 'KING',
    role: 'attack',
    titleJa: '上部封鎖（上蓋）',
    shortRuleJa:
      '相手玉の上部三マスの退路を抑え、下段へ落として寄せやすくします。',
    phase: 'endgame',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'king_nyugyoku_approach',
    pieceGroup: 'KING',
    role: 'attack',
    titleJa: '入玉接近の推進',
    shortRuleJa:
      '自玉が敵陣に近づいた時は、入玉宣言に必要な駒数と点数を意識して前進します。',
    phase: 'endgame',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },

  // 9. 持ち駒 (DROP)
  {
    id: 'drop_fork_tesuji',
    pieceGroup: 'DROP',
    role: 'attack',
    titleJa: '両取り・手筋打ち',
    shortRuleJa:
      '持ち駒は玉や大駒・金銀を同時に狙う急所へ打って効率よく活用します。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'drop_line_block',
    pieceGroup: 'DROP',
    role: 'defense',
    titleJa: '遮断合駒・ライン止め',
    shortRuleJa:
      '敵の飛車・龍・角・馬・香の直線を遮断して、自玉や重要な駒を守ります。',
    phase: 'all',
    defaultWeight: 'high',
    enabledByDefault: true,
  },
  {
    id: 'drop_no_waste',
    pieceGroup: 'DROP',
    role: 'risk',
    titleJa: '無駄打ち抑制',
    shortRuleJa:
      '両玉から遠く目的のない場所への駒打ちを控え、勝負所まで持ち駒を温存します。',
    phase: 'all',
    defaultWeight: 'normal',
    enabledByDefault: true,
  },
] as const;

export const PIECE_MAXIM_BY_ID: Readonly<Record<string, PieceMaximEntry>> =
  Object.fromEntries(PIECE_MAXIMS.map((entry) => [entry.id, entry]));

export function getPieceMaxim(id: string): PieceMaximEntry | undefined {
  return PIECE_MAXIM_BY_ID[id];
}

export function getPieceMaximsByGroup(
  group: MaximPieceGroup,
): PieceMaximEntry[] {
  return PIECE_MAXIMS.filter((entry) => entry.pieceGroup === group);
}

export function getPieceMaximsByIds(ids: readonly string[]): PieceMaximEntry[] {
  const out: PieceMaximEntry[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (seen.has(id)) continue;
    const found = PIECE_MAXIM_BY_ID[id];
    if (found) {
      seen.add(id);
      out.push(found);
    }
  }
  return out;
}

export function createDefaultPieceMaximConfig(): PieceMaximConfig {
  return {overrides: {}, customEntries: []};
}

export function isMaximWeight(value: unknown): value is MaximWeight {
  return value === 'low' || value === 'normal' || value === 'high';
}

export function isMaximPieceGroup(value: unknown): value is MaximPieceGroup {
  return (
    value === 'PAWN' ||
    value === 'LANCE' ||
    value === 'KNIGHT' ||
    value === 'SILVER' ||
    value === 'GOLD' ||
    value === 'BISHOP' ||
    value === 'ROOK' ||
    value === 'KING' ||
    value === 'DROP'
  );
}

export function isMaximRole(value: unknown): value is MaximRole {
  return (
    value === 'attack' ||
    value === 'defense' ||
    value === 'link' ||
    value === 'risk'
  );
}

export function isMaximPhase(value: unknown): value is MaximPhase {
  return (
    value === 'opening' ||
    value === 'midgame' ||
    value === 'endgame' ||
    value === 'all'
  );
}

export function getMaximWeightMultiplier(weight: MaximWeight): number {
  if (weight === 'low') return 0.5;
  if (weight === 'high') return 1.45;
  return 1.0;
}

export function isCustomPieceMaximEntry(
  entry: PieceMaximEntry | CustomPieceMaximEntry,
): entry is CustomPieceMaximEntry {
  return 'baseConditionId' in entry;
}

function clampTrimText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizePieceMaximConfig(raw: unknown): PieceMaximConfig {
  if (!raw || typeof raw !== 'object') {
    return createDefaultPieceMaximConfig();
  }
  const obj = raw as {overrides?: unknown; customEntries?: unknown};
  const overrides: Record<string, PieceMaximOverride> = {};

  if (obj.overrides && typeof obj.overrides === 'object') {
    for (const [id, val] of Object.entries(
      obj.overrides as Record<string, unknown>,
    )) {
      if (!PIECE_MAXIM_BY_ID[id] || !val || typeof val !== 'object') continue;
      const o = val as Record<string, unknown>;
      const clean: PieceMaximOverride = {};
      if (typeof o.enabled === 'boolean') {
        clean.enabled = o.enabled;
      }
      if (isMaximWeight(o.weight)) {
        clean.weight = o.weight;
      }
      if (typeof o.customNoteJa === 'string') {
        const note = clampTrimText(o.customNoteJa, MAXIM_CUSTOM_NOTE_MAX_LEN);
        if (note.length > 0 && note !== PIECE_MAXIM_BY_ID[id].shortRuleJa) {
          clean.customNoteJa = note;
        }
      }
      if (
        clean.enabled !== undefined ||
        clean.weight !== undefined ||
        clean.customNoteJa !== undefined
      ) {
        overrides[id] = clean;
      }
    }
  }

  const customEntries: CustomPieceMaximEntry[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(obj.customEntries)) {
    for (let i = 0; i < obj.customEntries.length; i++) {
      const item = obj.customEntries[i];
      if (!item || typeof item !== 'object') continue;
      const c = item as Record<string, unknown>;
      const baseConditionId =
        typeof c.baseConditionId === 'string' ? c.baseConditionId : '';
      const baseEntry = PIECE_MAXIM_BY_ID[baseConditionId];
      if (!baseEntry) continue;

      const rawId = typeof c.id === 'string' ? c.id.trim() : '';
      if (!rawId || seenIds.has(rawId) || PIECE_MAXIM_BY_ID[rawId]) continue;

      const titleJa = clampTrimText(c.titleJa, MAXIM_CUSTOM_TITLE_MAX_LEN);
      const shortRuleJa = clampTrimText(
        c.shortRuleJa,
        MAXIM_CUSTOM_NOTE_MAX_LEN,
      );
      if (!titleJa || !shortRuleJa) continue;

      seenIds.add(rawId);
      customEntries.push({
        id: rawId,
        pieceGroup: isMaximPieceGroup(c.pieceGroup)
          ? c.pieceGroup
          : baseEntry.pieceGroup,
        role: isMaximRole(c.role) ? c.role : baseEntry.role,
        phase: isMaximPhase(c.phase) ? c.phase : baseEntry.phase,
        baseConditionId,
        titleJa,
        shortRuleJa,
        weight: isMaximWeight(c.weight) ? c.weight : 'normal',
        enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
      });
    }
  }

  return {overrides, customEntries};
}

export function loadPieceMaximConfig(): PieceMaximConfig {
  try {
    if (typeof localStorage === 'undefined') {
      return createDefaultPieceMaximConfig();
    }
    const raw = localStorage.getItem(STORAGE_KEY_PIECE_MAXIMS);
    if (!raw) return createDefaultPieceMaximConfig();
    return sanitizePieceMaximConfig(JSON.parse(raw));
  } catch {
    return createDefaultPieceMaximConfig();
  }
}

export function savePieceMaximConfig(config: PieceMaximConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const clean = sanitizePieceMaximConfig(config);
    localStorage.setItem(STORAGE_KEY_PIECE_MAXIMS, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}

export function createCustomMaximId(): string {
  const rand = Math.floor(Math.random() * 1e6).toString(36);
  return `custom_${Date.now().toString(36)}_${rand}`;
}

export function resolveMaximEnabled(
  entry: PieceMaximEntry | CustomPieceMaximEntry,
  config?: PieceMaximConfig | null,
): boolean {
  if (isCustomPieceMaximEntry(entry)) {
    return entry.enabled;
  }
  const ov = config?.overrides?.[entry.id];
  return ov?.enabled !== undefined ? ov.enabled : entry.enabledByDefault;
}

export function resolveMaximWeight(
  entry: PieceMaximEntry | CustomPieceMaximEntry,
  config?: PieceMaximConfig | null,
): MaximWeight {
  if (isCustomPieceMaximEntry(entry)) {
    return entry.weight;
  }
  const ov = config?.overrides?.[entry.id];
  return ov?.weight !== undefined ? ov.weight : entry.defaultWeight;
}

export function resolveMaximNoteJa(
  entry: PieceMaximEntry | CustomPieceMaximEntry,
  config?: PieceMaximConfig | null,
): string {
  if (isCustomPieceMaximEntry(entry)) {
    return entry.shortRuleJa;
  }
  const customNote = config?.overrides?.[entry.id]?.customNoteJa?.trim();
  return customNote && customNote.length > 0 ? customNote : entry.shortRuleJa;
}

export function isBuiltInMaximModified(
  entry: PieceMaximEntry,
  config?: PieceMaximConfig | null,
): boolean {
  const ov = config?.overrides?.[entry.id];
  if (!ov) return false;
  const enabledChanged =
    ov.enabled !== undefined && ov.enabled !== entry.enabledByDefault;
  const weightChanged =
    ov.weight !== undefined && ov.weight !== entry.defaultWeight;
  const noteChanged =
    typeof ov.customNoteJa === 'string' &&
    ov.customNoteJa.trim().length > 0 &&
    ov.customNoteJa.trim() !== entry.shortRuleJa;
  return enabledChanged || weightChanged || noteChanged;
}

export function countActiveMaxims(config?: PieceMaximConfig | null): {
  active: number;
  total: number;
  builtInActive: number;
  builtInTotal: number;
  customActive: number;
  customTotal: number;
} {
  let builtInActive = 0;
  for (let i = 0; i < PIECE_MAXIMS.length; i++) {
    if (resolveMaximEnabled(PIECE_MAXIMS[i], config)) {
      builtInActive += 1;
    }
  }
  const customEntries = config?.customEntries ?? [];
  let customActive = 0;
  for (let i = 0; i < customEntries.length; i++) {
    if (customEntries[i].enabled) {
      customActive += 1;
    }
  }
  return {
    active: builtInActive + customActive,
    total: PIECE_MAXIMS.length + customEntries.length,
    builtInActive,
    builtInTotal: PIECE_MAXIMS.length,
    customActive,
    customTotal: customEntries.length,
  };
}

export interface MaximEffectivenessResult {
  activeEntryIds: string[];
  activeTitlesJa: string[];
  activeCount: number;
  /** 有効な肯定系（攻め・守り・連携）格言の数 */
  activePositiveCount: number;
  /** 有効な注意（risk）系格言の数 */
  activeRiskCount: number;
  totalMatchedCount: number;
  hasAnyEnabled: boolean;
  allDisabledByUser: boolean;
  weightMultiplier: number;
  /** 有効な注意（risk）系格言の重み倍率平均（一致・有効が無ければ 0） */
  riskWeightMultiplier: number;
}

/**
 * 一致した組み込み格言およびそれに紐づくユーザー追加カスタム格言について、
 * 肯定系（攻め・守り・連携）と注意（risk）系を分離して有効度・重み倍率を解決する。
 */
export function resolveMaximConditionEffectiveness(
  matchedIds: readonly string[],
  config?: PieceMaximConfig | null,
): MaximEffectivenessResult {
  const uniqueBuiltInIds: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < matchedIds.length; i++) {
    const id = matchedIds[i];
    if (!seen.has(id) && PIECE_MAXIM_BY_ID[id]) {
      seen.add(id);
      uniqueBuiltInIds.push(id);
    }
  }

  if (uniqueBuiltInIds.length === 0) {
    return {
      activeEntryIds: [],
      activeTitlesJa: [],
      activeCount: 0,
      activePositiveCount: 0,
      activeRiskCount: 0,
      totalMatchedCount: 0,
      hasAnyEnabled: false,
      allDisabledByUser: false,
      weightMultiplier: 1.0,
      riskWeightMultiplier: 0,
    };
  }

  const activeEntryIds: string[] = [];
  const activeTitlesJa: string[] = [];
  let posMulSum = 0;
  let riskMulSum = 0;
  let activePositiveCount = 0;
  let activeRiskCount = 0;
  let totalPosMatchedCount = 0;
  let totalMatchedCount = 0;
  const customEntries = config?.customEntries ?? [];

  for (let i = 0; i < uniqueBuiltInIds.length; i++) {
    const baseId = uniqueBuiltInIds[i];
    const baseEntry = PIECE_MAXIM_BY_ID[baseId];
    if (!baseEntry) continue;

    totalMatchedCount += 1;
    const isBaseRisk = baseEntry.role === 'risk';
    if (!isBaseRisk) {
      totalPosMatchedCount += 1;
    }
    if (resolveMaximEnabled(baseEntry, config)) {
      activeEntryIds.push(baseEntry.id);
      activeTitlesJa.push(baseEntry.titleJa);
      const mul = getMaximWeightMultiplier(
        resolveMaximWeight(baseEntry, config),
      );
      if (isBaseRisk) {
        activeRiskCount += 1;
        riskMulSum += mul;
      } else {
        activePositiveCount += 1;
        posMulSum += mul;
      }
    }

    for (let j = 0; j < customEntries.length; j++) {
      const ce = customEntries[j];
      if (ce.baseConditionId !== baseId) continue;
      totalMatchedCount += 1;
      const isCustomRisk = ce.role === 'risk';
      if (!isCustomRisk) {
        totalPosMatchedCount += 1;
      }
      if (ce.enabled) {
        activeEntryIds.push(ce.id);
        activeTitlesJa.push(ce.titleJa);
        const mul = getMaximWeightMultiplier(ce.weight);
        if (isCustomRisk) {
          activeRiskCount += 1;
          riskMulSum += mul;
        } else {
          activePositiveCount += 1;
          posMulSum += mul;
        }
      }
    }
  }

  // 肯定系が1件以上一致していたのに全て OFF にされた場合のみ無効化フラグ・倍率0を返す。
  // 注意（risk）系のみ一致して OFF の場合は抑制解除扱いとし、allDisabledByUser=false / weightMultiplier=1.0 を維持する。
  const allPositiveDisabledByUser =
    totalPosMatchedCount > 0 && activePositiveCount === 0;
  const weightMultiplier =
    activePositiveCount > 0
      ? Math.round((posMulSum / activePositiveCount) * 1000) / 1000
      : allPositiveDisabledByUser
        ? 0
        : 1.0;
  const riskWeightMultiplier =
    activeRiskCount > 0
      ? Math.round((riskMulSum / activeRiskCount) * 1000) / 1000
      : 0;

  return {
    activeEntryIds,
    activeTitlesJa,
    activeCount: activeEntryIds.length,
    activePositiveCount,
    activeRiskCount,
    totalMatchedCount,
    hasAnyEnabled: activeEntryIds.length > 0,
    allDisabledByUser: allPositiveDisabledByUser,
    weightMultiplier,
    riskWeightMultiplier,
  };
}

export function resolveMaximGroupFromIds(
  ids: readonly string[] | undefined,
  config?: PieceMaximConfig | null,
): MaximPieceGroup | 'ALL' {
  if (!ids || ids.length === 0) return 'ALL';
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const builtIn = PIECE_MAXIM_BY_ID[id];
    if (builtIn) return builtIn.pieceGroup;
    const custom = config?.customEntries?.find((ce) => ce.id === id);
    if (custom) return custom.pieceGroup;
  }
  return 'ALL';
}
