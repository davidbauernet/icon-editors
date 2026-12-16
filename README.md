# Icon Editors

Parameterized 120 × 120 SVG icon editors built with **Qwik 2.0** (`@qwik.dev/core`), **Qwik Router** (`@qwik.dev/router`), **Vite**, and **Bun**.

## Included Editors

- **Home icon** (`/home-icon/`)
- **Sticker icon study** (`/sticker-icon-study/`)
- **Bag icon** (`/bag-icon/`)
- **Account icon** (`/account-icon/`)

All editors share a unified workspace with:
- Live 120 × 120 preview with construction guides, zoom presets, wheel zoom, and pan
- Undo / Redo with 500ms edit coalescing (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`)
- Pinned snapshots (up to 6 live SVG thumbnails per editor in `localStorage`)
- Auto-saved parameters and light/dark theme toggle
- Copy SVG, Download SVG, and round-trip JSON / SVG Import & Export with embedded `<metadata>`

## Scripts

```bash
bun install
bun run dev        # Start Qwik 2.0 dev server
bun run typecheck  # TypeScript check
bun test           # Run Vitest geometry & round-trip parity tests
bun run build      # Production build (client + SSR preview)
```

To add a new icon editor, see [docs/ADDING-AN-EDITOR.md](docs/ADDING-AN-EDITOR.md).
