-- Adds gift_id/gift_name to tip_transactions for the TikTok-style livestream
-- gift system (api/_lib/giftCatalog.js), and closes a forgery hole: the
-- existing "write your own tip" policy let any authenticated user insert a
-- tip_transactions row with ANY amount_usd and recipient, with no actual
-- payment behind it at all -- a fake "$500 tip" could be inserted directly
-- and would show up in the live tip feed / any tipper leaderboard, even
-- though no money ever moved. Real money movement was never at risk (that
-- always went through a separately-verified Stripe charge + wallet_move),
-- only the display/record of what was tipped.
--
-- Livestream tips now have their tip_transactions row written exclusively
-- by the server (handleCreditFromPayment in api/_handlers/wallet.js, using
-- the service-role admin client, which bypasses RLS entirely) only after
-- independently re-verifying a real, succeeded Stripe charge for that exact
-- amount. This policy removes the client's ability to insert/update a row
-- claiming is_livestream_tip = true at all; other tipping surfaces in the
-- app (ride tips, creator tips outside a livestream, etc.) still write
-- their own non-livestream tip rows as before.
alter table public.tip_transactions add column if not exists gift_id text;
alter table public.tip_transactions add column if not exists gift_name text;

drop policy if exists "tip_transactions_write_own" on public.tip_transactions;
create policy "tip_transactions_write_own" on public.tip_transactions
  for all to authenticated
  using (
    (auth.email() = tipper_email or auth.email() = from_email
     or auth.email() = recipient_email or auth.email() = creator_email)
    and coalesce(is_livestream_tip, false) = false
    or public.is_admin(auth.email())
  )
  with check (
    (auth.email() = tipper_email or auth.email() = from_email)
    and coalesce(is_livestream_tip, false) = false
    or public.is_admin(auth.email())
  );
