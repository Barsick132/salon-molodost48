import type { ServiceCategorySummary } from '../types/services';

export function addressParts(address: string) {
  const match = /^(?:г\.\s*|(?:г|город)\s+)?([а-яё][а-яё -]*),\s*(.+)$/iu.exec(address.trim());
  if (!match?.[1] || !match[2] || /^(?:ул|улица|проспект|пер|переулок|шоссе)\s/i.test(match[1]))
    return { city: '', street: address };
  return { city: match[1].trim(), street: match[2] };
}

export function localTitle(title: string, address: string) {
  const { city } = addressParts(address);
  if (!city || title.toLowerCase().includes(city.toLowerCase())) return title;
  return title + (/^липецк$/iu.test(city) ? ' в Липецке' : ' — ' + city);
}

// Derive the wording from the visible price list. An archived service must
// disappear from the introduction too, even if the category slug stays the same.
export function categoryCopy(category: ServiceCategorySummary, address: string) {
  const names = category.services.map((s) => s.name);
  const has = (pattern: RegExp) => names.some((name) => pattern.test(name));
  let topic = category.name;
  let intro = '';
  if (/^Женские парикмахерские услуги$/iu.test(topic) && has(/^стрижка$/iu)) {
    topic = 'Женские стрижки';
    if (has(/^окрашивание/iu)) {
      topic += ' и окрашивание волос';
      if (has(/окрашивание в один тон/iu) && has(/балаяж.*шатуш.*airtouch/iu))
        intro =
          'Можно выбрать окрашивание в один тон или мягкие переходы цвета с помощью балаяжа, шатуша или AirTouch. Сравните цены для своей длины волос.';
    }
  } else if (/^Мужские парикмахерские услуги$/iu.test(topic) && has(/^стрижка(?: MAN)?$/iu)) {
    topic = 'Мужские стрижки';
    if (has(/^стрижка усов\/бороды$/iu)) {
      topic += ' и оформление бороды';
      intro = 'В барбершопе салона можно за один визит обновить стрижку, подровнять бороду и усы.';
      if (has(/^камуфляж седины$/iu))
        intro += ' Для мягкого перехода к естественному цвету волос предлагаем камуфляж седины.';
    }
  } else if (/^Ногтевой сервис$/iu.test(topic) && has(/^маникюр/iu) && has(/^педикюр/iu)) {
    topic = 'Маникюр и педикюр';
    if (
      has(/^маникюр без покрытия/iu) &&
      has(/^маникюр с покрытием гель-лак/iu) &&
      has(/^педикюр классический\/аппаратный/iu)
    )
      intro =
        'В ногтевой студии можно сделать маникюр без покрытия или с гель-лаком, а также классический или аппаратный педикюр.';
  } else if (/^Дизайн взгляда$/iu.test(topic) && has(/бровей/iu) && has(/ресниц/iu)) {
    topic = 'Брови и ресницы';
    if (
      has(/^архитектура бровей/iu) &&
      has(/^ламинирование ресниц/iu) &&
      has(/^наращивание ресниц/iu)
    )
      intro =
        'Подберём форму бровей. Для выразительного изгиба своих ресниц выбирайте ламинирование, для дополнительного объёма — наращивание.';
  }
  return {
    heading: localTitle(topic, address),
    intro: category.description?.trim() || intro,
  };
}
