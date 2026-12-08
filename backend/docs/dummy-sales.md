# Demonstration sales command

`generate_dummy_sales` only runs with a separately configured SQLite default database. It rejects PostgreSQL, including Supabase. Prepare a development copy using an approved method before running it; the command does not copy production data. Never point it at a database that must remain untouched.

The system has no stored reporting hierarchy. Provide a JSON file whose keys are existing assigned agent IDs and whose values identify their actual broker and manager, for example:

```json
{"12": {"broker": 23, "manager": 34}}
```

Existing `agent-commission-percent`, `broker-commission-percent`, and `manager-commission-percent` system parameters are required. No defaults are invented. Run `python manage.py generate_dummy_sales --mapping path/to/mapping.json --dry-run` with the separate SQLite settings selected. Remove `--dry-run` to apply. Use `--remove --dry-run` to preview removal and `--remove` to remove all unchanged marked records. Cleanup refuses to proceed if a marked sale or its lot or matched blueprint has changed. Keep the notes marker intact. Back up the development database before applying or removing records.

Only approved reservations with a known assigned agent, an unsold reserved lot, a positive price, an existing client and subdivision are considered. Sale dates never precede creation or review of the reservation. Months without suitable reservations remain empty. The command cannot create historical data earlier than the actual reservations, establish an undocumented hierarchy, or guarantee representation for every month or staff member. It skips ambiguous or inconsistent blueprint matches.

Eligible reservations are distributed with a deterministic seasonal baseline and seeded month-specific variation. This produces ordinary peak and slow periods without fabricating prices or forcing an upward trend. Monthly totals remain the sum of real lot prices in the isolated demonstration database. API transaction rows expose `is_demonstration_data`, and monthly prediction history exposes `demonstration_sales` plus `data_source` (`actual`, `mixed`, or `demonstration`) so generated records are never silently presented as legitimate history.

To export the proposed transactions without retaining database changes, add `--csv dummy_sales.csv --dry-run` to the generation command. The CSV contains existing record IDs, sale dates, contract prices, and role commissions. The file must not already exist. The CSV is an export of proposed sales, not an import into the system.
