import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import ImageUploader from '../../components/ui/ImageUploader.vue';

describe('web/components/ui/ImageUploader', () => {
  it('shows the placeholder when modelValue is empty', () => {
    const w = mount(ImageUploader, { props: { modelValue: '' } });
    expect(w.find('.image-uploader__placeholder').exists()).toBe(true);
    expect(w.find('img').exists()).toBe(false);
  });

  it('renders the modelValue as <img src=...> when present', () => {
    const w = mount(ImageUploader, { props: { modelValue: '/media/logo.svg' } });
    const img = w.find('img');
    expect(img.exists()).toBe(true);
    expect(img.attributes('src')).toBe('/media/logo.svg');
    expect(w.find('.image-uploader__placeholder').exists()).toBe(false);
  });

  it('shows the "Загрузить" button by default', () => {
    const w = mount(ImageUploader);
    const buttons = w.findAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].text()).toBe('Загрузить');
  });

  it('shows the "Удалить" button only when modelValue is present', async () => {
    const w = mount(ImageUploader, { props: { modelValue: '/x.png' } });
    const buttons = w.findAll('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0].text()).toBe('Загрузить');
    expect(buttons[1].text()).toBe('Удалить');
  });

  it('shows "Загрузка…" and disables the upload button when uploading=true', () => {
    const w = mount(ImageUploader, {
      props: { modelValue: '/x.png', uploading: true },
    });
    const buttons = w.findAll('button');
    expect(buttons[0].text()).toBe('Загрузка…');
    expect((buttons[0].element as HTMLButtonElement).disabled).toBe(true);
  });

  it('emits `pick` when the upload button is clicked', async () => {
    const w = mount(ImageUploader);
    const uploadBtn = w.findAll('button')[0];
    await uploadBtn.trigger('click');
    expect(w.emitted('pick')).toHaveLength(1);
  });

  it('emits `clear` when the remove button is clicked', async () => {
    const w = mount(ImageUploader, { props: { modelValue: '/x.png' } });
    const buttons = w.findAll('button');
    await buttons[1].trigger('click');
    expect(w.emitted('clear')).toHaveLength(1);
  });

  it('does not emit `clear` when there is no modelValue', async () => {
    const w = mount(ImageUploader);
    const buttons = w.findAll('button');
    // Only the upload button exists; clear cannot be triggered
    expect(buttons).toHaveLength(1);
    expect(w.emitted('clear')).toBeUndefined();
  });

  it('applies the .image-uploader__preview--sq class when square=true', () => {
    const w = mount(ImageUploader, { props: { square: true } });
    expect(w.find('.image-uploader__preview').classes()).toContain('image-uploader__preview--sq');
  });

  it('renders the label when provided', () => {
    const w = mount(ImageUploader, { props: { label: 'Логотип' } });
    expect(w.find('.image-uploader__label').exists()).toBe(true);
    expect(w.text()).toContain('Логотип');
  });

  it('uses a custom emptyText when there is no modelValue', () => {
    const w = mount(ImageUploader, { props: { emptyText: 'No image yet' } });
    expect(w.text()).toContain('No image yet');
  });

  it('forwards extra slot content (parent\u2019s custom actions)', () => {
    const w = mount(ImageUploader, {
      slots: { default: '<button class="custom-action">Custom</button>' },
    });
    expect(w.find('.custom-action').exists()).toBe(true);
  });
});
