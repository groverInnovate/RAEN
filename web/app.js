const $ = id => document.getElementById(id);
let data, optimized = false;
async function api(route, payload) {
  const response = await fetch('/api/' + route, payload ? {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload)
  } : {});
  if (!response.ok) throw Error('Request failed');
  return response.json();
}

function node(id,name,detail,warn=false) {
  return `<div class="node ${warn?'warn':''}"><span class="id">${id}</span><div><b>${name}</b><em>${detail}</em></div></div>`;
}

function render() {
  const plan = optimized ? data.optimal : data.greedy;
  $('mode').textContent = optimized ? 'Optimized' : 'Nearest first';
  $('count').textContent = plan.filter(j=>j!==null).length + ' / 3 placed';
  $('switch').innerHTML = optimized ? 'Reset to nearest first <span>↺</span>' : 'Optimize placements <span>↗</span>';
  $('left').innerHTML = data.requests.map((r,i)=>node('R'+(i+1),r.name,r.need,plan[i]===null)).join('');
  $('right').innerHTML = data.shelters.map((s,j)=>{
    const i=plan.indexOf(j);
    return node('S'+(j+1),s.name,i<0?'Available':`R${i+1} · ${data.requests[i].times[j]} min · ${j===0?'Step-free':'General'}`);
  }).join('');
  $('connections').innerHTML = plan.map((j,i)=>{
    const y=50+100*i;
    if(j===null) return `<path d="M0 ${y} H150" stroke="#ffbf88" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/><circle cx="150" cy="${y}" r="5" fill="#ffbf88"/>`;
    const end=50+100*j;
    const d=`M0 ${y} C180 ${y} 220 ${end} 400 ${end}`;
    return `<g fill="none" stroke-width="2"><path d="${d}" stroke="#112e28" stroke-width="10"/><path d="${d}" stroke="#76a78b"/><path class="flow" d="${d}" stroke="#c1f974"/></g>`;
  }).join('');
  $('note').textContent = optimized
    ? 'R2 moves to Civil Lines, freeing Mori Gate for R1. R3 can now use the step-free bed at Kashmere Gate.'
    : 'R3 needs the only step-free bed, already assigned to R1. Civil Lines still has a bed but cannot accommodate R3.';
}

$('switch').onclick = () => { optimized=!optimized; render(); };
$('race').onclick = async () => {
  $('race').disabled=true;
  $('result').textContent='Submitting both claims…';
  try {
    const round=crypto.randomUUID().replaceAll('-','');
    const [a,b]=await Promise.all(['01','02'].map(van=>api('claim',{round,van})));
    if(a.winner!==b.winner || a.accepted===b.accepted) throw Error('Conflict');
    $('result').textContent=`Van ${a.winner} reserved the bed. Van ${a.accepted?'02':'01'} was declined. 1 of 2 claims accepted.`;
  } catch {
    $('result').textContent='Could not verify a single winner. Check the server and retry with a fresh round.';
  } finally { $('race').disabled=false; }
};

api('scenario').then(response=>{
  data=response;
  render();
  $('status').textContent=data.store==='Local'?'Local · SQLite':'AWS · DynamoDB';
  $('status').classList.add('online');
  $('switch').disabled=$('race').disabled=false;
}).catch(()=>{
  $('status').textContent='Offline';
  $('note').textContent='Scenario unavailable. Start the API and reload.';
});
