/**
 * Run: node test/impression-counts.test.mjs
 *
 * The tag sends cumulative attentive_seconds. A heartbeat does not send
 * only the new seconds. This test checks the impressions_v rule:
 * one row per impression_id, and the greatest attentive_seconds.
 */
import fs from 'fs';
import assert from 'assert';

const sql = fs.readFileSync(new URL('../dashboard/supabase-setup.sql', import.meta.url), 'utf8');

function rank(row) {
  const seconds = row.attentive_seconds == null ? null : Number(row.attentive_seconds);
  return {
    seconds,
    finalRank: row.beacon_type === 'final' ? 0 : 1,
    served: row.timestamp_served || '',
  };
}

function isBetter(candidate, current) {
  const next = rank(candidate);
  const kept = rank(current);
  const nextMissing = next.seconds == null;
  const keptMissing = kept.seconds == null;
  if (nextMissing !== keptMissing) return keptMissing;
  if (!nextMissing && next.seconds !== kept.seconds) return next.seconds > kept.seconds;
  if (next.finalRank !== kept.finalRank) return next.finalRank < kept.finalRank;
  return next.served > kept.served;
}

function impressions(rows) {
  const chosen = new Map();
  for (const row of rows) {
    const current = chosen.get(row.impression_id);
    if (!current || isBetter(row, current)) chosen.set(row.impression_id, row);
  }
  return [...chosen.values()];
}

function counts(rows) {
  const picked = impressions(rows);
  const delivered = picked.filter((row) => row.delivered_impression === 1).length;
  const measured = picked.filter((row) => row.measured_impression === 1).length;
  return { delivered, measured, picked };
}

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok', name);
}

check('the view keeps the greatest attentive seconds', () => {
  assert.match(sql, /CREATE OR REPLACE VIEW impressions_v/);
  assert.match(sql, /attentive_seconds DESC NULLS LAST/);
  assert.match(sql, /beacon_type = 'final'/);
  assert.match(sql, /FROM impressions_v/);
});

check('summary counts do not sum beacon rows', () => {
  const summary = sql.slice(sql.indexOf('FUNCTION get_dashboard_summary'), sql.indexOf('FUNCTION get_beacon_volume'));
  assert.doesNotMatch(summary, /SUM\(delivered_impression\)/);
  assert.doesNotMatch(summary, /SUM\(measured_impression\)/);
  assert.match(summary, /FROM impressions_v/);
});

check('beacon volume still counts rows', () => {
  const volume = sql.slice(sql.indexOf('FUNCTION get_beacon_volume'), sql.indexOf('FUNCTION get_gnomon_distribution'));
  assert.match(volume, /FROM raw_data/);
  assert.match(volume, /COUNT\(\*\)/);
});

check('a heartbeat and a final beacon are one impression', () => {
  const rows = [
    { impression_id: 'gnm_a', beacon_type: 'heartbeat', attentive_seconds: 1.5, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
    { impression_id: 'gnm_a', beacon_type: 'final', attentive_seconds: 4.2, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
  ];
  const result = counts(rows);
  assert.strictEqual(result.delivered, 1);
  assert.strictEqual(result.measured, 1);
  assert.strictEqual(result.picked[0].attentive_seconds, 4.2);
  const summed = rows.reduce((total, row) => total + row.attentive_seconds, 0);
  assert.notStrictEqual(result.picked[0].attentive_seconds, summed);
});

check('two impressions stay two impressions', () => {
  const rows = [
    { impression_id: 'gnm_a', beacon_type: 'heartbeat', attentive_seconds: 2, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
    { impression_id: 'gnm_a', beacon_type: 'final', attentive_seconds: 3, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
    { impression_id: 'gnm_b', beacon_type: 'final', attentive_seconds: 1, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
  ];
  assert.strictEqual(counts(rows).delivered, 2);
});

check('heartbeats alone keep the greatest total', () => {
  const rows = [
    { impression_id: 'gnm_a', beacon_type: 'heartbeat', attentive_seconds: 1, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z' },
    { impression_id: 'gnm_a', beacon_type: 'heartbeat', attentive_seconds: 2.5, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:30Z' },
  ];
  assert.strictEqual(impressions(rows)[0].attentive_seconds, 2.5);
});

check('a tie keeps the final beacon', () => {
  const rows = [
    { impression_id: 'gnm_a', beacon_type: 'heartbeat', attentive_seconds: 4, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:01:00Z', attention_score: 10 },
    { impression_id: 'gnm_a', beacon_type: 'final', attentive_seconds: 4, delivered_impression: 1, measured_impression: 1, timestamp_served: '2026-01-01T00:00:00Z', attention_score: 40 },
  ];
  assert.strictEqual(impressions(rows)[0].beacon_type, 'final');
  assert.strictEqual(impressions(rows)[0].attention_score, 40);
});

check('a pixel impression still counts as delivered', () => {
  const rows = [
    { impression_id: 'gnp_a', beacon_type: 'pixel', attentive_seconds: null, delivered_impression: 1, measured_impression: 0, timestamp_served: '2026-01-01T00:00:00Z' },
  ];
  const result = counts(rows);
  assert.strictEqual(result.delivered, 1);
  assert.strictEqual(result.measured, 0);
});

console.log(passed + ' checks passed');
