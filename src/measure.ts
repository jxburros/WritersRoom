import type { Room } from './api/room.js';
import { spendOf } from './api/budget.js';
import { Model } from './core/model.js';
import { validate } from './core/rules.js';
import { wordCount } from './core/text.js';

/**
 * What can be counted about how a project was made, for setting one way of
 * working against another: the same brief and budget through a plain outline,
 * through one agent with links, through a team with links. What readers make of
 * the result (voice, coherence, pacing, credibility) is not counted here; blind
 * readers file that as reports, and their scores are averaged below.
 */
export function measure(room: Room): Record<string, unknown> {
  const model = new Model(room.engine.state, room.engine.branch());
  const log = room.engine.log();
  const findings = validate(model);
  const open = findings.filter((finding) => finding.outcome === 'fail' || finding.outcome === 'unknown');
  const links = model.all('link');
  const scenes = model.scenes();
  const written = scenes.filter((scene) => model.published(scene.id));
  const revisions = model.all('revision');
  const reports = model.all('report').filter((report) => report.data.kind === 'reader' && report.data.scores);
  const average = (key: string) => { const values = reports.map((report) => Number(report.data.scores[key])).filter(Number.isFinite); return values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null; };
  const times = log.map(({ tx }) => tx.ts);
  return {
    manuscript: { scenes: scenes.length, written: written.length, words: written.reduce((sum, scene) => sum + model.published(scene.id)!.blocks.reduce((words, block) => words + wordCount(block.text), 0), 0) },
    checks: { pass: findings.filter((finding) => finding.outcome === 'pass').length, fail: findings.filter((finding) => finding.outcome === 'fail').length, unknown: findings.filter((finding) => finding.outcome === 'unknown').length, open_by_rule: Object.fromEntries([...new Set(open.map((finding) => finding.rule))].sort().map((rule) => [rule, open.filter((finding) => finding.rule === rule).length])) },
    // Approved although a check that blocks was not a pass.
    unsupported_approvals: findings.filter((finding) => finding.waiver && finding.severity === 'block').length,
    waivers: model.all('waiver').length,
    reviewer_corrections: { links_rejected: links.filter((link) => link.data.review === 'rejected').length, links_accepted: links.filter((link) => link.data.review === 'accepted').length, links_waiting: links.filter((link) => link.data.review === 'proposed').length, changes_sent_back: model.all('approval').filter((approval) => approval.data.verdict === 'request_changes').length },
    revision_effort: { revisions: revisions.length, per_written_scene: written.length ? Number((revisions.length / written.length).toFixed(2)) : 0, most_for_one_scene: Math.max(0, ...scenes.map((scene) => revisions.filter((revision) => revision.data.scene === scene.id).length)) },
    changes: { made: log.filter(({ status }) => status.status === 'applied').length, lost_to_a_concurrent_change: log.filter(({ status }) => status.status === 'rejected').length, writers: room.engine.journal.byWriter.size, people_and_agents: new Set(log.map(({ tx }) => tx.actor.id)).size },
    tokens: spendOf(model),
    elapsed_minutes: times.length ? Number(((Math.max(...times) - Math.min(...times)) / 60_000).toFixed(1)) : 0,
    readers: { reports: reports.length, voice: average('voice'), coherence: average('coherence'), pacing: average('pacing'), credibility: average('credibility') },
  };
}
