(() => {
  const START_MARKER = "---AKI-SIG---";

  function stripExistingSignature(text) {
    const idx = text.indexOf(START_MARKER);
    return idx === -1 ? text : text.slice(0, idx);
  }

  function requestSign(text, retryLeft = 1) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "AKI_SIGN_TEXT", text }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) {
          if (retryLeft > 0) {
            setTimeout(() => resolve(requestSign(text, retryLeft - 1)), 250);
            return;
          }
          resolve({
            ok: false,
            error: chrome.runtime.lastError?.message || res?.error || "Bridge未接続"
          });
        } else {
          resolve({ ok: true, data: res.data });
        }
      });
    });
  }

  function injectSignBar(editor) {
    if (editor.dataset.akiSignerAttached === "1") return;
    editor.dataset.akiSignerAttached = "1";

    const bar = document.createElement("div");
    bar.className = "aki-signer-bar";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "aki-signer-btn";
    btn.textContent = "🔏 AKI 署名 (Zero-Disk)";

    const status = document.createElement("span");
    status.className = "aki-signer-status";
    status.textContent = "署名準備完了";

    btn.addEventListener("click", async () => {
      const rawText = stripExistingSignature(editor.innerText || "").trim();
      if (!rawText) {
        status.className = "aki-signer-status aki-signer-err";
        status.textContent = "本文を入力してから署名してください。";
        return;
      }

      btn.disabled = true;
      status.className = "aki-signer-status";
      status.textContent = "署名を生成中...";

      const res = await requestSign(rawText);
      btn.disabled = false;

      if (!res.ok) {
        status.className = "aki-signer-status aki-signer-err";
        status.textContent = `✕ 署名不可 (Fail-Close): ${res.error}`;
        return;
      }

      const { normalized_text, sig_block, username } = res.data;
      editor.innerText = `${normalized_text}\n\n${sig_block}`;
      editor.dispatchEvent(new Event("input", { bubbles: true }));

      status.className = "aki-signer-status aki-signer-ok";
      status.textContent = `✓ 署名付与済み (${username} / Zero-Disk)`;
    });

    bar.appendChild(btn);
    bar.appendChild(status);

    if (editor.parentNode) {
      editor.parentNode.insertBefore(bar, editor);
    }
  }

  function scanComposeBoxes() {
    // Gmail作成画面の本文エリア（日本語・英語両対応）
    const editors = document.querySelectorAll(
      'div[role="textbox"][contenteditable="true"][aria-label*="本文"], ' +
      'div[role="textbox"][contenteditable="true"][aria-label*="Body"]'
    );
    editors.forEach(injectSignBar);
  }

  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scanComposeBoxes, 400);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scanComposeBoxes();
})();