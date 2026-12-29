// 095 assemblies in metres. The workshop, road and replay use these same vertices.
// Sections are wound counterclockwise looking down the positive axis.
const X=0, Y=1, Z=2;
const RUBBER=3, DARK=4, ALLOY=11, STEEL=18, RED=19, BRASS=20,
  INK=21, GRID=22, OPTIC=23, AMBER=24, HAZARD=25, WHITE=26, BLUE=27;
const sides=[-1,1], TAU=Math.PI*2;
const plus=(a,b,s=1)=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]];
const diff=(a,b)=>plus(a,b,-1);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const d=Math.hypot(...a)||1;return [a[0]/d,a[1]/d,a[2]/d];};
const axes=[[1,0,0],[0,1,0],[0,0,1]];
const circles=new Map();
function circle(n) {
  if(!circles.has(n)) circles.set(n,Array.from({length:n},(_,i)=>[Math.cos(TAU*i/n),Math.sin(TAU*i/n)]));
  return circles.get(n);
}

function tooling(procedural) {
  const v=[], idx=[];
  let group=0, dy=0, dz=0, flankSign=0;
  // The low-memory fallback body has lower deck surfaces and a longer nose.
  function host(g) {
    flankSign=0;
    group=g;
    dy=procedural ? ({0:-.036,5:-.066,6:-.081}[g] || 0) : 0;
    dz=procedural && g===1 ? .06 : 0;
  }
  function panel(s,g) { flankSign=s; group=g; }
  function point(p,n,m,ao=1) {
    const i=v.length/10;
    if(flankSign){
      const s=flankSign;
      v.push(s*p[2],p[1],-s*p[0],s*n[2],n[1],-s*n[0],m+group*32,ao,.015,.015);
    }else v.push(p[0],p[1]+dy,p[2]+dz,n[0],n[1],n[2],m+group*32,ao,.015,.015);
    return i;
  }
  function stitch(a,b,n) {
    for(let i=0,j=n-1;i<n;j=i++) idx.push(a+j,a+i,b+i,a+j,b+i,b+j);
  }
  function lid(loop,normal,m,reverse,ao) {
    const a=v.length/10;
    for(const p of loop)point(p,normal,m,ao);
    for(let i=2;i<loop.length;i++) {
      if(reverse)idx.push(a,a+i,a+i-1);
      else idx.push(a,a+i-1,a+i);
    }
  }
  // Turn a profile of [axial distance, radius] pairs. Returning down the
  // inside of a lip produces an actual open bore with inward facing normals.
  function turn(c,axis,profile,m,n=20,caps=true,ao=1) {
    const dir=axes[axis], a=(axis+1)%3,b=(axis+2)%3;
    let prev;
    for(let j=0;j<profile.length;j++){
      const [t,r]=profile[j], loop=[],base=v.length/10;
      const l=profile[Math.max(0,j-1)],h=profile[Math.min(profile.length-1,j+1)];
      const norm=unit([h[0]-l[0],l[1]-h[1],0]);
      for(const [u,w] of circle(n)){
        const p=plus(c,dir,t),N=[0,0,0];
        p[a]+=u*r;p[b]+=w*r;
        N[a]=norm[0]*u;N[b]=norm[0]*w;N[axis]=norm[1];
        loop.push(p); point(p,N,m,ao);
      }
      if(j)stitch(prev,base,n);
      if(caps && !j)lid(loop,dir.map(x=>-x),m,true,ao*.8);
      if(caps && j===profile.length-1)lid(loop,dir,m,false,ao);
      prev=base;
    }
  }
  function barrel(c,axis,r,len,m,n=20,edge=0,ao=1) {
    const d=len/2,e=Math.min(edge,d*.85,r*.65);
    turn(c,axis,e?[[-d,r-e],[-d+e,r],[d-e,r],[d,r-e]]:[[-d,r],[d,r]],m,n,true,ao);
  }
  function bolt(c,axis=Z,r=.013,m=ALLOY) {
    barrel(c,axis,r*1.32,.006,DARK,10);
    barrel(c,axis,r,.016,m,6,.002);
  }
  // Loft rounded rectangular cross-sections, including a pressed edge roll.
  // Each row is [z, x, y, width, height, corner radius]. Width/height are full sizes.
  function loft(rows,m,steps=3,ao=1) {
    let prev;
    for(let j=0;j<rows.length;j++){
      const [z,x,y,w,h,rad]=rows[j],r=Math.min(w*.49,h*.49,rad);
      const start=v.length/10, loop=[];
      const l=rows[Math.max(0,j-1)],u=rows[Math.min(rows.length-1,j+1)];
      for(let corner=0;corner<4;corner++){
        const a=corner===0||corner===3?1:-1,b=corner<2?1:-1;
        for(let k=0;k<=steps;k++){
          const theta=(corner+k/steps)*Math.PI*.5,cs=Math.cos(theta),sn=Math.sin(theta);
          const p=[x+a*(w/2-r)+cs*r,y+b*(h/2-r)+sn*r,z];
          const rise=(u[1]-l[1]+a*(u[3]-l[3])*.5)*cs+(u[2]-l[2]+b*(u[4]-l[4])*.5)*sn;
          loop.push(p);point(p,unit([cs*(u[0]-l[0]),sn*(u[0]-l[0]),-rise]),m,ao);
        }
      }
      if(j)stitch(prev,start,loop.length);
      if(!j)lid(loop,[0,0,-1],m,true,ao);
      if(j===rows.length-1)lid(loop,axes[Z],m,false,ao);
      prev=start;
    }
  }
  function press(x,y,z,w,h,d,r,m,edge=.006) {
    const e=Math.min(edge,d*.38,r*.7,w*.22,h*.22);
    const a=z-d/2,b=z+d/2;
    loft([[a,x,y,w-2*e,h-2*e,r-e],[a+e,x,y,w,h,r],
      [b-e,x,y,w,h,r],[b,x,y,w-2*e,h-2*e,r-e]],m,r>.02?4:2);
  }
  // Sweep a round tube along filleted bends. Parallel-transport the section
  // frame instead of resetting it on vertical legs or mirrored elbows.
  function tube(points,r,m,bend=.05,n=12) {
    const path=[points[0]];
    for(let i=1;i<points.length-1;i++){
      const p=points[i],a=diff(points[i-1],p),b=diff(points[i+1],p);
      const d=Math.min(bend,.46*Math.hypot(...a),.46*Math.hypot(...b));
      for(let k=0;k<=4;k++){
        const t=k/4;
        path.push(plus(plus(p,unit(a),d*(1-t)*(1-t)),unit(b),d*t*t));
      }
    }
    path.push(points[points.length-1]);
    let prev,U;
    for(let i=0;i<path.length;i++){
      const p=path[i],T=unit(diff(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]));
      U=U||axes[Math.abs(T[1])<.9?1:0];
      const V=unit(cross(T,U));U=cross(V,T);
      const start=v.length/10, loop=[];
      for(const [a,b] of circle(n)){
        const normal=plus(U.map(t=>t*a),V,b),q=plus(p,normal,r);
        loop.push(q);point(q,normal,m);
      }
      if(i)stitch(prev,start,n);
      if(!i)lid(loop,T.map(x=>-x),m,true,1);
      if(i===path.length-1)lid(loop,T,m,false,1);
      prev=start;
    }
  }
  return {fallback:procedural,host,panel,press,turn,loft,barrel,bolt,tube,point,vertices:v,indices:idx,finish:()=>({verts:new Float32Array(v),idx})};
}


// Each row describes ONE replacement. No previous level is consulted.
// Architecture, half span, finish, bumper shoe spacing, accent.
const guards=[
  ['loop',.57,STEEL,.405,ALLOY], ['blade',.795,ALLOY,.35,INK],
  ['bridge',.65,INK,.47,BRASS], ['wings',.875,STEEL,.375,HAZARD],
  ['loop',.86,ALLOY,.415,RED], ['rally',.83,INK,.34,BRASS],
  ['blade',.91,STEEL,.425,HAZARD], ['bridge',.835,ALLOY,.39,INK],
  ['press',.91,STEEL,.402,HAZARD]
];
function armor(b,kit) {
  const [style,w,metal,s,trim]=kit,{press,tube,bolt,barrel,loft}=b;
  b.host(1);
  // Bolt through both bumper shoes. Leave a clear central rectangle for the plate.
  for(const side of sides){
    const x=side*s;
    press(x,.496,2.337,.115,.213,.194,.022,INK);
    press(x,.5,2.432,.105,.241,.079,.021,metal);
    press(x,.511,2.474,.063,.123,.016,.012,RUBBER);
    for(const y of [.417,.592])bolt([x,y,2.474]);
  }
  function rail(y,r,mat,width=w){
    tube([[-width+.072,y,2.285],[-width,y,2.43],[-width+.092,y,2.474],
      [width-.092,y,2.474],[width,y,2.43],[width-.072,y,2.285]],r,mat,.099,16);
  }
  function skid(width,y,h){
    loft([[2.225,0,y+.041,width*1.13,h*.61,.03],[2.452,0,y,width,h,.036],
      [2.484,0,y,width-.024,h-.019,.026]],metal,4);
    for(let i=-3;i<=3;i++){
      press(width*.115*i,y,2.485,width*.079,h*.43,.007,.016,INK);
    }
    for(const side of sides)bolt([side*width*.449,y,2.485]);
    press(0,y-h*.436,2.48,width*.844,.019,.024,.008,ALLOY);
  }
  if(style==='loop'){
    const high=w>.7 ? .685 : .657;
    tube([[-s,.406,2.37],[-s,.41,2.496],[-s,high,2.48],[s,high,2.48],[s,.41,2.496],[s,.406,2.37]],.033,metal,.089,18);
    rail(.388,.032,metal);
    for(const side of sides) barrel([side*s*.69,high,2.48],X,.036,.104,trim,18,.004);
    if(w>.7)for(const side of sides)tube([[side*s,.628,2.469],[side*w,.62,2.409],[side*w,.38,2.387],[side*(w-.04),.377,2.29]],.026,STEEL,.096);
  }else if(style==='blade'||style==='press'){
    const tall=style==='press',deep=tall||w>.87;
    skid(w*(tall?1.13:1.46),deep ? .337 : .381,deep ? .173 : .105);
    for(const side of sides){
      const x=side*(w-.167);
      loft([[2.236,x,.421,.344,.139,.04],[2.405,x,.423,.373,.167,.049],
        [2.47,x-side*.035,.417,.302,.155,.042],[2.485,x-side*.039,.417,.283,.135,.037]],metal,4);
      press(x-side*.038,.415,2.486,.239,.073,.009,.016,trim);
      if(deep){
        tube([[side*.385,.36,2.438],[side*.388,.644,2.446],[side*.842,.639,2.396],
          [side*.894,.59,2.3],[side*.875,.429,2.248]],.026,ALLOY,.07,16);
        for(const dx of [-.111,.094])bolt([x+dx-side*.035,.415,2.494],Z,.012);
      }
    }
    if(tall){
      tube([[-s,.394,2.477],[-s,.737,2.434],[s,.737,2.434],[s,.394,2.477]],.036,STEEL,.088,20);
      for(const side of sides){
        press(side*s,.538,2.485,.089,.234,.048,.023,INK);
        press(side*s,.527,2.51,.05,.151,.014,.015,BRASS);
        bolt([side*s,.626,2.51]);
        barrel([side*.29,.737,2.434],X,.04,.063,ALLOY,20,.005);
      }
    }
  }else if(style==='bridge'){
    const top=w>.7 ? .81 : .733;
    for(const side of sides){
      const x=side*s;
      tube([[x,.366,2.294],[x,.362,2.489],[x,top,2.418],[x,top-.04,2.256]],.044,metal,.093,18);
      press(x,.521,2.498,.098,.278,.06,.034,trim);
      for(const y of [.433,.614])bolt([x,y,2.528]);
      if(w>.7)tube([[x,.703,2.431],[side*w,.666,2.376],[side*w,.37,2.336],[x,.371,2.468]],.025,metal,.07);
    }
    tube([[-s,top-.039,2.419],[s,top-.039,2.419]],.033,metal);
    press(0,.365,2.454,s*2,.107,.088,.023,STEEL);
    press(0,.365,2.499,s*1.68,.058,.012,.011,GRID);
  }else{
    rail(.382,.034,metal);rail(.642,.024,metal);
    for(const side of sides){
      const x=side*(w-.057);
      tube([[x,.381,2.423],[x,.636,2.42]],.027,metal);
      barrel([side*.575,.382,2.474],X,.039,.235,trim,18,.006);
      if(style==='rally'){
        const c=side*.342;
        barrel([c,.666,2.478],Z,.109,.104,STEEL,32,.015);
        barrel([c,.666,2.532],Z,.092,.014,ALLOY,32,.004);
        barrel([c,.666,2.543],Z,.082,.018,AMBER,32,.006);
        for(let i=-1;i<=1;i++)tube([[c-.082,.666+i*.043,2.554],[c+.082,.666+i*.043,2.554]],.006,INK,.01,8);
      }else{
        press(x,.505,2.442,.088,.265,.057,.022,trim);
      }
    }
  }
}


// Intake casting, number of ducts, overall width, rise, shell, tailpipe layout.
const motors=[
  ['scoop',1,.49,.123,INK,1],['split',2,.874,.145,WHITE,2],
  ['horn',2,.46,.197,ALLOY,1],['scoop',1,.69,.205,RED,2],
  ['horn',4,.851,.206,STEEL,3],['split',2,.948,.242,RED,3],
  ['tunnel',1,.758,.272,ALLOY,4],['blower',2,.632,.352,INK,2],
  ['blower',3,.783,.385,RED,4]
];
function engine(b,kit) {
  const [type,count,w,h,shell,tips]=kit,{loft,press,turn,barrel,bolt,tube}=b;
  b.host(5);
  // A gasket matching the slope and crown of the stamped bonnet.
  function foot(x,width){
    const y=.982-x*x*.09;
    loft([[1.238,x,y+.011,width*.72,.052,.019],[1.357,x,y+.011,width,.069,.031],
      [1.757,x,y-.022,width,.077,.03],[1.876,x,y-.033,width*.94,.058,.023]],INK,4);
    for(const s of sides)for(const z of [1.379,1.726])
      bolt([x+s*(width*.5-.028),y+.043-(z-1.38)*.077,z],Y,.011);
  }
  if(type==='scoop'||type==='split'||type==='tunnel'){
    const section=type==='split'?w*.397:w;
    for(let k=0;k<count;k++){
      const x=(k-(count-1)/2)*w*.655, y=.969-.09*x*x;
      foot(x,section+.068);
      // Swept cowl, stepped lacquer edge, recessed screen, lower lip and fins.
      const mid=y+h*.54, throat=h*.69, r=Math.min(throat*.39,.049);
      loft([[1.26,x,y+.039,section*.58,.047,.02],[1.39,x,y+h*.41,section*.87,h*.73,r],
        [1.72,x,mid,section,h,r],[1.84,x,mid,section*.947,h*.938,r],
        [1.853,x,mid,section*.912,h*.858,r*.84]],shell,5);
      press(x,mid,1.86,section*.818,throat,.021,r*.8,STEEL);
      press(x,mid,1.873,section*.766,throat*.808,.009,r*.65,GRID);
      press(x,mid+throat*.472,1.873,section*.746,.016,.06,.007,shell);
      press(x,mid-throat*.47,1.873,section*.758,.014,.058,.006,ALLOY);
      for(const s of sides)press(x+s*section*.392,mid,1.876,.02,throat*.9,.047,.009,INK);
      if(type==='tunnel'){
        for(let i=-2;i<=2;i++)press(x+i*.103,mid,1.893,.014,throat*.837,.045,.006,STEEL);
      }else if(type==='split'){
        for(let i=0;i<3;i++)press(x,mid+h*.48,1.568+i*.081,section*.68,.021,.041,.009,INK);
      }else press(x,mid,1.889,.022,throat*.84,.03,.006,ALLOY);
    }
  }else{
    const high=type==='blower',pitch=w/count, radius=Math.min(pitch*.436,h*.405);
    const axisY=.96+h-radius*.83;
    foot(0,w+.068);
    press(0,1.018,1.555,w*.891,.083,.451,.03,STEEL);
    press(0,1.059,1.565,w*.85,.031,.462,.011,ALLOY);
    if(high){
      press(0,1.108,1.55,w*.814,.143,.405,.045,STEEL);
      for(let i=0;i<6;i++)press(0,1.128,1.389+.058*i,w*.872,.139,.023,.011,ALLOY);
      for(const s of sides){
        tube([[s*w*.37,1.025,1.675],[s*w*.49,1.086,1.675],[s*w*.49,1.137,1.37],[s*w*.36,axisY,1.362]],.022,BRASS,.047);
        for(const z of [1.452,1.623])barrel([s*w*.49,1.086+.051*(1.675-z)/.305,z],Z,.027,.032,INK,16,.003);
      }
      // Drive pulleys, recessed hubs and belt along the front of the casting.
      for(const y of [1.023,1.127]){
        barrel([0,y,1.799],Z,.064,.136,ALLOY,24,.006);
        barrel([0,y,1.849],Z,.068,.034,RUBBER,24,.004);
        barrel([0,y,1.872],Z,.046,.017,STEEL,24,.004);
        for(let j=0;j<6;j++)barrel([.034*Math.cos(j*TAU/6),y+.034*Math.sin(j*TAU/6),1.88],Z,.007,.004,INK,10);
        bolt([0,y,1.882],Z,.015,BRASS);
      }
      for(const s of sides)press(s*.064,1.075,1.849,.009,.11,.034,.004,RUBBER);
      press(0,axisY,1.57,w,.222,.475,.084,shell,.019);
      press(0,axisY-.063,1.563,w+.006,.012,.421,.005,STEEL);
      press(0,axisY+.106,1.552,w*.802,.038,.378,.017,shell);
      for(const s of sides){
        press(s*w*.284,axisY+.125,1.552,.026,.009,.31,.004,ALLOY);
        for(const z of [1.4,1.528,1.673])bolt([s*w*.499,axisY-.005,z],X,.009);
        for(const z of [1.42,1.697])bolt([s*w*.36,axisY+.124,z],Y,.01);
      }
    }
    for(let i=0;i<count;i++){
      const x=(i-(count-1)*.5)*pitch,y=axisY,r=radius;
      if(!high){
        tube([[x,1.016,1.412],[x,y,1.412],[x,y,1.72]],r*.68,shell,.126,20);
        barrel([x,y,1.59],Z,r*.76,.045,RED,24,.005);
      }
      barrel([x,y,1.738],Z,r*.79,.172,INK,24,.004);
      turn([x,y,1.801],Z,[[-.095,r*.83],[-.008,r*.865],[.033,r*.949],[.044,r],[.057,r*.95],
        [.057,r*.847],[.04,r*.795],[.003,r*.738]],ALLOY,28,false);
      barrel([x,y,1.825],Z,r*.761,.01,GRID,24);
      if(high){
        // Recessed throttle plates sit behind the shaft with a visible annulus.
        barrel([x,y,1.832],Z,r*.603,.009,STEEL,28,.002);
        barrel([x,y,1.837],Z,r*.535,.005,RED,28,.002);
        barrel([x,y,1.841],X,.009,r*1.58,BRASS,10);
        for(const s of sides)bolt([x+s*r*.299,y,1.847],Z,.007);
      }
    }
  }
  // Exhaust belongs to the chassis even when the bonnet is torn off.
  b.host(0);
  for(const s of (tips<3?[-1]:sides)){
    const pair=tips===2||tips===4;
    const x=s*.512, y=.271+(b.fallback ? .036 : 0), r=pair ? .046 : .057;
    press(x,y+.026,-2.082,.241,.123,.355,.054,INK,.015);
    tube([[x,y,-1.97],[x,y,-1.788],[x*.79,y+.036,-1.641]],.04,STEEL);
    for(const side of sides)tube([[x+side*.07,y,-2.194],[x+side*.115,y+.077,-2.197],
      [x+side*.115,y+.136,-2.143]],.012,STEEL);
    for(const delta of (pair?[-.062,.062]:[0])){
      const c=[x+delta,y,-2.438];
      barrel([x+delta,y,-2.285],Z,r*.836,.155,STEEL);
      turn(c,Z,[[.119,r*.86],[.101,r],[.006,r],[0,r*.96],[0,r*.85],[.018,r*.794],[.093,r*.794]],ALLOY,24,false);
      barrel([x+delta,y,-2.407],Z,r*.807,.025,INK,20);
    }
  }
}


// One complete carrier per level. The base, saddles and straps are dimensioned
// from the selected vessel. Rear glass ends at -1.74, tail lip at -2.32.
const tanks=[
  ['cross',.714,.109,RED,STEEL],['long',.669,.135,ALLOY,INK],
  ['cell',.798,.176,RED,ALLOY],['cross',1.144,.155,ALLOY,RED],
  ['split',1.279,.132,RED,STEEL],['cell',1.197,.228,STEEL,BRASS],
  ['cradle',1.202,.171,RED,INK],['long',1.23,.181,RED,ALLOY],
  ['cage',1.345,.161,RED,STEEL]
];
function fuel(b,kit){
  const [type,w,r,shell,trim]=kit,{press,turn,barrel,bolt,tube}=b;
  b.host(6);
  const z=-2.034,base=1.119, span=w*.5;
  for(const s of sides){
    const x=s*w*.363;
    for(const sign of sides)press(x,1.077,z+sign*.142,.118,.079,.082,.011,RUBBER);
    press(x,1.099,z,.099,.044,.426,.009,trim);
    for(const a of sides)bolt([x,1.122,z+a*.185],Y);
    press(0,1.107,z+s*.123,w+.036,.049,.059,.017,STEEL);
  }
  function tank(c,axis,len,rad){
    // Rolled shoulders and separate annular straps with rubber isolators.
    const d=len/2,q=Math.min(rad*.84,d*.51);
    turn(c,axis,[[-d,rad*.28],[-d+q*.069,rad*.535],[-d+q*.27,rad*.787],
      [-d+q*.597,rad*.947],[-d+q,rad],[d-q,rad],[d-q*.597,rad*.947],
      [d-q*.27,rad*.787],[d-q*.069,rad*.535],[d,rad*.28]],shell,32);
    const at=t=>plus(c,axes[axis],t);
    for(const s of sides){
      const t=s*(d-q)*.846;
      barrel(at(t),axis,rad+.006,.052,INK,32,.003);
      barrel(at(t),axis,rad+.011,.033,shell===ALLOY?STEEL:ALLOY,32,.004);
      barrel(at(s*(d+.004)),axis,rad*.298,.022,STEEL,20,.003);
      barrel(at(s*(d+.02)),axis,rad*.194,.026,BRASS,8,.004);
      const x=axis===X?c[0]+t:c[0], zz=axis===Z?c[2]+t:c[2];
      press(x,base+.032,zz,axis===X ? .057 : rad*1.48,.083,axis===X?rad*1.49:.058,.012,trim);
      if(axis===X){
        press(x,c[1]-.07,zz-rad*.923,.056,.051,.026,.01,STEEL);
        bolt([x,c[1]-.07,zz-rad*.923-.014]);
      }
    }
  }
  function socket(x,d) {
    // Front and rear feet meet the sloping lid at different heights.
    const low=d>0 ? 1.057 : 1.025;
    press(x,(low+1.121)/2,z+d,.107,1.121-low,.087,.014,INK);
    press(x,1.119,z+d,.107,.011,.085,.005,STEEL);
    for(const side of sides)bolt([x+side*.038,1.126,z+d],Y,.008);
  }
  function gauge(x,y,z0) {
    barrel([x,y,z0],Z,.076,.072,STEEL,28,.012);
    barrel([x,y,z0-.038],Z,.062,.012,WHITE,28,.004);
    for(let i=-3;i<=3;i++){
      const a=i*.63;
      barrel([x+.049*Math.sin(a),y+.049*Math.cos(a),z0-.046],Z,.004,.006,INK,8);
    }
    tube([[x-.018,y-.011,z0-.05],[x+.035,y+.028,z0-.05]],.005,RED,.01,8);
    barrel([x,y,z0-.051],Z,.009,.006,INK,10);
  }
  if(type==='cell'){
    const twin=w>1;
    for(const s of twin?sides:[0]){
      const x=s*w*.249,l=twin?w*.473:w,y=base+r/2;
      press(x,y,z,l,r,.359,.039,shell,.022);
      press(x,y+.012,z,l+.014,.018,.369,.007,trim);
      for(const a of sides){
        const u=x+a*l*.345;
        press(u,y,z,.047,r+.016,.374,.009,INK);
        press(u,y,z,.031,r+.025,.38,.012,ALLOY);
        bolt([u,y,z-.194]);
      }
      barrel([x,base+r+.012,z],Y,.078,.033,STEEL,24,.006);
      barrel([x,base+r+.036,z],Y,.061,.026,trim,12,.005);
      press(x,base+r+.05,z,.082,.016,.022,.006,INK);
      press(x,y,z-.185,l*.408,.086,.016,.009,INK);
      press(x,y,z-.196,l*.331,.046,.008,.006,HAZARD);
      tube([[x+.079,base+r-.01,z],[x+.102,base+r+.036,z-.103],[x+.117,base+r+.025,z-.205],[x+.117,base-.046,z-.211]],.012,RUBBER,.036);
    }
  }else{
    const y=base+r+.017;
    if(type==='long'){
      for(const s of sides){
        const x=s*w*.284;
        tank([x,y,z],Z,.407,r);
        tube([[x,y,z-.229],[x*.62,y,z-.229],[x*.62,base+.03,z-.158],[x*.61,base-.049,z-.144]],.012,STEEL,.041);
        press(x,base+.011,z,r*1.48,.042,.366,.017,INK);
      }
      if(w>1){
        for(const s of sides)socket(s*.54,-.17);
        tube([[-.54,base,z-.17],[-.54,y+.218,z-.17],[.54,y+.218,z-.17],[.54,base,z-.17]],.026,STEEL,.11);
        press(0,base+.108,z-.184,.133,.186,.076,.027,STEEL);
        gauge(0,base+.153,z-.209);
      }
    }else{
      const pair=type==='split'||type==='cage';
      for(const s of pair?sides:[0]){
        const len=pair?w*.43:w-.064;
        const x=s*w*.26;
        tank([x,y,z],X,len,r);
        const end=x+(s||1)*(len/2+.03);
        tube([[end,y,z],[end,y,z-.151],[end*.874,y-.062,z-.201],[end*.87,base-.063,z-.2]],.013,INK,.044);
        barrel([end,y,z-.078],Z,.021,.041,BRASS,8,.003);
      }
      if(pair){
        press(0,y-.05,z,.123,r+.101,.128,.019,trim);
        tube([[0,y,z],[0,y+.096,z],[0,y+.096,z-.144]],.017,BRASS,.031);
        gauge(0,y+.096,z-.16);
      }
      if(type==='cradle'||type==='cage'){
        const x=span-.004;
        for(const s of sides)for(const d of [.174,-.197])socket(s*x,d);
        for(const s of sides)tube([[s*x,base-.03,z+.174],[s*x,y+r+.048,z+.174],
          [s*x,y+r+.048,z-.197],[s*x,base-.035,z-.197]],.023,trim,.087,14);
        for(const [dy,dz] of (pair?[[r+.047,-.098],[-.098,-.198]]:[[r+.046,.029]])){
          tube([[-x,y+dy,z+dz],[x,y+dy,z+dz]],.019,STEEL);
          for(const s of sides)barrel([s*x*.83,y+dy,z+dz],X,.024,.056,ALLOY,16,.003);
        }
      }
    }
  }
}


// Roof-mounted inspection optics for the insurance slot, behind the 095 sign.
// Each unit includes a foot, a complete housing and a lens stack.
const recorders=[
  ['pod',.305,.068,INK],['stereo',.519,.058,WHITE],
  ['dome',.366,.096,BLUE],['bar',.735,.053,INK],
  ['pods',.89,.083,BLUE],['panorama',.461,.087,STEEL],
  ['bar',1.092,.079,BLUE],['gimbals',.939,.104,WHITE],
  ['survey',1.162,.09,BLUE]
];
function recorder(b,kit) {
  b.host(0);
  const [style,w,r,shell]=kit,{press,barrel,bolt,tube}=b;
  const z=-.828,foot=1.50, y=foot+r+.034;
  function lens(x,y,front,depth,rad=r){
    const at=d=>[x,y,z+front*(depth+d)];
    barrel(at(.01),Z,rad,.053,INK,24,.011);
    barrel(at(.037),Z,rad*.894,.016,BRASS,24,.004);
    barrel(at(.048),Z,rad*.745,.015,STEEL,24,.004);
    barrel(at(.056),Z,rad*.617,.014,OPTIC,24,.006);
    barrel(at(.063),Z,rad*.33,.006,INK,16,.002);
    barrel(plus(at(.066),[rad*.18,rad*.18,0]),Z,rad*.102,.003,WHITE,10);
  }
  for(const s of sides){
    const x=s*w*.367;
    press(x,1.465,z,.092,.059,.209,.027,RUBBER);
    press(x,1.489,z,.078,.047,.192,.019,STEEL);
    bolt([x,1.515,z-.076],Y,.01);
  }
  press(0,foot,z,w+.034,.039,.147,.015,INK);
  if(style==='dome'||style==='panorama'){
    barrel([0,1.552,z],Y,.147,.09,shell,32,.014);
    barrel([0,1.607,z],Y,.152,.029,BRASS,32,.005);
    barrel([0,1.67,z],Y,.133,.111,INK,32,.008);
    barrel([0,1.742,z],Y,.151,.051,shell,32,.016);
    for(const s of sides){
      lens(0,1.669,s,.114,.055);
      if(style==='panorama'){
        barrel([s*.149,1.663,z],X,.081,.126,STEEL,24,.015);
        barrel([s*.212,1.663,z],X,.066,.029,OPTIC,24,.011);
      }
    }
  }else if(style==='pods'||style==='gimbals'){
    for(const s of sides){
      const x=s*w*.356;
      barrel([x,1.541,z],Y,r*.94,.076,STEEL,20,.009);
      press(x,y+.047,z,r*2.38,r*2.19,.194,r*.82,shell,.017);
      for(const a of sides)lens(x,y+.047,a,.089);
      barrel([x+s*r*1.184,y+.046,z],X,r*.517,.041,BRASS,16,.007);
      if(style==='gimbals')tube([[x-.138,foot,z],[x-.138,y+.185,z],[x+.138,y+.185,z],[x+.138,foot,z]],.016,INK,.097);
    }
  }else{
    const bar=style==='bar'||style==='survey';
    press(0,y,z,w,2*r+.043,.19,r*.8,shell,.013);
    press(0,y+r+.024,z,w*.91,.015,.155,.006,STEEL);
    for(const side of sides){
      if(style==='stereo')for(const s of sides)lens(s*w*.278,y,side,.082);
      else lens(0,y,side,.082);
      if(bar)for(const s of sides){
        press(s*w*.344,y,z+side*.089,w*.242,r*1.26,.033,r*.41,AMBER);
        for(let i=-1;i<=1;i++)press(s*w*.344+i*w*.061,y,z+side*.108,.009,r*1.49,.009,.004,INK);
      }
    }
    if(bar)for(const side of sides){
      for(const a of sides)for(const t of sides)bolt([a*w*.184,y+t*r*.696,z+side*.094],Z,.009);
      press(0,y-r*.926,z+side*.095,w*.286,.011,.011,.004,BRASS);
    }
    if(style==='survey'){
      barrel([0,y+r+.047,z],Y,.127,.047,STEEL,32,.008);
      barrel([0,y+r+.107,z],Y,.108,.084,OPTIC,32,.009);
      barrel([0,y+r+.162,z],Y,.116,.037,WHITE,32,.012);
      for(const s of sides)barrel([s*.451,y+r+.077,z],Y,.012,.139,INK,10,.004);
    }
  }
}

// Footprints of the selected kit, for soft contact shadows in the workshop.
export function coachFootprints({engine,tank,insurance}={}) {
  const motor=motors[engine-2], w=motor?.[2]||0, split=motor?.[0]==='split';
  return [split ? .199*w : .5*w, split ? .328*w : 0, (tanks[tank-2]?.[1]||0)*.5, (recorders[insurance-2]?.[1]||0)*.5];
}

// The index is the armor grade, including the factory fitment. Side protection
// is selected with the front guard. Dimensions are independent of previous grades.
// profile, waist height, finish, insert, spokes, face, lip, split, spoke widths
const flank = [
  null,
  ['stock', .064, RUBBER,ALLOY, 14,ALLOY,ALLOY,0, .040,.050],
  ['pad',   .093, INK,STEEL,     8,STEEL,ALLOY,0, .036,.051],
  ['blade', .078, ALLOY,INK,     5,ALLOY,STEEL,0, .058,.071],
  ['runner',.102, INK,BRASS,     6,BRASS,INK,  0, .054,.029],
  ['block', .123, STEEL,HAZARD,  8,INK,BRASS,  0, .043,.062],
  ['tube',  .087, ALLOY,RED,     5,ALLOY,RED,  1, .024,.020],
  ['rally', .118, INK,BRASS,    12,WHITE,STEEL,0, .021,.025],
  ['shield',.147, STEEL,HAZARD,  6,STEEL,ALLOY,1, .022,.028],
  ['twin',  .108, INK,ALLOY,     9,ALLOY,INK,  0, .034,.017],
  ['truss', .162, STEEL,BRASS,   5,BRASS,STEEL,1, .029,.037],
];

// Z of the trailing and leading door edges at the rub strip, in body metres.
// The GLB splitter uses these same coordinates for the detachable doors.
export const COACH_DOOR = Object.freeze({ seam:-.297, front:.888 });
const proceduralDoor = { seam:-.12, front:.92 };
const panelGap = .017;

function trussSill(b,s,seam) {
  // Fixed to the rocker below the moving door skin. Each cover ends at
  // the door joint, including its bright strip, bolt seats and brackets.
  const {press,bolt,fallback}=b;
  const y=fallback ? .184 : .295;
  const rearCount=fallback ? 3 : 2;
  for(const [lo,hi,count] of [[-.971,seam,rearCount],[seam,.971,6-rearCount]]){
    const x=-s*(hi+lo)*.5, len=hi-lo-panelGap;
    press(x,y,.877,len,.119,.17,.029,STEEL,.012);
    press(x,y-.026,.965,len-.067,.021,.026,.009,ALLOY);
    const pitch=(len-.137)/count;
    for(let i=0;i<count;i++){
      const u=x+(i-(count-1)*.5)*pitch;
      press(u,y+.018,.964,pitch-.031,.057,.012,.013,INK);
      press(u,y+.018,.972,pitch-.078,.027,.011,.009,BRASS);
    }
    for(const end of sides){
      const u=x+end*(len*.5-.048);
      press(u,y+.02,.816,.072,.078,.148,.012,INK);
      bolt([u,y+.013,.965],Z,.012);
    }
  }
}

function sideArmor(b,grade) {
  const [kind,h,metal,accent]=flank[grade];
  const {panel,press,tube,bolt,barrel,fallback}=b;
  const {seam,front}=fallback ? proceduralDoor : COACH_DOOR;
  const y=fallback ? .562:.574;
  for(const s of sides){
    // Work along the door, with local +Z facing out. The two front doors
    // are detachable. The rear doors and fender tips belong to the shell.
    for(const [a,z,g] of [[-.993,seam,0],[seam,front,s<0?7:8]]){
      panel(s,g);
      const x=-s*(z+a)*.5, len=z-a-panelGap;
      const d=kind==='stock' ? .936:.948;
      press(x,y,.903,len,h,.067,.022,RUBBER);
      press(x,y,d-.008,len-.014,h-.012,.024,.014,metal);
      if(kind==='stock'){
        press(x,y+.012,d+.004,len-.04,.009,.006,.004,accent);
        continue;
      }
      const tall=h>.11;
      if(kind==='truss'){
        // A replaceable runner sits inside each pressed door shell. Angled
        // ribs brace the runner without bridging the door gap.
        press(x,y,d+.009,len-.058,.113,.021,.027,INK);
        press(x,y,d+.021,len-.124,.038,.018,.015,BRASS);
        press(x,y,d+.033,len-.16,.012,.009,.006,STEEL);
        for(const p of sides){
          const u=x+p*(len*.5-.079);
          tube([[u-p*.04,y-.06,d+.014],[u,y-.016,d+.041],
            [u,y+.016,d+.041],[u-p*.04,y+.06,d+.014]],.016,STEEL,.018,10);
          bolt([u,y,d+.056],Z,.011);
        }
      }else if(kind==='pad'||kind==='block'){
        const count=Math.max(1,Math.round(len/.335)), pitch=(len-.041)/count;
        for(let j=0;j<count;j++){
          const u=x+pitch*(j-(count-1)/2);
          press(u,y,d+.011,pitch-.014,h*.69,.022,.016,INK);
          press(u,y,d+.022,pitch-.055,h*.39,.013,.009,accent);
          if(kind==='block')for(const p of sides)bolt([u+p*(pitch*.5-.022),y,d+.022],Z,.007);
        }
      }else{
        press(x,y,d+.006,len-.087,h*.52,.015,.011,kind==='tube'||kind==='shield'?INK:accent);
        if(kind==='shield'){
          for(const p of sides)press(x+p*(len*.5-.164),y,d+.014,.203,.061,.012,.008,HAZARD);
          press(x,y,d+.015,len-.58,.042,.011,.008,ALLOY);
        }
        if(tall||kind==='twin'||kind==='blade')press(x,y,d+.015,len-.138,.016,.009,.006,INK);
        if(kind==='tube')for(const p of sides)press(x+p*(len*.5-.086),y,d+.015,.046,.041,.009,.008,RED);
        for(const p of sides)bolt([x+p*(len*.5-.031),y,d+.005],Z,.009);
      }
      if(tall)press(x,y-h*.424,d+.003,len-.035,.011,.01,.005,ALLOY);
    }
    panel(s,0);
    if(kind==='stock'||kind==='pad')continue;
    if(kind==='truss'){
      trussSill(b,s,seam);
      continue;
    }
    // Keep the end returns inside both wheel openings, including at full lock.
    const base=fallback ? .30:.328;
    const step=kind==='runner'||kind==='tube'||kind==='twin'||kind==='rally';
    for(const p of [-.818,0,.818]){
      press(p,base-.006,.846,.098,.065,.224,.016,INK);
      if(step)press(p,base+.006,.926,.089,.052,.08,.011,metal);
    }
    if(step){
      const rail=(dy,r,color)=>tube([[-.969,base+dy,.791],[-.935,base+dy,.95],[-.8,base+dy,.962],
        [.8,base+dy,.962],[.935,base+dy,.95],[.969,base+dy,.791]],r,color,.11,16);
      rail(0,.033,kind==='twin'?ALLOY:metal);
      for(const p of [-.818,0,.818]) barrel([p,base,.962],X,.037,.093,accent,16,.003);
      if(kind==='twin'){
        rail(.094,.024,ALLOY);
        for(const p of [-.818,0,.818])press(p,base+.048,.954,.055,.127,.056,.016,STEEL);
      }
      if(kind==='rally'||kind==='runner'){
        for(const p of sides){
          press(p*.417,base+.023,.895,.718,.036,.147,.016,STEEL);
          for(let k=-3;k<=3;k++)press(p*.417+.088*k,base+.043,.911,.043,.009,.098,.004,INK);
        }
      }
    }else{
      const heavy=kind!=='blade', rise=heavy ? .119:.071;
      press(0,base,.877,1.942,rise,.17,.033,metal,.013);
      press(0,base-.026,.965,1.832,.021,.026,.009,ALLOY);
      if(kind==='shield'){
        const count=4;
        for(let i=0;i<count;i++){
          const u=(i-(count-1)/2)*1.73/count;
          press(u,base+.018,.964,1.73/count-.035,.057,.012,.013,INK);
          press(u,base+.018,.972,1.73/count-.082,.027,.011,.009,STEEL);
        }
        for(const p of sides)bolt([p*.916,base+.013,.965],Z,.012);
      }else press(0,base+.012,.964,1.728,.027,.012,.007,accent);
    }
  }
}


// Outer width, projection, shell, inset, rivets and profile for ONE grade.
// The inner return is fixed to the fender, never to the spinning wheel.
const brows = [
  null,
  [.023,.007,RUBBER,STEEL,0,'roll'],
  [.038,.018,INK,STEEL,0,'pad'],
  [.041,.022,ALLOY,INK,5,'fold'],
  [.056,.035,INK,BRASS,6,'roll'],
  [.071,.044,STEEL,BRASS,8,'lug'],
  [.052,.031,ALLOY,RED,6,'sport'],
  [.073,.057,WHITE,INK,8,'rally'],
  [.084,.062,STEEL,ALLOY,7,'rib'],
  [.069,.05,INK,ALLOY,9,'twin'],
  [.095,.073,STEEL,BRASS,10,'wide'],
];
// Measured 095 body aperture radii, from the doors towards each bumper.
// The GLB rear corner tapers earlier. The procedural backup has circular tubs.
const apertures = [
  [.382,.378,.379,.388,.392,.394,.396,.397,.397,.396,.394,.389,.385,.379,.374,.371,.374],
  [.381,.372,.372,.373,.374,.377,.382,.384,.384,.38,.374,.368,.364,.363,.363,.363,.365],
];
function wheelBrows(b,grade) {
  const [width,out,shell,trim,nuts,style]=brows[grade];
  const {panel,point,indices,bolt,barrel,fallback}=b;
  const steps=36;
  // Cross section stations run from the wheel well to the outer seal.
  // Radius fraction, setback (metres), finish of the following strip.
  const reveal=style==='roll'||style==='sport'||style==='wide';
  const station=[
    [0,-1,INK],[0,-.012,RUBBER],[.068,-.004,INK],[.155,0,shell],
    [.216,.002,reveal?trim:shell],[.32,.002,shell],
    [.43,0,style==='pad'||style==='twin'?trim:shell],
    [.64,0,shell],[.715,-.002,style==='twin'||style==='rib'||style==='fold'?trim:shell],
    [.819,-.006,shell],[.927,-.013,INK],[1,-.018,RUBBER],[1,-1,RUBBER],
  ];
  for(const side of sides)for(const end of sides){
    panel(side,0);
    const front=end===1, center=front?1.4:1.42, line=apertures[front?0:1];
    function frame(t){
      const a=Math.PI*t,c=Math.cos(a),s=Math.sin(a);
      const k=Math.min(15,Math.floor(t*16)),mix=t*16-k;
      const radius=fallback ? .389:line[k]*(1-mix)+line[k+1]*mix;
      // Pull the step returns in before the door seam and taper down at
      // the bottom. Even the widest grade clears the beltline and handle.
      const limit=c>0?(center-(front ? .955:1.011))/c-radius:1;
      const w=Math.min(limit,width*(.76+.24*s));
      const waist=Math.min(1,s*1.65);
      const lip=fallback ? .929:.831+.093*(1-(1-waist)**2);
      const corner=(!front&&t>.62)?Math.max(0,1-Math.abs(t-.76)*8)*.024:0;
      const top=lip+out*(.53+.47*s)+corner;
      // At the low ends the inner skirt rolls underneath the sill.
      const root=fallback ? .864:Math.min(.876,.763+.127*s);
      return (f,d=0)=>{
        const r=radius+w*f;
        // panel() maps the local horizontal coordinate to world Z with -side.
        return [-side*end*(center-c*r),.335+s*r,d===-1?root:top+d];
      };
    }
    const rows=Array.from({length:steps+1},(_,i)=>{
      const section=frame(i/steps);
      return station.map(([f,d])=>section(f,d));
    });
    // Smooth along the arch and across formed edges. Each material owns
    // its boundary vertices so material IDs never blend across a triangle.
    const normals=rows.map((row,i)=>row.map((p,j)=>{
      const t=diff(rows[Math.min(steps,i+1)][j],rows[Math.max(0,i-1)][j]);
      const r=diff(row[Math.min(row.length-1,j+1)],row[Math.max(0,j-1)]);
      return unit(side===end?cross(r,t):cross(t,r));
    }));
    const triangle=(a,b,c)=>side===end?indices.push(a,b,c):indices.push(a,c,b);
    let last=-1,edge;
    for(let j=0;j<station.length-1;j++){
      const finish=station[j][2];
      const strip=k=>rows.map((row,i)=>point(row[k],normals[i][k],finish,k===0||k===row.length-1 ? .44:1));
      const low=last===finish?edge:strip(j),high=strip(j+1);
      for(let i=0;i<steps;i++){
        triangle(low[i],high[i],low[i+1]);triangle(high[i],high[i+1],low[i+1]);
      }
      edge=high;last=finish;
    }
    // Close both cut ends of the moulding with flat rubber end caps.
    for(const row of [rows[0],rows[steps]]){
      const mid=point(plus(row[0],diff(row[6],row[0]),.57),[0,-1,0],RUBBER);
      const ids=row.map(p=>point(p,[0,-1,0],RUBBER));
      for(let j=0;j<ids.length;j++){
        const a=ids[j],c=ids[(j+1)%ids.length];
        if(row===rows[0])triangle(mid,a,c);else triangle(mid,c,a);
      }
    }
    for(let j=0;j<nuts;j++){
      const t=.102+.796*j/(nuts-1), pos=frame(t)(.537,.001);
      const cap=style==='rally'||style==='fold'||style==='sport'?INK:ALLOY;
      if(style==='lug'||style==='wide'||style==='rib'){
        barrel(pos,Z,.017,.009,INK,12,.002);
        pos[2]+=.005;
      }
      bolt(pos,Z,style==='lug' ? .011:.008,style==='wide'?trim:cap);
    }
    if(style==='rib'||style==='wide'||style==='lug'){
      // Raised scuff pads at the two shoulders, each laid across the profile.
      for(const t of [.165,.835]){
        const samples=style==='rib'?[-.043,-.015,.015,.043]:[-.025,.025];
        for(const dt of samples){
          const f=frame(t+dt);
          b.tube([f(.148,-.004),f(.27,.006),f(.71,.005),f(.89,-.012)],
            style==='wide' ? .007:.005,style==='lug'?BRASS:INK,.009,8);
        }
      }
    }
  }
}

// Build an alloy centre in wheel-local space. Reuse one mirrored pair for
// both axles, retaining the original tyre, pivot, steering and damage pose.
function coachRims(grade,procedural) {
  const [kind,,,,count,face,edge,fork,root,tip]=flank[grade];
  const b=tooling(false),{turn,barrel,loft,bolt}=b;
  const radius=procedural ? .206:.216, o=[0,0,0];
  const ring=(c,r,depth,mat,n=40)=>barrel([c,0,0],X,r,depth,mat,n,.003);
  // Inner barrel and rolled outer flange. True openings between the spokes
  // expose the recessed brake rotor and central hat.
  turn(o,X,[[-.092,radius],[-.087,radius+.003],[.086,radius+.003],
    [.094,radius],[.094,radius-.009],[.082,radius-.018],
    [-.083,radius-.018],[-.092,radius-.008],[-.092,radius]],STEEL,48,false);
  turn(o,X,[[.069,radius-.017],[.092,radius-.008],[.099,radius-.009],
    [.101,radius-.019],[.096,radius-.024],[.076,radius-.028],
    [.052,radius-.031],[.037,radius-.027],[.031,radius-.016]],edge,48,false);
  ring(-.074,.078,.144,INK,24);
  ring(.006,.166,.017,12);
  ring(.016,.117,.014,STEEL,32);
  ring(.038,.063,.048,INK,24);
  if(kind==='stock'){
    turn(o,X,[[.021,.185],[.039,.191],[.064,.181],[.065,.151],[.082,.104],[.082,.061]],ALLOY,40);
    for(const [u,v] of circle(count))barrel([.066,u*.163,v*.163],X,.017,.008,INK,10,.002);
  }else{
    const twist=kind==='twin' ? .039:kind==='runner'?-.031:0;
    for(const [u,v] of circle(count)){
      for(const dir of fork?sides:[0]){
        const slope=dir*(kind==='truss' ? .05:.037)+twist, toe=dir*.008;
        // Forged spokes start in the hub, flare towards the rim and turn
        // back into its inner wall. Separate ribs form each split spoke.
        const start=b.vertices.length;
        loft([[.048,toe,.061,root,.029,.007],[.086,toe+twist*.22,.071,root,.037,.008],
          [.157,slope*.78,.062,tip*.9,.028,.006],[radius-.021,slope,.071,tip,.041,.007]],face,3);
        if(root>=.033||kind==='truss'){
          // Machined channel, narrower at the hub. Stop before the flange.
          loft([[.089,toe+twist*.24,.088,root*.18,.005,.002],
            [.111,toe*.68+slope*.31,.083,root*.36,.006,.002],
            [.155,slope*.758,.076,tip*.42,.005,.002],
            [.174,slope*.861,.084,tip*.29,.006,.002]],kind==='truss'?ALLOY:STEEL,1);
        }
        const vtx=b.vertices;
        for(let i=start;i<vtx.length;i+=10){
          for(let j=i;j<=i+3;j+=3){
            const a=vtx[j],h=vtx[j+1],r=vtx[j+2];
            vtx[j]=h;vtx[j+1]=u*r-v*a;vtx[j+2]=v*r+u*a;
          }
        }
      }
    }
  }
  // Four wheel nuts and a recessed, two-piece centre cap.
  ring(.075,.076,.034,face,28);
  ring(.092,.042,.013,INK,24);
  ring(.10,.031,.009,kind==='tube'?RED:edge,24);
  ring(.105,.018,.006,kind==='stock'?STEEL:ALLOY,16);
  // Valve stem seated through the lip, clear of the spoke roots.
  const phi=Math.PI/count;
  barrel([.089,.181*Math.cos(phi),.181*Math.sin(phi)],X,.007,.029,INK,10,.002);
  barrel([.106,.181*Math.cos(phi),.181*Math.sin(phi)],X,.005,.009,ALLOY,8);
  for(const [u,v] of circle(4)){
    barrel([.092,.055*u,.055*v],X,.016,.007,INK,12);
    bolt([.096,.055*u,.055*v],X,.009,ALLOY);
  }
  if(kind==='block'||kind==='truss'||kind==='shield'){
    for(const [u,v] of circle(kind==='truss'?20:12)){
      barrel([.101,(radius-.015)*u,(radius-.015)*v],X,.006,.007,kind==='shield'?INK:BRASS,6);
    }
  }
  const {verts,idx}=b.finish(), n=verts.length/10;
  const both=new Float32Array(verts.length*2);
  both.set(verts);both.set(verts,verts.length);
  for(let i=verts.length;i<both.length;i+=10){
    both[i]*=-1;both[i+3]*=-1;
  }
  const mirror=[];
  for(let i=0;i<idx.length;i+=3)mirror.push(n+idx[i],n+idx[i+2],n+idx[i+1]);
  return {verts:both,left:mirror,right:idx};
}

export function buildCoachKits(levels,procedural=false) {
  const b=tooling(procedural);
  if(flank[levels.armor]){
    sideArmor(b,levels.armor);
    wheelBrows(b,levels.armor);
  }
  for(const [id,table,assemble] of [
    ['armor',guards,armor],['engine',motors,engine],['tank',tanks,fuel],['insurance',recorders,recorder]
  ]){
    const kit=table[levels[id]-2];
    if(kit)assemble(b,kit);
  }
  const kit=b.finish();
  if(flank[levels.armor])kit.rims=coachRims(levels.armor,procedural);
  return kit;
}
