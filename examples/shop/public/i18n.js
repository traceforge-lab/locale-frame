// Fill [data-i18n] elements from locales/<lang>.json. The language comes from ?lang= or localStorage.
(async () => {
  const lang = new URLSearchParams(location.search).get("lang") ?? localStorage.getItem("lang") ?? "en";
  document.documentElement.lang = lang;
  const messages = await (await fetch(`locales/${lang}.json`)).json();
  const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], messages) ?? key;
  for (const el of document.querySelectorAll("[data-i18n]")) {
    const args = JSON.parse(el.dataset.i18nArgs ?? "{}");
    el.textContent = lookup(el.dataset.i18n).replace(/\{(\w+)\}/g, (whole, name) => (name in args ? args[name] : whole));
  }
  for (const link of document.querySelectorAll("nav a")) link.search = `?lang=${lang}`;
  document.body.dataset.ready = "true";
})();
