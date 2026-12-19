"use strict";

const $ = (id) => document.getElementById(id);
const setText = (id, value) => {
  const el = $(id);
  const next = String(value ?? "");
  if (el.textContent !== next) el.textContent = next;
};

const {
  appConfig: config,
  teachersDatabase: teachers,
  weekSchedule: week,
} = window.TL_APP_DATA;

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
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
  savedNotes && typeof savedNotes === "object" && !Array.isArray(savedNotes)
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
  hourCycle: "h23",
});
const dateFormatter = new Intl.DateTimeFormat("ru-RU", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

let weekOffset = 0;
let selected = localNow().day;
function selectNearest(day) {
  selected = day;
  weekOffset = 0;
  if (!week[day].lessons.length) selectNext(day);
}
function selectNext(day) {
  const next = nextSchoolDay(day);
  if (!next) return;
  selected = next.day;
  weekOffset = Math.floor((day + next.offset) / 7);
}
selectNearest(selected);
let view = "day";
let lastStamp = "";
let noteId = "";
let toastTimer;
let scheduleFilter = "all";
const savedTaskDone = read("tlSchoolDoneNotes", {});
let taskDone =
  savedTaskDone &&
  typeof savedTaskDone === "object" &&
  !Array.isArray(savedTaskDone)
    ? savedTaskDone
    : {};
function noteEntries() {
  return week.flatMap((d, day) =>
    d.lessons.flatMap((subject, i) => {
      const key = "note_" + day + "_" + (i + 1);
      const text = notes[key];
      return typeof text === "string" && text.trim()
        ? [{ day, i, key, subject, text, done: taskDone[key] === text }]
        : [];
    }),
  );
}
function nextSchoolDay(day) {
  for (let n = 1; n <= 7; n++) {
    const d = (day + n) % 7;
    if (week[d].lessons.length) return { day: d, offset: n };
  }
  return null;
}
function updateTools() {
  const now = localNow();
  const n = nextSchoolDay(now.day);
  if (n) {
    const date = dateAt(now, n.offset);
    const name = week[n.day].name;
    const label = name + " · " + formatDay(date);
    const short =
      week[n.day].short +
      " · " +
      date.toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      });
    $("nextDayBtn").title = "Следующий учебный день: " + label;
    $("nextDayLabel").innerHTML =
      "<span>" + esc(label) + "</span><span>" + esc(short) + "</span>";
  } else setText("nextDayLabel", "Нет занятий");
  $("nextDayBtn").disabled = !n;
  const entries = noteEntries(),
    left = entries.filter((x) => !x.done).length;
  setText("taskLabel", "Задания · " + left);
  setText("noteCount", left);
  $("noteCount").hidden = !left;
  setText("durationText", duration + " мин");
  $("durationBtn").setAttribute(
    "aria-label",
    "Длительность урока: " + duration + " мин",
  );
}

function renderTasks() {
  const entries = noteEntries().sort(
    (a, b) => Number(a.done) - Number(b.done) || a.day - b.day || a.i - b.i,
  );
  const done = entries.filter((x) => x.done).length;
  setText("taskProgressText", done + " из " + entries.length + " выполнено");
  $("taskProgress").max = Math.max(1, entries.length);
  $("taskProgress").value = done;
  $("taskList").innerHTML = entries.length
    ? entries
        .map(
          (x) =>
            `<article class="task-row ${x.done ? "task-done" : ""}"><label class="task-check"><input type="checkbox" data-task="${x.key}" ${x.done ? "checked" : ""} aria-label="Отметить: ${esc(x.subject)}"><span class="task-tick" aria-hidden="true">✓</span></label><button class="task-body" data-edit-task="${x.day}:${x.i}"><strong>${esc(x.subject)}</strong><small>${esc(week[x.day].name)} · урок ${x.i + 1}</small><span>${esc(x.text)}</span></button></article>`,
        )
        .join("")
    : '<div class="empty"><h3>Пока нет заданий</h3><p>Добавь заметку к любому уроку в расписании.</p></div>';
}
function renderBells() {
  const count = Math.max(0, ...week.map((d) => d.lessons.length));
  const ts = times(count);
  setText(
    "bellCaption",
    duration + " минут · все возможные уроки недели. Время Кыргызстана.",
  );
  $("bellList").innerHTML =
    ts
      .map(
        (t, i) =>
          `<div class="bell-row" style="--i:${i}"><b>${i + 1}</b><strong>${hm(t.a)} — ${hm(t.b)}</strong><small>${t.b - t.a} мин</small></div>${ts[i + 1] ? `<div class="bell-break">Перемена · ${ts[i + 1].a - t.b} мин</div>` : ""}`,
      )
      .join("") || '<div class="empty">Нет уроков</div>';
}

function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    toast(
      "Не удалось сохранить на устройстве. Данные доступны до закрытия страницы.",
    );
    return false;
  }
}

/* Время Кыргызстана независимо от часового пояса устройства */

function localNow(date = new Date()) {
  const p = Object.fromEntries(
    bishkekFormatter.formatToParts(date).map((x) => [x.type, x.value]),
  );

  const calendar = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));

  return {
    day: (calendar.getUTCDay() + 6) % 7,
    seconds: +p.hour * 3600 + +p.minute * 60 + +p.second,
    date: calendar,
    key: `${p.year}-${p.month}-${p.day}`,
    hour: +p.hour,
  };
}

const hm = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:` +
  String(minutes % 60).padStart(2, "0");

function times(count) {
  let start = config.BASE_START_TIME;

  return Array.from({ length: count }, (_, i) => {
    const fixed = duration === 45 && config.lessonTimesFixed[i];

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
        end: a * 60,
      };
    }

    if (s < b * 60) {
      return {
        kind: "lesson",
        day: now.day,
        i,
        target: b * 60,
        start: a * 60,
        end: b * 60,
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
        offset,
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
      Math.floor((seconds % 86400) / 3600),
      Math.floor((seconds % 3600) / 60),
      seconds % 60,
    ]
      .map((n) => String(n).padStart(2, "0"))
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
  document.documentElement.dataset.theme = theme === "light" ? "light" : "dark";

  document.documentElement.classList.toggle("still", low || motion.matches);

  $("themeBtn").innerHTML =
    theme === "light"
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15A8.5 8.5 0 0 1 9 3.5 8.5 8.5 0 1 0 20.5 15Z"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';

  $("themeBtn").setAttribute(
    "aria-label",
    theme === "light" ? "Включить тёмную тему" : "Включить светлую тему",
  );

  $("lowMotion").checked = low;

  document.querySelector('meta[name="theme-color"]').content =
    theme === "light" ? "#f3f5fe" : "#080a14";
}

const formatDay = (date) =>
  date.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
function dateAt(now, offset) {
  const date = new Date(now.date);
  date.setUTCDate(date.getUTCDate() + offset);
  return date;
}
function renderTabs() {
  const now = localNow();
  const monday = weekOffset * 7 - now.day;
  const start = dateAt(now, monday),
    end = dateAt(now, monday + 6);
  const rangeStart =
    start.getUTCMonth() === end.getUTCMonth()
      ? start.getUTCDate()
      : formatDay(start);
  setText(
    "weekRange",
    rangeStart +
      " – " +
      formatDay(end) +
      (end.getUTCFullYear() === now.date.getUTCFullYear()
        ? ""
        : " " + end.getUTCFullYear()),
  );
  $("days").innerHTML = week
    .map((day, i) => {
      const date = dateAt(now, monday + i);
      const today = weekOffset === 0 && i === now.day;
      return `<button class="day ${selected === i ? "active" : ""} ${today ? "is-today" : ""}" data-day="${i}"
     aria-pressed="${selected === i}" ${today ? 'aria-current="date"' : ""}
     title="${esc(day.name)}, ${formatDay(date)}" aria-description="${esc(day.name)}, ${formatDay(date)}">
     <span>${esc(day.short)}</span> <b>${date.getUTCDate()}</b><i></i></button>`;
    })
    .join("");
}

const symbols = {
  book: '<path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/>',
  math: '<path d="M4 7h6M7 4v6m5-3h7M4 15l6 6m0-6-6 6m10-5h6m-6 4h6"/>',
  flask: '<path d="M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  sport: '<path d="m7 17 10-10M4 13l7 7M2 16l6 6M13 4l7 7m-4-9 6 6"/>',
  leaf: '<path d="M5 18C-2 4 13 7 20 3c1 13-4 20-15 15ZM3 21l11-11"/>',
  atom: '<ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(45 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-45 12 12)"/><circle cx="12" cy="12" r="1"/>',
  pen: '<path d="m5 15-1 5 5-1L21 7l-4-4ZM14 6l4 4"/>',
};
function subjectIcon(subject) {
  const type =
    {
      Математика: "math",
      Химия: "flask",
      Физика: "atom",
      Биология: "leaf",
      Физкультура: "sport",
      География: "globe",
      "Иностранный язык": "globe",
      "Русский язык": "pen",
      "Кыргыз тили": "pen",
    }[subject] || "book";
  return `<span class="subject-icon ${type}"><svg viewBox="0 0 24 24" aria-hidden="true">${symbols[type]}</svg></span>`;
}

/* Карточки занятий */

function renderSchedule() {
  const now = localNow();
  const current = state(now);

  const query = $("search").value.trim().toLocaleLowerCase("ru");

  const list = view === "week" ? week.map((_, i) => i) : [selected];

  $("scheduleTitle").textContent =
    view === "week" ? "Вся неделя" : week[selected].name;

  $("days").hidden = view === "week";

  $("schedule").classList.toggle("week-grid", view === "week");

  let visibleCount = 0;
  $("schedule").innerHTML = list
    .map((day) => {
      const lessons = week[day].lessons;
      const ts = times(lessons.length);

      const cards = lessons
        .map((subject, i) => {
          const t = teachers[subject] || {};
          const key = `note_${day}_${i + 1}`;

          const note = typeof notes[key] === "string" ? notes[key] : "";

          const searchable = [subject, t.name, t.cabinet, note]
            .join(" ")
            .toLocaleLowerCase("ru");

          if (query && !searchable.includes(query)) {
            return "";
          }

          const relativeDay = weekOffset * 7 + day - now.day;
          const live =
            !relativeDay && current.kind === "lesson" && current.i === i;
          const past =
            relativeDay < 0 || (!relativeDay && now.seconds >= ts[i].b * 60);
          if (scheduleFilter === "notes" && !note.trim()) return "";
          if (scheduleFilter === "remaining" && past) return "";
          visibleCount++;
          const room =
            !t.cabinet || t.cabinet === "-"
              ? "Кабинет не указан"
              : /^\d/.test(t.cabinet)
                ? "Каб. " + esc(t.cabinet)
                : esc(t.cabinet);
          return `<article class="lesson ${live ? "live" : past ? "past" : ""}" style="--i:${i}">
       <button class="subject" data-teacher="${day}:${i}">
        <span class="lesson-number">${String(i + 1).padStart(2, "0")}</span>
        <span class="slot">${hm(ts[i].a)} <small>${hm(ts[i].b)}</small></span>
        ${subjectIcon(subject)}
        <span class="lesson-info"><strong>${esc(subject)}</strong>
        <span class="room">${room}</span></span>
        ${live ? '<em><span class="pulse"></span>Сейчас</em>' : past ? '<em class="finished-label">Завершён</em>' : ""}
       </button>
       <button class="note-button ${note ? "filled" : ""}" title="${note ? "Изменить" : "Добавить"} заметку" data-note="${day}:${i}" aria-label="Заметка: ${esc(subject)}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${note ? symbols.pen : '<path d="M12 5v14M5 12h14"/>'}</svg>
       </button>
       ${note ? `<p class="note-preview ${taskDone[key] === note ? "note-complete" : ""}">${taskDone[key] === note ? "✓ " : ""}${esc(note)}</p>` : ""}
      </article>`;
        })
        .join("");

      const empty = `
      <div class="empty">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18a4 4 0 0 1-.8-7.9 6.5 6.5 0 0 1 12.8 0A4 4 0 1 1 18 18Z"/></svg>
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

      if (view === "week" && !cards) return "";
      return `
      <section class="day-group">
        ${
          view === "week"
            ? `
              <h3>
                ${esc(week[day].name)}
                <small>${formatDay(dateAt(now, weekOffset * 7 + day - now.day))}</small>
              </h3>
            `
            : ""
        }

        ${cards || empty}
      </section>
    `;
    })
    .join("");

  if (view === "week" && !visibleCount)
    $("schedule").innerHTML =
      '<div class="empty"><h3>Нет подходящих уроков</h3><p>Измени поиск или фильтр.</p></div>';
  setText("resultCount", visibleCount);
  document
    .querySelectorAll("[data-filter]")
    .forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(b.dataset.filter === scheduleFilter),
      ),
    );
  updateTools();
  $("durationHint").textContent =
    duration === 45
      ? "Обычные звонки · большая перемена после 3-го урока"
      : "Сокращённые звонки · перемены по 5 минут";

  document.querySelectorAll("[data-duration]").forEach((b) => {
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

  const subject = s.day === undefined ? "" : week[s.day].lessons[s.i];

  const greeting =
    now.hour < 5
      ? "Доброй ночи"
      : now.hour < 12
        ? "Доброе утро"
        : now.hour < 18
          ? "Добрый день"
          : "Добрый вечер";
  setText("greeting", greeting + "!");
  const date = dateFormatter.format(now.date);
  setText("date", date[0].toUpperCase() + date.slice(1));
  setText("liveClock", clock(now.seconds));

  const active = s.kind === "lesson" || s.kind === "break";
  const hero = document.querySelector(".hero");
  const label = {
    lesson: "Идёт урок",
    break: "Перемена",
    before: "До занятий",
    done: "После уроков",
    rest: "Выходной",
    empty: "Нет занятий",
  };
  const title = {
    lesson: subject,
    break: "Время отдохнуть",
    before: "Скоро первый урок",
    done: "На сегодня всё!",
    rest: "Сегодня без уроков",
    empty: "Расписание пусто",
  };
  const until = {
    lesson: "до конца урока",
    break: "до конца перемены",
    before: "до первого урока",
    done: "до следующего урока",
    rest: "до начала занятий",
    empty: "",
  };
  const room = teachers[subject]?.cabinet;
  let description = "";
  if (s.kind === "lesson") {
    description = `Урок ${s.i + 1} из ${lessons.length}`;
    if (room && room !== "-")
      description += " · " + (/^\d/.test(room) ? "Каб. " : "") + room;
  } else if (subject) {
    description =
      (s.offset ? week[s.day].name + " · " : "Далее — ") +
      subject +
      " · " +
      hm(times(s.i + 1)[s.i].a);
  }
  if (
    hero.dataset.state !== s.kind ||
    $("heroTitle").textContent !== title[s.kind]
  ) {
    hero.dataset.state = s.kind;
    hero.classList.remove("state-change");
    requestAnimationFrame(() => hero.classList.add("state-change"));
  }
  setText("status", label[s.kind]);
  setText("heroTitle", title[s.kind]);
  setText("heroSub", description);
  setText(
    "timer",
    s.target === undefined ? "—" : clock(s.target - now.seconds),
  );
  setText("timerLabel", until[s.kind]);
  $("stageProgress").hidden = !active;
  if (active)
    $("progress").style.width =
      ((now.seconds - s.start) / (s.end - s.start)) * 100 + "%";

  const next = lessons[s.i + 1];
  $("lessonNext").hidden = s.kind !== "lesson";
  if (s.kind === "lesson")
    setText("lessonNext", next ? "Далее — " + next : "Последний урок");
  setText(
    "boardNext",
    s.kind === "lesson"
      ? next
        ? "Далее — " + next + " · " + hm(ts[s.i + 1].a)
        : "Последний урок на сегодня"
      : description,
  );
  setText("boardTime", "Бишкек · " + clock(now.seconds));

  const showWeek = !lessons.length;
  const count = showWeek
    ? week.reduce((n, d) => n + d.lessons.length, 0)
    : lessons.length;
  const completed = showWeek
    ? week.slice(0, now.day).reduce((n, d) => n + d.lessons.length, 0)
    : ts.filter((t) => now.seconds >= t.b * 60).length;
  const pct = count ? Math.round((completed / count) * 100) : 0;
  setText("summaryTitle", showWeek ? "Прогресс недели" : "Прогресс дня");
  setText("completed", completed + " из " + count);
  setText(
    "finish",
    ts.length
      ? "До " + hm(ts.at(-1).b)
      : subject
        ? "Старт в " + hm(times(1)[0].a)
        : "Выходной",
  );
  if ($("ringPercent").textContent !== pct + "%") {
    $("ringProgress").style.strokeDashoffset = String(100 - pct);
    setText("ringPercent", pct + "%");
  }

  const stamp = `${now.key}|${s.kind}|${s.i}|${duration}`;

  if (force || stamp !== lastStamp) {
    const oldDay = lastStamp.split("|")[0];

    if (oldDay && oldDay !== now.key) {
      selectNearest(now.day);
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

  $("noteText").value = typeof notes[noteId] === "string" ? notes[noteId] : "";

  $("noteDialog").showModal();
  $("noteText").focus();
}

/* Преподаватели */

function openTeacher(day, i) {
  const subject = week[day].lessons[i];
  const t = teachers[subject] || {};

  $("teacherTitle").textContent = subject;

  $("teacherName").textContent =
    t.name && t.name !== "-" ? t.name : "Имя преподавателя пока не указано";

  $("teacherRoom").textContent =
    "Кабинет: " + (t.cabinet && t.cabinet !== "-" ? t.cabinet : "не указан");

  const phone = String(t.phone || "").replace(/[^\d+]/g, "");

  $("teacherPhone").textContent = phone || "Телефон не указан";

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

$("days").addEventListener("click", (e) => {
  const b = e.target.closest("[data-day]");
  if (!b) return;

  selected = +b.dataset.day;
  renderTabs();
  $("days").querySelector(".active").focus({ preventScroll: true });
  renderSchedule();
});

$("schedule").addEventListener("click", (e) => {
  const b = e.target.closest("[data-note],[data-teacher]");
  if (!b) return;

  const isNote = b.hasAttribute("data-note");

  const [d, i] = (isNote ? b.dataset.note : b.dataset.teacher)
    .split(":")
    .map(Number);

  if (isNote) {
    openNote(d, i);
  } else {
    openTeacher(d, i);
  }
});

$("durations").addEventListener("click", (e) => {
  const b = e.target.closest("[data-duration]");
  if (!b) return;

  duration = +b.dataset.duration;

  persist("tlAppDuration", duration);
  tick(true);
  $("durationDialog").close();
});

function setView(value) {
  view = value;

  document.querySelectorAll("[data-view]").forEach((b) => {
    const active = b.dataset.view === view;

    b.classList.toggle("active", active);
    b.setAttribute("aria-pressed", String(active));
  });

  renderSchedule();
}

document.querySelectorAll("[data-view]").forEach((b) => {
  b.onclick = () => setView(b.dataset.view);
});

$("todayBtn").onclick = () => {
  weekOffset = 0;
  selected = localNow().day;
  scheduleFilter = "all";
  $("search").value = "";
  setView("day");
  renderTabs();

  $("planner").scrollIntoView({
    behavior: low || motion.matches ? "instant" : "smooth",
  });
};

$("search").addEventListener("input", renderSchedule);

$("saveNote").onclick = () => {
  const text = $("noteText").value.trim();

  if (
    notes[noteId] !== text &&
    Object.prototype.hasOwnProperty.call(taskDone, noteId)
  ) {
    delete taskDone[noteId];
    persist("tlSchoolDoneNotes", taskDone);
  }
  if (text) {
    notes[noteId] = text;
  } else {
    delete notes[noteId];
  }

  const saved = persist("tlScheduleNotes", notes);

  $("noteDialog").close();
  tick(true);
  if ($("tasksDialog").open) renderTasks();

  if (saved) {
    const button = Array.from(document.querySelectorAll("[data-note]")).find(
      (b) => {
        const [d, i] = b.dataset.note.split(":").map(Number);
        return `note_${d}_${i + 1}` === noteId;
      },
    );
    if (button && !low && !motion.matches && button.animate)
      button.animate(
        [
          { transform: "scale(.8)" },
          { transform: "scale(1.18)" },
          { transform: "scale(1)" },
        ],
        { duration: 380, easing: "ease-out" },
      );
    toast(text ? "Заметка сохранена" : "Заметка удалена");
  }
};

function toggleTheme() {
  theme = theme === "dark" ? "light" : "dark";

  persist("tlTheme", theme);
  applyAppearance();
}
$("themeBtn").onclick = (e) => {
  if (low || motion.matches || !document.startViewTransition)
    return toggleTheme();
  const rect = $("themeBtn").getBoundingClientRect();
  document.documentElement.style.setProperty(
    "--origin",
    rect.x + rect.width / 2 + "px " + (rect.y + rect.height / 2) + "px",
  );
  document.startViewTransition(toggleTheme);
};

$("settingsBtn").onclick = () => {
  $("settingsDialog").showModal();
};

$("lowMotion").onchange = (e) => {
  low = e.target.checked;

  persist("tlLow", low);
  applyAppearance();
};

motion.addEventListener("change", applyAppearance);

document.querySelectorAll("[data-close]").forEach((b) => {
  b.onclick = () => b.closest("dialog").close();
});

document.querySelectorAll("dialog").forEach((d) => {
  d.addEventListener("click", (e) => {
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
  const text = week
    .map((d, day) => {
      const rows = d.lessons
        .map((name, i) => {
          const t = times(d.lessons.length)[i];
          const note = notes[`note_${day}_${i + 1}`];

          return (
            `${i + 1}. ${hm(t.a)}–${hm(t.b)} ${name}` +
            (typeof note === "string" && note ? "\n   " + note : "")
          );
        })
        .join("\n");

      return d.name + "\n" + rows;
    })
    .join("\n\n");

  const url = URL.createObjectURL(
    new Blob(["TL Schedules\nВремя: Кыргызстан\n\n" + text], {
      type: "text/plain;charset=utf-8",
    }),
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
  const previous = { view, filter: scheduleFilter, query: $("search").value };
  window.addEventListener(
    "afterprint",
    () => {
      $("search").value = previous.query;
      scheduleFilter = previous.filter;
      setView(previous.view);
    },
    { once: true },
  );
  $("search").value = "";
  scheduleFilter = "all";
  setView("week");
  window.print();
};

function network() {
  $("network").textContent = navigator.onLine
    ? "Сеть доступна"
    : "Офлайн · локальные данные";
  document.documentElement.classList.toggle("is-offline", !navigator.onLine);
}

addEventListener("online", network);
addEventListener("offline", network);

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    tick(true);
  }
});

document.querySelectorAll("[data-filter]").forEach((b) =>
  b.addEventListener("click", () => {
    scheduleFilter = b.dataset.filter;
    renderSchedule();
  }),
);
$("nextDayBtn").onclick = () => {
  selectNext(localNow().day);
  scheduleFilter = "all";
  $("search").value = "";
  setView("day");
  renderTabs();
  $("planner").scrollIntoView({
    behavior: low || motion.matches ? "instant" : "smooth",
  });
};
function moveWeek(offset) {
  weekOffset += offset;
  renderTabs();
  renderSchedule();
}
$("previousWeek").onclick = () => moveWeek(-1);
$("followingWeek").onclick = () => moveWeek(1);
$("durationBtn").onclick = () => $("durationDialog").showModal();
$("showBells").onclick = () => {
  $("durationDialog").close();
  $("bellBtn").click();
};
const dashboard = document.querySelector(".dashboard");
const mainCard = document.querySelector(".hero");
$("expand").onclick = () => {
  $("boardBody").append(mainCard);
  $("board").showModal();
};
$("board").addEventListener("close", () => {
  dashboard.prepend(mainCard);
  $("expand").focus({ preventScroll: true });
});
function openTasks() {
  renderTasks();
  $("tasksDialog").showModal();
}
$("notesBtn").onclick = openTasks;
$("allNotesBtn").onclick = openTasks;
$("bellBtn").onclick = () => {
  renderBells();
  $("bellDialog").showModal();
};
$("taskList").addEventListener("change", (e) => {
  const key = e.target.dataset.task;
  if (!key || typeof notes[key] !== "string") return;
  if (e.target.checked) taskDone[key] = notes[key];
  else delete taskDone[key];
  const saved = persist("tlSchoolDoneNotes", taskDone);
  renderTasks();
  renderSchedule();
  const control = [...$("taskList").querySelectorAll("[data-task]")].find(
    (x) => x.dataset.task === key,
  );
  if (control) control.focus({ preventScroll: true });
  if (saved && e.target.checked && control) celebrate(control);
  if (saved)
    toast(e.target.checked ? "Задание выполнено" : "Задание возвращено");
});
$("taskList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-edit-task]");
  if (!b) return;
  const [d, i] = b.dataset.editTask.split(":").map(Number);
  openNote(d, i);
});
function celebrate(target) {
  if (low || motion.matches) return;
  const burst = document.createElement("span");
  burst.className = "burst";
  burst.setAttribute("aria-hidden", "true");
  for (let n = 0; n < 12; n++) {
    const particle = document.createElement("i");
    const angle = (Math.PI * n) / 6;
    const radius = 32 + Math.random() * 32;
    particle.style.setProperty("--x", Math.cos(angle) * radius + "px");
    particle.style.setProperty("--y", Math.sin(angle) * radius + "px");
    burst.append(particle);
  }
  target.parentElement.append(burst);
  setTimeout(() => burst.remove(), 900);
}
applyAppearance();
network();
tick(true);

setInterval(() => {
  if (!document.hidden) {
    tick();
  }
}, 1000);

/* Motion is decorative only: no data or schedule changes. */
const heroSurface = document.querySelector(".hero");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
let lightFrame = 0;
let lightX = 0,
  lightY = 0;
heroSurface.addEventListener("pointermove", (e) => {
  if (low || motion.matches || !finePointer.matches) return;
  lightX = e.clientX;
  lightY = e.clientY;
  if (lightFrame) return;
  lightFrame = requestAnimationFrame(() => {
    lightFrame = 0;
    const bounds = heroSurface.getBoundingClientRect();
    const dx = (lightX - bounds.left) / bounds.width - 0.5,
      dy = (lightY - bounds.top) / bounds.height - 0.5;
    heroSurface.style.setProperty("--dx", dx * 20 + "px");
    heroSurface.style.setProperty("--dy", dy * 14 + "px");
    heroSurface.style.setProperty("--tilt", dx * 9 + "deg");
    heroSurface.style.setProperty(
      "--mx",
      (((lightX - bounds.left) / bounds.width) * 100).toFixed(1) + "%",
    );
    heroSurface.style.setProperty(
      "--my",
      (((lightY - bounds.top) / bounds.height) * 100).toFixed(1) + "%",
    );
  });
});
heroSurface.addEventListener("pointerleave", () => {
  if (lightFrame) cancelAnimationFrame(lightFrame);
  lightFrame = 0;
  for (const key of ["--mx", "--dx", "--dy", "--tilt"])
    heroSurface.style.removeProperty(key);
  heroSurface.style.removeProperty("--my");
});
// A deterministic sky avoids layout changes on each visit.
const dust = document.createDocumentFragment();
let seed = 34;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
for (let i = 0; i < 125; i++) {
  const point = document.createElement("i");
  const size = i < 8 ? 2.8 : random() * 1.95 + 0.6;
  const x = i < 8 ? 42 + random() * 57 : random() * 100;
  if (i < 8) point.className = "glint";
  point.style.cssText =
    "top:" +
    random() * 100 +
    "%;left:" +
    x +
    "%;width:" +
    size +
    "px;height:" +
    size +
    "px;opacity:" +
    (random() * 0.68 + 0.12) +
    ";animation-delay:" +
    -random() * 5 +
    "s";
  dust.append(point);
}
document.querySelector(".dust").append(dust);
$("schedule").addEventListener("pointermove", (e) => {
  if (low || motion.matches || !finePointer.matches) return;
  const item = e.target.closest(".lesson");
  if (item)
    item.style.setProperty(
      "--x",
      e.clientX - item.getBoundingClientRect().left + "px",
    );
});
const navLinks = [...document.querySelectorAll(".quick-nav a")];
function updateNavigation() {
  const planner = $("planner").getBoundingClientRect();
  const header = document.querySelector(".topbar").getBoundingClientRect();
  const threshold = header.bottom + 48;
  const active =
    planner.top <= threshold ||
    (scrollY > 0 &&
      innerHeight + scrollY >= document.documentElement.scrollHeight - 3)
      ? "#planner"
      : "#day-overview";
  navLinks.forEach((link) => {
    if (link.hash === active) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
let navigationFrame = 0;
addEventListener(
  "scroll",
  () => {
    if (navigationFrame) return;
    navigationFrame = requestAnimationFrame(() => {
      navigationFrame = 0;
      updateNavigation();
    });
  },
  { passive: true },
);
addEventListener("resize", updateNavigation, { passive: true });
updateNavigation();
document.addEventListener("click", (e) => {
  if (low || motion.matches) return;
  const control = e.target.closest(
    ".primary, .secondary, .icon, .durations button, .segmented button",
  );
  if (!control || !control.animate) return;
  control.animate(
    [
      { transform: "scale(.95)" },
      { transform: "scale(1.025)" },
      { transform: "scale(1)" },
    ],
    { duration: 280, easing: "cubic-bezier(.2,.8,.2,1)" },
  );
});

/* Short, non-blocking touch feedback; no continuous repaint loops. */
document.addEventListener("pointerdown", (e) => {
  if (low || motion.matches) return;
  const b = e.target.closest(".wide,.primary,.day,.schedule-filters button");
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect();
  const ripple = document.createElement("span");
  ripple.className = "tap-wave";
  ripple.style.left = e.clientX - r.left + "px";
  ripple.style.top = e.clientY - r.top + "px";
  b.append(ripple);
  ripple.addEventListener("animationend", () => ripple.remove(), {
    once: true,
  });
  setTimeout(() => ripple.remove(), 700);
});
