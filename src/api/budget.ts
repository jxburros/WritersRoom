import type { Op } from '../core/journal.js';
import type { Model } from '../core/model.js';
import type { Version } from '../core/state.js';
import { newId, RoomError } from '../core/util.js';

/** What the work costs: the engine's own estimates, what providers reported, and the caps on both. */

export interface Spend { estimated: { input: number; output: number }; reported: { input: number; output: number; cost: number }; tokens: number }

/** What was spent, on one assignment or on everything. Where the provider reported, that counts; otherwise the estimate. */
export function spendOf(model: Model, assignment?: string): Spend {
  const total: Spend = { estimated: { input: 0, output: 0 }, reported: { input: 0, output: 0, cost: 0 }, tokens: 0 };
  for (const usage of model.all('usage')) {
    if (assignment && usage.data.assignment !== assignment) continue;
    const estimated = usage.data.estimated ?? {};
    const reported = usage.data.reported ?? {};
    total.estimated.input += estimated.input ?? 0;
    total.estimated.output += estimated.output ?? 0;
    total.reported.input += reported.input ?? 0;
    total.reported.output += reported.output ?? 0;
    total.reported.cost += reported.cost ?? 0;
    total.tokens += usage.data.reported ? (reported.input ?? 0) + (reported.output ?? 0) : (estimated.input ?? 0) + (estimated.output ?? 0);
  }
  return total;
}

/** Throws if the project's or the assignment's cap is reached. Checked before work that leads to more calls. */
export function ensureBudget(model: Model, assignment?: Version): void {
  const project = model.project().budget ?? {};
  const all = spendOf(model);
  if (typeof project.tokens === 'number' && all.tokens >= project.tokens) throw new RoomError('budget_exhausted', `The project's budget of ${project.tokens} tokens is used up (${all.tokens} so far). The author can raise it.`, { scope: 'project', cap: project.tokens, spent: all.tokens });
  if (typeof project.cost === 'number' && all.reported.cost >= project.cost) throw new RoomError('budget_exhausted', `The project's cost limit of ${project.cost} is reached (${all.reported.cost.toFixed(2)} so far).`, { scope: 'project', cap: project.cost, spent: all.reported.cost });
  if (!assignment) return;
  const cap = assignment.data.budget?.tokens;
  const mine = spendOf(model, assignment.id);
  if (typeof cap === 'number' && mine.tokens >= cap) throw new RoomError('budget_exhausted', `This assignment's budget of ${cap} tokens is used up (${mine.tokens} so far). Release it with a note, or ask for more.`, { scope: 'assignment', cap, spent: mine.tokens });
  const rounds = assignment.data.budget?.rounds ?? project.rounds;
  if (typeof rounds === 'number' && (assignment.data.rounds ?? 0) >= rounds) throw new RoomError('budget_exhausted', `This assignment has had its ${rounds} rounds of revision. Release it with a note on what is still disputed, so that a coordinator or the author can decide.`, { scope: 'rounds', cap: rounds, spent: assignment.data.rounds });
}

export const usageOp = (assignment: string | undefined, estimated: { input?: number; output?: number }, note: string): Op => ({ op: 'create', type: 'usage', id: newId('use'), data: { ...(assignment ? { assignment } : {}), estimated, note } });

