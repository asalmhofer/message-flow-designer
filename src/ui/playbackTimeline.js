/* Live timeline only. The playback clock owns all sampling and transport state.
   Keep the track DOM stable during drags, keyboard navigation and playback. */
(function(root){
  'use strict';
  const tick=root.MessageFlowMotion.timing.step;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function stamp(ms){
    const units=Math.floor(Math.max(0,ms)/tick);
    return String(Math.floor(units/600)).padStart(2,'0')+':'+String(Math.floor(units/10)%60).padStart(2,'0')+'.'+units%10;
  }
  const seconds=ms=>(ms/1000).toFixed(1);
  const snap=ms=>Math.round(ms/tick)*tick;
  const setText=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
  const phases={transfer:'Travel',arrived:'Arrival',processing:'Processing',delay:'Delay',waiting:'Waiting'};
  function create({playback,icon,escapeHtml,onLayout,onRange}){
    const $=id=>document.getElementById(id);
    const panel=$('liveTimeline'),compact=$('compactPlayback'),seek=$('timeSeek'),toggle=$('timelineToggle');
    const wrap=$('canvasWrap'),state=playback.state;
    const button=(id,label,symbol,content='')=>'<button type="button" id="'+id+'" aria-label="'+label+'" title="'+label+'">'+
      (symbol?icon(symbol):'')+content+'</button>';
    function endpoint(id,name,symbol){
      return '<div class="rangePoint">'+button('mark'+id,'Set range '+name+' at playhead',symbol,id)+
        '<label><input id="range'+id+'" type="number" step="0.1" min="0" aria-label="Playback range '+name+' in seconds">s</label></div>';
    }
    panel.innerHTML=`
      <div class="timelineTools">
        <strong>Timeline</strong>
        <div class="timelineClocks"><span id="timelineNow"></span><span id="timeRemaining"></span></div>
        <div class="timelineScale">
          ${button('timelineMinus','Zoom out timeline','minus')}
          ${button('timelineFit','Fit entire timeline',null,'Fit')}
          ${button('timelinePlus','Zoom in timeline','plus')}
        </div>
      </div>
      <div id="trackScroll" class="trackScroll">
        <div id="trackContent" class="trackContent">
          <div class="timeRuler" id="timeRuler" role="slider" aria-label="Detailed animation position" aria-valuemin="0" tabindex="0"></div>
          <div id="messageTracks"></div>
          <div class="rangeShade before"></div><div class="rangeShade after"></div>
          <div class="detailPlayhead"></div>
        </div>
      </div>
      <div class="timelineFooter">
        <div class="timelineLegend">${Object.entries(phases).map(([key,label])=>'<span class="'+key+'">'+label+'</span>').join('')}</div>
        <div class="timeRange" role="group" aria-label="Playback range">
          ${endpoint('In','start','rangeStart')}${endpoint('Out','end','rangeEnd')}
          ${button('rangeReset','Clear playback range','reset')}
        </div>
      </div>`;
    const rail=seek.firstElementChild,scroll=$('trackScroll'),content=$('trackContent'),ruler=$('timeRuler');
    const tracks=$('messageTracks'),start=$('rangeIn'),end=$('rangeOut');
    const now=$('elapsedTime'),total=$('totalTime'),remaining=$('timeRemaining'),detail=$('timelineNow');
    let plan,duration=0,playbackRate=1,previous=[],scenario,zoom=1,index,position=0,drag,viewport=0;
    const percent=ms=>100*ms/(duration||1)+'%';
    // At small scales retain a clear, clickable subset of group starts.
    // The full track view always contains every message.
    function markers(){
      const width=rail.clientWidth;
      if(!plan || !width)return;
      let last=-Infinity;
      const html=[];
      for(const entry of plan.entries){
        const x=width*entry.start/duration;
        if(x-last<10)continue;
        last=x;
        const name=escapeHtml(entry.flows.map(f=>f.messageText || 'Message').join(' | '));
        html.push('<i data-seek="'+entry.start+'" style="left:'+percent(entry.start)+'" title="'+stamp(entry.start)+' · '+name+'"></i>');
      }
      $('miniMarkers').innerHTML=html.join('');
    }
    new ResizeObserver(markers).observe(rail);
    function point(){
      if(state.running || state.phase==='completed')return Math.min(duration,state.time);
      if(state.phase==='ready' && plan.entries[index]){
        const time=plan.entries[index].start;
        if(!playback.range || (time>=playback.range.start && time<playback.range.end))return time;
      }
      if(playback.range)return playback.range.start;
      return plan.entries[index]?.start || 0;
    }
    function frame(){
      if(!duration){
        compact.style.setProperty('--position','0%');
        compact.title='No messages';
        seek.setAttribute('aria-valuenow','0');
        seek.removeAttribute('aria-valuetext');
        return;
      }
      position=point();
      const elapsed=stamp(position),label=elapsed+' of '+stamp(duration);
      setText(now,elapsed);
      compact.style.setProperty('--position',percent(position));
      const {start=0,end=duration}=playback.range || {};
      const left=(end-clamp(position,start,end))/playbackRate;
      const countdown=stamp(Math.ceil(left/tick)*tick);
      compact.title=label+' · '+countdown+' remaining at '+playbackRate+'×';
      seek.setAttribute('aria-valuenow',String(position/1000));
      seek.setAttribute('aria-valuetext',label);
      if(panel.hidden)return;
      setText(detail,elapsed+' / '+stamp(duration));
      setText(remaining,countdown+' left');
      content.style.setProperty('--position',percent(position));
      ruler.setAttribute('aria-valuenow',String(position/1000));
      ruler.setAttribute('aria-valuetext',label);
      $('markIn').disabled=snap(position)>=(playback.range?.end??duration);
      $('markOut').disabled=snap(position)<=(playback.range?.start??0);
      if(zoom>1 && !drag && state.running && !state.paused)follow();
    }

    function follow(){
      const x=position/duration*viewport*zoom;
      if(x<scroll.scrollLeft || x>scroll.scrollLeft+viewport-2)scroll.scrollLeft=x-viewport*.2;
    }
    function rangeView(){
      const a=playback.range?.start || 0,b=playback.range?.end ?? duration;
      for(const node of [content,compact]){
        node.style.setProperty('--range-start',percent(a));
        node.style.setProperty('--range-end',percent(b));
        node.classList.toggle('hasRange',!!playback.range);
      }
      start.max=seconds(b-tick);
      end.min=seconds(a+tick);
      end.max=seconds(duration);
      if(document.activeElement!==start)start.value=seconds(a);
      if(document.activeElement!==end)end.value=seconds(b);
      $('rangeReset').disabled=!playback.range;
      frame();
    }
    function apply(a,b){
      const value=a===0 && b===duration ? null : {start:a,end:b};
      playback.setRange(value);
      onRange();
      rangeView();
    }
    function commit(input){
      if(!input.value || !input.validity.valid){
        input.value=seconds(input===start?playback.range?.start||0:playback.range?.end??duration);
        return;
      }
      const value=snap(input.valueAsNumber*1000);
      if(input===start)apply(value,playback.range?.end??duration);
      else apply(playback.range?.start||0,value);
    }
    for(const input of [start,end]){
      input.onchange=()=>commit(input);
      input.onblur=()=>rangeView();
      input.onkeydown=e=>{
        if(e.key==='Escape' || e.key==='Enter'){
          e.stopPropagation();
          e.preventDefault();
          if(e.key==='Escape')input.value=seconds(input===start?playback.range?.start||0:playback.range?.end??duration);
          input.blur();
        }
      };
    }
    $('markIn').onclick=()=>apply(snap(position),playback.range?.end??duration);
    $('markOut').onclick=()=>apply(playback.range?.start||0,snap(position));
    $('rangeReset').onclick=()=>apply(0,duration);

    function scale(){
      if(panel.hidden || !duration)return;
      viewport=scroll.clientWidth;
      content.style.width=zoom*100+'%';
      const desired=duration/Math.max(1,viewport*zoom/86);
      const power=10**Math.floor(Math.log10(desired));
      const step=Math.max(tick,[1,2,5,10].find(n=>n*power>=desired)*power);
      let ticks='';
      for(let ms=0;ms<duration;ms+=step){
        if((duration-ms)/duration*viewport*zoom<56)break;
        ticks+='<span style="left:'+percent(ms)+'">'+stamp(ms)+'</span>';
      }
      ruler.innerHTML=ticks;
      $('timelineMinus').disabled=zoom===1;
      $('timelinePlus').disabled=zoom>=64;
      setText($('timelineFit'),zoom===1?'Fit':zoom+'×');
      scroll.scrollLeft=position/duration*viewport*zoom-viewport/2;
    }
    $('timelineFit').onclick=()=>{zoom=1;scale();};
    $('timelineMinus').onclick=()=>{zoom=Math.max(1,zoom/2);scale();};
    $('timelinePlus').onclick=()=>{zoom=Math.min(64,zoom*2);scale();};
    new ResizeObserver(()=>{if(!panel.hidden && viewport!==scroll.clientWidth)scale();}).observe(scroll);

    function segment(phase,ms,length){
      if(!ms)return '';
      const label=phases[phase]+' · '+seconds(ms)+' s';
      return '<span class="timePhase '+phase+'" style="width:'+100*ms/length+'%" title="'+label+'">'+
        '<span>'+phases[phase]+' · </span><b>'+seconds(ms)+' s</b></span>';
    }
    function buildTracks(){
      const html=[];
      for(const entry of plan.entries){
        const {transfer,arrived,processing,delay,flows,checkpoint}=entry;
        const length=entry.end-entry.start;
        const rows=flows.map((flow,i)=>{
          const process=processing?.durations?.[i] ?? processing?.duration ?? 0;
          const name=escapeHtml(flow.messageText || 'Message');
          const caption=flow.sequenceNumber+' · '+name;
          const bars=segment('transfer',transfer.duration,length)+segment('arrived',arrived.duration,length)+
            segment('processing',process,length)+segment('waiting',(processing?.duration||0)-process,length)+
            segment('delay',delay?.duration,length);
          return `<div class="messageLane">
            <button type="button" class="timeMessage" data-seek="${entry.start}" aria-label="Jump to message ${caption}"
              title="${caption} · ${stamp(entry.start)}"><b>${flow.sequenceNumber}</b><span>${name}</span></button>
            <div class="phaseStrip">${bars}</div>
          </div>`;
        }).join('');
        html.push(`<div class="timeGroup" style="left:${percent(entry.start)};width:${percent(length)}">
          ${rows}${checkpoint?'<span class="timeCheckpoint" title="Presenter checkpoint" aria-label="Presenter checkpoint">'+icon('pause')+'</span>':''}
        </div>`);
      }
      tracks.innerHTML=html.join('');
      tracks.style.height=plan.entries.reduce((max,entry)=>Math.max(max,entry.flows.length),1)*48+'px';
      tracks.children[index]?.classList.add('current');
      scale();
    }
    function expand(open){
      panel.hidden=!open;
      wrap.classList.toggle('timelineOpen',open);
      toggle.setAttribute('aria-expanded',String(open));
      toggle.title=open?'Collapse timeline':'Expand timeline';
      toggle.setAttribute('aria-label',toggle.title);
      if(open){buildTracks();rangeView();}
      else tracks.replaceChildren();
      onLayout();
    }
    toggle.onclick=()=>expand(panel.hidden);
    new ResizeObserver(()=>{
      if(!panel.hidden)wrap.style.setProperty('--timeline-height',panel.offsetHeight+'px');
    }).observe(panel);

    function seekTo(time){
      const target=clamp(Math.round(time),0,duration);
      if(state.paused && state.phase!=='checkpoint' && target===state.time)return;
      playback.scrub(target);
      if(!state.running)drag=null;
    }
    function pointer(event){
      if(!drag || drag.id!==event.pointerId)return;
      if(drag.marker!==undefined && Math.abs(event.clientX-drag.x)<3){
        seekTo(Number(drag.marker));
        return;
      }
      drag.marker=undefined;
      const rect=drag.node.getBoundingClientRect();
      seekTo((event.clientX-rect.left)/rect.width*duration);
      if(!panel.hidden && drag?.node===rail && zoom>1)follow();
    }
    function endDrag(event){
      if(!drag || drag.id!==event.pointerId)return;
      if(event.type==='pointerup')pointer(event);
      drag=null;
      if(!panel.hidden)follow();
    }
    for(const node of [seek,content]){
      const slider=node===seek?seek:ruler;
      slider.onkeydown=event=>{
        if(event.code==='Space' && duration){
          event.preventDefault();
          event.stopPropagation();
          if(!event.repeat)playback.toggle();
          return;
        }
        const offset=event.shiftKey?1000:tick;
        const target={Home:0,End:duration,ArrowLeft:position-offset,ArrowDown:position-offset,
          ArrowRight:position+offset,ArrowUp:position+offset,PageUp:position+5000,PageDown:position-5000}[event.key];
        if(typeof target!=='number' || !duration)return;
        event.preventDefault();
        event.stopPropagation();
        seekTo(snap(target));
        if(!panel.hidden)follow();
      };
      node.onpointerdown=event=>{
        if(!duration || !event.isPrimary || event.button!==0 || event.target.closest('.timeMessage'))return;
        event.preventDefault();
        slider.focus({preventScroll:true});
        node.setPointerCapture(event.pointerId);
        drag={id:event.pointerId,node:node===seek?rail:content,x:event.clientX,marker:event.target.dataset.seek};
        pointer(event);
      };
      node.onpointermove=pointer;
      node.onpointerup=node.onpointercancel=node.onlostpointercapture=endDrag;
      node.onclick=event=>{
        const marker=event.target.closest('.timeMessage');
        if(!marker)return;
        seekTo(Number(marker.dataset.seek));
        if(!panel.hidden)follow();
      };
    }
    function render(source,context){
      const inputs=[context.scenario];
      for(const entry of source.entries){
        inputs.push(entry.transfer.duration,entry.arrived.duration,entry.processing?.duration,entry.delay?.duration,!!entry.checkpoint);
        entry.flows.forEach((f,i)=>inputs.push(f.id,f.messageText,f.sequenceNumber,entry.processing?.durations?.[i]));
      }
      const changed=inputs.length!==previous.length || inputs.some((value,i)=>value!==previous[i]);
      const switched=scenario!==context.scenario;
      scenario=context.scenario;
      plan=source;
      index=context.index;
      playbackRate=context.playbackRate;
      const length=source.entries.at(-1)?.end || 0;
      if(switched || duration!==length){
        zoom=1;
        if(playback.range){
          playback.setRange(null);
          onRange();
        }
      }
      duration=length;
      toggle.disabled=!duration;
      compact.classList.toggle('empty',!duration);
      seek.tabIndex=duration?0:-1;
      seek.setAttribute('aria-disabled',String(!duration));
      if(changed){
        previous=inputs;
        setText(total,stamp(duration));
        setText(now,stamp(0));
        for(const node of [seek,ruler])node.setAttribute('aria-valuemax',String(duration/1000));
        markers();
        if(!panel.hidden){
          if(duration)buildTracks();
          else expand(false);
        }
      }
      rangeView();
      if(!panel.hidden){
        const current=tracks.children[index];
        if(!current?.classList.contains('current')){
          tracks.querySelector('.current')?.classList.remove('current');
          current?.classList.add('current');
        }
      }
    }
    function reset(){
      playback.setRange(null);
      previous=[];
      zoom=1;
    }
    return {render,frame,reset};
  }
  root.MessageFlowPlaybackTimeline=Object.freeze({create});
})(globalThis);
