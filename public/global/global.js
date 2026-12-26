// Lights the half of the map where it is daytime now, and keeps the clocks.
(function () {
  var R = Math.PI / 180, NS = 'http://www.w3.org/2000/svg';
  var PINS = [['New York', 'America/New_York', 40.71, -74.01, 'flip far'], ['London', 'Europe/London', 51.51, -0.13, ''], ['Lagos', 'Africa/Lagos', 6.52, 3.38, ''], ['Johannesburg', 'Africa/Johannesburg', -26.2, 28.05, ''], ['Dubai', 'Asia/Dubai', 25.2, 55.27, ''], ['Sydney', 'Australia/Sydney', -33.87, 151.21, 'flip far']];
  function project(lat, lng) {
    var l = lng * R, p = lat * R, k = (1000 / (2 * Math.PI)) * 1.132, a = p * p, b = a * a;
    return [500 + k * l * (0.8707 - 0.131979 * a + b * (-0.013791 + b * (0.003971 * a - 0.001529 * b))), 250 - k * p * (1.007226 + a * (0.015085 + b * (-0.044475 + 0.028874 * a - 0.005916 * b)))];
  }
  function sun(now) {
    var g = (2 * Math.PI * ((now - Date.UTC(now.getUTCFullYear(), 0, 1)) / 864e5)) / 365.25;
    var d = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
    var e = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    return { lat: d / R, lng: 180 - (now.getUTCHours() * 60 + now.getUTCMinutes() + e) / 4 };
  }
  function path(s) {
    var d = (Math.abs(s.lat) < 0.3 ? 0.3 * (Math.sign(s.lat) || 1) : s.lat) * R, pts = [], i;
    for (i = -180; i <= 180; i += 3) pts.push(project(Math.atan(-Math.cos((i - s.lng) * R) / Math.tan(d)) / R, i));
    for (i = 180; i >= -180; i -= 6) pts.push(project(d > 0 ? 90 : -90, i));
    return 'M' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join('L') + 'Z';
  }
  var plane = document.querySelector('.plane'), svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1000 500'); svg.setAttribute('aria-hidden', 'true');
  function el(tag, attrs, into) { var n = document.createElementNS(NS, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); into.appendChild(n); return n; }
  var clip = el('path', {}, el('clipPath', { id: 'day' }, svg)), sea = el('path', { fill: '#1e293b' }, svg);
  el('image', { href: '/global/land-day.svg?v=2', width: 1000, height: 500, 'clip-path': 'url(#day)' }, svg); plane.appendChild(svg);
  var marks = PINS.map(function (p) {
    var n = document.createElement('div'), at = project(p[2], p[3]); n.style.left = at[0] / 10 + '%'; n.style.top = at[1] / 5 + '%';
    n.appendChild(document.createElement('i')); var t = n.appendChild(document.createElement('span')); plane.appendChild(n); return { n: n, t: t, p: p };
  });
  function draw() {
    var now = new Date(), s = sun(now), d = path(s); clip.setAttribute('d', d); sea.setAttribute('d', d);
    marks.forEach(function (m) {
      var p = m.p, lit = Math.sin(p[2] * R) * Math.sin(s.lat * R) + Math.cos(p[2] * R) * Math.cos(s.lat * R) * Math.cos((p[3] - s.lng) * R) > 0;
      m.n.className = 'pin ' + p[4] + (lit ? '' : ' dark');
      m.t.textContent = p[0] + ' ' + new Intl.DateTimeFormat('en-GB', { timeZone: p[1], hour: '2-digit', minute: '2-digit' }).format(now);
    });
  }
  draw(); setInterval(draw, 60000);

  var share = document.getElementById('share'), url = 'https://www.nowopenafrica.com/global'; share.hidden = false;
  share.addEventListener('click', function () {
    if (navigator.share) { navigator.share({ title: 'NowOpen Global', text: 'The World Is NowOpen.', url: url }).catch(function () {}); return; }
    var said = function (t) { share.textContent = t; setTimeout(function () { share.textContent = 'Share this page'; }, 2500); };
    navigator.clipboard.writeText(url).then(function () { said('Link copied'); }, function () { said('Copy the address above'); });
  });
})();
