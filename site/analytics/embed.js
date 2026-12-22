// Counts a visit to the public site: loads analytics/index.html, the one page that runs Google's
// code, in a hidden frame. The sandbox leaves out allow-same-origin, so the frame's origin is
// opaque: what runs there cannot reach this page, the player's files or this site's storage.
// Any other host (a local server, a preview deploy, a copy of this public repository) and a page
// that is itself in a frame load nothing.
if (location.hostname === 'ultima6.2lab.ai' && window.top === window) {
  const frame = document.createElement('iframe');
  frame.sandbox = 'allow-scripts';
  // Out of sight, yet with a size: in a frame without one the tag takes the page there as scrolled
  // to its end, and reports a scroll on every visit.
  frame.width = 1;
  frame.height = 1;
  Object.assign(frame.style, { position: 'absolute', top: 0, visibility: 'hidden' });
  // All the frame is told: the origin the visitor came from, without the page there.
  frame.name = document.referrer ? new URL(document.referrer).origin : '';
  frame.src = './analytics/';
  document.body.append(frame);
}
