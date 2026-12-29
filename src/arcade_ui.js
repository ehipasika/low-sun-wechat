import { STAGES } from './menu.js';
import { UPGRADE_DEFS, VEHICLE_DEFS, COSMETIC_DEFS, buildVehicleRuntimeConfig } from './core/garage.js';
import { CHECKIN, DAILY, DISTRICTS, driver, period, practice, zone, claim, reward, watch, recordRound, licenceProgress } from './core/driver.js';
import { profileControl } from './player_wx.js';

// One factory fitment and nine exchange assemblies per 095 slot.
export const COACH_KIT_NAMES = {
  armor: ['原厂防撞杠','城市小环杠','铝合金滑板杠','双柱推杠','全宽环护杠','镀铬包角杠','拉力双灯杠','加厚滑板杠','高桥防护杠','冲压重型杠'],
  engine: ['原厂进气','单口导风箱','双路冷风箱','双喉直吸','红盖冲压进气','四喉独立进气','分体双风道','宽口增压风箱','双喉机械增压','三喉红头增压'],
  tank: ['原厂内置箱','横置短罐','纵置双罐','防浪油箱','长筒铝罐','横置对罐','双室竞技油箱','笼式长罐','纵置双罐组','横置双罐组'],
  insurance: ['基础保单','前后双录仪','双目取证仪','云台记录仪','警示取证灯','双机记录架','环视采集仪','广角取证灯','双云台记录架','全景测绘台']
};

const gold='#ffdb00', blue='#094ee7', ink='#101421', dark='#090d17', cream='#faf2df', white='#fff', red='#c62218', gray='#aab6cc';
const num=n=>String(Math.round(n||0)).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const tabs=['微信好友','30人周赛','广州各区','全服拒保'];
const modes=['碰撞挑战','安全巡航'];
const api = () => window.safeDriveServices || {};

export function createArcade({ctx:c,W,H,safeTop,safeBottom,ui,hit,portrait,toast,launch,openGarage,home}) {
  const sx=W/360, h=Math.max(615,Math.round((H-safeTop-safeBottom)/sx)), sy=(H-safeTop-safeBottom)/h;
  const bottom=h-57;
  let atlas, g, d, tab=0, page=0, part=0, skin=0, waiting=false, loading=false, data=null, version=0;
  let snapshot=null, weeklyView=false, offline=false, refreshAfter=0;
  const profile=profileControl(wx,api,ui,toast);
  const player=()=>api().playerStatus?.()||licenceProgress(g.state.runs);
  const portraits=new Map();
  function avatar(url,x,y,r,fallback='粤') {
    if(url && wx.createImage && !portraits.has(url)) {
      if(portraits.size>=16)portraits.delete(portraits.keys().next().value);
      portraits.set(url,null);
      try {
        const img=wx.createImage();
        img.onload=()=>{if(portraits.has(url)){portraits.set(url,img);ui.dirty=true;}};
        img.src=url;
      } catch {}
    }
    const image=portraits.get(url);
    dot(x,y,r+1.5,gold);
    if(!image) {
      dot(x,y,r,'#112347');
      label(fallback,x,y+1,r*1.05,white,'center',r*1.6,true);
      return;
    }
    c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();
    c.drawImage(image,x-r,y-r,r*2,r*2);c.restore();
  }
  if (wx.createImage) {
    const img=wx.createImage();
    img.onload=()=>{atlas=img; ui.dirty=true;};
    img.src='src/arcade.jpg';
  }
  // A shared replay always takes priority. A board link must not interrupt a run.
  function enter(options) {
    ui.dirty=true;
    const q=options?.query;
    if (!q || q.rid || !/^[0123]$/.test(String(q.board)) ||
        window.game?.replay?.viewer || ui.screen!=='cover') return;
    g=window.game.garage;
    d=driver(g);
    board(Number(q.board));
  }
  wx.onShow?.(enter);
  enter(wx.getLaunchOptionsSync?.());
  function go(name) {
    if(name!=='licence')profile.remove();
    ui.screen=name; ui.dirty=true;
  }
  function box(x,y,w,k,color) {c.fillStyle=color; c.fillRect(x,y,w,k);}
  function dot(x,y,r,color) {c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
  function label(str,x,y,size,color=white,align='left',width=330,slant=false) {
    c.save();
    c.translate(x,y);
    if (slant) c.transform(1,0,-.16,1,0,0);
    c.textAlign=align; c.textBaseline='middle';
    c.font='bold '+size+'px sans-serif';
    c.fillStyle=color;
    const text=String(str);
    if(c.measureText(text).width>width) c.scale(width/c.measureText(text).width,1);
    if (slant && size>=18) {c.lineWidth=.65;c.strokeStyle=color;c.strokeText(text,0,0);}
    c.fillText(text,0,0);
    c.restore();
  }
  function area(id,x,y,w,k,fn) {
    hit({id,x:x*sx,y:safeTop+(h+(y-h)*panelScale)*sy,w:w*sx,h:k*sy*panelScale,onTap:()=>{
      if (waiting) return;
      fn();
      ui.dirty=true;
    }});
  }
  function ribbon(x,y,w,k,color,border=false) {
    c.save();
    c.translate(x+5,y);
    c.transform(1,0,-10/k,1,0,0);
    box(1,3,w,k,'#060910');
    box(0,0,w,k,color);
    if(border) {c.lineWidth=1;c.strokeStyle='#c7cede';c.strokeRect(0,0,w,k);}
    c.restore();
  }
  function btn(id,str,x,y,w,k,fn,bg=ink,size=16,sub='') {
    ribbon(x,y,w,k,bg,bg!==gold);
    const fg=bg===gold || bg===white ? dark:white;
    label(str,x+w/2,y+k/2-(sub?7:0),size,fg,'center',w-13,true);
    if (sub) label(sub,x+w/2,y+k/2+12,11,fg,'center',w-13);
    area(id,x,y,w,k,fn);
  }
  const back=()=>go('cover');
  const drive=()=>{ui.mode='crash';launch();};
  const stage=()=>STAGES[ui.stageIdx];
  const mode=()=>modes[ui.mode==='crash'?0:1];
  function scene(y) {
    const bg=c.createLinearGradient(0,y-104,0,y);
    bg.addColorStop(0,'rgba(9,13,23,0)');bg.addColorStop(1,dark);
    box(0,y-104,360,104,bg);box(0,y,360,h-y+safeBottom/sy,dark);
  }
  function header(title,fn=back) {
    ribbon(14,1,123,30,'rgba(7,9,15,.92)');
    dot(33,16,10,gold);label('¥',33,17,14,ink,'center');
    label(num(g.coins),50,17,19,white,'left',76,true);
    if (!title) return;
    btn('back','←',15,44,43,40,fn,white,27);
    const w=Math.min(270,Math.max(155,29*title.length+37));
    ribbon(65,44,w,40,gold);
    label(title,76,65,26,dark,'left',w-35,true);
    for(let i=0;i<3;i++) ribbon(65+w-21+i*8,44,4,40,dark);
  }
  function paper(y,k) {
    box(9,y,342,k,cream);
    for(let a=y+13;a<y+k-5;a+=21) for(const x of [16,344]) dot(x,a,2.6,dark);
  }
  function stamp(x,y,text) {
    c.save(); c.translate(x,y);c.rotate(-.24);c.globalAlpha=.88;
    c.lineWidth=2;c.strokeStyle=red;c.strokeRect(-32,-17,64,34);
    c.lineWidth=.7;c.strokeRect(-29,-14,58,28);
    label(text,0,1,21,red,'center',53,true);c.restore();
  }
  function coach(y,k) {
    const image=portrait();
    if(image) c.drawImage(image,12,y-k,k*.81,k);
  }
  function meter(y) {
    const p=player();
    box(192,y,156,47,'rgba(9,13,23,.94)');
    avatar(p.avatar,215,y+23,15);
    label(p.name||'我的驾照',239,y+13,13,white,'left',p.name?66:86);
    if(p.name)label('驾照',329,y+13,10,gray,'right');
    label('›',339,y+12,20,gold,'right');
    label('LV.'+p.level,239,y+29,12,gold,'left',41,true);
    label(p.progress+'/100 XP',339,y+29,11,white,'right',58);
    box(239,y+39,100,3,'#394561');box(239,y+39,p.progress,3,gold);
    area('licence',192,y,156,47,openLicence);
  }
  function coverArt() {
    // The HUD origin is inside the safe area. Extend only the artwork to the glass edge.
    const top=-Math.ceil(safeTop/sy)-2;
    const path=points=>{
      c.beginPath();
      c.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      c.closePath();
    };
    function polygon(color,points) {path(points);c.fillStyle=color;c.fill();}
    c.save();
    const sky=c.createLinearGradient(0,top,0,187);
    sky.addColorStop(0,'#056bf3');sky.addColorStop(.66,'#379fff');
    sky.addColorStop(.91,'#92ccff');sky.addColorStop(1,'rgba(167,220,255,0)');
    // Keep the street visible in the wedge underneath the sloping yellow title.
    path([-2,top,362,top,362,188,219,188,197,163,58,156,-2,134]);
    c.clip();
    box(-2,top,364,189-top,sky);
    const cloud=(x,y,s)=>{
      c.save();c.translate(x,y);c.scale(s,s);
      c.beginPath();c.moveTo(0,0);
      c.bezierCurveTo(6,-9,14,-12,23,-11);
      c.bezierCurveTo(25,-21,36,-26,45,-22);
      c.bezierCurveTo(50,-42,78,-43,84,-24);
      c.bezierCurveTo(97,-28,107,-20,108,-11);
      c.quadraticCurveTo(125,-13,130,0);
      const mist=c.createLinearGradient(0,-31,0,0);
      mist.addColorStop(0,'#fff');mist.addColorStop(1,'rgba(240,249,255,0)');
      c.fillStyle=mist;c.fill();c.restore();
    };
    cloud(282,187,.87);cloud(238,185,.55);cloud(314,40,.67);
    polygon('#ffdc00',[-2,top,252,top,222,34,263,18,165,100,55,164,-2,134]);
    polygon('#fffef3',[-2,top,67,top,148,95,75,46,89,70,-2,16]);
    // One batched path per ink for the comic halftone screen.
    function dots(x0,x1,color,radius) {
      c.beginPath();
      for(let y=top,j=0;y<160;y+=5,j++){
        for(let x=x0+(j%2)*2.5;x<x1;x+=5){
          const r=radius(x,y);
          if(r<.28)continue;
          c.moveTo(x+r,y);c.arc(x,y,r,0,2*Math.PI);
        }
      }
      c.fillStyle=color;c.fill();
    }
    dots(185,365,'rgba(0,51,176,.29)',(x,y)=>1.1-(x-185)/240-y/200);
    dots(0,260,'rgba(10,11,22,.91)',(x,y)=>Math.max(
      2.15-Math.abs(x+y*.49-208)*.037,
      2.3-Math.abs(x-28)*.036-Math.abs(y-134)*.023));
    for(const [x,w,tx,ty] of [[-20,6,87,63],[-3,2,66,42],[17,5,75,33],
      [29,2,57,11],[81,2,102,12],[95,1,112,0],[251,4,221,28],[258,2,237,9],
      [284,2,257,16],[364,6,311,43],[378,3,321,41]]) {
      polygon('#060b1b',[x,top,x+w,top,tx,ty]);
    }
    for(const [y,w,tx,ty] of [[5,5,74,73],[16,2,51,58],[33,4,42,70],[54,2,35,81],[80,4,39,99]]) {
      polygon('#100e0c',[-1,y,-1,y+w,tx,ty]);
    }
    polygon('#09132c',[361,12,361,20,317,64]);
    polygon('#09132c',[361,26,361,29,329,60]);
    c.restore();

    if(!atlas) {
      ribbon(14,60,323,86,gold);
      c.save();
      c.translate(180,105);c.transform(1,0,-.16,1,0,0);
      c.font='bold 31px sans-serif';
      const left='安全驾驶.车',right='警示录',start=-c.measureText(left+'祸'+right).width/2;
      label(left,start,0,31,ink);
      label('祸',start+c.measureText(left).width,0,31,'#ed1010');
      label(right,start+c.measureText(left+'祸').width,0,31,ink);
      c.restore();
      return;
    }
    // Follow the original ink and ribbon silhouette in 600px atlas coordinates.
    c.save();c.translate(0,38);c.scale(.6,.6);
    path([13,160,78,118,70,114,74,102,56,102,77,36,115,34,115,26,166,23,
      164,31,196,29,204,40,222,25,279,21,297,41,304,24,328,22,331,17,
      358,16,356,21,414,17,473,12,470,18,477,18,479,10,515,7,513,17,
      531,17,518,81,556,79,549,119,599,117,575,213,52,250,87,156]);
    c.clip();
    c.drawImage(atlas,0,0,600,251,0,0,600,251);
    // Add red only over the ink of 祸. The yellow ribbon already has full red.
    // Keep the shared splash atlas untouched and avoid reading pixels on device.
    c.globalCompositeOperation='lighter';
    if(c.globalCompositeOperation==='lighter') {
      polygon('#ed0000',[183,145,273,140,270,173,272,176,263,230,177,235,177,192,183,176]);
    }
    c.restore();
  }
  function coverSettings(inGarage=false) {
    ribbon(148,1,40,30,'#08090c');
    c.save();
    c.translate(168,16);
    for(let i=0;i<8;i++) {
      c.rotate(Math.PI/4);
      box(-2.1,-10.5,4.2,4.5,white);
    }
    dot(0,0,8.4,white);
    dot(0,0,4,'#08090c');
    c.restore();
    area('settings',144,-3,48,40,()=>go(inGarage?'garageSettings':'settings'));
  }
  function cover() {
    coverArt();
    header();
    coverSettings();
    meter(188);
    [['checkin','签到',d.signed!==d.day],['tasks','任务',d.done.some((v,i)=>v&&!d.claimed[i])],['board','拒保榜',api().loadSnapshot?!!snapshot?.previous&&api().rankStatus().paid!==snapshot.previous.week:d.payout&&!d.payout.paid]].forEach(([id,text,on],i)=>{
      const y=243+49*i;
      box(290,y,58,43,'rgba(8,12,23,.94)');
      box(290,y,3,43,i===2?gold:blue);
      label(text,320,y+22,15,i===2?gold:white,'center',50,true);
      if (on) dot(345,y+4,5,'#ff3131');
      area(id,290,y,58,43,()=>id==='board'?board(3):go(id));
    });
    scene(h-187);
    const y=h-207;
    ribbon(14,y,332,41,ink,true);
    label('沿江路 · '+stage().name,26,y+21,17,white,'left',182,true);
    btn('stages',mode()+'  〉',222,y,124,41,()=>go('stage'),blue,15);
    area('select-stage',12,y,202,41,()=>go('stage'));
    box(12,y+53,336,76,'#171e2f');
    coach(y+129,87);
    ribbon(93,y+62,76,22,gold);label('冧SIR',105,y+74,15,dark,'left',65,true);
    label(d.double?'出车啦，双倍修车币已批！':'阿伟，睇路啊！',94,y+106,18,white,'left',161,true);
    btn('lesson','驾驶教学',260,y+68,79,43,()=>go('tutorial'),ink,14);
    btn('open-garage','车库改装',14,bottom,122,54,()=>openGarage(),white,20);
    btn('launch','立即发车  》',148,bottom,198,54,launch,gold,25);
  }
  function stages() {
    header('选择起点');scene(h-385);
    STAGES.forEach((st,i)=>{
      const x=12+171*(i%2),y=h-383+119*Math.floor(i/2);
      const chosen=i===ui.stageIdx;
      box(x,y,165,112,chosen?gold:white);
      if(atlas)c.drawImage(atlas,(i%2)*308+2,1552+Math.floor(i/2)*199+2,286,131,x+2,y+2,161,80);
      label(st.name,x+82,y+97,16,dark,'center',155,true);
      area('stage-'+i,x,y,165,112,()=>{ui.stageIdx=i;window.game.resetStageState(st.s0,st.d0,st.cruise);});
    });
    ['crash','safe'].forEach((m,i)=>btn('mode-'+m,modes[i],14+i*171,h-137,160,49,()=>{ui.mode=m;},ui.mode===m?blue:ink,18));
    btn('confirm-stage','确认起点  》',14,bottom,332,54,back,gold,24);
  }
  function tutorial() {
    header('驾驶教学');scene(h-329);coach(h-321,112);
    ribbon(107,h-377,236,45,blue,true);
    label('第一节 · 基础操作',123,h-354,21,white,'left',210,true);
    [['按住','单指按住','加速'],['←   →','左右滑动','转向'],['双指','双指按住','刹车']].forEach(([icon,op,a],i)=>{
      const y=h-280+76*i;label(icon,65,y,21,gold,'center',90,true);
      label('/   '+op,125,y,21,white,'left',130,true);label(a,262,y,26,gold,'left',75,true);
      box(21,y+36,318,1,'#556079');
    });
    btn('start-tutorial','开始驾驶  》',14,bottom,332,54,launch,gold,24);
  }
  function settings(paused,inGarage=false) {
    const done=()=>go(paused?'playing':inGarage?'garage':'cover');
    header(paused?'已暂停':'驾驶设置',done);
    scene(h-335);
    label(stage().name+' · '+mode(),21,h-321,21,white,'left',306,true);
    [['mute','游戏声音'],['noSub','教练字幕'],['noBuzz','碰撞震动'],['diag','性能监测']].forEach(([key,name],i)=>{
      const y=h-295+i*47,on=key==='diag'?ui.diagOpen:!d[key];
      box(15,y,330,43,'#171f32');label(name,34,y+22,16);
      box(272,y+10,53,23,on?blue:'#46516a');dot(on?313:284,y+21.5,9,white);
      area(key,15,y,330,43,()=>{
        if(key==='diag') ui.diagOpen=!ui.diagOpen;
        else {d[key]=!d[key];g.saveDriver(d);if(key==='mute')window.game.sound?.setMuted(d.mute);}
      });
    });
    if (paused) {
      btn('resume','继续驾驶  》',14,h-103,332,48,()=>go('playing'),gold,23);
      btn('restart','重新开始',14,h-45,159,42,()=>{g.clearTrialVehicle();launch();});
      btn('home','返回首页',185,h-45,161,42,home);
    } else btn('done',inGarage?'返回车库':'返回首页',14,bottom,332,54,done,gold,22);
  }

  function daily() {
    header('每日委托');scene(h-338);coach(h-344,Math.min(194,h-440));
    ribbon(122,h-398,212,44,gold);label('今日工单   '+d.claimed.filter(Boolean).length+' / 2',139,h-375,20,dark,'left',182,true);
    DAILY.forEach(([name,amount],i)=>{
      const y=h-325+i*121;
      paper(y,108);
      label(name,34,y+31,22,dark,'left',182,true);
      label('+'+amount+' 币',316,y+31,18,blue,'right',97,true);
      box(35,y+75,149,7,d.done[i]?blue:'#cdc7b9');
      label(d.done[i]?'1 / 1':'0 / 1',36,y+61,12,ink);
      btn('task-'+i,d.claimed[i]?'已归档':d.done[i]?'领取':'前往',208,y+53,112,40,()=>{
        if(!d.done[i]) return drive();
        if(!d.claimed[i]) collect(i);
      },d.claimed[i]?ink:d.done[i]?gold:blue);
    });
    btn('task-play','立即发车  》',14,bottom,332,54,drive,gold,23);
  }
  function collect(key) {
    const n=claim(g,key);
    if(n!==null) toast(n?'改装币  +'+num(n):'试驾券 +1');
  }
  function checkin() {
    header('每日签到');scene(h-365);
    const done=d.signed===d.day;
    label('连续签到 '+d.streak+' 天',16,h-344,21,white,'left',180,true);
    label('第七天领试驾券',341,h-344,13,gold,'right');
    CHECKIN.forEach((n,i)=>{
      const x=12+85*(i%4),y=h-313+104*Math.floor(i/4),w=i===6?166:80;
      const active=!done&&i===d.streak,fg=active?ink:white;
      box(x,y,w,97,active?gold:i===6?blue:'#1a2336');
      label('第 '+(i+1)+' 天',x+w/2,y+18,12,fg,'center');
      label(i<d.streak?'已领取':n?'¥':'试驾券',x+w/2,y+49,19,fg,'center',72,true);
      label(n||'任选车型 ×1',x+w/2,y+78,16,active?ink:gold,'center',130,true);
    });
    label(done?'今日已签收，明天再来。':'今日到场，保险公司表示遗憾。',180,h-86,14,gold,'center');
    btn('sign',done?'返回首页':'领取奖励  》',14,bottom,332,54,()=>done?back():collect('checkin'),gold,23);
  }
  function openLicence() {
    go('licence');
    const service=api(), token=++version;
    if(!service.loadSnapshot)return;
    const p=player();
    if(!p.connected||p.unsaved)service.syncDriver?.().catch(()=>{});
    loading=true;
    service.loadSnapshot().then(result=>{
      if(token!==version)return;
      snapshot=result;offline=!!result.stale;
    }).catch(()=>{if(token===version){offline=true;snapshot=null;}})
      .finally(()=>{
        if(token!==version)return;
        refreshAfter=offline?Date.now()+60000:service.rankStatus().expires;
        loading=false;ui.dirty=true;
      });
  }
  function licence() {
    const y=h-501,p=player(),live=!!api().loadSnapshot,status=api().rankStatus?.()||{};
    scene(y-6);header('我的驾照');
    box(13,y,334,155,blue);
    box(13,y,4,155,gold);
    avatar(p.avatar,59,y+47,27);
    label(p.name||'沿江路车手',101,y+35,21,white,'left',145,true);
    label(d.titleUntil>d.day?'油门焊死':'沿江路学员',102,y+62,13);
    label('LV.'+p.level,329,y+44,27,gold,'right',74,true);
    label('累计出车 '+num(p.runs)+' 次',31,y+94,14);
    label(p.progress+' / 100 XP',329,y+94,14,white,'right');
    box(31,y+109,298,6,'#062e97');box(31,y+109,298*p.progress/100,6,gold);
    label('每局 +20 XP，距升级还差 '+p.toNext+' 局',31,y+135,12);
    label(!live?'本机存档':p.syncing?'同步中':p.unsaved?'本机待同步':p.connected?'已同步':'离线',329,y+135,12,gold,'right');

    const life=snapshot?.life?.mine,week=snapshot?.weekly?.mine,team=snapshot?.weekly?.group?.find(r=>r.me);
    const pending=live && (status.pending || status.life>(life?.score||0) || status.weekly>(week?.score||0));
    paper(y+167,129);
    label('我的拒保榜',29,y+190,17,dark,'left',110,true);
    label(!live?'本机练习组':loading?'查档中':offline?'离线快照':pending?'成绩待更新':'每 10 分钟更新',330,y+190,12,red,'right');
    box(27,y+207,306,1,ink);
    [['全服总榜',life,3],['本周全服',week,3],['30人周赛',team,1]].forEach(([title,row,kind],i)=>{
      const x=78+102*i;
      if(i)box(x-51,y+222,1,56,'#c9c2b4');
      label(title+'  ›',x,y+229,13,ink,'center');
      const n=live?row?.rank:i===2?practice(d.best).findIndex(r=>r.me)+1:0;
      label(n?'第 '+n+' 名':!live&&i!==2?'—':loading?'…':offline?'暂无数据':pending?'待更新':'未上榜',
        x,y+263,20,n?blue:'#695e50','center',90,true);
      area('rank-'+i,x-50,y+211,100,81,()=>{weeklyView=i===1;board(kind);});
    });
    const top=y+312,shared=p.shared,w=shared?206:332;
    const caption=shared?'更新微信头像昵称':'一键使用微信头像昵称';
    const rect={left:Math.round(14*sx),top:Math.round(safeTop+top*sy),width:Math.round(w*sx),height:Math.round(44*sy)};
    const busy=profile.busy||p.editing;
    const enabled=!busy && profile.place(rect,caption);
    box(14,top,w,44,enabled?'#08794f':'#23314b');
    label(busy?'正在同步…':enabled?caption:'微信授权暂不可用',14+w/2,top+22,16,white,'center',w-12);
    if(shared)btn('hide-profile','恢复匿名',234,top,112,44,()=>profile.hide(),ink,15);
    label('授权后，头像和昵称将显示在驾照和公开榜单。',180,y+380,12,gray,'center',324);
    label(shared?'恢复匿名后，榜单将在下次快照更新。':'保留匿名也能升级、上榜和领取奖励。',180,y+400,12,gray,'center',324);
    btn('tasks','查看任务',14,bottom,128,54,()=>go('tasks'),white,19);
    btn('board','查看拒保榜  》',156,bottom,190,54,()=>{weeklyView=false;board(3);},gold,21);
  }
  async function video(kind) {
    const offer={kind,run:d.run,day:d.day};
    const id=api().rewardedAdUnitId;
    if(!id || !wx.createRewardedVideoAd) return toast('激励视频暂未开放');
    waiting=true;
    try {
      if(!await watch(wx,id)) return toast('未完整播放，未发放奖励');
      const amount=reward(g,offer);
      if(amount===null) return toast('本次申请已失效');
      if(kind==='trial') tryVehicle();
      else toast(amount?'精神损失费 +'+num(amount):'下局修车币翻倍，排名按原额计算');
    } catch {toast('广告加载失败，请稍后再试');}
    finally {waiting=false;ui.dirty=true;}
  }
  function share(title) {
    if(!wx.shareAppMessage) return toast('请在微信内分享');
    try { wx.shareAppMessage({title,query:'board='+tab}); }
    catch { toast('暂时无法分享'); }
  }
  function settlement() {
    const s=ui.summary, r=window.game.replay, hasClip=r?.available;
    header('事故认定',home);
    const y=h-464,paid=d.bonusRun===d.run;
    scene(y+22);
    paper(y,279);
    label('交通事故赔偿通知书',32,y+24,20,dark,'left',218,true);
    label('编号  粤A-1994-'+String(d.run||1).padStart(3,'0')+'   /   沿江路中队',33,y+48,11,ink,'left',218);
    stamp(295,y+36,'全责');box(30,y+65,300,1,ink);
    label('核定赔付金额（游戏币）',34,y+85,13,ink);
    label(num(d.score),180,y+127,55,dark,'center',289,true);
    label('波及车辆 ×'+(s.autos||0)+'    /    空中转体 '+(s.tours||0)+' 圈',180,y+166,15,ink,'center',292);
    box(30,y+182,300,36,blue);
    label('保险已垫付',40,y+201,16,white,'left',114,true);
    label('+'+num((s.addedCoins??d.score)+(s.doubleCoins||0)),319,y+201,21,white,'right',155,true);
    label(s.doubleCoins?'含双倍修车币，排名按核定额计算':'经查，制动全程由冧SIR口头完成。',180,y+235,12,ink,'center');
    const p=player();
    label('连撞 ×'+(s.maxMult||1)+'   ·   余额 '+num(g.coins)+'   ·   '+(p.progress?'LV.'+p.level+'  +20 XP':'升级至 LV.'+p.level+'  +20 XP'),180,y+257,13,ink,'center',299);
    btn('st-bonus',paid?'精神损失费已签收':d.score>1?'▷ 看广告领精神损失费  +'+num(Math.floor(d.score/2)):'本次无额外赔付',14,h-175,332,43,()=>{if(!paid&&d.score>1)video('settlement');},ink,16);
    const sync=hasClip&&window.__wxReplaySync?.();
    btn('st-replay',hasClip?'调取行车记录仪':'本局无碰撞录像',14,h-123,214,48,()=>hasClip?r.play():toast('暂无可调取的记录'),hasClip?blue:ink,18,sync?(sync.error?'待续传':'已传 '+sync.done+'/'+sync.total):'');
    btn('st-share',hasClip?'分享回放':'炫耀一下',240,h-123,106,48,()=>hasClip?window.__wxShareReplay?.():share('沿江路定损 '+num(d.score)+' 元，刹车仍属全新。'),white,16);
    btn('st-garage','进厂大修',14,bottom,126,54,()=>openGarage(),white,20);
    btn('st-retry','重返马路  》',152,bottom,194,54,launch,gold,23);
  }

  function preview(i) {
    ui.previewVehicleIdx=(i+VEHICLE_DEFS.length)%VEHICLE_DEFS.length;
    // Preview is visual only. Never arm a trial just by browsing a locked car.
    const v=VEHICLE_DEFS[ui.previewVehicleIdx];
    window.game.applyHeroBuild(buildVehicleRuntimeConfig({...g.state,selectedVehicleId:v.id}));
  }
  function tryVehicle() {
    if(claim(g,'ticket')===null) return toast('试驾券不足');
    g.setTrialVehicle(VEHICLE_DEFS[ui.previewVehicleIdx].id);
    drive();
  }
  // All garage tabs share the same camera crop and touch boundary.
  const deck=Math.round(h*.462);
  const garageLayout={screenWidth:W,screenHeight:H,header:safeTop+84*sy,
    deck:safeTop+deck*sy,bottom:safeTop+(deck+36)*sy};
  let panelScale=1;
  function plate(x,y,w,k,r,fill,stroke,lw=1){
    c.beginPath();c.moveTo(x+r,y);
    c.arcTo(x+w,y,x+w,y+k,r);c.arcTo(x+w,y+k,x,y+k,r);
    c.arcTo(x,y+k,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();
    c.fillStyle=fill;c.fill();
    if(stroke){ c.strokeStyle=stroke;c.lineWidth=lw;c.stroke(); }
  }
  function coin(x,y,s){
    c.save();c.translate(x,y);c.rotate(-.22);c.scale(s,s*.54);
    for(const dy of [9,4,-1]){
      dot(0,dy,10,gold);
      c.lineWidth=1.6;c.strokeStyle=dark;c.stroke();
    }
    c.restore();
  }
  function showroomHead(title,onBack){
    ribbon(12,1,114,30,'rgba(5,8,13,.94)');
    coin(28,15,1.05);label(num(g.coins),44,17,19,white,'left',75,true);
    coverSettings(true);
    btn('back','←',16,44,43,40,onBack,white,29);
    const w=title.length*32+63;
    ribbon(65,44,w,40,gold);
    label(title,78,65,31,dark,'left',w-44,true);
    for(let i=0;i<3;i++) ribbon(65+w-22+i*9,44,4,40,dark);
  }
  function carArrow(id,x,dir,i){
    const y=deck-36;
    plate(x-15,y-20,30,40,6,'rgba(6,9,16,.86)');
    c.beginPath();c.moveTo(x-dir*4,y-9);c.lineTo(x+dir*4,y);c.lineTo(x-dir*4,y+9);
    c.lineWidth=4;c.strokeStyle=white;c.stroke();
    area(id,x-20,y-23,40,46,()=>preview(i+dir));
  }
  function carThumb(v,i,chosen,y){
    const x=11+68.5*i;
    const bg=c.createLinearGradient(0,y,0,y+55);
    bg.addColorStop(0,chosen?'#3b485e':'#2b3343');bg.addColorStop(1,'#0d111d');
    plate(x,y,63,55,5,bg,chosen?gold:'#9aa6b7',chosen?3:1);
    c.save();c.translate(x+2,y+7);
    const poly=(color,...p)=>{
      c.beginPath();c.moveTo(p[0],p[1]);
      for(let j=2;j<p.length;j+=2)c.lineTo(p[j],p[j+1]);
      c.closePath();c.fillStyle=color;c.fill();
    };
    const paint=k=>'rgb('+v.paint.map(a=>Math.min(255,Math.round(255*Math.sqrt(a)*k))).join(',')+')';
    const body=c.createLinearGradient(0,19,0,34);
    body.addColorStop(0,paint(1.53));body.addColorStop(.39,paint(1.07));body.addColorStop(1,paint(.59));
    plate(1,32,57,4,2,'#05080f');
    poly(body,2,21,15,19,22,12,42,12,49,19,56,20,57,31,2,31);
    c.strokeStyle='#acb8bd';c.lineWidth=.8;c.stroke();
    poly('#172336',17,19,23,13,41,13,46,19);
    poly('#9cbdcf',18,19,23,13,31,13,24,19);
    poly('#617984',33,13,40,13,43,16,33,18);
    box(31,13,1.7,6,paint(1.35));
    box(3,21,52,1,'#ffffff94');box(1,27,56,2,'#090d16');
    box(2,23,4,2,cream);box(54,22,3,4,'#f02b0d');box(30,23,2,1,ink);
    if(v.id==='santana_coach'||v.id==='crown_taxi'){
      box(27,8,10,4,i===0?gold:white);box(29,9,6,2,ink);
      if(i===0)box(16,24,27,2,blue);
    }
    for(const a of [12,46]){
      dot(a,31,5.2,'#030509');dot(a,31,3.3,'#cfd4d9');dot(a,31,1.7,'#545b67');dot(a,31,.7,white);
    }
    c.restore();
    area('car-'+i,x,y,63,55,()=>preview(i));
  }
  function spec(y,name,value,ratio,shield){
    c.save();c.translate(31,y);
    c.lineWidth=1.8;c.strokeStyle=white;
    c.beginPath();
    if(shield){
      c.moveTo(0,-9);c.lineTo(8,-6);c.quadraticCurveTo(8,5,0,9);
      c.quadraticCurveTo(-8,5,-8,-6);c.closePath();
    }else{
      c.arc(0,0,8.5,0,Math.PI*2);
      c.moveTo(-8,-2);c.lineTo(8,-2);c.moveTo(0,-2);c.lineTo(0,8);
    }
    c.stroke();c.restore();
    label(name,50,y+1,16,white,'left',55,true);
    c.save();c.translate(106,y-6);c.transform(1,0,-.29,1,0,0);
    box(0,0,185,13,'#525b6c');box(0,0,185*Math.min(1,ratio),13,'#0759fa');c.restore();
    label(value,335,y+1,17,white,'right',51,true);
  }
  function vehiclePanel(v,idx,backTo,update){
    const owned=g.isVehicleOwned(v.id),active=g.selectedVehicleId===v.id;
    const cfg=buildVehicleRuntimeConfig({...g.state,selectedVehicleId:v.id});
    const shortage=Math.max(0,v.price-g.coins);
    const y=h-366;
    ribbon(18,y,324,36,'#080d16',true);
    for(let i=0;i<2;i++)ribbon(15+i*10,y,6,36,gold);
    label(v.name,49,y+19,26,white,'left',281,true);
    VEHICLE_DEFS.forEach((a,i)=>carThumb(a,i,i===idx,y+47));
    label(v.passiveName,14,y+123,21,white,'left',137,true);
    label(v.passiveDesc,345,y+124,12,'#cbd5e5','right',192);
    plate(11,y+138,338,61,5,'#080e1a','#b4bdcf');
    box(14,y+168,332,1,'#455063');
    const gain=Math.round((cfg.handlingMult-1)*100);
    spec(y+153,'耐久',cfg.maxHp,cfg.maxHp/(170+15*(cfg.upgrades.armor-1)),true);
    spec(y+183,'操控',(gain>0?'+':'')+gain+'%',(gain+6)/(24+4*(cfg.upgrades.engine-1)),false);
    if(!owned){
      coin(37,y+217,1.5);
      label(num(v.price),60,y+221,27,gold,'left',122,true);
      label('／',190,y+220,19,gray,'center');
      label(shortage?'还差':'余额充足',212,y+221,18,white,'left',106,true);
      if(shortage)label(num(shortage),339,y+221,22,'#fe534b','right',87,true);
    }else{
      label(active?'当前座驾':'已拥有',180,y+221,20,gold,'center',284,true);
    }
    const disabled=active || (!owned && shortage>0);
    btn('buy-car',active?'正在使用':owned?'选用车辆':'解锁车辆',15,h-122,330,44,
      ()=>{if(!disabled)update(g.buyOrSelectVehicle(v.id));},disabled?'#4b5260':blue,22);
    btn('trial',owned?'返回车库':'试驾一局  》',15,h-65,330,61,()=>backTo(owned?'upgrades':'trial'),gold,29);
  }
  function garage() {
    const t=ui.garageTab, idx=ui.previewVehicleIdx, v=VEHICLE_DEFS[idx];
    const coach=t==='upgrades' && g.getRuntimeConfig().vehicleId==='santana_coach';
    const closeUp=coach && !!window.game.inspectedCoachKit;
    function switchTo(name) {
      if(closeUp) window.game.inspectCoachKit?.(null,false);
      ui.garageTab=name;
      if(name==='vehicles') preview(idx);
      else if(name!=='trial') window.game.applyHeroBuild(g.getRuntimeConfig());
    }
    const titles={vehicles:'车辆展厅',trial:'单局试驾',upgrades:'汽修厂改装',skins:'外观装饰'};
    showroomHead(titles[t],()=>t==='upgrades'?home():switchTo(t==='trial'?'vehicles':'upgrades'));
    const fade=c.createLinearGradient(0,deck-10,0,deck+35);
    fade.addColorStop(0,'rgba(9,13,23,0)');fade.addColorStop(1,dark);
    box(0,deck-10,360,45,fade);box(0,deck+35,360,h-deck+safeBottom/sy,dark);
    if(t==='vehicles'){
      carArrow('prev-car',20,-1,idx);carArrow('next-car',340,1,idx);
      plate(140,deck+1,80,20,10,'#0a0c13','#eceff7');
      label(String(idx+1).padStart(2,'0')+' / '+String(VEHICLE_DEFS.length).padStart(2,'0'),180,deck+12,15,white,'center',74,true);
    }else if(coach && UPGRADE_DEFS[part].id==='armor'){
      const selected=window.game.inspectedCoachKit;
      [['armor','前杠'],['leftGuard','左侧'],['rightGuard','右侧'],['frontRim','前轮眉'],['rearRim','后轮眉'],[null,'整车']].forEach(([key,name],i)=>{
        const x=11+i*57;
        plate(x,deck-5,53,26,10,(selected||null)===key?blue:'rgba(7,12,21,.9)');
        label(name,x+26,deck+8,13,white,'center',49);
        area(key==='armor'?'kit-detail':'kit-'+(key||'full'),x,deck-9,53,34,()=>window.game.inspectCoachKit?.(key,!!key));
      });
    }else if(coach && g.getUpgradeInfo(UPGRADE_DEFS[part].id).lv>1){
      plate(63,deck-3,145,23,11,'rgba(7,12,21,.85)');
      label('左右拖动查看车辆',135,deck+9,12,white,'center');
      plate(214,deck-4,82,25,12,blue);
      label(closeUp?'返回整车':'改件特写',255,deck+9,13,white,'center');
      area('kit-detail',209,deck-9,92,34,()=>window.game.inspectCoachKit?.(UPGRADE_DEFS[part].id,!closeUp));
    }else{
      plate(107,deck,146,20,10,'rgba(7,12,21,.85)');
      label('左右拖动查看车辆',180,deck+10,12,white,'center');
    }
    panelScale=(h-deck-25)/(t==='vehicles'?366:342);
    c.save();c.translate(0,h*(1-panelScale));c.scale(1,panelScale);
    function update(result) {
      if (!result.ok) return toast('改装币不足，先出车挣点维修费');
      window.game.applyHeroBuild(g.getRuntimeConfig());
      window.game.spawnGarageUpgradeSparks?.();
      if (coach && result.partId) {
        // Retain the selected side or wheel and any drag angle during a swap.
        if(result.partId!=='armor'||!closeUp)window.game.inspectCoachKit?.(result.partId,closeUp);
        toast(COACH_KIT_NAMES[result.partId][result.newLv-1]+'已装车');
      } else toast('已装车');
    }
    if(t==='upgrades') {
      label(g.getRuntimeConfig().vehicleName,20,h-319,20,white,'left',214,true);
      btn('garage-launch','发车  》',237,h-341,108,38,launch,blue,16);
      UPGRADE_DEFS.forEach((def,i)=>{
        const a=g.getUpgradeInfo(def.id),y=h-292+i*42;
        box(14,y,332,38,part===i?blue:'#1c2639');
        label(def.name,28,y+20,16,white,'left',98,true);
        label('Lv. '+a.lv,coach?103:166,y+20,13);
        if(coach)label(COACH_KIT_NAMES[def.id][a.lv-1],151,y+20,13,part===i?white:gray,'left',96);
        label(a.maxed?'已满级':'¥ '+num(a.cost),329,y+20,17,gold,'right',93,true);
        area('part-'+i,14,y,332,38,()=>{
          part=i;
          if(coach)window.game.inspectCoachKit?.(def.id,closeUp && (a.lv>1||def.id==='armor'));
        });
      });
      const sel=UPGRADE_DEFS[part],a=g.getUpgradeInfo(sel.id);
      label(sel.shortDesc,20,h-106,14,gold);
      const action=coach?'换装'+COACH_KIT_NAMES[sel.id][a.lv]:'升级'+sel.name;
      btn('upgrade',a.maxed?'已满级':action+'   −'+num(a.cost),14,h-88,332,42,()=>{if(!a.maxed)update(g.upgradePart(sel.id));},gold,19);
      btn('vehicles','车辆展厅',14,h-37,158,35,()=>switchTo('vehicles'));
      btn('skins','外观装饰',187,h-37,159,35,()=>switchTo('skins'));
    } else if(t==='vehicles') {
      vehiclePanel(v,idx,switchTo,update);
    } else if(t==='trial') {
      paper(h-337,203);stamp(293,h-300,'限一局');
      label('试驾券',36,h-300,29,ink,'left',166,true);
      label(v.name,36,h-249,20,blue,'left',282,true);
      ['发车时使用，结束或放弃后归还','现有试驾券 ×'+(d.tickets||0)].forEach((s,i)=>label(s,36,h-199+i*30,15,ink));
      btn('confirm-trial',d.tickets?'用券试驾一局':'▷ 看广告试驾一局',14,h-112,332,54,()=>d.tickets?tryVehicle():video('trial'),gold,21);
      btn('cancel-trial','暂不试驾',14,h-45,332,42,()=>switchTo('vehicles'));
    } else {
      const slot=(332+9)/COSMETIC_DEFS.length;
      COSMETIC_DEFS.forEach((v,i)=>btn('cos-'+i,v.name,14+i*slot,h-327,slot-9,69,()=>{skin=i;},skin===i?gold:ink,15));
      const item=COSMETIC_DEFS[skin],equipped=g.state.equippedCosmeticId===item.id;
      label(item.name,180,h-211,23,white,'center',310,true);
      label(item.desc,180,h-169,15,gray,'center');
      btn('buy-skin',equipped?'卸下装饰':g.isCosmeticOwned(item.id)?'立即装车':'解锁装饰  '+num(item.price),14,h-114,332,56,()=>update(g.buyOrToggleCosmetic(item.id)),gold,22);
      btn('return-garage','返回车库',14,h-44,332,42,()=>switchTo('upgrades'));
    }
    c.restore();panelScale=1;
  }

  // Friends and districts require an authorized data provider. Never fabricate
  // identities or expose a WeChat friend's private data to the main domain.
  function board(i) {
    go('board');tab=i;page=0;data=null;offline=false;loading=false;
    const token=++version;
    const service=api();
    const week=driver(g).week;
    if(i!==0 && service.loadSnapshot) {
      loading=true;
      service.loadSnapshot().then(result=>{
        if(token!==version)return;
        snapshot=result;
        const w=result.weekly;
        data=i===3?(weeklyView?w:result.life)?.top:i===1?w?.group:w?.districts;
        offline=!!result.stale;
      }).catch(()=>{if(token===version){offline=true;snapshot=null;}})
        .finally(()=>{
          if(token!==version)return;
          refreshAfter=offline?Date.now()+60000:service.rankStatus().expires;
          loading=false;ui.dirty=true;
        });
      return;
    }
    if(i===1 || i===3 || !service.loadBoard)return;
    loading=true;
    Promise.resolve().then(()=>service.loadBoard({kind:i===2?'districts':'friends',week}))
      .then(rows=>{
        if(token!==version || week!==d.week || !Array.isArray(rows))return;
        data=rows.filter(r=>r && Number.isFinite(r.score) && r.score>=0 && typeof r.name==='string'
          && (i!==2||DISTRICTS.includes(r.name.replace(/区$/,'')))).sort((a,b)=>b.score-a.score);
      }).catch(()=>{if(token===version)toast('暂时无法调取名单');})
      .finally(()=>{if(token===version){loading=false;ui.dirty=true;}});
  }
  function districts() {
    header('选择参赛区',()=>board(2));scene(h-440);paper(h-419,337);
    label('本周代表哪个区？',29,h-387,20,ink,'left',281,true);
    label('自选赛区，每周锁定一次，不读取定位。',29,h-352,13,ink);
    DISTRICTS.forEach((name,i)=>{
      btn('area-'+i,name,33+101*(i%3),h-325+57*Math.floor(i/3),89,43,async()=>{
        waiting=true;
        try {
          await api().chooseArea(name);
          toast(name+'区已登记，下一版快照生效');
          board(2);
        } catch(err) {toast(err.code==='LOCKED'?'本周参赛区已锁定':'登记失败，请稍后再试');}
        finally {waiting=false;ui.dirty=true;}
      },blue);
    });
    btn('cancel-area','返回拒保榜',14,bottom,332,54,()=>board(2),gold,21);
  }
  async function weeklyClaim() {
    if(!api().claimWeek)return collect('weekly');
    if(!snapshot?.previous || waiting)return;
    waiting=true;
    try {
      const award=await api().claimWeek(snapshot.previous.week);
      const profile=driver(g);
      if(award.rank<=5)profile.titleUntil=profile.day+7;
      g.saveDriver(profile,award.amount);
      toast('周赛改装币 +'+num(award.amount));
    } catch(err){toast(err.code==='CLAIMED'?'本周奖励已签收':'周奖未确认，请稍后再试');}
    finally {waiting=false;ui.dirty=true;}
  }
  function ranking() {
    const cloud=tab!==0 && !!api().loadSnapshot;
    const status=api().rankStatus?.()||{};
    const current=tab===3&&!weeklyView?snapshot?.life:snapshot?.weekly;
    const rows=tab===1&&!cloud?practice(d.best):data||[];
    const mine=rows.findIndex(r=>r.me);
    const self=mine>=0?rows[mine]:tab===3&&!loading?current?.mine:null;
    const rank=self?.rank||(mine+1);
    const pages=Math.max(1,Math.ceil(rows.length/5));
    page=Math.min(page,pages-1);
    const gap=mine>0?rows[mine-1].score-rows[mine].score:self?.gap||0;
    const stamp=current?.time?new Date(current.time+8*3600000).toISOString().slice(5,16).replace('T',' '):'';
    const saved=tab===3&&!weeklyView?status.life:status.weekly;
    const updating=cloud && (status.pending || ((saved||0)>(current?.mine?.score||0)));
    box(0,-safeTop/sy,360,h+(safeTop+safeBottom)/sy,dark);
    if(atlas)c.drawImage(atlas,0,952,600,300,0,-12,360,180);
    header('保险公司拒保榜');
    btn('rules','榜规',146,1,62,30,()=>go('rules'),ink,13);
    ribbon(15,93,190,24,ink);
    label('广州 · 沿江路    游戏模拟',26,106,13,white,'left',175,true);
    if(tab===3)btn('scope',weeklyView?'切至历史总榜':'切至本周榜',221,93,124,34,()=>{weeklyView=!weeklyView;board(3);},blue,14);
    if(tab===2 && cloud)btn('choose-area',status.area?status.area+'区 · 已锁定':'选择参赛区',221,93,124,34,()=>status.area?toast('每周一可重新选择'):go('districts'),blue,14);
    [3,0,1,2].forEach((i,j)=>btn('tab-'+i,tabs[i],12+j*86,140,78,40,()=>board(i),tab===i?gold:ink,15));
    paper(190,h-321);
    label(['本周好友',cloud?'本周小组 · '+rows.length+'/30':'本机练习组 · AI 陪练','本周全区合计',weeklyView?'本周最高 · 前100':'历史最高 · 前100'][tab],27,210,13,ink,'left',145);
    label(cloud?(loading?'调取快照中':(offline?'离线 ':'快照 ')+stamp):'单局最高赔付 / 元',332,210,12,offline?red:ink,'right',153);
    box(24,226,312,1,ink);
    const step=(h-401)/5;
    if(!rows.length) {
      const cy=226+step*2.5;
      if(atlas)c.drawImage(atlas,400,1402,200,150,136,cy-89,88,66);
      const empty=['暂无可查好友记录','尚未进入本周小组','各区理赔单尚未汇总','暂无全服赔付记录'];
      label(loading?'正在调取档案…':offline?'快照暂不可用':updating?'等待下次快照':empty[tab],180,cy+6,18,ink,'center',290,true);
      label(cloud?'每 10 分钟检查更新 · 只计单局核赔额':'冧SIR：难得，今日全员守法。',180,cy+37,13,ink,'center');
      if(!loading)btn('invite',offline?'重新连接':tab===0?'邀请好友':'立即发车',108,cy+58,144,39,
        offline?()=>board(tab):tab===0?()=>share('沿江路理赔科缺一位证人，来看看谁先被拒保？'):drive,blue,16);
    }
    const local=player();
    rows.slice(page*5,page*5+5).forEach((r,i)=>{
      const y=228+step*i,n=page*5+i+1,mid=y+step/2,fg=r.me?white:ink;
      box(24,y,312,step-2,r.me?blue:cream);
      box(27,mid-14,27,27,n===1?gold:n===2?'#c0c8d0':n===3?'#e39b6a':'#e2dacc');
      label(String(n).padStart(2,'0'),40,mid,16,dark,'center',25,true);
      const isDriver=cloud&&tab!==2,who=isDriver&&r.me&&local.name?local:r;
      const id=r.me?3:(n-1)%6;
      if(isDriver)avatar(who.avatar,79,mid,14,r.me?'我':who.name?.startsWith('车手 ')?who.name.slice(-2):Array.from(who.name||'粤')[0]);
      else if(atlas)c.drawImage(atlas,id%3*200,1252+Math.floor(id/3)*150,200,150,60,mid-16,42,32);
      label(r.me&&tab!==2?'我 · '+who.name:who.name,103,mid-8,15,fg,'left',113);
      const line2=(r.me && d.titleUntil>d.day?'油门焊死':r.title)||(tab===2?'全区核赔':'沿江路学员');
      label((isDriver?'LV.'+(who.level||1)+'  ·  ':'')+line2,103,mid+10,11,r.me?white:'#5d554a','left',116);
      label(num(r.score),325,mid,19,r.me?gold:n===1?red:ink,'right',103,true);
      box(25,y+step-1,310,1,'#b4aa99');
    });
    const line=h-153;
    if(pages>1) {
      btn('prev-page','‹',28,line-15,34,32,()=>{page=(page+pages-1)%pages;},ink,21);
      label((page+1)+' / '+pages,93,line+1,12,dark,'center');
      btn('next-page','›',125,line-15,34,32,()=>{page=(page+1)%pages;},ink,21);
    } else label('冧SIR：一脚油门，三人加班。',25,line,11,ink,'left',173);
    btn('board-more',tab===1?'周赛结算  〉':tab===2?'为本区助威':'向榜首下战书',204,line-15,122,32,()=>tab===1?go('weekly'):share(tab===2?'广州哪个区最费保险？来沿江路见分晓！':'沿江路榜首请留步，保险公司有异议！'),blue,13);
    box(10,h-121,340,54,'#192236');
    const prefix=tab===2?'本区 ':tab===3&&!weeklyView?'历史 ':'本周 ';
    const value=self?.score??(cloud?0:d.best);
    label(loading?'查档中':rank?'第 '+rank+' 名':'未上榜',22,h-94,19,gold,'left',78,true);
    label(prefix+num(value)+' 元',109,h-104,14,white,'left',142);
    const tip=offline?'当前离线':updating?(status.pending?'已存本机 · 待上传':num(saved)+' 元已存 · 待更新'):!rank?(tab===2&&!status.area?'选择参赛区':'等待首笔核赔'):
      rank===1?'已居榜首，请保持':gap?'距上名差 '+num(gap)+' 元':'同额，按达成时间排序';
    label(tip,109,h-84,11,gold,'left',145);
    label('炫耀一下',338,h-94,14,gold,'right',80,true);
    area('my-rank',12,h-121,237,54,()=>{if(mine>=0)page=Math.floor(mine/5);else if(rank)toast('第 '+rank+' 名，榜单展示前 100 名');});
    area('boast',251,h-121,97,54,()=>share(value?'沿江路'+prefix.trim()+'核赔 '+num(value)+' 元，保险公司已读不回。':'沿江路今日开庭，谁来当证人？'));
    const used=d.doubleDay===d.day;
    btn('video-double',d.double?'翻倍已生效':used?'今日已领取':'▷ 看广告冲榜',14,bottom,158,54,()=>{if(!used&&!d.double)video('double');},blue,17,used&&!d.double?'明日再来':'下局修车币 ×2');
    btn('rush','立即冲榜  》',184,bottom,162,54,drive,gold,21);
  }
  function rules(weekly) {
    header(weekly?'周赛结算':'拒保榜规',()=>go('board'));scene(h-420);paper(h-421,343);
    const live=!!api().loadSnapshot;
    const p=live?(snapshot?.previous?{...snapshot.previous,paid:api().rankStatus().paid===snapshot.previous.week}:null):d.payout;
    const lines=weekly?[
      live?'云端周赛 · 每周一零点结算':'本机练习组 · 每周一零点结算',
      p?'上期参赛核赔  '+num(p.best)+' 元':'尚无已结束的参赛记录',
      p?'第 '+p.rank+' 名   '+zone(p.rank)[0]:'先完成一次有赔付的碰撞挑战',
      p?'改装币 +'+zone(p.rank)[1]:'本周最高  '+num(live?snapshot?.weekly?.mine?.score:d.best)+' 元',
      '前五名获「油门焊死」称号七天',
      '仅计算原始核赔额，广告不加分'
    ]:[
      '以单局核赔额排名，同分先到优先',
      '北京时间周一 00:00 结算',
      live?'每组最多 30 人 · 快照每 10 分钟检查':'本机周赛  1 位玩家 + 29 位陪练',
      '晋级  1–5 名   +2,000 币及称号',
      '保级  6–25 名  +800 币',
      '降级  26–30 名  +300 币',
      '各区合计每位车手的本周最高额',
      '广告只翻倍修车币，不增加排名'
    ];
    lines.forEach((s,i)=>label(s,33,h-390+i*(weekly?54:39),i?15:18,i===0?blue:ink,'left',292,!i));
    btn('weekly-action',weekly&&p&&!p.paid?'领取周奖  》':'返回拒保榜',14,bottom,332,54,()=>weekly&&p&&!p.paid?weeklyClaim():go('board'),gold,21);
  }
  const screens={cover,stage:stages,tutorial,settings:()=>settings(false),garageSettings:()=>settings(false,true),paused:()=>settings(true),garage,
    tasks:daily,checkin,licence,settlement,districts,board:ranking,rules:()=>rules(false),weekly:()=>rules(true)};
  function draw() {
    g=window.game.garage;
    if(ui.screen!=='licence'||ui.progress!=null)profile.remove();
    const previous=g.state.driver.week;
    // Import only the current week's real local best on an existing save.
    if (previous==null && window.game.score?.top?.length) {
      const profile=driver(g);
      for (const rec of window.game.score.top) {
        if(Number.isFinite(rec.t) && Number.isFinite(rec.s) && period(rec.t).week===profile.week)
          profile.best=Math.max(profile.best,rec.s);
      }
      g.saveDriver(profile);
    }
    d=driver(g);
    if(previous!==d.week && ['rules','board','weekly','districts'].includes(ui.screen))board(tab);
    else if(ui.screen==='licence' && api().loadSnapshot && !loading && (previous!==d.week || Date.now()>=refreshAfter))openLicence();
    else if(ui.screen==='board'&&tab!==0&&api().loadSnapshot&&!loading&&Date.now()>=refreshAfter)board(tab);
    c.save();
    c.translate(0,safeTop);c.scale(sx,sy);
    if(ui.progress!=null) {
      box(0,-safeTop/sy,360,h+(safeTop+safeBottom)/sy,dark);
      if(atlas)c.drawImage(atlas,0,0,600,952,0,0,360,h-72);
      label('正在加载沿江路',18,h-50,16,white,'left',222,true);
      label(Math.round(ui.progress*100)+'%',343,h-50,23,gold,'right',101,true);
      box(18,h-28,324,7,'#334059');box(18,h-28,324*ui.progress,7,gold);
      label('游戏模拟，请遵守交通规则',180,h-7,11,white,'center');
    } else screens[ui.screen]();
    c.restore();
  }
  function record(summary) {
    const garage=window.game.garage;
    summary.doubleCoins=recordRound(garage,summary);
    const {week,best,score}=garage.state.driver;
    api().submit?.({week,best,score,combo:summary.maxMult||1})?.catch(()=>toast('成绩已存本机，稍后重试'));
  }
  return {draw,record,garageLayout,hideProfileButton:profile.remove};
}
