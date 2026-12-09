"use strict";

const $ = id => document.getElementById(id);
const setText = (id, value) => { const el = $(id); const next = String(value ?? ""); if (el.textContent !== next) el.textContent = next; };

const {
  appConfig: config,
  teachersDatabase: teachers,
  weekSchedule: week
} = window.TL_APP_DATA;

const esc = value => String(value ?? "").replace(
  /[&<>"']/g,
  c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c])
);

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

// Сохраняем совместимость с заметками прежней версии.
const savedNotes = read("tlScheduleNotes", {});

let notes =
  savedNotes &&
  typeof savedNotes === "object" &&
  !Array.isArray(savedNotes)
    ? savedNotes
    : {};

let duration = Number(read("tlAppDuration", 45));

if (![30, 35, 40, 45].includes(duration)) {
  duration = 45;
}

let theme = read("tlTheme", "dark");
let low = Boolean(read("tlLow", false));

const motion = matchMedia("(prefers-reduced-motion: reduce)");

const bishkekFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Bishkek",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
const dateFormatter = new Intl.DateTimeFormat("ru-RU", {weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});

let selected = localNow().day;
let view = "day";
let lastStamp = "";
let noteId = "";
let toastTimer;
let scheduleFilter = "all";
const savedTaskDone = read("tlSchoolDoneNotes", {});
let taskDone = savedTaskDone && typeof savedTaskDone === "object" && !Array.isArray(savedTaskDone) ? savedTaskDone : {};
function noteEntries() {
  return week.flatMap((d, day) => d.lessons.flatMap((subject,i) => {
    const key = "note_" + day + "_" + (i+1);
    const text = notes[key];
    return typeof text === "string" && text.trim() ? [{day,i,key,subject,text,done:taskDone[key] === text}] : [];
  }));
}
function nextSchoolDay(day) {
  for(let n=1;n<=7;n++){const d=(day+n)%7;if(week[d].lessons.length)return {day:d,offset:n};}
  return null;
}
function updateTools() {
  const n = nextSchoolDay(localNow().day);
  setText("nextDayLabel",n ? week[n.day].name + " · " + week[n.day].lessons.length + " ур." : "Нет занятий");
  $("nextDayBtn").disabled=!n;
  setText("bellLabel",duration+" мин · время Бишкека");
  const entries=noteEntries();
  setText("taskLabel",entries.filter(x=>!x.done).length+" осталось · "+entries.length+" всего");
}
function renderTasks(){
  const entries=noteEntries().sort((a,b)=>Number(a.done)-Number(b.done)||a.day-b.day||a.i-b.i);
  const done=entries.filter(x=>x.done).length;
  setText("taskProgressText",done+" из "+entries.length+" выполнено");
  $("taskProgress").max=Math.max(1,entries.length);$("taskProgress").value=done;
  $("taskList").innerHTML=entries.length?entries.map(x=>`<article class="task-row ${x.done?"task-done":""}"><label class="task-check"><input type="checkbox" data-task="${x.key}" ${x.done?"checked":""} aria-label="Отметить: ${esc(x.subject)}"><span class="task-tick" aria-hidden="true">✓</span></label><button class="task-body" data-edit-task="${x.day}:${x.i}"><strong>${esc(x.subject)}</strong><small>${esc(week[x.day].name)} · урок ${x.i+1}</small><span>${esc(x.text)}</span></button></article>`).join(""):'<div class="empty"><h3>Пока нет заданий</h3><p>Добавь заметку к любому уроку в расписании.</p></div>';
}
function renderBells(){
  const now=localNow();
  const count=Math.max(0,...week.map(d=>d.lessons.length));
  const ts=times(count);
  setText("bellCaption",duration+" минут · все возможные уроки недели. Время Кыргызстана.");
  $("bellList").innerHTML=ts.map((t,i)=>`<div class="bell-row" style="--i:${i}"><b>${i+1}</b><strong>${hm(t.a)} — ${hm(t.b)}</strong><small>${t.b-t.a} мин</small></div>${ts[i+1]?`<div class="bell-break">Перемена · ${ts[i+1].a-t.b} мин</div>`:""}`).join("")||'<div class="empty">Нет уроков</div>';
}


function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast(
      "Не удалось сохранить на устройстве. Данные доступны до закрытия страницы."
    );
    return false;
  }
}

/* Время Кыргызстана независимо от часового пояса устройства */

function localNow(date = new Date()) {
  const p = Object.fromEntries(
    bishkekFormatter.formatToParts(date)
      .map(x => [x.type, x.value])
  );

  const calendar = new Date(
    Date.UTC(+p.year, +p.month - 1, +p.day)
  );

  return {
    day: (calendar.getUTCDay() + 6) % 7,
    seconds: +p.hour * 3600 + +p.minute * 60 + +p.second,
    date: calendar,
    key: `${p.year}-${p.month}-${p.day}`,
    hour: +p.hour
  };
}

const hm = minutes =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:` +
  String(minutes % 60).padStart(2, "0");

function times(count) {
  let start = config.BASE_START_TIME;

  return Array.from({ length: count }, (_, i) => {
    const fixed =
      duration === 45 &&
      config.lessonTimesFixed[i];

    const a = fixed ? fixed.startMinutes : start;
    const b = fixed ? fixed.endMinutes : a + duration;

    start = b + config.BREAK_DURATION;

    return { a, b };
  });
}

/* Текущее событие и ближайшее занятие */

function state(now) {
  const lessons = week[now.day].lessons;
  const ts = times(lessons.length);
  const s = now.seconds;

  for (let i = 0; i < ts.length; i++) {
    const { a, b } = ts[i];

    if (s < a * 60) {
      return {
        kind: i ? "break" : "before",
        day: now.day,
        i,
        target: a * 60,
        start: i ? ts[i - 1].b * 60 : 0,
        end: a * 60
      };
    }

    if (s < b * 60) {
      return {
        kind: "lesson",
        day: now.day,
        i,
        target: b * 60,
        start: a * 60,
        end: b * 60
      };
    }
  }

  for (let offset = 1; offset <= 7; offset++) {
    const day = (now.day + offset) % 7;

    if (week[day].lessons.length) {
      return {
        kind: lessons.length ? "done" : "rest",
        day,
        i: 0,
        target: offset * 86400 + times(1)[0].a * 60,
        offset
      };
    }
  }

  return { kind: "empty" };
}

function clock(seconds) {
  seconds = Math.max(0, Math.floor(seconds));

  const days = Math.floor(seconds / 86400);

  return (
    (days ? days + "д " : "") +
    [
      Math.floor(seconds % 86400 / 3600),
      Math.floor(seconds % 3600 / 60),
      seconds % 60
    ]
      .map(n => String(n).padStart(2, "0"))
      .join(":")
  );
}

function toast(text) {
  $("toast").textContent = text;
  $("toast").classList.add("show");

  clearTimeout(toastTimer);

  toastTimer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 3500);
}

/* Тема и анимации */

function applyAppearance() {
  document.documentElement.dataset.theme =
    theme === "light" ? "light" : "dark";

  document.documentElement.classList.toggle(
    "still",
    low || motion.matches
  );

  $("themeBtn").innerHTML = theme === "light"
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15A8.5 8.5 0 0 1 9 3.5 8.5 8.5 0 1 0 20.5 15Z"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';

  $("themeBtn").setAttribute(
    "aria-label",
    theme === "light"
      ? "Включить тёмную тему"
      : "Включить светлую тему"
  );

  $("lowMotion").checked = low;

  document.querySelector('meta[name="theme-color"]').content =
    theme === "light" ? "#eef1f6" : "#0a0e18";
}

/* Дни текущей недели */

function renderTabs() {
  const now = localNow();

  $("days").innerHTML = week.map((d, i) => {
    const date = new Date(now.date);

    date.setUTCDate(
      date.getUTCDate() - now.day + i
    );

    return `
      <button
        class="day ${selected === i ? "active" : ""}
        ${i === now.day ? "is-today" : ""}"
        data-day="${i}"
        aria-pressed="${selected === i}"
        aria-label="${esc(d.name)}"
      >
        <span>${esc(d.short)}</span>
        <b>${date.getUTCDate()}</b>
        <i></i>
      </button>
    `;
  }).join("");
}

/* Карточки занятий */

function renderSchedule() {
  const now = localNow();
  const current = state(now);

  const query = $("search").value
    .trim()
    .toLocaleLowerCase("ru");

  const list = view === "week"
    ? week.map((_, i) => i)
    : [selected];

  $("scheduleTitle").textContent =
    view === "week"
      ? "Твоя неделя"
      : week[selected].name;

  $("days").hidden = view === "week";

  $("schedule").classList.toggle(
    "week-grid",
    view === "week"
  );

  let visibleCount = 0;
  $("schedule").innerHTML = list.map(day => {
    const lessons = week[day].lessons;
    const ts = times(lessons.length);

    const cards = lessons.map((subject, i) => {
      const t = teachers[subject] || {};
      const key = `note_${day}_${i + 1}`;

      const note = typeof notes[key] === "string"
        ? notes[key]
        : "";

      const searchable = [
        subject,
        t.name,
        t.cabinet,
        note
      ].join(" ").toLocaleLowerCase("ru");

      if (query && !searchable.includes(query)) {
        return "";
      }

      const live =
        day === now.day &&
        current.kind === "lesson" &&
        current.i === i;

      const past =
        day === now.day &&
        now.seconds >= ts[i].b * 60;

      if(scheduleFilter === "notes" && !note.trim()) return "";
      if(scheduleFilter === "remaining" && (past || (view === "week" && day < now.day) || (view === "day" && day < now.day))) return "";
      visibleCount++;
      const room = t.cabinet && t.cabinet !== "-"
        ? "Каб. " + esc(t.cabinet)
        : "Кабинет не указан";

      return `
        <article
          class="lesson ${live ? "live" : ""}
          ${past ? "past" : ""}"
          style="--i:${i}"
        >
          <div class="lesson-number">
            ${String(i + 1).padStart(2, "0")}
          </div>

          <button
            class="subject"
            data-teacher="${day}:${i}"
          >
            <strong>${esc(subject)}</strong>

            <span>
              ${hm(ts[i].a)} — ${hm(ts[i].b)} · ${room}
            </span>

            ${live ? "<em>Сейчас идёт</em>" : past ? "<em class=\"finished-label\">✓ Завершён</em>" : ""}
          </button>

          <button
            class="note-button ${note ? "filled" : ""}"
            data-note="${day}:${i}"
            aria-label="Заметка: ${esc(subject)}"
          >
            ${note ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16-1 5 5-1L20 8l-4-4L4 16Zm10-10 4 4"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'}
          </button>

          ${
            note
              ? `<p class="note-preview ${taskDone[key] === note ? "note-complete" : ""}">${taskDone[key] === note ? "✓ " : ""}${esc(note)}</p>`
              : ""
          }
        </article>
      `;
    }).join("");

    const empty = `
      <div class="empty">
        <span>${query ? "⌕" : "☁"}</span>
        <h3>${query || scheduleFilter !== "all" ? "Нет подходящих уроков" : "День для себя"}</h3>
        <p>
          ${
            query || scheduleFilter !== "all"
              ? "Измени поиск или фильтр."
              : "На этот день занятий нет."
          }
        </p>
      </div>
    `;

    return `
      <section class="day-group">
        ${
          view === "week"
            ? `
              <h3>
                ${esc(week[day].name)}
                <small>${lessons.length} ур.</small>
              </h3>
            `
            : ""
        }

        ${cards || empty}
      </section>
    `;
  }).join("");

  setText("resultCount",visibleCount + " ур.");
  document.querySelectorAll("[data-filter]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.filter===scheduleFilter)));
  updateTools();
  $("durationHint").textContent = duration === 45
    ? "Обычные звонки · большая перемена после 3-го урока"
    : "Сокращённые звонки · перемены по 5 минут";

  document.querySelectorAll("[data-duration]").forEach(b => {
    const active = +b.dataset.duration === duration;

    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });
}

/* Обновление таймера без пересоздания карточек каждую секунду */

function tick(force = false) {
  const now = localNow();
  const s = state(now);

  const lessons = week[now.day].lessons;
  const ts = times(lessons.length);

  const subject = s.day === undefined
    ? ""
    : week[s.day].lessons[s.i];

  setText("greeting", now.hour < 5 ? "Доброй ночи." :
    now.hour < 12 ? "Доброе утро." :
    now.hour < 18 ? "Добрый день." :
    "Добрый вечер.");

  setText("date", dateFormatter.format(now.date));

  setText("liveClock", clock(now.seconds));

  const titles = {
    lesson: subject,
    break: "Перемена. Время отдыха.",
    before: "Начнём с хорошего.",
    done: "На сегодня всё.",
    rest: "Сегодня без уроков.",
    empty: "Пока без занятий."
  };

  const tags = {
    lesson: "СЕЙЧАС НА УРОКЕ",
    break: "ВРЕМЯ ПЕРЕМЕНЫ",
    before: "ДО ПЕРВОГО УРОКА",
    done: "УЧЕБНЫЙ ДЕНЬ ЗАВЕРШЁН",
    rest: "ВЫХОДНОЙ",
    empty: "РАСПИСАНИЕ ПУСТО"
  };

  const hero = document.querySelector(".hero");
  if (hero.dataset.state !== s.kind || $("heroTitle").textContent !== titles[s.kind]) {
    hero.dataset.state = s.kind;
    hero.classList.remove("state-change");
    requestAnimationFrame(() => hero.classList.add("state-change"));
  }
  setText("heroTitle", titles[s.kind]);
  setText("status", tags[s.kind]);

  setText("timer", s.target === undefined
    ? "—"
    : clock(s.target - now.seconds));

  setText("timerLabel", s.kind === "lesson"
    ? "до конца урока"
    : "до следующего занятия");

  setText("heroSub", s.kind === "lesson"
    ? `Урок ${s.i + 1} из ${lessons.length} · кабинет ${
        teachers[subject]?.cabinet || "не указан"
      }`
    : subject
      ? `${
          s.offset
            ? week[s.day].name + " · "
            : "Далее: "
        }${subject} · ${hm(times(s.i + 1)[s.i].a)}`
      : "Добавь занятия в data.js");

  const fraction =
    s.kind === "lesson" || s.kind === "break"
      ? (now.seconds - s.start) / (s.end - s.start)
      : s.kind === "done" ? 1 : 0;

  $("progress").style.width =
    `${Math.min(100, Math.max(0, fraction * 100))}%`;

  const pct = Math.round(Math.min(1, Math.max(0, fraction)) * 100);
  const ring = $("ringProgress");
  if (ring) ring.style.strokeDashoffset = String(100 - pct);
  setText("ringPercent", pct + "%");
  setText("ringCaption", s.kind === "lesson" ? "урок" : s.kind === "break" ? "перемена" : "этап");
  setText("heroStage", s.kind === "lesson" ? "Урок " + (s.i + 1) + " / " + lessons.length : s.kind === "break" ? "Перерыв" : s.kind === "before" ? "Ожидание" : "Свободное время");

  const completed = ts.filter(
    t => now.seconds >= t.b * 60
  ).length;

  setText("completed", `${completed} / ${lessons.length}`);

  const dailyProgress = $("dailyProgress");
  if (dailyProgress) {
    if (dailyProgress.max !== Math.max(1, lessons.length)) dailyProgress.max = Math.max(1, lessons.length);
    if (dailyProgress.value !== completed) dailyProgress.value = completed;
    setText("dailyPercent", lessons.length ? Math.round(completed / lessons.length * 100) + "%" : "—");
  }

  setText("finish", ts.length
    ? hm(ts[ts.length - 1].b)
    : "Выходной");

  setText("noteCount", Object.values(notes).filter(
    v => typeof v === "string" && v.trim()
  ).length);

  setText("nextLesson", s.kind === "lesson"
    ? lessons[s.i + 1] || "После урока свободен"
    : subject || "Нет занятий");

  const stamp =
    `${now.key}|${s.kind}|${s.i}|${duration}`;

  if (force || stamp !== lastStamp) {
    const oldDay = lastStamp.split("|")[0];

    if (oldDay && oldDay !== now.key) {
      selected = now.day;
    }

    lastStamp = stamp;

    renderTabs();
    renderSchedule();
  }
}

/* Заметки */

function openNote(day, i) {
  noteId = `note_${day}_${i + 1}`;

  $("noteTitle").textContent = week[day].lessons[i];

  $("noteCaption").textContent =
    `${week[day].name} · урок ${i + 1}. ` +
    "Постоянная заметка, хранится на этом устройстве.";

  $("noteText").value = typeof notes[noteId] === "string"
    ? notes[noteId]
    : "";

  $("noteDialog").showModal();
  $("noteText").focus();
}

/* Преподаватели */

function openTeacher(day, i) {
  const subject = week[day].lessons[i];
  const t = teachers[subject] || {};

  $("teacherTitle").textContent = subject;

  $("teacherName").textContent =
    t.name && t.name !== "-"
      ? t.name
      : "Имя преподавателя пока не указано";

  $("teacherRoom").textContent =
    "Кабинет: " +
    (
      t.cabinet && t.cabinet !== "-"
        ? t.cabinet
        : "не указан"
    );

  const phone = String(t.phone || "")
    .replace(/[^\d+]/g, "");

  $("teacherPhone").textContent =
    phone || "Телефон не указан";

  $("teacherLinks").innerHTML = phone
    ? `
      <a class="primary" href="tel:${esc(phone)}">
        Позвонить
      </a>

      <a
        class="secondary"
        href="https://wa.me/${phone.replace(/\D/g, "")}"
        target="_blank"
        rel="noopener noreferrer"
      >
        WhatsApp
      </a>
    `
    : "";

  $("teacherDialog").showModal();
}


$("days").addEventListener("click", e => {
  const b = e.target.closest("[data-day]");
  if (!b) return;

  selected = +b.dataset.day;

  renderTabs();
  renderSchedule();
});

$("schedule").addEventListener("click", e => {
  const b = e.target.closest("[data-note],[data-teacher]");
  if (!b) return;

  const isNote = b.hasAttribute("data-note");

  const [d, i] = (
    isNote ? b.dataset.note : b.dataset.teacher
  ).split(":").map(Number);

  if (isNote) {
    openNote(d, i);
  } else {
    openTeacher(d, i);
  }
});

$("durations").addEventListener("click", e => {
  const b = e.target.closest("[data-duration]");
  if (!b) return;

  duration = +b.dataset.duration;

  persist("tlAppDuration", duration);
  tick(true);
});

function setView(value) {
  view = value;

  document.querySelectorAll("[data-view]").forEach(b => {
    const active = b.dataset.view === view;

    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });

  renderSchedule();
}

document.querySelectorAll("[data-view]").forEach(b => {
  b.onclick = () => setView(b.dataset.view);
});

$("todayBtn").onclick = () => {
  selected = localNow().day;
  scheduleFilter = "all";
  $("search").value = "";
  setView("day");
  renderTabs();

  $("planner").scrollIntoView({
    behavior: low || motion.matches ? "instant" : "smooth"
  });
};

$("search").addEventListener("input", renderSchedule);

$("saveNote").onclick = () => {
  const text = $("noteText").value.trim();

  if(notes[noteId] !== text && Object.prototype.hasOwnProperty.call(taskDone,noteId)){
    delete taskDone[noteId];persist("tlSchoolDoneNotes",taskDone);
  }
  if (text) {
    notes[noteId] = text;
  } else {
    delete notes[noteId];
  }

  const saved = persist("tlScheduleNotes", notes);

  $("noteDialog").close();
  tick(true);
  if($("tasksDialog").open)renderTasks();

  if (saved) {
    const button = Array.from(document.querySelectorAll("[data-note]")).find(b => { const [d,i] = b.dataset.note.split(":").map(Number); return `note_${d}_${i+1}` === noteId; });
    if (button && !low && !motion.matches && button.animate) button.animate([{transform:"scale(.8)"},{transform:"scale(1.18)"},{transform:"scale(1)"}],{duration:380,easing:"ease-out"});
    toast(text ? "Заметка сохранена" : "Заметка удалена");
  }
};

$("themeBtn").onclick = () => {
  theme = theme === "dark" ? "light" : "dark";

  persist("tlTheme", theme);
  applyAppearance();
};

$("settingsBtn").onclick = () => {
  $("settingsDialog").showModal();
};

$("lowMotion").onchange = e => {
  low = e.target.checked;

  persist("tlLow", low);
  applyAppearance();
};

motion.addEventListener("change", applyAppearance);

document.querySelectorAll("[data-close]").forEach(b => {
  b.onclick = () => b.closest("dialog").close();
});

document.querySelectorAll("dialog").forEach(d => {
  d.addEventListener("click", e => {
    if (e.target !== d) return;

    const r = d.getBoundingClientRect();

    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    ) {
      d.close();
    }
  });
});

/* Скачивание расписания */

$("exportBtn").onclick = () => {
  const text = week.map((d, day) => {
    const rows = d.lessons.map((name, i) => {
      const t = times(d.lessons.length)[i];
      const note = notes[`note_${day}_${i + 1}`];

      return (
        `${i + 1}. ${hm(t.a)}–${hm(t.b)} ${name}` +
        (
          typeof note === "string" && note
            ? "\n   " + note
            : ""
        )
      );
    }).join("\n");

    return d.name + "\n" + rows;
  }).join("\n\n");

  const url = URL.createObjectURL(
    new Blob(
      ["TL Schedules\nВремя: Кыргызстан\n\n" + text],
      { type: "text/plain;charset=utf-8" }
    )
  );

  const a = document.createElement("a");

  a.href = url;
  a.download = "TL-Schedules.txt";

  document.body.append(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* Печать всей недели */

$("printBtn").onclick = () => {
  $("settingsDialog").close();
  $("search").value = "";
  scheduleFilter = "all";
  setView("week");
  window.print();
};


function network() {
  $("network").textContent = navigator.onLine ? "Сеть доступна" : "Офлайн · локальные данные";
  document.documentElement.classList.toggle("is-offline",!navigator.onLine);
}

addEventListener("online", network);
addEventListener("offline", network);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    tick(true);
  }
});


document.querySelectorAll("[data-filter]").forEach(b=>b.addEventListener("click",()=>{
  scheduleFilter=b.dataset.filter;renderSchedule();
}));
$("nextDayBtn").onclick=()=>{
  const next=nextSchoolDay(localNow().day);if(!next)return;
  selected=next.day;scheduleFilter="all";$("search").value="";setView("day");renderTabs();
  $("planner").scrollIntoView({behavior:low||motion.matches?"instant":"smooth"});
};
function openTasks(){renderTasks();$("tasksDialog").showModal();}
$("notesBtn").onclick=openTasks;
$("allNotesBtn").onclick=openTasks;
$("bellBtn").onclick=()=>{renderBells();$("bellDialog").showModal();};
$("taskList").addEventListener("change",e=>{
  const key=e.target.dataset.task;if(!key||typeof notes[key]!=="string")return;
  if(e.target.checked)taskDone[key]=notes[key];else delete taskDone[key];
  const saved=persist("tlSchoolDoneNotes",taskDone);
  renderTasks();renderSchedule();
  const control=[...$("taskList").querySelectorAll("[data-task]")].find(x=>x.dataset.task===key);
  if(control)control.focus({preventScroll:true});
  if(saved)toast(e.target.checked?"Задание выполнено":"Задание возвращено");
});
$("taskList").addEventListener("click",e=>{
  const b=e.target.closest("[data-edit-task]");if(!b)return;
  const [d,i]=b.dataset.editTask.split(":").map(Number);openNote(d,i);
});
applyAppearance();
network();
tick(true);

const launch = $("launch");
if (launch) {
  if (low || motion.matches) launch.hidden = true;
  else {
    setTimeout(() => {
      launch.classList.add("ready");
      setTimeout(() => { launch.hidden = true; }, 430);
    }, 550);
  }
}

setInterval(() => {
  if (!document.hidden) {
    tick();
  }
}, 1000);


/* Motion is decorative only: no data or schedule changes. */
const heroSurface = document.querySelector(".hero");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
let lightFrame = 0;
let lightX = 0, lightY = 0;
heroSurface.addEventListener("pointermove", e => {
  if (low || motion.matches || !finePointer.matches) return;
  lightX = e.clientX; lightY = e.clientY;
  if (lightFrame) return;
  lightFrame = requestAnimationFrame(() => {
    lightFrame = 0;
    const bounds = heroSurface.getBoundingClientRect();
    heroSurface.style.setProperty("--mx", ((lightX - bounds.left) / bounds.width * 100).toFixed(1) + "%");
    heroSurface.style.setProperty("--my", ((lightY - bounds.top) / bounds.height * 100).toFixed(1) + "%");
  });
});
heroSurface.addEventListener("pointerleave", () => {
  if (lightFrame) cancelAnimationFrame(lightFrame);
  lightFrame = 0;
  heroSurface.style.removeProperty("--mx");
  heroSurface.style.removeProperty("--my");
});
const navLinks = [...document.querySelectorAll(".quick-nav a")];
function updateNavigation() {
  const planner = $("planner").getBoundingClientRect();
  const header = document.querySelector(".topbar").getBoundingClientRect();
  const threshold = matchMedia("(max-width: 900px)").matches ? header.bottom + 48 : 110;
  const active = planner.top <= threshold ? "#planner" : "#day-overview";
  navLinks.forEach(link => {
    if (link.getAttribute("href") === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
let navigationFrame = 0;
addEventListener("scroll", () => {
  if (navigationFrame) return;
  navigationFrame = requestAnimationFrame(() => {
    navigationFrame = 0;
    updateNavigation();
  });
}, {passive:true});
addEventListener("resize", updateNavigation, {passive:true});
updateNavigation();
document.addEventListener("click", e => {
  if (low || motion.matches) return;
  const control = e.target.closest(".primary, .secondary, .icon, .durations button, .segmented button");
  if (!control || !control.animate) return;
  control.animate([{transform:"scale(.95)"},{transform:"scale(1.025)"},{transform:"scale(1)"}],
    {duration:280,easing:"cubic-bezier(.2,.8,.2,1)"});
});

/* Short, non-blocking touch feedback; no continuous repaint loops. */
document.addEventListener("pointerdown",e=>{
 if(low||motion.matches)return;
 const b=e.target.closest(".tool-tile,.primary,.day,.schedule-filters button");
 if(!b||b.disabled)return;
 const r=b.getBoundingClientRect();const ripple=document.createElement("span");
 ripple.className="tap-wave";ripple.style.left=(e.clientX-r.left)+"px";ripple.style.top=(e.clientY-r.top)+"px";b.append(ripple);
 ripple.addEventListener("animationend",()=>ripple.remove(),{once:true});setTimeout(()=>ripple.remove(),700);
});
