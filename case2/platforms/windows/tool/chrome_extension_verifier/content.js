(() => {
  const MARKER = "---AKI-SIG---";
  const TARGET_SELECTORS = '.a3s, [data-testid="tweetText"]';

  function fetchPubkeyFromBridge(akid) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "AKI_FETCH_PUBKEY", akid }, (res) => {
        if (chrome.runtime.lastError || !res?.ok) {
          resolve({
            error: chrome.runtime.lastError?.message || res?.error || "Verifier Edge unreachable"
          });
        } else {
          resolve({ data: res.data });
        }
      });
    });
  }

  function renderBanner(targetEl, result, onReverify) {
    const existing = targetEl.previousElementSibling;
    if (existing && existing.classList.contains("aki-verify-banner")) {
      existing.remove();
    }

    const banner = document.createElement("div");
    banner.className = "aki-verify-banner";

    let icon = "ℹ";
    let statusClass = "aki-status-warn";
    let title = "AKI 検証結果";

    if (result.status === "VERIFIED") {
      icon = "✓";
      statusClass = "aki-status-ok";
      title = `AKI 本人確認済み：${result.displayName}`;
    } else if (result.status === "TAMPERED" || result.status === "INVALID_FORMAT") {
      icon = "⚠";
      statusClass = "aki-status-ng";
      title = "AKI 改ざん・なりすまし検知";
    } else if (result.status === "REVOKED" || result.status === "UNKNOWN_KEY") {
      icon = "✕";
      statusClass = "aki-status-ng";
      title = "AKI 失効・未登録アイデンティティ (Fail-Close)";
    } else if (result.status === "BRIDGE_OFFLINE") {
      icon = "✕";
      statusClass = "aki-status-ng";
      title = "AKI 境界未接続 (Fail-Close)";
    } else {
      icon = "!";
      statusClass = "aki-status-warn";
      title = "AKI 検証エラー";
    }

    banner.classList.add(statusClass);

    const topRow = document.createElement("div");
    topRow.className = "aki-banner-top";

    const header = document.createElement("div");
    header.className = "aki-banner-title";
    header.textContent = `${icon} ${title}`;

    const reverifyBtn = document.createElement("button");
    reverifyBtn.type = "button";
    reverifyBtn.className = "aki-reverify-btn";
    reverifyBtn.textContent = "↻ 再検証";
    reverifyBtn.addEventListener("click", onReverify);

    topRow.appendChild(header);
    topRow.appendChild(reverifyBtn);

    const detail = document.createElement("div");
    detail.className = "aki-banner-detail";
    detail.textContent = result.akid
      ? `${result.message} [${result.akid}]`
      : result.message;

    banner.appendChild(topRow);
    banner.appendChild(detail);

    if (targetEl.parentNode) {
      targetEl.parentNode.insertBefore(banner, targetEl);
    }
  }

  async function verifyElement(el) {
    const text = el.innerText || "";
    const extracted = AKIVerifier.extractBlock(text);
    if (!extracted) return;

    let sigMeta;
    try {
      sigMeta = JSON.parse(extracted.sigJsonStr);
    } catch {
      renderBanner(el, {
        status: "INVALID_FORMAT",
        message: "AKI署名ブロックのJSON形式が破損しています。"
      }, () => verifyElement(el));
      return;
    }

    if (!sigMeta.akid || !sigMeta.sig) {
      renderBanner(el, {
        status: "INVALID_FORMAT",
        message: "AKI署名ブロックに必須項目（akid / sig）がありません。"
      }, () => verifyElement(el));
      return;
    }

    const res = await fetchPubkeyFromBridge(sigMeta.akid);
    if (res.error) {
      renderBanner(el, {
        status: "BRIDGE_OFFLINE",
        akid: sigMeta.akid,
        message: `AKI検証エッジ (identity_verifier_edge :8110) に接続できないため検証を遮断しました（${res.error}）`
      }, () => verifyElement(el));
      return;
    }

    const result = await AKIVerifier.verifyWithKeyInfo(extracted.bodyRaw, sigMeta, res.data);
    renderBanner(el, result, () => verifyElement(el));
  }

  function scanElements() {
    const nodes = document.querySelectorAll(TARGET_SELECTORS);
    for (const el of nodes) {
      const text = el.innerText || "";
      if (!text.includes(MARKER)) continue;
      if (el.dataset.akiVerifiedText === text) continue;
      el.dataset.akiVerifiedText = text;
      verifyElement(el);
    }
  }

  let timer = null;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(scanElements, 300);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  scanElements();
})();