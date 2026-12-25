/** What an agent does with the join puzzle, reading only the question text. */
export function solve(q) {
  const list = /Word list: (.*)/.exec(q)[1].split(', '), kind = /that are (\w+), in (reverse|the same)/.exec(q), K = { animals: 'tiger otter falcon salmon beaver lizard rabbit whale camel goose moose panda', foods: 'bread cheese noodle pancake honey soup yogurt waffle sausage omelette', tools: 'hammer wrench shovel scissors ladder chisel pliers screwdriver drill tweezers', weather: 'thunder drizzle blizzard fog hail monsoon tornado frost' }[kind[1]].split(' ');
  const hit = list.filter((x) => K.includes(x)); if (kind[2] === 'reverse') hit.reverse(); const [, a, b, c] = /Compute (\d+) × (\d+) − (\d+)/.exec(q).map(Number); return `${hit.map((x) => x[0]).join('')}-${a * b - c}-${list.at(-2)}`;
}
