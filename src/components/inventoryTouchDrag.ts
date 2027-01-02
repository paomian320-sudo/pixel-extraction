import type { ObjectDirective } from 'vue';

// Adapt a held touch to the same drag targets used by mouse inventory operations.
function bindTouchDrag(root: HTMLElement, onHoldRelease?: () => void): () => void {
  const listeners = new AbortController();
  const options = { capture: true, passive: false, signal: listeners.signal };
  let source: HTMLElement | null = null;
  let finger = -1;
  let startX = 0;
  let startY = 0;
  let timer = 0;
  let dragging = false;
  let moved = false;
  let previous: Element | null = null;

  function dispatch(target: Element, type: string, x: number, y: number): boolean {
    return target.dispatchEvent(new MouseEvent(type, {
      bubbles: true, cancelable: true, clientX: x, clientY: y,
    }));
  }

  function reset(): void {
    window.clearTimeout(timer);
    if (dragging && source) dispatch(source, 'dragend', startX, startY);
    source?.classList.remove('touch-drag-source');
    root.classList.remove('touch-inventory-dragging');
    source = null;
    previous = null;
    finger = -1;
    dragging = false;
    moved = false;
  }

  function targetAt(touch: Touch): Element | null {
    const target = document.elementFromPoint(touch.clientX, touch.clientY);
    return target && root.contains(target) ? target : null;
  }

  root.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) { reset(); return; }
    const item = (event.target as Element).closest<HTMLElement>('[draggable="true"]');
    if (!item) return;
    const touch = event.changedTouches[0];
    source = item;
    finger = touch.identifier;
    startX = touch.clientX;
    startY = touch.clientY;
    timer = window.setTimeout(() => {
      if (!item.isConnected || !dispatch(item, 'dragstart', startX, startY)) { reset(); return; }
      dragging = true;
      item.classList.add('touch-drag-source');
      root.classList.add('touch-inventory-dragging');
    }, 350);
  }, options);

  root.addEventListener('touchmove', (event) => {
    if (!source) return;
    const touch = Array.from(event.changedTouches).find(t => t.identifier === finger);
    if (!touch) return;
    if (!dragging) {
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) reset();
      return;
    }
    event.preventDefault();
    if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) moved = true;
    const target = targetAt(touch);
    if (previous && previous !== target) dispatch(previous, 'dragleave', touch.clientX, touch.clientY);
    if (target) dispatch(target, 'dragover', touch.clientX, touch.clientY);
    previous = target;
  }, options);

  root.addEventListener('touchend', (event) => {
    const touch = Array.from(event.changedTouches).find(t => t.identifier === finger);
    if (!source || !touch) return;
    if (dragging) {
      event.preventDefault();
      const target = targetAt(touch);
      if (target && Math.hypot(touch.clientX - startX, touch.clientY - startY) > 8) {
        dispatch(target, 'dragover', touch.clientX, touch.clientY);
        dispatch(target, 'drop', touch.clientX, touch.clientY);
      } else if (!moved && target && source.contains(target)) {
        onHoldRelease?.();
      }
    }
    reset();
  }, options);

  function suppressNative(event: Event): void {
    if (source && event.isTrusted) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
  root.addEventListener('contextmenu', suppressNative, options);
  root.addEventListener('dragstart', suppressNative, options);
  root.addEventListener('touchcancel', reset, options);
  window.addEventListener('blur', reset, options);
  return () => { reset(); listeners.abort(); };
}

const bindings = new WeakMap<HTMLElement, () => void>();
export const vInventoryTouchDrag: ObjectDirective<HTMLElement, (() => void) | undefined> = {
  mounted(root, binding) { bindings.set(root, bindTouchDrag(root, binding.value)); },
  beforeUnmount(root) { bindings.get(root)?.(); bindings.delete(root); },
};

