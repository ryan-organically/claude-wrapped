// Invented people. None of this is anybody's real history.
const at = (m, d, h, min = 0) => +new Date(2026, m - 1, d, h, min);
const say = (dir, list) => list.map(([t, display]) => ({ display, timestamp: t, project: `/home/someone/${dir}`, sessionId: 'x', pastedContents: {} }));
const fill = (dir, words, n, seed) => Array.from({ length: n }, (_, i) => [at(1 + (i * 7 + seed) % 11, 1 + (i * 5) % 27, 9 + (i * 3) % 9, (i * 13) % 60), words[i % words.length]]);
export const PEOPLE = {
  tiny: say('garden', [[at(12, 20, 10), 'hi'], [at(12, 20, 10, 2), 'make me a page about tomatoes'], [at(12, 20, 10, 9), 'more tomatoes']]),
  one: say('garden', [[at(12, 20, 10), 'hello']]),
  polite: say('choir', [...fill('choir', ['could you please check the seating plan', 'thank you, that is lovely', 'please add the second verse', 'thanks so much', 'would you mind sorting the altos by height', 'sorry, my mistake, the other one please', 'good morning'], 160, 3), [at(5, 3, 14), 'last one, please'], ...Array.from({ length: 14 }, (_, i) => [at(5, 3, 14, 4 + i * 3), `please move row ${'abcdefghijklmn'[i]} back a little`])]),
  spanish: say('panaderia', [...fill('panaderia', ['cambia el color del botón', 'gracias', 'más grande', 'por favor añade el menú', 'más pequeño', 'sigue sin funcionar', 'sí', 'vale', 'dale', 'claro', 'sí por favor', 'hola'], 180, 5), [at(3, 9, 18, 1), 'el pan sale quemado en la foto'], [at(3, 9, 18, 4), 'el pan sigue quemado en la foto'], [at(3, 9, 18, 9), 'POR QUÉ EL PAN SIGUE QUEMADO'], [at(6, 2, 3, 12), 'por qué el horno tiene ojos']]),
  japanese: say('neko', [...fill('neko', ['ボタンを大きくしてください', 'ありがとう', 'まだ動かない', 'はい', '次', '猫の画像を追加してください'], 90, 2), [at(4, 4, 2, 40), '猫が回転し続けています']]),
  sweary: say('boat', [...fill('boat', ['fix the damn sail', 'this is shit', 'why is the boat upside down', 'wtf', 'still broken', 'no', 'STOP MOVING THE ANCHOR'], 140, 1)]),
  private: say('clinic', [[at(2, 1, 9), 'email jane@example.com the password'], [at(2, 1, 10), 'my divorce lawyer needs this file'], [at(2, 1, 11), 'ask Margaret about the clinic invoice'], [at(2, 1, 12), 'key is sk_test_abcdefghijklmnopqrstuvwx'], [at(2, 2, 3), 'the funeral is on friday'], [at(2, 2, 9), 'open /home/someone/clinic/notes.txt'], [at(2, 2, 10), 'make the logo rounder']]),
  // Everything this person repeats most is private. Only the last three may reach the card.
  card: say('acme-website', [['my divorce lawyer', 9], ['call margaret again', 8], ['Is Margaret ready', 7], ['fix acme now', 7], ['redo the acme website', 6], ['salary sheet', 6], ['this is shit', 5], ['more soup', 4], ['smaller soup', 3]].flatMap(([s, n], k) => Array.from({ length: n }, (_, i) => [at(1 + i, 2 + k, 10, k), s]))),
  dull: say('ledger', fill('ledger', ['run tests', 'commit', 'next', 'push'], 120, 4)),
};
