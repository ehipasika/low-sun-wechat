// node tests/coach-kits.mjs
import assert from 'node:assert/strict';
import { buildVehicleRuntimeConfig, GarageManager } from '../src/core/garage.js';
import { buildModAttachments, mergeAttachmentsIntoProcedural } from '../src/car_mods.js';

const slots=['armor','engine','tank','insurance'];
const cfg=(upgrades,selectedVehicleId='santana_coach')=>
  buildVehicleRuntimeConfig({selectedVehicleId,upgrades});
const at=(upgrades,proc=false)=>buildModAttachments({coachLevels:upgrades},proc);
const hosts={armor:[1,0,7,8],engine:[5,0],tank:[6],insurance:[0]};
const mixed={armor:3,engine:10,tank:2,insurance:7};
const groups=mesh=>new Set(mesh.idx.map(i=>mesh.verts[10*i+6]>>5));
function check(mesh,rim=false) {
  const {verts,idx}=mesh;
  assert.equal(verts.length%10,0);
  assert.equal(idx.length%3,0);
  assert.ok(verts.every(Number.isFinite));
  for(let i=0;i<verts.length;i+=10){
    const [x,y,z,a,b,c]=verts.subarray(i,i+6);
    if(!rim)assert.ok(Math.abs(x)<1.05 && y>.12 && y<2 && Math.abs(z)<2.66);
    assert.ok(Math.abs(Math.hypot(a,b,c)-1)<1e-5);
  }
  for(let i=0;i<idx.length;i+=3){
    const v=idx[i]*10,w=idx[i+1]*10,u=idx[i+2]*10;
    assert.ok(v>=0 && w>=0 && u>=0 && Math.max(v,w,u)<verts.length);
    assert.equal(verts[v+6],verts[w+6]);assert.equal(verts[v+6],verts[u+6]);
    const a=verts[w]-verts[v],b=verts[w+1]-verts[v+1],c=verts[w+2]-verts[v+2];
    const x=verts[u]-verts[v],y=verts[u+1]-verts[v+1],z=verts[u+2]-verts[v+2];
    assert.ok(Math.hypot(b*z-c*y,c*x-a*z,a*y-b*x)>1e-10,'zero-area triangle');
  }
}
for(const proc of [false,true]){
  assert.equal(at({},proc).idx.length,0);
  for(const id of slots){
    const previous=[];
    for(let lv=2;lv<=10;lv++){
      const mesh=at({[id]:lv},proc);
      check(mesh);
      assert.deepEqual(groups(mesh),new Set(hosts[id]));
      for(const old of previous) assert.notDeepEqual(mesh.verts,old);
      previous.push(mesh.verts);
    }
  }
  // Selecting a mixed build must emit exactly the four standalone assemblies.
  const all=at(mixed,proc);
  let offset=0,first=0;
  for(const id of slots){
    const single=at({[id]:mixed[id]},proc);
    assert.deepEqual(all.verts.subarray(offset,offset+single.verts.length),single.verts);
    assert.deepEqual(all.idx.slice(first,first+single.idx.length),single.idx.map(i=>i+offset/10));
    offset+=single.verts.length; first+=single.idx.length;
  }
  assert.equal(offset,all.verts.length);assert.equal(first,all.idx.length);
}
// Each level keeps the OEM tyres and clears their swept envelope.
for(const proc of [false,true]){
  const shapes=[];
  const archProfiles=new Set();
  for(let lv=1;lv<=10;lv++){
    const m=at({armor:lv},proc), {rims}=m;
    check(m);
    const sides=[[],[]],arches=Array.from({length:4},()=>[]);
    // Independently measured shut lines on the GLB and the fallback body.
    const seam=proc ? -.12 : -.297, hinge=proc ? .92 : .888;
    const gaps=[0,1].map(()=>({upper:[-Infinity,Infinity],lower:[-Infinity,Infinity]}));
    for(let i=0;i<m.verts.length;i+=10){
      const [x,y,z]=m.verts.subarray(i,i+3);
      const group=m.verts[i+6]>>5;
      if(group===1)continue;
      if(group===7||group===8)assert.equal(group,x<0?7:8);
      if(Math.abs(z)<.94){
        const {upper,lower}=gaps[x>0?1:0];
        if(y>.47){
          if(group===0)upper[0]=Math.max(upper[0],z);
          else{
            upper[1]=Math.min(upper[1],z);
            assert.ok(z<hinge,'guard reaches front fender');
          }
        }else if(lv===10){
          assert.equal(group,0,'rocker mounted to moving door');
          assert.ok(y<=(proc ? .245 : .355),'rocker above sill');
          if(z<seam)lower[0]=Math.max(lower[0],z);
          else lower[1]=Math.min(lower[1],z);
        }
      }
      if(Math.abs(z)>1.005){
        assert.equal(group,0,'wheel arches stay with body');
        assert.ok(Math.abs(x)>.74 && y>.31 && y<.87);
        const hub=z>0?1.4:-1.42;
        const quadrant=(x<0?0:1)+(z>0?0:2);
        arches[quadrant].push([Math.abs(x),y,z]);
        assert.ok(Math.hypot(y-.335,z-hub)>.356,'wheel clearance');
        continue;
      }
      sides[x>0?1:0].push([Math.abs(x),y,z].map(v=>v.toFixed(4)).join(','));
    }
    for(const {upper,lower} of gaps){
      for(const [rear,front] of lv===10 ? [upper,lower] : [upper]){
        assert.ok(Math.abs((rear+front)/2-seam)<.0001,'off-centre split');
        assert.ok(Math.abs(front-rear-.017)<.0001,'guard clearance');
      }
    }
    if(lv===10){
      for(let i=0;i<m.idx.length;i+=3){
        const z=m.idx.slice(i,i+3).map(j=>m.verts[10*j+2]);
        assert.ok(Math.max(...z)<seam || Math.min(...z)>seam,'hardware bridges door joint');
      }
    }
    for(const i of [0,2]){
      // The tube profile runs in the opposite order on a reflected shoulder.
      const points=vertices=>vertices.map(p=>p.map(n=>Math.round(n*10000)).join(',')).sort();
      const left=points(arches[i]),right=points(arches[i+1]);
      assert.ok(left.length===right.length && left.every((p,j)=>p===right[j]),'mirrored pair');
      const hub=i===0?1.4:-1.42;
      for(let k=1;k<18;k++){
        const angle=Math.PI*k/18;
        assert.ok(arches[i].some(([,y,z])=>Math.abs(Math.atan2(y-.335,z-hub)-angle)<.048),'uncovered arch');
      }
    }
    const profile=arches[0].map(([x,y,z])=>x.toFixed(4)+y.toFixed(4)+z.toFixed(4)).join(',');
    assert.ok(!archProfiles.has(profile),'duplicate arch grade');
    archProfiles.add(profile);
    assert.ok(sides[0].length && sides[0].length===sides[1].length);
    for(const g of [0,7,8])assert.ok(groups(m).has(g));
    for(const prev of shapes){
      assert.notDeepEqual(prev.rims.verts,rims.verts);
      assert.notDeepEqual(prev.verts.subarray(0,sides[0].length*10),m.verts.subarray(0,sides[0].length*10));
    }
    shapes.push(m);
    const half=rims.verts.length/20;
    assert.equal(rims.left.length,rims.right.length);
    for(let i=0;i<half;i++){
      const off=i*10, p=rims.verts.subarray(off,off+10);
      assert.equal(-p[0],rims.verts[off+10*half]);
      assert.ok(Math.hypot(p[1],p[2])<.222);
      assert.ok(Math.abs(p[0])<=.147);
    }
    for(const idx of [rims.left,rims.right])check({verts:rims.verts,idx},true);
    // A tyre rotated by any steering angle stays inside this sphere.
    // Verify every body triangle, not just the 36 angular sample points.
    for(let j=0;j<m.idx.length;j+=3){
      const p=m.idx.slice(j,j+3).map(k=>m.verts.subarray(k*10,k*10+3));
      if(Math.max(...p.map(a=>Math.abs(a[2])))<=1.005)continue;
      const hub=p[0][2]>0?1.4:-1.42;
      const y=p[0][1]-.335,z=p[0][2]-hub,r=Math.hypot(y,z);
      assert.ok(p.every(a=>((a[1]-.335)*y+(a[2]-hub)*z)/r>Math.hypot(.335,.104)),'rim or arch clips tyre');
    }
  }
}
const wheels=[-1,1,-1,1].map((s,i)=>({piv:[s*.83,.335,i<2?1.4:-1.42],idx:[0,1,2,3,4,5]}));
const base={verts:new Float32Array(60),opaque:Array.from({length:9},()=>[]),wheels};
for(let i=0;i<6;i++)base.verts[i*10+6]=i<3?3:11;
const merged=mergeAttachmentsIntoProcedural(base,cfg(mixed).attachments);
for(const g of [0,1,5,6,7,8])assert.ok(merged.opaque[g].length && !base.opaque[g].length);
for(const w of merged.wheels){
  assert.deepEqual(w.idx.slice(0,3),[0,1,2]);
  assert.ok(w.idx.length>200 && w.idx.slice(3).every(i=>i>=6 && i<merged.verts.length/10));
}
assert.deepEqual(merged.wheels[0].idx,merged.wheels[2].idx);
assert.deepEqual(merged.wheels[1].idx,merged.wheels[3].idx);
assert.notDeepEqual(merged.wheels[0].idx,merged.wheels[1].idx);
assert.ok(wheels.every(w=>w.idx.length===6));
// A pre-0.12 save or replay may still refer to the removed rear wing.
const retired='skin_duster_wing';
const legacy=new GarageManager({storage:{getItem:()=>JSON.stringify({
  ownedCosmetics:[retired,'skin_neon_sign'],equippedCosmeticId:retired,
  coins:5555,upgrades:mixed
})}});
assert.equal(legacy.coins,5555);
assert.ok(legacy.isCosmeticOwned('skin_neon_sign'));
assert.ok(!legacy.isCosmeticOwned(retired));
assert.equal(legacy.getRuntimeConfig().attachments.cosmeticId,null);
assert.deepEqual(legacy.getRuntimeConfig().attachments.coachLevels,mixed);
assert.equal(buildModAttachments({cosmeticId:retired}).idx.length,0);
assert.deepEqual(buildModAttachments({coachLevels:mixed,cosmeticId:retired}),at(mixed));
const garage=new GarageManager();
for(const id of slots)for(let lv=2;lv<=10;lv++){
  const result=garage.upgradePart(id,{free:true});
  assert.ok(result.ok && result.tierChanged);
  assert.equal(garage.getRuntimeConfig().attachments.coachLevels[id],lv);
}
for(const id of ['jetta_95','santana_gold94','crown_taxi','crown_boss']){
  const a=cfg(mixed,id).attachments;
  assert.deepEqual(a,{bullbarTier:1,engineTier:3,tankTier:0,insuranceTier:2,cosmeticId:null});
}
console.log('PASS 095: 10 grades of four arches, door guards and wheels, 36 standalone kits, mixed builds and legacy tiers');
