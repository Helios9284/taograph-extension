const DEFAULT_SETTINGS = {
  enabled: true,
  fromUrl: "2.25.157.248:3000",
  toUrlTemplate: "https://taoflows.app/subnets/{n}",
};

const enabledInput = document.getElementById("enabled");
const fromUrlInput = document.getElementById("fromUrl");
const toUrlTemplateInput = document.getElementById("toUrlTemplate");
const statusEl = document.getElementById("status");

async function loadSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  enabledInput.checked = stored.enabled;
  fromUrlInput.value = stored.fromUrl;
  toUrlTemplateInput.value = stored.toUrlTemplate;
}

async function saveSettings() {
  const settings = {
    enabled: enabledInput.checked,
    fromUrl: fromUrlInput.value.trim(),
    toUrlTemplate: toUrlTemplateInput.value.trim(),
  };

  if (!settings.fromUrl || !settings.toUrlTemplate.includes("{n}")) {
    statusEl.textContent = "Check the From URL and {n} template";
    statusEl.style.color = "#b42318";
    return;
  }

  await chrome.storage.sync.set(settings);
  statusEl.style.color = "#027a48";
  statusEl.textContent = "Saved";
  setTimeout(() => {
    statusEl.textContent = "";
  }, 1200);
}

enabledInput.addEventListener("change", saveSettings);
fromUrlInput.addEventListener("change", saveSettings);
toUrlTemplateInput.addEventListener("change", saveSettings);

document.querySelectorAll(".presets button").forEach((button) => {
  button.addEventListener("click", async () => {
    toUrlTemplateInput.value = button.dataset.template;
    await saveSettings();
  });
});

loadSettings();
