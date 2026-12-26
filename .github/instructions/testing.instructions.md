---
applyTo: "**/*.spec.ts,e2e/**/*.ts"
---
# Testing

- Unit and component tests use Vitest with Angular `TestBed`. End-to-end tests use Playwright.
- Test behaviour through public APIs and the rendered DOM, not private members.
- Name tests by outcome, e.g. "shows an error when saving fails".
- Arrange, act, assert. One behaviour per test.
- Fake boundaries (HTTP, time, storage), not the code under test.
- For HTTP, use `provideHttpClient()` with `provideHttpClientTesting()`.
- Cover success, empty and failure cases.
- No real network calls, fixed sleeps or dependence on test order.
- In Playwright, prefer `getByRole` and `getByLabel` over CSS selectors.
- Never weaken or delete a test just to make it pass.
