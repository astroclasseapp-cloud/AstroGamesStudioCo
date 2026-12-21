'use strict';

const { sendJson } = require('./_lib/http');
const { getStorageMode } = require('./_lib/store');
const { isUsingDefaultSecret } = require('./_lib/auth');

module.exports = async function handler(req, res) {
  sendJson(res, 200, {
    ok: true,
    service: 'AstroGamesStudioCo Portal',
    timestamp: new Date().toISOString(),
    storageMode: getStorageMode(),
    usingDefaultSecret: isUsingDefaultSecret(),
    robloxCookieConfigured: Boolean(process.env.ROBLOX_COOKIE)
  });
};
