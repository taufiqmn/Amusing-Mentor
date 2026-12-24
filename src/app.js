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
var searchUni = '';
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
var OFFER_SEL = 'id,tutor_id,scope,service,format,mode,price_model,price_bdt,trial_days,description,starts_at,duration_weeks,created_at,courses(code,title,university_id,universities(short_name)),tutor_profiles(display_name,avatar_url,rating_public,rating_count)';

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
function show() { app.replaceChildren.apply(app, Array.prototype.slice.call(arguments).filter(function (x) { return x !== null && x !== undefined && x !== false; })); }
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
function mAvatar(t) {
  var u = t && t.avatar_url;
  if (u && u.indexOf('https://') === 0) return h('img', { class: 'av', src: u, alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' });
  return avatar(t && t.display_name);
}
function taka(n) { return '৳' + Number(n).toLocaleString('en-US'); }
function fmtDate(d) { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
function fmtDT(d) { return new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function stars(r, n) { return n ? '★ ' + Number(r).toFixed(1) + ' (' + n + ')' : 'New tutor'; }
function pad(n) { return String(n).padStart(2, '0'); }
function clip(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '...' : s; }
function label(o) { return SCOPES[o.scope] || SERVICES[o.service] || ''; }
function joinNames(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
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
  if (bell) bell.textContent = '🔔' + (unread() ? ' ' + unread() : '');
  var items = notifs.length ? notifs.map(function (n) {
    var a = h('a', { class: 'notif' + (n.read_at ? '' : ' new'), href: n.link && n.link.indexOf('#/') === 0 ? n.link : '#/' }, h('strong', {}, n.title), n.body ? h('div', { class: 'small muted' }, n.body) : null, h('div', { class: 'small muted' }, fmtDate(n.created_at)));
    a.addEventListener('click', function () { notifPanel.className = 'notif-panel'; markRead(n); });
    return a;
  }) : [h('p', { class: 'muted small pad' }, 'No notifications yet.')];
  var mark = h('button', { class: 'btn small ghost', onclick: markAll }, 'Mark all read');
  notifPanel.replaceChildren.apply(notifPanel, [h('div', { class: 'row pad' }, h('strong', {}, 'Notifications'), mark)].concat(items));
}

function renderNav() {
  var isTutor = !!(me.profile && me.profile.role === 'tutor');
  var links = [['#/', 'Home', '⌂'], ['#/explore', 'Explore', '⌕'], ['#/requests', 'Requests', '✎']];
  if (me.user) {
    links.push(['#/dashboard', 'My courses', '▣']);
    links.push(['#/messages', 'Messages' + (unreadMsgs ? ' (' + unreadMsgs + ')' : ''), '✉']);
  }
  if (!isStaff()) links.push(['#/tutor', isTutor ? 'Tutor dashboard' : 'Become a tutor', '★']);
  links.push(['#/help', 'Help desk', '?']);
  if (isStaff()) links.push(['#/admin', 'Admin', '⚙']);
  var cur = location.hash || '#/';
  var items = links.map(function (l) { return h('a', { href: l[0], class: cur === l[0] ? 'on' : '' }, h('span', { class: 'ic' }, l[2]), l[1]); });
  sidenav.replaceChildren.apply(sidenav, items);
  var cta = !isTutor && !isStaff() ? h('a', { class: 'btn small', href: '#/tutor' }, 'Become a tutor') : null;
  var right = me.user
    ? [cta, h('button', { class: 'btn ghost small', id: 'bell', onclick: toggleNotifs }, '🔔'), avatar((me.profile && me.profile.full_name) || (me.profile && me.profile.email) || 'Me'), h('button', { class: 'btn ghost small', onclick: logout }, 'Log out')]
    : [cta, h('button', { class: 'btn', onclick: login }, 'Continue with Google')];
  acct.replaceChildren.apply(acct, right.filter(Boolean));
  drawNotifs();
}

var sideCache = { t: 0, top: [] };
async function renderSide() {
  var panels = [];
  if (me.user) {
    var r = await sb.from('enrollments').select('id,trial_started_at,trial_ends_at,offerings(courses(code))').eq('student_id', me.user.id).eq('status', 'trial').order('trial_ends_at').limit(3);
    var items = (r.data || []).filter(function (e) { return new Date(e.trial_ends_at) > new Date(); });
    panels.push(card(h('h3', {}, 'Free trials'),
      items.length ? items.map(function (e) {
        var total = new Date(e.trial_ends_at) - new Date(e.trial_started_at);
        var used = Date.now() - new Date(e.trial_started_at);
        var pct = Math.max(4, Math.min(100, Math.round(used / total * 100)));
        var left = Math.max(0, Math.ceil((new Date(e.trial_ends_at) - Date.now()) / 864e5));
        var bar = h('i', {});
        bar.style.width = pct + '%';
        return h('div', {}, h('div', { class: 'small' }, (e.offerings && e.offerings.courses ? e.offerings.courses.code : 'Course') + ' — ' + left + ' day' + (left === 1 ? '' : 's') + ' left'), h('div', { class: 'progress' }, bar));
      }) : h('p', { class: 'muted small' }, 'No active trials. Start one from any tutor.'),
      items.length ? h('a', { class: 'btn small', href: '#/dashboard' }, 'Continue a course') : h('a', { class: 'btn small', href: '#/explore' }, 'Find a tutor')));
  } else {
    panels.push(card(h('h3', {}, 'Join free'), h('p', { class: 'small muted' }, 'Sign in with Google to start a free trial with any tutor.'), h('button', { class: 'btn small', onclick: login }, 'Continue with Google')));
  }
  if (Date.now() - sideCache.t > 60000) {
    var t = await sb.from('tutor_profiles').select('user_id,display_name,avatar_url,rating_public,rating_count').eq('is_active', true).gt('rating_count', 0).order('rating_public', { ascending: false }).limit(5);
    sideCache = { t: Date.now(), top: t.data || [] };
  }
  panels.push(card(h('h3', {}, 'Top rated'),
    sideCache.top.length ? sideCache.top.map(function (x) { return h('div', { class: 'mini' }, mAvatar(x), h('div', {}, h('strong', {}, x.display_name), h('div', { class: 'small muted' }, stars(x.rating_public, x.rating_count)))); }) : h('p', { class: 'muted small' }, 'Ratings appear after the first reviews.')));
  side.replaceChildren.apply(side, panels);
}

/* ---------- Course cards ---------- */
function byRating(a, b) { return ((b.tutor_profiles && b.tutor_profiles.rating_public) || 0) - ((a.tutor_profiles && a.tutor_profiles.rating_public) || 0); }
function mentorCard(o, stats) {
  var c = o.courses || {}, t = o.tutor_profiles || {};
  var n = (stats && stats[o.id]) || 0;
  return h('a', { class: 'cc', href: '#/offer/' + o.id },
    h('div', { class: 'cc-top' },
      h('div', { class: 'cc-mentor' }, mAvatar(t), h('div', {}, h('div', { class: 'feed-t' }, t.display_name || 'Mentor'), h('div', { class: 'small muted' }, stars(t.rating_public, t.rating_count)))),
      h('div', { class: 'cc-count' }, h('b', {}, String(n)), h('span', { class: 'small muted' }, ' enrolled'))),
    h('div', { class: 'small muted' }, c.universities ? c.universities.short_name : ''),
    h('div', { class: 'cc-title' }, (c.code || '') + ' — ' + (c.title || '')),
    h('div', { class: 'tags' }, tag(label(o), 'good'), tag('✓ Grade verified', 'good'), tag(o.price_model === 'private_session' ? 'Private 1-to-1' : 'Group class'), tag(MODES[o.mode]), tag(o.trial_days + ' days free', 'warn'), o.starts_at ? tag('Starts ' + fmtDate(o.starts_at)) : null),
    o.description ? h('p', { class: 'small' }, clip(o.description, 140)) : null,
    h('div', { class: 'cc-foot' }, h('span', { class: 'price' }, taka(o.price_bdt), h('span', { class: 'small muted' }, o.price_model === 'private_session' ? ' / session' : ' / student')), h('span', { class: 'btn small' }, 'Enroll')));
}
function feedReq(r) {
  return h('a', { class: 'feed hot', href: '#/requests' },
    h('div', { class: 'small muted' }, 'Looking for a tutor · ' + (r.universities ? r.universities.short_name : '') + (r.courses ? ' · ' + r.courses.code : '') + ' · ' + fmtDate(r.created_at)),
    h('div', { class: 'feed-t' }, r.title),
    r.details ? h('p', { class: 'small' }, clip(r.details, 160)) : null,
    h('div', { class: 'tags' }, r.budget_bdt ? tag(taka(r.budget_bdt), 'hot') : null, r.mode ? tag(MODES[r.mode]) : null));
}
function feedTutor(t) {
  return h('div', { class: 'feed' },
    h('div', { class: 'feed-h' }, mAvatar(t), h('div', {}, h('div', { class: 'feed-t' }, t.display_name), h('div', { class: 'small muted' }, (t.universities ? t.universities.short_name + ' · ' : '') + stars(t.rating_public, t.rating_count)))),
    t.bio ? h('p', { class: 'small' }, clip(t.bio, 180)) : null);
}
function tutorPitch(fee) {
  if (isStaff()) return h('div', {});
  var isTutor = !!(me.profile && me.profile.role === 'tutor');
  return h('section', { class: 'pitch' },
    h('div', {}, h('h2', {}, isTutor ? 'Your tutor dashboard' : 'Teach a course you aced. Earn from it.'),
      h('p', { class: 'small' }, isTutor ? 'Add courses, publish course cards and manage your classes.' : 'Passed a course with A- or better? Become a tutor, set your own price and schedule, and keep ' + (100 - fee) + '% of every course you sell. Payments are held safely until your course is completed.')),
    h('a', { class: 'btn', href: '#/tutor' }, isTutor ? 'Open dashboard' : 'Become a tutor'));
}

/* ---------- Home and Explore ---------- */
var homeTab = 'foryou';
async function home() {
  var res = await Promise.all([
    sb.from('offerings').select(OFFER_SEL).eq('status', 'active').order('created_at', { ascending: false }).limit(60),
    sb.from('course_requests').select('id,title,details,budget_bdt,mode,created_at,universities(short_name),courses(code)').eq('status', 'open').order('created_at', { ascending: false }).limit(30),
    sb.from('platform_stats').select('tutors,courses_listed').maybeSingle(),
    sb.from('tutor_profiles').select('user_id,display_name,bio,avatar_url,rating_public,rating_count,universities(short_name)').eq('is_active', true).order('created_at', { ascending: false }).limit(12),
    sb.from('universities').select('id,short_name,name').eq('is_active', true).order('name'),
    getStats(),
    getFee()
  ]);
  if (res[0].error) throw res[0].error;
  var offs = res[0].data || [], reqs = res[1].data || [], ps = res[2].data || {}, tutors = res[3].data || [], unis = res[4].data || [], stats = res[5], fee = res[6];
  var nTut = ps.tutors || 0, nCourses = ps.courses_listed || 0;
  var uniCounts = {};
  offs.forEach(function (o) { var s = o.courses && o.courses.universities ? o.courses.universities.short_name : ''; uniCounts[s] = (uniCounts[s] || 0) + 1; });
  var strip = h('div', { class: 'unis' }, unis.map(function (u) {
    var n = uniCounts[u.short_name] || 0;
    var a = h('a', { class: 'uni-card', href: '#/explore' }, tag('Available now', 'good'), h('div', { class: 'uni-name' }, u.name), h('div', { class: 'small muted' }, n ? n + ' course card' + (n === 1 ? '' : 's') + ' open' : 'Tutors are joining now'));
    a.addEventListener('click', function () { searchUni = u.short_name; });
    return a;
  }));
  var feed = h('div', {});
  var chips = h('div', { class: 'chips' });
  var defs = [['foryou', 'For you'], ['mine', 'My university'], ['requests', 'Requests'], ['tutors', 'New tutors']];
  function cardOf(o) { return mentorCard(o, stats); }
  function draw() {
    chips.replaceChildren.apply(chips, defs.map(function (d) {
      var b = h('button', { class: 'chip' + (homeTab === d[0] ? ' on' : '') }, d[1]);
      b.addEventListener('click', function () { homeTab = d[0]; draw(); });
      return b;
    }));
    var items = [];
    if (homeTab === 'foryou') items = offs.slice().sort(byRating).map(cardOf);
    else if (homeTab === 'requests') items = reqs.map(feedReq);
    else if (homeTab === 'tutors') items = tutors.map(feedTutor);
    else if (!me.user) items = [needLogin('Sign in to see tutors from your university.')];
    else if (!me.profile || !me.profile.university_id) {
      var us = sel(unis.map(function (u) { return [u.id, u.short_name]; }), '');
      var sv = h('button', { class: 'btn' }, 'Save');
      sv.addEventListener('click', busy(sv, async function () {
        var e = await sb.from('profiles').update({ university_id: us.value }).eq('id', me.user.id);
        if (e.error) { toast(e.error.message, true); return; }
        await loadMe(); draw();
      }));
      items = [card(h('h3', {}, 'Which university are you at?'), field('University', us), sv)];
    } else items = offs.filter(function (o) { return o.courses && o.courses.university_id === me.profile.university_id; }).sort(byRating).map(cardOf);
    feed.replaceChildren.apply(feed, items.length ? items : [h('p', { class: 'muted' }, homeTab === 'requests' ? 'No open requests yet.' : 'Nothing here yet. Check back soon, or post a request.')]);
  }
  show(h('section', { class: 'hero' },
      unis.length ? h('p', { class: 'hero-unis' }, 'Now open at ' + joinNames(unis.map(function (u) { return u.name; }))) : null,
      h('h1', {}, 'The senior who passed it can teach it'),
      h('p', {}, 'Course tutoring, lab help, project supervision and assignment guidance from students at your own university. One free week with every tutor.'),
      h('div', { class: 'row' }, h('a', { class: 'btn light', href: '#/explore' }, 'Find a tutor'), h('a', { class: 'btn ghost', href: '#/requests' }, 'Post what you need')),
      h('div', { class: 'stats' }, h('div', {}, h('b', {}, String(nTut)), h('span', {}, 'tutors approved')), h('div', {}, h('b', {}, String(nCourses)), h('span', {}, 'courses listed')), h('div', {}, h('b', {}, '৳0'), h('span', {}, 'first week')))),
    tutorPitch(fee),
    h('h2', { class: 'sec-t' }, 'Universities on Amusing Mentor'), strip,
    chips, feed);
  draw();
}

async function explore() {
  var res = await Promise.all([
    sb.from('universities').select('id,short_name,name').order('short_name'),
    sb.from('offerings').select(OFFER_SEL).eq('status', 'active').order('created_at', { ascending: false }).limit(200),
    getStats()
  ]);
  if (res[1].error) throw res[1].error;
  var unis = res[0].data || [], offs = res[1].data || [], stats = res[2];
  var initUni = searchUni;
  searchUni = '';
  var f = { q: searchQ, uni: initUni, scope: '', mode: '', pm: '', max: '' };
  var list = h('div', { class: 'grid' });
  var count = h('p', { class: 'muted small' });
  function draw() {
    var rows = offs.filter(function (x) {
      var c = x.courses || {}, t = x.tutor_profiles || {};
      var text = [c.code, c.title, t.display_name, x.description].join(' ').toLowerCase().replace(/\s+/g, '');
      var q = f.q.toLowerCase().replace(/\s+/g, '');
      return (!q || text.indexOf(q) >= 0) &&
        (!f.uni || (c.universities && c.universities.short_name === f.uni)) &&
        (!f.scope || x.scope === f.scope) &&
        (!f.mode || x.mode === f.mode) &&
        (!f.pm || x.price_model === f.pm) &&
        (!f.max || x.price_bdt <= Number(f.max));
    });
    rows.sort(byRating);
    count.textContent = rows.length + ' result' + (rows.length === 1 ? '' : 's');
    list.replaceChildren.apply(list, rows.length ? rows.map(function (o) { return mentorCard(o, stats); }) : [h('p', { class: 'muted' }, 'Nothing here yet. Try different filters, or post a request.')]);
  }
  function bind(el, k) { el.addEventListener('input', function () { f[k] = el.value; draw(); }); return el; }
  var qi = h('input', { type: 'search', placeholder: 'Search course, code or tutor', maxlength: '60' });
  qi.value = searchQ;
  var bar = h('div', { class: 'filters' },
    bind(qi, 'q'),
    bind(sel([['', 'All universities']].concat(unis.map(function (u) { return [u.short_name, u.short_name]; })), initUni), 'uni'),
    bind(sel([['', 'Any type']].concat(Object.entries(SCOPES)), ''), 'scope'),
    bind(sel([['', 'Online or in person']].concat(Object.entries(MODES)), ''), 'mode'),
    bind(sel([['', 'Group or private']].concat(Object.entries(PRICE_MODELS)), ''), 'pm'),
    bind(h('input', { type: 'number', min: '0', placeholder: 'Max price' }), 'max'));
  show(h('h1', {}, 'Explore tutors'), bar, count, list);
  draw();
}

/* ---------- Offer detail ---------- */
async function offer(id) {
  var r = await sb.from('offerings').select('*,courses(code,title,universities(name)),tutor_profiles(user_id,display_name,bio,avatar_url,rating_public,rating_count)').eq('id', id).maybeSingle();
  if (r.error) throw r.error;
  var o = r.data;
  if (!o) { show(card('This offering is not available.')); return; }
  var res = await Promise.all([
    sb.from('reviews').select('rating,comment,created_at').eq('tutor_id', o.tutor_id).order('created_at', { ascending: false }).limit(20),
    sb.from('tutor_credentials_public').select('grade,instructor_name,term,verified').eq('tutor_id', o.tutor_id).eq('course_id', o.course_id).maybeSingle(),
    getStats()
  ]);
  var rv = res[0], cr = res[1].data, stats = res[2];
  var c = o.courses || {}, t = o.tutor_profiles || {};
  var enrollBtn = h('button', { class: 'btn' }, 'Start ' + o.trial_days + '-day free trial');
  enrollBtn.addEventListener('click', busy(enrollBtn, async function () {
    if (!me.user) { login(); return; }
    var ok = await rpc('enroll_in_offering', { p_offering_id: id }, 'Your free trial has started.');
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
    starts = h('p', {}, h('strong', {}, 'Course starts: '), fmtDT(o.starts_at), o.duration_weeks ? ' · ' + o.duration_weeks + ' weeks' : '', ' ', future ? countdown(o.starts_at, 'in ') : h('span', { class: 'muted small' }, '(already started, you can still join)'));
  }
  var gradeLine = null;
  if (cr) gradeLine = h('p', { class: 'small' }, 'Took this course' + (cr.instructor_name ? ' under ' + cr.instructor_name : '') + (cr.term ? ' (' + cr.term + ')' : '') + '. ', cr.grade ? 'Grade: ' + cr.grade + '. ' : 'Grade hidden by the tutor. ', cr.verified ? badge('verified') : h('span', { class: 'muted' }, 'Grade not yet verified'));
  show(
    card(h('div', { class: 'cc-top' }, h('div', { class: 'cc-mentor' }, mAvatar(t), h('div', {}, h('strong', {}, t.display_name || 'Mentor'), h('div', { class: 'small muted' }, stars(t.rating_public, t.rating_count)))), h('div', { class: 'cc-count' }, h('b', {}, String(stats[o.id] || 0)), h('span', { class: 'small muted' }, ' enrolled'))),
      h('div', { class: 'small muted' }, (c.universities ? c.universities.name : '')),
      h('h2', {}, (c.code || '') + ' — ' + (c.title || '')),
      h('div', { class: 'tags' }, tag(label(o), 'good'), tag(o.price_model === 'private_session' ? 'Private 1-to-1 session' : 'Group class'), tag(MODES[o.mode]), tag(o.trial_days + ' days free', 'warn'), o.max_students ? tag('Up to ' + o.max_students + ' students') : null),
      o.description ? h('p', {}, o.description) : null,
      o.teaching_style ? h('div', {}, h('strong', {}, 'How I teach'), h('p', {}, o.teaching_style)) : null,
      starts,
      h('p', { class: 'price' }, taka(o.price_bdt), h('span', { class: 'small muted' }, o.price_model === 'private_session' ? ' per session' : ' per student')),
      h('p', { class: 'small muted' }, 'Free for ' + o.trial_days + ' days. Pay only if you want to continue. If you do not pay when the trial ends, the course stays locked and your place is kept until you do. Your payment is held until the course is completed.'),
      enrollBtn),
    card(h('h3', {}, 'About the mentor'), t.bio ? h('p', {}, t.bio) : null, gradeLine),
    qBox,
    card(h('h3', {}, 'Reviews'), (rv.data && rv.data.length) ? rv.data.map(function (x) { return h('div', {}, h('div', {}, '★'.repeat(x.rating) + ' ', h('span', { class: 'small muted' }, fmtDate(x.created_at))), x.comment ? h('p', { class: 'small' }, x.comment) : null, h('hr')); }) : h('p', { class: 'muted small' }, 'No reviews yet.')));
}

/* ---------- Requests ---------- */
async function requests() {
  var res = await Promise.all([
    sb.from('course_requests').select('id,title,details,budget_bdt,mode,created_at,universities(short_name),courses(code)').eq('status', 'open').order('created_at', { ascending: false }).limit(100),
    sb.from('universities').select('id,short_name').order('short_name')
  ]);
  if (res[0].error) throw res[0].error;
  var unis = res[1].data || [];
  var form = null;
  if (me.user) {
    var uni = sel(unis.map(function (u) { return [u.id, u.short_name]; }), me.profile && me.profile.university_id);
    var title = h('input', { maxlength: '150', placeholder: 'e.g. Need help with CSE110 labs' });
    var det = h('textarea', { maxlength: '2000', placeholder: 'What do you need? Schedule, topics, anything useful' });
    var bud = h('input', { type: 'number', min: '0', placeholder: 'Your budget in BDT' });
    var mode = sel([['', 'No preference']].concat(Object.entries(MODES)), '');
    var post = h('button', { class: 'btn' }, 'Post request');
    post.addEventListener('click', busy(post, async function () {
      var e = await sb.from('course_requests').insert({ student_id: me.user.id, university_id: uni.value, title: title.value.trim(), details: det.value.trim() || null, budget_bdt: bud.value ? Number(bud.value) : null, mode: mode.value || null });
      if (e.error) { toast(e.error.message, true); return; }
      toast('Request posted.'); route();
    }));
    form = card(h('h3', {}, 'Post what you need'), field('University', uni), field('Title', title), field('Details', det), field('Budget (BDT)', bud), field('Mode', mode), post);
  } else form = needLogin('Log in to post a request. You can browse without logging in.');
  var items = res[0].data || [];
  show(h('h1', {}, 'Student requests'), h('p', { class: 'muted' }, 'Tutors can see these and reach out through an offering.'), form, items.length ? items.map(feedReq) : h('p', { class: 'muted' }, 'No open requests right now.'));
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
    h('div', { class: 'small muted' }, x.course_code + ' — ' + x.course_title + ' · ' + x.time_limit_min + ' min · closes ' + fmtDT(x.closes_at)),
    x.submitted_at ? h('p', { class: 'small' }, 'Score: ' + x.score + ' / ' + x.max_score + (x.graded ? '' : ' so far (written answers not marked yet)')) : null);
}
async function dashboard() {
  if (!me.user) { show(needLogin('Log in to see your courses.')); return; }
  var uid = me.user.id;
  var res = await Promise.all([
    sb.from('enrollments').select('*,offerings(price_bdt,service,scope,courses(code,title),tutor_profiles(display_name))').eq('student_id', uid).order('created_at', { ascending: false }),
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
  var sr = ids.length ? await sb.from('class_sessions').select('id,offering_id,starts_at,ends_at,meeting_url,recording_url,topic,cancelled').in('offering_id', ids).order('starts_at') : { data: [] };
  var sess = sr.data || [];
  var cards = enr.map(function (e) {
    var o = e.offerings || {}, c = o.courses || {};
    var mine = pays.filter(function (p) { return p.enrollment_id === e.id; });
    var open = mine.find(function (p) { return p.status === 'submitted' || p.status === 'held'; });
    var last = mine[mine.length - 1];
    var locked = (e.status === 'trial' && new Date(e.trial_ends_at) <= new Date()) || e.status === 'pending_payment';
    var body = [h('div', { class: 'row' }, badge(e.status), h('span', { class: 'small muted' }, trialText(e))),
      h('h3', {}, (c.code || 'Course') + ' — ' + (c.title || '')),
      h('p', { class: 'small muted' }, (SCOPES[o.scope] || SERVICES[o.service] || '') + (o.tutor_profiles ? ' · ' + o.tutor_profiles.display_name : ''))];
    if (e.status === 'trial' && !locked) body.push(h('p', { class: 'small' }, 'Free trial ends in ', countdown(e.trial_ends_at, '')));
    if (locked) body.push(h('p', { class: 'small err' }, 'This course is locked until your payment is confirmed. Your place is kept for you.'));
    else {
      var all = sess.filter(function (s) { return s.offering_id === e.offering_id && !s.cancelled; });
      var up = all.filter(function (s) { return new Date(s.ends_at) > new Date(); }).slice(0, 4);
      var rec = all.filter(function (s) { return s.recording_url; }).reverse().slice(0, 6);
      if (up.length) {
        body.push(h('hr'), h('strong', {}, 'Upcoming classes'));
        up.forEach(function (s) {
          body.push(h('div', { class: 'sess' }, h('span', {}, fmtDT(s.starts_at) + (s.topic ? ' · ' + s.topic : '')), countdown(s.starts_at, 'in '), s.meeting_url ? h('a', { class: 'btn small', href: s.meeting_url, target: '_blank', rel: 'noopener noreferrer' }, 'Join class') : null));
        });
      } else body.push(h('p', { class: 'small muted' }, 'No upcoming classes scheduled yet. Your mentor will add them here.'));
      if (rec.length) {
        body.push(h('hr'), h('strong', {}, 'Recordings'));
        rec.forEach(function (s) { body.push(h('div', { class: 'sess' }, h('span', {}, fmtDate(s.starts_at)), h('a', { class: 'btn small ghost', href: s.recording_url, target: '_blank', rel: 'noopener noreferrer' }, 'Watch recording'))); });
      }
    }
    if (open) body.push(h('p', { class: 'small' }, open.status === 'submitted' ? 'Payment submitted and waiting for verification.' : 'Payment received and held safely until you complete the course.'));
    if (!open && last && last.status === 'rejected') body.push(h('p', { class: 'small err' }, 'Last payment was rejected' + (last.note ? ': ' + last.note : '') + '. You can try again.'));
    if ((e.status === 'trial' || e.status === 'pending_payment') && !open && o.price_bdt) body.push(payForm(e, o.price_bdt, number));
    if (e.status === 'active') {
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
    if ((e.status === 'active' || e.status === 'completed') && reviewed.indexOf(e.id) < 0 && mine.some(function (p) { return p.status === 'held' || p.status === 'released'; })) {
      var rate = sel([['5', '5 stars'], ['4', '4 stars'], ['3', '3 stars'], ['2', '2 stars'], ['1', '1 star']], '5');
      var cm = h('input', { maxlength: '1000', placeholder: 'Short review (optional)' });
      var rb = h('button', { class: 'btn small' }, 'Submit review');
      rb.addEventListener('click', busy(rb, async function () { if (await rpc('create_review', { p_enrollment_id: e.id, p_rating: Number(rate.value), p_comment: cm.value }, 'Thanks for your review.')) route(); }));
      body.push(h('hr'), h('div', { class: 'row' }, rate, cm, rb));
    }
    return card.apply(null, body);
  });
  var qs = res[3].data || [];
  show(h('h1', {}, 'My courses'),
    cards.length ? cards : card(h('p', {}, 'You have not started a course yet.'), h('a', { class: 'btn', href: '#/explore' }, 'Find a tutor')),
    h('h2', {}, 'Quizzes'),
    quizzes.length ? quizzes.map(quizCard) : h('p', { class: 'muted small' }, 'No quizzes yet. Your tutors will post them here.'),
    h('h2', {}, 'My questions'),
    qs.length ? qs.map(function (q) { return card(h('div', { class: 'small muted' }, 'To ' + (q.tutor_profiles ? q.tutor_profiles.display_name : 'mentor') + ' · ' + fmtDate(q.created_at)), h('p', {}, q.body), q.answer ? h('p', {}, h('strong', {}, 'Answer: '), q.answer) : h('p', { class: 'small muted' }, 'Waiting for an answer.')); }) : h('p', { class: 'muted small' }, 'No questions yet.'));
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
  var co = qz.offerings && qz.offerings.courses ? qz.offerings.courses.code + ' — ' + qz.offerings.courses.title : '';
  var head = [h('div', { class: 'row' }, h('a', { class: 'btn small ghost', href: '#/dashboard' }, 'Back'), h('h1', {}, qz.title)),
    h('p', { class: 'small muted' }, co + ' · ' + qz.time_limit_min + ' minutes · open ' + fmtDT(qz.opens_at) + ' to ' + fmtDT(qz.closes_at))];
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
    h('p', { class: 'small muted' }, (qz.offerings && qz.offerings.courses ? qz.offerings.courses.code + ' · ' : '') + 'open ' + fmtDT(qz.opens_at) + ' to ' + fmtDT(qz.closes_at) + ' · ' + qz.time_limit_min + ' min')];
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
        if (x.kind === 'mcq') els.push(h('p', { class: 'small muted' }, 'Correct: ' + x.options[x.correct_index] + ' · ' + x.points_awarded + ' / ' + x.points));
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
      h('p', { class: 'small muted' }, (a.submitted_at ? 'Score ' + a.score + ' / ' + a.max_score : 'No score') + ' · started ' + fmtDT(a.started_at)), btn, detail));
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
        h('div', { class: 'small muted' }, x.course_code + ' — ' + x.course_title),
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
      return h('div', { class: 'msg' + (mine ? ' mine' : '') }, h('div', { class: 'who' }, (mine ? 'You' : m.sender_name) + (m.is_tutor ? ' · Tutor' : '') + ' · ' + fmtDT(m.created_at)), h('p', {}, m.body), rep);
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
    h('p', { class: 'small muted' }, room.course_code + ' — ' + room.course_title),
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
  (res[0].data || []).forEach(function (x) { if (x.offerings && x.offerings.courses) opts.push([x.offering_id, x.offerings.courses.code + ' — ' + x.offerings.courses.title]); });
  (res[1].data || []).forEach(function (x) { if (x.courses) opts.push([x.id, x.courses.code + ' — ' + x.courses.title + ' (my course card)']); });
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
    tickets.length ? tickets.map(function (t) { return h('a', { class: 'card link', href: '#/help/' + t.id }, h('div', { class: 'row' }, badge(t.status), h('strong', {}, t.subject)), h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ' · ' + fmtDate(t.created_at))); }) : h('p', { class: 'muted small' }, 'No tickets yet.')]));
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
    h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ' · opened ' + fmtDT(t.created_at))];
  if (staff && info) head.push(h('p', { class: 'small' }, 'Reporter: ' + (info.reporter_name || '') + ' (' + (info.reporter_email || '') + ')' + (info.reported_name ? ' · Reported user: ' + info.reported_name : '') + (info.course_code ? ' · Course: ' + info.course_code : '') + (info.assigned_name ? ' · Assigned to: ' + info.assigned_name : '')));
  var parts = [card(h('p', {}, t.body),
    ev.length ? h('div', { class: 'row' }, ev.map(function (x, i) { return urls[x.path] ? h('a', { class: 'btn small ghost', href: urls[x.path], target: '_blank', rel: 'noopener noreferrer' }, (x.kind === 'pdf' ? 'PDF ' : 'Image ') + (i + 1)) : null; })) : h('p', { class: 'small muted' }, 'No evidence attached.'))];
  if (t.context && t.context.length) {
    parts.push(card(h('h3', {}, 'Reported conversation'), h('p', { class: 'small muted' }, 'A frozen copy of the messages around the reported one.'),
      t.context.map(function (m) { return h('div', { class: 'ctx' + (m.reported ? ' hit' : '') }, h('div', { class: 'small muted' }, m.name + (m.is_tutor ? ' · Tutor' : '') + ' · ' + fmtDT(m.at) + (m.reported ? ' · REPORTED' : '')), h('p', { class: 'small' }, m.body)); })));
  }
  var thread = msgs.map(function (m) {
    var who = m.internal ? 'Internal note' : (m.sender_id === t.user_id ? (staff ? 'User' : 'You') : 'Support team');
    return h('div', { class: 'msg' + (m.sender_id === t.user_id ? ' mine' : '') }, h('div', { class: 'who' }, who + ' · ' + fmtDT(m.created_at)), h('p', {}, m.body));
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
      h('p', { class: 'small muted' }, (TICKET_CATS[t.category] || 'Chat report') + ' · ' + (t.reporter_name || t.reporter_email) + (t.reported_name ? ' → ' + t.reported_name : '') + (t.course_code ? ' · ' + t.course_code : '') + ' · ' + fmtDate(t.created_at))));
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
      h('p', { class: 'small' }, '1. Apply below. 2. After approval, add the courses you passed with ' + MIN_GRADE + ' or better and upload your grade sheet so our team can verify it. 3. Publish course cards, teach your classes, and get paid after each course is completed.'),
      h('p', { class: 'small' }, 'Amusing Mentor keeps ' + fee + '% of each course you sell and you keep ' + (100 - fee) + '%. Student payments are held safely until the course is completed.')),
    card(h('p', {}, 'Students who have completed at least their first year can tutor. You must be signed in with your university email, and our team may ask you for proof of your results.'),
      last && last.status === 'rejected' ? h('p', { class: 'err small' }, 'Your last application was not approved' + (last.review_note ? ': ' + last.review_note : '') + '.') : null,
      field('Name', nm), field('University', uni), field('Faculty', fac), field('Student ID', num), field('Current study year', yr), field('Current semester', sem), field('Overall CGPA', cg), field('About you', bio),
      h('label', { class: 'inline' }, terms, 'I understand that Amusing Mentor keeps ' + fee + '% of each course I sell and pays me the rest after the course is completed.'),
      h('div', { class: 'row' }, btn)));
}
function guideSeen() { try { return localStorage.getItem(GUIDE_KEY + me.user.id) === '1'; } catch (e) { return false; } }
function markGuideSeen() { try { localStorage.setItem(GUIDE_KEY + me.user.id, '1'); } catch (e) { /* storage unavailable */ } }
function openGuide(fee) {
  var steps = [
    { t: 'Welcome, tutor!', p: ['You are approved. Here is how Amusing Mentor works for you, in 5 short steps. It takes about a minute.'] },
    { t: '1. Add the courses you passed', p: ['Search your university catalog and add each course with your grade, the faculty member and the semester.', 'Upload a photo or PDF of your grade sheet. Our team checks it and deletes the file afterwards.', 'Only courses verified with ' + MIN_GRADE + ' or better can be taught. You choose whether students see your grade.'] },
    { t: '2. Publish a course card', p: ['Pick a verified course and choose what you offer: theory (first half, second half or full), lab, assignments or a project.', 'Set your price, start date and weekly class times. Every card includes a free trial of at least 7 days, and students see a countdown to your first class.'] },
    { t: '3. Teach your classes', p: ['Add weekly or one-off classes. Students are notified and get a Join class button.', 'After each class, paste an unlisted YouTube link so students can watch the recording.', 'Create timed quizzes from your dashboard. Multiple choice is marked automatically and you mark the written answers.', 'Chat with your students in Messages and in each course community. Phone numbers, emails and outside links are blocked, and every complaint goes to our help desk.'] },
    { t: '4. How you get paid', p: ['Students pay by bKash after their free trial. The money is held safely by Amusing Mentor until the course is completed.', 'Amusing Mentor keeps ' + fee + '% and you receive ' + (100 - fee) + '% of every course fee.', 'After the course is marked completed and there is no open complaint, our team sends your share to you.'] },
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
    box.replaceChildren(dots, h('h2', {}, s.t), s.p.map(function (x) { return h('p', {}, x); }), h('div', { class: 'row modal-actions' }, last ? null : skip, i > 0 ? back : null, next));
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
    sb.from('offerings').select('id,scope,service,mode,price_model,price_bdt,trial_days,status,starts_at,duration_weeks,courses(code,title)').eq('tutor_id', uid).order('created_at', { ascending: false }),
    sb.from('questions').select('id,body,answer,created_at').eq('tutor_id', uid).order('created_at', { ascending: false }).limit(50),
    sb.rpc('tutor_quizzes')
  ]);
  var creds = res[0].data || [], offs = res[1].data || [];
  var ids = offs.map(function (o) { return o.id; });
  var sr = ids.length ? await sb.from('class_sessions').select('*').in('offering_id', ids).order('starts_at') : { data: [] };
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
      var b = h('button', { class: 'chip' }, c.code + ' — ' + c.title);
      b.addEventListener('click', function () { picked = c; pickedEl.textContent = 'Selected: ' + c.code + ' — ' + c.title; results.replaceChildren(); });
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
    var parts = [h('div', { class: 'row' }, h('strong', {}, c.courses.code + ' — ' + c.courses.title), credBadge(c)),
      h('p', { class: 'small muted' }, 'Grade ' + c.grade + (c.grade_public ? ' (visible to students)' : ' (hidden)') + (c.instructor_name ? ' · under ' + c.instructor_name : '') + (c.term ? ' · ' + c.term : ''))];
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
      parts.push(h('p', { class: 'small' }, c.evidence_path ? 'Proof uploaded. Our team will review it soon.' : 'Upload a photo or PDF of your grade sheet that shows this course (max 5 MB). It is deleted once our team has checked it.'), h('div', { class: 'row' }, file, up));
    }
    parts.push(h('div', { class: 'row' }, tg, del));
    return card.apply(null, parts);
  });

  /* offering form */
  var okCreds = creds.filter(function (c) { return c.verified && eligible(c); });
  var course = sel(okCreds.map(function (c) { return [c.course_id, c.courses.code + ' — ' + c.courses.title]; }), '');
  var scope = sel(Object.entries(SCOPES), 'theory_full');
  var pm = sel(Object.entries(PRICE_MODELS), 'per_student');
  var mode = sel(Object.entries(MODES), 'online');
  var price = h('input', { type: 'number', min: '0', max: '500000', placeholder: 'Price in BDT' });
  var style = h('textarea', { maxlength: '1500', placeholder: 'How will you teach? Slides, problem solving, past questions, weekly quizzes...' });
  var desc = h('textarea', { maxlength: '2000', placeholder: 'Short description of what students get' });
  var trial = h('input', { type: 'number', min: '7', max: '30', value: '7' });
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
  var create = h('button', { class: 'btn' }, 'Publish course card');
  create.addEventListener('click', busy(create, async function () {
    if (!okCreds.length) { toast('You can publish once a course is verified with a grade of ' + MIN_GRADE + ' or better. Upload your grade sheet above.', true); return; }
    var startISO = start.value ? new Date(start.value).toISOString() : null;
    if (slots.length && !startISO) { toast('Set the course start date to generate weekly classes.', true); return; }
    var ins = await sb.from('offerings').insert({ tutor_id: uid, course_id: course.value, scope: scope.value, price_model: pm.value, mode: mode.value, price_bdt: Number(price.value), teaching_style: style.value.trim() || null, description: desc.value.trim() || null, trial_days: Number(trial.value), max_students: maxs.value ? Number(maxs.value) : null, starts_at: startISO, duration_weeks: weeks.value ? Number(weeks.value) : null, status: 'active' }).select('id').single();
    if (ins.error) { toast(ins.error.message, true); return; }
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
    var comm = h('button', { class: 'btn small ghost' }, 'Open community');
    comm.addEventListener('click', busy(comm, function () { return goRoom(o.id, 'community'); }));
    var parts = [h('div', { class: 'row' }, badge(o.status), h('strong', {}, o.courses.code + ' ' + o.courses.title), tog, comm),
      h('p', { class: 'small muted' }, (SCOPES[o.scope] || SERVICES[o.service]) + ' · ' + (PRICE_MODELS[o.price_model] || '') + ' · ' + taka(o.price_bdt) + (o.starts_at ? ' · starts ' + fmtDate(o.starts_at) : ''))];
    parts.push(h('hr'), h('strong', {}, 'Students (' + roster.length + ')'));
    if (!roster.length) parts.push(h('p', { class: 'small muted' }, 'No students yet.'));
    roster.forEach(function (s) {
      var btns = [];
      if (s.status === 'trial' || s.status === 'active' || s.status === 'completed') {
        var ms = h('button', { class: 'btn small ghost' }, 'Message');
        ms.addEventListener('click', busy(ms, function () { return goRoom(o.id, 'direct', s.enrollment_id); }));
        btns.push(ms);
      }
      if (s.status === 'trial') {
        var ex = h('button', { class: 'btn small ghost' }, 'Extend trial');
        ex.addEventListener('click', busy(ex, async function () { var d = prompt('Extend by how many days? (1 to 14)', '3'); if (d && await rpc('extend_trial', { p_enrollment_id: s.enrollment_id, p_days: Number(d) }, 'Trial extended.')) route(); }));
        btns.push(ex);
      }
      if (s.status === 'active') {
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
      parts.push(h('div', { class: 'sess' }, h('span', {}, fmtDT(s.starts_at) + (s.topic ? ' · ' + s.topic : '')), countdown(s.starts_at, 'in '), cn));
    });
    past.forEach(function (s) {
      var ri = h('input', { placeholder: 'Unlisted YouTube link of the recording', maxlength: '200' });
      ri.value = s.recording_url || '';
      var rs = h('button', { class: 'btn small' }, 'Save recording link');
      rs.addEventListener('click', busy(rs, async function () { if (await rpc('set_session_recording', { p_session_id: s.id, p_url: ri.value.trim() }, 'Recording saved for students.')) route(); }));
      parts.push(h('div', { class: 'sess' }, h('span', {}, 'Held ' + fmtDT(s.starts_at)), ri, rs));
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
      h('p', { class: 'small muted' }, 'Open ' + fmtDT(x.opens_at) + ' to ' + fmtDT(x.closes_at) + ' · ' + x.time_limit_min + ' min · ' + x.submitted + ' submitted'),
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
      field('Course', course), field('What you offer', scope), field('Pricing', pm), field('Mode', mode), field('Price (BDT)', price), field('How you will teach', style), field('Short description', desc), field('Free trial days (7 to 30)', trial), field('Max students', maxs),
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
  if (me.profile.role === 'admin') defs.push(['staff', 'Staff']);
  async function draw() {
    tabs.replaceChildren.apply(tabs, defs.map(function (d) {
      var b = h('button', { class: 'btn' + (adminTab === d[0] ? ' on' : '') }, d[1]);
      b.addEventListener('click', function () { adminTab = d[0]; draw(); });
      return b;
    }));
    box.replaceChildren(h('p', { class: 'muted' }, 'Loading...'));
    try {
      var fn = { apps: adminApps, creds: adminCreds, pays: adminPays, help: adminHelp, catalog: adminCatalog, staff: adminStaff }[adminTab];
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
    wrap.append(card(h('strong', {}, a.profiles ? ((a.profiles.full_name ? a.profiles.full_name + ' · ' : '') + (a.profiles.email || '')) : 'Applicant'), h('p', { class: 'small muted' }, (a.universities ? a.universities.short_name : '') + ' · ' + (a.faculties ? a.faculties.name : '') + ' · ID ' + a.student_number + ' · ' + fmtDate(a.created_at)), h('p', { class: 'small muted' }, (a.cgpa !== null && a.cgpa !== undefined ? 'CGPA ' + a.cgpa : 'CGPA not given') + (a.study_year ? ' · ' + a.study_year : '') + (a.semester ? ' · ' + a.semester : '')), h('p', {}, a.bio), note, h('div', { class: 'row' }, yes, no)));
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
      h('strong', {}, (c.tutor_name || 'Tutor') + ' — ' + c.course_code + ' ' + c.course_title),
      h('p', { class: 'small muted' }, (c.tutor_email || '') + ' · claims grade ' + c.grade + (c.instructor_name ? ' under ' + c.instructor_name : '') + (c.term ? ' · ' + c.term : '')),
      eligible(c) ? null : h('p', { class: 'small err' }, 'Below ' + MIN_GRADE + ': this grade cannot be used to tutor the course.'),
      h('div', { class: 'row' }, proof), note, h('div', { class: 'row' }, yes, no)));
  });
  return wrap;
}
async function adminPays(redraw) {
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
    wrap.append(card(h('div', { class: 'row' }, badge(p.status), h('strong', {}, taka(p.amount_bdt)), h('span', { class: 'small' }, 'TrxID ' + p.trx_id + ' · from ' + p.sender_number)),
      h('p', { class: 'small muted' }, (e.offerings && e.offerings.courses ? e.offerings.courses.code : '') + (e.status ? ' · course ' + e.status.replace(/_/g, ' ') : '') + ' · ' + fmtDate(p.created_at)),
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
      try { await routes[i][1].apply(null, m.slice(1)); }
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

window.addEventListener('hashchange', function () { setMenu(false); renderNav(); route(); });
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
  setInterval(function () { if (me.user) loadNotifs().catch(function () {}); }, 60000);
  route();
})();
})();
