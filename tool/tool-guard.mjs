import { detectActiveTool } from './auth-core.mjs?v=cde32072f6';
import { createAuthUi } from './auth-ui.mjs?v=cde32072f6';

if (typeof document !== 'undefined') {
  const toolId = document.body?.dataset?.toolId || detectActiveTool(location.pathname) || 'blockchain';
  createAuthUi().guardProtectedToolPage({ toolId }).catch((error) => console.error(error));
}
