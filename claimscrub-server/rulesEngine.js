// ---------------------------------------------------------------------------
// ClaimScrub rules engine. Runs only on the server, so the paywall decision
// (was a likely error found?) can't be changed by editing the web page. The page
// only reads the bill and sends the line items here.
//
// The code list below is only a small BUILT-IN SAMPLE. The real lists are loaded
// into the database with the importer (scripts/import-codes.js) and looked up
// through referenceStore.js. This sample is the fallback until that happens.
// ---------------------------------------------------------------------------

const DEMO_CPT_REF = {
  "99202":"Office/outpatient visit, new patient, straightforward",
  "99203":"Office/outpatient visit, new patient, low complexity",
  "99204":"Office/outpatient visit, new patient, moderate complexity",
  "99205":"Office/outpatient visit, new patient, high complexity",
  "99211":"Office/outpatient visit, established patient, minimal",
  "99212":"Office/outpatient visit, established patient, straightforward",
  "99213":"Office/outpatient visit, established patient, low complexity",
  "99214":"Office/outpatient visit, established patient, moderate complexity",
  "99215":"Office/outpatient visit, established patient, high complexity",
  "99281":"Emergency department visit, level 1 (minor)",
  "99282":"Emergency department visit, level 2 (low-to-moderate)",
  "99283":"Emergency department visit, level 3 (moderate)",
  "99284":"Emergency department visit, level 4 (moderate-to-high severity)",
  "99285":"Emergency department visit, level 5 (high severity)",
  "99221":"Initial hospital care, low complexity",
  "99222":"Initial hospital care, moderate complexity",
  "99223":"Initial hospital care, high complexity",
  "99231":"Subsequent hospital care, low complexity",
  "99232":"Subsequent hospital care, moderate complexity",
  "99233":"Subsequent hospital care, high complexity",
  "99238":"Hospital discharge management, 30 min or less",
  "99239":"Hospital discharge management, more than 30 min",
  "80053":"Comprehensive metabolic panel",
  "80048":"Basic metabolic panel",
  "80061":"Lipid panel",
  "85025":"Complete blood count (CBC) with differential",
  "85027":"Complete blood count (CBC), automated",
  "81001":"Urinalysis, automated, with microscopy",
  "81003":"Urinalysis, automated, without microscopy",
  "81025":"Urine pregnancy test, visual color comparison",
  "82803":"Blood gases, arterial",
  "82947":"Glucose, blood test",
  "83036":"Hemoglobin A1c",
  "84443":"Thyroid stimulating hormone (TSH)",
  "36415":"Collection of venous blood by venipuncture",
  "87070":"Bacterial culture, general",
  "87804":"Rapid influenza assay",
  "87880":"Rapid strep test",
  "36591":"Collection of blood from an implanted venous access device",
  "70450":"CT scan of head/brain, without contrast",
  "70460":"CT scan of head/brain, with contrast",
  "71045":"Chest X-ray, 1 view",
  "71046":"Chest X-ray, 2 views",
  "72100":"X-ray of lower spine, 2-3 views",
  "73030":"X-ray of shoulder, complete",
  "73721":"MRI, lower extremity joint",
  "74176":"CT scan of abdomen and pelvis, without contrast",
  "76700":"Abdominal ultrasound, complete",
  "76705":"Abdominal ultrasound, limited",
  "93000":"Electrocardiogram, complete",
  "93005":"Electrocardiogram, tracing only",
  "96360":"IV infusion, hydration, initial 31-60 min",
  "96361":"IV infusion, hydration, each additional hour",
  "96365":"IV infusion, therapeutic, initial",
  "96366":"IV infusion, therapeutic, each additional hour",
  "96372":"Therapeutic injection, subcutaneous or intramuscular",
  "96374":"Therapeutic IV push, initial substance/drug",
  "96375":"Therapeutic IV push, each additional sequential substance/drug",
  "12001":"Simple repair of superficial wound, 2.5cm or less",
  "12002":"Simple repair of superficial wound, 2.6-7.5cm",
  "29125":"Application of short arm splint",
  "29426":"Application of below-knee splint",
  "29826":"Arthroscopic shoulder decompression",
  "29827":"Arthroscopic rotator cuff repair",
  "90471":"Immunization administration, one vaccine",
  "90472":"Immunization administration, each additional vaccine",
  "J2405":"Ondansetron HCl injection, per 1mg",
  "J2550":"Promethazine HCl injection, up to 50mg",
  "J1200":"Diphenhydramine HCl injection, up to 50mg",
  "J0696":"Ceftriaxone sodium injection, per 250mg",
  "J1885":"Ketorolac tromethamine injection, per 15mg",
  "S0028":"Famotidine injection",
  "J3490":"Unclassified drug",
  "A0429":"Ambulance service, basic life support, emergency"
};

// Pairs that are normally billed as ONE service when done in the same visit.
// Each rule says when billing both is still acceptable:
//   emNeeds25  - an office/ED visit (E/M) plus a minor procedure: fine when the visit
//                line carries modifier 25 (a separately identifiable visit).
//   distinct   - two overlapping tests/services: fine when either line carries a
//                "distinct/repeat service" modifier (59, XE, XS, XP, XU, 76, 77, 91).
// Deliberately NOT listed: venipuncture (36415) with lab tests, which is normally
// billed separately, and add-on codes such as 29826, which are meant to be billed
// together with their primary procedure.
const UNBUNDLE_RULES = [
  { a: "80048", b: "80053", type: "distinct",  why: "a basic metabolic panel (80048) is part of the comprehensive panel (80053)" },
  { a: "85027", b: "85025", type: "distinct",  why: "the automated CBC (85027) is part of the CBC with differential (85025)" },
  { a: "81003", b: "81001", type: "distinct",  why: "the two urinalysis codes cover the same test" },
  { a: "93005", b: "93000", type: "distinct",  why: "the ECG tracing (93005) is part of the complete ECG (93000)" },
  { a: "76705", b: "76700", type: "distinct",  why: "a limited abdominal ultrasound is part of a complete one" },
  { a: "71045", b: "71046", type: "distinct",  why: "a 1-view chest X-ray is part of a 2-view chest X-ray" },
  { a: "70450", b: "70460", type: "distinct",  why: "a head CT without contrast is normally billed as one combined code with the contrast study" },
  { a: "96372", b: "96374", type: "distinct",  why: "an injection is normally included when an IV push is billed in the same visit" },
  { a: "12001", em: true,   type: "emNeeds25", why: "a simple wound repair includes a basic visit unless the visit was separate and significant" },
  { a: "12002", em: true,   type: "emNeeds25", why: "a simple wound repair includes a basic visit unless the visit was separate and significant" },
  { a: "29125", em: true,   type: "emNeeds25", why: "applying a splint includes a basic visit unless the visit was separate and significant" },
  { a: "29426", em: true,   type: "emNeeds25", why: "applying a splint includes a basic visit unless the visit was separate and significant" },
  { a: "96372", em: true,   type: "emNeeds25", why: "an injection includes a basic visit unless the visit was separate and significant" },
];
const DISTINCT_MODIFIERS = new Set(["59", "XE", "XS", "XP", "XU", "76", "77", "91"]);
const isEM = (code) => /^99(20[2-5]|21[1-5]|28[1-5])$/.test(code); // office and emergency visits

// Common modifiers (CPT Level I and HCPCS Level II), described in our own words.
const VALID_MODIFIERS = {
  "22":"Increased procedural services", "24":"Unrelated visit during a post-op period",
  "25":"Significant, separately identifiable visit", "26":"Professional component",
  "27":"Multiple outpatient hospital visits, same date", "32":"Mandated service",
  "33":"Preventive service", "47":"Anesthesia by surgeon", "50":"Bilateral procedure",
  "51":"Multiple procedures", "52":"Reduced services", "53":"Discontinued procedure",
  "54":"Surgical care only", "55":"Post-op management only", "56":"Pre-op management only",
  "57":"Decision for surgery", "58":"Staged or related procedure", "59":"Distinct procedural service",
  "62":"Two surgeons", "63":"Procedure on infant under 4 kg", "66":"Surgical team",
  "73":"Discontinued before anesthesia (hospital)", "74":"Discontinued after anesthesia (hospital)",
  "76":"Repeat procedure, same physician", "77":"Repeat procedure, another physician",
  "78":"Unplanned return to the operating room", "79":"Unrelated procedure during post-op period",
  "80":"Assistant surgeon", "81":"Minimum assistant surgeon", "82":"Assistant surgeon (no resident available)",
  "90":"Reference (outside) laboratory", "91":"Repeat lab test", "92":"Alternative lab platform",
  "93":"Synchronous telemedicine (audio only)", "95":"Synchronous telemedicine", "96":"Habilitative service",
  "97":"Rehabilitative service", "99":"Multiple modifiers",
  "LT":"Left side", "RT":"Right side", "TC":"Technical component", "XE":"Separate encounter",
  "XS":"Separate structure or organ", "XP":"Separate practitioner", "XU":"Unusual non-overlapping service",
  "QW":"CLIA-waived lab test", "JW":"Drug amount discarded", "JZ":"No drug amount discarded",
  "GA":"Waiver of liability on file", "GY":"Statutorily excluded service", "GZ":"Expected to be denied",
  "GC":"Resident involved", "GE":"Resident service without teaching physician", "GP":"Physical therapy plan",
  "GO":"Occupational therapy plan", "GN":"Speech therapy plan", "GT":"Telehealth", "GW":"Unrelated to hospice",
  "ET":"Emergency service", "PO":"Off-campus hospital department", "PN":"Non-excepted off-campus department",
  "FY":"X-ray taken with film", "CT":"CT scan not meeting standards", "KX":"Requirements met",
  "Q0":"Clinical research service", "Q1":"Routine clinical research service", "QK":"Anesthesia, medical direction",
  "AA":"Anesthesia by anesthesiologist", "QX":"Anesthesia by CRNA with direction", "QZ":"Anesthesia by CRNA alone",
  "AS":"Assistant at surgery (non-physician)", "SA":"Nurse practitioner with physician",
  "SG":"Ambulatory surgical center", "TH":"Obstetrical service", "UB":"Medicaid level of care",
  "E1":"Upper left eyelid", "E2":"Lower left eyelid", "E3":"Upper right eyelid", "E4":"Lower right eyelid",
  "F1":"Left hand, second digit", "F2":"Left hand, third digit", "F3":"Left hand, fourth digit",
  "F4":"Left hand, fifth digit", "F5":"Right hand, thumb", "F6":"Right hand, second digit",
  "F7":"Right hand, third digit", "F8":"Right hand, fourth digit", "F9":"Right hand, fifth digit",
  "FA":"Left hand, thumb", "T1":"Left foot, second digit", "T2":"Left foot, third digit",
  "T3":"Left foot, fourth digit", "T4":"Left foot, fifth digit", "T5":"Right foot, great toe",
  "T6":"Right foot, second digit", "T7":"Right foot, third digit", "T8":"Right foot, fourth digit",
  "T9":"Right foot, fifth digit", "TA":"Left foot, great toe", "LC":"Left circumflex artery",
  "LD":"Left anterior descending artery", "RC":"Right coronary artery", "RA":"Replacement of a DME item",
  "NU":"New equipment", "RR":"Rental", "UE":"Used equipment", "KO":"Single drug unit dose",
};

// Codes where repeating the identical line is almost never right even without dates:
// office/ED visits and surgical procedures.
const isStrictDuplicate = (code) => isEM(code) || /^[1-6]\d{4}$/.test(code);

const HIGH_COMPLEXITY_EM = new Set(["99215","99205","99223","99284","99285","99233"]);

// A code list passed to auditItems(). get(code) -> { description, status } or undefined.
function makeReference(codeToDescription) {
  const map = new Map(Object.entries(codeToDescription).map(([code, description]) => [code, { description, status: 'active' }]));
  return { source: 'demo', get: (code) => map.get(code) };
}
const demoReference = makeReference(DEMO_CPT_REF);

// "Usually billed once per visit" vs "repeatable but capped" is a judgment about
// each code, kept here so it does NOT depend on the wording of imported official
// descriptions (e.g. the official chest X-ray wording doesn't contain "x-ray").
const ONCE_PER_ENCOUNTER = new Set(Object.keys(DEMO_CPT_REF).filter(c =>
  /visit|panel|x-ray|ultrasound|electrocardiogram|urinalysis|pregnancy test/i.test(DEMO_CPT_REF[c])));
const REPEATABLE_BUT_CAPPED = new Set(Object.keys(DEMO_CPT_REF).filter(c =>
  /injection|infusion|iv push/i.test(DEMO_CPT_REF[c])));

/**
 * Expects an array of line items already parsed on the client:
 * { code, modifier (nullable), modifiers (optional array), date (optional "M/D"), desc, qty, charge }
 * Returns the same array with a `flags` array attached to each item,
 * exactly matching the client-side logic in claimscrub-tool.html.
 */
function auditItems(items, reference = demoReference) {
  const results = items.map((it, i) => {
    const known = reference.get(it.code);
    return { ...it, id: i, description: known ? known.description : null, flags: [] };
  });

  // 1. Duplicate detection. Same code and same charge more than once:
  //   - on the same date            -> likely duplicate (red)
  //   - on different dates          -> normal (repeat labs, daily hospital care, etc.)
  //   - dates not readable          -> red for visits/surgery, otherwise "check this"
  const groups = {};
  results.forEach(it => {
    const key = it.code + '|' + it.charge;
    (groups[key] = groups[key] || []).push(it);
  });
  Object.values(groups).forEach(group => {
    if (group.length < 2) return;
    const dated = group.filter(it => it.date);
    const undated = group.filter(it => !it.date);
    const byDate = {};
    dated.forEach(it => { (byDate[it.date] = byDate[it.date] || []).push(it); });
    Object.entries(byDate).forEach(([date, same]) => {
      if (same.length > 1) same.forEach(it => it.flags.push({ level: 'red',
        reason: 'This exact code and charge appears ' + same.length + ' times on ' + date + '. Likely a duplicate billing.' }));
    });
    if (undated.length && undated.length + (dated.length ? 1 : 0) > 1) {
      const n = group.length;
      undated.forEach(it => {
        if (isStrictDuplicate(it.code) && !dated.length) {
          it.flags.push({ level: 'red', reason: 'This exact code and charge appears ' + n + ' times. Likely a duplicate billing.' });
        } else {
          it.flags.push({ level: 'yellow', reason: 'This exact code and charge appears ' + n + ' times, and the dates could not be read. If these were on different dates (for example, a repeated lab test), this is normal. If they were on the same date, ask whether it is a duplicate.' });
        }
      });
    }
  });

  // 2. Unbundling (only within the same date when dates are known)
  const sameVisit = (x, y) => !x.date || !y.date || x.date === y.date;
  const hasMod = (it, set) => (it.modifiers || (it.modifier ? [it.modifier] : [])).some(m => set.has(m));
  const flagged = new Set();
  UNBUNDLE_RULES.forEach(rule => {
    results.filter(x => x.code === rule.a).forEach(x => {
      const partners = results.filter(y => y !== x && sameVisit(x, y) &&
        (rule.em ? isEM(y.code) : y.code === rule.b));
      partners.forEach(y => {
        if (rule.type === 'distinct' && (hasMod(x, DISTINCT_MODIFIERS) || hasMod(y, DISTINCT_MODIFIERS))) return;
        if (rule.type === 'emNeeds25' && hasMod(y, new Set(['25']))) return;
        const extra = rule.type === 'emNeeds25'
          ? ' The visit line has no modifier 25, which is normally needed to bill both.'
          : ' Neither line has a modifier showing they were separate services.';
        [[x, y], [y, x]].forEach(([it, other]) => {
          const tag = it.id + '|' + other.code;
          if (flagged.has(tag)) return;
          flagged.add(tag);
          it.flags.push({ level: 'red', reason: 'Billed alongside ' + other.code + ': ' + rule.why + '.' + extra });
        });
      });
    });
  });

  // 3. Unknown or retired code
  results.forEach(it => {
    const known = reference.get(it.code);
    if (!known) {
      it.flags.push({ level: 'yellow', reason: 'Code not found in the standard reference set — could be valid but uncommon, or mistyped/invalid. Worth confirming.' });
    } else if (known.status === 'retired') {
      it.flags.push({ level: 'yellow', reason: 'This code is no longer in the current code set (it was retired in a recent update). It may be valid only for older dates of service, so it is worth confirming the date of service on the bill.' });
    }
  });

  // 4. Modifier check
  results.forEach(it => {
    const mods = it.modifiers || (it.modifier ? [it.modifier] : []);
    mods.filter(m => !VALID_MODIFIERS[m]).forEach(m => {
      it.flags.push({ level: 'yellow', reason: 'Modifier "' + m + '" is not one ClaimScrub recognizes. It may be a typo or a reading error, or a less common modifier. Worth asking what it means.' });
    });
  });

  // 5. Quantity check
  results.forEach(it => {
    if (it.charge != null && it.qty > 1) {
      const onceTypical = ONCE_PER_ENCOUNTER.has(it.code);
      const repeatableButCapped = REPEATABLE_BUT_CAPPED.has(it.code);
      if (onceTypical && it.qty >= 2) {
        it.flags.push({ level: 'yellow', reason: 'Quantity of ' + it.qty + ' is unusual for a service typically billed once per encounter.' });
      } else if (repeatableButCapped && it.qty >= 8) {
        it.flags.push({ level: 'yellow', reason: 'Quantity of ' + it.qty + ' is unusually high for this type of injection/infusion in a single visit — worth confirming against the medical record.' });
      }
    }
  });

  // 6. Upcoding heuristic (weak signal, always yellow)
  const hasSupportingCodes = results.some(r => {
    const known = reference.get(r.code);
    return !HIGH_COMPLEXITY_EM.has(r.code) && known && known.status === 'active';
  });
  results.forEach(it => {
    if (HIGH_COMPLEXITY_EM.has(it.code) && !hasSupportingCodes) {
      it.flags.push({ level: 'yellow', reason: 'This is a high-complexity visit code billed with no other procedure, lab, or imaging codes on the bill to support that level of complexity. This is a weak signal, not a confirmed error.' });
    }
  });

  return results;
}

function summarize(results) {
  const redCount = results.filter(it => it.flags.some(f => f.level === 'red')).length;
  const yellowCount = results.filter(it => !it.flags.some(f => f.level === 'red') && it.flags.length).length;
  const clearCount = results.length - redCount - yellowCount;
  const redCharges = results
    .filter(it => it.flags.some(f => f.level === 'red'))
    .reduce((sum, it) => sum + (it.charge || 0), 0);
  return { redCount, yellowCount, clearCount, redCharges };
}

module.exports = { CPT_REF: DEMO_CPT_REF, DEMO_CPT_REF, makeReference, UNBUNDLE_RULES, VALID_MODIFIERS, auditItems, summarize };
