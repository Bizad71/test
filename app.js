const DB_NAME = "vajehyar-db";
const DB_VERSION = 1;
let lessonData = null;
let cacheDb = null;
let popupTimer = null;

const $ = (id) => document.getElementById(id);
const normalize = (s) => String(s || "").toLocaleLowerCase().normalize("NFC").replace(/[.,!?;:()[\]{}"'“”‘’…،؛؟]/g, "").trim();

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("dictionary")) db.createObjectStore("dictionary", { keyPath: "key" });
      if (!db.objectStoreNames.contains("saved")) db.createObjectStore("saved", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function storeRequest(store, mode, action, value) {
  return new Promise((resolve, reject) => {
    const tx = cacheDb.transaction(store, mode);
    const req = action === "getAll" ? tx.objectStore(store).getAll()
      : action === "clear" ? tx.objectStore(store).clear()
      : action === "delete" ? tx.objectStore(store).delete(value)
      : action === "put" ? tx.objectStore(store).put(value)
      : tx.objectStore(store).get(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function vocabMap() {
  const map = {};
  ["en", "tr"].forEach(lang => (lessonData.vocabulary?.[lang] || []).forEach(row => {
    const [word, pronunciation, meaning] = row;
    map[`${lang}:${normalize(word)}`] = { key: `${lang}:${normalize(word)}`, word, pronunciation, meaning, lang };
  }));
  return map;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function renderSentence(text, lang) {
  const map = vocabMap();
  return text.split(/(\s+)/).map(part => {
    if (!part.trim()) return part;
    const key = `${lang}:${normalize(part)}`;
    const item = map[key];
    if (!item) return escapeHtml(part);
    return `<span class="word" tabindex="0" data-key="${escapeHtml(item.key)}" data-word="${escapeHtml(item.word)}">${escapeHtml(part)}</span>`;
  }).join("");
}
function renderLanguage(lang, targetId) {
  const target = $(targetId);
  target.innerHTML = "";
  (lessonData.texts?.[lang] || []).forEach(line => {
    const p = document.createElement("p");
    p.className = "sentence";
    p.innerHTML = renderSentence(line.text, lang);
    target.appendChild(p);
    const tr = document.createElement("p");
    tr.className = "translation";
    tr.textContent = line.translation_fa || "";
    target.appendChild(tr);
  });
}
function renderVocabulary() {
  const root = $("vocabulary");
  root.innerHTML = "";
  let total = 0;
  [["en","English"],["tr","Türkçe"]].forEach(([lang, label]) => {
    const group = document.createElement("div");
    group.className = "vocab-group";
    const heading = document.createElement("h3");
    heading.textContent = label;
    group.appendChild(heading);
    (lessonData.vocabulary?.[lang] || []).forEach(([word, pronunciation, meaning]) => {
      total++;
      const row = document.createElement("div");
      row.className = "vocab-row";
      row.innerHTML = `<span class="vocab-word">${escapeHtml(word)} <small>(${escapeHtml(pronunciation)})</small></span><span class="vocab-meaning">${escapeHtml(meaning)}</span>`;
      group.appendChild(row);
    });
    root.appendChild(group);
  });
  $("vocabCount").textContent = `${total} واژه`;
}
function renderLesson() {
  $("lessonTitle").textContent = lessonData.title_fa || lessonData.title_en || "درس";
  renderLanguage("en", "englishText");
  renderLanguage("tr", "turkishText");
  renderVocabulary();
}
function speak(text, lang) {
  if (!("speechSynthesis" in window)) { toast("پخش تلفظ در این مرورگر پشتیبانی نمی‌شود."); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang === "tr" ? "tr-TR" : "en-US";
  utterance.rate = 0.88;
  window.speechSynthesis.speak(utterance);
}
function showWordPopup(el, item) {
  document.querySelector(".word-pop")?.remove();
  clearTimeout(popupTimer);
  const pop = document.createElement("div");
  pop.className = "word-pop";
  pop.innerHTML = `<strong>${escapeHtml(item.word)}</strong><span>${escapeHtml(item.meaning)}</span><small>${escapeHtml(item.pronunciation)}</small>`;
  document.body.appendChild(pop);
  const rect = el.getBoundingClientRect();
  const width = pop.offsetWidth;
  let left = rect.left + rect.width / 2 - width / 2;
  left = Math.max(8, Math.min(window.innerWidth - width - 8, left));
  let top = rect.top - pop.offsetHeight - 9;
  if (top < 8) top = rect.bottom + 9;
  pop.style.left = `${left}px`; pop.style.top = `${top}px`;
  speak(item.word, item.lang);
  popupTimer = setTimeout(() => pop.remove(), 3000);
}
async function saveWord(item) {
  await storeRequest("saved", "readwrite", "put", item);
  renderSaved();
  toast("کلمه به فهرستت اضافه شد.");
}
async function renderSaved() {
  const items = await storeRequest("saved", "readonly", "getAll");
  $("savedCount").textContent = items.length;
  const root = $("savedList"); root.innerHTML = "";
  if (!items.length) { root.innerHTML = '<div class="empty-state">هنوز کلمه‌ای ذخیره نکرده‌ای.</div>'; return; }
  items.sort((a,b) => a.word.localeCompare(b.word));
  items.forEach(item => {
    const el = document.createElement("div"); el.className = "saved-item";
    el.innerHTML = `<div class="saved-main"><strong>${escapeHtml(item.word)}</strong><small>${item.lang === "tr" ? "ترکی" : "انگلیسی"} · ${escapeHtml(item.meaning)}</small></div><div class="saved-actions"><button class="mini-btn play" title="پخش تلفظ">▶</button><button class="mini-btn delete" title="حذف">✕</button></div>`;
    el.querySelector(".play").addEventListener("click", () => speak(item.word, item.lang));
    el.querySelector(".delete").addEventListener("click", async () => { await storeRequest("saved", "readwrite", "delete", item.key); renderSaved(); });
    root.appendChild(el);
  });
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2200);
}
async function cacheLessonDictionary() {
  const map = vocabMap();
  for (const item of Object.values(map)) await storeRequest("dictionary", "readwrite", "put", item);
}
async function loadLesson(data) {
  if (!data || !data.texts || !data.vocabulary) throw new Error("ساختار فایل درس معتبر نیست.");
  lessonData = data;
  renderLesson();
  await cacheLessonDictionary();
}
function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {type:"application/json;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
$("lessonFile").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try { await loadLesson(JSON.parse(await file.text())); toast("درس جدید بارگذاری شد."); }
  catch(err) { alert(err.message || "فایل JSON قابل خواندن نیست."); }
  e.target.value = "";
});
$("backupBtn").addEventListener("click", async () => {
  const saved = await storeRequest("saved", "readonly", "getAll");
  const dictionary = await storeRequest("dictionary", "readonly", "getAll");
  downloadJson({backup_type:"vajehyar-full-backup", version:1, exported_at:new Date().toISOString(), lesson:lessonData, saved_words:saved, dictionary_cache:dictionary}, "vajehyar-backup.json");
});
$("restoreFile").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    if (backup.backup_type !== "vajehyar-full-backup") throw new Error("این فایل، پشتیبان واژه‌یار نیست.");
    if (backup.lesson) await loadLesson(backup.lesson);
    await storeRequest("saved", "readwrite", "clear");
    await storeRequest("dictionary", "readwrite", "clear");
    for (const item of (backup.saved_words || [])) await storeRequest("saved", "readwrite", "put", item);
    for (const item of (backup.dictionary_cache || [])) await storeRequest("dictionary", "readwrite", "put", item);
    await renderSaved(); toast("پشتیبان با موفقیت بازیابی شد.");
  } catch(err) { alert(err.message || "بازیابی انجام نشد."); }
  e.target.value = "";
});
$("clearSaved").addEventListener("click", async () => {
  if (!confirm("همه واژه‌های ذخیره‌شده حذف شوند؟")) return;
  await storeRequest("saved", "readwrite", "clear"); renderSaved(); toast("فهرست ذخیره‌شده پاک شد.");
});
document.addEventListener("click", async e => {
  const el = e.target.closest(".word");
  if (!el || !lessonData) return;
  const item = vocabMap()[el.dataset.key];
  if (!item) return;
  showWordPopup(el, item);
  const pop = document.querySelector(".word-pop");
  if (pop) {
    pop.style.pointerEvents = "auto";
    const save = document.createElement("button");
    save.textContent = "ذخیره کلمه"; save.style.cssText = "margin-top:7px;border:0;border-radius:7px;padding:5px 10px;background:#1d786d;color:white;cursor:pointer;font:inherit;font-size:11px";
    save.addEventListener("click", async () => { await saveWord(item); pop.remove(); });
    pop.appendChild(save);
  }
});
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("word")) e.target.click(); });
(async function init() {
  try {
    cacheDb = await openDB();
    const response = await fetch("lesson.json");
    if (!response.ok) throw new Error("lesson.json not found");
    await loadLesson(await response.json());
    await renderSaved();
  } catch (err) {
    $("lessonTitle").textContent = "فایل درس را بارگذاری کنید";
    $("englishText").textContent = "برای شروع، فایل lesson.json را با دکمه بالای صفحه بارگذاری کنید.";
    try { cacheDb = cacheDb || await openDB(); await renderSaved(); } catch (_) {}
  }
})();