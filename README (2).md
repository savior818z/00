# JUSTISEC 4.5.7 Search Intelligence — initial implementation
Python 3.11+ with SQLite FTS5. Offline only. Keep source data private; no sanitization performed.

Build: `python search.py build UNIFIED.jsonl SEARCH.sqlite`
Search: `python search.py query SEARCH.sqlite 'tag:a AND event:click' --entity`
Retrieve original records: add `--source UNIFIED.jsonl` (verifies source SHA-256 before retrieval).
History: `python search.py advise SEARCH.sqlite`

Record mode intersects observations; entity mode projects each operand onto capture-path/node pairs before Boolean operations. Entity mode excludes observations without a recognized node identifier. NOT uses the selected universe. Operators uppercase; explicit AND/OR/XOR required. Supports quoted phrases, casefolded field matching, glob patterns, numeric ranges and comparisons, normalized event names, original event names, selected CSS and endpoint fields. Field paths use JSON pointer syntax with /* for array members. Array conditions are independent, not correlated. Original event values are preserved but field lookup is case-insensitive. JS function names are lexical candidates from inline scripts, not AST analysis. Endpoint classification is extension-based, not an authorization or navigation policy. CSS declarations are independent matches. FTS indexes selected text fields only. The hierarchy edge table is populated but graph operators are not exposed. Query history is local and may contain sensitive terms.

Not implemented: full regex/proximity/fuzzy/vocabulary/ranking engines, CSS/XPath execution, call graph, runtime listener inspection, date ranges, adaptive rule generation, incremental updates, full SQL cross-index, compact postings integration. This is an additive sidecar, not a replacement for the compact V4.5.6 database. The sidecar prioritizes query flexibility over size. Report timings are local warm/cold mixed lookups, excluding startup and output. Tests verify alias equivalence and report observed counts, not exhaustive independent scan validation.
