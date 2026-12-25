/// <reference types="vite/client" />
import './index.css';
import {createRoot} from 'react-dom/client';
import App from './App';

const root = createRoot(document.getElementById('root')!);

root.render(
  <div
    style={{
      position: 'relative',
      width: '100vw',
      height: '100vh',
      overflow: 'hidden',
    }}>
    <App />
  </div>,
);

// 本番ビルド時のみ安全な Service Worker を登録（開発時のホットリロードを妨げない）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // オフライン非対応環境では無視して通常動作を継続
    });
  });
}
