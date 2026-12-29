// Local progression uses the garage save, not the replay or UI render cycle.
export const CHECKIN = [100,150,200,300,350,400,0];
export const DAILY = [['完成一局',500],['触发一次连撞',800]];
export const DISTRICTS = ['越秀','天河','荔湾','海珠','白云','黄埔','番禺','花都','南沙','从化','增城'];
export function licenceProgress(runs) {
  const xp=runs*20;
  return {runs,level:1+Math.floor(xp/100),progress:xp%100,toNext:5-runs%5};
}
export function period(now = Date.now()) {
  const day = Math.floor((now + 8*3600000) / 86400000);
  return {day, week: Math.floor((day+3)/7)}; // Mon 00:00 in Guangzhou
}

export function practice(best) {
  // Fixed opponents for the offline practice league. Ties go to the earlier entry.
  const rows = Array.from({length:29}, (_,i) => ({
    name: '陪练 ' + String(i+1).padStart(2,'0'), bot:true,
    title: ['油门焊死','路牙收藏家','普桑克星','刹车随缘'][i%4],
    score: 500 + 120*(28-i) + 35*(28-i)**2
  }));
  if (best>0) rows.push({name:'我', me:true, score:best, title:'沿江路学员'});
  return rows.sort((a,b)=>b.score-a.score);
}
export function zone(n) {
  if (!n) return ['尚未定级',0];
  return n<=5 ? ['晋级区 · 油门焊死',2000] : n<=25 ? ['保级区 · 继续观察',800] : ['降级区 · 遵纪守法好市民',300];
}

export function driver(garage, now = Date.now()) {
  const d=garage.state.driver, {day,week}=period(now);
  if (d.week===week && d.day===day) return d;
  if (d.week!==week) {
    if (d.best>0) {
      const rank=practice(d.best).findIndex(r=>r.me)+1;
      d.payout={week:d.week,rank,best:d.best,paid:false};
    }
    d.best=0;
    d.week=week;
  }
  d.day=day;
  d.done=[false,false];
  d.claimed=[false,false];
  if (d.signed!==day-1 || d.streak>=7) d.streak=0;
  garage.saveDriver(d);
  return d;
}

export function recordRound(g, s, now) {
  const d=driver(g,now);
  if (!g.state.runs || g.state.runs===d.run) return 0;
  d.run=g.state.runs;
  d.score=Math.max(0,Math.round(s.pts ?? s.total ?? 0));
  d.best=Math.max(d.score,d.best);
  d.done[0]=true;
  d.done[1] = d.done[1] || s.maxMult>=2;
  const extra=d.double ? Math.max(0,Math.round(s.addedCoins ?? d.score)) : 0;
  d.double=false;
  return garageCommit(g,d,extra);
}
function garageCommit(g,d,bonus) {
  g.saveDriver(d,bonus);
  return bonus;
}
export function claim(g, key, now) {
  const d=driver(g,now);
  if (key==='checkin' && d.signed!==d.day) {
    d.signed=d.day;
    const amount=CHECKIN[d.streak++];
    if (d.streak===7) d.tickets=(d.tickets||0)+1;
    return garageCommit(g,d,amount);
  }
  if ((key===0 || key===1) && d.done[key] && !d.claimed[key]) {
    d.claimed[key]=true;
    return garageCommit(g,d,DAILY[key][1]);
  }
  if (key==='weekly' && d.payout && !d.payout.paid) {
    d.payout.paid=true;
    if (d.payout.rank<=5) d.titleUntil=d.day+7;
    return garageCommit(g,d,zone(d.payout.rank)[1]);
  }
  if (key==='ticket' && d.tickets>0) {
    d.tickets--;
    return garageCommit(g,d,0);
  }
  return null;
}

// Called only after a completed rewarded video for this particular offer.
export function reward(g, offer, now) {
  const d=driver(g,now);
  if (offer.day!==d.day) return null;
  if (offer.kind==='double' && !d.double && d.doubleDay!==d.day) {
    d.doubleDay=d.day;
    d.double=true;
    return garageCommit(g,d,0);
  }
  if (offer.kind==='settlement' && offer.run===d.run && d.score>0 && d.bonusRun!==d.run) {
    d.bonusRun=d.run;
    return garageCommit(g,d,Math.floor(d.score/2));
  }
  if (offer.kind==='trial') {
    d.tickets=(d.tickets||0)+1;
    return garageCommit(g,d,0);
  }
  return null;
}

export function watch(wx, adUnitId) {
  if (!adUnitId || !wx.createRewardedVideoAd) return Promise.resolve(false);
  return new Promise(resolve=>{
    const ad=wx.createRewardedVideoAd({adUnitId});
    let settled=false;
    function finish(ok) {
      if (settled) return;
      settled=true;
      ad.offClose?.(close);
      ad.offError?.(fail);
      resolve(ok);
    }
    const close=r=>finish(r?.isEnded===true), fail=()=>finish(false);
    ad.onClose(close);
    ad.onError(fail);
    Promise.resolve().then(()=>ad.show()).catch(fail);
  });
}
