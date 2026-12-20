import {BS_FORMATS} from './data.js';
import {BROADCAST_IDS} from './broadcast.js';
export const FREE_PLAY_FORMATS=[...new Set([...BS_FORMATS.map(f=>f.id),...BROADCAST_IDS])];
export const FREE_PLAY_STATION_LIMIT=128;
export const isFreePlay=st=>st?.fullSandbox===true;
