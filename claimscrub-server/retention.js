// Deletes old data on a schedule, so bill details aren't kept longer than needed.
// The numbers live in config.js; keep them in line with the Privacy Policy.
const { pool } = require('./db');
const { RETENTION } = require('./config');

async function runCleanup() {
  const r1 = await pool.query(
    `DELETE FROM reports WHERE paid = false AND created_at < now() - make_interval(days => $1)`, [RETENTION.unpaidReportDays]);
  const r2 = await pool.query(
    `DELETE FROM reports WHERE paid = true AND COALESCE(paid_at, created_at) < now() - make_interval(days => $1)`, [RETENTION.paidReportDays]);
  const r3 = await pool.query(
    `UPDATE feedback SET raw_text = NULL WHERE raw_text IS NOT NULL AND created_at < now() - make_interval(days => $1)`, [RETENTION.feedbackBillTextDays]);
  const r4 = await pool.query(
    `DELETE FROM feedback WHERE created_at < now() - make_interval(days => $1)`, [RETENTION.feedbackDays]);
  const total = r1.rowCount + r2.rowCount + r3.rowCount + r4.rowCount;
  if (total) console.log(`Cleanup: removed ${r1.rowCount} unpaid and ${r2.rowCount} paid old reports; cleared bill text from ${r3.rowCount} and removed ${r4.rowCount} old feedback entries.`);
  return { unpaid: r1.rowCount, paid: r2.rowCount, feedbackText: r3.rowCount, feedback: r4.rowCount };
}

function startCleanupSchedule() {
  const run = () => runCleanup().catch(err => console.error('Cleanup failed (will try again later):', err.message));
  run();
  setInterval(run, 6 * 60 * 60 * 1000).unref(); // every 6 hours
}

module.exports = { runCleanup, startCleanupSchedule };
