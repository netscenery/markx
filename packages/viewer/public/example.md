# Design Document

This is the introduction to the design document.

## Architecture

The system uses a layered architecture.

### API Layer

The API layer handles HTTP requests.

See the [data layer](#data-layer) for persistence details.

### Data Layer

The data layer manages storage and retrieval.

- PostgreSQL for structured data
- Redis for caching
  - Session cache
  - Query cache

## Implementation

As described in section 2.1, the API layer follows REST conventions.

### Phase 1

Initial implementation covers core features.

1. User authentication
2. Basic CRUD operations
3. Search functionality

### Phase 1

This is a duplicate heading under the same parent.

## References

For more details, see [architecture](#architecture).

A broken link to [nonexistent section](#does-not-exist).
