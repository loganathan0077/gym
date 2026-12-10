# DO NOT EXECUTE THESE MIGRATIONS ON THE SHARED APR DATABASE

The migration files `001_*.sql` through `011_*.sql` in this directory use **unprefixed** table and enum names (`profiles`, `user_role`, `organizations`, `branches`, `members`, etc.).

Because the target Supabase project already hosts **APR Vehicle Management** (which owns `profiles`, `user_role`, `vehicles`, `documents`, `drivers`, `services`, `trip_logs`, and `fuel_logs`), running `001`–`011` would conflict with existing APR objects.

**Use `supabase/gym_migrations/` instead**, which uses `gym_` prefixes for all tables, enums, functions, and RLS policies.
