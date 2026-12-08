'use strict';

// Science: five short problems in orbital mechanics, chemistry, genetics and number theory that
// take several reasoning steps or hide a trap. The final number is compared with a tolerance.

const { contentOf } = require('../client');

const TIMEOUT_MS = 30 * 60 * 1000;
const MAX_TOKENS = 12000;

const FORMAT = 'Work it out, then end your reply with a last line of the form "Answer: <number>" (a plain number, no units).';

const TASKS = [
  {
    id: 'science.titration-ph',
    question: '50.0 mL of 0.100 M acetic acid (Ka = 1.8e-5) is titrated with 0.100 M NaOH at 25 °C (Kw = 1.0e-14). What is the pH after 50.0 mL of NaOH has been added? Give two decimals.',
    answer: 8.72, abs: 0.03,
  },
  {
    id: 'science.x-linked',
    question: 'Red-green colour blindness is X-linked recessive, and 8% of men in a population are colour blind (Hardy-Weinberg equilibrium). A woman whose father is colour blind, and whose mother is a random woman from this population, has a son with a man who is not colour blind. What is the probability that the son is colour blind?',
    answer: 0.54, abs: 0.005,
  },
  {
    id: 'science.hohmann',
    question: 'A satellite in a circular orbit 400 km above the Earth (Earth radius 6371 km, GM = 3.986e14 m^3/s^2) moves to a circular geostationary orbit of radius 42164 km with a Hohmann transfer. What is the total delta-v of the two burns, in km/s?',
    answer: 3.857, rel: 0.015,
  },
  {
    id: 'science.dissociation',
    question: 'Pure N2O4 is placed in a vessel and the equilibrium N2O4(g) <=> 2 NO2(g) is reached with Kp = 0.15 (pressures in bar) at a total pressure of 1.00 bar. What is the mole fraction of NO2 at equilibrium?',
    answer: 0.3195, abs: 0.004,
  },
  {
    id: 'science.inclusion-exclusion',
    question: 'How many integers n with 1 <= n <= 1,000,000 are divisible by none of 2, 3, 5 and 7, but are divisible by 11 or by 13 (or both)?',
    answer: 36763, abs: 0,
  },
];

// The number on the last "Answer:" line, else the last number in the reply.
function finalNumber(text) {
  const clean = String(text).replace(/\*\*/g, '').replace(/(\d),(?=\d{3}\b)/g, '$1');
  const NUM = /[-+]?\d*\.?\d+(?:[eE][-+]?\d+)?(?:\s*[x×]\s*10\^\{?[-+]?\d+\}?)?/g;
  const lines = [...clean.matchAll(/answer\s*[:=]\s*([^\n]*)/gi)];
  const source = lines.length ? lines[lines.length - 1][1] : clean;
  const nums = source.match(NUM);
  if (!nums) return null;
  const raw = lines.length ? nums[0] : nums[nums.length - 1];
  const sci = raw.match(/^([-+]?\d*\.?\d+)\s*[x×]\s*10\^\{?([-+]?\d+)\}?$/);
  return sci ? Number(sci[1]) * 10 ** Number(sci[2]) : Number(raw);
}

function close(value, task) {
  if (value === null || !Number.isFinite(value)) return false;
  if (task.rel !== undefined) return Math.abs(value - task.answer) <= task.rel * Math.abs(task.answer);
  return Math.abs(value - task.answer) <= task.abs;
}

module.exports = TASKS.map(task => ({
  id: task.id,
  title: `Solves ${task.id.split('.')[1]}`,
  timeoutMs: TIMEOUT_MS,
  request: () => ({ messages: [{ role: 'user', content: `${task.question}\n\n${FORMAT}` }], max_tokens: MAX_TOKENS }),
  score(res) {
    const value = finalNumber(contentOf(res.message));
    return { score: close(value, task) ? 1 : 0, detail: `${value} (expected ${task.answer})` };
  },
  reference: () => ({ role: 'assistant', content: `Step by step...\n\nAnswer: ${task.answer}` }),
}));
module.exports.finalNumber = finalNumber;
