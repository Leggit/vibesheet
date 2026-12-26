---
applyTo: "src/**/*.ts"
---
# Design principles

## Single responsibility
- Each component, service or function has one reason to change.
- Components handle presentation and user interaction. Move business rules
  into pure functions or services, and HTTP calls into data-access services.
- If you need "and" to describe what a class does, consider splitting it.

## Open/closed
- Add variation through composition: inputs, content projection,
  directives or injected strategies.
- Avoid growing `if`/`switch` chains on type flags across multiple files.

## Liskov substitution
- Prefer composition over inheritance.
- Any implementation of a contract must honour its full behaviour,
  including errors and empty results. No "not implemented" methods.

## Interface segregation
- Keep interfaces and component APIs small and focused.
- Pass a component only the data it uses.

## Dependency inversion
- Business logic depends on abstractions at boundaries that can vary
  (APIs, storage, analytics). Use `InjectionToken` or an abstract class,
  and wire implementations in providers.
- Do not add an interface for every class.

## Keep it simple
- Choose the simplest design that meets the current requirement.
- Do not add layers, generics or options for hypothetical future needs.
- Extract shared code when the duplication represents the same rule,
  not merely similar-looking lines.
- Use names from the business domain.

## When changing existing code
- Follow established patterns in the surrounding code.
- Do not refactor unrelated code. Mention problems you notice instead.

## File size and splitting
- Before writing a feature, list the files you will create and each one's job.
- Aim for under 250 lines per TypeScript file and 150 per template.
- A component only presents and handles interaction. Put business rules in
  pure functions and HTTP calls in data-access services.
- Split a template section into a child component when it has its own
  state, behaviour or clear name.
- If an edit would push a file over the limit, split it first.
- Do not dodge limits by compressing code or moving it into catch-all
  `utils` or `helpers` files.