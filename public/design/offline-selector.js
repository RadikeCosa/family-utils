(function () {
  var select = document.getElementById("offline-theme");
  var theme = window.familyTheme;
  if (!select || !theme) return;
  [{ id: "system", label: "Sistema" }].concat(theme.themes).forEach(function (item) {
    select.add(new Option(item.label, item.id));
  });
  function sync() { select.value = theme.get(); }
  select.addEventListener("change", function () { theme.set(select.value); });
  window.addEventListener("fu-theme-change", sync);
  sync();
})();
