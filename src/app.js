(function () {
'use strict';
var SB_URL = 'https://yscsshzgbrzllklzlzbm.supabase.co';
var SB_KEY = 'sb_publishable_qqv5u9MWwSy4hgdfM8FX7w_T8Vv4mJa';
var sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
var app = document.getElementById('app');
var sidenav = document.getElementById('sidenav');
var acct = document.getElementById('acct');
var side = document.getElementById('side');
var me = { user: null, profile: null };
var searchQ = '';
var timers = [];
var unreadMsgs = 0;
var quizGuard = null;
var SERVICES = { course_tutoring: 'Course tutoring', lab_guide: 'Lab guide', project_supervision: 'Project supervision', assignment_guide: 'Assignment guide', full_package: 'Full course package' };
var SCOPES = { theory_first_half: 'Theory: first half', theory_second_half: 'Theory: second half', theory_full: 'Theory: full course', lab: 'Lab', assignments: 'Assignments', project_individual: 'Project: individual guide', project_group: 'Project: group supervisor' };
var PRICE_MODELS = { per_student: 'Per student (group class)', private_session: 'Private 1-to-1 session' };
var MODES = { online: 'Online', online_offline: 'Online + in person' };
var FORMATS = { individual: 'One-to-one', batch: 'Batch' };
var GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D'];
var MIN_GRADE = 'A-';
var EVIDENCE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
var GUIDE_KEY = 'am_guide_seen_';
var TICKET_CATS = { payment: 'Payment or refund', tutor_conduct: 'Problem with a tutor', student_conduct: 'Problem with a student', class_problem: 'Class problem (no show, late, quality)', grade_verification: 'Grade verification', account: 'My account', other: 'Something else' };
var IMPORTANT = new RegExp('refund|payment|paid|money|scam|cheat|fraud|harass|abus|threat|dispute|complain|hack|banned|fake|wrong grade|not confirmed', 'i');
var DAYS = [['0', 'Sunday'], ['1', 'Monday'], ['2', 'Tuesday'], ['3', 'Wednesday'], ['4', 'Thursday'], ['5', 'Friday'], ['6', 'Saturday']];
var PERMS = { 'payments.read': 'View payments', 'payments.verify': 'Verify payments', 'tutors.review': 'Review tutor applications and grades', 'posts.moderate': 'Moderate posts', 'support.handle': 'Support', 'users.read': 'View users', 'universities.manage': 'Manage universities and courses', 'audit.read': 'Read audit log' };
var OFFER_SEL = 'id,tutor_id,scope,service,format,mode,price_model,price_bdt,paid_classes,kind,topic,services,display_title,trial_classes,split_payment,trial_days,description,starts_at,duration_weeks,created_at,courses(code,title,university_id,universities(short_name)),tutor_profiles(display_name,rating_public,rating_count)';

function h(tag, attrs) {
  var e = document.createElement(tag);
  var a = attrs || {};
  Object.keys(a).forEach(function (k) {
    var v = a[k];
    if (k === 'class') e.className = v;
    else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v);
  });
  var kids = Array.prototype.slice.call(arguments, 2).flat(Infinity);
  kids.forEach(function (c) {
    if (c === null || c === undefined || c === false) return;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  });
  return e;
}
function show() { app.replaceChildren.apply(app, Array.prototype.slice.call(arguments).flat(Infinity).filter(function (x) { return x !== null && x !== undefined && x !== false; })); }
function loading() { show(h('p', { class: 'muted' }, 'Loading...')); }
function toast(msg, bad) {
  var t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(function () { t.className = ''; }, 4500);
}
function card() { return h.apply(null, ['div', { class: 'card' }].concat(Array.prototype.slice.call(arguments))); }
function field(label, el) { return h('label', { class: 'field' }, h('span', {}, label), el); }
function sel(pairs, val) {
  var s = h('select', {});
  pairs.forEach(function (p) { s.append(h('option', { value: p[0], selected: p[0] === val }, p[1])); });
  return s;
}
function badge(s) { return h('span', { class: 'badge b-' + s }, String(s).replace(/_/g, ' ')); }
function gpts(g) { var i = GRADES.indexOf(g); return i < 0 ? 0 : GRADES.length - i; }
function eligible(c) { return gpts(c.grade) >= gpts(MIN_GRADE); }
function credBadge(c) {
  if (c.verified) return badge('verified');
  if (c.review_status === 'rejected') return h('span', { class: 'badge b-cancelled' }, 'rejected');
  return badge('pending');
}
function tag(text, kind) { return h('span', { class: 'tag' + (kind ? ' ' + kind : '') }, text); }
function initials(name) {
  var parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
}
function avatar(name) { return h('span', { class: 'av' }, initials(name)); }
function mAvatar(t) { return avatar(t && t.display_name); }
function taka(n) { return '৳' + Number(n).toLocaleString('en-US'); }
function fmtDate(d) { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function fmtDT(d) { return new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function stars(r, n) { return n ? '★ ' + Number(r).toFixed(1) + ' (' + n + ')' : 'New tutor'; }
function per(o) { return o.paid_classes ? ' for ' + o.paid_classes + ' class' + (o.paid_classes === 1 ? '' : 'es') : (o.price_model === 'private_session' ? ' / session' : ' / student'); }
function pad(n) { return String(n).padStart(2, '0'); }
function clip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '...' : s; }
function debounce(fn, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
function clearTimers() { timers.forEach(clearInterval); timers = []; }
function clearQuizGuard() { if (quizGuard) { document.removeEventListener('visibilitychange', quizGuard); quizGuard = null; } }
function countdown(target, prefix) {
  var el = h('span', { class: 'cd' }, '');
  function tick() {
    var ms = new Date(target) - Date.now();
    if (ms <= 0) { el.textContent = (prefix || '') + 'now'; return; }
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    el.textContent = (prefix || '') + (d ? d + 'd ' : '') + pad(hh) + ':' + pad(m) + ':' + pad(ss);
  }
  tick();
  timers.push(setInterval(tick, 1000));
  return el;
}
function needLogin(msg) { return card(h('p', {}, msg), h('button', { class: 'btn', onclick: login }, 'Continue with Google')); }
async function rpc(fn, args, okMsg) {
  var r = await sb.rpc(fn, args);
  if (r.error) { toast(r.error.message, true); return null; }
  toast(okMsg || 'Done');
  return r.data === null || r.data === undefined ? true : r.data;
}
function busy(btn, fn) {
  return async function () {
    btn.disabled = true;
    try { await fn(); } finally { btn.disabled = false; }
  };
}
async function getStats() {
  var r = await sb.from('offering_stats').select('offering_id,enrolled');
  var m = {};
  (r.data || []).forEach(function (x) { m[x.offering_id] = x.enrolled; });
  return m;
}
var feeCache = null;
async function getFee() {
  if (feeCache !== null) return feeCache;
  var r = await sb.rpc('platform_fee_percent');
  feeCache = (!r.error && r.data !== null && r.data !== undefined) ? Number(r.data) : 10;
  return feeCache;
}

/* ---------- Auth and notifications ---------- */
function login() {
  sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/', queryParams: { prompt: 'select_account' } } });
}
async function logout() {
  if (study) await studyEnd();
  await sb.auth.signOut();
  me.user = null; me.profile = null; unreadMsgs = 0;
  location.hash = '#/';
  renderNav();
  route();
}
async function loadMe() {
  var s = await sb.auth.getSession();
  me.user = s.data.session ? s.data.session.user : null;
  me.profile = null;
  if (me.user) {
    var r = await sb.from('profiles').select('id,email,full_name,role,university_id,is_banned').eq('id', me.user.id).maybeSingle();
    me.profile = r.data;
  }
  try { await loadCampus(); } catch (e) { /* shown by the page itself */ }
  renderNav();
  loadNotifs().catch(function () {});
}
function isStaff() { return !!(me.profile && (me.profile.role === 'admin' || me.profile.role === 'staff')); }

var notifs = [];
var notifPanel = h('div', { class: 'notif-panel' });
document.body.append(notifPanel);
async function loadNotifs() {
  if (!me.user) { notifs = []; drawNotifs(); return; }
  var r = await sb.from('notifications').select('id,title,body,link,read_at,created_at').order('created_at', { ascending: false }).limit(20);
  notifs = r.data || [];
  drawNotifs();
  await loadChatUnread();
}
async function loadChatUnread() {
  if (!me.user) { unreadMsgs = 0; return; }
  var r = await sb.rpc('chat_unread_total');
  var n = r.error ? 0 : Number(r.data) || 0;
  if (n !== unreadMsgs) { unreadMsgs = n; renderNav(); }
}
function unread() { return notifs.filter(function (n) { return !n.read_at; }).length; }
async function markRead(n) {
  if (n.read_at) return;
  n.read_at = new Date().toISOString();
  await sb.from('notifications').update({ read_at: n.read_at }).eq('id', n.id);
  drawNotifs();
}
async function markAll() {
  await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', me.user.id).is('read_at', null);
  await loadNotifs();
}
function toggleNotifs() { notifPanel.classList.toggle('open'); }
function drawNotifs() {
  var bell = document.getElementById('bell');
  if (bell) { bell.replaceChildren(h('span', { class: 'ic i-bell', 'aria-hidden': 'true' }), unread() ? h('b', {}, String(unread())) : ''); bell.setAttribute('aria-label', 'Notifications' + (unread() ? ', ' + unread() + ' new' : '')); }
  var items = notifs.length ? notifs.map(function (n) {
    var a = h('a', { class: 'notif' + (n.read_at ? '' : ' new'), href: n.link && n.link.indexOf('#/') === 0 ? n.link : '#/' }, h('strong', {}, n.title), n.body ? h('div', { class: 'small muted' }, n.body) : null, h('div', { class: 'small muted' }, fmtDate(n.created_at)));
    a.addEventListener('click', function () { notifPanel.className = 'notif-panel'; markRead(n); });
    return a;
  }) : [h('p', { class: 'muted small pad' }, 'No notifications yet.')];
  var mark = h('button', { class: 'btn small ghost', onclick: markAll }, 'Mark all read');
  notifPanel.replaceChildren.apply(notifPanel, [h('div', { class: 'row pad' }, h('strong', {}, 'Notifications'), mark)].concat(items));
}

var bottomBar = h('nav', { id: 'bottomBar', 'aria-label': 'Main' });
document.body.append(bottomBar);

/* ---------- Liquid glass lens ----------
   Bends what is behind the header and tab bar near their edges. Only Chrome-type browsers can
   do this; every other browser keeps the frosted glass from style.css. */
function lens(el, id) {
  var NS = 'http://www.w3.org/2000/svg', w = Math.round(el.offsetWidth), t = Math.round(el.offsetHeight);
  if (!w || !t) return;
  var r = Math.min(28, t / 2), e = 9;
  var map = "<svg xmlns='" + NS + "' width='" + w + "' height='" + t + "'><defs><linearGradient id='x'><stop stop-color='#f00'/><stop offset='1' stop-color='#000'/></linearGradient><linearGradient id='y' x2='0' y2='1'><stop stop-color='#00f'/><stop offset='1' stop-color='#000'/></linearGradient><filter id='b'><feGaussianBlur stdDeviation='6'/></filter></defs>" +
    "<rect width='100%' height='100%' fill='#000'/><rect width='100%' height='100%' rx='" + r + "' fill='url(#x)'/><rect width='100%' height='100%' rx='" + r + "' fill='url(#y)' style='mix-blend-mode:screen'/><rect x='" + e + "' y='" + e + "' width='" + (w - 2 * e) + "' height='" + (t - 2 * e) + "' rx='" + Math.max(0, r - e) + "' fill='#800080' filter='url(#b)'/></svg>";
  function s(tag, attrs, kids) { var n = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); (kids || []).forEach(function (k) { n.append(k); }); return n; }
  var old = document.getElementById(id + '-svg');
  if (old) old.remove();
  document.body.append(s('svg', { id: id + '-svg', width: 0, height: 0, 'aria-hidden': 'true', class: 'lens' }, [s('filter', { id: id, x: 0, y: 0, width: w, height: t, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, [
    s('feImage', { href: 'data:image/svg+xml,' + encodeURIComponent(map), x: 0, y: 0, width: w, height: t, result: 'm' }),
    s('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 6, result: 'g' }),
    s('feDisplacementMap', { in: 'g', in2: 'm', scale: 46, xChannelSelector: 'R', yChannelSelector: 'B' })])]));
  el.style.setProperty('--blur', 'url(#' + id + ') saturate(170%)');
}
var headerBar = document.querySelector('.bar');
if (window.ResizeObserver && navigator.userAgentData && /Chrom/.test(JSON.stringify(navigator.userAgentData.brands || []))) {
  var lensOn = new ResizeObserver(function () { lens(headerBar, 'lens-top'); lens(bottomBar, 'lens-tab'); });
  lensOn.observe(headerBar); lensOn.observe(bottomBar);
}
function renderNav() {
  studyPill.hidden = !study || location.hash.indexOf('#/study') === 0;
  var isTutor = !!(me.profile && me.profile.role === 'tutor');
  var links = [['#/', 'Home'], ['#/explore', 'Courses'], ['#/community', 'Community'], ['#/requests', 'Feed'], ['#/dashboard', 'My Activity']];
  var cur = location.hash || '#/';
  if (cur.indexOf('#/at/') === 0) cur = '#/';
  if (cur.indexOf('#/question/') === 0) cur = '#/community';
  if (cur.indexOf('#/offer/') === 0) cur = '#/explore';
  if (cur.indexOf('#/class/') === 0) cur = '#/dashboard';
  if (cur.indexOf('#/library/') === 0) cur = '#/library';
  if (cur.indexOf('#/study') === 0) cur = '#/study';
  var tabIcons = ['home', 'courses', 'community', 'feed', 'activity'];
  bottomBar.replaceChildren.apply(bottomBar, links.map(function (l, i) { return h('a', { href: l[0], class: cur === l[0] ? 'on' : '', 'aria-current': cur === l[0] ? 'page' : null }, h('span', { class: 'ic i-' + tabIcons[i], 'aria-hidden': 'true' }), h('span', {}, l[1])); }));
  var tab = links.map(function (l) { return l[0]; }).indexOf(cur);
  if (tab >= 0) {
    var was = Number(bottomBar.style.getPropertyValue('--tab')) || 0, far = Math.abs(tab - was);
    bottomBar.style.setProperty('--tab', tab);
    // The droplet stretches as it travels, then settles.
    if (far && bottomBar.animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) bottomBar.animate([{ scale: '1 1' }, { scale: (1.1 + far * .1) + ' .8', offset: .35 }, { scale: '.95 1.06', offset: .75 }, { scale: '1 1' }], { duration: 460, easing: 'ease-out', pseudoElement: '::after' });
  }
  bottomBar.style.setProperty('--tab-on', tab >= 0 ? 1 : 0);
  links.push(['#/library', 'Library', '', 'library'], ['#/study', 'Study timer', '', 'activity']);
  if (me.user) links.push(['#/records', 'My records', '', 'feed']);
  if (me.user) links.push(['#/messages', 'Messages' + (unreadMsgs ? ' (' + unreadMsgs + ')' : ''), '', 'mail']);
  if (isTutor) links.push(['#/balance', 'My balance', '', 'money'], ['#/ratings', 'My ratings', '', 'star']);
  if (!isStaff()) links.push(['#/tutor', isTutor ? 'Tutor dashboard' : 'Become a tutor', '', 'teach']);
  links.push(['#/start', 'About Amusing Mentor', '', 'info'], ['#/help', 'Help desk', '', 'help']);
  if (isStaff()) links.push(['#/admin', 'Admin', '', 'gear']);
  var items = links.map(function (l, i) { return h('a', { href: l[0], class: cur === l[0] ? 'on' : '' }, i < 5 || l[3] ? h('span', { class: 'ic i-' + (l[3] || tabIcons[i]), 'aria-hidden': 'true' }) : h('span', { class: 'ic', 'aria-hidden': 'true' }, l[2]), l[1]); });
  if (me.user) items.push(h('button', { class: 'btn ghost', type: 'button', onclick: logout }, 'Log out'));
  sidenav.replaceChildren.apply(sidenav, items);
  var cta = !isTutor && !isStaff() ? h('a', { class: 'btn small ghost', href: '#/tutor' }, 'Become a tutor') : null;
  var right = me.user
    ? [cta, h('button', { class: 'btn ghost small', id: 'bell', type: 'button', onclick: toggleNotifs }), avatar((me.profile && me.profile.full_name) || (me.profile && me.profile.email) || 'Me')]
    : [cta, h('button', { class: 'btn small', onclick: login }, 'Log in')];
  acct.replaceChildren.apply(acct, right.filter(Boolean));
  drawNotifs();
}

var sideCache = { t: 0, uni: '', top: [] };
var sideRun = 0;
async function renderSide() {
  var run = ++sideRun;
  var panels = [];
  if (me.user) {
    var r = await sb.from('enrollments').select('id,trial_started_at,trial_ends_at,offerings(courses(code))').eq('student_id', me.user.id).eq('status', 'trial').order('trial_ends_at').limit(3);
    var items = (r.data || []).filter(function (e) { return new Date(e.trial_ends_at) > new Date(); });
    if (items.length) panels.push(card(h('h3', {}, 'Free trials'),
      items.map(function (e) {
        var total = new Date(e.trial_ends_at) - new Date(e.trial_started_at);
        var used = Date.now() - new Date(e.trial_started_at);
        var pct = Math.max(4, Math.min(100, Math.round(used / total * 100)));
        var left = Math.max(0, Math.ceil((new Date(e.trial_ends_at) - Date.now()) / 864e5));
        var bar = h('i', {});
        bar.style.width = pct + '%';
        return h('div', {}, h('div', { class: 'small' }, (e.offerings && e.offerings.courses ? e.offerings.courses.code : 'Course') + ': ' + left + ' day' + (left === 1 ? '' : 's') + ' left'), h('div', { class: 'progress' }, bar));
      }), h('a', { class: 'btn small', href: '#/dashboard' }, 'Continue a course')));
  }
  var cu = campus ? campus.id : '';
  if (cu && (cu !== sideCache.uni || Date.now() - sideCache.t > 60000)) {
    var t = await sb.from('tutor_profiles').select('user_id,display_name,rating_public,rating_count').eq('is_active', true).eq('university_id', cu).gt('rating_count', 0).order('rating_public', { ascending: false }).limit(5);
    sideCache = { t: Date.now(), uni: cu, top: t.data || [] };
  }
  if (cu && sideCache.top.length && !document.querySelector('.gate')) panels.push(card(h('h3', {}, 'Top rated at ' + campus.short_name),
    sideCache.top.map(function (x) { return h('div', { class: 'mini' }, mAvatar(x), h('div', {}, h('strong', {}, x.display_name), h('div', { class: 'small muted' }, stars(x.rating_public, x.rating_count)))); })));
  if (run === sideRun) side.replaceChildren.apply(side, panels);
}

/* ---------- Course cards ---------- */
function byRating(a, b) { return ((b.tutor_profiles && b.tutor_profiles.rating_public) || 0) - ((a.tutor_profiles && a.tutor_profiles.rating_public) || 0); }
function facts(o) {
  var what = label(o).toLowerCase().replace(/ \+ (?=[^+]*$)/, ' and ').replace(/ \+ /g, ', ');
  return (o.kind === 'topic' ? 'One topic: ' + what : what.charAt(0).toUpperCase() + what.slice(1)) + '. ' + (o.price_model === 'private_session' ? 'Private' : 'Group') + ' class, ' + MODES[o.mode].toLowerCase() + '. ' + trialLabel(o) + '.';
}
function byline(t) { return h('span', { class: 'by' }, t.display_name || 'Tutor', t.rating_count ? h('span', {}, h('span', { class: 'star', 'aria-hidden': 'true' }, '★'), ' ' + Number(t.rating_public).toFixed(1) + ' from ' + t.rating_count + ' students') : h('span', { class: 'muted' }, 'New tutor')); }
function mentorCard(o, stats) {
  var c = o.courses || {}, t = o.tutor_profiles || {}, n = (stats && stats[o.id]) || 0, own = o.kind === 'topic' ? o.topic : o.display_title;
  return h('a', { class: 'cc', href: '#/offer/' + o.id },
    h('div', { class: 'cc-l' }, h('strong', { class: 'code' }, c.code || 'Course'), h('div', { class: 'cc-title' }, own || c.title || ''), own ? h('div', { class: 'small muted' }, c.title) : null),
    h('div', { class: 'cc-r' }, h('strong', { class: 'price' }, taka(o.price_bdt)), h('span', { class: 'small muted' }, per(o).trim())),
    h('div', { class: 'cc-b' }, byline(t), h('p', { class: 'small' }, facts(o) + (o.starts_at && new Date(o.starts_at) > new Date() ? ' Starts ' + fmtDate(o.starts_at) + '.' : '') + (n ? ' ' + n + ' joined.' : '')), o.description ? h('p', { class: 'small muted' }, clip(o.description, 120)) : null));
}
function feedReq(r, still) {
  return h(still ? 'div' : 'a', { class: 'feed hot', href: still ? null : '#/requests' },
    h('div', { class: 'feed-t' }, r.title),
    r.details ? h('p', { class: 'small' }, clip(r.details, 160)) : null,
    h('div', { class: 'small muted' }, (r.courses ? r.courses.code + ', ' : '') + (r.budget_bdt ? 'budget ' + taka(r.budget_bdt) + ', ' : '') + 'posted ' + fmtDate(r.created_at)));
}
function tutorPitch(fee) {
  if (isStaff()) return h('div', {});
  var isTutor = !!(me.profile && me.profile.role === 'tutor');
  return h('section', { class: 'pitch' },
    h('div', {}, h('h2', {}, isTutor ? 'Your tutor dashboard' : 'Teach a course you finished'),
      h('p', {}, isTutor ? 'Add courses, publish them and run your classes.' : 'If you got A- or better, juniors here will pay you to explain it. You set the price and keep ' + (100 - fee) + '%.')),
    h('a', { class: 'btn', href: '#/tutor' }, isTutor ? 'Open dashboard' : 'Become a tutor'));
}

/* ---------- Course details shared by cards and pages ---------- */
var SERVICE_NAMES = { theory: 'Theory', lab: 'Lab', assignment: 'Assignment guidance', project: 'Project guidance' };
function label(o) {
  if (o.services && o.services.length) return o.services.map(function (x) { return SERVICE_NAMES[x] || x; }).join(' + ');
  return SCOPES[o.scope] || SERVICES[o.service] || '';
}
function courseTitle(o) {
  var c = o.courses || {};
  return (c.code || 'Course') + ': ' + (o.kind === 'topic' && o.topic ? o.topic : o.display_title || c.title || '');
}
function trialLabel(o) {
  if (o.trial_classes === 0) return 'No free trial';
  if (o.trial_classes) return o.trial_classes + ' free class' + (o.trial_classes === 1 ? '' : 'es');
  return o.trial_days + ' days free';
}
function openLink(fn, args) {
  return async function () {
    var w = window.open('about:blank', '_blank');
    if (w) w.opener = null;
    var r = await sb.rpc(fn, args);
    if (r.error || !/^https:\/\//.test(r.data || '')) { if (w) w.close(); toast(r.error ? r.error.message : 'The link is not ready yet.', true); return; }
    if (w) w.location.replace(r.data); else location.href = r.data;
  };
}
function joinBtn(s) { var b = h('button', { class: 'btn small' }, 'Join class'); b.addEventListener('click', busy(b, openLink('join_class', { p_session: s.id }))); return b; }
function watchBtn(s) { var b = h('button', { class: 'btn small ghost' }, 'Watch recording'); b.addEventListener('click', busy(b, openLink('watch_class', { p_session: s.id }))); return b; }

/* ---------- Class page: one place for students and tutors ---------- */
async function classPage(id) {
  if (!me.user) { show(needLogin('Log in to open your class.')); return; }
  var r = await sb.rpc('class_page', { p_offering: id });
  if (r.error) throw r.error;
  var d = r.data;
  if (!d) { show(card(h('p', {}, 'This class is not open for you. Check your payment in My Activity.'), h('a', { class: 'btn', href: '#/dashboard' }, 'My Activity'))); return; }
  var tut = d.role === 'tutor', live = d.classes.filter(function (s) { return !s.cancelled; }), now = Date.now();
  var next = live.filter(function (s) { return new Date(s.ends_at) > now; })[0];
  var held = live.filter(function (s) { return new Date(s.ends_at) <= now; }), att = held.filter(function (s) { return s.attended; }).length;
  var top = next ? [h('p', {}, fmtDT(next.starts_at) + (next.topic ? ', ' + next.topic : '')), h('h1', {}, new Date(next.starts_at) > now ? countdown(next.starts_at, '') : 'Class is on now'), joinBtn(next), h('p', { class: 'small' }, 'Join opens 15 minutes before class.')] : [h('h1', {}, 'No coming classes'), h('p', {}, tut ? 'Add classes from your tutor dashboard.' : 'Your tutor will add the next class.')];
  var map = live.map(function (s, i) {
    var past = new Date(s.ends_at) <= now;
    var acts = [s.recorded ? watchBtn(s) : null];
    if (tut) {
      var ed = h('button', { class: 'btn small ghost' }, s.topic ? 'Edit topic' : 'Add topic');
      ed.addEventListener('click', busy(ed, async function () { var t = prompt('What is this class about?', s.topic || ''); if (t && await rpc('set_class_topic', { p_session: s.id, p_topic: t }, 'Saved.')) route(); }));
      acts.push(ed);
      if (past && !s.delivered) { var md = h('button', { class: 'btn small' }, 'Class delivered'); md.addEventListener('click', busy(md, function () { return markDelivered(s.id); })); acts.push(md); }
    }
    return h('li', { class: 'cm' + (past ? ' past' : '') }, h('b', {}, String(i + 1)), h('div', {}, h('strong', {}, s.topic || 'Class ' + (i + 1)), h('div', { class: 'small muted' }, fmtDT(s.starts_at)),
      h('div', { class: 'tags' }, s.delivered ? tag('Delivered', 'good') : past ? tag('Not marked yet', 'warn') : tag('Coming'), !tut && past ? (s.attended ? tag('You joined', 'good') : tag('You did not join')) : null), h('div', { class: 'row' }, acts)));
  });
  var talk = h('button', { class: 'btn small ghost' }, 'Class chat');
  talk.addEventListener('click', busy(talk, function () { return goRoom(id, 'community'); }));
  var perf;
  if (tut) {
    var quiz = await quizAverages(id);
    perf = [h('h2', {}, 'Students'), d.students && d.students.length ? d.students.map(function (s) {
      var ta = h('textarea', { maxlength: '1000', placeholder: 'What went well and what to practise next' }), sv = h('button', { class: 'btn small' }, 'Send feedback');
      ta.value = s.note || '';
      sv.addEventListener('click', busy(sv, async function () { await rpc('set_student_note', { p_enrollment: s.id, p_body: ta.value }, 'Feedback sent.'); }));
      return card(h('div', { class: 'row' }, h('strong', {}, s.name), badge(s.status)), h('p', { class: 'small' }, 'Joined ' + s.attended + ' of ' + s.held + ' classes' + (quiz[s.name] ? ', quiz average ' + quiz[s.name] + '%' : '')), h('details', {}, h('summary', {}, 'Feedback'), ta, sv));
    }) : h('p', { class: 'muted' }, 'No students yet.')];
  } else {
    var qz = await sb.rpc('student_quizzes'), marks = ((qz && qz.data) || []).filter(function (q) { return q.course_code === d.code && q.submitted_at && q.graded && q.max_score > 0; });
    var avg = marks.length ? Math.round(marks.reduce(function (a, q) { return a + q.score / q.max_score; }, 0) / marks.length * 100) + '%' : 'None yet';
    perf = [h('h2', {}, 'My progress'), h('div', { class: 'moneys' }, h('div', { class: 'money' }, h('span', { class: 'small muted' }, 'Classes joined'), h('b', {}, att + ' of ' + held.length)), h('div', { class: 'money' }, h('span', { class: 'small muted' }, 'Quiz average'), h('b', {}, avg))),
      d.note ? card(h('strong', {}, 'Feedback from ' + (d.tutor || 'your tutor')), h('p', { class: 'pre' }, d.note)) : null];
  }
  show(h('a', { class: 'btn small ghost', href: tut ? '#/tutor' : '#/dashboard' }, 'Back'), h('h1', {}, d.code + ': ' + (d.topic || d.title)), h('section', { class: 'hero' }, top), h('div', { class: 'row gap' }, talk, h('a', { class: 'btn small ghost', href: '#/community' }, 'Ask the campus')), perf,
    h('h2', {}, 'Class map'), map.length ? h('ol', { class: 'cmap' }, map) : h('p', { class: 'muted' }, 'No classes yet.'));
}
/* Quiz results carry names only, so a name shared by two students is left out. */
async function quizAverages(offeringId) {
  var out = {}, sum = {};
  var q = await sb.from('quizzes').select('id').eq('offering_id', offeringId).limit(20);
  var res = await Promise.all((q.data || []).map(function (x) { return sb.rpc('quiz_results', { p_quiz: x.id }); }));
  res.forEach(function (r) {
    var seen = {};
    (r.data || []).forEach(function (a) { seen[a.student_name] = (seen[a.student_name] || 0) + 1; });
    (r.data || []).forEach(function (a) { var s = sum[a.student_name] = sum[a.student_name] || { t: 0, n: 0 }; if (seen[a.student_name] > 1) s.dup = true; if (a.graded && a.max_score > 0) { s.t += a.score / a.max_score; s.n++; } });
  });
  Object.keys(sum).forEach(function (k) { if (sum[k].n && !sum[k].dup) out[k] = Math.round(sum[k].t / sum[k].n * 100); });
  return out;
}
async function markDelivered(id) {
  var r = await sb.rpc('mark_class_delivered', { p_session: id });
  if (r.error) { toast(r.error.message, true); return; }
  toast(r.data ? 'Marked for ' + r.data + ' paying student' + (r.data === 1 ? '' : 's') + '. It clears in 24 hours.' : 'No paying student to earn from for this class.');
}

/* ---------- Ratings, interests and matching ---------- */
function ratingBlocks(rows) {
  return rows.length ? rows.map(function (x) {
    return card(h('div', { class: 'row' }, h('strong', {}, x.code), x.rating ? tag('★ ' + x.rating, 'good') : tag('Score shows after 3 reviews'), h('span', { class: 'small muted' }, x.count + ' rating' + (x.count === 1 ? '' : 's'))),
      (x.comments || []).map(function (c) { return h('div', {}, h('hr'), h('div', { 'aria-label': c.rating + ' of 5 stars' }, '★'.repeat(c.rating)), h('p', { class: 'small pre' }, c.comment)); }));
  }) : [h('p', { class: 'muted' }, 'No reviews yet.')];
}
async function ratings() {
  if (!me.user || !me.profile || me.profile.role !== 'tutor') { show(card('Ratings are for approved tutors.')); return; }
  var r = await sb.rpc('course_ratings', { p_tutor: me.user.id });
  if (r.error) throw r.error;
  show(h('h1', {}, 'My ratings'), h('p', { class: 'muted' }, 'Reviews are anonymous. They appear once a course has 3, so nobody can be singled out.'), ratingBlocks(r.data || []));
}
var mineCache = null;
async function interests() {
  if (!me.user) return null;
  if (mineCache && mineCache.id === me.user.id) return mineCache;
  var r = await sb.rpc('my_interests');
  if (r.error || !r.data) return null;
  mineCache = Object.assign({ id: me.user.id }, r.data);
  return mineCache;
}
function matchScore(code, it) {
  if (!it || !code) return 0;
  var c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  function has(a) { return (a || []).some(function (x) { return x.toUpperCase().replace(/[^A-Z0-9]/g, '') === c; }); }
  if (has(it.teaches)) return 3;
  if (has(it.codes)) return 2;
  return it.department && c.replace(/[0-9].*$/, '') === it.department ? 1 : 0;
}
function interestCard(it) {
  var d = h('input', { maxlength: '6', placeholder: 'e.g. CSE' }), c = h('input', { maxlength: '200', placeholder: 'e.g. CSE110, MAT101' }), b = h('button', { class: 'btn small' }, 'Save');
  d.value = (it && it.department) || ''; c.value = ((it && it.codes) || []).join(', ');
  b.addEventListener('click', busy(b, async function () { if (await rpc('set_interests', { p_department: d.value, p_codes: c.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean) }, 'Saved. Your matches now come first.')) { mineCache = null; route(); } }));
  return h('details', { class: 'card' }, h('summary', {}, 'My department and interests'), field('Department', d), field('Courses you care about', c), b);
}
async function findCourse(code) {
  var c = code.trim().replace(/[%,()*]/g, '').replace(/^([A-Za-z]{2,4})\s*(\d)/, '$1%$2');
  if (!c) return null;
  var r = await sb.from('courses').select('id').eq('university_id', campus.id).ilike('code', c).limit(1);
  if (!r.data || !r.data.length) { toast('That course code is not in the ' + campus.short_name + ' list.', true); return false; }
  return r.data[0].id;
}

/* ---------- Paying for a class-by-class course ---------- */
function duePanel(e, money, number) {
  var due = money.due && money.due[e.id], list = (money.payments || []).filter(function (p) { return p.enrollment_id === e.id; }), last = list[list.length - 1], out = [];
  if (last && last.status === 'submitted') return [h('p', { class: 'small' }, 'Your payment of ' + taka(last.amount) + ' is being checked.')];
  if (last && last.status === 'rejected') out.push(h('p', { class: 'small err' }, 'Last payment was not confirmed' + (last.note ? ': ' + last.note : '') + '.'));
  if (!due) return out;
  var half = due.full_amount && due.full_amount > due.amount, second = due.full_amount === null || due.full_amount === undefined;
  var which = half ? sel([['half', 'First half: ' + taka(due.amount) + ' for ' + due.classes + ' classes'], ['full', 'Full course: ' + taka(due.full_amount)]], 'half') : null;
  var trx = h('input', { maxlength: '12', placeholder: 'e.g. 9XA1B2C3D4' }), num = h('input', { inputmode: 'numeric', maxlength: '16', placeholder: '01XXXXXXXXX' }), btn = h('button', { class: 'btn' }, 'Submit payment');
  btn.addEventListener('click', busy(btn, async function () { if (await rpc('submit_course_payment', { p_enrollment: e.id, p_full: !!which && which.value === 'full', p_trx: trx.value, p_sender: num.value }, 'Submitted. Our team will check it.')) route(); }));
  var credit = null;
  if (money.credit_enabled && Number(money.credit) >= Number(due.amount)) { credit = h('button', { class: 'btn ghost' }, 'Pay ' + taka(due.amount) + ' with course credit'); credit.addEventListener('click', busy(credit, async function () { if (await rpc('pay_with_credit', { p_enrollment: e.id }, 'Paid with credit.')) route(); })); }
  out.push(h('details', { class: 'pay', open: e.status === 'pending_payment' ? 'open' : null }, h('summary', {}, second ? 'Pay the second half: ' + taka(due.amount) : 'Pay for this course'), which ? field('How much?', which) : h('p', {}, taka(due.amount) + ' for ' + due.classes + ' class' + (due.classes === 1 ? '' : 'es')),
    h('p', { class: 'small' }, '1. Send the money by bKash to ' + (number || '(number coming soon)') + '. 2. Enter the details from your bKash message.'), field('TrxID', trx), field('Your bKash number', num), h('div', { class: 'row' }, btn, credit)));
  return out;
}

/* ---------- Explore: 3D objects that are doors to other pages ----------
   The links work by themselves. scene.js adds glass objects on top of them when the device can. */
var DOORS = {
  cap: ['#/explore', 'Courses', 'Find a tutor', 'courses'], book: ['#/library', 'Library', 'Notes and past help', 'library'], clock: ['#/study', 'Study timer', 'Track your time', 'activity'],
  talk: ['#/community', 'Community', 'Ask and answer', 'community'], pencil: ['#/requests', 'Feed', 'Say what you need', 'feed'], bulb: ['helper', 'Quick helper', 'Instant answers', 'helper']
};
function seenDoors() { try { return JSON.parse(localStorage.getItem('am_seen') || '[]').filter(function (x) { return DOORS[x]; }); } catch (e) { return []; } }
function markDoor(name) {
  var s = seenDoors();
  if (s.indexOf(name) >= 0) return;
  s.push(name);
  try { localStorage.setItem('am_seen', JSON.stringify(s)); } catch (e) { return; }
  if (s.length === Object.keys(DOORS).length) { toast('You have explored the whole campus!'); celebrate(); }
}
function celebrate(el) {
  var r = el && el.getBoundingClientRect();
  if (window.AMScene) window.AMScene.burst(r ? r.left + r.width / 2 : innerWidth / 2, r ? r.top + r.height / 2 : innerHeight / 3, 34);
}
function stage(names, hint) {
  var seen = seenDoors(), all = names.length === Object.keys(DOORS).length;
  return h('div', { class: 'stage n' + names.length },
    names.map(function (n) {
      var d = DOORS[n], kids = [h('span', { class: 'ic i-' + d[3], 'aria-hidden': 'true' }), h('strong', {}, d[1]), seen.indexOf(n) >= 0 ? h('i', { class: 'seen', title: 'Visited' }) : null];
      if (d[0] === 'helper') return h('button', { class: 'door', type: 'button', 'data-obj': n, title: d[2], onclick: function () { openHelper(); } }, kids);
      return h('a', { class: 'door', href: d[0], 'data-obj': n, title: d[2] }, kids);
    }), h('p', { class: 'stage-hint small' }, all && seen.length ? seen.length + ' of ' + names.length + ' explored' : hint || ''));
}
function head(title, obj, sub) {
  return h('header', { class: 'head' }, h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'muted' }, sub) : null), h('div', { class: 'stage one', 'aria-hidden': 'true' }, h('span', { class: 'door', 'data-obj': obj }, h('span', { class: 'ic i-' + DOORS[obj][3] }))));
}
function loadScene() {
  var n = navigator.connection || {};
  if (window.AMScene || document.getElementById('sceneJs') || n.saveData || (navigator.deviceMemory && navigator.deviceMemory < 2)) return;
  if (window.__SCENE) { window.__SCENE(); return; }
  document.body.append(h('script', { src: '/scene.js', id: 'sceneJs', async: '' }));
}
(window.requestIdleCallback || function (f) { setTimeout(f, 300); })(loadScene, { timeout: 1500 });

/* Light follows the pointer across cards, and they lean towards it. Mouse only. */
if (window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
  var lit = null;
  document.addEventListener('pointermove', function (ev) {
    var c = ev.target.closest && ev.target.closest('.cc,.shelf,a.feed,a.card,.gate-uni');
    if (lit && lit !== c) { lit.classList.remove('lit'); lit = null; }
    if (!c) return;
    var r = c.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height, lean = Math.min(5, 1100 / r.width);
    lit = c; c.classList.add('lit');
    c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%');
    c.style.setProperty('--ry', (x - .5) * lean + 'deg'); c.style.setProperty('--rx', (.5 - y) * lean + 'deg');
  }, { passive: true });
}
function countUp(n, unit) {
  var el = h('b', {}, String(n) + (unit || ''));
  if (!(n > 4) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return el;
  var t0 = null;
  requestAnimationFrame(function step(t) { if (t0 === null) t0 = t; var p = Math.min(1, (t - t0) / 700); el.textContent = Math.round(n * (1 - Math.pow(1 - p, 3))) + (unit || ''); if (p < 1) requestAnimationFrame(step); });
  return el;
}
function mins(m) { m = Math.round(Number(m) || 0); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : ''); }

/* ---------- Study timer: keeps running while you use other pages ---------- */
var study = null, studyPill = h('a', { id: 'studyPill', href: '#/study', hidden: '' });
document.body.append(studyPill);
function studySecs() { return study ? study.base + Math.min(150, Math.floor((Date.now() - study.at) / 1000)) : 0; }
function clockText(s) { return (s >= 3600 ? Math.floor(s / 3600) + ':' + pad(Math.floor(s % 3600 / 60)) : String(Math.floor(s / 60))) + ':' + pad(s % 60); }
function studySave() { try { if (study) sessionStorage.setItem('am_study', JSON.stringify({ id: study.id, code: study.code, base: study.base, at: study.at })); else sessionStorage.removeItem('am_study'); } catch (e) { /* storage unavailable */ } }
async function studyPing(stop) {
  if (!study) return 0;
  var s = study, r = await sb.rpc('study_ping', { p_id: s.id, p_stop: !!stop });
  if (r.error) { if (stop) toast(r.error.message, true); return studySecs(); }
  s.base = Number(r.data) || 0; s.at = Date.now(); studySave();
  return s.base;
}
async function awake(on) {
  try { if (on && navigator.wakeLock && !document.hidden) study.lock = await navigator.wakeLock.request('screen'); else if (!on && study && study.lock) await study.lock.release(); } catch (e) { /* the screen may sleep */ }
}
function studyRun(s) {
  study = s; study.touched = Date.now(); studySave(); awake(true);
  clearInterval(studyRun.t); clearInterval(studyRun.p);
  studyRun.t = setInterval(function () { studyPill.textContent = clockText(studySecs()) + (study && study.code ? '  ' + study.code : ''); studyPill.hidden = !study || location.hash.indexOf('#/study') === 0; }, 1000);
  studyRun.p = setInterval(function () {
    if (Date.now() - study.touched > 50 * 60000) { studyEnd().then(function () { toast('Timer stopped. We did not see you for 50 minutes.'); route(); }); return; }
    studyPing();
  }, 45000);
}
async function studyEnd() {
  if (!study) return 0;
  var secs = await studyPing(true);
  awake(false); clearInterval(studyRun.t); clearInterval(studyRun.p);
  study = null; studySave(); studyPill.hidden = true;
  return secs;
}
['pointerdown', 'keydown', 'scroll'].forEach(function (k) { addEventListener(k, function () { if (study) study.touched = Date.now(); }, { passive: true }); });
document.addEventListener('visibilitychange', function () { if (study && !document.hidden) { awake(true); studyPing(); } });
function studyResume() { try { var s = JSON.parse(sessionStorage.getItem('am_study') || 'null'); if (s && s.id && Date.now() - s.at < 150000) studyRun(s); } catch (e) { /* nothing to resume */ } }
async function studyPage(code) {
  await loadCampus();
  markDoor('clock');
  if (!me.user) { show(h('h1', {}, 'Study timer'), needLogin('Log in to track your study time, streak and scores.')); return; }
  var pick = h('input', { maxlength: '12', placeholder: 'Course code, e.g. CSE110', value: code || '', 'aria-label': 'Course code' });
  var en = await sb.from('enrollments').select('offerings(courses(code))').eq('student_id', me.user.id).limit(20), codes = [];
  (en.data || []).forEach(function (e) { var c = e.offerings && e.offerings.courses && e.offerings.courses.code; if (c && codes.indexOf(c) < 0) codes.push(c); });
  var time = h('div', { class: 'dial-t' }, clockText(studySecs())), dial = h('div', { class: 'dial' + (study ? ' on' : '') }, time, h('span', { class: 'small' }, study ? (study.code || 'Studying') : 'Ready when you are'));
  var goal = 25 * 60;
  function paint() { var s = studySecs(); time.textContent = clockText(s); dial.style.setProperty('--p', Math.min(100, s % goal / goal * 100) + '%'); }
  var btn = h('button', { class: 'btn big' }, study ? 'Finish' : 'Start studying');
  btn.addEventListener('click', busy(btn, async function () {
    if (study) {
      var secs = await studyEnd();
      if (secs >= 60) { toast('Nice work. ' + mins(secs / 60) + ' added to your record.'); celebrate(dial); } else toast('That was under a minute, so it does not show in your record.');
      studyPage(); return;
    }
    var cid = null, c = pick.value.trim();
    if (c) { if (!campus) { toast('Choose your campus first, or leave the course empty.', true); return; } cid = await findCourse(c); if (cid === false) return; }
    var r = await sb.rpc('study_start', { p_course: cid });
    if (r.error) { toast(r.error.message, true); return; }
    studyRun({ id: r.data, code: c.toUpperCase().replace(/\s/g, ''), base: 0, at: Date.now() }); studyPage();
  }));
  if (study) { paint(); timers.push(setInterval(paint, 1000)); }
  show(h('h1', {}, 'Study timer'), h('section', { class: 'hero study' }, dial, h('div', { class: 'study-side' }, study ? h('p', {}, 'Keep this site open. You can read notes or ask questions here while the timer runs.')
      : [pick, codes.length ? h('div', { class: 'tags' }, codes.map(function (c) { var b = h('button', { class: 'btn small ghost', type: 'button' }, c); b.addEventListener('click', function () { pick.value = c; }); return b; })) : null], btn)),
    h('div', { class: 'two' }, h('a', { class: 'card link', href: '#/library' }, h('strong', {}, 'Open the library'), h('p', { class: 'small muted' }, 'Notes, practice questions and materials from your campus.')), h('a', { class: 'card link', href: '#/records' }, h('strong', {}, 'See your records'), h('p', { class: 'small muted' }, 'Everything you have done here, day by day.'))),
    h('p', { class: 'small muted' }, 'The timer records time only. It never records your camera, microphone or screen. Each ring is 25 minutes, and it stops by itself if you leave for 50.'));
}

/* ---------- Progress and records ---------- */
function badges(p, avg) {
  return [['First step', 'Study for 1 minute', p.study_min >= 1], ['3-day streak', 'Come back 3 days in a row', p.streak >= 3], ['Week streak', 'Come back 7 days in a row', p.streak >= 7], ['Ten hours', 'Learn for 10 hours', p.study_min + p.class_min >= 600],
    ['Curious', 'Ask 3 questions', p.questions >= 3], ['Helper', 'Answer 5 questions', p.answers >= 5], ['Best answer', 'Get one answer picked as best', p.best >= 1], ['Sharer', 'Share 3 library items', p.shared >= 3], ['High score', 'Average 80% in quizzes', avg >= 80]];
}
function progressCard(p, quizzes, tut) {
  var done = (quizzes || []).filter(function (q) { return q.submitted_at && q.graded && q.max_score > 0; });
  var avg = done.length ? Math.round(done.reduce(function (a, q) { return a + q.score / q.max_score; }, 0) / done.length * 100) : 0;
  var top = Math.max.apply(null, p.days.map(function (d) { return Number(d.min); }).concat([30]));
  function stat(el, t) { return h('div', { class: 'money' }, el, h('span', { class: 'small muted' }, t)); }
  var bars = h('div', { class: 'bars', role: 'img', 'aria-label': 'Minutes learned on each of the last 14 days. This week: ' + mins(p.week_min) }, p.days.map(function (d, i) {
    var b = h('i', {}); b.style.setProperty('--h', Math.max(Number(d.min) ? 6 : 2, d.min / top * 100) + '%'); b.style.setProperty('--d', i * 25 + 'ms');
    return h('span', { title: fmtDate(d.day) + ': ' + mins(d.min), class: Number(d.min) ? 'has' : '' }, b, h('em', {}, new Date(d.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'narrow' })));
  }));
  var bs = badges(p, avg), got = bs.filter(function (b) { return b[2]; }).length;
  return [h('section', { class: 'hero prog' }, h('div', { class: 'row' }, h('h2', {}, p.streak ? p.streak + '-day streak' : 'Start a streak today'), h('a', { class: 'btn small', href: '#/study' }, study ? 'Back to timer' : 'Start studying')),
      h('p', {}, 'Today ' + mins(p.today_min) + '. Last 7 days ' + mins(p.week_min) + '.'), bars),
    h('div', { class: 'moneys' }, tut ? [stat(countUp(p.taught), 'classes taught'), stat(h('b', {}, mins(p.taught_min)), 'teaching time'), stat(countUp(p.students), 'paying students'), stat(countUp(p.answers), 'questions answered')]
      : [stat(h('b', {}, mins(p.study_min)), 'self-study'), stat(h('b', {}, mins(p.class_min)), 'in ' + p.classes + ' class' + (p.classes === 1 ? '' : 'es')), stat(done.length ? countUp(avg, '%') : h('b', {}, 'None yet'), 'quiz average'), stat(countUp(p.answers), 'questions answered')]),
    p.courses.length || done.length ? h('div', { class: 'two' }, p.courses.length ? card(h('h3', {}, 'Time by course'), p.courses.slice(0, 6).map(function (c) { var b = h('i', {}); b.style.width = Math.max(4, c.minutes / p.courses[0].minutes * 100) + '%'; return h('div', { class: 'tline' }, h('div', { class: 'row' }, h('strong', {}, c.code), h('span', { class: 'end small' }, mins(c.minutes))), h('div', { class: 'progress' }, b)); })) : null,
      done.length ? card(h('h3', {}, 'Scores'), done.slice(0, 6).map(function (q) { return h('a', { class: 'sess', href: '#/quiz/' + q.quiz_id }, h('span', {}, q.course_code + ' ' + q.title), h('span', { class: 'end' }, q.score + '/' + q.max_score)); })) : null) : null,
    h('details', { class: 'card' }, h('summary', {}, 'Badges: ' + got + ' of ' + bs.length), h('div', { class: 'badges' }, bs.map(function (b) { return h('div', { class: 'bdg' + (b[2] ? ' got' : '') }, h('strong', {}, b[0]), h('span', { class: 'small' }, b[2] ? 'Earned' : b[1])); }))),
    h('div', { class: 'row gap' }, h('a', { class: 'btn ghost', href: '#/records' }, 'All my records'), shareBtn())];
}
function shareBtn() {
  var b = h('button', { class: 'btn ghost', type: 'button' }, 'Invite a friend');
  b.addEventListener('click', async function () {
    var url = location.origin + '/' + (campus ? '#/at/' + slug(campus) : '');
    try { if (navigator.share) await navigator.share({ title: 'Amusing Mentor', text: 'Course help from seniors at our own university', url: url }); else { await navigator.clipboard.writeText(url); toast('Link copied. Paste it to a friend.'); } } catch (e) { if (e.name !== 'AbortError') toast(url); }
  });
  return b;
}
var REC = { study: ['Study', 'activity'], class: ['Classes', 'courses'], teach: ['Teaching', 'courses'], quiz: ['Quizzes', 'feed'], join: ['Courses', 'courses'], talk: ['Community', 'community'], share: ['Library', 'library'], money: ['Money', 'feed'] };
async function records() {
  if (!me.user) { show(needLogin('Log in to see your records.')); return; }
  var res = await Promise.all([sb.rpc('my_records'), sb.rpc('student_quizzes')]);
  if (res[0].error) throw res[0].error;
  var rows = (res[0].data || []).concat(((res[1] && res[1].data) || []).filter(function (q) { return q.submitted_at; }).map(function (q) { return { at: q.submitted_at, kind: 'quiz', title: 'Took ' + q.title, detail: q.course_code + ', ' + (q.graded ? 'score ' : 'so far ') + q.score + ' of ' + q.max_score, link: '#/quiz/' + q.quiz_id }; }))
    .sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
  var kinds = Object.keys(REC).filter(function (k) { return rows.some(function (r) { return r.kind === k; }); }), now = '', list = h('div', {}), chips = h('div', { class: 'tabs' });
  function draw() {
    chips.replaceChildren.apply(chips, [''].concat(kinds).map(function (k) { var b = h('button', { class: 'btn small' + (k === now ? ' on' : ''), 'aria-pressed': String(k === now) }, k ? REC[k][0] : 'Everything'); b.addEventListener('click', function () { now = k; draw(); }); return b; }));
    var day = '', out = [];
    rows.filter(function (r) { return !now || r.kind === now; }).forEach(function (r) {
      var d = fmtDate(r.at); if (d !== day) { day = d; out.push(h('h3', { class: 'day' }, d === fmtDate(new Date()) ? 'Today' : d)); }
      out.push(h('a', { class: 'rec', href: r.link || '#/dashboard' }, h('span', { class: 'ic i-' + (REC[r.kind] || REC.talk)[1], 'aria-hidden': 'true' }), h('span', {}, h('strong', {}, r.title), r.detail ? h('span', { class: 'small muted' }, r.detail) : null), h('span', { class: 'end small muted' }, new Date(r.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }))));
    });
    list.replaceChildren.apply(list, out.length ? out : [card(h('p', {}, 'Nothing here yet. Your classes, study time, scores and answers will appear as you go.'), h('a', { class: 'btn', href: '#/study' }, 'Start studying'))]);
  }
  draw();
  show(h('a', { class: 'btn small ghost', href: '#/dashboard' }, 'Back'), h('h1', {}, 'My records'), h('p', { class: 'muted' }, 'Only you can see this page. It shows your latest 120 activities.'), kinds.length > 1 ? chips : null, list);
}

/* ---------- Library: notes, practice questions and materials, by course ---------- */
var LIB = { note: 'Notes', question: 'Practice questions', material: 'Materials' };
async function cleanFile(f) { // photos are redrawn, which drops hidden data such as location
  if (f.type.indexOf('image/') !== 0) return f;
  var im = await createImageBitmap(f), k = Math.min(1, 2200 / Math.max(im.width, im.height)), c = h('canvas', { width: Math.round(im.width * k), height: Math.round(im.height * k) });
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return new Promise(function (ok, no) { c.toBlob(function (b) { if (b) ok(b); else no(new Error('This photo could not be read.')); }, 'image/jpeg', .86); });
}
function shareForm(code, uploads) {
  var g = gate('Log in to share or open notes. Anyone can look around.');
  if (g) return g;
  var kind = 'note', cc = h('input', { maxlength: '12', placeholder: 'e.g. CSE110', value: code || '' }), title = h('input', { maxlength: '150', placeholder: 'e.g. Loops in one page' }), body = h('textarea', { maxlength: '8000', placeholder: 'Write it here, or add a file below' }), file = h('input', { type: 'file', accept: EVIDENCE_TYPES.join(',') }), okBox = h('input', { type: 'checkbox' });
  var kinds = h('div', { class: 'tabs' }), btn = h('button', { class: 'btn' }, 'Share with ' + campus.short_name);
  function drawK() { kinds.replaceChildren.apply(kinds, Object.keys(LIB).map(function (k) { var b = h('button', { class: 'btn small' + (k === kind ? ' on' : ''), type: 'button', 'aria-pressed': String(k === kind) }, LIB[k]); b.addEventListener('click', function () { kind = k; drawK(); }); return b; })); }
  drawK();
  btn.addEventListener('click', busy(btn, async function () {
    if (!okBox.checked) { toast('Tick the box to confirm you may share this.', true); return; }
    var cid = await findCourse(cc.value); if (cid === false) return;
    if (!cid) { toast('Enter the course code.', true); return; }
    if (title.value.trim().length < 3) { toast('Give it a short title.', true); return; }
    var path = null, f = file.files && file.files[0];
    if (f) {
      if (EVIDENCE_TYPES.indexOf(f.type) < 0) { toast('Use a PDF or a photo.', true); return; }
      try { f = await cleanFile(f); } catch (e) { toast('This photo could not be read.', true); return; }
      if (f.size > 10485760) { toast('Files can be up to 10 MB.', true); return; }
      path = me.user.id + '/' + crypto.randomUUID() + '.' + extOf(f.type);
      var up = await sb.storage.from('library').upload(path, f, { contentType: f.type, upsert: false });
      if (up.error) { toast('Upload failed: ' + up.error.message, true); return; }
    }
    var r = await sb.rpc('library_add', { p_course: cid, p_kind: kind, p_title: title.value, p_body: body.value, p_file: path, p_allowed: true });
    if (r.error) { toast(r.error.message, true); return; }
    toast(r.data === 'live' ? 'Shared. Thank you for helping your campus.' : 'Sent. Our team checks student files before they go live.'); celebrate(btn);
    if (location.hash === '#/library/' + cid) route(); else location.hash = '#/library/' + cid;
  }));
  return h('details', { class: 'card' }, h('summary', {}, 'Share something'), h('div', { class: 'field' }, h('span', {}, 'What is it?'), kinds), field('Course code', cc), field('Title', title), field('Text', body), uploads === false ? null : field('File: PDF or photo, up to 10 MB (optional)', file),
    h('label', { class: 'inline' }, okBox, 'I made this or I am allowed to share it. It is not a copied book, a live exam or graded work to hand in.'), btn);
}
async function library() {
  markDoor('book');
  if (!await loadCampus()) { show(needCampus()); return; }
  var r = await sb.rpc('library_shelf', { p_university: campus.id });
  if (r.error) throw r.error;
  var rows = r.data || [], find = h('input', { type: 'search', placeholder: 'Find a course, e.g. CSE110', 'aria-label': 'Find a course' }), list = h('div', { class: 'shelves' });
  function draw() {
    var t = find.value.toLowerCase().replace(/\s+/g, ''), x = rows.filter(function (c) { return !t || (c.code + c.title).toLowerCase().replace(/\s+/g, '').indexOf(t) >= 0; });
    list.replaceChildren.apply(list, x.length ? x.map(function (c) {
      return h('a', { class: 'shelf s' + (Array.from(c.code).reduce(function (a, x) { return a + x.charCodeAt(0); }, 0) % 5), href: '#/library/' + c.id }, h('strong', {}, c.code), h('span', { class: 'small' }, c.title), h('span', { class: 'small muted' }, [[c.notes, 'note'], [c.questions, 'question'], [c.materials, 'material']].filter(function (n) { return n[0] > 0; }).map(function (n) { return n[0] + ' ' + n[1] + (n[0] === 1 ? '' : 's'); }).join(', ')));
    }) : [h('p', { class: 'muted' }, rows.length ? 'No shelf for that course yet. You can start it below.' : 'The shelves are empty. Share one note and your course gets the first shelf.')]);
  }
  find.addEventListener('input', draw); draw();
  show(head(campus.short_name + ' library', 'book', 'Pick a course, open what helps, and share one thing back.'), find, list, shareForm(''));
}
async function libraryCourse(id) {
  markDoor('book');
  await loadCampus();
  var r = await sb.rpc('library_course', { p_course: id });
  if (r.error) throw r.error;
  var d = r.data;
  if (!d) { show(card('Course not found.')); return; }
  var away = memberUni() && !isStaff() && memberUni() !== d.university_id;
  if (away) { show(card(h('p', {}, 'This shelf belongs to another campus.'), h('a', { class: 'btn', href: '#/library' }, 'Open your library'))); return; }
  var kind = '', list = h('div', {}), tabs = h('div', { class: 'tabs' });
  function item(i) {
    var box = h('div', { hidden: '' }), open = h('button', { class: 'btn small' }, i.has_file ? 'Open' : 'Read');
    open.addEventListener('click', busy(open, async function () {
      if (!me.user) { login(); return; }
      if (!box.hidden) { box.hidden = true; open.textContent = i.has_file ? 'Open' : 'Read'; return; }
      var w = i.has_file ? window.open('about:blank', '_blank') : null; if (w) w.opener = null;
      var o = await sb.rpc('library_open', { p_item: i.id });
      if (o.error) { if (w) w.close(); toast(o.error.message, true); return; }
      if (o.data.body) { box.replaceChildren(h('p', { class: 'pre' }, o.data.body)); box.hidden = false; open.textContent = 'Close'; }
      if (o.data.file) { var u = await sb.storage.from('library').createSignedUrl(o.data.file, 600); if (u.error || !u.data) { if (w) w.close(); toast('The file could not be opened.', true); return; } if (w) w.location.replace(u.data.signedUrl); else location.href = u.data.signedUrl; }
    }));
    var acts = [open];
    if (me.user && !i.mine) {
      var hp = h('button', { class: 'btn small ghost' + (i.marked ? ' on' : ''), 'aria-pressed': String(!!i.marked) }, 'Helpful ' + (i.helpful || ''));
      hp.addEventListener('click', busy(hp, async function () { var x = await sb.rpc('library_helpful', { p_item: i.id }); if (x.error) { toast(x.error.message, true); return; } i.marked = !i.marked; i.helpful += i.marked ? 1 : -1; hp.textContent = 'Helpful ' + (i.helpful || ''); hp.classList.toggle('on', i.marked); hp.setAttribute('aria-pressed', String(i.marked)); if (i.marked && window.AMScene) { var b = hp.getBoundingClientRect(); window.AMScene.burst(b.left + b.width / 2, b.top, 8); } }));
      var rp = h('button', { class: 'btn small ghost' }, 'Report'); rp.addEventListener('click', busy(rp, async function () { var w2 = prompt('What is wrong with it?'); if (w2) await rpc('library_report', { p_item: i.id, p_reason: w2 }, 'Reported. Our team will look.'); }));
      acts.push(hp, rp);
    } else if (i.mine) { var rm = h('button', { class: 'btn small ghost' }, 'Remove'); rm.addEventListener('click', busy(rm, async function () { if (confirm('Remove this from the library?') && await rpc('library_remove', { p_item: i.id }, 'Removed.')) route(); })); acts.push(rm); }
    return h('div', { class: 'feed plain' }, h('div', { class: 'tags' }, tag(LIB[i.kind]), i.by_tutor ? tag('Tutor', 'good') : null, i.has_file ? tag('File') : null, i.status === 'waiting' ? tag('Being checked', 'warn') : null), h('div', { class: 'feed-t' }, i.title), i.peek ? h('p', { class: 'small' }, clip(i.peek, 160)) : null, h('p', { class: 'small muted' }, i.author + ', ' + fmtDate(i.created_at) + (i.helpful ? ', ' + i.helpful + ' found it helpful' : '')), box, h('div', { class: 'row' }, acts));
  }
  function draw() {
    tabs.replaceChildren.apply(tabs, [''].concat(Object.keys(LIB)).map(function (k) { var n = d.items.filter(function (i) { return !k || i.kind === k; }).length, b = h('button', { class: 'btn small' + (k === kind ? ' on' : ''), 'aria-pressed': String(k === kind) }, (k ? LIB[k] : 'All') + ' ' + n); b.addEventListener('click', function () { kind = k; draw(); }); return b; }));
    var x = d.items.filter(function (i) { return !kind || i.kind === kind; });
    list.replaceChildren.apply(list, x.length ? x.map(item) : [h('p', { class: 'muted' }, 'Nothing here yet. Be the first to share.')]);
  }
  draw();
  show(h('a', { class: 'btn small ghost', href: '#/library' }, 'All shelves'), h('h1', {}, d.code), h('p', { class: 'muted' }, d.title), h('div', { class: 'row gap' }, h('a', { class: 'btn small', href: '#/study/' + d.code.replace(/[^A-Za-z0-9]/g, '') }, 'Study this course'), h('a', { class: 'btn small ghost', href: '#/community' }, 'Ask a question')), tabs, list, shareForm(d.code, d.uploads));
}
async function adminLibrary(redraw) {
  var r = await sb.rpc('library_queue'); if (r.error) throw r.error;
  var wrap = h('div', {}, h('p', { class: 'muted' }, 'Check that the item is not a copied book, a live exam, graded work to hand in, or anything with personal details.'));
  if (!r.data.length) wrap.append(h('p', { class: 'muted' }, 'Nothing to check.'));
  r.data.forEach(function (i) {
    var see = h('button', { class: 'btn small ghost' }, 'Open file'), ok = h('button', { class: 'btn small' }, i.status === 'live' ? 'Keep it' : 'Approve'), no = h('button', { class: 'btn small bad' }, 'Remove');
    see.addEventListener('click', busy(see, async function () { var w = window.open('about:blank', '_blank'); if (w) w.opener = null; var o = await sb.rpc('library_open', { p_item: i.id }), u = o.data && o.data.file ? await sb.storage.from('library').createSignedUrl(o.data.file, 600) : null; if (u && u.data) { if (w) w.location.replace(u.data.signedUrl); else location.href = u.data.signedUrl; } else { if (w) w.close(); toast('The file could not be opened.', true); } }));
    ok.addEventListener('click', busy(ok, async function () { if (await rpc('library_review', { p_item: i.id, p_ok: true, p_note: null }, 'It is live.')) redraw(); }));
    no.addEventListener('click', busy(no, async function () { var n = prompt('Reason for the student'); if (n && await rpc('library_review', { p_item: i.id, p_ok: false, p_note: n }, 'Removed.')) redraw(); }));
    wrap.append(card(h('strong', {}, i.campus + ' ' + i.code + ': ' + i.title), h('p', { class: 'small muted' }, LIB[i.kind] + ' by ' + i.author + ', ' + fmtDate(i.created_at)), i.body ? h('p', { class: 'pre small' }, i.body) : null, (i.reports || []).map(function (x) { return h('p', { class: 'small err' }, 'Report: ' + x); }), h('div', { class: 'row' }, i.has_file ? see : null, ok, no)));
  });
  return wrap;
}
async function adminHelper() {
  var r = await sb.rpc('helper_missed'); if (r.error) throw r.error;
  return h('div', {}, h('p', { class: 'muted' }, 'People asked the quick helper these and it had no answer. Send the common ones to your developer to add.'), r.data.length ? r.data.map(function (q) { return h('div', { class: 'sess' }, h('span', {}, q.question), h('span', { class: 'end small muted' }, q.times + (q.times === 1 ? ' time' : ' times'))); }) : h('p', { class: 'muted' }, 'No missed questions yet.'));
}

/* ---------- Quick helper: one answer for many ways of asking ----------
   Not a chatbot that makes things up. It matches words to the fixed answers in FAQ.
   To add one: words people use (English, Banglish, Bangla), the question, the answer, a link. */
var FAQ = [
  { w: 'get paid|paid|earn|earning|income|salary|payout|taka pabo|kobe pabo|tk pabo|টাকা পাব|আয়', who: 't', q: 'How do I get paid?', a: 'After each class, tap Class delivered. Your share clears 24 hours later. You can withdraw 80% of it, and 20% stays in reserve until 7 days after the last class clears.', l: ['#/balance', 'Open my balance'] },
  { w: 'withdraw|withdrawal|cash out|cashout|bkash number|tulbo|uthabo|minimum|তুলব', who: 't', q: 'How do I withdraw money?', a: 'Open My balance, add your bKash number and request an amount. The minimum is shown there. A new number has to wait 24 hours, to protect you. Our team then sends the money.', l: ['#/balance', 'Open my balance'] },
  { w: 'commission|fee|platform fee|cut|percent|percentage|koto kate|কমিশন', who: 't', q: 'How much does Amusing Mentor keep?', a: 'FEE% of each class. You see your share before you publish a course.', l: ['#/tutor', 'Tutor page'] },
  { w: 'reserve|frozen|waiting to clear|pending balance|hold|held', who: 't', q: 'Why is some of my money waiting or frozen?', a: 'Waiting clears 24 hours after class. Reserve is 20% kept until 7 days after the last class clears. Frozen means a student reported a problem and our team is deciding.', l: ['#/balance', 'Open my balance'] },
  { w: 'miss class|missed class|missed|miss|absent|could not join|class miss|class korte parini|ক্লাস মিস', who: 's', q: 'What if I missed a class?', a: 'Open the class page and watch the recording if your tutor added one. The class still counts as taught, so message your tutor early if you know you cannot come.', l: ['#/dashboard', 'Open my classes'] },
  { w: 'tutor did not come|tutor absent|no show|tutor missed|tutor late|teacher did not|sir ashe nai|bad class|problem with class|report|complain|অভিযোগ', who: 's', q: 'What if the tutor did not come or the class was bad?', a: 'You have 24 hours after a class is marked delivered to tap Report a problem in My Activity. The money for that class freezes while our team decides. A class that never happened is not paid.', l: ['#/dashboard', 'Open My Activity'] },
  { w: 'refund|money back|return money|cancel course|leave course|taka ferot|ফেরত', who: 's', q: 'How do refunds work?', a: 'If a course stops early, every class not taught is refunded in full. For a reported class, you get back the part that was not done. Choose Return to my bKash in My Activity and our team sends it.', l: ['#/dashboard', 'Open My Activity'] },
  { w: 'how to pay|pay|payment|bkash|trxid|trx|transaction|send money|kivabe pay|পেমেন্ট|বিকাশ', who: 's', q: 'How do I pay for a course?', a: 'Open My Activity and choose Pay for this course. Send the amount by bKash to the number shown, then enter the TrxID. Classes open once our team confirms it.', l: ['#/dashboard', 'Open My Activity'] },
  { w: 'payment not confirmed|still checking|payment pending|how long payment|locked|class locked|lock', who: 's', q: 'I paid. Why are my classes still locked?', a: 'Our team checks each TrxID by hand against bKash. You get a notification when it is confirmed. If it was rejected, the reason shows under the course. Still stuck? Open a help desk ticket with your TrxID.', l: ['#/help', 'Open help desk'] },
  { w: 'pay half|half payment|half|installment|two part|second half|instalment|kisti|কিস্তি', who: 's', q: 'Can I pay in two halves?', a: 'Yes, when the tutor allows it. Pay the first half to start. When those classes are done, pay the second half to open the rest.', l: ['#/explore', 'See courses'] },
  { w: 'free trial|trial|free class|free|try|ফ্রি', who: 's', q: 'How does the free trial work?', a: 'Full courses start with 1 to 3 free classes. You pay only if you want to continue. Single-topic courses have no trial. You can have two trials open at once.', l: ['#/explore', 'Find a course'] },
  { w: 'become tutor|be a tutor|teach|apply tutor|start teaching|tutor hobo|porabo|requirement|টিউটর', who: 't', q: 'How do I become a tutor?', a: 'Apply on the tutor page, then add a course you finished with GRADE or better. Verify the grade with screenshots or a short live check, and publish your course.', l: ['#/tutor', 'Teach a course'] },
  { w: 'verify|verification|grade sheet|screenshot|transcript|live check|panel|password|id card', who: 't', q: 'How is my grade verified?', a: 'Upload unedited screenshots that show your name, ID, course and grade, or ask for a short live check. The files are deleted after review. Never give anyone your student panel password, including us.', l: ['#/tutor', 'Tutor page'] },
  { w: 'price|set price|how much charge|cost|koto taka|dam|দাম', q: 'Who decides the price?', a: 'Each tutor sets a total price for a fixed number of classes. You see both on the course page before you join. The price cannot change once students join.', l: ['#/explore', 'See prices'] },
  { w: 'find tutor|find course|search|looking for|need tutor|need help with course|khujbo|tutor lagbe|খুঁজ', who: 's', q: 'How do I find a tutor?', a: 'Search your course code in Courses. If nobody teaches it yet, post it in the Feed and tutors will send you offers.', l: ['#/explore', 'Search courses'], l2: ['#/requests', 'Post in the feed'] },
  { w: 'join class|class link|where is my class|meet|video|online class|link|class koi|ক্লাস লিংক', q: 'How do I join my class?', a: 'Open My Activity and tap Join class. It opens 15 minutes before the start. Use Join each time, because that also records your attendance.', l: ['#/dashboard', 'Open my classes'] },
  { w: 'recording|recorded|record|replay|watch again|camera|রেকর্ড', q: 'Are classes or study time recorded?', a: 'A tutor can add a class recording, and it shows on the class page. The study timer saves only your time. It never records your camera, microphone or screen.', l: ['#/study', 'Open study timer'] },
  { w: 'study time|timer|streak|hours|progress|score|marks|result|quiz|badge|activity|history|record of|স্কোর', q: 'Where do I see my time and scores?', a: 'My Activity shows your streak, study time, class time and quiz scores. My records lists everything you did, day by day.', l: ['#/dashboard', 'Open My Activity'], l2: ['#/records', 'My records'] },
  { w: 'notes|note|material|slides|pdf|library|share notes|past question|practice|sheet|নোট', q: 'Where are notes and practice questions?', a: 'In the Library, one shelf for each course at your university. Anyone on your campus can share. Files from students are checked before they go live.', l: ['#/library', 'Open the library'] },
  { w: 'ask question|question|doubt|stuck|help with problem|community|answer|প্রশ্ন', q: 'Where can I ask a study question?', a: 'Ask in the Community. Students and tutors on your campus can answer, and you pick the best one. It is free.', l: ['#/community', 'Ask the community'] },
  { w: 'assignment|do my assignment|project do|homework|exam|cheat|write my', q: 'Can someone do my assignment?', a: 'No. Tutors can explain and guide you, but finishing graded work for you breaks the rules here and at your university, and leads to a ban.', l: ['#/library', 'Find practice help'] },
  { w: 'phone number|contact|whatsapp|facebook|email tutor|number|outside|নাম্বার', q: 'Can I share my phone number?', a: 'No. Keep chats, classes and payments here. Outside contact is blocked, and outside payments cannot be refunded. Three strikes lead to a ban.', l: ['#/messages', 'Open messages'] },
  { w: 'ban|banned|strike|suspended|warning|rules', q: 'Why would an account be banned?', a: 'Harassment, sharing contact details, paid cheating, fake grades or paying outside the site. You get a warning with the reason. Three in 180 days suspends the account.', l: ['#/help', 'Ask the help desk'] },
  { w: 'review|rating|anonymous|feedback|star|রিভিউ', q: 'Are reviews anonymous?', a: 'Yes. No name or date is shown, and scores appear only after a course has 3 reviews.', l: ['#/dashboard', 'Review a course'] },
  { w: 'login|log in|sign in|account|gmail|university email|change university|লগইন', q: 'Which account should I use?', a: 'Continue with Google using your university email. You join one campus only. To change it, ask the help desk.', l: ['#/help', 'Open help desk'] },
  { w: 'human|agent|support|contact you|talk to|help desk|call|ticket|সাহায্য', q: 'How do I reach a person?', a: 'Open a ticket in the help desk. Our team replies there and you get a notification.', l: ['#/help', 'Open help desk'] }
];
function faqWords(s) { return ' ' + s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9\u0980-\u09ff]+/g, ' ').trim() + ' '; }
function faqFind(text) {
  var t = faqWords(text), tut = !!(me.profile && me.profile.role === 'tutor');
  return FAQ.map(function (f) {
    var s = 0;
    f.w.split('|').forEach(function (w) { var k = faqWords(w).trim(), multi = k.indexOf(' ') > 0, bn = /[\u0980-\u09ff]/.test(k);
      if (bn ? t.indexOf(k) >= 0 : (t.indexOf(' ' + k + ' ') >= 0 || (!multi && k.length > 3 && t.indexOf(' ' + k) >= 0))) s += multi ? 3 + k.split(' ').length : k.length > 5 ? 2 : 1.5;
      else if (multi && k.split(' ').every(function (p) { return t.indexOf(' ' + p) >= 0; })) s += 2.5; });
    if (s && f.who) s += (f.who === 't') === tut ? .4 : 0;
    return { f: f, s: s };
  }).filter(function (x) { return x.s > 0; }).sort(function (a, b) { return b.s - a.s; });
}
var helperBtn = h('button', { id: 'helperBtn', type: 'button', 'aria-label': 'Open quick helper', 'aria-expanded': 'false' }, h('span', { class: 'ic i-helper', 'aria-hidden': 'true' }));
var helperLog = h('div', { class: 'hl', 'aria-live': 'polite' }), helperIn = h('input', { maxlength: '200', placeholder: 'Ask in your own words', 'aria-label': 'Your question', enterkeyhint: 'send' });
var helperForm = h('form', { class: 'hf' }, helperIn, h('button', { class: 'btn', type: 'submit' }, 'Ask'));
var helper = h('section', { id: 'helper', role: 'dialog', 'aria-label': 'Quick helper' }, h('div', { class: 'row hh' }, h('div', {}, h('strong', {}, 'Quick helper'), h('div', { class: 'small muted' }, 'Instant answers from our guide')), h('button', { class: 'btn small ghost end', type: 'button', onclick: function () { closeHelper(); } }, 'Close')), helperLog, helperForm);
document.body.append(helper, helperBtn);
function chips(list) { return h('div', { class: 'tags' }, list.map(function (f) { var b = h('button', { class: 'btn small ghost', type: 'button' }, f.q); b.addEventListener('click', function () { helperAsk(f.q, f); }); return b; })); }
function helperStart() {
  var tut = !!(me.profile && me.profile.role === 'tutor'), pick = FAQ.filter(function (f) { return tut ? f.who === 't' : f.who === 's' || !f.who; }), i = Math.floor(Math.random() * 3);
  helperLog.append(h('div', { class: 'hm' }, h('p', {}, 'Ask about classes, money, trials, notes or your account. Try one:'), chips([pick[0], pick[2], pick[3 + i], pick[7 + i]].filter(Boolean))));
}
function helperAsk(text, exact) {
  var hits = exact ? [{ f: exact, s: 9 }] : faqFind(text), out = h('div', { class: 'hm' }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {})));
  helperLog.append(h('div', { class: 'hm me' }, text), out);
  helperLog.scrollTop = helperLog.scrollHeight;
  setTimeout(async function () {
    var top = hits[0];
    if (top && top.s >= 1.5) {
      var f = top.f, fee = f.a.indexOf('FEE') === 0 ? await getFee().catch(function () { return 10; }) : 10, near = hits.slice(1, 4).map(function (x) { return x.f; });
      if (near.length < 2) near = near.concat(FAQ.filter(function (x) { return x !== f && near.indexOf(x) < 0 && x.who === f.who; }).slice(0, 2 - near.length));
      out.replaceChildren(h('strong', {}, f.q), h('p', {}, f.a.replace('FEE', fee).replace('GRADE', MIN_GRADE)), h('div', { class: 'row' }, [f.l, f.l2].filter(Boolean).map(function (l) { return h('a', { class: 'btn small', href: l[0] }, l[1]); })), h('p', { class: 'small muted' }, 'People also ask'), chips(near));
    } else {
      out.replaceChildren(h('p', {}, 'I do not have an answer for that yet. The help desk can, or your campus community if it is about a course.'), h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/help' }, 'Ask the help desk'), h('a', { class: 'btn small ghost', href: '#/community' }, 'Ask the community')));
      if (me.user) sb.rpc('helper_miss', { p_question: text }).then(function () {}, function () {});
    }
    out.classList.add('in');
    out.previousSibling.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, 420);
}
function openHelper() { markDoor('bulb'); if (!helperLog.childNodes.length) helperStart(); helper.classList.add('open'); helperBtn.setAttribute('aria-expanded', 'true'); if (window.matchMedia('(hover: hover)').matches) setTimeout(function () { helperIn.focus(); }, 60); }
function closeHelper() { helper.classList.remove('open'); helperBtn.setAttribute('aria-expanded', 'false'); }
helperBtn.addEventListener('click', function () { if (helper.classList.contains('open')) closeHelper(); else openHelper(); });
helperForm.addEventListener('submit', function (ev) { ev.preventDefault(); var t = helperIn.value.trim(); if (t.length < 2) return; helperIn.value = ''; helperAsk(t); });
helperLog.addEventListener('click', function (ev) { if (ev.target.closest('a')) closeHelper(); });
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && helper.classList.contains('open')) { closeHelper(); helperBtn.focus(); } });

/* ---------- Campuses ---------- */
var unisCache = null;
var campus = null;
async function getUnis() {
  if (unisCache) return unisCache;
  var r = await sb.from('universities').select('id,short_name,name').eq('is_active', true).order('name');
  if (r.error) throw r.error;
  unisCache = r.data || [];
  return unisCache;
}
function slug(u) { return String(u.short_name || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function savedCampus() { try { return localStorage.getItem('am_campus') || ''; } catch (e) { return ''; } }
function saveCampus(s) { try { localStorage.setItem('am_campus', s); } catch (e) { /* storage unavailable */ } }
function memberUni() { return me.profile && me.profile.university_id; }
async function loadCampus() {
  var us = await getUnis(), own = memberUni(), s = savedCampus();
  campus = us.filter(function (u) { return own && !isStaff() ? u.id === own : slug(u) === s; })[0] || null;
  document.body.setAttribute('data-campus', campus ? slug(campus) : '');
  return campus;
}
function uniPicker() {
  var us = sel((unisCache || []).map(function (u) { return [u.id, u.name]; }), campus ? campus.id : '');
  var sv = h('button', { class: 'btn' }, 'Join this campus');
  sv.addEventListener('click', busy(sv, async function () {
    var e = await sb.from('profiles').update({ university_id: us.value }).eq('id', me.user.id);
    if (e.error) { toast(e.error.message, true); return; }
    await loadMe(); route();
  }));
  return card(h('h3', {}, 'Which university are you at?'), h('p', { class: 'small muted' }, 'Sign in with your university email. You can join one campus only.'), field('University', us), sv);
}
/* Returns a card to show instead of a form, or null when the person may take part. */
function gate(msg) {
  if (!me.user) return needLogin(msg);
  if (!memberUni()) return uniPicker();
  return null;
}
async function gateway() {
  var us = await getUnis();
  document.body.setAttribute('data-campus', '');
  function step(n, t, d) { return h('li', {}, h('b', {}, n), h('div', {}, h('strong', {}, t), h('p', { class: 'small muted' }, d))); }
  show(
    h('section', { class: 'hero gate' },
      h('h1', {}, 'The senior who passed it can teach it'),
      h('p', {}, 'Learn from verified students at your own university, or teach a course you already finished.'),
      stage(['cap', 'book', 'bulb'], 'Drag them around'),
      h('h2', { class: 'gate-q' }, 'Where do you study?'),
      h('div', { class: 'gate-unis' }, us.map(function (u) {
        return h('a', { class: 'gate-uni g-' + slug(u), href: '#/at/' + slug(u) }, h('span', { class: 'small' }, 'Mentors at'), h('strong', {}, u.short_name), h('span', { class: 'small' }, u.name));
      }))),
    h('div', { class: 'two bare' },
      h('section', { class: 'card' }, h('h2', {}, 'If you want to learn'), h('ol', { class: 'steps' },
        step('1', 'Find your course', 'Search by course code, or post what you need.'),
        step('2', 'Try it free', 'Meet the tutor before you pay anything.'),
        step('3', 'Pay safely', 'Classes that are not taught are refunded.'))),
      h('section', { class: 'card' }, h('h2', {}, 'If you want to teach'), h('ol', { class: 'steps' },
        step('1', 'Pick a course you finished', 'You need ' + MIN_GRADE + ' or better.'),
        step('2', 'Verify your grade', 'By live check or screenshots. We never ask for your student panel password.'),
        step('3', 'Teach and get paid', 'Each class clears 24 hours after you teach it.')))),
    h('p', { class: 'small muted' }, 'Independent student service. Not affiliated with or endorsed by any university.'));
}
async function atCampus(s) {
  var us = await getUnis();
  var u = us.filter(function (x) { return slug(x) === s; })[0];
  if (!u) { show(card('Campus not found.')); return; }
  if (memberUni() && !isStaff() && memberUni() !== u.id) { toast('Your account belongs to another campus.', true); location.replace('#/'); return; }
  saveCampus(s);
  await loadCampus(); renderNav();
  renderSide().catch(function () {});
  return campusHome();
}
async function home() { await loadCampus(); return campus ? campusHome() : gateway(); }
function needCampus() {
  return card(h('h2', {}, 'Choose your campus first'), h('p', { class: 'muted' }, 'Courses, feed and community are separate for each university.'), h('div', { class: 'row' }, (unisCache || []).map(function (u) { return h('a', { class: 'btn', href: '#/at/' + slug(u) }, u.short_name); })));
}
function campusOffers(limit) {
  return sb.from('offerings').select(OFFER_SEL.replace('courses(', 'courses!inner(')).eq('status', 'active').eq('courses.university_id', campus.id).order('created_at', { ascending: false }).limit(limit);
}
function campusRequests(limit) {
  return sb.from('course_requests').select('id,title,details,budget_bdt,mode,created_at,universities(short_name),courses(code)').eq('status', 'open').eq('university_id', campus.id).order('created_at', { ascending: false }).limit(limit);
}
async function campusHome() {
  var res = await Promise.all([campusOffers(30), campusRequests(4), sb.rpc('community_list', { p_university: campus.id, p_course: null }), getStats(), getFee()]);
  if (res[0].error) throw res[0].error;
  var offs = (res[0].data || []).sort(byRating), reqs = res[1].data || [], qs = (res[2].data || []).slice(0, 4), stats = res[3], fee = res[4];
  var q = h('input', { type: 'search', placeholder: 'Course code or name, e.g. CSE110', maxlength: '60', 'aria-label': 'Search courses' });
  var go = h('button', { class: 'btn light', type: 'submit' }, 'Search');
  var f = h('form', { class: 'hero-search' }, q, go);
  f.addEventListener('submit', function (ev) { ev.preventDefault(); searchQ = q.value.trim(); location.hash = '#/explore'; });
  function sec(title, href, more, items, empty) {
    return [h('div', { class: 'sec-h' }, h('h2', {}, title), h('a', { href: href }, more)), items.length ? h('div', { class: 'sheet' }, items) : h('p', { class: 'muted' }, empty)];
  }
  show(h('section', { class: 'hero' }, h('p', { class: 'hero-unis' }, campus.name), h('h1', {}, 'Mentors at ' + campus.short_name),
      h('p', {}, 'Course help from ' + campus.short_name + ' students who already passed it.'), f,
      stage(Object.keys(DOORS), 'Drag them. Tap one to go in.')),
    tutorPitch(fee),
    sec('Courses', '#/explore', 'See all', offs.slice(0, 6).map(function (o) { return mentorCard(o, stats); }), 'The first tutors are joining now. Post what you need and they will see it.'),
    sec('Students need help with', '#/requests', 'Open feed', reqs.map(feedReq), 'No open requests yet.'),
    sec('Community questions', '#/community', 'Open community', qs.map(questionCard), 'Ask the first question on this campus.'),
    h('p', { class: 'small muted' }, 'Not affiliated with or endorsed by ' + campus.name + '. ', !memberUni() || isStaff() ? h('a', { href: '#/start' }, 'Change university') : null));
}

/* ---------- Community: students and tutors answer ---------- */
function questionCard(p) {
  return h('a', { class: 'feed', href: '#/question/' + p.id },
    h('div', { class: 'feed-t' }, p.title), h('p', { class: 'small' }, clip(p.body, 160)),
    h('div', { class: 'small muted' }, (p.code ? p.code + ', ' : '') + p.author + ', ' + fmtDate(p.created_at) + '. ', h('span', { class: p.solved ? 'yes' : '' }, p.solved ? 'Solved, ' + p.answers + ' answer' + (p.answers === 1 ? '' : 's') : p.answers ? p.answers + ' answer' + (p.answers === 1 ? '' : 's') : 'No answer yet')));
}
async function community() {
  markDoor('talk');
  if (!await loadCampus()) { show(needCampus()); return; }
  var r = await sb.rpc('community_list', { p_university: campus.id, p_course: null });
  if (r.error) throw r.error;
  var rows = r.data || [], list = h('div', { class: 'sheet' });
  var find = h('input', { type: 'search', placeholder: 'Search questions or a course code', 'aria-label': 'Search questions' });
  function draw() {
    var t = find.value.toLowerCase().replace(/\s+/g, '');
    var x = rows.filter(function (p) { return !t || [p.title, p.body, p.code].join(' ').toLowerCase().replace(/\s+/g, '').indexOf(t) >= 0; });
    list.replaceChildren.apply(list, x.length ? x.map(questionCard) : [h('p', { class: 'muted' }, rows.length ? 'No question matches that.' : 'No questions yet. Ask the first one.')]);
  }
  find.addEventListener('input', draw); draw();
  var form = gate('Log in to ask or answer. Anyone can read.');
  if (!form) {
    var code = h('input', { maxlength: '12', placeholder: 'e.g. CSE110' }), title = h('input', { maxlength: '150', placeholder: 'What are you stuck on?' }), body = h('textarea', { maxlength: '3000', placeholder: 'Explain what you tried and where it goes wrong' });
    var btn = h('button', { class: 'btn' }, 'Ask the campus');
    btn.addEventListener('click', busy(btn, async function () {
      var cid = await findCourse(code.value);
      if (cid === false) return;
      var id = await rpc('community_ask', { p_course: cid, p_title: title.value, p_body: body.value }, 'Question posted.');
      if (id) location.hash = '#/question/' + id;
    }));
    form = h('details', { class: 'card' }, h('summary', {}, 'Ask a question'), field('Course code (optional)', code), field('Question', title), field('Details', body), btn);
  }
  show(head(campus.short_name + ' community', 'talk', 'Ask for help understanding, not for finished graded work.'), form, find, list);
}
async function question(id) {
  var r = await sb.rpc('community_thread', { p_post: id });
  if (r.error) throw r.error;
  var p = r.data;
  if (!p) { show(card('This question is not available.')); return; }
  var mod = isStaff();
  function hide(kind, pid) {
    if (!mod) return null;
    var b = h('button', { class: 'btn small bad' }, 'Hide');
    b.addEventListener('click', busy(b, async function () { if (confirm('Hide this from everyone?') && await rpc('community_hide', { p_kind: kind, p_id: pid }, 'Hidden.')) { if (kind === 'post') location.hash = '#/community'; else route(); } }));
    return b;
  }
  var form = gate('Log in to answer this question.');
  if (!form && memberUni() !== p.university_id) form = card('Only students of that campus can answer.');
  if (!form) {
    var ta = h('textarea', { maxlength: '3000', placeholder: 'Explain it the way you wish someone had explained it to you' }), b = h('button', { class: 'btn' }, 'Post answer');
    b.addEventListener('click', busy(b, async function () { if (await rpc('community_answer', { p_post: id, p_body: ta.value }, 'Answer posted.')) route(); }));
    form = card(field('Your answer', ta), b);
  }
  show(h('a', { class: 'btn small ghost', href: '#/community' }, 'Back'), h('h1', {}, p.title),
    h('p', { class: 'small muted' }, (p.code ? p.code + ', ' : '') + p.author + ', ' + fmtDate(p.created_at)), card(h('p', { class: 'pre' }, p.body), hide('post', p.id)),
    h('h2', {}, p.answers.length + ' answer' + (p.answers.length === 1 ? '' : 's')),
    p.answers.map(function (a) {
      var best = null;
      if (p.mine && !a.best) { best = h('button', { class: 'btn small ghost' }, 'Mark as best'); best.addEventListener('click', busy(best, async function () { if (await rpc('community_best', { p_answer: a.id }, 'Marked as best.')) route(); })); }
      return h('div', { class: 'feed' + (a.best ? ' ok' : '') }, h('div', { class: 'row' }, h('strong', {}, a.author), a.is_tutor ? tag('Tutor') : null, a.best ? tag('Best answer', 'good') : null, h('span', { class: 'small muted' }, fmtDate(a.created_at))), h('p', { class: 'pre' }, a.body), h('div', { class: 'row' }, best, hide('answer', a.id)));
    }), form);
}

/* ---------- Feed: requests and tutor offers ---------- */
async function requests() {
  markDoor('pencil');
  if (!await loadCampus()) { show(needCampus()); return; }
  var isTutor = !!(me.profile && me.profile.role === 'tutor');
  var res = await Promise.all([campusRequests(100),
    isTutor ? sb.from('offerings').select('id,price_bdt,courses(code,title)').eq('tutor_id', me.user.id).eq('status', 'active') : { data: [] },
    me.user ? sb.rpc('my_offers') : { data: [] }, interests()]);
  var it = res[3];
  if (res[0].error) throw res[0].error;
  function codeOf(r) { return r.courses ? r.courses.code : ((r.title || '').match(/[A-Za-z]{2,4}\s?\d{2,4}/) || [''])[0]; }
  var items = (res[0].data || []).slice().sort(function (a, b) { return matchScore(codeOf(b), it) - matchScore(codeOf(a), it); }), mine = res[1].data || [], offers = res[2].data || [];
  var form = gate('Log in to post what you need. Anyone can look around.');
  if (!form && !isTutor) {
    var code = h('input', { maxlength: '12', placeholder: 'e.g. CSE110' });
    var title = h('input', { maxlength: '150', placeholder: 'e.g. Need help with loops' });
    var det = h('textarea', { maxlength: '2000', placeholder: 'Topics, free days and times, anything useful' });
    var bud = h('input', { type: 'number', min: '0', placeholder: 'Your budget in BDT' });
    var post = h('button', { class: 'btn' }, 'Post request');
    post.addEventListener('click', busy(post, async function () {
      var cid = await findCourse(code.value);
      if (cid === false) return;
      var e = await sb.from('course_requests').insert({ student_id: me.user.id, university_id: campus.id, course_id: cid, title: title.value.trim(), details: det.value.trim() || null, budget_bdt: bud.value ? Number(bud.value) : null, mode: 'online' });
      if (e.error) { toast(e.error.message, true); return; }
      toast('Request posted.'); route();
    }));
    form = h('details', { class: 'card' }, h('summary', {}, 'Post what you need'), field('Course code (optional)', code), field('Title', title), field('Details', det), field('Budget (BDT)', bud), post);
  }
  function offerForm(r) {
    if (!isTutor) return null;
    if (!mine.length) return h('p', { class: 'small muted' }, 'Publish a course card to send offers.');
    var c = sel(mine.map(function (o) { return [o.id, o.courses.code + ', ' + taka(o.price_bdt)]; }), '');
    var m = h('textarea', { maxlength: '600', placeholder: 'How would you help this student?' }), b = h('button', { class: 'btn small' }, 'Send offer');
    b.addEventListener('click', busy(b, async function () { if (await rpc('send_offer', { p_request: r.id, p_offering: c.value, p_message: m.value }, 'Offer sent. The course starts if the student accepts.')) route(); }));
    return h('details', {}, h('summary', {}, 'Send an offer'), field('Your course', c), field('Message', m), b);
  }
  var offerCards = offers.map(function (o) {
    var y = h('button', { class: 'btn small' }, 'Accept and join'), n = h('button', { class: 'btn small ghost' }, 'Decline');
    y.addEventListener('click', busy(y, async function () { if (await rpc('answer_offer', { p_offer: o.id, p_accept: true }, 'You joined the course.')) location.hash = '#/dashboard'; }));
    n.addEventListener('click', busy(n, async function () { if (await rpc('answer_offer', { p_offer: o.id, p_accept: false }, 'Declined.')) route(); }));
    return h('div', { class: 'feed ok' }, h('div', { class: 'small muted' }, 'Offer for: ' + o.title), h('div', { class: 'feed-t' }, o.display_name + ', ' + o.code), h('div', { class: 'small' }, stars(o.rating_public, o.rating_count) + ', ' + taka(o.price_bdt)), h('p', {}, o.message), h('div', { class: 'row' }, y, n, h('a', { href: '#/offer/' + o.offering_id }, 'See course')));
  });
  show(head(campus.short_name + ' feed', 'pencil', isTutor ? 'Students at your campus need help with these.' : 'Post what you need. Tutors send offers, and you choose.'),
    offerCards.length ? [h('h2', {}, 'Offers for you'), offerCards] : null, form,
    items.length ? h('div', { class: 'sheet' }, items.map(function (r) { var c = feedReq(r, true), ms = matchScore(codeOf(r), it); if (ms) c.prepend(tag(ms === 3 ? 'You teach this' : ms === 2 ? 'Your interest' : 'Your department', 'good')); var f = offerForm(r); if (f) c.append(f); return c; })) : h('p', { class: 'muted' }, 'No open requests right now.'));
}

/* ---------- Money: student side ---------- */
var REFUND_WHY = { untaught: 'Classes that were not taught', class: 'A class you reported', reserve: 'A late complaint we upheld' };
async function classMoney() {
  var r = await sb.rpc('my_class_money');
  if (r.error || !r.data) return { cards: [] };
  var d = r.data, out = [];
  (d.classes || []).forEach(function (c) {
    var ok = h('button', { class: 'btn small' }, 'Class was fine'), bad = h('button', { class: 'btn small ghost' }, 'Report a problem');
    ok.addEventListener('click', busy(ok, async function () { if (await rpc('class_feedback', { p_earning: c.id, p_ok: true, p_reason: null }, 'Thanks.')) route(); }));
    var why = h('textarea', { maxlength: '1000', placeholder: 'What went wrong? For example: the tutor left after 20 minutes' }), send = h('button', { class: 'btn small bad' }, 'Send report');
    var box = h('div', { hidden: 'hidden' }, field('What went wrong?', why), send);
    bad.addEventListener('click', function () { box.hidden = !box.hidden; });
    send.addEventListener('click', busy(send, async function () { if (await rpc('class_feedback', { p_earning: c.id, p_ok: false, p_reason: why.value }, 'Reported. The money for this class is frozen until our team decides.')) route(); }));
    out.push(card(h('strong', {}, 'How was ' + c.code + ' on ' + fmtDate(c.starts_at) + '?'), h('p', { class: 'small muted' }, 'Answer within ', countdown(c.clears_at, ''), '. After that the tutor is paid for this class.'), h('div', { class: 'row' }, ok, bad), box));
  });
  (d.refunds || []).forEach(function (f) {
    var body = [h('div', { class: 'row' }, h('strong', {}, 'Refund ' + taka(f.amount)), h('span', { class: 'small muted' }, REFUND_WHY[f.source] || ''))];
    if (f.status === 'waiting_choice') {
      if (d.credit_enabled) {
        var cr = h('button', { class: 'btn' }, 'Use it for another course');
        cr.addEventListener('click', busy(cr, async function () { if (await rpc('choose_refund', { p_refund: f.id, p_choice: 'credit', p_number: null }, 'Saved as course credit.')) route(); }));
        body.push(cr);
      }
      var n = h('input', { inputmode: 'numeric', maxlength: '16', placeholder: '01XXXXXXXXX' }), b = h('button', { class: 'btn ghost' }, 'Return to my bKash');
      b.addEventListener('click', busy(b, async function () { if (confirm('Send ' + taka(f.amount) + ' to ' + n.value + '? This number cannot be changed here later.') && await rpc('choose_refund', { p_refund: f.id, p_choice: 'bkash', p_number: n.value }, 'Requested. Our team will send it.')) route(); }));
      body.push(field('Your bKash number', n), b);
    } else body.push(h('p', { class: 'small' }, f.status === 'paid' ? 'Sent to your bKash. TrxID ' + f.payout_trx : f.status === 'credited' ? 'Kept as course credit.' : 'Our team is sending this to your bKash.'));
    out.push(card.apply(null, body));
  });
  if (d.credit_enabled && Number(d.credit) > 0) out.unshift(card(h('strong', {}, 'Course credit: ' + taka(d.credit))));
  return Object.assign({}, d, { cards: out });
}

/* ---------- Money: tutor side ---------- */
async function balance() {
  if (!me.user) { show(needLogin('Log in to see your balance.')); return; }
  if (!me.profile || me.profile.role !== 'tutor') { show(card('Balance is for approved tutors.')); return; }
  var r = await sb.rpc('my_balance');
  if (r.error) throw r.error;
  var b = r.data;
  function box(label, v, note) { return h('div', { class: 'money' }, h('span', { class: 'small muted' }, label), h('b', {}, taka(v)), h('span', { class: 'small muted' }, note)); }
  var amt = h('input', { type: 'number', min: String(b.min_withdraw), max: String(b.available), step: '0.01', placeholder: 'Amount in BDT' }), go = h('button', { class: 'btn' }, 'Request withdrawal');
  go.addEventListener('click', busy(go, async function () { if (await rpc('request_withdrawal', { p_amount: Number(amt.value) }, 'Requested. Our team will review and pay it.')) route(); }));
  var num = h('input', { inputmode: 'numeric', maxlength: '16', placeholder: '01XXXXXXXXX' }), sn = h('button', { class: 'btn ghost' }, b.number_end ? 'Change number' : 'Save number');
  sn.addEventListener('click', busy(sn, async function () { if (await rpc('set_payout_number', { p_number: num.value }, 'Saved. Withdrawals open in 24 hours.')) route(); }));
  show(h('h1', {}, 'My balance'),
    h('section', { class: 'hero' }, h('p', {}, 'Available to withdraw'), h('h1', {}, taka(b.available)), h('p', {}, 'Minimum withdrawal ' + taka(b.min_withdraw))),
    h('div', { class: 'moneys' }, box('Waiting to clear', b.waiting, 'Clears 24 hours after class'), box('In reserve', b.reserve, 'Released 7 days after the last class clears'), box('Frozen', b.frozen, 'A student reported a problem'), box('Requested', b.requested, 'Being checked'), box('Withdrawn', b.withdrawn, 'Already sent to you')),
    h('div', { class: 'two' },
      card(h('h3', {}, 'Withdraw'), b.number_end ? [field('Amount', amt), go] : h('p', { class: 'muted' }, 'Add your bKash number first.')),
      card(h('h3', {}, 'bKash number'), b.number_end ? h('p', {}, 'Ends in ' + b.number_end) : null, field(b.number_end ? 'New number' : 'Number', num), sn, h('p', { class: 'small muted' }, 'Only our payment team sees it. Changing it pauses withdrawals for 24 hours to protect you.'))),
    h('h2', {}, 'Earned by course'), b.courses.length ? b.courses.map(function (c) { return h('div', { class: 'sess' }, h('strong', {}, c.code), h('span', { class: 'muted small' }, c.classes + ' student classes'), h('span', { class: 'end' }, taka(c.earned))); }) : h('p', { class: 'muted' }, 'Mark a class as delivered to start earning.'),
    h('h2', {}, 'Withdrawals'), b.history.length ? b.history.map(function (w) { return h('div', { class: 'sess' }, badge(w.status), h('strong', {}, taka(w.amount)), h('span', { class: 'small muted' }, fmtDate(w.created_at) + (w.payout_trx ? ', TrxID ' + w.payout_trx : '') + (w.note ? ', ' + w.note : ''))); }) : h('p', { class: 'muted' }, 'None yet.'));
}

/* ---------- Money and users: admin side ---------- */
async function adminMoney(redraw) {
  var r = await sb.rpc('admin_money');
  if (r.error) throw r.error;
  var d = r.data, wrap = h('div', {});
  function act(text, cls, fn, args, ok) { var b = h('button', { class: 'btn small ' + cls }, text); b.addEventListener('click', busy(b, async function () { var a = args(); if (a && await rpc(fn, a, ok)) redraw(); })); return b; }
  function trx(q, id, key) { return function () { var t = prompt(q); if (!t) return null; var a = { p_trx: t }; a[key] = id; return a; }; }
  wrap.append(h('div', { class: 'moneys' }, [['Collected', d.collected], ['Owed to tutors', d.owed], ['Paid to tutors', d.withdrawn], ['Refunded', d.refunded], ['Commission earned', d.commission]].map(function (x) { return h('div', { class: 'money' }, h('span', { class: 'small muted' }, x[0]), h('b', {}, taka(x[1]))); })));
  function sec(t, rows, fn) { wrap.append(h('h2', {}, t + ' (' + rows.length + ')')); if (!rows.length) wrap.append(h('p', { class: 'muted small' }, 'Nothing waiting.')); rows.forEach(function (x) { wrap.append(fn(x)); }); }
  sec('Withdrawals', d.withdrawals, function (w) {
    return card(h('div', { class: 'row' }, badge(w.status), h('strong', {}, taka(w.amount)), h('span', {}, (w.tutor || 'Tutor') + ', bKash ' + w.number)), h('div', { class: 'row' }, w.status === 'requested'
      ? [act('Approve', '', 'review_withdrawal', function () { return { p_id: w.id, p_ok: true, p_note: null }; }, 'Approved. Now send the money.'), act('Reject', 'bad', 'review_withdrawal', function () { var n = prompt('Reason for the tutor'); return n ? { p_id: w.id, p_ok: false, p_note: n } : null; }, 'Rejected.')]
      : act('I sent it: enter TrxID', '', 'pay_withdrawal', trx('bKash TrxID of the payment you sent', w.id, 'p_id'), 'Ticked as paid.')));
  });
  sec('Reported classes', d.problems, function (e) {
    var pc = sel([['100', '100%: fully done'], ['75', '75%'], ['50', '50%'], ['25', '25%'], ['0', '0%: not done']], '50');
    return card(h('strong', {}, e.code + ', ' + fmtDT(e.starts_at)), h('p', { class: 'small muted' }, 'Student ' + e.student + ', tutor ' + (e.tutor || '') + ', class worth ' + taka(e.gross)), h('p', { class: 'pre' }, e.problem), h('p', { class: 'small' }, 'Tutor joined: ' + (e.tutor_joined ? fmtDT(e.tutor_joined) : 'not seen') + ', Student joined: ' + (e.student_joined ? fmtDT(e.student_joined) : 'not seen')), field('How much of the class was done?', pc), act('Decide', '', 'decide_class_problem', function () { return confirm('The tutor is paid ' + pc.value + '% and the student is refunded the rest. Continue?') ? { p_earning: e.id, p_percent: Number(pc.value) } : null; }, 'Decided.'));
  });
  sec('Student refunds', d.refunds, function (f) {
    return card(h('div', { class: 'row' }, h('strong', {}, taka(f.amount)), h('span', {}, f.student + (f.bkash_number ? ', bKash ' + f.bkash_number : ''))), h('p', { class: 'small muted' }, REFUND_WHY[f.source] + ', ' + fmtDate(f.created_at)), f.status === 'requested' ? act('I sent it: enter TrxID', '', 'pay_refund', trx('bKash TrxID of the refund you sent', f.id, 'p_refund'), 'Refund ticked as paid.') : h('p', { class: 'small' }, 'Waiting for the student to choose.'));
  });
  sec('Paid courses running', d.courses, function (c) {
    return card(h('strong', {}, c.code + ', ' + c.student), h('p', { class: 'small muted' }, 'Tutor ' + (c.tutor || '') + ', ' + c.taught + ' of ' + c.classes + ' classes, paid ' + taka(c.paid)), h('div', { class: 'row' },
      act('Stop and refund untaught classes', 'bad', 'stop_course', function () { var n = prompt('Why is this course stopping?'); return n ? { p_enrollment: c.enrollment_id, p_reason: n } : null; }, 'Stopped. The refund is ready for the student.'),
      act('Refund from reserve', 'ghost', 'refund_from_reserve', function () { var a = prompt('Amount in BDT'); var n = a && prompt('Reason'); return n ? { p_enrollment: c.enrollment_id, p_amount: Number(a), p_reason: n } : null; }, 'Refund created.')));
  });
  return wrap;
}
async function adminUsers() {
  var q = h('input', { type: 'search', placeholder: 'Name or email', 'aria-label': 'Search users' }), list = h('div', {});
  async function load() {
    var r = await sb.rpc('admin_users', { p_query: q.value });
    if (r.error) { toast(r.error.message, true); return; }
    list.replaceChildren.apply(list, (r.data || []).map(function (u) {
      var b = h('button', { class: 'btn small ' + (u.is_banned ? 'ghost' : 'bad') }, u.is_banned ? 'Restore' : 'Ban');
      b.addEventListener('click', busy(b, async function () { var n = prompt('Reason'); if (n && await rpc('set_ban', { p_user: u.id, p_ban: !u.is_banned, p_reason: n }, 'Saved.')) load(); }));
      var stk = h('button', { class: 'btn small ghost' }, 'Give strike');
      stk.addEventListener('click', busy(stk, async function () { var n = prompt('Reason (the user sees this)'); if (n && await rpc('give_strike', { p_user: u.id, p_reason: n }, 'Strike given. Three in 180 days suspends the account.')) load(); }));
      return h('div', { class: 'sess' }, h('span', {}, h('strong', {}, u.full_name || 'No name'), h('span', { class: 'small muted' }, ' ' + u.email)), tag(u.role), u.short_name ? tag(u.short_name) : null, u.is_banned ? tag('Banned', 'hot') : null, u.strikes ? tag(u.strikes + ' of 3 strikes', 'warn') : null, u.role === 'admin' ? null : [stk, b]);
    }));
  }
  q.addEventListener('input', debounce(load, 300)); load();
  return h('div', {}, q, list);
}

async function explore() {
  markDoor('cap');
  if (!await loadCampus()) { show(needCampus()); return; }
  var res = await Promise.all([campusOffers(200), getStats(), interests()]);
  var it = res[2];
  if (res[0].error) throw res[0].error;
  var offs = res[0].data || [], stats = res[1];
  var f = { q: searchQ, scope: '', pm: '', max: '' };
  var list = h('div', { class: 'sheet' });
  var count = h('p', { class: 'muted small' });
  function draw() {
    var rows = offs.filter(function (x) {
      var c = x.courses || {}, t = x.tutor_profiles || {};
      var text = [c.code, c.title, x.display_title, x.topic, t.display_name, x.description].join(' ').toLowerCase().replace(/\s+/g, '');
      var q = f.q.toLowerCase().replace(/\s+/g, '');
      return (!q || text.indexOf(q) >= 0) &&
        (!f.scope || (x.services || []).indexOf(f.scope) >= 0 || (f.scope === 'topic' && x.kind === 'topic')) &&
        (!f.pm || x.price_model === f.pm) &&
        (!f.max || x.price_bdt <= Number(f.max));
    });
    rows.sort(function (a, b) { return matchScore((b.courses || {}).code, it) - matchScore((a.courses || {}).code, it) || byRating(a, b); });
    count.textContent = rows.length + ' result' + (rows.length === 1 ? '' : 's');
    list.replaceChildren.apply(list, rows.length ? rows.map(function (o) { return mentorCard(o, stats); }) : [h('p', { class: 'muted' }, 'Nothing here yet. Try different filters, or post a request.')]);
  }
  function bind(el, k) { el.addEventListener('input', function () { f[k] = el.value; draw(); }); return el; }
  var qi = h('input', { type: 'search', placeholder: 'Search course, code or tutor', maxlength: '60' });
  qi.value = searchQ;
  var bar = h('div', { class: 'filters' },
    bind(qi, 'q'),
    bind(sel([['', 'Any service']].concat(Object.entries(SERVICE_NAMES), [['topic', 'One topic only']]), ''), 'scope'),
    bind(sel([['', 'Group or private']].concat(Object.entries(PRICE_MODELS)), ''), 'pm'),
    bind(h('input', { type: 'number', min: '0', placeholder: 'Max price' }), 'max'));
  show(head('Courses at ' + campus.short_name, 'cap', 'Taught by students who finished them with ' + MIN_GRADE + ' or better.'), bar, count, list);
  draw();
}

/* ---------- Offer detail ---------- */
async function offer(id) {
  var r = await sb.from('offerings').select('*,courses(code,title,university_id,universities(name)),tutor_profiles(user_id,display_name,bio,rating_public,rating_count)').eq('id', id).maybeSingle();
  if (r.error) throw r.error;
  var o = r.data;
  if (!o) { show(card('This offering is not available.')); return; }
  var res = await Promise.all([
    sb.rpc('course_ratings', { p_tutor: o.tutor_id }),
    sb.from('tutor_credentials_public').select('grade,instructor_name,term,verified').eq('tutor_id', o.tutor_id).eq('course_id', o.course_id).maybeSingle(),
    getStats()
  ]);
  var rv = res[0], cr = res[1].data, stats = res[2];
  var c = o.courses || {}, t = o.tutor_profiles || {};
  var enrollBtn = h('button', { class: 'btn' }, o.trial_classes === 0 ? 'Join this course' : 'Start free trial: ' + trialLabel(o));
  enrollBtn.addEventListener('click', busy(enrollBtn, async function () {
    if (!me.user) { login(); return; }
    if (!memberUni()) { await getUnis(); show(uniPicker()); return; }
    var ok = await rpc('enroll_in_offering', { p_offering_id: id }, 'You joined the course.');
    if (ok) location.hash = '#/dashboard';
  }));
  var qBox = null;
  if (me.user) {
    var ta = h('textarea', { maxlength: '2000', placeholder: 'Ask this mentor a question' });
    var sendBtn = h('button', { class: 'btn small' }, 'Send question');
    sendBtn.addEventListener('click', busy(sendBtn, async function () {
      var e = await sb.from('questions').insert({ student_id: me.user.id, tutor_id: o.tutor_id, offering_id: id, body: ta.value.trim() });
      if (e.error) { toast(e.error.message, true); return; }
      ta.value = ''; toast('Question sent. The answer will appear in My courses.');
    }));
    qBox = card(h('h3', {}, 'Ask the mentor'), ta, h('div', { class: 'row' }, sendBtn));
  }
  var starts = null;
  if (o.starts_at) {
    var future = new Date(o.starts_at) > new Date();
    starts = h('p', {}, h('strong', {}, 'Course starts: '), fmtDT(o.starts_at), o.duration_weeks ? ', ' + o.duration_weeks + ' weeks' : '', ' ', future ? countdown(o.starts_at, 'in ') : h('span', { class: 'muted small' }, '(already started, you can still join)'));
  }
  var gradeLine = null;
  if (cr) gradeLine = h('p', { class: 'small' }, 'Took this course' + (cr.instructor_name ? ' under ' + cr.instructor_name : '') + (cr.term ? ' (' + cr.term + ')' : '') + '. ', cr.grade ? 'Grade: ' + cr.grade + '. ' : 'Grade hidden by the tutor. ', cr.verified ? badge('verified') : h('span', { class: 'muted' }, 'Grade not yet verified'));
  show(
    card(h('strong', { class: 'code' }, c.code), h('h1', { class: 'offer-t' }, o.kind === 'topic' ? o.topic : o.display_title || c.title), o.kind === 'topic' || o.display_title ? h('p', { class: 'small muted' }, 'Part of ' + c.title) : null,
      h('p', {}, byline(t)), h('p', {}, facts(o) + (o.max_students ? ' Up to ' + o.max_students + ' students.' : '') + (stats[o.id] ? ' ' + stats[o.id] + ' joined.' : '')),
      o.description ? h('p', {}, o.description) : null,
      o.teaching_style ? h('div', {}, h('strong', {}, 'How I teach'), h('p', {}, o.teaching_style)) : null,
      starts,
      h('p', { class: 'price' }, taka(o.price_bdt), h('span', { class: 'small muted' }, per(o))),
      h('p', { class: 'small muted' }, (o.trial_classes === 0 ? 'Pay first, then the classes open. ' : trialLabel(o) + '. Pay only if you want to continue. ') + (o.split_payment ? 'You can pay in two halves. ' : '') + '' + (o.paid_classes ? 'Your payment is held, and the tutor is paid class by class. Classes that are not taught are refunded.' : 'Your payment is held until the course is completed.')),
      (!me.user || (!memberUni() || memberUni() === c.university_id)) ? enrollBtn : h('p', { class: 'notice' }, 'This course is at another campus.')),
    card(h('h3', {}, 'About the mentor'), t.bio ? h('p', {}, t.bio) : null, gradeLine),
    qBox,
    h('h2', {}, 'Ratings by course'), ratingBlocks(rv.data || []));
}

/* ---------- My courses ---------- */
function trialText(e) {
  if (e.status !== 'trial') return '';
  var d = Math.ceil((new Date(e.trial_ends_at) - Date.now()) / 864e5);
  return d > 0 ? 'Free trial' : 'Free trial ended';
}
function payForm(e, price, number) {
  var trx = h('input', { maxlength: '12', placeholder: 'bKash TrxID, e.g. 9XA1B2C3D4' });
  var snd = h('input', { maxlength: '16', placeholder: 'Your bKash number' });
  var btn = h('button', { class: 'btn' }, 'Submit payment');
  btn.addEventListener('click', busy(btn, async function () {
    var ok = await rpc('submit_payment', { p_enrollment_id: e.id, p_trx_id: trx.value, p_sender: snd.value, p_amount: price }, 'Payment submitted. Our team will verify it soon.');
    if (ok) route();
  }));
  return h('div', {}, h('hr'),
    h('p', { class: 'small' }, 'To continue: bKash Send Money ' + taka(price) + ' to ' + (number || '(number coming soon)') + ', with reference ' + e.id.slice(0, 8).toUpperCase() + '. Then enter the details below.'),
    field('TrxID', trx), field('Your bKash number', snd), btn);
}
async function goRoom(offeringId, kind, enrollmentId) {
  var id = null;
  if (kind === 'direct') {
    var r = await sb.rpc('open_direct_room', { p_offering_id: offeringId, p_enrollment_id: enrollmentId || null });
    if (r.error) { toast(r.error.message, true); return; }
    id = r.data;
  } else {
    var c = await sb.from('chat_rooms').select('id').eq('offering_id', offeringId).eq('kind', 'community').maybeSingle();
    if (c.error || !c.data) { toast('The community is not available for this course yet.', true); return; }
    id = c.data.id;
  }
  location.hash = '#/chat/' + id;
}
function quizStatus(x) {
  var now = Date.now();
  if (x.submitted_at) return x.graded ? 'marked' : 'waiting for marks';
  if (now < new Date(x.opens_at)) return 'opens soon';
  if (now > new Date(x.closes_at)) return 'closed';
  return x.started ? 'in progress' : 'open';
}
function quizCard(x) {
  var st = quizStatus(x);
  return h('a', { class: 'card link', href: '#/quiz/' + x.quiz_id },
    h('div', { class: 'row' }, h('strong', {}, x.title), tag(st, st === 'open' || st === 'in progress' ? 'good' : (st === 'closed' ? 'hot' : ''))),
    h('div', { class: 'small muted' }, x.course_code + ': ' + x.course_title + ', ' + x.time_limit_min + ' min, closes ' + fmtDT(x.closes_at)),
    x.submitted_at ? h('p', { class: 'small' }, 'Score: ' + x.score + ' / ' + x.max_score + (x.graded ? '' : ' so far (written answers not marked yet)')) : null);
}
async function dashboard() {
  if (!me.user) { show(needLogin('Log in to see your courses.')); return; }
  var uid = me.user.id;
  var res = await Promise.all([
    sb.from('enrollments').select('*,offerings(price_bdt,paid_classes,kind,topic,services,display_title,service,scope,courses(code,title),tutor_profiles(display_name))').eq('student_id', uid).order('created_at', { ascending: false }),
    sb.from('payments').select('id,enrollment_id,status,trx_id,amount_bdt,note').eq('student_id', uid),
    sb.from('reviews').select('enrollment_id').eq('student_id', uid),
    sb.from('questions').select('id,body,answer,created_at,tutor_profiles(display_name)').eq('student_id', uid).order('created_at', { ascending: false }).limit(30),
    sb.from('public_settings').select('key,value').eq('key', 'bkash_number'),
    sb.rpc('student_quizzes')
  ]);
  if (res[0].error) throw res[0].error;
  var pays = res[1].data || [], reviewed = (res[2].data || []).map(function (x) { return x.enrollment_id; });
  var number = res[4].data && res[4].data[0] ? res[4].data[0].value : '';
  var quizzes = (res[5] && res[5].data) || [];
  var enr = res[0].data || [];
  var ids = enr.map(function (e) { return e.offering_id; });
  var sr = ids.length ? await sb.from('class_sessions').select('id,offering_id,starts_at,ends_at,topic,cancelled').in('offering_id', ids).order('starts_at') : { data: [] };
  var sess = sr.data || [];
  var got = await Promise.all([classMoney(), interests(), sb.rpc('my_progress')]), money = got[0], it = got[1], prog = got[2] && got[2].data, isT = !!(me.profile && me.profile.role === 'tutor');
  var cards = enr.map(function (e) {
    var o = e.offerings || {}, c = o.courses || {};
    var mine = pays.filter(function (p) { return p.enrollment_id === e.id; });
    var open = mine.find(function (p) { return p.status === 'submitted' || p.status === 'held'; });
    var last = mine[mine.length - 1];
    var locked = (e.status === 'trial' && new Date(e.trial_ends_at) <= new Date()) || e.status === 'pending_payment';
    var body = [h('div', { class: 'row' }, badge(e.status), h('span', { class: 'small muted' }, trialText(e))),
      h('h3', {}, courseTitle(o)),
      h('p', { class: 'small muted' }, label(o) + (o.tutor_profiles ? ', ' + o.tutor_profiles.display_name : ''))];
    if (e.status === 'trial' && !locked) body.push(h('p', { class: 'small' }, 'Free trial ends in ', countdown(e.trial_ends_at, '')));
    if (locked) body.push(h('p', { class: 'small err' }, 'Classes are locked until your payment is confirmed. Your place is kept.'));
    else {
      var all = sess.filter(function (s) { return s.offering_id === e.offering_id && !s.cancelled; });
      var up = all.filter(function (s) { return new Date(s.ends_at) > new Date(); })[0];
      if (up) body.push(h('div', { class: 'sess' }, h('span', {}, 'Next: ' + fmtDT(up.starts_at) + (up.topic ? ', ' + up.topic : '')), countdown(up.starts_at, 'in '), joinBtn(up)));
      else body.push(h('p', { class: 'small muted' }, 'No coming class yet. Your tutor will add it.'));
      body.push(h('a', { class: 'btn small ghost', href: '#/class/' + e.offering_id }, 'Open class page'));
    }
    if (o.paid_classes) body = body.concat(duePanel(e, money, number));
    if (open) body.push(h('p', { class: 'small' }, open.status === 'submitted' ? 'Payment submitted and waiting for verification.' : 'Payment received and held safely.'));
    if (!open && last && last.status === 'rejected') body.push(h('p', { class: 'small err' }, 'Last payment was rejected' + (last.note ? ': ' + last.note : '') + '. You can try again.'));
    if ((e.status === 'trial' || e.status === 'pending_payment') && !open && o.price_bdt && !o.paid_classes) body.push(payForm(e, o.price_bdt, number));
    if (e.status === 'active' && !o.paid_classes) {
      var done = h('button', { class: 'btn small' }, 'Mark course completed');
      done.addEventListener('click', busy(done, async function () { if (confirm('Mark this course as completed?') && await rpc('complete_enrollment', { p_enrollment_id: e.id }, 'Marked as completed.')) route(); }));
      var bad = h('button', { class: 'btn small ghost' }, 'Report a problem');
      bad.addEventListener('click', busy(bad, async function () { var why = prompt('Describe the problem (at least 10 characters)'); if (why && await rpc('raise_dispute', { p_enrollment_id: e.id, p_reason: why }, 'Reported. Our team will review it.')) route(); }));
      body.push(h('div', { class: 'row' }, done, bad));
    }
    if (e.status === 'trial' || e.status === 'active' || e.status === 'completed') {
      var mt = h('button', { class: 'btn small ghost' }, 'Message tutor');
      mt.addEventListener('click', busy(mt, function () { return goRoom(e.offering_id, 'direct'); }));
      var cm2 = h('button', { class: 'btn small ghost' }, 'Course community');
      cm2.addEventListener('click', busy(cm2, function () { return goRoom(e.offering_id, 'community'); }));
      body.push(h('div', { class: 'row' }, mt, cm2));
    }
    if (o.paid_classes && (money.can_review || []).indexOf(e.id) >= 0 && (money.reviewed || []).indexOf(e.id) < 0) {
      var rs = sel([['', 'Choose stars'], ['5', '5 stars'], ['4', '4 stars'], ['3', '3 stars'], ['2', '2 stars'], ['1', '1 star']], ''), rc = h('textarea', { maxlength: '1000', placeholder: 'What should other students know? (optional)' }), rbt = h('button', { class: 'btn small' }, 'Send anonymous review');
      rbt.addEventListener('click', busy(rbt, async function () { if (!rs.value) { toast('Choose the stars first.', true); return; } if (await rpc('review_course', { p_enrollment: e.id, p_rating: Number(rs.value), p_comment: rc.value }, 'Thanks. Your name is never shown.')) route(); }));
      body.push(h('details', {}, h('summary', {}, 'Review this course'), field('Rating', rs), field('Review', rc), rbt));
    }
    if (!o.paid_classes && (e.status === 'active' || e.status === 'completed') && reviewed.indexOf(e.id) < 0 && mine.some(function (p) { return p.status === 'held' || p.status === 'released'; })) {
      var rate = sel([['5', '5 stars'], ['4', '4 stars'], ['3', '3 stars'], ['2', '2 stars'], ['1', '1 star']], '5');
      var cm = h('input', { maxlength: '1000', placeholder: 'Short review (optional)' });
      var rb = h('button', { class: 'btn small' }, 'Submit review');
      rb.addEventListener('click', busy(rb, async function () { if (await rpc('create_review', { p_enrollment_id: e.id, p_rating: Number(rate.value), p_comment: cm.value }, 'Thanks for your review.')) route(); }));
      body.push(h('hr'), h('div', { class: 'row' }, rate, cm, rb));
    }
    return card.apply(null, body);
  });
  var qs = res[3].data || [];
  show(head('My activity', 'clock'), me.profile && me.profile.role === 'tutor' ? h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/tutor' }, 'Tutor dashboard'), h('a', { class: 'btn small ghost', href: '#/balance' }, 'My balance'), h('a', { class: 'btn small ghost', href: '#/ratings' }, 'My ratings')) : null, money.cards, prog ? progressCard(prog, quizzes, isT) : null, interestCard(it),
    h('h2', {}, 'My courses'),
    cards.length ? cards : card(h('p', {}, 'You have not started a course yet.'), h('a', { class: 'btn', href: '#/explore' }, 'Find a tutor')),
    h('h2', {}, 'Quizzes'),
    quizzes.length ? quizzes.map(quizCard) : h('p', { class: 'muted small' }, 'No quizzes yet. Your tutors will post them here.'),
    h('h2', {}, 'My questions'),
    qs.length ? qs.map(function (q) { return card(h('div', { class: 'small muted' }, 'To ' + (q.tutor_profiles ? q.tutor_profiles.display_name : 'mentor') + ', ' + fmtDate(q.created_at)), h('p', {}, q.body), q.answer ? h('p', {}, h('strong', {}, 'Answer: '), q.answer) : h('p', { class: 'small muted' }, 'Waiting for an answer.')); }) : h('p', { class: 'muted small' }, 'No questions yet.'));
}

/* ---------- Quizzes ---------- */
function resultCard(res) {
  var parts = [h('h3', {}, 'Your score: ' + res.score + ' / ' + res.max_score), h('p', { class: 'small muted' }, res.graded ? 'Marked.' : 'Waiting for your tutor to mark the written answers. Your score will update.')];
  if (res.review) {
    res.review.forEach(function (r, i) {
      var yours = r.kind === 'mcq' ? (r.choice === null || r.choice === undefined ? 'No answer' : r.options[r.choice]) : (r.text || 'No answer');
      parts.push(h('hr'), h('strong', {}, (i + 1) + '. ' + r.prompt),
        h('p', { class: 'small' }, 'Your answer: ' + yours),
        r.kind === 'mcq' ? h('p', { class: 'small ' + (r.choice === r.correct_index ? '' : 'err') }, 'Correct answer: ' + r.options[r.correct_index]) : null,
        h('p', { class: 'small muted' }, 'Points: ' + (r.awarded === null || r.awarded === undefined ? 'not marked yet' : r.awarded) + ' / ' + r.points));
    });
  } else parts.push(h('p', { class: 'small muted' }, 'Correct answers appear here after the quiz closes.'));
  return card.apply(null, parts);
}
function runQuiz(data, qz, head) {
  var inputs = [];
  var deadline = new Date(data.deadline_at);
  var clock = h('span', { class: 'cd' }, '');
  var submitted = false;
  var qEls = data.questions.map(function (q, i) {
    var body;
    if (q.kind === 'mcq') {
      var radios = q.options.map(function (o, k) {
        var r = h('input', { type: 'radio', name: 'q' + q.id, value: String(k) });
        return { el: r, row: h('label', { class: 'inline' }, r, o) };
      });
      inputs.push({ get: function () { var c = radios.filter(function (x) { return x.el.checked; })[0]; return { question_id: q.id, choice: c ? Number(c.el.value) : null }; } });
      body = radios.map(function (x) { return x.row; });
    } else {
      var ta = h('textarea', { maxlength: '4000', placeholder: 'Your answer' });
      inputs.push({ get: function () { return { question_id: q.id, text: ta.value }; } });
      body = [ta];
    }
    return card(h('strong', {}, (i + 1) + '. ' + q.prompt), h('span', { class: 'small muted' }, ' (' + q.points + ' point' + (q.points === 1 ? '' : 's') + ')'), body);
  });
  var sendBtn = h('button', { class: 'btn' }, 'Submit quiz');
  async function submit(auto) {
    if (submitted) return;
    submitted = true;
    clearQuizGuard();
    sendBtn.disabled = true;
    var r = await sb.rpc('submit_quiz', { p_attempt: data.attempt_id, p_answers: inputs.map(function (x) { return x.get(); }) });
    if (r.error) { submitted = false; sendBtn.disabled = false; toast(r.error.message, true); return; }
    toast(auto ? 'Time is up. Your answers were submitted.' : 'Submitted.');
    route();
  }
  sendBtn.addEventListener('click', function () { if (confirm('Submit your answers now? You cannot change them afterwards.')) submit(false); });
  function tick() {
    var left = deadline - Date.now();
    if (left <= 0) { clock.textContent = 'Time is up'; submit(true); return; }
    var s = Math.floor(left / 1000);
    clock.textContent = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s % 3600 / 60)) + ':' + pad(s % 60);
  }
  tick();
  timers.push(setInterval(tick, 1000));
  clearQuizGuard();
  quizGuard = function () { if (document.hidden && !submitted) sb.rpc('log_tab_leave', { p_attempt: data.attempt_id }).then(function () {}); };
  document.addEventListener('visibilitychange', quizGuard);
  show.apply(null, head.concat([card(h('div', { class: 'row' }, h('strong', {}, 'Time left: '), clock), h('p', { class: 'small muted' }, 'Leaving this tab is recorded for your tutor. Submit before the timer ends.'))], qEls, [h('div', { class: 'row' }, sendBtn)]));
}
async function quizPage(id) {
  if (!me.user) { show(needLogin('Log in to take quizzes.')); return; }
  var qr = await sb.from('quizzes').select('id,title,instructions,opens_at,closes_at,time_limit_min,tutor_id,offerings(courses(code,title))').eq('id', id).maybeSingle();
  if (qr.error) throw qr.error;
  var qz = qr.data;
  if (!qz) { show(card('This quiz is not available.')); return; }
  if (qz.tutor_id === me.user.id) { location.hash = '#/quiz-results/' + id; return; }
  var co = qz.offerings && qz.offerings.courses ? qz.offerings.courses.code + ': ' + qz.offerings.courses.title : '';
  var head = [h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: '#/dashboard' }, 'Back'), h('h1', {}, qz.title)),
    h('p', { class: 'small muted' }, co + ', ' + qz.time_limit_min + ' minutes, open ' + fmtDT(qz.opens_at) + ' to ' + fmtDT(qz.closes_at))];
  var rr = await sb.rpc('quiz_result', { p_quiz: id });
  var res = rr.data;
  if (res && res.submitted) { show.apply(null, head.concat([resultCard(res)])); return; }
  var now = Date.now();
  if (now < new Date(qz.opens_at)) { show.apply(null, head.concat([card(h('p', {}, 'This quiz opens in ', countdown(qz.opens_at, '')))])); return; }
  var expired = res ? now > new Date(res.deadline_at) : now > new Date(qz.closes_at);
  if (expired) { show.apply(null, head.concat([card(h('p', { class: 'err' }, res ? 'Your time for this quiz ran out before you submitted.' : 'This quiz is closed.'))])); return; }
  var start = h('button', { class: 'btn' }, res ? 'Resume quiz' : 'Start quiz');
  start.addEventListener('click', busy(start, async function () {
    var r = await sb.rpc('start_quiz', { p_quiz: id });
    if (r.error) { toast(r.error.message, true); return; }
    runQuiz(r.data, qz, head);
  }));
  show.apply(null, head.concat([card(qz.instructions ? h('p', {}, qz.instructions) : null,
    h('p', { class: 'small muted' }, 'Once you start, the timer keeps running even if you leave. You can submit only once. Leaving this tab is recorded for your tutor.'), start)]));
}
async function quizResults(id) {
  if (!me.user) { show(needLogin('Log in first.')); return; }
  var qr = await sb.from('quizzes').select('id,title,opens_at,closes_at,time_limit_min,tutor_id,offerings(courses(code,title))').eq('id', id).maybeSingle();
  if (qr.error) throw qr.error;
  var qz = qr.data;
  if (!qz || qz.tutor_id !== me.user.id) { show(card('Quiz not found.')); return; }
  var r = await sb.rpc('quiz_results', { p_quiz: id });
  if (r.error) throw r.error;
  var rows = r.data || [];
  var wrap = [h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: '#/tutor' }, 'Back'), h('h1', {}, qz.title)),
    h('p', { class: 'small muted' }, (qz.offerings && qz.offerings.courses ? qz.offerings.courses.code + ', ' : '') + 'open ' + fmtDT(qz.opens_at) + ' to ' + fmtDT(qz.closes_at) + ', ' + qz.time_limit_min + ' min')];
  if (!rows.length) wrap.push(h('p', { class: 'muted' }, 'No student has started this quiz yet.'));
  rows.forEach(function (a) {
    var detail = h('div', {});
    var btn = h('button', { class: 'btn small ghost' }, a.submitted_at ? 'Review and mark' : 'Not submitted');
    if (!a.submitted_at) btn.disabled = true;
    btn.addEventListener('click', busy(btn, async function () {
      var d = await sb.rpc('attempt_detail', { p_attempt: a.attempt_id });
      if (d.error) { toast(d.error.message, true); return; }
      detail.replaceChildren.apply(detail, (d.data || []).map(function (x) {
        var yours = x.kind === 'mcq' ? (x.choice_index === null || x.choice_index === undefined ? 'No answer' : x.options[x.choice_index]) : (x.text_answer || 'No answer');
        var els = [h('hr'), h('strong', {}, x.qpos + '. ' + x.prompt), h('p', { class: 'small' }, 'Answer: ' + yours)];
        if (x.kind === 'mcq') els.push(h('p', { class: 'small muted' }, 'Correct: ' + x.options[x.correct_index] + ', ' + x.points_awarded + ' / ' + x.points));
        else {
          var pts = h('input', { type: 'number', min: '0', max: String(x.points), step: '0.5', placeholder: 'Points (0 to ' + x.points + ')' });
          if (x.points_awarded !== null && x.points_awarded !== undefined) pts.value = x.points_awarded;
          var save = h('button', { class: 'btn small' }, 'Save marks');
          save.addEventListener('click', busy(save, async function () {
            if (pts.value === '') { toast('Enter the points first.', true); return; }
            if (await rpc('grade_answer', { p_attempt: a.attempt_id, p_question: x.question_id, p_points: Number(pts.value) }, 'Marks saved.')) route();
          }));
          els.push(h('div', { class: 'row' }, pts, save));
        }
        return els;
      }));
    }));
    wrap.push(card(h('div', { class: 'row' }, h('strong', {}, a.student_name), a.submitted_at ? tag(a.graded ? 'Marked' : 'Needs marking', a.graded ? 'good' : 'warn') : tag('Not submitted', 'hot'), a.tab_leaves > 0 ? tag('Left the tab ' + a.tab_leaves + ' time' + (a.tab_leaves === 1 ? '' : 's'), 'warn') : null),
      h('p', { class: 'small muted' }, (a.submitted_at ? 'Score ' + a.score + ' / ' + a.max_score : 'No score') + ', started ' + fmtDT(a.started_at)), btn, detail));
  });
  show.apply(null, wrap);
}

/* ---------- Messages and community ---------- */
async function messages() {
  if (!me.user) { show(needLogin('Log in to message your tutor and classmates.')); return; }
  var r = await sb.rpc('my_rooms');
  if (r.error) throw r.error;
  var rows = r.data || [];
  show(h('h1', {}, 'Messages'),
    h('p', { class: 'notice' }, 'Keep chats on Amusing Mentor. Phone numbers, emails, outside links and off-platform payments are blocked for everyone safety.'),
    rows.length ? rows.map(function (x) {
      return h('a', { class: 'card link', href: '#/chat/' + x.room_id },
        h('div', { class: 'row' }, h('strong', {}, x.title), tag(x.kind === 'community' ? 'Community' : 'Direct'), x.unread > 0 ? tag(x.unread + ' new', 'hot') : null),
        h('div', { class: 'small muted' }, x.course_code + ': ' + x.course_title),
        x.last_body ? h('p', { class: 'small' }, clip(x.last_body, 120)) : h('p', { class: 'small muted' }, 'No messages yet.'));
    }) : card(h('p', {}, 'No chats yet. Join a course to chat with your tutor and classmates.'), h('a', { class: 'btn', href: '#/explore' }, 'Find a tutor')));
}
async function chatRoom(id) {
  if (!me.user) { show(needLogin('Log in to chat.')); return; }
  var rr = await sb.rpc('my_rooms');
  var room = (rr.data || []).filter(function (x) { return x.room_id === id; })[0];
  if (!room) { show(card('This chat is not available.')); return; }
  var list = h('div', { class: 'chat' });
  var ta = h('textarea', { maxlength: '2000', placeholder: 'Write a message. No phone numbers, emails or outside links.' });
  var send = h('button', { class: 'btn' }, 'Send');
  var lastKey = '';
  async function load() {
    var r = await sb.rpc('room_messages', { p_room: id });
    if (r.error) return;
    var rows = (r.data || []).slice().reverse();
    var key = rows.length + ':' + (rows.length ? rows[rows.length - 1].id : '');
    if (key === lastKey) return;
    var atEnd = !lastKey || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    lastKey = key;
    list.replaceChildren.apply(list, rows.length ? rows.map(function (m) {
      var mine = m.sender_id === me.user.id;
      var rep = null;
      if (!mine) {
        rep = h('button', { class: 'rep', type: 'button' }, 'Report');
        rep.addEventListener('click', async function () {
          var why = prompt('What is wrong with this message? (at least 10 characters)');
          if (!why) return;
          var t = await rpc('report_message', { p_message_id: m.id, p_reason: why }, 'Reported. Our team will review it.');
          if (t && typeof t === 'string') location.hash = '#/help/' + t;
        });
      }
      return h('div', { class: 'msg' + (mine ? ' mine' : '') }, h('div', { class: 'who' }, (mine ? 'You' : m.sender_name) + (m.is_tutor ? ', Tutor' : '') + ', ' + fmtDT(m.created_at)), h('p', {}, m.body), rep);
    }) : [h('p', { class: 'muted small' }, 'No messages yet. Say hello!')]);
    if (atEnd) list.scrollTop = list.scrollHeight;
    sb.rpc('mark_room_read', { p_room: id }).then(function () { loadChatUnread().catch(function () {}); });
  }
  send.addEventListener('click', busy(send, async function () {
    var text = ta.value.trim();
    if (!text) return;
    var r = await sb.rpc('send_message', { p_room: id, p_body: text });
    if (r.error) { toast(r.error.message, true); return; }
    if (r.data && r.data.ok === false) { toast('Not sent: it looks like it contains ' + r.data.reason + '. For everyone safety, keep contact details out of chat.', true); return; }
    ta.value = ''; lastKey = ''; await load();
  }));
  ta.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send.click(); } });
  show(h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: '#/messages' }, 'Back'), h('h1', {}, room.title)),
    h('p', { class: 'small muted' }, room.course_code + ': ' + room.course_title),
    h('p', { class: 'notice' }, 'Tutors only see first names. Phone numbers, emails, outside links and off-platform payments are blocked. Use Report beside any message that worries you.'),
    list, h('div', { class: 'composer' }, ta, send));
  await load();
  timers.push(setInterval(load, 4000));
}

/* ---------- Help desk ---------- */
function extOf(t) { return t === 'application/pdf' ? 'pdf' : t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg'; }
async function uploadEvidence(ticketId, files) {
  var done = 0;
  for (var i = 0; i < files.length && i < 5; i++) {
    var f = files[i];
    if (EVIDENCE_TYPES.indexOf(f.type) < 0 || f.size > 10 * 1024 * 1024) { toast('Skipped ' + f.name + ': use a PDF, JPG, PNG or WebP up to 10 MB.', true); continue; }
    var path = me.user.id + '/' + ticketId + '/' + Date.now() + '-' + i + '.' + extOf(f.type);
    var u = await sb.storage.from('ticket-evidence').upload(path, f, { contentType: f.type, upsert: false });
    if (u.error) { toast(u.error.message, true); continue; }
    var e = await sb.rpc('add_ticket_evidence', { p_ticket: ticketId, p_path: path, p_kind: f.type === 'application/pdf' ? 'pdf' : 'image', p_size: f.size });
    if (e.error) toast(e.error.message, true); else done++;
  }
  return done;
}
async function helpHome() {
  var qi = h('input', { type: 'search', maxlength: '120', placeholder: 'Ask a question, for example: how do I pay?' });
  var ans = h('div', {});
  var go = h('button', { class: 'btn' }, 'Get an answer');
  go.addEventListener('click', busy(go, async function () {
    var q = qi.value.trim();
    if (q.length < 3) { toast('Type your question first.', true); return; }
    var important = IMPORTANT.test(q);
    var r = await sb.rpc('help_search', { p_query: q });
    var rows = r.data || [];
    var parts = [];
    if (important) parts.push(h('p', { class: 'notice' }, 'This looks important (money, safety or a complaint), so a real person should handle it. Please use the form below and add evidence if you have it.'));
    rows.forEach(function (x) { parts.push(card(h('strong', {}, x.question), h('p', { class: 'small' }, x.answer))); });
    if (!rows.length && !important) parts.push(h('p', { class: 'muted' }, 'No quick answer found. Please use the form below and our team will reply.'));
    ans.replaceChildren.apply(ans, parts);
  }));
  qi.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go.click(); });
  var top = [h('h1', {}, 'Help desk'),
    card(h('h3', {}, 'Quick answers'), h('p', { class: 'small muted' }, 'Ask about trials, payments, classes or chat. Money, safety and complaints always go to a real person.'), h('div', { class: 'row' }, qi, go), ans)];
  if (!me.user) { show.apply(null, top.concat([needLogin('Log in to report a problem or contact our team.')])); return; }
  var uid = me.user.id;
  var res = await Promise.all([
    sb.from('enrollments').select('offering_id,offerings(courses(code,title))').eq('student_id', uid),
    sb.from('offerings').select('id,courses(code,title)').eq('tutor_id', uid),
    sb.from('tickets').select('id,category,subject,status,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(30)
  ]);
  var opts = [['', 'Not about one course']];
  (res[0].data || []).forEach(function (x) { if (x.offerings && x.offerings.courses) opts.push([x.offering_id, x.offerings.courses.code + ': ' + x.offerings.courses.title]); });
  (res[1].data || []).forEach(function (x) { if (x.courses) opts.push([x.id, x.courses.code + ': ' + x.courses.title + ' (my course card)']); });
  var cat = sel([['', 'Choose what this is about']].concat(Object.entries(TICKET_CATS)), '');
  var offSel = sel(opts, '');
  var subj = h('input', { maxlength: '150', placeholder: 'Short title' });
  var body = h('textarea', { maxlength: '4000', placeholder: 'What happened? Include dates, the course, who was involved and what you want us to do (at least 10 characters).' });
  var files = h('input', { type: 'file', multiple: 'multiple', accept: 'application/pdf,image/jpeg,image/png,image/webp' });
  var submit = h('button', { class: 'btn' }, 'Send to our team');
  submit.addEventListener('click', busy(submit, async function () {
    if (!cat.value) { toast('Choose a category.', true); return; }
    var r = await sb.rpc('create_ticket', { p_category: cat.value, p_subject: subj.value, p_body: body.value, p_offering_id: offSel.value || null, p_reported_user_id: null });
    if (r.error) { toast(r.error.message, true); return; }
    var n = files.files && files.files.length ? await uploadEvidence(r.data, files.files) : 0;
    toast('Sent. Our team will reply on this ticket' + (n ? ' (' + n + ' file' + (n === 1 ? '' : 's') + ' attached)' : '') + '.');
    location.hash = '#/help/' + r.data;
  }));
  var tickets = res[2].data || [];
  show.apply(null, top.concat([
    card(h('h3', {}, 'Talk to a person or report a problem'),
      h('p', { class: 'small muted' }, 'Attach screenshots or a PDF as evidence (up to 5 files, 10 MB each). Our team will reply on the ticket. To report a single chat message, use Report beside it in the chat.'),
      field('What is it about?', cat), field('Related course (optional)', offSel), field('Title', subj), field('Details', body), field('Evidence (screenshots or PDF)', files), h('div', { class: 'row' }, submit)),
    h('h2', {}, 'My tickets'),
    tickets.length ? tickets.map(function (t) { return h('a', { class: 'card link', href: '#/help/' + t.id }, h('div', { class: 'row' }, badge(t.status), h('strong', {}, t.subject)), h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ', ' + fmtDate(t.created_at))); }) : h('p', { class: 'muted small' }, 'No tickets yet.')]));
}
async function ticketView(id) {
  if (!me.user) { show(needLogin('Log in to see this ticket.')); return; }
  var staff = isStaff();
  var tr = await sb.from('tickets').select('*').eq('id', id).maybeSingle();
  if (tr.error) throw tr.error;
  var t = tr.data;
  if (!t) { show(card('Ticket not found.')); return; }
  var res = await Promise.all([
    sb.from('ticket_messages').select('id,sender_id,body,internal,created_at').eq('ticket_id', id).order('created_at'),
    sb.from('ticket_evidence').select('id,path,kind,created_at').eq('ticket_id', id).order('created_at'),
    staff ? sb.rpc('staff_tickets') : Promise.resolve({ data: [] })
  ]);
  var msgs = res[0].data || [], ev = res[1].data || [];
  var info = (res[2].data || []).filter(function (x) { return x.id === id; })[0];
  var urls = {};
  if (ev.length) {
    var su = await sb.storage.from('ticket-evidence').createSignedUrls(ev.map(function (x) { return x.path; }), 600);
    (su.data || []).forEach(function (x) { if (x.signedUrl && x.path) urls[x.path] = x.signedUrl; });
  }
  var head = [h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: staff ? '#/admin' : '#/help' }, 'Back'), badge(t.status), t.priority === 'high' ? tag('High priority', 'hot') : null),
    h('h1', {}, t.subject),
    h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ', opened ' + fmtDT(t.created_at))];
  if (staff && info) head.push(h('p', { class: 'small' }, 'Reporter: ' + (info.reporter_name || '') + ' (' + (info.reporter_email || '') + ')' + (info.reported_name ? ', Reported user: ' + info.reported_name : '') + (info.course_code ? ', Course: ' + info.course_code : '') + (info.assigned_name ? ', Assigned to: ' + info.assigned_name : '')));
  var parts = [card(h('p', {}, t.body),
    ev.length ? h('div', { class: 'row' }, ev.map(function (x, i) { return urls[x.path] ? h('a', { class: 'btn small ghost', href: urls[x.path], target: '_blank', rel: 'noopener noreferrer' }, (x.kind === 'pdf' ? 'PDF ' : 'Image ') + (i + 1)) : null; })) : h('p', { class: 'small muted' }, 'No evidence attached.'))];
  if (t.context && t.context.length) {
    parts.push(card(h('h3', {}, 'Reported conversation'), h('p', { class: 'small muted' }, 'A frozen copy of the messages around the reported one.'),
      t.context.map(function (m) { return h('div', { class: 'ctx' + (m.reported ? ' hit' : '') }, h('div', { class: 'small muted' }, m.name + (m.is_tutor ? ', Tutor' : '') + ', ' + fmtDT(m.at) + (m.reported ? ', REPORTED' : '')), h('p', { class: 'small' }, m.body)); })));
  }
  var thread = msgs.map(function (m) {
    var who = m.internal ? 'Internal note' : (m.sender_id === t.user_id ? (staff ? 'User' : 'You') : 'Support team');
    return h('div', { class: 'msg' + (m.sender_id === t.user_id ? ' mine' : '') }, h('div', { class: 'who' }, who + ', ' + fmtDT(m.created_at)), h('p', {}, m.body));
  });
  if (t.resolution_note) thread.push(h('p', { class: 'notice' }, 'Resolution: ' + t.resolution_note));
  parts.push(card(h('h3', {}, 'Conversation'), thread.length ? h('div', { class: 'chat thread' }, thread) : h('p', { class: 'small muted' }, 'No replies yet. Our team will answer here.')));
  var reply = h('textarea', { maxlength: '4000', placeholder: staff ? 'Reply to the user' : 'Add a reply or more details' });
  var internal = h('input', { type: 'checkbox' });
  var rb = h('button', { class: 'btn' }, 'Send reply');
  rb.addEventListener('click', busy(rb, async function () {
    if (await rpc('reply_ticket', { p_ticket: id, p_body: reply.value, p_internal: staff ? internal.checked : false }, 'Reply sent.')) route();
  }));
  var more = h('input', { type: 'file', multiple: 'multiple', accept: 'application/pdf,image/jpeg,image/png,image/webp' });
  var mb = h('button', { class: 'btn ghost' }, 'Attach files');
  mb.addEventListener('click', busy(mb, async function () {
    if (!more.files || !more.files.length) { toast('Choose files first.', true); return; }
    var n = await uploadEvidence(id, more.files);
    if (n) { toast(n + ' file' + (n === 1 ? '' : 's') + ' attached.'); route(); }
  }));
  parts.push(card(h('h3', {}, 'Reply'), reply, staff ? h('label', { class: 'inline' }, internal, 'Internal note (the user cannot see it)') : null, h('div', { class: 'row' }, rb), h('hr'), h('div', { class: 'row' }, more, mb)));
  if (staff) {
    var st = sel([['open', 'Open'], ['in_progress', 'In progress'], ['waiting_user', 'Waiting for user'], ['resolved', 'Resolved'], ['closed', 'Closed']], t.status);
    var note = h('input', { maxlength: '500', placeholder: 'Resolution note shown to the user (when resolving or closing)' });
    var sv = h('button', { class: 'btn' }, 'Save status');
    sv.addEventListener('click', busy(sv, async function () {
      if (await rpc('set_ticket_status', { p_ticket: id, p_status: st.value, p_note: note.value.trim() || null }, 'Status saved.')) route();
    }));
    parts.push(card(h('h3', {}, 'Staff'), field('Status', st), field('Resolution note', note), h('div', { class: 'row' }, sv)));
  }
  show.apply(null, head.concat(parts));
}
async function adminHelp() {
  var r = await sb.rpc('staff_tickets');
  if (r.error) throw r.error;
  var rows = r.data || [];
  var wrap = h('div', {});
  if (!rows.length) wrap.append(h('p', { class: 'muted' }, 'No tickets yet.'));
  rows.forEach(function (t) {
    wrap.append(h('a', { class: 'card link', href: '#/help/' + t.id },
      h('div', { class: 'row' }, badge(t.status), t.priority === 'high' ? tag('High', 'hot') : null, h('strong', {}, t.subject)),
      h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ', ' + (t.reporter_name || t.reporter_email) + (t.reported_name ? ' → ' + t.reported_name : '') + (t.course_code ? ', ' + t.course_code : '') + ', ' + fmtDate(t.created_at))));
  });
  return wrap;
}

/* ---------- Tutor ---------- */
async function tutor() {
  if (!me.user) { show(needLogin('Log in with your university Google account to become a tutor.')); return; }
  var role = me.profile && me.profile.role;
  if (role === 'tutor') return tutorHome();
  if (isStaff()) { show(card('Staff and admin accounts cannot tutor. Use the Admin page.')); return; }
  return applyForm();
}
async function applyForm() {
  var res = await Promise.all([
    sb.from('universities').select('id,short_name,name').order('short_name'),
    sb.from('faculties').select('id,name,university_id').order('name'),
    sb.from('tutor_applications').select('status,review_note,created_at').eq('user_id', me.user.id).order('created_at', { ascending: false }).limit(1),
    getFee()
  ]);
  var unis = res[0].data || [], facs = res[1].data || [], last = res[2].data && res[2].data[0], fee = res[3];
  if (last && last.status === 'pending') { show(h('h1', {}, 'Tutor application'), card(badge('pending'), h('p', {}, 'Your application is being reviewed. We will unlock tutor tools as soon as it is approved.'))); return; }
  var uni = sel(unis.map(function (u) { return [u.id, u.name]; }), me.profile && me.profile.university_id);
  var fac = h('select', {});
  function fillFac() { fac.replaceChildren.apply(fac, facs.filter(function (x) { return x.university_id === uni.value; }).map(function (x) { return h('option', { value: x.id }, x.name); })); }
  uni.addEventListener('change', fillFac); fillFac();
  var nm = h('input', { disabled: 'disabled' });
  nm.value = (me.profile && (me.profile.full_name || me.profile.email)) || '';
  var num = h('input', { maxlength: '30', placeholder: 'University student ID' });
  var yr = sel([['', 'Select your year'], ['1st year', '1st year'], ['2nd year', '2nd year'], ['3rd year', '3rd year'], ['4th year', '4th year'], ['Final year', 'Final year / graduating'], ['Masters', 'Masters']], '');
  var sem = h('input', { maxlength: '30', placeholder: 'Current semester, e.g. Fall 2026' });
  var cg = h('input', { type: 'number', min: '0', max: '4', step: '0.01', placeholder: 'Overall CGPA, e.g. 3.75' });
  var bio = h('textarea', { maxlength: '1500', placeholder: 'Which courses did you do well in? How do you teach? (at least 20 characters)' });
  var terms = h('input', { type: 'checkbox' });
  var btn = h('button', { class: 'btn' }, 'Apply to become a tutor');
  btn.addEventListener('click', busy(btn, async function () {
    if (cg.value === '') { toast('Enter your overall CGPA.', true); return; }
    var ok = await rpc('apply_as_tutor', { p_university_id: uni.value, p_faculty_id: fac.value, p_student_number: num.value, p_bio: bio.value, p_transcript_path: null, p_cgpa: Number(cg.value), p_study_year: yr.value, p_semester: sem.value.trim(), p_accept_terms: terms.checked }, 'Application sent.');
    if (ok) route();
  }));
  show(h('h1', {}, 'Become a tutor'),
    card(h('h3', {}, 'How it works'),
      h('p', { class: 'small' }, '1. Apply below. 2. After approval, add the courses you passed with ' + MIN_GRADE + ' or better and upload your grade sheet so our team can verify it. 3. Publish course cards, teach your classes, and get paid class by class.'),
      h('p', { class: 'small' }, 'Amusing Mentor keeps ' + fee + '% of each course you sell and you keep ' + (100 - fee) + '%. Student payments are held and released class by class.')),
    card(h('p', {}, 'Students who have completed at least their first year can tutor. You must be signed in with your university email, and our team may ask you for proof of your results.'),
      last && last.status === 'rejected' ? h('p', { class: 'err small' }, 'Your last application was not approved' + (last.review_note ? ': ' + last.review_note : '') + '.') : null,
      field('Name', nm), field('University', uni), field('Faculty', fac), field('Student ID', num), field('Current study year', yr), field('Current semester', sem), field('Overall CGPA', cg), field('About you', bio),
      h('label', { class: 'inline' }, terms, 'I understand that Amusing Mentor keeps ' + fee + '% of each course I sell and pays me class by class, with part kept in reserve until the course ends.'),
      h('div', { class: 'row' }, btn)));
}
function guideSeen() { try { return localStorage.getItem(GUIDE_KEY + me.user.id) === '1'; } catch (e) { return false; } }
function markGuideSeen() { try { localStorage.setItem(GUIDE_KEY + me.user.id, '1'); } catch (e) { /* storage unavailable */ } }
function openGuide(fee) {
  var steps = [
    { t: 'Welcome, tutor!', p: ['You are approved. Here is how Amusing Mentor works for you, in 5 short steps. It takes about a minute.'] },
    { t: '1. Add the courses you passed', p: ['Search your university catalog and add each course with your grade, the faculty member and the semester.', 'Upload a photo or PDF of your grade sheet. Our team checks it and deletes the file afterwards.', 'Only courses verified with ' + MIN_GRADE + ' or better can be taught. You choose whether students see your grade.'] },
    { t: '2. Publish a course card', p: ['Pick a verified course and teach all of it or one topic. Choose what you cover: theory, lab, assignment guidance or project guidance.', 'Set your price, start date and weekly class times. Full courses include 1 to 3 free classes, and students see a countdown to your first class.'] },
    { t: '3. Teach your classes', p: ['Add weekly or one-off classes. Students are notified and get a Join class button.', 'After each class, paste an unlisted YouTube link so students can watch the recording.', 'Create timed quizzes from your dashboard. Multiple choice is marked automatically and you mark the written answers.', 'Chat with your students in Messages and in each course community. Phone numbers, emails and outside links are blocked, and every complaint goes to our help desk.'] },
    { t: '4. How you get paid', p: ['Students pay by bKash after their free trial. The money is held by Amusing Mentor and paid to you class by class.', 'Amusing Mentor keeps ' + fee + '% and you receive ' + (100 - fee) + '% of every course fee.', 'Tap Class delivered after each class. Your share clears 24 hours later: 80% can be withdrawn and 20% stays in reserve until 7 days after the last class clears.'] },
    { t: 'You are ready', p: ['Start by adding your first course. You can reopen this guide anytime with the How it works button on your dashboard.'] }
  ];
  var i = 0;
  var bg = h('div', { class: 'modal-bg' });
  var box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
  bg.append(box);
  function close() { markGuideSeen(); bg.remove(); }
  function draw() {
    var s = steps[i], last = i === steps.length - 1;
    var dots = h('div', { class: 'dots' }, steps.map(function (x, k) { return h('i', { class: k === i ? 'on' : '' }); }));
    var skip = h('button', { class: 'btn ghost small', type: 'button' }, 'Skip');
    skip.addEventListener('click', close);
    var back = h('button', { class: 'btn ghost small', type: 'button' }, 'Back');
    back.addEventListener('click', function () { i--; draw(); });
    var next = h('button', { class: 'btn', type: 'button' }, last ? 'Add my first course' : 'Next');
    next.addEventListener('click', function () {
      if (last) { close(); var el = document.getElementById('addcourse'); if (el) el.scrollIntoView(); } else { i++; draw(); }
    });
    box.replaceChildren(dots, h('h2', {}, s.t), h('div', {}, s.p.map(function (x) { return h('p', {}, x); })), h('div', { class: 'row modal-actions' }, last ? null : skip, i > 0 ? back : null, next));
  }
  document.body.append(bg);
  draw();
}
async function tutorHome() {
  var uid = me.user.id;
  var fee = await getFee();
  var tp = await sb.from('tutor_profiles').select('university_id,display_name').eq('user_id', uid).maybeSingle();
  var univ = tp.data ? tp.data.university_id : null;
  var res = await Promise.all([
    sb.from('tutor_course_credentials').select('id,grade,grade_public,verified,review_status,review_note,evidence_path,instructor_name,term,course_id,courses(code,title)').eq('tutor_id', uid).order('created_at', { ascending: false }),
    sb.from('offerings').select('id,scope,service,mode,price_model,price_bdt,paid_classes,kind,topic,services,display_title,trial_classes,split_payment,description,teaching_style,trial_days,status,starts_at,duration_weeks,courses(code,title)').eq('tutor_id', uid).order('created_at', { ascending: false }),
    sb.from('questions').select('id,body,answer,created_at').eq('tutor_id', uid).order('created_at', { ascending: false }).limit(50),
    sb.rpc('tutor_quizzes')
  ]);
  var creds = res[0].data || [], offs = res[1].data || [];
  var ids = offs.map(function (o) { return o.id; });
  var sr = ids.length ? await sb.from('class_sessions').select('id,offering_id,starts_at,ends_at,topic,cancelled').in('offering_id', ids).order('starts_at') : { data: [] };
  var sessions = sr.data || [];
  var rosters = await Promise.all(offs.map(function (o) { return sb.rpc('tutor_roster', { p_offering_id: o.id }); }));

  /* course credentials */
  var q = h('input', { placeholder: 'Type course code or name, e.g. CSE110 or data structures', maxlength: '60' });
  var results = h('div', { class: 'row' });
  var picked = null;
  var pickedEl = h('p', { class: 'small muted' }, 'No course selected yet.');
  q.addEventListener('input', debounce(async function () {
    var t = q.value.trim().replace(/[%,()*]/g, '').replace(/^([A-Za-z]{2,4})\s*(\d)/, '$1 $2');
    if (t.length < 2) { results.replaceChildren(); return; }
    var like = '%' + t.replace(/\s+/g, '%') + '%';
    var r = await sb.from('courses').select('id,code,title').eq('university_id', univ).or('code.ilike.' + like + ',title.ilike.' + like).order('code').limit(8);
    var rows = r.data || [];
    results.replaceChildren.apply(results, rows.length ? rows.map(function (c) {
      var b = h('button', { class: 'chip' }, c.code + ': ' + c.title);
      b.addEventListener('click', function () { picked = c; pickedEl.textContent = 'Selected: ' + c.code + ': ' + c.title; results.replaceChildren(); });
      return b;
    }) : [h('span', { class: 'muted small' }, 'No matching course in your university catalog.')]);
  }, 250));
  var inst = h('input', { maxlength: '80', placeholder: 'Faculty member you took it under' });
  var term = h('input', { maxlength: '30', placeholder: 'Semester, e.g. Fall 2024' });
  var grade = sel(GRADES.map(function (g) { return [g, g]; }), 'A');
  var pub = h('input', { type: 'checkbox' });
  var addCred = h('button', { class: 'btn' }, 'Add this course');
  addCred.addEventListener('click', busy(addCred, async function () {
    if (!picked) { toast('Search and select a course first.', true); return; }
    var e = await sb.from('tutor_course_credentials').insert({ tutor_id: uid, course_id: picked.id, instructor_name: inst.value.trim() || null, term: term.value.trim() || null, grade: grade.value, grade_public: pub.checked });
    if (e.error) { toast(e.error.message.indexOf('duplicate') >= 0 ? 'You already added this course.' : e.error.message, true); return; }
    toast('Course added. Upload your grade sheet so our team can verify it.'); route();
  }));
  var credList = creds.map(function (c) {
    var tg = h('button', { class: 'btn small ghost' }, c.grade_public ? 'Hide grade from students' : 'Show grade to students');
    tg.addEventListener('click', busy(tg, async function () {
      var e = await sb.from('tutor_course_credentials').update({ grade_public: !c.grade_public }).eq('id', c.id);
      if (e.error) toast(e.error.message, true); else route();
    }));
    var del = h('button', { class: 'btn small bad' }, 'Remove');
    del.addEventListener('click', busy(del, async function () {
      var e = await sb.from('tutor_course_credentials').delete().eq('id', c.id);
      if (e.error) { toast(e.error.message, true); return; }
      if (c.evidence_path) await sb.storage.from('evidence').remove([c.evidence_path]);
      route();
    }));
    var parts = [h('div', { class: 'row' }, h('strong', {}, c.courses.code + ': ' + c.courses.title), credBadge(c)),
      h('p', { class: 'small muted' }, 'Grade ' + c.grade + (c.grade_public ? ' (visible to students)' : ' (hidden)') + (c.instructor_name ? ', under ' + c.instructor_name : '') + (c.term ? ', ' + c.term : ''))];
    if (!eligible(c)) parts.push(h('p', { class: 'small err' }, 'A grade of ' + MIN_GRADE + ' or better is needed to tutor a course, so you cannot offer this one.'));
    if (c.review_status === 'rejected' && c.review_note) parts.push(h('p', { class: 'small err' }, 'Not verified: ' + c.review_note));
    if (!c.verified) {
      var file = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png,image/webp' });
      var up = h('button', { class: 'btn small' }, c.evidence_path ? 'Replace proof' : 'Upload grade sheet');
      up.addEventListener('click', busy(up, async function () {
        var f = file.files && file.files[0];
        if (!f) { toast('Choose a PDF or image of your grade sheet first.', true); return; }
        if (EVIDENCE_TYPES.indexOf(f.type) < 0) { toast('Use a PDF, JPG, PNG or WebP file.', true); return; }
        if (f.size > 5 * 1024 * 1024) { toast('The file must be 5 MB or smaller.', true); return; }
        var path = uid + '/' + c.id + '/' + Date.now() + '.' + extOf(f.type);
        var u = await sb.storage.from('evidence').upload(path, f, { contentType: f.type, upsert: false });
        if (u.error) { toast(u.error.message, true); return; }
        var e = await sb.from('tutor_course_credentials').update({ evidence_path: path }).eq('id', c.id);
        if (e.error) { toast(e.error.message, true); return; }
        if (c.evidence_path) await sb.storage.from('evidence').remove([c.evidence_path]);
        toast('Uploaded. Our team will review it soon.'); route();
      }));
      var live = h('button', { class: 'btn small ghost' }, 'Ask for a live check');
      live.addEventListener('click', busy(live, async function () {
        var t = await sb.rpc('create_ticket', { p_category: 'grade_verification', p_subject: 'Live check for ' + c.courses.code, p_body: 'I would like to show my grade for ' + c.courses.code + ' on a short live call. My free times are:', p_offering_id: null, p_reported_user_id: null });
        if (t.error) { toast(t.error.message, true); return; }
        toast('Now reply with your free times.'); location.hash = '#/help/' + t.data;
      }));
      parts.push(h('p', { class: 'small' }, c.evidence_path ? 'Proof uploaded. Our team will review it soon.' : 'Upload an unedited screenshot or PDF showing your name, ID, credits completed, this course and its grade (max 5 MB). It is deleted once our team has checked it.'), h('div', { class: 'row' }, file, up), h('p', { class: 'small muted' }, 'In a hurry? Ask for a live check: you show your student panel on a short call. Never send anyone your password.'), h('div', { class: 'row' }, live));
    }
    parts.push(h('div', { class: 'row' }, tg, del));
    return card.apply(null, parts);
  });

  /* offering form */
  var okCreds = creds.filter(function (c) { return c.verified && eligible(c); });
  var course = sel(okCreds.map(function (c) { return [c.course_id, c.courses.code + ': ' + c.courses.title]; }), '');
  var pm = sel(Object.entries(PRICE_MODELS), 'per_student');
  var price = h('input', { type: 'number', min: '0', max: '500000', placeholder: 'Price in BDT' });
  var style = h('textarea', { maxlength: '1500', placeholder: 'How will you teach? Slides, problem solving, past questions, weekly quizzes...' });
  var desc = h('textarea', { maxlength: '2000', placeholder: 'Short description of what students get' });
  var maxs = h('input', { type: 'number', min: '1', max: '500', placeholder: 'Optional' });
  var start = h('input', { type: 'datetime-local' });
  var weeks = h('input', { type: 'number', min: '1', max: '52', value: '14' });
  var slotsBox = h('div', {});
  var slots = [];
  function addSlot() {
    var wd = sel(DAYS, '1'), tm = h('input', { type: 'time', value: '18:00' }), du = h('input', { type: 'number', min: '15', max: '300', value: '90' });
    var rm = h('button', { class: 'btn small ghost', type: 'button' }, 'Remove');
    var row = h('div', { class: 'row slot' }, wd, tm, h('span', { class: 'small muted' }, 'minutes:'), du, rm);
    var s = { wd: wd, tm: tm, du: du };
    slots.push(s);
    rm.addEventListener('click', function () { slots = slots.filter(function (x) { return x !== s; }); row.remove(); });
    slotsBox.append(row);
  }
  var addSlotBtn = h('button', { class: 'btn small ghost', type: 'button' }, 'Add a weekly time slot');
  addSlotBtn.addEventListener('click', addSlot);
  var nc = h('input', { type: 'number', min: '1', max: '200', placeholder: 'e.g. 24' });
  var kind = sel([['full', 'Full course'], ['topic', 'One topic only']], 'full');
  var topicIn = h('input', { maxlength: '120', placeholder: 'e.g. Recursion' });
  var titleIn = h('input', { maxlength: '120', placeholder: 'Leave empty to use the official title' });
  var svc = Object.keys(SERVICE_NAMES).map(function (k) { var x = h('input', { type: 'checkbox', value: k }); if (k === 'theory') x.checked = true; return h('label', {}, x, SERVICE_NAMES[k]); });
  var tc = sel([['1', '1 class'], ['2', '2 classes'], ['3', '3 classes']], '2');
  var split = h('input', { type: 'checkbox' }); split.checked = true;
  var topicF = field('Which topic?', topicIn), titleF = field('Course title students see (optional)', titleIn), trialF = field('Free trial', tc), splitF = h('label', { class: 'inline' }, split, 'Let students pay in two halves');
  function kindChanged() { var t = kind.value === 'topic'; topicF.hidden = !t; titleF.hidden = t; trialF.hidden = t; splitF.hidden = t; }
  kind.addEventListener('change', kindChanged); kindChanged();
  var create = h('button', { class: 'btn' }, 'Publish course card');
  create.addEventListener('click', busy(create, async function () {
    if (!okCreds.length) { toast('You can publish once a course is verified with a grade of ' + MIN_GRADE + ' or better. Upload your grade sheet above.', true); return; }
    if (!(Number(nc.value) >= 1)) { toast('Enter how many paid classes the price covers.', true); return; }
    var chosen = svc.map(function (l) { return l.firstChild; }).filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
    if (!chosen.length) { toast('Choose at least one service.', true); return; }
    var isTopic = kind.value === 'topic', scopeOf = { theory: 'theory_full', lab: 'lab', assignment: 'assignments', project: 'project_individual' };
    var startISO = start.value ? new Date(start.value).toISOString() : null;
    if (slots.length && !startISO) { toast('Set the course start date to generate weekly classes.', true); return; }
    var ins = await sb.from('offerings').insert({ tutor_id: uid, course_id: course.value, scope: scopeOf[chosen[0]], kind: kind.value, services: chosen, topic: isTopic ? topicIn.value.trim() : null, display_title: !isTopic && titleIn.value.trim() ? titleIn.value.trim() : null, trial_classes: isTopic ? 0 : Number(tc.value), split_payment: !isTopic && split.checked, price_model: pm.value, mode: 'online', price_bdt: Number(price.value), paid_classes: Number(nc.value), teaching_style: style.value.trim() || null, description: desc.value.trim() || null, trial_days: 7, max_students: maxs.value ? Number(maxs.value) : null, starts_at: startISO, duration_weeks: weeks.value ? Number(weeks.value) : null, status: 'active' }).select('id').single();
    if (ins.error) { toast(ins.error.code === '23505' ? 'You already have a card like this for this course. Edit that one instead.' : ins.error.message, true); return; }
    if (slots.length) {
      var rules = slots.map(function (s) { return { weekday: Number(s.wd.value), start: s.tm.value, duration_min: Number(s.du.value) }; });
      await rpc('generate_weekly_sessions', { p_offering_id: ins.data.id, p_starts_at: startISO, p_duration_weeks: Number(weeks.value), p_rules: rules, p_meeting_url: null }, 'Course card published with weekly classes.');
    } else toast('Course card published.');
    route();
  }));

  /* my offerings with schedule and roster */
  var offerCards = offs.map(function (o, i) {
    var roster = (rosters[i] && rosters[i].data) || [];
    var os = sessions.filter(function (s) { return s.offering_id === o.id && !s.cancelled; });
    var upcoming = os.filter(function (s) { return new Date(s.ends_at) > new Date(); }).slice(0, 6);
    var past = os.filter(function (s) { return new Date(s.ends_at) <= new Date(); }).reverse().slice(0, 4);
    var tog = h('button', { class: 'btn small ghost' }, o.status === 'active' ? 'Pause' : 'Activate');
    tog.addEventListener('click', busy(tog, async function () {
      var e = await sb.from('offerings').update({ status: o.status === 'active' ? 'paused' : 'active' }).eq('id', o.id);
      if (e.error) toast(e.error.message, true); else route();
    }));
    var ed = h('textarea', { maxlength: '2000' }), es = h('textarea', { maxlength: '1500' }), esv = h('button', { class: 'btn small' }, 'Save changes');
    var et = h('input', { maxlength: '120' }); et.value = o.display_title || ''; ed.value = o.description || ''; es.value = o.teaching_style || '';
    esv.addEventListener('click', busy(esv, async function () {
      var e = await sb.from('offerings').update({ display_title: o.kind === 'topic' ? null : et.value.trim() || null, description: ed.value.trim() || null, teaching_style: es.value.trim() || null }).eq('id', o.id);
      if (e.error) toast(e.error.message, true); else toast('Course card updated.');
    }));
    var comm = h('button', { class: 'btn small ghost' }, 'Open community');
    comm.addEventListener('click', busy(comm, function () { return goRoom(o.id, 'community'); }));
    var parts = [h('div', { class: 'row' }, badge(o.status), h('strong', {}, courseTitle(o)), h('a', { class: 'btn small', href: '#/class/' + o.id }, 'Class page'), tog, comm),
      h('p', { class: 'small muted' }, label(o) + ', ' + (PRICE_MODELS[o.price_model] || '') + ', ' + taka(o.price_bdt) + (o.starts_at ? ', starts ' + fmtDate(o.starts_at) : ''))];
    parts.push(h('details', {}, h('summary', {}, 'Edit title and description'), o.kind === 'topic' ? null : field('Title students see', et), field('What students get', ed), field('How you teach', es), esv));
    parts.push(h('hr'), h('strong', {}, 'Students (' + roster.length + ')'));
    if (!roster.length) parts.push(h('p', { class: 'small muted' }, 'No students yet.'));
    roster.forEach(function (s) {
      var btns = [];
      if (s.status === 'trial' || s.status === 'active' || s.status === 'completed') {
        var ms = h('button', { class: 'btn small ghost' }, 'Message');
        ms.addEventListener('click', busy(ms, function () { return goRoom(o.id, 'direct', s.enrollment_id); }));
        btns.push(ms);
      }
      if (s.status === 'trial' && !o.paid_classes) {
        var ex = h('button', { class: 'btn small ghost' }, 'Extend trial');
        ex.addEventListener('click', busy(ex, async function () { var d = prompt('Extend by how many days? (1 to 14)', '3'); if (d && await rpc('extend_trial', { p_enrollment_id: s.enrollment_id, p_days: Number(d) }, 'Trial extended.')) route(); }));
        btns.push(ex);
      }
      if (s.status === 'active' && !o.paid_classes) {
        var dn = h('button', { class: 'btn small' }, 'Mark completed');
        dn.addEventListener('click', busy(dn, async function () { if (confirm('Mark this course as completed?') && await rpc('complete_enrollment', { p_enrollment_id: s.enrollment_id }, 'Marked as completed.')) route(); }));
        btns.push(dn);
      }
      parts.push(h('div', { class: 'sess' }, h('span', {}, s.display_name), badge(s.status), h('span', { class: 'small muted' }, s.status === 'trial' ? 'trial ends ' + fmtDate(s.trial_ends_at) : ''), btns));
    });
    parts.push(h('hr'), h('strong', {}, 'Classes'));
    if (!upcoming.length) parts.push(h('p', { class: 'small muted' }, 'No upcoming classes.'));
    upcoming.forEach(function (s) {
      var cn = h('button', { class: 'btn small bad' }, 'Cancel');
      cn.addEventListener('click', busy(cn, async function () { if (confirm('Cancel this class? Students will be notified.') && await rpc('cancel_session', { p_session_id: s.id }, 'Class cancelled.')) route(); }));
      parts.push(h('div', { class: 'sess' }, h('span', {}, fmtDT(s.starts_at) + (s.topic ? ', ' + s.topic : '')), countdown(s.starts_at, 'in '), cn));
    });
    past.forEach(function (s) {
      var ri = h('input', { placeholder: 'Unlisted YouTube link of the recording', maxlength: '200' });
      var rs = h('button', { class: 'btn small' }, 'Save recording link');
      rs.addEventListener('click', busy(rs, async function () { if (await rpc('set_session_recording', { p_session_id: s.id, p_url: ri.value.trim() }, 'Recording saved for students.')) route(); }));
      var md = h('button', { class: 'btn small' }, 'Class delivered');
      md.addEventListener('click', busy(md, function () { return markDelivered(s.id); }));
      parts.push(h('div', { class: 'sess' }, h('span', {}, fmtDT(s.starts_at)), md, ri, rs));
    });
    var dt = h('input', { type: 'datetime-local' }), du = h('input', { type: 'number', min: '15', max: '300', value: '60' }), tp2 = h('input', { maxlength: '200', placeholder: 'Topic (optional)' }), ln = h('input', { maxlength: '300', placeholder: 'Your own meeting link (optional, otherwise a free Jitsi room is used)' });
    var addS = h('button', { class: 'btn small' }, 'Add class');
    addS.addEventListener('click', busy(addS, async function () {
      if (!dt.value) { toast('Choose a date and time.', true); return; }
      if (await rpc('add_session', { p_offering_id: o.id, p_starts_at: new Date(dt.value).toISOString(), p_duration_min: Number(du.value), p_topic: tp2.value || null, p_meeting_url: ln.value.trim() || null }, 'Class added. Students were notified.')) route();
    }));
    parts.push(h('hr'), h('strong', {}, 'Add a one-off class'), h('div', { class: 'row' }, dt, h('span', { class: 'small muted' }, 'minutes:'), du), tp2, ln, addS);
    return card.apply(null, parts);
  });

  var qs = (res[2].data || []).map(function (qq) {
    var ans = h('textarea', { maxlength: '4000', placeholder: 'Write your answer' });
    ans.value = qq.answer || '';
    var sv = h('button', { class: 'btn small' }, qq.answer ? 'Update answer' : 'Answer');
    sv.addEventListener('click', busy(sv, async function () {
      var e = await sb.from('questions').update({ answer: ans.value.trim() }).eq('id', qq.id);
      if (e.error) toast(e.error.message, true); else toast('Answer saved.');
    }));
    return card(h('div', { class: 'small muted' }, fmtDate(qq.created_at)), h('p', {}, qq.body), ans, sv);
  });

  /* quiz builder */
  var NL = String.fromCharCode(10);
  var qzOff = sel(offs.map(function (o) { return [o.id, o.courses.code + ' ' + o.courses.title]; }), '');
  var qzTitle = h('input', { maxlength: '120', placeholder: 'Quiz title, for example: Week 3 quiz' });
  var qzInfo = h('textarea', { maxlength: '1000', placeholder: 'Instructions for students (optional)' });
  var qzOpen = h('input', { type: 'datetime-local' });
  var qzClose = h('input', { type: 'datetime-local' });
  var qzMin = h('input', { type: 'number', min: '1', max: '300', value: '30' });
  var qzBox = h('div', {});
  var qzRows = [];
  function addQuestion() {
    var kind = sel([['mcq', 'Multiple choice'], ['text', 'Written answer']], 'mcq');
    var prompt = h('textarea', { maxlength: '1000', placeholder: 'Question' });
    var opts = h('textarea', { placeholder: 'Options, one per line (2 to 6)' });
    var corr = h('input', { type: 'number', min: '1', max: '6', placeholder: 'Number of the correct option, for example 2' });
    var pts = h('input', { type: 'number', min: '1', max: '20', value: '1' });
    var mcqBox = h('div', {}, field('Options (one per line)', opts), field('Correct option number', corr));
    var rm = h('button', { class: 'btn small ghost', type: 'button' }, 'Remove question');
    var row = h('div', { class: 'card' }, field('Type', kind), field('Question', prompt), mcqBox, field('Points', pts), rm);
    var r = { kind: kind, prompt: prompt, opts: opts, corr: corr, pts: pts };
    qzRows.push(r);
    kind.addEventListener('change', function () { mcqBox.style.display = kind.value === 'mcq' ? '' : 'none'; });
    rm.addEventListener('click', function () { qzRows = qzRows.filter(function (x) { return x !== r; }); row.remove(); });
    qzBox.append(row);
  }
  addQuestion();
  var addQBtn = h('button', { class: 'btn small ghost', type: 'button' }, 'Add another question');
  addQBtn.addEventListener('click', addQuestion);
  var qzCreate = h('button', { class: 'btn' }, 'Create quiz');
  qzCreate.addEventListener('click', busy(qzCreate, async function () {
    if (!offs.length) { toast('Publish a course card first.', true); return; }
    if (!qzOpen.value || !qzClose.value) { toast('Set when the quiz opens and closes.', true); return; }
    var questions = qzRows.map(function (r) {
      var o = { kind: r.kind.value, prompt: r.prompt.value.trim(), points: Number(r.pts.value) || 1 };
      if (o.kind === 'mcq') { o.options = r.opts.value.split(NL).map(function (s) { return s.trim(); }).filter(Boolean); o.correct = Number(r.corr.value) - 1; }
      return o;
    });
    var ok = await rpc('create_quiz', { p_offering_id: qzOff.value, p_title: qzTitle.value, p_instructions: qzInfo.value, p_opens_at: new Date(qzOpen.value).toISOString(), p_closes_at: new Date(qzClose.value).toISOString(), p_time_limit_min: Number(qzMin.value), p_questions: questions }, 'Quiz created. Students were notified.');
    if (ok) route();
  }));
  var myQuizzes = (res[3].data || []).map(function (x) {
    var delq = h('button', { class: 'btn small bad' }, 'Delete');
    delq.addEventListener('click', busy(delq, async function () { if (confirm('Delete this quiz?') && await rpc('delete_quiz', { p_quiz: x.quiz_id }, 'Quiz deleted.')) route(); }));
    return card(h('div', { class: 'row' }, h('strong', {}, x.title), tag(x.course_code), x.to_mark > 0 ? tag(x.to_mark + ' to mark', 'warn') : null),
      h('p', { class: 'small muted' }, 'Open ' + fmtDT(x.opens_at) + ' to ' + fmtDT(x.closes_at) + ', ' + x.time_limit_min + ' min, ' + x.submitted + ' submitted'),
      h('div', { class: 'row' }, h('a', { class: 'btn small', href: '#/quiz-results/' + x.quiz_id }, 'Results and marking'), delq));
  });

  var step1 = card(h('h3', {}, '1. Add a course you have taken'), h('p', { class: 'small muted' }, 'Search your university catalog. The course name fills in automatically. Then upload a photo or PDF of your grade sheet so our team can verify it. Only courses verified with ' + MIN_GRADE + ' or better can be offered. Your grade is only shown to students if you choose to show it.'),
      field('Course', q), results, pickedEl, field('Faculty member you took it under', inst), field('Semester', term), field('Your grade', grade), h('label', { class: 'inline' }, pub, 'Show my grade to students'), h('div', { class: 'row' }, addCred));
  step1.id = 'addcourse';
  var guideBtn = h('button', { class: 'btn small ghost', type: 'button' }, 'How it works');
  guideBtn.addEventListener('click', function () { openGuide(fee); });
  show(h('div', { class: 'row' }, h('h1', {}, 'Tutor dashboard'), guideBtn),
    step1,
    credList.length ? credList : h('p', { class: 'muted small' }, 'No courses added yet.'),
    card(h('h3', {}, '2. Create a course card'), h('p', { class: 'small muted' }, 'Offer theory (first half, second half or full), lab, assignments or a project. Every card includes a free trial of at least 7 days. Amusing Mentor keeps ' + fee + '% of each course sold and you keep ' + (100 - fee) + '%.'),
      okCreds.length ? null : h('p', { class: 'small err' }, 'No verified course yet. Once our team verifies a course with ' + MIN_GRADE + ' or better, it appears in the list below.'),
      field('Course', course), field('What are you teaching?', kind), topicF, titleF, h('div', { class: 'field' }, h('span', {}, 'What is covered?'), h('div', { class: 'checks' }, svc)), h('p', { class: 'small muted' }, 'Guide students through assignments and projects. Doing graded work for them leads to a ban.'), field('Group or private', pm), field('Total price for the course (BDT)', price), field('How many paid classes does this price cover?', nc), splitF, trialF, field('How you will teach', style), field('Short description', desc), field('Max students', maxs),
      field('Course start (date and time)', start), field('Course length (weeks)', weeks),
      h('strong', {}, 'Weekly class times'), h('p', { class: 'small muted' }, 'Add one or more weekly slots and classes are created for the whole course. You can also add one-off classes below after publishing.'), slotsBox, h('div', { class: 'row' }, addSlotBtn), h('hr'), create),
    h('h2', {}, 'My course cards'), offerCards.length ? offerCards : h('p', { class: 'muted small' }, 'None yet.'),
    h('h2', {}, 'Quizzes'),
    offs.length ? card(h('h3', {}, 'Create a quiz'), h('p', { class: 'small muted' }, 'Students in the course are notified. Multiple choice is marked automatically; you mark written answers. Correct answers are shown to students only after the quiz closes.'),
      field('Course card', qzOff), field('Title', qzTitle), field('Instructions', qzInfo), field('Opens', qzOpen), field('Closes', qzClose), field('Time limit (minutes)', qzMin), qzBox, h('div', { class: 'row' }, addQBtn, qzCreate)) : h('p', { class: 'muted small' }, 'Publish a course card to create quizzes.'),
    myQuizzes.length ? myQuizzes : h('p', { class: 'muted small' }, 'No quizzes yet.'),
    h('h2', {}, 'Questions from students'), qs.length ? qs : h('p', { class: 'muted small' }, 'No questions yet.'));
  if (!guideSeen()) openGuide(fee);
}

/* ---------- Admin ---------- */
var adminTab = 'apps';
async function admin() {
  if (!isStaff()) { show(card('This page is for staff only.')); return; }
  var box = h('div', {});
  var tabs = h('div', { class: 'tabs' });
  var defs = [['apps', 'Tutor applications'], ['creds', 'Grades'], ['pays', 'Payments'], ['help', 'Help desk'], ['catalog', 'Universities and courses']];
  defs.push(['library', 'Library'], ['helper', 'Helper gaps']);
  if (me.profile.role === 'admin') defs.push(['money', 'Money'], ['users', 'Users'], ['staff', 'Staff']);
  async function draw() {
    tabs.replaceChildren.apply(tabs, defs.map(function (d) {
      var b = h('button', { class: 'btn' + (adminTab === d[0] ? ' on' : '') }, d[1]);
      b.addEventListener('click', function () { adminTab = d[0]; draw(); });
      return b;
    }));
    box.replaceChildren(h('p', { class: 'muted' }, 'Loading...'));
    try {
      var fn = { apps: adminApps, creds: adminCreds, pays: adminPays, help: adminHelp, catalog: adminCatalog, staff: adminStaff, money: adminMoney, users: adminUsers, library: adminLibrary, helper: adminHelper }[adminTab];
      box.replaceChildren(await fn(draw));
    } catch (e) { box.replaceChildren(card(h('p', { class: 'err' }, e.message || 'Error'))); }
  }
  show(h('h1', {}, me.profile.role === 'admin' ? 'Admin' : 'Staff'), tabs, box);
  draw();
}
async function adminApps(redraw) {
  var r = await sb.from('tutor_applications').select('id,student_number,bio,cgpa,study_year,semester,created_at,universities(short_name),faculties(name),profiles!tutor_applications_user_id_fkey(email,full_name)').eq('status', 'pending').order('created_at');
  if (r.error) throw r.error;
  var wrap = h('div', {});
  if (!r.data.length) wrap.append(h('p', { class: 'muted' }, 'No pending applications.'));
  r.data.forEach(function (a) {
    var note = h('input', { maxlength: '300', placeholder: 'Note (optional)' });
    function act(ok) { return async function () { if (await rpc('review_tutor_application', { p_id: a.id, p_approve: ok, p_note: note.value || null }, ok ? 'Tutor approved.' : 'Application rejected.')) redraw(); }; }
    var yes = h('button', { class: 'btn small' }, 'Approve'), no = h('button', { class: 'btn small bad' }, 'Reject');
    yes.addEventListener('click', busy(yes, act(true))); no.addEventListener('click', busy(no, act(false)));
    wrap.append(card(h('strong', {}, a.profiles ? ((a.profiles.full_name ? a.profiles.full_name + ', ' : '') + (a.profiles.email || '')) : 'Applicant'), h('p', { class: 'small muted' }, (a.universities ? a.universities.short_name : '') + ', ' + (a.faculties ? a.faculties.name : '') + ', ID ' + a.student_number + ', ' + fmtDate(a.created_at)), h('p', { class: 'small muted' }, (a.cgpa !== null && a.cgpa !== undefined ? 'CGPA ' + a.cgpa : 'CGPA not given') + (a.study_year ? ', ' + a.study_year : '') + (a.semester ? ', ' + a.semester : '')), h('p', {}, a.bio), note, h('div', { class: 'row' }, yes, no)));
  });
  return wrap;
}
async function adminCreds(redraw) {
  var r = await sb.rpc('pending_credentials');
  if (r.error) throw r.error;
  var rows = r.data || [];
  var paths = rows.map(function (c) { return c.evidence_path; }).filter(Boolean);
  var urls = {};
  if (paths.length) {
    var su = await sb.storage.from('evidence').createSignedUrls(paths, 600);
    (su.data || []).forEach(function (x) { if (x.signedUrl && x.path) urls[x.path] = x.signedUrl; });
  }
  var wrap = h('div', {}, h('p', { class: 'muted small' }, 'Open the proof and check the student name, course and grade. The file is deleted after you decide. If there is no file, only verify after checking in person, for example on a screen-share of the student portal.'));
  if (!rows.length) wrap.append(h('p', { class: 'muted' }, 'No grades waiting for verification.'));
  rows.forEach(function (c) {
    var note = h('input', { maxlength: '300', placeholder: 'Note to the tutor (required when rejecting)' });
    function decide(ok) {
      return async function () {
        var why = note.value.trim() || null;
        if (!ok && !why) { toast('Add a short reason for rejecting.', true); return; }
        var done = await rpc('verify_credential', { p_id: c.id, p_ok: ok, p_method: c.evidence_path ? 'transcript' : 'manual', p_note: why }, ok ? 'Grade verified.' : 'Grade rejected.');
        if (!done) return;
        if (c.evidence_path) {
          var rm = await sb.storage.from('evidence').remove([c.evidence_path]);
          if (!rm.error && rm.data && rm.data.length) await sb.rpc('clear_credential_evidence', { p_id: c.id });
        }
        redraw();
      };
    }
    var yes = h('button', { class: 'btn small' }, 'Verify grade'), no = h('button', { class: 'btn small bad' }, 'Reject');
    yes.addEventListener('click', busy(yes, decide(true)));
    no.addEventListener('click', busy(no, decide(false)));
    var proof = c.evidence_path
      ? (urls[c.evidence_path] ? h('a', { class: 'btn small ghost', href: urls[c.evidence_path], target: '_blank', rel: 'noopener noreferrer' }, 'Open proof') : h('span', { class: 'small err' }, 'Proof could not be loaded'))
      : h('span', { class: 'small muted' }, 'No file uploaded');
    wrap.append(card(
      h('strong', {}, (c.tutor_name || 'Tutor') + ': ' + c.course_code + ' ' + c.course_title),
      h('p', { class: 'small muted' }, (c.tutor_email || '') + ', claims grade ' + c.grade + (c.instructor_name ? ' under ' + c.instructor_name : '') + (c.term ? ', ' + c.term : '')),
      eligible(c) ? null : h('p', { class: 'small err' }, 'Below ' + MIN_GRADE + ': this grade cannot be used to tutor the course.'),
      h('div', { class: 'row' }, proof), note, h('div', { class: 'row' }, yes, no)));
  });
  return wrap;
}
async function adminPays(redraw) {
  var cq = await sb.rpc('course_payment_queue'), box = h('div', {});
  if (cq.error) box.append(card(h('p', { class: 'err' }, cq.error.message)));
  (cq.data || []).forEach(function (p) {
    var ok = h('button', { class: 'btn small' }, 'Money received: open classes'), no = h('button', { class: 'btn small bad' }, 'Reject');
    ok.addEventListener('click', busy(ok, async function () { if (confirm('Is ' + taka(p.amount) + ' with TrxID ' + p.trx_id + ' in your bKash statement?') && await rpc('review_course_payment', { p_id: p.id, p_ok: true, p_note: null }, 'Confirmed. Classes are open.')) redraw(); }));
    no.addEventListener('click', busy(no, async function () { var n = prompt('Reason for the student'); if (n && await rpc('review_course_payment', { p_id: p.id, p_ok: false, p_note: n }, 'Rejected.')) redraw(); }));
    box.append(card(h('div', { class: 'row' }, h('strong', {}, taka(p.amount)), h('span', {}, 'TrxID ' + p.trx_id + ', from ' + p.sender)), h('p', { class: 'small muted' }, p.code + ', ' + p.student + ', ' + p.classes + ' of ' + p.paid_classes + ' classes, ' + fmtDT(p.created_at)), h('div', { class: 'row' }, ok, no)));
  });
  if (!cq.error && !(cq.data || []).length) box.append(h('p', { class: 'muted' }, 'No payments to check.'));
  var old = await adminPaysOld(redraw);
  if (old.querySelector('.card')) box.append(h('h2', {}, 'Older payments'), old);
  return box;
}
async function adminPaysOld(redraw) {
  var r = await sb.from('payments').select('id,amount_bdt,trx_id,sender_number,status,created_at,enrollments(status,offerings(courses(code)))').in('status', ['submitted', 'held']).order('created_at');
  if (r.error) throw r.error;
  var wrap = h('div', {});
  if (!r.data.length) wrap.append(h('p', { class: 'muted' }, 'No payments waiting.'));
  var isAdmin = me.profile.role === 'admin';
  r.data.forEach(function (p) {
    var e = p.enrollments || {};
    var btns = [];
    if (p.status === 'submitted') {
      var ok = h('button', { class: 'btn small' }, 'Money received: hold it');
      ok.addEventListener('click', busy(ok, async function () { if (await rpc('verify_payment', { p_id: p.id, p_ok: true, p_note: null }, 'Payment verified and held.')) redraw(); }));
      var no = h('button', { class: 'btn small bad' }, 'Reject');
      no.addEventListener('click', busy(no, async function () { var why = prompt('Reason for rejecting'); if (why && await rpc('verify_payment', { p_id: p.id, p_ok: false, p_note: why }, 'Payment rejected.')) redraw(); }));
      btns.push(ok, no);
    } else if (isAdmin) {
      var rel = h('button', { class: 'btn small' }, 'Release to tutor');
      rel.addEventListener('click', busy(rel, async function () { if (confirm('Release this payment? Only do this after you have sent the tutor their share.') && await rpc('release_payment', { p_id: p.id }, 'Released.')) redraw(); }));
      var rf = h('button', { class: 'btn small bad' }, 'Refund');
      rf.addEventListener('click', busy(rf, async function () { var why = prompt('Refund note'); if (why !== null && await rpc('refund_payment', { p_id: p.id, p_note: why }, 'Marked refunded. Send the money back via bKash.')) redraw(); }));
      btns.push(rel, rf);
    }
    wrap.append(card(h('div', { class: 'row' }, badge(p.status), h('strong', {}, taka(p.amount_bdt)), h('span', { class: 'small' }, 'TrxID ' + p.trx_id + ', from ' + p.sender_number)),
      h('p', { class: 'small muted' }, (e.offerings && e.offerings.courses ? e.offerings.courses.code : '') + (e.status ? ', course ' + e.status.replace(/_/g, ' ') : '') + ', ' + fmtDate(p.created_at)),
      h('div', { class: 'row' }, btns)));
  });
  return wrap;
}
async function adminCatalog(redraw) {
  var res = await Promise.all([
    sb.from('universities').select('id,name,short_name,email_domains').order('short_name'),
    sb.from('public_settings').select('key,value').eq('key', 'bkash_number'),
    sb.from('app_settings').select('key,value').eq('key', 'min_grade_to_tutor')
  ]);
  if (res[0].error) throw res[0].error;
  var unis = res[0].data, wrap = h('div', {});
  unis.forEach(function (u) {
    var dom = h('input', { placeholder: 'student email domains, comma separated' });
    dom.value = (u.email_domains || []).join(', ');
    var sv = h('button', { class: 'btn small' }, 'Save domains');
    sv.addEventListener('click', busy(sv, async function () {
      var arr = dom.value.split(',').map(function (x) { return x.trim().toLowerCase().replace(/^@/, ''); }).filter(Boolean);
      var e = await sb.from('universities').update({ email_domains: arr }).eq('id', u.id);
      if (e.error) toast(e.error.message, true); else toast('Saved.');
    }));
    wrap.append(card(h('strong', {}, u.name + ' (' + u.short_name + ')'), field('Student email domains', dom), sv));
  });
  var un = h('input', { placeholder: 'University name' }), us = h('input', { placeholder: 'Short name, e.g. NSU' }), ud = h('input', { placeholder: 'Student email domain' });
  var addU = h('button', { class: 'btn' }, 'Add university');
  addU.addEventListener('click', busy(addU, async function () {
    var e = await sb.from('universities').insert({ name: un.value.trim(), short_name: us.value.trim(), email_domains: ud.value.trim() ? [ud.value.trim().toLowerCase().replace(/^@/, '')] : [] });
    if (e.error) toast(e.error.message, true); else { toast('University added.'); redraw(); }
  }));
  var fu = sel(unis.map(function (u) { return [u.id, u.short_name]; }), ''), fn = h('input', { placeholder: 'Faculty name' });
  var addF = h('button', { class: 'btn' }, 'Add faculty');
  addF.addEventListener('click', busy(addF, async function () {
    var e = await sb.from('faculties').insert({ university_id: fu.value, name: fn.value.trim() });
    if (e.error) toast(e.error.message, true); else { toast('Faculty added.'); fn.value = ''; }
  }));
  var cu = sel(unis.map(function (u) { return [u.id, u.short_name]; }), ''), cc = h('input', { placeholder: 'Course code, e.g. CSE110' }), ct = h('input', { placeholder: 'Course title' });
  var addC = h('button', { class: 'btn' }, 'Add course');
  addC.addEventListener('click', busy(addC, async function () {
    var e = await sb.from('courses').insert({ university_id: cu.value, code: cc.value.trim().toUpperCase(), title: ct.value.trim(), department: cc.value.trim().toUpperCase().split(' ')[0] });
    if (e.error) toast(e.error.message, true); else { toast('Course added.'); cc.value = ''; ct.value = ''; }
  }));
  wrap.append(card(h('h3', {}, 'Add a university'), field('Name', un), field('Short name', us), field('Student email domain', ud), addU),
    card(h('h3', {}, 'Add a faculty'), field('University', fu), field('Faculty', fn), addF),
    card(h('h3', {}, 'Add a course'), field('University', cu), field('Code', cc), field('Title', ct), addC));
  if (me.profile.role === 'admin') {
    var bk = h('input', { placeholder: 'e.g. 01XXXXXXXXX', maxlength: '16' });
    bk.value = res[1].data && res[1].data[0] ? res[1].data[0].value : '';
    var sb2 = h('button', { class: 'btn' }, 'Save bKash number');
    sb2.addEventListener('click', busy(sb2, async function () {
      var e = await sb.from('public_settings').upsert({ key: 'bkash_number', value: bk.value.trim() });
      if (e.error) toast(e.error.message, true); else toast('bKash number saved. Students will see it when paying.');
    }));
    var mg = sel(GRADES.map(function (g) { return [g, g]; }), res[2].data && res[2].data[0] ? res[2].data[0].value : 'A-');
    var smg = h('button', { class: 'btn' }, 'Save minimum grade');
    smg.addEventListener('click', busy(smg, async function () {
      var e = await sb.from('app_settings').upsert({ key: 'min_grade_to_tutor', value: mg.value });
      if (e.error) toast(e.error.message, true); else toast('Saved. Tutors need at least this grade in a course to offer it.');
    }));
    wrap.append(card(h('h3', {}, 'Payment number'), h('p', { class: 'small muted' }, 'Students send money to this bKash number.'), field('bKash number', bk), sb2),
      card(h('h3', {}, 'Minimum grade to tutor a course'), field('Minimum grade', mg), smg));
  }
  return wrap;
}
async function adminStaff(redraw) {
  var res = await Promise.all([
    sb.from('staff_members').select('user_id,permissions,active,profiles(email)'),
    sb.from('staff_invites').select('email,permissions,created_at')
  ]);
  if (res[0].error) throw res[0].error;
  var email = h('input', { type: 'email', placeholder: 'employee Gmail address' });
  var checks = Object.keys(PERMS).map(function (k) { var cb = h('input', { type: 'checkbox', value: k }); return h('label', {}, cb, PERMS[k]); });
  var inv = h('button', { class: 'btn' }, 'Invite');
  inv.addEventListener('click', busy(inv, async function () {
    var perms = checks.map(function (l) { return l.firstChild; }).filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
    if (await rpc('invite_staff', { p_email: email.value, p_permissions: perms, p_university_id: null }, 'Invited. They get access when they sign in with Google.')) redraw();
  }));
  var wrap = h('div', {}, card(h('h3', {}, 'Invite an employee'), field('Gmail', email), h('div', { class: 'checks' }, checks), inv, h('p', { class: 'small muted' }, 'Releasing and refunding money always stays with the admin.')));
  (res[0].data || []).forEach(function (s) {
    var rv = h('button', { class: 'btn small bad' }, s.active ? 'Remove access' : 'Restore access');
    rv.addEventListener('click', busy(rv, async function () {
      var e = await sb.from('staff_members').update({ active: !s.active }).eq('user_id', s.user_id);
      if (e.error) toast(e.error.message, true); else redraw();
    }));
    wrap.append(card(h('div', { class: 'row' }, badge(s.active ? 'active' : 'cancelled'), h('strong', {}, s.profiles ? s.profiles.email : s.user_id)), h('p', { class: 'small muted' }, (s.permissions || []).map(function (p) { return PERMS[p] || p; }).join(', ')), rv));
  });
  (res[1].data || []).forEach(function (i) {
    wrap.append(card(h('div', { class: 'row' }, badge('pending'), h('strong', {}, i.email)), h('p', { class: 'small muted' }, 'Waiting for first sign-in. ' + (i.permissions || []).map(function (p) { return PERMS[p] || p; }).join(', '))));
  });
  return wrap;
}

/* ---------- Router ---------- */
var routes = [
  [new RegExp('^#/?$'), home],
  [new RegExp('^#/start$'), gateway],
  [new RegExp('^#/at/([a-z0-9]+)$'), atCampus],
  [new RegExp('^#/community$'), community],
  [new RegExp('^#/question/([0-9a-f-]{36})$'), question],
  [new RegExp('^#/balance$'), balance],
  [new RegExp('^#/ratings$'), ratings],
  [new RegExp('^#/library$'), library],
  [new RegExp('^#/library/([0-9a-f-]{36})$'), libraryCourse],
  [new RegExp('^#/study(?:/([A-Za-z0-9]{2,12}))?$'), studyPage],
  [new RegExp('^#/records$'), records],
  [new RegExp('^#/class/([0-9a-f-]{36})$'), classPage],
  [new RegExp('^#/explore$'), explore],
  [new RegExp('^#/offer/([0-9a-f-]{36})$'), offer],
  [new RegExp('^#/requests$'), requests],
  [new RegExp('^#/dashboard$'), dashboard],
  [new RegExp('^#/messages$'), messages],
  [new RegExp('^#/chat/([0-9a-f-]{36})$'), chatRoom],
  [new RegExp('^#/quiz/([0-9a-f-]{36})$'), quizPage],
  [new RegExp('^#/quiz-results/([0-9a-f-]{36})$'), quizResults],
  [new RegExp('^#/help$'), helpHome],
  [new RegExp('^#/help/([0-9a-f-]{36})$'), ticketView],
  [new RegExp('^#/tutor$'), tutor],
  [new RegExp('^#/admin$'), admin]
];
async function route() {
  var hash = location.hash || '#/';
  clearTimers();
  clearQuizGuard();
  renderSide().catch(function () {});
  for (var i = 0; i < routes.length; i++) {
    var m = hash.match(routes[i][0]);
    if (m) {
      loading();
      app.classList.remove('enter');
      try { await routes[i][1].apply(null, m.slice(1)); if (hash === (location.hash || '#/')) { void app.offsetWidth; app.classList.add('enter'); } }
      catch (e) { show(card(h('p', { class: 'err' }, 'Something went wrong: ' + (e.message || 'please try again.')))); }
      return;
    }
  }
  show(card('Page not found.'));
}

/* ---------- Menu (three-line button) ---------- */
var menuBtn = h('button', { class: 'menu-btn', id: 'menuBtn', type: 'button', 'aria-label': 'Open menu', 'aria-expanded': 'false' }, h('span', {}), h('span', {}), h('span', {}));
var scrim = h('div', { id: 'navScrim' });
document.querySelector('.bar').prepend(menuBtn);
document.body.append(scrim);
function setMenu(open) {
  sidenav.classList.toggle('open', open);
  scrim.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
}
menuBtn.addEventListener('click', function () { setMenu(!sidenav.classList.contains('open')); });
scrim.addEventListener('click', function () { setMenu(false); });
sidenav.addEventListener('click', function (ev) { if (ev.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') setMenu(false); });

window.addEventListener('hashchange', function () { setMenu(false); renderNav(); window.scrollTo(0, 0); route(); });
var lastUid = null;
sb.auth.onAuthStateChange(function (ev, session) {
  var uid = session && session.user ? session.user.id : null;
  if ((ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') && uid !== lastUid) {
    lastUid = uid;
    setTimeout(async function () { await loadMe(); route(); }, 0);
  }
});
document.getElementById('q').addEventListener('keydown', function (ev) {
  if (ev.key !== 'Enter') return;
  searchQ = ev.target.value.trim();
  if ((location.hash || '#/') === '#/explore') route(); else location.hash = '#/explore';
});
(async function boot() {
  await loadMe();
  lastUid = me.user ? me.user.id : null;
  if (me.user) studyResume();
  setInterval(function () { if (me.user) loadNotifs().catch(function () {}); }, 60000);
  route();
})();
})();
