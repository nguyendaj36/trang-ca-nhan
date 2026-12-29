import { createAuthUi } from './auth-ui.mjs?v=cbd37085dc';

createAuthUi().initPublicSiteAuth().catch((error) => console.error(error));
