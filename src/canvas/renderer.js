/* Persistent SVG layers for the interactive diagram. Export uses detached glyphs. */
(function(root){
  'use strict';
  const elements=root.MessageFlowElements;
  const same=(a,b)=>a && a.length===b.length && a.every((value,i)=>value===b[i]);

  function attributes(node,values){
    for(const [name,value] of Object.entries(values)){
      if(value==null)node.removeAttribute(name);
      else if(node.getAttribute(name)!==String(value))node.setAttribute(name,value);
    }
  }

  // Remove obsolete keys before ordering the survivors. Inserting a new sibling
  // should never detach the user's focus from an unchanged item.
  function layer(parent){
    const entries=new Map();
    return (items,update)=>{
      const keep=new Set(items.map(item=>item.id));
      for(const [id,entry] of entries){
        if(!keep.has(id)){
          entry.node.remove();
          entries.delete(id);
        }
      }
      let next=parent.firstChild;
      for(const item of items){
        let entry=entries.get(item.id);
        if(!entry){
          entry={};
          entries.set(item.id,entry);
        }
        update(entry,item);
        if(entry.node!==next)parent.insertBefore(entry.node,next);
        next=entry.node.nextSibling;
      }
    };
  }

  function create({els,svgEl,classNames,dashPattern,componentShapeEl,componentTextEl,
    renderQuickConnect,renderPorts,renderResizeHandles,shouldShowPorts,canConnect}){
    const components=layer(els.componentsLayer),connections=layer(els.connectionsLayer);
    const annotations=layer(els.annotationsLayer),labels=layer(els.labelsLayer);
    const bounds=c=>[c.x,c.y,c.width,c.height];

    function viewport(settings,presentation,empty,cursor){
      const {zoom,panX,panY,showGrid}=settings;
      attributes(els.viewport,{transform:`translate(${panX},${panY}) scale(${zoom})`});
      const grid=showGrid && !presentation?'block':'none',hint=empty?'block':'none';
      if(els.gridRect.style.display!==grid)els.gridRect.style.display=grid;
      if(els.emptyHint.style.display!==hint)els.emptyHint.style.display=hint;
      if(els.svg.style.cursor!==cursor)els.svg.style.cursor=cursor;
    }

    function drawAnnotations(items,byId,focus){
      const comments=items.filter(c=>c.shape==='umlComment' && byId.has(c.annotatedElementId));
      annotations(comments,(entry,c)=>{
        const target=byId.get(c.annotatedElementId);
        const opacity=focus && Math.min(focus.component(c).opacity,focus.component(target).opacity);
        const inputs=[...bounds(c),...bounds(target),opacity];
        if(same(entry.inputs,inputs))return;
        const center=b=>({x:b.x+b.width/2,y:b.y+b.height/2});
        const a=elements.boundary(c,center(target)).point,b=elements.boundary(target,center(c)).point;
        entry.node ||= svgEl('path',{class:'annotationLink',fill:'none',stroke:'#94a3b8','stroke-width':1.2,'stroke-dasharray':'5 4'});
        attributes(entry.node,{d:`M${a.x},${a.y}L${b.x},${b.y}`,opacity});
        entry.inputs=inputs;
      });
    }

    function drawComponents({items,byId,settings,ui,selectedFlow,animation,active,processing,focus,
      sizeAnchor,placing,connecting,pendingPort,preview}){
      drawAnnotations(items,byId,focus);
      const selection=new Set(ui.selectedComponentIds),present=ui.presentationMode;
      const sources=new Set(active.map(f=>f.sourceComponentId)),targets=new Set(active.map(f=>f.targetComponentId));
      const ordered=items.slice().sort((a,b)=>Number(elements.attached(a.shape))-Number(elements.attached(b.shape)) || (a.zIndex||0)-(b.zIndex||0));
      components(ordered,(entry,c)=>{
        const selected=selection.has(c.id),attached=elements.attached(c.shape);
        const sending=animation.running && animation.phase==='transfer' && sources.has(c.id);
        const receiving=animation.running && !animation.manualWaiting &&
          ['arrived','processing'].includes(animation.phase) && targets.has(c.id);
        const endpoint=!present && selectedFlow && (selectedFlow.sourceComponentId===c.id || selectedFlow.targetComponentId===c.id);
        const g=entry.node ||= svgEl('g',{'data-id':c.id});
        const classes=classNames('componentGroup',c.shape==='package' && 'packageComponent',
          selected && 'selected',endpoint && 'flowEndpointSelected',sending && 'activeSource',
          receiving && 'activeTarget',receiving && processing && 'processing');
        const effect=focus?.component(c);
        const interaction=[classes,present,c.name,effect?.opacity,effect?.highlight];
        if(!same(entry.interaction,interaction)){
          attributes(g,{class:classes,role:present?'img':'button',tabindex:present?null:0,'aria-label':'Component: '+c.name,
            opacity:effect?.opacity,visibility:effect?.opacity===0?'hidden':null});
          entry.ring?.remove();
          entry.ring=null;
          if(effect?.highlight){
            entry.ring=svgEl('rect',{class:'focusOutline',...root.MessageFlowPresentationFocus.outline(c)});
            g.prepend(entry.ring);
          }
          entry.interaction=interaction;
        }

        const geometry=[...bounds(c),c.shape,c.attachment?.side];
        const shape=[...geometry,settings.diagramTheme,c.fillColor,c.fillOpacity,c.borderStyle,c.borderColor,c.borderWidth,c.borderOpacity];
        if(!same(entry.shape,shape)){
          const glyph=componentShapeEl(c);
          if(entry.glyph)entry.glyph.replaceWith(glyph);
          else g.append(glyph);
          entry.glyph=glyph;
          entry.shape=shape;
        }
        const text=[...geometry,c.name,c.textAlign,c.textColor,c.textOpacity,c.fontWeight,c.fontSize,c.stereotype,c.details,c.nodeKind];
        if(!same(entry.text,text)){
          const content=componentTextEl(c);
          if(entry.content)entry.content.replaceWith(content);
          else g.append(content);
          entry.content=content;
          entry.text=text;
        }

        const quick=!(selected && (selection.size>1 || preview)) && canConnect(c) && !attached &&
          !present && !animation.running && !placing && !connecting && settings.activeCanvasMode==='select';
        const ports=shouldShowPorts(c.id);
        const resize=selected && selection.size===1 && !present && !attached;
        const controls=[...geometry,c.name,selected && !present,resize,sizeAnchor===c.id,
          quick,quick && settings.zoom,ports,ports && connecting===c.id && pendingPort];
        if(!same(entry.controls,controls)){
          entry.outline?.remove();
          entry.outline=null;
          if(selected && !present){
            entry.outline=svgEl('rect',{class:classNames('componentSelectionOutline',sizeAnchor===c.id && 'sizeAnchor'),
              x:c.x-5,y:c.y-5,width:c.width+10,height:c.height+10,rx:4,fill:'none',stroke:'#818cf8',
              'stroke-width':1,'pointer-events':'none'});
            g.prepend(entry.outline);
          }
          entry.handles?.remove();
          entry.handles=null;
          if(quick || ports || resize){
            const handles=entry.handles=svgEl('g',{class:'componentControls'});
            if(quick)renderQuickConnect(handles,c);
            if(ports)renderPorts(handles,c);
            if(resize)renderResizeHandles(handles,c);
            g.append(handles);
          }
          entry.controls=controls;
        }
      });
    }

    function drawConnections({flows,geometry,paths,active,completed,editing,selected,focus}){
      const visible=[];
      flows.forEach((flow,index)=>{
        if((!editing || !flow.hiddenInDrawingMode) && geometry.has(flow.id))visible.push({id:flow.id,flow,index});
      });
      connections(visible,(entry,{id,flow,index})=>{
        const effect=focus?.connection(id),trace=effect==='trace';
        const path=paths?.get(id) || geometry.get(id),playing=focus?effect==='active':active.has(id),chosen=selected===id;
        const style=flow.style || {},done=completed.has(id);
        const inputs=[index,path.d,playing,chosen,done,chosen && editing,style.color,style.thickness,style.lineStyle,style.opacity,effect,focus?.opacity];
        if(same(entry.inputs,inputs))return;
        if(!entry.node){
          entry.node=svgEl('g');
          entry.marker=svgEl('marker',{viewBox:'0 0 10 10',refX:10,refY:5,markerWidth:5,markerHeight:5,orient:'auto-start-reverse'});
          entry.arrow=svgEl('path',{d:'M0,0 L10,5 L0,10 z'});
          entry.marker.append(entry.arrow);
          entry.line=svgEl('path',{id:'path-'+id,'data-id':id});
          entry.node.append(entry.marker,entry.line);
        }
        const color=trace?root.MessageFlowPresentationFocus.traceColor:playing?'#f59e0b':(style.color || '#475569');
        const opacity=style.lineStyle==='none'?0:(style.opacity ?? 1);
        const markerId='flow-arrow-'+index;
        attributes(entry.marker,{id:markerId});
        attributes(entry.arrow,{fill:color,'fill-opacity':opacity});
        if(chosen && editing && opacity>0){
          if(!entry.outline){
            entry.outline=svgEl('path',{class:'flowSelectionOutline',fill:'none',stroke:'#818cf8',
              'stroke-opacity':.2,'pointer-events':'none','vector-effect':'non-scaling-stroke'});
            entry.line.before(entry.outline);
          }
          attributes(entry.outline,{d:path.d,'stroke-width':Number(style.thickness ?? 1.7)+5});
        }else{
          entry.outline?.remove();
          entry.outline=null;
        }
        attributes(entry.line,{
          class:classNames('flowPath',chosen && 'selected',playing && 'active',done && 'completed',
            trace && 'focusTrace',effect==='hidden' && 'focusHidden'),
          d:path.d,'stroke-dasharray':dashPattern(style.lineStyle,style.thickness ?? 1.7),
          'stroke-opacity':opacity,stroke:!playing && chosen?'#2563eb':color,
          'stroke-width':playing?4.2:(style.thickness || 2.2),'marker-end':'url(#'+markerId+')'
        });
        entry.line.style.stroke=color;
        entry.line.style.opacity=effect==='inactive'?String(.15*focus.opacity):'';
        entry.line.style.strokeWidth=playing?'2.8':String(style.thickness || 1.7);
        entry.inputs=inputs;
      });
    }

    function drawLabels(layout,byId,selected){
      // Suspend labels while presenting or playing, then reuse the same nodes.
      if(!layout){
        els.labelsLayer.style.display='none';
        return;
      }
      if(els.labelsLayer.style.display)els.labelsLayer.style.display='';
      labels(layout.items,(entry,item)=>{
        const flow=byId.get(item.id),box=layout.placements.get(item.id),fontSize=item.fontSize;
        const inputs=[flow.messageText,flow.sequenceNumber,flow.style?.textColor,flow.style?.textOpacity,fontSize,...bounds(box)];
        const g=entry.node ||= svgEl('g',{class:'flowLabelGroup','data-id':flow.id,tabindex:0,role:'button'});
        g.classList.toggle('selected',selected===flow.id);
        if(same(entry.inputs,inputs))return;
        entry.inputs=inputs;
        g.replaceChildren();
        g.setAttribute('aria-label',`Message label: ${flow.messageText}. Drag to position; Enter to rename.`);
        g.style.fontSize = `${fontSize}px`;
        const title = svgEl('title',{}); title.textContent = flow.messageText || 'Message'; g.appendChild(title);
        g.appendChild(svgEl('rect',{class:'flowLabelBackground',x:box.x,y:box.y,width:box.width,height:box.height,rx:7}));
        const sequence = svgEl('text',{class:'labelSequence',x:box.x+14,y:box.y+box.height/2,'dominant-baseline':'middle','text-anchor':'middle','font-size':11});
        sequence.textContent = flow.sequenceNumber;
        g.appendChild(sequence);
        const text = svgEl('text',{class:'flowLabel editLabel',x:box.x+32,y:box.y+box.height/2,'font-size':fontSize,fill:flow.style?.textColor || '#1e293b','fill-opacity':flow.style?.textOpacity ?? 1,'data-id':flow.id});
        text.style.fill = flow.style?.textColor || '#1e293b';
        item.lines.forEach((line,index) => {
          const span = svgEl('tspan',{x:box.x+32,dy:index === 0 ? -(item.lines.length-1)*(fontSize+4)/2 : fontSize+4});
          span.textContent = line; text.appendChild(span);
        });
        g.appendChild(text);
      });
    }

    let selectionInputs;
    function drawSelection(inputs,draw){
      if(same(selectionInputs,inputs))return;
      selectionInputs=inputs;
      if(els.selectionLayer.firstChild)els.selectionLayer.replaceChildren();
      draw();
    }

    return {viewport,drawComponents,drawConnections,drawLabels,drawSelection};
  }
  root.MessageFlowRenderer=Object.freeze({create});
})(globalThis);
