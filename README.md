# Message Flow Designer

Message Flow Designer is a lightweight, client-side web application for drawing, editing, and presenting event-based message flows between software-system components.

The app runs entirely in the browser. It does not require a backend, database, npm installation, bundler, or build step.

## Features

- Draw software components and package/group containers.
- Connect components with straight (default), curved, or elbow message-flow arrows. Change a flow's style from the Style menu or by right-clicking its connection; without a selected flow, the Style menu sets the default for new connections.
- Use dynamic connection ports and drag endpoints or bend handles.
- Define ordered message-flow steps, messages, processing actions, notes, images, and timing.
- Build and compare several scenarios on the same diagram.
- Read connection labels on clear backgrounds, with automatic spacing and saved manual positions.
- Hide/show individual connectors in drawing mode for dense diagrams.
- Animate the flow step-by-step or automatically in presentation mode.
- Present with a current-message heading, processing details and images, and a selectable flow overview.
- Pause and resume playback, switch between Auto and Manual, and repeat a flow while presenting.
- Import/export diagrams as JSON.
- Export diagrams as SVG or PNG, and animations as GIF, MP4 or WebM. Animated exports let you set the integer message-label size in pixels (default 24 px); the chosen size stays readable at the selected output resolution.
- Autosave in IndexedDB with shared processing images and a local storage fallback.
- Restore the previous autosave when the latest copy is damaged, with recovery downloads and visible save errors.

## Run locally

Open `index.html` directly in a modern browser.

No installation is required.

For development, use Node.js 24 or later to serve the same files:

```sh
npm ci
npm start
```

Open `http://127.0.0.1:8080`. The server is a local development convenience; the distributed app still needs no server or build step.

## Checks

```sh
npx playwright install chromium
npm run check
```

`check` runs syntax validation across the source, Node unit tests, ESLint, and browser regressions against the actual editor. The browser tests also check direct opening from disk. To use an already installed Edge browser in PowerShell, run `$env:PLAYWRIGHT_CHANNEL='msedge'; npm run check`.

Individual checks: `npm test`, `npm run lint`, `npm run check:syntax`, and `npm run test:browser`.

### Performance checks

`npm run benchmark` opens the local editor in isolated, headless browser sessions. It measures editor redraw time and playback frame rate for diagrams with 10, 50, 100 and 250 components and an equal number of connections. To use Edge in PowerShell, set `$env:PLAYWRIGHT_CHANNEL='msedge'` first.

To check a change on the same machine and browser, run the first command before editing and the second afterwards.

```sh
npm run benchmark -- --save baseline.json
npm run benchmark -- --baseline baseline.json
```

The benchmark uses a 1366 × 768 viewport. Redraw time is the median of nine window resize events after two warmups, including synchronous layout. Playback FPS is the median of three 1.2-second samples during a simultaneous transfer. The comparison exits with an error if redraw time exceeds 130% of the baseline plus 2 ms or FPS drops below 75% of the baseline at any size. Close competing workloads and repeat a failing run to check for noise. Keep timing comparisons separate from parallel browser tests. The regular test suite checks calculation counts independently of machine speed.

## Editing and recovery

Press **?** in the editor or choose **Edit → Keyboard shortcuts** to search by action or key. Use **Esc** to close the reference.

- Open **Edit** or hover over the toolbar arrows to see the next Undo and Redo actions. **Ctrl+Z** undoes an edit and **Ctrl+Y** or **Ctrl+Shift+Z** redoes it. On Mac use **Cmd+Z** and **Cmd+Shift+Z**. **Edit → Cut** moves selected components to the editor clipboard.
- A drag, a held arrow key, a finished property edit or a saved step counts as one action. Press **Esc** during a move, resize, connector adjustment or property text edit to cancel it. Zoom, snapping and playback preferences survive ordinary Undo and Redo actions.
- History lasts until you reload or close the tab. It holds up to 60 actions with an estimated 16 MiB budget. Large image changes or imports can shorten the list. The most recent edit remains undoable even if it exceeds the budget. If you import a diagram or load the example, Undo restores the previous diagram and its settings.

- **Arrow keys** move the selected components by 1 diagram pixel. Hold **Shift** for 10 pixels. These movements ignore grid snapping at every zoom level. A held key creates one undoable move when released. Press **Esc** while moving to cancel. A selected UML port or interface slides along its current edge.
- **Ctrl+D** (**Cmd+D** on Mac) or **Edit → Duplicate** copies the selection, its attachments and internal connections. The first copy starts 28 pixels down and right. Move it into place, then press the shortcut again to repeat the spacing. You can also start with **Ctrl/Cmd+drag**. Changing the selection resets the spacing.

- Open **Elements (+)**, then click a named tile and place it on the canvas, or drag the tile onto the canvas. Search or filter by Basic, Components, or Deployment. Star favourites and revisit Recent elements; these preferences stay on this device. A preview shows the position. **Escape** cancels; arrow keys move the preview and **Enter** places it.
- Click a component to select it, drag to move it, and double-click to rename it. **Ctrl/Cmd+click** adds or removes a component from the selection; **Shift+click** also works. Drag a selected component to move the selection together. **Ctrl/Cmd+drag** copies a component or selected group, including its attachments and internal connections; copying begins only after the pointer moves beyond the click threshold. **Escape** cancels the copy and restores the selection. Hold **Space** to pan.
- Hover over or select a component to reveal four directional arrows. Drag an arrow onto another component to connect; nearby targets snap into place and highlight before release. Handles keep a comfortable size at every zoom. For precise anchors or click-to-click connections, choose **Connect components**, or focus a component and press **Enter** to reach its ports, then use **Tab** and **Enter**.
- Drag a connection into empty space to open **Add connected component**, or click a directional arrow to add a neighbour in that direction. Search common/UML elements or use your library favourites and recent choices. Hover or focus a choice to preview its shape and connection, then click or press **Enter** to create both. Enter also confirms the highlighted choice directly from the search field; filtering highlights the first result if the previous choice is no longer visible. **Reverse connection direction** switches between existing → new and new → existing. Placement avoids occupied space, and the view reveals the new component when needed. **Escape**, Cancel, or clicking outside dismisses the draft and restores the view.
- New connected components inherit the source's font size, weight, alignment, colours, opacity and border settings. The preview shows the inherited appearance. Matching shapes also inherit width and height; different shapes use their usual dimensions. This also applies when reversing the connection direction. A newly connected component's name is ready to type immediately. **Name message** beside the connection lets you label the new flow quickly. One Undo removes the new component and its connection, including its initial component name; Redo restores both. **Escape** during a connection drag cancels it, and dropping outside the drawing area adds nothing.
- The **Flow** tab selects a message and highlights its endpoints. Every card has an **Edit** pencil and an **eye** toggle. Click Edit or double-click the card to open the step popup. Expand a card for a read-only processing overview and playback/reorder/delete actions. Messages that run together are grouped visually.
- Drag a step's grip to reorder it. The full card follows the pointer, neighbouring cards move aside, and a card-sized gap shows the destination. The list scrolls near its edges. Drop to commit one undoable move. **Escape** or dropping outside cancels. **Alt+Up/Down** and the expanded Move buttons also reorder.
- The first step always starts a group. Other steps keep their timing when moved. After moving the first step down, choose **Edit → Timing → With previous** to run it alongside its new neighbour. If you delete a group’s first message, its remaining messages stay together. Copying components preserves the order and grouping of their internal messages.
- The **Properties** tab shows the selected element's settings. The top bar provides the diagram name, save status, File menu and Present button. Zoom, Fit, Grid and Snap are in the bottom canvas corner.
- Labels wrap automatically and avoid nearby components and labels where space permits. Drag a label to position it, or use arrow keys when it is focused (**Shift** moves farther). **Enter** or double-click renames it. **Reset label position** returns it to automatic placement. **Escape** cancels a drag. Custom label offsets are saved in JSON and follow their connection when components move.
- **View → Focus selected flow** fades unrelated connections and components while you work on a message.

## Arranging several components

Select the reference component first, then **Ctrl/Cmd+click** the others. You can also drag a selection box or press **Ctrl/Cmd+A**. Open **Properties** or the **Align selection** menu on the canvas.

- **Align** lines up the left, right, top or bottom edges. **Centre** puts the components in a column and **Middle** puts them in a row.
- **Distribute** needs three or more independent components and keeps the two outer components in place. Choose **Gaps** for equal space between edges of different-sized components, or **Centres** for evenly spaced centre points. If the components cannot fit, move the outer components farther apart and try again.
- **Match size** copies the width, height or both from the first independent component selected. Its outline is stronger and its name and dimensions appear below the buttons. Each component keeps its top-left position and appearance.
- Drag a side or corner of the dashed selection frame to scale sizes and positions together. A side changes one axis. A corner changes both. **Esc** cancels the drag. Each completed change takes one Undo.

A selected package and its contents count as one layout item. Contents move with the package and scale with the shared frame. Ports and interfaces stay attached to their owners and keep their own size.

### Working with scenarios

Open the **Flow** tab and use **Scenario** to switch between flows on the same diagram. Older diagrams open as **Default**. For example, rename the original scenario to **Successful order**, duplicate it as **Payment declined**, then change just the response and processing steps.

- Use **+** for an empty flow, or **…** to rename, add a description, duplicate or delete a scenario. The last scenario cannot be deleted.
- Components, layout, UML attachments and the diagram theme are shared. Each scenario has its own connections, routes, styles, order, timing, processing actions and images. Applying a diagram theme updates all scenarios.
- With two or more scenarios, expand a step and choose **Copy to scenario…** to append it as a separate step. The copy button on a simultaneous group adds the entire group, even during search. The source stays open.
- Cutting or deleting a shared component also removes its connections. If other scenarios lose steps, review the affected scenarios and counts before confirming. **Undo** restores the components and steps together.
- Choose **Check scenarios** to see which flows are ready, empty or need attention. Open a scenario from the results to fix it. An unfinished scenario does not prevent playback of a different one. Single flows keep **Check flow**.
- Switching stops playback and clears the Flow search and selection. Undo and Redo follow edits across scenarios. Autosave and **Export JSON** keep all scenarios, their processing images and playback preferences, and remember the active one.

To try this out, choose **File → Load example flow**. Compare **Successful order** with **Payment declined**. In the second flow, the order service releases reserved stock and tells the customer that payment failed.

### Animation timing

Open **Edit step → Animation timing** to adjust an individual message. You can open the same popup from the step card or the selected connection’s **Properties** tab. The miniature uses the current source, destination and message name. The arrow shows the direction of travel.

- Use **− / +**, **Up / Down**, or the mouse wheel over a focused field to change the value by **0.1 seconds**. Typed values must also be multiples of 0.1 s. Automatic travel and older timings are rounded to the nearest tenth before editing, playback and export. For example, 0.65 s appears as 0.7 s and one increase gives 0.8 s.
- Each control indicates whether the time is automatic, built in, inherited from the scenario or custom. Clear the field or click its reset arrow to inherit again. **Reset to defaults** clears all four overrides and the step’s checkpoint.
- The timeline shows the relative time spent in travel, arrival, processing and delay. Hover over a phase to highlight the matching control or click its segment to edit the duration. Phases with zero duration take no space.
- Drag a divider between visible phases to move time from one to the other in **0.1 s** steps. The editor total stays fixed. The presentation total can change if processing is hidden. Moving a divider sets both durations explicitly. Press **Escape** during a drag to restore the previous values, including inherited settings.
- You can also focus a divider and use the **arrow keys**, **Home** or **End**. Dragging keeps both phases active. Use the fields to switch a phase off or change the total. For simultaneous messages, a divider may stop early or be locked to respect the other steps’ timing.
- Choose **Preview step** to watch the draft once. **Stop preview**, editing a field or closing the section stops the miniature. Preview leaves the diagram’s playback controls alone. **Save changes** commits the draft and **Cancel** discards it.

Open **Flow → Scenario options (…) → Timing defaults** to change the baseline for the current scenario. Its popup uses generic endpoints and an example connection at 1×. Actual automatic travel times depend on each connection’s length.

| Field | Built-in value | Effect |
|---|---|---|
| Travel duration | Automatic | The app calculates travel from connection length unless you set a duration. |
| Arrival duration | 0.7 s | Keeps the token and receiving component highlighted. |
| Processing duration | 0.9 s | Controls processing callouts and progress bars. Hidden processing takes no time. |
| Delay after step | 0 s | Holds the diagram after processing, even on the last step. |

Travel must take at least 0.1 s. Set another phase to zero to skip it. The maximum is 600 s per field. Older positive durations below 0.1 s remain active at 0.1 s. Opening a diagram leaves the stored values intact.

Messages marked **With previous** travel and arrive together. The longest explicit travel time in the group wins. The group uses the longest arrival time, lets each processing action finish independently, then waits for the longest delay once. Each card shows the group's elapsed time. The scenario total counts the group once.

Use **Wait for presenter confirmation** to pause Auto after the delay. Click Play or Next to continue. In presentation mode the Right arrow also works. A group pauses once even if several steps request confirmation. Manual mode already waits between messages.

The Flow panel estimates one automatic pass in the editor. Hover over the duration for the presentation estimate, or expand **Animation timing** for both values. **+ pause** marks an open-ended presenter wait. The estimate excludes time waiting for the presenter and the hold between loops.

### Managing longer flows

The **Flow** tab starts in **Detailed view**. Choose **Compact view** beside the search box to fit more steps while keeping the message, route, visibility and edit controls. Your browser remembers the view. Expand any card to see processing details and more actions.

- Search by message, source, destination or processing action. Search keeps the original step numbers, playback and exports intact. If results omit steps, reordering and between-card insertion are unavailable. **Clear search** restores the full list and its previous collapsed groups.
- Hover between cards or tab to the **+** button to insert a step. **Add step** starts a flow or appends to it. Review the suggested endpoints and timing in the editor. An insertion inside a simultaneous group defaults to **With previous**. **Esc** discards the draft.
- **Duplicate step** copies the message, connection, timing, processing, notes and image. In Compact view, expand the card first. A group leader's copy follows the entire group so the original messages still run together. Other copies follow their source step.
- Click a group heading to collapse or expand it. Drag the heading's grip to move the whole group, even when collapsed. With the grip focused, **Alt+Up/Down** moves it past one neighbouring group or step. Drag a card's own grip to move just that message.

### Smart guides

Move or resize a component or a selection to see temporary violet guides. Solid lines mark matching edges and dashed lines mark matching centres. Matching numbers show equal gaps when you insert a component between two neighbours or extend a row or column. During resizing, **W** and **H** mark matching widths and heights. Measurements use diagram pixels.

**View → Smart guides** is on by default and works independently of **Snap to grid**. Within five screen pixels, alignment takes priority over the grid on that axis. Hold **Alt** (**Option** on Mac) while dragging to bypass both. Release it to resume snapping or press **Esc** to cancel. Arrow keys keep their precise movement. The two settings are saved with the diagram. Guides disappear when you finish the drag and stay out of presentations and exported media.

### Floating toolbar and format painter

Select a component, connection or several components to see quick actions beside the selection. The toolbar moves to stay within the canvas and disappears while dragging, playing or presenting.

- **Components** can be duplicated, connected or recoloured. Choose **Connect from selection**, then click a destination to use the facing ports or click empty space to add a new neighbour. **More actions** includes rename, text colour, stacking order and delete.
- **Connections** have shortcuts for editing the message, line colour, stroke pattern, width, visibility and delete. Select a hidden connection in the Flow panel to show its toolbar.
- **Multiple components** share colour controls, alignment, distribution and size matching. Select the size reference first. Distribution needs three independent components.

Click **Format painter** once, then click a target of the same kind. Double-click the painter to keep applying the style until you press **Esc**. You can also paint a connection by clicking its step title in the Flow panel.

Use **Ctrl+Shift+C** and **Ctrl+Shift+V** (**Cmd** on Mac) or choose **Copy formatting** and **Paste formatting** in **More actions**. You can paste a component style onto several selected components at once. Your regular component clipboard stays available.

The painter transfers fill, border and text settings for components, or line and label styling for connections. Each target keeps its shape, size, position, content, routing, visibility and playback settings. Undo reverses one application, including an entire multi-selection paste.

## Diagram style and UML elements

The interface uses dark slate menu and playback bars, a cool gray sidebar, and a white drawing area. Blue identifies editing controls and selection; amber identifies playback. These interface colors do not change diagram colors or exported images.

**Style** applies Technical, Soft colour, or Monochrome styling to the diagram and its SVG/PNG exports. Technical is the default for new diagrams. Soft colour offers slate blue, sage/teal, and violet palettes. Theme changes are undoable. Imported diagrams retain their existing colours until a theme is applied; individual elements can still be customised in Properties.

The library includes UML **Component, Port, Provided interface, Required interface, Package, Node, Artifact, and Comment** alongside the original general-purpose shapes. Choose a Node's kind in Properties: Node, Device, or Execution environment. Names, optional stereotypes, and short details appear on the element; full values remain in Properties and JSON when the available space truncates text.

- Place ports on a component boundary. Place interfaces on a component or port. Attachments follow their owner when it moves or resizes. Drag an attached element around its owner's boundary, or set its owner, side and percentage position in Properties.
- Packages use a tabbed outline. Moving or copying a package includes elements geometrically inside it and their attachments. Deleting a package alone leaves its contents on the canvas.
- Copying a component includes its ports and interfaces; deleting it removes those attachments and their incident message flows. Undo restores the group.
- A Comment's **Annotates** property draws a dashed annotation link. It does not add a playback step.

Structural UML relationships and class/activity elements are not part of this release. Existing message flows remain the animation mechanism.

## Properties and appearance

Properties groups Element, Text, Appearance and Layout controls. **Text → Font size (px)** accepts sizes from 8 to 96, including custom decimal values; press Enter or leave the field to apply. UML stereotypes and details scale with the component's font size. UML and attachment settings are available in a collapsed details section. Fill, border/line and text swatches open a palette with custom HEX input, recent colours and opacity. **No fill** makes a component transparent. Colour changes preview immediately; **Done** or clicking outside commits one undoable change, while **Cancel/Escape** restores the original colour and opacity. Recent colours stay on this device.

Choose solid, dashed, dotted or no border, adjust thickness, and set label size, weight and alignment. Multi-selection shows mixed appearance values and applies changes to all selected elements. **Reset to theme** restores their diagram theme defaults. Width/height controls are in Layout; attached ports and interfaces keep their attachment geometry. Appearance survives JSON, autosave and SVG/PNG export, including independent fill and text opacity.

A card's **eye** button hides only its connection and label while editing; the card remains editable, selection does not reveal it, and the step still participates in playback. Hidden connections are omitted from editor image exports.

## Navigating the animation timeline

Use **Playback speed** on the animation bar in the editor or presentation. Choose **0.25×**, **0.5×**, **0.75×**, **1×**, **1.25×**, **1.5×**, **2×**, **3×** or **4×**. You can change speed mid-message. The setting affects travel, arrival, processing and delay, including fixed durations. Manual steps and presenter checkpoints still wait for you.

The timeline, step previews and Flow panel use the original diagram times. At **2×**, a 4-second step still spans 4 seconds on the timeline and takes 2 seconds to play. Hover over the compact timeline or expand it to see the remaining playback time for the current pass or range. Older diagrams open at **1×** and retain their original automatic travel times.

The playback bar shows elapsed time, total time and message markers. Click a marker to jump to a group, or drag the playhead to inspect any instant. Scrubbing pauses playback. Press **Play** to continue from that frame. With the timeline focused, **Space** toggles playback. Use the **arrow keys** to move by 0.1 s, **Shift + arrow** for 1 s, **Page Up / Down** for 5 s, and **Home / End** for the beginning or end.

Choose **Expand timeline** at the end of the playback bar in either view. Click a message name to jump to its start. Drag on the ruler or phase bars to follow tokens, processing and the current message. Each simultaneous message has its own row. Stripes show the time a shorter action waits for the others. A pause symbol marks a presenter checkpoint. The remaining time excludes presenter pauses and the hold between loops.

- Use **+ / −** to zoom the timeline around the playhead. Scroll horizontally to explore it. The middle button returns to **Fit**. On crowded timelines the compact bar shows fewer markers. The expanded view keeps every message.
- Set **In** and **Out** at the playhead or enter seconds in the adjacent fields. The shaded parts are outside the playback range. You can still inspect them. Play returns to the range if the playhead is outside it.
- In a presentation, **Loop playback** repeats the selected range in Auto mode. Editor playback and presentations with Loop off hold the final frame at the out point. Choose **Replay** to repeat or **Clear playback range** to restore the full flow.
- Zoom and range are temporary. Switching scenarios or changing the total duration resets them. Media export keeps its own range controls.

## Presenting a flow

Playback has a brief departure cue, a small traveling token with a restrained path trace, and one arrival pulse. A progress line beneath the receiving component appears during processing. Flow cards and the presentation overview show progress and completion marks; Manual Next retains completed marks as you advance. Very short paths take slightly less time and long paths slightly more, with bounded timing adjustments; simultaneous messages always start and arrive together. Pausing freezes tokens and feedback. Your system's reduced-motion preference replaces travel and pulses with stationary phase cues while keeping playback timing and navigation unchanged.

When simultaneous messages share ports, their animation paths spread apart during travel and meet at the original ports. Message labels stack when they would overlap. The saved connections keep their original shapes. GIF and video exports use the same layout rules.

Select a flow step and choose **Present** to begin there, or use **Play from here** in its expanded row. The header lists distinct message names separated by **|** and shows the source → destination routes underneath. The playback dock shows the message number and phase. The diagram uses the full width initially. **Details** opens an optional, resizable panel with **Details** (actions, notes and images) and **Flow overview** tabs. The panel remembers its visibility, width and selected tab independently of the editor, and stays in place as messages advance. Messages that run together share a position in the flow overview.

While presenting, the diagram is read-only. You can play and navigate the flow, adjust playback settings, and pan and zoom. Exit presentation to access the File menu, editing shortcuts and context menus. Presentation keeps the editor’s undo and redo history intact.

With multiple scenarios, use **Scenario** in the top bar to switch without exiting. Playback stops and the first message or simultaneous group is ready to play. The component layout, open panel and manual zoom stay in place. **Fit** adapts to the selected connections. The selected scenario remains active when you exit.

Each scenario remembers its own **Playback speed** and **Show processing phase** settings. New and duplicated scenarios start with the current values. The playback mode, presentation Loop preference and other display options apply across the diagram. For a named scenario, turn on **Display → Show scenario name** to put its name above the message. The example enables this heading.

**Fit** uses the available drawing area, including curved connections and space for animation labels and processing callouts. While Fit is active, opening or resizing the panel, resizing the window or switching **Full screen** refits the diagram. Use **− / +**, Ctrl/Cmd + mouse wheel or drag the canvas to adjust it manually. **Exit** restores your original editor view and leaves full screen if presentation opened it.

#### Presentation focus

Choose **Present**, then open **Focus** in the top toolbar. The button shows the current mode when space allows. Select a mode to apply it immediately. Each mode shows its own controls and remembers its settings, even after you close and reopen the diagram. These choices apply across scenarios. The editor keeps its usual view.

| Mode | What the audience sees | What you can adjust |
| --- | --- | --- |
| **Overview** (default) | The entire diagram stays in view. | Show inactive connections |
| **Spotlight** | Gold outlines identify the active senders and receivers. | Background visibility and inactive connections |
| **Follow message** | The camera frames and outlines all active participants. | Maximum zoom, framing, camera movement and background visibility |
| **Progressive reveal** | Participants and connections appear when used. Packages stay visible for context. | Whether earlier connections stay visible |
| **Trace** | Completed connections remain teal. | Whether future connections are visible |

Only **Spotlight** and **Follow message** add gold outlines around active components. All five modes retain the usual message animation, including departure and arrival cues. GIF and video exports follow the same rules.

In **Follow message**, set **Maximum zoom** from 10% to 320% (default 150%). The camera can zoom out further to include all participants. Choose **Wide**, **Balanced** or **Tight** framing and **Instant**, **Quick** or **Smooth** movement. Nearby interactions can share the same view. If the next sender is off screen, the camera cuts to a wider view so you can see the departure. Reduced motion uses instant framing and preserves your preferred movement.

**Background visibility** ranges from 0% (hidden) to 100% (fully visible) and starts at 25% in both Spotlight and Follow message. Drag either slider, type a percentage or use the arrow keys to adjust by one percentage point. Changes preview immediately while presenting.

An older diagram with a combination of effects that spans several modes displays **Saved effects**. Its appearance stays intact until you choose a mode.

Pan or zoom to take manual control. Select **Follow** to resume tracking, or **Fit** to resume full-diagram fitting when following is off. Scrubbing back rewinds both the camera and the execution history while tracking. Starting playback from a selected message starts a fresh history.

GIF and video exports use your chosen effects by default. Clear **Use presentation focus** in **Export media** for a plain animation. **Current view** locks the camera to the captured viewport. Choose **Fit diagram** to allow automatic movement. PNG and SVG omit the focus effects.

#### Playback controls

**Previous message / Next message** and the presentation's **Left / Right arrow** keys navigate entire messages (or simultaneous groups). In **Manual** mode, Next plays the current ready message through transfer, arrival and processing, then waits for the next click. Once that message has finished, Next plays the following message. It is disabled while the message is playing; Pause/Resume and Stop remain available. The final message finishes without looping. Previous previews the previous message, and Next plays that preview.

Open **Details → Flow overview** and select a message to preview it while stopped or paused. During playback, selecting a message jumps to it and continues playing. The **Play from here** button beside each row starts the message immediately in either mode. If its start falls outside the current playback range, the app clears the range. The editor offers the same action on expanded step cards.

The button beside the speed selector shows the current mode. Click **Auto** or **Manual** to switch, or focus the button and press **Enter** or **Space**. Auto continues through the flow. Manual plays one message or simultaneous group at a time. Switching to Auto while waiting for Next starts the next group immediately. Switching while paused keeps the displayed frame.

The editor plays once. In presentation mode, use the repeat icon (**Loop playback**) to repeat the flow or selected range. A highlighted icon means Loop is on. Manual mode disables the button and remembers your preference for the next time you present in Auto. The **Loop GIF** export option is independent.

To inspect a phase, choose **Expand timeline** and click or drag on a phase bar. Playback pauses at that point. Choose **Resume animation** to continue. In Manual mode, playback waits at the end of the current message or group. The editor always shows token names and includes processing when its duration is positive.

Use **Down arrow** on a menu button to open its options. Tab moves between controls, arrow keys change radio selections, and Escape closes the menu and returns focus to the button. On narrow screens the presentation toolbar uses icons and the Details panel moves below the diagram.

In the presentation toolbar’s **Display** menu, independently choose **Message name beside token** (on by default) and **Show processing phase** (off by default). A hidden token label leaves the moving dot visible. When processing is on, its callouts avoid component boxes and each other. Simultaneous actions at one component include their message names. These choices apply immediately and persist in autosave and exported JSON.

When **Show processing phase** is off, presentation playback skips Processing and its delay. With built-in timing, Manual enables Next on arrival and shows **Waiting for Next**. The final message goes straight to **Finished**. Custom arrival times and step delays still apply. Auto keeps the brief Received cue, then continues to the next message or finishes. Turning processing off during the phase skips the remaining processing time. Paused playback stays paused until Resume. Enabling it again while waiting does not restart the completed message. Editor playback still includes its visible processing phase. Icons are local SVGs and require no external fonts or services.

## Exporting images and animations

GIF and video use the selected scenario's defaults and step overrides. For scenarios with checkpoints, **Timing and motion → Hold at presenter checkpoints** sets a fixed hold in place of each live pause. Choose **Skip checkpoints** or 1, 2, 3, 5 or 10 seconds. The initial setting is 2 seconds. Preview and file duration include these holds and the separate final-frame hold.

In the editor, choose **File → Export media…** for **PNG, SVG, GIF, or Video**. If you’re presenting, choose **Exit** first. Select **Presentation** in the export dialog to include the presentation heading and details. **Export JSON** stays in the File menu for editable backups.

For diagrams with multiple scenarios, the dialog starts on the active scenario. Choose another **Scenario** to update the preview, available steps, speed and processing settings without changing the open flow. Changing scenarios resets the range to the entire flow and keeps a custom filename. With **Presentation** composition, **Show scenario name** controls the heading in the file. Empty or incomplete scenarios can still be exported as PNG or SVG.

Choose **Diagram only** or **Presentation**, then **Fit diagram** or **Current view**. Presentation exports include the message heading and can include processing details, notes and embedded images. The preview shows the output without editor controls. Images use a white background and a 16:9 composition; SVG remains scalable.

PNG and SVG use the drawing’s connection visibility. Hiding a step removes its line, arrowhead and label from the diagram. Choosing **None** for the line or setting its opacity to zero keeps the label. Arrowheads follow the line colour and opacity.

Enter a filename. If token names are enabled for GIF or video, use a whole number from 8 to 96 px for the label size. Select the error in the footer to jump to the field. You can switch to PNG or SVG or turn off token names without fixing an unfinished label size.

For animations, export the entire flow or a selected range. Simultaneous messages stay together. Preview with Play or the time slider, and adjust speed, message names beside tokens, processing, and inactive connections. Turning processing off skips processing time and preserves any separate step delay. Exports play continuously even when the editor is in Manual mode. Previewing leaves the live controls, diagram, selection and viewport alone.

**Export speed** starts at the selected scenario’s playback speed. Changes apply only to the preview and the downloaded GIF or video. The preview clock and duration show output time. **Hold final frame** and **Hold at presenter checkpoints** keep their chosen lengths in seconds at every speed. To match a presentation, use the same speed, processing and reduced motion settings. The export frame rate determines how often you see that motion.

- **Video** starts at 1080p and 30 fps. MP4 is preferred when supported; WebM is another option. Available formats are checked in your browser. A browser without video encoding support can still export GIF, PNG, and SVG.
- **GIF** starts at 960 px and 15 fps, with looping enabled. Its limited colour palette is best suited to diagrams; video preserves more image detail.
- **Timing and motion** controls frame rate, the final-frame hold (one second by default), and reduced motion. Video contains one pass; GIF looping is optional.

Click **Export** to create the file and automatically start its download. A progress indicator and **Cancel export** remain available during encoding. When ready, the dialog shows **Download started** and keeps the preview open; **Download again** saves another copy without re-encoding. Failed exports show an error and can be retried. Lower resolutions and shorter ranges take less time and memory. Long details are shortened to fit the presentation layout. Hidden drawing-mode connections are omitted from PNG/SVG and included in animation playback.

Everything is rendered and encoded locally using bundled libraries: no uploads, CDN, or account is required. Direct `index.html` opening supports PNG, SVG, and GIF; GIF uses a yielding fallback when file-based workers are unavailable. Video support depends on the browser's WebCodecs encoders. See [bundled export dependencies](src/vendor/README.md) for versions and licenses.

## Saving edits

The canvas previews changes as you type in Properties. Leave the field to save the edit, or press **Enter** in a single-line field. Rapid zoom and speed changes are saved together. The saved diagram and exported JSON omit undo history.

**Edit step** opens a focused popup for message, source, target, timing, processing action and notes. Routing, step order and processing images live in collapsed advanced sections. **Save changes** commits one undoable edit; **Cancel**, the close button and **Escape** discard the draft. Closing or reloading the page with the popup open keeps the last committed autosave.

Wait for **Saved on this device** before closing the tab. Tabs that share browser storage use one autosave, including diagram and playback settings. When another tab saves a change, **Autosave paused** appears in the older tab. You can still edit there, but even Ctrl/Cmd+S leaves the shared copy untouched.

Choose **Export my changes** to download the older tab’s current diagram as JSON. Then choose **Reload latest version** to replace that tab’s copy with the shared diagram, clear its undo history and resume saving. Reloading discards any edits you haven’t exported. The app does not merge the two copies.

If the stored diagram is damaged, the app preserves its original data and tries the previous backup. **Download recovery data** keeps the damaged original for recovery. **Resume autosave** stores that original separately before saving the active diagram. If storage is full or unavailable, export JSON to keep a portable copy, then retry saving when storage is available.

### Device storage

Open **File → Storage** to see estimated space used by the diagram, processing images and recovery copies. The estimate covers saved data and excludes browser overhead and interface preferences. **Download previous save** gives you a portable JSON copy of the preceding autosave when available. Recovery data can contain damaged records and may need repair before importing.

The app automatically moves valid local saves and their previous backups into IndexedDB. It verifies the new copies before removing the old ones. An unreadable original stays available for recovery. If IndexedDB is unavailable, the editor uses local storage with limited space. If the browser later has both copies, the database opens and the local copy remains downloadable from **File → Storage**.

IndexedDB stores identical image data once across steps and backups. Undo and Redo can restore removed images. The editor automatically cleans up unused images during saving and startup. Uploading an image of 1 MiB or more prompts you to confirm. **File → Storage** lists steps with large images. Exported JSON embeds each image in every step that uses it, so it can be larger than the local save.

See [architecture](docs/ARCHITECTURE.md) and [file formats](docs/JSON_SCHEMA.md) for the active runtime and compatibility boundaries.

## Use with Git

The recommended workflow is to export diagrams as JSON and commit those JSON files to your repository. This keeps diagrams versionable, reviewable, and easy to restore.
To edit a diagram later, use **Import JSON** in the app.

## Notes

- Autosaves belong to the browser and location where you opened the editor. Export JSON before switching between direct file opening and a local server, changing browsers or clearing browser data.
- For long-term storage and collaboration, export diagrams as JSON and commit them to Git.
- Uploaded processing images are stored inside the exported JSON as data URLs.

## Feedback

Use **File → Send feedback** or email: messageflowdesigner@gmail.com
