// Display-side mirror of api/_lib/giftCatalog.js -- keep both in sync.
// The price shown here is cosmetic only: the real charge is always created
// server-side for this exact amount and verified against Stripe before
// anything is credited or recorded, so there's no way to pay less than a
// gift's listed price and still have it "count" as that gift.
export const GIFT_CATALOG = [
  { id: 'rose',    name: 'Rose',     price: 1,   emoji: '🌹', gradient: 'from-rose-400 to-pink-500' },
  { id: 'heart',   name: 'Heart',    price: 2,   emoji: '💖', gradient: 'from-pink-500 to-rose-500' },
  { id: 'popcorn', name: 'Popcorn',  price: 3,   emoji: '🍿', gradient: 'from-amber-400 to-yellow-500' },
  { id: 'star',    name: 'Star',     price: 5,   emoji: '⭐', gradient: 'from-yellow-500 to-amber-500' },
  { id: 'giftbox', name: 'Gift Box', price: 10,  emoji: '🎁', gradient: 'from-purple-500 to-violet-600' },
  { id: 'fire',    name: 'Fire',     price: 15,  emoji: '🔥', gradient: 'from-orange-500 to-red-500' },
  { id: 'diamond', name: 'Diamond',  price: 25,  emoji: '💎', gradient: 'from-cyan-400 to-blue-500' },
  { id: 'rocket',  name: 'Rocket',   price: 50,  emoji: '🚀', gradient: 'from-indigo-500 to-purple-600' },
  { id: 'crown',   name: 'Crown',    price: 100, emoji: '👑', gradient: 'from-orange-400 to-red-600' },
];

export function getGiftById(giftId) {
  return GIFT_CATALOG.find((g) => g.id === giftId) || null;
}

export function getGiftByPrice(price) {
  return GIFT_CATALOG.find((g) => g.price === price) || null;
}
