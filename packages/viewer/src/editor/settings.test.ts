// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyAppearance,
  defaultWorkspaceSettings,
  readWorkspaceSettings,
  writeWorkspaceSettings,
} from './settings';

afterEach(() => localStorage.clear());

describe('workspace settings', () => {
  it('keeps both choices off until the user turns one on', () => {
    expect(readWorkspaceSettings()).toEqual(defaultWorkspaceSettings());
    writeWorkspaceSettings({ ...defaultWorkspaceSettings(), numberNewDocuments: true });
    expect(readWorkspaceSettings()).toEqual({
      ...defaultWorkspaceSettings(),
      numberNewDocuments: true,
    });
  });

  it('ignores a damaged stored value', () => {
    localStorage.setItem('markx.settings', '{');
    expect(readWorkspaceSettings()).toEqual(defaultWorkspaceSettings());
  });

  it('drops an unknown appearance value and keeps a valid one', () => {
    localStorage.setItem(
      'markx.settings',
      JSON.stringify({ theme: 'blue', documentFont: 'serif', documentTextSize: 'huge' }),
    );
    expect(readWorkspaceSettings()).toEqual({
      ...defaultWorkspaceSettings(),
      documentFont: 'serif',
    });
  });

  it('follows the system theme unless the user picks light or dark', () => {
    const settings = {
      ...defaultWorkspaceSettings(),
      theme: 'system' as const,
      documentFont: 'serif' as const,
      documentTextSize: 'large' as const,
    };
    applyAppearance(settings, true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.style.getPropertyValue('--markx-font-family')).toContain('Georgia');
    expect(document.documentElement.style.getPropertyValue('--markx-font-size')).toBe('1.25rem');

    applyAppearance({ ...settings, theme: 'light' }, true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
