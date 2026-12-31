// Server-authoritative gift catalog for the livestream tipping/gift system
// (TikTok-style priced gifts rather than a plain dollar-amount tip). Mirrored
// for display in src/lib/giftCatalog.js -- keep both in sync. The actual
// amount a tipper is charged always comes from the real, Stripe-verified
// PaymentIntent (handleCreditFromPayment in api/_handlers/wallet.js), never
// from this catalog or anything else the client claims -- this catalog's
// only job server-side is to confirm a claimed gift_id's price actually
// matches what was charged before the tip record is allowed to display that
// gift's name/animation; a mismatch falls back to a plain custom tip.
export const GIFT_CATALOG = [
  { id: 'rose',    name: 'Rose',     price: 1,   emoji: '🌹' },
  { id: 'heart',   name: 'Heart',    price: 2,   emoji: '💖' },
  { id: 'popcorn', name: 'Popcorn',  price: 3,   emoji: '🍿' },
  { id: 'star',    name: 'Star',     price: 5,   emoji: '⭐' },
  { id: 'giftbox', name: 'Gift Box', price: 10,  emoji: '🎁' },
  { id: 'fire',    name: 'Fire',     price: 15,  emoji: '🔥' },
  { id: 'diamond', name: 'Diamond',  price: 25,  emoji: '💎' },
  { id: 'rocket',  name: 'Rocket',   price: 50,  emoji: '🚀' },
  { id: 'crown',   name: 'Crown',    price: 100, emoji: '👑' },
];

export function getGiftById(giftId) {
  return GIFT_CATALOG.find((g) => g.id === giftId) || null;
}
