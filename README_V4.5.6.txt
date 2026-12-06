JUSTISEC 4.5.6 QUERY REFINERY
Build: python jsonl_query.py build JSONL_COLUMNAR.sqlite JSONL_QUERY.sqlite
Search: python jsonl_query.py query JSONL_QUERY.sqlite '["/tag","a"]' '["/depth",5]' --limit 10
Use --mode or for union, --exclude '["/depth",5]' for exclusion. Output is original JSONL records, count on stderr. Paths relative to record payload; /* matches array members independently, not correlated array objects. Exact JSON scalar matching is type-sensitive. Existing V4.5.5 restore/get commands remain compatible. No incremental indexing or SQL Element Core cross-link yet. Build holds postings in memory. Private captured data; review before sharing.
