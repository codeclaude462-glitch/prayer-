
"use strict";

/* =========================================================
   NOOR - ISLAMIC COMPANION
   Main Application JavaScript
========================================================= */

/* =========================
   1. CONFIGURATION
========================= */

const CONFIG = {
  prayerAPI: "https://api.aladhan.com/v1",
  quranAPI: "https://api.alquran.cloud/v1",
  defaultLatitude: 36.75,
  defaultLongitude: 3.04,
  defaultCity: "الجزائر",
  defaultMethod: 3,
  storageKey: "noor_app_data_v1"
};

const PRAYERS = [
  { key: "Fajr", ar: "الفجر", icon: "🌅" },
  { key: "Dhuhr", ar: "الظهر", icon: "☀️" },
  { key: "Asr", ar: "العصر", icon: "🌤️" },
  { key: "Maghrib", ar: "المغرب", icon: "🌇" },
  { key: "Isha", ar: "العشاء", icon: "🌙" }
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const pad = (number) => String(number).padStart(2, "0");

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function safeText(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function showMessage(message, type = "info") {
  let toast = $("#noor-toast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "noor-toast";
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.className = `noor-toast ${type} visible`;

  clearTimeout(showMessage.timer);

  showMessage.timer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 2800);
}

function saveData() {
  try {
    localStorage.setItem(CONFIG.storageKey, JSON.stringify(state));
  } catch (error) {
    console.error("Save error:", error);
    showMessage("تعذر حفظ البيانات على الجهاز", "error");
  }
}

function loadData() {
  try {
    const saved = localStorage.getItem(CONFIG.storageKey);
    if (!saved) return {};

    const parsed = JSON.parse(saved);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error("Load error:", error);
    return {};
  }
}

/* =========================
   2. APP STATE
========================= */

const savedData = loadData();

const state = {
  theme: savedData.theme || "light",
  language: savedData.language || "ar",

  latitude: Number.isFinite(savedData.latitude)
    ? savedData.latitude
    : CONFIG.defaultLatitude,

  longitude: Number.isFinite(savedData.longitude)
    ? savedData.longitude
    : CONFIG.defaultLongitude,

  city: savedData.city || CONFIG.defaultCity,
  calculationMethod: savedData.calculationMethod || CONFIG.defaultMethod,

  prayerNotifications: savedData.prayerNotifications || false,
  adhkarNotifications: savedData.adhkarNotifications || false,

  prayerTimes: null,
  nextPrayer: null,
  countdownTimer: null,

  surahs: [],
  currentSurah: null,
  currentAyahs: [],
  currentTab: "surahs",
  bookmarks: savedData.bookmarks || [],
  lastRead: savedData.lastRead || null,
  fontSize: savedData.fontSize || 25,

  currentAdhkar: "morning",
  adhkarProgress: {},

  tasbihCount: savedData.tasbihCount || 0,
  tasbihTarget: savedData.tasbihTarget ?? 33,
  tasbihTotalDate: savedData.tasbihTotalDate || getTodayKey(),
  tasbihTotal: savedData.tasbihTotal || 0,
  tasbihHistory: savedData.tasbihHistory || [],

  tracker: savedData.tracker || {},
  calendarDate: new Date()
};

if (state.tasbihTotalDate !== getTodayKey()) {
  state.tasbihTotal = 0;
  state.tasbihTotalDate = getTodayKey();
}

/* =========================
   3. THEME
========================= */

function applyTheme() {
  const dark = state.theme === "dark";

  document.body.classList.toggle("dark-mode", dark);

  const icon = $("#theme-icon");
  if (icon) icon.textContent = dark ? "☀" : "☾";

  const settingsToggle = $("#settings-dark-mode");
  if (settingsToggle) settingsToggle.checked = dark;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.content = dark ? "#101a16" : "#075b43";
  }
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  applyTheme();
  saveData();
}

$("#theme-toggle")?.addEventListener("click", toggleTheme);

$("#settings-dark-mode")?.addEventListener("change", (event) => {
  state.theme = event.target.checked ? "dark" : "light";
  applyTheme();
  saveData();
});

/* =========================
   4. NAVIGATION
========================= */

function openPage(pageId) {
  const target = document.getElementById(pageId);
  if (!target || !target.classList.contains("page")) return;

  $$(".page").forEach(page => page.classList.remove("active"));

  target.classList.add("active");

  $$(".nav-item").forEach(button => {
    button.classList.toggle("active", button.dataset.page === pageId);
  });

  window.scrollTo({ top: 0, behavior: "smooth" });

  if (pageId === "quran-page") {
    renderQuranTab();
  }

  if (pageId === "tracker-page") {
    renderTracker();
  }

  if (pageId === "calendar-page") {
    renderCalendar();
  }
}

$$("[data-page]").forEach(button => {
  button.addEventListener("click", () => {
    openPage(button.dataset.page);
  });
});

/* =========================
   5. DATE AND GREETING
========================= */

function updateDate() {
  const now = new Date();

  const dateText = new Intl.DateTimeFormat(
    state.language === "ar" ? "ar-DZ" : state.language,
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  ).format(now);

  $("#current-date") && ($("#current-date").textContent = dateText);

  const hour = now.getHours();

  let greeting = "السلام عليكم ورحمة الله";
  let welcome = "أهلاً بك في نور";

  if (hour >= 4 && hour < 12) {
    greeting = "صباح الخير والبركة";
    welcome = "أسعد الله صباحك";
  } else if (hour >= 12 && hour < 18) {
    greeting = "السلام عليكم ورحمة الله";
    welcome = "أسعد الله يومك";
  } else {
    greeting = "مساء الخير والسكينة";
    welcome = "أهلاً بك في نور";
  }

  $("#greeting-text") && ($("#greeting-text").textContent = greeting);
  $("#user-greeting") && ($("#user-greeting").textContent = welcome);

  const hijri = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(now);

  $("#hijri-date") && ($("#hijri-date").textContent = hijri);
  $("#calendar-hijri-date") && ($("#calendar-hijri-date").textContent = hijri);

  $("#calendar-gregorian-date") &&
    ($("#calendar-gregorian-date").textContent = dateText);
}

/* =========================
   6. PRAYER TIMES
========================= */

function parsePrayerTime(value) {
  if (!value) return null;

  const match = String(value).match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;

  const date = new Date();
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);

  return date;
}

function formatPrayerTime(value) {
  const date = parsePrayerTime(value);
  if (!date) return "--:--";

  return new Intl.DateTimeFormat(
    state.language === "ar" ? "ar-DZ" : state.language,
    { hour: "2-digit", minute: "2-digit", hour12: false }
  ).format(date);
}

async function loadPrayerTimes() {
  const status = $("#prayer-api-status");

  if (status) status.textContent = "جاري تحميل مواقيت الصلاة...";

  const method = Number(state.calculationMethod) || CONFIG.defaultMethod;

  const url = `${CONFIG.prayerAPI}/timings?latitude=${state.latitude}&longitude=${state.longitude}&method=${method}`;

  try {
    const response = await fetch(url);

    if (!response.ok) throw new Error("Prayer API unavailable");

    const result = await response.json();

    if (result.code !== 200 || !result.data?.timings) {
      throw new Error("Invalid prayer data");
    }

    state.prayerTimes = result.data.timings;

    const times = state.prayerTimes;

    const mapping = {
      Fajr: "fajr",
      Dhuhr: "dhuhr",
      Asr: "asr",
      Maghrib: "maghrib",
      Isha: "isha"
    };

    Object.entries(mapping).forEach(([key, id]) => {
      const value = formatPrayerTime(times[key]);

      $(`#${id}-time`) &&
        ($(`#${id}-time`).textContent = value);

      $(`#prayer-${id}`) &&
        ($(`#prayer-${id}`).textContent = value);
    });

    $("#prayer-sunrise") &&
      ($("#prayer-sunrise").textContent = formatPrayerTime(times.Sunrise));

    $("#prayer-city") && ($("#prayer-city").textContent = state.city);
    $("#prayer-location") && ($("#prayer-location").textContent = `📍 ${state.city}`);

    if (status) {
      status.textContent = `تم تحديث المواقيت حسب موقع ${state.city}`;
    }

    calculateNextPrayer();
    startCountdown();

    saveData();

  } catch (error) {
    console.error("Prayer times error:", error);

    if (status) {
      status.textContent = "تعذر تحميل المواقيت. تحقق من اتصال الإنترنت.";
    }

    $("#next-prayer-name") &&
      ($("#next-prayer-name").textContent = "تعذر تحميل المواقيت");
  }
}

function calculateNextPrayer() {
  if (!state.prayerTimes) return;

  const now = new Date();
  const todayPrayers = PRAYERS.map(prayer => ({
    ...prayer,
    date: parsePrayerTime(state.prayerTimes[prayer.key])
  })).filter(prayer => prayer.date);

  let next = todayPrayers.find(prayer => prayer.date > now);

  if (!next) {
    next = todayPrayers[0];

    if (next) {
      next.date.setDate(next.date.getDate() + 1);
    }
  }

  if (!next) return;

  state.nextPrayer = next;

  $("#next-prayer-name") &&
    ($("#next-prayer-name").textContent = next.ar);

  updatePrayerStatuses();
}

function updatePrayerStatuses() {
  if (!state.prayerTimes) return;

  const now = new Date();

  PRAYERS.forEach(prayer => {
    const date = parsePrayerTime(state.prayerTimes[prayer.key]);
    const status = $(`#${prayer.key.toLowerCase()}-status`);

    if (!date || !status) return;

    status.textContent = date <= now ? "تم الوقت" : "قادمة";
  });
}

function startCountdown() {
  clearInterval(state.countdownTimer);

  updateCountdown();

  state.countdownTimer = setInterval(updateCountdown, 1000);
}

function updateCountdown() {
  if (!state.nextPrayer) return;

  const now = new Date();

  if (state.nextPrayer.date <= now) {
    calculateNextPrayer();
  }

  const difference = state.nextPrayer.date - now;

  if (difference <= 0) return;

  const totalSeconds = Math.floor(difference / 1000);

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const output = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;

  $("#next-prayer-countdown") &&
    ($("#next-prayer-countdown").textContent = output);

  const todayTimes = PRAYERS
    .map(p => parsePrayerTime(state.prayerTimes?.[p.key]))
    .filter(Boolean);

  if (todayTimes.length >= 2) {
    const previous = [...todayTimes]
      .reverse()
      .find(date => date <= now) || todayTimes[0];

    const next = state.nextPrayer.date;

    const total = next - previous;
    const elapsed = now - previous;

    const progress = total > 0
      ? Math.min(100, Math.max(0, elapsed / total * 100))
      : 0;

    const bar = $("#prayer-progress-bar");
    if (bar) bar.style.width = `${progress}%`;
  }
}

$("#calculation-method")?.addEventListener("change", event => {
  state.calculationMethod = Number(event.target.value);
  saveData();
  loadPrayerTimes();
});

/* =========================
   7. LOCATION
========================= */

function getLocation() {
  if (!navigator.geolocation) {
    showMessage("المتصفح لا يدعم تحديد الموقع", "error");
    return;
  }

  showMessage("جاري تحديد موقعك...");

  navigator.geolocation.getCurrentPosition(
    async position => {
      state.latitude = position.coords.latitude;
      state.longitude = position.coords.longitude;

      try {
        const url =
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${state.latitude}&lon=${state.longitude}&accept-language=ar`;

        const response = await fetch(url);
        const data = await response.json();

        state.city =
          data.address?.city ||
          data.address?.town ||
          data.address?.village ||
          data.address?.state ||
          "موقعي الحالي";

      } catch {
        state.city = "موقعي الحالي";
      }

      $("#prayer-city") && ($("#prayer-city").textContent = state.city);
      $("#prayer-location") && ($("#prayer-location").textContent = `📍 ${state.city}`);
      $("#qibla-location-name") && ($("#qibla-location-name").textContent = state.city);

      saveData();

      await loadPrayerTimes();
      calculateQibla();

      showMessage("تم تحديد موقعك بنجاح", "success");
    },
    error => {
      console.error("Location error:", error);

      const messages = {
        1: "يرجى السماح بالوصول إلى الموقع",
        2: "تعذر تحديد الموقع",
        3: "انتهت مهلة تحديد الموقع"
      };

      showMessage(messages[error.code] || "حدث خطأ في تحديد الموقع", "error");
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 300000
    }
  );
}

$("#detect-location")?.addEventListener("click", getLocation);
$("#qibla-detect-location")?.addEventListener("click", getLocation);

/* =========================
   8. DAILY VERSE
========================= */

async function loadDailyVerse() {
  try {
    const response = await fetch(`${CONFIG.quranAPI}/ayah/random/quran-uthmani`);
    const result = await response.json();

    if (result.code !== 200) throw new Error("Verse error");

    const verse = result.data;

    $("#daily-verse") &&
      ($("#daily-verse").textContent = verse.text);

    $("#daily-verse-reference") &&
      ($("#daily-verse-reference").textContent =
        `${verse.surah.name} - الآية ${verse.numberInSurah}`);

  } catch (error) {
    console.error("Daily verse error:", error);

    $("#daily-verse") &&
      ($("#daily-verse").textContent =
        "إِنَّ مَعَ الْعُسْرِ يُسْرًا");

    $("#daily-verse-reference") &&
      ($("#daily-verse-reference").textContent = "سورة الشرح: 6");
  }
}

/* =========================
   9. QURAN
========================= */

async function loadSurahs() {
  const list = $("#surah-list");

  if (list) {
    list.innerHTML = '<div class="loading-state">جاري تحميل سور القرآن الكريم...</div>';
  }

  try {
    const response = await fetch(`${CONFIG.quranAPI}/surah`);

    if (!response.ok) throw new Error("Quran API error");

    const result = await response.json();

    if (result.code !== 200) throw new Error("Invalid Quran response");

    state.surahs = result.data;

    renderQuranTab();

  } catch (error) {
    console.error("Surah loading error:", error);

    if (list) {
      list.innerHTML =
        '<div class="loading-state">تعذر تحميل السور. تحقق من الإنترنت ثم أعد المحاولة.</div>';
    }
  }
}

function renderSurahs() {
  const list = $("#surah-list");
  if (!list) return;

  const search = ($("#surah-search")?.value || "").trim().toLowerCase();

  const filtered = state.surahs.filter(surah => {
    return (
      surah.name.includes(search) ||
      surah.englishName.toLowerCase().includes(search) ||
      String(surah.number).includes(search)
    );
  });

  if (!filtered.length) {
    list.innerHTML = '<div class="loading-state">لم يتم العثور على سورة</div>';
    return;
  }

  list.innerHTML = filtered.map(surah => `
    <button class="surah-item" data-surah-id="${surah.number}">
      <div>
        <h3>${safeText(surah.name)}</h3>
        <small>${safeText(surah.englishName)} · ${surah.numberOfAyahs} آية</small>
      </div>
      <strong>${surah.number}</strong>
    </button>
  `).join("");

  $$(".surah-item").forEach(button => {
    button.addEventListener("click", () => {
      openSurah(Number(button.dataset.surahId));
    });
  });
}

async function openSurah(surahNumber) {
  const surah = state.surahs.find(item => item.number === surahNumber);
  if (!surah) return;

  const reader = $("#quran-reader");
  const versesContainer = $("#quran-verses");

  if (!reader || !versesContainer) return;

  reader.classList.remove("hidden");

  $("#reader-surah-name").textContent = surah.name;

  versesContainer.innerHTML =
    '<div class="loading-state">جاري تحميل الآيات...</div>';

  state.currentSurah = surah;
  state.currentAyahs = [];

  try {
    const response = await fetch(
      `${CONFIG.quranAPI}/surah/${surahNumber}/ar.alafasy`
    );

    const result = await response.json();

    if (result.code !== 200) throw new Error("Surah loading failed");

    state.currentAyahs = result.data.ayahs;

    renderVerses();

    state.lastRead = {
      surah: surah.number,
      name: surah.name,
      ayah: 1
    };

    saveData();
    updateLastRead();

    reader.scrollIntoView({ behavior: "smooth", block: "start" });

  } catch (error) {
    console.error("Reader error:", error);

    versesContainer.innerHTML =
      '<div class="loading-state">تعذر تحميل السورة. حاول مجدداً.</div>';
  }
}

function renderVerses() {
  const container = $("#quran-verses");
  if (!container) return;

  container.style.fontSize = `${state.fontSize}px`;

  $("#font-size-label") &&
    ($("#font-size-label").textContent = `${state.fontSize}px`);

  container.innerHTML = state.currentAyahs.map(ayah => `
    <span
      class="ayah"
      data-ayah-number="${ayah.numberInSurah}"
      title="اضغط للاستماع"
    >${safeText(ayah.text)}
      <span style="color:var(--gold);font-size:.8em">
        ﴿${ayah.numberInSurah}﴾
      </span>
    </span>
  `).join(" ");

  $$(".ayah").forEach(element => {
    element.addEventListener("click", () => {
      const number = Number(element.dataset.ayahNumber);
      playAyah(number);
      saveLastRead(number);
    });
  });
}

function saveLastRead(ayahNumber) {
  if (!state.currentSurah) return;

  state.lastRead = {
    surah: state.currentSurah.number,
    name: state.currentSurah.name,
    ayah: ayahNumber
  };

  saveData();
  updateLastRead();
}

function updateLastRead() {
  if (!state.lastRead) return;

  $("#last-read-surah") &&
    ($("#last-read-surah").textContent = state.lastRead.name);

  $("#last-read-ayah") &&
    ($("#last-read-ayah").textContent = `الآية ${state.lastRead.ayah}`);

  $("#continue-reading") &&
    ($("#continue-reading").textContent = "متابعة القراءة");
}

function playAyah(ayahNumber) {
  const ayah = state.currentAyahs.find(
    item => item.numberInSurah === ayahNumber
  );

  if (!ayah?.audio) {
    showMessage("الصوت غير متوفر لهذه الآية", "error");
    return;
  }

  const audio = $("#quran-audio");
  if (!audio) return;

  audio.src = ayah.audio;
  audio.play().catch(() => {
    showMessage("اضغط على مشغل الصوت لبدء التلاوة");
  });
}

$("#close-quran-reader")?.addEventListener("click", () => {
  $("#quran-reader")?.classList.add("hidden");
});

$("#continue-reading")?.addEventListener("click", () => {
  if (!state.lastRead) {
    showMessage("ابدأ باختيار سورة من القرآن");
    return;
  }

  openSurah(state.lastRead.surah);
});

$("#reader-bookmark")?.addEventListener("click", () => {
  if (!state.currentSurah) return;

  const number = state.currentSurah.number;

  const exists = state.bookmarks.some(item => item.surah === number);

  if (exists) {
    state.bookmarks = state.bookmarks.filter(item => item.surah !== number);
    showMessage("تم حذف السورة من المحفوظات");
  } else {
    state.bookmarks.push({
      surah: number,
      name: state.currentSurah.name
    });
    showMessage("تم حفظ السورة", "success");
  }

  renderQuranTab();
  saveData();
});

$("#font-increase")?.addEventListener("click", () => {
  state.fontSize = Math.min(42, state.fontSize + 2);
  renderVerses();
  saveData();
});

$("#font-decrease")?.addEventListener("click", () => {
  state.fontSize = Math.max(18, state.fontSize - 2);
  renderVerses();
  saveData();
});

$("#surah-search")?.addEventListener("input", renderSurahs);


function renderBookmarks() {
  const list = $("#bookmark-list");
  if (!list) return;

  if (!state.bookmarks.length) {
    list.innerHTML = '<div class="loading-state">لا توجد سور محفوظة حالياً</div>';
    return;
  }

  list.innerHTML = state.bookmarks.map(item => `
    <button class="surah-item" data-surah-id="${Number(item.surah)}">
      <div>
        <h3>${safeText(item.name)}</h3>
        <small>سورة محفوظة للرجوع إليها</small>
      </div>
      <strong>📖</strong>
    </button>
  `).join("");

  list.querySelectorAll(".surah-item").forEach(button => {
    button.addEventListener("click", () => {
      openSurah(Number(button.dataset.surahId));
    });
  });
}

function renderJuz() {
  const list = $("#juz-list");
  if (!list) return;

  list.innerHTML = Array.from({ length: 30 }, (_, index) => `
    <button class="surah-item" data-juz="${index + 1}">
      <div>
        <h3>الجزء ${index + 1}</h3>
        <small>الجزء ${index + 1} من القرآن الكريم</small>
      </div>
      <strong>${index + 1}</strong>
    </button>
  `).join("");

  list.querySelectorAll("[data-juz]").forEach(button => {
    button.addEventListener("click", () => {
      showMessage("عرض الأجزاء يحتاج إلى تحميل بيانات تقسيم القرآن");
    });
  });
}

function renderQuranTab() {
  const tabs = $$(".quran-tab");

  tabs.forEach(tab => {
    tab.classList.toggle(
      "active",
      tab.dataset.quranTab === state.currentTab
    );
  });

  $("#surah-list")?.classList.toggle(
    "hidden",
    state.currentTab !== "surahs"
  );

  $("#juz-list")?.classList.toggle(
    "hidden",
    state.currentTab !== "juz"
  );

  $("#bookmark-list")?.classList.toggle(
    "hidden",
    state.currentTab !== "bookmarks"
  );

  if (state.currentTab === "surahs") renderSurahs();
  if (state.currentTab === "juz") renderJuz();
  if (state.currentTab === "bookmarks") renderBookmarks();
}

$$(".quran-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    state.currentTab = tab.dataset.quranTab;
    renderQuranTab();
  });
});

/* =========================
   10. QURAN RECITER
========================= */

$("#reciter-select")?.addEventListener("change", () => {
  const audio = $("#quran-audio");
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }

  showMessage("تم اختيار القارئ. افتح السورة مجدداً لتحميل تلاوته.");
});

/* =========================
   11. QIBLA
========================= */

let qiblaBearing = null;

function calculateQibla() {
  const kaabaLat = 21.4225;
  const kaabaLon = 39.8262;

  const lat1 = state.latitude * Math.PI / 180;
  const lon1 = state.longitude * Math.PI / 180;
  const lat2 = kaabaLat * Math.PI / 180;
  const lon2 = kaabaLon * Math.PI / 180;

  const deltaLon = lon2 - lon1;

  const y = Math.sin(deltaLon);
  const x =
    Math.cos(lat1) * Math.tan(lat2) -
    Math.sin(lat1) * Math.cos(deltaLon);

  qiblaBearing =
    (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;

  const distanceA = Math.sin((lat2 - lat1) / 2) ** 2;
  const distanceB =
    Math.cos(lat1) * Math.cos(lat2) *
    Math.sin(deltaLon / 2) ** 2;

  const distance =
    6371 * 2 * Math.asin(Math.sqrt(distanceA + distanceB));

  $("#qibla-degree") &&
    ($("#qibla-degree").textContent = `${qiblaBearing.toFixed(1)}°`);

  $("#qibla-distance") &&
    ($("#qibla-distance").textContent = `${Math.round(distance)} كم`);

  $("#compass-status") &&
    ($("#compass-status").textContent =
      "تم حساب اتجاه القبلة. شغّل البوصلة إن كان جهازك يدعمها.");

  const marker = $(".kaaba-marker");
  if (marker) {
    marker.style.transform = `rotate(${qiblaBearing}deg)`;
  }
}

let compassActive = false;

function handleOrientation(event) {
  if (!compassActive) return;

  let heading = null;

  if (typeof event.webkitCompassHeading === "number") {
    heading = event.webkitCompassHeading;
  } else if (typeof event.alpha === "number") {
    heading = 360 - event.alpha;
  }

  if (heading === null || qiblaBearing === null) return;

  const dial = $("#compass-dial");
  if (dial) {
    dial.style.transform = `rotate(${-heading}deg)`;
  }

  const marker = $(".kaaba-marker");
  if (marker) {
    marker.style.transform =
      `rotate(${qiblaBearing}deg)`;
  }

  $("#compass-status") &&
    ($("#compass-status").textContent =
      "البوصلة تعمل. وجّه هاتفك حتى يشير مؤشر الكعبة إلى الاتجاه الصحيح.");
}

async function startCompass() {
  if (qiblaBearing === null) calculateQibla();

  if (typeof DeviceOrientationEvent === "undefined") {
    showMessage("جهازك لا يدعم مستشعر البوصلة", "error");
    return;
  }

  try {
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      const permission =
        await DeviceOrientationEvent.requestPermission();

      if (permission !== "granted") {
        showMessage("لم يتم السماح باستخدام البوصلة", "error");
        return;
      }
    }

    compassActive = true;

    window.addEventListener(
      "deviceorientation",
      handleOrientation,
      true
    );

    $("#compass-status") &&
      ($("#compass-status").textContent = "جاري تشغيل البوصلة...");

    showMessage("تم تشغيل البوصلة");
  } catch (error) {
    console.error("Compass error:", error);
    showMessage("تعذر تشغيل البوصلة", "error");
  }
}

$("#start-compass")?.addEventListener("click", startCompass);

/* =========================
   12. ADHKAR
========================= */

const ADHKAR = {
  morning: [
    {
      text: "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ.",
      count: 1
    },
    {
      text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ.",
      count: 100
    },
    {
      text: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا.",
      count: 3
    },
    {
      text: "اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ.",
      count: 1
    },
    {
      text: "قُلْ هُوَ اللَّهُ أَحَدٌ، اللَّهُ الصَّمَدُ، لَمْ يَلِدْ وَلَمْ يُولَدْ، وَلَمْ يَكُنْ لَهُ كُفُوًا أَحَدٌ.",
      count: 3
    },
    {
      text: "قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ، مِنْ شَرِّ مَا خَلَقَ، وَمِنْ شَرِّ غَاسِقٍ إِذَا وَقَبَ، وَمِنْ شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ، وَمِنْ شَرِّ حَاسِدٍ إِذَا حَسَدَ.",
      count: 3
    },
    {
      text: "قُلْ أَعُوذُ بِرَبِّ النَّاسِ، مَلِكِ النَّاسِ، إِلَهِ النَّاسِ، مِنْ شَرِّ الْوَسْوَاسِ الْخَنَّاسِ.",
      count: 3
    }
  ],

  evening: [
    {
      text: "أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ.",
      count: 1
    },
    {
      text: "أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ.",
      count: 3
    },
    {
      text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ.",
      count: 100
    },
    {
      text: "رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ ﷺ نَبِيًّا.",
      count: 3
    }
  ],

  afterPrayer: [
    {
      text: "أَسْتَغْفِرُ اللَّهَ.",
      count: 3
    },
    {
      text: "اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ.",
      count: 1
    },
    {
      text: "سُبْحَانَ اللَّهِ.",
      count: 33
    },
    {
      text: "الْحَمْدُ لِلَّهِ.",
      count: 33
    },
    {
      text: "اللَّهُ أَكْبَرُ.",
      count: 33
    },
    {
      text: "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ.",
      count: 1
    }
  ],

  sleep: [
    {
      text: "بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا.",
      count: 1
    },
    {
      text: "سُبْحَانَ اللَّهِ.",
      count: 33
    },
    {
      text: "الْحَمْدُ لِلَّهِ.",
      count: 33
    },
    {
      text: "اللَّهُ أَكْبَرُ.",
      count: 34
    }
  ],

  wake: [
    {
      text: "الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ.",
      count: 1
    }
  ],

  duas: [
    {
      text: "رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ.",
      count: 1
    },
    {
      text: "رَبِّ اغْفِرْ لِي وَارْحَمْنِي وَاهْدِنِي وَعَافِنِي وَارْزُقْنِي.",
      count: 1
    },
    {
      text: "اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى.",
      count: 1
    }
  ]
};

function getAdhkarProgressKey(category, index) {
  return `${getTodayKey()}_${category}_${index}`;
}

function renderAdhkar() {
  const list = $("#adhkar-list");
  if (!list) return;

  const items = ADHKAR[state.currentAdhkar] || [];

  if (!items.length) {
    list.innerHTML = '<div class="loading-state">لا توجد أذكار</div>';
    return;
  }

  let completed = 0;
  let total = 0;

  list.innerHTML = items.map((item, index) => {
    const key = getAdhkarProgressKey(state.currentAdhkar, index);
    const current = Math.min(
      item.count,
      Number(state.adhkarProgress[key] || 0)
    );

    completed += current;
    total += item.count;

    return `
      <article class="adhkar-card">
        <p class="adhkar-text">${safeText(item.text)}</p>
        <div class="adhkar-card-footer">
          <span>التكرار: ${item.count}</span>
          <strong>${current} / ${item.count}</strong>
        </div>
        <button
          class="adhkar-count-btn"
          data-adhkar-index="${index}"
          ${current >= item.count ? "disabled" : ""}
        >
          ${current >= item.count ? "اكتمل ✓" : "تسبيح"}
        </button>
      </article>
    `;
  }).join("");

  $("#adhkar-progress-text") &&
    ($("#adhkar-progress-text").textContent = `${completed} / ${total}`);

  const percentage = total ? completed / total * 100 : 0;

  $("#adhkar-progress-bar") &&
    ($("#adhkar-progress-bar").style.width = `${percentage}%`);

  list.querySelectorAll("[data-adhkar-index]").forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.adhkarIndex);
      const key = getAdhkarProgressKey(state.currentAdhkar, index);

      state.adhkarProgress[key] =
        Number(state.adhkarProgress[key] || 0) + 1;

      saveData();
      renderAdhkar();
    });
  });
}

$$(".adhkar-category").forEach(button => {
  button.addEventListener("click", () => {
    state.currentAdhkar = button.dataset.adhkar;

    $$(".adhkar-category").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    renderAdhkar();
  });
});

/* =========================
   13. TASBIH
========================= */

function updateTasbih() {
  $("#tasbih-counter") &&
    ($("#tasbih-counter").textContent = state.tasbihCount);

  $("#tasbih-target-value") &&
    ($("#tasbih-target-value").textContent =
      state.tasbihTarget === 0 ? "مفتوح" : state.tasbihTarget);

  $("#tasbih-total") &&
    ($("#tasbih-total").textContent = state.tasbihTotal);

  $("#tasbih-current") &&
    ($("#tasbih-current").textContent = $("#tasbih-type")?.value || "سُبْحَانَ اللَّهِ");
}

$("#tasbih-count")?.addEventListener("click", () => {
  state.tasbihCount++;
  state.tasbihTotal++;

  state.tasbihHistory.push({
    count: state.tasbihCount,
    date: getTodayKey()
  });

  if (
    state.tasbihTarget > 0 &&
    state.tasbihCount === state.tasbihTarget
  ) {
    showMessage("ما شاء الله! أكملت العدد المحدد", "success");
  }

  updateTasbih();
  saveData();
});

$("#tasbih-reset")?.addEventListener("click", () => {
  state.tasbihCount = 0;
  updateTasbih();
  saveData();
});

$("#tasbih-undo")?.addEventListener("click", () => {
  if (state.tasbihCount <= 0) return;

  state.tasbihCount--;
  state.tasbihTotal = Math.max(0, state.tasbihTotal - 1);
  state.tasbihHistory.pop();

  updateTasbih();
  saveData();
});

$$("[data-target]").forEach(button => {
  button.addEventListener("click", () => {
    state.tasbihTarget = Number(button.dataset.target);

    $$("[data-target]").forEach(item => {
      item.classList.toggle("active", item === button);
    });

    updateTasbih();
    saveData();
  });
});

$("#tasbih-type")?.addEventListener("change", updateTasbih);

/* =========================
   14. PRAYER TRACKER
========================= */

function renderTracker() {
  const today = getTodayKey();

  if (!state.tracker[today]) {
    state.tracker[today] = {};
  }

  const daily = state.tracker[today];

  $$("[data-tracker-prayer]").forEach(input => {
    input.checked = Boolean(daily[input.dataset.trackerPrayer]);
  });

  const completed = PRAYERS.filter(
    prayer => daily[prayer.key]
  ).length;

  const percentage = Math.round(completed / 5 * 100);

  $("#tracker-percentage") &&
    ($("#tracker-percentage").textContent = `${percentage}%`);

  $("#tracker-progress") &&
    ($("#tracker-progress").style.width = `${percentage}%`);

  $("#tracker-completed") &&
    ($("#tracker-completed").textContent = `${completed} من 5 صلوات`);

  const history = $("#tracker-history-content");

  if (history) {
    const dates = Object.keys(state.tracker).sort().reverse().slice(0, 7);

    history.innerHTML = dates.map(date => {
      const count = PRAYERS.filter(
        prayer => state.tracker[date]?.[prayer.key]
      ).length;

      return `
        <div class="tracker-history-item">
          <span>${safeText(date)}</span>
          <strong>${count} / 5</strong>
        </div>
      `;
    }).join("") || "<p>لا توجد إحصائيات بعد</p>";
  }
}

$$("[data-tracker-prayer]").forEach(input => {
  input.addEventListener("change", () => {
    const today = getTodayKey();

    if (!state.tracker[today]) {
      state.tracker[today] = {};
    }

    state.tracker[today][input.dataset.trackerPrayer] =
      input.checked;

    saveData();
    renderTracker();
  });
});

/* =========================
   15. ISLAMIC CALENDAR
========================= */

const HIJRI_MONTHS = [
  "محرم",
  "صفر",
  "ربيع الأول",
  "ربيع الآخر",
  "جمادى الأولى",
  "جمادى الآخرة",
  "رجب",
  "شعبان",
  "رمضان",
  "شوال",
  "ذو القعدة",
  "ذو الحجة"
];

function getHijriParts(date) {
  const formatter = new Intl.DateTimeFormat(
    "en-u-ca-islamic-umalqura",
    {
      day: "numeric",
      month: "numeric",
      year: "numeric"
    }
  );

  const parts = formatter.formatToParts(date);

  return {
    day: Number(parts.find(p => p.type === "day")?.value),
    month: Number(parts.find(p => p.type === "month")?.value),
    year: Number(parts.find(p => p.type === "year")?.value)
  };
}

function renderCalendar() {
  const grid = $("#calendar-grid");
  if (!grid) return;

  const base = state.calendarDate;
  const current = getHijriParts(base);

  $("#calendar-month-title") &&
    ($("#calendar-month-title").textContent =
      `${HIJRI_MONTHS[current.month - 1]} ${current.year} هـ`);

  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const startDay = first.getDay();

  const cells = [];

  for (let i = 0; i < startDay; i++) {
    cells.push("<span class='calendar-empty'></span>");
  }

  for (let day = 1; day <= 31; day++) {
    const date = new Date(
      base.getFullYear(),
      base.getMonth(),
      day
    );

    const parts = getHijriParts(date);

    if (
      parts.month !== current.month ||
      parts.year !== current.year
    ) {
      if (day > 25) break;
      continue;
    }

    const today = getTodayKey() ===
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    cells.push(`
      <div class="calendar-day ${today ? "today" : ""}">
        <strong>${parts.day}</strong>
        <small>${date.getDate()}</small>
      </div>
    `);
  }

  grid.innerHTML = `
    <div class="calendar-weekday">الأحد</div>
    <div class="calendar-weekday">الإثنين</div>
    <div class="calendar-weekday">الثلاثاء</div>
    <div class="calendar-weekday">الأربعاء</div>
    <div class="calendar-weekday">الخميس</div>
    <div class="calendar-weekday">الجمعة</div>
    <div class="calendar-weekday">السبت</div>
    ${cells.join("")}
  `;

  const events = [
    ["1 محرم", "رأس السنة الهجرية"],
    ["10 محرم", "يوم عاشوراء"],
    ["12 ربيع الأول", "تاريخ المولد النبوي المتداول"],
    ["1 رمضان", "بداية شهر رمضان"],
    ["1 شوال", "عيد الفطر"],
    ["10 ذو الحجة", "عيد الأضحى"]
  ];

  $("#islamic-events") &&
    ($("#islamic-events").innerHTML = events.map(event => `
      <div class="event-item">
        <strong>${safeText(event[0])}</strong>
        <span>${safeText(event[1])}</span>
      </div>
    `).join(""));
}

$("#calendar-prev")?.addEventListener("click", () => {
  state.calendarDate = new Date(
    state.calendarDate.getFullYear(),
    state.calendarDate.getMonth() - 1,
    15
  );

  renderCalendar();
});

$("#calendar-next")?.addEventListener("click", () => {
  state.calendarDate = new Date(
    state.calendarDate.getFullYear(),
    state.calendarDate.getMonth() + 1,
    15
  );

  renderCalendar();
});

/* =========================
   16. SETTINGS
========================= */

$("#language-select")?.addEventListener("change", event => {
  state.language = event.target.value;
  saveData();

  updateDate();
  showMessage(
    state.language === "ar"
      ? "تم تغيير اللغة"
      : state.language === "fr"
        ? "Langue modifiée"
        : "Language changed"
  );

  // واجهة HTML الحالية مكتوبة بالعربية؛
  // تغيير اللغة الكامل يحتاج قاموس ترجمة لكل النصوص.
});

$("#prayer-notifications")?.addEventListener("change", async event => {
  if (event.target.checked) {
    if (!("Notification" in window)) {
      event.target.checked = false;
      showMessage("المتصفح لا يدعم الإشعارات", "error");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      event.target.checked = false;
      showMessage("لم يتم السماح بالإشعارات", "error");
      return;
    }
  }

  state.prayerNotifications = event.target.checked;
  saveData();

  showMessage(
    state.prayerNotifications
      ? "تم السماح بإشعارات الصلاة"
      : "تم إيقاف إشعارات الصلاة"
  );
});

$("#adhkar-notifications")?.addEventListener("change", async event => {
  if (event.target.checked) {
    if (!("Notification" in window)) {
      event.target.checked = false;
      showMessage("المتصفح لا يدعم الإشعارات", "error");
      return;
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
      event.target.checked = false;
      showMessage("لم يتم السماح بالإشعارات", "error");
      return;
    }
  }

  state.adhkarNotifications = event.target.checked;
  saveData();

  showMessage(
    state.adhkarNotifications
      ? "تم السماح بإشعارات الأذكار"
      : "تم إيقاف إشعارات الأذكار"
  );
});

$("#notification-toggle")?.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    showMessage("المتصفح لا يدعم الإشعارات", "error");
    return;
  }

  const permission = await Notification.requestPermission();

  if (permission === "granted") {
    showMessage("تم السماح بالإشعارات", "success");
  } else {
    showMessage("لم يتم السماح بالإشعارات", "error");
  }
});

$("#reset-data-btn")?.addEventListener("click", () => {
  const confirmed = confirm(
    "هل أنت متأكد؟ سيتم حذف بيانات الصلاة والتسبيح والمحفوظات والإعدادات."
  );

  if (!confirmed) return;

  localStorage.removeItem(CONFIG.storageKey);
  location.reload();
});

/* =========================
   17. INITIALIZATION
========================= */

function initializeApp() {
  applyTheme();

  if ($("#language-select")) {
    $("#language-select").value = state.language;
  }

  if ($("#calculation-method")) {
    $("#calculation-method").value =
      String(state.calculationMethod);
  }

  if ($("#prayer-notifications")) {
    $("#prayer-notifications").checked =
      state.prayerNotifications;
  }

  if ($("#adhkar-notifications")) {
    $("#adhkar-notifications").checked =
      state.adhkarNotifications;
  }

  updateDate();
  updateLastRead();
  updateTasbih();
  renderAdhkar();
  renderTracker();
  renderCalendar();
  calculateQibla();

  loadPrayerTimes();
  loadDailyVerse();
  loadSurahs();
}

document.addEventListener("DOMContentLoaded", initializeApp);
