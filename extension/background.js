(function () {
  'use strict';

  browser.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'WIKIFOLIO_OPEN_OPTIONS') {
      return browser.runtime.openOptionsPage();
    }
  });
})();
