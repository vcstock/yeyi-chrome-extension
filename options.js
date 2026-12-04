(() => {
  const config = PageTranslatorProviders;
  const storage = chrome.storage.local;
  const $ = id => document.getElementById(id);
  const fields = ["name", "provider", "mode", "web", "model", "key", "base"];
  let selected = "";
  let draft;
  let saved = [];
  let busy = false;

  function status(message = "", error = false) {
    $("status").textContent = message;
    $("status").dataset.error = String(error);
  }

  function list() {
    const items = config.profiles(saved);
    if (draft) items.push(draft);
    $("profiles").replaceChildren(...items.map(profile => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = profile.name;
      button.setAttribute("aria-current", String(profile.id === selected));
      button.disabled = busy;
      button.addEventListener("click", () => select(profile));
      item.append(button);
      return item;
    }));
  }

  function updateFields() {
    const provider = config.providers[$("provider").value];
    $("base-field").hidden = provider !== config.providers.custom;
    $("endpoint").hidden = !provider.endpoint;
    $("endpoint").textContent = provider.endpoint;
    $("model").placeholder = provider.model || "填写服务商提供的模型 ID";
  }

  function select(profile) {
    selected = profile.id;
    for (const field of fields) $(field).value = profile[field] || "";
    $("vision").checked = profile.vision;
    $("provider").disabled = Object.hasOwn(config.providers, selected);
    $("remove").hidden = Object.hasOwn(config.providers, selected);
    updateFields();
    list();
    status();
  }

  function setBusy(value) {
    busy = value;
    for (const button of document.querySelectorAll("button")) button.disabled = value;
  }

  $("add").addEventListener("click", () => {
    draft ??= {...config.builtIn.find(profile => profile.id === "custom"),
      id: globalThis.crypto.randomUUID(), name: "自定义模型"};
    select(draft);
    $("name").focus();
    $("name").select();
  });

  $("provider").addEventListener("change", () => {
    const provider = config.providers[$("provider").value];
    $("model").value = provider.model;
    $("web").value = provider.web;
    $("key").value = "";
    $("base").value = "";
    $("vision").checked = Boolean(provider.vision);
    $("mode").value = provider.web ? "web" : "api";
    updateFields();
  });

  $("remove").addEventListener("click", async () => {
    if (selected === draft?.id) draft = null;
    if (saved.some(profile => profile.id === selected)) {
      const next = saved.filter(profile => profile.id !== selected);
      try {
        setBusy(true);
        await storage.remove(config.profilePrefix + selected);
        saved = next;
      } catch {
        status("删除失败，请重试。", true);
        return;
      } finally {
        setBusy(false);
      }
    }
    select(config.profiles(saved)[0]);
    status("已删除配置。");
  });

  $("form").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || !selected) return;
    status();
    const profile = {id: selected, vision: $("vision").checked};
    for (const field of fields) profile[field] = $(field).value.trim();
    if (profile.provider !== "custom") profile.base = "";
    try {
      if (!profile.name) throw new Error("请填写配置名称。");
      if (profile.web) profile.web = config.validatedUrl(profile.web).href;
      if (profile.mode === "web" && !profile.web) throw new Error("请填写 AI 网页地址。");
      const configuringApi = profile.mode === "api" || Boolean(profile.key || profile.base);
      if (configuringApi) {
        if (!profile.model) throw new Error("请填写模型 ID。");
        const endpoint = config.endpoint(profile);
        if (profile.mode === "api" && profile.provider !== "custom" && !profile.key) throw new Error("请填写 API Key。");
        setBusy(true);
        const allowed = await chrome.permissions.request({origins: [config.permission(endpoint)]});
        if (!allowed) throw new Error("Chrome 未授权此 API 地址。请重新保存并允许访问。");
      }
      setBusy(true);
      await storage.set({[config.profilePrefix + profile.id]: profile});
      saved = [...saved.filter(item => item.id !== profile.id), profile];
      if (draft?.id === profile.id) draft = null;
      list();
      status("已保存。返回网页即可选择此配置。");
    } catch (error) {
      status(error.message || "保存失败，请重试。", true);
    } finally {
      setBusy(false);
    }
  });

  async function initialize() {
    for (const [id, provider] of Object.entries(config.providers)) $("provider").append(new Option(provider.label, id));
    const settings = await storage.get(null);
    saved = config.storedProfiles(settings);
    const available = config.profiles(saved);
    select(available.find(profile => profile.id === settings.profileId) || available[0]);
  }

  initialize().catch(error => status(error.message, true));
})();
