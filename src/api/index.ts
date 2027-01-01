import type { EngineOptions } from '../core/engine.js';
import { mendOperations } from './ops-mend.js';
import { planOperations } from './ops-plan.js';
import { pointsOperations } from './ops-points.js';
import { reviewOperations } from './ops-review.js';
import { taskOperations } from './ops-tasks.js';
import { textOperations } from './ops-text.js';
import { workOperations } from './ops-work.js';
import { worldOperations } from './ops-world.js';
import { Room } from './room.js';

export { Room, API_VERSION } from './room.js';

/** A room on a folder, with every operation. */
export function openRoom(dir: string, options: EngineOptions = {}): Room {
  return new Room(dir, options).add(...planOperations, ...textOperations, ...worldOperations, ...pointsOperations, ...workOperations, ...reviewOperations, ...mendOperations, ...taskOperations);
}
