import { registerPlugin } from '@capacitor/core';

import type { VifugDisplayPlugin } from './definitions';

const VifugDisplay = registerPlugin<VifugDisplayPlugin>('VifugDisplay');

export * from './definitions';
export { VifugDisplay };
