import './wx_adapter.js';
import './src/main.js';
import './wx_hud.js';

if (typeof wx.showShareMenu === 'function') {
  try {
    wx.showShareMenu({
      withShareTicket: false,
      menus: ['shareAppMessage', 'shareTimeline']
    });
  } catch (_) {}
}

if (typeof wx.onShareAppMessage === 'function') {
  wx.onShareAppMessage(() => ({
    title: '蝉与摩托车 — 夕阳海岸公路普桑驾驶与车祸警示录'
  }));
}
