/* Build active graphics when their inputs change. The frame loop only moves
   existing marks, including during simultaneous transfers and phase feedback. */
(function(root){
  'use strict';
  function create({layer,svgEl,transferLayout,tokenLabel,processingItems,playbackViewport,clamp}){
    let scene=null;
    const rect=(className,attrs)=>svgEl('rect',{class:className,'pointer-events':'none',...attrs});

    function token(flow,path,scale,showNames){
      const group=svgEl('g',{class:'messageToken','data-flow-id':flow.id});
      const dot=svgEl('circle',{r:6*scale,fill:'#d98b16',stroke:'#fff','stroke-width':2*scale});
      group.append(dot);
      const item={id:flow.id,path,group,dot,rank:path.rank,radius:7*scale};
      if(showNames){
        const {lines,width}=tokenLabel(flow),height=12+lines.length*17;
        const label=svgEl('g',{class:'tokenLabel'});
        const text=svgEl('text',{x:0,y:16,'text-anchor':'middle','font-size':12,'font-weight':600,fill:'#92400e'});
        lines.forEach((line,index)=>{
          const span=svgEl('tspan',{x:0,dy:index?17:0});
          span.textContent=line;
          text.append(span);
        });
        label.append(rect('',{x:-width/2,y:0,width,height,rx:6,fill:'#fff',stroke:'#e5c68e','stroke-width':1}),text);
        group.append(label);
        Object.assign(item,{label,baseWidth:width,baseHeight:height,width:width*scale,height:height*scale});
      }
      return item;
    }

    function build({flows,paths,scale,showNames,components,byId,animation,reduced,processing}){
      const traveling=animation.running && animation.phase==='transfer';
      const arrival=!traveling && animation.pulse<1;
      const tokens=[],traces=[],pulses=[],bars=[];
      const processingIds=animation.processingFlows && new Set(animation.processingFlows.map(flow=>flow.id));
      const fragment=document.createDocumentFragment();
      if(!reduced && (traveling || arrival)){
        const ids=new Set(flows.map(flow=>arrival?flow.targetComponentId:flow.sourceComponentId));
        for(const id of ids){
          const node=rect(arrival?'arrivalPulse':'departureCue',{rx:7,fill:'none',stroke:'#d98b16','stroke-width':1.5});
          pulses.push({node,component:byId.get(id)});
          fragment.append(node);
        }
      }
      if(processing && !animation.manualWaiting){
        for(const id of new Set((animation.processingFlows || flows).map(flow=>flow.targetComponentId))){
          const c=byId.get(id),width=Math.min(48,c.width-12);
          const box={x:c.x+(c.width-width)/2,y:c.y+c.height+5,height:3,rx:1.5};
          const node=rect('processingProgress',{...box,fill:'#c98718'});
          fragment.append(rect('processingIndicator',{...box,width,fill:'#f2e5cb'}),node);
          bars.push({node,width,id});
        }
      }
      if(animation.running && animation.phase!=='completed'){
        for(const flow of flows){
          const path=paths.get(flow.id);
          fragment.append(svgEl('path',{class:'activeConnectionOverlay activeConnectionPersistent',d:path.d,
            'stroke-opacity':traveling ? .3:.8,'marker-end':'url(#arrowActive)'}));
          if(traveling && !reduced){
            const trace=svgEl('path',{class:'messageTrace',d:path.d,pathLength:1});
            fragment.append(trace);
            traces.push(trace);
          }
          if(traveling || animation.phase==='arrived')tokens.push(token(flow,path,scale,showNames));
        }
        for(const item of tokens)fragment.append(item.group);
        if(processing){
          const items=processingItems(flows,scale);
          const boxes=root.MessageFlowLabels.layoutCallouts(items,components,playbackViewport());
          for(const item of items){
            if(!processingIds || processingIds.has(item.id))fragment.append(processingBubble(item,boxes.get(item.id)));
          }
        }
      }
      layer.replaceChildren(fragment);
      scene={tokens,traces,pulses,bars,arrival,traveling,reduced,scale,showNames};
      frame(animation);
    }

    function render(options){
      const {animation,flows}=options;
      if(!flows.length || (!animation.running && animation.pulse>=1)){
        if(scene)layer.replaceChildren();
        scene=null;
        return;
      }
      build(options);
    }

    function frame(animation,scale=scene?.scale){
      if(!scene)return;
      const {tokens,traces,pulses,bars,arrival,traveling,reduced,showNames}=scene;
      if(scale!==scene.scale){
        for(const item of tokens){
          item.dot.setAttribute('r',6*scale);
          item.dot.setAttribute('stroke-width',2*scale);
          item.radius=7*scale;
          if(item.label){
            item.width=item.baseWidth*scale;
            item.height=item.baseHeight*scale;
          }
        }
        scene.scale=scale;
      }
      const {travel:progress,tail,pulse:t}=root.MessageFlowTimeline.visuals(animation,reduced);
      if(traces.length){
        for(const trace of traces){
          trace.setAttribute('stroke-dasharray',tail+' '+(1-tail));
          trace.setAttribute('stroke-dashoffset',-(progress-tail));
        }
      }
      if(tokens.length && ((traveling && !reduced) || !tokens[0].point)){
        for(const item of tokens)item.point=item.path.at(progress);
        const labels=showNames?transferLayout.labels(tokens,playbackViewport(),scale):null;
        for(const {id,dot,point,label} of tokens){
          dot.setAttribute('cx',point.x);
          dot.setAttribute('cy',point.y);
          if(label){
            const box=labels.get(id);
            label.setAttribute('transform',`translate(${box.x+box.width/2} ${box.y}) scale(${scale})`);
          }
        }
      }
      if(pulses.length){
        const inset=arrival?3+t*9:4;
        for(const {node,component:c} of pulses){
          if(t>=1){node.remove();continue;}
          node.setAttribute('x',c.x-inset);
          node.setAttribute('y',c.y-inset);
          node.setAttribute('width',c.width+inset*2);
          node.setAttribute('height',c.height+inset*2);
          node.setAttribute('opacity',(1-t)*.75);
        }
        if(t>=1)pulses.length=0;
      }
      for(const {node,width,id} of bars){
        node.setAttribute('width',width*root.MessageFlowTimeline.processingProgress(animation,id,reduced));
      }
    }

    function processingBubble(item, box){
      const {x,y,width,height} = box;
      const {target,heading,lines,scale=1} = item;
      const g = svgEl('g', {class:'processingCallout','data-flow-id':item.id});
      const title = svgEl('title',{}); title.textContent = item.text; g.appendChild(title);
      const cx=target.x+target.width/2,cy=target.y+target.height/2;
      const end={x:clamp(cx,x,x+width),y:clamp(cy,y,y+height)};
      const start={x:clamp(end.x,target.x,target.x+target.width),y:clamp(end.y,target.y,target.y+target.height)};
      g.appendChild(svgEl('path',{class:'actionLeader',d:`M${start.x},${start.y} L${end.x},${end.y}`}));
      g.appendChild(svgEl('rect', { class:'actionBubble', x, y, width, height, rx:14*scale }));
      if(heading){
        const text = svgEl('text',{class:'actionText actionHeading',x:x+width/2,y:y+22*scale});text.style.fontSize=`${11*scale}px`;text.textContent=heading;g.appendChild(text);
      }
      lines.forEach((line, i) => {
        const t = svgEl('text', { class:'actionText', x:x+width/2, y:y+(24+i*17+(heading?18:0))*scale });
        t.style.fontSize=`${12*scale}px`;
        t.textContent = line;
        g.appendChild(t);
      });
      return g;
    }
    return {render,frame};
  }
  root.MessageFlowPlaybackRenderer=Object.freeze({create});
})(globalThis);
