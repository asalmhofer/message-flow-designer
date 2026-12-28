/* Connection geometry and port resolution for both drafts and committed paths. */
(function(root){
  'use strict';
  const elements=root.MessageFlowElements;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const portDefinitions=new WeakMap();
  const LEGACY_PORT_DEFS = [
    ['top25','Top 25%','top',0.25], ['top50','Top center','top',0.50], ['top75','Top 75%','top',0.75],
    ['right25','Right 25%','right',0.25], ['right50','Right center','right',0.50], ['right75','Right 75%','right',0.75],
    ['bottom25','Bottom 25%','bottom',0.25], ['bottom50','Bottom center','bottom',0.50], ['bottom75','Bottom 75%','bottom',0.75],
    ['left25','Left 25%','left',0.25], ['left50','Left center','left',0.50], ['left75','Left 75%','left',0.75]
  ];
  const PORT_SIDES = [
    ['top','Top','width'], ['right','Right','height'], ['bottom','Bottom','width'], ['left','Left','height']
  ];

  function portCountForLength(length){
    // Larger components expose more possible connection anchors while small ones stay uncluttered.
    return clamp(Math.round(Number(length || 0) / 55), 3, 12);
  }

  function makePortId(side, ratio){
    return `${side}:${Number(ratio).toFixed(3)}`;
  }

  function portDefsForComponent(c){
    const cached=portDefinitions.get(c);
    if(cached && cached.width===c.width && cached.height===c.height &&
      cached.shape===c.shape && cached.side===c.attachment?.side)return cached.defs;
    const defs=buildPortDefinitions(c);
    portDefinitions.set(c,{width:c.width,height:c.height,shape:c.shape,side:c.attachment?.side,defs});
    return defs;
  }

  function buildPortDefinitions(c){
    if(elements.attached(c.shape)){
      const side=c.attachment?.side || 'right';
      return [[makePortId(side,.5),'Connection',side,.5]];
    }
    const defs = [];
    for(const [side, sideLabel, dimension] of PORT_SIDES){
      const length = dimension === 'width' ? c.width : c.height;
      const count = portCountForLength(length);
      // Always include the exact centered edge anchor. Larger components still get additional anchors.
      const ratioSet = new Set([0.5]);
      for(let i=1; i<=count; i++) ratioSet.add(Number((i / (count + 1)).toFixed(3)));
      const ratios = Array.from(ratioSet).sort((a,b) => a-b);
      ratios.forEach((ratio, index) => {
        const percent = Math.round(ratio * 100);
        defs.push([makePortId(side, ratio), `${sideLabel} ${index+1}/${ratios.length} (${percent}%)`, side, ratio, index+1, ratios.length]);
      });
    }
    return defs;
  }

  function genericPortDefs(){
    return LEGACY_PORT_DEFS;
  }

  function parseDynamicPortId(portId){
    const match = String(portId || '').match(/^(top|right|bottom|left):([0-9]*\.?[0-9]+)$/);
    if(!match) return null;
    const ratio = clamp(Number(match[2]), 0.02, 0.98);
    const side = match[1];
    const sideLabel = side[0].toUpperCase() + side.slice(1);
    return [makePortId(side, ratio), `${sideLabel} ${Math.round(ratio*100)}%`, side, ratio];
  }

  function portDefById(c, portId){
    if(!portId) return null;
    if(c){
      const exact = portDefsForComponent(c).find(p => p[0] === portId);
      if(exact) return exact;
    }
    const dynamic = parseDynamicPortId(portId);
    if(dynamic) return dynamic;
    return LEGACY_PORT_DEFS.find(p => p[0] === portId) || null;
  }

  function portLabel(portId, component=null){
    return (portDefById(component, portId)?.[1]) || 'Auto / nearest port';
  }

  function portPosition(c, portId){
    const def = portDefById(c, portId) || ['right50','Right center','right',0.50];
    const side = def[2], ratio = def[3];
    if(side === 'top') return { x:c.x + c.width * ratio, y:c.y };
    if(side === 'right') return { x:c.x + c.width, y:c.y + c.height * ratio };
    if(side === 'bottom') return { x:c.x + c.width * ratio, y:c.y + c.height };
    return { x:c.x, y:c.y + c.height * ratio };
  }

  function nearestPortId(c, point){
    let bestId = makePortId('right', 0.5), bestDist = Infinity;
    for(const [portId] of portDefsForComponent(c)){
      const p = portPosition(c, portId);
      const d = Math.hypot(p.x - point.x, p.y - point.y);
      if(d < bestDist){ bestDist = d; bestId = portId; }
    }
    return bestId;
  }

  function centeredPortIdFromPoint(c, point){
    if(!c) return makePortId('right', 0.5);
    const p = point || center(c);
    const distances = [
      ['top', Math.abs(p.y - c.y)],
      ['right', Math.abs(p.x - (c.x + c.width))],
      ['bottom', Math.abs(p.y - (c.y + c.height))],
      ['left', Math.abs(p.x - c.x)]
    ];
    distances.sort((a,b) => a[1] - b[1]);
    return makePortId(distances[0][0], 0.5);
  }

  function bestPortToward(c, other){
    const pt = other ? center(other) : {x:c.x+c.width, y:c.y+c.height/2};
    return nearestPortId(c, pt);
  }

  function draftConnectionPath(style, sp, tp){
    const dx = tp.x - sp.x, dy = tp.y - sp.y;
    const mid = { x:(sp.x + tp.x)/2, y:(sp.y + tp.y)/2 };
    if(style === 'straight') return `M${sp.x},${sp.y} L${tp.x},${tp.y}`;
    if(style === 'angular'){
      const mx = mid.x;
      return `M${sp.x},${sp.y} L${mx},${sp.y} L${mx},${tp.y} L${tp.x},${tp.y}`;
    }
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const curve = clamp(len * .18, 30, 95);
    const cx = mid.x + nx * curve;
    const cy = mid.y + ny * curve;
    return `M${sp.x},${sp.y} Q${cx},${cy} ${tp.x},${tp.y}`;
  }

  function canConnect(component){return !!component && !['package','text','note','umlComment'].includes(component.shape);}

  function buildConnectionPath(flow,s,t,dupIndex=0,dupCount=1){
    const dupOffset = (dupIndex - (dupCount - 1)/2) * 24;

    if(s.id === t.id){
      const sourcePort = flow.sourcePortId || makePortId('right', 0.25);
      const targetPort = flow.targetPortId || makePortId('right', 0.75);
      const sp0 = portPosition(s, sourcePort);
      const tp0 = portPosition(t, targetPort);
      const r = 58 + dupIndex * 18;
      const sx = sp0.x, sy = sp0.y, tx = tp0.x, ty = tp0.y;
      const outward = Math.max(1, Math.sign((sx - (s.x+s.width/2)) || 1));
      const d = `M${sx},${sy} C${sx+outward*r},${sy-r} ${tx+outward*r},${ty+r} ${tx},${ty}`;
      return { d, labelX:sx+outward*r*.85, labelY:sy-r*.35, sourcePoint:{x:sx,y:sy}, targetPoint:{x:tx,y:ty} };
    }

    const sp = flow.sourcePortId ? portPosition(s, flow.sourcePortId) : portPosition(s, bestPortToward(s, t));
    const tp = flow.targetPortId ? portPosition(t, flow.targetPortId) : portPosition(t, bestPortToward(t, s));
    const mid = { x:(sp.x + tp.x)/2, y:(sp.y + tp.y)/2 };
    const dx = tp.x-sp.x, dy = tp.y-sp.y;
    const len = Math.hypot(dx,dy) || 1;
    const nx = -dy/len, ny = dx/len;
    const style = flow.connectionStyle || 'arc';
    let d, labelX, labelY;

    if(style === 'straight'){
      // Keep the path endpoints exactly on the selected ports. Earlier versions
      // shifted the entire straight line for duplicate connections, which could
      // make the arrow look detached from the defined source/target point.
      d = `M${sp.x},${sp.y} L${tp.x},${tp.y}`;
      const labelOffset = dupOffset || 0;
      labelX = mid.x + nx * labelOffset;
      labelY = mid.y + ny * labelOffset - 8;
    }else if(style === 'angular'){
      const defaultCp = { x:mid.x + dupOffset, y:mid.y };
      const cp = validControlPoint(flow.controlPoint) || defaultCp;
      // The bend handle represents the center of an orthogonal elbow.
      // Dragging it moves the two right-angle turns while keeping the
      // connection anchored exactly to the selected source/target ports.
      d = `M${sp.x},${sp.y} L${cp.x},${sp.y} L${cp.x},${cp.y} L${tp.x},${cp.y} L${tp.x},${tp.y}`;
      const labelPoint = labelPointForAngularPath(sp, cp, tp);
      labelX = labelPoint.x;
      labelY = labelPoint.y - 8;
      return { d, labelX, labelY, sourcePoint:sp, targetPoint:tp, controlPoint:cp };
    }else{
      const curve = clamp(len * .18, 35, 120) + dupOffset;
      const defaultCp = { x:mid.x + nx * curve, y:mid.y + ny * curve };
      const cp = validControlPoint(flow.controlPoint) || defaultCp;
      d = `M${sp.x},${sp.y} Q${cp.x},${cp.y} ${tp.x},${tp.y}`;
      const labelPoint = quadraticPoint(sp, cp, tp, 0.5);
      labelX = labelPoint.x;
      labelY = labelPoint.y - 8;
      return { d, labelX, labelY, sourcePoint:sp, targetPoint:tp, controlPoint:cp };
    }
    return { d, labelX, labelY, sourcePoint:sp, targetPoint:tp };
  }

  function validControlPoint(point){
    if(!point || typeof point.x !== 'number' || typeof point.y !== 'number') return null;
    if(!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    return { x:point.x, y:point.y };
  }

  function quadraticPoint(start, control, end, t=0.5){
    const u = 1 - t;
    return {
      x: u*u*start.x + 2*u*t*control.x + t*t*end.x,
      y: u*u*start.y + 2*u*t*control.y + t*t*end.y
    };
  }

  function labelPointForAngularPath(sp, cp, tp){
    const points = [
      sp,
      { x:cp.x, y:sp.y },
      { x:cp.x, y:cp.y },
      { x:tp.x, y:cp.y },
      tp
    ];
    // Use the midpoint of the longest visible segment. This keeps the label
    // attached to the actual elbow connector instead of placing it directly on
    // the draggable bend handle/control point.
    let best = null;
    for(let i=0; i<points.length-1; i++){
      const a = points[i], b = points[i+1];
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if(length < 1) continue;
      if(!best || length > best.length){
        best = { length, point:{ x:(a.x + b.x)/2, y:(a.y + b.y)/2 } };
      }
    }
    return best?.point || { x:(sp.x + tp.x)/2, y:(sp.y + tp.y)/2 };
  }

  function center(c){ return { x:c.x+c.width/2, y:c.y+c.height/2 }; }

  function reconnect(flow,end,drop){
    const component=end==='source'?'sourceComponentId':'targetComponentId';
    const port=end==='source'?'sourcePortId':'targetPortId';
    if(flow[component]===drop.componentId && flow[port]===drop.portId)return false;
    flow[component]=drop.componentId;
    flow[port]=drop.portId;
    return true;
  }

  root.MessageFlowConnections=Object.freeze({
    PORT_SIDES,makePortId,portDefsForComponent,genericPortDefs,portDefById,portLabel,portPosition,
    nearestPortId,centeredPortIdFromPoint,bestPortToward,canConnect,buildConnectionPath,draftConnectionPath,reconnect
  });
})(globalThis);
