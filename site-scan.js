/* site-scan.js — builds the Site scan bookmarklet and console snippet on its
 * install page, from site-scan-snippet.js on this same site. A file of its
 * own rather than an inline script: the site's Content-Security-Policy runs
 * scripts from this origin only.
 */
(function () {
  var link = document.getElementById('scan-link');
  var code = document.getElementById('scan-code');
  var copy = document.getElementById('scan-copy');
  var own = document.currentScript || document.querySelector('script[src*="site-scan.js"]');
  var v = own && /[?&]v=([^&]*)/.exec(own.src || '');

  // Clicking it on this page would only run the scan here.
  link.addEventListener('click', function (e) { e.preventDefault(); });

  fetch('site-scan-snippet.js' + (v ? '?v=' + v[1] : ''), { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('answered ' + res.status);
      return res.text();
    })
    .then(function (src) {
      code.value = src;
      link.setAttribute('href', 'javascript:' + encodeURIComponent(src));
    }, function (err) {
      code.value = 'Could not load the scan code (' + err.message + '). Reload this page.';
    });

  copy.addEventListener('click', function () {
    code.select();
    var done = function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy the code'; }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code.value).then(done, function () { document.execCommand('copy'); done(); });
    else { document.execCommand('copy'); done(); }
  });
}());
