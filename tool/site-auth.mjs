import { createAuthUi } from './auth-ui.mjs?v=cde32072f6';

createAuthUi().initPublicSiteAuth().catch((error) => console.error(error));
