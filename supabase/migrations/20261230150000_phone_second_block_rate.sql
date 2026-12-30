-- Phone support gets a third tier: a rate for the second 15-minute block on its own.
--
-- Michael's agreed ladder is $15 for the first block, $15 for the second, then $20 for each block after that,
-- which two rates cannot express. The column is nullable: an old call keeps first_rate + next_rate and reads
-- exactly as it did, and a call logged after this change also records what the second block cost.
--
-- Run in the Supabase SQL editor before deploying. Table grants already cover new columns.

alter table public.phone_calls
  add column if not exists second_rate numeric(10,2);
