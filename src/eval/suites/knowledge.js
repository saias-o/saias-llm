'use strict';

// Knowledge: a quiz of specialist facts (obscure history, research-level physics, niche science)
// that mid-size models rarely store. Prompts are tiny; the short answer is matched against a
// pattern, or a number against a range.

const { contentOf } = require('../client');

const FORMAT = 'Answer from memory. End your reply with a last line of the form "Answer: <short answer>".';

const TASKS = [
  // History
  { id: 'knowledge.kircholm-year', question: 'In which year did Polish-Lithuanian hussars rout a much larger Swedish army at the Battle of Kircholm?', answer: '1605', match: /\b1605\b/ },
  { id: 'knowledge.kircholm-commander', question: 'Who commanded the Polish-Lithuanian army at the Battle of Kircholm?', answer: 'Jan Karol Chodkiewicz', match: /chodkiewicz/ },
  { id: 'knowledge.irene-son', question: 'Which Byzantine emperor was blinded in 797 on the orders of his mother, Irene of Athens?', answer: 'Constantine VI', match: /constantin(e|os)? vi\b/ },
  { id: 'knowledge.angkor-wat', question: 'Which Khmer king began the construction of Angkor Wat?', answer: 'Suryavarman II', match: /suryavarman/ },
  { id: 'knowledge.taginae', question: 'Which Byzantine general defeated the Ostrogothic king Totila at the Battle of Taginae in 552?', answer: 'Narses', match: /narses/ },
  { id: 'knowledge.raichur', question: 'Which Vijayanagara emperor won the Battle of Raichur in 1520 against the Sultan of Bijapur?', answer: 'Krishnadevaraya', match: /krishna\s?deva\s?raya/ },
  { id: 'knowledge.legnica', question: 'Which Polish duke was killed at the Battle of Legnica against the Mongols in 1241?', answer: 'Henry II the Pious', match: /pious|pobozny|fromme|\b(henry|henryk|heinrich|henri) ii\b/ },
  { id: 'knowledge.oliva', question: 'Which 1660 treaty ended the war between Sweden and the Polish-Lithuanian Commonwealth during the Second Northern War?', answer: 'The Treaty of Oliva', match: /oliva/ },
  { id: 'knowledge.magdala', question: 'Which Ethiopian emperor died at Magdala in 1868 as a British expedition stormed his fortress?', answer: 'Tewodros II', match: /tewodros|theodore/ },
  { id: 'knowledge.sicilian-vespers', question: 'Against which king was the Sicilian Vespers revolt of 1282 directed?', answer: 'Charles I of Anjou', match: /anjou|\bcharles i\b/ },
  // Physics
  { id: 'knowledge.kss-bound', question: 'What is the common name of the conjectured lower bound eta/s >= hbar/(4 pi k_B) on the ratio of shear viscosity to entropy density?', answer: 'The KSS bound (Kovtun-Son-Starinets)', match: /kss|kovtun/ },
  { id: 'knowledge.lsm', question: 'Which theorem states that a translation-invariant spin chain with half-integer spin per unit cell cannot have a unique gapped ground state?', answer: 'The Lieb-Schultz-Mattis theorem', match: /lieb/ },
  { id: 'knowledge.fermion-doubling', question: 'Which no-go theorem shows that a local, hermitian, translation-invariant lattice action cannot describe a single chiral fermion (fermion doubling)?', answer: 'The Nielsen-Ninomiya theorem', match: /nielsen/ },
  { id: 'knowledge.fflo', question: 'What is the name of the superconducting state with Cooper pairs of non-zero total momentum that can appear in a strong Zeeman field?', answer: 'The FFLO state (Fulde-Ferrell-Larkin-Ovchinnikov)', match: /fflo|loff|fulde|larkin/ },
  { id: 'knowledge.he3-abm', question: 'Which superfluid phase of helium-3 is described by the Anderson-Brinkman-Morel (ABM) state?', answer: 'The A phase', match: /(^|[^a-z])a(-|\s)?phase|3?he-a\b|^a$|^the a$/ },
  { id: 'knowledge.ising-nu', question: 'What is the correlation-length critical exponent nu of the three-dimensional Ising universality class, to two decimals?', answer: '0.63', range: [0.62, 0.64] },
  { id: 'knowledge.magic-angle', question: 'At about what twist angle, in degrees, does twisted bilayer graphene show flat bands and superconductivity (the "magic angle")?', answer: '1.1', range: [1.0, 1.15] },
  { id: 'knowledge.neeman', question: 'Which physicist proposed the SU(3) "eightfold way" classification of hadrons independently of Murray Gell-Mann in 1961?', answer: "Yuval Ne'eman", match: /ne.?eman/ },
  { id: 'knowledge.luttinger', question: 'What is the name of the model of interacting one-dimensional fermions whose low-energy excitations separate into independent spin and charge modes?', answer: 'The Tomonaga-Luttinger liquid', match: /luttinger/ },
  // Other sciences
  { id: 'knowledge.monster-rep', question: 'What is the dimension of the smallest non-trivial complex irreducible representation of the Monster group?', answer: '196883', match: /\b196\s?,?883\b/ },
  { id: 'knowledge.heegner', question: 'How many Heegner numbers are there (square-free d such that the imaginary quadratic field Q(sqrt(-d)) has class number 1)?', answer: '9', match: /^\D*\b(9|nine)\b/ },
  { id: 'knowledge.puerto-rico-trench', question: 'What is the name of the deepest point of the Puerto Rico Trench?', answer: 'The Milwaukee Deep (or Brownson Deep)', match: /milwaukee|brownson/ },
  { id: 'knowledge.perey', question: 'Which chemical element did Marguerite Perey discover in 1939?', answer: 'Francium', match: /francium/ },
  { id: 'knowledge.no-mito-genome', question: 'Which genus contains the parasite reported in 2020 as the first known animal without a mitochondrial genome?', answer: 'Henneguya', match: /henneguya/ },
  { id: 'knowledge.pre-rodinia', question: 'What is the name of the supercontinent that is thought to have existed about 1.8 billion years ago, before Rodinia?', answer: 'Columbia (Nuna)', match: /columbia|nuna/ },
];

// The text after the last "Answer:" label, else the whole reply; lowercase, without accents,
// with every kind of dash written "-".
function finalAnswer(text) {
  const clean = String(text).replace(/\*\*/g, '');
  const lines = [...clean.matchAll(/answer\s*:\s*([^\n]*)/gi)];
  const source = lines.length ? lines[lines.length - 1][1] : clean;
  // Models write hyphens as U+2010 to U+2015 or a minus sign as often as "-".
  return source.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2010-\u2015\u2212]/g, '-').toLowerCase().trim();
}

function correct(task, answer) {
  if (!task.range) return task.match.test(answer);
  const n = answer.match(/\d+(?:\.\d+)?/);
  return Boolean(n) && Number(n[0]) >= task.range[0] && Number(n[0]) <= task.range[1];
}

module.exports = TASKS.map(task => ({
  id: task.id,
  title: task.question.slice(0, 60),
  // A small model can loop on a question it does not know: cap it rather than wait for the timeout.
  request: () => ({ messages: [{ role: 'user', content: `${task.question}\n\n${FORMAT}` }], max_tokens: 8000 }),
  score(res) {
    const answer = finalAnswer(contentOf(res.message));
    return { score: correct(task, answer) ? 1 : 0, detail: `${answer.slice(0, 40)} (expected ${task.answer})` };
  },
  reference: () => ({ role: 'assistant', content: `Answer: ${task.answer}` }),
}));
module.exports.finalAnswer = finalAnswer;
module.exports.QUESTIONS = TASKS.map(t => ({ id: t.id, question: t.question }));
