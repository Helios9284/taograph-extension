const DEFAULT_SETTINGS = {
  enabled: true,
  fromUrl: "2.25.157.248:3000",
  toUrlTemplate: "https://taoflows.app/subnets/{n}",
};

const PLACEHOLDER = "{n}";
const SS58_PLACEHOLDER = "{ss58}";
const PROFILE_URL_TEMPLATE = "https://backprop.finance/profile/{ss58}";
const MIN_NETUID = 0;
const SS58_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{46,50}$/;

const ALLOWED_PANEL_PREFIXES = [
  "my",
  "watch",
  "mempool",
  "block",
];

const ADDRESS_PANEL_PREFIXES = [
  "transfers",
  "mempool",
  "block",
];

function isValidNetuid(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= MIN_NETUID;
}

function isSs58Address(value) {
  const address = String(value || "").trim();
  return SS58_PATTERN.test(address);
}

function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
      resolve({ ...DEFAULT_SETTINGS, ...stored });
    });
  });
}

function normalizeHostname(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^www\./, "");
  if (host === "127.0.0.1" || host === "::1") {
    return "localhost";
  }
  return host;
}

function getTemplateSite(template) {
  try {
    const url = new URL(template.replaceAll(PLACEHOLDER, "0"));
    return {
      hostname: normalizeHostname(url.hostname),
      pathname: normalizePathname(url.pathname),
      searchParams: url.searchParams,
    };
  } catch {
    return null;
  }
}

function originsMatch(tabUrl, template) {
  try {
    const tab = new URL(tabUrl);
    const tmpl = new URL(template.replaceAll(PLACEHOLDER, "0"));
    return (
      normalizeHostname(tab.hostname) === normalizeHostname(tmpl.hostname) &&
      tab.protocol === tmpl.protocol
    );
  } catch {
    return false;
  }
}

function matchesBackpropTerminalTab(tabUrl, template) {
  const site = getTemplateSite(template);
  if (!site || site.hostname !== "backprop.finance") {
    return null;
  }
  if (site.pathname !== "/dtao/terminal") {
    return null;
  }

  try {
    const tab = new URL(tabUrl);
    if (normalizeHostname(tab.hostname) !== "backprop.finance") {
      return false;
    }
    if (normalizePathname(tab.pathname) !== "/dtao/terminal") {
      return false;
    }

    const buy = tab.searchParams.get("buy");
    if (!buy || !/^\d+(-[^&]+)?$/.test(buy)) {
      return false;
    }

    const requiredSell = site.searchParams.get("sell");
    if (requiredSell != null) {
      const actualSell = tab.searchParams.get("sell");
      if (actualSell != null && actualSell !== requiredSell) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

function hostPortFromUrl(url) {
  const parsed = new URL(url);
  const host = normalizeHostname(parsed.hostname);
  const port = parsed.port || (parsed.protocol === "https:" ? "443" : "80");

  return {
    host,
    port,
    hostPort: parsed.port ? `${host}:${parsed.port}` : host,
    origin: parsed.origin,
    href: parsed.href,
  };
}

function hostMatches(fromUrl, pageUrl) {
  try {
    const from = fromUrl.trim().toLowerCase();
    if (!from) {
      return false;
    }

    const tab = hostPortFromUrl(pageUrl);

    if (from.includes("://")) {
      if (from.includes("*")) {
        return tab.href.startsWith(from.split("*")[0]);
      }
      const expected = hostPortFromUrl(from);
      const page = new URL(pageUrl);
      return (
        tab.host === expected.host &&
        tab.port === expected.port &&
        page.protocol === new URL(from).protocol
      );
    }

    if (from.includes(":")) {
      const [fromHost, fromPort] = from.split(":");
      return tab.host === normalizeHostname(fromHost) && tab.port === fromPort;
    }

    return tab.host === normalizeHostname(from);
  } catch {
    return false;
  }
}

function normalizePathname(pathname) {
  const path = pathname || "/";
  if (path.length > 1 && path.endsWith("/")) {
    return path.slice(0, -1);
  }
  return path || "/";
}

function valueMatchesTemplate(templateValue, actualValue) {
  const parts = String(templateValue).split(PLACEHOLDER);
  if (parts.length === 1) {
    return templateValue === actualValue;
  }

  let regex = "^";
  for (let i = 0; i < parts.length; i += 1) {
    regex += parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (i < parts.length - 1) {
      regex += "(\\d+)";
    }
  }
  regex += "$";
  return new RegExp(regex).test(String(actualValue));
}

function urlMatchesTemplate(tabUrl, template) {
  const backpropMatch = matchesBackpropTerminalTab(tabUrl, template);
  if (backpropMatch !== null) {
    return backpropMatch;
  }

  try {
    const tab = new URL(tabUrl);
    if (!originsMatch(tabUrl, template)) {
      return false;
    }

    const [templatePathPart, templateQueryPart = ""] = template.split("?");
    const templatePath = templatePathPart.replace(/^https?:\/\/[^/?#]+/, "") || "/";
    const templateSegments = normalizePathname(templatePath).split("/");
    const tabSegments = normalizePathname(tab.pathname).split("/");

    if (templateSegments.length !== tabSegments.length) {
      return false;
    }

    for (let i = 0; i < templateSegments.length; i += 1) {
      const segment = templateSegments[i];
      if (segment === PLACEHOLDER) {
        if (!/^\d+$/.test(tabSegments[i])) {
          return false;
        }
      } else if (segment !== tabSegments[i]) {
        return false;
      }
    }

    if (!templateQueryPart) {
      return true;
    }

    const queryPart = templateQueryPart.split("#")[0];
    for (const pair of queryPart.split("&")) {
      if (!pair) {
        continue;
      }
      const eqIndex = pair.indexOf("=");
      const key = eqIndex >= 0 ? pair.slice(0, eqIndex) : pair;
      const templateValue = eqIndex >= 0 ? pair.slice(eqIndex + 1) : "";
      const actualValue = tab.searchParams.get(key);
      if (actualValue == null) {
        return false;
      }
      if (!valueMatchesTemplate(templateValue, actualValue)) {
        return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

function buildUrl(template, number) {
  return template.replaceAll(PLACEHOLDER, String(number));
}

function buildProfileUrl(address) {
  return PROFILE_URL_TEMPLATE.replaceAll(
    SS58_PLACEHOLDER,
    encodeURIComponent(String(address).trim())
  );
}

function matchesBackpropProfileTab(tabUrl) {
  try {
    const tab = new URL(tabUrl);
    if (normalizeHostname(tab.hostname) !== "backprop.finance") {
      return false;
    }

    const path = normalizePathname(tab.pathname);
    const prefix = "/profile/";
    if (!path.startsWith(prefix)) {
      return false;
    }

    return isSs58Address(decodeURIComponent(path.slice(prefix.length)));
  } catch {
    return false;
  }
}

function buildTargetUrl(template, number, existingTabUrl) {
  const base = buildUrl(template, number);
  if (!existingTabUrl) {
    return base;
  }

  try {
    const site = getTemplateSite(template);
    if (site?.hostname !== "backprop.finance" || site.pathname !== "/dtao/terminal") {
      return base;
    }

    const existing = new URL(existingTabUrl);
    const buy = existing.searchParams.get("buy");
    const slugMatch = buy?.match(/^\d+-(.+)$/);
    if (!slugMatch) {
      return base;
    }

    const target = new URL(base);
    target.searchParams.set("buy", `${number}-${slugMatch[1]}`);
    return target.href;
  } catch {
    return base;
  }
}

function pickTargetNetuid(text) {
  const value = String(text || "").trim();
  if (!value) {
    return null;
  }

  const moveMatch = value.match(/^\s*(\d+)\s*(?:→|->|>)\s*(\d+)\s*$/);
  if (moveMatch) {
    const target = moveMatch[2];
    return isValidNetuid(target) ? target : null;
  }

  if (/^\d+$/.test(value) && isValidNetuid(value)) {
    return value;
  }

  return null;
}

function panelTitleFromElement(element) {
  const panel = element.closest(".tao-panel");
  if (panel) {
    const header = panel.querySelector(".tao-panel-header");
    if (header) {
      const titledSpan = header.querySelector("span.shrink-0");
      if (titledSpan?.textContent?.trim()) {
        return titledSpan.textContent.trim().toLowerCase();
      }

      const left = header.querySelector(":scope > div");
      const raw = (left || header).textContent || "";
      return raw.trim().toLowerCase();
    }
  }

  // Legacy selectors (older dashboard builds)
  const summaryPanel = element.closest(".app-summary-panel");
  if (summaryPanel) {
    return summaryPanel
      .querySelector(".app-summary-panel-head h2")
      ?.textContent?.trim()
      .toLowerCase() || "";
  }

  const section = element.closest("section");
  if (section) {
    return section.querySelector("h2")?.textContent?.trim().toLowerCase() || "";
  }

  return "";
}

function isAllowedPanelTitle(title) {
  const normalized = String(title || "").trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return ALLOWED_PANEL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function isAllowedAddressPanelTitle(title) {
  const normalized = String(title || "").trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return ADDRESS_PANEL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function findUidCell(element) {
  if (!element || !(element instanceof Element)) {
    return null;
  }

  const modern = element.closest("td[data-uid-cell], td.tao-uid-cell, td[data-netuid]");
  if (modern) {
    return modern;
  }

  return element.closest("td.col-netuid");
}

function isAllowedNetuidCell(cell) {
  if (!cell || cell.tagName !== "TD") {
    return false;
  }

  const isModernUid =
    cell.hasAttribute("data-uid-cell") ||
    cell.classList.contains("tao-uid-cell") ||
    cell.hasAttribute("data-netuid");
  const isLegacyUid = cell.classList.contains("col-netuid");
  if (!isModernUid && !isLegacyUid) {
    return false;
  }

  if (cell.closest(".app-modal-backdrop, [role='dialog'], dialog")) {
    return false;
  }

  if (
    cell.closest(
      ".app-deposit-netuid-field, .app-deposit-tao, .app-deposit-slip, .app-deposit-slip-group, .app-deposit-settings"
    )
  ) {
    return false;
  }

  return isAllowedPanelTitle(panelTitleFromElement(cell));
}

function extractNumberFromClick(element) {
  const netuidCell = findUidCell(element);
  if (!netuidCell || !isAllowedNetuidCell(netuidCell)) {
    return null;
  }

  const fromData =
    netuidCell.dataset.netuid ||
    netuidCell.dataset.subnetId ||
    netuidCell.getAttribute("data-netuid");
  if (fromData) {
    return pickTargetNetuid(fromData);
  }

  return pickTargetNetuid(netuidCell.textContent);
}

function findAddressAction(element) {
  if (!element || !(element instanceof Element)) {
    return null;
  }

  return element.closest("[data-address-action]");
}

function isAllowedAddressAction(action) {
  if (!action) {
    return false;
  }

  if (action.closest(".app-modal-backdrop, [role='dialog'], dialog")) {
    return false;
  }

  return isAllowedAddressPanelTitle(panelTitleFromElement(action));
}

function extractAddressFromClick(element) {
  const action = findAddressAction(element);
  if (!action || !isAllowedAddressAction(action)) {
    return null;
  }

  const address = (
    action.dataset.address ||
    action.getAttribute("data-address") ||
    ""
  ).trim();

  return isSs58Address(address) ? address : null;
}
