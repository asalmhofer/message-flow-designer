# Developer Architecture Guide

## Active implementation after the reliability milestone

The direct-open page loads the storage validator, image export, label layout and icon helpers before `src/runtime/app.js` as classic scripts. These scripts also support side-effect imports from ES modules. They require no bundler and work from `file://`.

- `storage/diagramDocument.js` validates imports and saves and implements the local storage fallback. The running UI and the legacy-to-v2 migration use its normalization. The editor waits for storage initialization before enabling edits.
- `storage/repository.js` opens IndexedDB or the fallback and migrates older saves. `storage/database.js` reads the current revision, checks for concurrent edits, rotates the previous save and writes the new diagram and images in one transaction. Notifications use BroadcastChannel and a small storage marker. The transaction checks the revision independently of notifications and Web Locks. Failed writes leave the committed baseline intact for retry.
- `storage/images.js` separates processing images from saved step data and restores them on load. A map keyed by the exact data URL reuses image IDs across steps and versions. The current diagram, previous save, damaged recovery data and both history directions retain images. Session history also carries the original URLs so a later undo can restore image data after cleanup in another tab. See [storage and file formats](JSON_SCHEMA.md).
- `ui/storageDialog.js` displays estimated saved payload sizes, offers previous and recovery downloads, and identifies steps with large images. `tests/browser/storage.spec.js` exercises the database in Edge, including direct file access, migration, interrupted writes, cleanup and concurrent tabs.
- `storage/autosave.js` queues the latest committed version and requests one write lock at a time where supported. Changes can replace the queued version until the lock arrives. Zoom wheel and speed inputs share a 120 ms delay. A finished speed adjustment, explicit save or page hide flushes pending work. Repeated saves of the same version still check for conflicts.
- `canvas/connections.js` resolves dynamic and legacy ports, calculates draft and final paths and updates endpoints. Its per-component cache follows changes to size, shape and attachment side.
- The runtime and v1 migration call `orderedSteps` to sort a copy by sequence before normalizing timing, including legacy decimal substeps. The runtime keeps the array in execution order. Reordering assigns consecutive step numbers once per edit. Deletions and partial copies retain group boundaries.
- `animation/motion.js` owns speed normalization, timing constants, simultaneous grouping, travel easing and the summary of message names and routes. `animation/transferLayout.js` caches measurements by original geometry and builds temporary paths between shared ports. Timing uses the original path lengths even when tokens travel in separate lanes. No playback geometry is persisted.
- `animation/timeline.js` builds one ordered list of phases in milliseconds from execution groups. Each phase includes its start and excludes its end. A binary search locates the phase at any timestamp. Live and detached renderers share phase sampling, travel, pulse, trace and processing progress. Completion records are derived on demand for seeks and updated incrementally during live playback.
- `animation/playback.js` manages live navigation, Manual holds, phase inspection, pause, resume, loop and settings changes. A single frame callback samples elapsed time across phase boundaries. A slow frame can cross several Auto phases, while Manual playback stops at the current group. The export preview has its own clock and waits for each asynchronous draw before requesting another frame. Stopping a preview also prevents a pending draw from restarting it.
- The repository compares the exact primary value last loaded or saved with the current value before writing, including on recovery and retry. A mismatch pauses writes until reload. The runtime checks for changes on storage events, focus and page restoration. Where Web Locks are available, saves queue within a tab and pause if another tab already holds the write lock. Without Web Locks the comparison still runs, but simultaneous writes cannot be serialized. Opening a tab alone never writes a diagram.
- `imageExport.js` captures computed SVG styling into standalone exports and rasterizes that same representation for PNG. It does not assume inline styles or fetch stylesheets.
- `export/dialog.js` owns format selection, validation and job cancellation. It disables hidden inputs, builds format-specific options and keeps the last valid label size for previews during editing.
- The runtime captures component glyphs and connection geometry into a detached snapshot. `export/timeline.js` adapts the common timeline to media timestamps in seconds and enumerates frames at the selected frame rate. `export/renderer.js` produces standalone SVG compositions at any timestamp for the preview and encoders. It never drives the editor's live animation or changes document state.
- `tests/animation/playback.test.js` uses an injected clock to check phase boundaries, delayed callbacks, range starts and navigation. `tests/browser/playbackConsistency.spec.js` compares rendered SVG coordinates, phases, trace offsets, pulse opacity and processing bars in Edge with the compositions sent to the encoders.
- Static exports filter drawing visibility before laying out labels, then omit invisible strokes and their markers from the diagram and fit calculation. `tests/browser/exportReliability.spec.js` checks SVG styles and compares decoded PNG and SVG downloads with the preview.
- `export/encoders.js` streams rendered frames to the local GIF worker or Mediabunny's WebCodecs video encoder with explicit frame timestamps. MP4/WebM support is probed for the selected resolution. GIF runs through a yielding main-thread fallback on `file://`; HTTP pages use `export/gifWorker.js`, which coalesces identical frames. Cancellation closes the worker or video output; image URLs and result URLs are revoked. Pinned browser bundles and licenses are in `src/vendor/`, with corresponding source links in its README. Browser regressions decode actual GIF, MP4 and WebM downloads and verify duration, dimensions, changing frames, cancellation and direct file opening.
- `canvas/labelLayout.js` places measured label boxes deterministically around component obstacles and other labels. Explicit offsets reserve their space first. Label drags commit history and autosave only on pointer-up; cancellation restores the original offset. Labels render in their own SVG layer above components.
- `ui/connectedElements.js` owns the connected-component picker, its keyboard focus, direction toggle, and shared library favourites/recent choices. Its preview stays outside document state. `canvas/connectionPlacement.js` finds a clear, grid-aligned position without moving existing elements. The runtime owns directional handles, magnetic target resolution, and the draft viewport; live and preview connectors use the same geometry. Creation adds the element and flow in one history/save operation, with the initial component rename merged into that entry. Cancellation restores the temporary view and creates no objects. `styles/connectionAssist.css` supplies the handles and picker; direct SVG export strips their transient graphics.
- `ui/icons.js` supplies the local outline icon set. The shared authoring and presentation visual rules are in `styles/refinement.css`.
- `canvas/selectionMove.js` captures the selection and bend coordinates once per gesture. Pointer drags snap a single anchor, while keyboard moves use exact diagram units. Releasing the last arrow commits one history entry and autosave. Esc restores the starting geometry. Duplication and Ctrl-drag share the same copy logic. The active copy's membership and spacing stay in memory only.
- `canvas/selectionLayout.js` resolves independent components in selection order. It captures package contents, geometry and internal connection bends before alignment, distribution, size matching or shared resizing. Frame handles use diagram coordinates and a common scale per axis. The runtime commits a changed layout once or restores the original geometry on cancellation.
- `canvas/smartGuides.js` projects stationary components onto each axis once per gesture. It evaluates the raw selection frame against edges, centres, neighbouring gaps and matching dimensions before grid fallback. The tolerance is five screen pixels converted to diagram units. The runtime recalculates from the starting geometry on Alt changes.
- `canvas/guideOverlay.js` draws the matches that remain after size constraints. It uses screen-sized labels, checks for conflicts with flow labels and renders only in the transient SVG overlay. Only the boolean `smartGuides` preference is persisted.
- `ui/layoutControls.js` supplies the controls for the canvas menu, floating toolbar and Properties. Selection frames and reference outlines belong to the editor and are excluded from exports.
- `ui/selectionToolbar.js` positions HTML controls within the canvas using screen-space selection bounds and nearby obstacles. It delegates layout, colour previews and editor commands to the existing handlers. The toolbar and its popovers live outside the exported SVG.
- `model/formatting.js` resolves appearance defaults and copies only supported component or connection style fields. The runtime keeps the format snapshot and painter mode in memory independently of the component clipboard. A changed paste creates one history entry across all its targets.
- `ui/shortcuts.js` owns the searchable keyboard reference, filtering and focus restoration. The runtime routes shortcuts according to focus and editing mode. The reference uses a native modal dialog.
- `model/elementCatalog.js` defines selectable element metadata, theme colours, boundary attachment geometry and copy/delete ownership closures. `canvas/umlRenderer.js` creates UML glyphs used by both the canvas and library previews. `ui/elementLibrary.js` owns search, categories, favourites and recent items. `styles/studio.css` adds the studio appearance. All three helpers load as classic scripts before the runtime and through the ES module adapter.
- Ports/interfaces are component entries with `ownerId` and an edge/ratio attachment. Their geometry is synchronised before rendering and snapshots, independent of array order. Copies remap ownership and annotation references; deleting an owner removes its attached descendants. Package movement/copy uses geometric containment. Comments draw in a separate non-interactive annotation layer and never enter playback.
- Presentation navigation uses the animation's simultaneous groups. Ready previews clear old timers and paths; jumps during playback start a fresh transfer. Phase inspection remains available in Manual mode. Presentation rendering displays the current group's details and images and restores the editing viewport on exit.
- `styles/presentationSpace.css` gives presentation a compact header, an optional independent panel and a playback dock outside the drawable SVG. Presentation fit measures the actual SVG viewport, glyph and connector bounds, and all groups' potential token/callout bounds. A bounded search accounts for labels' minimum screen size. ResizeObserver and layout controls refit only while session-only automatic fitting is enabled; manual pan/zoom disables it until Fit is chosen. Playback never refits between messages. Panel visibility, width and tab persist as presentation-specific settings; presentation zoom and pan do not replace the saved editor viewport. Full-screen ownership tracks whether exiting presentation should also exit browser full screen.
- `runtime/app.js` owns the live editor state and exposes an idempotent `bootstrapMessageFlow()` function. The approximately 2,740-line duplicate in `legacy/bootstrapLegacyApp.js` has been replaced with a small adapter to this implementation. `main.js` invokes that adapter; it no longer advertises a separate store as the live application's state.
- `flow/panelSteps.js` filters already grouped messages and handles insertion defaults, duplication, editing drafts, step and group moves, and group boundaries after deletion. The panel view never replaces the full list used for playback, export and history.
- `ui/flowPanel.js` manages the Flow tab's controls and collapsed groups. Only the density preference goes into local storage. A partial result disables dragging, keyboard moves and order changes in the editor. `ui/flowReorder.js` previews moves in the DOM and commits a full ordered list of IDs on drop. A group drag treats each execution group as one unit.
- Flow-dialog changes and insertions preview in memory. Autosave and history are suspended for the draft. Saving commits one history entry. Cancel and Escape restore all affected flows. Late input and image-read callbacks cannot write into a cancelled edit.
- Browser tests in `tests/browser/` exercise the real production page and direct file opening. Unit tests cover shared validation, migration, and storage failures. `npm run check` also parses every source file and runs ESLint.

The store/controller architecture described below remains a migration target. Most canvas controller modules are still placeholders. Features added only to those modules will not appear in the live editor until explicitly wired in and covered by browser tests.

## Design goals

The refactor introduces focused modules around the existing application so new work can move away from a monolithic implementation. The intended architecture is:

**User interaction → action/command → store update → render update → persistence update**

The intended central state model covers components, connectors, flow steps, viewport, presentation, animation, preferences, and selection. The current UI still uses the runtime's v1-shaped state.

## Important folders

- `model/`: domain objects, factories, and validation.
- `state/`: action types, reducer, store, command history.
- `canvas/`: SVG geometry, ports, connector paths, and canvas controller extraction points.
- `flow/`: flow-step ordering and execution grouping.
- `animation/`: animation state and phase/timing services.
- `storage/`: schema, migration, import/export, and local-storage boundaries.
- `registry/`: extension points for shapes, connector types, and tools.
- `legacy/`: compatibility layer preserving the current runtime while logic is migrated incrementally.

## Live diagram calculations

`runtime/calculations.js` creates one set of caches per editor. These values stay outside the diagram, history, autosave and portable JSON. Both entry points load the module before `runtime/app.js`.

- ID maps follow the component and step arrays. IDs stay fixed during an object's lifetime. When replacing objects without changing the array length, assign a new array as import, undo and popup cancellation do. In-place property edits and reordering keep the same objects.
- Playback, the timeline and the Flow panel share execution groups. Object identity, order, timing and sequence numbers determine grouping and captions. Members point to live objects so text changes appear immediately.
- Synchronize attached UML elements before routing. Each path depends on the ordered endpoint pair, lane index and count, endpoint bounds, shape, attachment side, ports, routing style and control point. Hidden steps still occupy lanes. Drafts use the path builder separately. Playback routes also account for the active group and presentation scale.
- Editor labels reuse measured text by message and effective font size. The layout depends on visible message order, text, anchors, manual offsets and all non-package obstacle bounds. A single obstacle can move several labels. Keep these inputs aligned with changes to the routing and placement algorithms.

See the [performance checks](../README.md#performance-checks) for reproducible browser measurements. `tests/runtime/calculations.test.js` covers reuse and invalidation. `tests/browser/calculations.spec.js` counts calls through the live editor and checks direct-open editing and history.

## Incremental rendering

- `canvas/renderer.js` maintains SVG entries by ID for components, annotations, connections and labels. It removes obsolete entries and keeps DOM order consistent with drawing order. Shape, text, controls and interaction state have separate inputs. Include new visual properties in the corresponding input list. Component position changes can affect attached ports, annotation lines, paths and labels on other connections.
- Selection handles have their own layer. Pointer previews and smart guides use the temporary overlay. While editing, label placement skips distant obstacles and stops testing offsets when distance alone rules them out. Keep both offset lists ordered by absolute distance to preserve ties.
- `canvas/playbackRenderer.js` prepares active paths, tokens, traces, processing callouts and feedback marks on a scene or phase change. The animation clock calls `renderPlaybackFrame` to update existing marks and active meters directly. This path skips editor layout, diagram scans and sidebar rendering. A change to zoom, viewport or presentation options still refreshes the scene.
- `ui/flowPanel.js` reuses cards and folded summaries while their content and structure stay the same. Invalidate the card cache after drag sorting, including cancelled drags, because sorting changes the DOM directly. `ui/playbackProgress.js` retains timeline buttons and progress references and restores timing captions as steps return to idle.
- `tests/browser/rendering.spec.js` uses element references and mutation observers to verify reuse when editing, playing, pausing and switching phases. The tests also check progress after changing search, view and group visibility.

## Current migration strategy

The current production UI is implemented in `src/runtime/app.js`. Extract one responsibility at a time, make the production page consume it, and test that path before removing its former implementation. Shared storage and image export are the first completed extractions.

## Editing and history

The live editor uses `state/diagramHistory.js` in both entry points. It maintains an immutable committed document alongside the mutable editor state. Autosave reads the committed version, so pending writes cannot capture a preview. Neither history nor selection goes into the portable diagram.

1. Interaction handlers preview changes in memory. `canvas/selectionMove.js` groups arrow repeats for components and labels. `ui/propertyEdits.js` manages text and numeric field previews, validation, cancellation and commit.
2. The runtime calls `pushHistory` with an operation name at the end of an edit. The service compares records by ID, retains changed fields or added and deleted records, and stores ID order only when the sequence changes. It shares unchanged records between committed versions. Import and example replacement retain complete versions.
3. Initial naming of a connected component joins its creation using the returned transaction token. An unchanged operation leaves the redo branch intact. Undo applies changes in reverse order. Redo applies them in their original order. View and playback settings follow the current session across ordinary edits.
4. `ui/historyControls.js` updates the Edit menu, tooltips and button availability. `storage/autosave.js` receives the resulting committed version. The runtime refreshes the affected views.

The oldest operations expire when history exceeds 60 entries or an estimated 16 MiB. The estimate includes string lengths and approximate object costs without serializing images. It covers retained history entries, excludes the current editor state and always permits the newest entry. The history is local to the current page lifetime.

## Extension points

- For the active editor, add element metadata in `model/elementCatalog.js`, rendering in `canvas/umlRenderer.js` or the runtime, and validation in `storage/diagramDocument.js`. `registry/shapeRegistry.js` remains the modular migration target.
- Add routing for the live editor in `canvas/connections.js` and cover both preview and committed geometry.
- Add tools in `registry/toolRegistry.js`.
- Add flow-step properties in `model/flowStepModel.js`, `flow/`, and storage migrations.
