// 난이도 점검: node tools/test-balance.mjs
import { trial } from './test-balance-lib.mjs';
for (const D of [1200, 1800]) console.log(D, '안 누름', trial(D, .8, 0, 2), '마구 누름', trial(D, .8, 1, 0), '아껴서 막판 스퍼트', trial(D, .8, .3, .7));
