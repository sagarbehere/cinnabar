import { HOST_KEYS } from './platform';

/** The platform's command modifier for key presses: `${mod}+k` (R-41; the platform is the browsers', R-138). */
export const mod = HOST_KEYS === 'mac' ? 'Meta' : 'Control';
