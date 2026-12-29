# JSON Schema and Migration Strategy

## Active file format

The current page imports and exports **version 1**. Components, settings and UI fields belong to the diagram. New exports explicitly include `"schemaVersion": 1`. Older files without that field remain accepted. Component geometry uses `x`, `y`, `width`, and `height`, and the shape field is `shape` (including `text`). Flow endpoints reference component ids. Images remain embedded data URLs.

The original single **Default** scenario uses a top-level `messageFlows` array. Files with named, described or additional scenarios use a nonempty `scenarios` array and `activeScenarioId` instead. For example, the following valid diagram has two empty flows.

```json
{
  "schemaVersion": 1,
  "components": [],
  "activeScenarioId": "success",
  "scenarios": [
    {"id": "success", "name": "Successful order", "description": "", "messageFlows": []},
    {"id": "failure", "name": "Payment declined", "description": "Card declined", "messageFlows": [],
     "playback": {"animationSpeed": 65, "playbackRate": 1.5, "showProcessingActionInPresentation": true}}
  ]
}
```

Scenario IDs must be unique and the active ID must exist. Names must be nonempty and unique after trimming and ignoring case. The description is optional. Flow IDs are unique across the diagram, while sequence numbers and simultaneous groups start afresh within each scenario. Validation covers inactive flows. IndexedDB image references follow scenario order and then step order. Older editors and the separate v2 migration cannot open the scenario array format.

`src/storage/diagramDocument.js` validates a complete candidate before it replaces the active diagram. It checks duplicate ids and order numbers, endpoint references, shapes, dimensions, routing, timing, and relevant settings. Omitted legacy dimensions receive defaults. Selection and presentation are reset on import. Invalid files leave the current document intact.

The browser database `message-flow-designer` uses IndexedDB version 1. Its `documents` store holds `current`, `backup` and, when needed, `recovery`. Each record has a revision, a JSON string without processing image payloads, and an ordered `refs` array with one image ID or null per flow. The `images` store maps IDs to original data URLs. Opening a diagram or downloading a previous save restores the complete v1 data. Internal image IDs never enter the exported file.

The legacy and fallback browser key is `event-flow-designer-state-v1`. The suffixes `.backup` and `.recovery` identify the previous valid save and damaged original. A small `.revision` marker signals changes to other tabs. Autosave migration checks the new records and images before removing matching legacy entries. Damaged data stays available as a recovery download.

Message flows may include `labelOffset: { "x": 40, "y": -24 }`. The finite coordinates are offsets in diagram units from the connector's default label anchor, not absolute canvas coordinates. Missing or null offsets use automatic placement; automatic collision adjustments are calculated when rendering and are not saved. Manual offsets survive direct v1 import/export and undo/redo. The optional boolean `settings.focusSelectedFlow` controls the editor's focus view. Presentation preview position and playback timers are session state; autosave retains the editing viewport during presentation.

New message flows use `settings.defaultConnectionStyle`, which defaults to `"straight"` and can be changed from the Style menu when no flow is selected. Each flow can independently use `"straight"`, `"arc"`, or `"angular"`; the Style menu and the connection context menu update the selected flow. For backward compatibility, imported legacy flows without a `connectionStyle` retain the historical `"arc"` routing.

## Step durations (version 1)

`timing` still controls grouping. A flow can also have an optional `animationTiming` object.

```json
{
  "timing": "afterPrevious",
  "animationTiming": {
    "travelMs": 1200,
    "arrivalMs": 700,
    "processingMs": 2500,
    "delayMs": 500,
    "checkpoint": true
  }
}
```

All fields are optional. The editor writes multiples of 100 ms up to 600000 ms. Travel must be positive. The other durations allow zero. Older whole-millisecond values remain valid on import. The controls, playback and media export round them to the nearest 100 ms, rounding ties up and keeping positive durations at least 100 ms. The boolean `checkpoint` defaults to false. Unknown timing keys and malformed values reject the import, including in inactive scenarios.

Omitted durations inherit from `scenario.playback.timingDefaults`, or `settings.timingDefaults` for the flat Default document. These optional objects accept the four duration fields. Built-in values are automatic travel based on the diagram’s baseline and path length, 700 ms arrival, 900 ms processing and zero delay. The fixed hold used when exporting checkpoints remains a media dialog setting.

## Presentation playback (version 1)

Each scenario may carry a `playback` object. Missing playback preferences inherit the corresponding diagram settings when the file opens. JSON export writes the effective preferences for each scenario and mirrors the active preferences in `settings`. A single Default flow keeps these fields in `settings` only.

- `playbackRate` is a numeric multiplier. Allowed values are 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3 and 4. It defaults to 1, preserving the original pace of older files. Changing it leaves stored durations unchanged. The separate media export choice is temporary.
- `animationSpeed` (1 to 100, default 50) preserves the legacy baseline for automatic travel only. Diagram settings still accept `slow`, `normal` and `fast`. Fixed travel overrides bypass this calculation.
- `showProcessingActionInPresentation` is a boolean that defaults to false.

`settings.animationMode` stores `auto` or `step` (Manual) for both views. The diagram-wide `settings.loopAnimation` boolean defaults to `true` and applies only to Auto presentations, including selected ranges. Editor and Manual playback preserve the saved value. GIF export has an independent option.

The shared boolean `settings.showScenarioNameInPresentation` defaults to false. It controls the optional scenario heading and initializes the corresponding option for media exports with presentation composition. Changing the export choice leaves the live presentation and the saved file settings unchanged.

The optional `settings.presentationFocus` object applies across scenarios. Its `mode` is one of `overview`, `spotlight`, `follow`, `reveal` or `trace`. The `byMode` object holds independent settings keyed by each mode name. An untouched diagram uses Overview. The current camera position, manual override and execution history are session state.

| Field in a mode's settings | Used by | Allowed values | Default |
| --- | --- | --- | --- |
| `inactive` | Overview, Spotlight, Progressive reveal (past connections), Trace (future connections) | Boolean | `true` |
| `background` | Spotlight, Follow message | Integer percentage from 0 to 100 | 25 |
| `maxZoom` | Follow message | Factor from 0.10 to 3.20 in 0.01 increments | 1.5 |
| `movement` | Follow message | `smooth`, `quick`, `instant` | `smooth` |
| `framing` | Follow message | `wide`, `balanced`, `tight` | `balanced` |

For example, the following configuration selects Follow message at a maximum of 137% and remembers a separate Spotlight background.

```json
{
  "mode": "follow",
  "byMode": {
    "follow": { "maxZoom": 1.37, "background": 21 },
    "spotlight": { "background": 60, "inactive": false }
  }
}
```

Component outlines are fixed by mode. Only `spotlight` and `follow` use them. Earlier `byMode` entries may include a boolean `highlight`. It is ignored and dropped on the next focus edit.

Files without an explicit mode can still carry flat `highlight`, `follow`, `trace`, `reveal`, `background`, `maxZoom`, `movement` and `framing` values plus `settings.showInactiveConnectionsInPresentation`. The app uses these fields to identify the mode and applies its outline rule. Combinations outside the five modes retain their original effects under **Saved effects** until a mode is chosen.

The optional presentation panel settings are `presentationPanelOpen` (boolean, defaults to `false`), `presentationPanelWidth` (240–480 pixels, defaults to 320) and `presentationPanelTab` (`"details"` or `"flow"`, defaults to `"details"`). They persist independently of the editor's panel settings. The earlier `presentationImagePanelOpen` field remains accepted for compatibility but does not control the new panel. Automatic fit, full-screen ownership and presentation zoom/pan are session state; the saved viewport remains the editor's viewport.

Optional boolean presentation settings are `showTokenMessageInPresentation` (defaults to `true`) and `showProcessingActionInPresentation` (defaults to `false`). The first controls message-name labels on moving tokens. The second is displayed as **Show processing phase**: when false, presentation playback skips the Processing phase, its callouts and its delay. With built-in timing, Manual playback is ready for Next on arrival and Auto retains the brief Received cue. Explicit arrival durations and post-step delays still apply. The existing property name is retained for file compatibility. Editor playback includes processing for positive processing durations. Both settings persist in v1 JSON and autosave. Missing fields in older files use the defaults; non-boolean values are rejected. Manual playback's current message and waiting state remain session-only.

## UML elements and diagram themes (version 1)

Additional `shape` values are `umlComponent`, `umlPort`, `providedInterface`, `requiredInterface`, `umlNode`, `umlArtifact`, and `umlComment`. `package` now renders a tabbed package. Elements may contain `stereotype` and `details` strings. Nodes use `nodeKind: "node" | "device" | "executionEnvironment"`.

Ports and interfaces require `ownerId` and `attachment: { "side": "right", "ratio": 0.5 }`. Ratios are finite values from 0 to 1; sides are top/right/bottom/left. Ports attach to components; interfaces may also attach to ports. The validator rejects missing owners, incompatible owners, and malformed positions. Their stored x/y are synchronised from the owner's geometry before rendering or saving. A UML Comment may reference another element with `annotatedElementId`; this draws an annotation and does not create a message flow.

`settings.diagramTheme` is `technical`, `soft`, `monochrome`, or `custom`; `settings.diagramPalette` is `blue`, `teal`, or `violet`. Actual colours remain on individual components/flows. Applying a theme updates those values in one undoable operation. Older documents without a theme keep their colours and display Custom / existing colours. Favourites and recent element types are UI preferences stored separately under `message-flow-element-library-v1`.

## Appearance (version 1)

Components may contain `borderStyle` (`solid`, `dashed`, `dotted`, `none`), `borderWidth`, `fillOpacity`, `borderOpacity`, `textOpacity`, `fontSize` (8–96, including decimals), `fontWeight` (400/500/600/700) and `textAlign` (`left`, `center`, `right`). `fontSize` controls the main label; UML stereotypes and details scale proportionally. Opacity values range from 0 to 1; `fillColor: "transparent"` means no fill. Omitted fields preserve the legacy rendering defaults. Connected-component creation saves a copy of the source's effective appearance, including omitted defaults; subsequent style edits remain independent. Flow `style` may contain `lineStyle` with the same pattern choices, `thickness`, `opacity`, and `textOpacity`. Invalid style values are rejected before replacing the active document.

`hiddenInDrawingMode` remains an editing-only flag. It hides the connector, label and editing handles even when its card is selected, while leaving playback order and animation unchanged. Reordering previews never mutate the saved diagram until the drop is committed.

## Modular version 2 format

The structures below describe the separate modular model, not the format exported by the production page. `src/storage/migrations.js` converts validated v1 files to this model and preserves text shapes, hidden connectors, viewport, and processing images. A v2-to-v1 import path is not currently provided by the editor.

## Project structure

```json
{
  "schemaVersion": 2,
  "components": [],
  "connectors": [],
  "flowSteps": [],
  "selection": {},
  "viewport": {},
  "editorMode": "select",
  "presentation": {},
  "animation": {},
  "preferences": {}
}
```

## Component

```json
{
  "id": "cmp_1",
  "name": "Order Service",
  "shapeType": "roundedRectangle",
  "position": { "x": 100, "y": 100 },
  "size": { "width": 160, "height": 80 },
  "style": { "fillColor": "#ffffff", "borderColor": "#334155", "textColor": "#0f172a", "borderWidth": 2 },
  "zIndex": 1,
  "parentGroupId": null,
  "metadata": {}
}
```

## Connector

```json
{
  "id": "connector_1",
  "sourceComponentId": "cmp_1",
  "targetComponentId": "cmp_2",
  "sourcePort": "right:0.50",
  "targetPort": "left:0.50",
  "routingType": "arc",
  "bendPoints": [{ "x": 300, "y": 200 }],
  "labelPosition": null,
  "style": { "color": "#475569", "thickness": 2.2, "textColor": "#0f172a" },
  "visibility": { "visibleInEditor": true },
  "metadata": {}
}
```

## Flow step

```json
{
  "id": "step_1",
  "connectorId": "connector_1",
  "order": 1,
  "message": "Submit Order",
  "action": "Validate order",
  "notes": "",
  "imageRef": null,
  "executionMode": "afterPrevious",
  "presentation": {}
}
```

## Migrations

`src/storage/migrations.js` detects the schema version and converts older exported files where possible. Legacy `messageFlows` are mapped into separate `connectors` and `flowSteps`.
