-- Business products: an optional specification ("1 kg, rich fruit, eggless"), shown on the
-- Products tab.
alter table public.bpt_products
  add column spec text check (spec is null or char_length(spec) <= 300);
