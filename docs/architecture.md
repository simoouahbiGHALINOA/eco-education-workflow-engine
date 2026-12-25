# Architecture: education workflow engine

## Aggregate and state machine

Each workflow is an enrollment of one learner into one course. It carries three independent but ordered state fields:

| Area | States and transitions |
| --- | --- |
| Enrollment | `pending` → `submitted` |
| Approval | `pending` → `approved` or `rejected`, only after enrollment submission |
| Assessment | `blocked` → `ready` → `submitted` → `passed` or `failed` |

Assessment opening requires an approved enrollment and a `passed` assessment for every declared prerequisite workflow. Prerequisite IDs must exist when the dependent workflow is created, and self-dependency is rejected. There are no generic state setters: callers request named actions and the transition function validates each precondition. Every accepted action appends a timestamped history record.

`src/domain.mjs` contains pure constructors and transition logic. Dependencies are deduplicated and bounded to 100 per workflow.

## API and persistence

`src/server.mjs` exposes `GET /workflows`, `POST /workflows`, and `POST /workflows/{id}/transitions` as JSON endpoints. Transition requests load the current records, apply the domain transition, then save the complete updated collection by writing a sibling file and renaming it atomically.

The local JSON store is intentionally scoped to a single process. It does not provide multi-writer locking, authentication, durable message delivery, or integration with institutional identity and LMS systems. A production deployment should replace it with transactional storage and authorization appropriate to the institution.

## Validation

The Node test suite exercises transition ordering, prerequisite gates before and after completion, API validation, and event history. Local CI commands are `npm run lint`, `npm test`, and `npm run build`.
