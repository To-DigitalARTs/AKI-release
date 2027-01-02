
/**
 * AKI Web Crypto Verifier (ECDSA P-256 / SHA-256)
 * Compatible with common/aki_core.py (AKICore.sign_data)
 *
 * [Future Extension: SNS DRM (.sigx)]
 * Web Crypto API natively supports ECDH(P-256) + HKDF-SHA256 + AES-256-GCM,
 * enabling in-browser decryption and real-time revocation via mobile_auth_bridge.
 */
const AKIVerifier = (() => {
  function normalizeText(text) {
    return text
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\u00a0/g, " ")
      .split("\n")
      .map((line) => line.replace(/[ \t]+$/, ""))
      .join("\n")
      .trim();
  }

  function base64ToUint8Array(b64) {
    const clean = b64.replace(/\s+/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function derToP1363(derBytes) {
    let offset = 0;
    if (derBytes[offset++] !== 0x30) throw new Error("Invalid DER: missing SEQUENCE");
    const seqLen = derBytes[offset++];
    if (seqLen & 0x80) offset += (seqLen & 0x7f);

    if (derBytes[offset++] !== 0x02) throw new Error("Invalid DER: missing INTEGER (r)");
    const rLen = derBytes[offset++];
    let r = derBytes.slice(offset, offset + rLen);
    offset += rLen;

    if (derBytes[offset++] !== 0x02) throw new Error("Invalid DER: missing INTEGER (s)");
    const sLen = derBytes[offset++];
    let s = derBytes.slice(offset, offset + sLen);

    while (r.length > 0 && r[0] === 0x00) r = r.slice(1);
    while (s.length > 0 && s[0] === 0x00) s = s.slice(1);
    if (r.length > 32 || s.length > 32) throw new Error("Invalid P-256 signature length");

    const p1363 = new Uint8Array(64);
    p1363.set(r, 32 - r.length);
    p1363.set(s, 64 - s.length);
    return p1363;
  }

  async function importPublicKeyPem(pemStr) {
    const b64 = pemStr
      .replace(/-----BEGIN PUBLIC KEY-----/g, "")
      .replace(/-----END PUBLIC KEY-----/g, "")
      .replace(/\s+/g, "");
    const spkiBytes = base64ToUint8Array(b64);

    return crypto.subtle.importKey(
      "spki",
      spkiBytes.buffer,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"]
    );
  }

  function extractBlock(fullText) {
    const startMarker = "---AKI-SIG---";
    const endMarker = "---END-AKI-SIG---";
    const startIdx = fullText.indexOf(startMarker);
    const endIdx = fullText.indexOf(endMarker);
    if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return null;

    const bodyRaw = fullText.slice(0, startIdx);
    const sigJsonStr = fullText.slice(startIdx + startMarker.length, endIdx).trim();
    return { bodyRaw, sigJsonStr };
  }

  async function verifyWithKeyInfo(bodyRaw, sigMeta, keyInfo) {
    const { akid, sig } = sigMeta;

    if (!keyInfo || keyInfo.status === "NOT_FOUND") {
      return {
        status: "UNKNOWN_KEY",
        akid,
        message: "AKID上に存在しないアイデンティティです（削除済みまたは未登録）"
      };
    }

    if (keyInfo.status && keyInfo.status !== "ACTIVE") {
      return {
        status: "REVOKED",
        akid,
        displayName: keyInfo.display_name || akid,
        message: `この署名者は失効しています（Status: ${keyInfo.status}）`
      };
    }

    try {
      const cryptoKey = await importPublicKeyPem(keyInfo.public_key_pem);
      const p1363Sig = derToP1363(base64ToUint8Array(sig));
      const messageBytes = new TextEncoder().encode(normalizeText(bodyRaw));

      const isValid = await crypto.subtle.verify(
        { name: "ECDSA", hash: { name: "SHA-256" } },
        cryptoKey,
        p1363Sig,
        messageBytes
      );

      if (isValid) {
        return {
          status: "VERIFIED",
          akid,
          displayName: keyInfo.display_name || akid,
          message: "発信元の身元確認済み・本文の改ざんなし（AKIDリアルタイム照合済）"
        };
      }
      return {
        status: "TAMPERED",
        akid,
        displayName: keyInfo.display_name || akid,
        message: "警告：署名が一致しません（本文の改ざん、またはなりすましの可能性）"
      };
    } catch (err) {
      return {
        status: "ERROR",
        akid,
        message: `検証エラー: ${err.message}`
      };
    }
  }

  return { extractBlock, verifyWithKeyInfo };
})();