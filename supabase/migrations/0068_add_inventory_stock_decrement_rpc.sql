-- stock_quantity on inventory_products was never decremented anywhere after
-- a sale (confirmed by grepping the whole API layer) -- a store's "live"
-- inventory count never actually moved regardless of how many units sold,
-- so low-stock alerts and the marketplace's own "N in stock" display were
-- both meaningless. A guarded, atomic decrement (never goes below 0, so a
-- race between two concurrent buyers can't double-oversell past zero) that
-- api/_handlers/checkout.js and api/_handlers/cart-checkout.js call after a
-- successful inventory-sourced purchase.
create or replace function public.decrement_inventory_stock(p_item_id uuid, p_quantity integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.inventory_products
  set stock_quantity = greatest(0, coalesce(stock_quantity, 0) - p_quantity)
  where id = p_item_id and track_inventory = true;
end;
$$;
