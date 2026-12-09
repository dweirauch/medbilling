const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { pool } = require('../db');
const asyncHandler = require('../asyncHandler');
const { auditItems, summarize } = require('../rulesEngine');
const { getReference } = require('../referenceStore');
const { MAX_ITEMS } = require('../config');

const router = express.Router();

// Keep only the fields the audit uses, with sane types and lengths. Anything else
// the browser sends is dropped, so it never reaches the database.
const CODE_RE = /^[A-Z0-9]{5}$/;
const MOD_RE = /^[A-Z0-9]{2}$/;

function cleanCode(v) {
  const c = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return CODE_RE.test(c) ? c : '';
}

function cleanItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = typeof raw.code === 'string' ? raw.code.trim().toUpperCase().slice(0, 10) : '';
  if (!code) return null;
  // Other code-shaped numbers on the same line (e.g. a hospital's own charge number
  // printed before the real code). The audit picks the one it recognizes.
  const altCodes = Array.isArray(raw.altCodes) ? raw.altCodes.slice(0, 3).map(cleanCode).filter(Boolean) : [];
  const mods = (Array.isArray(raw.modifiers) ? raw.modifiers : [raw.modifier])
    .filter(m => typeof m === 'string')
    .map(m => m.trim().toUpperCase())
    .filter(m => MOD_RE.test(m))
    .slice(0, 4);
  const desc = typeof raw.desc === 'string' ? raw.desc.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const qtyNum = Number(raw.qty);
  const qty = Number.isFinite(qtyNum) && qtyNum >= 1 && qtyNum <= 9999 ? Math.floor(qtyNum) : 1;
  const chargeNum = Number(raw.charge);
  const charge = raw.charge == null || !Number.isFinite(chargeNum) || chargeNum < 0 || chargeNum > 10000000
    ? null : Math.round(chargeNum * 100) / 100;
  // Date of service, already normalized by the page to "M/D" (month/day only).
  const date = typeof raw.date === 'string' && /^(1[0-2]|[1-9])\/([12]\d|3[01]|[1-9])$/.test(raw.date) ? raw.date : null;
  return { code, altCodes, modifier: mods[0] || null, modifiers: mods, date, desc, qty, charge };
}

// Pick the code to audit: the main one if the reference knows it, otherwise the
// first alternate it does know, otherwise the main one (flagged "not found").
function chooseCode(item, reference) {
  const { altCodes, ...rest } = item;
  if (reference.get(rest.code)) return rest;
  const known = altCodes.find(c => reference.get(c));
  return known ? { ...rest, code: known } : rest;
}

// The browser reads the bill and sends the parsed line items. The AUDIT DECISION
// happens here, so it can't be changed by editing the page.
router.post('/', asyncHandler(async (req, res) => {
  const raw = req.body && req.body.items;
  if (!Array.isArray(raw) || raw.length === 0) {
    return res.status(400).json({ error: 'No line items provided.' });
  }
  if (raw.length > MAX_ITEMS) {
    return res.status(413).json({ error: `That bill has more than ${MAX_ITEMS} lines. Please split it into smaller parts.` });
  }
  const items = raw.map(cleanItem).filter(Boolean);
  if (items.length === 0) return res.status(400).json({ error: 'No usable line items provided.' });

  const reference = await getReference();
  const results = auditItems(items.map(it => chooseCode(it, reference)), reference);
  const summary = summarize(results);

  if (summary.redCount === 0) {
    // Nothing likely wrong: free, and nothing is stored.
    return res.json({ paid: true, free: true, results, summary });
  }

  // Likely errors: store the full report, return only the summary. The details
  // are released by /api/report/:id after payment.
  const reportId = uuidv4();
  await pool.query(
    `INSERT INTO reports (id, items, summary, paid) VALUES ($1, $2, $3, false)`,
    [reportId, JSON.stringify(results), JSON.stringify(summary)]
  );
  res.json({ paid: false, free: false, reportId, summary });
}));

module.exports = router;
