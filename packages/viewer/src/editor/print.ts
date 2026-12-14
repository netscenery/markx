export function presentPrintableDocument(html: string) {
  document.querySelector('[data-export="pdf"]')?.remove();
  const host = document.createElement('div');
  host.setAttribute('data-export', 'pdf');
  host.style.cssText =
    'position:fixed;inset:0;z-index:40;display:flex;flex-direction:column;background:#fff';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close preview';
  close.style.cssText = 'align-self:flex-end;margin:8px';
  close.addEventListener('click', () => host.remove());
  const frame = document.createElement('iframe');
  frame.title = 'PDF preview';
  frame.style.cssText = 'flex:1;width:100%;border:0;background:#fff';
  host.append(close, frame);
  document.body.appendChild(host);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    host.remove();
    throw new Error('PDF preview failed.');
  }
  doc.open();
  doc.write(html);
  doc.close();
  win.focus();
  if (typeof win.print === 'function') win.print();
}
