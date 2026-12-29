import { EVENT_LABELS, getAuthService } from './auth-core.mjs?v=3a5ab28039';
import { createAuthUi } from './auth-ui.mjs?v=3a5ab28039';
import { onUiPreferencesChange, t } from './i18n.mjs?v=3a5ab28039';
import { showToast } from './toast.mjs?v=3a5ab28039';

const AUDIT_ACTION_LABELS = {
  update_user: 'Cập nhật tài khoản người dùng',
  update_settings: 'Cập nhật cài đặt hệ thống',
  update_tool: 'Cập nhật trạng thái công cụ',
};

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
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function formatDateShort(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function isMissingAdminSchemaError(error) {
  const msg = String(error?.message || error || '').toLowerCase();
  return msg.includes('could not find the function')
    || msg.includes('admin_get_overview')
    || msg.includes('does not exist')
    || msg.includes('schema cache');
}

export function filterAdminUsers(users, { query = '', filter = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return (users ?? []).filter((u) => {
    if (filter === 'admin' && u.role !== 'admin') return false;
    if (filter === 'active' && (u.is_banned || !u.is_approved)) return false;
    if (filter === 'pending' && (u.is_banned || u.is_approved)) return false;
    if (filter === 'banned' && !u.is_banned) return false;
    if (filter === 'unverified' && u.email_confirmed_at) return false;
    if (!q) return true;
    const hay = `${u.email || ''} ${u.display_name || ''} ${u.admin_note || ''} ${u.ban_reason || ''}`.toLowerCase();
    return hay.includes(q);
  });
}

export function countAdminUsersByFilter(users) {
  const list = users ?? [];
  return {
    all: list.length,
    admin: list.filter((u) => u.role === 'admin').length,
    active: list.filter((u) => !u.is_banned && u.is_approved).length,
    pending: list.filter((u) => !u.is_banned && !u.is_approved).length,
    banned: list.filter((u) => u.is_banned).length,
    unverified: list.filter((u) => !u.email_confirmed_at).length,
  };
}

function createNotice(text, tone = '') {
  return el('div', { class: `auth-notice ${tone}`.trim(), role: 'status', text });
}

async function initAdminDashboard() {
  const authUi = createAuthUi();
  const auth = getAuthService();

  const unlockedState = await authUi.guardProtectedToolPage({ requireAdmin: true });
  if (!unlockedState || unlockedState.access?.status !== 'unlocked') return;

  const currentAdminId = unlockedState.user?.id || '';
  const identityEl = document.querySelector('#admin-identity');
  const heroPillsEl = document.querySelector('#admin-hero-pills');
  const refreshBtn = document.querySelector('#admin-refresh-btn');
  const globalAlertEl = document.querySelector('#admin-global-alert');
  const tabButtons = Array.from(document.querySelectorAll('.admin-tab[data-tab]'));
  const usersTabCountEl = document.querySelector('#tab-count-users');
  const toolsTabCountEl = document.querySelector('#tab-count-tools');
  const panels = {
    overview: document.querySelector('#admin-panel-overview'),
    users: document.querySelector('#admin-panel-users'),
    tools: document.querySelector('#admin-panel-tools'),
    logs: document.querySelector('#admin-panel-logs'),
    settings: document.querySelector('#admin-panel-settings'),
  };
  const userDialog = document.querySelector('#admin-user-dialog');

  const updateIdentityText = () => {
    if (!identityEl) return;
    const name = unlockedState.profile?.display_name || unlockedState.user?.email || 'Admin';
    identityEl.textContent = t('admin.identity', { name, email: unlockedState.user?.email || '' });
  };
  updateIdentityText();

  const state = {
    activeTab: 'overview',
    loading: false,
    overview: null,
    users: [],
    tools: [],
    userQuery: '',
    userFilter: 'all',
    usersFeedback: { text: '', tone: '' },
    logsSubtab: 'logins',
    loginLogs: [],
    auditLogs: [],
    logStatusFilter: '',
    logSearchQuery: '',
    logUserFilter: null, // { id, email, displayName }
    logsLoading: false,
    settingsFeedback: { text: '', tone: '' },
    settingsSaving: false,
  };

  function showGlobalAlert(text, tone = 'error') {
    if (globalAlertEl) globalAlertEl.hidden = true;
    if (text) showToast(text, tone);
  }

  async function toggleSignupLock(btn) {
    const s = state.overview?.settings;
    if (!s) return;
    const nextAllowSignup = !(s.allow_signup !== false);
    if (btn) btn.disabled = true;
    try {
      const updated = await auth.adminUpdateAppSettings({
        allowSignup: nextAllowSignup,
        requireApproval: Boolean(s.require_approval),
        maintenanceMode: Boolean(s.maintenance_mode),
        maintenanceMessage: s.maintenance_message || '',
        defaultRequire2faEachTab: Boolean(s.default_require_2fa_each_tab),
        announcement: s.announcement || '',
      });
      state.overview.settings = updated;
      state.auditLogs = await auth.adminListAuditLogs(100).catch(() => state.auditLogs);
      renderHeroPills();
      showGlobalAlert(
        nextAllowSignup ? t('admin.signup.unlocked_banner') : t('admin.signup.locked_banner'),
        nextAllowSignup ? '' : 'warn',
      );
      renderActivePanel();
    } catch (error) {
      showGlobalAlert(error.message, 'error');
      if (btn) btn.disabled = false;
    }
  }

  function renderHeroPills() {
    if (!heroPillsEl) return;
    heroPillsEl.replaceChildren();
    const s = state.overview?.settings;
    if (!s) return;
    heroPillsEl.append(
      el('span', {
        class: `admin-hero-pill ${s.maintenance_mode ? 'err' : ''}`.trim(),
        text: s.maintenance_mode ? t('admin.pill.maintenance_on') : t('admin.pill.system_ok'),
      }),
      el('span', {
        class: `admin-hero-pill ${s.allow_signup !== false ? '' : 'err'}`.trim(),
        text: s.allow_signup !== false ? t('admin.pill.signup_on') : t('admin.pill.signup_off'),
      }),
    );
    if (s.require_approval) {
      heroPillsEl.append(el('span', { class: 'admin-hero-pill warn', text: t('admin.pill.approval_manual') }));
    }
    if (s.default_require_2fa_each_tab) {
      heroPillsEl.append(el('span', { class: 'admin-hero-pill', text: t('admin.pill.otp_tab_on') }));
    }
  }

  function updateTabCounts() {
    if (usersTabCountEl) {
      const counts = countAdminUsersByFilter(state.users);
      if (counts.pending > 0) {
        usersTabCountEl.textContent = `${counts.all} · ${counts.pending} chờ`;
        usersTabCountEl.className = 'admin-tab-count alert';
      } else {
        usersTabCountEl.textContent = String(counts.all);
        usersTabCountEl.className = 'admin-tab-count';
      }
    }
    if (toolsTabCountEl) {
      const total = state.tools.length;
      const offCount = state.tools.filter((tool) => tool.status !== 'enabled').length;
      if (offCount > 0) {
        toolsTabCountEl.textContent = `${total} · ${offCount} tắt/ẩn`;
        toolsTabCountEl.className = 'admin-tab-count alert';
      } else {
        toolsTabCountEl.textContent = String(total);
        toolsTabCountEl.className = 'admin-tab-count';
      }
    }
  }

  function switchTab(nextTab) {
    state.activeTab = nextTab;
    for (const btn of tabButtons) {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === nextTab));
    }
    for (const [key, panel] of Object.entries(panels)) {
      if (panel) panel.hidden = key !== nextTab;
    }
    renderActivePanel();
  }

  function jumpToUsers(filter) {
    state.userFilter = filter;
    state.userQuery = '';
    switchTab('users');
  }

  async function jumpToUserLogs(user) {
    state.logUserFilter = { id: user.id, email: user.email, displayName: user.display_name || user.email };
    state.logsSubtab = 'logins';
    state.logStatusFilter = '';
    state.logSearchQuery = '';
    switchTab('logs');
    await loadLogs();
  }

  // ---- TAB 1: OVERVIEW ----
  function renderOverview() {
    const panel = panels.overview;
    if (!panel) return;
    panel.replaceChildren();

    const ov = state.overview;
    if (!ov) {
      panel.append(el('div', { class: 'admin-empty', text: state.loading ? 'Đang tải số liệu tổng quan…' : 'Chưa có dữ liệu tổng quan.' }));
      return;
    }

    const totalUsers = Number(ov.totalUsers || 0);
    const verifiedUsers = Number(ov.emailVerifiedUsers ?? ov.usersWith2fa ?? 0);
    const pctVerified = totalUsers > 0 ? Math.round((verifiedUsers / totalUsers) * 100) : 0;
    const pendingUsers = Number(ov.pendingUsers || 0);
    const bannedUsers = Number(ov.bannedUsers || 0);
    const failedOtp = Number(ov.failedOtp24h ?? ov.failed2fa24h ?? 0);

    const kpiGrid = el('div', { class: 'admin-kpi-grid' },
      el('button', { type: 'button', class: 'admin-kpi', onclick: () => jumpToUsers('all') },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.total_users') }),
        el('strong', { class: 'admin-kpi-value', text: String(totalUsers) }),
        el('span', { class: 'admin-kpi-sub', text: t('admin.kpi.admins_sub', { count: ov.adminUsers ?? 0 }) }),
      ),
      el('button', { type: 'button', class: 'admin-kpi tone-ok', onclick: () => jumpToUsers('active') },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.active_users') }),
        el('strong', { class: 'admin-kpi-value', text: String(ov.activeUsers ?? 0) }),
        el('span', { class: 'admin-kpi-sub', text: t('admin.kpi.email_verified_sub', { verified: verifiedUsers, total: totalUsers, pct: pctVerified }) }),
      ),
      el('button', {
        type: 'button',
        class: `admin-kpi ${pendingUsers > 0 ? 'tone-warn' : ''}`.trim(),
        onclick: () => jumpToUsers('pending'),
      },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.pending') }),
        el('strong', { class: 'admin-kpi-value', text: String(pendingUsers) }),
        el('span', { class: 'admin-kpi-sub', text: pendingUsers > 0 ? t('admin.kpi.pending_sub_has') : t('admin.kpi.pending_sub_empty') }),
      ),
      el('button', {
        type: 'button',
        class: `admin-kpi ${bannedUsers > 0 ? 'tone-err' : ''}`.trim(),
        onclick: () => jumpToUsers('banned'),
      },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.banned') }),
        el('strong', { class: 'admin-kpi-value', text: String(bannedUsers) }),
        el('span', { class: 'admin-kpi-sub', text: bannedUsers > 0 ? t('admin.kpi.banned_sub_has') : t('admin.kpi.banned_sub_empty') }),
      ),
      el('button', { type: 'button', class: 'admin-kpi', onclick: () => { state.logsSubtab = 'logins'; switchTab('logs'); } },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.logins_24h') }),
        el('strong', { class: 'admin-kpi-value', text: String(ov.logins24h ?? 0) }),
        el('span', { class: 'admin-kpi-sub', text: t('admin.kpi.logins_7d', { count: ov.logins7d ?? 0 }) }),
      ),
      el('button', {
        type: 'button',
        class: `admin-kpi ${failedOtp > 0 ? 'tone-warn' : ''}`.trim(),
        onclick: async () => {
          state.logsSubtab = 'logins';
          state.logStatusFilter = 'failure';
          state.logUserFilter = null;
          switchTab('logs');
          await loadLogs();
        },
      },
        el('span', { class: 'admin-kpi-label', text: t('admin.kpi.failed_otp') }),
        el('strong', { class: 'admin-kpi-value', text: String(failedOtp) }),
        el('span', { class: 'admin-kpi-sub', text: failedOtp > 0 ? t('admin.kpi.failed_otp_has') : t('admin.kpi.failed_otp_empty') }),
      ),
    );

    const s = ov.settings || {};
    const policyCard = el('section', { class: 'admin-card' },
      el('div', { class: 'admin-card-head' },
        el('h2', { text: t('admin.overview.system_status') }),
        el('button', { type: 'button', class: 'admin-mini-btn primary', text: t('admin.overview.edit_settings'), onclick: () => switchTab('settings') }),
      ),
      el('ul', { class: 'admin-status-list' },
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Ngăn tạo tài khoản mới' }),
          el('div', { class: 'admin-row-actions' },
            el('span', {
              class: `adm-badge ${s.allow_signup !== false ? 'ok' : 'err'}`,
              text: s.allow_signup !== false ? t('admin.signup.status_open') : t('admin.signup.status_locked'),
            }),
            el('button', {
              type: 'button',
              class: `admin-mini-btn ${s.allow_signup !== false ? 'danger' : 'ok'}`,
              text: s.allow_signup !== false ? t('admin.signup.lock_btn') : t('admin.signup.unlock_btn'),
              onclick: (ev) => toggleSignupLock(ev.currentTarget),
            }),
          ),
        ),
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Phê duyệt thủ công tài khoản mới' }),
          el('span', { class: `adm-badge ${s.require_approval ? 'warn' : 'neutral'}`, text: s.require_approval ? 'Bắt buộc duyệt' : 'Tự động duyệt' }),
        ),
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Bắt buộc xác nhận mã Email mỗi khi mở tab mới' }),
          el('span', { class: `adm-badge ${s.default_require_2fa_each_tab ? 'ok' : 'neutral'}`, text: s.default_require_2fa_each_tab ? 'Đang bật mặc định' : 'Theo cài đặt từng người' }),
        ),
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Chế độ bảo trì công cụ TOEIC' }),
          el('span', { class: `adm-badge ${s.maintenance_mode ? 'err' : 'ok'}`, text: s.maintenance_mode ? 'Đang bảo trì' : 'Hoạt động bình thường' }),
        ),
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Trạng thái các công cụ' }),
          el('div', { class: 'admin-row-actions' },
            el('span', {
              class: `adm-badge ${(ov.toolsSuspended || 0) + (ov.toolsDisabled || 0) + (ov.toolsHidden || 0) > 0 ? 'warn' : 'ok'}`,
              text: `${ov.toolsEnabled ?? state.tools.filter((x) => x.status === 'enabled').length} bật · ${ov.toolsSuspended ?? state.tools.filter((x) => x.status === 'suspended').length} tạm ngưng · ${ov.toolsHidden ?? state.tools.filter((x) => x.status === 'hidden').length} ẩn · ${ov.toolsDisabled ?? state.tools.filter((x) => x.status === 'disabled').length} tắt`,
            }),
            el('button', {
              type: 'button',
              class: 'admin-mini-btn',
              text: 'Quản lý →',
              onclick: () => switchTab('tools'),
            }),
          ),
        ),
        el('li', { class: 'admin-status-item' },
          el('span', { text: 'Thông báo banner hiện tại' }),
          el('span', { class: `adm-badge ${s.announcement ? 'warn' : 'neutral'}`, text: s.announcement ? 'Đang hiển thị' : 'Không có' }),
        ),
      ),
      s.announcement ? createNotice(`Nội dung banner: ${s.announcement}`, 'warn') : null,
    );

    const recentLogins = state.loginLogs.slice(0, 5);
    const recentAudits = state.auditLogs.slice(0, 4);
    const activityCard = el('section', { class: 'admin-card' },
      el('div', { class: 'admin-card-head' },
        el('h2', { text: t('admin.overview.recent_activity') }),
        el('button', { type: 'button', class: 'admin-mini-btn', text: t('admin.overview.view_all_logs'), onclick: () => switchTab('logs') }),
      ),
      el('h3', { text: t('admin.overview.latest_logins') }),
      recentLogins.length === 0
        ? el('p', { class: 'admin-muted', text: 'Chưa có lịch sử đăng nhập nào được ghi nhận.' })
        : el('ul', { class: 'admin-feed' },
          ...recentLogins.map((row) => {
            const tone = row.status === 'failure' ? 'err' : row.status === 'warning' ? 'warn' : 'ok';
            const statusText = row.status === 'failure' ? 'Thất bại' : row.status === 'warning' ? 'Cảnh báo' : 'Thành công';
            return el('li', { class: 'admin-feed-item' },
              el('div', { class: 'admin-feed-main' },
                el('strong', { text: `${row.email || 'Người dùng'} · ${EVENT_LABELS[row.event_type] || row.event_type}` }),
                el('span', { class: 'admin-feed-sub', text: [formatDateTime(row.created_at), row.device, row.detail].filter(Boolean).join(' · ') }),
              ),
              el('span', { class: `adm-badge ${tone}`, text: statusText }),
            );
          }),
        ),
      el('h3', { text: 'Thao tác quản trị gần nhất' }),
      recentAudits.length === 0
        ? el('p', { class: 'admin-muted', text: 'Chưa có thao tác quản trị nào được ghi nhận.' })
        : el('ul', { class: 'admin-feed' },
          ...recentAudits.map((row) => el('li', { class: 'admin-feed-item' },
            el('div', { class: 'admin-feed-main' },
              el('strong', { text: `${AUDIT_ACTION_LABELS[row.action] || row.action}${row.target_email ? ` (${row.target_email})` : ''}` }),
              el('span', { class: 'admin-feed-sub', text: [formatDateTime(row.created_at), row.admin_email, row.detail].filter(Boolean).join(' · ') }),
            ),
            el('span', { class: 'adm-badge admin', text: 'Admin' }),
          )),
        ),
    );

    panel.append(kpiGrid, el('div', { class: 'admin-overview-grid' }, policyCard, activityCard));
  }

  // ---- TAB 2: USERS ----
  function openUserEditorModal(user) {
    if (!userDialog) return;
    userDialog.replaceChildren();
    const isSelf = user.id === currentAdminId;
    let modalFeedback = { text: '', tone: '' };

    const head = el('div', { class: 'auth-head' },
      el('div', {},
        el('h2', { text: 'Quản lý tài khoản người dùng' }),
        el('p', { text: `${user.display_name || user.email} · ${user.email}` }),
      ),
      el('button', { type: 'button', class: 'auth-close', 'aria-label': 'Đóng', text: '×', onclick: () => userDialog.close() }),
    );

    const body = el('div', { class: 'auth-body' });
    const feedbackSlot = el('div', { hidden: true });

    const showModalFeedback = (text, tone = 'success') => {
      if (text) showToast(text, tone);
    };

    const summaryCard = el('div', { class: 'auth-profile-card' },
      el('div', { class: 'auth-avatar', text: ((user.display_name || user.email || 'U')[0] || 'U').toUpperCase() }),
      el('div', { class: 'auth-profile-meta' },
        el('strong', { text: user.display_name || '(Chưa đặt tên)' }),
        el('span', { text: user.email }),
        el('span', { text: `Tạo lúc: ${formatDateTime(user.created_at)} · Đăng nhập cuối: ${formatDateTime(user.last_sign_in_at)}` }),
        el('div', { class: 'auth-badges' },
          el('span', { class: `auth-badge ${user.email_confirmed_at ? 'ok' : 'warn'}`, text: user.email_confirmed_at ? 'Email đã xác minh' : 'Email chưa xác minh' }),
        ),
      ),
    );

    const roleSelect = el('select', { disabled: isSelf },
      el('option', { value: 'user', text: 'Thành viên (user)', selected: user.role !== 'admin' }),
      el('option', { value: 'admin', text: 'Quản trị viên (admin)', selected: user.role === 'admin' }),
    );
    const approvedCheck = el('input', { type: 'checkbox', checked: Boolean(user.is_approved) });
    const bannedCheck = el('input', { type: 'checkbox', checked: Boolean(user.is_banned), disabled: isSelf });
    const banReasonInput = el('input', {
      type: 'text',
      maxlength: '240',
      value: user.ban_reason || '',
      placeholder: 'Ví dụ: Chia sẻ tài khoản trái phép hoặc vi phạm quy định…',
      disabled: !user.is_banned || isSelf,
    });
    bannedCheck.addEventListener('change', () => {
      banReasonInput.disabled = !bannedCheck.checked || isSelf;
      if (!bannedCheck.checked) banReasonInput.value = '';
    });

    const noteTextarea = el('textarea', {
      class: 'admin-textarea',
      maxlength: '300',
      placeholder: 'Ghi chú riêng cho quản trị viên (người dùng không nhìn thấy)…',
    });
    noteTextarea.value = user.admin_note || '';

    const saveBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: 'Lưu thay đổi' });

    const form = el('form', {
      class: 'auth-form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        saveBtn.disabled = true;
        showModalFeedback('');
        try {
          await auth.adminUpdateUser({
            userId: user.id,
            role: isSelf ? null : roleSelect.value,
            isApproved: approvedCheck.checked,
            isBanned: isSelf ? null : bannedCheck.checked,
            banReason: bannedCheck.checked ? banReasonInput.value.trim() : '',
            adminNote: noteTextarea.value.trim(),
          });
          userDialog.close();
          showToast(`Đã cập nhật tài khoản ${user.email}.`, 'success');
          await refreshAllData();
        } catch (error) {
          showModalFeedback(error.message, 'error');
          saveBtn.disabled = false;
        }
      },
    },
      el('div', { class: 'auth-field' },
        el('label', { text: 'Vai trò tài khoản' }),
        roleSelect,
        isSelf ? el('span', { class: 'admin-muted', text: 'Bạn không thể tự gỡ quyền Admin hoặc tự khóa chính mình.' }) : null,
      ),
      el('label', { class: 'auth-check' },
        approvedCheck,
        el('span', { text: 'Đã phê duyệt cho phép truy cập các công cụ bảo vệ' }),
      ),
      el('label', { class: 'auth-check' },
        bannedCheck,
        el('span', { text: 'Khóa tài khoản này (chặn ngay việc truy cập công cụ)' }),
      ),
      el('div', { class: 'auth-field' },
        el('label', { text: 'Lý do khóa (hiển thị cho người dùng nếu bị khóa)' }),
        banReasonInput,
      ),
      el('div', { class: 'auth-field' },
        el('label', { text: 'Ghi chú nội bộ của Admin' }),
        noteTextarea,
      ),
      el('div', { class: 'auth-actions' },
        saveBtn,
        el('button', {
          type: 'button',
          class: 'auth-btn',
          text: 'Xem lịch sử đăng nhập',
          onclick: () => {
            userDialog.close();
            jumpToUserLogs(user);
          },
        }),
        el('button', { type: 'button', class: 'auth-btn', text: 'Đóng', onclick: () => userDialog.close() }),
      ),
    );

    if (modalFeedback.text) showModalFeedback(modalFeedback.text, modalFeedback.tone);
    body.append(summaryCard, feedbackSlot, form);
    userDialog.append(head, body);
    if (!userDialog.open) userDialog.showModal();
  }

  function renderUsers() {
    const panel = panels.users;
    if (!panel) return;
    panel.replaceChildren();

    const counts = countAdminUsersByFilter(state.users);
    const filtered = filterAdminUsers(state.users, { query: state.userQuery, filter: state.userFilter });

    const card = el('section', { class: 'admin-card' });
    const signupAllowed = state.overview?.settings?.allow_signup !== false;
    const head = el('div', { class: 'admin-card-head' },
      el('div', {},
        el('h2', { text: t('admin.users.title') }),
        el('p', { class: 'admin-muted', text: t('admin.users.subtitle', { shown: filtered.length, total: counts.all }) }),
      ),
      state.overview?.settings ? el('button', {
        type: 'button',
        class: `admin-mini-btn ${signupAllowed ? 'danger' : 'ok'}`,
        text: signupAllowed ? t('admin.signup.lock_btn') : t('admin.signup.unlock_btn'),
        onclick: (ev) => toggleSignupLock(ev.currentTarget),
      }) : null,
    );

    const searchInput = el('input', {
      type: 'search',
      class: 'admin-search',
      placeholder: t('admin.users.search'),
      value: state.userQuery,
    });

    const filterDefs = [
      ['all', t('admin.users.filter_all', { n: counts.all })],
      ['admin', t('admin.users.filter_admin', { n: counts.admin })],
      ['active', t('admin.users.filter_active', { n: counts.active })],
      ['pending', t('admin.users.filter_pending', { n: counts.pending })],
      ['banned', t('admin.users.filter_banned', { n: counts.banned })],
      ['unverified', t('admin.users.filter_unverified', { n: counts.unverified })],
    ];

    const pillsWrap = el('div', { class: 'admin-pills' },
      ...filterDefs.map(([key, label]) => el('button', {
        type: 'button',
        class: 'admin-pill',
        'aria-pressed': String(state.userFilter === key),
        text: label,
        onclick: () => {
          state.userFilter = key;
          renderUsers();
        },
      })),
    );

    const toolbar = el('div', { class: 'admin-toolbar' }, searchInput, pillsWrap);
    const tableContainer = el('div');

    const renderTableOnly = () => {
      tableContainer.replaceChildren();
      const rows = filterAdminUsers(state.users, { query: state.userQuery, filter: state.userFilter });
      if (rows.length === 0) {
        tableContainer.append(el('div', { class: 'admin-empty', text: 'Không tìm thấy tài khoản phù hợp với bộ lọc hiện tại.' }));
        return;
      }

      const tbody = el('tbody');
      for (const u of rows) {
        const isSelf = u.id === currentAdminId;
        const avatarClass = `admin-avatar ${u.is_banned ? 'is-banned' : u.role === 'admin' ? 'is-admin' : ''}`.trim();
        const initial = ((u.display_name || u.email || 'U')[0] || 'U').toUpperCase();

        const statusBadge = u.is_banned
          ? el('span', { class: 'adm-badge err', text: 'Bị khóa' })
          : !u.is_approved
            ? el('span', { class: 'adm-badge warn', text: 'Chờ duyệt' })
            : el('span', { class: 'adm-badge ok', text: 'Hoạt động' });

        const quickApproveBtn = (!u.is_banned && !u.is_approved)
          ? el('button', {
            type: 'button',
            class: 'admin-mini-btn ok',
            text: 'Duyệt ngay',
            onclick: async (ev) => {
              const btn = ev.currentTarget;
              btn.disabled = true;
              try {
                await auth.adminUpdateUser({ userId: u.id, isApproved: true });
                showToast(`Đã phê duyệt tài khoản ${u.email}.`, 'success');
                await refreshAllData();
              } catch (error) {
                showToast(error.message, 'error');
                renderUsers();
              }
            },
          })
          : null;

        tbody.append(
          el('tr', {},
            el('td', {},
              el('div', { class: 'admin-user-cell' },
                el('div', { class: avatarClass, text: initial }),
                el('div', { class: 'admin-user-meta' },
                  el('strong', { text: `${u.display_name || '(Chưa đặt tên)'}${isSelf ? ' (Bạn)' : ''}` }),
                  el('span', { class: 'admin-user-email', text: u.email }),
                  u.ban_reason && u.is_banned ? el('span', { class: 'admin-user-note', text: `Lý do khóa: ${u.ban_reason}` }) : null,
                  u.admin_note ? el('span', { class: 'admin-user-note', text: `Ghi chú: ${u.admin_note}` }) : null,
                ),
              ),
            ),
            el('td', {},
              el('div', { class: 'adm-badge-group' },
                el('span', { class: `adm-badge ${u.role === 'admin' ? 'admin' : 'neutral'}`, text: u.role === 'admin' ? 'Admin' : 'Thành viên' }),
                statusBadge,
              ),
            ),
            el('td', {},
              el('div', { class: 'adm-badge-group' },
                el('span', { class: `adm-badge ${u.email_confirmed_at ? 'ok' : 'warn'}`, text: u.email_confirmed_at ? 'Email ✓' : 'Chưa xác minh' }),
              ),
            ),
            el('td', { class: 'admin-time-cell' },
              el('div', { text: `Tạo: ${formatDateShort(u.created_at)}` }),
              el('div', { text: `Cuối: ${formatDateTime(u.last_sign_in_at)}` }),
            ),
            el('td', {},
              el('div', { class: 'admin-row-actions' },
                quickApproveBtn,
                el('button', { type: 'button', class: 'admin-mini-btn primary', text: t('admin.users.manage'), onclick: () => openUserEditorModal(u) }),
                el('button', { type: 'button', class: 'admin-mini-btn', text: t('admin.users.history'), onclick: () => jumpToUserLogs(u) }),
              ),
            ),
          ),
        );
      }

      const table = el('table', { class: 'admin-table' },
        el('thead', {},
          el('tr', {},
            el('th', { text: t('admin.users.col_account') }),
            el('th', { text: t('admin.users.col_role') }),
            el('th', { text: t('admin.users.col_security') }),
            el('th', { text: t('admin.users.col_activity') }),
            el('th', { text: t('admin.users.col_actions') }),
          ),
        ),
        tbody,
      );
      tableContainer.append(el('div', { class: 'admin-table-wrap' }, table));
    };

    searchInput.addEventListener('input', () => {
      state.userQuery = searchInput.value;
      renderTableOnly();
    });

    renderTableOnly();
    card.append(head, toolbar, tableContainer);
    panel.append(card);
  }

  // ---- TAB 2B: TOOLS MANAGEMENT ----
  function renderTools() {
    const panel = panels.tools;
    if (!panel) return;
    panel.replaceChildren();

    const card = el('section', { class: 'admin-card' });
    card.append(
      el('div', { class: 'admin-card-head' },
        el('div', {},
          el('h2', { text: t('admin.tools.title') }),
          el('p', { class: 'admin-muted', text: t('admin.tools.subtitle') }),
        ),
      ),
    );

    if (!state.tools.length) {
      card.append(el('div', {
        class: 'admin-empty',
        text: 'Chưa có danh sách công cụ từ Supabase. Hãy chạy lại tệp supabase/admin-schema.sql trong SQL Editor rồi bấm Làm mới.',
      }));
      panel.append(card);
      return;
    }

    const byId = Object.fromEntries(state.tools.map((item) => [item.id, item]));
    const list = el('div', { class: 'admin-tool-list' });

    const badgeTextFor = (st) => st === 'enabled'
      ? t('admin.tools.badge_enabled')
      : st === 'suspended'
        ? t('admin.tools.badge_suspended')
        : st === 'disabled'
          ? t('admin.tools.badge_disabled')
          : t('admin.tools.badge_hidden');

    const badgeToneFor = (st) => st === 'enabled'
      ? 'ok'
      : st === 'suspended'
        ? 'warn'
        : st === 'hidden'
          ? 'info'
          : 'err';

    for (const tool of state.tools) {
      const parent = tool.parent_id ? byId[tool.parent_id] : null;
      const inheritedOff = parent && parent.status !== 'enabled' && tool.status === 'enabled';

      const msgInput = el('input', {
        type: 'text',
        maxlength: '300',
        value: tool.disabled_message || '',
        placeholder: t('admin.tools.msg_placeholder'),
      });
      const saveMsgBtn = el('button', {
        type: 'button',
        class: 'admin-mini-btn',
        text: t('admin.tools.save_msg'),
        onclick: async () => {
          saveMsgBtn.disabled = true;
          try {
            const updated = await auth.adminUpdateTool({
              id: tool.id,
              disabledMessage: msgInput.value.trim(),
            });
            const idx = state.tools.findIndex((x) => x.id === tool.id);
            if (idx >= 0) state.tools[idx] = { ...state.tools[idx], ...updated };
            showToast(t('admin.tools.msg_saved', { name: tool.name }), 'success');
            state.auditLogs = await auth.adminListAuditLogs(100).catch(() => state.auditLogs);
          } catch (error) {
            showToast(error.message, 'error');
          } finally {
            saveMsgBtn.disabled = false;
          }
        },
      });

      const stateBtns = ['enabled', 'suspended', 'hidden', 'disabled'].map((st) => el('button', {
        type: 'button',
        class: `admin-state-btn st-${st}`,
        'aria-pressed': String(tool.status === st),
        text: t(`admin.tools.state_${st}`),
        onclick: async (ev) => {
          if (tool.status === st) return;
          const group = ev.currentTarget.parentElement;
          group?.querySelectorAll('button').forEach((b) => { b.disabled = true; });
          try {
            const updated = await auth.adminUpdateTool({ id: tool.id, status: st });
            const idx = state.tools.findIndex((x) => x.id === tool.id);
            if (idx >= 0) state.tools[idx] = { ...state.tools[idx], ...updated };
            if (state.overview) {
              state.overview.toolsEnabled = state.tools.filter((x) => x.status === 'enabled').length;
              state.overview.toolsSuspended = state.tools.filter((x) => x.status === 'suspended').length;
              state.overview.toolsDisabled = state.tools.filter((x) => x.status === 'disabled').length;
              state.overview.toolsHidden = state.tools.filter((x) => x.status === 'hidden').length;
            }
            updateTabCounts();
            state.auditLogs = await auth.adminListAuditLogs(100).catch(() => state.auditLogs);
            showToast(
              t('admin.tools.updated', { name: tool.name, state: badgeTextFor(st) }),
              st === 'enabled' ? 'success' : 'error',
            );
            renderTools();
          } catch (error) {
            showToast(error.message, 'error');
            group?.querySelectorAll('button').forEach((b) => { b.disabled = false; });
          }
        },
      }));

      list.append(
        el('article', {
          class: `admin-tool-item state-${tool.status}${tool.parent_id ? ' is-child' : ''}`,
        },
          el('div', { class: 'admin-tool-top' },
            el('div', { class: 'admin-tool-info' },
              el('div', { class: 'admin-tool-title-row' },
                el('strong', { text: tool.name }),
                el('span', { class: `adm-badge ${badgeToneFor(tool.status)}`, text: badgeTextFor(tool.status) }),
                el('span', { class: 'adm-badge neutral', text: tool.category }),
                inheritedOff ? el('span', { class: 'adm-badge warn', text: `Kế thừa từ ${parent.name} (${badgeTextFor(parent.status)})` }) : null,
              ),
              el('p', { class: 'admin-muted', text: tool.description }),
              el('div', { class: 'admin-tool-title-row' },
                el('code', { class: 'admin-tool-route', text: tool.route_path }),
                tool.updated_at ? el('span', { class: 'admin-time-cell', text: `Cập nhật: ${formatDateTime(tool.updated_at)}` }) : null,
              ),
            ),
            el('div', { class: 'admin-state-group', role: 'group', 'aria-label': `Trạng thái ${tool.name}` }, ...stateBtns),
          ),
          el('div', { class: 'admin-tool-msg-row' }, msgInput, saveMsgBtn),
        ),
      );
    }

    card.append(list);
    panel.append(card);
  }

  // ---- TAB 3: LOGS & AUDIT ----
  function renderLogs() {
    const panel = panels.logs;
    if (!panel) return;
    panel.replaceChildren();

    const card = el('section', { class: 'admin-card' });
    const subtabs = el('div', { class: 'admin-subtabs', role: 'tablist' },
      el('button', {
        type: 'button',
        class: 'admin-subtab',
        role: 'tab',
        'aria-selected': String(state.logsSubtab === 'logins'),
        text: t('admin.logs.subtab_logins', { n: state.loginLogs.length }),
        onclick: () => { state.logsSubtab = 'logins'; renderLogs(); },
      }),
      el('button', {
        type: 'button',
        class: 'admin-subtab',
        role: 'tab',
        'aria-selected': String(state.logsSubtab === 'audits'),
        text: t('admin.logs.subtab_audits', { n: state.auditLogs.length }),
        onclick: () => { state.logsSubtab = 'audits'; renderLogs(); },
      }),
    );

    const head = el('div', { class: 'admin-card-head' },
      el('div', {},
        el('h2', { text: t('admin.logs.title') }),
        el('p', { class: 'admin-muted', text: t('admin.logs.subtitle') }),
      ),
      subtabs,
    );

    card.append(head);

    if (state.logsSubtab === 'logins') {
      const statusSelect = el('select', { class: 'admin-select', 'aria-label': 'Lọc theo trạng thái' },
        el('option', { value: '', text: 'Tất cả trạng thái', selected: state.logStatusFilter === '' }),
        el('option', { value: 'success', text: 'Thành công', selected: state.logStatusFilter === 'success' }),
        el('option', { value: 'failure', text: 'Thất bại', selected: state.logStatusFilter === 'failure' }),
        el('option', { value: 'warning', text: 'Cảnh báo', selected: state.logStatusFilter === 'warning' }),
      );
      statusSelect.addEventListener('change', async () => {
        state.logStatusFilter = statusSelect.value;
        await loadLogs();
      });

      const logSearch = el('input', {
        type: 'search',
        class: 'admin-search',
        placeholder: 'Lọc nhanh theo email, thiết bị, sự kiện hoặc chi tiết…',
        value: state.logSearchQuery,
      });

      const userChip = state.logUserFilter
        ? el('span', { class: 'admin-filter-chip' },
          el('span', { text: `Đang lọc: ${state.logUserFilter.email}` }),
          el('button', {
            type: 'button',
            'aria-label': 'Bỏ lọc người dùng',
            text: '×',
            onclick: async () => {
              state.logUserFilter = null;
              await loadLogs();
            },
          }),
        )
        : null;

      const reloadBtn = el('button', {
        type: 'button',
        class: 'admin-mini-btn',
        text: state.logsLoading ? 'Đang tải…' : 'Tải lại nhật ký',
        disabled: state.logsLoading,
        onclick: () => loadLogs(),
      });

      card.append(el('div', { class: 'admin-toolbar' }, logSearch, el('div', { class: 'admin-row-actions' }, userChip, statusSelect, reloadBtn)));

      const listContainer = el('div');
      const renderLoginTable = () => {
        listContainer.replaceChildren();
        const q = state.logSearchQuery.trim().toLowerCase();
        const rows = state.loginLogs.filter((r) => {
          if (!q) return true;
          const hay = `${r.email || ''} ${r.display_name || ''} ${EVENT_LABELS[r.event_type] || r.event_type} ${r.device || ''} ${r.path || ''} ${r.detail || ''}`.toLowerCase();
          return hay.includes(q);
        });

        if (rows.length === 0) {
          listContainer.append(el('div', { class: 'admin-empty', text: state.logsLoading ? 'Đang tải nhật ký đăng nhập…' : 'Không có bản ghi lịch sử đăng nhập nào khớp bộ lọc.' }));
          return;
        }

        const tbody = el('tbody');
        for (const r of rows) {
          const tone = r.status === 'failure' ? 'err' : r.status === 'warning' ? 'warn' : 'ok';
          const statusLabel = r.status === 'failure' ? 'Thất bại' : r.status === 'warning' ? 'Cảnh báo' : 'Thành công';
          tbody.append(
            el('tr', {},
              el('td', { class: 'admin-time-cell', text: formatDateTime(r.created_at) }),
              el('td', {},
                el('div', { class: 'admin-user-meta' },
                  el('strong', { text: r.display_name || '(Không rõ)' }),
                  el('span', { class: 'admin-user-email', text: r.email || r.user_id }),
                ),
              ),
              el('td', { text: EVENT_LABELS[r.event_type] || r.event_type }),
              el('td', {}, el('span', { class: `adm-badge ${tone}`, text: statusLabel })),
              el('td', { text: [r.device, r.path].filter(Boolean).join(' · ') || '—' }),
              el('td', { text: r.detail || '—' }),
            ),
          );
        }

        listContainer.append(el('div', { class: 'admin-table-wrap' },
          el('table', { class: 'admin-table' },
            el('thead', {},
              el('tr', {},
                el('th', { text: 'Thời gian' }),
                el('th', { text: 'Tài khoản' }),
                el('th', { text: 'Sự kiện' }),
                el('th', { text: 'Kết quả' }),
                el('th', { text: 'Thiết bị / Đường dẫn' }),
                el('th', { text: 'Chi tiết' }),
              ),
            ),
            tbody,
          ),
        ));
      };

      logSearch.addEventListener('input', () => {
        state.logSearchQuery = logSearch.value;
        renderLoginTable();
      });

      renderLoginTable();
      card.append(listContainer);
    } else {
      if (state.auditLogs.length === 0) {
        card.append(el('div', { class: 'admin-empty', text: 'Chưa có thao tác quản trị nào được ghi nhận.' }));
      } else {
        const tbody = el('tbody');
        for (const a of state.auditLogs) {
          tbody.append(
            el('tr', {},
              el('td', { class: 'admin-time-cell', text: formatDateTime(a.created_at) }),
              el('td', { text: a.admin_email || '—' }),
              el('td', {}, el('span', { class: 'adm-badge admin', text: AUDIT_ACTION_LABELS[a.action] || a.action })),
              el('td', { text: a.target_email || 'Toàn hệ thống' }),
              el('td', { text: a.detail || '—' }),
            ),
          );
        }
        card.append(el('div', { class: 'admin-table-wrap' },
          el('table', { class: 'admin-table' },
            el('thead', {},
              el('tr', {},
                el('th', { text: 'Thời gian' }),
                el('th', { text: 'Quản trị viên' }),
                el('th', { text: 'Hành động' }),
                el('th', { text: 'Đối tượng' }),
                el('th', { text: 'Chi tiết thay đổi' }),
              ),
            ),
            tbody,
          ),
        ));
      }
    }

    panel.append(card);
  }

  // ---- TAB 4: SYSTEM SETTINGS ----
  function renderSettings() {
    const panel = panels.settings;
    if (!panel) return;
    panel.replaceChildren();

    const s = state.overview?.settings;
    if (!s) {
      panel.append(el('div', { class: 'admin-empty', text: 'Chưa tải được cài đặt hệ thống.' }));
      return;
    }

    const card = el('section', { class: 'admin-card' });
    card.append(
      el('div', { class: 'admin-card-head' },
        el('div', {},
          el('h2', { text: t('admin.settings.title') }),
          el('p', { class: 'admin-muted', text: t('admin.settings.subtitle') }),
        ),
      ),
    );

    const showSettingsFeedback = (text, tone = 'success') => {
      if (text) showToast(text, tone);
    };

    const blockSignupCheck = el('input', { type: 'checkbox', checked: s.allow_signup === false });
    const requireApprovalCheck = el('input', { type: 'checkbox', checked: Boolean(s.require_approval) });
    const default2faTabCheck = el('input', { type: 'checkbox', checked: Boolean(s.default_require_2fa_each_tab) });
    const maintenanceCheck = el('input', { type: 'checkbox', checked: Boolean(s.maintenance_mode) });

    const maintenanceMsgInput = el('textarea', {
      class: 'admin-textarea',
      maxlength: '300',
      placeholder: 'Hệ thống đang bảo trì định kỳ. Vui lòng quay lại sau ít phút.',
    });
    maintenanceMsgInput.value = s.maintenance_message || '';
    const maintenanceCount = el('div', { class: 'admin-char-count', text: `${maintenanceMsgInput.value.length} / 300` });
    maintenanceMsgInput.addEventListener('input', () => {
      maintenanceCount.textContent = `${maintenanceMsgInput.value.length} / 300`;
    });

    const announcementInput = el('textarea', {
      class: 'admin-textarea',
      maxlength: '300',
      placeholder: 'Để trống nếu không muốn hiển thị banner thông báo trên công cụ TOEIC…',
    });
    announcementInput.value = s.announcement || '';
    const announcementCount = el('div', { class: 'admin-char-count', text: `${announcementInput.value.length} / 300` });
    announcementInput.addEventListener('input', () => {
      announcementCount.textContent = `${announcementInput.value.length} / 300`;
    });

    const saveBtn = el('button', { type: 'submit', class: 'auth-btn primary', text: t('admin.settings.save') });

    const form = el('form', {
      class: 'auth-form',
      onsubmit: async (ev) => {
        ev.preventDefault();
        saveBtn.disabled = true;
        saveBtn.textContent = t('admin.settings.saving');
        try {
          const updated = await auth.adminUpdateAppSettings({
            allowSignup: !blockSignupCheck.checked,
            requireApproval: requireApprovalCheck.checked,
            maintenanceMode: maintenanceCheck.checked,
            maintenanceMessage: maintenanceMsgInput.value.trim(),
            defaultRequire2faEachTab: default2faTabCheck.checked,
            announcement: announcementInput.value.trim(),
          });
          if (state.overview) state.overview.settings = updated;
          renderHeroPills();
          state.auditLogs = await auth.adminListAuditLogs(100).catch(() => state.auditLogs);
          showSettingsFeedback('Đã lưu cài đặt hệ thống và ghi nhật ký kiểm toán thành công!');
          const updatedMeta = form.querySelector('#settings-updated-meta');
          if (updatedMeta) updatedMeta.textContent = `Cập nhật lần cuối: ${formatDateTime(updated.updated_at)}`;
        } catch (error) {
          showSettingsFeedback(error.message, 'error');
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = t('admin.settings.save');
        }
      },
    },
      el('div', { class: 'admin-settings-grid' },
        el('div', { class: 'admin-setting-box' },
          el('h3', { text: 'Ngăn tạo tài khoản mới & Phê duyệt' }),
          el('label', { class: 'auth-check' },
            blockSignupCheck,
            el('span', { text: 'Ngăn tạo tài khoản mới (khóa toàn bộ chức năng đăng ký)' }),
          ),
          el('p', { class: 'admin-setting-hint', text: 'Khi bật, người dùng đã có tài khoản vẫn đăng nhập và Quên mật khẩu bình thường; khi bấm Tạo tài khoản sẽ hiển thị thông báo "Chức năng này đang được bảo trì!!!" và máy chủ Supabase sẽ chặn tạo tài khoản mới.' }),
          el('label', { class: 'auth-check' },
            requireApprovalCheck,
            el('span', { text: 'Bắt buộc Admin duyệt tài khoản mới trước khi vào công cụ' }),
          ),
          el('p', { class: 'admin-setting-hint', text: 'Người dùng mới sau khi xác minh email sẽ ở trạng thái "Chờ duyệt" cho đến khi bạn bấm Duyệt trong tab Người dùng.' }),
        ),
        el('div', { class: 'admin-setting-box' },
          el('h3', { text: 'Chính sách xác nhận Email mặc định' }),
          el('label', { class: 'auth-check' },
            default2faTabCheck,
            el('span', { text: 'Mặc định yêu cầu xác nhận mã Email mỗi khi đóng/mở tab mới' }),
          ),
          el('p', { class: 'admin-setting-hint', text: 'Khi bật, mọi người dùng (bao gồm cả phiên mới mở lại tab trình duyệt) phải nhập lại mã xác nhận gửi về email trước khi dùng công cụ.' }),
        ),
        el('div', { class: 'admin-setting-box' },
          el('h3', { text: 'Chế độ bảo trì' }),
          el('label', { class: 'auth-check' },
            maintenanceCheck,
            el('span', { text: 'Bật chế độ bảo trì cho công cụ TOEIC' }),
          ),
          el('p', { class: 'admin-setting-hint', text: 'Người dùng thường sẽ thấy thông báo bảo trì; tài khoản Admin vẫn truy cập bình thường để kiểm tra.' }),
          el('div', { class: 'auth-field' },
            el('label', { text: 'Nội dung thông báo bảo trì' }),
            maintenanceMsgInput,
            maintenanceCount,
          ),
        ),
        el('div', { class: 'admin-setting-box' },
          el('h3', { text: 'Banner thông báo trên công cụ TOEIC' }),
          el('p', { class: 'admin-setting-hint', text: 'Hiển thị dải thông báo nổi bật phía trên công cụ TOEIC cho mọi người dùng đang hoạt động.' }),
          el('div', { class: 'auth-field' },
            el('label', { text: 'Nội dung thông báo (để trống để ẩn)' }),
            announcementInput,
            announcementCount,
          ),
        ),
      ),
      el('div', { class: 'admin-settings-footer' },
        el('span', { id: 'settings-updated-meta', class: 'admin-muted', text: `Cập nhật lần cuối: ${formatDateTime(s.updated_at)}` }),
        saveBtn,
      ),
    );

    card.append(form);
    panel.append(card);
  }

  function renderActivePanel() {
    if (state.activeTab === 'overview') renderOverview();
    else if (state.activeTab === 'users') renderUsers();
    else if (state.activeTab === 'tools') renderTools();
    else if (state.activeTab === 'logs') renderLogs();
    else if (state.activeTab === 'settings') renderSettings();
  }

  async function loadLogs() {
    state.logsLoading = true;
    if (state.activeTab === 'logs') renderLogs();
    try {
      const [loginLogs, auditLogs] = await Promise.all([
        auth.adminListLoginHistory({
          limit: 150,
          userId: state.logUserFilter?.id || null,
          status: state.logStatusFilter || null,
        }),
        auth.adminListAuditLogs(100),
      ]);
      state.loginLogs = loginLogs;
      state.auditLogs = auditLogs;
      showGlobalAlert('');
    } catch (error) {
      showGlobalAlert(error.message, 'error');
    } finally {
      state.logsLoading = false;
      renderActivePanel();
    }
  }

  async function refreshAllData() {
    state.loading = true;
    if (refreshBtn) {
      refreshBtn.disabled = true;
      refreshBtn.textContent = t('admin.loading');
    }
    try {
      const [overview, users, tools, loginLogs, auditLogs] = await Promise.all([
        auth.adminGetOverview(),
        auth.adminListUsers(),
        auth.adminListTools().catch(() => []),
        auth.adminListLoginHistory({
          limit: 150,
          userId: state.logUserFilter?.id || null,
          status: state.logStatusFilter || null,
        }),
        auth.adminListAuditLogs(100),
      ]);
      state.overview = overview;
      state.users = users;
      state.tools = tools;
      state.loginLogs = loginLogs;
      state.auditLogs = auditLogs;
      showGlobalAlert('');
      renderHeroPills();
      updateTabCounts();
    } catch (error) {
      if (isMissingAdminSchemaError(error)) {
        showGlobalAlert('Cơ sở dữ liệu Supabase chưa chạy tệp migration quản trị (supabase/admin-schema.sql). Hãy mở Supabase Dashboard → SQL Editor, chạy toàn bộ supabase/admin-schema.sql rồi bấm Làm mới.', 'warn');
      } else {
        showGlobalAlert(error.message || 'Không tải được dữ liệu quản trị từ Supabase.', 'error');
      }
    } finally {
      state.loading = false;
      if (refreshBtn) {
        refreshBtn.disabled = false;
        refreshBtn.textContent = t('admin.refresh');
      }
      renderActivePanel();
    }
  }

  for (const btn of tabButtons) {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  }
  refreshBtn?.addEventListener('click', () => refreshAllData());
  onUiPreferencesChange(() => {
    updateIdentityText();
    renderHeroPills();
    updateTabCounts();
    if (refreshBtn && !state.loading) refreshBtn.textContent = t('admin.refresh');
    renderActivePanel();
  });

  await refreshAllData();
}

if (typeof document !== 'undefined') {
  initAdminDashboard();
}
