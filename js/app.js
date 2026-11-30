(function () {
  "use strict";

  var config = window.SITE_CONFIG;
  if (!config) {
    showError("Не найден файл настроек js/config.js.");
    return;
  }

  var state = {
    selected: new Set(),
    filter: "all",
    lightboxIndex: 0,
    bookingVisible: false
  };

  var toastTimer = 0;
  var draftReady = false;
  var draftKey = "tb-visit-draft";
  var services = usableServices(config.services);
  var portfolio = Array.isArray(config.portfolio) ? config.portfolio : [];

  try {
    init();
  } catch (error) {
    console.error(error);
    showError("Сайт не смог прочитать настройки. Проверьте js/config.js. " + error.message);
  }

  function init() {
    document.title = studioName() + " — маникюр, педикюр, ресницы";
    text("#logo-name", studioName());
    renderHero();
    fillSection("services");
    renderServices();
    fillSection("calculator");
    renderCalculator();
    fillSection("portfolio");
    renderPortfolio();
    fillSection("advantages");
    renderAdvantages();
    fillSection("reviews");
    renderReviews();
    fillSection("faq");
    renderFaq();
    fillSection("booking");
    renderContacts();
    renderFooter();
    updateQuote();
    bindEvents();
    restoreDraft();
    draftReady = true;
    updateQuote();
    watchSections();
    watchBooking();
  }

  function studioName() {
    return config.studioName || "Татьяна Барановская";
  }

  function usableServices(list) {
    var seen = new Set();
    return (Array.isArray(list) ? list : []).filter(function (service) {
      if (!service || !service.id || seen.has(service.id)) {
        console.warn("Услуга пропущена: нужен уникальный id.", service);
        return false;
      }
      seen.add(service.id);
      return true;
    });
  }

  function boundsOf(service) {
    if (!service || service.priceMode === "volume") return null;
    var min;
    var max;
    if (service.priceMin != null || service.priceMax != null) {
      min = Number(service.priceMin != null ? service.priceMin : service.priceMax);
      max = Number(service.priceMax != null ? service.priceMax : service.priceMin);
    } else {
      min = Number(service.price);
      max = min;
    }
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < 0) return null;
    if (max < min) {
      var swap = min;
      min = max;
      max = swap;
    }
    return { min: min, max: max };
  }

  function priceOk(service) {
    return service.priceMode === "volume" || boundsOf(service) !== null;
  }

  function selectedServices() {
    return services.filter(function (service) {
      return state.selected.has(service.id) && priceOk(service);
    });
  }

  function sumBounds(list) {
    return list.reduce(function (total, service) {
      var bounds = boundsOf(service);
      if (!bounds) return total;
      total.min += bounds.min;
      total.max += bounds.max;
      total.priced = true;
      return total;
    }, { min: 0, max: 0, priced: false });
  }

  function formatNumber(value) {
    return new Intl.NumberFormat(config.locale || "ru-RU").format(value);
  }

  function formatPrice(value) {
    var number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return formatNumber(number) + " " + (config.currency || "₽");
  }

  function formatBounds(bounds) {
    if (!bounds || !bounds.priced) return formatPrice(0);
    if (bounds.min === bounds.max) return formatPrice(bounds.min);
    return "от " + formatNumber(bounds.min) + " до " + formatNumber(bounds.max) + " " + (config.currency || "₽");
  }

  function formatServicePrice(service) {
    if (service.priceMode === "volume") return "по стоимости выбранного объёма";
    var bounds = boundsOf(service);
    if (!bounds) return "—";
    if (bounds.min === bounds.max) return formatPrice(bounds.min);
    return "от " + formatNumber(bounds.min) + " до " + formatNumber(bounds.max) + " " + (config.currency || "₽");
  }

  function formatTotal(list) {
    var bounds = sumBounds(list);
    var volumeOnly = list.some(function (service) { return service.priceMode === "volume"; });
    if (!bounds.priced && volumeOnly) return "по выбранному объёму";
    return formatBounds(bounds);
  }

  function formatDuration(totalMinutes) {
    var total = Math.round(Number(totalMinutes) || 0);
    if (total <= 0) return "";
    var hours = Math.floor(total / 60);
    var minutes = total % 60;
    if (hours && minutes) return hours + " ч " + minutes + " мин";
    if (hours) return hours + " ч";
    return minutes + " мин";
  }

  function telegramStatus(value) {
    var raw = String(value || "").trim();
    if (!raw) return { ok: false, reason: "empty", link: "" };
    if (/^https?:\/\/(t\.me|telegram\.me)\/.+/i.test(raw)) {
      return { ok: true, reason: "", link: raw };
    }
    if (/^@?[A-Za-z0-9_]{5,32}$/.test(raw)) {
      return { ok: true, reason: "", link: "https://t.me/" + raw.replace(/^@/, "") };
    }
    return { ok: false, reason: "invalid", link: "" };
  }

  function readFields() {
    return {
      name: valueOf("#client-name"),
      phone: valueOf("#client-phone"),
      time: valueOf("#client-time"),
      comment: valueOf("#client-comment")
    };
  }

  function valueOf(selector) {
    var node = document.querySelector(selector);
    return node ? node.value.trim() : "";
  }

  function buildRequestMessage(fields) {
    var chosen = selectedServices();
    var lines = ["Здравствуйте! Хочу записаться к Татьяне Барановской.", ""];

    if (!chosen.length) {
      lines.push("Услуги пока не выбраны — хочу уточнить, что подойдёт.");
    } else {
      lines.push("Услуги:");
      chosen.forEach(function (service) {
        lines.push("— " + service.name + " — " + formatServicePrice(service));
      });
      lines.push("");
      lines.push("Предварительно: " + formatTotal(chosen));
      lines.push(config.priceNote || "Окончательная стоимость зависит от сложности работы и уточняется у мастера.");
    }

    lines.push("");
    lines.push("Имя: " + (fields.name || "не указано"));
    lines.push("Телефон: " + (fields.phone || "не указан"));
    if (fields.time) lines.push("Удобное время: " + fields.time);
    if (fields.comment) lines.push("Комментарий: " + fields.comment);
    return lines.join("\n");
  }

  function renderHero() {
    var hero = config.hero || {};
    var root = document.querySelector("#hero-root");
    root.innerHTML = "";

    var copy = el("div", "hero__copy");
    copy.append(el("p", "kicker", dayGreeting()));
    var title = document.createElement("h1");
    title.id = "hero-title";
    var nameParts = studioName().trim().split(/\s+/);
    if (nameParts.length > 1) {
      title.append(document.createTextNode(nameParts.slice(0, -1).join(" ")));
      var emphasis = document.createElement("em");
      emphasis.textContent = nameParts[nameParts.length - 1];
      title.append(emphasis);
    } else {
      title.textContent = studioName();
    }
    copy.append(title);
    var kicker = hero.kicker || "Частный бьюти-мастер";
    if (config.masterName && config.masterName !== studioName()) kicker += " · " + config.masterName;
    copy.append(el("p", "lead", kicker + ". " + (hero.text || "")));

    var points = el("ul", "hero__points");
    uniqueCategories().forEach(function (category) {
      points.append(el("li", null, category));
    });
    copy.append(points);

    var actions = el("div", "hero__actions");
    var primary = el("a", "button", hero.primaryButton || "Записаться");
    primary.href = "#booking";
    var secondary = el("a", "button button--ghost", hero.secondaryButton || "Смотреть услуги");
    secondary.href = "#services";
    var calcLink = el("a", "text-link", "Рассчитать стоимость");
    calcLink.href = "#calculator";
    actions.append(primary, secondary, calcLink);
    copy.append(actions);

    var fromPrice = startingPrice();
    if (fromPrice !== null) {
      var card = el("div", "price-card");
      card.append(el("span", null, "услуги от"), el("strong", null, formatPrice(fromPrice)));
      copy.append(card);
    }

    root.append(copy);
    if (hero.image) {
      var figure = el("figure", "hero__figure");
      figure.append(createImage(hero.image, hero.imageAlt || studioName(), "", true));
      root.append(figure);
    }
    root.append(renderWelcomePaths(hero.paths));
  }

  function dayGreeting() {
    var hour = new Date().getHours();
    if (hour < 5) return "Доброй ночи";
    if (hour < 12) return "Доброе утро";
    if (hour < 18) return "Добрый день";
    return "Добрый вечер";
  }

  function renderWelcomePaths(paths) {
    var wrap = el("div", "welcome-paths");
    var list = Array.isArray(paths) && paths.length
      ? paths
      : uniqueCategories().map(function (category) { return { category: category, text: "" }; });
    list.forEach(function (path) {
      if (!path || !path.category) return;
      var button = el("button", "welcome-path");
      button.type = "button";
      var price = categoryMinPrice(path.category);
      button.append(
        el("span", "welcome-path__name", path.category),
        el("span", "welcome-path__meta", path.text || "Открыть услуги этого направления"),
        el("span", "welcome-path__price", price === null ? "Собрать визит" : "от " + formatPrice(price) + " · собрать визит")
      );
      button.addEventListener("click", function () {
        focusCategory(path.category);
      });
      wrap.append(button);
    });
    return wrap;
  }

  function categoryMinPrice(category) {
    var prices = [];
    services.forEach(function (service) {
      if (service.category !== category || service.addon || service.priceMode === "volume") return;
      var bounds = boundsOf(service);
      if (bounds) prices.push(bounds.min);
    });
    if (!prices.length) return null;
    return Math.min.apply(null, prices);
  }

  function focusCategory(category) {
    var groups = document.querySelectorAll(".calc__group");
    var target = null;
    groups.forEach(function (group) {
      var match = group.dataset.category === category;
      group.classList.toggle("is-focus", match);
      if (match) target = group;
    });
    if (!target) {
      var calculator = document.querySelector("#calculator");
      if (calculator) calculator.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function startingPrice() {
    var prices = [];
    services.forEach(function (service) {
      if (service.addon || service.priceMode === "volume") return;
      var bounds = boundsOf(service);
      if (bounds) prices.push(bounds.min);
    });
    if (!prices.length) return null;
    return Math.min.apply(null, prices);
  }

  function uniqueCategories() {
    var categories = [];
    services.forEach(function (service) {
      if (service.category && categories.indexOf(service.category) === -1) {
        categories.push(service.category);
      }
    });
    return categories;
  }

  function fillSection(name) {
    var section = (config.sections && config.sections[name]) || {};
    text("#" + name + "-kicker", section.kicker || "");
    text("#" + name + "-title", section.title || "");
    text("#" + name + "-lead", section.lead || "");
  }

  function renderServices() {
    var root = document.querySelector("#services-root");
    root.innerHTML = "";
    if (!services.length) {
      root.append(el("p", "empty", "Список услуг пуст. Добавьте их в js/config.js."));
      return;
    }

    services.forEach(function (service) {
      var card = el("article", "card");
      var media = el("div", "card__media");
      media.append(createImage(service.image, service.imageAlt || service.name));
      var body = el("div", "card__body");
      var top = el("div", "card__top");
      top.append(el("span", "card__category", service.category || ""), el("span", "card__time", formatDuration(service.duration)));
      body.append(top, el("h3", null, service.name || "Услуга"), el("p", null, service.description || ""));
      var foot = el("div", "card__foot");
      foot.append(el("span", "card__price", formatServicePrice(service)));
      var button = el("button", "button button--small", "В расчёт");
      button.type = "button";
      button.dataset.serviceId = service.id;
      button.disabled = !priceOk(service);
      button.addEventListener("click", function () {
        setSelected(service.id, !state.selected.has(service.id));
      });
      foot.append(button);
      body.append(foot);
      card.append(media);
      if (service.illustration) {
        card.append(el("span", "card__photo-note", "Иллюстрация услуги"));
      }
      card.append(body);
      root.append(card);
    });
  }

  function renderCalculator() {
    var root = document.querySelector("#calculator-list");
    root.innerHTML = "";
    uniqueCategories().forEach(function (category) {
      var group = el("div", "calc__group");
      group.dataset.category = category;
      group.append(el("h3", null, category));
      services.filter(function (service) {
        return service.category === category;
      }).forEach(function (service) {
        group.append(createCalculatorRow(service));
      });
      root.append(group);
    });

    var uncategorized = services.filter(function (service) {
      return !service.category;
    });
    uncategorized.forEach(function (service) {
      root.append(createCalculatorRow(service));
    });
  }

  function createCalculatorRow(service) {
    var label = document.createElement("label");
    label.className = "calc-item";
    var input = document.createElement("input");
    input.type = "checkbox";
    input.value = service.id;
    input.dataset.serviceId = service.id;
    input.disabled = !priceOk(service);
    input.addEventListener("change", function () {
      setSelected(service.id, input.checked);
    });
    var name = el("span", "calc-item__name", service.name || "Услуга");
    var detail = service.priceMode === "volume"
      ? "Отдельно не прибавляется"
      : (formatDuration(service.duration) || service.description || "");
    var time = el("span", "calc-item__time", detail);
    var price = el("span", "calc-item__price", formatServicePrice(service));
    label.append(input, name, time, price);
    return label;
  }

  function renderPortfolio() {
    var filters = document.querySelector("#portfolio-filters");
    var root = document.querySelector("#portfolio-root");
    filters.innerHTML = "";
    root.innerHTML = "";

    var categories = ["Все"];
    portfolio.forEach(function (item) {
      if (item.category && categories.indexOf(item.category) === -1) categories.push(item.category);
    });

    categories.forEach(function (category, index) {
      var button = el("button", index === 0 ? "is-active" : "", category);
      button.type = "button";
      button.dataset.filter = index === 0 ? "all" : category;
      button.addEventListener("click", function () {
        state.filter = button.dataset.filter;
        filters.querySelectorAll("button").forEach(function (item) {
          item.classList.toggle("is-active", item === button);
        });
        applyFilter();
      });
      filters.append(button);
    });

    portfolio.forEach(function (item) {
      var button = el("button", "shot");
      button.type = "button";
      button.dataset.category = item.category || "";
      button.append(createImage(item.image, item.imageAlt || item.title));
      var caption = el("span", "shot__caption");
      caption.append(el("strong", null, item.title || "Работа"), el("span", "shot__note", item.note || ""));
      button.append(caption);
      button.addEventListener("click", function () {
        openLightbox(visiblePortfolio().indexOf(item));
      });
      root.append(button);
    });
    applyFilter();
  }

  function visiblePortfolio() {
    return portfolio.filter(function (item) {
      return state.filter === "all" || item.category === state.filter;
    });
  }

  function applyFilter() {
    document.querySelectorAll(".shot").forEach(function (shot) {
      var match = state.filter === "all" || shot.dataset.category === state.filter;
      shot.hidden = !match;
    });
    var empty = document.querySelector("#portfolio-empty");
    empty.hidden = visiblePortfolio().length > 0;
  }

  function renderAdvantages() {
    var root = document.querySelector("#advantages-root");
    root.innerHTML = "";
    (config.advantages || []).forEach(function (item, index) {
      var card = el("article", "advantage");
      card.append(
        el("span", "advantage__index", String(index + 1).padStart(2, "0")),
        el("h3", null, item.title || ""),
        el("p", null, item.text || "")
      );
      root.append(card);
    });
  }

  function renderReviews() {
    var root = document.querySelector("#reviews-root");
    root.innerHTML = "";
    var reviewsSection = document.querySelector("#reviews");
    reviewsSection.hidden = !(Array.isArray(config.reviews) && config.reviews.length);
    (config.reviews || []).forEach(function (item) {
      var card = el("article", "review");
      var quote = document.createElement("blockquote");
      quote.textContent = item.text || "";
      var footer = document.createElement("footer");
      footer.append(el("strong", null, item.name || "Пример"), el("span", "review__service", item.service || ""));
      card.append(el("p", "review__badge", "Пример"), quote, footer);
      root.append(card);
    });
  }

  function renderFaq() {
    var root = document.querySelector("#faq-root");
    root.innerHTML = "";
    (config.faq || []).forEach(function (item, index) {
      var wrap = el("div", "faq__item" + (index === 0 ? " is-open" : ""));
      var button = el("button", null, "");
      var questionId = "faq-button-" + index;
      var panelId = "faq-panel-" + index;
      button.id = questionId;
      button.type = "button";
      button.setAttribute("aria-expanded", index === 0 ? "true" : "false");
      button.setAttribute("aria-controls", panelId);
      button.append(el("span", null, item.question || "Вопрос"));
      button.append(el("span", "faq__icon"));
      button.addEventListener("click", function () {
        var open = !wrap.classList.contains("is-open");
        root.querySelectorAll(".faq__item").forEach(function (other) {
          other.classList.remove("is-open");
          other.querySelector("button").setAttribute("aria-expanded", "false");
        });
        if (open) {
          wrap.classList.add("is-open");
          button.setAttribute("aria-expanded", "true");
        }
      });

      var panel = el("div", "faq__panel");
      panel.id = panelId;
      panel.setAttribute("role", "region");
      panel.setAttribute("aria-labelledby", questionId);
      var inner = el("div", "faq__panel-inner");
      String(item.answer || "").split(/\n{2,}/).forEach(function (part) {
        if (part.trim()) inner.append(el("p", null, part.trim()));
      });
      panel.append(inner);
      wrap.append(button, panel);
      root.append(wrap);
    });
  }

  function renderContacts() {
    var contacts = config.contacts || {};
    var root = document.querySelector("#contact-facts");
    root.innerHTML = "";
    var facts = el("div", "facts");

    if (config.masterName) facts.append(fact("Мастер", config.masterName));
    if (contacts.city) facts.append(fact("Город", contacts.city));
    facts.append(fact("Адрес", contacts.address || contacts.addressFallback || "Адрес уточняется у мастера"));

    if (Array.isArray(contacts.hours)) {
      contacts.hours.forEach(function (row) {
        var line = el("p", "hours");
        line.append(el("span", null, row.days || ""), el("span", null, row.time || ""));
        facts.append(line);
      });
    }

    var phone = phoneHref(contacts.phone);
    if (phone) {
      var phoneLink = el("a", null, "Позвонить");
      phoneLink.href = phone;
      var phoneRow = el("p", null, "");
      phoneRow.append(el("span", null, contacts.phone), phoneLink);
      facts.append(phoneRow);
    }

    var instagram = instagramLink(contacts.instagram);
    if (instagram) facts.append(externalFact("Instagram", instagram, "Открыть профиль"));

    var telegram = telegramStatus(contacts.telegram);
    if (telegram.ok) facts.append(externalFact("Telegram", telegram.link, "Написать"));

    if (contacts.note) facts.append(el("p", "booking-mode", contacts.note));
    root.append(facts);

    var photoHost = document.querySelector("#booking-photo");
    photoHost.innerHTML = "";
    var booking = (config.sections && config.sections.booking) || {};
    if (booking.image) {
      photoHost.append(createImage(booking.image, booking.imageAlt || "Кабинет"));
    }

    var mode = document.querySelector("#booking-mode");
    var primary = document.querySelector("#book-button");
    if (!telegram.ok) {
      primary.textContent = typeof navigator.share === "function" ? "Поделиться заявкой" : "Скопировать заявку";
      mode.textContent = "Прямой контакт мастера пока не указан. На телефоне можно выбрать мессенджер и отправить заявку в чат Татьяны вручную; на компьютере — скопировать её текст.";
    } else {
      primary.textContent = "Перейти к записи в Telegram";
      mode.textContent = "Сайт скопирует заявку и откроет Telegram. Вставьте текст в чат и отправьте его мастеру.";
    }
  }

  function fact(label, value) {
    var row = el("p", null, "");
    row.append(el("span", null, label), el("strong", null, value));
    return row;
  }

  function externalFact(label, href, linkText) {
    var row = el("p", null, "");
    var link = el("a", null, linkText);
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    row.append(el("span", null, label), link);
    return row;
  }

  function phoneHref(value) {
    var raw = String(value || "").trim();
    var digits = raw.replace(/\D/g, "");
    if (digits.length < 10) return "";
    return "tel:" + raw.replace(/[^\d+]/g, "");
  }

  function instagramLink(value) {
    var raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    var name = raw.replace(/^@/, "");
    if (/^[A-Za-z0-9._]{2,}$/.test(name)) return "https://instagram.com/" + name;
    return "";
  }

  function renderFooter() {
    text("#footer-brand", studioName());
    text("#footer-note", "© " + new Date().getFullYear() + " · цены и состав услуг мастер подтверждает при записи.");
  }

  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({
        selected: Array.from(state.selected),
        fields: readFields()
      }));
    } catch (error) {
      console.warn(error);
    }
  }

  function restoreDraft() {
    var data;
    try {
      data = JSON.parse(localStorage.getItem(draftKey) || "null");
    } catch (error) {
      console.warn(error);
      return;
    }
    if (!data) return;
    var fields = data.fields || {};
    writeField("#client-name", fields.name);
    writeField("#client-phone", fields.phone);
    writeField("#client-time", fields.time);
    writeField("#client-comment", fields.comment);

    var ids = Array.isArray(data.selected) ? data.selected : [];
    ids.forEach(function (id) {
      var service = findService(id);
      if (service && priceOk(service)) state.selected.add(id);
    });
    services.forEach(function (service) {
      if (!state.selected.has(service.id) || !service.includes) return;
      service.includes.forEach(function (childId) { state.selected.delete(childId); });
    });
    var keptGroup = {};
    ids.forEach(function (id) {
      var service = findService(id);
      if (!service || !service.exclusiveGroup || !state.selected.has(id)) return;
      if (keptGroup[service.exclusiveGroup]) state.selected.delete(keptGroup[service.exclusiveGroup]);
      keptGroup[service.exclusiveGroup] = id;
    });
    syncSelection();
  }

  function writeField(selector, value) {
    var node = document.querySelector(selector);
    if (node && value) node.value = value;
  }

  function formatPhone(value) {
    var digits = String(value || "").replace(/\D/g, "");
    if (digits.length === 11 && (digits.charAt(0) === "7" || digits.charAt(0) === "8")) {
      digits = "7" + digits.slice(1);
    } else if (digits.length === 10) {
      digits = "7" + digits;
    } else {
      return String(value || "").trim();
    }
    return "+7 " + digits.slice(1, 4) + " " + digits.slice(4, 7) + "-" + digits.slice(7, 9) + "-" + digits.slice(9, 11);
  }

  function findService(id) {
    return services.find(function (item) { return item.id === id; });
  }

  function selectedParentOf(id) {
    var parent = null;
    services.forEach(function (service) {
      if (!state.selected.has(service.id) || !service.includes) return;
      if (service.includes.indexOf(id) !== -1) parent = service;
    });
    return parent;
  }

  function setSelected(id, isOn) {
    var service = findService(id);
    if (!service || !priceOk(service)) return;
    if (!isOn) {
      state.selected.delete(id);
      syncSelection();
      return;
    }

    var parent = selectedParentOf(id);
    if (parent) {
      toast("«" + service.name + "» уже входит в «" + parent.name + "» и отдельно не прибавляется.");
      syncSelection();
      return;
    }

    if (service.exclusiveGroup) {
      services.forEach(function (other) {
        if (other.id !== id && other.exclusiveGroup === service.exclusiveGroup) {
          state.selected.delete(other.id);
        }
      });
    }

    state.selected.add(id);
    var removed = [];
    (service.includes || []).forEach(function (childId) {
      if (state.selected.has(childId)) {
        state.selected.delete(childId);
        var child = findService(childId);
        if (child) removed.push(child.name);
      }
    });
    syncSelection();
    if (removed.length) {
      toast("Убрано из расчёта, потому что уже входит в «" + service.name + "»: " + removed.join(", ") + ".");
    }
  }

  function syncSelection() {
    document.querySelectorAll("[data-service-id]").forEach(function (node) {
      var on = state.selected.has(node.dataset.serviceId);
      if (node.tagName === "INPUT") node.checked = on;
      if (node.tagName === "BUTTON") {
        node.textContent = on ? "В расчёте" : "В расчёт";
        node.setAttribute("aria-pressed", on ? "true" : "false");
      }
    });
    updateQuote();
  }

  function updateQuote() {
    var chosen = selectedServices();
    var totalText = chosen.length ? formatTotal(chosen) : formatPrice(0);
    text("#total-value", totalText);
    text("#price-note", chosen.length ? (config.priceNote || "") : "");

    var meta = !chosen.length
      ? "Ничего не выбрано"
      : chosen.length + " " + plural(chosen.length, ["услуга", "услуги", "услуг"]) + " · предварительно";
    text("#total-meta", meta);

    var list = document.querySelector("#selected-list");
    list.innerHTML = "";
    chosen.forEach(function (service) {
      var item = document.createElement("li");
      item.append(el("span", null, service.name), el("span", null, formatServicePrice(service)));
      list.append(item);
    });

    var bar = document.querySelector("#selection-bar");
    var barText = !chosen.length
      ? ""
      : chosen.length + " " + plural(chosen.length, ["услуга", "услуги", "услуг"]) + " · " + totalText;
    var showBar = chosen.length > 0 && !state.bookingVisible;
    text("#selection-bar-text", barText);
    bar.classList.toggle("is-visible", showBar);
    bar.setAttribute("aria-hidden", showBar ? "false" : "true");
    document.body.classList.toggle("has-selection", showBar);

    var preview = document.querySelector("#request-preview");
    if (preview) preview.textContent = buildRequestMessage(readFields());
    if (draftReady) saveDraft();
  }

  function plural(count, forms) {
    var mod10 = count % 10;
    var mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return forms[0];
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
    return forms[2];
  }

  function bindEvents() {
    document.querySelector("#booking-form").addEventListener("submit", handleBooking);
    document.querySelector("#booking-form").addEventListener("input", updateQuote);
    document.querySelector("#booking-form").addEventListener("change", updateQuote);
    document.querySelector("#client-phone").addEventListener("blur", function (event) {
      event.target.value = formatPhone(event.target.value);
      updateQuote();
    });
    document.querySelector("#copy-button").addEventListener("click", handleCopy);
    document.querySelector("#clear-selection").addEventListener("click", function () {
      var hadItems = state.selected.size > 0;
      state.selected.clear();
      syncSelection();
      toast(hadItems ? "Выбор очищен." : "Пока ничего не выбрано.");
    });

    var burger = document.querySelector("#burger");
    burger.addEventListener("click", function () {
      var nav = document.querySelector("#nav");
      var open = !nav.classList.contains("is-open");
      nav.classList.toggle("is-open", open);
      burger.setAttribute("aria-expanded", open ? "true" : "false");
      burger.querySelector(".burger__label").textContent = open ? "Закрыть" : "Меню";
    });

    document.querySelectorAll(".nav a, .header__cta, #to-booking, .selection-bar a").forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });

    document.addEventListener("click", function (event) {
      var nav = document.querySelector("#nav");
      var burgerButton = document.querySelector("#burger");
      if (!nav.classList.contains("is-open")) return;
      if (nav.contains(event.target) || burgerButton.contains(event.target)) return;
      closeMenu();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeMenu();
      var dialog = document.querySelector("#lightbox");
      if (!dialog.open) return;
      if (event.key === "ArrowRight") moveLightbox(1);
      if (event.key === "ArrowLeft") moveLightbox(-1);
    });

    document.querySelector("#lightbox-close").addEventListener("click", function () {
      document.querySelector("#lightbox").close();
    });
    document.querySelector("#lightbox-prev").addEventListener("click", function () { moveLightbox(-1); });
    document.querySelector("#lightbox-next").addEventListener("click", function () { moveLightbox(1); });
    document.querySelector("#lightbox").addEventListener("click", function (event) {
      if (event.target === document.querySelector("#lightbox")) {
        document.querySelector("#lightbox").close();
      }
    });
  }

  function closeMenu() {
    var nav = document.querySelector("#nav");
    var burger = document.querySelector("#burger");
    nav.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
    burger.querySelector(".burger__label").textContent = "Меню";
  }

  function validateFields(fields) {
    return {
      name: fields.name.length < 2 ? "Напишите, как к вам обращаться." : "",
      phone: fields.phone.replace(/\D/g, "").length < 10 ? "Укажите телефон, чтобы мастер мог ответить." : ""
    };
  }

  function applyErrors(errors) {
    setError("#client-name", "#name-error", errors.name);
    setError("#client-phone", "#phone-error", errors.phone);
  }

  function setError(inputSelector, errorSelector, message) {
    var input = document.querySelector(inputSelector);
    var error = document.querySelector(errorSelector);
    error.textContent = message;
    input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  async function handleBooking(event) {
    event.preventDefault();
    var fields = readFields();
    var errors = validateFields(fields);
    applyErrors(errors);
    if (errors.name || errors.phone) {
      toast("Укажите имя и телефон, чтобы мастер мог связаться с вами.");
      document.querySelector(errors.name ? "#client-name" : "#client-phone").focus();
      return;
    }

    var message = buildRequestMessage(fields);
    var telegram = telegramStatus((config.contacts || {}).telegram);
    if (telegram.ok) {
      // Opening must happen during the click, before any await.
      window.open(telegram.link, "_blank", "noopener,noreferrer");
      var copied = await copyText(message);
      if (copied) toast("Telegram открыт. Вставьте текст заявки и отправьте сообщение Татьяне. Запись подтверждается в чате.");
      else { selectPreview(); toast("Telegram открыт. Скопируйте текст заявки из формы и отправьте мастеру."); }
      return;
    }

    // Mobile share sheet: user selects the app AND the recipient herself.
    // This never sends the customer's details anywhere without their action.
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({title: "Заявка на запись к Татьяне Барановской", text: message});
        toast("Проверьте, что выбрали чат Татьяны и отправили сообщение. Сайт не подтверждает запись автоматически.");
        return;
      } catch (error) {
        if (error && error.name === "AbortError") {
          toast("Отправка отменена. Заявка не отправлена.");
          return;
        }
        // For browsers disallowing sharing from a local HTML file, use copy fallback.
      }
    }
    var copiedFallback = await copyText(message);
    if (copiedFallback) toast("Текст заявки скопирован. Откройте чат Татьяны в мессенджере, вставьте и отправьте сообщение.");
    else { selectPreview(); toast("Выделен текст заявки. Скопируйте его и отправьте в чат мастеру."); }
  }

  async function handleCopy() {
    var copied = await copyText(buildRequestMessage(readFields()));
    if (copied) {
      toast("Текст заявки скопирован.");
      return;
    }
    selectPreview();
    toast("Автоматически скопировать не удалось. Текст заявки выделен — нажмите Ctrl+C.");
  }

  function copyWithSelection(text) {
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "0";
      area.style.opacity = "0";
      document.body.append(area);
      area.focus();
      area.select();
      var ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  async function copyText(text) {
    if (copyWithSelection(text)) return true;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      console.warn(error);
    }
    return false;
  }

  function selectPreview() {
    var preview = document.querySelector("#request-preview");
    var range = document.createRange();
    range.selectNodeContents(preview);
    var selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    preview.scrollIntoView({ block: "center" });
  }

  function openLightbox(index) {
    var items = visiblePortfolio();
    if (!items.length || index < 0) return;
    state.lightboxIndex = index;
    var item = items[index];
    var image = document.querySelector("#lightbox-image");
    image.src = item.image || "assets/image_0bf010e8ef7bbcb1.svg";
    image.alt = item.imageAlt || item.title || "";
    var caption = item.title || "Работа";
    if (item.note) caption += " — " + item.note;
    text("#lightbox-caption", caption);
    var dialog = document.querySelector("#lightbox");
    if (!dialog.open) dialog.showModal();
  }

  function moveLightbox(step) {
    var items = visiblePortfolio();
    if (!items.length) return;
    var next = (state.lightboxIndex + step + items.length) % items.length;
    openLightbox(next);
  }

  function watchBooking() {
    var booking = document.querySelector("#booking");
    if (!booking || !("IntersectionObserver" in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      state.bookingVisible = entries.some(function (entry) { return entry.isIntersecting; });
      document.body.classList.toggle("booking-in-view", state.bookingVisible);
      updateQuote();
    }, { threshold: 0.2 });
    observer.observe(booking);
  }

  function watchSections() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".nav a"));
    if (!("IntersectionObserver" in window)) return;
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        links.forEach(function (link) {
          link.classList.toggle("is-active", link.getAttribute("href") === "#" + entry.target.id);
        });
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    document.querySelectorAll("main section[id]").forEach(function (section) {
      observer.observe(section);
    });
  }

  function toast(message) {
    var node = document.querySelector("#toast");
    node.textContent = message;
    node.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      node.classList.remove("is-visible");
    }, 5600);
  }

  function createImage(src, alt, className, eager) {
    var image = document.createElement("img");
    if (className) image.className = className;
    image.alt = alt || "";
    image.decoding = "async";
    image.loading = eager ? "eager" : "lazy";
    image.src = src || "assets/image_0bf010e8ef7bbcb1.svg";
    image.addEventListener("error", function () {
      if (image.dataset.fallback === "1") return;
      image.dataset.fallback = "1";
      image.src = "assets/image_0bf010e8ef7bbcb1.svg";
    });
    return image;
  }

  function text(selector, value) {
    var node = document.querySelector(selector);
    if (node) node.textContent = value || "";
  }

  function el(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }

  function showError(message) {
    var box = document.createElement("p");
    box.className = "config-error";
    box.textContent = message;
    document.body.prepend(box);
  }
})();
