import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTION_TOOL, GROUPS, surface, surfaceGrowth, TOOL_CAP } from '../src/mcp.js';

/**
 * What the tools cost an agent is paid with every call, so it is held to a
 * baseline that may shrink and not grow. To lock a smaller surface in:
 * `writers-room tools --update`. To accept a larger one on purpose:
 * `writers-room tools --update --allow-growth`.
 */
describe('the tools an agent is given', () => {
  it('stay within the baseline, and no tool is over the cap', () => {
    const baseline = JSON.parse(fs.readFileSync(new URL('./mcp-surface-baseline.json', import.meta.url), 'utf8'));
    expect(baseline.per_tool_cap).toBe(TOOL_CAP);
    expect(surfaceGrowth(surface(), baseline.roles)).toEqual([]);
  });

  it('reach every operation through exactly one tool', () => {
    const actions = GROUPS.flatMap((group) => group.actions);
    expect(new Set(actions).size).toBe(actions.length);
    expect(Object.keys(ACTION_TOOL)).toHaveLength(actions.length);
  });
});
