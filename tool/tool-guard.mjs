import { detectActiveTool, isProtectedPath } from './auth-core.mjs?v=3a5ab28039';
import { createAuthUi } from './auth-ui.mjs?v=3a5ab28039';

if (typeof document !== 'undefined') {
  const toolId = document.body?.dataset?.toolId || detectActiveTool(location.pathname) || 'blockchain';
  const ui = createAuthUi();
  const run = isProtectedPath(location.pathname)
    ? ui.guardProtectedToolPage({ toolId })
    : ui.guardPublicToolPage({ toolId });
  run.catch((error) => {
    console.error(error);
    if (!isProtectedPath(location.pathname)) {
      document.body.dataset.authState = 'unlocked';
    }
  });
}
