// Rules that real bills depend on: no database needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { auditItems, summarize } = require('../rulesEngine');

const item = (code, charge, extra = {}) => ({ code, charge, qty: 1, desc: '', modifier: null, ...extra });
const levels = (r) => r.flags.map(f => f.level);
const reds = (results) => results.filter(r => levels(r).includes('red')).map(r => r.code);

test('duplicates: same code and charge on the SAME date is a likely error', () => {
  const r = auditItems([item('85025', 210, { date: '11/2' }), item('85025', 210, { date: '11/2' })]);
  assert.deepEqual(reds(r), ['85025', '85025']);
  assert.match(r[0].flags[0].reason, /on 11\/2/);
});

test('duplicates: the same lab on DIFFERENT dates is normal (no flag)', () => {
  const r = auditItems([item('85025', 210, { date: '11/2' }), item('85025', 210, { date: '11/3' }), item('85025', 210, { date: '11/4' })]);
  assert.deepEqual(reds(r), []);
  assert.ok(r.every(x => !x.flags.some(f => /appears/.test(f.reason))));
});

test('duplicates: no dates -> an ED visit twice is red, a repeated lab is only "check this"', () => {
  const r = auditItems([item('99284', 2190), item('99284', 2190), item('85025', 210), item('85025', 210)]);
  assert.deepEqual(reds(r), ['99284', '99284']);
  const lab = r.find(x => x.code === '85025');
  assert.ok(levels(lab).includes('yellow') && !levels(lab).includes('red'));
  assert.match(lab.flags.find(f => f.level === 'yellow').reason, /different dates/);
});

test('venipuncture (36415) with lab panels is NOT flagged: it is normally billed separately', () => {
  const r = auditItems([item('36415', 42), item('80053', 395), item('85025', 210)]);
  assert.deepEqual(reds(r), []);
});

test('add-on code 29826 with 29827 is NOT flagged: they are meant to be billed together', () => {
  const r = auditItems([item('29826', 3050), item('29827', 4110)]);
  assert.deepEqual(reds(r), []);
});

test('overlapping panels (80048 inside 80053) are flagged, unless a distinct-service modifier is present', () => {
  assert.deepEqual(reds(auditItems([item('80048', 150), item('80053', 395)])).sort(), ['80048', '80053']);
  assert.deepEqual(reds(auditItems([item('80048', 150, { modifier: '91', modifiers: ['91'] }), item('80053', 395)])), []);
  assert.deepEqual(reds(auditItems([item('80048', 150, { modifiers: ['XU'] }), item('80053', 395)])), []);
});

test('overlapping services on different dates are not flagged', () => {
  const r = auditItems([item('71045', 150, { date: '11/2' }), item('71046', 298, { date: '11/5' })]);
  assert.deepEqual(reds(r), []);
});

test('visit + minor procedure: flagged without modifier 25, fine with it', () => {
  assert.deepEqual(reds(auditItems([item('12001', 300), item('99283', 900)])).sort(), ['12001', '99283']);
  const ok = auditItems([item('12001', 300), item('99283', 900, { modifier: '25', modifiers: ['25'] })]);
  assert.deepEqual(reds(ok), []);
});

test('each pairing is reported once per line, even when several rules match', () => {
  const r = auditItems([item('96372', 80), item('99214', 250)]);
  const inj = r.find(x => x.code === '96372');
  assert.equal(inj.flags.filter(f => /99214/.test(f.reason)).length, 1);
});

test('common real-world modifiers are recognized; nonsense ones are "check this"', () => {
  for (const m of ['25', '59', 'XU', 'TC', '26', 'QW', 'JZ', 'GY', 'LT', 'PO']) {
    const r = auditItems([item('80053', 395, { modifier: m, modifiers: [m] })]);
    assert.ok(!r[0].flags.some(f => /Modifier/.test(f.reason)), 'should recognize ' + m);
  }
  const bad = auditItems([item('80053', 395, { modifier: 'ZZ', modifiers: ['ZZ'] })]);
  assert.ok(bad[0].flags.some(f => f.level === 'yellow' && /"ZZ"/.test(f.reason)));
});

test('every line of a second modifier is checked too', () => {
  const r = auditItems([item('71046', 298, { modifier: '26', modifiers: ['26', 'Z9'] })]);
  assert.equal(r[0].flags.filter(f => /Modifier/.test(f.reason)).length, 1);
});

test('the classic error bill still finds its real errors', () => {
  const r = auditItems([
    item('99284', 2190), item('99284', 2190), item('80053', 395), item('80048', 150),
    item('36415', 42), item('71046', 298),
  ]);
  const s = summarize(r);
  assert.deepEqual(reds(r).sort(), ['80048', '80053', '99284', '99284']);
  assert.equal(s.redCount, 4);
});
