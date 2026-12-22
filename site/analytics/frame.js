// Google Analytics 4 for the launcher, in the sandboxed frame embed.js makes. Everything it is
// told about the visit is written here: a fixed address and title, never the page's own address
// (its query can carry a name or a key), and the origin the visitor came from.
if (window.top !== window) {
  const id = 'G-R7C8CHD45C';
  // In an opaque origin reading document.cookie throws, and the tag then sends nothing, without a
  // word: here it reads as empty and keeps nothing.
  Object.defineProperty(document, 'cookie', { get: () => '', set() {} });
  window.dataLayer = [];
  const gtag = function () { window.dataLayer.push(arguments); }; // the tag reads Arguments objects
  gtag('consent', 'default', {
    ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied',
  });
  gtag('js', new Date());
  gtag('config', id, {
    page_location: 'https://ultima6.2lab.ai/',
    page_title: 'Ultima VI for Amiga | Unofficial Browser Launcher',
    page_referrer: /^https?:/.test(window.name) ? window.name : '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}
