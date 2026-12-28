/* The canvas menu and inspector use the same commands and eligibility rules. */
(function(root){
  'use strict';
  const align=[
    ['left','alignLeft','Left','Align left'],
    ['centre','alignCentre','Centre','Align horizontal centres'],
    ['right','alignRight','Right','Align right'],
    ['top','alignTop','Top','Align top'],
    ['middle','alignMiddle','Middle','Align vertical centres'],
    ['bottom','alignBottom','Bottom','Align bottom']
  ];
  const distribution=[
    ['gaps-x','gapX','Horizontal','Equal horizontal gaps'],
    ['gaps-y','gapY','Vertical','Equal vertical gaps'],
    ['centres-x','centresX','Horizontal','Distribute horizontal centres'],
    ['centres-y','centresY','Vertical','Distribute vertical centres']
  ];
  const match=[
    ['match-width','matchWidth','Width','Match width'],
    ['match-height','matchHeight','Height','Match height'],
    ['match-both','matchBoth','Both','Match width and height']
  ];
  const menuNames={centre:'Align vertically',middle:'Align horizontally','centres-x':'Distribute horizontally','centres-y':'Distribute vertically'};
  const dimensions=ref=>Math.round(ref.width*10)/10+' × '+Math.round(ref.height*10)/10+' px';

  function html(items,escape,menu=false,section=null){
    if(items.length<2)return '<p class="layoutHint">Select at least two independent components. Ports, interfaces and package contents follow their owners.</p>';
    const ref=items[0],name=escape(ref.name||'Unnamed component');
    const small=items.length<3;
    function buttons(rows,disabled=false){
      return rows.map(([action,symbol,label,title])=>{
        const aria=menu&&menuNames[action]||title;
        const tip=disabled?'Select three or more independent components':title;
        return `<button type="button" data-layout="${action}" aria-label="${aria}" title="${tip}" ${disabled?'disabled':''}>
          ${root.MessageFlowIcons.svg(symbol)}<span>${label}</span></button>`;
      }).join('');
    }
    const groups={
      align:`<div role="group" aria-label="Align"><h3>Align</h3>
        <div class="layoutTriplet">${buttons(align)}</div></div>`,
      distribute:`<div role="group" aria-label="Distribute">
        <h3>Distribute${small?'<span>3 or more required</span>':''}</h3>
        <div class="layoutDistribution"><span>Gaps</span>${buttons(distribution.slice(0,2),small)}
        <span>Centres</span>${buttons(distribution.slice(2),small)}</div></div>`,
      match:`<div role="group" aria-label="Match size"><h3>Match size</h3>
        <div class="layoutTriplet">${buttons(match)}</div>
        <div class="sizeReference"><span>Reference</span><strong title="${name}">${name}</strong><span>${dimensions(ref)}</span></div>
      </div>`
    };
    return `<section class="layoutControls" aria-label="Selection layout">${section?groups[section]:Object.values(groups).join('')}</section>`;
  }
  function description(action){
    const label=[...align,...distribution,...match].find(([id])=>id===action)?.[3];
    return label?.toLowerCase() || 'arrange components';
  }
  root.MessageFlowLayoutControls=Object.freeze({html,dimensions,description});
})(globalThis);
