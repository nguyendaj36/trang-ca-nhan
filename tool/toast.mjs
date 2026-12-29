export const DEFAULT_TOAST_DURATION_MS = 6000;
const MAX_VISIBLE_TOASTS = 5;

export function normalizeToastTone(tone) {
  if (tone === true) return 'error';
  const value = String(tone || '').trim().toLowerCase();
  if (value === 'error' || value === 'err' || value === 'danger' || value === 'warn' || value === 'warning' || value === 'critical') {
    return 'error';
  }
  return 'success';
}

function getToastStack() {
  if (typeof document === 'undefined' || !document.body) return null;
  let stack = document.getElementById('site-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'site-toast-stack';
    stack.className = 'site-toast-stack';
    stack.setAttribute('aria-live', 'polite');
    stack.setAttribute('aria-relevant', 'additions');
    if (typeof stack.showPopover === 'function') {
      stack.setAttribute('popover', 'manual');
    }
    document.body.append(stack);
  }
  return stack;
}

function promoteToastStack(stack) {
  if (!stack || typeof stack.showPopover !== 'function') return;
  try {
    if (stack.matches(':popover-open')) stack.hidePopover();
    stack.showPopover();
  } catch {
    // Fallback to fixed z-index positioning if popover promotion is unavailable.
  }
}

function maybeHideEmptyStack(stack) {
  if (!stack || stack.childElementCount > 0 || typeof stack.hidePopover !== 'function') return;
  try {
    if (stack.matches(':popover-open')) stack.hidePopover();
  } catch {}
}

export function clearAllToasts() {
  if (typeof document === 'undefined') return;
  const stack = document.getElementById('site-toast-stack');
  if (!stack) return;
  for (const child of Array.from(stack.children)) {
    child._dismissToast?.(true);
  }
  maybeHideEmptyStack(stack);
}

export function showToast(message, toneOrOptions = 'success') {
  const text = String(message ?? '').trim();
  if (!text) return null;
  const stack = getToastStack();
  if (!stack) return null;

  const opts = typeof toneOrOptions === 'object' && toneOrOptions !== null
    ? toneOrOptions
    : { tone: toneOrOptions };
  const tone = normalizeToastTone(opts.tone);
  const durationMs = Number.isFinite(Number(opts.duration)) && Number(opts.duration) > 0
    ? Number(opts.duration)
    : DEFAULT_TOAST_DURATION_MS;

  // Deduplicate identical active toasts so the 6s timer refreshes cleanly
  for (const existing of Array.from(stack.children)) {
    if (existing.dataset.toastTone === tone && existing.dataset.toastText === text) {
      existing._dismissToast?.(true);
    }
  }
  while (stack.childElementCount >= MAX_VISIBLE_TOASTS) {
    stack.firstElementChild?._dismissToast?.(true);
  }

  const toast = document.createElement('div');
  toast.className = `site-toast is-${tone}`;
  toast.dataset.toastTone = tone;
  toast.dataset.toastText = text;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'site-toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = tone === 'error' ? '!' : '✓';

  const body = document.createElement('span');
  body.className = 'site-toast-text';
  body.textContent = text;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'site-toast-close';
  closeBtn.setAttribute('aria-label', 'Đóng thông báo');
  closeBtn.textContent = '×';

  const track = document.createElement('div');
  track.className = 'site-toast-track';
  track.setAttribute('aria-hidden', 'true');
  const bar = document.createElement('div');
  bar.className = 'site-toast-bar';
  track.append(bar);

  toast.append(icon, body, closeBtn, track);

  let timerId = null;
  let remaining = durationMs;
  let startedAt = Date.now();
  let dismissed = false;

  const dismiss = (immediate = false) => {
    if (dismissed) return;
    dismissed = true;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (immediate) {
      toast.remove();
      maybeHideEmptyStack(stack);
      return;
    }
    toast.classList.add('is-leaving');
    setTimeout(() => {
      toast.remove();
      maybeHideEmptyStack(stack);
    }, 190);
  };

  const startTimer = () => {
    startedAt = Date.now();
    timerId = setTimeout(() => dismiss(false), Math.max(50, remaining));
  };

  const pauseTimer = () => {
    if (dismissed || timerId === null) return;
    clearTimeout(timerId);
    timerId = null;
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
    toast.classList.add('is-paused');
  };

  const resumeTimer = () => {
    if (dismissed || timerId !== null) return;
    toast.classList.remove('is-paused');
    if (remaining <= 0) dismiss(false);
    else startTimer();
  };

  toast._dismissToast = dismiss;
  closeBtn.addEventListener('click', () => dismiss(false));
  toast.addEventListener('mouseenter', pauseTimer);
  toast.addEventListener('mouseleave', resumeTimer);

  stack.append(toast);
  promoteToastStack(stack);
  startTimer();

  return { dismiss: () => dismiss(false), element: toast };
}
