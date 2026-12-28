/**
 * 移动端全屏工具
 * ----------------------------------------------------------------------------
 * - Android Chrome / Edge 等：进入战局时请求全屏（隐藏地址栏与工具栏）并尝试锁定横屏；
 * - iOS Safari / iOS Chrome：不支持任意元素全屏，requestGameFullscreen 静默返回 false，
 *   此时依靠 PWA（manifest + apple-mobile-web-app-capable）“添加到主屏幕”后独立全屏运行；
 * - 全屏 API 必须由用户手势（点击）同步调用，否则会被浏览器拒绝。
 */

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any' | 'natural') => Promise<void>;
  unlock?: () => void;
};

function fsDoc(): FullscreenDocument {
  return document as FullscreenDocument;
}

/** 当前浏览器是否支持元素级全屏（iOS Safari 为 false） */
export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FullscreenElement;
  return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
}

/** 当前是否处于全屏状态 */
export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(fsDoc().fullscreenElement || fsDoc().webkitFullscreenElement);
}

/** 是否以 PWA 独立窗口（添加到主屏幕）方式运行：此时本身就没有浏览器地址栏 */
export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (iosStandalone) return true;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches
    );
  } catch {
    return false;
  }
}

/** 尝试锁定横屏（仅 Android 全屏下有效，iOS 静默失败） */
export async function lockLandscape(): Promise<void> {
  try {
    const orientation = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
      | LockableOrientation
      | undefined;
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // 不支持、非全屏或用户拒绝时忽略
  }
}

/**
 * 进入全屏并锁定横屏。
 * 必须在用户点击（手势）的同步调用链里发起，返回是否成功进入全屏。
 */
export async function requestGameFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isFullscreenActive()) {
    void lockLandscape();
    return true;
  }
  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' });
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
    } else {
      return false;
    }
  } catch {
    return false;
  }
  void lockLandscape();
  return isFullscreenActive();
}

/** 退出全屏（未处于全屏时静默返回） */
export async function exitGameFullscreen(): Promise<void> {
  if (typeof document === 'undefined' || !isFullscreenActive()) return;
  try {
    const d = fsDoc();
    if (typeof d.exitFullscreen === 'function') {
      await d.exitFullscreen();
    } else if (typeof d.webkitExitFullscreen === 'function') {
      await d.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
  try {
    const orientation = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
      | LockableOrientation
      | undefined;
    orientation?.unlock?.();
  } catch {
    // ignore
  }
}

/** 切换全屏状态，返回切换后的状态 */
export async function toggleGameFullscreen(): Promise<boolean> {
  if (isFullscreenActive()) {
    await exitGameFullscreen();
    return false;
  }
  return requestGameFullscreen();
}

/** 订阅全屏状态变化，返回取消订阅函数 */
export function onFullscreenChange(handler: (active: boolean) => void): () => void {
  if (typeof document === 'undefined') return () => {};
  const listener = (): void => handler(isFullscreenActive());
  document.addEventListener('fullscreenchange', listener);
  document.addEventListener('webkitfullscreenchange', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
    document.removeEventListener('webkitfullscreenchange', listener);
  };
}