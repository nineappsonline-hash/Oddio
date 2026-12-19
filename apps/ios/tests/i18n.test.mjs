import { test } from 'node:test';
import assert from 'node:assert/strict';
import { t, setLanguage, language, countLabel } from '../www/i18n.mjs';
test('Arabic labels and number units', () => {
  setLanguage('ar');
  assert.equal(language(), 'ar');
  assert.equal(t('Play'), 'تشغيل');
  assert.equal(t('Library'), 'مكتبتي');
  assert.match(countLabel(12, 'plays'), /استماع$/);
  assert.equal(t('Unknown title'), 'Unknown title');
});
test('English and unsupported locale fallback', () => {
  setLanguage('en');
  assert.equal(t('Play'), 'Play');
  assert.equal(countLabel(12, 'plays'), '12 plays');
  setLanguage('xx');
  assert.equal(language(), 'en');
});
