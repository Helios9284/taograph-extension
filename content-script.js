let activeOnThisPage = false;

function showToast(message, isError) {
  const existing = document.getElementById("tao-chart-linker-toast");
  if (existing) {
    existing.remove();
  }

  const toast = document.createElement("div");
  toast.id = "tao-chart-linker-toast";
  toast.textContent = message;
  Object.assign(toast.style, {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    zIndex: "2147483647",
    padding: "10px 14px",
    borderRadius: "8px",
    fontFamily: "system-ui, sans-serif",
    fontSize: "13px",
    color: "#fff",
    background: isError ? "#b42318" : "#027a48",
    boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
    pointerEvents: "none",
  });
  document.documentElement.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}

async function refreshPageStatus() {
  try {
    const response = await chrome.runtime.sendMessage({
      type: "get-page-status",
      url: location.href,
    });

    activeOnThisPage = Boolean(response?.enabled && response?.isFrom);

    if (activeOnThisPage) {
      document.documentElement.dataset.taoChartLinker = "active";
    } else {
      delete document.documentElement.dataset.taoChartLinker;
    }
  } catch {
    activeOnThisPage = false;
    delete document.documentElement.dataset.taoChartLinker;
  }
}

function sendOpenMessage(message, onSuccess, fallbackError) {
  chrome.runtime.sendMessage(message, (response) => {
    if (chrome.runtime.lastError) {
      showToast("Extension error — refresh the page", true);
      return;
    }

    if (response?.ok) {
      onSuccess(response);
      return;
    }

    if (response?.reason === "disabled") {
      showToast("Extension is disabled", true);
      return;
    }

    showToast(fallbackError, true);
  });
}

function onClick(event) {
  if (!activeOnThisPage) {
    return;
  }

  if (!event.ctrlKey && !event.metaKey) {
    const address = extractAddressFromClick(event.target);
    if (address) {
      sendOpenMessage(
        { type: "address-click", address },
        (response) => {
          const action = response.created ? "Opened" : "Updated";
          showToast(`${action} profile on backprop`);
        },
        "Could not open profile tab"
      );
      return;
    }
  }

  const number = extractNumberFromClick(event.target);
  if (!number) {
    return;
  }

  sendOpenMessage(
    { type: "subnet-click", number },
    (response) => {
      const action = response.created ? "Opened" : "Updated";
      showToast(`${action} SN${number} on taoflows`);
    },
    "Could not open chart tab"
  );
}

refreshPageStatus();
document.addEventListener("click", onClick, false);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && (changes.fromUrl || changes.enabled || changes.toUrlTemplate)) {
    refreshPageStatus();
  }
});

window.addEventListener("focus", refreshPageStatus);
