import { t } from './i18n.mjs';
export function contentMenu(node, title, items) {
  const trigger = node('button', '⋯', 'more-button');
  trigger.type = 'button';
  trigger.setAttribute('aria-label', 'More options: ' + title);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.addEventListener('click', () => {
    const dialog = document.getElementById('content-menu');
    const actions = document.getElementById('content-menu-actions');
    document.getElementById('content-menu-title').textContent = title;
    actions.replaceChildren();
    for (const item of items.filter(Boolean)) {
      const button = node(
        'button',
        t(typeof item.label === 'function' ? item.label() : item.label),
      );
      button.type = 'button';
      button.addEventListener('click', async () => {
        dialog.close();
        try {
          await item.run();
        } catch (e) {
          document.getElementById('status').textContent =
            e.message || 'Action unavailable';
        }
      });
      actions.append(button);
    }
    if (!dialog.open) dialog.showModal();
  });
  return trigger;
}
