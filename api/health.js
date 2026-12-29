'use strict';

const { sendJson } = require('./_lib/http');
const { getStorageMode, checkBlob } = require('./_lib/store');
const { isUsingDefaultSecret } = require('./_lib/auth');

module.exports = async function handler(req, res) {
  const blobStatus = await checkBlob();
  sendJson(res, 200, {
    ok: true,
    blob: blobStatus,
    service: 'AstroGamesStudioCo Portal',
    timestamp: new Date().toISOString(),
    storageMode: getStorageMode(),
    usingDefaultSecret: isUsingDefaultSecret(),
    robloxCookieConfigured: Boolean(process.env.ROBLOX_COOKIE)
  });
};
