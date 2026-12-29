import { detectActiveTool, getAuthService, resolveToolAccess } from './auth-core.mjs';
import { showToast } from './toast.mjs';

function buildLockedOverlay(title, message) {
  const wall = document.createElement('div');
  wall.className = 'auth-blocking-wall';

  const card = document.createElement('div');
  card.className = 'auth-wall-card';

  const head = document.createElement('div');
  head.className = 'auth-head';
  const h2 = document.createElement('h2');
  h2.textContent = title;
  head.append(h2);

  const body = document.createElement('div');
  body.className = 'auth-body';
  const p = document.createElement('p');
  p.textContent = message;

  const actions = document.createElement('div');
  actions.className = 'auth-actions';
  const back = document.createElement('a');
  back.href = '/cong-cu/';
  back.className = 'auth-btn primary';
  back.textContent = '← Quay về trang Công cụ';
  actions.append(back);

  body.append(p, actions);
  card.append(head, body);
  wall.append(card);
  return wall;
}

async function guardStandaloneTool() {
  const toolId = document.body?.dataset?.toolId || detectActiveTool(location.pathname);
  if (!toolId) {
    delete document.body?.dataset?.toolChecking;
    return;
  }

  try {
    const auth = getAuthService();
    const state = await auth.getState({ toolId });
    const isVerifiedAdmin = state.profile?.role === 'admin' && state.emailOtpVerified;
    const access = resolveToolAccess({ toolId, tools: state.toolsById, isAdmin: isVerifiedAdmin });

    delete document.body.dataset.toolChecking;

    if (access.allowed) {
      if (access.bypassedByAdmin) {
        const label = access.status === 'hidden' ? 'Đang ẩn' : 'Đang tắt';
        showToast(`Chế độ Admin: Công cụ này hiện ở trạng thái "${label}" đối với người dùng.`, 'success');
      }
      return;
    }

    document.body.dataset.toolLocked = 'true';
    const title = access.status === 'hidden' ? 'Công cụ không khả dụng' : 'Công cụ đang tạm ngưng';
    const msg = access.message || (access.status === 'hidden'
      ? 'Công cụ này hiện không khả dụng.'
      : 'Công cụ này hiện đang tạm ngưng hoạt động.');
    document.body.prepend(buildLockedOverlay(title, msg));
    showToast(msg, 'error');
  } catch {
    delete document.body.dataset.toolChecking;
  }
}

if (typeof document !== 'undefined') {
  guardStandaloneTool();
}
