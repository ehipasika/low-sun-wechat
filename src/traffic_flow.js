export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const CAR_SETS = [
  { w: 0.26, shape: 0, paints: [1, 1, 0] },             // 广州红的士
  { w: 0.32, shape: 1, paints: [2, 3, 4, 5, 6, 7] },    // 普桑 / 标致505
  { w: 0.22, shape: 2, paints: [2, 2, 7, 5, 3] },       // 平头面包车 / 丰田海狮
  { w: 0.20, shape: 3, paints: [4, 4, 2, 5, 3, 7] },    // 丰田皇冠133 / 公爵王
];

export function trafficCar(rng, lane, s, dense = false) {
  const v = lane < 0 ? (dense ? 18 + rng() * 9 : 13 + rng() * 6)
    : dense ? (lane === 0 ? 20 + rng() * 8 : 16 + rng() * 6) : (lane === 0 ? 15.5 + rng() * 3.5 : 12.5 + rng() * 3.5);
  const { paint, shape } = pickCar(rng(), rng());
  return { s, d: lane < 0 ? -1.95 : lane === 0 ? 1.95 : 5.45, lane, v, cur: v,
    dir: lane < 0 ? -1 : 1, paint, shape, wheel: 0 };
}

export function followingSpeed(cruise, lead, vLead) {
  return lead < 60 ? Math.min(cruise, Math.max(0, vLead + (lead - 9.5) * 0.6)) : cruise;
}

export function pickCar(r1, r2) {
  let acc = 0, pick = CAR_SETS[0];
  for (const s of CAR_SETS) { acc += s.w; if (r1 < acc) { pick = s; break; } }
  return { shape: pick.shape, paint: pick.paints[Math.floor(r2 * pick.paints.length) % pick.paints.length] };
}


// One authored flow owns a single direction. Distances are measured along
// its lane, including the curved exit, in metres.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const wrap=(s,l)=>((s%l)+l)%l;
function ramp(x,a,b){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}
export const MAX_TRAFFIC=512;
export function flowLimits(path,flow){
  const dir=path.dir;
  const minStart=dir<0?(path.turn?path.gate+8:path.lo+10):path.lo;
  const maxStart=dir<0?path.hi:path.turn?path.gate-8:path.hi-10;
  const start=clamp(flow.startM,minStart,maxStart);
  const minDistance=path.turn?(path.queueStart-start)*dir+8:10;
  const maxDistance=dir<0?start-path.lo:path.hi-start;
  const distance=clamp(flow.distanceM,minDistance,maxDistance);
  const gap=flow.gapM;
  const queued=path.turn?path.arms.reduce((sum,a)=>sum+1+Math.floor(((start-a.queueStart)*dir+distance-2)/gap),0):0;
  const maxCars=path.turn?queued+Math.max(1,Math.floor((path.gate-start)*dir/gap)):Math.floor(distance/gap);
  return {minStart,maxStart,start,minDistance,maxDistance,distance,queued,maxCars:clamp(maxCars,1,MAX_TRAFFIC)};
}
export function defaultFlow(path){
  const startM=path.defaultStart??(path.dir<0?path.hi:path.lo);
  const flow={route:path.id,enabled:!path.review,startM,distanceM:path.dir<0?startM-path.lo:path.hi-startM,
    gapM:path.turn?6.05:7.3,speedKmh:path.turn?60:52,jam:path.turn};
  const m=flowLimits(path,flow);
  flow.count=Math.min(m.maxCars,path.turn?(path.dir<0&&path.name!=='仁济路'?3:m.queued+2):Math.max(1,Math.round(flow.distanceM/(path.dir<0?51:42))));
  return flow;
}
export function defaultTraffic(network){
  const flows=network.paths.map(defaultFlow);
  for(const [i,p] of network.paths.entries()){
    if(!p.turn||p.dir>0||flows.some(f=>f.route==='turn/'+p.name&&f.enabled))continue;
    const m=flowLimits(p,flows[i]);
    flows[i].count=Math.min(m.maxCars,m.queued+2);
  }
  return {version:1,roadRules:2,loadM:560,unloadM:680,flows};
}
// Intermediate points store longitudinal station and the fraction of
// one adjacent lane. The baked road envelope suppresses shifts in tapers.
export function flowPose(path,f,u,arm=path.arms[0]){
  const q=arm.pose(u);
  if(!f.via?.length||!q.room||path.id!=='east')return q;
  let a=f.startM,b=a+f.distanceM,t0=0,t1=0;
  for(const [v,t] of f.via){
    if(v>u){b=v;t1=t;break}
    a=v;t0=t;
  }
  const shift=q.room*mix(t0,t1,ramp(u,a,b));
  if(!shift)return q;
  const l=arm.pose(Math.max(path.lo,u-.5)).p,r=arm.pose(Math.min(path.hi,u+.5)).p;
  const x=r[0]-l[0],y=r[1]-l[1],k=shift/(Math.hypot(x,y)||1);
  return {...q,p:[q.p[0]-k*y,q.p[1]+k*x],d:q.d-shift,gameD:(q.gameD??q.d)-shift};
}

export function validateTraffic(network,config){
  const check=(ok,reason)=>{if(!ok)throw Error(reason)};
  check(config?.version===1&&Array.isArray(config.flows)&&config.flows.length>0&&config.flows.length<=64,'车流配置格式不正确');
  check(Number.isFinite(config.loadM)&&Number.isFinite(config.unloadM)&&config.loadM>=80&&
    config.unloadM>=config.loadM+20&&config.unloadM<=3000,'载入范围至少 80 m，释放范围须多出 20 m 且不超过 3000 m');
  const ranges=[],turns=new Set();
  let sum=0;
  for(const f of config.flows){
    const path=network.paths.find(p=>p.id===f?.route);
    check(path,'当前道路没有该路线，请重新选择');
    check(typeof f.enabled==='boolean'&&typeof f.jam==='boolean'&&
      [f.startM,f.distanceM,f.gapM,f.speedKmh].every(Number.isFinite)&&f.gapM>=5.8&&f.gapM<=30&&
      f.speedKmh>=5&&f.speedKmh<=100&&Number.isInteger(f.count)&&f.count>=0,'请检查车数、速度和车距');
    if(f.label!==undefined)check(typeof f.label==='string'&&f.label.length<=36,'线路名称过长');
    if(f.via!==undefined){
      check(Array.isArray(f.via)&&f.via.length<=80,'途经点不能超过 80 个');
      let prev=0;
      for(const v of f.via){
        check(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[1]>=0&&v[1]<=1,'途经点无效');
        const d=(v[0]-f.startM)*path.dir;
        check(d>prev&&d<f.distanceM,'途经点必须按行车方向排列并在起终点之间');
        prev=d;
      }
    }
    const m=flowLimits(path,f);
    check(Math.abs(f.startM-m.start)<.0001&&Math.abs(f.distanceM-m.distance)<.0001&&
      f.count<=m.maxCars,path.name+' 超出可行驶范围或车辆过多');
    if(!f.enabled||!f.count)continue;
    sum+=f.count;
    if(path.turn){
      check(!turns.has(path.id),path.name+' 已有启用的车流');turns.add(path.id);
    }else{
      const end=f.startM+path.dir*f.distanceM;
      const a=Math.min(f.startM,end),b=Math.max(f.startM,end);
      check(!ranges.some(r=>r.id===path.id&&a<r.b-.001&&b>r.a+.001),path.name+' 的车流区间重叠，请修改起点或距离');
      ranges.push({id:path.id,a,b});
    }
  }
  check(sum<=MAX_TRAFFIC,'全场最多同时载入 '+MAX_TRAFFIC+' 辆车');
  return config;
}

// Compact, piecewise-linear tracks. The game needs no Three.js, DOM or editor
// geometry generators. Rows carry distance, district XY, lane offset, height,
// lane count and the longitudinal/lateral coordinates for the driving world.
export function readNetwork(packet){
  const {length,loop,paths}=packet||{};
  if(packet?.version!==1||!Number.isFinite(length)||length<10||length>30000||typeof loop!=='boolean'||
    !Array.isArray(paths)||paths.length>40||new Set(paths.map(p=>p.id)).size!==paths.length)throw Error('无效车流路网');
  const routes=paths.map(path=>{
    const {lo,hi,turn,dir,arms,id,name}=path;
    if((turn?!id?.startsWith?.(dir<0?'right/':'turn/'):id!==(dir<0?'west':'east')&&!(dir===1&&id?.startsWith?.('in/')))||typeof name!=='string'||name.length>48||typeof id!=='string'||id.length>60||typeof turn!=='boolean'||
      ![1,-1].includes(dir)||!Number.isFinite(lo)||!Number.isFinite(hi)||lo<0||hi<lo+10||hi>length+250||
      !Array.isArray(arms)||!arms.length||arms.length>(turn?2:1))throw Error('无效车流路线');
    const decoded=arms.map(a=>{
      const {points,s,gate,join,queueStart,clearAt}=a;
      if(turn&&(![s,gate,join,queueStart,clearAt].every(Number.isFinite)||s<0||s>length||
        join<lo||join>hi||(clearAt-join)*dir<0||(queueStart-clearAt)*dir<0||
        (gate-(dir>0?lo:hi))*dir<8||(queueStart-gate)*dir<=0||((dir>0?hi:lo)-queueStart)*dir<8-1e-6))throw Error('无效转弯区间');
      if(!Array.isArray(points)||points.length<2||points.length>31000||points[0][0]!==lo||points.at(-1)[0]!==hi||
        points.some((p,i)=>!Array.isArray(p)||(p.length!==8&&!(id==='east'&&p.length===9&&p[8]>=0&&p[8]<=3.401))||p.length!==points[0].length||p.some(v=>!Number.isFinite(v)||Math.abs(v)>100000)||
          (i&&p[0]<=points[i-1][0])||Math.abs(p[7])>300||p[6]<-200||p[6]>length+200))throw Error('车道采样数据无效');
      function pose(u){
        let i=0,j=points.length-1;
        while(j-i>1){const k=(i+j)>>1;if(points[k][0]>u)j=k;else i=k}
        const l=points[i],r=points[j],t=clamp((u-l[0])/(r[0]-l[0]),0,1);
        const at=k=>mix(l[k],r[k],t);
        return {p:[at(1),at(2)],s:turn?(dir>0?Math.min(s,u):Math.max(s,u)):u,d:at(3),y:at(4),n:t<.5?l[5]:r[5],
          room:l.length===9?at(8):0,gameS:at(6),gameD:at(7),exiting:turn&&(u-clearAt)*dir>0};
      }
      return {name,s,gate,join,queueStart,clearAt,pose,end:dir>0?hi:lo};
    });
    return {id,name,lo,hi,dir,turn,block:path.block,review:!!path.review,arms:decoded,gate:decoded[0].gate,queueStart:dir*Math.max(...decoded.map(a=>dir*a.queueStart))};
  });
  const network={length,loop,paths:routes};
  validateTraffic(network,packet.config);
  return network;
}

export function createTraffic(network,config=defaultTraffic(network),resident=true){
  validateTraffic(network,config);
  const {length,loop}=network,turns=[],cars=[],rng=mulberry32(4242);
  let time=0,serial=0,removed=0,active=()=>false,retain=active;
  const groups=config.flows.map((f,index)=>{
    const path=network.paths.find(p=>p.id===f.route),{dir,turn}=path;
    const end=f.startM+dir*f.distanceM;
    const group={...f,index,path,dir,end,slots:[],live:0,nextArrival:0,
      wrap:loop&&dir===1&&!turn&&f.distanceM>=length-.001};
    // Legacy compiled packets may still contain the prohibited left turn.
    if(f.route==='turn/仁济路')group.enabled=false;
    if(!group.enabled||!f.count)return group;
    const slot=(u,arm=null,speed)=>group.slots.push({u,arm,speed,s:arm?arm.pose(u).s:u});
    if(!turn){
      for(let i=0;i<f.count;i++)slot(f.startM+dir*(i+.5)*f.distanceM/f.count);
      return group;
    }
    const arms=path.arms.map(a=>{
      const phase=(turns.length*7)%23;
      const opposing=dir>0&&config.flows.some(w=>w.enabled&&w.count&&w.route==='west'&&a.s>=w.startM-w.distanceM&&a.s<=w.startM);
      const r={...a,dir,phase,group,end,start:f.startM,waiting:0};
      r.pace=opposing||path.arms.length>1||r.queueStart-r.gate>36?1.38:1.92;
      r.green=()=>!opposing||wrap(time+phase,24)>=13;
      r.holdWest=()=>{const t=wrap(time+phase,24);return opposing&&(t>=9||t<4)};
      turns.push(r);
      return r;
    });
    group.queued=flowLimits(path,f).queued;
    const r=group.entry=arms[0];
    if(arms.length>1){r.alt=arms[1];arms[1].feed=r}
    const gap=f.gapM;
    // The west approach joins the same physical queue. Seed that queue
    // once, even if both directions are enabled in an imported plan.
    const shared=dir<0&&config.flows.some(x=>x.enabled&&x.count&&x.route==='turn/'+path.name);
    if(!shared)for(let u=end-2*dir;(u-path.queueStart)*dir>=0&&group.slots.length<f.count;u-=gap*dir)
      for(const arm of arms)if(group.slots.length<f.count)slot(u,arm,f.jam?0:5.4);
    const approach=(r.gate-r.start)*dir,available=f.count-group.slots.length;
    // Keep the queue in the side street. Spread the remaining cars over
    // long approaches so the added road has traffic on first load.
    const stride=approach>90?Math.max(gap,(approach-3)/Math.max(1,available-1)):gap;
    for(let i=0;i<available&&3+i*stride<=approach+1e-6;i++){
      const d=available===1&&approach>90?approach:Math.min(approach,3+i*stride);
      slot(r.gate-d*dir,r,d>90?7:3);
    }
    return group;
  });
  // Distances beyond queueStart are comparable on both approaches.
  // The right turn feeds the outer arm when the branch has two lanes.
  for(const r of turns){
    const opposite=turns.find(t=>t.name===r.name&&t.dir!==r.dir);
    r.peer=opposite&&(opposite.alt||opposite);
    r.shared=r.alt?null:r.peer;
    if(r.peer?.feed)r.pace=r.peer.pace;
  }
  function spawn(g,u,r,speed,player){
    const lane=r||g.route.startsWith('in/')?0:g.dir;
    const locate=r?.pose??(g.via?.length?u=>flowPose(g.path,g,u):g.path.arms[0].pose);
    const q=locate(u),gap=g.gapM;
    if(g.live>=g.count||!active(q.s))return;
    if(!q.exiting&&player&&Math.abs(wrap(player.s,length)-q.s)<8&&Math.abs(player.d-q.d)<2.12)return;
    for(const o of cars){
      if(o.dir===g.dir&&Math.abs(o.u-u)<gap-.001&&
        (o.route===r||!q.exiting&&!o.exiting&&Math.abs(q.d-o.d)<2.12))return;
      if(Math.abs(q.s-o.s)<12&&Math.hypot(q.p[0]-o.p[0],q.p[1]-o.p[1])<3)return;
    }
    const c=trafficCar(rng,lane,u);
    c.v=g.speedKmh/3.6;c.tir=(++serial*.6180339)%1+.001;
    Object.assign(c,q,{dir:g.dir,u,route:r,locate,group:g,cur:Math.min(c.v,speed??c.v)});
    cars.push(c);g.live++;
  }
  function remove(i){
    const c=cars[i];c.group.live--;removed++;
    cars.splice(i,1);
  }
  function setWindow(load,keep=load,player){
    active=load;retain=keep;
    for(let i=cars.length-1;i>=0;i--)if(!keep(cars[i].s))remove(i);
    for(const g of groups){
      g.capacity=0;
      for(const slot of g.slots){
        const on=load(slot.s);
        if(on)g.capacity++;
        if(on&&!slot.on)spawn(g,slot.u,slot.arm,slot.speed,player);
        slot.on=on;
      }
      if(g.entry){
        const r=g.entry;
        // The junction can be outside the loaded window while the user
        // is driving through the upstream part of a long approach.
        r.source=undefined;
        for(let u=r.start;(r.gate-u)*g.dir>=3;u+=32*g.dir){
          if(load(u)){r.source=u;break}
        }
        const nearGate=r.gate-3*g.dir;
        if(r.source===undefined&&load(nearGate))r.source=nearGate;
        if(load(r.s))g.capacity=g.count;
        else if(r.source!==undefined)g.capacity=Math.max(g.capacity,Math.min(g.count,Math.max(2,g.count-g.queued)));
      }
    }
  }
  function dispose(){setWindow(()=>false)}
  if(resident)setWindow(()=>true);
  function step(dt,player){
    time+=dt;
    for(const r of turns){r.tail=Infinity;r.waiting=0;r.front=Infinity}
    for(const c of cars)if(c.route){
      const r=c.route;
      if((c.u-r.gate)*r.dir>0)r.tail=Math.min(r.tail,(c.u-r.queueStart)*r.dir);
      else {r.waiting++;r.front=Math.min(r.front,(r.gate-c.u)*r.dir)}
    }
    for(const r of turns){
      if(r.feed)continue;
      const gap=r.group.gapM;
      const space=t=>Math.min(t.tail,t.shared?.tail??Infinity);
      const lane=r.alt&&space(r.alt)>space(r)?r.alt:r;
      // Renmin's inner and outer arms have separate approach roads.
      const busy=Math.min(r.tail,r.alt?.tail??Infinity,lane.shared?.tail??Infinity)<0;
      const clear=r.dir<0||!cars.some(c=>!c.route&&c.dir<0&&c.s>r.s-4&&c.s<r.s+12);
      r.admit=!busy&&space(lane)>=gap&&r.green()&&clear?lane:null;
    }
    for(const r of turns)if(r.dir<0&&r.admit&&r.peer){
      const left=r.peer.feed||r.peer;
      if(left.admit!==r.peer)continue;
      // Never grant two vehicles a conflicting crossing in the same tick.
      if(left.front<r.front-1||Math.abs(left.front-r.front)<=1&&left.last!==1)r.admit=null;
      else left.admit=null;
    }
    cars.sort((a,b)=>a.u-b.u);
    for(let i=0;i<cars.length;i++){
      const c=cars[i],g=c.group,spacing=g.gapM;
      let gap=Infinity,lead=c.v;
      const limit=(d,v)=>{if(d>=0&&d<gap){gap=d;lead=v}};
      for(let j=i+c.dir;j>=0&&j<cars.length;j+=c.dir){
        const o=cars[j],distance=(o.u-c.u)*c.dir;
        if(distance>60||distance>gap)break;
        if(c.dir!==o.dir)continue;
        if(c.route===o.route)limit(distance,o.cur);
        else if(!c.exiting&&!o.exiting&&(c.dir<0||c.n===1||o.n===1||Math.abs(c.d-o.d)<2.12))limit(distance,o.cur);
      }
      const r=c.route;
      if(r?.shared&&(c.u-r.gate)*c.dir>0){
        const other=r.shared;
        for(const o of cars)if(o.route===other&&(o.u-other.gate)*o.dir>0)
          limit((o.u-other.queueStart)*o.dir-(c.u-r.queueStart)*c.dir,o.cur);
      }
      if(loop&&c.lane===1&&c.s>length-60){
        const first=cars.find(o=>o.lane===1);
        limit(length-c.s+first.s,first.cur);
      }
      if(player&&c.dir>0&&!c.exiting&&Math.abs(c.d-player.d)<2.12)
        limit(wrap(player.s-c.s,length),player.v);
      let target=c.v;
      if(r){
        if((r.gate-c.u)*c.dir>=0&&!r.admit)limit((r.gate-c.u)*c.dir+spacing,0);
        target=mix(Math.min(5.4,c.v),c.v,ramp((r.join-c.u)*c.dir,0,28));
        if(g.jam&&(c.u-r.queueStart)*c.dir>0){
          const pace=r.pace*Math.max(.5,ramp((r.end-r.queueStart)*c.dir-Math.min(r.tail,r.shared?.tail??Infinity),2.5*spacing,4*spacing));
          const crawl=wrap(time+r.phase,8)<3.6?Math.min(c.v,pace):0;
          target=mix(target,crawl,ramp((c.u-r.end)*c.dir,-14,-9));
        }
      }else if(c.dir<0){
        for(const t of turns)if(t.holdWest()&&c.s>=t.s+13)limit(c.s-t.s-13+spacing,0);
      }
      const next=followingSpeed(target,gap+9.5-spacing,lead);
      c.next=Math.min(Math.max(0,(gap-spacing)/dt),c.cur+(next-c.cur)*(1-Math.exp(-dt*1.6)));
    }
    for(let i=cars.length-1;i>=0;i--){
      const c=cars[i],g=c.group,r=c.route;
      if(r&&(r.gate-c.u)*c.dir>=0&&(r.gate-c.u)*c.dir<c.next*dt&&r.admit){
        const left=r.dir>0?r:r.peer?.feed||r.peer;
        if(left)left.last=c.dir;
        c.route=r.admit;c.locate=c.route.pose;
      }
      c.cur=c.next;c.u+=c.dir*c.cur*dt;c.wheel+=c.cur*dt/.335;
      if(g.wrap)c.u=wrap(c.u,length);
      if((c.u-g.end)*c.dir>=0){remove(i);continue}
      Object.assign(c,c.locate(c.u));
      if(!retain(c.s))remove(i);
    }
    for(const g of groups){
      if(!g.enabled||g.live>=g.capacity||time<g.nextArrival)continue;
      const r=g.entry;
      g.nextArrival=time+.35;
      if(r){
        if(r.waiting>=Math.max(2,g.count-g.queued)||r.source===undefined)continue;
        spawn(g,r.source,r,7,player);
      }else{
        // Re-enter at the upstream edge of each resident interval, including
        // the second interval when the camera straddles the loop seam.
        let previous=false;
        for(const slot of g.slots){
          if(slot.on&&!previous){
            const u=active(g.startM)&&slot===g.slots[0]?g.startM:slot.u;
            if(g.live<g.capacity&&!turns.some(t=>g.dir<0&&Math.abs(t.s-u)<14&&t.holdWest()))spawn(g,u,null,undefined,player);
          }
          previous=slot.on;
        }
      }
    }
  }
  function advance(dt,player){
    if(!Number.isFinite(dt)||dt<=0)return;
    for(let t=dt;t>1e-7;t-=1/30)step(Math.min(t,1/30),player);
  }
  return {cars,groups,turns,advance,setWindow,dispose,remove,
    get stats(){return {live:cars.length,created:serial,removed}}};
}

// The simulation uses lap-local stations. Stable actor objects expose absolute
// road coordinates to the driving, crash and SDF rendering systems.
export function gameTraffic(packet){
  const network=readNetwork(packet),{length,loop}=network,{loadM,unloadM}=packet.config;
  const engine=createTraffic(network,packet.config,false);
  const delta=(s,p)=>loop?s+Math.round((p-s)/length)*length-p:s-p;
  const streets=[];
  for(const r of engine.turns){
    const strip=[];
    for(let d=0;d<Math.abs(r.end-r.join)+3;d+=3){
      const q=r.pose(r.join+r.dir*Math.min(d,Math.abs(r.end-r.join)));
      if(q.gameD< -5)strip.push([q.gameS,q.gameD]);
    }
    if(strip.length)streets.push(strip);
  }
  for(const g of engine.groups)if(g.enabled&&(g.route==='west'||g.route.startsWith('in/'))){
    let strip=[];
    for(let u=g.path.lo;u<=g.path.hi;u+=2){
      const q=g.path.arms[0].pose(u);
      if(q.gameD< -5)strip.push([q.gameS,q.gameD]);
      if(strip.length===48){streets.push(strip);strip=[]}
    }
    if(strip.length)streets.push(strip);
  }
  // Clear the procedural frontage only where an imported side street runs.
  function street(s,d,w=0,h=0){
    for(const strip of streets){
      if(Math.abs(delta(strip[0][0],s))>135+w)continue;
      for(const [u,v] of strip)if(Math.abs(v-d)<4+h&&Math.abs(delta(u,s))<4+w)return true;
    }
    return false;
  }
  // One byte per texel. Only the source game's procedural sidewalk needs
  // this mask. The studio already has individually modelled junctions.
  function roadMask(){
    if(!streets.length)return null;
    const width=2048,height=128,data=new Uint8Array(width*height),dx=length/width;
    for(const strip of streets)for(const [s,d] of strip){
      const y0=Math.max(0,Math.floor(-d-4)),y1=Math.min(height-1,Math.ceil(-d+4));
      for(let y=y0;y<=y1;y++)for(let x=Math.floor((s-4)/dx);x<=Math.ceil((s+4)/dx);x++){
        if(!loop&&(x<0||x>=width))continue;
        const dist=Math.hypot((x+.5)*dx-s,y+.5+d);
        const i=y*width+wrap(x,width);
        data[i]=Math.max(data[i],Math.round(255*clamp(4-dist,0,1)));
      }
    }
    return {width,height,data};
  }
  function release(world){
    engine.dispose();
    world.traffic.length=0;
  }
  function update(world,dt){
    const {p,traffic}=world;
    for(let i=engine.cars.length-1;i>=0;i--)if(engine.cars[i].actor?.body)engine.remove(i);
    const player={s:loop?wrap(p.s,length):p.s,d:p.d,v:p.v};
    engine.setWindow(s=>Math.abs(delta(s,p.s))<=loadM,s=>Math.abs(delta(s,p.s))<=unloadM,player);
    engine.advance(dt,player);
    let n=0;
    for(const actor of traffic)if(actor.body)traffic[n++]=actor;
    traffic.length=n;
    for(const c of engine.cars){
      const ref=c.actor??={lane:c.lane,dir:c.dir,shape:c.shape,paint:c.paint,v:c.v,_tir:c.tir};
      const a=c.locate(c.u-.8),b=c.locate(c.u+.8);
      ref.s=p.s+delta(c.s,p.s)+c.gameS-c.s;
      ref.d=c.gameD;ref.cur=c.cur;ref.wheel=c.wheel;
      ref.yaw=Math.atan2(b.gameD-a.gameD,b.gameS-a.gameS);
      ref.exiting=c.exiting;
      traffic.push(ref);
    }
  }
  return {engine,street,roadMask,release,update,packet};
}
