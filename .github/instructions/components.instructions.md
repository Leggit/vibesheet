---
applyTo: "src/app/**/*.component.ts,src/app/**/*.component.html,src/app/**/components/**,src/app/**/pages/**"
---
# Components

- Use standalone components (the default; do not set `standalone: true`).
- Use `input()`, `output()` and `model()`, not the `@Input`/`@Output` decorators.
- Use `inject()` rather than constructor injection.
- Use `computed()` for derived values.
- Use native control flow (`@if`, `@for`, `@switch`). Give `@for` a stable `track`.
- Keep templates simple. Move non-trivial expressions into `computed()`.
- Put host bindings in the `host` metadata.
- Page components load data and coordinate; presentational components take inputs and emit outputs.
- Use semantic HTML, label every control, support keyboard use and aim for WCAG 2.2 AA.
- Handle loading, empty and error states.
