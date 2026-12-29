// The native control lives above the WebGL canvas. Its rectangle is in window
// pixels, not framebuffer pixels. Never leave it active on another screen.
export function profileControl(wx,service,ui,toast) {
  let button,caption,busy=false,hidden=false;
  const active=()=>!hidden && ui.screen==='licence' && ui.progress==null && !window.game?.replay?.viewer;
  function remove() {
    const old=button;
    button=null;
    try {old?.hide();} catch {}
    try {old?.destroy();} catch {}
  }
  wx.onHide?.(()=>{hidden=true;remove();});
  wx.onShow?.(()=>{hidden=false;ui.dirty=true;});
  const request=(method,options={})=>new Promise((resolve,reject)=>
    wx[method]({...options,success:resolve,fail:reject}));
  async function update(result) {
    if(busy || !active())return;
    const hide=result===null;
    if(!hide && !result?.cloudID && !result?.userInfo) {
      toast('未使用微信资料，仍可正常游戏');
      return;
    }
    busy=true;remove();ui.dirty=true;
    try {
      let id=result?.cloudID;
      // Some base libraries return only userInfo on the tap. Now that the
      // player has authorized, request a short-lived proof for the server.
      if(!hide && !id) {
        if(wx.login)await request('login',{timeout:8000});
        if(!active())return;
        if(wx.getUserInfo)id=(await request('getUserInfo',{withCredentials:true,lang:'zh_CN'}))?.cloudID;
        if(!id)return toast('微信未返回可验证的资料，请稍后重试');
      }
      if(!active())return;
      await service().setProfile(hide?null:id);
      if(active())toast(hide?'已恢复匿名，榜单下次更新生效':'微信资料已同步，榜单下次更新生效');
    } catch(err) {
      if(active())toast(err.code==='PROFILE'?'微信资料无效，请重新授权':'同步失败，原资料已保留');
    } finally {busy=false;ui.dirty=true;}
  }
  function place(rect,text) {
    if(!active() || busy || !service().setProfile || !wx.createUserInfoButton)return false;
    if(button && caption===text)return true;
    remove();
    try {
      const native=wx.createUserInfoButton({
        type:'text',text,lang:'zh_CN',withCredentials:false,
        style:{...rect,lineHeight:rect.height,backgroundColor:'#08794f',color:'#ffffff',
          fontSize:Math.round(rect.height*.38),textAlign:'center',borderRadius:4}
      });
      button=native;
      caption=text;
      native.onTap(res=>{if(button===native)return update(res);});
      native.show?.();
      return true;
    } catch {remove();return false;}
  }
  return {place,remove,hide:()=>update(null),get busy(){return busy;}};
}
