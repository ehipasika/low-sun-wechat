const ENV='physical-panther-d2eojr0289c9ffe';
let initialized;
export function initCloud(wx) {
  if(initialized===wx.cloud)return;
  wx.cloud.init({env:ENV,traceUser:false});
  initialized=wx.cloud;
}
