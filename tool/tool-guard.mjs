import { detectActiveTool } from './auth-core.mjs?v=cbd37085dc';
import { createAuthUi } from './auth-ui.mjs?v=cbd37085dc';

if (typeof document !== 'undefined') {
  const toolId = document.body?.dataset?.toolId || detectActiveTool(location.pathname) || 'blockchain';
  createAuthUi().guardProtectedToolPage({ toolId }).catch((error) => console.error(error));
}
