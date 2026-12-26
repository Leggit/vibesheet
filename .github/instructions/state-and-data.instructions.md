---
applyTo: "src/app/**/*.service.ts,src/app/**/*.store.ts,src/app/**/data-access/**/*.ts"
---
# State and data

- Keep state as local as possible. Share it only when several consumers need it.
- Use signals for state. Expose it read-only and change it through named methods.
- Use `computed()` for derived state; do not copy it with `effect()`.
- Use RxJS for event streams and async coordination. Convert with `toSignal()` where useful.
- Avoid nested subscriptions. Use `takeUntilDestroyed()` for long-lived ones.
- Keep HTTP calls in data-access services.
- Use `httpResource` for reactive reads and `HttpClient` for writes.
- Treat API responses as `unknown`, validate them, then map to domain models.
- Surface errors to the caller or UI. Never swallow them.
- Do not add a state library without agreement.
