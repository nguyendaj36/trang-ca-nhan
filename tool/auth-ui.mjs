import {
  EVENT_LABELS,
  canShowSignupOption,
  detectActiveTool,
  getAuthService,
  getLocalPreferences,
  isProtectedPath,
  isSignupBlocked,
  mirrorPreferencesToLocal,
  normalizeEmailOtpCode,
  resolveToolAccess,
  shouldShowToolPreferencesTab,
  validatePasswordStrength,
} from './auth-core.mjs?v=3a5ab28039';
import { applyAppearanceAndLanguage, t } from './i18n.mjs?v=3a5ab28039';
import { showToast } from './toast.mjs?v=3a5ab28039';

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
        btn.title = `${t('nav.settings')} · ${state.user?.email || ''}`;
      } else if (state?.user) {
        btn.dataset.authDot = 'partial';
        btn.title = `${t('nav.settings')} · ${state.user.email}`;
      } else {
        delete btn.dataset.authDot;
        btn.title = t('settings.title');
      }
    }
  }

  function buildAuthContent(container, { state, initialTab = 'login', blocking = false, requireAdmin = false, toolId = null, onUnlocked, onClose }) {
    let view = initialTab;
    let currentState = state;
    let pendingVerifyEmail = '';
    let otpSentInDialog = false;

    const showFeedback = (text, tone = 'success') => {
      if (text) showToast(text, tone);
    };

    const syncViewFromStatus = (status) => {
      if (status === 'unconfigured') return 'unconfigured';
      if (status === 'tool_disabled') return 'tool_disabled';
      if (status === 'tool_suspended') return 'tool_suspended';
      if (status === 'tool_hidden') return 'tool_hidden';
      if (status === 'banned') return 'banned';
      if (status === 'pending_approval') return 'pending_approval';
      if (status === 'maintenance') return 'maintenance';
      if (status === 'forbidden') return 'forbidden';
      if (status === 'needs_email_otp') return 'verify_email_otp';
      if (status === 'needs_email_verification') return 'verify_email';
      return null;
    };

    if (initialTab === 'recovery') view = 'recovery';
    else view = syncViewFromStatus(currentState.access.status) ?? initialTab;

    async function refreshAndRoute() {
      currentState = await auth.getState({ requireAdmin, toolId });
      updateSettingsButtonIndicators(currentState);
      if (currentState.access.status === 'unlocked') {
        onUnlocked?.(currentState);
        return;
      }
      view = syncViewFromStatus(currentState.access.status) ?? 'login';
      render();
    }

    function render() {
      container.replaceChildren();
      const showSignupTab = canShowSignupOption({ requireAdmin });
      const signupBlocked = isSignupBlocked({ appSettings: currentState.appSettings });
      if (!showSignupTab && view === 'signup') view = 'login';

      let titleText = requireAdmin ? t('auth.title.admin_login') : t('auth.title.login');
      let subtitleText = requireAdmin ? t('auth.subtitle.admin_login') : '';
      if (view === 'verify_email_otp') {
        titleText = t('auth.title.verify_email_otp');
        subtitleText = t('auth.subtitle.verify_email_otp');
      } else if (view === 'forgot') {
        titleText = t('auth.title.forgot');
        subtitleText = t('auth.subtitle.forgot');
      } else if (view === 'recovery') {
        titleText = t('auth.title.recovery');
        subtitleText = t('auth.subtitle.recovery');
      } else if (view === 'verify_email') {
        titleText = t('auth.title.verify_email');
        subtitleText = t('auth.subtitle.verify_email');
      } else if (view === 'tool_suspended') {
        titleText = 'Công cụ đang tạm ngưng';
      } else if (view === 'tool_disabled') {
        titleText = 'Công cụ đang tắt';
      } else if (view === 'tool_hidden') {
        titleText = 'Công cụ không khả dụng';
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

      if (view === 'unconfigured') {
        body.append(
          createNotice('Chưa cấu hình kết nối Supabase (Project URL & Anon Key) trong public/auth-config.mjs. Công cụ đang tạm khóa an toàn cho đến khi hoàn tất cấu hình.', 'warn'),
          el('p', { text: 'Xem hướng dẫn từng bước trong tệp supabase/SETUP.md để cấu hình Supabase và xác nhận mã qua email.' }),
        );
      } else if (view === 'tool_disabled' || view === 'tool_suspended' || view === 'tool_hidden') {
        const msg = currentState.access.reason || (view === 'tool_hidden'
          ? 'Công cụ này hiện không khả dụng.'
          : view === 'tool_suspended'
            ? 'Công cụ này hiện đang tạm ngưng hoạt động.'
            : 'Công cụ này hiện đang tắt.');
        body.append(
          createNotice(msg, view === 'tool_suspended' ? 'warn' : 'error'),
          el('div', { class: 'auth-actions' },
            el('a', { href: '/cong-cu/', class: 'auth-btn primary', text: t('footer.back_tools') }),
          ),
        );
      } else if (view === 'banned' || view === 'pending_approval' || view === 'maintenance' || view === 'forbidden') {
        const msg = view === 'banned'
          ? `Tài khoản ${currentState.user?.email || ''} hiện đang bị khóa.${currentState.access.reason ? ` Lý do: ${currentState.access.reason}` : ''}`
          : view === 'pending_approval'
            ? `Tài khoản ${currentState.user?.email || ''} đã tạo thành công và đang chờ quản trị viên phê duyệt trước khi sử dụng công cụ.`
            : view === 'maintenance'
              ? (currentState.access.reason || 'Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau.')
              : `Tài khoản ${currentState.user?.email || ''} không có quyền quản trị (Admin) để truy cập trang này.`;
        body.append(createNotice(msg, view === 'banned' || view === 'forbidden' ? 'error' : 'warn'));
        if (view === 'forbidden') {
          body.append(el('p', { class: 'auth-strength', text: 'Nếu bạn là chủ dự án vừa cài trang Quản trị, hãy chạy tệp supabase/admin-schema.sql trong Supabase SQL Editor để cấp quyền Admin rồi bấm "Kiểm tra lại".' }));
        }
        body.append(
          el('div', { class: 'auth-actions' },
            el('button', {
              type: 'button',
              class: 'auth-btn',
              text: t('auth.btn.recheck'),
              onclick: () => refreshAndRoute(),
            }),
            el('button', {
              type: 'button',
              class: 'auth-btn danger',
              text: t('auth.btn.logout'),
              onclick: async () => {
                await auth.signOut({ scope: 'local' }).catch(() => {});
                otpSentInDialog = false;
                view = 'login';
                await refreshAndRoute();
              },
            }),
          ),
        );
      } else if (view === 'verify_email') {
        const targetEmail = pendingVerifyEmail || currentState.user?.email || '';
        const codeInput = el('input', {
          type: 'text',
          inputmode: 'numeric',
          autocomplete: 'one-time-code',
          maxlength: '8',
          placeholder: '000000',
          required: true,
          class: 'auth-otp-input',
        });
        const verifyBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: t('auth.btn.verify_signup') });
        const resendBtn = el('button', {
          type: 'button',
          class: 'auth-btn',
          text: t('auth.btn.resend_signup'),
          onclick: async () => {
            resendBtn.disabled = true;
            try {
              await auth.resendVerificationEmail(targetEmail);
              showFeedback(t('auth.notice.signup_resent', { email: targetEmail }));
              codeInput.focus();
            } catch (error) {
              showFeedback(error.message, 'error');
            } finally {
              resendBtn.disabled = false;
            }
          },
        });

        body.append(
          createNotice(t('auth.notice.verify_signup', { email: targetEmail })),
          el('form', {
            class: 'auth-form',
            onsubmit: async (ev) => {
              ev.preventDefault();
              if (!normalizeEmailOtpCode(codeInput.value)) {
                showFeedback(t('auth.err.otp_format'), 'error');
                codeInput.focus();
                return;
              }
              verifyBtn.disabled = true;
              try {
                await auth.verifySignupEmailOtp({ email: targetEmail, code: codeInput.value });
                showFeedback(t('auth.btn.verify_signup') + '!', 'success');
                await refreshAndRoute();
              } catch (error) {
                showFeedback(error.message, 'error');
                verifyBtn.disabled = false;
                codeInput.focus();
                codeInput.select();
              }
            },
          },
            el('div', { class: 'auth-field' },
              el('label', { text: t('auth.label.email_otp') }),
              codeInput,
            ),
            el('p', { class: 'auth-strength', text: t('auth.email_otp_link_hint') }),
            verifyBtn,
            el('div', { class: 'auth-actions' },
              resendBtn,
              el('button', {
                type: 'button',
                class: 'auth-btn',
                text: t('auth.back_login'),
                onclick: () => { view = 'login'; render(); },
              }),
            ),
          ),
        );
        queueMicrotask(() => codeInput.focus());
      } else if (view === 'verify_email_otp') {
        const targetEmail = currentState.user?.email || pendingVerifyEmail || '';
        const reasonNote = currentState.access.reason === 'idle_timeout'
          ? 'Phiên làm việc đã hết thời gian khóa tự động. Hãy gửi và nhập mã xác nhận qua email để tiếp tục.'
          : currentState.access.reason === 'new_tab'
            ? 'Cài đặt bảo mật yêu cầu xác nhận mã email mỗi khi mở tab mới.'
            : otpSentInDialog
              ? `Đã gửi mã xác nhận tới ${targetEmail}. Hãy mở hộp thư (kể cả mục Spam) và nhập mã xác nhận bên dưới.`
              : `Tài khoản ${targetEmail} đã đăng nhập bằng mật khẩu. Bấm gửi mã xác nhận qua email rồi nhập mã để hoàn tất.`;

        const codeInput = el('input', {
          type: 'text',
          inputmode: 'numeric',
          autocomplete: 'one-time-code',
          maxlength: '8',
          placeholder: '000000',
          required: true,
          class: 'auth-otp-input',
        });
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: t('auth.btn.verify_email_otp') });
        const sendBtn = el('button', {
          type: 'button',
          class: 'auth-btn',
          text: otpSentInDialog ? t('auth.btn.resend_email_otp') : t('auth.btn.send_email_otp'),
          onclick: async () => {
            sendBtn.disabled = true;
            try {
              await auth.sendLoginEmailOtp(targetEmail);
              otpSentInDialog = true;
              sendBtn.textContent = t('auth.btn.resend_email_otp');
              showFeedback(`Đã gửi mã xác nhận tới ${targetEmail}. Hãy kiểm tra hộp thư (kể cả mục Spam).`);
              codeInput.focus();
            } catch (error) {
              showFeedback(error.message, 'error');
            } finally {
              sendBtn.disabled = false;
            }
          },
        });

        const form = el('form', {
          class: 'auth-form',
          onsubmit: async (ev) => {
            ev.preventDefault();
            if (!normalizeEmailOtpCode(codeInput.value)) {
              showFeedback('Mã xác nhận từ email phải gồm 6 đến 8 chữ số.', 'error');
              codeInput.focus();
              return;
            }
            submitBtn.disabled = true;
            try {
              await auth.verifyLoginEmailOtp({ email: targetEmail, code: codeInput.value, requireAdmin });
              otpSentInDialog = false;
              showFeedback('Đăng nhập thành công!', 'success');
              await refreshAndRoute();
            } catch (error) {
              showFeedback(error.message, 'error');
              submitBtn.disabled = false;
              codeInput.focus();
              codeInput.select();
            }
          },
        },
          createNotice(reasonNote, otpSentInDialog ? '' : 'warn'),
          el('div', { class: 'auth-field' },
            el('label', { text: t('auth.label.email_otp') }),
            codeInput,
          ),
          el('p', { class: 'auth-strength', text: t('auth.email_otp_link_hint') }),
          submitBtn,
          el('div', { class: 'auth-actions' },
            sendBtn,
            el('button', {
              type: 'button',
              class: 'auth-btn',
              text: t('auth.btn.logout'),
              onclick: async () => {
                await auth.signOut({ scope: 'local' }).catch(() => {});
                otpSentInDialog = false;
                showFeedback('Đã đăng xuất khỏi tài khoản.', 'success');
                view = 'login';
                await refreshAndRoute();
              },
            }),
          ),
        );
        body.append(form);
        queueMicrotask(() => codeInput.focus());
      } else if (view === 'recovery') {
        const { input: passInput, wrap: passWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.min8') });
        const { input: confirmInput, wrap: confirmWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.confirm') });
        const meter = el('div', { class: 'auth-strength' });
        attachPasswordStrengthMeter(passInput, meter);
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
                await auth.completePasswordRecovery({ newPassword: passInput.value });
                try { history.replaceState(null, '', location.pathname); } catch {}
                showFeedback('Đã đặt lại mật khẩu thành công!', 'success');
                await refreshAndRoute();
              } catch (error) {
                showFeedback(error.message, 'error');
                submitBtn.disabled = false;
              }
            },
          },
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.new_password') }), passWrap, meter),
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.confirm_new_password') }), confirmWrap),
            submitBtn,
          ),
        );
      } else if (view === 'forgot') {
        const emailInput = el('input', { type: 'email', autocomplete: 'email', required: true, placeholder: t('auth.placeholder.email') });
        const submitBtn = el('button', { type: 'submit', class: 'auth-btn primary auth-btn-full', text: t('auth.btn.send_reset') });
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
            el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.email') }), emailInput),
            submitBtn,
            el('div', { class: 'auth-sub-row' },
              el('button', {
                type: 'button',
                class: 'auth-subtle-link',
                text: t('auth.back_login'),
                onclick: () => { view = 'login'; render(); },
              }),
            ),
          ),
        );
        queueMicrotask(() => emailInput.focus());
      } else {
        // Show Đăng nhập | Tạo tài khoản tabs on normal pages (never on /admin/)
        if (showSignupTab) {
          const tabs = el('div', { class: 'auth-tabs auth-tabs-segmented', role: 'tablist' },
            el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(view === 'login'), text: t('auth.tab.login'), onclick: () => { view = 'login'; render(); } }),
            el('button', {
              type: 'button',
              class: 'auth-tab',
              role: 'tab',
              'aria-selected': String(view === 'signup'),
              text: t('auth.tab.signup'),
              onclick: () => {
                view = 'signup';
                if (signupBlocked) showFeedback(t('auth.signup_locked_note'), 'error');
                render();
              },
            }),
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
                const res = await auth.signIn({ email: emailInput.value, password: passInput.value, requireAdmin });
                currentState = res.state;
                pendingVerifyEmail = emailInput.value.trim().toLowerCase();
                otpSentInDialog = Boolean(res.otpSent);
                if (res.otpWarning) {
                  showFeedback(res.otpWarning, 'error');
                } else if (res.otpSent) {
                  showFeedback(`Đã gửi mã xác nhận tới ${pendingVerifyEmail}.`, 'success');
                }
                await refreshAndRoute();
              } catch (error) {
                if (/chưa được xác minh/i.test(error.message)) {
                  pendingVerifyEmail = emailInput.value.trim();
                  view = 'verify_email';
                  showFeedback(error.message, 'error');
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
                el('button', { type: 'button', class: 'auth-subtle-link', text: t('auth.forgot_link'), onclick: () => { view = 'forgot'; render(); } }),
              ),
            ),
            submitBtn,
          ));
          queueMicrotask(() => emailInput.focus());
        } else if (view === 'signup' && signupBlocked) {
          body.append(
            el('p', { class: 'auth-strength', text: t('auth.signup_locked_note') }),
            el('div', { class: 'auth-sub-row' },
              el('button', {
                type: 'button',
                class: 'auth-subtle-link',
                text: t('auth.back_login'),
                onclick: () => { view = 'login'; render(); },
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
                  showFeedback(t('auth.notice.verify_signup', { email: pendingVerifyEmail }), 'success');
                  view = 'verify_email';
                  render();
                } else {
                  showFeedback('Tạo tài khoản thành công!', 'success');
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

  async function openAuthModal({ initialTab = 'login', requireAdmin = false, toolId = null, onUnlocked } = {}) {
    const state = await auth.getState({ requireAdmin, toolId });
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
      toolId,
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
    let historyRows = null;
    let historyLoading = false;
    let emailCodeSent = false;

    const showNotice = (text, tone = 'success') => {
      if (text) showToast(text, tone);
    };

    async function loadHistory() {
      if (!state.user) return;
      historyLoading = true;
      render();
      try {
        historyRows = await auth.getLoginHistory(40);
      } catch (error) {
        showNotice(error.message, 'error');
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
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'account'), text: t('settings.tab.account'), onclick: () => { activeTab = 'account'; render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'security'), text: t('settings.tab.security'), onclick: () => { activeTab = 'security'; render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'history'), text: t('settings.tab.history'), onclick: () => { activeTab = 'history'; if (historyRows === null && state.user) loadHistory(); else render(); } }),
        el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'appearance'), text: t('settings.tab.appearance'), onclick: () => { activeTab = 'appearance'; render(); } }),
        showToolPrefs ? el('button', { type: 'button', class: 'auth-tab', role: 'tab', 'aria-selected': String(activeTab === 'prefs'), text: t('settings.tab.tool_prefs'), onclick: () => { activeTab = 'prefs'; render(); } }) : null,
      );
      body.append(tabs);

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
                  el('span', { class: 'auth-badge ok', text: t('settings.profile.badge_email_auth') }),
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
                    showNotice('Đã cập nhật tên hiển thị.', 'success');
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
                      showNotice('Đã đăng xuất khỏi thiết bị này.', 'success');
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
          showNotice(state.user ? t('appearance.saved_cloud') : t('appearance.saved_local'), 'success');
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
          body.append(createNotice('Hãy đăng nhập tài khoản để đổi mật khẩu và quản lý phiên đăng nhập.', 'warn'));
        } else {
          // 1. Change password with Email OTP
          const emailOtpInput = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: 'Nhập mã xác nhận nhận trong email', required: true });
          const { input: newPassInput, wrap: newPassWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.min8') });
          const { input: confirmPassInput, wrap: confirmPassWrap } = makePasswordInput({ autocomplete: 'new-password', required: true, minlength: '8', placeholder: t('auth.placeholder.confirm') });
          const meter = el('div', { class: 'auth-strength' });
          attachPasswordStrengthMeter(newPassInput, meter);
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
              el('h3', { text: 'Đổi mật khẩu (xác nhận qua Email)' }),
              el('p', { text: 'Mật khẩu mới được băm (bcrypt) an toàn trên máy chủ Supabase. Mỗi lần đổi mật khẩu đều cần nhập mã xác nhận gửi về email.' }),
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
                  changePassBtn.disabled = true;
                  try {
                    state = await auth.changePasswordWithEmail({
                      emailCode: emailOtpInput.value,
                      newPassword: newPassInput.value,
                    });
                    emailCodeSent = false;
                    historyRows = null;
                    showNotice('Đã đổi mật khẩu thành công!', 'success');
                    render();
                  } catch (error) {
                    showNotice(error.message, 'error');
                    changePassBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: 'Mã xác nhận từ email' }), emailOtpInput),
                el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.new_password') }), newPassWrap, meter),
                el('div', { class: 'auth-field' }, el('label', { text: t('auth.label.confirm_new_password') }), confirmPassWrap),
                el('div', { class: 'auth-actions' }, changePassBtn),
              ),
            ),
          );

          // 2. Session lock policy & active sessions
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
              el('h3', { text: 'Khóa phiên xác nhận Email & quản lý thiết bị' }),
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
                    showNotice('Đã lưu thiết lập khóa phiên.');
                  } catch (error) {
                    showNotice(error.message, 'error');
                  } finally {
                    saveLockBtn.disabled = false;
                  }
                },
              },
                el('div', { class: 'auth-field' }, el('label', { text: 'Tự yêu cầu xác nhận lại mã email sau khoảng thời gian' }), idleSelect),
                el('label', { class: 'auth-check' }, eachTabCheck, el('span', { text: 'Yêu cầu xác nhận lại mã email mỗi khi mở tab mới' })),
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
                      showNotice('Đã đăng xuất khỏi tất cả các thiết bị khác.', 'success');
                    } catch (error) {
                      showNotice(error.message, 'error');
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
                    showNotice('Đã đăng xuất khỏi thiết bị này.', 'success');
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

  function showBlockingWall(state, onUnlocked, { requireAdmin = false, toolId = null } = {}) {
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
      toolId,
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

  function applyCatalogToolVisibility(state) {
    const cards = Array.from(document.querySelectorAll('[data-tool-card]'));
    if (!cards.length) return;
    const isAdmin = state?.profile?.role === 'admin' && Boolean(state?.emailOtpVerified);
    let visibleCount = 0;

    for (const card of cards) {
      const toolId = card.dataset.toolCard;
      const access = resolveToolAccess({ toolId, tools: state?.toolsById, isAdmin });
      card.querySelector('.tool-status-tag')?.remove();
      card.classList.remove('is-tool-disabled', 'is-tool-suspended');
      card.hidden = false;

      // Both 'hidden' (unlisted) and 'disabled' (off) hide the card from /cong-cu/ for regular users.
      // 'suspended' stays visible so users still see the tool and receive a notice when clicking it.
      if (!access.visibleInCatalog) {
        card.hidden = true;
        continue;
      }
      visibleCount++;

      const copy = card.querySelector('.project-copy');
      if (isAdmin && access.status !== 'enabled') {
        const stateText = access.status === 'disabled'
          ? 'Admin · Đang tắt (chặn link)'
          : access.status === 'suspended'
            ? 'Admin · Đang tạm ngưng (người dùng bấm vào sẽ hiện thông báo)'
            : 'Admin · Đang ẩn khỏi trang Công cụ (vẫn mở được bằng link)';
        copy?.prepend(el('span', { class: 'tool-status-tag admin-preview', text: stateText }));
      } else if (!isAdmin && access.status === 'suspended') {
        card.classList.add('is-tool-suspended');
        copy?.prepend(el('span', { class: 'tool-status-tag suspended', text: 'Đang tạm ngưng' }));
      }
    }

    document.querySelectorAll('[data-tool-link]').forEach((link) => {
      const subToolId = link.dataset.toolLink;
      const subAccess = resolveToolAccess({ toolId: subToolId, tools: state?.toolsById, isAdmin });
      link.classList.remove('is-tool-disabled', 'is-tool-suspended');
      link.hidden = !subAccess.visibleInCatalog;
      if (!isAdmin && subAccess.status === 'suspended') {
        link.classList.add('is-tool-suspended');
      }
    });

    const projectsWrap = document.querySelector('.projects');
    if (projectsWrap) {
      let emptyEl = document.querySelector('#catalog-empty-tools');
      if (visibleCount === 0) {
        if (!emptyEl) {
          emptyEl = el('aside', { id: 'catalog-empty-tools', class: 'next', text: 'Hiện chưa có công cụ công khai nào.' });
          projectsWrap.after(emptyEl);
        }
        emptyEl.hidden = false;
      } else if (emptyEl) {
        emptyEl.hidden = true;
      }
    }
  }

  function applyToeicSubToolControls(state) {
    const isAdmin = state?.profile?.role === 'admin' && Boolean(state?.emailOtpVerified);
    const subConfigs = [
      { id: 'toeic_batch', tabSelector: '#batch-tab', hash: '#hang-loat' },
      { id: 'toeic_practice', tabSelector: '#practice-tab', hash: '#lam-test' },
    ];
    for (const cfg of subConfigs) {
      const tab = document.querySelector(cfg.tabSelector);
      if (!tab) continue;
      const access = resolveToolAccess({ toolId: cfg.id, tools: state?.toolsById, isAdmin });
      tab.classList.remove('is-tool-suspended');
      if (!access.visibleInCatalog) {
        tab.hidden = true;
      } else if (!access.allowed && access.status === 'suspended') {
        // Keep tab visible when suspended, intercept clicks and show notice toast
        tab.hidden = false;
        tab.classList.add('is-tool-suspended');
        if (!tab.dataset.suspendedBound) {
          tab.dataset.suspendedBound = '1';
          tab.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopImmediatePropagation();
            showToast(access.message || 'Tính năng này hiện đang tạm ngưng.', 'error');
          }, true);
        }
      }
      // Both 'disabled' and 'suspended' block direct hash access; 'hidden' still allows opening via direct URL!
      const enforceBlockedHash = () => {
        if (!access.allowed && location.hash === cfg.hash) {
          location.hash = '#lay-de';
          showToast(access.message || (access.status === 'suspended' ? 'Tính năng này hiện đang tạm ngưng.' : 'Tính năng này hiện đang tắt.'), 'error');
        }
      };
      enforceBlockedHash();
      if (!access.allowed && !tab.dataset.hashGuardBound) {
        tab.dataset.hashGuardBound = '1';
        window.addEventListener('hashchange', enforceBlockedHash);
      }
    }
  }

  function bindProtectedLinks() {
    document.querySelectorAll('a[href]').forEach((link) => {
      let targetUrl;
      try { targetUrl = new URL(link.getAttribute('href'), location.href); } catch { return; }
      if (targetUrl.origin !== location.origin) return;
      const isProtected = isProtectedPath(targetUrl.pathname);
      const isPublicManagedTool = !isProtected && targetUrl.pathname.startsWith('/blockchain');
      if (!isProtected && !isPublicManagedTool) return;
      if (link.dataset.authGated) return;
      link.dataset.authGated = '1';
      link.addEventListener('click', async (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const targetToolId = targetUrl.pathname.startsWith('/blockchain')
          ? 'blockchain'
          : targetUrl.pathname.includes('PfiCdzKgbXp_')
            ? 'toeic_practice'
            : targetUrl.hash === '#hang-loat'
              ? 'toeic_batch'
              : 'toeic';
        const state = await auth.getState({ toolId: targetToolId });
        updateSettingsButtonIndicators(state);
        if (isPublicManagedTool) {
          if (state.toolAccess && !state.toolAccess.allowed) {
            showToast(state.toolAccess.message || 'Công cụ này hiện đang tạm ngưng hoạt động.', 'error');
            return;
          }
          location.href = targetUrl.href;
          return;
        }
        if (state.access.status === 'tool_disabled' || state.access.status === 'tool_suspended' || state.access.status === 'tool_hidden') {
          showToast(state.access.reason || 'Công cụ này hiện đang tạm ngưng hoạt động.', 'error');
          return;
        }
        if (state.access.status === 'unlocked' || state.access.status === 'bypass') {
          location.href = targetUrl.href;
          return;
        }
        await openAuthModal({
          initialTab: 'login',
          toolId: targetToolId,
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
    applyCatalogToolVisibility(state);
  }

  // Used on /c/tDPZmkPxYt3y/, /c/PfiCdzKgbXp_/, /tool/, /blockchain/, and /admin/ (direct link protection!)
  async function guardProtectedToolPage({ requireAdmin = false, toolId = null } = {}) {
    applyAppearanceAndLanguage(getLocalPreferences());
    bindSettingsButtons();
    watchRecoveryEvent();
    const activeToolId = requireAdmin
      ? null
      : (toolId
        || (location.pathname.startsWith('/blockchain')
          ? 'blockchain'
          : location.pathname.includes('PfiCdzKgbXp_')
            ? 'toeic_practice'
            : location.hash === '#hang-loat'
              ? 'toeic_batch'
              : 'toeic'));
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
      state = await auth.getState({ requireAdmin, toolId: activeToolId });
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
        showBlockingWall(state, (next) => resolve(next), { requireAdmin, toolId: activeToolId });
      });
    }

    // Apply TOEIC sub-tool visibility (batch / practice) and Admin preview notice
    if (!requireAdmin && unlockedState) {
      if (activeToolId !== 'blockchain') applyToeicSubToolControls(unlockedState);
      if (unlockedState.toolAccess?.bypassedByAdmin) {
        const statusWord = unlockedState.toolAccess.status === 'suspended' ? 'Đang tạm ngưng' : 'Đang tắt';
        showToast(`Chế độ Admin: Công cụ này hiện ở trạng thái "${statusWord}" đối với người dùng.`, 'success');
      }
      if (unlockedState.appSettings?.announcement) {
        showToast(`Thông báo: ${unlockedState.appSettings.announcement}`, 'success');
      }
    }

    // Re-lock immediately if the user signs out from Settings or another tab!
    auth.onAuthChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        const next = await auth.getState({ requireAdmin, toolId: activeToolId });
        updateSettingsButtonIndicators(next);
        if (next.access.status !== 'unlocked' && next.access.status !== 'bypass') {
          showBlockingWall(next, requireAdmin ? () => location.reload() : undefined, { requireAdmin, toolId: activeToolId });
        }
      }
    });

    return unlockedState;
  }

  // Used on public tools that do NOT require login (e.g. /blockchain/),
  // while still honoring Admin tool status controls (enabled / suspended / hidden / disabled).
  async function guardPublicToolPage({ toolId = 'blockchain' } = {}) {
    applyAppearanceAndLanguage(getLocalPreferences());
    let state;
    try {
      state = await auth.getState({ toolId });
    } catch {
      // Fail-open on network errors so a public tool never gets stuck hidden
      document.body.dataset.authState = 'unlocked';
      return null;
    }
    if (state.toolAccess && !state.toolAccess.allowed) {
      const blockedStatus = state.toolAccess.status === 'suspended' ? 'tool_suspended' : 'tool_disabled';
      showBlockingWall({
        ...state,
        access: {
          status: blockedStatus,
          reason: state.toolAccess.message || (blockedStatus === 'tool_suspended'
            ? 'Công cụ này hiện đang tạm ngưng hoạt động.'
            : 'Công cụ này hiện đang tắt.'),
        },
      }, null, { requireAdmin: false, toolId });
      return null;
    }
    document.body.dataset.authState = 'unlocked';
    if (state.toolAccess?.bypassedByAdmin) {
      const statusWord = state.toolAccess.status === 'suspended' ? 'Đang tạm ngưng' : 'Đang tắt';
      showToast(`Chế độ Admin: Công cụ này hiện ở trạng thái "${statusWord}" đối với người dùng.`, 'success');
    }
    return state;
  }

  return {
    initPublicSiteAuth,
    guardProtectedToolPage,
    guardPublicToolPage,
    openAuthModal,
    openSettingsModal,
  };
}
