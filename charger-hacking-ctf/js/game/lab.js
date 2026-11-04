// Runtime (non-persisted) status of the lab charger, shared between the Charger tab and the CSMS.
import { store } from '../core/store.js';

export const lab = {
  rebooting: false,
  status() {
    const c = store.state.charger;
    if (!c.mains || c.pcbExtracted) return 'offline';
    return lab.rebooting ? 'rebooting' : 'online';
  },
};
