// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readWorkspaceSettings, writeWorkspaceSettings } from './settings';

afterEach(() => localStorage.clear());

describe('workspace settings', () => {
  it('keeps both choices off until the user turns one on', () => {
    expect(readWorkspaceSettings()).toEqual({
      numberNewDocuments: false,
      openInEditMode: false,
    });
    writeWorkspaceSettings({ numberNewDocuments: true, openInEditMode: false });
    expect(readWorkspaceSettings()).toEqual({
      numberNewDocuments: true,
      openInEditMode: false,
    });
  });

  it('ignores a damaged stored value', () => {
    localStorage.setItem('markx.settings', '{');
    expect(readWorkspaceSettings().openInEditMode).toBe(false);
  });
});
