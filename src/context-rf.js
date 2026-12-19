import {CONTEXT_BOUNDS} from './region-geography.js';
// Coarse display-only sampling outside Primorye; never enables construction.
export const CONTEXT_RF={...CONTEXT_BOUNDS,step:4,
 nx:Math.ceil((CONTEXT_BOUNDS.maxX-CONTEXT_BOUNDS.minX)/4),
 ny:Math.ceil((CONTEXT_BOUNDS.maxY-CONTEXT_BOUNDS.minY)/4)};
