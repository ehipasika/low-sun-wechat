import './wx_adapter.js';
import './src/main.js';
import './wx_hud.js';
import { installRanks } from './src/rank_wx.js';
installRanks(wx);

import { installIncidentShare } from './src/incident_wx.js';
installIncidentShare(wx);
