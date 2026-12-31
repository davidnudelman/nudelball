/** Lists translation keys used by the new screens that English does not define. */
import { readFileSync } from 'node:fs';
import { LANG } from '../src/data/i18n';
const keys = readFileSync(process.argv[2] ?? '', 'utf8').split('\n').filter(Boolean);
console.log(keys.filter(k => !(k in LANG.en)).join(' '));
