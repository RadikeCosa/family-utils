(function () {
  var themes = [
    { id: "light", label: "Claro", chrome: "#f6f5f0" },
    { id: "dark", label: "Oscuro", chrome: "#141a17" },
    { id: "barbie", label: "Barbie", chrome: "#fff0f7" },
    { id: "synthwave", label: "80s", chrome: "#100b24" },
    { id: "river", label: "River Plate", chrome: "#f5f5f5" }
  ];
  var key = "family-utils.appearance.v1";
  var media = window.matchMedia("(prefers-color-scheme: dark)");
  var preference = "system";
  function valid(value) {
    return value === "system" || themes.some(function (theme) { return theme.id === value; });
  }
  try { var saved = localStorage.getItem(key); if (valid(saved)) preference = saved; } catch {}
  function apply() {
    var id = preference === "system" ? (media.matches ? "dark" : "light") : preference;
    document.documentElement.dataset.theme = id;
    var theme = themes.find(function (item) { return item.id === id; });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && theme) meta.content = theme.chrome;
    window.dispatchEvent(new CustomEvent("fu-theme-change", { detail: preference }));
  }
  function set(value) {
    if (!valid(value)) return;
    preference = value;
    try { localStorage.setItem(key, value); } catch {}
    apply();
  }
  window.familyTheme = { themes: themes, get: function () { return preference; }, set: set };
  media.addEventListener("change", function () { if (preference === "system") apply(); });
  window.addEventListener("storage", function (event) {
    if (event.key !== key && event.key !== null) return;
    preference = valid(event.newValue) ? event.newValue : "system";
    apply();
  });
  apply();
})();
