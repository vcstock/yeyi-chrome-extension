(() => {
  const channel = "page-translator";
  const cfg = PageTranslatorProviders;
  const text = PageTranslatorText;
  const host = document.createElement("page-translator-panel");
  const shadow = host.attachShadow({mode: "closed"});
  const style = new CSSStyleSheet();
  const pageStyle = new CSSStyleSheet();
  style.replaceSync(PageTranslatorPanelStyle);
  pageStyle.replaceSync([
    "html:has(> page-translator-panel[data-size]){--page-translator-width:25vw}",
    "html:has(> page-translator-panel[data-size='wide']){--page-translator-width:50vw}",
    "html:has(> page-translator-panel[data-size]){width:calc(100% - var(--page-translator-width))!important;max-width:calc(100% - var(--page-translator-width))!important;min-width:0!important;margin-inline:0!important}",
    "html > page-translator-panel[data-size]{position:fixed!important;display:block!important;inset:0 0 0 auto!important;margin:0!important;padding:0!important;border:0!important;width:var(--page-translator-width)!important;height:100dvh!important;min-width:0!important;max-width:none!important;z-index:2147483647!important;visibility:visible!important;transform:none!important;contain:layout!important}",
    "@media(max-width:1079px){html:has(> page-translator-panel[data-size='narrow']){--page-translator-width:min(270px,60vw)}}",
    "@media(max-width:540px){html:has(> page-translator-panel[data-size='wide']){--page-translator-width:75vw}}"
  ].join("\n"));
  shadow.adoptedStyleSheets = [style];
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, pageStyle];

  const template = document.createElement("template");
  template.innerHTML = [
    '<section class="pane" aria-label="页译网页翻译" lang="zh-CN">',
    '  <header class="toolbar"><span class="mark">页译</span>',
    '    <button id="preview" type="button" aria-pressed="false">预览</button>',
    '    <button id="copy" type="button" title="复制不含样式和脚本的 HTML 源码">复制 HTML</button>',
    '    <button id="settings" class="icon" type="button" aria-label="模型设置" title="模型设置">⚙</button>',
    '    <button id="close" class="icon" type="button" aria-label="关闭翻译栏" title="关闭翻译栏">×</button>',
    '  </header>',
    '  <div class="controls">',
    '    <label><span class="sr">目标语言</span><select id="language"></select></label>',
    '    <button id="extract" type="button" title="重新识别正文，或提取在原网页选中的内容">重新提取</button>',
    '    <button id="translate" class="primary" type="button">翻译</button>',
    '  </div>',
    '  <p id="status" class="status" role="status" aria-live="polite"></p>',
    '  <div class="body" id="body" tabindex="0" aria-label="提取内容与译文">',
    '    <section id="web" class="web" aria-label="网页登录翻译" hidden>',
    '      <p id="web-progress"></p>',
    '      <div class="actions"><button id="prompt" type="button">复制提示词</button>',
    '        <button id="website" type="button">打开 AI 网页</button>',
    '        <button id="cancel" type="button">取消翻译</button></div>',
    '      <label><span class="sr">AI 网页回复</span><textarea id="reply" aria-describedby="web-progress web-reply-status" placeholder="将 AI 网页的完整回复粘贴到这里"></textarea></label>',
    '      <div class="actions"><button id="apply" class="primary" type="button">导入回复</button></div>',
    '      <p id="web-reply-status" role="status" hidden></p>',
    '    </section>',
    '    <div class="content" id="content"></div>',
    '  </div>',
    '  <section class="composer" aria-label="AI 翻译意见">',
    '    <details id="history" class="history" hidden><summary id="history-summary"></summary><ol id="history-list"></ol></details>',
    '    <form id="feedback">',
    '      <div class="selects">',
    '        <label><span class="caption">模型</span><select id="model"></select></label>',
    '        <label><span class="caption">接入方式</span><select id="mode"><option value="api">API Key</option><option value="web">网页登录</option></select></label>',
    '      </div>',
    '      <label><span class="sr">给 AI 的翻译意见</span><textarea id="notes" maxlength="4000" placeholder="给 AI 的意见，例如把 equity 统一译成「股权」，将要点改成列表。"></textarea></label>',
    '      <label id="vision-label" class="visual" hidden><input id="vision" type="checkbox">翻译图片文字</label>',
    '      <div class="composer-actions">',
    '        <div class="sponsor">广告：<a href="https://hy.chnmc.com/" target="_blank" rel="noopener noreferrer">经济管理文库：研究报告、企业研究和论文资料</a></div>',
    '        <button id="revise" type="submit" class="primary">提交并重译</button></div>',
    '    </form>',
    '  </section>',
    '</section>'
  ].join("\n");
  shadow.append(template.content.cloneNode(true));

  const $ = id => shadow.getElementById(id);
  const mode = $("mode");
  const model = $("model");
  const language = $("language");
  const vision = $("vision");
  let profiles = [];
  let preferencesLoaded = false;
  let wide = false;
  let source;
  let sourceUrl;
  let sourceIsSelection = false;
  let rendered;
  let job;
  let noteHistory = [];
  let displaysTranslation = false;
  let imagePreviews = new Map();
  let stale = false;

  function request(type, details = {}) {
    return chrome.runtime.sendMessage({channel, type, ...details}).then(response => {
      if (!response) throw new Error("扩展连接已断开，请刷新页面后重试。");
      if (response.error) throw new Error(response.error);
      return response.value;
    });
  }

  function status(message, kind = "") {
    $("status").textContent = message;
    $("status").dataset.kind = kind;
  }

  function options(select, items, selected) {
    select.replaceChildren(...items.map(([value, label]) => new Option(label, value)));
    if (items.some(([value]) => value === selected)) select.value = selected;
  }

  function activeProfile() {
    return profiles.find(profile => profile.id === model.value);
  }

  function selectedMode(profile, desired) {
    mode.querySelector('[value="web"]').disabled = !profile?.hasWeb;
    mode.value = desired === "web" && profile?.hasWeb ? "web" : "api";
    $("vision-label").hidden = mode.value !== "api" || !profile?.vision;
  }

  async function loadSettings() {
    const settings = await request("settings");
    const previous = model.value;
    const previousDefault = activeProfile()?.mode;
    profiles = settings.profiles;
    options(model, profiles.map(profile => [profile.id, profile.model ? profile.name + " · " + profile.model : profile.name]),
      previous || settings.profileId);
    if (!preferencesLoaded) options(language, cfg.languages.map(name => [name, name]), settings.language);
    const profile = activeProfile();
    selectedMode(profile, previous === model.value && previousDefault === profile?.mode ? mode.value : profile?.mode);
    preferencesLoaded = true;
    refresh();
  }

  function persist() {
    if (preferencesLoaded) request("preferences", {profileId: model.value, language: language.value}).catch(() => {});
  }

  function pageUrl() {
    return location.href;
  }

  function capture(range) {
    const size = host.dataset.size;
    delete host.dataset.size;
    let article;
    try {
      article = PageTranslatorExtract.extract(range);
    } finally {
      if (size) host.dataset.size = size;
    }
    const hasContent = article.textContent.trim() || article.querySelector("img");
    if (range && !hasContent) {
      status("选区里没有可提取的正文。请在原网页重新选择。", "error");
      return;
    }
    source = article;
    sourceUrl = pageUrl();
    sourceIsSelection = Boolean(range);
    rendered = source;
    displaysTranslation = false;
    imagePreviews = new Map();
    stale = false;
    noteHistory = [];
    render();
    if (hasContent) status(range ? "已提取网页选区，可以翻译或复制 HTML。" : "已提取原文。选择模型后点击「翻译」。");
    else status("没有提取到正文。页面加载后可重新提取，也可以在原网页选中正文后再点「重新提取」。");
  }

  function render(article = rendered, previews = imagePreviews) {
    const clone = article?.cloneNode(true);
    if (!clone) return;
    for (const link of clone.querySelectorAll(":scope > footer a[href]")) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    for (const image of clone.querySelectorAll("img")) {
      const original = previews.get(image.src);
      if (original) {
        const canvas = original.cloneNode();
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", image.alt || "已翻译图片");
        canvas.getContext("2d").drawImage(original, 0, 0);
        image.replaceWith(canvas);
        continue;
      }
      image.loading = "lazy";
      image.decoding = "async";
      image.addEventListener("error", () => {
        const caption = document.createElement("small");
        caption.textContent = image.alt ? "图片无法预览 · " + image.alt : "图片无法预览";
        image.replaceWith(caption);
      }, {once: true});
    }
    $("content").replaceChildren(clone);
    $("history").hidden = !noteHistory.length;
    $("history-summary").textContent = "已采用的翻译意见（" + noteHistory.length + "）";
    $("history-list").replaceChildren(...noteHistory.map(note => {
      const item = document.createElement("li");
      item.textContent = note;
      return item;
    }));
    refresh();
  }

  function refresh() {
    const ready = preferencesLoaded && Boolean(source && (source.textContent.trim() || source.querySelector("img")));
    $("translate").disabled = !ready && !job;
    $("extract").disabled = Boolean(job);
    $("revise").disabled = !ready || Boolean(job) || !$("notes").value.trim();
    const hasDraft = job?.mode === "web" && job.translated.size > 0;
    $("copy").disabled = hasDraft || !rendered || (!rendered.textContent.trim() && !rendered.querySelector("img"));
    $("web").hidden = job?.mode !== "web";
    const busy = Boolean(job);
    for (const input of [model, mode, language, vision, $("notes")]) input.disabled = busy;
    updateAction();
  }

  function updateAction() {
    const button = $("translate");
    if (job?.mode === "web") button.textContent = $("reply").value.trim() ? "导入回复" : "继续翻译";
    else button.textContent = job ? "取消翻译" : "翻译";
  }

  function toggle(show = !host.isConnected) {
    if (show) {
      if (!source || sourceUrl !== pageUrl() || stale) capture();
      host.dataset.size = wide ? "wide" : "narrow";
      document.documentElement.append(host);
      loadSettings().catch(error => status(error.message, "error"));
    } else {
      stop();
      host.remove();
    }
  }

  async function copy(value, label, task) {
    try {
      let copied = false;
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(value);
          copied = true;
        } catch { /* Fall back on pages that restrict the Clipboard API. */ }
      }
      if (!copied) {
        const previous = shadow.activeElement;
        const field = document.createElement("textarea");
        field.value = value;
        field.className = "clipboard";
        shadow.append(field);
        field.select();
        copied = document.execCommand("copy");
        field.remove();
        previous?.focus();
        if (!copied) throw new Error("复制失败。");
      }
      if (!task || isCurrent(task)) status(label);
    } catch {
      if (!task || isCurrent(task)) status("无法写入剪贴板。请检查浏览器的剪贴板权限后重试。", "error");
    }
  }

  function openApi(signal) {
    const port = chrome.runtime.connect({name: channel});
    let current;
    let disconnected = false;
    port.onMessage.addListener(message => {
      const waiting = current;
      current = null;
      if (!waiting) return;
      if (message.error) waiting.reject(new Error(message.error));
      else waiting.resolve(message.value);
    });
    port.onDisconnect.addListener(() => {
      disconnected = true;
      const reason = chrome.runtime.lastError?.message;
      current?.reject(new Error(reason ? "扩展连接中断，请重新翻译。" : "翻译连接已关闭。"));
      current = null;
    });
    function disconnect() {
      if (disconnected) return;
      disconnected = true;
      current?.reject(new DOMException("已取消", "AbortError"));
      current = null;
      port.disconnect();
    }
    signal.addEventListener("abort", disconnect, {once: true});
    return {
      send(profileId, prompt, image) {
        return new Promise((resolve, reject) => {
          if (disconnected) {
            reject(new Error("翻译连接已关闭。"));
            return;
          }
          current = {resolve, reject};
          try { port.postMessage({profileId, prompt, image}); }
          catch (error) { current = null; reject(error); }
        });
      },
      disconnect
    };
  }

  function isCurrent(task) {
    if (job !== task) return false;
    if (task.url === pageUrl()) return true;
    stop();
    stale = true;
    status("原网页已变化。点击「翻译」提取当前页面。", "error");
    return false;
  }

  function stop() {
    const task = job;
    if (!task) return;
    const imported = task.mode === "web" ? task.translated.size : 0;
    job = null;
    task.controller.abort();
    if (imported) {
      rendered = task.article;
      imagePreviews = new Map();
      displaysTranslation = true;
      render();
      status("已取消翻译，保留已导入的 " + imported + " / " + task.segments.length + " 段。");
    } else {
      refresh();
      status("已取消翻译。");
    }
  }

  function withNote(note) {
    const history = note && note !== noteHistory.at(-1) ? [...noteHistory, note] : [...noteHistory];
    while (history.length > 1 && history.join("\n").length > 4000) history.shift();
    return history;
  }

  function publish(task, pictures = {previews: new Map(), updated: 0, total: 0}) {
    if (!isCurrent(task)) return;
    rendered = task.article;
    imagePreviews = pictures.previews;
    displaysTranslation = true;
    noteHistory = task.history;
    if ($("notes").value.trim() === task.note) $("notes").value = "";
    job = null;
    render();
    $("body").scrollTop = 0;
    const summary = task.images ?
      " · " + pictures.updated + " 张图片已添加译文，" + (pictures.total - pictures.updated) + " 张保留原图" : "";
    status("翻译完成" + summary + "。可以点击「复制 HTML」。");
  }

  function preparePrompt(task, batch) {
    return text.prompt(batch, task.title, task.language, task.instructions, task.mode === "web");
  }

  function applyTranslations(task) {
    for (const segment of task.segments) segment.apply(task.translated.get(segment.id));
  }

  async function translateApi(task) {
    let api;
    try {
      api = openApi(task.controller.signal);
      const send = (prompt, image) => api.send(task.profileId, prompt, image);
      const batches = text.batches(task.segments);
      for (const [index, batch] of batches.entries()) {
        if (!isCurrent(task)) return;
        status("正在翻译正文 " + (index + 1) + " / " + batches.length + " 批…", "working");
        let entries;
        try { entries = text.readReply(await send(preparePrompt(task, batch)), batch); }
        catch (error) {
          if (!/^回复/.test(error.message)) throw error;
          entries = new Map();
        }
        const missing = batch.filter(segment => !entries.has(segment.id));
        if (missing.length) {
          status("正在补译 " + missing.length + " 段…", "working");
          for (let from = 0; from < missing.length; from += 5) {
            if (!isCurrent(task)) return;
            const small = missing.slice(from, from + 5);
            const repaired = text.readReply(await send(preparePrompt(task, small)), small);
            for (const [id, reply] of repaired) entries.set(id, reply);
          }
        }
        if (entries.size !== batch.length) throw new Error("模型仍漏译或破坏了原文标记。请重试或切换模型。");
        for (const [id, entry] of entries) task.translated.set(id, entry);
      }
      if (!isCurrent(task)) return;
      applyTranslations(task);
      let pictures;
      if (task.images) {
        pictures = await PageTranslatorImages.translate(task.article, task.language, task.instructions, send,
          task.controller.signal, (index, count) => status("正在翻译图片 " + index + " / " + count + "…", "working"));
      }
      publish(task, pictures);
    } catch (error) {
      if (isCurrent(task)) {
        job = null;
        refresh();
        const message = /Extension context invalidated/i.test(error.message) ?
          "扩展已更新。刷新原网页后可以重新翻译。" : error.message || "翻译失败，请重试。";
        status(message, "error");
      }
    } finally {
      api?.disconnect();
    }
  }

  function showWebReply(task) {
    const pending = task.segments.filter(segment => !task.translated.has(segment.id));
    task.webPending = pending;
    const imported = task.translated.size;
    const tally = "已导入 " + imported + " / " + task.segments.length + " 段";
    $("web-progress").textContent = tally + (imported ?
      "，还差 " + pending.length + " 段。补译提示词只包含缺失的段落。" :
      "。复制整篇提示词，在 AI 网页发送，再粘贴回复。");
    $("prompt").textContent = imported ? "复制补译提示词" : "复制整篇提示词";
    $("reply").value = "";
    $("reply").removeAttribute("aria-invalid");
    const feedback = $("web-reply-status");
    feedback.hidden = !imported;
    feedback.dataset.kind = "success";
    feedback.textContent = imported ? "已更新下方译文。" : "";
    if (imported) render(task.article, new Map());
    else refresh();
    $("body").scrollTop = 0;
    status(imported ? tally + "，等待补译。" : "等待 AI 网页回复。");
  }

  function importReply() {
    const task = job;
    if (task?.mode !== "web" || !isCurrent(task)) return;
    const pending = task.webPending;
    try {
      const raw = $("reply").value;
      if (!raw.trim()) throw new Error("请先粘贴 AI 网页的回复。");
      const maxLength = pending.reduce((limit, segment) => limit + segment.text.length * 9 + 600, 160000);
      if (raw.length > maxLength) throw new Error("回复太长。请只粘贴对应提示词的 AI 回复。");
      const entries = text.readWebReply(raw, pending);
      for (const segment of pending) {
        const entry = entries.get(segment.id);
        if (!entry) continue;
        segment.apply(entry);
        task.translated.set(segment.id, entry);
      }
      if (task.translated.size === task.segments.length) publish(task);
      else showWebReply(task);
    } catch (error) {
      const feedback = $("web-reply-status");
      feedback.textContent = error.message;
      feedback.dataset.kind = "error";
      feedback.hidden = false;
      $("reply").setAttribute("aria-invalid", "true");
      status("导入失败。 " + error.message, "error");
    }
  }

  function start(revise = false) {
    if (job || !activeProfile()) return;
    if (!source || sourceUrl !== pageUrl() || stale || (!displaysTranslation && !sourceIsSelection)) capture();
    const article = source.cloneNode(true);
    const segments = text.createSegments(article, mode.value === "web");
    const profile = activeProfile();
    const note = revise ? $("notes").value.trim() : "";
    const history = withNote(note);
    const images = mode.value === "api" && vision.checked && profile.vision && Boolean(article.querySelector("img"));
    if (!segments.length && !images) {
      status("正文没有可翻译的文字。仍可复制提取的 HTML。", "error");
      return;
    }
    const task = {
      url: sourceUrl, mode: mode.value, profileId: profile.id, language: language.value,
      title: article.querySelector("h1")?.textContent || document.title, note, history,
      instructions: history.join("\n"), images, article, segments,
      translated: new Map(), controller: new AbortController()
    };
    job = task;
    persist();
    refresh();
    if (task.mode === "web") showWebReply(task);
    else translateApi(task);
  }

  $("settings").addEventListener("click", () => request("options").catch(error => status(error.message, "error")));
  $("preview").addEventListener("click", () => {
    wide = !wide;
    host.dataset.size = wide ? "wide" : "narrow";
    $("preview").setAttribute("aria-pressed", String(wide));
    $("preview").textContent = wide ? "收起预览" : "预览";
  });
  $("copy").addEventListener("click", () => rendered && copy(rendered.outerHTML,
    displaysTranslation ? "已复制译文 HTML。" : "已复制原文 HTML。"));
  $("extract").addEventListener("mousedown", event => {
    if (event.button === 0 && !document.getSelection()?.isCollapsed) event.preventDefault();
  });
  $("extract").addEventListener("click", () => {
    const selection = document.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    capture(range && document.body.contains(range.commonAncestorContainer) ? range : null);
  });
  $("close").addEventListener("click", () => toggle(false));
  $("cancel").addEventListener("click", stop);
  $("translate").addEventListener("click", () => {
    if (!job) {
      start();
    } else if (job.mode === "web") {
      if ($("reply").value.trim()) importReply();
      else if (isCurrent(job)) {
        $("body").scrollTop = 0;
        $("reply").focus({preventScroll: true});
        status("正在等待回复。复制" + (job.translated.size ? "补译" : "整篇") + "提示词，在 AI 网页发送，再粘贴回复。");
      }
    } else {
      stop();
    }
  });
  $("reply").addEventListener("input", updateAction);
  $("notes").addEventListener("input", refresh);
  $("feedback").addEventListener("submit", event => { event.preventDefault(); start(true); });
  $("website").addEventListener("click", () => job && request("website", {profileId: job.profileId}).catch(error => status(error.message, "error")));
  $("prompt").addEventListener("click", () => {
    const task = job;
    if (task?.mode === "web" && isCurrent(task)) {
      copy(preparePrompt(task, task.webPending), task.translated.size ? "已复制补译提示词。" : "已复制整篇提示词。", task);
    }
  });
  $("apply").addEventListener("click", importReply);
  language.addEventListener("change", persist);
  model.addEventListener("change", () => {
    vision.checked = false;
    selectedMode(activeProfile(), activeProfile()?.mode);
    persist();
  });
  mode.addEventListener("change", () => selectedMode(activeProfile(), mode.value));
  shadow.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.defaultPrevented) toggle(false);
  });
  window.addEventListener("pagehide", stop);

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.channel !== channel || sender.id !== chrome.runtime.id) return;
    if (message.type === "toggle") {
      toggle();
      respond(true);
    } else if (message.type === "profiles-changed" && host.isConnected && !job) {
      loadSettings().catch(error => status(error.message, "error"));
    }
  });

  toggle(true);
})();
