// rules.js: a blind auction for two. No DOM in here, so both tabs and the machine player work it out the same way.
export const KINDS = ['bid', 'word', 'double', 'copy', 'catch'];
export const COINS = 20, PRIZES = [1, 2, 3, 4, 5];
export const letters = (w = '') => Math.min(10, (String(w).match(/\p{L}/gu) ?? []).length);
export function shuffle(list, random = Math.random) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// #region resolve
const num = (v, most) => Math.max(0, Math.min(most, Math.round(+v) || 0));
/** What a card bids before it looks at the other one. */
function plain(m, coins) {
  if (m.kind === 'bid') return num(m.amount, coins);
  if (m.kind === 'word') return Math.min(letters(m.word), coins * 2);
  if (m.kind === 'double') return Math.min(num(m.amount, 6) * (m.twice ? 2 : 1), coins);
  return 0;
}
/** Two moves, { kind, ...the values on the card }, and what each player has left. Returns who won and what each pays. */
export function resolve(a, b, coinsA, coinsB) {
  const both = [[a, b, coinsA, coinsB], [b, a, coinsB, coinsA]];
  const bid = both.map(([me, them, mine, theirs]) => (me.kind !== 'copy' ? plain(me, mine) : them.kind === 'copy' ? 0 : Math.min(mine, plain(them, theirs) + (me.how === 'more' ? 1 : 0))));
  const caught = both.map(([me], i) => me.kind === 'catch' && Math.abs(num(me.guess, 20) - bid[1 - i]) <= 1);
  const win = caught[0] !== caught[1] ? (caught[0] ? 0 : 1) : caught[0] || bid[0] === bid[1] ? -1 : bid[0] > bid[1] ? 0 : 1;
  const pays = both.map(([me], i) => {
    if (win === i) return caught[i] ? 0 : me.kind === 'word' ? Math.floor(bid[i] / 2) : bid[i];
    return me.kind === 'double' && me.twice ? Math.floor(bid[i] / 2) : 0;       // doubling costs you even if you lose
  });
  return { win, bid, pays, caught };
}
// #endregion resolve

const WORDS = ['fig', 'moth', 'otter', 'walnut', 'biscuit', 'umbrella', 'wheelbarrow'];
/** The machine player. It spends more on the bigger prizes, and picks among what's left at random. */
export function choose(hand, prize, coins, left, random = Math.random) {
  const fair = Math.min(coins, Math.max(1, Math.round(coins / Math.max(1, left) * (0.55 + prize * 0.17) + (random() - 0.5) * 4)));
  const liked = hand.filter((k) => (prize >= 4 ? k !== 'catch' || random() < 0.5 : k !== 'double')), from = liked.length ? liked : hand, kind = from[Math.floor(random() * from.length)];
  if (kind === 'bid') return { kind, amount: Math.min(10, fair) };
  if (kind === 'word') return { kind, word: WORDS[Math.max(0, Math.min(WORDS.length - 1, fair - 2))] };
  if (kind === 'double') return { kind, amount: Math.min(6, Math.ceil(fair / 2)), ...(random() < 0.6 ? { twice: 'yes' } : {}) };
  if (kind === 'copy') return { kind, how: random() < 0.75 ? 'more' : 'same' };
  return { kind, guess: Math.max(0, Math.min(10, Math.round(2 + prize * 1.1 + (random() - 0.5) * 4))) };
}

// #region seal
/** A move is sealed with a random number, so that a tab can say "I've chosen" without saying what. */
export async function seal(move, salt = crypto.randomUUID()) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + JSON.stringify(move)));
  return { salt, hash: [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('') };
}
// #endregion seal
