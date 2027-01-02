const BRIDGE_SIGN_URL = "http://127.0.0.1:8008/ext/sign";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "AKI_SIGN_TEXT") {
    fetch(BRIDGE_SIGN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: message.text })
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || `HTTP ${res.status}`);
        }
        sendResponse({ ok: true, data });
      })
      .catch((err) => {
        sendResponse({ ok: false, error: err.message });
      });
    return true;
  }
});