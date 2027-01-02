const VERIFIER_EDGE_PUBKEY_BASE = "http://127.0.0.1:8110/ext/pubkey/";

// Zero-Trust方針によりキャッシュせず、毎回検証エッジ経由でAKIDへリアルタイム照会
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "AKI_FETCH_PUBKEY") {
    const url = VERIFIER_EDGE_PUBKEY_BASE + encodeURIComponent(message.akid);
    fetch(url, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.status === 404 && data.status === "NOT_FOUND") {
          sendResponse({ ok: true, data: { status: "NOT_FOUND" } });
          return;
        }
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