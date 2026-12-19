// ---------- helpers ----------
const $ = id => document.getElementById(id);
const NAMES = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const METHOD = 2; // calculation method: 1 Karachi, 2 ISNA, 3 MWL, 4 Umm Al-Qura, 5 Egypt
const TOTAL = 604; // pages in the Madinah Mushaf
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const today = () => new Date().toDateString();
let pos = store.get("pos", null), times = {}, loadedDay = null, fired = store.get("fired", {}), ctx;

// ---------- prayer times (Aladhan API) ----------
async function loadTimes([lat, lon]) {
  const d = new Date();
  loadedDay = d.getDate();
  const url = `https://api.aladhan.com/v1/timings/${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}?latitude=${lat}&longitude=${lon}&method=${METHOD}`;
  try {
    const { data } = await (await fetch(url)).json();
    NAMES.forEach(n => {
      const [h, m] = data.timings[n].split(":");
      times[n] = new Date(d.getFullYear(), d.getMonth(), d.getDate(), +h, +m);
    });
    $("place").textContent = data.meta.timezone;
    $("times").innerHTML = NAMES.map(n =>
      `<li id="li-${n}"><span>${n}</span><b>${times[n].toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</b></li>`
    ).join("");
  } catch {
    $("place").textContent = "Could not load prayer times. Check your connection.";
    setTimeout(() => (loadedDay = null), 60000); // retry in a minute
  }
}

navigator.geolocation.getCurrentPosition(
  p => { pos = [p.coords.latitude, p.coords.longitude]; store.set("pos", pos); loadedDay = null; },
  () => { if (!pos) $("place").textContent = "Allow location access to see prayer times."; }
);

// ---------- sound ----------
function beep() {
  ctx ||= new AudioContext();
  ctx.resume();
  [660, 880].forEach((f, i) => {
    const t = ctx.currentTime + i * 0.4, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.start(t); o.stop(t + 0.4);
  });
}

// Upload your own adhan recording to the repository and name it adhan.mp3
const adhan = new Audio("adhan.mp3");
adhan.preload = "none";
adhan.onplay = () => ($("stop").hidden = false);
adhan.onpause = adhan.onended = () => ($("stop").hidden = true);
function playAdhan() { adhan.currentTime = 0; adhan.play().catch(beep); } // no file or blocked: short beep instead
$("test").onclick = playAdhan;
$("stop").onclick = () => adhan.pause();

// ---------- reminders ----------
function remind(key, body) {
  const id = today() + key;
  if (fired[id]) return;
  fired = Object.fromEntries(Object.entries(fired).filter(([k]) => k.startsWith(today())));
  fired[id] = 1;
  store.set("fired", fired);
  key === "quran" ? beep() : playAdhan();
  if ("Notification" in window && Notification.permission === "granted")
    navigator.serviceWorker.ready.then(r =>
      r.showNotification("Salah and Quran", { body, vibrate: [200, 100, 200], tag: id }));
}

$("enable").onclick = async () => {
  const p = await Notification.requestPermission();
  $("enable").textContent = p === "granted" ? "Reminders on ✓" : "Reminders blocked in browser settings";
};
if ("Notification" in window && Notification.permission === "granted") $("enable").textContent = "Reminders on ✓";

// ---------- countdown loop ----------
const due = t => { const d = new Date() - t; return d >= 0 && d < 120000; };

function tick() {
  const now = new Date();
  if (pos && now.getDate() !== loadedDay) loadTimes(pos);
  if (!times.Fajr) return;

  let next = NAMES.find(n => times[n] > now), target = times[next];
  if (!next) { next = "Fajr"; target = new Date(times.Fajr.getTime() + 864e5); }
  const s = Math.floor((target - now) / 1000);
  $("nextName").textContent = next;
  $("countdown").textContent = [s / 3600, (s / 60) % 60, s % 60].map(v => String(Math.floor(v)).padStart(2, "0")).join(":");
  document.querySelectorAll("#times li").forEach(li => li.classList.toggle("on", li.id === "li-" + next));

  NAMES.forEach(n => due(times[n]) && remind(n, `It is time for ${n} prayer`));
  const [h, m] = $("quranTime").value.split(":");
  if (h && due(new Date(now.getFullYear(), now.getMonth(), now.getDate(), +h, +m)))
    remind("quran", `Time to read ${$("goal").value} page(s) of the Quran`);
}

// ---------- Quran reading progress (pages of the Madinah Mushaf) ----------
$("quranTime").value = store.get("qTime", "21:00");
$("goal").value = store.get("goal", 2);
$("quranTime").onchange = e => store.set("qTime", e.target.value);

const getPage = () => store.get("progress", { page: 0 }).page;
const setPage = p => store.set("progress", { page: Math.min(TOTAL, Math.max(0, Math.floor(p) || 0)) });

function showProgress() {
  const page = getPage(), goal = Math.max(1, +$("goal").value || 1), left = TOTAL - page;
  const next = Math.min(page + 1, TOTAL);
  $("bar").value = page;
  $("page").value = page;
  $("progressText").textContent = left
    ? `Page ${page} of ${TOTAL} (${((page / TOTAL) * 100).toFixed(1)}%). About ${Math.ceil(left / goal)} days left at ${goal} page(s) a day.`
    : "Khatma complete. Set the last page to 0 to start again.";
  $("openPage").href = `https://quran.com/page/${next}`;
  $("openPage").textContent = `Read page ${next} on Quran.com`;
}
$("page").onchange = e => { setPage(+e.target.value); showProgress(); };
$("goal").onchange = e => { store.set("goal", e.target.value); showProgress(); };

const getStreak = () => {
  const s = store.get("streak", { last: "", count: 0 });
  const y = new Date(Date.now() - 864e5).toDateString();
  return { ...s, count: s.last === today() || s.last === y ? s.count : 0 };
};
function showStreak() {
  const s = getStreak();
  $("streak").textContent = s.last === today() ? `Read today ✓ Streak: ${s.count} day(s)` : `Streak: ${s.count} day(s)`;
}
$("doneBtn").onclick = () => {
  setPage(getPage() + (+$("goal").value || 1));
  const s = getStreak();
  if (s.last !== today()) store.set("streak", { last: today(), count: s.count + 1 });
  showProgress(); showStreak();
};

// ---------- ayah (text is never edited, only displayed as received) ----------
async function newAyah() {
  const n = Math.ceil(Math.random() * 6236);
  try {
    const r = await fetch(`https://api.alquran.cloud/v1/ayah/${n}/editions/quran-uthmani,en.sahih`);
    const [ar, en] = (await r.json()).data;
    // The source may attach the Basmala to the first ayah of a surah, so pick another one.
    if (ar.numberInSurah === 1 && ar.surah.number !== 1) return newAyah();
    const s = ar.surah.number, a = ar.numberInSurah;
    $("ayah").innerHTML =
      `<p lang="ar" dir="rtl">${ar.text}</p>` +
      `<p><small>Translation of the meaning:</small><br>${en.text}</p>` +
      `<cite>${ar.surah.englishName} ${s}:${a}. <a href="https://quran.com/${s}/${a}" target="_blank" rel="noopener">Check on Quran.com</a></cite>`;
  } catch {
    $("ayah").textContent = "Connect to the internet to load an ayah.";
  }
}
$("newAyah").onclick = newAyah;

// ---------- start ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
showProgress(); showStreak(); newAyah(); setInterval(tick, 1000); tick();
