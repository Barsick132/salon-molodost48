import { afterEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import RouteDialog from '@/components/public/RouteDialog.vue';

enableAutoUnmount(afterEach);

const measure = vi.hoisted(() => vi.fn());
vi.mock('@/composables/useMeasurement', () => ({ useMeasure: () => measure }));

function setup() {
  measure.mockClear();
  const wrapper = mount(RouteDialog, {
    props: { address: 'Липецк, Пушкина, 4' },
    attachTo: document.body,
  });
  wrapper.vm.open();
  const input = wrapper.get<HTMLInputElement>('input[type=text]');
  const link = wrapper.get<HTMLAnchorElement>('a');
  const url = () => new URL(link.element.href);
  return { wrapper, input, link, url };
}

it('uses the saved address or the selected map point for all three modes', async () => {
  const { wrapper, input, link, url } = setup();
  expect(url().origin).toBe('https://yandex.ru');
  expect(link.attributes('rel')).toContain('noreferrer');
  expect(url().searchParams.get('rtt')).toBe('auto');
  expect(url().searchParams.get('rtext')).toBe('~Липецк, Пушкина, 4');
  await input.setValue('  Вокзал~парк & аптека  ');
  await wrapper.find('input[value=pd]').setValue();
  expect(url().searchParams.get('rtt')).toBe('pd');
  expect(url().searchParams.get('rtext')).toBe('Вокзал парк & аптека~Липецк, Пушкина, 4');
  await wrapper.setProps({ destination: '52.602,39.58' });
  await wrapper.find('input[value=mt]').setValue();
  expect(wrapper.text()).toContain('Липецк, Пушкина, 4');
  expect(url().searchParams.get('rtt')).toBe('mt');
  expect(url().searchParams.get('rtext')).toBe('Вокзал парк & аптека~52.602,39.58');
  expect(measure).not.toHaveBeenCalled();
});

it('submits only a finished entry on Enter, records no address and clears on close', async () => {
  const { wrapper, input, link } = setup();
  link.element.addEventListener('click', (event) => event.preventDefault());
  await input.setValue('Вокзал');
  await input.trigger('keydown.enter', { isComposing: true });
  expect(measure).not.toHaveBeenCalled();
  await input.trigger('keydown.enter');
  expect(measure.mock.calls).toEqual([['directions', 'contacts']]);
  expect(wrapper.get<HTMLDialogElement>('dialog').element.open).toBe(false);
  await wrapper.get('dialog').trigger('close');
  expect(input.element.value).toBe('');
});
