# 縁側将棋 (Engawa Shogi)

Playground 版（`project-files.zip`）を正本とした、公式ルール準拠・AI対局／AI観戦対応の本将棋 Web アプリです。

> 本リポジトリは **Playground 版ソースコードおよび実画像・実音源アセット** のみを正本として構成されています（原本バックアップ: `project-files.zip`）。

---

## 起動・ビルド手順

```bash
# 開発サーバー起動（http://localhost:5173/）
npm run dev

# TypeScript 型チェック & 本番ビルド（dist/ に出力）
npm run build

# 本番ビルドのローカル確認
npm run preview
```

---

## プロジェクト構成

### ソースコード (`src/`)
| ファイル | 役割 |
| --- | --- |
| `main.tsx` / `index.css` | Vite エントリポイント・Tailwind CSS 読み込み |
| `App.tsx` | タイトル画面・対局／観戦ループ・ヘッダー／フッター／終局余韻バー・設定ポップオーバー・メニュー・リザルト統合 |
| `constants.ts` | ゲーム設定・初期値・テーマ定数・AI棋風／囲い／傾向／レイアウト／`localStorage` キー定義 |
| `shogiEngine.ts` | 公式将棋ルールエンジン（合法手・成り・打ち歩詰め／突き歩詰め区別・千日手／連続王手の千日手・入玉宣言27点法・駒価値テーブル・SEE） |
| `shogiAI.ts` | AI 思考エンジン（`玉司令・駒連携` / `総合評価`・反復深化 αβ探索・64bit Zobrist 置換表・静止探索・LMR・Null-Move・ヒント・AI投了判定） |
| `endgameAnalyzer.ts` | 終盤単一局面解析エンジン（1〜5手詰＋限定7手詰・必至・実戦4条件詰めろ・実戦二手すき・攻防アシスト） |
| `openingBook.ts` | 序盤定跡ブック（居飛車10系統・振り飛車4系統の計14系統・先後対称・早期戦術解除） |
| `pieceMaxims.ts` | 駒別の格言・評価設定と永続化 |
| `resignDiagnosis.ts` | AI 投了理由の診断・表示チップ生成 |
| `shogiRenderer.ts` | 本榧将棋盤・彫り木駒・縦画面駒台・盤上マーカー等の Canvas 描画エンジン |
| `ShogiSidePanels.tsx` | 左右3段パネル・横画面木製置台（`BoardFlankKomadai`）・棋譜スライドドロワー |
| `ShogiModals.tsx` | 公式棋譜モーダル・画面の見方／駒の動き／ルール 3タブガイド・成り選択モーダル |
| `playground_config.json` | 移動時間・思考遅延・持ち時間・初期音量の設定値 |
| `tv.tsx` / `utils.ts` | 補助モジュール |
| `utils/BackgroundMusic.tsx` | 実音源 `bgm_engawa_shogi.mp3` の Web Audio シームレスクロスフェードループ再生 |
| `utils/helper.tsx` | Web Audio API 効果音エンジン（`GameAudio` 全9種・ピッチ揺らぎ付き）ほか共通ヘルパー |
| `utils/usePlayground.ts` / `utils/playground-fake.ts` / `utils/useMotionControl.ts` / `utils/index.ts` | Playground 互換ユーティリティ |

### 本物アセット (`public/assets/`)
- **画像（`public/assets/images/`）**：
  - `bg_engawa_tatami.png`（縁側・畳背景）
  - `shogi_board_wood.png`（本榧盤面）
  - `komadai_tray.png`（木製駒台）
  - `koma_wood_blank.png`（通常木駒）
  - `koma_promoted_blank.png`（成り木駒）
  - `victory_crest_icon.png`（金扇紋章）
  - `yunomi_teacup.png`（陶器湯呑み）
- **音声（`public/assets/audio/`）**：
  - `bgm_engawa_shogi.mp3`（和風 BGM 実音源）

---

## 起動時初期値
- **対局モード**：観戦（`ai_vs_ai`）
- **難易度**：先後とも上級（`master`）
- **① 思考方式**：玉司令・駒連携（`king_commander`）
- **② 戦術・個性**：攻め（棋風）・守り（囲い）・思考傾向すべて「おまかせ」（起動時ランダム選出）
- **観戦速度**：速い（`fast` / 280ms）
- **持ち時間**：無制限（`unlimited`）
- **詰み筋で一時停止**：OFF（`false`）
- **攻防アシスト**：攻防両方（`both`）
- **AI 思考エンジン共通設定**：序盤定跡ブック ON / 探索強化 ON / 終盤特化 ON / 思考時間 `じっくり` / AIの投了 ON
- **盤面レイアウト**：最下部バー（`footer`）※設定から「上下バー」「盤面最大」へ即時切替可能
- **音声**：BGM 起動時 OFF（初期音量 `0.45`） / 効果音(SE) ON（初期音量 `0.70`）

---

## 主な機能
- 公式ルール完全準拠の本将棋（人 vs AI・先手／後手／振り駒・3段階 AI）
- AI 同士の観戦モード（一時停止／再開・1手進む・速度3段階・詰み筋自動一時停止 ON/OFF・盤面反転）
- リアルタイム終盤解析（詰み・必至・詰めろ・二手すき）と攻防アシスト（盤上ハイライト＋左右パネル）
- 終局余韻バー・振り返りモード・勝敗の分かれ目ハイライト・公式棋譜（ドロワー／モーダル／コピー）
- 3タブ図解ガイド（画面の見方・図解／駒の動き／将棋ルール）
