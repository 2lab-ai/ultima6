// Counts visits to the public site with Google Analytics 4. Any other host (a local server, a
// preview deploy, a copy of this public repository) sends nothing.
(() => {
  if (location.hostname !== 'ultima6.2lab.ai') return;
  const id = 'G-R7C8CHD45C';
  // An old link's key (?k=) is not sent: app.js takes it off the address only later.
  const page = new URL(location.href);
  page.searchParams.delete('k');
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); } // the tag reads Arguments objects, not arrays
  gtag('js', new Date());
  gtag('config', id, { page_location: page.href });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
})();
