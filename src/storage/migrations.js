import { DEFAULT_SCHEMA_VERSION } from '../config/constants.js';
import { createComponent } from '../model/componentModel.js';
import { createConnector } from '../model/connectorModel.js';
import { createFlowStep } from '../model/flowStepModel.js';
import { createInitialAppState } from '../model/appState.js';
import './diagramDocument.js';

export function migrateProject(projectData){
  const version = Number(projectData?.schemaVersion || 1);
  if(version > DEFAULT_SCHEMA_VERSION) throw new Error(`Unsupported project schema version: ${version}`);
  if(version === DEFAULT_SCHEMA_VERSION) return createInitialAppState(projectData);
  return migrateLegacyV1(projectData);
}

function migrateLegacyV1(data){
  data = globalThis.MessageFlowDocuments.normalizeDiagram(data);
  if(data.scenarios)throw new Error('The modular v2 model cannot represent scenario diagrams.');
  data.messageFlows = globalThis.MessageFlowDocuments.orderedSteps(data.messageFlows);
  const components = (data.components || []).map(createComponent);
  const connectors = (data.messageFlows || data.connectors || []).map(flow => createConnector({
    id: flow.id,
    sourceComponentId: flow.sourceComponentId,
    targetComponentId: flow.targetComponentId,
    sourcePortId: flow.sourcePortId,
    targetPortId: flow.targetPortId,
    connectionStyle: flow.connectionStyle,
    controlPoint: flow.controlPoint,
    style: flow.style,
    visibleInEditor: !flow.hiddenInDrawingMode,
  }));
  const flowSteps = (data.messageFlows || data.flowSteps || []).map(flow => createFlowStep({
    id: flow.id,
    connectorId: flow.id,
    sequenceNumber: flow.sequenceNumber,
    messageText: flow.messageText,
    actionText: flow.actionText,
    notes: flow.notes,
    processingImageDataUrl: flow.processingImageDataUrl,
    timing: flow.timing,
    animationTiming: flow.animationTiming,
  }));
  return createInitialAppState({ schemaVersion: DEFAULT_SCHEMA_VERSION, components, connectors, flowSteps,
    viewport: { zoom:data.settings.zoom, panX:data.settings.panX, panY:data.settings.panY },
    preferences: data.settings || data.preferences || {} });
}
