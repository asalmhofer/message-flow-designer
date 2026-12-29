globalThis.bootstrapMessageFlow = async function bootstrapMessageFlow(){
  'use strict';
  if(document.getElementById('app')?.dataset.initialized) return;
  document.getElementById('app').dataset.initialized = 'true';

  const storage=globalThis.MessageFlowStorage;
  const STORAGE_KEY=storage.key;
  const images=globalThis.MessageFlowImages;
  const GRID = 24;
  const MIN_ZOOM = 0.2;
  const MAX_ZOOM = 3.2;
  const elements = globalThis.MessageFlowElements;
  const selectionLayout = globalThis.MessageFlowSelectionLayout;
  const smartGuides = globalThis.MessageFlowSmartGuides;
  const layoutControls = globalThis.MessageFlowLayoutControls;
  const formatting = globalThis.MessageFlowFormatting;
  const {componentAppearance,connectionAppearance} = formatting;
  let floatingToolbar=null, copiedFormat=null, painter=null;
  const SHAPES = elements.entries.map(e => e.id);
  let library = null;
  let connectedPicker = null;
  let connectedDraft = null;
  let connectTarget = null;
  let precisePortsId = null;
  let nameMessageFlowId = null;
  let appearance = null;
  const panelSteps=globalThis.MessageFlowPanelSteps;
  const scenarios=globalThis.MessageFlowScenarios;
  const motion=globalThis.MessageFlowMotion;
  const focusModel=globalThis.MessageFlowPresentationFocus;
  let focusControls,followCamera=null,buildFollowCamera=null,overview=null;
  const stepTiming=globalThis.MessageFlowStepTiming;
  const estimateTiming=stepTiming.createEstimator(connectionPath);
  const normalizeAnimationSpeed=motion.normalizeSpeed;
  let flowPanel=null,flowReorder=null,scenarioControls=null;
  let exportDialog = null;
  let shortcuts = null;
  const {PORT_SIDES,makePortId,portDefsForComponent,genericPortDefs,portDefById,portLabel,
    portPosition,nearestPortId,centeredPortIdFromPoint,bestPortToward,canConnect,
    buildConnectionPath,draftConnectionPath,reconnect}=globalThis.MessageFlowConnections;

  const $ = (id) => document.getElementById(id);
  const icon = globalThis.MessageFlowIcons.svg;
  const textMeasure = document.createElement('canvas').getContext('2d');
  let labelPlacements = new Map();
  let editorViewport = null;
  let presentationAutoFit = true;
  let presentationFitFrame = null;
  let presentationOwnsFullscreen = false;
  let lastLabelClick = null;

  const els = {
    body: document.body,
    app: $('app'),
    main: $('main'),
    canvasWrap: $('canvasWrap'),
    svg: $('diagram'),
    viewport: $('viewport'),
    gridRect: $('gridRect'),
    connectionsLayer: $('connectionsLayer'),
    annotationsLayer: $('annotationsLayer'),
    componentsLayer: $('componentsLayer'),
    labelsLayer: $('labelsLayer'),
    selectionLayer: $('selectionLayer'),
    overlayLayer: $('overlayLayer'),
    emptyHint: $('emptyHint'),
    emptyExampleBtn: $('emptyExampleBtn'),
    toast: $('toast'),
    flowList: $('flowList'),
    propertiesPanel: $('propertiesPanel'),
    flowEditorModal: $('flowEditorModal'),
    flowEditorBody: $('flowEditorBody'),
    flowEditorTitle: $('flowEditorTitle'),
    closeFlowEditorBtn: $('closeFlowEditorBtn'),
    okFlowEditorBtn: $('okFlowEditorBtn'),
    cancelFlowEditorBtn: $('cancelFlowEditorBtn'),
    editImagePreview: $('editImagePreview'),
    presentationImagePreview: $('presentationImagePreview'),
    presentationStepLabel: $('presentationStepLabel'),
    sideTitle: $('sideTitle'),
    closePanelBtn: $('closePanelBtn'),
    sidePanelResizeHandle: $('sidePanelResizeHandle'),
    contextMenu: $('contextMenu'),
    modeStatus: $('modeStatus'),
    selectionStatus: $('selectionStatus'),
    animStatus: $('animStatus'),
    zoomDisplay: $('zoomDisplay'),
    importInput: $('importInput'),
    connectionStyleSelect: $('connectionStyleSelect'),
    playbackMode: $('playbackMode'),
    loopAnimation: $('loopAnimation'),
    speedSelect: $('speedSelect'),
    gridBtn: $('gridBtn'),
    snapBtn: $('snapBtn'),
    smartGuidesBtn: $('smartGuidesBtn'),
    selectModeBtn: $('selectModeBtn'),
    panModeBtn: $('panModeBtn')
  };

  const documents = globalThis.MessageFlowDocuments;
  let history,renderHistory,propertyEdits,storageDialog;
  const autosave=await storage.connect({
    historyImages:()=>history?.images() || [],
    onChange:()=>{if(history)void checkSavedDiagram();}
  });
  els.app.dataset.storage=autosave.mode;
  let saveError = '';
  let saving=false;
  let locks;
  try{locks=navigator.locks;}catch{ /* Storage can be restricted on file URLs. */ }
  const saves=globalThis.MessageFlowAutosave.create({
    repository:autosave,key:STORAGE_KEY,locks,onStatus:saveStatusChanged
  });
  let hasSavedDiagram = false;
  let state = loadInitialState();
  let clipboard = null;
  let drag = null;
  const nudge=globalThis.MessageFlowSelectionMove.keyboard();
  let repeatCopy = null;
  let lastComponentClick = null;
  let placement = null;
  let sidebarTab = 'flow';
  let connectSourceId = null;
  let connectSourcePortId = null;
  let connectChosenStyle = null;
  let connectPreviewPoint = null;
  let toastTimer = null;
  let pathCache = null;
  const transferLayout = globalThis.MessageFlowTransferLayout;
  const calculations = globalThis.MessageFlowCalculations.create({
    groupFlows:motion.groups, buildPath:buildConnectionPath, measureLabel,
    layoutLabels:globalThis.MessageFlowLabels.layoutLabels
  });
  let connectionPaths = new Map();
  const renderer=globalThis.MessageFlowRenderer.create({
    els,svgEl,classNames,dashPattern,componentShapeEl,componentTextEl,
    renderQuickConnect,renderPorts,renderResizeHandles,shouldShowPorts,canConnect
  });
  const playbackRenderer=globalThis.MessageFlowPlaybackRenderer.create({
    layer:$('playbackLayer'),svgEl,transferLayout,tokenLabel,processingItems,playbackViewport,clamp
  });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let inlineEditor = null;
  let flowEditorOriginalAll = null;
  let timingPreview=null;
  let insertionDraft = null;
  let orderLocked = false;
  let currentFileName = state.settings.diagramFileName || '';

  const playback=globalThis.MessageFlowPlayback.create({
    groups:()=>execution().raw,
    lengthOf:flow=>transferLayout.original(connectionPath(flow)).baseLength,
    settings:()=>({
      mode:state.settings.animationMode,speed:playbackPreferences().animationSpeed,
      playbackRate:playbackPreferences().playbackRate,
      defaults:playbackPreferences().timingDefaults,
      processing:processingPhaseEnabled(),loop:loopEnabled()
    }),
    selection:currentMessageIndex,
    prepare(){
      if(!validateFlow(false))return false;
      resetConnectionDraft(false);
      clearSelection();
      return true;
    },
    onChange:playbackChanged,
    onFrame:renderPlaybackFrame
  });
  const animation=playback.state;
  const liveTimeline=globalThis.MessageFlowPlaybackTimeline.create({
    playback,icon,escapeHtml,onLayout:()=>{renderCanvas();queuePresentationFit();},
    onRange:renderToolbarState
  });
  const {preview:previewMessage,move:moveMessage,jump:jumpToMessage,busy:manualMessageBusy}=playback;

  function defaultState(){
    return scenarios.attach({
      components: [],
      messageFlows: [],
      settings: {
        animationMode: 'auto',
        animationSpeed: 50,
        playbackRate: 1,
        loopAnimation: true,
        autoContinueAfterArrival: false,
        autoContinueDelay: 1200,
        defaultConnectionStyle: 'straight',
        showGrid: true,
        snapToGrid: true,
        smartGuides: true,
        focusSelectedFlow: false,
        activeCanvasMode: 'select',
        zoom: 1,
        panX: 80,
        panY: 70,
        presentationPanelOpen: false,
        presentationPanelWidth: 320,
        presentationPanelTab: 'details',
        showInactiveConnectionsInPresentation: true,
        showTokenMessageInPresentation: true,
        showScenarioNameInPresentation: false,
        showProcessingActionInPresentation: false,
        diagramFileName: 'Untitled diagram.json',
        flowPanelOpen: true,
        flowPanelWidth: 390,
        diagramTheme: 'technical',
        diagramPalette: 'blue',
        defaultShape: 'umlComponent'
      },
      ui: {
        selectedComponentIds: [],
        selectedFlowId: null,
        expandedFlowId: null,
        presentationMode: false
      }
    });
  }

  function loadInitialState(){
    const empty = defaultState();
    try{
      const result = autosave.load();
      hasSavedDiagram = !!result.document;
      if(result.error) saveError = result.recovered ? 'Recovery copy loaded. Autosave paused.' : 'Autosave could not be loaded. Original data preserved.';
      return result.document ? mergeDefaults(result.document) : empty;
    }catch(err){
      saveError = `Autosave unavailable: ${err.message}`;
      return empty;
    }
  }

  function mergeDefaults(parsed){
    const base = defaultState();
    const components = Array.isArray(parsed.components) ? parsed.components : [];
    const state=scenarios.attach({
      components,scenarios:parsed.scenarios,activeScenarioId:parsed.activeScenarioId,messageFlows:parsed.messageFlows,
      settings: { ...base.settings, ...(parsed.settings || {}), diagramTheme:parsed.settings?.diagramTheme || 'custom', flowPanelOpen: (parsed.settings && Object.prototype.hasOwnProperty.call(parsed.settings, 'flowPanelOpen')) ? parsed.settings.flowPanelOpen : true },
      ui: { ...base.ui, ...(parsed.ui || {}), selectedComponentIds: [], selectedFlowId: null }
    });
    for(const scenario of state.scenarios){
      scenario.messageFlows=documents.orderedSteps(scenario.messageFlows);
      scenario.playback.animationSpeed=normalizeAnimationSpeed(scenario.playback.animationSpeed);
    }
    return state;
  }

  // Reuse a committed version on explicit save, even while a live edit is pending.
  let savedVersion,portableVersion;
  function committedDocument(){
    const current=history.document();
    if(current!==savedVersion){
      savedVersion=current;
      portableVersion=scenarios.portable(current);
    }
    return portableVersion;
  }

  function saveLocal(silent=false,resume=false,defer=false){
    if(flowEditorOriginalAll || autosave.conflicted())return;
    const updated=history.preferences(documentSettings(),state.activeScenarioId,playbackPreferences());
    if(!updated && silent && !resume && !saveError)return;
    saves.schedule(committedDocument(),{explicit:!silent,resume,defer});
  }

  function saveStatusChanged({pending,success,explicit,error}){
    saving=pending;
    if(success){
      saveError='';
      hasSavedDiagram=true;
      if(explicit)showToast('Saved locally');
    }else if(error){
      saveError=error.name==='QuotaExceededError'?'Browser storage is full. Free up space and retry saving.':error.message;
      if(explicit && !autosave.conflicted())showToast('Autosave failed. Export JSON to keep a copy.');
    }
    renderSaveStatus();
  }

  async function checkSavedDiagram(){
    try{
      if(await autosave.checkForConflict()) renderSaveStatus();
    }catch(err){
      saveError = err.message;
      renderSaveStatus();
    }
  }

  function renderSaveStatus(){
    const status = $('saveStatus');
    const conflict = autosave.conflicted();
    status.setAttribute('aria-busy', String(saving));
    if(conflict) status.textContent = 'Autosave paused';
    else if(saveError) status.textContent = 'Autosave needs attention';
    else if(propertyEdits?.active) status.textContent = 'Editing properties…';
    else if(saving) status.textContent = 'Saving…';
    else status.textContent = hasSavedDiagram ? 'Saved on this device' : 'Autosave ready';
    status.title = conflict ? 'Another tab changed the saved diagram.' : saveError || autosave.warning || 'Export JSON for a portable backup.';
    status.classList.toggle('saveError', conflict || !!saveError);
    $('saveConflict').hidden = !conflict;
    $('storageNotice').hidden = conflict || !saveError;
    $('storageNoticeText').textContent = saveError;
    const recovering=!!saveError && autosave.needsRecovery();
    $('recoveryBtn').hidden = !recovering;
    $('retrySaveBtn').textContent = recovering ? 'Resume autosave' : 'Retry save';
    storageDialog?.refresh();
  }

  function documentSettings(){
    const viewport=state.ui.presentationMode?editorViewport:connectedDraft?.viewport;
    const settings={...state.settings,...viewport};
    if(settings._previousMode)settings.activeCanvasMode=settings._previousMode;
    delete settings._previousMode;
    return settings;
  }

  function snapshot(){
    elements.sync(state.components,calculations.components(state.components));
    return {...scenarios.journal(state),settings:documentSettings()};
  }

  function pushHistory(label,options){
    if(flowEditorOriginalAll)return;
    const token=history.commit(snapshot(),label,options);
    if(token){
      renderHistory();
      saves.schedule(committedDocument());
    }
    return token;
  }

  function navigateHistory(direction){
    if(state.ui.presentationMode || flowEditorOriginalAll || drag)return;
    if(!history[direction+'Label'])return showToast('Nothing to '+direction);
    if(state.ui.selectedComponentIds.length>1)sidebarTab='flow';
    onFlowDragEnd();
    appearance?.close(true);
    resetConnectionDraft(false);
    clearSelection();
    const restored=history[direction](scenarios.journal(state));
    if(restored.activeScenarioId!==state.activeScenarioId){
      sidebarTab='flow';
      flowPanel.newDiagram();
    }
    state=scenarios.attach({...scenarios.expand(restored),ui:defaultState().ui});

    currentFileName=state.settings.diagramFileName;
    state.settings.activeCanvasMode='select';
    history.preferences(documentSettings(),state.activeScenarioId,playbackPreferences());
    stopAnimation(false);
    saves.schedule(committedDocument());
  }

  function undo(){navigateHistory('undo');}
  function redo(){navigateHistory('redo');}

  function componentAction(verb,count=state.ui.selectedComponentIds.length){
    return verb+' '+(count===1?'component':count+' components');
  }

  function id(prefix){ return `${prefix}_${Math.random().toString(36).slice(2,9)}_${Date.now().toString(36)}`; }
  function clamp(v,min,max){ return Math.max(min, Math.min(max, v)); }
  function snap(v){ return state.settings.snapToGrid ? Math.round(v / GRID) * GRID : v; }
  function escapeHtml(str){ return String(str ?? '').replace(/[&<>"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch])); }


  function componentName(componentId){
    const c = findComponent(componentId);
    return c ? c.name : 'Missing component';
  }
  function findComponent(componentId){ return calculations.components(state.components).get(componentId); }
  function findFlow(flowId){ return calculations.flows(state.messageFlows).get(flowId); }

  function playbackPreferences(){return scenarios.active(state).playback;}

  function orderedFlows(){
    return state.messageFlows.slice();
  }

  function execution(){ return calculations.execution(state.messageFlows); }
  function animationGroups(){ return execution().groups; }

  function selectedComponent(){ return state.ui.selectedComponentIds.length === 1 ? findComponent(state.ui.selectedComponentIds[0]) : null; }
  function selectedFlow(){ return state.ui.selectedFlowId ? findFlow(state.ui.selectedFlowId) : null; }


  function loopEnabled(){
    return state.ui.presentationMode && state.settings.animationMode==='auto' && state.settings.loopAnimation!==false;
  }

  function setAnimationModeUi(mode){
    const auto=mode==='auto',label=auto?'Auto':'Manual';
    const button=els.playbackMode,loop=els.loopAnimation;
    if(button.dataset.mode!==mode){
      button.dataset.mode=mode;
      button.innerHTML=icon(auto?'automatic':'manual')+'<span>'+label+'</span>';
      const action=auto?'Switch to Manual':'Switch to Auto';
      button.setAttribute('aria-label',label+' playback. '+action);
      button.title=auto?'Auto plays messages continuously. '+action:'Manual plays one message or group at a time. '+action;
    }
    loop.hidden=!state.ui.presentationMode;
    loop.disabled=!auto;
    loop.setAttribute('aria-pressed',String(loopEnabled()));
    const target=playback.range?'the selected range':'the flow';
    loop.title=!auto?'Switch to Auto to loop playback':loopEnabled()?'Stop repeating '+target:'Repeat '+target;
  }

  function resizeFlowPanelFromPointer(e){
    const rect = els.main.getBoundingClientRect();
    const presentation = state.ui.presentationMode;
    const field = presentation ? 'presentationPanelWidth' : 'flowPanelWidth';
    const width = clamp(rect.right - e.clientX, presentation ? 240 : 280, Math.min(presentation ? 480 : 620, rect.width * (presentation ? .44 : .62)));
    state.settings[field] = Math.round(width);
    document.documentElement.style.setProperty(presentation ? '--presentation-side-w' : '--side-w', `${state.settings[field]}px`);
    queuePresentationFit();
  }

  function startFlowPanelResize(e){
    if(!els.sidePanelResizeHandle || !(state.ui.presentationMode ? state.settings.presentationPanelOpen : state.settings.flowPanelOpen)) return;
    e.preventDefault();
    els.sidePanelResizeHandle.setPointerCapture?.(e.pointerId);
    els.sidePanelResizeHandle.closest('.sidePanel')?.classList.add('resizing');
    resizeFlowPanelFromPointer(e);
    const move = (ev) => resizeFlowPanelFromPointer(ev);
    const up = () => {
      els.sidePanelResizeHandle.closest('.sidePanel')?.classList.remove('resizing');
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      saveLocal(true);
      renderAll();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up, { once:true });
  }

  function renderAll(){
    renderToolbarState();
    renderCanvas();
    renderFlowPanel();
    renderProperties(); associateLabels(els.propertiesPanel);
    renderImagePanels();
    renderFlowEditorIfOpen();
    updateStatus();
  }

  function renderToolbarState(){
    renderSidebarTabs();
    document.body.dataset.diagramTheme = state.settings.diagramTheme;
    $('diagramTheme').value = state.settings.diagramTheme;
    $('diagramPalette').value = state.settings.diagramPalette;
    $('diagramPalette').disabled = state.settings.diagramTheme !== 'soft';
    if(state.ui.presentationMode) library?.close();
    const tools=$('selectionTools');
    tools.hidden=state.ui.selectedComponentIds.length<2 || !!placement || !!connectSourceId || state.ui.presentationMode || animation.running;
    if(tools.hidden)tools.open=false;
    if(tools.open)renderLayoutMenu();

    renderHistory();
    $('cutBtn').disabled = !state.ui.selectedComponentIds.length;
    $('copyBtn').disabled = !state.ui.selectedComponentIds.length;
    $('duplicateBtn').disabled = !canEditSelection();
    $('pasteBtn').disabled = !clipboard?.components?.length;
    $('deleteBtn').disabled = !state.ui.selectedComponentIds.length && !state.ui.selectedFlowId;
    if(document.activeElement !== $('diagramName')) $('diagramName').value = (state.settings.diagramFileName || 'Untitled diagram').replace(/\.json$/i, '');
    document.body.classList.toggle('presentation', state.ui.presentationMode);
    document.body.classList.toggle('focusFlow', !state.ui.presentationMode && !animation.running && !!state.ui.selectedFlowId && state.settings.focusSelectedFlow === true);
    $('focusFlowBtn').setAttribute('aria-pressed', String(state.settings.focusSelectedFlow === true));
    $('focusFlowBtn').classList.toggle('active', state.settings.focusSelectedFlow === true);
    document.body.classList.toggle('hideInactiveConnections', state.ui.presentationMode && !focusSettings().inactive);
    document.body.classList.toggle('panelClosed', state.ui.presentationMode && !state.settings.presentationPanelOpen);
    document.body.classList.toggle('flowPanelClosed', !state.ui.presentationMode && !state.settings.flowPanelOpen);
    els.canvasWrap.classList.toggle('plain', state.ui.presentationMode || !state.settings.showGrid);
    els.selectModeBtn.classList.toggle('active', state.settings.activeCanvasMode === 'select' && !placement);
    els.panModeBtn.classList.toggle('active', state.settings.activeCanvasMode === 'pan');
    els.gridBtn.classList.toggle('active', state.settings.showGrid);
    els.snapBtn.classList.toggle('active', state.settings.snapToGrid);
    els.gridBtn.setAttribute('aria-pressed', String(state.settings.showGrid));
    els.snapBtn.setAttribute('aria-pressed', String(state.settings.snapToGrid));
    els.smartGuidesBtn.setAttribute('aria-pressed',String(state.settings.smartGuides));
    $('connectBtn').classList.toggle('active', state.settings.activeCanvasMode === 'connect');
    els.zoomDisplay.textContent = `${Math.round(state.settings.zoom * 100)}%`;
    const panelWidth = clamp(Number(state.settings.flowPanelWidth) || 390, 280, 620);
    state.settings.flowPanelWidth = panelWidth;
    document.documentElement.style.setProperty('--side-w', `${panelWidth}px`);
    document.documentElement.style.setProperty('--presentation-side-w', `${state.settings.presentationPanelWidth}px`);
    renderPresentationControls();
    const presentationBtn = $('presentationBtn');
    if(presentationBtn){
      const presentationLabel = state.ui.presentationMode ? 'Close presentation mode' : 'Start presentation mode';
      presentationBtn.title = presentationLabel;
      presentationBtn.setAttribute('aria-label', presentationLabel);
      const label = presentationBtn.querySelector('.label');
      if(label) label.textContent = state.ui.presentationMode ? 'Exit' : 'Present';
      presentationBtn.querySelector('[data-icon]').innerHTML = icon(state.ui.presentationMode ? 'close' : 'screen');
    }
    document.querySelectorAll('.shapeTool').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.shape === placement?.shape);
      btn.setAttribute('aria-pressed', String(btn.dataset.shape === placement?.shape));
    });
    if(els.connectionStyleSelect) els.connectionStyleSelect.value = selectedFlow()?.connectionStyle || state.settings.defaultConnectionStyle;
    setAnimationModeUi(state.settings.animationMode);
    const isAutoMode = state.settings.animationMode === 'auto';
    const startButton = $('startBtn');
    const checkpoint=animation.phase==='checkpoint';
    const startLabel = animation.atEnd ? 'Replay' : checkpoint ? 'Continue playback' : animation.manualWaiting ? 'Play next message' : !animation.running ? 'Start animation' : animation.paused ? 'Resume animation' : 'Pause animation';
    startButton.innerHTML = icon(animation.running && !animation.paused && !animation.manualWaiting ? 'pause' : 'play');
    startButton.title = startLabel;
    startButton.setAttribute('aria-label', startLabel);
    const groups = animationGroups();
    const messageIndex = currentMessageIndex();
    const limits=playback.range ? playback.bounds(playback.timeline || durationEstimates().timeline(processingPhaseEnabled())) : {first:0,last:groups.length-1};
    $('prevMessageBtn').disabled = messageIndex <= limits.first;
    const readyToPlay = !isAutoMode && ['ready','stopped'].includes(animation.phase);
    $('nextMessageBtn').disabled = !groups.length || manualMessageBusy() || (!checkpoint && !readyToPlay && messageIndex >= limits.last);
    $('nextMessageBtn').title = manualMessageBusy() ? 'Wait for this message to finish, or resume playback' : readyToPlay ? 'Play this message (Right arrow)' : 'Next message (Right arrow)';
    $('showTokenMessageInPresentation').checked=state.settings.showTokenMessageInPresentation;
    $('showScenarioNameInPresentation').checked=state.settings.showScenarioNameInPresentation;
    $('showProcessingActionInPresentation').checked=playbackPreferences().showProcessingActionInPresentation;
    focusControls.render(state.settings,reducedMotion.matches);
    startButton.disabled = !groups.length;
    $('stopBtn').disabled = !animation.running && animation.index < 0;
    els.speedSelect.value=String(playbackPreferences().playbackRate);
    els.sideTitle.textContent = state.ui.presentationMode ? 'Presentation' : 'Flow Steps';
    const panelOpen = state.ui.presentationMode ? state.settings.presentationPanelOpen : state.settings.flowPanelOpen;
    els.closePanelBtn.innerHTML = icon(panelOpen ? 'next' : 'previous');
    els.closePanelBtn.classList.toggle('expanded', panelOpen);
    els.closePanelBtn.classList.toggle('collapsed', !panelOpen);
    els.closePanelBtn.setAttribute('aria-label', panelOpen ? 'Collapse panel' : 'Expand panel');
    els.closePanelBtn.title = state.ui.presentationMode
      ? (panelOpen ? 'Close presentation panel' : 'Open presentation panel')
      : (panelOpen ? 'Collapse flow panel' : 'Expand flow panel');
    els.closePanelBtn.style.visibility = 'visible';
  }

  function renderSidebarTabs(){
    for(const tab of ['flow', 'properties']){
      const active = sidebarTab === tab;
      $(tab + 'Tab').setAttribute('aria-selected', String(active));
      $(tab + 'Tab').tabIndex = active ? 0 : -1;
      $(tab + 'Pane').hidden = state.ui.presentationMode || !active;
    }
    $('flowCount').textContent = state.messageFlows.length;
  }

  function setSidebarTab(tab){
    sidebarTab = tab;
    renderSidebarTabs();
  }

  function renderCanvas(){
    const components = calculations.components(state.components);
    elements.sync(state.components,components);
    // Attached UML ports must be synchronized before checking route geometry.
    const flows = state.messageFlows;
    connectionPaths = calculations.connections(flows,components);
    const {settings,ui}=state;
    const editing=!ui.presentationMode && !animation.running;
    updateCamera();
    renderer.viewport(settings,ui.presentationMode,!ui.presentationMode && !state.components.length && !placement,cursorForMode());
    const group=activeGroup(),active=animation.processingFlows || group?.flows || [];
    const focus=ui.presentationMode && settings.presentationFocus ?
      focusModel.scene(focusSettings(),components,flows,group?.flows || [],animation.completed,animation.phase==='completed'):null;
    const paths=animation.running ? playbackPaths(group?.flows || []) : null;
    const processing=animation.running && animation.phase==='processing' && processingPhaseEnabled();
    const frameItems=editing && ui.selectedComponentIds.length>1 && !placement && !connectSourceId &&
      settings.activeCanvasMode==='select' && drag?.type!=='selectBox' ? drag?.layoutItems || layoutItems() : [];
    renderer.drawConnections({flows,geometry:connectionPaths,paths,active:new Set(group?.ids),
      completed:animation.completed,editing,selected:ui.selectedFlowId,focus});
    renderer.drawComponents({items:state.components,byId:components,settings,ui,selectedFlow:selectedFlow(),
      animation,active,processing,focus,sizeAnchor:frameItems.length>1?frameItems[0].id:null,
      placing:!!placement,connecting:connectSourceId,pendingPort:connectSourcePortId,preview:!!drag?.preview});
    const fontSize = Math.max(15, Math.min(22, 13/settings.zoom));
    const layout=editing ? calculations.labels(flows,state.components,connectionPaths,fontSize) : null;
    labelPlacements=layout?.placements || new Map();
    renderer.drawLabels(layout,calculations.flows(flows),ui.selectedFlowId);
    playbackRenderer.render({flows:group?.flows || [],paths,scale:presentationLabelScale(),components:state.components,
      byId:components,animation,reduced:reducedMotion.matches,processing,
      showNames:!ui.presentationMode || settings.showTokenMessageInPresentation});
    if(els.overlayLayer.firstChild)els.overlayLayer.replaceChildren();

    const flow=editing ? selectedFlow() : null;
    const frame=frameItems.length ? selectionLayout.bounds(frameItems) : null;
    renderer.drawSelection([flow?.id,flow && connectionPath(flow),flow?.hiddenInDrawingMode,
      drag?.type==='endpoint',drag?.type==='bend',frame?.x,frame?.y,frame?.width,frame?.height,frame && settings.zoom],()=>{
      if(flow){
        renderSelectedFlowEndpointHandles();
        renderSelectedFlowBendHandle();
      }
      if(frame)renderSelectionFrame(frame);
    });
    renderEndpointDragPreview();
    renderConnectionDraftPreview();
    renderConnectedPreview();
    renderPlacementPreview();
    if(drag?.type === 'selectBox') renderSelectionBox();

    renderNameMessageAction();
    renderSelectionTools();
    if(drag?.guides?.length && !state.ui.presentationMode && !animation.running){
      globalThis.MessageFlowGuideOverlay.draw(els.overlayLayer,svgEl,drag.guides,state.settings,state.components,labelPlacements);
    }
  }

  function cursorForMode(){
    if(drag?.type === 'pan') return 'grabbing';
    if(state.ui.presentationMode) return 'grab';
    if(drag?.copyDrag) return 'copy';
    if(placement) return 'crosshair';
    if(state.settings.activeCanvasMode === 'pan') return 'grab';
    if(state.settings.activeCanvasMode === 'connect') return connectSourceId ? 'crosshair' : 'cell';
    return 'default';
  }

  function componentShapeEl(c){
    const common = { class: classNames('componentShape', c.shape === 'package' && 'packageShape'), fill: c.fillColor || '#ffffff', 'fill-opacity':c.fillOpacity ?? (c.shape==='package'?.38:1), stroke: c.borderStyle==='none'?'none':(c.borderColor || '#334155'), 'stroke-width': c.borderWidth ?? 2, 'stroke-opacity':c.borderOpacity ?? 1, 'stroke-dasharray':dashPattern(c.borderStyle,c.borderWidth ?? 2) };
    const uml = globalThis.MessageFlowUml.render(c,common,svgEl);
    if(uml) return uml;
    switch(c.shape){
      case 'rectangle': return svgEl('rect', { ...common, x:c.x, y:c.y, width:c.width, height:c.height, rx:3, ry:3 });
      case 'ellipse': return svgEl('ellipse', { ...common, cx:c.x+c.width/2, cy:c.y+c.height/2, rx:c.width/2, ry:c.height/2 });
      case 'diamond': return svgEl('polygon', { ...common, points:`${c.x+c.width/2},${c.y} ${c.x+c.width},${c.y+c.height/2} ${c.x+c.width/2},${c.y+c.height} ${c.x},${c.y+c.height/2}` });
      case 'hexagon': {
        const p = `${c.x+c.width*.22},${c.y} ${c.x+c.width*.78},${c.y} ${c.x+c.width},${c.y+c.height/2} ${c.x+c.width*.78},${c.y+c.height} ${c.x+c.width*.22},${c.y+c.height} ${c.x},${c.y+c.height/2}`;
        return svgEl('polygon', { ...common, points:p });
      }
      case 'triangle':
        return svgEl('polygon', { ...common, points:`${c.x+c.width/2},${c.y} ${c.x+c.width},${c.y+c.height} ${c.x},${c.y+c.height}` });
      case 'pentagon':
        return svgEl('polygon', { ...common, points:`${c.x+c.width/2},${c.y} ${c.x+c.width},${c.y+c.height*.38} ${c.x+c.width*.82},${c.y+c.height} ${c.x+c.width*.18},${c.y+c.height} ${c.x},${c.y+c.height*.38}` });
      case 'trapezoid':
        return svgEl('polygon', { ...common, points:`${c.x+c.width*.22},${c.y} ${c.x+c.width*.78},${c.y} ${c.x+c.width},${c.y+c.height} ${c.x},${c.y+c.height}` });
      case 'parallelogram':
        return svgEl('polygon', { ...common, points:`${c.x+c.width*.22},${c.y} ${c.x+c.width},${c.y} ${c.x+c.width*.78},${c.y+c.height} ${c.x},${c.y+c.height}` });
      case 'text':
        return svgEl('rect', { ...common, class:'componentShape textItemShape', x:c.x, y:c.y, width:c.width, height:c.height, rx:6, ry:6, fill:c.fillColor || 'transparent', stroke:c.borderStyle==='none'?'none':(c.borderColor || 'transparent'), 'stroke-width':c.borderWidth ?? 0 });
      case 'queue': {
        const g = svgEl('g', {});
        const offset = Math.min(12, c.width*.08);
        g.appendChild(svgEl('rect', { ...common, x:c.x+offset, y:c.y, width:c.width-offset, height:c.height, rx:14, ry:14 }));
        g.appendChild(svgEl('path', { d:`M${c.x+offset*.35},${c.y+c.height*.22} L${c.x+offset},${c.y+c.height*.22} M${c.x+offset*.35},${c.y+c.height*.5} L${c.x+offset},${c.y+c.height*.5} M${c.x+offset*.35},${c.y+c.height*.78} L${c.x+offset},${c.y+c.height*.78}`, ...common, fill:'none', 'stroke-linecap':'round' }));
        return g;
      }
      case 'note': {
        const fold = Math.min(24, c.width*.22, c.height*.28);
        const d = `M${c.x},${c.y} L${c.x+c.width-fold},${c.y} L${c.x+c.width},${c.y+fold} L${c.x+c.width},${c.y+c.height} L${c.x},${c.y+c.height} Z M${c.x+c.width-fold},${c.y} L${c.x+c.width-fold},${c.y+fold} L${c.x+c.width},${c.y+fold}`;
        return svgEl('path', { ...common, d });
      }
      case 'cloud': {
        const x=c.x, y=c.y, w=c.width, h=c.height;
        const d = `M${x+w*.22},${y+h*.78} C${x+w*.04},${y+h*.78} ${x+w*.02},${y+h*.52} ${x+w*.18},${y+h*.47} C${x+w*.17},${y+h*.28} ${x+w*.38},${y+h*.20} ${x+w*.50},${y+h*.32} C${x+w*.58},${y+h*.10} ${x+w*.86},${y+h*.23} ${x+w*.82},${y+h*.48} C${x+w*.98},${y+h*.48} ${x+w*.99},${y+h*.78} ${x+w*.78},${y+h*.78} Z`;
        return svgEl('path', { ...common, d });
      }
      case 'cylinder': {
        const h = Math.min(22, c.height * .22);
        const d = `M${c.x},${c.y+h/2} C${c.x},${c.y-h/6} ${c.x+c.width},${c.y-h/6} ${c.x+c.width},${c.y+h/2} L${c.x+c.width},${c.y+c.height-h/2} C${c.x+c.width},${c.y+c.height+h/6} ${c.x},${c.y+c.height+h/6} ${c.x},${c.y+c.height-h/2} Z M${c.x},${c.y+h/2} C${c.x},${c.y+h*1.22} ${c.x+c.width},${c.y+h*1.22} ${c.x+c.width},${c.y+h/2}`;
        return svgEl('path', { ...common, d });
      }
      case 'document': {
        const fold = Math.min(22, c.width*.18, c.height*.25);
        const wave = Math.min(10, c.height*.12);
        const d = `M${c.x},${c.y} L${c.x+c.width-fold},${c.y} L${c.x+c.width},${c.y+fold} L${c.x+c.width},${c.y+c.height-wave} Q${c.x+c.width*.75},${c.y+c.height+wave} ${c.x+c.width*.5},${c.y+c.height-wave/2} Q${c.x+c.width*.25},${c.y+c.height-wave*1.7} ${c.x},${c.y+c.height-wave/2} Z M${c.x+c.width-fold},${c.y} L${c.x+c.width-fold},${c.y+fold} L${c.x+c.width},${c.y+fold}`;
        return svgEl('path', { ...common, d });
      }
      case 'actor': {
        const cx = c.x + c.width/2, top = c.y + 8;
        const headR = Math.min(c.width, c.height) * .14;
        const bodyTop = top + headR*2 + 3;
        const bodyBottom = c.y + c.height - 12;
        const armY = bodyTop + (bodyBottom-bodyTop)*.25;
        const legY = bodyBottom;
        const d = `M${cx},${bodyTop} L${cx},${bodyBottom-22} M${c.x+12},${armY} L${c.x+c.width-12},${armY} M${cx},${bodyBottom-22} L${c.x+18},${legY} M${cx},${bodyBottom-22} L${c.x+c.width-18},${legY}`;
        const group = svgEl('g', {});
        group.appendChild(svgEl('rect', { ...common, x:c.x, y:c.y, width:c.width, height:c.height, rx:18, ry:18, opacity:.18 }));
        group.appendChild(svgEl('circle', { ...common, cx, cy: top+headR, r:headR, fill:'none' }));
        group.appendChild(svgEl('path', { ...common, d, fill:'none', 'stroke-linecap':'round' }));
        return group;
      }
      case 'roundedRectangle':
      default: return svgEl('rect', { ...common, x:c.x, y:c.y, width:c.width, height:c.height, rx:state.settings.diagramTheme === 'soft' ? 12 : 6, ry:state.settings.diagramTheme === 'soft' ? 12 : 6 });
    }
  }

  function attachmentAt(point,shape){
    return state.components.filter(c=>elements.canOwn(c,shape)).map(owner=>{
      const a=elements.boundary(owner,point),inside=point.x>=owner.x && point.x<=owner.x+owner.width && point.y>=owner.y && point.y<=owner.y+owner.height;
      return {ownerId:owner.id,attachment:{side:a.side,ratio:a.ratio},distance:Math.hypot(point.x-a.point.x,point.y-a.point.y),inside,port:owner.shape==='umlPort'};
    }).filter(a=>a.inside || a.distance<=32/state.settings.zoom).sort((a,b)=>Number(b.port)-Number(a.port) || a.distance-b.distance).map(({ownerId,attachment})=>({ownerId,attachment}))[0] || null;
  }

  function remapAttachments(copies,idMap,spacing){
    for(const c of copies){
      if(idMap.has(c.ownerId)) c.ownerId=idMap.get(c.ownerId);
      else if(c.ownerId){
        const ratio=c.attachment.ratio;
        const step=spacing?.get(c.id) || (ratio>.88?-.12:.12);
        c.attachment.ratio=clamp(ratio+step,0,1);
      }
      if(idMap.has(c.annotatedElementId)) c.annotatedElementId=idMap.get(c.annotatedElementId);
      else if(c.annotatedElementId && !findComponent(c.annotatedElementId)) delete c.annotatedElementId;
    }
  }

  function applyDiagramTheme(theme,palette){
    state.settings.diagramTheme=theme;state.settings.diagramPalette=palette;
    state.components.forEach(resetComponentAppearance);
    documents.allSteps(state).forEach(f=>f.style={...f.style,color:theme==='monochrome'?'#525252':'#64748b',textColor:theme==='monochrome'?'#181818':'#202b3c',thickness:1.7,lineStyle:'solid',opacity:1,textOpacity:1});
    pushHistory('change diagram theme');renderAll();showToast('Diagram style applied');
  }

  function elementProperties(c){
    if(elements.attached(c.shape)) return `<p class="propertyHint">Attached to its owner. Drag along the boundary to reposition.</p><div class="formRow"><label>Owner</label><select id="propOwner">${state.components.filter(o=>elements.canOwn(o,c.shape)&&o.id!==c.id).map(o=>`<option value="${escapeHtml(o.id)}" ${o.id===c.ownerId?'selected':''}>${escapeHtml(o.name)}</option>`).join('')}</select></div><div class="formRow"><label>Side</label><select id="propAttachmentSide">${['top','right','bottom','left'].map(side=>`<option ${c.attachment.side===side?'selected':''}>${side}</option>`).join('')}</select></div><div class="formRow"><label>Position (%)</label><input id="propAttachmentRatio" type="number" min="0" max="100" value="${Math.round(c.attachment.ratio*100)}"></div>`;
    const annotation=c.shape==='umlComment' ? `<div class="formRow"><label>Annotates</label><select id="propAnnotation"><option value="">No link</option>${state.components.filter(o=>o.id!==c.id).map(o=>`<option value="${escapeHtml(o.id)}" ${c.annotatedElementId===o.id?'selected':''}>${escapeHtml(o.name)}</option>`).join('')}</select></div>` : '';
    const kind=c.shape==='umlNode' ? `<div class="formRow"><label>Node kind</label><select id="propNodeKind">${[['node','Node'],['device','Device'],['executionEnvironment','Execution environment']].map(([id,label])=>`<option value="${id}" ${(c.nodeKind||'node')===id?'selected':''}>${label}</option>`).join('')}</select></div>` : '';
    return kind+`<div class="formRow"><label>Stereotype (optional)</label><input id="propStereotype" value="${escapeHtml(c.stereotype||'')}" placeholder="e.g. service"></div><div class="formRow"><label>Details (optional)</label><textarea id="propDetails" rows="3" placeholder="A short description">${escapeHtml(c.details||'')}</textarea></div>`+annotation;
  }

  function textPlacement(c,padding=16){
    const align=c.textAlign || 'center';
    return {anchor:align==='left'?'start':align==='right'?'end':'middle',x:align==='left'?c.x+padding:align==='right'?c.x+c.width-padding:c.x+c.width/2};
  }

  function elementText(c){
    const g=svgEl('g',{}),{textColor:color,fontSize:size,fontWeight:weight}=componentAppearance(c);
    function text(value,x,y,font=size,anchor='middle',bold=weight){
      const t=svgEl('text',{class:'elementText',x,y,fill:color,'fill-opacity':c.textOpacity ?? 1,'text-anchor':anchor,'dominant-baseline':'middle'});
      t.style.fontSize=font+'px';t.style.fontWeight=bold;t.textContent=value;g.appendChild(t);
    }
    if(elements.attached(c.shape)){
      const side=c.attachment?.side || 'right',cx=c.x+c.width/2,cy=c.y+c.height/2;
      const x=c.shape==='umlPort' ? cx+(side==='left'?-14:side==='right'?14:0):cx;
      const y=c.shape==='umlPort' && ['left','right'].includes(side)?cy-15:cy+(side==='top'?-25:29);
      text(c.name,x,y,size,c.textAlign?textPlacement(c).anchor:c.shape==='umlPort'&&side==='left'?'end':c.shape==='umlPort'&&side==='right'?'start':'middle',weight);return g;
    }
    if(c.shape==='package'){
      const width=Math.min(c.width-20,Math.max(100,c.width*.48)),font=size,align=c.textAlign || 'left';
      text(wrapMeasured(c.name,width-20,font,1)[0],c.x+(align==='left'?12:align==='right'?width-12:width/2),c.y+14,font,align==='left'?'start':align==='right'?'end':'middle');return g;
    }
    const kind=c.shape==='umlNode' && c.nodeKind && c.nodeKind!=='node' ? c.nodeKind : '';
    const type=kind || c.stereotype || (c.shape==='umlComponent'?'component':c.shape==='umlArtifact'?'artifact':'');
    const top=c.y+(c.shape==='umlNode'?24:12),width=Math.max(40,c.width-(['umlComponent','umlArtifact'].includes(c.shape)?76:40));
    const pos=textPlacement(c,20);if(['umlComponent','umlArtifact'].includes(c.shape)&&c.textAlign==='right')pos.x-=36;
    if(c.shape==='umlNode' && (!c.textAlign||c.textAlign==='center'))pos.x-=8;
    const metaSize=size*11/14,detailSize=size*12/14,detailLineHeight=detailSize+4;
    let y=type?top+metaSize:top+size/2+4;
    if(type){text('«'+wrapMeasured(type,width,metaSize,1)[0]+'»',pos.x,y,metaSize,pos.anchor,500);y+=size/2+metaSize+5;}
    if(kind&&c.stereotype){text('«'+wrapMeasured(c.stereotype,width,metaSize,1)[0]+'»',pos.x,y,metaSize,pos.anchor,500);y+=metaSize+7;}
    const lineHeight=size+4,lines=wrapMeasured(c.name,width,size,Math.max(1,Math.min(2,Math.floor((c.y+c.height-y-8)/lineHeight))));
    for(const line of lines){text(line,pos.x,y,size,pos.anchor);y+=lineHeight;}
    if(c.details){y+=6;for(const line of wrapMeasured(c.details,c.width-40,detailSize,Math.max(0,Math.floor((c.y+c.height-y-8)/detailLineHeight)))){text(line,pos.x,y,detailSize,pos.anchor,400);y+=detailLineHeight;}}
    return g;
  }

  function componentTextEl(c){
    if(c.shape.startsWith('uml') || elements.attached(c.shape) || c.shape === 'package' || c.stereotype || c.details) return elementText(c);
    const size=componentAppearance(c).fontSize,lineHeight=size+4,pos=textPlacement(c);
    const maxLines=Math.max(1,Math.floor((c.height-24)/lineHeight));
    const text=svgEl('text',{class:classNames('componentText',c.shape==='text'&&'textItemText'),x:pos.x,y:c.y+c.height/2,fill:c.textColor||'#0f172a','fill-opacity':c.textOpacity ?? 1,'data-id':c.id});
    text.style.fontSize=size+'px';text.style.fontWeight=c.fontWeight ?? 600;text.style.textAnchor=pos.anchor;
    const lines=wrapMeasured(c.name||'',Math.max(24,c.width-32),size,maxLines);
    lines.forEach((line,i)=>{const span=svgEl('tspan',{x:pos.x,dy:i===0?-(lines.length-1)*lineHeight/2:lineHeight});span.textContent=line||' ';text.appendChild(span);});
    return text;
  }

  function shouldShowPorts(componentId){
    if(connectedDraft)return false;
    if(['package','text','note','umlComment'].includes(findComponent(componentId)?.shape)) return false;
    if(state.ui.presentationMode) return false;
    if(drag?.type === 'endpoint') return true;
    // While creating a connection from a selected source port, keep all ports visible
    // so the user can choose a target port without activating a separate connect tool.
    if(connectSourceId) return true;
    if(state.settings.activeCanvasMode === 'connect') return true;
    if(precisePortsId===componentId && isSelectedComponent(componentId)) return true;
    const f = selectedFlow();
    return !!(f && (f.sourceComponentId === componentId || f.targetComponentId === componentId));
  }

  function renderPorts(g, c){
    for(const [portId] of portDefsForComponent(c)){
      const p = portPosition(c, portId);
      const pending = connectSourceId === c.id && connectSourcePortId === portId;
      g.appendChild(svgEl('circle', {
        class: classNames('componentPort', pending && 'sourcePortPending'),
        cx:p.x, cy:p.y, r:4.5,
        'data-id':c.id,
        'data-port':portId,
        tabindex:0, role:'button',
        'aria-label':`Connect ${c.name}: ${portLabel(portId, c)}`
      }));
    }
  }

  function portSelectHtml(field, selectedPortId, componentId=null){
    const component = componentId ? findComponent(componentId) : null;
    const defs = component ? portDefsForComponent(component) : genericPortDefs();
    const selectedDef = selectedPortId ? portDefById(component, selectedPortId) : null;
    const allDefs = selectedDef && !defs.some(([id]) => id === selectedPortId) ? [selectedDef, ...defs] : defs;
    const countInfo = component ? ` (${allDefs.length} available anchors)` : '';
    const options = [`<option value="">Auto / nearest port${countInfo}</option>`]
      .concat(allDefs.map(([id,label]) => `<option value="${id}" ${id===selectedPortId ? 'selected' : ''}>${escapeHtml(label)}</option>`));
    return `<select data-edit="${field}">${options.join('')}</select>`;
  }

  function renderSelectionFrame(frame){
    const unit=1/state.settings.zoom, padding=10*unit;
    const outer={x:frame.x-padding,y:frame.y-padding,width:frame.width+padding*2,height:frame.height+padding*2};
    const group=svgEl('g',{class:'selectionFrame','aria-hidden':'true'});
    group.appendChild(svgEl('rect',{class:'frameBorder',...outer,rx:3*unit}));
    renderResizeHandles(group,outer,10*unit);
    els.selectionLayer.appendChild(group);
  }

  function renderResizeHandles(g,c,size=8){
    const positions = {
      nw:[c.x,c.y], n:[c.x+c.width/2,c.y], ne:[c.x+c.width,c.y], e:[c.x+c.width,c.y+c.height/2], se:[c.x+c.width,c.y+c.height], s:[c.x+c.width/2,c.y+c.height], sw:[c.x,c.y+c.height], w:[c.x,c.y+c.height/2]
    };
    for(const [handle, [x,y]] of Object.entries(positions)){
      g.appendChild(svgEl('rect',{class:'resizeHandle','data-id':c.id,'data-handle':handle,
        x:x-size/2,y:y-size/2,width:size,height:size,rx:size/4}));

    }
  }

  function wrapMeasured(value, width, fontSize, maxLines=2){
    if(maxLines <= 0) return [];
    textMeasure.font = `600 ${fontSize}px Segoe UI, Arial, sans-serif`;
    const lines = [];
    for(const paragraph of String(value).split('\n')){
      let line = '';
      for(const word of paragraph.split(/\s+/)){
        const combined = line ? `${line} ${word}` : word;
        if(textMeasure.measureText(combined).width <= width){ line = combined; continue; }
        if(line) lines.push(line);
        line = '';
        for(const char of word){
          if(textMeasure.measureText(line+char).width > width && line){ lines.push(line); line = ''; }
          line += char;
        }
      }
      lines.push(line || ' ');
    }
    const shown = lines.slice(0,maxLines);
    if(lines.length > maxLines){
      let last = shown.at(-1).trimEnd();
      while(last && textMeasure.measureText(last+'…').width > width) last = last.slice(0,-1);
      shown[shown.length-1] = last+'…';
    }
    return shown;
  }

  function measureLabel(text,fontSize){
    const lines = wrapMeasured(text, 200, fontSize, 2);
    const width = Math.max(90, ...lines.map(line => textMeasure.measureText(line).width + 48));
    return {lines,width,height:lines.length*(fontSize+4)+16};
  }

  function renderSelectedFlowEndpointHandles(){
    if(state.ui.presentationMode || animation.running || drag?.type === 'endpoint') return;
    const flow = selectedFlow();
    if(!flow || flow.hiddenInDrawingMode) return;
    const source = findComponent(flow.sourceComponentId);
    const target = findComponent(flow.targetComponentId);
    if(!source || !target) return;
    const pathData = connectionPath(flow);
    const sourceHandle = svgEl('circle', {
      class:'flowEndpointHandle sourceEndpoint',
      cx:pathData.sourcePoint.x, cy:pathData.sourcePoint.y, r:7,
      'data-flow-id':flow.id,
      'data-end':'source',
      'aria-label':'Drag source connection point'
    });
    sourceHandle.appendChild(svgEl('title', {}));
    sourceHandle.querySelector('title').textContent = 'Drag source connection point';
    const targetHandle = svgEl('circle', {
      class:'flowEndpointHandle targetEndpoint',
      cx:pathData.targetPoint.x, cy:pathData.targetPoint.y, r:7,
      'data-flow-id':flow.id,
      'data-end':'target',
      'aria-label':'Drag target connection point'
    });
    targetHandle.appendChild(svgEl('title', {}));
    targetHandle.querySelector('title').textContent = 'Drag target connection point';
    els.selectionLayer.append(sourceHandle,targetHandle);
  }

  function renderSelectedFlowBendHandle(){
    if(state.ui.presentationMode || animation.running || drag?.type === 'endpoint' || drag?.type === 'bend') return;
    const flow = selectedFlow();
    if(!flow || flow.hiddenInDrawingMode) return;
    const style = flow.connectionStyle || 'arc';
    if(style !== 'arc' && style !== 'angular') return;
    const pathData = connectionPath(flow);
    if(!pathData.controlPoint) return;
    els.selectionLayer.appendChild(svgEl('path', {
      class:'flowBendGuide',
      d:`M${pathData.sourcePoint.x},${pathData.sourcePoint.y} L${pathData.controlPoint.x},${pathData.controlPoint.y} L${pathData.targetPoint.x},${pathData.targetPoint.y}`
    }));
    const handle = svgEl('circle', {
      class:'flowBendHandle',
      cx:pathData.controlPoint.x, cy:pathData.controlPoint.y, r:7,
      'data-flow-id':flow.id,
      'aria-label':'Drag connection curve or elbow angle'
    });
    handle.appendChild(svgEl('title', {}));
    handle.querySelector('title').textContent = style === 'angular' ? 'Drag to adjust elbow angle' : 'Drag to adjust curve angle';
    els.selectionLayer.appendChild(handle);
  }

  function renderEndpointDragPreview(){
    if(drag?.type !== 'endpoint') return;
    const flow = findFlow(drag.flowId);
    if(!flow) return;
    const pathData = connectionPath(flow);
    const current = drag.currentWorld || (drag.end === 'source' ? pathData.sourcePoint : pathData.targetPoint);
    const fixed = drag.end === 'source' ? pathData.targetPoint : pathData.sourcePoint;
    const d = drag.end === 'source'
      ? `M${current.x},${current.y} L${fixed.x},${fixed.y}`
      : `M${fixed.x},${fixed.y} L${current.x},${current.y}`;
    els.overlayLayer.appendChild(svgEl('path', { class:'endpointDragPreview', d, 'marker-end':'url(#arrowSelected)' }));
    els.overlayLayer.appendChild(svgEl('circle', { class:'endpointDragDot', cx:current.x, cy:current.y, r:7 }));
  }

  function renderConnectionDraftPreview(){
    if(state.ui.presentationMode || !connectSourceId || !connectChosenStyle || connectedDraft) return;
    const source = findComponent(connectSourceId);
    if(!source) return;
    if(!connectSourcePortId && !connectPreviewPoint)return;
    const sp = portPosition(source, connectSourcePortId || nearestPortId(source,connectPreviewPoint));
    const tp = connectPreviewPoint || defaultConnectionPreviewPoint(source, connectSourcePortId);
    let d = draftConnectionPath(connectChosenStyle, sp, tp);
    if(connectTarget){
      const target=findComponent(connectTarget.componentId);
      const preview={id:'connection-preview',sourceComponentId:source.id,targetComponentId:target.id,sourcePortId:connectSourcePortId,targetPortId:connectTarget.portId,connectionStyle:connectChosenStyle};
      const index=state.messageFlows.filter(f=>f.sourceComponentId===source.id && f.targetComponentId===target.id).length;
      d=buildConnectionPath(preview,source,target,index,index+1).d;
      els.overlayLayer.appendChild(svgEl('rect',{class:'connectionTargetOutline',x:target.x-4/state.settings.zoom,y:target.y-4/state.settings.zoom,width:target.width+8/state.settings.zoom,height:target.height+8/state.settings.zoom,rx:6/state.settings.zoom}));
    }
    els.overlayLayer.appendChild(svgEl('path', { class:'connectionDraftPreview', d, 'marker-end':'url(#arrowSelected)' }));
    els.overlayLayer.appendChild(svgEl('circle', { class:'connectionDraftDot', cx:tp.x, cy:tp.y, r:6 }));
  }

  function defaultConnectionPreviewPoint(source, portId){
    const sp = portPosition(source, portId || makePortId('right', 0.5));
    const side = (portDefById(source, portId)?.[2]) || 'right';
    const distance = Math.max(120, Math.min(220, Math.max(source.width, source.height) * .9));
    if(side === 'left') return { x:sp.x - distance, y:sp.y };
    if(side === 'top') return { x:sp.x, y:sp.y - distance };
    if(side === 'bottom') return { x:sp.x, y:sp.y + distance };
    return { x:sp.x + distance, y:sp.y };
  }

  function renderQuickConnect(group,component){
    const z=state.settings.zoom,rotation={right:0,bottom:90,left:180,top:270};
    for(const [side] of PORT_SIDES){
      const point=portPosition(component,makePortId(side,.5));
      point.x+=(side==='right'?24:side==='left'?-24:0)/z;point.y+=(side==='bottom'?24:side==='top'?-24:0)/z;
      const handle=svgEl('g',{class:'quickConnect','data-id':component.id,'data-side':side,role:'button',tabindex:0,
        'aria-label':`Add or connect ${component.name} ${side}`,transform:`translate(${point.x} ${point.y}) scale(${1/z})`});
      const title=svgEl('title');title.textContent='Drag to connect · click to add a component';handle.append(title);
      // The transparent bridge keeps hover active between the edge and arrow.
      // Precise ports and resize handles render above it and keep their own hits.
      handle.append(svgEl('rect',{x:-24,y:-16,width:40,height:32,fill:'transparent',transform:`rotate(${rotation[side]})`}),svgEl('circle',{r:11,class:'quickConnectFace'}),svgEl('path',{d:'M-4 0H4M0 -4L4 0L0 4',transform:`rotate(${rotation[side]})`}));
      group.append(handle);
    }
  }

  const progressView=globalThis.MessageFlowProgress.create($('presentationTimeline'));

  function playbackProgress(){
    const phase=animation.phase;
    if(phase==='transfer')return reducedMotion.matches ? .08 : animation.progress*.75;
    if(phase==='processing')return .8 + (reducedMotion.matches ? 0 : animation.progress*.2);
    if(phase==='checkpoint' || phase==='delay')return 1;
    return phase==='arrived' ? (processingPhaseEnabled() ? .8 : 1) : 0;
  }

  function renderPlaybackFrame(){
    if(updateCamera())renderer.viewport(state.settings,true,false,cursorForMode());
    playbackRenderer.frame(animation,presentationLabelScale());
    progressView.frame(playbackProgress());
    liveTimeline.frame();
  }

  function renderPlaybackProgress(){
    progressView.render({rows:flowPanel.rows(),groups:animationGroups(),animation,
      active:activeFlowIds(),progress:playbackProgress()});
  }

  function stepProgressHtml(){
    return '<span class="stepProgress" role="progressbar" aria-label="Not played" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></span>';
  }

  function stepCompletionHtml(){
    return `<span class="stepCompletion" title="Completed" aria-label="Completed" hidden>${icon('check')}</span>`;
  }

  function playbackPaths(flows){
    // Keep transfer lanes fixed while the camera is interpolating.
    const zoom=state.ui.presentationMode && presentationAutoFit && followCamera?.zoom(animation.index);
    const scale=presentationLabelScale(zoom || state.settings.zoom);
    const cache=pathCache;
    if(cache && cache.scale===scale && cache.flows===flows &&
      flows.every((flow,i)=>cache.geometry[i]===connectionPath(flow)))return cache.paths;
    const geometry=flows.map(connectionPath);
    const paths=transferLayout.routes(flows,scale,connectionPath);
    pathCache={scale,flows,geometry,paths};
    return paths;
  }

  function presentationLabelScale(zoom=state.settings.zoom){return state.ui.presentationMode?Math.max(1,14/(12*zoom)):1;}

  function tokenLabel(flow){
    const lines=wrapMeasured(flow.messageText || 'Message',190,13,2);
    return {lines,width:Math.max(90,...lines.map(line=>textMeasure.measureText(line).width+24))};
  }

  function processingItems(flows,scale=presentationLabelScale()){
    return flows.map(flow => {
      const target = findComponent(flow.targetComponentId);
      const width = Math.max(180, Math.min(280,target.width+60));
      const heading = flows.filter(f=>f.targetComponentId===target.id).length>1 ? wrapMeasured(flow.messageText || 'Message',width-24,11,1)[0] : '';
      const lines = wrapMeasured(flow.actionText || 'Processing…',width-24,12,4);
      return {id:flow.id,target,scale,width:width*scale,height:(24+lines.length*17+(heading?18:0))*scale,heading,lines,text:flow.actionText || 'Processing…'};
    });
  }

  function playbackViewport(){
    const rect=els.svg.getBoundingClientRect(),z=state.settings.zoom;
    const bottom=state.ui.presentationMode?12:90;
    return {x:(12-state.settings.panX)/z,y:(12-state.settings.panY)/z,width:(rect.width-24)/z,height:Math.max(0,rect.height-12-bottom)/z};
  }

  function renderSelectionBox(){
    const x = Math.min(drag.startWorld.x, drag.currentWorld.x);
    const y = Math.min(drag.startWorld.y, drag.currentWorld.y);
    const w = Math.abs(drag.startWorld.x - drag.currentWorld.x);
    const h = Math.abs(drag.startWorld.y - drag.currentWorld.y);
    els.overlayLayer.appendChild(svgEl('rect', { class:'selectionBox', x, y, width:w, height:h }));
  }

  function connectionPath(flow){ return connectionPaths.get(flow.id); }

  // A repeated copy of a package may overlap the source. Keep its membership
  // fixed until the selection changes so the source cannot be swept up again.
  function selectionMembers(ids=state.ui.selectedComponentIds){
    if(repeatCopy && ids.length===repeatCopy.ids.size && ids.every(id=>repeatCopy.ids.has(id))){
      return repeatCopy.ids;
    }
    return elements.descendants(ids,state.components,true);
  }

  function beginMove(ids,anchorId){
    return globalThis.MessageFlowSelectionMove.begin(state.components,documents.allSteps(state),ids,anchorId);
  }

  function changeScenario(action,details){
    const presenting=state.ui.presentationMode;
    if(flowEditorOriginalAll || drag || (presenting && action!=='switch'))return;
    const previous=state.activeScenarioId;
    const source=scenarios.active(state);
    const labels={timing:'change timing defaults',create:'create scenario',edit:source.name===details.name?'edit scenario':'rename scenario',
      duplicate:'duplicate scenario',delete:'delete scenario',copy:details.steps?.length>1?'copy simultaneous steps':'copy step'};
    if(action==='timing' && animation.running)stopAnimation(false);
    if(!scenarios.change(state,action,details,id))return;
    if(previous!==state.activeScenarioId){
      onFlowDragEnd();
      appearance?.close(true);
      resetConnectionDraft(false);
      clearSelection();
      state.ui.expandedFlowId=null;
      sidebarTab='flow';
      flowPanel.newDiagram();
      if(presenting && state.messageFlows.length)previewMessage(0);
      else stopAnimation(false);
      if(presenting){
        refitPresentation();
        els.svg.focus({preventScroll:true});
      }
    }
    if(action==='switch')saveLocal(true);
    else pushHistory(labels[action]);
    if(previous===state.activeScenarioId)renderAll();
    if(action==='copy'){
      const name=state.scenarios.find(s=>s.id===details.targetId).name;
      showToast('Copied '+(details.steps.length===1?'step':details.steps.length+' steps')+' to '+name);
    }
  }

  function durationEstimates(){
    return estimateTiming(execution().raw,playbackPreferences());
  }

  function renderDurations(){
    const plan=durationEstimates();
    stepTiming.render(flowPanel.rows(),plan);
    if(!flowEditorOriginalAll)liveTimeline.render(playback.timeline || plan.timeline(processingPhaseEnabled()),{
      scenario:state.activeScenarioId,
      playbackRate:playbackPreferences().playbackRate,
      index:currentMessageIndex()
    });
    const info=plan.byId.get(els.flowEditorBody.dataset.flowId);
    if(info)timingPreview?.update(info,playbackPreferences().timingDefaults);
  }

  function renderFlowPanel(){
    if(flowReorder?.active())return;
    const active=activeFlowIds();
    scenarioControls.render(execution().raw);
    flowPanel.render({
      canCopy:state.scenarios.length>1,
      components:state.components,groups:execution().raw,active,selected:state.ui.selectedFlowId,
      expanded:state.ui.expandedFlowId,
      canAdd:state.components.some(canConnect),
      item:(flow,options)=>flowItemHtml(flow,options,active.has(flow.id))
    });
    renderDurations();
  }

  function flowItemHtml(flow,{compact,partial},active){
    const selected=state.ui.selectedFlowId===flow.id,expanded=state.ui.expandedFlowId===flow.id;
    const route=`${componentName(flow.sourceComponentId)} → ${componentName(flow.targetComponentId)}`,n=escapeHtml(flow.sequenceNumber),hidden=!!flow.hiddenInDrawingMode;
    const timing=flow.sequenceNumber===1?'First message':flow.timing==='withPrevious'?'Together with previous':'After previous';
    const name=escapeHtml(flow.messageText || 'Message');
    const actions=`<div class="flowCardActions"><span class="stepDuration"></span>
      <button type="button" data-action="toggle-connector-visibility" aria-label="${hidden?'Show':'Hide'} connection for step ${n}" aria-pressed="${!hidden}" title="${hidden?'Show':'Hide'} while editing, playback is unchanged">${icon(hidden?'eyeOff':'eye')}</button>
      ${compact?'':`<button type="button" data-action="duplicate-flow" aria-label="Duplicate step ${n}" title="Duplicate step">${icon('copy')}</button>`}
      <button type="button" data-action="edit-flow" aria-label="Edit step ${n}" title="Edit step">${icon('pencil')}</button>
    </div>`;
    return `<div class="flowItem ${compact?'compactStep':''} ${selected?'selected':''} ${active?'activeAnim':''} ${hidden?'hiddenConnector':''}" data-flow-id="${escapeHtml(flow.id)}" data-timing="${flow.timing || 'afterPrevious'}">
      <div class="flowSummary" data-action="select-flow">
        <button class="flowDragHandle" data-action="drag-flow" type="button" title="${partial?'Clear search to reorder':'Drag to reorder or use Alt + ↑ / ↓'}" aria-label="Reorder step ${n}" ${partial?'disabled':''}>${icon('grip')}</button>
        <span class="seqBadge">${n}</span>
        <div class="flowTitle"><span class="flowName" title="${name}">${name}</span><span class="flowRoute" title="${escapeHtml(route)}">${escapeHtml(route)}</span></div>
        ${compact?actions+stepCompletionHtml():''}
        <button class="expandStep" data-action="toggle-details" aria-label="Details for step ${n}" aria-expanded="${expanded}" aria-controls="details-${escapeHtml(flow.id)}" title="Step overview">${icon(expanded?'up':'down')}</button>
      </div>
      ${compact?'':`<div class="flowCardFooter"><span class="flowTimingWrap">${stepCompletionHtml()}<span class="flowTiming">${timing}${hidden?' · Connection hidden':''}</span></span>${actions}</div>`}
      ${expanded?flowDetailsHtml(flow,partial,compact):''}${stepProgressHtml()}</div>`;
  }

  function flowDetailsHtml(flow,partial,compact){
    const first=state.messageFlows[0]?.id===flow.id,last=state.messageFlows.at(-1)?.id===flow.id;
    return `<div class="stepDetails" id="details-${escapeHtml(flow.id)}">
      <div class="stepReadout"><strong>Processing action</strong><p>${escapeHtml(flow.actionText||'No processing action')}</p>${flow.notes?`<strong>Notes</strong><p>${escapeHtml(flow.notes)}</p>`:''}</div>
      ${flow.processingImageDataUrl?`<img class="stepImage" src="${escapeHtml(flow.processingImageDataUrl)}" alt="Processing image for ${escapeHtml(flow.messageText)}">`:''}
      <div class="moveStepActions"><button data-action="move-up" ${first||partial?'disabled':''}>${icon('up')}Move up</button><button data-action="move-down" ${last||partial?'disabled':''}>${icon('down')}Move down</button></div>
      <div class="detailActions">
        ${compact?`<button data-action="duplicate-flow" aria-label="Duplicate step ${flow.sequenceNumber}">${icon('copy')}Duplicate step</button>`:''}
        ${state.scenarios.length>1?`<button data-action="copy-step">${icon('copy')}Copy to scenario…</button>`:''}
        <button data-action="start-here">${icon('play')}Play from here</button>
        <button data-action="reset-label" ${flow.labelOffset?'':'disabled'}>${icon('reset')}Reset label position</button>
        <button data-action="delete-flow" class="danger">${icon('trash')}Delete step</button>
      </div></div>`;
  }

  function flowEditorHtml(flow){
    const first=orderedFlows()[0]?.id===flow.id;
    return `<div data-flow-id="${escapeHtml(flow.id)}" class="flowEditorContent"><section class="flowEditorSection" aria-label="Message and processing details">
      <div class="formRow wide"><label>Message</label><input data-edit="messageText" type="text" value="${escapeHtml(flow.messageText||'')}" placeholder="Message name"></div>
      <div class="formRow"><label>Source</label>${componentSelectHtml('sourceComponentId',flow.sourceComponentId)}</div><div class="formRow"><label>Target</label>${componentSelectHtml('targetComponentId',flow.targetComponentId)}</div>
      <div class="formRow wide"><label>Timing</label><select data-edit="timing" ${first?'disabled':''}><option value="afterPrevious" ${flow.timing!=='withPrevious'?'selected':''}>${first?'First message':'After previous'}</option><option value="withPrevious" ${flow.timing==='withPrevious'?'selected':''}>With previous</option></select></div>
      <div class="formRow wide"><label>Processing action</label><textarea data-edit="actionText" rows="3" placeholder="What happens at the destination?">${escapeHtml(flow.actionText||'')}</textarea></div><div class="formRow wide"><label>Notes</label><textarea data-edit="notes" rows="2" placeholder="Optional context">${escapeHtml(flow.notes||'')}</textarea></div></section>
      ${stepTiming.editor(flow)}
      <details class="flowEditorAdvanced"><summary>Routing and step order</summary><section class="flowEditorSection" aria-label="Connection routing"><div class="formRow"><label>Source port</label>${portSelectHtml('sourcePortId',flow.sourcePortId||'',flow.sourceComponentId)}</div><div class="formRow"><label>Target port</label>${portSelectHtml('targetPortId',flow.targetPortId||'',flow.targetComponentId)}</div><div class="formRow"><label>Style</label><select data-edit="connectionStyle">${[['straight','Straight'],['arc','Curved'],['angular','Elbow']].map(([v,l])=>`<option value="${v}" ${flow.connectionStyle===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="formRow"><label>${orderLocked?'Order (search active)':'Order'}</label><div class="stepOrderSpinner"><button data-action="step-order-up" aria-label="Move step up" ${first||orderLocked?'disabled':''}>${icon('up')}</button><span data-step-order-display>${escapeHtml(flow.sequenceNumber)}</span><button data-action="step-order-down" aria-label="Move step down" ${orderLocked||orderedFlows().at(-1)?.id===flow.id?'disabled':''}>${icon('down')}</button></div></div></section></details>
      <details class="flowEditorAdvanced"><summary>Processing image${flow.processingImageDataUrl?' · Attached':''}</summary><section class="flowEditorSection flowEditorImageSection" aria-label="Processing image">${flow.processingImageDataUrl?`<img class="stepImage" src="${escapeHtml(flow.processingImageDataUrl)}" alt="Processing image">`:'<p class="propertyHint">Add an image to show while this step is processing.</p>'}<div class="detailActions"><button data-action="upload-image" type="button">Upload / replace image</button><button data-action="remove-image" type="button" ${flow.processingImageDataUrl?'':'disabled'}>Remove image</button></div></section></details></div>`;
  }

  function componentSelectHtml(field, selectedId){
    return `<select data-edit="${field}">${state.components.filter(c=>!insertionDraft || canConnect(c)).map(c => `<option value="${escapeHtml(c.id)}" ${c.id===selectedId ? 'selected' : ''}>${escapeHtml(c.name || 'Component')}</option>`).join('')}</select>`;
  }

  function dashPattern(style,width=1.5){return style==='dashed'?`${width*4} ${width*3}`:style==='dotted'?`${width} ${width*2}`:'none';}

  function resetComponentAppearance(comp){
    for(const key of ['fillOpacity','borderOpacity','textOpacity','borderStyle','fontSize','fontWeight','textAlign'])delete comp[key];
    Object.assign(comp,elements.style(state.settings.diagramTheme,state.settings.diagramPalette,comp.shape));
  }

  function selectedComponents(){
    return state.ui.selectedComponentIds.map(findComponent).filter(Boolean);
  }

  function renderSelectionTools(){
    if(drag || placement || connectSourceId || inlineEditor || flowEditorOriginalAll ||
       state.settings.activeCanvasMode!=='select' || state.ui.presentationMode || animation.running){
      return floatingToolbar.hide();
    }
    const flow=selectedFlow(),components=selectedComponents();
    if(!flow && !components.length)return floatingToolbar.hide();
    const kind=flow?'connection':components.length===1?'component':'multi';
    const {zoom,panX,panY}=state.settings;
    const screen=box=>({x:box.x*zoom+panX,y:box.y*zoom+panY,width:box.width*zoom,height:box.height*zoom});
    const obstacles=[],selected=new Set(state.ui.selectedComponentIds);
    for(const c of state.components){
      if(!selected.has(c.id) && c.shape!=='package')obstacles.push(screen(c));
    }
    for(const [id,box] of labelPlacements)if(flow?.id!==id)obstacles.push(screen(box));
    for(const el of els.selectionLayer.querySelectorAll('.flowBendHandle,.flowEndpointHandle')){
      obstacles.push(screen(el.getBBox()));
    }
    let anchor;
    if(flow){
      anchor=labelPlacements.get(flow.id);
      if(!anchor){
        // A step selected in the Flow panel may have its connector hidden.
        // Anchor its actions at the route without revealing the path or label.
        const path=connectionPath(flow);
        anchor={x:path.labelX,y:path.labelY,width:0,height:0};
      }
    }else anchor=selectionLayout.bounds(components);
    floatingToolbar.render({
      key:JSON.stringify([kind,flow?.id,flow?.hiddenInDrawingMode,flow?.sequenceNumber,components.map(c=>[c.id,c.shape])]),
      count:kind==='multi'?layoutItems().length:components.length,
      anchor:screen(anchor),obstacles,kind,connectable:canConnect(components[0]),step:flow?.sequenceNumber,
      hidden:flow?.hiddenInDrawingMode,labelMoved:!!flow?.labelOffset,painter,
      canPaste:copiedFormat?.kind===(flow?'connection':'component')
    });
  }

  function setPainter(mode){
    painter=mode;
    lastComponentClick=null;
    lastLabelClick=null;
    if(painter)els.canvasWrap.dataset.painter=copiedFormat.kind;
    else delete els.canvasWrap.dataset.painter;
    updateStatus();
    renderSelectionTools();
  }

  function copyFormat(mode=null){
    const format=formatting.copy(selectedComponent(),selectedFlow());
    if(!format)return showToast('Select one component or connection to copy its formatting.');
    floatingToolbar.close(true);
    copiedFormat=format;
    setPainter(mode);
    if(!mode)showToast('Formatting copied');
  }

  function pasteFormat(components,flow){
    floatingToolbar.close(true);
    if(!copiedFormat)return showToast('Copy formatting first.');
    const compatible=copiedFormat.kind==='connection'?!!flow:components.length>0;
    if(!compatible){
      showToast(copiedFormat.kind==='connection'?'Choose a connection to format.':'Choose a component to format.');
      return;
    }
    if(formatting.apply(copiedFormat,components,flow))pushHistory('paste formatting');
    else showToast('Formatting already matches');
    if(painter==='once'){
      setPainter(null);
      if(flow)selectFlow(flow.id);
      else if(components.length===1)selectComponent(components[0].id,false);
    }
    renderAll();
  }

  function toggleConnectorVisibility(flow){
    flow.hiddenInDrawingMode=!flow.hiddenInDrawingMode;
    selectFlow(flow.id);
    pushHistory(flow.hiddenInDrawingMode?'hide connector in drawing mode':'show connector in drawing mode');
    renderAll();
    showToast(flow.hiddenInDrawingMode?'Connector hidden in drawing mode':'Connector shown in drawing mode');
  }

  function selectionAction(action,value,clicks){
    const flow=selectedFlow(),component=selectedComponent();
    if(action==='paint'){
      if(clicks===2)copyFormat('repeat');
      else if(painter)setPainter(null);
      else copyFormat('once');
      return;
    }
    if(painter)setPainter(null);
    switch(action){
      case 'copyFormat': return copyFormat();
      case 'pasteFormat': return pasteFormat(selectedComponents(),flow);
      case 'layout': return arrangeSelection(value);
      case 'duplicate': return duplicateSelection();
      case 'delete': return deleteSelection();
      case 'front': return bringToFront();
      case 'back': return sendToBack();
      case 'rename': return renameComponent(component.id);
      case 'connect': return startConnectionFromSource(component.id);
      case 'edit': return openFlowEditor(flow.id);
      case 'resetLabel': return resetLabel(flow.id);
      case 'visibility': return toggleConnectorVisibility(flow);
      case 'thickness':
      case 'lineStyle': {
        const next=action==='thickness'?Number(value):value;
        if(connectionAppearance(flow)[action]===next)return;
        (flow.style ||= {})[action]=next;
        pushHistory(action==='thickness'?'change line width':'change line style');
        renderAll();
        break;
      }
    }
  }

  function setupAppearance(){
    appearance=globalThis.MessageFlowAppearance.create({panel:els.propertiesPanel,
      getTargets:(editing=false)=>{
        const flow=selectedFlow();
        if(flow){
          const created=editing && !flow.style;
          if(created)flow.style={};
          return [{model:flow.style || {},defaults:connectionAppearance(flow),
            discard(){if(created && !Object.keys(flow.style).length)delete flow.style;}}];
        }
        return selectedComponents().map(c=>({model:c,defaults:componentAppearance(c)}));
      },
      preview:()=>{renderCanvas();},
      commit:key=>{
        const property={fillColor:'fill colour',fillOpacity:'fill opacity',textColor:'text colour',
          textOpacity:'text opacity',borderColor:'border colour',borderOpacity:'border opacity',
          borderWidth:'border width',borderStyle:'border style',color:'line colour',opacity:'line opacity',
          thickness:'line width',lineStyle:'line style',fontSize:'font size',fontWeight:'font weight',textAlign:'text alignment'};
        pushHistory('change '+(property[key] || 'appearance'));
        renderToolbarState();
      },
      reset:()=>{state.ui.selectedComponentIds.forEach(id=>resetComponentAppearance(findComponent(id)));const f=selectedFlow();if(f)f.style={color:state.settings.diagramTheme==='monochrome'?'#525252':'#64748b',textColor:'#202b3c',thickness:1.7};pushHistory('reset appearance');renderAll();}});
  }

  function renderProperties(){
    propertyEdits.finish();
    const comp=selectedComponent(),flow=selectedFlow(),count=state.ui.selectedComponentIds.length;
    if(count>1){
      const items=layoutItems();
      const note=items.length<count && items.length>1?'<span>Attachments and package contents follow their owners.</span>':'';
      els.propertiesPanel.innerHTML=`<div class="inspectorSelection"><strong>${count} elements selected</strong>${note}</div>
        ${layoutControls.html(items,escapeHtml)}${appearance.html()}`;
      return;
    }

    if(comp){
      els.propertiesPanel.innerHTML=`<section class="inspectorSection" aria-label="Element"><div class="inspectorHeading"><h3>Element</h3><span>${escapeHtml(shapeLabel(comp.shape))}</span></div><div class="formRow wide"><label>Component name</label><input id="propName" type="text" value="${escapeHtml(comp.name)}"></div><div class="formRow wide"><label>Shape</label><select id="propShape">${SHAPES.filter(s=>elements.attached(comp.shape)?s===comp.shape:!elements.attached(s)).map(s=>`<option value="${s}" ${comp.shape===s?'selected':''}>${shapeLabel(s)}</option>`).join('')}</select></div><details class="inspectorAdvanced"><summary>${elements.attached(comp.shape)?'Attachment':'UML and details'}</summary>${elementProperties(comp)}</details></section>${appearance.html()}${elements.attached(comp.shape)?'':`<details class="inspectorAdvanced inspectorSection"><summary>Layout</summary><div class="inspectorColumns"><label class="inspectorField">Width<input id="propWidth" type="number" step="any" min="40" max="4000" value="${comp.width}"></label><label class="inspectorField">Height<input id="propHeight" type="number" step="any" min="30" max="4000" value="${comp.height}"></label></div></details>`}<div class="detailActions"><button id="duplicatePropBtn">${icon('copy')}Duplicate</button></div>`;return;
    }
    if(flow){
      els.propertiesPanel.innerHTML=`<section class="inspectorSection"><div class="inspectorHeading"><h3>Step ${escapeHtml(flow.sequenceNumber)}</h3><button type="button" id="editSelectedFlow">${icon('pencil')}Edit step</button></div><strong>${escapeHtml(flow.messageText||'Message')}</strong><p class="propertyHint">${escapeHtml(componentName(flow.sourceComponentId))} → ${escapeHtml(componentName(flow.targetComponentId))}</p><div class="formRow"><label>Connection</label><select id="propConnectionStyle"><option value="straight" ${flow.connectionStyle==='straight'?'selected':''}>Straight</option><option value="arc" ${flow.connectionStyle==='arc'?'selected':''}>Curved</option><option value="angular" ${flow.connectionStyle==='angular'?'selected':''}>Elbow</option></select></div></section>${appearance.html(true)}<button id="resetLabelBtn" ${flow.labelOffset?'':'disabled'}>${icon('reset')}Reset label position</button>`;return;
    }
    els.propertiesPanel.innerHTML='<div class="inspectorEmpty">Select an element or connection to edit its properties.</div>';
  }

  function shapeLabel(s){ return elements.get(s).name; }

  let detailInputs=null;
  function renderMessageDetails(flows){
    const emptyScenario=!state.messageFlows.length && !scenarios.isDefault(state);
    const inputs=[emptyScenario,...flows.flatMap(f=>[f.messageText,f.actionText,f.notes,f.processingImageDataUrl,
      componentName(f.sourceComponentId),componentName(f.targetComponentId)])];
    if(detailInputs && inputs.length===detailInputs.length && inputs.every((value,i)=>value===detailInputs[i]))return;
    detailInputs=inputs;
    const summary = motion.summary(flows,componentName);
    $('presentationMessage').textContent = emptyScenario?'No steps in this scenario':summary.name || 'Your flow, one message at a time';
    $('presentationMessage').title=$('presentationMessage').textContent;
    $('presentationRoute').textContent = emptyScenario?'Add steps in the Flow panel to start playback.':summary.route || 'Choose a message below or press Play to begin.';

    $('presentationRoute').title=$('presentationRoute').textContent;
    els.presentationStepLabel.textContent = flows.length > 1 ? 'Simultaneous messages' : 'Message details';
    $('presentationDetails').innerHTML = flows.length ? flows.map(f => '<section class="storyMessage">'
      + (flows.length > 1 ? '<h3>' + escapeHtml(f.messageText) + '</h3><p class="storyRoute">' + escapeHtml(componentName(f.sourceComponentId) + ' → ' + componentName(f.targetComponentId)) + '</p>' : '')
      + (f.actionText ? '<span class="storyLabel">Processing action</span><p>' + escapeHtml(f.actionText) + '</p>' : '')
      + (f.notes ? '<span class="storyLabel">Notes</span><p class="storyNote">' + escapeHtml(f.notes) + '</p>' : '')
      + (!f.actionText && !f.notes ? '<p class="storyNote">No additional details for this message.</p>' : '') + '</section>').join('') : '<p class="storyNote">Add connections in the editor to tell your story.</p>';
    const images = flows.filter(f => f.processingImageDataUrl);
    els.presentationImagePreview.hidden = !images.length;
    els.presentationImagePreview.innerHTML = images.map(f => '<figure class="storyImage"><img src="' + escapeHtml(f.processingImageDataUrl) + '" alt="Processing image for ' + escapeHtml(f.messageText) + '">' + (flows.length > 1 ? '<figcaption>' + escapeHtml(f.messageText) + '</figcaption>' : '') + '</figure>').join('');
  }

  function renderImagePanels(){
    const groups = animationGroups(), index = currentMessageIndex();
    const flows = groups[index]?.flows || [];
    const ordered = state.messageFlows;
    const group = groups[index];
    const count = flows.length > 1 ? group.first + '–' + group.last : group?.first;

    const counter = flows.length ? (flows.length > 1 ? 'Messages ' : 'Message ') + count + ' of ' + ordered.length : ordered.length + ' messages';
    const phase = ({transfer:'Sending',arrived:'Received',processing:'Processing',delay:'Delay',checkpoint:'Checkpoint',completed:'Finished',ready:'Ready',stopped:'Ready'})[animation.phase] || 'Ready';
    const phaseLabel = animation.atEnd ? (playback.range?'End of range':'Finished') : animation.phase==='checkpoint' ? 'Press Play to continue' : animation.manualWaiting ? 'Waiting for Next' : animation.paused ? 'Paused · ' + phase : phase;
    $('playbackCounter').textContent = counter;
    $('playbackPhase').textContent = ordered.length ? phaseLabel : 'Connect components to play';
    $('playbackSummary').title = counter + ' · ' + $('playbackPhase').textContent;
    $('presentationSummary').hidden = !state.ui.presentationMode;
    $('presentationCounter').textContent = counter;
    $('presentationPhase').textContent = phaseLabel;
    renderMessageDetails(flows);

    progressView.renderTimeline(groups,index,(group,i) => {
      const names = group.flows.map(f => f.messageText || 'Message').join(' + ');
      // Keep the navigation name stable as its nested progress value changes.
      const caption=escapeHtml(group.label+'. '+names);
      return `<div class="presentationStep">
        <button class="timelineMessage" data-presentation-group="${i}" aria-label="${caption}" aria-current="${i===index?'step':'false'}">
          <span class="timelineNumber">${escapeHtml(group.label)}</span><span class="timelineText">${escapeHtml(names)}${group.flows.length>1?'<small>Together</small>':''}</span>${stepCompletionHtml()}${stepProgressHtml()}
        </button>
        <button type="button" class="playFromHere" data-play-group="${i}" title="Play from here" aria-label="Play from here · ${caption}">${icon('play')}</button>
      </div>`;
    });
    renderPlaybackProgress();
  }

  function renderFlowEditorIfOpen(){
    if(!els.flowEditorModal?.classList.contains('open')) return;
    const editing = document.activeElement && els.flowEditorBody.contains(document.activeElement) && ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName);
    if(editing) return;
    const flow = selectedFlow();
    if(!flow) return closeFlowEditor();
    populateFlowEditor(flow);
  }

  function populateFlowEditor(flow){
    if(!flow) return;
    timingPreview?.stop();
    els.flowEditorTitle.textContent=insertionDraft?'Insert step '+flow.sequenceNumber:`Edit step ${flow.sequenceNumber}: ${flow.messageText || 'Message'}`;

    els.flowEditorBody.dataset.flowId = flow.id;
    const opened=[...els.flowEditorBody.querySelectorAll('details')].map(d=>d.open);
    els.flowEditorBody.innerHTML = flowEditorHtml(flow);
    els.flowEditorBody.querySelectorAll('details').forEach((d,i)=>d.open=opened[i] || false);
    associateLabels(els.flowEditorBody);
    timingPreview=stepTiming.createStudio(els.flowEditorBody,{
      flow:findFlow(flow.id),shape:componentShapeEl,
      source:findComponent(flow.sourceComponentId),target:findComponent(flow.targetComponentId)
    });
    timingPreview.update(durationEstimates().byId.get(flow.id),playbackPreferences().timingDefaults);
  }

  function associateLabels(container){
    container.querySelectorAll('.formRow').forEach((row, index) => {
      const label = row.querySelector('label');
      const control = row.querySelector('input,select,textarea');
      if(label && control){
        if(!control.id) control.id = `${container.id}-field-${index}`;
        label.htmlFor = control.id;
      }
    });
  }

  function insertStep(afterId){
    if(afterId!==null && flowPanel.locked())return;
    const index=afterId===null?state.messageFlows.length:state.messageFlows.findIndex(f=>f.id===afterId)+1;
    if(afterId!==null && !index)return;
    const components=state.components.filter(canConnect);
    if(!components.length)return showToast('Add a connectable component first.');
    const {source,target,timing}=panelSteps.insertion(state.messageFlows,index,components);
    const flow=buildFlow(source,target);
    // Let the editor choose facing ports if the user changes either endpoint.
    Object.assign(flow,{sourcePortId:'',targetPortId:'',timing,messageText:'Message '+(index+1)});
    openFlowEditor(flow.id,{flow,index,afterId,selection:state.ui.selectedFlowId,components:state.ui.selectedComponentIds});
  }

  function duplicateStep(flowId){
    const newId=id('flow');
    const next=panelSteps.duplicate(state.messageFlows,flowId,newId);
    if(!next)return;
    stopAnimation(false);
    renumberFlows(next);
    selectFlow(newId);
    pushHistory('duplicate step');
    renderAll();
    const row=flowPanel.reveal(newId);
    row?.querySelector('[data-action="edit-flow"]').focus({preventScroll:true});
    showToast(row?'Duplicated as step '+findFlow(newId).sequenceNumber:'Duplicate outside search results');
  }

  function openFlowEditor(flowId,draft=null){
    const flow=draft?.flow || findFlow(flowId);
    if(!flow || flowEditorOriginalAll)return;
    stopAnimation(false);
    resetConnectionDraft();
    orderLocked=flowPanel.locked();
    flowEditorOriginalAll=state.messageFlows;
    insertionDraft=draft;
    state.messageFlows=panelSteps.draft(flowEditorOriginalAll,draft);
    if(draft)renumberFlows();
    selectFlow(flowId);
    renderAll();
    els.flowEditorBody.innerHTML='';
    populateFlowEditor(flow);
    els.okFlowEditorBtn.textContent=draft?'Add step':'Save changes';
    els.flowEditorModal.classList.add('open');
    els.flowEditorModal.setAttribute('aria-hidden', 'false');
    els.app.inert = true;
    const first=els.flowEditorBody.querySelector('[data-edit="messageText"]');
    first.focus({preventScroll:true});
    if(draft)first.select();
  }

  function closeFlowEditor(mode='ok'){
    if(!flowEditorOriginalAll)return;
    const flowId=els.flowEditorBody.dataset.flowId;
    const original=flowEditorOriginalAll,draft=insertionDraft;
    if(mode==='ok'){
      if(!stepTiming.validate(els.flowEditorBody))return;
      const flow=findFlow(flowId);
      if(flow)flow.messageText=flow.messageText.trim() || 'Message';
    }else{
      state.messageFlows=original;
      if(draft){
        state.ui.selectedFlowId=draft.selection;
        state.ui.selectedComponentIds=draft.components;
      }
    }
    timingPreview?.stop();
    timingPreview=null;
    flowEditorOriginalAll=null;
    insertionDraft=null;
    orderLocked=false;
    els.flowEditorModal.classList.remove('open');
    els.flowEditorModal.setAttribute('aria-hidden','true');
    els.app.inert=false;
    if(mode==='ok'){
      pushHistory(draft?'insert flow step':findFlow(flowId)?'edit flow step':'delete flow step');
    }
    renderAll();
    if(draft && mode==='cancel'){
      const slot=[...els.flowList.querySelectorAll('[data-insert-after]')].find(b=>b.dataset.insertAfter===draft.afterId);
      (slot || $('addStepBtn')).focus({preventScroll:true});
      return;
    }
    const row=flowPanel.reveal(flowId);
    if(!row && mode==='ok')showToast('Step saved outside search results');
    (row?.querySelector('[data-action="edit-flow"]') || $('flowSearch')).focus({preventScroll:true});
  }

  function onFlowEditorInput(e){
    // Hiding the dialog can emit a final change event after Cancel restored state.
    if(!flowEditorOriginalAll) return;
    if(e.target.matches('[data-duration],[data-checkpoint]')){
      const flow=findFlow(els.flowEditorBody.dataset.flowId);
      const timing=stepTiming.read(els.flowEditorBody);
      if(timing)flow.animationTiming=timing;
      else delete flow.animationTiming;
      renderDurations();
      return;
    }
    const field = e.target.dataset.edit;
    if(!field) return;
    const flowId = els.flowEditorBody.dataset.flowId;
    const f = findFlow(flowId);
    if(!f) return;
    if(field === 'sequenceNumber') f[field] = e.target.value.trim();
    else if(field === 'timing') f.timing = e.target.value === 'withPrevious' && orderedFlows()[0]?.id!==f.id ? 'withPrevious' : 'afterPrevious';
    else f[field] = e.target.value;
    if(field === 'sourceComponentId') f.sourcePortId = '';
    if(field === 'targetComponentId') f.targetPortId = '';
    state.ui.selectedFlowId = f.id;
    renderCanvas(); renderFlowPanel(); renderProperties(); associateLabels(els.propertiesPanel); renderImagePanels(); updateStatus();
    if(field === 'sourceComponentId' || field === 'targetComponentId') populateFlowEditor(f);
  }

  function moveFlowStepFromEditor(flowId, direction){
    if(orderLocked)return;
    const flows=panelSteps.move(state.messageFlows,flowId,direction);
    if(!flows)return showToast(direction < 0 ? 'Step is already first' : 'Step is already last');
    renumberFlows(flows);
    state.ui.selectedFlowId = flowId;
    renderCanvas();
    renderFlowPanel();
    populateFlowEditor(findFlow(flowId));
    updateStatus();
  }

  function onFlowEditorClick(e){
    if(e.target === els.flowEditorModal || e.target.closest('[data-flow-editor-cancel]')) return closeFlowEditor('cancel');
    if(e.target.closest('[data-flow-editor-ok]')) return closeFlowEditor('ok');
    const action = e.target.closest('[data-action]')?.dataset.action;
    if(!action) return;
    const flowId = els.flowEditorBody.dataset.flowId;
    if(action === 'step-order-up') return moveFlowStepFromEditor(flowId, -1);
    if(action === 'step-order-down') return moveFlowStepFromEditor(flowId, 1);
    if(action === 'upload-image') return uploadImageForFlow(flowId);
    if(action === 'remove-image'){
      const f = findFlow(flowId);
      if(f){ f.processingImageDataUrl = ''; pushHistory('remove image'); renderAll(); populateFlowEditor(f); }
      return;
    }
    if(action === 'delete-flow'){
      renumberFlows(retainFlows(f => f.id !== flowId));
      clearSelection(); closeFlowEditor('ok');
    }
  }

  function updateStatus(){
    const mode = state.settings.activeCanvasMode === 'connect'
      ? (connectSourceId
        ? (connectChosenStyle
          ? `Connect: ${connectionStyleName(connectChosenStyle)} selected; choose target port or target component for ${componentName(connectSourceId)}`
          : `Connect: choose arrow shape for ${componentName(connectSourceId)}${connectSourcePortId ? ' / ' + portLabel(connectSourcePortId, findComponent(connectSourceId)) : ''}`)
        : 'Connect: click a source port or component')
      : state.settings.activeCanvasMode === 'pan' ? 'Pan mode' : 'Select mode';
    els.modeStatus.textContent = mode;
    const sc = state.ui.selectedComponentIds.length;
    els.selectionStatus.textContent = sc ? `${sc} component${sc>1?'s':''} selected` : state.ui.selectedFlowId ? '1 message flow selected' : 'No selection';
    els.animStatus.textContent = animation.running ? `${animation.paused ? 'Paused' : 'Animation'}: step ${activeSequenceLabel() || animation.index + 1}, ${animation.phase}${activeFlows().length > 1 ? ' (' + activeFlows().length + ' simultaneous)' : ''}` : 'Animation stopped';
    const hint = placement ? (elements.attached(placement.shape) ? `Place ${shapeLabel(placement.shape).toLowerCase()} on a component${placement.shape === 'umlPort' ? '' : ' or port'} · Esc to cancel` : `Place ${shapeLabel(placement.shape).toLowerCase()} · click to place · Esc to cancel`)
      : connectedDraft ? 'Choose an element to add and connect · Esc to cancel'
      : connectSourceId && !connectSourcePortId ? 'Click a destination or click empty space to add a component · Esc to cancel'
      : connectSourceId ? 'Drop on a component to connect, or on empty space to add one · Esc to cancel'
      : state.settings.activeCanvasMode === 'connect' ? 'Choose a source connection handle, then a destination' : '';
    $('drawingHint').textContent = hint;
    if(painter){
      const target=copiedFormat.kind==='connection'?'connection':'component';
      $('drawingHint').textContent=(painter==='repeat'?'Paint '+target+'s':'Click a '+target+' to apply formatting')+' · Esc to stop';
    }
    $('drawingHint').hidden = !hint && !painter;
  }

  function isSelectedComponent(id){ return state.ui.selectedComponentIds.includes(id); }
  function classNames(...names){ return names.filter(Boolean).join(' '); }
  function svgEl(name, attrs){
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    Object.entries(attrs || {}).forEach(([k,v]) => { if(v !== undefined && v !== null) el.setAttribute(k, String(v)); });
    return el;
  }

  function screenToWorld(evtOrPoint){
    const rect = els.svg.getBoundingClientRect();
    const clientX = evtOrPoint.clientX ?? evtOrPoint.x;
    const clientY = evtOrPoint.clientY ?? evtOrPoint.y;
    return {
      x: (clientX - rect.left - state.settings.panX) / state.settings.zoom,
      y: (clientY - rect.top - state.settings.panY) / state.settings.zoom
    };
  }

  function worldToScreen(point){
    const rect = els.svg.getBoundingClientRect();
    return {
      x: rect.left + state.settings.panX + point.x * state.settings.zoom,
      y: rect.top + state.settings.panY + point.y * state.settings.zoom
    };
  }

  function beginPlacement(shape=state.settings.defaultShape){
    resetConnectionDraft(false);
    state.settings.defaultShape = shape;
    const rect = els.svg.getBoundingClientRect();
    placement = {shape, point:screenToWorld({x:rect.left + rect.width/2, y:rect.top + rect.height/2})};
    renderAll();
    els.svg.focus({preventScroll:true});
  }

  function placementComponent(){
    if(!placement?.point) return null;
    const {shape,point} = placement, {width,height} = elements.get(shape);
    const c={shape,name:shapeLabel(shape),x:snap(point.x-width/2),y:snap(point.y-height/2),width,height,fillColor:'#eff6ff',borderColor:'#2563eb',textColor:'#2563eb'};
    if(elements.attached(shape)){
      const attachment=attachmentAt(point,shape);
      if(attachment){Object.assign(c,attachment);elements.sync([...state.components,c]);}
    }
    return c;
  }

  function renderPlacementPreview(){
    els.overlayLayer.querySelector('.placementPreview')?.remove();
    const c = placementComponent();
    if(!c) return;
    const g = svgEl('g', {class:'placementPreview', 'aria-hidden':'true'});
    g.append(componentShapeEl(c), componentTextEl(c));
    els.overlayLayer.appendChild(g);
  }

  function commitPlacement(point){
    if(!placement) return;
    const shape=placement.shape;
    if(elements.attached(shape) && !attachmentAt(point,shape)){showToast('Place this element on a component'+(shape==='umlPort'?'':' or port'));return;}
    state.settings.defaultShape=shape;
    placement=null;
    addComponent(point.x,point.y);
    library?.used(shape);
    els.svg.focus({preventScroll:true});
  }

  function addComponent(x,y){
    const shape=state.settings.defaultShape || 'umlComponent',c=buildComponent(shape,x,y);
    state.components.push(c); elements.sync(state.components,calculations.components(state.components));
    selectComponent(c.id,false);pushHistory('add element');renderAll();return c;
  }

  function buildComponent(shape,x,y){
    const entry=elements.get(shape),{width,height}=entry;
    const count=state.components.filter(c=>c.shape===shape).length+1;
    const c={id:id('cmp'),name:entry.name+' '+count,shape,x:snap(x-width/2),y:snap(y-height/2),width,height,
      ...elements.style(state.settings.diagramTheme,state.settings.diagramPalette,shape),zIndex:shape==='package'?0:nextZ()};
    if(elements.attached(shape)) Object.assign(c,attachmentAt({x,y},shape));
    if(shape==='umlNode') c.nodeKind='node';
    return c;
  }

  function nextZ(){ return Math.max(0, ...state.components.map(c => c.zIndex || 0)) + 1; }

  function buildFlow(sourceId,targetId,sourcePortId,targetPortId,connectionStyle){
    return {
      id: id('flow'),
      sourceComponentId: sourceId,
      targetComponentId: targetId,
      sourcePortId: sourcePortId || (sourceId === targetId ? makePortId('right', 0.25) : bestPortToward(findComponent(sourceId), findComponent(targetId))),
      targetPortId: targetPortId || (sourceId === targetId ? makePortId('right', 0.75) : bestPortToward(findComponent(targetId), findComponent(sourceId))),
      messageText: `Message ${state.messageFlows.length + 1}`,
      sequenceNumber: state.messageFlows.length + 1,
      timing: 'afterPrevious',
      hiddenInDrawingMode: false,
      actionText: '',
      processingImageDataUrl: '',
      notes: '',
      connectionStyle: connectionStyle || state.settings.defaultConnectionStyle || 'straight',
      controlPoint: null,
      style: { color:'#64748b', thickness:1.7, textColor:'#202b3c' }
    };
  }

  function addFlow(sourceId, targetId, sourcePortId=null, targetPortId=null, connectionStyle=null, commit=true){
    if(!sourceId || !targetId) return;
    renumberFlows();
    const f=buildFlow(sourceId,targetId,sourcePortId,targetPortId,connectionStyle);
    state.messageFlows.push(f);
    selectFlow(f.id);
    resetConnectionDraft(false,false);
    if(commit){
      nameMessageFlowId=f.id;
      pushHistory('add flow');renderAll();showToast('Message flow created');
    }
    return f;
  }

  function openConnectedPicker(point=null){
    const source=findComponent(connectSourceId);if(!source)return;
    if(!connectSourcePortId && point)connectSourcePortId=nearestPortId(source,point);
    const side=portDefById(source,connectSourcePortId)?.[2]||'right';
    const shape=canConnect({shape:source.shape})&&!elements.attached(source.shape)?source.shape:'umlComponent';
    connectedDraft={sourceId:source.id,sourcePortId:connectSourcePortId,side,point,shape,reverse:false,style:connectChosenStyle,previewId:id('preview'),viewport:{panX:state.settings.panX,panY:state.settings.panY,zoom:state.settings.zoom}};
    connectTarget=null;library?.close();
    const preview=connectedComponent();
    const rect=els.svg.getBoundingClientRect();
    // Reveal the neighbour; only zoom out if the element itself cannot fit.
    state.settings.zoom=clamp(Math.min(state.settings.zoom,(rect.width-104)/Math.max(preview.width,210),(rect.height-144)/Math.max(preview.height,132)),MIN_ZOOM,MAX_ZOOM);
    const z=state.settings.zoom;
    const left=preview.x*z+state.settings.panX,top=preview.y*z+state.settings.panY;
    const right=left+Math.max(preview.width,210)*z,bottom=top+Math.max(preview.height,132)*z;
    state.settings.panX+=left<80?80-left:right>rect.width-24?rect.width-24-right:0;
    state.settings.panY+=top<24?24-top:bottom>rect.height-120?rect.height-120-bottom:0;
    connectedPicker.open({sourceName:source.name,point:{...worldToScreen({x:preview.x,y:preview.y+preview.height/2}),width:preview.width*state.settings.zoom},shape});
    renderAll();
  }

  function connectedComponent(){
    if(!connectedDraft)return null;
    const {sourceId,side,point,shape}=connectedDraft,source=findComponent(sourceId);if(!source)return null;
    const entry=elements.get(shape),size=shape===source.shape?source:entry;
    const box=globalThis.MessageFlowConnectionPlacement.place(source,side,point,size,state.components,state.settings.snapToGrid?GRID:0);
    return {id:connectedDraft.previewId,shape,name:entry.name,...box,...componentAppearance(source)};
  }

  function renderConnectedPreview(){
    const component=connectedComponent();if(!component)return;
    const source=findComponent(connectedDraft.sourceId),a=portPosition(source,connectedDraft.sourcePortId),port=nearestPortId(component,a);
    const group=svgEl('g',{class:'connectedPreview','aria-hidden':'true'});
    const padding=6/state.settings.zoom+(component.borderWidth || 0)/2;
    group.append(svgEl('rect',{class:'connectedPreviewOutline',x:component.x-padding,y:component.y-padding,width:component.width+padding*2,height:component.height+padding*2,rx:6/state.settings.zoom}));
    group.append(componentShapeEl(component),componentTextEl(component));els.overlayLayer.append(group);
    const {reverse,sourcePortId,style}=connectedDraft;
    const flow={sourcePortId:reverse?port:sourcePortId,targetPortId:reverse?sourcePortId:port,connectionStyle:style};
    const path=reverse?buildConnectionPath(flow,component,source):buildConnectionPath(flow,source,component);
    els.overlayLayer.append(svgEl('path',{class:'connectionDraftPreview',d:path.d,'marker-end':'url(#arrowSelected)'}));
  }

  function commitConnectedComponent(shape,reverse){
    if(!connectedDraft || !findComponent(connectedDraft.sourceId))return;
    Object.assign(connectedDraft,{shape,reverse});
    const draft={...connectedDraft},box=connectedComponent(),source=findComponent(draft.sourceId);
    const component=buildComponent(shape,box.x+box.width/2,box.y+box.height/2);
    Object.assign(component,componentAppearance(source),{x:box.x,y:box.y,width:box.width,height:box.height});state.components.push(component);
    const port=nearestPortId(component,portPosition(source,draft.sourcePortId));
    const flow=reverse?addFlow(component.id,source.id,port,draft.sourcePortId,draft.style,false):addFlow(source.id,component.id,draft.sourcePortId,port,draft.style,false);
    selectComponent(component.id,false);nameMessageFlowId=flow.id;library?.used(shape);
    const createdAt=pushHistory('add connected component');
    renderAll();
    openInlineEditor(component.name,{x:component.x+10,y:component.y+component.height/2-18,width:component.width-20,height:38},value=>{
      if(!findComponent(component.id))return;
      component.name=value.trim()||component.name;
      // Initial naming belongs to the creation, so one Undo removes both objects.
      pushHistory('rename component',{join:createdAt});
      renderAll();
    },false);
    showToast('Component and connection created');
  }

  function renderNameMessageAction(){
    const button=$('nameMessageAction');if(!button)return;
    const flow=findFlow(nameMessageFlowId),box=labelPlacements.get(nameMessageFlowId);
    button.hidden=!flow||!box||state.ui.presentationMode||animation.running||!!connectSourceId||!!placement||!(state.ui.selectedFlowId===flow.id||isSelectedComponent(flow.sourceComponentId)||isSelectedComponent(flow.targetComponentId));
    if(button.hidden)return;
    const point=worldToScreen({x:box.x+box.width/2,y:box.y+box.height}),rect=els.svg.getBoundingClientRect();
    button.style.left=`${clamp(point.x-56,rect.left+8,rect.right-120)}px`;button.style.top=`${clamp(point.y+8,rect.top+8,rect.bottom-50)}px`;
  }

  function selectComponent(componentId, additive){
    if(additive || !isSelectedComponent(componentId) || state.ui.selectedComponentIds.length!==1) repeatCopy=null;
    sidebarTab = 'properties';
    if(additive){
      if(isSelectedComponent(componentId)) state.ui.selectedComponentIds = state.ui.selectedComponentIds.filter(id => id !== componentId);
      else state.ui.selectedComponentIds.push(componentId);
    }else{
      state.ui.selectedComponentIds = [componentId];
    }
    state.ui.selectedFlowId = null;
  }

  function selectFlow(flowId){
    repeatCopy = null;
    lastComponentClick = null;
    sidebarTab = 'flow';
    state.ui.selectedComponentIds = [];
    state.ui.selectedFlowId = flowId;
  }

  function clearSelection(){
    repeatCopy = null;
    lastComponentClick = null;
    state.ui.selectedComponentIds = [];
    state.ui.selectedFlowId = null;
  }

  function deleteSelection(verb='delete',members=state.ui.selectedComponentIds){
    const ids = elements.descendants(members,state.components);
    if(ids.size){
      const impacts=scenarios.affected(state,ids);
      if(impacts.some(({scenario})=>scenario.id!==state.activeScenarioId)){
        const counts=impacts.map(({scenario,count})=>scenario.name+' — '+count+(count===1?' step':' steps'));
        if(!confirm((verb==='cut'?'Cut':'Delete')+' shared '+(ids.size===1?'component':'components')+
          '? This removes the following steps from the diagram.\n\n'+counts.join('\n')))return false;
      }
      state.components = state.components.filter(c => !ids.has(c.id));
      state.components.forEach(c=>{if(ids.has(c.annotatedElementId))delete c.annotatedElementId;});
      for(const {scenario} of impacts){
        const kept=panelSteps.retain(motion.groups(scenario.messageFlows),f=>!ids.has(f.sourceComponentId) && !ids.has(f.targetComponentId));
        scenario.messageFlows=documents.numberSteps(kept);
      }
      if(animation.running)stopAnimation(false);

      clearSelection();
      pushHistory(componentAction(verb,ids.size));
      renderAll();
      return true;
    }
    if(state.ui.selectedFlowId){
      const idToDelete = state.ui.selectedFlowId;
      renumberFlows(retainFlows(f => f.id !== idToDelete));
      if(state.ui.expandedFlowId === idToDelete) state.ui.expandedFlowId = null;
      clearSelection();
      pushHistory('delete flow step');
      renderAll();
    }
  }

  function retainFlows(keep){
    return panelSteps.retain(execution().raw,keep);
  }

  function flowsForCopy(ids){
    return retainFlows(f => ids.has(f.sourceComponentId) && ids.has(f.targetComponentId));
  }

  function copyName(name){
    const suffix=/ copy(?: (\d+))?$/.exec(name);
    return suffix ? name.slice(0,suffix.index)+' copy '+(Number(suffix[1]||1)+1) : name+' copy';
  }

  function cloneSelection(ids,rename){
    const idMap=new Map(), firstZ=nextZ();
    const attachments=new Map(), spacing=new Map();
    const copies=state.components.filter(c=>ids.has(c.id)).map(c=>{
      const copy=structuredClone(c);
      copy.id=id('cmp');
      copy.zIndex=firstZ+idMap.size;
      if(rename) copy.name=copyName(c.name);
      if(c.attachment && !ids.has(c.ownerId)){
        // A port copied without its owner repeats the spacing along its edge.
        attachments.set(copy.id,{...c.attachment});
        const prior=ids===repeatCopy?.ids && repeatCopy.attachments.get(c.id);
        if(prior?.side===c.attachment.side)spacing.set(copy.id,c.attachment.ratio-prior.ratio);
      }
      idMap.set(c.id,copy.id);
      return copy;
    });
    const flowCopies=flowsForCopy(idMap).map(f=>({
      ...structuredClone(f),id:id('flow'),
      sourceComponentId:idMap.get(f.sourceComponentId),targetComponentId:idMap.get(f.targetComponentId)
    }));
    remapAttachments(copies,idMap,spacing);
    state.components.push(...copies);
    renumberFlows([...state.messageFlows,...flowCopies]);
    state.ui.selectedComponentIds=copies.map(c=>c.id);
    state.ui.selectedFlowId=null;
    lastComponentClick=null;
    const source=state.components.find(c=>idMap.has(c.id)&&!c.ownerId);
    const repeat={ids:new Set(state.ui.selectedComponentIds),attachments,anchorId:idMap.get(source?.id),
      origin:source && {x:source.x,y:source.y}};
    return {repeat,idMap,flowCopies};
  }

  function duplicateSelection(){
    const ids=selectionMembers();
    if(!ids.size) return showToast('Select one or more components to duplicate');
    const anchor=ids===repeatCopy?.ids ? findComponent(repeatCopy.anchorId) : null;
    // Measure after any drag or nudge, so the first copy sets the spacing.
    const dx=anchor ? anchor.x-repeatCopy.origin.x : 0;
    const dy=anchor ? anchor.y-repeatCopy.origin.y : 0;
    const {repeat}=cloneSelection(ids,true);
    repeatCopy=repeat;
    const movement=beginMove(repeat.ids,repeat.anchorId);
    if(dx||dy)movement.move(dx,dy,{duplicate:true});
    else movement.move(28,28,{duplicate:true});
    pushHistory(componentAction('duplicate'));
    renderAll();
    els.svg.focus({preventScroll:true});
  }

  function copySelection(cut=false){
    const ids = selectionMembers();
    if(!ids.size) return showToast('Select components to copy');
    const copy = {
      components: structuredClone(state.components.filter(c => ids.has(c.id))),
      flows: structuredClone(flowsForCopy(ids))
    };
    if(cut && !deleteSelection('cut',[...ids]))return;
    clipboard=copy;
    if(!cut)showToast('Copied');
    renderToolbarState();
  }

  function pasteSelection(){
    if(!clipboard?.components?.length) return showToast('Clipboard is empty');
    if(clipboard.components.some(c=>c.ownerId && !clipboard.components.some(o=>o.id===c.ownerId) && !findComponent(c.ownerId))) return showToast('The copied attachment needs its original owner. Copy its component as well.');
    const idMap = new Map();
    const offset = 36;
    const copies = clipboard.components.map(c => {
      const copy = structuredClone(c);
      copy.id = id('cmp'); copy.x += offset; copy.y += offset; copy.zIndex = nextZ() + idMap.size;
      idMap.set(c.id, copy.id);
      return copy;
    });
    const flows = clipboard.flows.map(f => {
      const copy = structuredClone(f);
      copy.id = id('flow'); copy.sourceComponentId = idMap.get(f.sourceComponentId); copy.targetComponentId = idMap.get(f.targetComponentId);
      return copy;
    }).filter(f => f.sourceComponentId && f.targetComponentId);
    remapAttachments(copies,idMap);
    state.components.push(...copies);
    renumberFlows([...state.messageFlows, ...flows]);

    state.ui.selectedComponentIds = copies.map(c => c.id);
    state.ui.selectedFlowId = null;
    pushHistory(componentAction('paste'));
    renderAll();
  }

  function renumberFlows(flows=state.messageFlows){
    state.messageFlows = documents.numberSteps(flows);
    if(animation.running) stopAnimation(false);
  }

  function validateFlow(showSuccess=true){
    const current=scenarios.active(state);
    const errors=scenarios.issues(current,state.components);
    if(errors.length){
      const label=scenarios.isDefault(state)?'':' · '+current.name;
      showToast(errors[0]);
      alert('Validation issues'+label+'\n\n'+errors.map(e=>'• '+e).join('\n'));
      return false;
    }
    if(showSuccess)showToast('Flow is valid');
    return true;
  }

  function activeGroup(){
    if(animation.index < 0) return null;
    return animationGroups()[animation.index] || null;
  }
  function activeFlows(){ return activeGroup()?.flows || []; }

  function activeFlow(){ return activeFlows()[0] || null; }
  function activeFlowIds(){ return new Set(activeGroup()?.ids); }
  function activeSequenceLabel(){ return activeGroup()?.label || activeFlow()?.sequenceNumber || ''; }

  function processingPhaseEnabled(){ return !state.ui.presentationMode || playbackPreferences().showProcessingActionInPresentation; }
  function currentMessageIndex(){
    const {groups,groupById}=execution();
    const selected = groupById.get(state.ui.selectedFlowId) ?? -1;

    if(!animation.running && selected >= 0) return selected;
    if(animation.index >= 0 && animation.index < groups.length) return animation.index;
    return selected;
  }

  function playbackChanged(event){
    if(event==='preview')clearSelection();
    if(!animation.running)pathCache=null;
    if(event==='paused'){
      renderToolbarState();
      renderImagePanels();
      liveTimeline.frame();
      updateStatus();
    }else renderAll();
    if(event==='completed')showToast('Animation completed');
  }

  function stopAnimation(show=true){
    playback.stop();
    if(show)showToast('Animation stopped');
  }

  function playFromHere(index){
    if(playback.range){
      const plan=playback.timeline || durationEstimates().timeline(processingPhaseEnabled());
      const start=plan.entries[index]?.start;
      if(start<playback.range.start || start>=playback.range.end)playback.setRange(null);
    }
    playback.start(index);
  }

  function pauseResume(){
    const paused=animation.paused;
    playback.toggle();
    if(animation.paused)showToast('Animation paused');
    else if(paused && animation.running)showToast('Animation resumed');
  }

  function renderPresentationControls(){
    const open=state.settings.presentationPanelOpen,tab=state.settings.presentationPanelTab;
    $('presentationDetailsBtn').setAttribute('aria-expanded',String(open));
    $('presentationDetailsBtn').setAttribute('aria-label',open?'Hide presentation details':'Show presentation details');
    $('presentationDetailsBtn').title=open?'Hide presentation panel':'Show details and flow overview';
    const fit=$('presentationFitBtn'),follow=focusSettings().follow;
    fit.setAttribute('aria-pressed',String(presentationAutoFit));
    fit.toggleAttribute('data-follow',!!follow);
    fit.querySelector('.label').textContent=follow?'Follow':'Fit';
    fit.setAttribute('aria-label',follow?'Follow active message':'Fit diagram');
    fit.title=follow?(presentationAutoFit?'Following active message':'Resume following active message'):
      'Fit diagram · keep fitted when the layout changes';
    $('presentationZoomValue').textContent=`${Math.round(state.settings.zoom*100)}%`;
    const fullscreen=!!document.fullscreenElement,button=$('presentationFullscreenBtn');
    button.disabled=!document.fullscreenEnabled && !fullscreen;
    button.setAttribute('aria-label',fullscreen?'Exit full screen':'Enter full screen');
    button.title=button.disabled?'Full screen is unavailable in this browser':fullscreen?'Exit full screen':'Enter full screen';
    button.querySelector('[data-icon]').innerHTML=icon(fullscreen?'exitFullscreen':'fullscreen');
    button.querySelector('.label').textContent=fullscreen?'Windowed':'Full screen';
    for(const name of ['details','flow']){
      const active=tab===name,node=$(name==='details'?'presentationDetailsTab':'presentationFlowTab');
      node.setAttribute('aria-selected',String(active));node.tabIndex=active?0:-1;
      $(name==='details'?'presentationDetailsPanel':'presentationFlowPanel').hidden=!active;
    }
  }

  function setPresentationTab(tab,focus=false){
    state.settings.presentationPanelTab=tab;renderPresentationControls();saveLocal(true);
    if(focus)$(tab==='details'?'presentationDetailsTab':'presentationFlowTab').focus();
  }

  function togglePresentationPanel(){
    state.settings.presentationPanelOpen=!state.settings.presentationPanelOpen;
    renderAll();refitPresentation();saveLocal(true);
    if(!state.settings.presentationPanelOpen)$('presentationDetailsBtn').focus();
  }

  async function togglePresentationFullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else{
        await document.documentElement.requestFullscreen();
        presentationOwnsFullscreen=true;
        if(!state.ui.presentationMode){await document.exitFullscreen();presentationOwnsFullscreen=false;}
      }
    }catch{showToast('Full screen could not start. You can still use presentation in this window.');}
  }

  function queuePresentationFit(){
    if(!state.ui.presentationMode || !presentationAutoFit || presentationFitFrame!==null)return;
    presentationFitFrame=requestAnimationFrame(()=>{presentationFitFrame=null;refitPresentation();});
  }

  function focusSettings(){
    return focusModel.resolve(state.settings);
  }

  function updateCamera(){
    if(!state.ui.presentationMode || !presentationAutoFit || !followCamera)return false;
    const duration=playback.timeline?.entries[animation.index]?.transfer.duration;
    const view=followCamera.at(animation,duration,reducedMotion.matches) || overview;
    const {zoom,panX,panY}=state.settings;
    if(zoom===view.zoom && panX===view.panX && panY===view.panY)return false;
    Object.assign(state.settings,view);
    const value=Math.round(view.zoom*100)+'%';
    if($('presentationZoomValue').textContent!==value)$('presentationZoomValue').textContent=value;
    return true;
  }

  function refitPresentation(){
    if(!state.ui.presentationMode || !presentationAutoFit)return;
    const rect=els.svg.getBoundingClientRect(),padding=24;
    if(rect.width<=padding*2||rect.height<=padding*2)return;
    // Measure the diagram independently of the currently highlighted group.
    const components=new Map(Array.from(els.componentsLayer.children,el=>{
      const box=el.firstElementChild?.classList.contains('focusOutline')?
        focusModel.bounds(Array.from(el.children).slice(1).map(node=>node.getBBox())):el.getBBox();
      return [el.dataset.id,box];
    }));
    const paths=new Map(Array.from(els.connectionsLayer.querySelectorAll('.flowPath'),el=>[el.dataset.id,el.getBBox()]));
    const groups=animationGroups();
    function extras(flows,zoom){
      const boxes=[],scale=presentationLabelScale(zoom);
      if(state.settings.showTokenMessageInPresentation){
        for(const flow of flows){
          const box=paths.get(flow.id);if(!box)continue;
          const label=tokenLabel(flow),width=label.width*scale,height=(12+label.lines.length*17)*scale;
          boxes.push({x:box.x-width/2,y:box.y+16*scale,width:box.width+width,height:box.height+height});
        }
      }
      if(playbackPreferences().showProcessingActionInPresentation){
        const callouts=globalThis.MessageFlowLabels.layoutCallouts(processingItems(flows,scale),state.components);
        boxes.push(...callouts.values());
      }
      return boxes;
    }
    function boundsAt(zoom){
      return focusModel.bounds([...components.values(),...paths.values(),...groups.flatMap(group=>extras(group.flows,zoom))]);
    }
    // Labels have a minimum screen size, so their world-space bounds depend on zoom.
    // Keep a full-diagram view for Overview and for the stopped state.
    let low=.01,high=MAX_ZOOM;
    for(let i=0;i<22;i++){
      const zoom=(low+high)/2,bounds=boundsAt(zoom);
      if(bounds.width*zoom<=rect.width-padding*2 && bounds.height*zoom<=rect.height-padding*2)low=zoom;
      else high=zoom;
    }
    const area={x:0,y:0,width:rect.width,height:rect.height};
    overview=focusModel.center(boundsAt(low),area,low);
    const settings=focusSettings();
    // The full-diagram fit and measured geometry stay valid during a zoom drag.
    const entries=groups.map(({flows},index)=>({flows,index}));
    buildFollowCamera=options=>focusModel.camera(options,entries,area,calculations.components(state.components),
      id=>components.get(id),flow=>paths.get(flow.id),extras);
    followCamera=settings.follow?buildFollowCamera(settings):null;
    Object.assign(state.settings,overview);
    renderCanvas();renderToolbarState();
  }

  function fitToScreen(){
    if(state.ui.presentationMode){
      presentationAutoFit = true;
      refitPresentation();
      return;
    }
    if(!state.components.length) return resetZoom();
    const bounds = diagramBounds();
    const rect = els.svg.getBoundingClientRect();
    const padding = 70;
    const zx = (rect.width - padding*2) / bounds.width;
    const zy = (rect.height - padding*2) / bounds.height;
    const z = clamp(Math.min(zx, zy), MIN_ZOOM, MAX_ZOOM);
    state.settings.zoom = z;
    state.settings.panX = rect.width/2 - (bounds.x + bounds.width/2) * z;
    state.settings.panY = rect.height/2 - (bounds.y + bounds.height/2) * z;
    saveLocal(true);
    renderAll();
  }

  function diagramBounds(){
    const boxes = state.components.map(c => ({ x:c.x, y:c.y, x2:c.x+c.width, y2:c.y+c.height }));
    if(!state.ui.presentationMode) labelPlacements.forEach(b => boxes.push({x:b.x,y:b.y,x2:b.x+b.width,y2:b.y+b.height}));
    if(!boxes.length) return {x:0,y:0,width:100,height:100};
    const x = Math.min(...boxes.map(b => b.x));
    const y = Math.min(...boxes.map(b => b.y));
    const x2 = Math.max(...boxes.map(b => b.x2));
    const y2 = Math.max(...boxes.map(b => b.y2));
    return { x, y, width:Math.max(1,x2-x), height:Math.max(1,y2-y) };
  }

  function setZoom(newZoom, centerClient){
    if(state.ui.presentationMode) presentationAutoFit = false;
    const old = state.settings.zoom;
    const z = clamp(newZoom, state.ui.presentationMode ? .01 : MIN_ZOOM, MAX_ZOOM);
    const rect = els.svg.getBoundingClientRect();
    const cx = centerClient?.x ?? rect.left + rect.width/2;
    const cy = centerClient?.y ?? rect.top + rect.height/2;
    const world = screenToWorld({x:cx, y:cy});
    state.settings.zoom = z;
    state.settings.panX = cx - rect.left - world.x * z;
    state.settings.panY = cy - rect.top - world.y * z;
    if(Math.abs(old-z) > .001 && !state.ui.presentationMode)saveLocal(true,false,!!centerClient);
    renderAll();
  }

  function resetZoom(){
    if(state.ui.presentationMode){setZoom(1);return;}
    state.settings.zoom = 1;
    state.settings.panX = 80;
    state.settings.panY = 70;
    saveLocal(true);
    renderAll();
  }

  function diagramJsonString(){
    return JSON.stringify({...scenarios.portable(snapshot()),ui:state.ui}, null, 2);
  }

  function normalizedJsonFileName(name){
    let fileName = String(name || '').trim() || state.settings.diagramFileName || currentFileName || 'event-flow-designer.json';
    fileName = fileName.replace(/[\\/:*?"<>|]/g, '-');
    if(!fileName.toLowerCase().endsWith('.json')) fileName += '.json';
    return fileName;
  }

  function exportJson(){
    const data = diagramJsonString();
    downloadBlob(data, normalizedJsonFileName(currentFileName || state.settings.diagramFileName || 'event-flow-designer.json'), 'application/json');
  }

  async function loadDiagramFromText(text, sourceName='diagram'){
    if(state.ui.presentationMode) return false;
    try{
      const candidate = mergeDefaults(documents.normalizeDiagram(JSON.parse(text)));
      candidate.settings.diagramFileName = normalizedJsonFileName(sourceName || candidate.settings.diagramFileName);
      stopAnimation(false);
      liveTimeline.reset();
      resetConnectionDraft(false);
      sidebarTab = 'flow';
      flowPanel.newDiagram();
      state = candidate;
      currentFileName = candidate.settings.diagramFileName;
      clearSelection();
      pushHistory('import diagram',{replace:true});
      renderAll();
      const large=documents.allSteps(state).filter(f=>f.processingImageDataUrl && images.imageSize(f.processingImageDataUrl)>=images.largeImage);
      showToast(large.length?'Large processing images can increase file size. See File → Storage.':`Loaded ${sourceName}`);
      return true;
    }catch(err){
      alert(`Import failed: ${err.message}`);
      return false;
    }
  }

  function importJson(file){
    const reader = new FileReader();
    reader.onload = async () => {
      const ok = await loadDiagramFromText(reader.result, file?.name || 'imported diagram');
      if(ok){
        currentFileName = file?.name || state.settings.diagramFileName || 'event-flow-designer.json';
        updateStatus();
      }
    };
    reader.readAsText(file);
  }

  function exportSnapshot(scenarioId){
    const scenario=state.scenarios.find(s=>s.id===scenarioId);
    const flows=scenario.messageFlows,host=svgEl('svg',{width:1,height:1,'aria-hidden':'true'});
    elements.sync(state.components,calculations.components(state.components));
    const geometry=calculations.connections(flows,calculations.components(state.components));
    host.style.cssText='position:fixed;left:-10000px;top:0;pointer-events:none';
    // Capture portable geometry synchronously, without changing state or the live SVG.
    document.body.appendChild(host);
    try{
      const components=[...state.components].sort((a,b)=>Number(elements.attached(a.shape))-Number(elements.attached(b.shape)) || (a.zIndex||0)-(b.zIndex||0)).map(c=>{
        const group=svgEl('g',{});group.append(componentShapeEl(c),componentTextEl(c));host.appendChild(group);
        const b=group.getBBox(),clone=globalThis.MessageFlowImageExport.styledClone(group);
        clone.setAttribute('class','componentGroup');
        group.remove();
        return {...structuredClone(c),markup:new XMLSerializer().serializeToString(clone),bounds:{x:b.x,y:b.y,width:b.width,height:b.height}};
      });
      const paths=flows.map(flow=>{
        const path=geometry.get(flow.id),measure=svgEl('path',{d:path.d});host.appendChild(measure);
        const b=measure.getBBox(),length=measure.getTotalLength();measure.remove();
        return {...structuredClone(flow),...path,length,bounds:{x:b.x,y:b.y,width:b.width,height:b.height}};
      });
      const rect=els.svg.getBoundingClientRect();
      return {components,flows:paths,settings:{...documentSettings(),...scenario.playback},
        selectedIndex:scenario.id===state.activeScenarioId?Math.max(0,currentMessageIndex()):0,
        scenarioName:scenarios.isDefault(state)?'':scenario.name,
        issues:scenarios.issues(scenario,state.components),
        name:(currentFileName || 'Message flow').replace(/\.json$/i,''),
        viewport:{x:-state.settings.panX/state.settings.zoom,y:-state.settings.panY/state.settings.zoom,width:rect.width/state.settings.zoom,height:rect.height/state.settings.zoom}};
    }finally{host.remove();}
  }

  function openExport(){
    if(inlineEditor)closeInlineEditor(true);
    $('fileMenu').open=false;
    exportDialog.open(state.scenarios.map(({id,name})=>({id,name})),state.activeScenarioId,exportSnapshot);
  }

  function downloadBlob(content, filename, type){
    const blob = content instanceof Blob ? content : new Blob([content], {type});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showToast(message){
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add('show');
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  function connectionStyleName(style){
    return ({ straight:'Straight arrow', arc:'Curved arrow', angular:'Elbow arrow' }[style] || 'Arrow');
  }

  function resetConnectionDraft(keepConnectMode=false,restoreView=true){
    if(painter)setPainter(null);
    if(restoreView&&connectedDraft?.viewport)Object.assign(state.settings,connectedDraft.viewport);
    connectedPicker?.close();connectedDraft=null;connectTarget=null;precisePortsId=null;nameMessageFlowId=null;
    lastComponentClick = null;
    placement = null;
    connectSourceId = null;
    connectSourcePortId = null;
    connectChosenStyle = null;
    connectPreviewPoint = null;
    if(!keepConnectMode) state.settings.activeCanvasMode = 'select';
  }

  function openInlineEditor(value, worldBox, onCommit, multiline=true){
    closeInlineEditor(false);
    floatingToolbar.hide();
    const p = worldToScreen({x:worldBox.x, y:worldBox.y});
    inlineEditor = document.createElement(multiline ? 'textarea' : 'input');
    inlineEditor.className = 'inlineEditor';
    inlineEditor.value = value || '';
    inlineEditor.style.left = `${p.x}px`;
    inlineEditor.style.top = `${p.y}px`;
    inlineEditor.style.width = `${Math.max(120, worldBox.width * state.settings.zoom)}px`;
    inlineEditor.style.height = `${Math.max(34, worldBox.height * state.settings.zoom)}px`;
    document.body.appendChild(inlineEditor);
    inlineEditor.focus();
    inlineEditor.select();
    const commit = () => closeInlineEditor(true);
    inlineEditor.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if(e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)){ e.preventDefault(); commit(); }
      if(e.key === 'Escape'){ e.preventDefault(); closeInlineEditor(false); }
    });
    inlineEditor.addEventListener('blur', commit);
    inlineEditor._commit = onCommit;
  }

  function closeInlineEditor(commit){
    if(!inlineEditor) return;
    const editor = inlineEditor;
    inlineEditor = null;
    if(commit && editor._commit) editor._commit(editor.value);
    editor.remove();
    renderSelectionTools();
  }

  function loadExample(){
    if(state.components.length || state.messageFlows.length || !scenarios.isDefault(state)){
      if(!confirm('Replace current diagram with the example?')) return;
    }
    resetConnectionDraft(false);
    sidebarTab = 'flow';
    flowPanel.newDiagram();
    stopAnimation(false);
    liveTimeline.reset();
    state = defaultState();
    state.settings.diagramFileName = 'Order flow example.json';
    state.settings.showScenarioNameInPresentation=true;
    currentFileName = state.settings.diagramFileName || 'event-flow-designer.json';
    const exampleProcessingImage = (title, subtitle, icon, color) => {
      const escapeXml = value => String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#f8fafc"/>
            <stop offset="100%" stop-color="#e0f2fe"/>
          </linearGradient>
          <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#0f172a" flood-opacity="0.16"/>
          </filter>
        </defs>
        <rect width="960" height="540" rx="28" fill="url(#bg)"/>
        <rect x="88" y="84" width="784" height="372" rx="34" fill="#ffffff" filter="url(#shadow)"/>
        <circle cx="190" cy="270" r="76" fill="${color}" opacity="0.16"/>
        <circle cx="190" cy="270" r="52" fill="${color}"/>
        <text x="190" y="292" text-anchor="middle" font-size="58" font-family="Arial, sans-serif">${escapeXml(icon)}</text>
        <text x="300" y="230" font-size="42" font-weight="800" fill="#0f172a" font-family="Inter, Arial, sans-serif">${escapeXml(title)}</text>
        <text x="300" y="288" font-size="24" fill="#334155" font-family="Inter, Arial, sans-serif">${escapeXml(subtitle)}</text>
        <path d="M300 328 H790" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
        <text x="300" y="374" font-size="22" fill="#64748b" font-family="Inter, Arial, sans-serif">Processing action shown during presentation</text>
      </svg>`;
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    };
    const comps = [
      {
        id:id('cmp'), name:'Web UI', shape:'roundedRectangle', x:84, y:196, width:150, height:84,
        fillColor:'#dbeafe', borderColor:'#2563eb', textColor:'#0f172a', borderWidth:2, zIndex:10
      },
      {
        id:id('cmp'), name:'Order Service', shape:'roundedRectangle', x:380, y:104, width:188, height:88,
        fillColor:'#ecfeff', borderColor:'#0891b2', textColor:'#0f172a', borderWidth:2, zIndex:12
      },
      {
        id:id('cmp'), name:'Inventory Service', shape:'roundedRectangle', x:830, y:88, width:192, height:88,
        fillColor:'#dcfce7', borderColor:'#16a34a', textColor:'#0f172a', borderWidth:2, zIndex:13
      },
      {
        id:id('cmp'), name:'Payment Service', shape:'roundedRectangle', x:830, y:256, width:192, height:88,
        fillColor:'#ffedd5', borderColor:'#ea580c', textColor:'#0f172a', borderWidth:2, zIndex:14
      },
      {
        id:id('cmp'), name:'Notification Service', shape:'roundedRectangle', x:380, y:284, width:186, height:88,
        fillColor:'#f3e8ff', borderColor:'#9333ea', textColor:'#0f172a', borderWidth:2, zIndex:15
      }
    ];
    state.components = comps;
    const byName = Object.fromEntries(comps.map(c => [c.name, c.id]));

    const defs = [
      {
        source:'Web UI', target:'Order Service', message:'Submit Order', action:'Validate order and create a new order',
        color:'#2563eb', sourcePortId:makePortId('right', 0.5), targetPortId:makePortId('left', 0.5),
        controlPoint:{ x:286, y:212 },
        image:exampleProcessingImage('Validate order', 'Create order and reserve an order ID', '📝', '#2563eb')
      },
      {
        source:'Order Service', target:'Inventory Service', message:'Reserve Stock', action:'Check availability and reserve items',
        color:'#16a34a', sourcePortId:makePortId('right', 0.34), targetPortId:makePortId('left', 0.34),
        controlPoint:{ x:692, y:96 },
        image:exampleProcessingImage('Reserve stock', 'Check item availability in inventory', '📦', '#16a34a')
      },
      {
        source:'Inventory Service', target:'Order Service', message:'Stock Reserved', action:'Update the order with the reservation result',
        color:'#0f766e', sourcePortId:makePortId('left', 0.72), targetPortId:makePortId('right', 0.7),
        controlPoint:{ x:700, y:220 },
        image:exampleProcessingImage('Confirm reservation', 'Return stock reservation result', '✅', '#0f766e')
      },
      {
        source:'Order Service', target:'Payment Service', message:'Payment Request', action:'Authorize the payment',
        color:'#d97706', sourcePortId:makePortId('right', 0.84), targetPortId:makePortId('left', 0.28),
        controlPoint:{ x:706, y:232 },
        image:exampleProcessingImage('Authorize payment', 'Send payment request to provider', '💳', '#d97706')
      },
      {
        source:'Payment Service', target:'Order Service', message:'Payment Authorized', action:'Mark the order as paid',
        color:'#b45309', sourcePortId:makePortId('left', 0.7), targetPortId:makePortId('right', 0.96),
        controlPoint:{ x:700, y:360 },
        image:exampleProcessingImage('Payment authorized', 'Mark the order as paid', '🔐', '#b45309')
      },
      {
        source:'Order Service', target:'Notification Service', message:'Send Confirmation', action:'Create and dispatch the customer confirmation',
        color:'#9333ea', sourcePortId:makePortId('bottom', 0.42), targetPortId:makePortId('top', 0.56),
        controlPoint:{ x:480, y:246 },
        image:exampleProcessingImage('Prepare confirmation', 'Create the customer confirmation message', '✉️', '#9333ea')
      },
      {
        source:'Notification Service', target:'Web UI', message:'Confirmation Ready', action:'Show the order confirmation to the customer',
        color:'#7c3aed', sourcePortId:makePortId('left', 0.48), targetPortId:makePortId('bottom', 0.68),
        controlPoint:{ x:236, y:402 },
        image:exampleProcessingImage('Show confirmation', 'Display the confirmation in the Web UI', '🖥️', '#7c3aed')
      }
    ];

    const makeSteps=steps=>structuredClone(steps).map((d, i) => ({
      id:id('flow'),
      sourceComponentId:byName[d.source],
      targetComponentId:byName[d.target],
      messageText:d.message,
      sequenceNumber:i+1,
      actionText:d.action,
      processingImageDataUrl:d.image || '',
      notes:'',
      connectionStyle:'arc',
      style:{ color:d.color, thickness:2.8, textColor:'#0f172a' },
      sourcePortId:d.sourcePortId,
      targetPortId:d.targetPortId,
      timing:'afterPrevious',
      controlPoint:d.controlPoint,
      hiddenInDrawingMode:false,
      visibleInEditor:true
    }));

    const success=scenarios.active(state);
    success.name='Successful order';
    success.description='Reserve stock, authorize payment and confirm the order.';
    success.messageFlows=makeSteps(defs);
    const declined=[
      ...defs.slice(0,4),
      {...defs[4],message:'Payment Declined',action:'Mark the order as unpaid and cancel the reservation',
        color:'#be123c',image:exampleProcessingImage('Payment declined','Payment was not authorized','×','#be123c')},
      {...defs[1],message:'Release Stock',action:'Return the reserved items to available stock',
        controlPoint:{x:688,y:42},color:'#b45309',image:exampleProcessingImage('Release stock','Return reserved items to inventory','↩','#b45309')},
      {source:'Order Service',target:'Web UI',message:'Order Rejected',action:'Ask the customer to try a different payment method',
        sourcePortId:makePortId('left',.8),targetPortId:makePortId('right',.82),controlPoint:{x:270,y:316},
        color:'#be123c',image:exampleProcessingImage('Order rejected','Choose another payment method','!','#be123c')}
    ];
    state.scenarios.push({id:id('scenario'),name:'Payment declined',description:'Release reserved stock and ask for another payment method.',
      messageFlows:makeSteps(declined),playback:{...success.playback,showProcessingActionInPresentation:true}});
    fitInitialExample();
    pushHistory('load example diagram',{replace:true});
    renderAll();
  }

  function fitInitialExample(){
    state.settings.zoom = .82;
    state.settings.panX = 28;
    state.settings.panY = 34;
  }

  function layoutItems(){
    return selectionLayout.targets(state.components,state.ui.selectedComponentIds);
  }

  function renderLayoutMenu(){
    $('layoutMenu').innerHTML=layoutControls.html(layoutItems(),escapeHtml,true);
  }

  function beginLayout(items){
    return selectionLayout.begin(items,state.components,documents.allSteps(state),selectionMembers());
  }

  function closeLayoutMenu(){
    $('selectionTools').open=false;
    $('selectionTools').querySelector('summary').focus({preventScroll:true});
  }

  function onLayoutClick(e){
    const button=e.target.closest('button[data-layout]');
    if(!button || button.disabled || !canEditSelection())return;
    arrangeSelection(button.dataset.layout);
    if(e.currentTarget===$('layoutMenu'))closeLayoutMenu();
    else els.propertiesPanel.querySelector(`[data-layout="${button.dataset.layout}"]`)?.focus({preventScroll:true});
  }

  function arrangeSelection(action){
    const items=layoutItems();
    if(items.length<2)return;
    const layout=beginLayout(items);
    const error=layout.apply(action);
    if(error)showToast(error);
    else if(layout.changed()){
      pushHistory(layoutControls.description(action));
      renderAll();
    }
  }

  function bringToFront(){
    state.ui.selectedComponentIds.forEach(cid => { const c = findComponent(cid); if(c) c.zIndex = nextZ(); });
    pushHistory('bring to front'); renderAll();
  }

  function sendToBack(){
    state.ui.selectedComponentIds.forEach(cid => { const c = findComponent(cid); if(c) c.zIndex = 0; });
    state.components.sort((a,b)=>(a.zIndex||0)-(b.zIndex||0)).forEach((c,i)=>c.zIndex=i+1);
    pushHistory('send to back'); renderAll();
  }

  function uploadImageForFlow(flowId){
    const flow = findFlow(flowId);
    if(!flow) return;
    const session = flowEditorOriginalAll;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/jpg,image/gif,image/svg+xml,image/webp';
    input.onchange = () => {
      const file = input.files?.[0];
      if(!file) return;
      if(!/^image\/(png|jpeg|jpg|gif|svg\+xml|webp)$/.test(file.type)) return showToast('Unsupported image format');
      if(file.size>=images.largeImage && !confirm('This image is '+images.format(file.size)+'. It will increase browser storage and the size of exported JSON. Attach it anyway?'))return;
      const reader = new FileReader();
      reader.onerror=()=>showToast('The image could not be read. Try a different file.');
      reader.onload = () => {
        if(state.ui.presentationMode || session !== flowEditorOriginalAll || findFlow(flowId) !== flow) return;
        flow.processingImageDataUrl = reader.result;
        pushHistory('upload image');
        renderAll();
        if(els.flowEditorModal?.classList.contains('open') && state.ui.selectedFlowId === flow.id) populateFlowEditor(flow);
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function startConnectionFromSource(componentId, portId=null){
    lastComponentClick = null;
    const component = findComponent(componentId);
    if(!canConnect(component) || state.ui.presentationMode) return false;
    connectSourceId = componentId;
    // The toolbar has no directional handle. Leave the port automatic until
    // a destination is chosen, just as in the connection editor.
    connectSourcePortId = portId;
    placement = null;
    connectChosenStyle = state.settings.defaultConnectionStyle || 'straight';
    connectPreviewPoint = portId ? portPosition(component,portId) : null;
    state.settings.activeCanvasMode = 'connect';
    state.ui.selectedComponentIds = [componentId];
    state.ui.selectedFlowId = null;
    renderAll();
    return true;
  }

  function handleConnectionPortClick(port){
    if(!port || state.ui.presentationMode) return false;
    const cid = port.componentId;
    const component = findComponent(cid);
    if(!component) return false;

    if(!connectSourceId || !connectChosenStyle){
      return startConnectionFromSource(cid, port.portId);
    }

    addFlow(connectSourceId, cid, connectSourcePortId, port.portId, connectChosenStyle);
    return true;
  }

  function geometryDrag(){
    return drag?.type==='move' || drag?.type==='resize';
  }

  function editingDrag(){
    return geometryDrag() || drag?.type==='label' || drag?.type==='bend' || drag?.type==='endpoint';
  }

  function onSvgPointerDown(e){
    if(editingDrag())return;
    closeContextMenu();
    if(e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    const target = e.target;
    const world = screenToWorld(e);

    if(painter && e.button===0 && !spaceDown){
      const component=findComponent(componentIdFromTarget(target));
      const flow=findFlow(flowIdFromTarget(target));
      e.preventDefault();
      if(component||flow)pasteFormat(component?[component]:[],flow);
      else setPainter(null);
      return;
    }

    if(state.ui.presentationMode || state.settings.activeCanvasMode === 'pan' || e.button === 1 || e.button === 2 || (e.spaceKeyTempPan === true)){
      drag = { type:'pan', startX:e.clientX, startY:e.clientY, panX:state.settings.panX, panY:state.settings.panY };
      els.svg.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }

    if(state.ui.presentationMode) return;
    const quickHandle=target.closest?.('.quickConnect');
    if(quickHandle){
      startConnectionFromSource(quickHandle.dataset.id,makePortId(quickHandle.dataset.side,.5));
      drag={type:'connection',quick:true,startClientX:e.clientX,startClientY:e.clientY,moved:false};
      els.svg.setPointerCapture(e.pointerId);e.preventDefault();return;
    }
    if(placement){
      e.preventDefault();
      commitPlacement(world);
      return;
    }

    const label = target.closest?.('.flowLabelGroup');
    if(label){
      const flow = findFlow(label.dataset.id), box = labelPlacements.get(label.dataset.id);
      if(!flow || !box) return;
      const path = connectionPath(flow);
      selectFlow(flow.id);
      drag = {type:'label', pointerId:e.pointerId, flowId:flow.id, startWorld:world, startClientX:e.clientX, startClientY:e.clientY,
        original:flow.labelOffset,
        origin:{x:box.x+box.width/2-path.labelX,y:box.y+box.height/2-path.labelY}, moved:false};
      els.svg.setPointerCapture(e.pointerId);
      e.preventDefault(); renderAll(); return;
    }

    const bendHandle = target.closest?.('.flowBendHandle');
    if(bendHandle){
      const flow = findFlow(bendHandle.dataset.flowId);
      if(flow){
        selectFlow(flow.id);
        drag = {
          type:'bend',
          pointerId:e.pointerId,
          flowId:flow.id,
          startWorld:world,
          original:flow.controlPoint,
          moved:false
        };
        els.svg.setPointerCapture(e.pointerId);
        renderAll();
        e.stopPropagation();
        return;
      }
    }

    const endpointHandle = target.closest?.('.flowEndpointHandle');
    if(endpointHandle){
      const flow = findFlow(endpointHandle.dataset.flowId);
      if(flow){
        selectFlow(flow.id);
        drag = {
          type:'endpoint',
          pointerId:e.pointerId,
          flowId:flow.id,
          end:endpointHandle.dataset.end === 'source' ? 'source' : 'target',
          currentWorld:world
        };
        els.svg.setPointerCapture(e.pointerId);
        renderAll();
        e.stopPropagation();
        return;
      }
    }

    const clickedPort = portFromTarget(target);
    if(clickedPort){
      if(connectSourceId) handleConnectionPortClick(clickedPort);
      else {
        startConnectionFromSource(clickedPort.componentId, clickedPort.portId);
        drag = {type:'connection', startClientX:e.clientX, startClientY:e.clientY, moved:false};
        els.svg.setPointerCapture(e.pointerId);
      }
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    const connectionComponentId = componentIdFromTarget(target);
    if(connectionComponentId && connectSourceId && connectChosenStyle){
      const destination=resolveComponentPortFromPointer(e);
      if(destination)addFlow(connectSourceId, destination.componentId, connectSourcePortId, destination.portId, connectChosenStyle);
      e.stopPropagation();
      return;
    }

    if(connectSourceId && !connectSourcePortId){
      e.preventDefault();
      openConnectedPicker(world);
      return;
    }

    if(state.settings.activeCanvasMode === 'connect'){
      const cid = connectionComponentId;
      if(cid){
        const component = findComponent(cid);
        const clickedPortId = component ? centeredPortIdFromPoint(component, world) : null;
        if(!connectSourceId || !connectChosenStyle){
          startConnectionFromSource(cid, clickedPortId);
        }else{
          addFlow(connectSourceId, cid, connectSourcePortId, clickedPortId, connectChosenStyle);
        }
      }
      return;
    }

    if(target.classList.contains('resizeHandle')){
      const handle=target.dataset.handle;
      const items=layoutItems();
      // Single-package handles resize just the container. A shared frame
      // includes its contents, as in the multi-selection layout commands.
      const members=target.closest('.selectionFrame')?selectionMembers():new Set([target.dataset.id]);
      const layout=selectionLayout.begin(items,state.components,documents.allSteps(state),members);
      drag={type:'resize',handle,pointerId:e.pointerId,startWorld:world,layoutItems:items,layout,members};
      floatingToolbar.hide();
      e.preventDefault();
      els.svg.setPointerCapture(e.pointerId);
      e.stopPropagation();
      return;
    }

    const fid = flowIdFromTarget(target);
    if(fid){
      selectFlow(fid);
      drag = null;
      renderAll();
      return;
    }

    const cid = componentIdFromTarget(target);
    if(cid){
      // Pointer selection uses canvas shortcuts. Tab can still focus a component
      // or port for keyboard connections, even when its SVG node is retained.
      e.preventDefault();
      els.svg.focus({preventScroll:true});
      sidebarTab = 'properties';
      const ctrlDragCopy = (e.ctrlKey || e.metaKey) && !e.shiftKey;
      if(ctrlDragCopy){
        const baseIds = isSelectedComponent(cid) ? [...state.ui.selectedComponentIds] : [cid];
        // A modifier click toggles selection; only crossing the drag threshold copies.
        drag = {
          type:'move', pointerId:e.pointerId, startWorld:world, pendingCopyIds:baseIds,
          previousSelection:[...state.ui.selectedComponentIds], previousFlow:state.ui.selectedFlowId,
          modifiedClick:true, clickComponentId:cid, moved:false,
          startClientX:e.clientX, startClientY:e.clientY
        };
        els.svg.setPointerCapture(e.pointerId);
        renderAll();
        return;
      }
      if(!isSelectedComponent(cid)) selectComponent(cid, e.shiftKey || e.ctrlKey || e.metaKey);
      else if(e.shiftKey || e.ctrlKey || e.metaKey) selectComponent(cid, true);
      const members=selectionMembers();
      drag = {
        type:'move',pointerId:e.pointerId,members,
        startWorld:world,
        movement:beginMove(members,cid),
        clickComponentId:cid,
        modifiedClick:e.shiftKey || e.ctrlKey || e.metaKey,
        moved:false,
        startClientX:e.clientX,
        startClientY:e.clientY
      };
      els.svg.setPointerCapture(e.pointerId);
      renderAll();
      return;
    }

    clearSelection();
    drag = { type:'selectBox', startWorld:world, currentWorld:world };
    els.svg.setPointerCapture(e.pointerId);
    renderAll();
  }

  function beginComponentCopyDrag(){
    const {repeat,idMap,flowCopies}=cloneSelection(selectionMembers(drag.pendingCopyIds),false);
    drag.movement=beginMove(repeat.ids,idMap.get(drag.clickComponentId));
    drag.members=repeat.ids;
    drag.copyDrag=repeat;
    drag.copiedFlowIds=flowCopies.map(f=>f.id);
    delete drag.pendingCopyIds;
  }

  function previewGeometry(dx,dy,free){
    if(!drag.preview){
      drag.layoutItems ||= layoutItems();
      if(state.settings.smartGuides && !animation.running && drag.layoutItems.length){
        const frame=drag.layout?.frame || selectionLayout.bounds(drag.layoutItems);
        drag.matcher=smartGuides.begin(frame,state.components,drag.members,drag.handle,state.settings.zoom);
      }
    }
    drag.preview={dx,dy,free};
    // Recompute from the original geometry on every change of Alt, even
    // when the pointer is stationary. Never snap an already adjusted value.
    const adjust=free ? value=>value : drag.matcher?.snapper(dx,dy,snap) || snap;
    if(drag.layout){
      drag.layout.resize(drag.handle,dx,dy,adjust);
      const dimensions=els.propertiesPanel.querySelector('.sizeReference span:last-child');
      if(dimensions)dimensions.textContent=layoutControls.dimensions(drag.layoutItems[0]);
    }else{
      drag.movement.move(dx,dy,{snap:adjust});
    }
    drag.guides=!free && drag.matcher ? drag.matcher.describe(selectionLayout.bounds(drag.layoutItems)) : [];
    renderCanvas();
    if(drag.type==='move')updateStatus();
  }

  function onSvgPointerMove(e){
    if(editingDrag() && drag.pointerId!==e.pointerId)return;
    const world = screenToWorld(e);
    if(connectedDraft)return;
    if(placement && !drag){
      placement.point = world;
      renderPlacementPreview();
      return;
    }
    if(!drag){
      if(connectSourceId && connectChosenStyle){
        updateConnectionPreview(e,world);
        updateStatus();
      }
      return;
    }
    if(drag.type === 'label'){
      if(Math.hypot(e.clientX-drag.startClientX,e.clientY-drag.startClientY) > 4) drag.moved = true;
      if(drag.moved){
        findFlow(drag.flowId).labelOffset = {x:drag.origin.x + world.x-drag.startWorld.x,y:drag.origin.y + world.y-drag.startWorld.y};
        renderCanvas();
      }
      return;
    }
    if(drag.type === 'pan'){
      if(state.ui.presentationMode && presentationAutoFit && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>1){
        presentationAutoFit=false;
        renderPresentationControls();
      }
      state.settings.panX = drag.panX + (e.clientX - drag.startX);
      state.settings.panY = drag.panY + (e.clientY - drag.startY);
      renderCanvas();
      return;
    }
    if(drag.type === 'connection'){
      if(Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 4) drag.moved = true;
      updateConnectionPreview(e,world);
      return;
    }
    if(drag.type === 'endpoint'){
      drag.currentWorld = world;
      renderCanvas();
      updateStatus();
      return;
    }
    if(drag.type === 'bend'){
      const flow = findFlow(drag.flowId);
      if(flow){
        if(Math.hypot(world.x - drag.startWorld.x, world.y - drag.startWorld.y) > 1) drag.moved = true;
        if(drag.moved)flow.controlPoint = { x:world.x, y:world.y };
      }
      renderCanvas();
      updateStatus();
      return;
    }
    if(geometryDrag()){
      if(drag.type==='move'){
        if(Math.hypot(e.clientX-drag.startClientX,e.clientY-drag.startClientY)>4)drag.moved=true;
        if(!drag.moved)return;
        if(drag.pendingCopyIds)beginComponentCopyDrag();
      }
      previewGeometry(world.x-drag.startWorld.x,world.y-drag.startWorld.y,e.altKey);
      return;
    }

    if(drag.type === 'selectBox'){
      drag.currentWorld = world;
      renderCanvas();
    }
  }

  function cancelEditingDrag(){
    if(!editingDrag())return false;
    const cancelled=drag;
    drag=null;
    if(els.svg.hasPointerCapture(cancelled.pointerId))els.svg.releasePointerCapture(cancelled.pointerId);
    if(cancelled.type==='label' || cancelled.type==='bend'){
      const flow=findFlow(cancelled.flowId);
      const field=cancelled.type==='label'?'labelOffset':'controlPoint';
      if(cancelled.original===undefined)delete flow[field];
      else flow[field]=cancelled.original;
    }else if(cancelled.copyDrag){
      state.components=state.components.filter(c=>!cancelled.copyDrag.ids.has(c.id));
      state.messageFlows=state.messageFlows.filter(f=>!cancelled.copiedFlowIds.includes(f.id));
      state.ui.selectedComponentIds = cancelled.previousSelection;
      state.ui.selectedFlowId = cancelled.previousFlow;
    }else if(cancelled.type==='resize'){
      cancelled.layout.cancel();
    }else{
      cancelled.movement?.cancel();
    }
    renderAll();return true;
  }

  function onSvgPointerUp(e){
    if(!drag) return;
    if(editingDrag() && drag.pointerId!==e.pointerId)return;
    if(e.type === 'pointercancel' && cancelEditingDrag()) return;
    const finishedDrag = drag;
    if(finishedDrag.type === 'label'){
      drag = null;
      try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
      if(finishedDrag.moved){
        pushHistory('move label'); lastLabelClick = null;
      }else{
        const doubleClick = lastLabelClick?.id === finishedDrag.flowId && e.timeStamp-lastLabelClick.time < 450;
        lastLabelClick = {id:finishedDrag.flowId,time:e.timeStamp};
        if(doubleClick){ lastLabelClick = null; renameFlow(finishedDrag.flowId); return; }
      }
      renderAll(); focusFlowLabel(finishedDrag.flowId); return;
    }
    if(finishedDrag.type === 'connection'){
      drag = null;
      try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
      if(e.type === 'pointercancel') resetConnectionDraft(false);
      else if(finishedDrag.moved){
        const drop = resolveComponentPortFromPointer(e);
        if(drop) addFlow(connectSourceId, drop.componentId, connectSourcePortId, drop.portId, connectChosenStyle);
        else {
          const hit=document.elementFromPoint(e.clientX,e.clientY);
          if(hit && els.svg.contains(hit) && !componentIdFromTarget(hit))openConnectedPicker(screenToWorld(e));
          else resetConnectionDraft(false);
        }
      }
      else if(finishedDrag.quick)openConnectedPicker();
      renderAll();
      return;
    }

    if(finishedDrag.type === 'move'){
      drag = null;
      try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
      if(finishedDrag.pendingCopyIds){
        selectComponent(finishedDrag.clickComponentId, true);
        lastComponentClick = null;
        renderAll();
        return;
      }
      if(!finishedDrag.moved && finishedDrag.clickComponentId && !finishedDrag.modifiedClick){
        selectComponent(finishedDrag.clickComponentId, false);
        const doubleClick = lastComponentClick?.id === finishedDrag.clickComponentId
          && e.timeStamp - lastComponentClick.time < 450
          && Math.hypot(e.clientX - lastComponentClick.x, e.clientY - lastComponentClick.y) < 5;
        lastComponentClick = {id:finishedDrag.clickComponentId, time:e.timeStamp, x:e.clientX, y:e.clientY};
        if(doubleClick){
          lastComponentClick = null;
          renameComponent(finishedDrag.clickComponentId);
          return;
        }
      }else lastComponentClick = null;
      if(finishedDrag.copyDrag)repeatCopy=finishedDrag.copyDrag;
      if(finishedDrag.copyDrag || finishedDrag.movement.changed())pushHistory(componentAction(finishedDrag.copyDrag?'copy':'move'));
      renderAll();
      return;
    }

    if(finishedDrag.type === 'endpoint'){
      const changed = reconnectFlowEndpointFromPointer(finishedDrag, e);
      drag = null;
      try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
      if(changed) pushHistory('reconnect endpoint');
      renderAll();
      return;
    }

    if(finishedDrag.type === 'bend'){
      drag = null;
      try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
      if(finishedDrag.moved) pushHistory('adjust connection bend');
      renderAll();
      return;
    }

    drag = null;
    if(finishedDrag.type === 'resize'){
      if(finishedDrag.layout.changed())pushHistory(componentAction('resize'));
    }else if(finishedDrag.type === 'pan'){
      saveLocal(true);
    }else if(finishedDrag.type === 'selectBox'){
      selectByBox(finishedDrag.startWorld, finishedDrag.currentWorld);
    }
    drag = null;
    try{ els.svg.releasePointerCapture(e.pointerId); }catch{}
    renderAll();
  }

  function reconnectFlowEndpointFromPointer(endpointDrag, pointerEvent){
    const flow = findFlow(endpointDrag.flowId);
    if(!flow) return false;
    const drop = resolveComponentPortFromPointer(pointerEvent);
    if(!drop || !findComponent(drop.componentId)){
      showToast('Drop on a component or connection point to reconnect.');
      return false;
    }
    return reconnect(flow,endpointDrag.end,drop);
  }

  function resolveComponentPortFromPointer(pointerEvent){
    const el = document.elementFromPoint(pointerEvent.clientX, pointerEvent.clientY) || pointerEvent.target;
    const rect=els.svg.getBoundingClientRect();
    if(!el || !els.svg.contains(el) || pointerEvent.clientX<rect.left || pointerEvent.clientX>rect.right || pointerEvent.clientY<rect.top || pointerEvent.clientY>rect.bottom)return null;
    const explicitPort = portFromTarget(el);
    if(explicitPort && canConnect(findComponent(explicitPort.componentId))) return explicitPort;
    const componentId = componentIdFromTarget(el);
    const component = findComponent(componentId);
    const world = screenToWorld(pointerEvent),source=findComponent(connectSourceId);
    let target=canConnect(component)?component:null;
    if(!target){
      const margin=18/state.settings.zoom;
      target=state.components.filter(c=>canConnect(c)&&c.id!==connectSourceId)
        .map(c=>({c,d:Math.hypot(Math.max(c.x-world.x,0,world.x-c.x-c.width),Math.max(c.y-world.y,0,world.y-c.y-c.height))}))
        .filter(item=>item.d<=margin).sort((a,b)=>a.d-b.d)[0]?.c;
    }
    if(!target)return null;
    if(source && !connectSourcePortId){
      return {componentId:target.id,portId:source===target?null:bestPortToward(target,source)};
    }
    const toward=source?portPosition(source,connectSourcePortId):world;
    return {componentId:target.id,portId:nearestPortId(target,toward)};
  }

  function updateConnectionPreview(event,world){
    connectTarget=resolveComponentPortFromPointer(event);
    connectPreviewPoint=connectTarget?portPosition(findComponent(connectTarget.componentId),connectTarget.portId):world;
    els.overlayLayer.querySelectorAll('.connectionDraftPreview,.connectionDraftDot,.connectionTargetOutline').forEach(node=>node.remove());
    renderConnectionDraftPreview();
  }

  function selectByBox(a,b){
    const box = { x:Math.min(a.x,b.x), y:Math.min(a.y,b.y), x2:Math.max(a.x,b.x), y2:Math.max(a.y,b.y) };
    selectComponents(state.components.filter(c => c.x < box.x2 && c.x+c.width > box.x && c.y < box.y2 && c.y+c.height > box.y));
  }

  function selectComponents(components){
    state.ui.selectedComponentIds=components.map(c=>c.id);
    if(components.length>1)sidebarTab='properties';
    state.ui.selectedFlowId = null;
  }

  function portFromTarget(target){
    const portEl = target.closest?.('.componentPort');
    if(!portEl) return null;
    return { componentId: portEl.dataset.id, portId: portEl.dataset.port };
  }

  function componentIdFromTarget(target){
    if(!target)return null;
    return target.closest?.('.componentGroup')?.dataset.id || target.dataset?.id && findComponent(target.dataset.id)?.id;
  }
  function flowIdFromTarget(target){
    return target.closest?.('.flowPath,.flowLabel,.flowLabelGroup')?.dataset.id || target.dataset?.id && findFlow(target.dataset.id)?.id;
  }

  function renameComponent(cid){
    const c = findComponent(cid);
    if(!c) return;
    selectComponent(cid,false);
    openInlineEditor(c.name, { x:c.x+10, y:c.y+c.height/2-18, width:c.width-20, height:38 }, (value) => {
      c.name = value.trim() || c.name;
      pushHistory('rename component'); renderAll();
    }, false);
    renderAll();
  }

  function focusFlowLabel(flowId){
    Array.from(els.labelsLayer.querySelectorAll('.flowLabelGroup')).find(label => label.dataset.id === flowId)?.focus({preventScroll:true});
  }

  function renameFlow(flowId){
    const f = findFlow(flowId), box = labelPlacements.get(flowId);
    if(!f || !box) return;
    selectFlow(flowId);
    openInlineEditor(f.messageText, box, value => {
      f.messageText = value.trim() || f.messageText;
      pushHistory('rename message'); renderAll();
    }, false);
  }

  function resetLabel(flowId){
    const flow = findFlow(flowId);
    if(!flow?.labelOffset) return;
    delete flow.labelOffset;
    pushHistory('reset label position'); renderAll();
  }

  function onSvgDblClick(e){
    if(painter || inlineEditor || state.ui.presentationMode || placement || connectSourceId || portFromTarget(e.target)) return;
    // Selection repaints SVG children between clicks. Hit-test the current node
    // because the browser may dispatch the double-click on their SVG ancestor.
    const target = document.elementFromPoint(e.clientX, e.clientY) || e.target;
    const cid = componentIdFromTarget(target);
    if(cid){
      renameComponent(cid);
      return;
    }
    const fid = flowIdFromTarget(target);
    if(fid){
      renameFlow(fid);
    }
  }

  function onWheel(e){
    if(e.ctrlKey || e.metaKey){
      e.preventDefault();
      if(editingDrag())return;
      const factor = e.deltaY < 0 ? 1.08 : 0.925;
      setZoom(state.settings.zoom * factor, {x:e.clientX, y:e.clientY});
    }
  }

  let spaceDown = false;
  function canEditSelection(){
    return state.ui.selectedComponentIds.length>0 && !state.ui.presentationMode &&
      !animation.running && !drag && !placement && !connectSourceId && !spaceDown;
  }

  function beginSelectionNudge(){
    const movement=beginMove(selectionMembers());
    lastComponentClick=null;
    return {
      amount:shift=>shift?10:1,
      preview(dx,dy){movement.move(dx,dy);renderCanvas();},
      cancel(){movement.cancel();renderCanvas();},
      commit(){
        if(!movement.changed())return;
        pushHistory(componentAction('move'));
        renderToolbarState();
        renderDurations();
        if(selectedComponent()?.attachment){renderProperties();associateLabels(els.propertiesPanel);}
      }
    };
  }

  function beginLabelNudge(flowId){
    const flow=findFlow(flowId),box=labelPlacements.get(flowId),path=connectionPath(flow);
    const original=flow.labelOffset;
    const x=box.x+box.width/2-path.labelX,y=box.y+box.height/2-path.labelY;
    selectFlow(flowId);
    function restore(){
      if(original===undefined)delete flow.labelOffset;
      else flow.labelOffset=original;
      renderAll();
      focusFlowLabel(flowId);
    }
    return {
      amount:shift=>shift?20:5,
      preview(dx,dy){
        if(!dx && !dy)return restore();
        flow.labelOffset={x:x+dx,y:y+dy};
        renderAll();
        focusFlowLabel(flowId);
      },
      cancel:restore,
      commit(){pushHistory('move label');}
    };
  }

  function handleEditingShortcut(e){
    if(e.defaultPrevented || e.isComposing || e.altKey || library?.isOpen() ||
      appearance?.isOpen() || flowReorder?.active() || drag || placement || connectSourceId || spaceDown) return false;
    const mod=e.ctrlKey||e.metaKey;
    if(mod && e.shiftKey && ['c','v'].includes(e.key.toLowerCase())){
      e.preventDefault();
      if(!e.repeat && !animation.running){
        if(e.key.toLowerCase()==='c')copyFormat();
        else pasteFormat(selectedComponents(),selectedFlow());
      }
      return true;
    }
    if(!mod && e.key==='?'){
      e.preventDefault();
      closeContextMenu();
      if(!e.repeat)shortcuts.open();
      return true;
    }
    if(!canEditSelection())return false;
    if(mod && !e.shiftKey && e.key.toLowerCase()==='d'){
      e.preventDefault();
      if(!e.repeat)duplicateSelection();
      return true;
    }
    const canvasFocus=e.target===document.body || e.target===els.svg || e.target.matches?.('.componentGroup.selected');
    if(!mod && nudge.isArrow(e.key) && canvasFocus){
      e.preventDefault();
      nudge.press(e,beginSelectionNudge);
      return true;
    }
    return false;
  }
  function handleZoomShortcut(e){
    if(!e.ctrlKey && !e.metaKey) return false;
    if(e.key === '+' || e.key === '=') setZoom(state.settings.zoom * 1.12);
    else if(e.key === '-') setZoom(state.settings.zoom / 1.12);
    else if(e.key === '0') resetZoom();
    else return false;
    e.preventDefault();
    return true;
  }

  function onPresentationKeyDown(e){
    if(e.key === 'Escape'){
      e.preventDefault();
      if(document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
      else togglePresentation(false);
      return;
    }
    if(isTextEditing() || handleZoomShortcut(e)) return;
    if(e.code === 'Space' && !e.target.closest?.('button,summary,a')){
      e.preventDefault();
      if(!e.repeat) pauseResume();
    }else if(e.key === 'ArrowRight' || e.key === 'ArrowLeft'){
      e.preventDefault();
      moveMessage(e.key === 'ArrowRight' ? 1 : -1);
    }else if(e.key === 'Delete' || e.key === 'Backspace' ||
      ((e.ctrlKey || e.metaKey) && ['a','c','d','x','v','s','z','y'].includes(e.key.toLowerCase()))){
      e.preventDefault();
    }
  }

  function onKeyDown(e){
    if(scenarioControls?.isOpen() || exportDialog?.isOpen() || shortcuts.isOpen() || storageDialog?.isOpen()) return;
    const menu=document.querySelector('.presentationMenu[open]');
    if(menu && e.key==='Escape'){
      e.preventDefault();
      menu.open=false;
      menu.querySelector('summary').focus({preventScroll:true});
      return;
    }
    // Let native form controls handle Space and arrows without moving a message.
    if(menu?.contains(e.target))return;
    if(e.target===$('scenarioSelect') && (e.ctrlKey || e.metaKey) && ['z','y'].includes(e.key.toLowerCase())){
      e.preventDefault();
      if(e.key.toLowerCase()==='y' || e.shiftKey)redo();
      else undo();
      return;
    }
    if(connectedPicker?.isOpen())return;
    if(state.ui.presentationMode) return onPresentationKeyDown(e);
    if(e.key==='Escape' && painter){
      e.preventDefault();setPainter(null);els.svg.focus({preventScroll:true});return;
    }
    if(painter && (['Delete','Backspace','?'].includes(e.key) ||
       (e.ctrlKey || e.metaKey) && ['a','c','d','v','x','y','z'].includes(e.key.toLowerCase())))setPainter(null);
    if(e.key === 'Escape' && cancelEditingDrag()){e.preventDefault();return;}
    if(editingDrag()){
      if(e.key==='Alt' && drag.preview && !drag.preview.free)previewGeometry(drag.preview.dx,drag.preview.dy,true);
      e.preventDefault();return;
    }
    if(e.key==='Escape' && $('selectionTools').open){
      e.preventDefault();
      closeLayoutMenu();
      return;
    }
    if(els.flowEditorModal?.classList.contains('open')){
      if(e.key === 'Escape'){ e.preventDefault(); closeFlowEditor('cancel'); }
      if(e.key === 'Tab'){
        const controls = Array.from(els.flowEditorModal.querySelectorAll('button,input,select,textarea')).filter(el => !el.disabled && el.getClientRects().length);
        const first = controls[0], last = controls[controls.length - 1];
        if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
        else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
      }
      return;
    }
    if(e.key === 'Escape' && library?.isOpen()){ e.preventDefault(); library.close(true); return; }
    if(isTextEditing() || handleZoomShortcut(e)) return;
    if(handleEditingShortcut(e))return;
    const focusedLabel = e.target.closest?.('.flowLabelGroup');
    if(focusedLabel && !e.ctrlKey && !e.metaKey && (nudge.isArrow(e.key) || e.key==='Enter')){
      e.preventDefault();
      const flowId = focusedLabel.dataset.id;
      if(e.key === 'Enter') return renameFlow(flowId);
      nudge.press(e,()=>beginLabelNudge(flowId));
      return;
    }
    const keyboardQuick=e.target.closest?.('.quickConnect');
    if(keyboardQuick && (e.key==='Enter'||e.key===' ')){
      e.preventDefault();startConnectionFromSource(keyboardQuick.dataset.id,makePortId(keyboardQuick.dataset.side,.5));openConnectedPicker();return;
    }
    const keyboardPort = portFromTarget(e.target);
    if(keyboardPort && (e.key === 'Enter' || e.key === ' ')){
      e.preventDefault();
      handleConnectionPortClick(keyboardPort);
      renderAll();
      Array.from(els.svg.querySelectorAll('.componentPort')).find(port => port.dataset.id === keyboardPort.componentId && port.dataset.port === keyboardPort.portId)?.focus();
      return;
    }
    if(e.target.closest?.('button,summary,a') && (e.key === ' ' || e.key === 'Enter')) return;
    if(placement && ['Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();
      if(!placement.point){
        const rect = els.svg.getBoundingClientRect();
        placement.point = screenToWorld({x:rect.left + rect.width/2, y:rect.top + rect.height/2});
      }
      if(e.key === 'Enter') commitPlacement(placement.point);
      else {
        placement.point.x += e.key === 'ArrowRight' ? GRID : e.key === 'ArrowLeft' ? -GRID : 0;
        placement.point.y += e.key === 'ArrowDown' ? GRID : e.key === 'ArrowUp' ? -GRID : 0;
        renderPlacementPreview();
      }
      return;
    }
    if(e.target.closest?.('.componentGroup') && e.key === 'Enter'){
      e.preventDefault();
      const cid = componentIdFromTarget(e.target);
      selectComponent(cid, false);precisePortsId=cid;renderAll();
      Array.from(els.svg.querySelectorAll('.componentPort')).find(port => port.dataset.id === cid)?.focus();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if(e.code === 'Space' && !spaceDown){
      spaceDown = true;
      e.preventDefault(); state.settings._previousMode = state.settings.activeCanvasMode; state.settings.activeCanvasMode = 'pan'; renderAll();
      return;
    }
    if(mod && e.key.toLowerCase() === 'z' && !e.shiftKey){ e.preventDefault(); undo(); }
    else if((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')){ e.preventDefault(); redo(); }
    else if(mod && !e.shiftKey && e.key.toLowerCase() === 'c'){ e.preventDefault(); copySelection(false); }
    else if(mod && e.key.toLowerCase() === 'x'){ e.preventDefault(); copySelection(true); }
    else if(mod && !e.shiftKey && e.key.toLowerCase() === 'v'){ e.preventDefault(); pasteSelection(); }
    else if(mod && e.key.toLowerCase() === 'a'){ e.preventDefault(); selectComponents(state.components); renderAll(); }
    else if(mod && e.key.toLowerCase() === 's'){ e.preventDefault(); saveLocal(false); }
    else if(e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); deleteSelection(); }
    else if(e.key === 'Escape'){
      e.preventDefault();
      if(drag?.type === 'connection') drag = null;
      resetConnectionDraft(false); clearSelection(); renderAll();
    }
  }

  function onKeyUp(e){
    if(e.key==='Alt' && drag?.preview?.free){
      e.preventDefault();
      previewGeometry(drag.preview.dx,drag.preview.dy,false);
    }
    nudge.release(e.key);
    if(e.code === 'Space' && spaceDown){
      spaceDown = false;
      if(!state.ui.presentationMode && state.settings._previousMode){
        state.settings.activeCanvasMode = state.settings._previousMode;
        delete state.settings._previousMode;
        renderAll();
      }
    }
  }

  function isTextEditing(){
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
  }

  function onContextMenu(e){
    if(state.ui.presentationMode) return;
    const cid = componentIdFromTarget(e.target);
    const fid = flowIdFromTarget(e.target);
    if(!cid && !fid) return;
    e.preventDefault();
    if(cid && !isSelectedComponent(cid)) selectComponent(cid, false);
    if(fid) selectFlow(fid);
    $('contextConnectionStyles').hidden = !fid;
    els.contextMenu.classList.add('open');
    els.contextMenu.style.left = `${e.clientX}px`;
    els.contextMenu.style.top = `${e.clientY}px`;
    renderAll();
  }

  function closeContextMenu(){ els.contextMenu.classList.remove('open'); }

  function applyConnectionStyle(style, flow=selectedFlow()){
    if(!['straight','arc','angular'].includes(style)) return;
    if(flow){
      flow.connectionStyle = style;
      pushHistory('change connection style');
    }else{
      state.settings.defaultConnectionStyle = style;
      saveLocal(true);
    }
    renderAll();
  }

  function togglePresentation(force){
    const next = typeof force === 'boolean' ? force : !state.ui.presentationMode;
    if(next === state.ui.presentationMode) return;
    if(next){
      if(drag || flowEditorOriginalAll) return;
      closeContextMenu();
      closeInlineEditor(true);
      appearance?.close();
      onFlowDragEnd();
      spaceDown = false;
      delete state.settings._previousMode;
    }
    const selectedIndex = currentMessageIndex();
    document.querySelectorAll('.menuGroup[open]').forEach(menu=>menu.open=false);
    state.ui.presentationMode = next;
    if(state.ui.presentationMode){
      presentationAutoFit = true;
      editorViewport = {zoom:state.settings.zoom,panX:state.settings.panX,panY:state.settings.panY};
      resetConnectionDraft(false);
      clearSelection();
      if(!animation.running && animationGroups().length) previewMessage(Math.max(0,selectedIndex));
      playback.configure();
      renderAll();
      fitToScreen();
    }else{
      if(presentationOwnsFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(()=>{});
      presentationOwnsFullscreen = false;
      buildFollowCamera=followCamera=overview=null;
      stopAnimation(false);
      if(editorViewport) Object.assign(state.settings, editorViewport);
      editorViewport = null;
      renderAll();
    }
    saveLocal(true);
    renderAll();
  }

  function setupEvents(){
    focusControls=globalThis.MessageFlowFocusControls.create((mode,changes,defer=false)=>{
      const before=focusSettings();
      state.settings.presentationFocus=focusModel.update(state.settings,mode,changes);
      const settings=focusSettings();
      state.settings.showInactiveConnectionsInPresentation=settings.inactive;
      const cameraChanged=before.follow!==settings.follow || settings.follow &&
        ['maxZoom','framing','movement'].some(key=>before[key]!==settings[key]);
      focusControls.render(state.settings,reducedMotion.matches);
      if(state.ui.presentationMode){
        if(cameraChanged && (!presentationAutoFit || !buildFollowCamera)){
          fitToScreen();
        }else{
          if(cameraChanged){
            followCamera=settings.follow?buildFollowCamera(settings):null;
            if(!settings.follow)Object.assign(state.settings,overview);
          }
          if(!defer)renderToolbarState();
          renderCanvas();
        }
      }
      saveLocal(true,false,defer);
    });
    reducedMotion.addEventListener('change',() => {renderToolbarState();renderCanvas();renderPlaybackProgress();});
    globalThis.MessageFlowIcons.hydrate();
    library = globalThis.MessageFlowLibrary.create({panel:$('elementLibrary'),button:$('addComponentBtn'),icon,choose:beginPlacement,
      cancel:()=>{if(placement){placement=null;renderAll();}},
      preview:entry=>{const c={shape:entry.id,x:4,y:4,width:entry.width,height:entry.height,...elements.style('technical')};return `<svg viewBox="0 0 ${c.width+8} ${c.height+8}" aria-hidden="true">${componentShapeEl(c).outerHTML}</svg>`;}
    });
    $('diagramTheme').addEventListener('change',e=>applyDiagramTheme(e.target.value,$('diagramPalette').value));
    $('diagramPalette').addEventListener('change',e=>applyDiagramTheme('soft',e.target.value));
    $('diagramName').addEventListener('change', e => {
      state.settings.diagramFileName = normalizedJsonFileName(e.target.value || 'Untitled diagram');
      currentFileName = state.settings.diagramFileName;
      pushHistory('rename diagram'); renderToolbarState();
    });
    $('diagramName').addEventListener('keydown', e => { if(e.key === 'Enter') e.target.blur(); });
    for(const tab of ['flow','properties']){
      $(tab + 'Tab').addEventListener('click', () => setSidebarTab(tab));
      $(tab + 'Tab').addEventListener('keydown', e => {
        if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
          e.preventDefault(); e.stopPropagation();
          const next = e.key === 'Home' ? 'flow' : e.key === 'End' ? 'properties' : tab === 'flow' ? 'properties' : 'flow';
          setSidebarTab(next); $(next + 'Tab').focus();
        }
      });
    }
    $('connectBtn').addEventListener('click', () => { resetConnectionDraft(true); state.settings.activeCanvasMode = 'connect'; renderAll(); });
    $('selectModeBtn').addEventListener('click', () => { resetConnectionDraft(false); renderAll(); });
    $('panModeBtn').addEventListener('click', () => { resetConnectionDraft(true); state.settings.activeCanvasMode = 'pan'; renderAll(); });
    $('cutBtn').addEventListener('click',()=>copySelection(true));
    $('copyBtn').addEventListener('click', () => copySelection(false));
    $('pasteBtn').addEventListener('click', pasteSelection);
    $('duplicateBtn').addEventListener('click', () => duplicateSelection());
    shortcuts=globalThis.MessageFlowShortcuts.create($('shortcutsBtn'));
    $('deleteBtn').addEventListener('click',()=>deleteSelection());
    $('zoomInBtn').addEventListener('click', () => setZoom(state.settings.zoom * 1.15));
    $('zoomOutBtn').addEventListener('click', () => setZoom(state.settings.zoom / 1.15));
    $('resetZoomBtn').addEventListener('click', resetZoom);
    $('fitBtn').addEventListener('click', fitToScreen);
    $('gridBtn').addEventListener('click', () => { state.settings.showGrid = !state.settings.showGrid; saveLocal(true); renderAll(); });
    for(const [button,setting] of [[els.snapBtn,'snapToGrid'],[els.smartGuidesBtn,'smartGuides']]){
      button.addEventListener('click',()=>{
        state.settings[setting]=!state.settings[setting];
        saveLocal(true);
        renderToolbarState();
      });
    }
    $('focusFlowBtn').addEventListener('click', () => { state.settings.focusSelectedFlow = !state.settings.focusSelectedFlow; saveLocal(true); renderAll(); });
    $('startBtn').addEventListener('click', pauseResume);
    $('stopBtn').addEventListener('click', () => stopAnimation());
    $('prevMessageBtn').addEventListener('click', () => moveMessage(-1));
    $('nextMessageBtn').addEventListener('click', () => moveMessage(1));
    $('presentationTimeline').addEventListener('click', e => {
      const play=e.target.closest('[data-play-group]');
      if(play)return playFromHere(Number(play.dataset.playGroup));
      const button = e.target.closest('[data-presentation-group]');
      if(button) jumpToMessage(Number(button.dataset.presentationGroup));
    });
    $('presentationBtn').addEventListener('click', () => togglePresentation());
    $('presentationDetailsBtn').addEventListener('click',togglePresentationPanel);
    $('presentationFullscreenBtn').addEventListener('click',()=>void togglePresentationFullscreen());
    $('presentationFitBtn').addEventListener('click',fitToScreen);
    $('presentationZoomOutBtn').addEventListener('click',()=>setZoom(state.settings.zoom/1.15));
    $('presentationZoomInBtn').addEventListener('click',()=>setZoom(state.settings.zoom*1.15));
    for(const tab of ['details','flow']){
      const button=$(tab==='details'?'presentationDetailsTab':'presentationFlowTab');
      button.addEventListener('click',()=>setPresentationTab(tab));
      button.addEventListener('keydown',event=>{
        if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
          event.preventDefault();event.stopPropagation();
          setPresentationTab(event.key==='Home'?'details':event.key==='End'?'flow':tab==='details'?'flow':'details',true);
        }
      });
    }
    document.addEventListener('fullscreenchange',()=>{
      if(!document.fullscreenElement) presentationOwnsFullscreen=false;
      renderToolbarState();queuePresentationFit();
    });
    connectedPicker=globalThis.MessageFlowConnectedElements.create({
      entries:elements.entries.filter(entry=>canConnect({shape:entry.id})&&!elements.attached(entry.id)),icon,
      preview:entry=>{const c={shape:entry.id,x:4,y:4,width:entry.width,height:entry.height,...elements.style('technical')};return `<svg viewBox="0 0 ${c.width+8} ${c.height+8}" aria-hidden="true">${componentShapeEl(c).outerHTML}</svg>`;},
      onPreview:(shape,reverse)=>{if(connectedDraft){Object.assign(connectedDraft,{shape,reverse});renderCanvas();}},
      onChoose:commitConnectedComponent,
      onCancel:()=>{const source=connectSourceId;resetConnectionDraft(false);renderAll();Array.from(els.componentsLayer.children).find(el=>el.dataset.id===source)?.focus({preventScroll:true});}
    });
    const nameMessageButton=document.createElement('button');nameMessageButton.id='nameMessageAction';nameMessageButton.className='nameMessageAction';nameMessageButton.type='button';nameMessageButton.textContent='Name message';nameMessageButton.hidden=true;
    document.body.append(nameMessageButton);nameMessageButton.addEventListener('click',()=>{const flowId=nameMessageFlowId;nameMessageFlowId=null;nameMessageButton.hidden=true;renameFlow(flowId);});
    for(const field of ['showTokenMessageInPresentation','showProcessingActionInPresentation','showScenarioNameInPresentation']){
      $(field).addEventListener('change', event => {
        const owner=field==='showProcessingActionInPresentation'?playbackPreferences():state.settings;
        owner[field]=event.target.checked;
        if(field === 'showProcessingActionInPresentation') playback.configure();
        saveLocal(true);
        renderAll();
        refitPresentation();
      });
    }
    $('sampleBtn').addEventListener('click', loadExample);
    els.emptyExampleBtn?.addEventListener('click', loadExample);
    $('exportBtn').addEventListener('click', exportJson);
    $('importBtn').addEventListener('click', () => els.importInput.click());
    exportDialog=globalThis.MessageFlowExportDialog.create();
    storageDialog=globalThis.MessageFlowStorageDialog.create({repository:autosave,downloadBlob,exportJson,
      getDocument:committedDocument,isSaving:()=>saving});
    $('exportVisualBtn').addEventListener('click',openExport);
    $('recoveryBtn').addEventListener('click', () => downloadBlob(autosave.recoveryText() || '', 'message-flow-recovery.json', 'application/json'));
    $('retrySaveBtn').addEventListener('click', () => saveLocal(true, true));
    $('exportChangesBtn').addEventListener('click', exportJson);
    $('reloadLatestBtn').addEventListener('click', () => window.location.reload());
    window.addEventListener('storage', e => {
      if(e.key === STORAGE_KEY || e.key === storage.marker || e.key === null) checkSavedDiagram();
    });
    window.addEventListener('pageshow', checkSavedDiagram);
    window.addEventListener('focus', checkSavedDiagram);
    $('validateBtn').addEventListener('click',()=>state.scenarios.length>1?scenarioControls.checkAll():validateFlow(true));
    $('selectionTools').addEventListener('toggle',()=>{
      if($('selectionTools').open)renderLayoutMenu();
      else $('layoutMenu').replaceChildren();
    });
    $('layoutMenu').addEventListener('click',onLayoutClick);
    els.propertiesPanel.addEventListener('click',onLayoutClick);

    els.closePanelBtn.addEventListener('click', () => {
      if(state.ui.presentationMode){togglePresentationPanel();return;}
      state.settings.flowPanelOpen = !state.settings.flowPanelOpen;
      saveLocal(true);
      renderAll();
    });
    els.importInput.addEventListener('change', () => { const file = els.importInput.files?.[0]; if(file) importJson(file); els.importInput.value = ''; });
    if(els.connectionStyleSelect) els.connectionStyleSelect.addEventListener('change', () => applyConnectionStyle(els.connectionStyleSelect.value));
    els.playbackMode.addEventListener('click',()=>{
      state.settings.animationMode=state.settings.animationMode==='auto'?'step':'auto';
      playback.configure();
      renderAll();
      saveLocal(true);
    });
    els.loopAnimation.addEventListener('click',()=>{
      if(!state.ui.presentationMode || state.settings.animationMode!=='auto')return;
      state.settings.loopAnimation=!loopEnabled();
      playback.configure();
      renderToolbarState();
      saveLocal(true);
    });
    els.sidePanelResizeHandle?.addEventListener('pointerdown', startFlowPanelResize);
    els.speedSelect.replaceChildren(...documents.playbackRates.map(rate=>new Option(rate+'×',rate)));
    els.speedSelect.addEventListener('input', () => {
      playbackPreferences().playbackRate = Number(els.speedSelect.value);
      playback.configure();
      renderDurations();
      saveLocal(true,false,true);
    });
    els.speedSelect.addEventListener('change',()=>void saves.flush());

    els.svg.addEventListener('pointerdown', onSvgPointerDown);
    els.svg.addEventListener('pointermove', onSvgPointerMove);
    els.svg.addEventListener('pointerup', onSvgPointerUp);
    els.svg.addEventListener('pointercancel', onSvgPointerUp);
    els.svg.addEventListener('lostpointercapture',e=>{
      if(editingDrag() && drag.pointerId===e.pointerId)cancelEditingDrag();
    });
    els.svg.addEventListener('pointerleave', () => { if(placement && !drag){ placement.point = null; renderPlacementPreview(); } });
    els.svg.addEventListener('dragover', e => {
      if(!placement) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
      placement.point = screenToWorld(e); renderPlacementPreview();
    });
    els.svg.addEventListener('drop', e => {
      if(!placement) return;
      e.preventDefault(); commitPlacement(screenToWorld(e));
    });
    els.svg.addEventListener('contextmenu', (e) => e.preventDefault());
    els.svg.addEventListener('dblclick', onSvgDblClick);
    els.svg.addEventListener('wheel', onWheel, { passive:false });
    els.svg.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('click', (e) => {
      if(!els.contextMenu.contains(e.target)) closeContextMenu();
      document.querySelectorAll('.menuGroup[open]').forEach(menu => {
        if(!menu.contains(e.target) || e.target.closest('.menuPanel button,.menuPanel a')) menu.removeAttribute('open');
      });
    });
    document.querySelectorAll('.menuGroup').forEach(menu => {
      if(menu.matches('.presentationMenu')){
        const trigger=menu.querySelector('summary');
        trigger.addEventListener('keydown',event=>{
          if(event.key!=='ArrowDown')return;
          event.preventDefault();
          event.stopPropagation();
          menu.open=true;
          const first=menu.querySelector('[role=radiogroup] input:checked') ||
            menu.querySelector('label:not([hidden]) input');
          first?.focus();
        });
        menu.addEventListener('focusout',event=>{
          if(event.relatedTarget && !menu.contains(event.relatedTarget))menu.open=false;
        });
      }
      menu.addEventListener('toggle', () => {
        if(menu.open){
          if(menu.matches('.presentationMenu'))menu.querySelector('.menuPanel').scrollTop=0;
          document.querySelectorAll('.menuGroup[open]').forEach(other => { if(other !== menu) other.removeAttribute('open'); });
        }
      });
    });
    // Finish a held movement before another command, even when a control
    // handles that command itself or focus leaves the browser before keyup.
    document.addEventListener('keydown',nudge.beforeCommand,true);
    document.addEventListener('pointerdown',e=>{
      nudge.finish();
      if(!els.propertiesPanel.contains(e.target))propertyEdits.finish();
    },true);
    window.addEventListener('blur',()=>{
      nudge.finish();
      propertyEdits.finish();
      cancelEditingDrag();
    });
    function flushEdits(){
      nudge.finish();
      propertyEdits.finish();
      void saves.flush();
    }
    window.addEventListener('pagehide',flushEdits);
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)flushEdits();
    });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', () => {renderAll();queuePresentationFit();});
    new ResizeObserver(queuePresentationFit).observe(els.svg);

    setupAppearance();
    floatingToolbar=globalThis.MessageFlowSelectionToolbar.create({
      bar:$('selectionToolbar'),panel:$('selectionPopover'),canvas:els.canvasWrap,appearance,
      layout:section=>layoutControls.html(layoutItems(),escapeHtml,false,section),
      command:selectionAction
    });
    document.addEventListener('pointerdown',e=>{
      if(!painter)return;
      if(e.button===0 && (els.svg.contains(e.target) || e.target.closest('[data-tool="paint"]') ||
        e.target.closest('[data-action]')?.dataset.action==='select-flow'))return;
      setPainter(null);
    },true);
    document.addEventListener('focusin',e=>{
      if(painter && !els.svg.contains(e.target) && !e.target.closest('[data-tool="paint"]'))setPainter(null);
    });
    scenarioControls=globalThis.MessageFlowScenarioControls.create({getState:()=>state,change:changeScenario});
    flowPanel=globalThis.MessageFlowPanel.create({
      pane:$('flowPane'),escape:escapeHtml,insert:insertStep,
      refresh:()=>{renderFlowPanel();renderPlaybackProgress();}
    });
    flowReorder=globalThis.MessageFlowReorder.create({
      list:els.flowList,
      commit:(ids,id,group)=>{
        flowPanel.invalidate();
        const byId=calculations.flows(state.messageFlows);
        if(flowPanel.locked() || ids.length!==byId.size || !ids.every(key=>byId.has(key)))return renderFlowPanel();
        commitStepOrder(ids.map(key=>byId.get(key)),id,group);
      },
      cancelled:(id,cancel,group)=>{
        flowPanel.invalidate();
        renderFlowPanel();renderPlaybackProgress();
        focusFlowGrip(id,group);
        if(cancel)showToast('Move cancelled');
      }
    });
    els.flowList.addEventListener('dblclick',e=>{
      const row=e.target.closest('.flowItem');
      if(row && !painter && !e.target.closest('button,input,select,textarea'))openFlowEditor(row.dataset.flowId);
    });
    els.flowList.addEventListener('click', onFlowListClick);
    els.flowList.addEventListener('keydown',e=>{
      const grip=e.target.closest('.flowDragHandle,.flowGroupGrip');
      if(!grip || grip.disabled || !e.altKey || !['ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const direction=e.key==='ArrowUp'?-1:1;
      if(grip.matches('.flowGroupGrip')){
        const key=grip.closest('.parallelGroup').dataset.groupId;
        const next=panelSteps.moveGroup(execution().raw,key,direction);
        if(next)commitStepOrder(next,key,true);
      }else moveFlowInList(grip.closest('.flowItem').dataset.flowId,direction);
    });

    els.flowEditorModal.addEventListener('click', onFlowEditorClick);
    els.flowEditorBody.addEventListener('input', onFlowEditorInput);
    els.flowEditorBody.addEventListener('change', onFlowEditorInput);
    propertyEdits=globalThis.MessageFlowPropertyEdits.create({
      panel:els.propertiesPanel,component:selectedComponent,commit:pushHistory,status:renderSaveStatus,save:saveLocal,
      preview(){renderCanvas();renderFlowPanel();}
    });
    els.propertiesPanel.addEventListener('change',onPropertyChange);
    els.propertiesPanel.addEventListener('click', onPropertyClick);

    $('ctxDuplicate').addEventListener('click', () => { closeContextMenu(); duplicateSelection(); });
    $('ctxBringFront').addEventListener('click', () => { closeContextMenu(); bringToFront(); });
    $('ctxSendBack').addEventListener('click', () => { closeContextMenu(); sendToBack(); });
    $('ctxDelete').addEventListener('click', () => { closeContextMenu(); deleteSelection(); });
    $('contextConnectionStyles').addEventListener('click', e => {
      const button = e.target.closest('[data-connection-style]');
      if(!button) return;
      const flow = selectedFlow();
      closeContextMenu();
      if(flow) applyConnectionStyle(button.dataset.connectionStyle, flow);
    });
  }

  function onFlowListClick(e){
    if(e.target.closest('[data-action="copy-group"]')){
      const key=e.target.closest('.parallelGroup').dataset.groupId;
      return scenarioControls.copy(execution().raw[execution().groupById.get(key)]);
    }
    const item = e.target.closest('.flowItem');
    if(!item) return;
    const flowId = item.dataset.flowId;
    if(e.target.matches('input,textarea,select,label')) return;
    const action = e.target.closest('[data-action]')?.dataset.action;
    if(painter && action==='select-flow')return pasteFormat([],findFlow(flowId));
    if(action === 'reset-label') return resetLabel(flowId);
    if(action === 'start-here') return playFromHere(execution().groupById.get(flowId));
    if(action === 'drag-flow'){
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if(action === 'toggle-details'){
      selectFlow(flowId);
      state.ui.expandedFlowId = state.ui.expandedFlowId === flowId ? null : flowId;
      renderAll();
      return;
    }
    if(action === 'move-up' || action === 'move-down') return moveFlowInList(flowId, action === 'move-up' ? -1 : 1);
    if(action === 'upload-image') return uploadImageForFlow(flowId);
    if(action === 'remove-image'){
      findFlow(flowId).processingImageDataUrl = '';
      pushHistory('remove image'); renderAll(); return;
    }
    if(action === 'delete-flow'){
      selectFlow(flowId); deleteSelection(); return;
    }
    if(action === 'toggle-connector-visibility'){
      e.preventDefault();
      e.stopPropagation();
      const flow = findFlow(flowId);
      if(!flow) return;
      return toggleConnectorVisibility(flow);
    }

    if(action==='copy-step')return scenarioControls.copy([findFlow(flowId)]);
    if(action==='duplicate-flow')return duplicateStep(flowId);
    if(action === 'edit-flow') return openFlowEditor(flowId);
    selectFlow(flowId); renderToolbarState(); renderCanvas(); renderProperties(); associateLabels(els.propertiesPanel); updateStatus();
    renderFlowPanel();
  }

  function moveFlowInList(flowId, direction){
    if(flowPanel.locked())return;
    const flows=panelSteps.move(state.messageFlows,flowId,direction);
    if(!flows)return;
    commitStepOrder(flows,flowId,false);
  }

  function commitStepOrder(flows,flowId,group){
    if(flowPanel.locked())return;
    renumberFlows(flows);
    selectFlow(flowId);
    pushHistory(group?'move simultaneous steps':'reorder flow steps');
    renderAll();
    focusFlowGrip(flowId,group);
    showToast(group?'Group moved':'Step order updated');
  }

  function focusFlowGrip(id,group){
    const grip=group?flowPanel.findGroup(id)?.querySelector('.flowGroupGrip'):
      flowPanel.reveal(id)?.querySelector('.flowDragHandle');
    grip?.scrollIntoView({block:'nearest'});
    grip?.focus({preventScroll:true});
  }

  function onFlowDragEnd(){flowReorder?.cancel();}

  function onPropertyChange({target}){
    const {id,value}=target;
    if(id==='propConnectionStyle')return applyConnectionStyle(value);
    const comp=selectedComponent();
    if(!comp)return;
    const labels={propShape:'change shape',propNodeKind:'change node kind',propOwner:'change attachment owner',
      propAttachmentSide:'move attachment',propAnnotation:'change annotation'};
    if(id==='propShape'){
      if(!elements.canOwn({shape:value},'umlPort') && state.components.some(c=>c.ownerId===comp.id)){
        showToast('Remove attached ports and interfaces before changing to this shape');
        target.value=comp.shape;
        return;
      }
      comp.shape=value;
      if(value!=='umlComment')delete comp.annotatedElementId;
    }else if(id==='propNodeKind')comp.nodeKind=value;
    else if(id==='propAnnotation')comp.annotatedElementId=value;
    else if(id==='propOwner')comp.ownerId=value;
    else if(id==='propAttachmentSide')comp.attachment.side=value;
    else return;
    pushHistory(labels[id]);
    if(['propShape','propNodeKind','propOwner'].includes(id))renderAll();
    else {renderCanvas();renderFlowPanel();}
  }

  function onPropertyClick(e){
    if(e.target.closest('#editSelectedFlow'))return openFlowEditor(state.ui.selectedFlowId);
    if(e.target.closest('#resetLabelBtn')) return resetLabel(state.ui.selectedFlowId);
    if(e.target.id === 'duplicatePropBtn') duplicateSelection();
  }

  history=globalThis.MessageFlowHistory.create(snapshot());
  renderHistory=globalThis.MessageFlowHistoryControls.create({history,undo,redo});
  setupEvents();
  renderAll();
  renderSaveStatus();
  els.app.inert=false;
  els.app.setAttribute('aria-busy','false');
  if(autosave.warning && !saveError)showToast(autosave.warning);
  if(els.importInput.files?.length)els.importInput.dispatchEvent(new Event('change'));
  void checkSavedDiagram();
};
if(typeof document !== 'undefined' && document.currentScript) globalThis.bootstrapMessageFlow();
