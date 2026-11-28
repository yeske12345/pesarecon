# @pesarecon/reconciliation

Pure TypeScript package reserved for deterministic reconciliation logic.

## Rules

- No Fastify, Drizzle, PostgreSQL, React or API imports.
- No persistence and no HTTP concerns.
- Same input and configuration must produce the same output.
- Matching algorithms are not implemented in M0.2.

The `purity.test.ts` test fails if a forbidden infrastructure import is added.

## Structure

```text
src/
├── types/         input, proposal and result types
├── matching/      deterministic matching (M5)
├── candidates/    candidate generation and ranking (M5)
├── rules/         matching rules (M5)
├── allocation/    allocation validation (M5/M6)
└── index.ts
```

The backend validates and commits proposals inside transaction-safe database
operations; this package only proposes outcomes.
