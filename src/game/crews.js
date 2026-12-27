// Three crews. Riding for one gives its bonus, and what you do on its runs counts toward its colours.
import { load, save, settings } from './store.js';

// ride: what the crew changes in tricks.js. count: what one run adds. need: totals for the jersey, then the frame.
export const CREWS = [
  { id: 'skylarks', name: 'Skylarks', what: 'Flips, spins and grabs pay 10% more', ride: { boost: 1.1 }, goal: 'Flips, spins and grabs landed', need: [15, 90],
    count: (run) => run.tricks.flatMap((t) => t.split(' + ')).filter((name) => name !== 'Air' && name !== 'Pump').length },
  { id: 'longline', name: 'Longline', what: 'Combos stay open a second longer', ride: { linger: 1 }, goal: 'Best combo of each run, added up', need: [10, 60],
    count: (run) => run.combo },
  { id: 'ironroot', name: 'Ironroot', what: 'A crash still banks half your combo', ride: { keep: 0.5 }, goal: 'Finishes without a crash', need: [2, 12],
    count: (run) => (run.finished && !run.crashes ? 1 : 0) },
];
export const REWARDS = ['jersey', 'frame'];

export const crewOf = (id) => CREWS.find((c) => c.id === id) ?? null;
export const crew = () => crewOf(settings.crew); // null: riding for nobody
export const progress = (id) => { const n = load('crews')?.[id]; return Number.isFinite(n) && n > 0 ? n : 0; };
export const rank = (id) => crewOf(id).need.filter((n) => progress(id) >= n).length;

// Adds a run that reached an end to the crew ridden for. Returns the lines for the results screen.
export function credit(run) {
  const c = crew();
  const added = c ? c.count(run) : 0;
  if (!added) return [];
  const before = rank(c.id);
  const total = progress(c.id) + added;
  save('crews', { ...load('crews'), [c.id]: total });
  const next = c.need[rank(c.id)];
  return [
    `${c.name}: +${added}${next ? ` (${total}/${next})` : ''}`,
    ...REWARDS.slice(before, rank(c.id)).map((part) => `New ${part} colour: ${c.name}`),
  ];
}
