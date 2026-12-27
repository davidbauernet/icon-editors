# Designing Icon Editor Controls

Start with the shared controls and add a custom widget when seeing the geometry helps the user make an edit.

## Choose and arrange controls

- **Put Appearance first.** Keep Icon color alongside the style options, and use the shared theme-style pill radios for a short set of mutually exclusive choices. Group the remaining controls by what they change.
- **Use the shared color picker.** Declare a `color` parameter with a six-digit hex default. The picker stores translucent colors as eight-digit hex. For icon-wide opacity, draw the icon into the layer returned by `artworkPaint` and use its decoded solid color for fills and strokes.
- **Pair sliders with number fields.** Use the shared `number` control for scalar values. Give the slider and field the same value, bounds, and step. Put the unit beside the field and include it in the accessible name or description where needed. Let users finish typing partial values, then consistently round, clamp, or restore the last valid value on commit. Show fixed or derived values as readouts when they are useful.
- **Explain dependencies where the user encounters them.** Keep a control in place when it is temporarily unavailable and explain how it becomes available, including for touch and keyboard users. Use short, visible hints for information needed to complete an edit. The footer can supply supplementary ranges and shortcuts.

Shared inputs and sections live in [ParameterPanel.tsx](../src/components/shell/ParameterPanel.tsx).

## Make visual editing optional

- **Pair visual handles with precise, drag-free controls.** Use a native selector to choose what to edit and a labeled field to set its value.
- **Make the edit visible and predictable.** Highlight the active target in the diagram and preview when that helps orient the user. Show guides, limits, and snap targets close to the edit. Use a consistent modifier to bypass snapping where applicable and make precise entry available on touch. Size hit areas for touch and handle pointer release, cancellation, and lost capture. Keep essential instructions available from focus or visible text.
- **Preserve nearby work.** Name actions for what they affect. A local reset should name the property it resets. When adding a point to a curve, initialize it from the current curve to minimize changes to the shape. Explain when a change will adjust another parameter, such as increasing stroke width reducing the maximum size that fits the canvas.

For a custom control with drag snapping, pass the shell's `snapBypass` signal to the control. Call [`startSnapBypassDrag`](../src/components/shell/snapBypass.ts) at pointer down, use `readPointer` on each move, and call `end` on release, cancellation, lost pointer capture, or teardown. When Ctrl or Cmd changes mid-drag, rerun the control's snapping logic at the last pointer position. Keep the control's numeric steps and geometry limits in effect.

## Keep edits consistent across the workspace

- **Share the geometry rules.** Define valid ranges and steps with the design and reuse geometry helpers across typing, sliders, and dragging. Send the edited parameter and any dependent lock state together through `onChangeParam$`. The [editor session](../src/lib/session.ts) fits and validates a detached candidate before recording history and saving. A failed fit must throw an actionable error. Validate incoming settings against the same geometry rules and keep exported parameter keys stable. See the [shared design interface](../src/lib/types.ts).
- **Make one user action undoable as a unit.** A drag can update the preview continuously. Its final commit and any dependent parameter or lock changes belong to the same undo step. Use the same numeric gesture token from pointer down through the final frame. The snapping controller supplies it as `drag.snap.gesture`. For native range inputs, use `rangeGestureHandlers` and `rangeTag`. Text and keyboard edits use a field-specific string tag with a 500 ms window. See [history.ts](../src/lib/history.ts).
- **Keep the exported artwork transparent.** Store drawing parameters in the exported settings. Keep view state such as selection, hover, zoom, and orbit out of those settings. Draw the 12 × 12 construction grid and other guides behind the artwork in the preview. Use `drawGuides` for icon-specific construction marks. Check that guides and highlights stay out of the exported SVG.

## Check the editor before handing it over

- On a narrow screen and in both themes, check names, units, focus, selected states, and disabled reasons. Complete each edit with the keyboard and with taps or clicks alone, then check the drag interaction separately.
- Compare the preview after typing, stepping, and dragging to the same value. Try empty input, out-of-range input, dependent limits, and edits that move another value. Check Undo and Redo, including a slow drag and changes to linked values.
- Reload, restore a snapshot, and round-trip changed settings through JSON and SVG. Check the rendered SVG for clipping and preview overlays. [Parity tests](../tests/parity.test.ts) cover geometry and serialization. Check interaction behavior in the browser.
