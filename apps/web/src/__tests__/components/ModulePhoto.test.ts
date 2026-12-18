import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import PromotionEditor from '../../components/admin/PromotionEditor.vue';
import VacancyEditor from '../../components/admin/VacancyEditor.vue';
import { api } from '../../api/client';

vi.mock('../../api/client', () => ({ api: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

describe.each([PromotionEditor, VacancyEditor])('listing photo drafts', (editor) => {
  function open() {
    vi.spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const wrapper = mount(editor, {
      props: {
        editing: 'new',
        options: { enabled: true, title: 'Раздел', description: '' },
        busy: false,
        error: '',
        today: '2026-01-01',
      },
      global: { plugins: [createPinia()], stubs: { RouterLink: true } },
    });
    async function pick(name: string) {
      const input = wrapper.get('input[type=file]');
      const file = new File(['image'], name, { type: 'image/jpeg' });
      Object.defineProperty(input.element, 'files', { configurable: true, value: [file] });
      await input.trigger('change');
    }
    return { wrapper, pick, revoke };
  }

  it('sends only the last image with Save and never persists a blob URL', async () => {
    const { wrapper, pick, revoke } = open();
    await wrapper.get('input[autofocus]').setValue('Заголовок');
    await wrapper.get('textarea[aria-label="Описание"]').setValue('Описание');
    await pick('first.jpg');
    await pick('second.jpg');
    expect(revoke).toHaveBeenCalledWith('blob:first');
    expect(wrapper.get('aside img').attributes('src')).toBe('blob:second');
    expect(api).not.toHaveBeenCalled();
    await wrapper.get('form').trigger('submit');
    const form = wrapper.emitted('save')![0]![0] as FormData;
    expect((form.get('file') as File).name).toBe('second.jpg');
    expect(JSON.parse(String(form.get('details'))).imageUrl).toBe('');
    wrapper.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:second');
  });

  it('releases cleared and cancelled previews without sending files', async () => {
    const { wrapper, pick, revoke } = open();
    await pick('first.jpg');
    await wrapper.get('.image-uploader .btn--ghost').trigger('click');
    expect(revoke).toHaveBeenCalledWith('blob:first');
    expect(wrapper.find('.image-uploader img').exists()).toBe(false);
    await pick('second.jpg');
    await wrapper.get('button[aria-label="Закрыть"]').trigger('click');
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect(wrapper.emitted('save')).toBeUndefined();
    wrapper.unmount();
    expect(revoke).toHaveBeenCalledWith('blob:second');
    expect(api).not.toHaveBeenCalled();
  });
});
