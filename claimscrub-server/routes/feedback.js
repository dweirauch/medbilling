const express = require('express');
const { pool } = require('../db');
const asyncHandler = require('../asyncHandler');
const { isUuid } = require('../fulfill');

const router = express.Router();

// Feedback from the page ("this line was read wrong", "that flag is not right").
// The text read from the bill is only included when the person ticks the box for it.
router.post('/', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const message = typeof b.message === 'string' ? b.message.trim().slice(0, 3000) : '';
  if (!message) return res.status(400).json({ error: 'Please write a short message first.' });
  const reportId = isUuid(b.reportId) ? b.reportId : null;
  const rawText = typeof b.rawText === 'string' && b.rawText.trim() ? b.rawText.slice(0, 20000) : null;
  const ctx = b.context && typeof b.context === 'object' ? b.context : {};
  const context = {
    source: ['photo', 'paste'].includes(ctx.source) ? ctx.source : null,
    lines: Number.isInteger(ctx.lines) ? ctx.lines : null,
    stage: typeof ctx.stage === 'string' ? ctx.stage.slice(0, 30) : null,
    device: typeof ctx.device === 'string' ? ctx.device.slice(0, 200) : null,
  };
  await pool.query(
    `INSERT INTO feedback (message, report_id, context, raw_text) VALUES ($1, $2, $3, $4)`,
    [message, reportId, JSON.stringify(context), rawText]
  );
  res.json({ ok: true });
}));

module.exports = router;
