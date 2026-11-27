(function(){
"use strict";
var KEY="coworklibrary.v1";
var SHIFT_KEYS=["full","morning","evening"];
var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var MONF=["January","February","March","April","May","June","July","August","September","October","November","December"];
var EXAMS=["UPSC","RAS","SSC","Banking","REET","Patwari","NEET","JEE","CA","CLAT","College","Other"];
var FACS=["AC","Wi-Fi","Locker","RO water","CCTV","Power backup","Parking","Girls-only section","Discussion room","Newspapers"];
var DIR_META={
  N:{code:"N",arrow:"↑",tri:"▲",label:"North (Front)",short:"North ↑"},
  E:{code:"E",arrow:"→",tri:"▶",label:"East (Right)",short:"East →"},
  S:{code:"S",arrow:"↓",tri:"▼",label:"South (Back)",short:"South ↓"},
  W:{code:"W",arrow:"←",tri:"◀",label:"West (Left)",short:"West ←"}
};
var DIR_ORDER=["N","E","S","W"];

/* ---------- utils ---------- */

function syncBackend(action, payload) {
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  fetch('/api/library/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': csrf,
      'Accept': 'application/json'
    },
    body: JSON.stringify({ action: action, payload: payload })
  }).then(function(res){ return res.json(); })
    .then(function(d){
      if(d && d.success) {
        console.log('[CoworkLibrary] Synced:', action);
        if(d.data){
          if(d.data.libs) S.libs = d.data.libs;
          if(d.data.students) S.students = d.data.students;
          if(d.data.requests) S.requests = d.data.requests;
          if(d.data.payments) S.payments = d.data.payments;
          if(d.data.myRequests) S.myRequests = d.data.myRequests;
          if(d.property_id) S.ownerLibId = String(d.property_id);
          save();
          render();
        }
      }
    }).catch(function(err){
      console.warn('[CoworkLibrary] Sync error:', err);
    });
}

function pad(n){return (n<10?"0":"")+n}
function iso(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())}
function parse(s){var p=String(s).split("-");return new Date(+p[0],+p[1]-1,+p[2])}
function today(){return iso(new Date())}
function addDays(s,n){var d=parse(s);d.setDate(d.getDate()+n);return iso(d)}
function addMonths(s,n){var d=parse(s),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);var last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return iso(d)}
function diff(a,b){return Math.round((parse(a)-parse(b))/864e5)}
function fmt(s){var d=parse(s);return d.getDate()+" "+MON[d.getMonth()]}
function rs(n){return "₹"+Math.round(n||0).toLocaleString("en-IN")}
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function uid(){return Math.random().toString(36).slice(2,9)}
function initials(n){var p=String(n).trim().split(/\s+/);return ((p[0]||"")[0]||"").toUpperCase()+((p[1]||"")[0]||"").toUpperCase()}
function phoneIntl(p){var d=String(p||"").replace(/\D/g,"");if(d.length===10)d="91"+d;else if(d.length===11&&d[0]==="0")d="91"+d.slice(1);return d}
function phoneNice(p){var d=String(p||"").replace(/\D/g,"");if(d.length===10)return d.slice(0,5)+" "+d.slice(5);return p||""}
function validPhone(p){return /^[6-9]\d{9}$/.test(String(p||"").replace(/\D/g,"").replace(/^91(?=\d{10}$)/,""))}

/* ---------- Text and Time helpers ---------- */

function fmtHours(open, close) {
  var o = String(open || "").trim(), c = String(close || "").trim();
  var oL = o.toLowerCase(), cL = c.toLowerCase();
  if (oL.indexOf("24") >= 0 || cL.indexOf("24") >= 0 || (oL === cL && oL.indexOf("hour") >= 0)) {
    return "Open 24 hours";
  }
  if (!o && !c) return "6:00 AM – 10:00 PM";
  return esc(o) + " – " + esc(c);
}

function timeToMins(tStr) {
  if (!tStr) return 0;
  var s = String(tStr).trim().toLowerCase();
  var isPm = s.indexOf("pm") >= 0;
  var isAm = s.indexOf("am") >= 0;
  var clean = s.replace(/[^\d:]/g, "");
  var parts = clean.split(":");
  var h = parseInt(parts[0] || "0", 10);
  var m = parseInt(parts[1] || "0", 10);
  if (isPm && h < 12) h += 12;
  if (isAm && h === 12) h = 0;
  return h * 60 + m;
}

function minsToTime(m) {
  m = ((m % 1440) + 1440) % 1440;
  var h = Math.floor(m / 60);
  var min = m % 60;
  var ampm = h >= 12 ? "PM" : "AM";
  var h12 = h % 12 || 12;
  return h12 + (min > 0 ? ":" + pad(min) : "") + " " + ampm;
}

function addHoursToTime(startStr, hrs) {
  var startMins = timeToMins(startStr);
  var endMins = startMins + Math.round((hrs || 6) * 60);
  return minsToTime(endMins);
}

function timeRangesOverlap(startA, endA, startB, endB) {
  var a1 = timeToMins(startA), a2 = timeToMins(endA);
  var b1 = timeToMins(startB), b2 = timeToMins(endB);
  if (a2 <= a1) a2 += 1440;
  if (b2 <= b1) b2 += 1440;
  return Math.max(a1, b1) < Math.min(a2, b2);
}

/* ---------- Plan Helpers ---------- */

function ensurePlans(L) {
  if (!L) return [];
  if (Array.isArray(L.plans) && L.plans.length > 0) return L.plans;
  var p = [];
  var s = L.shifts || {
    morning: { label: "Morning", time: "6 AM – 2 PM", price: 700 },
    evening: { label: "Evening", time: "2 PM – 10 PM", price: 700 },
    full: { label: "Full day", time: "6 AM – 10 PM", price: 1200 }
  };
  if (s.morning) p.push({ id: "plan_morning", name: s.morning.label || "Morning", type: "fixed", time: s.morning.time || "6:00 AM – 2:00 PM", monthlyPrice: s.morning.price || 700, reservedSeat: true });
  if (s.evening) p.push({ id: "plan_evening", name: s.evening.label || "Evening", type: "fixed", time: s.evening.time || "2:00 PM – 10:00 PM", monthlyPrice: s.evening.price || 700, reservedSeat: true });
  if (s.full) p.push({ id: "plan_full", name: s.full.label || "Full day", type: "fixed", time: s.full.time || "6:00 AM – 10:00 PM", monthlyPrice: s.full.price || 1200, reservedSeat: true });
  L.plans = p;
  return p;
}

function planById(L, planId) {
  var plans = ensurePlans(L);
  for (var i = 0; i < plans.length; i++) {
    if (plans[i].id === planId) return plans[i];
  }
  return plans[0] || null;
}

function dayPassPrice(L) {
  if (L && L.dayPasses && Number(L.dayPasses["1"]) > 0) {
    return Number(L.dayPasses["1"]);
  }
  return 80;
}

function seatDir(row, col) {
  if (!row) return "N";
  var d = (row.dirs && row.dirs[String(col)]) || row.dir || "N";
  return DIR_META[d] ? d : "N";
}

function seatDirMeta(h, sid) {
  if (!h || !h.rows || !sid) return DIR_META.N;
  var parts = String(sid).split(":");
  var rid = parts[0], col = parts[1];
  for (var i = 0; i < h.rows.length; i++) {
    if (String(h.rows[i].id) === String(rid)) {
      return DIR_META[seatDir(h.rows[i], col)] || DIR_META.N;
    }
  }
  return DIR_META.N;
}

function studentOccupiesOnDate(st, forDate) {
  if (!st || st.status === "left") return false;
  if (st.bookingType === "single_day") {
    var d = forDate || today();
    var passDate = st.paidUntil || st.joined;
    return st.joined <= d && d <= passDate;
  }
  return true;
}

function isFeeDue(st) {
  if (!st || st.status === "left") return false;
  if (st.partBalance && st.partBalance > 0) return true;
  if (st.bookingType === "single_day") return false;
  return daysLeft(st) <= 0;
}

function getStudentTime(st, L) {
  if (st.startTime && st.endTime) {
    return { start: st.startTime, end: st.endTime, text: st.startTime + " – " + st.endTime };
  }
  var plans = ensurePlans(L);
  var pl = plans.find(function(p){ return p.id === st.planId; });
  if (pl) {
    if (pl.type === "hours") {
      var sTime = st.startTime || "07:00 AM";
      var eTime = addHoursToTime(sTime, pl.hours || 8);
      return { start: sTime, end: eTime, text: sTime + " – " + eTime + " (" + (pl.hours||8) + "h)" };
    }
    if (pl.time) {
      var parts = pl.time.split(/[–-]/);
      return { start: parts[0].trim(), end: (parts[1] || "").trim(), text: pl.time };
    }
  }
  var defShifts = {
    morning: { start: "6:00 AM", end: "2:00 PM", text: "6 AM – 2 PM" },
    evening: { start: "2:00 PM", end: "10:00 PM", text: "2 PM – 10 PM" },
    full: { start: "6:00 AM", end: "10:00 PM", text: "6 AM – 10 PM" },
    night: { start: "10:00 PM", end: "6:00 AM", text: "10 PM – 6 AM" }
  };
  return defShifts[st.shift] || defShifts.morning;
}

/* ---------- icons ---------- */
function sv(p){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'}
var I={
  building:sv('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M10 21v-4h4v4"/>'),
  home:sv('<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>'),
  seats:sv('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
  people:sv('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M16.5 14.6c2.6.2 4.4 2 5 4.9"/>'),
  rupee:sv('<path d="M7 4h10M7 8.5h10M7 4h3.5a4.5 4.5 0 0 1 0 9H7l7.5 7"/>'),
  inbox:sv('<path d="M3 13l2.5-8h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>'),
  store:sv('<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9v11h16V9"/><path d="M4 9c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3s3-1.3 3-3c0 1.7 1.3 3 3 3"/><path d="M10 20v-5h4v5"/>'),
  search:sv('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  pin:sv('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  clock:sv('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  phone:sv('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>'),
  back:sv('<path d="M15 18l-6-6 6-6"/>'),
  x:sv('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus:sv('<path d="M12 5v14M5 12h14"/>'),
  check:sv('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  up:sv('<path d="M6 15l6-6 6 6"/>'),
  down:sv('<path d="M6 9l6 6 6-6"/>'),
  trash:sv('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  edit:sv('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  map:sv('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  bell:sv('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  shield:sv('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
  tag:sv('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>'),
  wa:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>'
};

/* ---------- state ---------- */
var S, storageOK = true;
function load(){
  var d;
  if(window.__INITIAL_DATA__ && Array.isArray(window.__INITIAL_DATA__.libs)){
    d = window.__INITIAL_DATA__;
    try{ localStorage.removeItem(KEY); }catch(e){}
  } else {
    try{
      var raw=localStorage.getItem(KEY);
      if(raw){ d=JSON.parse(raw); }
    }catch(err){ storageOK=false; }
  }
  if(!d) d = {v:1, ownerLibId:"", libs:[], students:[], payments:[], requests:[], myRequests:[]};
  if(!d.libs) d.libs = [];
  if(!d.students) d.students = [];
  if(!d.payments) d.payments = [];
  if(!d.requests) d.requests = [];
  if(!d.myRequests) d.myRequests = [];
  return d;
}
function save(){
  try{ localStorage.setItem(KEY,JSON.stringify(S)); }catch(err){ storageOK=false; }
}

var ui={
  mode: "student",
  q: "",
  city: "",
  acOnly: false,
  view: "list",
  libId: null,
  pubHall: null,
  pubShift: "morning",
  pubDuration: "monthly",
  pubDate: today(),
  pubSeat: null,
  sent: null,
  page: "dash",
  seatTab: "full",
  selectedHour: 540, // 9:00 AM (9 * 60)
  hall: null,
  stuQ: "",
  stuF: "all",
  reqF: "pending",
  builder: null,
  sheet: null,
  libMenuOpen: false
};

/* ---------- model helpers ---------- */
function libById(id){
  if(!S||!S.libs)return null;
  for(var i=0;i<S.libs.length;i++)if(String(S.libs[i].id)===String(id))return S.libs[i];
  return S.libs[0]||null;
}
function ownLibs(){
  if(!S||!S.libs)return [];
  var u=window.__CURRENT_USER__;
  if(!u)return S.libs;
  if(u.role==='administrator'||u.role==='super_admin'||u.role==='admin')return S.libs;
  var my=S.libs.filter(function(l){return String(l.userId)===String(u.id)});
  return my.length?my:S.libs;
}
function own(){
  var my=ownLibs();
  if(!my.length)return null;
  if(S&&S.ownerLibId){for(var i=0;i<my.length;i++)if(String(my[i].id)===String(S.ownerLibId))return my[i]}
  return my[0];
}
function hallOf(L,id){
  if(!L||!L.halls)return null;
  for(var i=0;i<L.halls.length;i++)if(String(L.halls[i].id)===String(id))return L.halls[i];
  return L.halls[0]||null;
}
function seatsOf(h){
  if(!h||!h.rows)return [];
  var out=[];
  h.rows.forEach(function(row,ri){
    for(var i=1;i<=row.n;i++)out.push({id:row.id+":"+i,label:"R"+(ri+1)+"-"+i,ri:ri,i:i});
  });
  return out;
}
function seatLabel(L,hid,sid){
  var h=hallOf(L,hid);if(!h||!sid)return "No seat";
  var ss=seatsOf(h);for(var i=0;i<ss.length;i++)if(ss[i].id===sid)return (L.halls.length>1?h.name+" · ":"")+ss[i].label;
  return "No seat";
}
function shortSeat(L,hid,sid){
  var h=hallOf(L,hid);if(!h||!sid)return "—";
  var ss=seatsOf(h);for(var i=0;i<ss.length;i++)if(ss[i].id===sid)return ss[i].label;
  return "—";
}
function totalSeats(L){return (L&&L.halls?L.halls:[]).reduce(function(a,h){return a+seatsOf(h).length},0)}
function active(targetLib){
  var L=targetLib||own();
  var targetId=L?String(L.id):null;
  return (S&&S.students?S.students:[]).filter(function(s){return s.status!=="left"&&(!targetId||!s.libId||String(s.libId)===targetId)});
}

function occ(L,hid,sid,exceptId,forDate){
  var targetDate = forDate || today();
  var stus = active(L).filter(function(s){
    var matchLib = s.libId ? (String(s.libId) === String(L.id)) : (String(L.id) === String(S.ownerLibId));
    return matchLib && String(s.hall) === String(hid) && String(s.seat) === String(sid) && s.id !== exceptId && studentOccupiesOnDate(s, targetDate);
  });
  if(stus.length > 0){
    return stus.map(function(s){ return {shift: s.shift, st: s}; });
  }
  var approved = (S.requests || []).filter(function(r){
    if(r.status !== "approved" || String(r.libId) !== String(L.id) || String(r.hall) !== String(hid) || String(r.seat) !== String(sid)) return false;
    if(r.bookingType === "single_day") return r.start === targetDate;
    return true;
  });
  if(approved.length > 0){
    return approved.map(function(r){ return {shift: r.shift}; });
  }
  return (L.occ||[]).filter(function(o){
    return String(o.h) === String(hid) && String(o.s) === String(sid);
  }).map(function(o){
    return {shift: o.shift};
  });
}

function seatFreeForInterval(L, hid, sid, newStart, newEnd, exceptId, forDate) {
  var occs = occ(L, hid, sid, exceptId, forDate);
  var plans = ensurePlans(L);
  for (var i = 0; i < occs.length; i++) {
    var o = occs[i];
    if (o.st) {
      var pl = plans.find(function(p){ return p.id === o.st.planId; });
      if (pl && pl.reservedSeat === false) continue;
      var interval = getStudentTime(o.st, L);
      if (timeRangesOverlap(interval.start, interval.end, newStart, newEnd)) return false;
    } else {
      if (o.shift === "full") return false;
      var defTimes = {
        morning: { s: "6:00 AM", e: "2:00 PM" },
        evening: { s: "2:00 PM", e: "10:00 PM" },
        full: { s: "6:00 AM", e: "10:00 PM" },
        night: { s: "10:00 PM", e: "6:00 AM" }
      };
      var d = defTimes[o.shift] || defTimes.morning;
      if (timeRangesOverlap(d.s, d.e, newStart, newEnd)) return false;
    }
  }
  return true;
}

function seatFreeAtHour(L, hid, sid, hourMins, forDate) {
  var occs = occ(L, hid, sid, null, forDate);
  var plans = ensurePlans(L);
  for (var i = 0; i < occs.length; i++) {
    var o = occs[i];
    if (o.st) {
      var pl = plans.find(function(p){ return p.id === o.st.planId; });
      if (pl && pl.reservedSeat === false) continue;
      var interval = getStudentTime(o.st, L);
      var s1 = timeToMins(interval.start), s2 = timeToMins(interval.end);
      if (s2 <= s1) s2 += 1440;
      var h = hourMins;
      if (h < s1 && (h + 1440) < s2) h += 1440;
      if (h >= s1 && h < s2) return false;
    } else {
      if (o.shift === "full") return false;
      var sM = (o.shift === "evening" || o.shift === "night") ? 840 : 360;
      var eM = (o.shift === "evening") ? 1320 : (o.shift === "night" ? 1800 : 840);
      var hVal = hourMins;
      if (hVal >= sM && hVal < eM) return false;
    }
  }
  return true;
}

function seatFree(L,hid,sid,shiftOrTime,exceptId,forDate){
  if (typeof shiftOrTime === "number") {
    return seatFreeAtHour(L, hid, sid, shiftOrTime, forDate);
  }
  if (shiftOrTime && shiftOrTime.start && shiftOrTime.end) {
    return seatFreeForInterval(L, hid, sid, shiftOrTime.start, shiftOrTime.end, exceptId, forDate);
  }
  var o=occ(L,hid,sid,exceptId,forDate);
  if(shiftOrTime==="full")return o.length===0;
  return !o.some(function(x){return x.shift===shiftOrTime||x.shift==="full"});
}

function freeCount(L,shift){
  var n=0;
  L.halls.forEach(function(h){
    seatsOf(h).forEach(function(s){
      if(seatFree(L,h.id,s.id,shift))n++;
    });
  });
  return n;
}

function daysLeft(st){return diff(st.paidUntil,today())}
function dueStage(st){
  if(st.status==="left")return "left";
  if(st.partBalance && st.partBalance > 0) return "over";
  if(st.bookingType==="single_day"){
    return daysLeft(st)<0?"expired":"day_pass";
  }
  var d=daysLeft(st);
  if(d<0)return "over";
  if(d===0)return "today";
  if(d===1)return "half";
  if(d<=3)return "soon";
  return "ok";
}

function pending(st){
  if(st.status==="left")return 0;
  if(st.partBalance && st.partBalance > 0) return st.partBalance;
  if(st.bookingType==="single_day")return 0;
  var d=daysLeft(st);
  if(d>0)return 0;
  var cycles=d<0?Math.floor((-d)/30)+1:1;
  return (st.fee||700)*cycles;
}

function statusOf(st){
  if(st.status==="left")return {t:"Left",c:"left"};
  if(st.partBalance && st.partBalance > 0) {
    return {t:"Part paid · "+rs(st.partBalance)+" due", c:"part", isPart:true};
  }
  var d=daysLeft(st);
  if(st.bookingType==="single_day"){
    if(d<0)return {t:"Day Pass ended · "+fmt(st.paidUntil),c:"neutral"};
    if(d===0)return {t:"1-Day Pass · Today",c:"brand"};
    return {t:"1-Day Pass · "+fmt(st.paidUntil),c:"ok"};
  }
  if(d<0)return {t:"Overdue "+(-d)+(d===-1?" day":" days"),c:"over"};
  if(d===0)return {t:"Due today",c:"over"};
  if(d<=7)return {t:"Due in "+d+(d===1?" day":" days"),c:"soon"};
  return {t:"Paid till "+fmt(st.paidUntil),c:"ok"};
}

function minPrice(L){
  var plans = ensurePlans(L);
  if (plans && plans.length) {
    return plans.reduce(function(min, p){ return Math.min(min, p.monthlyPrice || 9999); }, plans[0].monthlyPrice || 700);
  }
  if (!L.shifts) return 700;
  return Math.min(L.shifts.morning?L.shifts.morning.price:700, L.shifts.evening?L.shifts.evening.price:700, L.shifts.full?L.shifts.full.price:1200);
}

function pendingReqs(){
  var L=own();if(!L)return [];
  return S.requests.filter(function(r){return r.status==="pending"&&String(r.libId)===String(L.id)});
}

function collectedThisMonth(){
  var L=own(),t=today().slice(0,7),targetId=L?String(L.id):null;
  return S.payments.filter(function(p){
    if(p.date.slice(0,7)!==t)return false;
    if(!targetId)return true;
    var st=(S.students||[]).find(function(x){return String(x.id)===String(p.sid)});
    return !st||!st.libId||String(st.libId)===targetId;
  }).reduce(function(a,p){return a+p.amount},0);
}

function waLink(phone,text){return "https://wa.me/"+phoneIntl(phone)+"?text="+encodeURIComponent(text)}

function reminderText(st,toParent){
  var L=own();
  var first=st.name.split(" ")[0];
  var d=daysLeft(st);
  var amt=pending(st)||st.fee;

  if (st.partBalance && st.partBalance > 0) {
    var balText = rs(st.partBalance) + " remaining of " + rs(st.fee);
    var whenBal = st.balanceDue ? " (promised by " + fmt(st.balanceDue) + ")" : "";
    var msg = toParent
      ? "Hello, this is " + L.name + ". " + first + "'s pending library fee balance is " + balText + whenBal + "."
      : "Hi " + first + ", your pending library fee balance is " + balText + " at " + L.name + whenBal + ".";
    return msg + (L.upi ? "\nPay by UPI to: " + L.upi + " (amount " + rs(st.partBalance) + ")" : "") + "\nPlease share the payment screenshot after paying. Thank you!";
  }

  var when=d<0?"was due on "+fmt(st.paidUntil):d===0?"is due today":"is due on "+fmt(st.paidUntil);
  var who=toParent?"Hello, this is "+L.name+". "+first+"'s library fee of "+rs(amt)+" "+when+".":"Hi "+first+", your library fee of "+rs(amt)+" at "+L.name+" "+when+".";
  return who+(L.upi?"\nPay by UPI to: "+L.upi+" (amount "+rs(amt)+")":"")+"\nPlease share the payment screenshot after paying. Thank you!";
}

/* ---------- render root ---------- */
var $app=document.getElementById("app");
var $layer=document.getElementById("layer");
if(!$layer){
  $layer=document.createElement("div");
  $layer.id="layer";
  $layer.className="layer";
  $layer.style.display="none";
  document.body.appendChild($layer);
} else {
  $layer.className="layer";
  if(!ui.sheet) $layer.style.display="none";
}

function render(){
  var html=topbar()+(storageOK?"":'<div class="demo-note">This browser is not saving changes right now.</div>');
  html+=ui.mode==="student"?studentSite():ownerPortal();
  $app.innerHTML=html;
  fitMaps();
  if(ui.sheet)renderSheet();
}

function topbar(){
  var myN = (S && S.myRequests && S.myRequests.length) ? S.myRequests.length : 0;
  var user = window.__CURRENT_USER__;
  var csrf = (document.querySelector('meta[name="csrf-token"]') || {}).content || '';
  var isOwner = !!(user && (user.is_owner || user.role === 'vendor' || user.role === 'administrator'));

  var authBar = '';
  if(user){
    if(isOwner){
      authBar = '<div style="display:flex;align-items:center;gap:6px;flex-wrap:nowrap">' +
        '<span class="pill brand" style="font-size:11px;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+esc(user.name)+'">👤 ' + esc(user.name) + '</span>' +
        '<form action="/logout" method="POST" style="display:inline;margin:0"><input type="hidden" name="_token" value="' + csrf + '"><button type="submit" class="btn sm ghost" style="padding:4px 8px;font-size:11px;color:var(--red)">Logout</button></form>' +
      '</div>';
    } else {
      authBar = '<div style="display:flex;align-items:center;gap:6px;flex-wrap:nowrap">' +
        '<span class="pill neutral" style="font-size:11px;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">👤 ' + esc(user.name) + '</span>' +
        '<form action="/logout" method="POST" style="display:inline;margin:0"><input type="hidden" name="_token" value="' + csrf + '"><button type="submit" class="btn sm ghost" style="padding:4px 8px;font-size:11px;color:var(--red)">Logout</button></form>' +
      '</div>';
    }
  } else {
    authBar = '<div style="display:flex;align-items:center;gap:6px">' +
      '<a href="/login" class="btn sm ghost" style="padding:4px 8px;font-size:12px;font-weight:600">Login</a>' +
      '<a href="/register" class="btn sm soft" style="padding:4px 8px;font-size:12px;font-weight:600">Register</a>' +
    '</div>';
  }

  var segSwitcher = isOwner
    ? '<div class="seg" role="group" aria-label="Switch view"><button data-act="mode" data-v="student" aria-pressed="'+(ui.mode==="student")+'">Student</button><button data-act="mode" data-v="owner" aria-pressed="'+(ui.mode==="owner")+'">Owner</button></div>'
    : '';

  return '<header class="topbar"><div class="topin">'+
  '<button class="logo" data-act="goHome" aria-label="CoworkLibrary home"><span class="mk">'+I.building+'</span><span><b>Cowork<span>Library</span></b><small>'+(isOwner && ui.mode==="owner"?"Owner portal":"Study seats near you")+'</small></span></button>'+
  '<span class="grow"></span>'+
  segSwitcher+
  (isOwner && ui.mode==="owner"?'<button class="iconbtn libbtn" data-act="page" data-v="library" aria-label="My library">'+I.store+'</button>':'')+
  (ui.mode==="student"?'<a class="iconbtn" href="/my-bookings" aria-label="My seat requests">'+I.inbox+(myN?'<span class="dot">'+myN+'</span>':'')+'</a>':'')+
  authBar+
  '</div></header>';
}

/* ============ STUDENT SITE ============ */
function studentSite(){return ui.view==="detail"&&libById(ui.libId)?libDetail(libById(ui.libId)):studentHome()}
function cities(){var c={};S.libs.forEach(function(L){c[L.city]=1});return Object.keys(c).sort()}
function filteredLibs(){
  var q=ui.q.trim().toLowerCase();
  return S.libs.filter(function(L){
    if(ui.city&&L.city!==ui.city)return false;
    if(ui.acOnly&&L.facilities.indexOf("AC")<0)return false;
    if(!q)return true;
    return (L.name+" "+L.area+" "+L.city+" "+L.address).toLowerCase().indexOf(q)>=0;
  });
}

function studentHome(){
  var libs=S.libs,seats=libs.reduce(function(a,L){return a+totalSeats(L)},0),freeM=libs.reduce(function(a,L){return a+freeCount(L,"morning")},0),freeE=libs.reduce(function(a,L){return a+freeCount(L,"evening")},0);
  var feats=[
    [I.seats,"#EEEDFD","#4F46E5","Live seat map","See which seats are free in each shift or hour before you visit."],
    [I.tag,"#E6F6EC","#1B6B3A","Fees shown upfront","Monthly price for full day, morning, evening or hourly packages."],
    [I.phone,"#FFF4DC","#8A5A00","Owner calls you back","Your request goes straight to the library owner."],
    [I.shield,"#FDECEC","#B42318","No booking fee","You pay the library directly. We add nothing on top."]];
  return '<div class="wrap">'+
  '<section class="hero"><span class="eyebrow"><i></i>Seats updated live by owners</span>'+
  '<h1>Find a quiet study seat near you</h1>'+
  '<p class="sub">Compare self-study libraries by timing, price and facilities. Pick your seat on the map and send a request to the owner.</p>'+
  '<div class="search"><div class="sbox">'+I.search+'<input id="q" type="search" placeholder="Library name, area or city" value="'+esc(ui.q)+'" aria-label="Search libraries"></div>'+
  '<select id="city" aria-label="City"><option value="">All cities</option>'+cities().map(function(c){return '<option'+(ui.city===c?" selected":"")+'>'+esc(c)+'</option>'}).join("")+'</select></div>'+
  '<div class="stats"><div><b class="num">'+libs.length+'</b><span>Libraries</span></div><div><b class="num p">'+seats+'</b><span>Study seats</span></div><div><b class="num g">'+freeM+'</b><span>Free in morning</span></div><div><b class="num g">'+freeE+'</b><span>Free in evening</span></div></div>'+
  '</section>'+
  '<div class="features">'+feats.map(function(f){return '<div class="card feat"><span class="ic" style="background:'+f[1]+';color:'+f[2]+'">'+f[0]+'</span><div><b>'+f[3]+'</b><p>'+f[4]+'</p></div></div>'}).join("")+'</div>'+
  '<div class="listhead"><div><h2>Study libraries</h2><p class="muted small" id="libcount"></p></div><div class="chips"><button class="chip" data-act="acOnly" aria-pressed="'+ui.acOnly+'">AC only</button></div></div>'+
  '<div class="libgrid" id="libgrid">'+libCards()+'</div></div>';
}

function libCards(){
  var L=filteredLibs();
  setTimeout(function(){
    var c=document.getElementById("libcount");
    if(c)c.textContent=L.length+(L.length===1?" library":" libraries")+(ui.city?" in "+ui.city:"");
  },0);
  if(!S.libs.length){
    return '<div class="card empty" style="grid-column:1/-1;padding:40px 20px;text-align:center">'+
      '<h3>No libraries added yet</h3>'+
      '<p class="muted" style="margin-top:6px">Are you a study space owner? Switch to Owner at the top to list your library.</p>'+
    '</div>';
  }
  if(!L.length)return '<div class="card empty" style="grid-column:1/-1">No libraries match your search.</div>';
  return L.map(libCard).join("");
}

function libCard(L){
  var ac=L.facilities.indexOf("AC")>=0,hue=L.hue||250;
  var total = totalSeats(L);
  var dots = '';
  for(var i=0; i<Math.min(18, total); i++){
    dots += '<i class="'+(i % 3 === 0 ? 'f' : '')+'"></i>';
  }
  var plans = ensurePlans(L);
  var planList = plans.slice(0, 3).map(function(pl){
    var k = pl.id.indexOf("evening")>=0?"evening":pl.id.indexOf("full")>=0?"full":"morning";
    return '<div><span class="t"><i class="sdot '+k+'"></i>'+esc(pl.name)+'</span><div class="p num">'+rs(pl.monthlyPrice)+'</div></div>';
  }).join("");

  return '<article class="card lib">'+
    '<div class="ph" style="background:hsl('+hue+',42%,36%)">'+
      '<div class="tag"><span>'+(ac?"AC":"Non-AC")+'</span><span>'+esc(L.city)+'</span></div>'+
      '<div class="seatsart">'+dots+'</div>'+
    '</div>'+
    '<div class="bd">'+
      '<div>'+
        '<h3>'+esc(L.name)+'</h3>'+
        '<div class="addr" style="margin-top:4px">'+I.pin+'<span>'+esc(L.area)+', '+esc(L.city)+' · '+fmtHours(L.open, L.close)+'</span></div>'+
      '</div>'+
      '<div class="shiftrow">'+(planList || '')+'</div>'+
      '<div class="facs">'+L.facilities.filter(function(f){return f!=="AC"}).slice(0,4).map(function(f){return '<span>'+esc(f)+'</span>'}).join("")+'</div>'+
      '<div class="foot">'+
        '<span class="muted small">From '+rs(minPrice(L))+'/mo · <b>'+rs(dayPassPrice(L))+'/day</b></span>'+
        '<button class="btn" data-act="openLib" data-v="'+L.id+'">View seats</button>'+
      '</div>'+
    '</div>'+
  '</article>';
}

function libDetail(L){
  var ac=L.facilities.indexOf("AC")>=0;
  if(!hallOf(L,ui.pubHall))ui.pubHall=L.halls[0]?L.halls[0].id:null;
  var h=hallOf(L,ui.pubHall);
  var isSingleDay = ui.pubDuration === "single_day";
  var targetDate = isSingleDay ? (ui.pubDate || today()) : today();
  var free=h?seatsOf(h).filter(function(s){return seatFree(L,h.id,s.id,ui.pubShift,null,targetDate)}).length:0;
  var halls=L.halls.length>1?'<div class="tabs" role="tablist" aria-label="Hall">'+L.halls.map(function(x){return '<button role="tab" data-act="pubHall" data-v="'+x.id+'" aria-selected="'+(ui.pubHall===x.id)+'">'+esc(x.name)+(x.ac?" · AC":"")+'</button>'}).join("")+'</div>':'';
  var sel=ui.pubSeat&&ui.pubSeat.s&&String(ui.pubSeat.lib)===String(L.id);
  var plans = ensurePlans(L);
  var dayFee = dayPassPrice(L);

  var durBar = '<div class="dur-bar">' +
    '<div class="dur-pills" role="group" aria-label="Booking duration">' +
      '<button type="button" class="dur-btn" data-act="pubDuration" data-v="monthly" aria-pressed="'+(!isSingleDay)+'">' +
        '<span>📅 Monthly Plan</span><small>From '+rs(minPrice(L))+'/mo</small>' +
      '</button>' +
      '<button type="button" class="dur-btn" data-act="pubDuration" data-v="single_day" aria-pressed="'+isSingleDay+'">' +
        '<span>⚡ Single Day Pass</span><small>'+rs(dayFee)+' / day</small>' +
      '</button>' +
    '</div>' +
    (isSingleDay ? '<div class="dur-date-wrap"><label for="pub_date">Pass date:</label><input type="date" id="pub_date" class="in sm" value="'+esc(targetDate)+'" min="'+esc(today())+'"></div>' : '') +
  '</div>';

  return '<div class="wrap">' +
  '<div style="margin:8px 0"><button class="back" data-act="backList">'+I.back+'All libraries</button></div>' +
  '<div class="dhead">' +
    '<div style="min-width:0;flex:1">' +
      '<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">' +
        '<h1 style="margin:0">'+esc(L.name)+'</h1>' +
        '<span class="pill '+(ac?"brand":"neutral")+'" style="font-size:12px;padding:4px 10px">'+(ac?"AC library":"Non-AC")+'</span>' +
      '</div>' +
      '<div class="dmeta" style="margin-top:10px">' +
        '<span>'+I.pin+esc(L.address)+'</span>' +
        '<span>'+I.clock+fmtHours(L.open, L.close)+'</span>' +
        '<span>'+I.phone+'<span class="num" style="user-select:all">'+esc(phoneNice(L.phone))+'</span></span>' +
      '</div>' +
    '</div>' +
  '</div>' +
  '<div class="dlayout"><div style="display:flex;flex-direction:column;gap:18px;min-width:0">'+
  halls+
  durBar+
  '<div class="tabs3" role="tablist" aria-label="Shift">'+plans.map(function(pl){
    var k = pl.id.indexOf("evening")>=0?"evening":pl.id.indexOf("full")>=0?"full":"morning";
    var priceLabel = isSingleDay ? (rs(dayFee)+'/day') : rs(pl.monthlyPrice);
    return '<button role="tab" data-act="pubShift" data-v="'+k+'" aria-selected="'+(ui.pubShift===k)+'"><i class="sdot '+k+'"></i>'+esc(pl.name)+' · '+priceLabel+'</button>';
  }).join("")+'</div>'+
  (h?'<section class="card mapcard"><div class="maphead"><span><b style="font-size:15px">'+esc(h.name)+'</b> <span class="muted small" style="margin-left:6px">'+esc((L.shifts&&L.shifts[ui.pubShift]?L.shifts[ui.pubShift].time:""))+(isSingleDay?' · 1 Day ('+esc(fmt(targetDate))+')':'')+'</span></span><span class="pill brand num" style="font-size:12px;padding:3px 9px">'+free+' of '+seatsOf(h).length+' free</span></div><div class="front">Front · Whiteboard</div>'+seatMap(L,h,"pub")+'</section>':'')+
  '<div class="legend"><span><i class="lg" style="background:var(--c-'+ui.pubShift+');border-color:transparent"></i>Free in this shift</span><span><i class="lg" style="background:repeating-linear-gradient(135deg,rgba(203,213,225,0.45) 0 3px,transparent 3px 6px),#F8FAFC;border-color:#E2E8F0"></i>Taken</span><span><i class="lg" style="background:var(--brand);border-color:#3730A3;box-shadow:0 0 0 2px rgba(99,102,241,0.35)"></i>Your pick</span><span><b style="font-size:11px;color:var(--brand)">▲▶▼◀</b> Facing direction</span></div>'+
  '<section class="card sec"><div class="sech"><h3>About this library</h3></div><div style="padding:20px"><p style="line-height:1.65;color:var(--ink2)">'+esc(L.desc)+'</p><div class="chips" style="margin-top:16px">'+L.facilities.map(function(f){return '<span class="chip" style="cursor:default">'+esc(f)+'</span>'}).join("")+'</div></div></section>'+
  '</div>'+
  '<div id="reqpanel" style="position:sticky;top:80px;min-width:0">'+(ui.sent?sentCard(L):sel?reqCard(L):pickPrompt(L))+'</div>'+
  '</div></div>';
}

function pickPrompt(L){
  var isSingleDay = ui.pubDuration === "single_day";
  return '<div class="card ppanel"><div class="empty" style="padding:36px 20px;text-align:center"><div style="width:52px;height:52px;border-radius:14px;background:var(--brand-soft);color:var(--brand);display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px">'+I.seats+'</div><b style="display:block;font-size:16px;color:var(--ink)">Pick a free seat on the map</b><p class="muted small" style="margin-top:6px;line-height:1.5">'+(isSingleDay?'Book a 1-day pass for '+rs(dayPassPrice(L))+'. Tap any colored seat on the map to request it.':'Colored seats are free for this shift. Click any seat to request your desk.')+'</p></div></div>';
}

function reqCard(L){
  var s=ui.pubSeat,h=hallOf(L,s.h);var num=shortSeat(L,s.h,s.s);
  var dirInfo = seatDirMeta(h, s.s);
  var isSingleDay = ui.pubDuration === "single_day";
  var sh = (L.shifts && L.shifts[ui.pubShift]) ? L.shifts[ui.pubShift] : { label: ui.pubShift, price: 700 };
  var price = isSingleDay ? dayPassPrice(L) : sh.price;
  var priceUnit = isSingleDay ? "/day (1 Day Pass)" : "/month";
  var d=ui.draft||{name:"",phone:"",parent:"",exam:"RAS",start:(isSingleDay?(ui.pubDate||today()):today()),note:""};
  var startVal = isSingleDay ? (ui.pubDate || d.start || today()) : (d.start || today());
  return '<form class="card ppanel" id="reqform" novalidate>'+
  '<div class="phead"><div><b style="font-size:16px;color:var(--ink)">Request Seat '+esc(num)+'</b>'+(isSingleDay?' <span class="pill brand" style="font-size:10.5px;vertical-align:1px">⚡ Single Day</span>':'')+'<p class="muted small" style="margin-top:2px">'+esc(h.name)+' · '+esc(sh.label)+' · <b>'+rs(price)+priceUnit+'</b></p><p class="small" style="margin-top:3px;color:var(--brand-ink);font-weight:600">Facing: '+esc(dirInfo.label)+'</p></div><button type="button" class="iconbtn" data-act="cancelSeat" aria-label="Cancel">'+I.x+'</button></div>'+
  '<div class="field"><label for="r_name">Your name</label><input class="in" id="r_name" value="'+esc(d.name)+'" placeholder="e.g. Ramesh Sharma" required autocomplete="name"></div>'+
  '<div class="grid2"><div class="field"><label for="r_phone">Mobile number</label><input class="in num" id="r_phone" inputmode="numeric" maxlength="10" value="'+esc(d.phone)+'" placeholder="98290 12345" required autocomplete="tel"></div>'+
  '<div class="field"><label for="r_exam">Preparing for</label><select class="in" id="r_exam">'+EXAMS.map(function(e){return '<option'+(d.exam===e?" selected":"")+'>'+e+'</option>'}).join("")+'</select></div></div>'+
  '<div class="grid2"><div class="field"><label for="r_start">'+(isSingleDay?'Pass date (1 day)':'Starting from')+'</label><input class="in" type="date" id="r_start" value="'+esc(startVal)+'"></div>'+
  '<div class="field"><label for="r_parent">Parent\'s mobile <span class="faint">(optional)</span></label><input class="in num" id="r_parent" inputmode="numeric" maxlength="10" value="'+esc(d.parent)+'" placeholder="Optional"></div></div>'+
  '<div class="field"><label for="r_note">Note for owner <span class="faint">(optional)</span></label><input class="in" id="r_note" value="'+esc(d.note)+'" placeholder="e.g. Need corner seat with locker"></div>'+
  '<p class="err" id="r_err" hidden></p>'+
  '<button class="btn block" type="submit" style="padding:12px;font-size:14px;border-radius:11px;font-weight:700">'+I.check+(isSingleDay?'Request 1-Day Pass ('+rs(price)+')':'Send request to owner')+'</button>'+
  '<p class="faint small" style="text-align:center;margin-top:8px">'+(isSingleDay?'Valid for 1 day only. Pay '+rs(price)+' directly at the library.':'No payment now. You pay directly at the library after confirmation.')+'</p></form>';
}

function sentCard(L){
  var r=ui.sent;
  var isSingleDay = r.bookingType === "single_day";
  return '<div class="card ppanel"><div class="empty" style="padding:24px 16px"><span class="pill ok" style="font-size:13px;padding:6px 12px">✓ Request sent</span><h3 style="margin-top:10px">The owner will call you</h3><p class="muted small" style="margin-top:4px">We forwarded your '+(isSingleDay?'<b>1-Day Pass</b> ':'')+'request for <b>Seat '+esc(shortSeat(L,r.hall,r.seat))+'</b> ('+esc((L.shifts[r.shift]||{}).label||r.shift)+(isSingleDay&&r.start?' · '+esc(fmt(r.start)):'')+') to '+esc(L.name)+'.</p><div class="box" style="margin-top:14px;text-align:left"><p class="small"><b>Library phone:</b> <span class="num">'+esc(phoneNice(L.phone))+'</span><br><b>UPI ID:</b> <span class="num">'+esc(L.upi||"Pay at counter")+'</span></p></div><button class="btn ghost sm" style="margin-top:14px" data-act="newReq">Request another seat</button></div></div>';
}

function hallSlideInfo(h){
  var maxSeats = 1;
  var aisle = 0;
  if (h && h.rows) {
    h.rows.forEach(function(r){
      if (r.n > maxSeats) maxSeats = r.n;
      if (r.aisle && !aisle) aisle = r.aisle;
    });
  }
  if (!aisle || aisle >= maxSeats) aisle = Math.ceil(maxSeats / 2);
  return {
    leftLabel: "Seats 1–" + aisle,
    rightLabel: "Seats " + (aisle + 1) + "–" + maxSeats,
    maxSeats: maxSeats,
    aisle: aisle
  };
}

function updateMapSlider(m){
  if (!m) return;
  var card = m.closest(".mapcard") || m.parentElement;
  if (!card) return;
  var bar = card.querySelector(".map-slider-bar");
  if (!bar) return;
  var range = bar.querySelector(".map-range-slider");
  var btnLeft = bar.querySelector('[data-dir="left"]');
  var btnRight = bar.querySelector('[data-dir="right"]');
  var max = m.scrollWidth - m.clientWidth;
  var pct = max > 0 ? (m.scrollLeft / max) * 100 : 0;
  if (range && document.activeElement !== range) {
    range.value = Math.round(pct);
  }
  if (btnLeft && btnRight) {
    if (pct > 50) {
      btnLeft.classList.remove("is-active");
      btnRight.classList.add("is-active");
    } else {
      btnLeft.classList.add("is-active");
      btnRight.classList.remove("is-active");
    }
  }
}

function seatMap(L,h,mode){
  var maxUnits=1;
  h.rows.forEach(function(r){var u=r.n+(r.aisle&&r.aisle<r.n?.7:0);if(u>maxUnits)maxUnits=u});
  var isOwner = (mode==="own");
  var targetDate = (!isOwner && ui.pubDuration==="single_day") ? (ui.pubDate||today()) : today();
  var rowsHtml=h.rows.map(function(row,ri){
    var cells="";
    for(var i=1;i<=row.n;i++){
      var sid=row.id+":"+i;
      var dir=seatDir(row,i);
      var dirHtml='<span class="sdir d-'+dir+'" aria-hidden="true">'+DIR_META[dir].tri+'</span>';
      if(isOwner){
        // Owner visual seat map: check hour or shift
        var free = seatFree(L, h.id, sid, ui.selectedHour, null, targetDate);
        var o = occ(L, h.id, sid, null, targetDate);
        var occupant = o.length ? o[0] : null;
        var dueSt = occupant && occupant.st ? dueStage(occupant.st) : null;
        var isDue = dueSt === "over" || (occupant && occupant.st && occupant.st.partBalance > 0);
        var isOneDay = occupant && occupant.st && occupant.st.bookingType === "single_day";
        
        var cls = "seat";
        var style = "";
        var label = i;
        
        if (!free && occupant) {
          cls += " taken";
          if (isDue) {
            cls += " due-seat";
            style = "border:2px solid var(--red);box-shadow:0 0 6px rgba(220,38,38,0.3);";
          }
          if (occupant.st) {
            label = occupant.st.name.split(" ")[0].slice(0, 3);
          }
        } else {
          cls += " free";
        }
        var dayBdg = isOneDay ? '<span class="bdg" style="background:var(--brand);color:#fff" title="Single Day Pass">1D</span>' : '';
        cells += '<button class="'+cls+'" style="'+style+'" data-act="ownSeat" data-h="'+h.id+'" data-s="'+sid+'" title="Desk '+(ri+1)+'-'+i+' · Facing '+DIR_META[dir].label+(isOneDay?' (1-Day Pass)':'')+'"><span class="snum">'+label+'</span>'+dirHtml+dayBdg+'</button>';
      } else {
        var freePub=seatFree(L,h.id,sid,ui.pubShift,null,targetDate);
        var isPick=ui.pubSeat&&String(ui.pubSeat.lib)===String(L.id)&&ui.pubSeat.h===h.id&&ui.pubSeat.s===sid;
        var clsPub="seat "+(isPick?"pick sel":freePub?"free on-"+ui.pubShift+" "+ui.pubShift:"taken");
        cells+='<button class="'+clsPub+'" data-act="pickSeat" data-h="'+h.id+'" data-s="'+sid+'"'+(freePub||isPick?"":" disabled")+' title="Seat '+(ri+1)+'-'+i+' · Facing '+DIR_META[dir].label+'" aria-label="Seat '+(ri+1)+'-'+i+', facing '+DIR_META[dir].label+(isPick?", selected":freePub?", free":", taken")+'"><span class="snum">'+i+'</span>'+dirHtml+'</button>';
      }
      if(row.aisle&&i===row.aisle&&i<row.n) cells+='<span class="aisle" aria-hidden="true"></span>';
    }
    return '<div class="row"><span class="rl" aria-hidden="true">R'+(ri+1)+'</span>'+cells+'</div>';
  }).join("");

  var info = hallSlideInfo(h);
  var sliderHtml = 
    '<div class="map-slider-bar">' +
      '<div class="map-slider-meta">' +
        '<span class="map-slide-hint">' +
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:5px"><path d="M7 16l-4-4m0 0l4-4m-4 4h18m-4 4l4-4m0 0l-4-4"/></svg>' +
          'Slide to view all seats' +
        '</span>' +
      '</div>' +
      '<div class="map-slider-controls">' +
        '<button type="button" class="map-slide-btn is-active" data-act="slideMap" data-dir="left" aria-label="Show ' + esc(info.leftLabel) + '">' +
          '<span class="slide-arr">◀</span> ' + esc(info.leftLabel) +
        '</button>' +
        '<div class="map-slider-track-wrap">' +
          '<input type="range" class="map-range-slider" min="0" max="100" value="0" aria-label="Slide seat map left or right">' +
        '</div>' +
        '<button type="button" class="map-slide-btn" data-act="slideMap" data-dir="right" aria-label="Show ' + esc(info.rightLabel) + '">' +
          esc(info.rightLabel) + ' <span class="slide-arr">▶</span>' +
        '</button>' +
      '</div>' +
    '</div>';

  return sliderHtml + '<div class="map" data-units="'+maxUnits+'"><div class="rows">'+rowsHtml+'</div></div>';
}

function fitMaps(){
  document.querySelectorAll(".map").forEach(function(m){
    var u = +m.getAttribute("data-units") || 10;
    var w = m.clientWidth || (m.parentElement ? m.parentElement.clientWidth : 0) || window.innerWidth || 360;
    var isMobile = (window.innerWidth <= 640) || (w < 540);
    if (isMobile) {
      var sz = 38;
      m.style.setProperty("--sz", sz + "px");
      m.style.setProperty("--cs", sz + "px");
      m.style.setProperty("--fs", "13px");
    } else {
      var sz = Math.max(34, Math.min(48, Math.floor((w - 50) / u) - 5));
      m.style.setProperty("--sz", sz + "px");
      m.style.setProperty("--cs", sz + "px");
      m.style.setProperty("--fs", "11.5px");
    }

    var card = m.closest(".mapcard") || m.parentElement;
    var bar = card ? card.querySelector(".map-slider-bar") : null;
    var needsScroll = isMobile && (m.scrollWidth > m.clientWidth + 10);
    if (bar) {
      bar.style.display = needsScroll ? "flex" : "none";
    }

    var sel = m.querySelector(".seat.pick, .seat.sel");
    if (sel && needsScroll) {
      var selOffset = sel.offsetLeft;
      m.scrollLeft = Math.max(0, selOffset - (m.clientWidth / 2) + 19);
    } else if (typeof ui.mapScrollLeft === "number" && needsScroll) {
      m.scrollLeft = ui.mapScrollLeft;
    }

    updateMapSlider(m);
  });
}
window.addEventListener("resize", fitMaps);

/* ============ OWNER PORTAL ============ */
var PAGES=[
  ["dash","Dashboard",I.home],
  ["seats","Seat map",I.seats],
  ["students","Students",I.people],
  ["fees","Fees",I.rupee],
  ["requests","Requests",I.inbox],
  ["library","My library",I.store]
];

function ownerPortal(){
  var my=ownLibs(), L=own();
  if(!L){
    return '<div class="onboard-container"><div class="onboard-card"><div class="onboard-content">'+
      '<div class="onboard-pill"><span class="onboard-dot"></span> Owner Management Portal</div>'+
      '<h1 class="onboard-title">Welcome to CoworkLibrary!</h1>'+
      '<p class="onboard-subtitle">Empower your study space with flexible plans, live seat layout, and WhatsApp fee alerts.</p>'+
      '<div class="onboard-action-bar"><button class="btn-primary-lg" data-act="addNewLib">'+I.plus+' Setup & Add Your Study Library</button></div>'+
    '</div></div></div>';
  }

  var pr=pendingReqs().length;
  var switcherHtml = '';
  if (my.length > 1) {
    switcherHtml =
      '<div class="lib-switcher-wrap">' +
        '<button type="button" class="lib-switcher-card" data-act="toggleLibMenu" aria-expanded="'+(!!ui.libMenuOpen)+'" aria-haspopup="true" style="width:100%;display:flex;align-items:center;gap:9px;padding:8px 10px;background:#ffffff;border:1px solid '+(ui.libMenuOpen?'var(--brand)':'#e2e8f0')+';border-radius:12px;cursor:pointer;text-align:left;transition:all 0.15s ease;box-shadow:0 1px 2px rgba(0,0,0,0.04)">' +
          '<div style="width:32px;height:32px;border-radius:8px;background:linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex-shrink:0;box-shadow:0 2px 4px rgba(79,70,229,0.22)">' +
            esc(initials(L.name)) +
          '</div>' +
          '<div style="flex:1;min-width:0;line-height:1.25">' +
            '<div style="font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#94a3b8;margin-bottom:1px">Active Property</div>' +
            '<div style="font-size:12.5px;font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="'+esc(L.name)+'">'+esc(L.name)+'</div>' +
            '<div style="font-size:10.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(L.area || L.city)+'</div>' +
          '</div>' +
          '<div style="color:#94a3b8;flex-shrink:0;display:flex;align-items:center;transition:transform 0.15s ease;transform:'+(ui.libMenuOpen?'rotate(180deg)':'rotate(0deg)')+'">' +
            '<svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" /></svg>' +
          '</div>' +
        '</button>' +
        (ui.libMenuOpen ?
          '<div class="lib-switcher-popover">' +
            '<div style="padding:8px 10px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #f1f5f9;background:#f8fafc">' +
              '<span style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#64748b">Switch Property ('+my.length+')</span>' +
              '<button type="button" class="btn sm ghost" data-act="addNewLib" style="padding:2px 6px;font-size:10.5px;font-weight:700;color:var(--brand)">+ New</button>' +
            '</div>' +
            '<div class="scroll-list">' +
              my.map(function(item){
                var isCur = String(item.id) === String(L.id);
                return '<button type="button" class="lib-menu-row" data-act="selectOwnLib" data-v="'+esc(item.id)+'" style="width:100%;display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:9px;border:none;background:'+(isCur?'#eff6ff':'transparent')+';cursor:pointer;text-align:left;transition:background 0.12s ease;margin-bottom:2px">' +
                  '<div style="width:26px;height:26px;border-radius:7px;background:'+(isCur?'#4f46e5':'#e2e8f0')+';color:'+(isCur?'#ffffff':'#475569')+';display:flex;align-items:center;justify-content:center;font-weight:800;font-size:10.5px;flex-shrink:0">' +
                    esc(initials(item.name)) +
                  '</div>' +
                  '<div style="flex:1;min-width:0">' +
                    '<div style="font-size:12px;font-weight:'+(isCur?'700':'600')+';color:'+(isCur?'#4f46e5':'#0f172a')+';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(item.name)+'</div>' +
                    '<div style="font-size:10px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(item.area||item.city)+'</div>' +
                  '</div>' +
                  (isCur ? '<span style="color:#4f46e5;font-size:13px;font-weight:900;margin-left:auto">✓</span>' : '') +
                '</button>';
              }).join('') +
            '</div>' +
            '<div style="border-top:1px solid #f1f5f9;padding:6px;background:#f8fafc">' +
              '<button type="button" data-act="addNewLib" style="width:100%;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:8px;border:1px dashed #cbd5e1;background:#ffffff;cursor:pointer;color:var(--brand);font-weight:700;font-size:11.5px;justify-content:center">' +
                '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;flex:none"><path d="M12 5v14M5 12h14"/></svg> Add another property' +
              '</button>' +
            '</div>' +
          '</div>'
        : '') +
      '</div>';
  } else {
    switcherHtml =
      '<div class="lib-switcher-wrap">' +
        '<div style="width:100%;display:flex;align-items:center;gap:9px;padding:8px 10px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 1px 2px rgba(0,0,0,0.04)">' +
          '<div style="width:32px;height:32px;border-radius:8px;background:linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex-shrink:0">' +
            esc(initials(L.name)) +
          '</div>' +
          '<div style="flex:1;min-width:0;line-height:1.25">' +
            '<div style="font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:#94a3b8;margin-bottom:1px">Your Library</div>' +
            '<div style="font-size:12.5px;font-weight:700;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="'+esc(L.name)+'">'+esc(L.name)+'</div>' +
            '<div style="font-size:10.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc(L.area)+', '+esc(L.city)+'</div>' +
          '</div>' +
          '<button type="button" class="btn ghost sm" data-act="addNewLib" title="Add another property" style="padding:4px 6px;font-size:11px;color:var(--brand);flex-shrink:0">'+I.plus+'</button>' +
        '</div>' +
      '</div>';
  }

  var side='<nav class="sidebar" aria-label="Owner menu">'+
    switcherHtml+
    PAGES.map(function(p){
      return '<button class="nav" data-act="page" data-v="'+p[0]+'"'+(ui.page===p[0]||(ui.page==="builder"&&p[0]==="library")?' aria-current="page"':'')+'>'+
        p[2]+p[1]+(p[0]==="requests"&&pr?'<span class="cnt">'+pr+'</span>':'')+
      '</button>';
    }).join("")+
  '</nav>';

  var bn='<nav class="bottomnav" aria-label="Owner menu">'+
    PAGES.filter(function(p){return p[0]!=="library"}).map(function(p){
      return '<button data-act="page" data-v="'+p[0]+'"'+(ui.page===p[0]?' aria-current="page"':'')+'>'+
        p[2]+p[1].replace("Dashboard","Home").replace("Seat map","Seats")+(p[0]==="requests"&&pr?'<span class="cnt">'+pr+'</span>':'')+
      '</button>';
    }).join("")+
  '</nav>';

  var body=({dash:pDash,seats:pSeats,students:pStudents,fees:pFees,requests:pRequests,library:pLibrary,builder:pBuilder})[ui.page]();
  return '<div class="portal">'+side+'<main class="main">'+body+'</main></div>'+bn;
}

function phead(t,sub,right){return '<div class="phead"><div><h1>'+t+'</h1>'+(sub?'<p>'+sub+'</p>':'')+'</div>'+(right||'')+'</div>'}
function avatar(s){return '<span class="av '+(s.status==="left"?"left":s.shift)+'">'+esc(initials(s.name))+'</span>'}
function remindBtn(s,label){var ph=s.phone;return '<a class="btn wa sm" href="'+esc(waLink(ph,reminderText(s,false)))+'" target="_blank" rel="noopener" data-act="reminded" data-v="'+s.id+'">'+I.wa+'<span class="txt">'+(label||"Remind")+'</span></a>'}

function pDash(){
  var L=own();
  if(!L) return phead("Dashboard")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';
  var a=active(L),n=totalSeats(L);
  var due=a.filter(function(s){return isFeeDue(s)}).sort(function(x,y){return daysLeft(x)-daysLeft(y)});
  var soon=a.filter(function(s){if(s.bookingType==="single_day")return false;var d=daysLeft(s);return d>0&&d<=3&&(!s.partBalance || s.partBalance <= 0)}).sort(function(x,y){return daysLeft(x)-daysLeft(y)});
  var pendAmt=due.reduce(function(t,s){return t+pending(s)},0);
  var reqs=pendingReqs();
  var d=new Date();
  var plans = ensurePlans(L);

  var freeMini = plans.slice(0, 4).map(function(pl){
    var k = pl.id.indexOf("evening")>=0?"evening":pl.id.indexOf("full")>=0?"full":"morning";
    var cnt = freeCount(L, k);
    return '<div><b class="num">'+cnt+'</b><span><i class="sdot '+k+'"></i>'+esc(pl.name)+'</span></div>';
  }).join("");

  return phead("Good "+(d.getHours()<12?"morning":d.getHours()<17?"afternoon":"evening"),["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()]+", "+d.getDate()+" "+MONF[d.getMonth()]+" · "+(a.length===1?"1 active student":a.length+" active students"),'<button class="btn" data-act="addStudent">'+I.plus+'Add student</button>')+
  '<div class="tiles">'+
  '<button class="card tile" data-act="page" data-v="seats"><span class="label">Free seats · out of '+n+'</span><div class="freemini">'+freeMini+'</div></button>'+
  '<button class="card tile" data-act="page" data-v="fees"><span class="label">Fees pending</span><span class="v red num">'+rs(pendAmt)+'</span><span class="s">'+(due.length===1?"1 student due today or overdue":due.length+" students due today or overdue")+'</span></button>'+
  '<button class="card tile" data-act="page" data-v="fees"><span class="label">Collected in '+MONF[d.getMonth()]+'</span><span class="v num">'+rs(collectedThisMonth())+'</span><span class="s">'+soon.length+' more due in next 3 days</span></button>'+
  '<button class="card tile" data-act="page" data-v="requests"><span class="label">New seat requests</span><span class="v num">'+reqs.length+'</span><span class="s">'+(reqs.length?"Waiting for your call":"No new requests")+'</span></button>'+
  '</div>'+
  '<div class="cols2"><section class="card sec"><div class="sech"><h3>Fees to collect</h3><button class="btn ghost sm" data-act="page" data-v="fees">See all</button></div>'+
  (due.length ? due.slice(0,7).map(feeLine).join("") : (a.length === 0 ? '<div class="empty">No students yet.</div>' : '<div class="empty">Everyone has paid. Nice.</div>'))+'</section>'+
  '<div style="display:flex;flex-direction:column;gap:16px;min-width:0"><section class="card sec"><div class="sech"><h3>Due in the next 3 days</h3></div>'+(soon.length?soon.slice(0,6).map(feeLine).join(""):'<div class="empty">Nothing due in the next 3 days.</div>')+'</section>'+
  '<section class="card sec"><div class="sech"><h3>New seat requests</h3><button class="btn ghost sm" data-act="page" data-v="requests">Open</button></div>'+(reqs.length?reqs.slice(0,3).map(function(r){return '<div class="li"><span class="av '+r.shift+'">'+esc(initials(r.name))+'</span><div class="who"><b>'+esc(r.name)+'</b><span>'+esc((L.shifts&&L.shifts[r.shift]?L.shifts[r.shift].label:r.shift))+' · '+esc(seatLabel(L,r.hall,r.seat))+' · from '+esc(fmt(r.start))+'</span></div></div>'}).join(""):'<div class="empty">No new requests.</div>')+'</section></div></div>';
}

function feeLine(s){
  var st=statusOf(s),L=own();var amt=pending(s)||s.fee;
  return '<div class="li">'+avatar(s)+'<div class="who"><b>'+esc(s.name)+'</b><span>'+esc(shortSeat(L,s.hall,s.seat))+' · '+esc((L.shifts&&L.shifts[s.shift]?L.shifts[s.shift].label:s.shift))+' · <span class="pill '+st.c+'">'+esc(st.t)+'</span></span></div><span class="amt num">'+rs(amt)+'</span><div class="acts">'+remindBtn(s)+'<button class="btn soft sm" data-act="pay" data-v="'+s.id+'">'+I.check+'<span class="txt">Paid</span></button></div></div>';
}

function pSeats(){
  var L=own();
  if(!L) return phead("Seat map")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';
  if(!L.halls.length)return phead("Seat map")+'<div class="card empty">No halls yet. <button class="btn" data-act="page" data-v="library">Add a hall</button></div>';
  if(!hallOf(L,ui.hall))ui.hall=L.halls[0].id;
  var h=hallOf(L,ui.hall);
  var free = seatsOf(h).filter(function(s){return seatFree(L,h.id,s.id,ui.selectedHour)}).length;

  var hoursOptions = [
    [360, "6:00 AM"], [420, "7:00 AM"], [480, "8:00 AM"], [540, "9:00 AM (Morning)"],
    [600, "10:00 AM"], [720, "12:00 PM"], [840, "2:00 PM"], [960, "4:00 PM (Evening)"],
    [1080, "6:00 PM"], [1200, "8:00 PM"], [1320, "10:00 PM (Night)"]
  ];

  var timeBar = '<div class="time-picker-bar">' +
    '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<label style="display:inline-flex;align-items:center;gap:6px">'+
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:15px;height:15px;flex:none;color:var(--brand)"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'+
        'Show seats free at:'+
      '</label>' +
      '<select class="in sm" data-act="pickHour" style="font-weight:700;width:auto;min-width:145px;padding:5px 28px 5px 9px">' +
        hoursOptions.map(function(item){
          return '<option value="'+item[0]+'"'+(ui.selectedHour===item[0]?' selected':'')+'>'+item[1]+'</option>';
        }).join("") +
      '</select>' +
    '</div>' +
    '<div class="chips" style="margin-left:auto">' +
      '<button class="chip" data-act="quickTime" data-v="540" aria-pressed="'+(ui.selectedHour===540)+'">Morning (9 AM)</button>' +
      '<button class="chip" data-act="quickTime" data-v="960" aria-pressed="'+(ui.selectedHour===960)+'">Evening (4 PM)</button>' +
      '<button class="chip" data-act="quickTime" data-v="1320" aria-pressed="'+(ui.selectedHour===1320)+'">Night (10 PM)</button>' +
    '</div>' +
  '</div>';

  return phead("Seat map","Tap a seat to see who sits there or allocate to a new student.",'<button class="btn ghost" data-act="editHall" data-v="'+h.id+'">'+I.edit+'Edit layout</button>')+
  '<div style="display:flex;flex-direction:column;gap:12px;max-width:820px">'+
  (L.halls.length>1?'<div class="hallpick">'+L.halls.map(function(x){return '<button class="chip" data-act="hall" data-v="'+x.id+'" aria-pressed="'+(x.id===h.id)+'">'+esc(x.name)+(x.ac?" · AC":" · Non-AC")+'</button>'}).join("")+'</div>':'')+
  timeBar+
  '<section class="card mapcard"><div class="maphead"><span><b>'+esc(h.name)+'</b> <span class="muted small">'+(h.ac?"AC":"Non-AC")+' · '+minsToTime(ui.selectedHour)+'</span></span><span class="muted small num">'+free+' of '+seatsOf(h).length+' free</span></div><div class="front">Entrance · Front</div>'+seatMap(L,h,"own")+'</section>'+
  '<div class="legend"><span><i class="lg" style="background:var(--brand-soft);border:1px solid var(--brand)"></i>Free at this time</span><span><i class="lg" style="background:#E2E8F0"></i>Occupied</span><span><i class="lg" style="border:2px solid var(--red)"></i>Fee due / overdue</span><span><b style="font-size:11px;color:var(--brand)">▲▶▼◀</b> Facing direction</span></div>'+
  '</div>';
}

function pStudents(){
  var L=own();
  if(!L) return phead("Students")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';
  var actCount = active(L).length;
  var leftCount = S.students.filter(function(s){return (!s.libId||String(s.libId)===String(L.id))&&s.status==="left"}).length;
  return phead("Students",(actCount===1?"1 active student":actCount+" active")+" · "+leftCount+" left",'<button class="btn" data-act="addStudent">'+I.plus+'Add student</button>')+
  '<div class="toolbar"><input class="in" id="stuQ" type="search" placeholder="Search name, phone or seat" value="'+esc(ui.stuQ)+'" aria-label="Search students"><div class="chips">'+
  [["all","All"],["soon","Due soon"],["over","Overdue / Part-paid"],["left","Left"]].map(function(f){return '<button class="chip" data-act="stuF" data-v="'+f[0]+'" aria-pressed="'+(ui.stuF===f[0])+'">'+f[1]+'</button>'}).join("")+'</div></div>'+
  '<section class="card sec" id="stulist">'+stuList()+'</section>';
}

function stuList(){
  var L=own(),q=ui.stuQ.trim().toLowerCase();
  if(!L) return '<div class="empty">No library found.</div>';
  var list=S.students.filter(function(s){
    if(s.libId && String(s.libId) !== String(L.id)) return false;
    if(ui.stuF==="left"){if(s.status!=="left")return false}else if(s.status==="left")return false;
    var d=daysLeft(s);
    if(ui.stuF==="soon"&&(s.bookingType==="single_day"||!(d>=0&&d<=7&&(!s.partBalance||s.partBalance<=0))))return false;
    if(ui.stuF==="over"&&!isFeeDue(s))return false;
    if(!q)return true;
    return (s.name+" "+s.phone+" "+shortSeat(L,s.hall,s.seat)+" "+s.exam).toLowerCase().indexOf(q)>=0;
  }).sort(function(a,b){return a.name.localeCompare(b.name)});
  if(!list.length)return '<div class="empty">No students found.</div>';
  return list.map(function(s){
    var st=statusOf(s);
    var timeInfo = getStudentTime(s, L);
    return '<button class="li" data-act="student" data-v="'+s.id+'">'+avatar(s)+'<div class="who"><b>'+esc(s.name)+'</b><span>'+esc(shortSeat(L,s.hall,s.seat))+' · '+esc(timeInfo.text)+' · '+esc(s.exam)+' · <span class="num">'+esc(phoneNice(s.phone))+'</span></span></div><span class="pill '+st.c+'">'+esc(st.t)+'</span></button>';
  }).join("");
}

function pFees(){
  var L=own();
  if(!L) return phead("Fees")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';
  var a=active(L),d=new Date();
  var due=a.filter(function(s){return isFeeDue(s)}).sort(function(x,y){return daysLeft(x)-daysLeft(y)});
  var week=a.filter(function(s){if(s.bookingType==="single_day")return false;var x=daysLeft(s);return x>0&&x<=7&&(!s.partBalance || s.partBalance<=0)}).sort(function(x,y){return daysLeft(x)-daysLeft(y)});
  var pays=S.payments.slice().filter(function(p){
    var st=(S.students||[]).find(function(x){return String(x.id)===String(p.sid)});
    return !st || !st.libId || String(st.libId)===String(L.id);
  }).sort(function(x,y){return y.date<x.date?-1:y.date>x.date?1:0}).slice(0,18);
  var expected=a.reduce(function(t,s){return t+s.fee},0);
  var pendingTotal = due.reduce(function(t,s){return t+pending(s)},0);

  return phead("Fees","Track student dues, record part payments, and send WhatsApp reminders.")+
  '<div class="tiles"><div class="card tile"><span class="label">Pending now</span><span class="v red num">'+rs(pendingTotal)+'</span><span class="s">'+(due.length===1?"1 student due or part-paid":due.length+" students due or part-paid")+'</span></div>'+
  '<div class="card tile"><span class="label">Due this week</span><span class="v num">'+rs(week.reduce(function(t,s){return t+s.fee},0))+'</span><span class="s">'+week.length+' students</span></div>'+
  '<div class="card tile"><span class="label">Collected in '+MONF[d.getMonth()]+'</span><span class="v num">'+rs(collectedThisMonth())+'</span><span class="s">'+pays.filter(function(p){return p.date.slice(0,7)===today().slice(0,7)}).length+' payments</span></div>'+
  '<div class="card tile"><span class="label">Monthly fee roll</span><span class="v num">'+rs(expected)+'</span><span class="s">If every active student pays</span></div></div>'+
  '<div class="cols2"><section class="card sec"><div class="sech"><h3>Due today or overdue</h3><span class="pill over">'+due.length+'</span></div>'+(due.length?due.map(feeLine).join(""):'<div class="empty">Nothing pending.</div>')+'</section>'+
  '<div style="display:flex;flex-direction:column;gap:16px;min-width:0"><section class="card sec"><div class="sech"><h3>Due in next 7 days</h3></div>'+(week.length?week.map(feeLine).join(""):'<div class="empty">Nothing due this week.</div>')+'</section>'+
  '<section class="card sec"><div class="sech"><h3>Recent payments</h3></div>'+(pays.length?pays.map(function(p){
    var s=S.students.filter(function(x){return x.id===p.sid})[0];
    var isPart = p.type === "part";
    var isBal = p.type === "balance";
    var isDayPass = p.type === "day_pass";
    var typeDesc = isPart ? '<span class="pill part" style="font-size:10px">Part payment (₹'+(p.balance||0)+' due)</span>' : (isBal ? '<span class="pill ok" style="font-size:10px">Balance settled</span>' : (isDayPass ? '<span class="pill brand" style="font-size:10px">1-Day Pass</span>' : ''));
    return '<div class="li"><div class="who"><b>'+esc(s?s.name:"Student")+'</b><span>'+esc(fmt(p.date))+' · '+esc(p.mode)+' '+typeDesc+'</span></div><span class="amt num" style="color:var(--green-ink);margin-right:8px">+'+rs(p.amount)+'</span><button class="delbtn" data-act="delPaymentAsk" data-v="'+p.id+'" title="Delete payment entered by mistake">'+I.trash+'</button></div>';
  }).join(""):'<div class="empty">No payments yet.</div>')+'</section></div></div>';
}

function pRequests(){
  var L=own();
  if(!L) return phead("Seat requests")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';
  var all=S.requests.filter(function(r){return String(r.libId)===String(L.id)});
  var pend=all.filter(function(r){return r.status==="pending"});
  var app=all.filter(function(r){return r.status==="approved"});
  var rej=all.filter(function(r){return r.status==="rejected"});
  var cur=ui.reqF==="approved"?app:ui.reqF==="rejected"?rej:pend;

  return phead("Seat requests","Students who applied from the public directory.")+
  '<div class="toolbar"><div class="chips">'+
  [["pending","Pending ("+pend.length+")"],["approved","Approved ("+app.length+")"],["rejected","Declined ("+rej.length+")"]].map(function(f){return '<button class="chip" data-act="reqF" data-v="'+f[0]+'" aria-pressed="'+(ui.reqF===f[0])+'">'+f[1]+'</button>'}).join("")+'</div></div>'+
  '<section class="card sec">'+(cur.length?cur.map(function(r){
    var snum=r.seat?shortSeat(L,r.hall,r.seat):"Any seat";
    var isDayPass = r.bookingType === "single_day";
    var dayBdg = isDayPass ? ' <span class="pill brand" style="font-size:10.5px">⚡ Single Day</span>' : '';
    var acts=r.status==="pending"?'<div class="acts"><a class="btn wa sm" href="'+esc(waLink(r.phone,"Hello "+r.name+", regarding your seat request at "+L.name+"…"))+'" target="_blank" rel="noopener">'+I.wa+'Chat</a><a class="btn ghost sm" href="tel:'+esc(r.phone)+'">'+I.phone+'Call</a><button class="btn danger sm" data-act="reject" data-v="'+r.id+'">Decline</button><button class="btn sm" data-act="approve" data-v="'+r.id+'">'+I.check+'Approve</button></div>':'<span class="pill '+(r.status==="approved"?"ok":"neutral")+'">'+(r.status==="approved"?"Approved":"Declined")+'</span>';
    return '<div class="li" style="align-items:flex-start"><span class="av '+r.shift+'" style="margin-top:2px">'+esc(initials(r.name))+'</span><div class="who"><b>'+esc(r.name)+dayBdg+'</b><span>Seat '+esc(snum)+' · '+esc((L.shifts&&L.shifts[r.shift]?L.shifts[r.shift].label:r.shift))+' · '+(isDayPass?'for ':'from ')+esc(fmt(r.start))+(r.fee?' · '+rs(r.fee):'')+'</span><span class="small num" style="user-select:all;display:block;margin-top:2px">'+esc(phoneNice(r.phone))+(r.parent?" · Parent: "+esc(phoneNice(r.parent)):"")+'</span>'+(r.note?'<p class="muted small" style="margin-top:4px">“'+esc(r.note)+'”</p>':'')+'</div>'+acts+'</div>';
  }).join(""):'<div class="empty">No '+ui.reqF+' requests.</div>')+'</section>';
}

function pLibrary(){
  var my=ownLibs(), L=own();
  if(!L) return phead("My library")+'<div class="card empty"><p>No library found.</p><button class="btn" data-act="addNewLib">'+I.plus+'Create Library</button></div>';

  var libSelect = '<div class="box" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;background:#fff;padding:12px 16px;border-radius:14px;border:1px solid var(--line);flex-wrap:wrap">'+
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'+
      '<b>Current Property:</b>'+
      (my.length > 1 ? '<select class="in" style="width:auto;min-width:240px;padding:7px 34px 7px 12px;font-weight:700" data-act="switchOwnLib">'+
        my.map(function(l){return '<option value="'+l.id+'"'+(String(l.id)===String(L.id)?' selected':'')+'>'+esc(l.name)+' ('+esc(l.city||l.area)+')</option>'}).join('')+
      '</select>' : '<span><b>'+esc(L.name)+'</b> ('+esc(L.area||L.city)+')</span>')+
    '</div>'+
    '<div style="display:flex;gap:8px;align-items:center">'+
      '<button class="btn sm soft" data-act="addNewLib" style="font-weight:700">'+I.plus+'Add Another Property</button>'+
      (my.length > 1 ? '<button class="btn danger sm" data-act="deleteLib" data-v="'+L.id+'">'+I.trash+'Delete</button>' : '')+
    '</div>'+
  '</div>';

  var plans = ensurePlans(L);
  var hasPlans = (L.plans && L.plans.length > 0);

  var plansBox = '';
  if (!hasPlans) {
    plansBox = '<section class="card panel">' +
      '<h3>How do you charge students?</h3>' +
      '<p class="muted small" style="margin-top:4px">Choose a template to start with. You can edit, add or delete plans anytime.</p>' +
      '<div class="template-grid">' +
        '<button class="template-card" data-act="applyPlanTemplate" data-v="shifts">' +
          '<h4>1. Shifts</h4>' +
          '<p>Morning, Evening, Full day and Night shifts.</p>' +
        '</button>' +
        '<button class="template-card" data-act="applyPlanTemplate" data-v="hours">' +
          '<h4>2. Hours per day</h4>' +
          '<p>6 hrs, 8 hrs, 12 hrs, 24 hrs with shared desks.</p>' +
        '</button>' +
        '<button class="template-card" data-act="applyPlanTemplate" data-v="both">' +
          '<h4>3. Both (Recommended)</h4>' +
          '<p>Shifts + flexible hourly packages.</p>' +
        '</button>' +
      '</div>' +
    '</section>';
  } else {
    plansBox = '<section class="card panel">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
        '<div><h3>Plans and Pricing</h3><p class="muted small">Flexible hours, shifts and seat rules.</p></div>' +
        '<button class="btn ghost sm" data-act="addPlan">' + I.plus + 'Add plan</button>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;gap:8px">' +
        plans.map(function(pl){
          var timingDesc = pl.type === "hours" ? (pl.hours + " hrs/day" + (pl.window ? " (" + pl.window + ")" : "")) : (pl.time || "Fixed");
          var priceDesc = rs(pl.monthlyPrice) + "/mo" + (pl.threeMonthPrice ? " · " + rs(pl.threeMonthPrice) + " (3 mo)" : "");
          var seatBadge = pl.reservedSeat !== false ? '<span class="pill ok" style="font-size:10px">Reserved desk</span>' : '<span class="pill neutral" style="font-size:10px">Floating</span>';
          return '<div class="plan-item">' +
            '<div class="info">' +
              '<h4>' + esc(pl.name) + ' ' + seatBadge + '</h4>' +
              '<p>' + esc(timingDesc) + ' &nbsp;|&nbsp; <b>' + priceDesc + '</b></p>' +
            '</div>' +
            '<div style="display:flex;gap:6px">' +
              '<button class="btn ghost sm" data-act="editPlan" data-v="' + pl.id + '">' + I.edit + 'Edit</button>' +
              '<button class="delbtn" data-act="delPlan" data-v="' + pl.id + '">' + I.trash + '</button>' +
            '</div>' +
          '</div>';
        }).join("") +
      '</div>' +
      '<div class="grid2" style="margin-top:14px;border-top:1px solid var(--line2);padding-top:12px">' +
        '<div class="field"><label for="l_regfee">One-time registration fee ₹</label><input class="in num" id="l_regfee" inputmode="numeric" value="' + (L.regFee || 0) + '"><span class="hint">Charged once when student joins.</span></div>' +
        '<div class="field"><label for="l_daypass">1-Day pass fee ₹</label><input class="in num" id="l_daypass" inputmode="numeric" placeholder="e.g. 80" value="' + ((L.dayPasses && L.dayPasses["1"]) || "") + '"><span class="hint">Single-day visitor rate (defaults to ₹80 if left blank).</span></div>' +
      '</div>' +
    '</section>';
  }

  return phead("My library","Update details, customize study plans and hall seat layouts.",'<button class="btn" data-act="saveLib">'+I.check+'Save changes</button>')+
  libSelect+
  '<div class="cols2" style="margin-top:0"><section class="card panel" style="display:flex;flex-direction:column;gap:12px"><h3>Details</h3>'+
  '<div class="field"><label for="l_name">Library name</label><input class="in" id="l_name" value="'+esc(L.name)+'"></div>'+
  '<div class="grid2"><div class="field"><label for="l_area">Area</label><input class="in" id="l_area" value="'+esc(L.area)+'"></div><div class="field"><label for="l_city">City</label><input class="in" id="l_city" value="'+esc(L.city)+'"></div></div>'+
  '<div class="field"><label for="l_addr">Full address</label><input class="in" id="l_addr" value="'+esc(L.address)+'"></div>'+
  '<div class="grid2"><div class="field"><label for="l_open">Opens at</label><input class="in" id="l_open" value="'+esc(L.open)+'"></div><div class="field"><label for="l_close">Closes at</label><input class="in" id="l_close" value="'+esc(L.close)+'"></div></div>'+
  '<div class="grid2"><div class="field"><label for="l_phone">Phone for students</label><input class="in num" id="l_phone" inputmode="numeric" value="'+esc(L.phone)+'"></div><div class="field"><label for="l_upi">UPI ID for fees</label><input class="in" id="l_upi" value="'+esc(L.upi)+'"><span class="hint">Added to WhatsApp fee reminders.</span></div></div>'+
  '<div class="field"><span class="flabel">Facilities</span><div class="chips">'+FACS.map(function(f){return '<label class="check"><input type="checkbox" data-fac="'+esc(f)+'"'+(L.facilities.indexOf(f)>=0?" checked":"")+'>'+esc(f)+'</label>'}).join("")+'</div></div>'+
  '<div class="field"><label for="l_desc">About your library</label><textarea class="in" id="l_desc">'+esc(L.desc)+'</textarea></div>'+
  '</section>'+
  '<div style="display:flex;flex-direction:column;gap:16px;min-width:0">'+
  plansBox+
  '<section class="card sec"><div class="sech"><h3>Halls and seats</h3><button class="btn ghost sm" data-act="newHall">'+I.plus+'Add hall</button></div>'+
  L.halls.map(function(h){var n=seatsOf(h).length;return '<div class="li"><span class="av" style="background:var(--brand-soft);color:var(--brand-ink)">'+I.seats.replace('<svg','<svg width="17" height="17"')+'</span><div class="who"><b>'+esc(h.name)+'</b><span>'+(h.ac?"AC":"Non-AC")+' · '+h.rows.length+' rows · '+n+' seats</span></div><button class="btn ghost sm" data-act="editHall" data-v="'+h.id+'">'+I.edit+'Edit layout</button></div>'}).join("")+'</section>'+
  '<section class="card panel"><h3>Reset Data</h3><p class="muted small" style="margin-top:4px">Restore sample libraries, students and requests.</p><button class="btn danger" style="margin-top:10px" data-act="resetAsk">Reset sample data</button></section></div></div>';
}

/* builder */
function startBuilder(hid){
  var L=own(),h=hid?hallOf(L,hid):null;
  ui.builder=h?{id:h.id,name:h.name,ac:h.ac,rows:h.rows.map(function(r){return {id:r.id,n:r.n,aisle:r.aisle,dir:r.dir||"N",dirs:Object.assign({},r.dirs||{})}})}:{id:null,name:"Hall "+(L.halls.length+1),ac:false,rows:[{id:uid(),n:10,aisle:5,dir:"N",dirs:{}},{id:uid(),n:10,aisle:5,dir:"N",dirs:{}},{id:uid(),n:10,aisle:5,dir:"N",dirs:{}}]};
  ui.page="builder";render();window.scrollTo(0,0);
}
function lockedMax(rowId){
  var b=ui.builder;if(!b.id)return 0;var m=0;
  active().forEach(function(s){if(s.hall===b.id&&s.seat.indexOf(rowId+":")===0){var i=+s.seat.split(":")[1];if(i>m)m=i}});
  return m;
}

function pBuilder(){
  var b=ui.builder,L=own();
  if(!b){ui.page="library";return pLibrary()}
  var total=b.rows.reduce(function(a,r){return a+r.n},0);
  var preview={id:b.id||"preview",name:b.name,ac:b.ac,rows:b.rows};
  return '<button class="back" data-act="page" data-v="library">'+I.back+'My library</button>'+
  phead(b.id?"Edit layout":"New hall",total+" seats in "+b.rows.length+" rows",'<div style="display:flex;gap:8px">'+(b.id&&L.halls.length>1?'<button class="btn danger" data-act="delHall">'+I.trash+'Delete hall</button>':'')+'<button class="btn" data-act="saveHall">'+I.check+'Save layout</button></div>')+
  '<div class="builder-grid" style="margin-top:0"><div style="display:flex;flex-direction:column;gap:14px;min-width:0">'+
  '<section class="card panel"><div class="grid2"><div class="field"><label for="b_name">Hall name</label><input class="in" id="b_name" value="'+esc(b.name)+'"></div><div class="field"><span class="flabel">Cooling</span><label class="check" style="align-self:flex-start"><input type="checkbox" id="b_ac"'+(b.ac?" checked":"")+'> AC hall</label></div></div></section>'+
  '<section class="card sec"><div class="sech"><h3>Rows &amp; Seat Direction</h3><button class="btn ghost sm" data-act="addRow">'+I.plus+'Add row</button></div>'+
  b.rows.map(function(r,i){var lm=lockedMax(r.id);var opts='<option value="0">No gap</option>';for(var k=1;k<r.n;k++)opts+='<option value="'+k+'"'+(r.aisle===k?" selected":"")+'>Gap after seat '+k+'</option>';
    var rDir = r.dir || "N";
    var dirOpts = DIR_ORDER.map(function(dk){return '<option value="'+dk+'"'+(rDir===dk?" selected":"")+'>'+DIR_META[dk].arrow+' '+DIR_META[dk].short.replace(/\s*[↑→↓←]$/,'')+'</option>'}).join("");
    return '<div class="brow"><span class="rl">R'+(i+1)+'</span><div class="ctl"><span class="step"><button data-act="rowN" data-i="'+i+'" data-d="-1" aria-label="Fewer seats in row '+(i+1)+'">−</button><span class="num">'+r.n+'</span><button data-act="rowN" data-i="'+i+'" data-d="1" aria-label="More seats in row '+(i+1)+'">+</button></span><select data-row-aisle="'+i+'" aria-label="Walking gap in row '+(i+1)+'">'+opts+'</select><select data-row-dir="'+i+'" aria-label="Row '+(i+1)+' seat facing direction" title="Row facing direction">'+dirOpts+'</select>'+(lm?'<span class="faint small">'+lm+' in use</span>':'')+'</div>'+
    '<div class="mv"><button data-act="rowMv" data-i="'+i+'" data-d="-1"'+(i===0?" disabled":"")+' aria-label="Move row up">'+I.up+'</button><button data-act="rowMv" data-i="'+i+'" data-d="1"'+(i===b.rows.length-1?" disabled":"")+' aria-label="Move row down">'+I.down+'</button><button data-act="rowDel" data-i="'+i+'" aria-label="Delete row">'+I.trash+'</button></div></div>'}).join("")+'</section></div>'+
  '<section class="card mapcard" style="position:sticky;top:76px"><div class="maphead"><b>Preview</b><span class="muted small">Tap any seat to rotate direction (↑ → ↓ ←)</span></div><div class="front">Entrance · Front</div>'+builderPreview(preview)+'</section></div>';
}

function builderPreview(h){
  var maxUnits=1;h.rows.forEach(function(r){var u=r.n+(r.aisle&&r.aisle<r.n?.7:0);if(u>maxUnits)maxUnits=u});
  return '<div class="map" data-units="'+maxUnits+'"><div class="rows">'+h.rows.map(function(row,ri){var c="";for(var i=1;i<=row.n;i++){var dir=seatDir(row,i);c+='<button type="button" class="seat free builder-seat" data-act="rotBuilderSeat" data-ri="'+ri+'" data-col="'+i+'" title="R'+(ri+1)+'-'+i+' facing '+DIR_META[dir].label+' (tap to rotate)"><span class="snum">'+i+'</span><span class="sdir d-'+dir+'" aria-hidden="true">'+DIR_META[dir].tri+'</span></button>';if(row.aisle&&i===row.aisle&&i<row.n)c+='<span class="aisle"></span>'}return '<div class="row"><span class="rl">R'+(ri+1)+'</span>'+c+'</div>'}).join("")+'</div></div>';
}

/* ---------- Sheets & Modals ---------- */
function openSheet(s){ui.sheet=s;renderSheet()}
function closeSheet(){ui.sheet=null;renderSheet()}

function renderSheet(){
  if(!ui.sheet){
    $layer.innerHTML="";
    $layer.style.display="none";
    try { document.body.style.overflow = ""; } catch(e){}
    return;
  }
  var s=ui.sheet;
  var inner=({
    seat:shSeat,
    student:shStudent,
    pay:shPay,
    form:shForm,
    approve:shApprove,
    myReqs:shMyReqs,
    reset:shReset,
    plan:shPlan,
    delPayment:shDelPayment,
    delStudent:shDelStudent,
    markLeft:shMarkLeft
  })[s.t](s);
  if(!inner){closeSheet();return}
  $layer.style.display="flex";
  try { document.body.style.overflow = "hidden"; } catch(e){}
  $layer.innerHTML='<div class="backdrop" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="'+esc(inner.title)+'"><div class="sh"><h3>'+inner.title+'</h3><button class="iconbtn" data-act="closeSheet" aria-label="Close">'+I.x+'</button></div><div class="sb">'+inner.body+'</div></div>';
}

function stuById(id){return S.students.filter(function(x){return x.id===id})[0]}

function shSeat(s){
  var L=own(),h=hallOf(L,s.h);if(!h)return null;
  var label=shortSeat(L,s.h,s.s);
  var dirInfo=seatDirMeta(h,s.s);
  var o=occ(L,s.h,s.s);
  var rows = o.map(function(item){
    var st = item.st;
    if(!st) return '';
    var stt = statusOf(st);
    var timeInfo = getStudentTime(st, L);
    return '<div class="li" style="padding-inline:0">' +
      avatar(st) +
      '<div class="who"><b>'+esc(st.name)+'</b><span>'+esc(timeInfo.text)+' · <span class="pill '+stt.c+'">'+esc(stt.t)+'</span></span></div>' +
      '<button class="btn ghost sm" data-act="student" data-v="'+st.id+'">Open</button>' +
    '</div>';
  }).join("");

  var dirPicker = '<div class="dir-picker-box">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<span class="flabel" style="margin:0">Seat Facing Direction</span>' +
      '<span class="pill brand" style="font-size:11px">'+esc(dirInfo.label)+'</span>' +
    '</div>' +
    '<div class="dir-pills">' +
      DIR_ORDER.map(function(dk){
        var dm = DIR_META[dk];
        return '<button type="button" class="chip" data-act="setSeatDir" data-h="'+esc(s.h)+'" data-s="'+esc(s.s)+'" data-v="'+dk+'" aria-pressed="'+(dirInfo.code===dk)+'">'+dm.arrow+' '+dm.short.replace(/\s*[↑→↓←]$/,'')+'</button>';
      }).join("") +
    '</div>' +
  '</div>';

  return {
    title: "Seat " + esc(label) + ' <span class="muted small">' + esc(h.name) + '</span>',
    body: '<div>' + (rows || '<p class="muted small" style="margin-bottom:12px">This desk is currently free.</p>') +
      dirPicker +
      '<div style="margin-top:14px;border-top:1px solid var(--line2);padding-top:12px;display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn" style="flex:1" data-act="assign" data-h="'+s.h+'" data-s="'+s.s+'">'+I.plus+'Assign Monthly</button>' +
        '<button class="btn soft" style="flex:1" data-act="assignDay" data-h="'+s.h+'" data-s="'+s.s+'">⚡ 1-Day Pass</button>' +
      '</div>' +
    '</div>'
  };
}

function shStudent(s){
  var st=stuById(s.id);if(!st)return null;
  var L=own(),stt=statusOf(st),pend=pending(st);
  var timeInfo = getStudentTime(st, L);
  var isDayPass = st.bookingType === "single_day";

  var body='<div style="display:flex;gap:12px;align-items:center">'+avatar(st).replace('class="av','style="width:48px;height:48px;font-size:15px" class="av')+'<div style="min-width:0"><b style="font-size:16px">'+esc(st.name)+'</b><div><span class="pill '+stt.c+'">'+esc(stt.t)+'</span>'+(isDayPass?' <span class="pill neutral" style="font-size:11px">⚡ Single Day</span>':'')+'</div></div></div>'+
  (st.status!=="left"&&pend?'<div class="box" style="border-color:#F5C7C8;background:var(--red-soft);margin-top:10px"><div style="display:flex;justify-content:space-between;align-items:center"><span><span class="label" style="color:#B42318">'+(st.partBalance>0?"Balance Pending":"Fee Due")+'</span><div class="amt num" style="font-size:20px">'+rs(pend)+'</div></span><span class="muted small">'+(st.balanceDue?"Promised by "+fmt(st.balanceDue):"Due "+fmt(st.paidUntil))+'</span></div></div>':'')+
  '<dl class="kv" style="margin-top:12px"><dt>Seat</dt><dd>'+esc(seatLabel(L,st.hall,st.seat))+'</dd><dt>Timing</dt><dd>'+esc(timeInfo.text)+'</dd><dt>'+(isDayPass?'Day pass fee':'Monthly fee')+'</dt><dd class="num">'+rs(st.fee)+'</dd><dt>'+(isDayPass?'Pass date':'Paid till')+'</dt><dd>'+esc(fmt(st.paidUntil))+'</dd><dt>Joined</dt><dd>'+esc(fmt(st.joined))+'</dd><dt>Preparing for</dt><dd>'+esc(st.exam)+'</dd><dt>Mobile</dt><dd class="num" style="user-select:all">'+esc(phoneNice(st.phone))+'</dd>'+(st.parent?'<dt>Parent</dt><dd class="num" style="user-select:all">'+esc(phoneNice(st.parent))+'</dd>':'')+'</dl>';

  if(st.status!=="left"){
    body+='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" data-act="pay" data-v="'+st.id+'">'+I.check+'Mark fee paid</button>'+remindBtn(st,"Remind student")+(st.parent?'<a class="btn wa" href="'+esc(waLink(st.parent,reminderText(st,true)))+'" target="_blank" rel="noopener">'+I.wa+'Remind parent</a>':'')+'</div>'+
    '<details class="box" style="margin-top:12px"><summary class="small" style="cursor:pointer;font-weight:700">Preview reminder message</summary><p class="msg" style="margin-top:8px">'+esc(reminderText(st,false))+'</p><button class="btn ghost sm" style="margin-top:8px" data-act="copyMsg" data-v="'+st.id+'">Copy message</button></details>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line2);padding-top:14px;margin-top:12px"><button class="btn ghost" data-act="editStudent" data-v="'+st.id+'">'+I.edit+'Edit details</button><button class="btn danger ghost" data-act="leftAsk" data-v="'+st.id+'">Mark as left</button><button class="btn danger ghost" data-act="delStudentAsk" data-v="'+st.id+'" style="margin-left:auto">'+I.trash+'Delete</button></div>'+
    (s.confirmLeft?'<div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:14px;padding:16px;margin-top:14px;box-shadow:0 2px 8px rgba(217,119,6,0.06)"><div style="display:flex;gap:10px;align-items:flex-start"><span style="font-size:20px;line-height:1">🚪</span><div><b style="font-size:14px;color:#92400E">Mark '+esc(st.name.split(" ")[0])+' as left?</b><p class="small" style="color:#B45309;margin-top:4px;line-height:1.45">The seat becomes free immediately. Record stays safely preserved in Students → Left.</p></div></div><div style="display:flex;gap:8px;margin-top:14px"><button class="btn" style="background:#D97706;color:#fff;border:0;font-size:13px;padding:8px 14px;border-radius:9px;font-weight:700;cursor:pointer" data-act="leftYes" data-v="'+st.id+'">Yes, mark as left</button><button class="btn ghost sm" style="border-radius:9px" data-act="student" data-v="'+st.id+'">Cancel</button></div></div>':'')+
    (s.confirmDel?'<div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:14px;padding:16px;margin-top:14px;box-shadow:0 2px 8px rgba(220,38,38,0.06)"><div style="display:flex;gap:10px;align-items:flex-start"><span style="font-size:20px;line-height:1">⚠️</span><div><b style="font-size:14px;color:#991B1B">Permanently delete '+esc(st.name)+'?</b><p class="small" style="color:#B91C1C;margin-top:4px;line-height:1.45">Entered by mistake? This will completely erase this student record, wipe payment records, and immediately free desk <b>'+esc(seatLabel(L,st.hall,st.seat))+'</b>.</p></div></div><div style="display:flex;gap:8px;margin-top:14px"><button class="btn danger sm" style="padding:8px 14px;font-size:13px;border-radius:9px;font-weight:700;cursor:pointer" data-act="delStudentYes" data-v="'+st.id+'">'+I.trash+'Yes, permanently delete</button><button class="btn ghost sm" style="border-radius:9px" data-act="student" data-v="'+st.id+'">Cancel</button></div></div>':'');
  } else {
    body+='<p class="muted small" style="margin-top:12px">Left on '+esc(fmt(st.leftOn||today()))+'.</p><div style="display:flex;gap:8px"><button class="btn soft" data-act="rejoin" data-v="'+st.id+'">Add back as student</button><button class="btn danger ghost" data-act="delStudentAsk" data-v="'+st.id+'" style="margin-left:auto">'+I.trash+'Delete</button></div>'+
    (s.confirmDel?'<div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:14px;padding:16px;margin-top:14px;box-shadow:0 2px 8px rgba(220,38,38,0.06)"><div style="display:flex;gap:10px;align-items:flex-start"><span style="font-size:20px;line-height:1">⚠️</span><div><b style="font-size:14px;color:#991B1B">Permanently delete this record?</b><p class="small" style="color:#B91C1C;margin-top:4px;line-height:1.45">This will completely erase this student and all past payment history.</p></div></div><div style="display:flex;gap:8px;margin-top:14px"><button class="btn danger sm" style="padding:8px 14px;font-size:13px;border-radius:9px;font-weight:700;cursor:pointer" data-act="delStudentYes" data-v="'+st.id+'">'+I.trash+'Yes, permanently delete</button><button class="btn ghost sm" style="border-radius:9px" data-act="student" data-v="'+st.id+'">Cancel</button></div></div>':'');
  }
  return {title:"Student details",body:body};
}

function shPay(s){
  var st=stuById(s.id);if(!st)return null;
  var L=own();
  var m=s.months||1,mode=s.mode||"UPI";
  var plans=ensurePlans(L);
  var plan=plans.find(function(p){ return p.id === st.planId; });

  var feePerMonth = st.fee || 700;
  var targetFee = feePerMonth * m;
  if(m === 3 && plan && plan.threeMonthPrice) targetFee = plan.threeMonthPrice;
  if(m === 6 && plan && plan.sixMonthPrice) targetFee = plan.sixMonthPrice;

  var isPayingBalance = (st.partBalance && st.partBalance > 0);
  var defaultAmt = isPayingBalance ? st.partBalance : targetFee;
  var amt = (s.customAmt !== undefined) ? s.customAmt : defaultAmt;

  var from = daysLeft(st) < 0 ? st.paidUntil : st.paidUntil;
  var until = addMonths(from, m);

  var isPart = amt < (isPayingBalance ? st.partBalance : targetFee);
  var balanceLeft = isPart ? ((isPayingBalance ? st.partBalance : targetFee) - amt) : 0;

  var body = '<p><b>' + esc(st.name) + '</b> · ' + rs(st.fee) + '/month' + (plan ? ' (' + esc(plan.name) + ')' : '') + '</p>';

  if (isPayingBalance) {
    body += '<div class="box" style="background:#FFFBEB;border:1px solid #FDE68A;padding:10px;border-radius:10px;margin-bottom:10px">' +
      '<div style="font-size:13px;color:#92400E;font-weight:700">Paying pending balance of: ' + rs(st.partBalance) + '</div>' +
      (st.balanceDue ? '<div style="font-size:11.5px;color:#B45309">Promised by ' + fmt(st.balanceDue) + '</div>' : '') +
    '</div>';
  }

  body += '<div class="field"><span class="flabel">Months to apply</span><div class="optrow">' +
    [1, 2, 3, 6].map(function(n) {
      var label = n + (n > 1 ? " months" : " month");
      if (n === 3 && plan && plan.threeMonthPrice) label += " (" + rs(plan.threeMonthPrice) + ")";
      if (n === 6 && plan && plan.sixMonthPrice) label += " (" + rs(plan.sixMonthPrice) + ")";
      return '<button class="chip" data-act="payM" data-v="' + n + '" aria-pressed="' + (m === n) + '">' + label + '</button>';
    }).join("") + '</div></div>';

  body += '<div class="grid2">' +
    '<div class="field"><label for="p_amt">Amount collected ₹</label><input class="in num" id="p_amt" inputmode="numeric" value="' + amt + '"></div>' +
    '<div class="field"><span class="flabel">Mode</span><div class="optrow" style="margin-top:4px">' +
      ["UPI", "Cash"].map(function(x) {
        return '<button class="chip" data-act="payMode" data-v="' + x + '" aria-pressed="' + (mode === x) + '">' + x + '</button>';
      }).join("") +
    '</div></div>' +
  '</div>';

  if (isPart) {
    body += '<div class="box" style="background:#FEF3C7;border:1px solid #FDE68A;padding:10px;border-radius:10px;color:#92400E;font-size:12px;margin-top:8px">' +
      '<b>Part payment:</b> Collecting ' + rs(amt) + '. Remaining <b>' + rs(balanceLeft) + '</b> will stay pending.' +
    '</div>' +
    '<div class="field" style="margin-top:10px">' +
      '<label for="p_promise">Promise date to pay rest (optional)</label>' +
      '<input class="in" type="date" id="p_promise" value="' + esc(s.promiseDate || '') + '">' +
    '</div>' +
    '<label class="check" style="font-size:12px;margin-top:8px"><input type="checkbox" id="p_advance" ' + (s.advancePaidUntil ? 'checked' : '') + '> Move paid-till date forward on part payment</label>';
  } else {
    body += '<div class="box" style="margin-top:8px"><dl class="kv"><dt>Amount</dt><dd class="num" style="font-size:18px">' + rs(amt) + '</dd><dt>Paid till</dt><dd>' + esc(fmt(from)) + ' → ' + esc(fmt(until)) + '</dd></dl></div>';
  }

  body += '<button class="btn block" style="margin-top:14px" data-act="payYes" data-v="' + st.id + '">' + I.check + 'Save payment of ' + rs(amt) + '</button>';

  return { title: "Mark fee paid", body: body };
}

function shDelPayment(s){
  var p = S.payments.find(function(x){ return String(x.id) === String(s.id); });
  if (!p) return null;
  var st = stuById(p.sid);
  var stName = st ? st.name : "Student";
  return {
    title: "Delete Payment Record",
    body: '<div style="text-align:center;padding:8px 4px 4px">' +
      '<div style="width:58px;height:58px;border-radius:50%;background:#FEE2E2;color:#DC2626;display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;box-shadow:0 4px 14px rgba(220,38,38,0.15)">' +
        '<svg style="width:28px;height:28px" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>' +
      '</div>' +
      '<h3 style="font-size:18px;font-weight:800;color:var(--ink);margin:0 0 8px">Delete payment of ' + rs(p.amount) + '?</h3>' +
      '<p style="font-size:13.5px;color:var(--ink2);line-height:1.55;max-width:380px;margin:0 auto">' +
        'Recorded for <b>' + esc(stName) + '</b> on ' + esc(fmt(p.date)) + '.' +
      '</p>' +
      '<div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:12px;padding:12px 14px;margin-top:16px;font-size:12.5px;color:#991B1B;display:flex;align-items:center;gap:10px;text-align:left">' +
        '<span style="font-size:18px;flex:none">ℹ️</span>' +
        '<span>If this was entered by mistake, deleting it will revert the paid-till date and mark the fee pending again.</span>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:22px">' +
      '<button class="btn danger" style="padding:12px;font-size:14px;font-weight:700;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px" data-act="delPaymentYes" data-v="' + p.id + '">' +
        I.trash + 'Yes, delete payment' +
      '</button>' +
      '<button class="btn ghost" style="padding:11px;font-size:13.5px;font-weight:600;color:var(--ink2);border-radius:12px;cursor:pointer" data-act="closeSheet">' +
        'Cancel' +
      '</button>' +
    '</div>'
  };
}

function shDelStudent(s){
  var st = stuById(s.id);
  if(!st) return null;
  var L = own();
  var seatName = seatLabel(L, st.hall, st.seat);
  return {
    title: "Delete Student Record",
    body: '<div style="text-align:center;padding:8px 4px 4px">' +
      '<div style="width:58px;height:58px;border-radius:50%;background:#FEE2E2;color:#DC2626;display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;box-shadow:0 4px 14px rgba(220,38,38,0.15)">' +
        '<svg style="width:28px;height:28px" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>' +
      '</div>' +
      '<h3 style="font-size:18px;font-weight:800;color:var(--ink);margin:0 0 8px">Permanently delete ' + esc(st.name) + '?</h3>' +
      '<p style="font-size:13.5px;color:var(--ink2);line-height:1.55;max-width:380px;margin:0 auto">' +
        'Entered by mistake? This will completely erase this student\'s profile, wipe payment records, and immediately free desk <b>' + esc(seatName) + '</b>.' +
      '</p>' +
      '<div style="background:#FFF5F5;border:1px solid #FECACA;border-radius:12px;padding:12px 14px;margin-top:16px;font-size:12.5px;color:#991B1B;display:flex;align-items:center;gap:10px;text-align:left">' +
        '<span style="font-size:18px;flex:none">⚠️</span>' +
        '<span><b>Warning:</b> This action cannot be undone. Desk will be freed immediately.</span>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:22px">' +
      '<button class="btn danger" style="padding:12px;font-size:14px;font-weight:700;border-radius:12px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px" data-act="delStudentYes" data-v="' + st.id + '">' +
        I.trash + 'Yes, permanently delete' +
      '</button>' +
      '<button class="btn ghost" style="padding:11px;font-size:13.5px;font-weight:600;color:var(--ink2);border-radius:12px;cursor:pointer" data-act="student" data-v="' + st.id + '">' +
        'Cancel & Keep Student' +
      '</button>' +
    '</div>'
  };
}

function shMarkLeft(s){
  var st = stuById(s.id);
  if(!st) return null;
  var L = own();
  var seatName = seatLabel(L, st.hall, st.seat);
  return {
    title: "Mark Student as Left",
    body: '<div style="text-align:center;padding:8px 4px 4px">' +
      '<div style="width:58px;height:58px;border-radius:50%;background:#FEF3C7;color:#D97706;display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;box-shadow:0 4px 14px rgba(217,119,6,0.15)">' +
        '<svg style="width:28px;height:28px" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>' +
      '</div>' +
      '<h3 style="font-size:18px;font-weight:800;color:var(--ink);margin:0 0 8px">Mark ' + esc(st.name) + ' as left?</h3>' +
      '<p style="font-size:13.5px;color:var(--ink2);line-height:1.55;max-width:380px;margin:0 auto">' +
        'Their seat <b>' + esc(seatName) + '</b> will become free immediately for new students. Their profile and payment records will be safely preserved in <b>Students → Left</b>.' +
      '</p>' +
    '</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:22px">' +
      '<button class="btn" style="background:#D97706;color:#fff;border:0;padding:12px;font-size:14px;font-weight:700;border-radius:12px;box-shadow:0 4px 14px rgba(217,119,6,0.25);cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px" data-act="leftYes" data-v="' + st.id + '">' +
        'Yes, mark as left' +
      '</button>' +
      '<button class="btn ghost" style="padding:11px;font-size:13.5px;font-weight:600;color:var(--ink2);border-radius:12px;cursor:pointer" data-act="student" data-v="' + st.id + '">' +
        'Cancel & Keep Student' +
      '</button>' +
    '</div>'
  };
}

function seatOptions(shiftOrInterval, cur, exceptId, forDate){
  var L=own(),o="";
  L.halls.forEach(function(h){
    seatsOf(h).forEach(function(seat){
      var v=h.id+"|"+seat.id;
      if(seatFree(L,h.id,seat.id,shiftOrInterval,exceptId,forDate)||v===cur){
        o+='<option value="'+v+'"'+(v===cur?" selected":"")+'>'+esc((L.halls.length>1?h.name+" · ":"")+seat.label)+'</option>';
      }
    });
  });
  return o;
}

function shForm(s){
  var d=s.d,L=own(),edit=!!s.id;
  var cur=d.hall&&d.seat?d.hall+"|"+d.seat:"";
  var plans = ensurePlans(L);
  var plan = planById(L, d.planId || (plans[0]?plans[0].id:""));
  var isDayPass = d.bookingType === "single_day";

  var curInterval = (plan && plan.type === "hours")
    ? { start: d.startTime || "07:00 AM", end: addHoursToTime(d.startTime || "07:00 AM", plan.hours || 8) }
    : d.shift;

  var opts = seatOptions(curInterval, cur, s.id, (isDayPass ? (d.joined || today()) : today()));

  var endTimeCalc = (plan && plan.type === "hours")
    ? addHoursToTime(d.startTime || "07:00 AM", plan.hours || 8)
    : "";

  return {
    title: edit ? "Edit student" : (isDayPass ? "Issue Single Day Pass" : "Add student"),
    body: '<form id="stuform" style="display:flex;flex-direction:column;gap:12px" novalidate>' +
    '<div class="field"><span class="flabel">Booking Type</span>' +
      '<div class="optrow">' +
        '<button type="button" class="chip" data-act="formBookingType" data-v="monthly" aria-pressed="'+(!isDayPass)+'">📅 Monthly Plan</button>' +
        '<button type="button" class="chip" data-act="formBookingType" data-v="single_day" aria-pressed="'+isDayPass+'">⚡ Single Day Pass</button>' +
      '</div>' +
    '</div>' +
    '<div class="field"><label for="f_name">Name</label><input class="in" id="f_name" value="'+esc(d.name)+'" autocomplete="off" required></div>' +
    '<div class="grid2">' +
      '<div class="field"><label for="f_phone">Mobile</label><input class="in num" id="f_phone" inputmode="numeric" maxlength="10" value="'+esc(d.phone)+'" required></div>' +
      '<div class="field"><label for="f_parent">Parent\'s mobile <span class="faint">(optional)</span></label><input class="in num" id="f_parent" inputmode="numeric" maxlength="10" value="'+esc(d.parent)+'"></div>' +
    '</div>' +
    '<div class="field"><label for="f_plan">'+(isDayPass?'Shift / Timing':'Study Plan')+'</label>' +
      '<select class="in" id="f_plan" data-act="formPlan">' +
        plans.map(function(pl){
          return '<option value="'+pl.id+'"'+(plan && plan.id===pl.id?' selected':'')+'>'+esc(pl.name)+(isDayPass?'':' · '+rs(pl.monthlyPrice)+'/mo')+' ('+(pl.type==="hours"?pl.hours+" hrs/day":pl.time)+')</option>';
        }).join("") +
      '</select>' +
    '</div>' +
    (plan && plan.type === "hours" ?
      '<div class="grid2">' +
        '<div class="field"><label for="f_start_time">Student start time</label><input class="in" id="f_start_time" value="'+esc(d.startTime||"07:00 AM")+'" placeholder="e.g. 7:00 AM"></div>' +
        '<div class="field"><label>Calculated end time</label><div class="in" style="background:#F1F5F9;font-weight:700" id="f_end_calc">'+esc(endTimeCalc)+' ('+(plan.hours||8)+' hrs)</div></div>' +
      '</div>' : '') +
    '<div class="grid2">' +
      '<div class="field"><label for="f_seat">Seat / Desk</label><select class="in" id="f_seat">'+(opts||'<option value="">No free seat for this timing</option>')+'</select><span class="hint">Seats free for this timing are listed.</span></div>' +
      '<div class="field"><label for="f_exam">Preparing for</label><select class="in" id="f_exam">'+EXAMS.map(function(e){return '<option'+(d.exam===e?" selected":"")+'>'+e+'</option>'}).join("")+'</select></div>' +
    '</div>' +
    '<div class="grid2">' +
      '<div class="field"><label for="f_fee">'+(isDayPass?'Day pass fee ₹':'Monthly fee ₹')+'</label><input class="in num" id="f_fee" inputmode="numeric" value="'+esc(d.fee)+'"></div>' +
      '<div class="field"><label for="f_joined">'+(isDayPass?'Pass date (1 day)':'Joining date')+'</label><input class="in" type="date" id="f_joined" value="'+esc(d.joined)+'"></div>' +
    '</div>' +
    (isDayPass ?
      (!edit ? '<label class="check" style="font-weight:700"><input type="checkbox" id="f_daypaid" '+(d.dayPaid!==false?'checked':'')+'> Day pass fee collected (Cash/UPI)</label>' : '<input type="hidden" id="f_paid" value="'+esc(d.joined)+'">')
      : '<div class="field"><label for="f_paid">Fee paid till</label><input class="in" type="date" id="f_paid" value="'+esc(d.paidUntil)+'"><span class="hint">Back-dated joining will record the payment on the actual joining date.</span></div>') +
    '<p class="err" id="f_err" hidden></p>' +
    '<button class="btn block" type="submit">'+(edit?"Save changes":(isDayPass?"Issue 1-Day Pass":"Add student"))+'</button></form>'
  };
}

function newForm(shift,hall,seat,bookingType){
  var L=own(),t=today();
  var plans = ensurePlans(L);
  var defPlan = plans[0] || { id: "plan_morning", monthlyPrice: 700 };
  var bType = bookingType === "single_day" ? "single_day" : "monthly";
  return {
    name: "",
    phone: "",
    parent: "",
    exam: "RAS",
    shift: shift || "morning",
    bookingType: bType,
    planId: defPlan.id,
    startTime: "07:00 AM",
    endTime: "03:00 PM",
    hall: hall || "",
    seat: seat || "",
    fee: bType === "single_day" ? dayPassPrice(L) : (defPlan.monthlyPrice || 700),
    joined: t,
    paidUntil: bType === "single_day" ? t : addMonths(t, 1),
    dayPaid: true,
    partBalance: 0
  };
}

function shPlan(s){
  var L = own();
  var plans = ensurePlans(L);
  var edit = !!s.id;
  var pl = edit ? plans.find(function(p){ return p.id === s.id; }) : null;

  var name = pl ? pl.name : "";
  var type = pl ? (pl.type || "fixed") : (s.planType || "fixed");
  var time = pl ? (pl.time || "6:00 AM – 2:00 PM") : "6:00 AM – 2:00 PM";
  var hours = pl ? (pl.hours || 8) : 8;
  var windowLimit = pl ? (pl.window || "") : "";
  var monthly = pl ? pl.monthlyPrice : 700;
  var threeMo = pl && pl.threeMonthPrice ? pl.threeMonthPrice : "";
  var sixMo = pl && pl.sixMonthPrice ? pl.sixMonthPrice : "";
  var reserved = pl ? (pl.reservedSeat !== false) : true;

  var body = '<form id="planform" style="display:flex;flex-direction:column;gap:12px" novalidate>' +
    '<div class="field"><label for="pl_name">Plan Name</label><input class="in" id="pl_name" value="' + esc(name) + '" placeholder="e.g. Morning, 8 Hours, Night shift" required></div>' +
    '<div class="field"><span class="flabel">Plan Type</span>' +
      '<div class="optrow">' +
        '<button type="button" class="chip" data-act="planType" data-v="fixed" aria-pressed="' + (type === "fixed") + '">Fixed Timing</button>' +
        '<button type="button" class="chip" data-act="planType" data-v="hours" aria-pressed="' + (type === "hours") + '">Hours per day</button>' +
      '</div>' +
    '</div>';

  if (type === "fixed") {
    body += '<div class="field"><label for="pl_time">Timing</label><input class="in" id="pl_time" value="' + esc(time) + '" placeholder="e.g. 6:00 AM – 2:00 PM"></div>';
  } else {
    body += '<div class="grid2">' +
      '<div class="field"><label for="pl_hours">Hours per day</label><input class="in num" id="pl_hours" inputmode="numeric" value="' + hours + '" placeholder="e.g. 6, 8, 12"></div>' +
      '<div class="field"><label for="pl_window">Time constraint (optional)</label><input class="in" id="pl_window" value="' + esc(windowLimit) + '" placeholder="e.g. Only after 4 PM"></div>' +
    '</div>';
  }

  body += '<div class="grid2">' +
    '<div class="field"><label for="pl_month">Monthly Fee ₹</label><input class="in num" id="pl_month" inputmode="numeric" value="' + monthly + '" required></div>' +
    '<div class="field"><label for="pl_3mo">3-Month Fee ₹ (optional)</label><input class="in num" id="pl_3mo" inputmode="numeric" value="' + threeMo + '" placeholder="Optional discount"></div>' +
  '</div>' +
  '<div class="field"><label for="pl_6mo">6-Month Fee ₹ (optional)</label><input class="in num" id="pl_6mo" inputmode="numeric" value="' + sixMo + '" placeholder="Optional discount"></div>' +
  '<div class="field"><label class="check" style="font-weight:700"><input type="checkbox" id="pl_reserved" ' + (reserved ? 'checked' : '') + '> Reserved Seat (Dedicated desk)</label><span class="hint">Uncheck for floating unreserved desks.</span></div>' +
  '<p class="err" id="pl_err" hidden></p>' +
  '<button class="btn block" type="submit">' + (edit ? 'Update Plan' : 'Add Plan') + '</button>' +
  '</form>';

  return { title: edit ? "Edit Plan" : "Add New Plan", body: body };
}

function shApprove(s){
  var r=S.requests.filter(function(x){return x.id===s.id})[0];if(!r)return null;
  var L=own();var cur=r.hall+"|"+r.seat;
  var isDayPass = r.bookingType === "single_day";
  var targetDate = isDayPass ? (r.start || today()) : today();
  var free=seatFree(L,r.hall,r.seat,r.shift,null,targetDate);
  var opts=seatOptions(r.shift,free?cur:"",null,targetDate);
  var paid=s.paid===true;
  var feeVal = isDayPass ? (r.fee || dayPassPrice(L)) : (L.shifts&&L.shifts[r.shift]?L.shifts[r.shift].price:700);

  return {title:"Approve "+esc(r.name.split(" ")[0]),body:'<div class="box" style="background:'+(isDayPass?'#EFF6FF;border:1px solid #BFDBFE;color:#1E40AF':'#E6F6EC;border:1px solid #B7E4C7;color:#1B6B3A')+';border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px">'+
  (isDayPass ? '<b>⚡ Single Day Pass ('+esc(fmt(targetDate))+'):</b> Approving locks this seat for 1 day only.' : '<b>Instant Seat Booking:</b> Approving will immediately book and lock this seat for <b>'+esc(r.name)+'</b>.')+'</div>'+
  '<div class="field"><label for="a_seat">Seat</label><select class="in" id="a_seat">'+(opts||'<option value="">No free seat in this shift</option>')+'</select></div>'+
  '<div class="grid2"><div class="field"><label for="a_fee">'+(isDayPass?'Day pass fee ₹':'Monthly fee ₹')+'</label><input class="in num" id="a_fee" inputmode="numeric" value="'+feeVal+'"></div><div class="field"><label for="a_start">'+(isDayPass?'Pass date':'Starts')+'</label><input class="in" type="date" id="a_start" value="'+esc(r.start)+'"></div></div>'+
  '<div class="field"><span class="flabel">'+(isDayPass?'Day pass fee':'First month\'s fee')+'</span><div class="optrow"><button class="chip" data-act="apPaid" data-v="1" aria-pressed="'+paid+'">Already Collected</button><button class="chip" data-act="apPaid" data-v="0" aria-pressed="'+(!paid)+'">Not yet (Pay at counter)</button></div></div>'+
  '<p class="err" id="a_err" hidden></p><button class="btn block" data-act="approveYes" data-v="'+r.id+'" style="background:#10B981;border-color:#059669;font-weight:700">'+I.check+(isDayPass?'Approve 1-Day Pass':'Approve & Book Seat')+'</button>'};
}

function shMyReqs(){
  var list=S.myRequests.map(function(id){return S.requests.filter(function(r){return r.id===id})[0]}).filter(Boolean).reverse();
  return {title:"My seat requests",body:list.length?list.map(function(r){var L=libById(r.libId);var isDay=r.bookingType==="single_day";return '<div class="box"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>'+esc(L?L.name:"Library")+(isDay?' <span class="pill brand" style="font-size:10px">1-Day Pass</span>':'')+'</b>'+(r.status==="pending"?'<span class="pill soon">Waiting for owner</span>':r.status==="approved"?'<span class="pill ok">Seat confirmed</span>':'<span class="pill neutral">Declined</span>')+'</div><p class="muted small" style="margin-top:4px">'+esc(L?seatLabel(L,r.hall,r.seat):"")+' · '+(isDay?'for ':'from ')+esc(fmt(r.start))+'</p></div>'}).join(""):'<div class="empty">You have not requested a seat yet.</div>'};
}

function shReset(){
  return {
    title:"Reset sample data?",
    body:'<div style="text-align:center;padding:8px 4px 4px">' +
      '<div style="width:58px;height:58px;border-radius:50%;background:#FEE2E2;color:#DC2626;display:inline-flex;align-items:center;justify-content:center;margin-bottom:14px;box-shadow:0 4px 14px rgba(220,38,38,0.15)">' +
        '<svg style="width:28px;height:28px" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>' +
      '</div>' +
      '<h3 style="font-size:18px;font-weight:800;color:var(--ink);margin:0 0 8px">Reset to demo libraries?</h3>' +
      '<p style="font-size:13.5px;color:var(--ink2);line-height:1.55;max-width:380px;margin:0 auto">This will bring back the original sample libraries, students and booking requests.</p>' +
    '</div>' +
    '<div style="display:flex;flex-direction:column;gap:10px;margin-top:20px">' +
      '<button class="btn danger" style="padding:12px;font-size:14px;font-weight:700;border-radius:12px;cursor:pointer" data-act="resetYes">Yes, reset sample data</button>' +
      '<button class="btn ghost" style="padding:11px;font-size:13.5px;font-weight:600;color:var(--ink2);border-radius:12px;cursor:pointer" data-act="closeSheet">Cancel</button>' +
    '</div>'
  };
}

/* ---------- actions ---------- */
var tt;
function toast(m){
  var el=document.querySelector(".toast");
  if(!el){
    el=document.createElement("div");
    el.className="toast";
    el.setAttribute("role","status");
    document.body.appendChild(el);
  }
  el.textContent=m;
  el.hidden=false;
  clearTimeout(tt);
  tt=setTimeout(function(){el.hidden=true},2400);
}

function commit(msg){
  save();
  render();
  if(msg)toast(msg);
}

function readReqDraft(){
  var g=function(id){var e=document.getElementById(id);return e?e.value:""};
  ui.draft={name:g("r_name"),phone:g("r_phone"),parent:g("r_parent"),exam:g("r_exam"),start:g("r_start"),note:g("r_note")};
}

function readStuForm(){
  var g=function(id){var e=document.getElementById(id);return e?e.value:""};
  if(!ui.sheet||!ui.sheet.d)return;
  var d=ui.sheet.d;
  d.name=g("f_name");d.phone=g("f_phone");d.parent=g("f_parent");d.exam=g("f_exam");
  d.planId=g("f_plan");d.startTime=g("f_start_time");
  var sp=g("f_seat").split("|");d.hall=sp[0]||"";d.seat=sp[1]||"";
  d.fee=parseInt(g("f_fee").replace(/\D/g,""),10)||d.fee;
  d.joined=g("f_joined")||today();
  d.paidUntil=(d.bookingType==="single_day")?d.joined:(g("f_paid")||d.paidUntil);
  var dpChk=document.getElementById("f_daypaid");
  if(dpChk) d.dayPaid=dpChk.checked;
}

function readBuilder(){
  var g=function(id){var e=document.getElementById(id);return e?e.value:""};
  if(!ui.builder)return;
  ui.builder.name=g("b_name");
  var ac=document.getElementById("b_ac");
  if(ac)ui.builder.ac=ac.checked;
  document.querySelectorAll("[data-row-aisle]").forEach(function(sel){
    var idx=+sel.getAttribute("data-row-aisle");
    if(ui.builder.rows[idx])ui.builder.rows[idx].aisle=+sel.value;
  });
  document.querySelectorAll("[data-row-dir]").forEach(function(sel){
    var idx=+sel.getAttribute("data-row-dir");
    if(ui.builder.rows[idx])ui.builder.rows[idx].dir=sel.value;
  });
}

document.addEventListener("click",function(e){
  if(ui.libMenuOpen && !e.target.closest(".lib-switcher-wrap")){
    ui.libMenuOpen = false;
    render();
  }

  var el=e.target.closest("[data-act]");if(!el)return;
  if(el.tagName==="SELECT" || el.tagName==="OPTION") return;
  var act=el.getAttribute("data-act"),v=el.getAttribute("data-v");
  if(el.tagName==="A"){ if(act==="reminded")toast("Opening WhatsApp…");return }
  e.preventDefault();

  switch(act){
  case "toggleLibMenu":
    ui.libMenuOpen = !ui.libMenuOpen;
    render();
    break;

  case "selectOwnLib":
    S.ownerLibId = String(v);
    ui.libMenuOpen = false;
    save();
    render();
    var curL = own();
    commit("Switched to " + (curL ? curL.name.split(" ")[0] : "property"));
    break;

  case "mode":(function(){
    var user = window.__CURRENT_USER__;
    var isOwner = !!(user && (user.is_owner || user.role === 'vendor' || user.role === 'administrator'));
    if(v === "owner" && !isOwner){
      window.location.href = "/login?role=owner";
      return;
    }
    ui.mode=v;
    try { sessionStorage.setItem("cwl_user_mode", v); } catch(err){}
    closeSheet();
    render();
    window.scrollTo(0,0);
  })();break;

  case "goHome":
    if(ui.mode==="student"){ui.view="list";ui.sent=null}else ui.page="dash";
    closeSheet();render();window.scrollTo(0,0);break;

  case "acOnly":ui.acOnly=!ui.acOnly;render();break;
  case "openLib":ui.view="detail";ui.libId=v;ui.pubHall=null;ui.pubSeat=null;ui.pubDuration="monthly";ui.pubDate=today();ui.sent=null;render();window.scrollTo(0,0);break;
  case "backList":ui.view="list";ui.sent=null;render();window.scrollTo(0,0);break;
  case "pubHall":readReqDraft();ui.pubHall=v;render();break;
  case "pubShift":readReqDraft();ui.pubShift=v;render();break;
  case "pubDuration":
    readReqDraft();
    ui.pubDuration = (v === "single_day") ? "single_day" : "monthly";
    if (!ui.pubDate) ui.pubDate = today();
    if (ui.pubSeat) {
      var curLib = libById(ui.pubSeat.lib);
      var checkDate = ui.pubDuration === "single_day" ? ui.pubDate : today();
      if (curLib && !seatFree(curLib, ui.pubSeat.h, ui.pubSeat.s, ui.pubShift, null, checkDate)) {
        ui.pubSeat = null;
      }
    }
    render();
    break;
  case "pickSeat":(function(){
    readReqDraft();
    var sVal = el.getAttribute("data-s");
    var hVal = el.getAttribute("data-h");
    if (!sVal || (ui.pubSeat && ui.pubSeat.s === sVal && ui.pubSeat.h === hVal)) {
      ui.pubSeat = null;
      render();
    } else {
      ui.pubSeat = { lib: ui.libId, h: hVal, s: sVal };
      ui.sent = null;
      render();
      var p = document.getElementById("reqpanel");
      if (p && window.innerWidth <= 980) p.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  })();break;
  case "cancelSeat":
    ui.pubSeat = null;
    render();
    var m = document.querySelector(".mapcard");
    if (m && window.innerWidth <= 980) m.scrollIntoView({ behavior: "smooth", block: "center" });
    break;

  case "slideMap":(function(){
    var dir = el.getAttribute("data-dir") || v;
    var card = el.closest(".mapcard") || el.parentElement.closest(".mapcard");
    var m = card ? card.querySelector(".map") : document.querySelector(".map");
    if (!m) return;
    var max = m.scrollWidth - m.clientWidth;
    if (dir === "left") {
      m.scrollTo({ left: 0, behavior: "smooth" });
      ui.mapScrollLeft = 0;
    } else {
      m.scrollTo({ left: max, behavior: "smooth" });
      ui.mapScrollLeft = max;
    }
    setTimeout(function(){ updateMapSlider(m); }, 250);
  })();break;
  case "newReq":ui.sent=null;ui.pubSeat=null;render();break;
  case "myReqs":openSheet({t:"myReqs"});break;
  case "closeSheet":closeSheet();break;
  case "page":ui.page=v;closeSheet();render();window.scrollTo(0,0);break;
  case "hall":ui.hall=v;render();break;

  case "quickTime":
    ui.selectedHour = +v;
    render();
    break;

  case "ownSeat":openSheet({t:"seat",h:el.getAttribute("data-h"),s:el.getAttribute("data-s")});break;
  case "student":openSheet({t:"student",id:v});break;

  case "pay":openSheet({t:"pay",id:v,months:1,mode:"UPI"});break;
  case "payM":
    ui.sheet.months=+v;
    delete ui.sheet.customAmt;
    renderSheet();
    break;
  case "payMode":ui.sheet.mode=v;renderSheet();break;

  case "payYes":(function(){
    var st=stuById(v);if(!st)return;
    var L=own();
    var m=ui.sheet.months||1;
    var mode=ui.sheet.mode||"UPI";
    var plans=ensurePlans(L);
    var plan=plans.find(function(p){ return p.id === st.planId; });

    var normalFee = st.fee || 700;
    var targetFee = normalFee * m;
    if(m === 3 && plan && plan.threeMonthPrice) targetFee = plan.threeMonthPrice;
    if(m === 6 && plan && plan.sixMonthPrice) targetFee = plan.sixMonthPrice;

    var isPayingBalance = (st.partBalance && st.partBalance > 0);
    var amtInput = document.getElementById("p_amt");
    var amt = amtInput ? (parseInt(amtInput.value.replace(/\D/g,""),10)||0) : targetFee;

    var promiseInput = document.getElementById("p_promise");
    var promiseDate = promiseInput ? promiseInput.value : "";

    var advanceCheck = document.getElementById("p_advance");
    var advancePaidUntil = advanceCheck ? advanceCheck.checked : false;

    var isPart = amt < (isPayingBalance ? st.partBalance : targetFee);
    var balRemaining = isPart ? ((isPayingBalance ? st.partBalance : targetFee) - amt) : 0;

    if (isPart) {
      st.partBalance = balRemaining;
      st.balanceDue = promiseDate || null;
      if (advancePaidUntil) {
        st.paidUntil = addMonths(st.paidUntil, m);
      }
      S.payments.push({
        id: uid(),
        sid: st.id,
        amount: amt,
        months: m,
        mode: mode,
        date: today(),
        type: "part",
        balance: balRemaining
      });
      syncBackend("save_payment", {
        sid: st.id,
        months: m,
        mode: mode,
        amount: amt,
        is_part: true,
        balance: balRemaining,
        promise_date: promiseDate,
        advance_paid_until: advancePaidUntil
      });
      closeSheet();
      commit("Part payment of " + rs(amt) + " recorded. " + rs(balRemaining) + " pending.");
    } else {
      st.partBalance = 0;
      st.balanceDue = null;
      st.paidUntil = addMonths(st.paidUntil, m);
      S.payments.push({
        id: uid(),
        sid: st.id,
        amount: amt,
        months: m,
        mode: mode,
        date: today(),
        type: isPayingBalance ? "balance" : "full",
        balance: 0
      });
      syncBackend("save_payment", {
        sid: st.id,
        months: m,
        mode: mode,
        amount: amt,
        is_paying_balance: isPayingBalance
      });
      closeSheet();
      commit(rs(amt) + " recorded for " + st.name.split(" ")[0] + ". Paid till " + fmt(st.paidUntil) + ".");
    }
  })();break;

  case "delPaymentAsk":
    openSheet({t:"delPayment", id:v});
    break;

  case "delPaymentYes":(function(){
    var pId = v;
    var p = S.payments.find(function(x){ return String(x.id) === String(pId); });
    if(p){
      var st = stuById(p.sid);
      if(st){
        if(p.type === "part"){
          st.partBalance = 0;
          st.balanceDue = null;
        } else {
          var m = p.months || 1;
          st.paidUntil = addMonths(st.paidUntil, -m);
        }
      }
      S.payments = S.payments.filter(function(x){ return String(x.id) !== String(pId); });
      syncBackend("delete_payment", {id: pId});
      closeSheet();
      commit("Payment deleted");
    }
  })();break;

  case "copyMsg":(function(){
    var st=stuById(v),txt=reminderText(st,false);
    try{
      navigator.clipboard.writeText(txt).then(function(){toast("Message copied")},function(){toast("Select message and copy")});
    }catch(err){toast("Select message and copy");}
  })();break;

  case "addStudent":openSheet({t:"form",d:newForm()});break;
  case "assign":openSheet({t:"form",d:newForm("morning",el.getAttribute("data-h"),el.getAttribute("data-s"),"monthly")});break;
  case "assignDay":openSheet({t:"form",d:newForm("morning",el.getAttribute("data-h"),el.getAttribute("data-s"),"single_day")});break;
  case "formBookingType":(function(){
    readStuForm();
    if(!ui.sheet || !ui.sheet.d) return;
    var L = own();
    var d = ui.sheet.d;
    d.bookingType = (v === "single_day") ? "single_day" : "monthly";
    if(d.bookingType === "single_day"){
      d.fee = dayPassPrice(L);
      d.paidUntil = d.joined || today();
    } else {
      var pl = planById(L, d.planId);
      d.fee = (pl && pl.monthlyPrice) || 700;
      d.paidUntil = addMonths(d.joined || today(), 1);
    }
    renderSheet();
  })();break;
  case "setSeatDir":(function(){
    var L = own();
    var hId = el.getAttribute("data-h");
    var sId = el.getAttribute("data-s");
    var newDir = DIR_META[v] ? v : "N";
    var h = hallOf(L, hId);
    if(h && sId && sId.indexOf(":") > 0){
      var sp = sId.split(":");
      var rid = sp[0], col = sp[1];
      h.rows.forEach(function(r){
        if(String(r.id) === String(rid)){
          r.dirs = r.dirs || {};
          if(newDir === (r.dir || "N")) delete r.dirs[col];
          else r.dirs[col] = newDir;
        }
      });
      syncBackend("save_seat_direction", { property_id: L.id, hall: hId, seat: sId, direction: newDir });
      save();
      render();
      renderSheet();
      toast("Seat " + shortSeat(L, hId, sId) + " facing " + DIR_META[newDir].short);
    }
  })();break;
  case "editStudent":(function(){
    var st=stuById(v);
    openSheet({
      t:"form",
      id:st.id,
      d:{
        name:st.name,phone:st.phone,parent:st.parent,exam:st.exam,shift:st.shift,
        bookingType:st.bookingType||"monthly",
        planId:st.planId,startTime:st.startTime,endTime:st.endTime,
        hall:st.hall,seat:st.seat,fee:st.fee,joined:st.joined,paidUntil:st.paidUntil
      }
    });
  })();break;

  case "leftAsk":
    openSheet({t:"markLeft",id:v});
    break;
  case "leftYes":(function(){
    var st=stuById(v);st.status="left";st.leftOn=today();
    syncBackend("vacate_student", {id:st.id});
    closeSheet();
    commit(st.name.split(" ")[0]+" marked as left. Seat is free.");
  })();break;

  case "delStudentAsk":
    openSheet({t:"delStudent",id:v});
    break;

  case "delStudentYes":(function(){
    var stId = v;
    var st = stuById(stId);
    var name = st ? st.name : "Student";
    S.students = S.students.filter(function(x){ return String(x.id) !== String(stId); });
    S.payments = S.payments.filter(function(x){ return String(x.sid) !== String(stId); });
    syncBackend("delete_student", {id: stId});
    closeSheet();
    commit(name + " permanently deleted.");
  })();break;

  case "rejoin":(function(){
    var st=stuById(v);
    openSheet({t:"form",d:Object.assign(newForm(st.shift),{name:st.name,phone:st.phone,parent:st.parent,exam:st.exam}),rejoin:st.id});
  })();break;

  case "stuF":ui.stuF=v;render();break;
  case "reqF":ui.reqF=v;render();break;

  case "approve":openSheet({t:"approve",id:v,paid:true});break;
  case "apPaid":ui.sheet.paid=v==="1";renderSheet();break;
  case "approveYes":approveReq(v);break;
  case "reject":(function(){
    var r=S.requests.filter(function(x){return x.id===v})[0];
    if(r)r.status="rejected";
    syncBackend("reject_booking", {id:v});
    commit("Request declined");
  })();break;

  case "applyPlanTemplate":(function(){
    var L = own();
    var t = v; // shifts, hours, both
    var newPlans = [];
    if (t === "shifts" || t === "both") {
      newPlans.push({ id: "plan_morning", name: "Morning", type: "fixed", time: "6:00 AM – 2:00 PM", monthlyPrice: 700, threeMonthPrice: 1950, reservedSeat: true });
      newPlans.push({ id: "plan_evening", name: "Evening", type: "fixed", time: "2:00 PM – 10:00 PM", monthlyPrice: 700, threeMonthPrice: 1950, reservedSeat: true });
      newPlans.push({ id: "plan_full", name: "Full day", type: "fixed", time: "6:00 AM – 10:00 PM", monthlyPrice: 1200, threeMonthPrice: 3300, reservedSeat: true });
      newPlans.push({ id: "plan_night", name: "Night shift", type: "fixed", time: "10:00 PM – 6:00 AM", monthlyPrice: 600, threeMonthPrice: 1650, reservedSeat: true });
    }
    if (t === "hours" || t === "both") {
      newPlans.push({ id: "plan_6h", name: "6 Hours/day", type: "hours", hours: 6, monthlyPrice: 600, threeMonthPrice: 1650, reservedSeat: true });
      newPlans.push({ id: "plan_8h", name: "8 Hours/day", type: "hours", hours: 8, monthlyPrice: 800, threeMonthPrice: 2200, reservedSeat: true });
      newPlans.push({ id: "plan_12h", name: "12 Hours/day", type: "hours", hours: 12, monthlyPrice: 1100, threeMonthPrice: 3000, reservedSeat: true });
      newPlans.push({ id: "plan_24h", name: "24 Hours unlimited", type: "hours", hours: 24, monthlyPrice: 1500, threeMonthPrice: 4200, reservedSeat: true });
    }
    L.plans = newPlans;
    syncBackend("save_library", L);
    commit("Plans template applied");
  })();break;

  case "addPlan":
    openSheet({t:"plan", planType:"fixed"});
    break;

  case "editPlan":
    openSheet({t:"plan", id:v});
    break;

  case "delPlan":(function(){
    var L = own();
    if(confirm("Delete this study plan?")){
      L.plans = ensurePlans(L).filter(function(p){ return p.id !== v; });
      syncBackend("save_library", L);
      commit("Plan deleted");
    }
  })();break;

  case "planType":
    ui.sheet.planType = v;
    renderSheet();
    break;

  case "saveLib":saveLib();break;
  case "addNewLib":ui.libMenuOpen=false;openNewLibModal();break;
  case "deleteLib":(function(){
    var my=ownLibs(), L=own();
    if(!L||my.length<=1){toast("You must have at least one library");return}
    if(confirm("Are you sure you want to delete '"+L.name+"'? All associated halls, seats and records will be deleted.")){
      syncBackend("delete_library",{id:L.id});
      commit("Deleting library...");
    }
  })();break;

  case "newHall":startBuilder(null);break;
  case "editHall":startBuilder(v);break;
  case "addRow":readBuilder();var b=ui.builder,last=b.rows[b.rows.length-1];b.rows.push({id:uid(),n:last?last.n:10,aisle:last?last.aisle:0,dir:last?(last.dir||"N"):"N",dirs:{}});render();break;
  case "rotBuilderSeat":(function(){
    readBuilder();
    var ri=+el.getAttribute("data-ri"), col=el.getAttribute("data-col");
    var row=ui.builder && ui.builder.rows[ri];
    if(!row) return;
    var cur=seatDir(row,col);
    var next=DIR_ORDER[(DIR_ORDER.indexOf(cur)+1)%DIR_ORDER.length];
    row.dirs=row.dirs||{};
    if(next===(row.dir||"N")) delete row.dirs[String(col)];
    else row.dirs[String(col)]=next;
    render();
    toast("R"+(ri+1)+"-"+col+" facing "+DIR_META[next].short);
  })();break;
  case "rowN":(function(){readBuilder();var i=+el.getAttribute("data-i"),dd=+el.getAttribute("data-d"),r=ui.builder.rows[i];var nn=r.n+dd;var lm=lockedMax(r.id);if(nn<1)return;if(nn>30){toast("A row can have up to 30 seats");return}if(nn<lm){toast("Seat "+lm+" in this row has a student. Move them first.");return}r.n=nn;if(r.aisle>=nn)r.aisle=0;render()})();break;
  case "rowMv":(function(){readBuilder();var i=+el.getAttribute("data-i"),dd=+el.getAttribute("data-d"),rows=ui.builder.rows,j=i+dd;if(j<0||j>=rows.length)return;var t=rows[i];rows[i]=rows[j];rows[j]=t;render()})();break;
  case "rowDel":(function(){readBuilder();var i=+el.getAttribute("data-i"),r=ui.builder.rows[i];if(lockedMax(r.id)){toast("Students sit in this row. Move them before deleting it.");return}if(ui.builder.rows.length===1){toast("A hall needs at least one row");return}ui.builder.rows.splice(i,1);render()})();break;
  case "saveHall":saveHall();break;
  case "delHall":(function(){var b=ui.builder;if(active().some(function(s){return s.hall===b.id})){toast("Students sit in this hall. Move them before deleting it.");return}var L=own();L.halls=L.halls.filter(function(h){return h.id!==b.id});ui.builder=null;ui.page="library";commit("Hall deleted")})();break;

  case "resetAsk":openSheet({t:"reset"});break;
  case "resetYes":
    syncBackend("reset_demo", {});
    closeSheet();
    commit("Demo reset");
    break;
  }
});

document.addEventListener("change", function(e){
  var el = e.target.closest("[data-act]") || e.target;
  if (!el || !el.getAttribute) return;
  var act = el.getAttribute("data-act");

  if (act === "pickHour") {
    ui.selectedHour = +el.value;
    render();
  } else if (act === "formPlan") {
    readStuForm();
    var L = own();
    var plans = ensurePlans(L);
    var plan = plans.find(function(p){ return p.id === el.value; });
    if (plan && ui.sheet && ui.sheet.d) {
      ui.sheet.d.planId = plan.id;
      if (ui.sheet.d.bookingType !== "single_day") {
        ui.sheet.d.fee = plan.monthlyPrice || 700;
      }
      if (plan.type === "hours") {
        ui.sheet.d.startTime = ui.sheet.d.startTime || "07:00 AM";
        ui.sheet.d.endTime = addHoursToTime(ui.sheet.d.startTime, plan.hours || 8);
      } else {
        if (plan.id === "plan_morning") ui.sheet.d.shift = "morning";
        else if (plan.id === "plan_evening") ui.sheet.d.shift = "evening";
        else if (plan.id === "plan_full") ui.sheet.d.shift = "full";
        else {
          var n = (plan.name || "").toLowerCase();
          ui.sheet.d.shift = n.includes("evening") ? "evening" : (n.includes("full") ? "full" : (n.includes("night") ? "night" : "morning"));
        }
      }
    }
    renderSheet();
  } else if (act === "switchOwnLib") {
    S.ownerLibId = String(el.value);
    save();
    render();
    commit("Switched property");
  } else if (el.id === "pub_date") {
    readReqDraft();
    ui.pubDate = el.value || today();
    if (ui.pubSeat) {
      var curLib = libById(ui.pubSeat.lib);
      if (curLib && !seatFree(curLib, ui.pubSeat.h, ui.pubSeat.s, ui.pubShift, null, ui.pubDate)) {
        ui.pubSeat = null;
      }
    }
    render();
  } else if (el.id === "city") {
    ui.city = el.value;
    var g2 = document.getElementById("libgrid");
    if (g2) g2.innerHTML = libCards();
  } else if (el.hasAttribute && el.hasAttribute("data-row-aisle")) {
    readBuilder();
    render();
  } else if (el.hasAttribute && el.hasAttribute("data-row-dir")) {
    var rIdx = +el.getAttribute("data-row-dir");
    readBuilder();
    if (ui.builder && ui.builder.rows[rIdx]) {
      ui.builder.rows[rIdx].dirs = {};
    }
    render();
  }
});

document.addEventListener("input",function(e){
  if(e.target.id==="q"){ui.q=e.target.value;var g=document.getElementById("libgrid");if(g)g.innerHTML=libCards()}
  if(e.target.id==="stuQ"){ui.stuQ=e.target.value;var l=document.getElementById("stulist");if(l)l.innerHTML=stuList()}
  if(e.target.id==="city"){ui.city=e.target.value;var g2=document.getElementById("libgrid");if(g2)g2.innerHTML=libCards()}
  if(e.target.getAttribute("data-act")==="switchOwnLib"){
    S.ownerLibId = String(e.target.value);
    save();
    render();
    commit("Switched property");
  }
  if(e.target.id==="f_start_time" && ui.sheet && ui.sheet.d){
    var L = own();
    var plans = ensurePlans(L);
    var plan = planById(L, ui.sheet.d.planId);
    if (plan && plan.type === "hours") {
      var endPreview = document.getElementById("f_end_calc");
      if (endPreview) {
        var calculated = addHoursToTime(e.target.value, plan.hours || 8);
        endPreview.textContent = calculated + " (" + (plan.hours||8) + " hrs)";
      }
    }
  }
  if(e.target.id==="p_amt" && ui.sheet && ui.sheet.t === "pay"){
    ui.sheet.customAmt = parseInt(e.target.value.replace(/\D/g,""),10)||0;
  }
  if(e.target.classList && e.target.classList.contains("map-range-slider")){
    var card = e.target.closest(".mapcard") || e.target.parentElement.closest(".mapcard");
    var m = card ? card.querySelector(".map") : document.querySelector(".map");
    if (m) {
      var max = m.scrollWidth - m.clientWidth;
      m.scrollLeft = (parseFloat(e.target.value) / 100) * max;
      ui.mapScrollLeft = m.scrollLeft;
      updateMapSlider(m);
    }
  }
});

document.addEventListener("scroll", function(e){
  if (e.target && e.target.classList && e.target.classList.contains("map")) {
    updateMapSlider(e.target);
    ui.mapScrollLeft = e.target.scrollLeft;
  }
}, true);

document.addEventListener("keydown", function(e){
  if(e.key === "Escape"){
    if(ui.libMenuOpen){
      ui.libMenuOpen = false;
      render();
    } else if(ui.sheet){
      closeSheet();
    } else if(ui.pubSeat){
      ui.pubSeat = null;
      render();
    }
  }
});

document.addEventListener("submit",function(e){
  if(e.target.id==="reqform"){
    e.preventDefault();
    var g=function(id){var el=document.getElementById(id);return el?el.value.trim():""};
    var err=document.getElementById("r_err");
    function bad(m){err.textContent=m;err.hidden=false}
    if(!g("r_name"))return bad("Please enter your name.");
    var phone=g("r_phone").replace(/\D/g,"");
    if(!validPhone(phone))return bad("Please enter a valid 10-digit mobile number.");
    var s=ui.pubSeat, L=libById(s.lib);
    var isSingleDay = ui.pubDuration === "single_day";
    var reqFee = isSingleDay ? dayPassPrice(L) : (L.shifts&&L.shifts[ui.pubShift]?L.shifts[ui.pubShift].price:700);
    var startDate = g("r_start")||(isSingleDay?(ui.pubDate||today()):today());
    var payload={
      libId: L.id,
      hall: s.h,
      seat: s.s,
      shift: ui.pubShift,
      bookingType: isSingleDay ? "single_day" : "monthly",
      name: g("r_name"),
      phone: phone,
      parent: g("r_parent").replace(/\D/g,""),
      exam: g("r_exam"),
      start: startDate,
      note: g("r_note"),
      fee: reqFee
    };
    ui.sent={libId:L.id,hall:s.h,seat:s.s,shift:ui.pubShift,bookingType:payload.bookingType,start:startDate,name:g("r_name")};
    syncBackend("create_booking", payload);
    render();
  }

  if(e.target.id==="stuform"){
    e.preventDefault();
    saveStudent();
  }

  if(e.target.id==="planform"){
    e.preventDefault();
    savePlanForm();
  }
});

function savePlanForm(){
  var L = own();
  var g=function(id){var el=document.getElementById(id);return el?el.value.trim():""};
  var err=document.getElementById("pl_err");
  function bad(m){err.textContent=m;err.hidden=false}

  var name = g("pl_name");
  if(!name) return bad("Please enter a plan name.");
  var type = (ui.sheet && ui.sheet.planType) || "fixed";
  var monthFee = parseInt(g("pl_month").replace(/\D/g,""),10);
  if(!(monthFee > 0)) return bad("Please enter a valid monthly fee.");

  var threeMo = parseInt(g("pl_3mo").replace(/\D/g,""),10) || null;
  var sixMo = parseInt(g("pl_6mo").replace(/\D/g,""),10) || null;
  var reservedCheck = document.getElementById("pl_reserved");
  var reserved = reservedCheck ? reservedCheck.checked : true;

  var plans = ensurePlans(L);
  var planId = (ui.sheet && ui.sheet.id) || ("plan_" + uid());

  var planObj = {
    id: planId,
    name: name,
    type: type,
    monthlyPrice: monthFee,
    threeMonthPrice: threeMo,
    sixMonthPrice: sixMo,
    reservedSeat: reserved
  };

  if (type === "fixed") {
    planObj.time = g("pl_time") || "6:00 AM – 2:00 PM";
  } else {
    planObj.hours = parseInt(g("pl_hours").replace(/\D/g,""),10) || 8;
    planObj.window = g("pl_window") || "";
  }

  if (ui.sheet && ui.sheet.id) {
    for (var i = 0; i < plans.length; i++) {
      if (plans[i].id === planId) { plans[i] = planObj; break; }
    }
  } else {
    plans.push(planObj);
  }

  L.plans = plans;
  syncBackend("save_library", L);
  closeSheet();
  commit(name + " saved");
}

function saveStudent(){
  readStuForm();
  var s=ui.sheet,d=s.d,L=own(),err=document.getElementById("f_err");
  function bad(m){err.textContent=m;err.hidden=false}
  if(!d.name.trim())return bad("Enter student name.");
  if(!validPhone(d.phone))return bad("Enter a 10-digit mobile number.");
  if(!d.hall||!d.seat)return bad("No seat selected.");
  var fee=parseInt(String(d.fee).replace(/\D/g,""),10);
  if(!(fee>0))return bad("Enter valid fee.");
  if(!d.joined||!d.paidUntil)return bad("Fill required dates.");

  var isDayPass = d.bookingType === "single_day";
  var plans = ensurePlans(L);
  var plan = planById(L, d.planId);
  var startTime = (plan && plan.type === "hours") ? (d.startTime || "07:00 AM") : "";
  var endTime = (plan && plan.type === "hours") ? addHoursToTime(startTime, plan.hours || 8) : "";

  var rec={
    name:d.name.trim(),
    phone:d.phone.replace(/\D/g,"").slice(-10),
    parent:(d.parent||"").replace(/\D/g,"").slice(-10),
    exam:d.exam,
    shift:d.shift||"morning",
    bookingType:isDayPass?"single_day":"monthly",
    planId:plan?plan.id:"plan_morning",
    startTime:startTime,
    endTime:endTime,
    hall:d.hall,
    seat:d.seat,
    fee:fee,
    joined:d.joined,
    paidUntil:isDayPass?d.joined:d.paidUntil
  };

  if(s.id){
    Object.assign(stuById(s.id),rec);
    syncBackend("save_student", Object.assign({id:s.id, property_id:L.id}, rec));
    closeSheet();
    commit("Student updated");
  } else {
    if(s.rejoin){
      var old=stuById(s.rejoin);
      if(old) S.students=S.students.filter(function(x){return x.id!==old.id});
    }
    var st=Object.assign({id:uid(),libId:L.id,status:"active",created:today(),partBalance:0},rec);
    S.students.push(st);

    var realPayDate = d.joined <= today() ? d.joined : today();
    if(isDayPass){
      if(d.dayPaid !== false){
        S.payments.push({
          id:uid(),
          sid:st.id,
          amount:fee,
          months:0,
          mode:"Cash",
          date:realPayDate,
          type:"day_pass"
        });
      }
      syncBackend("save_student", Object.assign({property_id:L.id, payment_date:realPayDate, record_day_pass_payment:(d.dayPaid !== false)}, rec));
    } else {
      if(diff(d.paidUntil,d.joined)>0){
        var months=Math.max(1,Math.round(diff(d.paidUntil,d.joined)/30));
        S.payments.push({
          id:uid(),
          sid:st.id,
          amount:fee*months,
          months:months,
          mode:"Cash",
          date:realPayDate,
          type:"full"
        });
      }
      syncBackend("save_student", Object.assign({property_id:L.id, payment_date:realPayDate}, rec));
    }
    closeSheet();
    commit(st.name.split(" ")[0]+(isDayPass?" issued 1-day pass on ":" added to ")+shortSeat(L,st.hall,st.seat));
  }
}

function approveReq(id){
  var r=S.requests.filter(function(x){return x.id===id})[0],L=own(),err=document.getElementById("a_err");
  var seat=(document.getElementById("a_seat")||{}).value,fee=parseInt(((document.getElementById("a_fee")||{}).value||"").replace(/\D/g,""),10),start=(document.getElementById("a_start")||{}).value;
  function bad(m){err.textContent=m;err.hidden=false}
  if(!seat)return bad("No free seat in this shift.");
  if(!(fee>0))return bad("Enter valid fee.");
  if(!start)return bad("Pick a start date.");

  var sp=seat.split("|");
  var paid=ui.sheet.paid===true;
  var realPayDate = start <= today() ? start : today();
  var isDayPass = r.bookingType === "single_day";

  var st={
    id:uid(),
    libId:L.id,
    name:r.name,
    phone:r.phone,
    parent:r.parent,
    exam:r.exam,
    shift:r.shift,
    bookingType:isDayPass?"single_day":"monthly",
    hall:sp[0],
    seat:sp[1],
    fee:fee,
    joined:start,
    paidUntil:isDayPass?start:(paid?addMonths(start,1):start),
    status:"active",
    created:today(),
    partBalance:0
  };

  S.students.push(st);
  if(paid){
    S.payments.push({id:uid(),sid:st.id,amount:fee,months:(isDayPass?0:1),mode:"Cash",date:realPayDate,type:(isDayPass?"day_pass":"full")});
  }
  r.status="approved";r.hall=sp[0];r.seat=sp[1];
  syncBackend("approve_booking", {id:id, seat:sp[1], hall:sp[0], fee:fee, start:start, paid:paid, bookingType:st.bookingType, payment_date:realPayDate});
  closeSheet();
  commit("✅ Seat "+shortSeat(L,st.hall,st.seat)+" booked for "+r.name.split(" ")[0]+"!");
}

function saveLib(){
  var L=own(),g=function(id){var e=document.getElementById(id);return e?e.value.trim():""};
  if(!g("l_name")){toast("Library name can't be empty");return}
  L.name=g("l_name");
  L.area=g("l_area");
  L.city=g("l_city")||L.city;
  L.address=g("l_addr");
  L.open=g("l_open");
  L.close=g("l_close");
  L.phone=g("l_phone");
  L.upi=g("l_upi");
  L.desc=g("l_desc");
  L.regFee=parseInt((g("l_regfee")||"0").replace(/\D/g,""),10)||0;

  var dpVal = parseInt((g("l_daypass")||"").replace(/\D/g,""),10);
  L.dayPasses = L.dayPasses || {};
  if(dpVal > 0){
    L.dayPasses["1"] = dpVal;
  } else {
    delete L.dayPasses["1"];
  }

  L.facilities=[];
  document.querySelectorAll("[data-fac]").forEach(function(c){if(c.checked)L.facilities.push(c.getAttribute("data-fac"))});

  syncBackend("save_library", L);
  commit("Library details saved");
}

function saveHall(){
  readBuilder();
  var b=ui.builder,L=own();
  if(!b.name.trim()){toast("Give hall a name");return}
  var rows=b.rows.map(function(r){return {id:r.id,n:r.n,aisle:r.aisle&&r.aisle<r.n?r.aisle:0,dir:r.dir||"N",dirs:r.dirs||{}}});
  if(b.id){
    var h=hallOf(L,b.id);
    h.name=b.name.trim();h.ac=b.ac;h.rows=rows;ui.hall=h.id;
  }else{
    var nh={id:uid(),name:b.name.trim(),ac:b.ac,rows:rows};
    L.halls.push(nh);ui.hall=nh.id;
  }
  syncBackend("save_hall", {property_id:L.id, id:b.id, name:b.name.trim(), ac:b.ac, rows:rows});
  ui.builder=null;
  ui.page="seats";
  commit("Layout saved");
}

function openNewLibModal(){
  var name = prompt("Enter your new library / branch name:");
  if(name && name.trim()){
    var newL = {
      name: name.trim(),
      city: "Jaipur",
      area: "Mansarovar",
      facilities: ["AC", "Wi-Fi", "Locker", "RO water", "CCTV"]
    };
    syncBackend("save_library", newL);
    commit("Setting up " + name + "...");
  }
}

/* ---------- Boot ---------- */
S=load();
var user = window.__CURRENT_USER__;
var isOwner = !!(user && (user.is_owner || user.role === 'vendor' || user.role === 'administrator'));

if(!isOwner){
  ui.mode = "student";
} else {
  var qp = new URLSearchParams(window.location.search);
  var savedUserMode = null;
  try { savedUserMode = sessionStorage.getItem("cwl_user_mode"); } catch(e){}

  if(qp.get("view") === "student" || (window.__MODE__ === "student" && savedUserMode === "student")){
    ui.mode = "student";
  } else {
    ui.mode = "owner";
  }

  if(location.hash && location.hash.length > 1){
    var h = location.hash.slice(1);
    if(h === "owner" || h === "dash"){ ui.mode = "owner"; ui.page = "dash"; }
    else if(h === "seats" || h === "students" || h === "fees" || h === "reqs" || h === "library"){ ui.mode = "owner"; ui.page = h; }
  } else if(ui.mode === "owner"){
    ui.page = "dash";
  }
}

render();
})();
