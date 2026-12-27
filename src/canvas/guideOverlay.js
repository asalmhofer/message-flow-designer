/* The overlay is local to the current frame. Draw in screen pixels so ticks
   and numbers stay legible even when the diagram is zoomed out. */
(function(root){
  'use strict';
  function draw(layer,svgEl,guides,{zoom,panX,panY},components,labels){
    const svg=layer.ownerSVGElement;
    const obstacles=[...components.filter(c=>c.shape!=='package'),...labels.values()]
      .map(c=>({x:c.x*zoom,y:c.y*zoom,width:c.width*zoom,height:c.height*zoom}));
    const viewport={width:svg.clientWidth,height:svg.clientHeight};
    const group=svgEl('g',{class:'smartGuides','aria-hidden':'true','pointer-events':'none',transform:'scale('+(1/zoom)+')'});
    for(const guide of guides){
      const {axis,kind}=guide,horizontal=axis==='x';
      const mark=svgEl('g',{'data-axis':axis,'data-guide':kind});
      group.appendChild(mark);
      const point=(u,v)=>horizontal?[u,v]:[v,u];
      const crossPan=horizontal?panY:panX;
      const limit=horizontal?viewport.height:viewport.width;
      const path=d=>mark.appendChild(svgEl('path',{d}));
      if(kind==='edge'||kind==='centre'){
        const u=guide.at*zoom,start=point(u,guide.near*zoom-9),end=point(u,guide.far*zoom+9);
        // Interrupt the line through component and label interiors.
        const cuts=[];
        for(const box of obstacles){
          const [a,b]=point(box.x,box.y),[w,h]=point(box.width,box.height);
          if(u>a+2 && u<a+w-2)cuts.push([b+2,b+h-2]);
        }
        let cursor=guide.near*zoom-9,d='';
        const last=guide.far*zoom+9;
        for(const [a,b] of cuts.sort((a,b)=>a[0]-b[0])){
          if(a>=last)break;
          if(cursor<a)d+='M'+point(u,cursor)+'L'+point(u,a);
          cursor=Math.max(cursor,b);
        }
        if(cursor<last)d+='M'+point(u,cursor)+'L'+end;
        path(d);
        for(const [x,y] of [start,end]){
          path('M'+(x-2.5)+','+(y-2.5)+'l5,5m0,-5l-5,5');
        }
        continue;
      }
      const spans=kind==='gap'?guide.pairs.map(([from,to])=>({from,to,near:guide.near,far:guide.far})):guide.boxes;
      function place(span,side,offset){
        const from=span.from*zoom,to=span.to*zoom;
        const v=(side<0?span.near:span.far)*zoom+side*offset;
        const prefix=kind==='size'?(horizontal?'W ':'H '):'';
        const label=prefix+(Math.round((span.to-span.from)*10)/10);
        const width=label.length*6.5+12;
        const short=to-from<(horizontal?width+10:28);
        const [x,y]=point((from+to)/2,short?v+side*(horizontal?14:width/2+5):v);
        const rect={x:x-width/2,y:y-9,width,height:18};
        const cross=horizontal?y:x,margin=horizontal?12:width/2+3;
        let score=cross+crossPan<margin||cross+crossPan>limit-margin?100:0;
        for(const box of obstacles){
          if(rect.x<box.x+box.width+3 && rect.x+width+3>box.x && rect.y<box.y+box.height+3 && rect.y+21>box.y)score+=5;
          const [a,b]=point(box.x,box.y),[w,h]=point(box.width,box.height);
          if(a<to && a+w>from && b<v && b+h>v)score++;
        }
        return {from,to,v,rect,label,score};
      }
      // Move both measurements together so the repeated distance reads as a pair.
      const preferred=horizontal&&kind==='size'?-1:1;
      let chosen,best=Infinity;
      for(const offset of [27,54,78]){
        for(const side of [preferred,-preferred]){
          const pair=spans.map(s=>place(s,side,offset));
          const score=pair[0].score+pair[1].score;
          if(score<best){chosen=pair;best=score;}
          if(!best)break;
        }
        if(!best)break;
      }
      for(const {from,to,v,rect,label} of chosen){
        path('M'+point(from,v)+'L'+point(to,v)+'M'+point(from,v-4)+'L'+point(from,v+4)+
          'M'+point(to,v-4)+'L'+point(to,v+4));
        mark.appendChild(svgEl('rect',{...rect,rx:5}));
        const text=svgEl('text',{x:rect.x+rect.width/2,y:rect.y+12.75,'text-anchor':'middle'});
        text.textContent=label;
        mark.appendChild(text);
        obstacles.push(rect);
      }
    }
    layer.appendChild(group);
  }
  root.MessageFlowGuideOverlay=Object.freeze({draw});
})(globalThis);
