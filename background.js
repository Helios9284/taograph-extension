importScripts("shared.js");

function sourceRejected(settings, sender) {
  if (!settings.enabled) {
    return { ok: false, reason: "disabled" };
  }

  if (!sender.tab?.url || !hostMatches(settings.fromUrl, sender.tab.url)) {
    return { ok: false, reason: "wrong-source" };
  }

  return null;
}

async function openOrUpdateTab(matchingTabs, targetUrl) {
  if (matchingTabs.length === 0) {
    const created = await chrome.tabs.create({
      url: targetUrl,
      active: false,
    });
    return {
      ok: true,
      created: true,
      tabId: created.id,
      url: targetUrl,
    };
  }

  matchingTabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  const targetTab = matchingTabs[0];

  if (targetTab.url !== targetUrl) {
    await chrome.tabs.update(targetTab.id, { url: targetUrl, active: false });
  }

  return {
    ok: true,
    created: false,
    tabId: targetTab.id,
    url: targetUrl,
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "subnet-click") {
    (async () => {
      const settings = await getSettings();
      const rejected = sourceRejected(settings, sender);
      if (rejected) {
        sendResponse(rejected);
        return;
      }

      const number = String(message.number || "").trim();
      if (!isValidNetuid(number)) {
        sendResponse({ ok: false, reason: "invalid-number" });
        return;
      }

      const tabs = await chrome.tabs.query({});
      const matchingTabs = tabs.filter(
        (tab) => tab.url && urlMatchesTemplate(tab.url, settings.toUrlTemplate)
      );
      const existingUrl = matchingTabs.length > 0
        ? matchingTabs.slice().sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0].url
        : null;
      const targetUrl = buildTargetUrl(settings.toUrlTemplate, number, existingUrl);

      sendResponse(await openOrUpdateTab(matchingTabs, targetUrl));
    })();

    return true;
  }

  if (message.type === "address-click") {
    (async () => {
      const settings = await getSettings();
      const rejected = sourceRejected(settings, sender);
      if (rejected) {
        sendResponse(rejected);
        return;
      }

      const address = String(message.address || "").trim();
      if (!isSs58Address(address)) {
        sendResponse({ ok: false, reason: "invalid-address" });
        return;
      }

      const targetUrl = buildProfileUrl(address);
      const tabs = await chrome.tabs.query({});
      const matchingTabs = tabs.filter(
        (tab) => tab.url && matchesBackpropProfileTab(tab.url)
      );

      sendResponse(await openOrUpdateTab(matchingTabs, targetUrl));
    })();

    return true;
  }

  if (message.type === "get-page-status") {
    (async () => {
      const settings = await getSettings();
      sendResponse({
        enabled: settings.enabled,
        isFrom: hostMatches(settings.fromUrl, message.url),
        fromUrl: settings.fromUrl,
        toUrlTemplate: settings.toUrlTemplate,
      });
    })();

    return true;
  }

  return false;
});
