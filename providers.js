(() => {
  const providers = {
    deepseek: {label: "DeepSeek", model: "deepseek-flash", endpoint: "https://api.deepseek.com/chat/completions", web: "https://chat.deepseek.com/"},
    openai: {label: "ChatGPT / OpenAI", model: "gpt-5-mini", endpoint: "https://api.openai.com/v1/chat/completions", web: "https://chatgpt.com/", vision: true},
    gemini: {label: "Gemini", model: "gemini-4-hydrogen", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", web: "https://gemini.google.com/", vision: true},
    claude: {label: "Claude", model: "claude-haiku-4-5-20251001", endpoint: "https://api.anthropic.com/v1/messages", web: "https://claude.ai/new", vision: true},
    doubao: {label: "豆包 / 火山方舟", model: "", endpoint: "https://ark.cn-beijing.volces.com/api/v3/chat/completions", web: "https://www.doubao.com/chat/"},
    kimi: {label: "Kimi", model: "kimi-k2.5", endpoint: "https://api.moonshot.cn/v1/chat/completions", web: "https://www.kimi.com/", vision: true},
    custom: {label: "兼容 OpenAI", model: "", endpoint: "", web: ""}
  };
  const builtIn = Object.entries(providers).map(([id, provider]) => ({
    id, provider: id, name: provider.label, model: provider.model, base: "", key: "", web: provider.web,
    vision: Boolean(provider.vision), mode: provider.web ? "web" : "api"
  }));
  const languages = ["简体中文", "繁體中文", "English", "日本語", "한국어", "Français", "Deutsch", "Español", "Português", "العربية", "Русский"];
  const profilePrefix = "profile:";

  function storedProfiles(settings) {
    return Object.entries(settings).filter(([key]) => key.startsWith(profilePrefix)).map(([, profile]) => profile);
  }

  function profiles(saved = []) {
    return [
      ...builtIn.map(profile => ({...profile, ...saved.find(item => item.id === profile.id)})),
      ...saved.filter(item => !Object.hasOwn(providers, item.id))
    ];
  }

  function validatedUrl(input, local = false) {
    const url = new URL(input);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if ((url.protocol !== "https:" && !(local && url.protocol === "http:" && loopback)) ||
        url.username || url.password || (local && (url.search || url.hash))) {
      throw new Error(local ? "API 地址须为 HTTPS 或本机 HTTP 地址，且不含账号、查询参数和片段。" : "网页登录地址须为 HTTPS。");
    }
    return url;
  }

  function endpoint(profile) {
    const provider = providers[profile.provider];
    if (!provider) throw new Error("找不到模型配置。");
    if (profile.provider !== "custom") return new URL(provider.endpoint);
    if (!profile.base) throw new Error("请先在模型设置里填写兼容 API 地址。");
    const url = validatedUrl(profile.base, true);
    url.pathname = url.pathname.replace(/\/+$/, "") || "/v1";
    if (!url.pathname.endsWith("/chat/completions")) url.pathname += "/chat/completions";
    return url;
  }

  function permission(url) {
    return url.protocol + "//" + url.hostname + "/*";
  }

  globalThis.PageTranslatorProviders = {providers, builtIn, languages, profiles, profilePrefix, storedProfiles, validatedUrl, endpoint, permission};
})();
