import { startCallbackServer } from './oauth.js'

/** Internal boundary for acquiring a login callback listener. */
export const loginListener = { start: startCallbackServer }
