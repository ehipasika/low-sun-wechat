import {period,licenceProgress} from './core/driver.js';
import {initCloud} from './wx_cloud.js';

const KEY='refusalRank.v1', TEN_MIN=600000;
export function installRanks(wx, host=window, clock=Date.now) {
  if (!wx?.cloud?.callFunction) return;
  const service=host.safeDriveServices ||= {};
  let state={};
  try {state=wx.getStorageSync(KEY)||{};} catch {}
  if (!state || typeof state!=='object' || Array.isArray(state))state={};
  let pending=Array.isArray(state.pending)?state.pending:[],writing,reading;
  const garage=host.game?.garage;
  // Keep this counter's key with the local run count, not in the discardable
  // leaderboard cache. It identifies a save, never a WeChat account.
  if(garage && !/^[a-f0-9]{16}$/.test(garage.state.driver.counter||'')) {
    const hex=()=>Math.floor(Math.random()*4294967296).toString(16).padStart(8,'0');
    garage.saveDriver({...garage.state.driver,counter:hex()+hex()});
  }
  const key=garage?.state.driver.counter;
  if(state.counter!==key){delete state.player;state.counter=key;}
  const meter=()=>garage?{meter:{key,runs:garage.state.runs}}:{};
  let syncing,connected=false,editing=false;
  const redraw=()=>host.__wxHudMarkDirty?.();
  function save() {
    try {wx.setStorageSync(KEY,{...state,pending});} catch {}
  }
  async function call(data) {
    initCloud(wx);
    const {result}=await wx.cloud.callFunction({name:'refusalRank',data});
    if(!result?.ok)throw Object.assign(Error('Rank unavailable'),{code:result?.code||'RETRY'});
    return result;
  }
  function remember(result) {
    if(result.player && garage) {
      const p=result.player,old=state.player;
      state.player={...(old && old.revision>p.revision?old:p),
        runs:Math.max(old?.runs||0,p.runs),seen:Math.max(old?.seen||0,p.seen)};
      connected=true;
      redraw();
    }
    if(result.week<state.week)return;
    const same=state.week===result.week;
    state.week=result.week;
    state.life=Math.max(state.life||0,result.life||0);
    state.weekly=Math.max(same?state.weekly||0:0,result.weekly||0);
    state.area=result.area || (same?state.area:'') || '';
  }
  function playerStatus() {
    const p=state.player;
    const extra=Math.max(0,garage.state.runs-(p?.seen||0));
    return {...p,...licenceProgress((p?.runs||0)+extra),connected,editing,
      unsaved:extra>0,syncing:!!syncing};
  }
  function syncDriver() {
    if(!garage)return Promise.resolve();
    if(syncing)return syncing;
    syncing=call({op:'driver',...meter()}).then(result=>{
      remember(result);save();
    }).catch(err=>{connected=false;throw err;})
      .finally(()=>{syncing=null;redraw();});
    return syncing;
  }
  async function setProfile(cloudID) {
    if(editing)throw Error('BUSY');
    editing=true;redraw();
    try {
      const result=await call({op:'profile',...meter(),...(cloudID===null?{hide:true}:{cloudID})});
      if(!result.player)throw Error('PROFILE');
      remember(result);save();
    } finally {editing=false;redraw();}
  }
  function flush() {
    if(writing)return writing;
    if(!pending.length)return Promise.resolve();
    writing=(async()=>{
      while(pending.length) {
        const next=pending[0];
        try {
          const result=await call({op:'submit',...next,...meter()});
          remember(result);
        } catch(err) {
          if(err.code!=='INVALID')throw err;
          pending=pending.filter(p=>p!==next);
          save();throw err;
        }
        // A newer record can replace the queued item while its request is in flight.
        pending=pending.filter(p=>p!==next);
        save();
      }
    })().finally(()=>{writing=null;});
    return writing;
  }
  function submit({week,score,combo=1}) {
    const confirmed=week===state.week?state.weekly||0:0;
    const old=pending.find(p=>p.week===week);
    if(Number.isSafeInteger(score) && score>Math.max(confirmed,old?.score||0)) {
      const current={week,score,combo};
      // Previous weeks can only improve the lifetime record. Retain at most
      // that one and the current week's best, even after long offline play.
      const prior=pending.filter(p=>p.week!==week).sort((a,b)=>b.score-a.score)[0];
      pending=prior&&prior.score>score?[prior,current]:[current];
      save();
    }
    if(pending.length)return flush();
    // A non-record game can still promote the driver. Batch other XP until
    // opening the licence, leaving the game or the next score upload.
    if(garage && playerStatus().level>licenceProgress(state.player?.runs||0).level)return syncDriver();
    return Promise.resolve();
  }
  function loadSnapshot() {
    const now=clock(), week=period(now).week;
    const cached=state.board?.week===week?state.board:null;
    if(cached && now>=state.fetched && now<state.expires) return Promise.resolve(cached);
    if(reading)return reading;
    reading=call({op:'snapshot'}).then(board=>{
      remember({week:board.week,life:board.life?.mine?.score,weekly:board.weekly?.mine?.score,area:board.weekly?.area});
      state.board=board;
      state.fetched=clock();
      state.expires=state.fetched+TEN_MIN-((board.serverTime-45000)%TEN_MIN);
      save();return board;
    }).catch(err=>{
      if(cached)return {...cached,stale:true};
      throw err;
    }).finally(()=>{reading=null;});
    return reading;
  }
  function status() {
    const current=state.week===period(clock()).week;
    return {pending:pending.length>0,area:current?state.area:'',life:state.life||0,weekly:current?state.weekly||0:0,
      paid:state.paid,expires:state.expires||0};
  }
  async function choose(area) {
    const result=await call({op:'district',area,...meter()});
    remember(result);save();return result.area;
  }
  async function award(week) {
    try{
      const grant=await call({op:'claim',week});
      state.paid=grant.week;
      save();return grant;
    }catch(err) {
      if(err.code==='CLAIMED'){state.paid=week;save();}
      throw err;
    }
  }
  Object.assign(service,{submit,loadSnapshot,rankStatus:status,chooseArea:choose,claimWeek:award});
  if(garage) {
    Object.assign(service,{playerStatus,syncDriver,setProfile});
    wx.onHide?.(()=>{if(playerStatus().unsaved && !writing)syncDriver().catch(()=>{});});
  }
  const retry=()=> (pending.length?flush():garage && (!connected || playerStatus().unsaved)?syncDriver():Promise.resolve()).catch(()=>{});
  wx.onShow?.(retry);
  wx.onNetworkStatusChange?.(s=>{
    if(s.isConnected)return retry();
    connected=false;redraw();
  });
  retry();
  return service;
}
