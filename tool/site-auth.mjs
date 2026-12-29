import { createAuthUi } from './auth-ui.mjs';

createAuthUi().initPublicSiteAuth().catch((error) => console.error(error));
