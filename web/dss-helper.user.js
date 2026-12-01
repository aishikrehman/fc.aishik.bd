// ==UserScript==
// @name         DSS Helper (fc.aishik.bd)
// @namespace    https://fc.aishik.bd/
// @version      5.25
// @description  ফ্যামিলি কার্ড (fc.bhata.gov.bd) সহায়ক — প্রতিবার পাতা খুললেই নিজে থেকে চালু হয় (বুকমার্ক চাপতে হয় না)
// @match        https://fc.bhata.gov.bd/*
// @run-at       document-start
// @grant        none
// @noframes
// @homepageURL  https://fc.aishik.bd/
// @downloadURL  https://fc.aishik.bd/web/dss-helper.user.js
// @updateURL    https://fc.aishik.bd/web/dss-helper.user.js
// ==/UserScript==
// Only starts web/loader.js from fc.aishik.bd — the newest helper loads every time, so this script never needs updating.
(function () {
  'use strict';
  window.__DH_AUTO = true;
  var s = document.createElement('script');
  s.dataset.auto = '1';
  s.src = 'https://fc.aishik.bd/web/loader.js?t=' + Math.floor(Date.now() / 3600000);   // fresh at least every hour
  (document.head || document.documentElement).appendChild(s);
})();
