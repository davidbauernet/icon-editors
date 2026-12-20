# Adding a New Icon Editor

Every editor in this repository shares the same Qwik 2.0 shell (`IconEditorShell`), so adding a new icon requires only a typed design module and a one-line registry entry.

See [Designing Icon Editor Controls](DESIGNING-CONTROLS.md) for interaction patterns and review checks.

## Steps

1. **Copy the starter template**: Duplicate [`src/designs/_template.ts`](../src/designs/_template.ts) to `src/designs/<your-icon>.ts`.
2. **Set a stable `id`**: Choose a unique hyphenated `id` (e.g. `search-icon`). It defines:
   - The Qwik Router URL (`/<id>/`)
   - The exported SVG filename (`<id>.svg`) and `<metadata id="<id>-parameters">` element
   - `localStorage` keys for auto-saved parameters and pinned snapshots
3. **Define `sections` and `parameters`**:
   - Built-in control types: `number`, `choice`, `color`, `checkbox`, and `custom`.
   - Register custom Qwik controls in [the widget registry](../src/designs/widgets.ts). Supply optional section help through `widgetHelp`, keyed by widget name. Keep UI imports out of the drawing module.
   - Keep parameter `key` names stable once you start exporting SVGs so round-trip imports keep working.
4. **Implement `draw(svg, p)`** (and optional `limits(p)`, `fit(p, changedKey)`, `drawGuides(layer, p)`):
   - Implement `validateGeometry(p)` for constraints that combine several parameters. Both interactive edits and imported settings must pass this check. Use `fit` for adjustments to interactive edits only.
   - The canvas is `120 × 120` with a centered `viewBox="-60 -60 120 120"`.
   - Append SVG elements via `svgNode(tag, attributes)` from `~/lib/svg`.
   - Put construction marks in `drawGuides(layer, p)` so they appear only in the preview stage and stay out of SVG exports.
5. **Register the design**: Import and add your design to `DESIGNS` in [`src/designs/index.ts`](../src/designs/index.ts). It automatically appears in the `/` gallery and its own `/<id>/` route.
6. **Add tests**: Add default-render and round-trip assertions in `tests/parity.test.ts` and run `bun run test` and `bun run typecheck`.
