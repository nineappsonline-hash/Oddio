import { request } from './api.mjs';
import { language } from './i18n.mjs';
export function initNotifications(openLink) {
  const $ = (id) => document.getElementById(id),
    panel = $('notification-screen'),
    list = $('notification-list'),
    badge = $('notification-badge'),
    notice = $('notification-status');
  const ar = () => language() === 'ar',
    tr = (en, arabic) => (ar() ? arabic : en);
  const music = '/api/notifications',
    podcasts = '/api/podcasts/notifications';
  let revision = 0,
    busy = false,
    filter = 'all',
    data = null;
  function el(tag, text, cls) {
    const x = document.createElement(tag);
    if (text) x.textContent = text;
    if (cls) x.className = cls;
    return x;
  }
  function button(text, fn) {
    const b = el('button', text);
    b.type = 'button';
    b.addEventListener('click', () => void fn());
    return b;
  }
  function unread() {
    return (
      (data?.music?.notifications || []).filter((n) => !n.readAt).length +
      (data?.podcasts?.unreadCount || 0)
    );
  }
  function updateBadge() {
    const n = unread();
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : String(n);
  }
  function toggle(label, checked, fn) {
    const row = el('label', null, 'notification-setting');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = busy;
    input.addEventListener('change', () => void mutate(() => fn(input.checked)));
    row.append(el('span', label), input);
    return row;
  }
  async function mutate(fn) {
    if (busy) return;
    busy = true;
    const token = revision;
    try {
      await fn();
      if (token === revision) await refresh();
    } catch {
      if (token === revision)
        notice.textContent = tr(
          'Could not save. Try again.',
          'تعذر الحفظ. حاول مرة أخرى.',
        );
    } finally {
      busy = false;
      if (token === revision && !panel.hidden) render();
    }
  }
  function render() {
    list.replaceChildren();
    if (!data) return;
    if (!data.user) {
      list.append(
        el('p', tr('Sign in to see your notifications.', 'سجّل الدخول لعرض إشعاراتك.')),
        button(tr('Sign in', 'تسجيل الدخول'), () => {
          close();
          $('account-button').click();
        }),
      );
      return;
    }
    const bar = el('div', null, 'notification-toolbar');
    for (const [key, label] of [
      ['all', tr('All', 'الكل')],
      ['unread', tr('Unread', 'غير مقروءة')],
    ]) {
      const b = button(label, () => {
        filter = key;
        render();
      });
      b.setAttribute('aria-pressed', String(filter === key));
      bar.append(b);
    }
    bar.append(button(tr('Refresh', 'تحديث'), refresh));
    const mark = button(tr('Mark all read', 'تحديد الكل كمقروء'), () =>
      mutate(async () => {
        const jobs = [];
        if (data.music) jobs.push(request(music + '/read', 'POST', {}));
        if (data.podcasts?.enabled && !data.podcasts.demo)
          jobs.push(request(podcasts, 'PATCH', { action: 'read_all' }));
        await Promise.all(jobs);
      }),
    );
    mark.disabled = busy || !unread();
    bar.append(mark);
    list.append(bar);
    const rows = [
      ...(data.music?.notifications || []).map((n) => ({
        kind: 'music',
        id: n.id,
        title: n.title,
        body: n.body,
        date: n.createdAt,
        read: !!n.readAt,
      })),
      ...(data.podcasts?.enabled ? data.podcasts.entries || [] : []).map((n) => ({
        kind: 'podcast',
        id: n.episodeId,
        title: n.episodeTitle,
        body: n.showTitle,
        date: n.publishedAt,
        read: n.read,
      })),
    ]
      .filter((n) => filter === 'all' || !n.read)
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    for (const n of rows) {
      const row = el('article', null, 'notification-row' + (n.read ? '' : ' unread'));
      const title = el('strong', n.title);
      title.dir = 'auto';
      const body = el('p', n.body);
      body.dir = 'auto';
      row.append(title, body);
      if (Number.isFinite(Date.parse(n.date)))
        row.append(el('small', new Date(n.date).toLocaleDateString(language())));
      if (n.kind === 'podcast')
        row.append(
          button(tr('Open episode', 'افتح الحلقة'), () => {
            close();
            return openLink('oddio://open/podcasts/episodes/' + encodeURIComponent(n.id));
          }),
        );
      if (!n.read || n.kind === 'podcast') {
        const read = button(
          n.read
            ? tr('Mark unread', 'تحديد كغير مقروء')
            : tr('Mark read', 'تحديد كمقروء'),
          () =>
            mutate(() =>
              n.kind === 'music'
                ? request(music + '/read', 'POST', { ids: [n.id] })
                : request(podcasts, 'PATCH', {
                    action: 'read',
                    episodeId: n.id,
                    read: !n.read,
                  }),
            ),
        );
        read.disabled = busy || (n.kind === 'podcast' && data.podcasts.demo);
        row.append(read);
      }
      list.append(row);
    }
    if (!rows.length) list.append(el('p', tr('No notifications.', 'لا توجد إشعارات.')));
    list.append(el('h2', tr('Preferences', 'التفضيلات')));
    if (data.music?.preferences)
      list.append(
        toggle(
          tr('New music releases', 'الإصدارات الموسيقية الجديدة'),
          !!data.music.preferences.releaseAlerts,
          (v) => request(music + '/preferences', 'POST', { releaseAlerts: v }),
        ),
      );
    if (data.podcasts && !data.podcasts.demo)
      list.append(
        toggle(
          tr('New podcast episodes', 'حلقات البودكاست الجديدة'),
          !!data.podcasts.enabled,
          (v) => request(podcasts, 'PATCH', { action: 'preferences', enabled: v }),
        ),
      );
    list.append(
      el('small', tr('In-app notifications only.', 'إشعارات داخل التطبيق فقط.')),
    );
  }
  async function refresh() {
    const token = ++revision;
    try {
      const user = await request('/api/auth/session');
      if (token !== revision) return;
      if (!user) {
        data = { user: null };
        updateBadge();
        if (!panel.hidden) render();
        return;
      }
      const [m, p] = await Promise.allSettled([request(music), request(podcasts)]);
      if (token !== revision) return;
      data = {
        user,
        music: m.status === 'fulfilled' ? m.value : null,
        podcasts: p.status === 'fulfilled' ? p.value : null,
      };
      updateBadge();
      if (!panel.hidden) {
        notice.textContent =
          m.status === 'rejected' || p.status === 'rejected'
            ? tr('Some notifications could not be loaded.', 'تعذر تحميل بعض الإشعارات.')
            : '';
        render();
      }
    } catch {
      if (token === revision) {
        data = null;
        updateBadge();
        if (!panel.hidden)
          notice.textContent = tr(
            'Unable to load notifications.',
            'تعذر تحميل الإشعارات.',
          );
      }
    }
  }
  function close() {
    panel.hidden = true;
    $('notification-button').focus();
  }
  $('notification-button').addEventListener('click', () => {
    panel.hidden = false;
    notice.textContent = tr('Loading…', 'جارٍ التحميل…');
    list.replaceChildren();
    void refresh();
  });
  $('notification-close').addEventListener('click', close);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refresh();
  });
  return {
    refresh,
    reset() {
      revision++;
      data = null;
      list.replaceChildren();
      updateBadge();
      panel.hidden = true;
      void refresh();
    },
  };
}
