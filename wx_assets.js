export const ASSET_BASE_URL =
  'https://physical-panther-d2eojr0289c9ffe-1325542549.tcloudbaseapp.com/game-assets';

const CACHE_DIR_NAME = 'asset_cache_v1';

function createLimiter(maxConcurrent) {
  let active = 0;
  const queue = [];
  const next = () => {
    while (active < maxConcurrent && queue.length) {
      const { fn, resolve, reject } = queue.shift();
      active++;
      Promise.resolve().then(fn).then(
        (v) => { active--; next(); resolve(v); },
        (e) => { active--; next(); reject(e); }
      );
    }
  };
  return (fn) => new Promise((resolve, reject) => {
    queue.push({ fn, resolve, reject });
    next();
  });
}

export const runLimitedRequest = createLimiter(6);
const runLimitedDownload = createLimiter(4);

export function assetUrl(relPath) {
  const clean = String(relPath || '')
    .replace(/^\.?\//, '')
    .replace(/^\/+/, '');
  return `${ASSET_BASE_URL}/${clean}`;
}

export function resolveAudioSrc(relPath) {
  return assetUrl(relPath);
}

export function fetchJSON(relPath) {
  const url = assetUrl(relPath);
  return runLimitedRequest(() => new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      dataType: 'json',
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
        } else {
          reject(new Error(`HTTP ${res.statusCode} for ${relPath}`));
        }
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || `wx.request failed for ${relPath}`));
      }
    });
  }));
}

function cacheDirPath() {
  const root = wx.env && wx.env.USER_DATA_PATH;
  return root ? `${root}/${CACHE_DIR_NAME}` : '';
}

function cacheFilePath(relPath, version) {
  const dir = cacheDirPath();
  if (!dir) return '';
  const clean = String(relPath || '').replace(/^\.?\//, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const tag = version ? `${String(version).replace(/[^a-zA-Z0-9._-]/g, '_')}_` : '';
  return `${dir}/${tag}${clean}`;
}

function requestArrayBuffer(url, relPath) {
  return runLimitedRequest(() => new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      responseType: 'arraybuffer',
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data) {
          const buffer = res.data;
          resolve({
            buffer,
            fromCache: false,
            byteLength: buffer.byteLength || 0
          });
        } else {
          reject(new Error(`HTTP ${res.statusCode} for ${relPath}`));
        }
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || `wx.request buffer failed for ${relPath}`));
      }
    });
  }));
}

export async function fetchArrayBuffer(relPath, options = {}) {
  const { cache = true, version = '' } = options;
  const url = assetUrl(relPath);
  const fs = typeof wx.getFileSystemManager === 'function' ? wx.getFileSystemManager() : null;
  const localPath = cache && fs ? cacheFilePath(relPath, version) : '';

  if (localPath && fs) {
    try {
      fs.accessSync(localPath);
      const buffer = fs.readFileSync(localPath);
      if (buffer && buffer.byteLength > 0) {
        return {
          buffer,
          fromCache: true,
          byteLength: buffer.byteLength
        };
      }
    } catch (_) {
      // Cache miss; proceed to download.
    }

    try {
      const dir = cacheDirPath();
      try {
        fs.mkdirSync(dir, true);
      } catch (_) {
        // Directory may already exist.
      }

      const downloaded = await runLimitedDownload(() => new Promise((resolve, reject) => {
        wx.downloadFile({
          url,
          filePath: localPath,
          success(res) {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(res.filePath || localPath);
            } else {
              reject(new Error(`HTTP ${res.statusCode} for ${relPath}`));
            }
          },
          fail(err) {
            reject(new Error((err && err.errMsg) || `wx.downloadFile failed for ${relPath}`));
          }
        });
      }));

      const buffer = fs.readFileSync(downloaded);
      return {
        buffer,
        fromCache: false,
        byteLength: buffer.byteLength || 0
      };
    } catch (_) {
      // Fall back to direct memory download if file write or local quota fails.
    }
  }

  return requestArrayBuffer(url, relPath);
}

export async function fetchLocalFile(relPath, options = {}) {
  const { cache = true, version = 'v1' } = options;
  const url = assetUrl(relPath);
  const fs = typeof wx.getFileSystemManager === 'function' ? wx.getFileSystemManager() : null;
  const localPath = cache && fs ? cacheFilePath(relPath, version) : '';

  if (localPath && fs) {
    try {
      fs.accessSync(localPath);
      const st = fs.statSync(localPath);
      if (st && st.size > 0) return localPath;
    } catch (_) {}

    try {
      const dir = cacheDirPath();
      try { fs.mkdirSync(dir, true); } catch (_) {}
      const downloaded = await runLimitedDownload(() => new Promise((resolve, reject) => {
        wx.downloadFile({
          url,
          filePath: localPath,
          success(res) {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              resolve(res.filePath || localPath);
            } else {
              reject(new Error(`HTTP ${res.statusCode} for ${relPath}`));
            }
          },
          fail(err) {
            reject(new Error((err && err.errMsg) || `wx.downloadFile failed for ${relPath}`));
          }
        });
      }));
      if (downloaded) return downloaded;
    } catch (_) {}
  }

  return url;
}

export function clearAssetCache() {
  const fs = typeof wx.getFileSystemManager === 'function' ? wx.getFileSystemManager() : null;
  const dir = cacheDirPath();
  if (!fs || !dir) return;
  try {
    fs.rmdirSync(dir, true);
  } catch (_) {
    // Ignore when cache directory does not exist.
  }
}
