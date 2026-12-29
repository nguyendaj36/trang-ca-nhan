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
  if (!toolId) return;

  try {
    const auth = getAuthService();
    const state = await auth.getState({ toolId });
    const isVerifiedAdmin = state.profile?.role === 'admin' && state.emailOtpVerified;
    const access = resolveToolAccess({ toolId, tools: state.toolsById, isAdmin: isVerifiedAdmin });

    // 'enabled' and 'hidden' (unlisted) are accessible via direct link!
    if (access.allowed) {
      if (access.bypassedByAdmin) {
        showToast('Chế độ Admin: Công cụ này hiện đang ở trạng thái "Đang tắt" đối với người dùng.', 'success');
      }
      return;
    }

    // Only 'disabled' blocks direct link access for regular users
    document.body.dataset.toolLocked = 'true';
    const msg = access.message || 'Công cụ này hiện đang tắt.';
    document.body.prepend(buildLockedOverlay('Công cụ đã tạm tắt', msg));
    showToast(msg, 'error');
  } catch {
    // Fail open only if network is unreachable so cached/local preview isn't stuck blank.
  }
}

if (typeof document !== 'undefined') {
  guardStandaloneTool();
}
