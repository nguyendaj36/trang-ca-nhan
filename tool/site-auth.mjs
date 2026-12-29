import { createAuthUi } from './auth-ui.mjs?v=3a5ab28039';

createAuthUi().initPublicSiteAuth().catch((error) => console.error(error));
