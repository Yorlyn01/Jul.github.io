const lessons = [
  {
    number: "01", category: "报价设置", duration: "1:28",
    title: "纸价变了，老单怎么报？",
    description: "把 300 克白卡设为 4,200 元/吨，分别填好开机费和每千张版费，再把五万张老单重新算一遍。",
    chapters: [[20.8, "打开价格体系"], [27.44, "按吨设置纸价"], [40.04, "分开设置开机费和版费"], [60.04, "回到报价重算老单"]],
  },
  {
    number: "02", category: "包装盒模型", duration: "2:28",
    title: "盒子这么小，怎么这么费纸？",
    description: "从盒型库选反插盒，设置盒子尺寸和纸厚，预览贴图与 3D 试折，再用展开刀模算纸张用量。",
    chapters: [[34.16, "在盒型库找反插盒"], [62.88, "看懂展开刀模"], [79.12, "贴图与 3D 试折"], [97, "用刀模排版算用纸"]],
  },
  {
    number: "03", category: "自由嵌套", duration: "1:59",
    title: "挂钩怎么排，6 个变 8 个",
    description: "用同一款挂钩真实刀模做两种排版，对比同向网格与正反对插的纸张用量，并核算白卡和灰板。",
    chapters: [[20.64, "导入挂钩刀模"], [46.52, "真实刀模同向网格"], [59.12, "自由嵌套与正反对插"], [92.60, "分层比较用料"]],
  },
  {
    number: "04", category: "自动拼版", duration: "2:39",
    title: "3 款刀模，怎么拼一版？",
    description: "把三款刀模放在一个文件里，一次导入、自由嵌套，再看 CorelDRAW 如何自动拼好大版、画角线、写版头并命名保存。",
    chapters: [[17.96, "三款刀模在一个文件里分组"], [51.80, "自由嵌套并核对各款数量"], [89.80, "CorelDRAW 自动拼成大版"], [110.96, "自动画角线"], [120.36, "自动写入版头"], [132.04, "自动命名并保存"], [143.40, "自动校对与签样"]],
  },
];

const byId = id => document.getElementById(id);
const video = byId("lesson-video");
const mediaBase = video.dataset.videoBase || "assets/";
const playButton = byId("play-video");
const playError = byId("play-error");
const playlist = byId("episodes");
const chapters = byId("chapter-list");
const fallback = lessons.at(-1);
let activeLesson;

function coverFor(lesson) {
  return "assets/cover-" + lesson.number + ".webp";
}

function formatTime(seconds) {
  const whole = Math.round(seconds);
  return String(Math.floor(whole / 60)).padStart(2, "0") + ":" + String(whole % 60).padStart(2, "0");
}

function updatePlayButton() {
  playButton.hidden = !video.paused || video.currentTime > 0;
}

async function playFrom(seconds) {
  playError.hidden = true;
  try {
    // An early seek sets the initial playback position while metadata loads.
    if (seconds !== undefined) video.currentTime = seconds;
    await video.play();
  } catch (error) {
    if (error.name === "AbortError") return;
    playError.textContent = "这集暂时无法播放。可以刷新页面后重试。";
    playError.hidden = false;
  }
}

function selectLesson(lesson, { announce = false } = {}) {
  if (lesson === activeLesson) return;
  const alreadyInitialized = Boolean(activeLesson);
  activeLesson = lesson;
  document.title = "第 " + lesson.number + " 集 · 视频教程 · Yorlyn";
  byId("lesson-meta").textContent = "第 " + lesson.number + " 集  ·  " + lesson.category;
  byId("lesson-title").textContent = lesson.title;
  byId("lesson-description").textContent = lesson.description;
  video.setAttribute("aria-label", lesson.title);
  if (alreadyInitialized || lesson !== fallback) {
    video.pause();
    video.poster = coverFor(lesson);
    video.src = mediaBase + "episode-" + lesson.number + ".mp4";
    video.load();
  }
  playButton.hidden = false;
  playError.hidden = true;

  for (const link of playlist.querySelectorAll("a")) {
    const isCurrent = link.dataset.episode === lesson.number;
    if (isCurrent) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
  chapters.replaceChildren();
  lesson.chapters.forEach(([seconds, title]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chapter";
    button.dataset.seconds = seconds;
    const time = document.createElement("time");
    time.dateTime = "PT" + seconds + "S";
    time.textContent = formatTime(seconds);
    const label = document.createElement("span");
    label.textContent = title;
    button.append(time, label);
    button.addEventListener("click", () => {
      if (window.matchMedia("(max-width: 870px)").matches) video.scrollIntoView({block: "center"});
      void playFrom(seconds);
    });
    chapters.append(button);
  });
  if (announce && matchMedia("(max-width: 870px)").matches) byId("lesson-title").scrollIntoView({block: "start"});
}

for (const lesson of lessons) {
  const entry = document.createElement("a");
  entry.href = "#episode-" + lesson.number;
  entry.className = "episode";
  entry.dataset.episode = lesson.number;
  const thumbnail = document.createElement("span");
  thumbnail.className = "thumbnail";
  const img = document.createElement("img");
  img.width = 160; img.height = 90; img.alt = ""; img.src = coverFor(lesson);
  const duration = document.createElement("time");
  duration.textContent = lesson.duration;
  thumbnail.append(img, duration);
  const caption = document.createElement("span");
  caption.className = "episode-caption";
  const meta = document.createElement("span");
  meta.className = "episode-meta";
  meta.textContent = "第 " + lesson.number + " 集  ·  " + lesson.category;
  const title = document.createElement("strong");
  title.className = "episode-title";
  title.textContent = lesson.title;
  caption.append(meta, title);
  entry.append(thumbnail, caption);
  playlist.append(entry);
  entry.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== entry.hash) history.pushState(null, "", entry.hash);
    selectLesson(lesson, {announce: true});
  });
}

function selectFromUrl() {
  selectLesson(lessons.find(lesson => location.hash === "#episode-" + lesson.number) || fallback);
}
document.querySelector(".jump-to-courses").addEventListener("click", event => {
  event.preventDefault();
  byId("syllabus").scrollIntoView({block:"start"});
  playlist.querySelector("[aria-current]")?.focus({preventScroll:true});
});
window.addEventListener("popstate", selectFromUrl);
window.addEventListener("hashchange", selectFromUrl);
playButton.addEventListener("click", () => void playFrom());
video.addEventListener("play", updatePlayButton);
video.addEventListener("pause", updatePlayButton);
video.addEventListener("ended", updatePlayButton);
video.addEventListener("timeupdate", () => {
  const buttons = [...chapters.children];
  const current = buttons.findLast(button => Number(button.dataset.seconds) <= video.currentTime);
  for (const button of buttons) {
    if (button === current) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
});
selectFromUrl();

