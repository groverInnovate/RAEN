(() => {
const el=id=>document.getElementById(id);
let state, plan='greedy', selected=4, map, popup, version=0;
const markers=[];
const source='delhi';
function layer(name,type,paint,filter){
  return {id:name,source,'source-layer':name.split('-')[0],type,paint,...(filter?{filter}:{})};
}
const style={
  version:8,
  sources:{
    delhi:{type:'vector',tiles:[location.origin+'/tiles/{x}-{y}.pbf'],minzoom:11,maxzoom:12,
      bounds:[77.1681,28.615,77.342,28.766],
      attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'},
    replay:{type:'geojson',data:{type:'FeatureCollection',features:[]}}
  },
  layers:[
    {id:'base',type:'background',paint:{'background-color':'#152e2e'}},
    layer('landcover','fill',{'fill-color':'#214640'}),
    layer('park','fill',{'fill-color':'#214640'}),
    layer('water','fill',{'fill-color':'#174c63'}),
    layer('transportation','line',{'line-color':'#31504e','line-width':1}),
    layer('transportation-major','line',{'line-color':'#48635b','line-width':2},['in','class','primary','trunk','motorway','secondary']),
    layer('transportation-rail','line',{'line-color':'#7d8c79','line-width':1,'line-dasharray':[2,3]},['==','class','rail']),
    {id:'links',type:'line',source:'replay',filter:['==','$type','LineString'],paint:{'line-width':2.1,'line-color':'#bcf488','line-opacity':0.85,'line-dasharray':[3,2]}},
    {id:'points',type:'circle',source:'replay',filter:['==','$type','Point'],paint:{'circle-radius':6,'circle-stroke-color':'#142e2b','circle-stroke-width':2,'circle-color':['case',['get','waiting'],'#ff936a','#ffffff']}}
  ]
};
function fit(){
  if(!state||!map)return;
  const bounds=new maplibregl.LngLatBounds();
  [...state.calls,...state.sites.map(s=>s.point)].forEach(p=>bounds.extend(p));
  map.fitBounds(bounds,{padding:{left:34,right:34,top:48,bottom:75},duration:0});
}
function init(){
  map=new maplibregl.Map({container:'map',style,center:[77.22,28.658],zoom:13,
    maxBounds:[[77.168,28.615],[77.341,28.765]],minZoom:11,maxZoom:16,dragRotate:false,
    attributionControl:false});
  map.addControl(new maplibregl.AttributionControl({compact:false}));
  map.addControl(new maplibregl.NavigationControl({showCompass:false}));
  map.on('resize',fit);
  map.on('load',()=>{
    for(const [name,x,y] of [['CIVIL LINES',77.229,28.684],['KAROL BAGH',77.19,28.651],['RED FORT',77.242,28.654],['OLD DELHI',77.232,28.648],['YAMUNA',77.257,28.665]]){
      const tag=document.createElement('div');
      tag.className='district';tag.textContent=name;
      new maplibregl.Marker({element:tag}).setLngLat([x,y]).addTo(map);
    }
    state.sites.forEach((s,i)=>{
      const btn=document.createElement('button');
      const label=document.createElement('span');
      label.textContent=s.label;
      btn.append(document.createElement('i'),label);
      btn.className='pin';
      btn.setAttribute('aria-label','Inspect '+s.label);
      btn.onclick=()=>{selected=i;render()};
      new maplibregl.Marker({element:btn}).setLngLat(s.point).addTo(map);
      markers.push(btn);
    });
    map.on('click','points',e=>{
      const i=e.features[0].properties.index;
      const j=state[plan][i];
      popup?.remove();
      popup=new maplibregl.Popup({closeButton:false}).setLngLat(state.calls[i]).setText('Call '+(i+1)+' · '+(j===null?'Waiting':state.sites[j].label)).addTo(map);
    });
    fit();render();
  });
}
function render(){
  if(!state)return;
  popup?.remove();
  const assigned=state[plan],count=assigned.filter(j=>j!==null).length;
  const gain=state.greedy.filter(j=>j===null).length-state.optimal.filter(j=>j===null).length;
  el('total').textContent=count+' / '+assigned.length;
  el('delta').textContent=plan==='greedy'?(assigned.length-count)+' waiting':'+'+gain+' vs nearest';
  el('explain').textContent=plan==='greedy'?'Each call takes the nearest open slot in arrival order.':'Maximize placements first, then minimize total straight-line distance.';
  el('near').setAttribute('aria-pressed',plan==='greedy');
  el('flow').setAttribute('aria-pressed',plan==='optimal');
  el('site').value=selected;
  el('night').value=state.night;
  const site=state.sites[selected],closed=state.closed.includes(site.code);
  el('details').replaceChildren();
  for(const [key,value] of [['Reported occupancy', (site.occupied??'—')+' / '+site.capacity],['Simulated placements',assigned.filter(j=>j===selected).length+' / '+site.slots],['Scenario status',closed?'Closed':site.slots?'Participating':'No slots']]){
    const row=document.createElement('div'),b=document.createElement('b');
    b.textContent=value;row.append(key,b);el('details').append(row);
  }
  el('toggle').textContent=closed?'Reopen shelter':'Simulate closure';
  el('toggle').disabled=!closed&&!site.slots;
  el('restore').disabled=!state.closed.length&&state.night===6&&plan==='greedy';
  markers.forEach((btn,i)=>{
    btn.classList.toggle('off',!state.sites[i].slots);
    btn.classList.toggle('selected',selected===i);
    btn.setAttribute('aria-pressed',selected===i);
  });
  if(!map?.getSource('replay'))return;
  const features=[];
  assigned.forEach((j,i)=>{
    const point=state.calls[i];
    features.push({type:'Feature',properties:{waiting:j===null,index:i},geometry:{type:'Point',coordinates:point}});
    if(j!==null)features.push({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[point,state.sites[j].point]}});
  });
  map.getSource('replay').setData({type:'FeatureCollection',features});
}
async function refresh(night,closed,reset=false){
  const request=++version;
  el('notice').textContent='';
  try{
    const res=await fetch('/api/replay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({night,closed})});
    if(!res.ok)throw Error();
    const next=await res.json();
    if(request!==version)return;
    state=next;
    if(reset){selected=4;plan='greedy';fit()}
    if(!el('night').options.length){
      state.dates.forEach((day,i)=>el('night').add(new Option(new Date(day+'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}),i)));
      state.sites.forEach((s,i)=>el('site').add(new Option(s.label+' · NS '+s.code,i)));
      el('night').disabled=el('site').disabled=false;
    }
    render();
    if(!map)try{init()}catch{el('notice').textContent='WebGL unavailable. Use the shelter selector to examine the replay.'}
  }catch{
    if(request===version){el('notice').textContent='Replay unavailable. Check the server and reload.';render()}
  }
}
el('near').onclick=()=>{plan='greedy';render()};
el('flow').onclick=()=>{plan='optimal';render()};
el('site').onchange=e=>{selected=Number(e.target.value);render();map?.panTo(state.sites[selected].point)};
el('night').onchange=e=>refresh(Number(e.target.value),state.closed);
el('toggle').onclick=()=>{
  const code=state.sites[selected].code;
  refresh(state.night,state.closed.includes(code)?state.closed.filter(c=>c!==code):[...state.closed,code]);
};
el('fit').onclick=fit;
el('restore').onclick=()=>refresh(6,[],true);
function show(city){
  el('city').hidden=!city;el('lab').hidden=city;
  el('cityTab').setAttribute('aria-pressed',city);el('labTab').setAttribute('aria-pressed',!city);
  if(city){map?.resize();fit()}
}
el('cityTab').onclick=()=>show(true);
el('labTab').onclick=()=>show(false);
refresh(6,[]);
})();
