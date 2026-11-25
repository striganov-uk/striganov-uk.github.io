// Меню на телефоне и форма заявки. Сайт статический, своего сервера у него нет,
// поэтому заявки отправляет сервис FormSubmit (formsubmit.co) на почту ниже.
// После активации в письме от FormSubmit придёт случайная строка-псевдоним:
// подставьте её в REQUEST_ENDPOINT вместо адреса, чтобы спрятать почту от спам-ботов.
const REQUEST_EMAIL = '89221166119@mail.ru';
const REQUEST_ENDPOINT = `https://formsubmit.co/ajax/${REQUEST_EMAIL}`;

initMenu();
initRequestForm();
hideHostBadge();

// Netlify на бесплатном тарифе вставляет плашку «Powered by Netlify» в iframe
// в правом нижнем углу. На телефоне она закрывает кнопку «Оставить заявку».
// CSS скрывает её сразу, а скрипт подстраховывает на случай inline-стиля с !important.
function hideHostBadge() {
  const selector = '#nl-badge-frame, iframe[id^="nl-badge"]';
  const hide = () => {
    document.querySelectorAll(selector).forEach((el) => {
      if (getComputedStyle(el).display !== 'none') el.style.setProperty('display', 'none', 'important');
    });
  };

  hide();
  const observer = new MutationObserver(hide);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class']
  });
  setTimeout(() => observer.disconnect(), 15000);
}

function initMenu() {
  const toggle = document.querySelector('.menu-toggle');
  const nav = document.querySelector('.site-nav');
  if (!toggle || !nav) return;

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    nav.classList.toggle('is-open', open);
  };

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  document.addEventListener('click', (event) => {
    if (!nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
  });
}

function initRequestForm() {
  const form = document.querySelector('#request-form');
  if (!form) return;

  const status = form.querySelector('#form-status');
  const addressField = form.querySelector('#address-field');
  const isVacancy = () => form.elements.topic.value === 'Отклик на вакансию';
  const fields = {
    name: { test: (value) => value.length > 0, message: 'Укажите имя, чтобы мы знали, как к вам обращаться.' },
    phone: { test: (value) => normalizePhone(value) !== null, message: 'Укажите номер полностью: +7 (922) 000-00-00.' },
    email: { test: (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), message: 'Проверьте email: в адресе должны быть символ @ и домен. Поле можно оставить пустым.' },
    address: { test: (value) => isVacancy() || value.length > 0, message: 'Укажите улицу и номер дома.' },
    topic: { test: (value) => value.length > 0, message: 'Выберите тему обращения.' },
    message: { test: (value) => value.length > 0, message: 'Опишите, что случилось или какой у вас вопрос.' }
  };

  applyLinkPrefill(form);

  const setError = (name, message) => {
    const control = form.elements[name];
    const error = form.querySelector(`#${name}-error`);
    error.textContent = message;
    if (message) {
      control.setAttribute('aria-invalid', 'true');
    } else {
      control.removeAttribute('aria-invalid');
    }
  };

  const validate = () => {
    const invalid = [];
    Object.entries(fields).forEach(([name, rule]) => {
      const valid = rule.test(form.elements[name].value.trim());
      setError(name, valid ? '' : rule.message);
      if (!valid) invalid.push(form.elements[name]);
    });

    const consent = form.elements.consent;
    setError('consent', consent.checked ? '' : 'Без согласия мы не сможем принять обращение.');
    if (!consent.checked) invalid.push(consent);
    return invalid;
  };

  Object.keys(fields).concat('consent').forEach((name) => {
    form.elements[name].addEventListener('input', () => {
      if (form.elements[name].getAttribute('aria-invalid') === 'true') validate();
    });
  });

  initPhoneMask(form.elements.phone);

  function updateAddressField() {
    addressField.hidden = isVacancy();
    form.elements.address.required = !addressField.hidden;
    if (addressField.hidden) setError('address', '');
  }

  updateAddressField();
  form.elements.topic.addEventListener('change', updateAddressField);

  const submit = form.querySelector('button[type="submit"]');
  let sending = false;

  const showStatus = (kind, text) => {
    status.className = `form-status is-${kind}`;
    status.replaceChildren(...text);
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    status.className = 'form-status';
    status.textContent = '';

    const invalid = validate();
    if (invalid.length > 0) {
      invalid[0].focus();
      return;
    }

    const value = (name) => form.elements[name].value.trim();
    const email = value('email');
    const payload = {
      _subject: `Заявка с сайта: ${value('topic')}`,
      _template: 'table',
      _captcha: 'false',
      _honey: form.elements._honey?.value || '',
      'Имя': value('name'),
      'Телефон': normalizePhone(value('phone')),
      'Email': email || 'не указан',
      ...(!isVacancy() && { 'Адрес дома': value('address') }),
      'Тема': value('topic'),
      'Сообщение': value('message'),
      'Согласие на обработку ПД': 'да'
    };
    if (email) payload._replyto = email;

    sending = true;
    submit.disabled = true;
    const submitText = submit.textContent;
    submit.textContent = 'Отправляем…';

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      const response = await fetch(REQUEST_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);
      const result = await response.json().catch(() => ({}));
      // FormSubmit возвращает success строкой: "true" или "false".
      if (!response.ok || String(result.success) !== 'true') throw new Error(result.message || `HTTP ${response.status}`);

      form.reset();
      updateAddressField();
      showStatus('success', ['Заявка отправлена. Мы свяжемся с вами в рабочее время: пн–пт 09:00–18:00.']);
    } catch (error) {
      console.error('Не удалось отправить заявку:', error);
      const mail = document.createElement('a');
      mail.href = `mailto:${REQUEST_EMAIL}?subject=${encodeURIComponent(payload._subject)}&body=${encodeURIComponent(mailBody(payload))}`;
      mail.textContent = 'отправьте её письмом';
      const phone = document.createElement('a');
      phone.href = 'tel:+73435418149';
      phone.textContent = '8 (3435) 41-81-49';
      showStatus('error', ['Не удалось отправить заявку. Позвоните нам: ', phone, ', или ', mail, '.']);
    } finally {
      sending = false;
      submit.disabled = false;
      submit.textContent = submitText;
    }
  });
}

// Текст письма для запасного варианта, если сервис форм недоступен.
function mailBody(payload) {
  return Object.entries(payload)
    .filter(([key]) => !key.startsWith('_'))
    .map(([key, val]) => (key === 'Сообщение' ? `\n${val}` : `${key}: ${val}`))
    .join('\n');
}

// Ссылка «Запросить копию» со страницы документов сразу заполняет тему и сообщение.
function applyLinkPrefill(form) {
  const params = new URLSearchParams(window.location.search);
  const topics = {
    repair: 'Ремонт, строительство, клининг',
    realty: 'Аренда и сделки с недвижимостью',
    vacancy: 'Отклик на вакансию'
  };
  if (topics[params.get('topic')]) form.elements.topic.value = topics[params.get('topic')];

  const documentName = params.get('document');
  if (!documentName) return;
  form.elements.topic.value = 'Запрос документа';
  form.elements.message.value = `Прошу предоставить копию документа: ${documentName}.`;
}

// Маска +7 (___) ___-__-__. Первую 8 или 7 считаем кодом страны, как привыкли
// набирать в России. Курсор остаётся после той же цифры, где был, поэтому
// номер можно править и в середине.
function initPhoneMask(input) {
  // Цифры номера без кода страны (до 10).
  const nationalDigits = (value) => {
    let digits = value.replace(/\D/g, '');
    if (/^\s*\+7/.test(value) || /^[78]/.test(digits)) digits = digits.slice(1);
    // Вставили «8 922…» поверх уже набранного «+7 (»: лишний код страны тоже отбрасываем.
    if (digits.length > 10 && /^[78]/.test(digits)) digits = digits.slice(1);
    return digits.slice(0, 10);
  };

  const format = (d) => {
    let out = `+7 (${d.slice(0, 3)}`;
    if (d.length >= 3) out += ')';
    if (d.length > 3) out += ` ${d.slice(3, 6)}`;
    if (d.length > 6) out += `-${d.slice(6, 8)}`;
    if (d.length > 8) out += `-${d.slice(8, 10)}`;
    return out;
  };

  // Позиция в отформатированной строке сразу после n-й цифры номера.
  const caretAfter = (formatted, n) => {
    if (n === 0) return Math.min(formatted.length, 4);
    let seen = 0;
    for (let i = 4; i < formatted.length; i += 1) {
      if (/\d/.test(formatted[i]) && ++seen === n) return i + 1;
    }
    return formatted.length;
  };

  let previous = nationalDigits(input.value);

  input.addEventListener('input', (event) => {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    let digits = nationalDigits(raw);
    let before = nationalDigits(raw.slice(0, caret)).length;

    // Backspace по скобке, пробелу или дефису: цифры не изменились, удаляем цифру перед ними.
    if (event.inputType === 'deleteContentBackward' && digits === previous && before > 0) {
      digits = digits.slice(0, before - 1) + digits.slice(before);
      before -= 1;
    }

    const typedOnlyCountryCode = digits === '' && /^\s*(\+?7|8)/.test(raw) && !event.inputType?.startsWith('delete');
    const formatted = digits || typedOnlyCountryCode ? format(digits) : '';
    input.value = formatted;
    previous = digits;

    if (document.activeElement === input) {
      const pos = caretAfter(formatted, Math.min(before, digits.length));
      input.setSelectionRange(pos, pos);
    }
  });

  input.addEventListener('blur', () => {
    if (nationalDigits(input.value) === '') {
      input.value = '';
      previous = '';
    }
  });

  // После отправки форма очищается: сбрасываем и запомненные цифры.
  input.form?.addEventListener('reset', () => { previous = ''; });
}

function normalizePhone(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  return `+7 (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6, 8)}-${digits.slice(8)}`;
}
