import {Check, Copy, ExternalLink, Share2, X} from 'lucide-react';
import QRCode from 'qrcode';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {THEME} from './constants';

interface ShareModalProps {
  /** モーダル表示状態 */
  isOpen: boolean;
  /** モーダルを閉じるコールバック */
  onClose: () => void;
  /** 共有対象のURL（省略時は window.location.href） */
  url?: string;
  /** クリック音を鳴らす任意コールバック */
  onPlayClick?: () => void;
}

/**
 * 縁側将棋の共有モーダル
 * - アプリ内でオフライン対応のQRコードを生成
 * - URLコピー（クリップボード＋フォールバック）
 * - Web Share API 対応端末向けの OS 共有メニュー呼び出し
 * - 新しいタブで開くリンク＋既定ブラウザ制限の但し書き
 */
export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  url,
  onPlayClick,
}) => {
  const shareUrl =
    url ?? (typeof window !== 'undefined' ? window.location.href : '');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied'>('idle');
  const timerRef = useRef<number | null>(null);

  const canUseWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  // QRコード生成（外部通信なし・Data URL 出力）
  useEffect(() => {
    if (!isOpen || !shareUrl) return;
    let cancelled = false;
    setQrError(false);
    QRCode.toDataURL(shareUrl, {
      width: 200,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#1D140D',
        light: '#FFFDF7',
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, shareUrl]);

  // Escape キーで閉じる
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  const handleCopyUrl = useCallback(async () => {
    onPlayClick?.();
    let copied = false;
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopyFeedback('copied');
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopyFeedback('idle');
        timerRef.current = null;
      }, 2000);
    }
  }, [shareUrl, onPlayClick]);

  const handleNativeShare = useCallback(async () => {
    onPlayClick?.();
    if (!canUseWebShare) return;
    try {
      await navigator.share({
        title: '縁側将棋',
        text: 'ブラウザですぐ遊べる将棋アプリ「縁側将棋」',
        url: shareUrl,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      // 共有に失敗した場合はコピーへフォールバック
      await handleCopyUrl();
    }
  }, [canUseWebShare, shareUrl, onPlayClick, handleCopyUrl]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="縁側将棋を共有"
      data-testid="share-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onPlayClick?.();
          onClose();
        }
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-[#1C140E]/75 backdrop-blur-[2px]">
      <div className="relative w-full max-w-[360px] max-h-[calc(100dvh-24px)] overflow-y-auto overflow-x-hidden flex flex-col gap-3 rounded-2xl bg-[#F7F1E3] text-[#1D140D] border-2 border-[#8D5B2B] shadow-2xl p-4">
        {/* ヘッダー */}
        <div className="flex items-center justify-between border-b border-[#C7B089] pb-2">
          <div className="flex items-center gap-1.5">
            <Share2 size={16} className="text-[#8D5B2B]" />
            <h2
              className="text-base font-extrabold text-[#1D140D]"
              style={{fontFamily: THEME.fontSerif}}>
              縁側将棋を共有
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              onPlayClick?.();
              onClose();
            }}
            data-testid="share-modal-close"
            aria-label="共有画面を閉じる"
            className="w-7 h-7 rounded-md bg-[#EFE5CE] hover:bg-[#E2D3B2] flex items-center justify-center text-[#3A2C21]">
            <X size={15} />
          </button>
        </div>

        {/* QRコード表示 */}
        <div className="flex flex-col items-center gap-1.5 bg-[#FFFDF7] border border-[#D4C09B] rounded-xl p-3">
          {qrDataUrl && !qrError ? (
            <img
              src={qrDataUrl}
              alt="縁側将棋のQRコード"
              data-testid="share-qr-image"
              className="w-[172px] h-[172px] [@media(max-height:450px)]:w-[132px] [@media(max-height:450px)]:h-[132px] object-contain"
            />
          ) : qrError ? (
            <div className="w-[172px] h-[172px] flex items-center justify-center text-xs text-[#7C2D12] text-center p-2">
              QRコードを作成できませんでした
            </div>
          ) : (
            <div className="w-[172px] h-[172px] flex items-center justify-center text-xs text-[#5C4430]">
              QRコードを作成中…
            </div>
          )}
          <span className="text-[11px] font-bold text-[#5C4430] text-center">
            スマホのカメラで読み取るとすぐ開けます
          </span>
        </div>

        {/* URL表示 */}
        <input
          type="text"
          readOnly
          value={shareUrl}
          aria-label="共有URL"
          data-testid="share-url-input"
          onFocus={(e) => e.currentTarget.select()}
          onClick={(e) => e.currentTarget.select()}
          className="w-full h-9 px-2.5 rounded-lg bg-[#FFFDF7] border border-[#C7B089] text-xs font-mono text-[#2E2117] focus:outline-none focus:ring-2 focus:ring-[#8D5B2B]/50"
        />

        {/* アクションボタン */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleCopyUrl}
            data-testid="share-copy-button"
            className={`w-full min-h-[40px] px-3 rounded-xl border text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
              copyFeedback === 'copied'
                ? 'bg-[#065F46] border-[#6EE7B7] text-[#ECFDF5]'
                : 'bg-[#8D5B2B] hover:bg-[#754A22] border-[#6E441D] text-[#FFFBEB]'
            }`}>
            {copyFeedback === 'copied' ? (
              <>
                <Check size={15} className="shrink-0" />
                <span>URL をコピーしました</span>
              </>
            ) : (
              <>
                <Copy size={15} className="shrink-0" />
                <span>URL をコピー</span>
              </>
            )}
          </button>

          <div
            className={`grid gap-2 ${canUseWebShare ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {canUseWebShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                data-testid="share-native-button"
                className="min-h-[38px] px-2.5 rounded-xl bg-[#065F46] hover:bg-[#047857] border border-[#6EE7B7]/80 text-[#ECFDF5] text-xs font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors">
                <Share2 size={14} className="shrink-0" />
                <span>LINE等で共有</span>
              </button>
            )}
            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onPlayClick?.()}
              data-testid="share-open-new-tab"
              className="min-h-[38px] px-2.5 rounded-xl bg-[#EFE5CE] hover:bg-[#E2D3B2] border border-[#B59A72] text-[#2E2117] text-xs font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors">
              <ExternalLink size={14} className="shrink-0" />
              <span>新しいタブで開く</span>
            </a>
          </div>
        </div>

        {/* 既定ブラウザ制限の但し書き */}
        <p
          data-testid="share-browser-note"
          className="text-[11px] leading-relaxed text-[#5C3A1E] bg-[#FEF3C7]/75 border border-[#D97706]/40 rounded-lg px-2.5 py-2">
          ※ セキュリティ上の制約により、この画面から OS
          の既定ブラウザ（別の Chrome
          等）を直接起動することはできません。内蔵ブラウザでご覧の場合、外部ブラウザで開くには
          <strong>「URL をコピー」</strong>してアドレスバーに貼り付けてください。
        </p>
      </div>
    </div>
  );
};
