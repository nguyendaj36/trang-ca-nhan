import { createAuthUi } from './auth-ui.mjs?v=6fed8a8401';

createAuthUi().initPublicSiteAuth().catch((error) => console.error(error));
