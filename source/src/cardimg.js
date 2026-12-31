(function (root) { const RB = root.RB = root.RB || {};
// RB.CardImg - in the Android app, card pictures are loaded from the app's own origin (/cardimg/<host>/<path>, served and
// cached by CardImageProxy.java), so WebGL may use them without CORS. Everywhere else URLs stay as they are.
const loc = root.location || {};
const android = loc.hostname === 'appassets.androidplatform.net';
RB.CardImg = {
  inApp: android || loc.protocol === 'app:',   // app: = desktop app, which adds the CORS headers itself
  url(u) { return android && u ? u.replace(/^https:\/\/(cmsassets\.rgpub\.io|wiki\.leagueoflegends\.com)\//i, loc.origin + '/cardimg/$1/') : u; },
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
