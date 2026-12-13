(() => {
  const header = document.querySelector(".yorlyn-header.standalone");
  if (!header) return;
  const menuButton = header.querySelector(".menu-toggle");
  const nav = header.querySelector(".navigation");
  const languageButton = header.querySelector(".language");
  const tagline = header.querySelector(".masthead-note");
  const pageUsesLegacyTranslations = header.dataset.language === "legacy";
  const storedLanguage = () => {
    try { return localStorage.getItem("i18n_lang"); } catch { return null; }
  };
  let selected = storedLanguage() || (navigator.language.startsWith("zh") ? "zh" : "en");
  function setMenu(open) {
    nav.classList.toggle("is-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    menuButton.setAttribute("aria-label", selected === "zh"
      ? (open ? "关闭导航" : "打开导航")
      : (open ? "Close navigation" : "Open navigation"));
  }
  function updateLanguage() {
    const zh = selected === "zh";
    for (const link of nav.querySelectorAll("[data-zh]")) {
      link.textContent = zh ? link.dataset.zh : link.dataset.en;
    }
    nav.setAttribute("aria-label", zh ? "主导航" : "Main navigation");
    languageButton.querySelector(".language-active").textContent = zh ? "中文" : "EN";
    languageButton.querySelector(".language-other").textContent = zh ? "/ EN" : "/ 中文";
    languageButton.setAttribute("aria-label", zh ? "切换为英文导航" : "Switch to Chinese navigation");
    tagline.replaceChildren(...(zh
      ? ["连接", "印刷同行", "让好印刷发生"]
      : ["Connect", "with print people.", "Make good print."])
      .flatMap((line,index)=>index ? [document.createElement("br"),line] : [line]));
    setMenu(menuButton.getAttribute("aria-expanded") === "true");
  }
  menuButton.addEventListener("click", () => setMenu(menuButton.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", event => { if (event.target.closest("a")) setMenu(false); });
  header.addEventListener("keydown", event => {
    if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
      setMenu(false);
      menuButton.focus();
    }
  });
  languageButton.addEventListener("click", () => {
    selected = selected === "zh" ? "en" : "zh";
    try { localStorage.setItem("i18n_lang", selected); } catch {}
    updateLanguage();
    if (pageUsesLegacyTranslations && typeof window.switchLanguage === "function") window.switchLanguage(selected);
  });
  if (pageUsesLegacyTranslations) new MutationObserver(() => {
    selected = document.documentElement.lang.startsWith("zh") ? "zh" : "en";
    updateLanguage();
  }).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  updateLanguage();
})();
