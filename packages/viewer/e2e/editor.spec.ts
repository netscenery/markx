import { test, expect, type Page } from '@playwright/test';
import { readFile, mkdtemp } from 'node:fs/promises';

async function document(page: Page, source: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New Document', exact: true }).click();
  await page.getByLabel('Source Markdown', { exact: true }).click();
  await page.getByLabel('Markdown source', { exact: true }).fill(source);
  await page.getByLabel('Rendered preview', { exact: true }).click();
}
async function source(page: Page) {
  await page.getByLabel('Source Markdown', { exact: true }).click();
  return page.getByLabel('Markdown source', { exact: true }).inputValue();
}

test('heading commands preserve content, refresh outline and support undo across mode switches', async ({
  page,
}) => {
  await document(page, 'test\n\ntest2');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').first().click();
  await page.getByLabel('Heading level').selectOption('2');
  await expect(editor.locator('h2')).toHaveText('test');
  await expect(editor.locator('p')).toHaveText('test2');
  await expect(page.locator('nav')).toContainText('test');
  await page.getByLabel('Heading level').selectOption('3');
  expect(await source(page)).toBe('### test\n\ntest2\n');
  await page.getByLabel('Rendered preview', { exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(editor).toContainText('test2');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(editor.locator('h3')).toHaveText('test');
});

test('numbering toggles mid-document and source remains clean', async ({
  page,
}) => {
  await document(page, '# Title\n\n## First\n\n### Child\n\n## Second\n');
  await page.getByLabel('Number headings').check();
  await expect(page.locator('.markx-editor h3')).toHaveAttribute(
    'data-number',
    '1.1.1',
  );
  await expect(page.locator('nav')).toContainText('1.2 Second');
  await page.getByRole('button', { name: '1.2 Second', exact: true }).click();
  expect(await source(page)).toContain('## Second');
  await page
    .getByLabel('Markdown source', { exact: true })
    .fill('# Title\n\n## First renamed\n');
  await expect(page.locator('nav')).toContainText('First renamed');
  await expect(page.locator('nav')).not.toContainText('Second');
});

test('list exits to paragraph, typing and wrapping never duplicate content', async ({
  page,
}) => {
  await document(page, '- test\n- test2\n');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('li').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('普通正文');
  await expect(editor.locator(':scope > p')).toHaveText('普通正文');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  const long = 'long'.repeat(500);
  await page.keyboard.insertText(long);
  expect(await source(page)).toContain(`普通正文${long}`);
});

test('save immediately after typing writes latest input and reopens intact', async ({
  page,
  request,
}) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/saved.md`;
  await document(page, '## Heading\n\nbody');
  await page.getByLabel('Save path').fill(path);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' latest');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await expect(
    page.getByRole('button', { name: 'Save', exact: true }),
  ).toBeDisabled();
  const saved = await readFile(path, 'utf8');
  expect(saved).toContain('body latest');
  const reopened = await request.post('/api/parse', { data: { path } });
  expect((await reopened.json()).markdown).toBe(saved);
});

test('a saved file reopens from the recent list', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Notes\n\nhello recent');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  const recent = page.getByRole('button', { name: 'Open recent notes.md' });
  await expect(recent).toBeVisible();
  await page.goto('/');
  await recent.click();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toContainText(
    'hello recent',
  );
});

test('unsaved edits can be restored after reload', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Notes\n\nhello');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' unsaved');
  await expect(editor).toContainText('hello unsaved');
  await page.reload();
  await page.getByRole('button', { name: 'Restore unsaved changes to notes.md' }).click();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toContainText(
    'hello unsaved',
  );
  expect(await readFile(path, 'utf8')).not.toContain('unsaved');
});

test('discarding unsaved edits reopens the saved file', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Notes\n\nhello');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' unsaved');
  await expect(editor).toContainText('hello unsaved');
  await page.reload();
  await page.getByRole('button', { name: 'Discard unsaved changes to notes.md' }).click();
  await page.getByRole('button', { name: 'Open recent notes.md' }).click();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toContainText('hello');
  await expect(page.getByRole('textbox', { name: 'Document editor' })).not.toContainText(
    'unsaved',
  );
  await expect(
    page.getByRole('button', { name: 'Restore unsaved changes to notes.md' }),
  ).toHaveCount(0);
});

test('empty source refreshes and saves', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  await document(page, '');
  await expect(page.locator('nav')).not.toContainText('Untitled');
  await page.getByLabel('Save path').fill(`${dir}/empty.md`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  expect(await readFile(`${dir}/empty.md`, 'utf8')).toBe('');
});

test('desktop and narrow layouts keep editor controls visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await document(page, '# Title\n\n## Chapter\n\nBody');
  await page.getByLabel('Number headings').check();
  await expect(page.locator('.markx-editor h2')).toHaveAttribute(
    'data-number',
    '1.1',
  );
  await page.screenshot({
    path: 'test-results/editor-desktop.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(page.getByLabel('Heading level')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/editor-narrow.png',
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByLabel('Heading level')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: 'test-results/editor-mobile.png',
    fullPage: true,
  });
});

test('composition and paste preserve text, Markdown formatting and HTML lists', async ({
  page,
  context,
}) => {
  await document(page, '');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  const session = await context.newCDPSession(page);
  await session.send('Input.imeSetComposition', {
    text: '中文',
    selectionStart: 2,
    selectionEnd: 2,
  });
  await session.send('Input.insertText', { text: '中文' });
  await expect(editor).toHaveText('中文');
  await page.keyboard.press('Enter');
  await editor.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', '## Pasted heading\n\n- one\n- two');
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(editor.locator('h2')).toHaveText('Pasted heading');
  await expect(editor.locator('li')).toHaveCount(2);
  expect(await source(page)).toContain('中文');
  await page.getByLabel('Rendered preview', { exact: true }).click();
  await editor.locator('li').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await editor.evaluate((el) => {
    const data = new DataTransfer();
    data.setData(
      'text/html',
      '<p><strong>HTML bold</strong></p><ul><li>HTML item</li></ul>',
    );
    el.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect(editor.locator('strong')).toHaveText('HTML bold');
  await expect(editor).toContainText('HTML item');
});

test('heading identity and internal link survive a rendered rename', async ({
  page,
}) => {
  await document(page, '## Target\n\n[Target](#target)\n');
  const heading = page.locator('.markx-editor h2');
  await expect(heading).toHaveAttribute('id', /^section-/);
  const id = await heading.getAttribute('id');
  await heading.click();
  await heading.evaluate((el) => {
    const range = window.document.createRange();
    range.selectNodeContents(el);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await page.keyboard.insertText('Renamed');
  await expect(heading).toHaveText('Renamed');
  await expect(page.locator('nav')).toContainText('Renamed');
  await expect(heading).toHaveAttribute('id', id!);
  await expect(page.locator('.markx-editor a')).toHaveAttribute(
    'href',
    '#renamed',
  );
  expect(
    await page.evaluate(() => window.getSelection()?.anchorNode?.textContent),
  ).toBe('Renamed');
});

test('Chinese composition, system menu undo, and save as keep the latest draft', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const listeners = new Map<string, Array<() => void>>();
    const runtime = window as Window & {
      runtime?: {
        EventsOn: (name: string, callback: () => void) => () => void;
      };
      emitMenu?: (name: string) => void;
    };
    runtime.runtime = {
      EventsOn(name, callback) {
        const list = listeners.get(name) ?? [];
        list.push(callback);
        listeners.set(name, list);
        return () => {
          listeners.set(
            name,
            (listeners.get(name) ?? []).filter((fn) => fn !== callback),
          );
        };
      },
    };
    runtime.emitMenu = (name) => {
      for (const callback of listeners.get(name) ?? []) callback();
    };
  });
  await document(page, '正文');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').click();
  await page.keyboard.press('End');
  const session = await context.newCDPSession(page);
  await session.send('Input.imeSetComposition', {
    text: '中文',
    selectionStart: 2,
    selectionEnd: 2,
  });
  await session.send('Input.insertText', { text: '中文' });
  await expect(editor).toContainText('正文中文');
  await page.evaluate(() => {
    const emit = (window as Window & { emitMenu?: (name: string) => void })
      .emitMenu;
    if (!emit) throw new Error('menu bridge missing');
    emit('markx:undo');
  });
  await expect(editor).toHaveText('正文');
  await page.evaluate(() => {
    (window as Window & { emitMenu: (name: string) => void }).emitMenu(
      'markx:redo',
    );
  });
  await expect(editor).toContainText('正文中文');
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/copy.md`;
  await page.getByLabel('Save path').fill(path);
  await page.evaluate(() => {
    (window as Window & { emitMenu: (name: string) => void }).emitMenu(
      'markx:save-as',
    );
  });
  await expect(page.getByRole('status')).toContainText('Saved');
  expect(await readFile(path, 'utf8')).toContain('正文中文');
});

test('heading numbering survives reopen and numbered export strips old prefixes', async ({
  page,
}) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/numbered.md`;
  await document(page, '# Title\n\n## 9.9 Second\n\n[Second](#99-second)\n');
  await page.getByLabel('Number headings').check();
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  const saved = await readFile(path, 'utf8');
  expect(saved).toContain('heading_numbering: true');
  expect(saved).toContain('## 9.9 Second');
  expect(saved).not.toContain('## 1.1');
  await page.getByRole('button', { name: 'Export numbered Markdown' }).click();
  await expect(page.getByRole('status')).toContainText('Exported');
  expect(await readFile(`${dir}/numbered.numbered.md`, 'utf8')).toContain(
    '## 1.1 Second',
  );
  await page.goto('/');
  await page.getByPlaceholder('/path/to/file.md').fill(path);
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.getByLabel('Number headings')).toBeChecked();
  expect(await source(page)).toContain('## 9.9 Second');
  await expect(page.locator('.markx-editor h2')).toHaveAttribute(
    'data-number',
    '1.1',
  );
});

test('section search inserts a numbered label and broken links can be repaired', async ({
  page,
}) => {
  await document(page, '# Title\n\n## Alpha\n\n## Beta\n\n[gone](#missing)\n');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.locator('p').last().click();
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByLabel('Search sections').fill('beta');
  await page.getByLabel('Link label').selectOption('number');
  await page
    .locator('.markx-link-picker')
    .getByRole('button', { name: '1.2 Beta', exact: true })
    .click();
  expect(await source(page)).toContain('[1.2 Beta](#beta)');
  await page.getByLabel('Repair target for #missing').selectOption({
    label: '1.1 Alpha',
  });
  await page.getByRole('button', { name: 'Repair #missing' }).click();
  await expect
    .poll(async () => source(page))
    .toContain('[gone](#alpha)');
});

test('find and replace walks rendered matches and source syntax', async ({
  page,
}) => {
  await document(page, 'alpha beta alpha\n\n## Second\n');
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await page.keyboard.press('ControlOrMeta+f');
  const find = page.getByRole('textbox', { name: 'Find', exact: true });
  await find.fill('alpha');
  await expect(page.getByLabel('Find status')).toHaveText('1 of 2');
  await expect(editor.locator('.markx-find-current')).toHaveCount(1);
  await expect(editor.locator('.markx-find-match')).toHaveCount(1);
  await find.press('Enter');
  await expect(page.getByLabel('Find status')).toHaveText('2 of 2');
  await find.press('Enter');
  await expect(page.getByLabel('Find status')).toHaveText('1 of 2');
  await page.getByRole('textbox', { name: 'Replace with' }).fill('A');
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  await expect(editor).toContainText('A beta alpha');
  await page.getByRole('button', { name: 'Replace all', exact: true }).click();
  await expect(editor).toContainText('A beta A');
  await expect(page.getByLabel('Find status')).toHaveText('No matches');

  await page.getByLabel('Source Markdown', { exact: true }).click();
  await page.keyboard.press('ControlOrMeta+Shift+f');
  await expect(page.getByRole('textbox', { name: 'Replace with' })).toBeFocused();
  await find.fill('##');
  await expect(page.getByLabel('Find status')).toHaveText('1 of 1');
  await page.getByRole('textbox', { name: 'Replace with' }).fill('#');
  await page.getByRole('button', { name: 'Replace', exact: true }).click();
  const text = await page.getByLabel('Markdown source').inputValue();
  expect(text).toContain('# Second');
  expect(text).not.toContain('##');
});

test('diagnostics explain structural issues and apply a deterministic fix', async ({
  page,
}) => {
  await document(
    page,
    '# Title\n\n### Jump\n\n## Second\n\nSee section 1.2 for details.\n\n[1.1 Second](#second)\n\n[gone](#seco)\n',
  );
  await expect(page.getByText('Heading "Jump" jumps from level 1 to 3.')).toBeVisible();
  await page.getByRole('button', { name: 'Change to heading level 2' }).click();
  await expect.poll(() => source(page)).toContain('## Jump');
  await page.getByRole('button', { name: 'Update link label to 1.2 Second' }).click();
  await expect.poll(() => source(page)).toContain('[1.2 Second](#second)');
  await page.getByRole('button', { name: 'Link section 1.2 to Second' }).click();
  await expect.poll(() => source(page)).toContain('[section 1.2](#second)');
  await page.getByRole('button', { name: 'Retarget link to Second' }).click();
  await expect.poll(() => source(page)).toContain('[gone](#second)');
});

test('a section comment stays attached after rename and reopen', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Title\n\n## Second\n\nBody\n');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.locator('.markx-editor p', { hasText: 'Body' }).evaluate((el) => {
    const node = el.firstChild;
    if (!node) throw new Error('missing paragraph text');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, node.textContent?.length ?? 0);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Needs a source');
  await page.getByRole('button', { name: 'Add comment', exact: true }).click();
  await expect(page.getByLabel('Comments')).toContainText('Needs a source');
  await expect(page.locator('[data-comment-line]')).toBeVisible();

  const heading = page.locator('.markx-editor h2');
  await heading.click();
  await heading.evaluate((el) => {
    const range = window.document.createRange();
    range.selectNodeContents(el);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await page.keyboard.insertText('Renamed');
  const comments = page.getByLabel('Comments');
  await expect(comments).toContainText('Needs a source');
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');

  await page.reload();
  await page.getByRole('button', { name: 'Open recent notes.md' }).click();
  await expect(page.getByLabel('Comments')).toContainText('Needs a source');
  await expect(page.getByLabel('Comments')).toContainText('Body');
  await page.getByRole('button', { name: 'Delete comment on Body' }).click();
  await expect(page.getByLabel('Comments')).toContainText('Select text, then Comment.');
  await page.reload();
  await page.getByRole('button', { name: 'Open recent notes.md' }).click();
  await expect(page.getByLabel('Comments')).toContainText('Select text, then Comment.');
});

test('deleting a section previews the sections and links it removes', async ({ page }) => {
  await document(
    page,
    '# Title\n\n## Kept\n\nSee [Second](#second).\n\n## Second\n\n### Child\n\nBody\n',
  );
  await page.getByRole('navigation').getByRole('button', { name: 'Second', exact: true }).click();
  const impact = page.getByLabel('Section impact');
  await expect(impact).toContainText('Removes "Second" and "Child".');
  await expect(impact).toContainText('Breaks the link "Second" in "Kept".');
  await page.getByRole('button', { name: 'Delete section Second' }).click();
  await expect.poll(() => source(page)).not.toContain('## Second');
  await expect.poll(() => source(page)).not.toContain('### Child');
  await expect.poll(() => source(page)).toContain('## Kept');
  await expect.poll(() => source(page)).toContain('[Second](#second)');
});

test('moving a section previews the level change and nested sections', async ({ page }) => {
  await document(page, '# Title\n\n## Alpha\n\nText.\n\n## Beta\n\n### Nested\n\nBody.\n');
  await page.getByRole('navigation').getByRole('button', { name: 'Beta', exact: true }).click();
  await page.getByLabel('Move destination').selectOption({ label: 'Alpha' });
  const impact = page.getByLabel('Section impact');
  await expect(impact).toContainText('Moves "Beta" under "Alpha".');
  await expect(impact).toContainText('Heading level changes from 2 to 3.');
  await expect(impact).toContainText('"Nested" moves with it.');
  await page.getByRole('button', { name: 'Move section Beta' }).click();
  await expect.poll(() => source(page)).toContain('### Beta');
  await expect.poll(() => source(page)).toContain('#### Nested');
});

test('a saved reference warns when its target content changes', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Title\n\n## Kept\n\nSee [Second](#second).\n\n## Second\n\nOriginal target.\n');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await expect(page.getByLabel('Document quality')).toContainText('No issues');
  await page.locator('.markx-editor p', { hasText: 'Original target.' }).click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' more');
  const quality = page.getByLabel('Document quality');
  await expect(quality).toContainText('1 changed reference');
  await expect(quality).toContainText(
    'Link "Second" in "Kept" points at "Second", whose content changed.',
  );
});

test('the command palette opens source and jumps to a section', async ({ page }) => {
  await document(page, '# Title\n\n## Second\n\nBody\n');
  await page.keyboard.press('Control+k');
  const command = page.getByRole('textbox', { name: 'Command', exact: true });
  await command.fill('source');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Markdown source')).toBeVisible();
  await page.keyboard.press('Control+k');
  await command.fill('Second');
  await page.getByRole('option', { name: 'Go to Second' }).click();
  await expect(page.getByLabel('Comment on Second')).toBeVisible();
});

test('workspace settings number new documents and reopen files for editing', async ({
  page,
}) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Title\n\nBody\n');
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.keyboard.press('Control+k');
  const command = page.getByRole('textbox', { name: 'Command', exact: true });
  await command.fill('settings');
  await page.keyboard.press('Enter');
  await page.getByLabel('Number headings in new documents').check();
  await page.getByLabel('Open saved files in edit mode').check();
  await page.getByRole('button', { name: 'Back to document' }).click();
  await page.keyboard.press('Control+k');
  await command.fill('New document');
  await page.keyboard.press('Enter');
  await expect(page.locator('.markx-editor h1')).toHaveAttribute('data-number', '1');
  expect(await source(page)).toContain('heading_numbering: true');
  await page.reload();
  await page.getByRole('button', { name: 'Open recent notes.md' }).click();
  await expect(page.getByRole('switch', { name: 'Edit' })).toBeChecked();
});

test('appearance settings change the theme and document type', async ({ page }) => {
  await document(page, '# Title\n\nBody\n');
  await page.keyboard.press('Control+k');
  const command = page.getByRole('textbox', { name: 'Command', exact: true });
  await command.fill('theme');
  await page.keyboard.press('Enter');
  await page.getByLabel('Theme').selectOption('dark');
  await page.getByLabel('Document font').selectOption('serif');
  await page.getByLabel('Document text size').selectOption('large');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Back to document' }).click();
  await expect(page.locator('.markx-editor')).toHaveCSS('font-size', '20px');
  await expect(page.locator('.markx-editor')).toHaveCSS('font-family', /Georgia/);
  await page.getByLabel('Source Markdown', { exact: true }).click();
  const sourceBox = page.getByLabel('Markdown source', { exact: true });
  await expect(sourceBox).toHaveCSS('font-size', '14px');
  await expect(sourceBox).toHaveCSS('font-family', /mono/);
  await expect(sourceBox).toHaveValue(/# Title/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-document-font', 'serif');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Theme')).toHaveValue('dark');
  await page.getByLabel('Theme').selectOption('light');
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('html export keeps the source clean and pdf opens the same document', async ({ page }) => {
  const dir = await mkdtemp('/private/tmp/markx-e2e-');
  const path = `${dir}/notes.md`;
  await document(page, '# Title\n\nBody <b>raw</b>\n\n## Second\n');
  await page.getByLabel('Number headings').check();
  await page.getByLabel('Save path').fill(path);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved');
  await page.getByRole('button', { name: 'Export HTML' }).click();
  await expect(page.getByRole('status')).toContainText('Exported');
  const html = await readFile(`${dir}/notes.html`, 'utf8');
  expect(html).toContain('<h1');
  expect(html).toContain('1 Title');
  expect(html).toContain('1.1 Second');
  expect(html).toContain('&lt;b&gt;raw&lt;/b&gt;');
  expect(html).not.toContain('heading_numbering');
  const saved = await readFile(path, 'utf8');
  expect(saved).toContain('# Title');
  expect(saved).not.toContain('# 1 Title');
  await page.getByRole('button', { name: 'Export PDF' }).click();
  await expect(page.getByRole('status')).toContainText('Save as PDF');
  const preview = page.getByTitle('PDF preview');
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((frame: HTMLIFrameElement) => frame.contentDocument?.body.textContent ?? ''))
    .toContain('1 Title');
  await page.getByRole('button', { name: 'Close preview' }).click();
  await expect(preview).toBeHidden();
});

test('Mermaid renders while retaining its source', async ({ page }) => {
  await document(page, '```mermaid\ngraph TD\nA --> B\n```\n');
  await expect(page.locator('.markx-editor svg')).toBeVisible();
  expect(await source(page)).toContain('A --> B');
});
