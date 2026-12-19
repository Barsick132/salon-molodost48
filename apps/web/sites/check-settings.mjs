import { expect } from '@playwright/test';

// Uses the isolated SQLite and in-memory image bucket from smoke.mjs.
export async function checkSettings(page, hold) {
  const card = (name) =>
    page.locator('.admin-settings section.card').filter({
      has: page.getByRole('heading', { name, exact: true }),
    });
  const save = async (form) => {
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(form.locator('.flash--ok')).toBeVisible();
  };
  const brand = card('Бренд');
  const design = card('Дизайн');
  const contacts = card('Контакты');
  const map = card('Карта');
  const booking = card('Кнопка «Записаться онлайн»');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/admin/settings');
  const previousTitle = await page.title();
  // Edits made after the PUT was serialized must not receive its success badge.
  const releaseBrand = hold('/api/admin/site/brand');
  const slogan = brand.getByLabel('Слоган');
  await slogan.fill('Версия для отправки');
  const submitted = page.waitForRequest('**/api/admin/site/brand');
  await brand.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await submitted;
  await slogan.fill('Новый черновик');
  releaseBrand();
  await expect(brand.locator('.flash--info')).toContainText('новые изменения');
  await expect(brand.locator('.flash--ok')).toHaveCount(0);
  await expect(slogan).toHaveValue('Новый черновик');

  await brand.getByLabel('SEO title').fill('Проверка заголовка');
  await brand.getByLabel('SEO description').fill('Описание салона');
  await brand.getByLabel('Слоган').fill('Наш салон');
  const action = (name) => design.getByRole('button', { name, exact: true });
  const accent = design.getByLabel('Акцент HEX');
  const background = design.getByLabel('Фон сайта HEX');
  const surface = design.getByLabel('Фон блоков HEX');
  const text = design.getByLabel('Текст HEX');
  const readPalette = async () => ({
    accent: await accent.inputValue(),
    background: await background.inputValue(),
    surface: await surface.inputValue(),
    text: await text.inputValue(),
  });
  const rgb = (hex) =>
    `rgb(${hex
      .slice(1)
      .match(/../g)
      .map((pair) => parseInt(pair, 16))
      .join(', ')})`;
  const expectAdmin = async (palette) => {
    // The hovered save button intentionally uses a different shade.
    await page.mouse.move(0, 0);
    await expect(action('Сохранить')).toHaveCSS('background-color', rgb(palette.accent));
    await expect(design).toHaveCSS('background-color', rgb(palette.surface));
    await expect(page.locator('.admin-main')).toHaveCSS(
      'background-color',
      rgb(palette.background),
    );
    await expect(design.getByRole('heading', { name: 'Дизайн' })).toHaveCSS(
      'color',
      rgb(palette.text),
    );
  };
  const lightDefault = await readPalette();
  const otherAdmin = await page.context().newPage();
  await otherAdmin.emulateMedia({ colorScheme: 'light' });
  await otherAdmin.goto('/admin/settings');
  const otherAccent = otherAdmin.getByLabel('Акцент HEX');
  await expect(otherAccent).toHaveValue(lightDefault.accent);
  const site = await page.context().newPage();
  await site.emulateMedia({ colorScheme: 'light' });
  await site.goto('/');
  const expectSite = (palette) =>
    expect(site.locator('header .site-action')).toHaveCSS('background-color', rgb(palette.accent));
  await expectSite(lightDefault);
  await accent.fill('#zzz');
  await expect(action('Сохранить')).toBeDisabled();
  await expect(design.getByRole('alert')).toContainText('Светлая тема');
  await accent.fill('#344156');
  await background.fill('#f0f1f2');
  await surface.fill('#e0e1e2');
  await text.fill('#101112');
  const light = await readPalette();
  await expect(design.locator('.sample-action')).toHaveCSS('background-color', 'rgb(52, 65, 86)');
  await expectAdmin(lightDefault);
  await expectSite(lightDefault);
  await action('Тёмная').click();
  const darkDefault = await readPalette();
  await background.fill(await design.getByLabel('Текст HEX').inputValue());
  await expect(action('Сохранить')).toBeDisabled();
  await expect(design.getByRole('alert')).toContainText('Тёмная тема');
  await action('Светлая').click();
  await expect(accent).toHaveValue('#344156');
  await expect(action('Сохранить')).toBeDisabled();
  await action('Тёмная').click();
  await action('Сбросить палитру').click();
  await expect(background).toHaveValue(darkDefault.background);
  await background.fill('#0a1625');
  await surface.fill('#202122');
  await text.fill('#f0f1f2');
  await design.getByLabel('Выбрать цвет — Акцент').fill('#a4dbc9');
  await expect(accent).toHaveValue('#a4dbc9');
  const dark = await readPalette();
  await expectAdmin(lightDefault);
  await save(design);
  await expectAdmin(light);
  await expectSite(light);
  await expect(otherAccent).toHaveValue(light.accent);
  await otherAccent.fill('#123456');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAdmin(dark);
  await expect(page).toHaveTitle(previousTitle);

  const file = {
    name: 'salon.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="9"/></svg>',
    ),
  };
  const uploads = brand.locator('.image-uploader');
  for (const slot of await uploads.all()) {
    await slot.locator('input[type=file]').setInputFiles(file);
    await expect(slot.locator('img')).toHaveAttribute('src', /^\/media\//);
  }
  const logo = await uploads.first().locator('img').getAttribute('src');
  const icon = await uploads.last().locator('img').getAttribute('src');
  await save(brand);
  await expect(page).toHaveTitle('Проверка заголовка');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', icon);
  await expect(page.locator('meta[name=description]')).toHaveAttribute(
    'content',
    'Описание салона',
  );

  // The other tab saw a newer palette but did not load this brand revision.
  const staleBrand = otherAdmin
    .locator('section.card')
    .filter({ has: otherAdmin.getByRole('heading', { name: 'Бренд', exact: true }) });
  await staleBrand.getByLabel('Слоган').fill('Черновик второй вкладки');
  const staleSave = otherAdmin.waitForResponse('**/api/admin/site/brand');
  await staleBrand.getByRole('button', { name: 'Сохранить', exact: true }).click();
  expect((await staleSave).status()).toBe(409);
  await expect(staleBrand.getByLabel('Слоган')).toHaveValue('Черновик второй вкладки');

  // Saving the brand must not replace either of the saved palettes.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  const bookingButton = page.locator('header .site-action');
  await expect(bookingButton).toHaveCSS('background-color', 'rgb(52, 65, 86)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(bookingButton).toHaveCSS('background-color', 'rgb(164, 219, 201)');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/admin/settings');
  await expect(accent).toHaveValue('#344156');
  await expectAdmin(light);
  await action('Сбросить палитру').click();
  await expectAdmin(light);
  await save(design);
  await expectAdmin(lightDefault);
  await expectSite(lightDefault);
  await expect(otherAdmin.locator('.admin-main')).toHaveCSS(
    'background-color',
    rgb(lightDefault.background),
  );
  await expect(otherAccent).toHaveValue('#123456');
  await otherAdmin.close();
  await page.reload();
  await expect(accent).toHaveValue(lightDefault.accent);
  await expectAdmin(lightDefault);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectAdmin(dark);
  await action('Тёмная').click();
  await expect(accent).toHaveValue('#a4dbc9');
  await expect(background).toHaveValue('#0a1625');
  await action('Светлая').click();
  await accent.fill('#612d44');
  await save(design);
  await expectSite({ accent: '#612d44' });
  await action('Сбросить обе').click();
  await expectAdmin(dark);
  await save(design);
  await expectAdmin(darkDefault);
  await expectSite(lightDefault);
  await site.close();
  await page.reload();
  await expect(accent).toHaveValue(lightDefault.accent);
  await expectAdmin(darkDefault);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectAdmin(lightDefault);
  await action('Тёмная').click();
  await expect(accent).toHaveValue(darkDefault.accent);
  await expect(background).toHaveValue(darkDefault.background);
  await expect(action('Сбросить обе')).toBeDisabled();

  // The local district map is served by the site, with no embedded provider.
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  await map.getByRole('combobox').selectOption('salon');
  await expect(map.locator('iframe')).toHaveCount(0);
  await expect(map.locator('.pin img')).toHaveAttribute('src', logo);
  await map.getByLabel('Подпись к метке').fill('Помещение № 6');
  await button(map, 'Ножницы').click();
  await expect(map.locator('.pin .lucide-scissors')).toBeVisible();
  await button(map, 'Своя иконка').click();
  await button(map, 'Сохранить').click();
  await expect(map.locator('.flash--error')).toBeVisible();
  await map.locator('input[type=file]').setInputFiles(file);
  await expect(map.locator('.pin img')).toHaveAttribute('src', /^\/media\//);
  const marker = await map.locator('.pin img').getAttribute('src');
  expect(marker).not.toBe(logo);
  await button(map, 'Переместить метку').click();
  await map.locator('.paper').click({ position: { x: 100, y: 155 } });
  await expect(button(map, 'Переместить метку')).toBeVisible();
  await expect(map.locator('.address')).not.toContainText('52.6019331, 39.5806405');
  await button(map, 'К исходной точке').click();
  await expect(map.locator('.address')).toContainText('52.6019331, 39.5806405');
  await button(map, 'Приблизить').click();
  await save(map);
  const visitor = await page.context().newPage();
  await visitor.setViewportSize({ width: 375, height: 840 });
  await visitor.goto('/contacts');
  const district = visitor.locator('.salon-map');
  await expect(district.locator('.pin img')).toHaveAttribute('src', marker);
  await expect(district).toContainText('Помещение № 6');
  await expect(visitor.locator('.map-wrap iframe')).toHaveCount(0);
  await expect(district.locator('.credit')).toHaveAttribute(
    'href',
    'https://www.openstreetmap.org/copyright',
  );
  await button(district, 'Приблизить').click();
  await expect(button(district, 'Приблизить')).toBeDisabled();
  await button(district, 'К салону').click();
  await expect(button(district, 'Приблизить')).toBeEnabled();
  await district.locator('.marker').click();
  const routes = visitor.getByRole('dialog');
  for (const [mode, code] of [
    ['Пешком', 'pd'],
    ['Общественный транспорт', 'mt'],
    ['На авто', 'auto'],
  ]) {
    await routes.getByRole('radio', { name: mode }).check();
    const target = new URL(await routes.getByRole('link').getAttribute('href'));
    expect(target.searchParams.get('rtt')).toBe(code);
    expect(target.searchParams.get('rtext')).toBe('~52.6019331,39.5806405');
  }
  await button(routes, 'Отмена').click();
  // A second district must never inherit the Lipetsk point, even for a
  // misspelled address. All upstream traffic is stubbed inside this test.
  const address = contacts.getByLabel('Адрес');
  const badAddress = 'г. Вронеж, ул.Московская, д. 5';
  const newAddress = 'г. Воронеж, Московский проспект, д. 5';
  const photon = 'https://photon.komoot.io/**';
  const tiles = 'https://tile.openstreetmap.org/**';
  const house = {
    properties: {
      osm_key: 'building',
      city: 'Воронеж',
      street: 'Московский проспект',
      housenumber: '5',
    },
    geometry: { type: 'Point', coordinates: [39.1841693, 51.6798068] },
  };
  let searches = 0;
  await page.route(photon, async (route) => {
    searches++;
    const term = new URL(route.request().url()).searchParams.get('q');
    if (term.includes('ангарская') || term.includes('тестовая')) return route.abort();
    const office = {
      properties: {
        city: 'Москва',
        street: 'Тверская улица',
        housenumber: '13',
        type: 'house',
        osm_key: 'office',
        name: 'Правительство Москвы',
      },
      geometry: { type: 'Point', coordinates: [37.6080742, 55.7612482] },
    };
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { features: [house, office] },
    });
  });
  const tile = (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64',
      ),
    });
  await page.route(tiles, tile);
  await visitor.route(tiles, tile);
  await address.fill(badAddress);
  await expect(map.locator('.salon-map')).toHaveCount(0);
  await expect(button(map, 'Сохранить')).toBeDisabled();
  expect(searches).toBe(0);
  await save(contacts);
  await expect(map.locator('.salon-map')).toHaveCount(0);
  await expect(map.getByLabel('Подпись к метке')).toHaveValue('');
  await expect(map.getByText(/Точная метка не задана/)).toBeVisible();
  await button(contacts, 'Перейти к поиску на карте').click();
  await expect(map).toBeFocused();
  await expect(button(map, 'Сохранить')).toBeDisabled();
  await visitor.reload();
  await expect(visitor.locator('.contact-card .address')).toHaveText(badAddress);
  await expect(district).toHaveCount(0);
  await button(visitor, 'Как проехать?').click();
  expect(
    new URL(await routes.getByRole('link').getAttribute('href')).searchParams.get('rtext'),
  ).toBe('~' + badAddress);
  await button(routes, 'Отмена').click();
  await button(map, 'Найти по адресу').click();
  await expect(map.getByRole('alert')).toContainText('Не нашли точный адрес');
  const byAddress = map.getByRole('link', { name: 'найти дом в Яндекс Картах' });
  expect(new URL(await byAddress.getAttribute('href')).searchParams.get('text')).toBe(badAddress);
  const pair = map.getByLabel('Широта и долгота');
  await pair.fill('999, 88');
  await button(map, 'Показать точку').click();
  await expect(map.getByRole('alert')).toContainText('широту и долготу');
  await pair.fill('51.678, 39.18');
  await button(map, 'Показать точку').click();
  await expect(map.locator('.address')).toContainText('51.6780000, 39.1800000');
  await save(map);
  await page.reload();
  await expect(map.locator('.address')).toContainText('51.6780000, 39.1800000');
  await map.getByLabel('Подпись к метке').fill('Старая дверь');
  await address.fill(newAddress);
  await save(contacts);
  await expect(map.locator('.address')).toContainText('51.6798068, 39.1841693');
  await expect(map.getByLabel('Подпись к метке')).toHaveValue('');
  await expect(map.locator('.pin img')).toHaveAttribute('src', marker);
  // Update is atomic: no second save of the map is necessary.
  await visitor.reload();
  await expect(district.locator('.pin img')).toHaveAttribute('src', marker);
  await expect(district.locator('img.tile').first()).toHaveAttribute('referrerpolicy', 'origin');
  await district.locator('.marker').click();
  expect(
    new URL(await routes.getByRole('link').getAttribute('href')).searchParams.get('rtext'),
  ).toBe('~51.6798068,39.1841693');
  await button(routes, 'Отмена').click();
  expect(searches).toBe(3);
  // A draft address lookup cannot change the visitor's route until Save.
  const review = button(contacts, 'Проверить на карте');
  const draft = contacts.locator('.address-check');
  const moscow = 'Москва, Тверская 13';
  const lipetsk = 'Липецк, Ангарская 23 A';
  const mock = '**/api/admin/site/map/search';
  let throughSite = 0;
  await page.route(mock, (route) => {
    throughSite++;
    return route.request().postDataJSON().address === lipetsk
      ? route.fulfill({
          json: [
            {
              label: 'Липецк, Ангарская улица, 23А',
              origin: { lat: 52.583635, lon: 39.4761357 },
              confirm: false,
            },
          ],
        })
      : route.fulfill({ status: 503, json: { error: { message: 'Недоступно' } } });
  });
  // A browser using English must still get local city names. A failed tile
  // cannot undo the geocoding result or hide the coordinates from the editor.
  const lookup = async (route) => {
    const url = new URL(route.request().url());
    if (!url.searchParams.get('q')?.includes('кольцовская')) return route.fallback();
    const city = url.searchParams.get('lang') === 'default' ? 'Воронеж' : 'Voronezh';
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        features: [
          {
            properties: {
              osm_key: 'building',
              city,
              street: 'Кольцовская улица',
              housenumber: '52',
            },
            geometry: { type: 'Point', coordinates: [39.1912078, 51.6680376] },
          },
        ],
      },
    });
  };
  const failedTile = (route) => route.abort();
  await page.route(photon, lookup);
  await page.route(tiles, failedTile);
  await address.fill('г. Воронеж, ул. Кольцовская, д. 52');
  await review.click();
  await expect(draft.locator('.address')).toContainText('51.6680376, 39.1912078');
  await expect(draft.getByText('Координаты определены, но карта не загрузилась')).toBeVisible();
  const byCoords = draft.getByRole('link', { name: 'Открыть в Яндекс Картах' });
  expect(new URL(await byCoords.getAttribute('href')).searchParams.get('text')).toBe(
    '51.6680376,39.1912078',
  );
  await page.unroute(tiles, failedTile);
  await page.unroute(photon, lookup);
  await button(draft, 'Повторить').click();
  await expect(draft.locator('.pin img')).toHaveAttribute('src', marker);
  await address.fill(moscow);
  await expect(draft.locator('.address')).toHaveCount(0);
  await review.click();
  await expect(draft.locator('.salon-map')).toHaveCount(0);
  await expect(draft.getByText('Проверьте найденную точку')).toBeVisible();
  const point = draft.getByRole('button', { name: /Правительство Москвы/ });
  await expect(point).toBeVisible();
  await point.click();
  await expect(draft.locator('.pin img')).toHaveAttribute('src', marker);
  await visitor.reload();
  await expect(visitor.locator('.contact-card .address')).toHaveText(newAddress);
  const beforeSave = searches;
  await save(contacts);
  expect(searches).toBe(beforeSave);
  await expect(map.locator('.address')).toContainText('55.7612482, 37.6080742');
  await address.fill(lipetsk);
  await expect(draft.locator('.salon-map')).toHaveCount(0);
  await review.click();
  await expect(draft.locator('.pin img')).toHaveAttribute('src', marker);
  expect(throughSite).toBe(1);
  await save(contacts);
  await expect(map.locator('.address')).toContainText('52.5836350, 39.4761357');
  await expect(button(contacts, 'Перейти к поиску на карте')).toHaveCount(0);
  await address.fill('Липецк, Тестовая, 7');
  await save(contacts);
  await expect(contacts.locator('.flash--ok')).toContainText('Сервис поиска недоступен');
  await expect(map.locator('.salon-map')).toHaveCount(0);
  await address.fill(moscow);
  await save(contacts);
  await expect(map.locator('.salon-map')).toHaveCount(0);
  await expect(map.getByRole('button', { name: /Правительство Москвы/ })).toBeVisible();
  // Changing an unrelated contact field must not publish an unconfirmed location.
  const beforeEmail = searches;
  await contacts.getByLabel('Email').fill('desk@example.org');
  await save(contacts);
  expect(searches).toBe(beforeEmail);
  await expect(map.getByRole('button', { name: /Правительство Москвы/ })).toBeVisible();
  await expect(map.locator('.salon-map')).toHaveCount(0);
  await visitor.close();
  await page.unroute(tiles);
  await page.unroute(mock);
  await contacts.getByLabel('Адрес').fill('Липецк, Тестовая, 7');
  await contacts.getByLabel('Email').fill('test@example.org');
  await contacts.getByLabel('Телефон 1', { exact: true }).fill('');
  await contacts.getByLabel('Телефон 2', { exact: true }).fill('8 (900) 123-45-67');
  await contacts.getByRole('button', { name: 'Добавить телефон' }).click();
  await contacts.getByLabel('Телефон 3', { exact: true }).fill('+7 900 999 00 99');
  await contacts.getByLabel('Для записи на услуги').nth(1).check();
  await contacts.getByText('По дням недели').click();
  const monday = contacts.locator('.hours-week__row').first();
  for (const width of [320, 390, 956, 1280]) {
    await page.setViewportSize({ width, height: 870 });
    await expect(monday).toBeVisible();
    // Read the entire row in one frame so scroll anchoring during resize can't skew the comparison.
    const { day, checkbox, times, overflow } = await monday.evaluate((row) => {
      function center(el) {
        const { top, height } = el.getBoundingClientRect();
        return top + height / 2;
      }
      return {
        day: center(row.querySelector('.hours-week__day')),
        checkbox: center(row.querySelector('.check__control')),
        times: Array.from(row.querySelectorAll('input[type=time]'), center),
        overflow: row.scrollWidth - row.clientWidth,
      };
    });
    expect(Math.abs(checkbox - day), 'Weekday checkbox at ' + width).toBeLessThan(1);
    if (width >= 956) {
      expect(times).toHaveLength(2);
      for (const y of times) expect(Math.abs(y - day), 'Time input at ' + width).toBeLessThan(1);
    }
    expect(overflow).toBeLessThanOrEqual(1);
  }
  await contacts.getByText('выходной', { exact: true }).last().click();
  await contacts.getByLabel('Открытие в рабочие дни').fill('09:30');
  await contacts.getByLabel('Закрытие в рабочие дни').fill('17:45');
  await contacts.getByRole('button', { name: 'Применить' }).click();
  const addNetwork = contacts.getByRole('button', { name: 'Добавить соцсеть' });
  const networks = contacts.getByRole('combobox', { name: 'Соцсеть' });
  const profiles = contacts.getByLabel('Ссылка на профиль');
  const option = (name) => contacts.getByRole('option', { name, exact: true });
  const vk = 'https://vk.ru/salon_molodost48';
  const telegram = 'https://t.me/example';
  await addNetwork.click();
  await expect(networks).toHaveText('ВКонтакте');
  await networks.click();
  await expect(option('Telegram').locator('svg')).toBeVisible();
  await option('Telegram').click();
  await expect(networks).toHaveText('Telegram');
  await expect(networks.locator('svg:not(.lookup__arrow)')).toBeVisible();
  await profiles.fill(vk);
  await contacts.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(contacts.locator('.flash--error')).toBeVisible();
  await networks.click();
  await option('ВКонтакте').click();
  await profiles.fill(vk);
  await addNetwork.click();
  await expect(networks).toHaveText(['ВКонтакте', 'Telegram']);
  await page.setViewportSize({ width: 320, height: 870 });
  await networks.last().click();
  await expect(contacts.getByRole('listbox')).toBeVisible();
  await expect(option('ВКонтакте')).toHaveCount(0);
  await expect(option('Telegram')).toHaveAttribute('aria-selected', 'true');
  const socialRows = contacts.locator('.socials-list');
  expect(await socialRows.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.keyboard.press('Escape');
  await profiles.last().fill(telegram);
  await page.setViewportSize({ width: 1280, height: 870 });
  await page.unroute(photon);
  await page.route(photon, (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { features: [] } }),
  );
  await save(contacts);
  await page.unroute(photon);
  await map.getByRole('combobox').selectOption('yandex');
  await map.getByLabel('Масштаб').fill('17');
  await save(map);

  const link = booking.getByLabel('Ссылка (URL)');
  await link.fill('#');
  await booking.getByRole('button', { name: 'Сохранить' }).click();
  await expect(booking.locator('.flash--error')).toBeVisible();
  await link.fill('https://example.org/booking');
  await booking.getByLabel('Текст кнопки').fill('Записаться к мастеру');
  for (const toggle of await booking.getByRole('checkbox').all()) await toggle.uncheck();
  await booking.getByLabel('Внизу страницы').check();
  await save(booking);

  await page.goto('/contacts');
  const info = page.locator('.contact-card');
  await expect(info.locator('.address')).toHaveText('Липецк, Тестовая, 7');
  await expect(info.locator('.phones a').first()).toHaveAttribute('href', 'tel:+79001234567');
  await expect(info.locator('.email')).toHaveAttribute('href', 'mailto:test@example.org');
  await expect(info.locator('.working-hours')).toHaveText('пн–сб 09:30–17:45, вс выходной');
  const footerSocials = page.locator('footer .footer-socials');
  for (const group of [info.locator('.socials'), footerSocials]) {
    await expect(group.getByRole('link')).toHaveCount(2);
    for (const [name, href] of [
      ['ВКонтакте', vk],
      ['Telegram', telegram],
    ]) {
      const profile = group.getByRole('link', { name });
      await expect(profile).toHaveAttribute('href', href);
      await expect(profile.locator('svg')).toBeVisible();
    }
  }
  await expect(page.locator('.map-wrap iframe')).toHaveAttribute('src', /[?&]z=17/);
  await info.getByRole('button', { name: 'Как проехать?' }).click();
  await page.getByLabel('Откуда вы поедете?').fill('Вокзал');
  const route = await page
    .getByRole('link', { name: 'Открыть в Яндекс Картах' })
    .getAttribute('href');
  expect(new URL(route).searchParams.get('rtext')).toBe('Вокзал~Липецк, Тестовая, 7');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();

  await page.goto('/');
  await expect(page.locator('header img').first()).toHaveAttribute('src', logo);
  await expect(page.locator('footer')).toContainText('Наш салон');
  await expect(page.getByRole('link', { name: 'Записаться к мастеру' })).toHaveCount(1);
  await expect(
    page.locator('footer').getByRole('link', { name: 'Записаться к мастеру' }),
  ).toHaveAttribute('href', 'https://example.org/booking');

  await page.goto('/admin/settings');
  await expect(contacts.getByLabel('Для записи на услуги').first()).toBeChecked();
  await expect(networks).toHaveText(['ВКонтакте', 'Telegram']);
  await expect(profiles.first()).toHaveValue(vk);
  await expect(profiles.last()).toHaveValue(telegram);
  await contacts.getByRole('button', { name: 'Удалить сеть ВКонтакте' }).click();
  await contacts.getByRole('button', { name: 'Удалить сеть Telegram' }).click();
  await contacts.getByText('Ежедневно одинаково').click();
  await contacts.getByLabel('Email').fill('');
  const deletePhone = contacts.getByRole('button', { name: 'Удалить телефон' });
  await deletePhone.last().click();
  await deletePhone.first().click();
  await save(contacts);
  await map.getByRole('combobox').selectOption('custom');
  await map.getByLabel('URL iframe').fill('https://maps.example.org/test');
  await save(map);
  for (const slot of await uploads.all())
    await slot.getByRole('button', { name: 'Удалить' }).click();
  await save(brand);
  await expect(page.locator('link[rel="icon"]')).toHaveCount(0);
  for (const toggle of await booking.getByRole('checkbox').all()) await toggle.check();
  await save(booking);
  await page.goto('/contacts');
  await expect(page.locator('.map-wrap iframe')).toHaveAttribute(
    'src',
    'https://maps.example.org/test',
  );
  await expect(info.locator('.phones, .email, .socials')).toHaveCount(0);
  await expect(footerSocials.getByRole('link')).toHaveCount(0);
  await expect(info.locator('.working-hours')).toHaveText('Ежедневно 09:30–17:45');
  await expect(page.locator('header img')).toHaveCount(0);
  await expect(page.locator('a[href="tel:"]')).toHaveCount(0);
  await page.goto('/');
  for (const surface of ['header', '.hero', '.cta-strip', 'footer']) {
    await expect(
      page.locator(surface).locator('a[href="https://example.org/booking"]').first(),
    ).toHaveText('Записаться к мастеру');
  }
  console.log(
    'Settings passed browser checks for design, brand, media, contacts, schedule, maps and booking.',
  );
}
