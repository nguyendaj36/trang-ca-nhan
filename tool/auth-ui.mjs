import {
  EVENT_LABELS,
  canShowSignupOption,
  detectActiveTool,
  getAuthService,
  getLocalPreferences,
  isProtectedPath,
  isSignupBlocked,
  mirrorPreferencesToLocal,
  normalizeTotpCode,
  shouldShowToolPreferencesTab,
  validatePasswordStrength,
} from './auth-core.mjs';
import { applyAppearanceAndLanguage, t } from './i18n.mjs';

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child != null && child !== false) node.append(child);
  }
  return node;
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function createNotice(text, tone = '') {
  if (!text) return null;
  return el('div', { class: `auth-notice ${tone}`.trim(), role: 'status', text });
}

function attachPasswordStrengthMeter(input, meter) {
  const update = () => {
    const value = input.value;
    if (!value) {
      meter.textContent = 'Mật khẩu cần ít nhất 8 ký tự, gồm chữ hoa, chữ thường và số.';
      meter.dataset.ok = 'false';
      return;
    }
    const s = validatePasswordStrength(value);
    meter.dataset.ok = String(s.ok);
    meter.textContent = s.ok
      ? `Độ mạnh: ${s.label} (đạt yêu cầu, sẽ được mã hóa băm an toàn trên máy chủ)`
      : `Độ mạnh: ${s.label} — còn thiếu: ${s.issues.join(', ')}.`;
  };
  input.addEventListener('input', update);
  update();
}

function createEyeSvg(open = false) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const path = (d) => {
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    return p;
  };
  if (open) {
    svg.append(path('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z'));
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '3');
    svg.append(circle);
  } else {
    svg.append(
      path('M10.73 5.08A10.43 10.43 0 0 1 12 5c6.4 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68'),
      path('M6.61 6.61A13.53 13.53 0 0 0 2 12s3.6 7 10 7a9.74 9.74 0 0 0 5.39-1.61'),
      path('M14.12 14.12a3 3 0 1 1-4.24-4.24'),
      path('M2 2l20 20'),
    );
  }
  return svg;
}

function makePasswordInput(attrs = {}) {
  const input = el('input', { type: 'password', ...attrs });
  const eyeBtn = el('button', {
    type: 'button',
    class: 'auth-eye-btn',
    'aria-label': t('auth.eye_hover'),
    title: t('auth.eye_hover'),
  }, createEyeSvg(false));

  const setVisible = (visible) => {
    input.type = visible ? 'text' : 'password';
    eyeBtn.dataset.visible = visible ? 'true' : 'false';
    eyeBtn.replaceChildren(createEyeSvg(visible));
  };

  eyeBtn.addEventListener('mouseenter', () => setVisible(true));
  eyeBtn.addEventListener('mouseleave', () => setVisible(false));
  eyeBtn.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    if (ev.pointerType !== 'mouse') setVisible(true);
  });
  eyeBtn.addEventListener('pointerup', (ev) => {
    if (ev.pointerType !== 'mouse') setVisible(false);
  });
  eyeBtn.addEventListener('pointercancel', () => setVisible(false));
  eyeBtn.addEventListener('blur', () => setVisible(false));

  return { input, wrap: el('div', { class: 'auth-pass-wrap' }, input, eyeBtn) };
}

export function createAuthUi() {
  const auth = getAuthService();
  let authDialog = null;
  let settingsDialog = null;
  let blockingWall = null;

  function updateSettingsButtonIndicators(state) {
    const buttons = document.querySelectorAll('#site-settings-btn');
    for (const btn of buttons) {
      btn.textContent = t('nav.settings');
      if (state?.access?.status === 'unlocked') {
        btn.dataset.authDot = 'verified';
        btn.title = `${t('nav.settings')} · 2FA (${state.user?.email || ''})`;
      } else if (state?.user) {
        btn.dataset.authDot = 'partial';
        btn.title = `${t('nav.settings')} · ${state.user.email}`;
      } else {
        delete btn.dataset.authDot;
        btn.title = t('settings.title');
      }
    }
  }

  function buildAuthContent(container, { state, initialTab = 'login', blocking = false, requireAdmin = false, introMessage = '', onUnlocked, onClose }) {
    let view = initialTab;
    let currentState = state;
    let enrollData = null;
    let pendingVerifyEmail = '';
    let feedback = { text: '', tone: '' };

    const syncViewFromStatus = (status) => {
      if (status === 'unconfigured') return 'unconfigured';
      if (status === 'banned') return 'banned';
      if (status === 'pending_approval') return 'pending_approval';
      if (status === 'maintenance') return 'maintenance';
      if (status === 'forbidden') return 'forbidden';
      if (status === 'needs_2fa_verify') return 'verify_2fa';
      if (status === 'needs_2fa_enroll') return 'enroll_2fa';
      if (status === 'needs_email_verification') return 'verify_email';
      return null;
    };

    if (initialTab === 'recovery') view = 'recovery';
    else view = syncViewFromStatus(currentState.access.status) ?? initialTab;

    async function refreshAndRoute() {
      currentState = await auth.getState({ requireAdmin });
      updateSettingsButtonIndicators(currentState);
      if (currentState.access.status === 'unlocked') {
        onUnlocked?.(currentState);
        return;
      }
      view = syncViewFromStatus(currentState.access.status) ?? 'login';
      render();
    }

    async function loadEnrollQr() {
      feedback = { text: 'Đang tạo mã QR Google Authenticator…', tone: '' };
      render();
      try {
        enrollData = await auth.startTotpEnroll('Google Authenticator');
        feedback = { text: '', tone: '' };
      } catch (error) {
        feedback = { text: error.message, tone: 'error' };
      }
      render();
    }

    function render() {
      container.replaceChildren();
      const showSignupTab = canShowSignupOption({ requireAdmin });
      const signupBlocked = isSignupBlocked({ appSettings: currentState.appSettings });
      if (!showSignupTab && view === 'signup') view = 'login';

      let titleText = requireAdmin ? t('auth.title.admin_login') : t('auth.title.login');
      let subtitleText = requireAdmin ? t('auth.subtitle.admin_login') : '';
      if (view === 'verify_2fa') {
        titleText = t('auth.title.verify_2fa');
        subtitleText = t('auth.subtitle.verify_2fa');
      } else if (view === 'enroll_2fa') {
        titleText = t('auth.title.enroll_2fa');
        subtitleText = t('auth.subtitle.enroll_2fa');
      } else if (view === 'forgot') {
        titleText = t('auth.title.forgot');
        subtitleText = t('auth.subtitle.forgot');
      } else if (view === 'recovery') {
        titleText = t('auth.title.recovery');
        subtitleText = t('auth.subtitle.recovery');
      } else if (view === 'verify_email') {
        titleText = t('auth.title.verify_email');
        subtitleText = t('auth.subtitle.verify_email');
      } else if (view === 'banned') {
        titleText = t('auth.title.banned');
      } else if (view === 'pending_approval') {
        titleText = t('auth.title.pending');
      } else if (view === 'maintenance') {
        titleText = t('auth.title.maintenance');
      } else if (view === 'forbidden') {
        titleText = t('auth.title.forbidden');
      }

      const head = el('div', { class: 'auth-head' },
        el('div', {},
          el('h2', { text: titleText }),
          subtitleText ? el('p', { text: subtitleText }) : null,
        ),
        !blocking && onClose ? el('button', { type: 'button', class: 'auth-close', 'aria-label': t('auth.btn.close'), text: '×', onclick: onClose }) : null,
      );

      const body = el('div', { class: 'auth-body' });
      const feedbackSlot = el('div', { class: 'auth-feedback-slot', hidden: !feedback.text });
      if (feedback.text) feedbackSlot.append(createNotice(feedback.text, feedback.tone));
      body.append(feedbackSlot);

      const showFeedback = (text, tone = '') => {
        feedback = { text, tone };
        feedbackSlot.replaceChildren();
        feedbackSlot.hidden = !text;
        if (text) {
          feedbackSlot.append(createNotice(text, tone));
          feedbackSlot.scrollIntoView?.({ block: 'nearest' });
        }
      };

      if (view === 'unconfigured') {
        body.append(
          createNotice('Chưa cấu hình kết nối Supabase (Project URL & Anon Key) trong public/auth-config.mjs. Công cụ TOEIC đang tạm khóa an toàn cho đến khi hoàn tất cấu hình.', 'warn'),
          el('p', { text: 'Xem hướng dẫn từng bước trong tệp supabase/SETUP.md để tạo dự án Supabase miễn phí, chạy supabase/schema.sql, bật TOTP Google Authenticator rồi dán khóa kết nối vào public/auth-config.mjs.' }),
        );
      } else if (view === 'banned' || view === 'pending_approval' || view === 'maintenance' || view === 'forbidden') {
        const msg = view === 'banned'
          ? `Tài khoản ${currentState.user?.email || ''} hiện đang bị khóa.${currentState.access.reason ? ` Lý do: ${currentState.access.reason}` : ''}`
          : view === 'pending_approval'
            ? `Tài khoản ${currentState.user?.email || ''} đã tạo thành công và đang chờ quản trị viên phê duyệt trước khi sử dụng công cụ.`
            : view === 'maintenance'
              ? (currentState.access.reason || 'Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau.')
              : `Tài khoản ${currentState.user?.email || ''} không có quyền quản trị (Admin) để truy cập trang này.`;
        body.append(
          createNotice(msg, view === 'banned' || view === 'forbidden' ? 'error' : 'warn'),
          view === 'forbidden'
            ? el('p', { class: 'auth-strength', text: 'Nếu bạn là chủ dự án vừa cài trang Quản trị, hãy chạy tệp supabase/admin-schema.sql trong Supabase SQL Editor để cấp quyền Admin rồi bấm "Kiểm tra lại".' })
            : null,
          el('div', { class: 'auth-actions' },
            el('button', {
              type: 'button',
              class: 'auth-btn',
              text: 'Kiểm tra lại',
              onclick: () => refreshAndRoute(),
            }),
            el('button', {
              type: 'button',
              class: 'auth-btn danger',
              text: 'Đăng xuất',
              onclick: async () => {
                await auth.signOut({ scope: 'local' }).catch(() => {});
                view = 'login';
                await refreshAndRoute();
              },
            }),
          ),
        );
      } else if (view === 'verify_email') {
        body.append(
          createNotice(`Tài khoản ${pendingVerifyEmail || currentState.user?.email || ''} chưa xác minh email. Hãy mở hộp thư, bấm liên kết xác nhận rồi quay lại đăng nhập để bật Google Authenticator.`, 'warn'),
          el('div', { class: 'auth-actions' },
            el('button', {
              type: 'button',
              class: 'auth-btn primary',
              text: 'Gửi lại email xác minh',
              onclick: async (ev) => {
                const btn = ev.currentTarget;
                btn.disabled = true;
                try {
                  await auth.resendVerificationEmail(pendingVerifyEmail || currentState.user?.email);
                  showFeedback('Đã gửi lại email xác minh. Hãy kiểm tra cả hộp thư Spam.');
                } catch (error) {
                  showFeedback(error.message, 'error');
                } finally {
                  btn.disabled = false;
                }
              },
            }),
            el('button', {
              type: 'button',
              class: 'auth-btn',
              text: 'Quay lại đăng nhập',
              onclick: () => { feedback = { text: '', tone: '' }; view = 'login'; render(); },
            }),
          ),
        );
      } else if (view === 'verify_2fa') {
        const reasonNote = currentState.access.reason === 'idle_timeout'
          ? 'Phiên đã tự khóa sau thời gian không thao tác. Nhập mã 6 số mới nhất trên Google Authenticator.'
          : currentState.access.reason === 'new_tab'
            ? 'Cài đặt tài khoản yêu cầu xác nhận lại mã Google Authenticator cho tab mới này.'
            : `Tài khoản ${currentState.user?.email || ''} đã đăng nhập. Nhập mã 6 số từ ứng dụng Google Authenticator để tiếp tục.`;

        const codeInput = el('input', {
          type: 'text',
          inputmode: 'numeric',
          autocomplete: 'one-time-code',
          maxlength: '6',
          placeholder: '000000',
          required: true,
          class: 'auth-otp-input',
        });
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: 'Xác nhận' });
        const form = el('form', {
          class: 'auth-form',
          onsubmit: async (ev) => {
            ev.preventDefault();
            submitBtn.disabled = true;
            try {
              const factor = currentState.verifiedFactors[0];
              if (!factor) throw new Error('Không tìm thấy thiết bị Google Authenticator.');
              await auth.verifyTotp({ factorId: factor.id, code: codeInput.value, isEnroll: false });
              feedback = { text: '', tone: '' };
              await refreshAndRoute();
            } catch (error) {
              showFeedback(error.message, 'error');
              submitBtn.disabled = false;
              codeInput.focus();
              codeInput.select();
            }
          },
        },
          createNotice(reasonNote),
          el('div', { class: 'auth-field' },
            el('label', { text: 'Mã xác nhận Google Authenticator (6 chữ số)' }),
            codeInput,
          ),
          submitBtn,
          el('div', { class: 'auth-sub-row' },
            el('button', {
              type: 'button',
              class: 'auth-subtle-link',
              text: '← Đăng xuất / Đổi tài khoản',
              onclick: async () => {
                await auth.signOut({ scope: 'local' }).catch(() => {});
                feedback = { text: '', tone: '' };
                view = 'login';
                await refreshAndRoute();
              },
            }),
          ),
        );
        body.append(form);
        queueMicrotask(() => codeInput.focus());
      } else if (view === 'enroll_2fa') {
        if (!enrollData && !feedback.text) {
          loadEnrollQr();
          return;
        }
        const codeInput = el('input', {
          type: 'text',
          inputmode: 'numeric',
          autocomplete: 'one-time-code',
          maxlength: '6',
          placeholder: '000000',
          required: true,
          class: 'auth-otp-input',
        });
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Kích hoạt 2FA và vào công cụ' });

        body.append(createNotice('Bước bắt buộc: Liên kết Google Authenticator để bảo vệ tài khoản của bạn.', 'warn'));
        if (enrollData) {
          body.append(
            el('div', { class: 'auth-qr-box' },
              el('p', { text: '1. Mở ứng dụng Google Authenticator trên điện thoại và quét mã QR dưới đây:' }),
              el('img', { src: enrollData.qrCode, alt: 'Mã QR thiết lập Google Authenticator' }),
              el('div', { class: 'auth-secret-row' },
                el('code', { class: 'auth-secret-code', text: enrollData.secret }),
                el('button', {
                  type: 'button',
                  class: 'auth-btn',
                  text: 'Sao chép khóa',
                  onclick: async (ev) => {
                    try {
                      await navigator.clipboard.writeText(enrollData.secret);
                      ev.currentTarget.textContent = 'Đã sao chép';
                    } catch {}
                  },
                }),
              ),
            ),
          );
          const form = el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              submitBtn.disabled = true;
              try {
                await auth.verifyTotp({ factorId: enrollData.factorId, code: codeInput.value, isEnroll: true });
                enrollData = null;
                feedback = { text: '', tone: '' };
                await refreshAndRoute();
              } catch (error) {
                showFeedback(error.message, 'error');
                submitBtn.disabled = false;
                codeInput.focus();
                codeInput.select();
              }
            },
          },
            el('div', { class: 'auth-field' },
              el('label', { text: '2. Nhập mã 6 số hiển thị trong Google Authenticator' }),
              codeInput,
            ),
            el('div', { class: 'auth-actions' },
              submitBtn,
              el('button', {
                type: 'button',
                class: 'auth-btn',
                text: 'Tạo mã QR mới',
                onclick: () => { enrollData = null; loadEnrollQr(); },
              }),
              el('button', {
                type: 'button',
                class: 'auth-btn',
                text: 'Đăng xuất',
                onclick: async () => {
                  enrollData = null;
                  await auth.signOut({ scope: 'local' }).catch(() => {});
                  view = 'login';
                  await refreshAndRoute();
                },
              }),
            ),
          );
          body.append(form);
          queueMicrotask(() => codeInput.focus());
        } else {
          body.append(el('button', { type: 'button', class: 'auth-btn primary', text: 'Thử tạo lại mã QR', onclick: loadEnrollQr }));
        }
      } else if (view === 'recovery') {
        const has2fa = currentState.verifiedFactors.length > 0;
        const { input: passInput, wrap: passWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: 'Ít nhất 8 ký tự' });
        const { input: confirmInput, wrap: confirmWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: 'Nhập lại mật khẩu mới' });
        const meter = el('div', { class: 'auth-strength' });
        attachPasswordStrengthMeter(passInput, meter);
        const totpInput = has2fa ? el('input', {
          type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '000000', required: true, class: 'auth-otp-input',
        }) : null;
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: 'Lưu mật khẩu mới' });
        body.append(
          createNotice('Liên kết khôi phục email đã được xác nhận. Hãy đặt mật khẩu mới cho tài khoản của bạn.'),
          el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              if (passInput.value !== confirmInput.value) {
                showFeedback('Mật khẩu nhập lại không khớp.', 'error');
                confirmInput.focus();
                return;
              }
              submitBtn.disabled = true;
              try {
                await auth.completePasswordRecovery({ newPassword: passInput.value, totpCode: totpInput?.value });
                try { history.replaceState(null, '', location.pathname); } catch {}
                feedback = { text: 'Đã đặt lại mật khẩu thành công!', tone: '' };
                await refreshAndRoute();
              } catch (error) {
                showFeedback(error.message, 'error');
                submitBtn.disabled = false;
              }
            },
          },
            el('div', { class: 'auth-field' }, el('label', { text: 'Mật khẩu mới' }), passWrap, meter),
            el('div', { class: 'auth-field' }, el('label', { text: 'Nhập lại mật khẩu mới' }), confirmWrap),
            has2fa ? el('div', { class: 'auth-field' }, el('label', { text: 'Mã 6 số Google Authenticator (xác nhận 2FA)' }), totpInput) : null,
            submitBtn,
          ),
        );
      } else if (view === 'forgot') {
        const emailInput = el('input', { type: 'email', autocomplete: 'email', required: true, placeholder: 'Nhập email đã đăng ký' });
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: 'Gửi liên kết khôi phục qua email' });
        body.append(
          el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              submitBtn.disabled = true;
              try {
                await auth.requestPasswordReset(emailInput.value);
                showFeedback(`Đã gửi liên kết khôi phục mật khẩu tới ${emailInput.value.trim()}. Hãy kiểm tra hộp thư (kể cả mục Spam).`);
              } catch (error) {
                showFeedback(error.message, 'error');
              } finally {
                submitBtn.disabled = false;
              }
            },
          },
            el('div', { class: 'auth-field' }, el('label', { text: 'Email tài khoản' }), emailInput),
            submitBtn,
            el('div', { class: 'auth-sub-row' },
              el('button', {
                type: 'button',
                class: 'auth-subtle-link',
                text: '← Quay lại đăng nhập',
                onclick: () => { feedback = { text: '', tone: '' }; view = 'login'; render(); },
              }),
            ),
          ),
        );
        queueMicrotask(() => emailInput.focus());
      } else {
        // Show Đăng nhập | Tạo tài khoản tabs on normal pages (never on /admin/)
        if (showSignupTab) {
          const tabs = el('div', { class: 'auth-tabs auth-tabs-segmented', role: 'tablist' },
            el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(view === 'login'), text: t('auth.tab.login'), onclick: () => { feedback = { text: '', tone: '' }; view = 'login'; render(); } }),
            el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(view === 'signup'), text: t('auth.tab.signup'), onclick: () => { feedback = { text: '', tone: '' }; view = 'signup'; render(); } }),
          );
          body.append(tabs);
        }

        if (view === 'login') {
          const emailInput = el('input', { type: 'email', autocomplete: 'username', required: true, placeholder: t('auth.placeholder.email') });
          const { input: passInput, wrap: passWrap } = makePasswordInput({ autocomplete: 'current-password', required: true, placeholder: t('auth.placeholder.password') });
          const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: t('auth.btn.login') });
          body.append(el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              submitBtn.disabled = true;
              try {
                currentState = await auth.signIn({ email: emailInput.value, password: passInput.value });
                feedback = { text: '', tone: '' };
                await refreshAndRoute();
              } catch (error) {
                if (/chưa được xác minh/i.test(error.message)) {
                  pendingVerifyEmail = emailInput.value.trim();
                  view = 'verify_email';
                  feedback = { text: '', tone: '' };
                  render();
                } else {
                  showFeedback(error.message, 'error');
                  submitBtn.disabled = false;
                }
              }
            },
          },
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.email') }), emailInput),
            el('div', { class: 'auth-field' },
              el('label', { text: t('auth.label.password') }),
              passWrap,
              el('div', { class: 'auth-forgot-row' },
                el('button', { type: 'button', class: 'auth-subtle-link', text: t('auth.forgot_link'), onclick: () => { feedback = { text: '', tone: '' }; view = 'forgot'; render(); } }),
              ),
            ),
            submitBtn,
          ));
          queueMicrotask(() => emailInput.focus());
        } else if (view === 'signup' && signupBlocked) {
          body.append(
            createNotice(t('auth.signup_locked_note'), 'warn'),
            el('div', { class: 'auth-sub-row' },
              el('button', {
                type: 'button',
                class: 'auth-subtle-link',
                text: t('auth.back_login'),
                onclick: () => { feedback = { text: '', tone: '' }; view = 'login'; render(); },
              }),
            ),
          );
        } else if (view === 'signup') {
          const nameInput = el('input', { type: 'text', autocomplete: 'name', required: true, maxlength: '80', placeholder: t('auth.placeholder.name') });
          const emailInput = el('input', { type: 'email', autocomplete: 'email', required: true, placeholder: t('auth.placeholder.email') });
          const { input: passInput, wrap: passWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.min8') });
          const { input: confirmInput, wrap: confirmWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.confirm') });
          const meter = el('div', { class: 'auth-strength' });
          attachPasswordStrengthMeter(passInput, meter);
          const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: t('auth.btn.signup') });
          body.append(el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              if (passInput.value !== confirmInput.value) {
                showFeedback('Mật khẩu nhập lại không khớp.', 'error');
                confirmInput.focus();
                return;
              }
              submitBtn.disabled = true;
              try {
                const res = await auth.signUp({ email: emailInput.value, password: passInput.value, displayName: nameInput.value });
                if (res.needsEmailConfirmation) {
                  pendingVerifyEmail = emailInput.value.trim();
                  feedback = { text: '', tone: '' };
                  view = 'verify_email';
                  render();
                } else {
                  feedback = { text: '', tone: '' };
                  await refreshAndRoute();
                }
              } catch (error) {
                showFeedback(error.message, 'error');
                submitBtn.disabled = false;
              }
            },
          },
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.name') }), nameInput),
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.email') }), emailInput),
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.password') }), passWrap, meter),
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.confirm_password') }), confirmWrap),
            submitBtn,
          ));
          queueMicrotask(() => nameInput.focus());
        }
      }

      if (blocking) {
        body.append(el('div', { class: 'auth-wall-footer' },
          !requireAdmin ? el('a', { href: '/cong-cu/', text: t('footer.back_tools') }) : null,
          el('span', { text: t('auth.wall_footer_note') }),
        ));
      }

      container.append(head, body);
    }

    render();
  }

  async function openAuthModal({ initialTab = 'login', requireAdmin = false, introMessage = '', onUnlocked } = {}) {
    const state = await auth.getState({ requireAdmin });
    updateSettingsButtonIndicators(state);
    if (initialTab !== 'recovery' && state.access.status === 'unlocked') {
      onUnlocked?.(state);
      return;
    }
    if (!authDialog) {
      authDialog = el('dialog', { class: 'auth-dialog' });
      document.body.append(authDialog);
    }
    buildAuthContent(authDialog, {
      state,
      initialTab,
      blocking: false,
      requireAdmin,
      introMessage,
      onClose: () => authDialog.close(),
      onUnlocked: (nextState) => {
        authDialog.close();
        onUnlocked?.(nextState);
      },
    });
    if (!authDialog.open) authDialog.showModal();
  }

  async function openSettingsModal(initialTab = 'account') {
    if (!settingsDialog) {
      settingsDialog = el('dialog', { class: 'auth-dialog settings-dialog' });
      document.body.append(settingsDialog);
    }
    let activeTab = initialTab;
    let state = await auth.getState();
    updateSettingsButtonIndicators(state);
    let historyRows = null;
    let historyLoading = false;
    let notice = { text: '', tone: '' };
    let rotateEnroll = null;
    let emailCodeSent = false;

    async function loadHistory() {
      if (!state.user) return;
      historyLoading = true;
      render();
      try {
        historyRows = await auth.getLoginHistory(40);
      } catch (error) {
        notice = { text: error.message, tone: 'error' };
        historyRows = [];
      } finally {
        historyLoading = false;
        render();
      }
    }

    function render() {
      settingsDialog.replaceChildren();
      const activeTool = detectActiveTool(location.pathname);
      const showToolPrefs = shouldShowToolPreferencesTab({
        pathname: location.pathname,
        user: state.user,
        accessStatus: state.access?.status,
      });
      if (activeTab === 'prefs' && !showToolPrefs) activeTab = 'account';

      const head = el('div', { class: 'auth-head' },
        el('div', {},
          el('h2', { text: t('settings.title') }),
          el('p', { text: state.user ? `${state.profile?.display_name || state.user.email} · ${state.user.email}` : t('settings.subtitle_guest') }),
        ),
        el('button', { type: 'button', class: 'auth-close', 'aria-label': t('auth.btn.close'), text: '×', onclick: () => settingsDialog.close() }),
      );

      const body = el('div', { class: 'auth-body' });
      const tabs = el('div', { class: 'auth-tabs', role: 'tablist' },
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'account'), text: t('settings.tab.account'), onclick: () => { activeTab = 'account'; notice = { text: '', tone: '' }; render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'security'), text: t('settings.tab.security'), onclick: () => { activeTab = 'security'; notice = { text: '', tone: '' }; render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'history'), text: t('settings.tab.history'), onclick: () => { activeTab = 'history'; notice = { text: '', tone: '' }; if (historyRows === null && state.user) loadHistory(); else render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'appearance'), text: t('settings.tab.appearance'), onclick: () => { activeTab = 'appearance'; notice = { text: '', tone: '' }; render(); } }),
        showToolPrefs ? el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'prefs'), text: t('settings.tab.tool_prefs'), onclick: () => { activeTab = 'prefs'; notice = { text: '', tone: '' }; render(); } }) : null,
      );
      body.append(tabs);
      const noticeSlot = el('div', { class: 'auth-feedback-slot', hidden: !notice.text });
      if (notice.text) noticeSlot.append(createNotice(notice.text, notice.tone));
      body.append(noticeSlot);

      const showNotice = (text, tone = '') => {
        notice = { text, tone };
        noticeSlot.replaceChildren();
        noticeSlot.hidden = !text;
        if (text) {
          noticeSlot.append(createNotice(text, tone));
          noticeSlot.scrollIntoView?.({ block: 'nearest' });
        }
      };

      if (!state.configured && activeTab !== 'prefs' && activeTab !== 'appearance') {
        body.append(createNotice('Chưa cấu hình Supabase trong public/auth-config.mjs (xem hướng dẫn supabase/SETUP.md).', 'warn'));
      }

      if (activeTab === 'account') {
        if (!state.user) {
          const isAdminPage = activeTool === 'admin';
          const showSignupHere = canShowSignupOption({ requireAdmin: isAdminPage });
          body.append(
            el('div', { class: 'auth-section' },
              el('h3', { text: t('settings.not_logged_in') }),
              el('p', { text: isAdminPage ? t('settings.not_logged_in_admin_desc') : t('settings.not_logged_in_desc') }),
              el('div', { class: 'auth-actions' },
                el('button', {
                  type: 'button',
                  class: 'auth-btn primary',
                  text: showSignupHere ? t('settings.login_or_signup') : t('auth.btn.login'),
                  onclick: () => {
                    settingsDialog.close();
                    openAuthModal({
                      initialTab: 'login',
                      requireAdmin: isAdminPage,
                      onUnlocked: () => openSettingsModal('account'),
                    });
                  },
                }),
              ),
            ),
          );
        } else {
          const displayName = state.profile?.display_name || state.user.email.split('@')[0];
          const initial = (displayName[0] || 'U').toUpperCase();
          const has2fa = state.verifiedFactors.length > 0;
          const verifiedNow = state.access.status === 'unlocked';

          body.append(
            el('div', { class: 'auth-profile-card' },
              el('div', { class: 'auth-avatar', text: initial }),
              el('div', { class: 'auth-profile-meta' },
                el('strong', { text: displayName }),
                el('span', { text: state.user.email }),
                el('span', { text: `${t('settings.profile.created_at')} ${formatDateTime(state.user.created_at)}` }),
                el('div', { class: 'auth-badges' },
                  state.profile?.role === 'admin' ? el('span', { class: 'auth-badge ok', text: t('settings.profile.badge_admin') }) : null,
                  el('span', { class: `auth-badge ${has2fa ? 'ok' : 'warn'}`, text: has2fa ? t('settings.profile.badge_2fa_on') : t('settings.profile.badge_2fa_off') }),
                  el('span', { class: `auth-badge ${verifiedNow ? 'ok' : 'warn'}`, text: verifiedNow ? t('settings.profile.badge_session_ok') : t('settings.profile.badge_session_pending') }),
                ),
              ),
            ),
          );

          const nameInput = el('input', { type: 'text', value: displayName, required: true, maxlength: '80' });
          const saveBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: t('settings.profile.save') });
          body.append(
            el('div', { class: 'auth-section' },
              el('h3', { text: t('settings.profile.title') }),
              el('form', {
                class: 'auth-form',
                onsubmit: async (ev) => {
                  ev.preventDefault();
                  saveBtn.disabled = true;
                  try {
                    state = await auth.updateProfile({ displayName: nameInput.value });
                    updateSettingsButtonIndicators(state);
                    notice = { text: 'Đã cập nhật tên hiển thị.', tone: '' };
                    render();
                  } catch (error) {
                    showNotice(error.message, 'error');
                    saveBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.name') }), nameInput),
                el('div', { class: 'auth-field' }, el('label', { text: t('settings.profile.email') }), el('input', { type: 'email', value: state.user.email, disabled: true })),
                el('div', { class: 'auth-actions' },
                  saveBtn,
                  state.profile?.role === 'admin' && activeTool !== 'admin' ? el('a', {
                    href: '/admin/',
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    class: 'auth-btn',
                    text: t('settings.profile.open_admin'),
                  }) : null,
                  !verifiedNow ? el('button', {
                    type: 'button',
                    class: 'auth-btn',
                    text: t('settings.profile.verify_now'),
                    onclick: () => {
                      settingsDialog.close();
                      openAuthModal({ onUnlocked: () => openSettingsModal('account') });
                    },
                  }) : null,
                  el('button', {
                    type: 'button',
                    class: 'auth-btn danger',
                    text: t('auth.btn.logout'),
                    onclick: async () => {
                      state = await auth.signOut({ scope: 'local' });
                      updateSettingsButtonIndicators(state);
                      historyRows = null;
                      notice = { text: 'Đã đăng xuất khỏi thiết bị này.', tone: '' };
                      render();
                    },
                  }),
                ),
              ),
            ),
          );
        }
      } else if (activeTab === 'appearance') {
        const prefs = state.prefs ?? getLocalPreferences();

        const applyVisualChange = async (partial) => {
          const updatedLocal = mirrorPreferencesToLocal({ ...prefs, ...partial });
          state = { ...state, prefs: updatedLocal };
          applyAppearanceAndLanguage(updatedLocal);
          updateSettingsButtonIndicators(state);
          notice = { text: state.user ? t('appearance.saved_cloud') : t('appearance.saved_local'), tone: '' };
          render();
          if (state.user) {
            try {
              const synced = await auth.updatePreferences(partial);
              state = { ...state, prefs: synced };
            } catch (error) {
              showNotice(error.message, 'error');
            }
          }
        };

        body.append(
          el('div', { class: 'auth-section' },
            el('h3', { text: t('appearance.lang_title') }),
            el('p', { text: t('appearance.lang_desc') }),
            el('div', { class: 'auth-choice-grid' },
              el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String((prefs.language || 'vi') === 'vi'),
                text: `VN · ${t('appearance.lang_vi')}`,
                onclick: () => applyVisualChange({ language: 'vi' }),
              }),
              el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String(prefs.language === 'en'),
                text: `EN · ${t('appearance.lang_en')}`,
                onclick: () => applyVisualChange({ language: 'en' }),
              }),
            ),
          ),
          el('div', { class: 'auth-section' },
            el('h3', { text: t('appearance.theme_title') }),
            el('p', { text: t('appearance.theme_desc') }),
            el('div', { class: 'auth-choice-grid' },
              el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String((prefs.theme || 'light') === 'light'),
                text: `☀ ${t('appearance.theme_light')}`,
                onclick: () => applyVisualChange({ theme: 'light' }),
              }),
              el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String(prefs.theme === 'dark'),
                text: `☾ ${t('appearance.theme_dark')}`,
                onclick: () => applyVisualChange({ theme: 'dark' }),
              }),
              el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String(prefs.theme === 'system'),
                text: `◐ ${t('appearance.theme_system')}`,
                onclick: () => applyVisualChange({ theme: 'system' }),
              }),
            ),
          ),
          el('div', { class: 'auth-section' },
            el('h3', { text: t('appearance.accent_title') }),
            el('p', { text: t('appearance.accent_desc') }),
            el('div', { class: 'auth-choice-grid' },
              ...[
                ['default', t('appearance.accent_default')],
                ['forest', t('appearance.accent_forest')],
                ['ocean', t('appearance.accent_ocean')],
              ].map(([id, label]) => el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String((prefs.accent || 'default') === id),
                onclick: () => applyVisualChange({ accent: id }),
              },
                el('span', { class: `auth-swatch ${id}`, 'aria-hidden': 'true' }),
                el('span', { text: label }),
              )),
            ),
          ),
          el('div', { class: 'auth-section' },
            el('h3', { text: t('appearance.font_title') }),
            el('p', { text: t('appearance.font_desc') }),
            el('div', { class: 'auth-choice-grid' },
              ...[
                ['small', t('appearance.font_small')],
                ['normal', t('appearance.font_normal')],
                ['large', t('appearance.font_large')],
              ].map(([size, label]) => el('button', {
                type: 'button',
                class: 'auth-choice-card',
                'aria-pressed': String((prefs.fontSize || 'normal') === size),
                text: label,
                onclick: () => applyVisualChange({ fontSize: size }),
              })),
            ),
            el('div', { class: 'auth-actions' },
              el('button', {
                type: 'button',
                class: 'auth-btn',
                text: t('appearance.reset'),
                onclick: () => applyVisualChange({ language: 'vi', theme: 'light', accent: 'default', fontSize: 'normal' }),
              }),
            ),
          ),
        );
      } else if (activeTab === 'security') {
        if (!state.user) {
          body.append(createNotice('Hãy đăng nhập tài khoản để quản lý mật khẩu, Google Authenticator (2FA) và phiên đăng nhập.', 'warn'));
        } else {
          const factor = state.verifiedFactors[0] ?? null;
          // 1. Google Authenticator 2FA section
          const mfaSection = el('div', { class: 'auth-section' },
            el('h3', { text: 'Xác thực 2 lớp (Google Authenticator)' }),
            el('p', { text: factor ? `Đang liên kết: ${factor.friendly_name || 'Google Authenticator'} (bật từ ${formatDateTime(factor.created_at)}).` : 'Chưa bật Google Authenticator. Bạn cần bật 2FA để vào công cụ TOEIC.' }),
          );

          if (!factor) {
            mfaSection.append(el('div', { class: 'auth-actions' },
              el('button', {
                type: 'button',
                class: 'auth-btn primary',
                text: 'Thiết lập Google Authenticator ngay',
                onclick: () => {
                  settingsDialog.close();
                  openAuthModal({ onUnlocked: () => openSettingsModal('security') });
                },
              }),
            ));
          } else if (!rotateEnroll) {
            mfaSection.append(el('div', { class: 'auth-actions' },
              el('button', {
                type: 'button',
                class: 'auth-btn',
                text: 'Đổi sang thiết bị Google Authenticator mới',
                onclick: async (ev) => {
                  ev.currentTarget.disabled = true;
                  try {
                    rotateEnroll = await auth.startTotpEnroll('Google Authenticator');
                    notice = { text: '', tone: '' };
                  } catch (error) {
                    notice = { text: error.message, tone: 'error' };
                  }
                  render();
                },
              }),
            ));
          } else {
            const oldCode = el('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '000000', required: true, class: 'auth-otp-input' });
            const newCode = el('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '000000', required: true, class: 'auth-otp-input' });
            const confirmRotateBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Xác nhận đổi thiết bị 2FA' });
            mfaSection.append(
              el('div', { class: 'auth-qr-box' },
                el('p', { text: 'Quét mã QR này trên thiết bị Google Authenticator mới:' }),
                el('img', { src: rotateEnroll.qrCode, alt: 'Mã QR 2FA mới' }),
                el('code', { class: 'auth-secret-code', text: rotateEnroll.secret }),
              ),
              el('form', {
                class: 'auth-form',
                onsubmit: async (ev) => {
                  ev.preventDefault();
                  confirmRotateBtn.disabled = true;
                  try {
                    state = await auth.rotateTotp({
                      oldFactorId: factor.id,
                      currentCode: oldCode.value,
                      newFactorId: rotateEnroll.factorId,
                      newCode: newCode.value,
                    });
                    rotateEnroll = null;
                    updateSettingsButtonIndicators(state);
                    notice = { text: 'Đã chuyển sang thiết bị Google Authenticator mới thành công.', tone: '' };
                    render();
                  } catch (error) {
                    showNotice(error.message, 'error');
                    confirmRotateBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: 'Mã 6 số từ thiết bị CŨ' }), oldCode),
                el('div', { class: 'auth-field' }, el('label', { text: 'Mã 6 số từ thiết bị MỚI' }), newCode),
                el('div', { class: 'auth-actions' },
                  confirmRotateBtn,
                  el('button', { type: 'button', class: 'auth-btn', text: 'Hủy', onclick: () => { rotateEnroll = null; render(); } }),
                ),
              ),
            );
          }
          body.append(mfaSection);

          // 2. Change password with Email OTP + 2FA
          const emailOtpInput = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: 'Nhập mã 6 số nhận trong email', required: true });
          const { input: newPassInput, wrap: newPassWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: 'Ít nhất 8 ký tự' });
          const { input: confirmPassInput, wrap: confirmPassWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: 'Nhập lại mật khẩu mới' });
          const meter = el('div', { class: 'auth-strength' });
          attachPasswordStrengthMeter(newPassInput, meter);
          const totpPassInput = factor ? el('input', {
            type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '000000', required: true, class: 'auth-otp-input',
          }) : null;
          const sendEmailBtn = el('button', {
            type: 'button',
            class: 'auth-btn',
            text: emailCodeSent ? 'Gửi lại mã xác nhận qua email' : 'Bước 1: Gửi mã xác nhận qua email',
            onclick: async () => {
              sendEmailBtn.disabled = true;
              try {
                await auth.requestPasswordChangeEmailCode();
                emailCodeSent = true;
                sendEmailBtn.textContent = 'Gửi lại mã xác nhận qua email';
                showNotice(`Đã gửi mã xác nhận đổi mật khẩu tới ${state.user.email}. Hãy mở hộp thư lấy mã để điền vào bước 2.`);
              } catch (error) {
                showNotice(error.message, 'error');
              } finally {
                sendEmailBtn.disabled = false;
              }
            },
          });
          const changePassBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Bước 2: Xác nhận đổi mật khẩu' });

          body.append(
            el('div', { class: 'auth-section' },
              el('h3', { text: 'Đổi mật khẩu (bắt buộc xác nhận Email + 2FA)' }),
              el('p', { text: 'Mật khẩu mới được băm (bcrypt) an toàn trên máy chủ Supabase. Mỗi lần đổi mật khẩu đều phải nhập mã xác nhận gửi về email và mã 6 số Google Authenticator.' }),
              el('div', { class: 'auth-actions' }, sendEmailBtn),
              el('form', {
                class: 'auth-form',
                onsubmit: async (ev) => {
                  ev.preventDefault();
                  if (newPassInput.value !== confirmPassInput.value) {
                    showNotice('Mật khẩu mới nhập lại không khớp.', 'error');
                    confirmPassInput.focus();
                    return;
                  }
                  if (factor && !normalizeTotpCode(totpPassInput.value)) {
                    showNotice('Mã Google Authenticator phải gồm đúng 6 chữ số.', 'error');
                    totpPassInput.focus();
                    return;
                  }
                  changePassBtn.disabled = true;
                  try {
                    state = await auth.changePasswordWithEmailAnd2FA({
                      emailCode: emailOtpInput.value,
                      newPassword: newPassInput.value,
                      totpCode: totpPassInput?.value,
                    });
                    emailCodeSent = false;
                    historyRows = null;
                    notice = { text: 'Đã đổi mật khẩu thành công (đã xác nhận email & 2FA)!', tone: '' };
                    render();
                  } catch (error) {
                    showNotice(error.message, 'error');
                    changePassBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: 'Mã xác nhận từ email' }), emailOtpInput),
                el('div', { class: 'auth-field' }, el('label', { text: 'Mật khẩu mới' }), newPassWrap, meter),
                el('div', { class: 'auth-field' }, el('label', { text: 'Nhập lại mật khẩu mới' }), confirmPassWrap),
                factor ? el('div', { class: 'auth-field' }, el('label', { text: 'Mã 6 số Google Authenticator' }), totpPassInput) : null,
                el('div', { class: 'auth-actions' }, changePassBtn),
              ),
            ),
          );

          // 3. Session lock policy & active sessions
          const prefs = state.prefs ?? getLocalPreferences();
          const idleSelect = el('select', {},
            ...[
              [0, 'Không tự khóa trong phiên'],
              [15, 'Tự khóa sau 15 phút'],
              [30, 'Tự khóa sau 30 phút'],
              [60, 'Tự khóa sau 60 phút'],
            ].map(([val, label]) => {
              const opt = el('option', { value: String(val), text: label });
              if (Number(prefs.idleLockMinutes) === val) opt.selected = true;
              return opt;
            }),
          );
          const eachTabCheck = el('input', { type: 'checkbox', checked: Boolean(prefs.require2faEachTab) });
          const saveLockBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Lưu thiết lập khóa phiên' });

          body.append(
            el('div', { class: 'auth-section' },
              el('h3', { text: 'Khóa phiên 2FA & quản lý thiết bị' }),
              el('form', {
                class: 'auth-form',
                onsubmit: async (ev) => {
                  ev.preventDefault();
                  saveLockBtn.disabled = true;
                  try {
                    const updated = await auth.updatePreferences({
                      idleLockMinutes: Number(idleSelect.value),
                      require2faEachTab: eachTabCheck.checked,
                    });
                    state = { ...state, prefs: updated };
                    showNotice('Đã lưu thiết lập khóa phiên 2FA.');
                  } catch (error) {
                    showNotice(error.message, 'error');
                  } finally {
                    saveLockBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: 'Tự yêu cầu nhập lại mã 2FA sau khoảng thời gian' }), idleSelect),
                el('label', { class: 'auth-check' }, eachTabCheck, el('span', { text: 'Yêu cầu xác nhận lại mã Google Authenticator mỗi khi mở tab mới' })),
                el('div', { class: 'auth-actions' }, saveLockBtn),
              ),
              el('div', { class: 'auth-actions' },
                el('button', {
                  type: 'button',
                  class: 'auth-btn',
                  text: 'Đăng xuất tất cả thiết bị khác',
                  onclick: async (ev) => {
                    ev.currentTarget.disabled = true;
                    try {
                      await auth.signOut({ scope: 'others' });
                      historyRows = null;
                      notice = { text: 'Đã đăng xuất khỏi tất cả các thiết bị khác.', tone: '' };
                    } catch (error) {
                      notice = { text: error.message, tone: 'error' };
                    }
                    render();
                  },
                }),
                el('button', {
                  type: 'button',
                  class: 'auth-btn danger',
                  text: 'Đăng xuất thiết bị này',
                  onclick: async () => {
                    state = await auth.signOut({ scope: 'local' });
                    updateSettingsButtonIndicators(state);
                    historyRows = null;
                    notice = { text: 'Đã đăng xuất khỏi thiết bị này.', tone: '' };
                    render();
                  },
                }),
              ),
            ),
          );
        }
      } else if (activeTab === 'history') {
        if (!state.user) {
          body.append(createNotice('Hãy đăng nhập để xem lịch sử đăng nhập và nhật ký bảo mật tài khoản của bạn.', 'warn'));
        } else {
          body.append(el('div', { class: 'auth-actions' },
            el('button', { type: 'button', class: 'auth-btn', text: historyLoading ? 'Đang tải…' : 'Tải lại lịch sử', disabled: historyLoading, onclick: loadHistory }),
          ));
          if (historyLoading) {
            body.append(el('p', { text: 'Đang tải lịch sử đăng nhập từ máy chủ…' }));
          } else if (!historyRows?.length) {
            body.append(el('p', { text: 'Chưa có bản ghi lịch sử đăng nhập nào.' }));
          } else {
            const ul = el('ul', { class: 'auth-history-list' });
            for (const row of historyRows) {
              const tone = row.status === 'failure' ? 'err' : row.status === 'warning' ? 'warn' : 'ok';
              const statusLabel = row.status === 'failure' ? 'Thất bại' : row.status === 'warning' ? 'Cảnh báo' : 'Thành công';
              ul.append(el('li', { class: 'auth-history-item' },
                el('div', { class: 'auth-history-main' },
                  el('strong', { text: EVENT_LABELS[row.event_type] || row.event_type }),
                  el('span', { class: 'auth-history-sub', text: [formatDateTime(row.created_at), row.device, row.path, row.detail].filter(Boolean).join(' · ') }),
                ),
                el('span', { class: `auth-badge ${tone}`, text: statusLabel }),
              ));
            }
            body.append(ul);
          }
        }
      } else if (activeTab === 'prefs' && showToolPrefs && activeTool === 'toeic') {
        const prefs = state.prefs ?? getLocalPreferences();
        const waitInput = el('input', { type: 'number', min: '0', max: '60', step: '1', value: String(prefs.defaultWaitSeconds) });
        const reuseCheck = el('input', { type: 'checkbox', checked: prefs.reuseCompletedSessions !== false });
        const chimeCheck = el('input', { type: 'checkbox', checked: prefs.playCompletionChime !== false });
        const desktopCheck = el('input', { type: 'checkbox', checked: prefs.desktopNotifications !== false });
        const savePrefsBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Lưu tùy chọn TOEIC' });

        body.append(
          el('div', { class: 'auth-section' },
            el('h3', { text: 'Tùy chọn riêng cho Trình luyện đề TOEIC' }),
            el('form', {
              class: 'auth-form',
              onsubmit: async (ev) => {
                ev.preventDefault();
                savePrefsBtn.disabled = true;
                try {
                  const updated = await auth.updatePreferences({
                    defaultWaitSeconds: Number(waitInput.value),
                    reuseCompletedSessions: reuseCheck.checked,
                    playCompletionChime: chimeCheck.checked,
                    desktopNotifications: desktopCheck.checked,
                  });
                  state = { ...state, prefs: updated };
                  showNotice(state.user ? 'Đã lưu và đồng bộ tùy chọn công cụ TOEIC.' : 'Đã lưu tùy chọn trên trình duyệt này.');
                } catch (error) {
                  showNotice(error.message, 'error');
                } finally {
                  savePrefsBtn.disabled = false;
                }
              },
            },
              el('div', { class: 'auth-field' }, el('label', { text: 'Thời gian chờ nộp bài mặc định khi lấy hàng loạt (giây)' }), waitInput),
              el('label', { class: 'auth-check' }, reuseCheck, el('span', { text: 'Tự tận dụng lượt thi đã hoàn thành trước đó khi lấy hàng loạt' })),
              el('label', { class: 'auth-check' }, chimeCheck, el('span', { text: 'Phát âm báo chuông nhẹ khi tải xong đề hàng loạt' })),
              el('label', { class: 'auth-check' }, desktopCheck, el('span', { text: 'Hiển thị thông báo desktop Windows khi tải xong' })),
              el('div', { class: 'auth-actions' },
                savePrefsBtn,
                el('button', {
                  type: 'button',
                  class: 'auth-btn',
                  text: 'Xóa bộ nhớ tạm công cụ TOEIC',
                  onclick: () => {
                    try {
                      for (const key of ['toeic-batch-last-issues', 'toeic-batch-student-code', 'toeic-batch-parent-path', 'toeic-batch-wait-seconds', 'toeic-batch-reuse-completed']) {
                        localStorage.removeItem(key);
                      }
                    } catch {}
                    showNotice('Đã xóa bộ nhớ tạm cục bộ của công cụ TOEIC trên trình duyệt này.');
                  },
                }),
              ),
            ),
          ),
        );
      }

      settingsDialog.append(head, body);
    }

    render();
    if (!settingsDialog.open) settingsDialog.showModal();
  }

  function showBlockingWall(state, onUnlocked, { requireAdmin = false } = {}) {
    document.body.dataset.authState = 'locked';
    if (!blockingWall) {
      blockingWall = el('div', { class: 'auth-blocking-wall' }, el('div', { class: 'auth-wall-card' }));
      document.body.prepend(blockingWall);
    }
    const card = blockingWall.firstElementChild;
    buildAuthContent(card, {
      state,
      initialTab: 'login',
      blocking: true,
      requireAdmin,
      onUnlocked: (nextState) => {
        blockingWall?.remove();
        blockingWall = null;
        document.body.dataset.authState = 'unlocked';
        updateSettingsButtonIndicators(nextState);
        onUnlocked?.(nextState);
      },
    });
  }

  function bindSettingsButtons() {
    document.querySelectorAll('#site-settings-btn').forEach((btn) => {
      if (btn.dataset.authBound) return;
      btn.dataset.authBound = '1';
      btn.addEventListener('click', () => openSettingsModal('account'));
    });
  }

  function bindProtectedLinks() {
    document.querySelectorAll('a[href]').forEach((link) => {
      let targetUrl;
      try { targetUrl = new URL(link.getAttribute('href'), location.href); } catch { return; }
      if (targetUrl.origin !== location.origin || !isProtectedPath(targetUrl.pathname)) return;
      if (link.dataset.authGated) return;
      link.dataset.authGated = '1';
      link.addEventListener('click', async (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const state = await auth.getState();
        updateSettingsButtonIndicators(state);
        if (state.access.status === 'unlocked' || state.access.status === 'bypass') {
          location.href = targetUrl.href;
          return;
        }
        await openAuthModal({
          initialTab: 'login',
          onUnlocked: () => { location.href = targetUrl.href; },
        });
      });
    });
  }

  function watchRecoveryEvent() {
    const isRecoveryUrl = () => new URLSearchParams(location.search).get('auth') === 'recovery'
      || /type=recovery\b/i.test(location.hash);

    auth.onAuthChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        openAuthModal({ initialTab: 'recovery' });
      }
      auth.getState().then(updateSettingsButtonIndicators).catch(() => {});
    });

    if (isRecoveryUrl()) {
      auth.getState().then((state) => {
        if (state.user) openAuthModal({ initialTab: 'recovery' });
      }).catch(() => {});
    }
  }

  // Used on / and /cong-cu/
  async function initPublicSiteAuth() {
    applyAppearanceAndLanguage(getLocalPreferences());
    bindSettingsButtons();
    bindProtectedLinks();
    watchRecoveryEvent();
    const state = await auth.getState();
    applyAppearanceAndLanguage(state.prefs ?? getLocalPreferences());
    updateSettingsButtonIndicators(state);
  }

  // Used on /c/tDPZmkPxYt3y/, /c/PfiCdzKgbXp_/, /tool/, and /admin/ (direct link protection!)
  async function guardProtectedToolPage({ requireAdmin = false } = {}) {
    applyAppearanceAndLanguage(getLocalPreferences());
    bindSettingsButtons();
    watchRecoveryEvent();
    let checkingEl = el('div', { class: 'auth-checking-wall' },
      el('div', { class: 'auth-checking-card' },
        el('span', { class: 'auth-spinner', 'aria-hidden': 'true' }),
        el('span', { text: requireAdmin ? t('auth.checking_admin') : t('auth.checking_tool') }),
      ),
    );
    document.body.dataset.authState = 'checking';
    document.body.prepend(checkingEl);

    let state;
    try {
      state = await auth.getState({ requireAdmin });
    } catch (error) {
      checkingEl.remove();
      document.body.dataset.authState = 'locked';
      const retryWall = el('div', { class: 'auth-blocking-wall' },
        el('div', { class: 'auth-wall-card' },
          el('div', { class: 'auth-head' }, el('div', {}, el('h2', { text: 'Không kiểm tra được phiên đăng nhập' }))),
          el('div', { class: 'auth-body' },
            createNotice(error?.message || 'Không kết nối được tới máy chủ xác thực. Hãy kiểm tra kết nối mạng.', 'error'),
            el('div', { class: 'auth-actions' },
              el('button', { type: 'button', class: 'auth-btn primary', text: 'Thử lại', onclick: () => location.reload() }),
              !requireAdmin ? el('a', { href: '/cong-cu/', text: t('footer.back_tools') }) : null,
            ),
          ),
        ),
      );
      document.body.prepend(retryWall);
      return null;
    }
    checkingEl.remove();
    checkingEl = null;
    updateSettingsButtonIndicators(state);

    let unlockedState = state;
    if (state.access.status === 'unlocked' || state.access.status === 'bypass') {
      document.body.dataset.authState = 'unlocked';
    } else {
      unlockedState = await new Promise((resolve) => {
        showBlockingWall(state, (next) => resolve(next), { requireAdmin });
      });
    }

    // Show optional system announcement banner set by Admin on TOEIC tool pages
    if (!requireAdmin && unlockedState?.appSettings?.announcement) {
      const main = document.querySelector('main');
      if (main && !document.querySelector('#site-announcement-banner')) {
        main.prepend(el('div', {
          id: 'site-announcement-banner',
          class: 'auth-notice warn',
          role: 'status',
          text: `Thông báo: ${unlockedState.appSettings.announcement}`,
        }));
      }
    }

    // Re-lock immediately if the user signs out from Settings or another tab!
    auth.onAuthChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        const next = await auth.getState({ requireAdmin });
        updateSettingsButtonIndicators(next);
        if (next.access.status !== 'unlocked' && next.access.status !== 'bypass') {
          showBlockingWall(next, requireAdmin ? () => location.reload() : undefined, { requireAdmin });
        }
      }
    });

    return unlockedState;
  }

  return {
    initPublicSiteAuth,
    guardProtectedToolPage,
    openAuthModal,
    openSettingsModal,
  };
}
