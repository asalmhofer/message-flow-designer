import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import '../../src/model/elementCatalog.js';
import '../../src/model/formatting.js';

const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const runtimePath = new URL('../../src/runtime/app.js', import.meta.url);

test('index uses the direct-open runtime script', () => {
  assert.match(indexHtml, /<script src="src\/runtime\/app\.js"><\/script>/);
  assert.equal(existsSync(runtimePath), true);
});

test('runtime contains core UI handlers', () => {
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(runtime, /function loadExample\(\)/);
  assert.match(runtime, /addComponentBtn/);
  assert.match(runtime, /setupEvents\(\)/);
});


test('runtime contains improved interaction affordances', () => {
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(runtime, /flowDragHandle/);
  assert.match(runtime, /onFlowDragEnd/);
  assert.match(runtime, /Collapse flow panel/);
  assert.match(runtime, /step-order-up/);
  assert.match(runtime, /MessageFlowPlayback\.create/);
});

test('compact animation controls include the playback speed selector outside settings', () => {
  assert.match(indexHtml, /class="iconOnlyAnim primaryAnim"/);
  assert.match(indexHtml, /<select id="speedSelect" aria-label="Playback speed"/);
  assert.ok(indexHtml.indexOf('id="speedSelect"')<indexHtml.indexOf('id="playbackMode"'));
  assert.doesNotMatch(indexHtml, />Slow<|>Normal<|>Fast</);
  assert.match(indexHtml, /panelToggleBtn/);
});


test('runtime separates the legacy travel baseline from playback speed', () => {
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(runtime, /motion\.normalizeSpeed/);
  assert.match(runtime, /playbackRate:playbackPreferences\(\).playbackRate/);
  assert.match(runtime, /documents\.playbackRates/);
  assert.match(indexHtml, /src\/animation\/timeline\.js/);
  assert.match(indexHtml, /src\/animation\/playback\.js/);
});


test('runtime exposes the resizable panel and direct playback buttons', () => {
  assert.match(indexHtml, /<button id="playbackMode"/);
  assert.match(indexHtml, /<button id="loopAnimation".*aria-pressed="false".*hidden/);
  assert.doesNotMatch(indexHtml, /id="(?:playbackOptions|modeSelect|rangeLoop)"/);
  assert.match(indexHtml, /sidePanelResizeHandle/);
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(runtime, /startFlowPanelResize/);
  assert.match(runtime, /setAnimationModeUi/);
  assert.match(indexHtml, /id="prevMessageBtn"/);
  assert.match(indexHtml, /id="nextMessageBtn"/);
  assert.doesNotMatch(indexHtml, /id="(?:prevBtn|nextBtn|phaseInspection|exportPresentationBtn)"/);
});


test('runtime supports requested presentation and editing shortcuts', () => {
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(indexHtml, /id="elementLibrary"/);
  const text=globalThis.MessageFlowFormatting.componentAppearance({shape:'text'});
  assert.equal(text.fontSize,18);
  assert.equal(text.fillColor,'transparent');
  assert.match(runtime, /ctrlDragCopy/);
  assert.match(runtime, /e\.button === 2/);
  assert.match(runtime, /contextmenu/);
  const css = readFileSync(new URL('../../src/styles/base.css', import.meta.url), 'utf8');
  assert.match(css, /body\.presentation \.feedbackButton\{display:none!important\}/);
});

test('runtime defaults to auto mode and example includes processing images', () => {
  const runtime = readFileSync(runtimePath, 'utf8');
  assert.match(runtime, /animationMode: 'auto'/);
  assert.match(indexHtml, /id="playbackMode".*>Auto<\/span>/);
  assert.match(runtime, /exampleProcessingImage/);
  assert.match(runtime, /processingImageDataUrl:d\.image \|\| ''/);
  assert.match(runtime, /if\(drag\?\.type === 'pan'\) return 'grabbing'/);
});
