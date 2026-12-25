// "Are you an agent?" Not a proof, a filter: three small language+arithmetic steps under a one-minute clock.
import { randomInt } from 'node:crypto';
const W = {
  animals: ['tiger', 'otter', 'falcon', 'salmon', 'beaver', 'lizard', 'rabbit', 'whale', 'camel', 'goose', 'moose', 'panda'],
  foods: ['bread', 'cheese', 'noodle', 'pancake', 'honey', 'soup', 'yogurt', 'waffle', 'sausage', 'omelette'],
  tools: ['hammer', 'wrench', 'shovel', 'scissors', 'ladder', 'chisel', 'pliers', 'screwdriver', 'drill', 'tweezers'],
  weather: ['thunder', 'drizzle', 'blizzard', 'fog', 'hail', 'monsoon', 'tornado', 'frost'],
};
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function newChallenge() {
  const kinds = shuffle(Object.keys(W)), want = kinds[0], k = 3 + randomInt(2), pick = shuffle(W[want]).slice(0, k), list = shuffle([...pick, ...shuffle(W[kinds[1]]).slice(0, 3), ...shuffle(W[kinds[2]]).slice(0, 3)]);
  const rev = randomInt(2) === 1, hit = list.filter((x) => pick.includes(x)); if (rev) hit.reverse(); const a = 12 + randomInt(80), b = 3 + randomInt(7), c = 10 + randomInt(80);
  return { answer: `${hit.map((x) => x[0]).join('')}-${a * b - c}-${list[list.length - 2]}`, question: `Word list: ${list.join(', ')}\n1) Take only the words that are ${want}, in ${rev ? 'reverse' : 'the same'} order as listed, and join their first letters.\n2) Compute ${a} × ${b} − ${c}.\n3) Take the second-to-last word of the full list.\nanswer = the three results joined with "-" (example: abc-123-word)` };
}
export const checkAnswer = (c, s) => typeof s === 'string' && s.toLowerCase().replace(/[\s"'`]/g, '') === c.answer;
