# AKI Case 2: 個人認証・安全受領 仕様書兼運用ガイド (`case2-usage.md`)

> **所有は相手に、主導権はあなたに。エンドユーザーファーストのデータコントロール**

## 1. 概要と 3 大流通モデル

Case 2 では、Case 1 のデータ主権基盤に **個人認証器アダプタ（Zero-Disk モバイル認証）** と **安全受領ゲートウェイ（Ingress Proxy）** を加え、エンドユーザー主導のデータコントロールを実証します。

* **Zero-Disk 認証（`User Plane`）**：PC ディスクから秘密鍵（`private.pem`）を物理シュレッドし、スマートフォン（または検証用モック）から常駐 Bridge 経由で RAM 上のみへ展開します。
* **安全配布（Egress Proxy）**：非 AKI ユーザーへ時限ゲスト KeyCase を発行し、ブラウザ（`/viewer`）上でインメモリ閲覧させます。
* **安全受領（Ingress Proxy）**：非 AKI ユーザーがブラウザ（`/ingress`）から提出した書類をメモリ上で即座に `.seal` 化し、審査後の自動消滅とオープン監査（`/audit`）を両立します。

> [!NOTE]
> 本書は Python 検証環境を基準に記載しています。Windows 評価バイナリ版ではコマンド例中の `python3 <script>.py` を `.\<script>.exe` へ読み替えて実行してください。

---

## 2. アーキテクチャ設計と環境変数

### 2-1. プレーン構成と境界分離

| プレーン            | サービス / ツール       | ポート / プロトコル      | 主な責務                                                     | 接続元                                                       |
| :------------------ | :---------------------- | :----------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- |
| **Control Plane**   | AKID Service            | `8080` (HTTPS mTLS)      | 身元（Identity）の生成・ライフサイクル管理、公開鍵台帳の保持（Case 1 無改修） | Reader Service, 管理用 CLI                                   |
| **Data Plane**      | Reader Service          | `8090` (HTTPS mTLS)      | ポリシー評価（PDP/PEP）、原本封印押印、ゼロ知識監査、PairLog 記録（Case 1 無改修） | クライアント CLI (`aki_app_client`, `mobile_auth_client`) |
| **Data Plane Edge** | Attachment Service      | `8100` (HTTP / Web)      | 社外ゲスト向け Web ビューア（`/viewer`）、安全受領（`/ingress`）、オープン監査（`/audit`） | Web ブラウザ, `fetch_ingress` |
| **Data Plane Edge** | `identity_verifier_edge`   | `8110` (HTTP / ローカル) | アドオン PoC 用・運営側検証エッジ（AKID 公開鍵・ステータス照会代行） | Chrome 拡張 Verifier（アドオン PoC） |
| **User Plane**      | `mobile_auth_bridge`       | `8008` (HTTP / ローカル) | 個人認証器からの秘密鍵オンメモリ受け渡し・`.sig` 公証水際検証 | `mobile_auth_client`, Chrome 拡張 Signer（アドオン PoC） |

### 2-2. Attachment Service 拡張エンドポイント

| エンドポイント | メソッド | 用途・機能説明                                               |
| :------------- | :------- | :----------------------------------------------------------- |
| **`/ingress`** | `GET`    | **安全受領フォーム**：非 AKI ユーザーが書類を D&D で提出し、メモリ上で即座に `.seal` 化（API: `POST /api/ingress/upload`） |
| **`/viewer`**  | `GET`    | **安全閲覧ビューア（Egress）**：時限 KeyCase と `.seal` でブラウザ内インメモリ閲覧（API: `POST /viewer/unseal`） |
| **`/audit`**   | `GET`    | **オープン監査ポータル**：控え `.seal` または Container AKID で受領・開封・廃棄履歴を自己検証（API: `GET /api/audit/timeline`） |

### 2-3. 環境変数

| 環境変数           | 設定例 / 既定値            | 用途・説明                                                   |
| :----------------- | :------------------------- | :----------------------------------------------------------- |
| `AKID_URL`         | `https://localhost:8080`   | AKID サービス接続先                                          |
| `READER_URL`       | `https://localhost:8090`   | Reader サービス接続先                                        |
| `ATTACHMENT_URL`   | `https://localhost:8100`   | Attachment サービス接続先                                    |
| `MOBILE_AUTH_URL`  | `http://<HOST_IP>:8008`    | スマホ実機連携時の待受 URL（本 PoC では同一 PC 内で 1 アクターのみ設定可） |
| `AKI_CRYPTO_TRACE` | `0`（`1` / `true` で有効） | 暗号パイプライン可視化トレースを標準エラー出力（`stderr`）へ出力 |

---

## 3. 環境構築と動作テスト

### 3-1. 環境整備ツール一覧

| ツール               | 目的                                                         | 格納先   |
| :------------------- | :----------------------------------------------------------- | :------- |
| `clone_cases`     | Case 1 から共通基盤および標準ツール群を Case 2 へクローンします（Python 検証環境専用）。 | `infra/` |
| `setup_tls_env`   | mTLS 証明書および各サービスの識別鍵を自動構築します。        | `infra/` |
| `setup_workspace` | 検証シナリオ用の 7 アクターを一括登録し、KeyCase・ツール群を各ワークスペースへ配備します。 | `infra/` |
| `add_account`     | 追加アクターの単体登録ツール。                               | `infra/` |
| `clean_case2`     | Case 2 のワークスペースおよび一時生成物を消去し、初期状態へ復帰します。 | `infra/` |

### 3-2. 初回セットアップ手順

#### Step 1：Case 1 資産のクローン（Python 検証環境のみ）

> [!NOTE]
> Windows 評価バイナリ版では実行不要です。Step 2 へお進みください。

```powershell
# ./case2
infra/clone_cases
```

#### Step 2：mTLS 構築・バックエンド起動・アクター配備

```powershell
# ./case2
# 1. mTLS 証明書およびサービス識別鍵の自動構築
infra/setup_tls_env

# 2. バックエンドサービスの起動（Case 1 共通基盤）
docker compose down -v
docker compose up -d --build

# 3. アクター一括環境構築
infra/setup_workspace
```

##### アクターと役割一覧（7 アクター構成）

| アクター (ID)    | 表示名 | ロール         | Case 2 における役割                                          |
| :--------------- | :----- | :------------- | :----------------------------------------------------------- |
| **`asada`**      | 浅田   | `WRITER`       | **原本作成者（モバイル認証対象）**（Zero-Disk 移行、指名 ACL、ゲスト発行、遠隔失効・延命） |
| **`inoue`**      | 井上   | `WRITER`       | **共同作成・副署アクター**                                   |
| **`uchida`**     | 内田   | `HOLDER`       | **正当受取人 / 審査担当者**（指名閲覧、Ingress 提出書類の受領・開封） |
| **`endou`**      | 遠藤   | `VERIFIER`     | **一般閲覧・検証者**（回数制限・ワンタイム閲覧検証）／ **アドオン PoC では運営側の公式発信担当（広報・SEO 等）** |
| **`ooyabu`**     | 大藪   | `REVOKED_TEST` | **非認可・失効アクター**（自律防衛による水際遮断・KeyCase 消滅検証） |
| **`auditor`**    | 監査官 | `WRITER`       | **統治・監査クライアント**（KeyCase 保持、エスクロー検証）   |
| **`attachment`** | 代行者 | `HOLDER`       | **E2EE-attachment 専属代行プロキシ**（Egress / Ingress の代行処理）／ **アドオン PoC では運営側検証エッジの起動主体** |

### 3-3. 自動統合テスト（`case2_basic_tools`）

モック認証器を用いた秘密鍵の物理シュレッド（Zero-Disk 化）、Bridge デーモン起動、RAM 経由での KeyCase 検証を一括で確認します。

```powershell
# ./case2
tool_integration/case2_basic_tools
```

> **期待結果サマリー**
> Step 1（`migrate_to_mobile --mock` ＆ `keys/private.pem` 物理不在確認）→ Step 2（Bridge 起動）→ Step 3（`mobile_auth_client keycase status` での `In-Memory Only (Zero-Disk)` 確認）がすべて `PASS` となり、終了時に Bridge が自動停止します。

> [!NOTE]
> 統合テスト実行後は `asada` のローカル秘密鍵が移行・抹消された状態になります。手動シナリオを最初からやり直す場合は、次節のクリーン＆再初期化を実行してください。

### 3-4. 環境の初期化（`clean_case2`）

```powershell
# ./case2
# 検証データのリセット（クローン済みソースやツール本体は保持）
infra/clean_case2

# 手動検証へ戻る場合の再初期化コマンド一式
infra/setup_tls_env
docker compose up -d
infra/setup_workspace
```

クローン資産を含めて完全初期化する場合（Python 検証環境専用）：

```powershell
# ./case2
infra/clean_case2 --unclone
```

---

## 4. モバイル認証・Ingress コマンド仕様

### 4-1. 秘密鍵のモバイル認証器への移行（`migrate_to_mobile`）

対象アクターのワークスペース内で実行し、秘密鍵を Reader 公証（`.sig`）付きで個人認証器へ移行後、PC 上の `keys/private.pem` を物理シュレッド消去します。

```powershell
./migrate_to_mobile [--mock] [--ip <IP>] [--port 8008]
```

* `--mock`：スマホ実機を使わず、ローカル擬似エンクレーブ（`mock_secure_enclave.json`）へ即時移行
* `--ip <IP>` / `--port <PORT>`：スマホ接続用ホスト IP・ポートの手動指定（環境変数 `MOBILE_AUTH_URL` でも指定可）

### 4-2. モバイル認証ブリッジの起動（`mobile_auth_bridge`）

個人認証器から受け取った秘密鍵を `.sig` 公証検証のうえ RAM 上のみへ展開（Zero-Disk）し、CLI へ提供する常駐デーモンです（起動中はターミナルを占有し、`Ctrl+C` で RAM を即消去）。

```powershell
./mobile_auth_bridge [--mock] [--ttl 900 | --unlimited] [--ip <IP>] [--port 8008]
```

* `--mock`：スマホ待受を行わず、擬似エンクレーブから RAM へ即時ロード
* `--ttl <SECONDS>`：スライディング有効期限（既定 `900` 秒）／ `--unlimited`：終了まで無期限維持
* `--ip <IP>` / `--port <PORT>`：待受ホスト IP・ポートの手動指定（環境変数 `MOBILE_AUTH_URL` でも指定可）

> [!NOTE]
> スマートフォン実機と QR＋PIN で連携する具体的な操作手順は、**『6. 実践シナリオ（2）：スマートフォン実機による Zero-Disk 認証体験』** を参照してください。

### 4-3. Zero-Disk クライアント（`mobile_auth_client`）

Case 1 の `aki_app_client` と**サブコマンド・オプションが 100% 互換**のモバイル認証対応クライアントです。`keys/private.pem` を一切読まず、同一ワークスペースの `.bridge_session.json` 経由で RAM から秘密鍵を取得して実行します。

* 主なサブコマンド：`keycase status` / `seal` / `unseal` / `renew` / `lifecycle` / `audit` / `guest` / `send-guest`

### 4-4. Ingress 提出書類の取得（`fetch_ingress`）

Attachment Service（`/ingress`）へ提出された最新の暗号コンテナ（`.seal`）を取得し、ワークスペース配下の `submit/` へ保存します。

```powershell
./fetch_ingress
```

---

## 5. 実践シナリオ（1）：Zero-Disk 認証と基本統治フロー（モック認証器）

まず、スマートフォンを使わずに手軽に再現できるモック認証器（`--mock`）を用いて、Zero-Disk 認証下での基本統治フローを一通り確認します。

### 5-1. モバイル移行・Bridge 起動とマルチユーザー確認

**ターミナル A（Bridge 常駐用：`workspace_asada`）**

```powershell
# ./case2
cd workspace_asada
./migrate_to_mobile --mock
./mobile_auth_bridge --mock --unlimited
```

**ターミナル B（操作用：`workspace_asada`）**

```powershell
# ./case2
cd workspace_asada

# 浅田（Zero-Disk 移行済み）：mobile_auth_client は成功、従来の aki_app_client は private.pem 不在でエラー
./mobile_auth_client keycase status
./aki_app_client keycase status

# 内田（ACTIVE）と大藪（REVOKED / DELETED）の確認
cd ../workspace_uchida
./aki_app_client keycase status

cd ../workspace_ooyabu
./aki_app_client keycase status
```

> **期待結果**
> `asada` の `mobile_auth_client` は `In-Memory Only (Zero-Disk)` で成功し、`aki_app_client` は `Private key not found` で失敗すること。`uchida` は `Active`、`ooyabu` は `Revoked (DELETED)` と表示されること。

### 5-2. 指名 ACL 配布と未認可アクターの水際遮断

```powershell
# 1. 浅田が内田宛てに暗号封印し、内田・大藪双方へ配布
cd ../workspace_asada
./mobile_auth_client seal sample/secret.pdf --to uchida --no-purge
cp sample/secret.pdf.seal ../workspace_uchida/sample/
cp sample/secret.pdf.seal ../workspace_ooyabu/sample/

# 2. 大藪（失効済み）による開封試行 -> HTTP 403 で遮断され KeyCase が物理消滅
cd ../workspace_ooyabu
./aki_app_client unseal sample/secret.pdf.seal

# 3. 内田（正当受取人）による開封 -> 復元成功
cd ../workspace_uchida
./aki_app_client unseal sample/secret.pdf.seal
```

> **期待結果**
> `ooyabu` は `HTTP 403` で遮断されたうえ `ooyabu.keycase.seal` が自律消滅し、`uchida` は原本 `secret.pdf` を正常に復元できること。

### 5-3. 回数制限（Quota）と上限到達後の自動消滅

```powershell
# 開封上限 1 回で封印・配布
cd ../workspace_asada
./mobile_auth_client seal sample/voucher.pdf --to endou --max-unseals 1
cp sample/voucher.pdf.seal ../workspace_endou/sample/

# 遠藤：1 回目は成功、2 回目は上限超過で HTTP 403 ＆ ローカル .seal が物理シュレッド消滅
cd ../workspace_endou
./aki_app_client unseal sample/voucher.pdf.seal
./aki_app_client unseal sample/voucher.pdf.seal
```

### 5-4. 時限コンテナと遠隔動的延命（`renew`）

```powershell
# 10 秒有効・失効時凍結（FREEZE）で封印・配布
cd ../workspace_asada
echo "Confidential time-limited data" > sample/ttl_doc.txt
./mobile_auth_client seal sample/ttl_doc.txt --to uchida --ttl 10 --defense-action freeze
cp sample/ttl_doc.txt.seal ../workspace_uchida/sample/

# 11 秒待機後、内田が開くと期限切れで凍結（ディスク上には残存）
sleep 11
cd ../workspace_uchida
./aki_app_client unseal sample/ttl_doc.txt.seal

# 浅田が手元から 600 秒延命（.seal 再配布なし）
cd ../workspace_asada
./mobile_auth_client renew sample/ttl_doc.txt.seal --ttl 600

# 内田が同じファイルを再開封 -> 復元成功、inspect_seal で SEAL -> RENEW -> UNSEAL 連鎖を確認
cd ../workspace_uchida
./aki_app_client unseal sample/ttl_doc.txt.seal
./inspect_seal sample/ttl_doc.txt.seal
```

### 5-5. 遠隔失効（`lifecycle delete`）による自律消滅

```powershell
# 浅田が配布済みコンテナを遠隔破棄（DELETED）
cd ../workspace_asada
./mobile_auth_client seal sample/secret.pdf --to uchida --no-purge
cp sample/secret.pdf.seal ../workspace_uchida/sample/
./mobile_auth_client lifecycle delete sample/secret.pdf.seal --reason "Project canceled"

# 内田が開封を試みると HTTP 403 で遮断され、手元の secret.pdf.seal が物理シュレッド消滅
cd ../workspace_uchida
./aki_app_client unseal sample/secret.pdf.seal
```

---

## 6. 実践シナリオ（2）：スマートフォン実機による Zero-Disk 認証体験

手元のスマートフォン（iPhone / Android）を個人認証器として使い、**PC から秘密鍵を物理消去 → QR＋PIN で RAM 上のみに復活 → 認証確認 → 停止と同時に消滅** する一連の Zero-Disk 体験を、実機で確認します。

> [!NOTE]
> * PC とスマートフォンが同一のローカル Wi-Fi ネットワークに接続されている必要があります。
> * シナリオ（1）から続けて実行する場合、`asada` の秘密鍵はモックへ移行済みのため、最初に環境を初期化して `private.pem` を復元してください。
> * 実践シナリオ（1）で起動した**ターミナル A（Bridge 常駐用：`workspace_asada`）**は必ずCtrl+Cで終了させてください。

### 6-0. 環境の初期化とホスト IP の設定

```powershell
# ./case2（シナリオ（1）から続けて実施する場合）
infra/clean_case2
infra/setup_tls_env
docker compose up -d
infra/setup_workspace

# 検証 PC のローカル IP アドレスを設定（例: 192.168.1.141）
$env:MOBILE_AUTH_URL="http://<HOST_IP>:8008"
```

### 6-1. 秘密鍵をスマートフォンへ移行し、PC から物理消去する

```powershell
# ./case2
cd workspace_asada
./migrate_to_mobile
```

1. ターミナルに **QR コード** と **4 桁のワンタイム PIN** が表示されます。
2. スマートフォンの標準カメラで QR コードを読み取り、表示された URL をブラウザで開きます。
3. 画面へ 4 桁の PIN を入力して承認すると、Reader 公証（`.sig`）付きで秘密鍵がスマートフォンへ格納され、PC 側の `keys/private.pem` が物理シュレッド消去されます。

| <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/IMG_20261017_114200_compressed.png" style="zoom:33%;" /> | <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/IMG_20261017_114212_compressed.png" style="zoom:33%;" /> |
| :----------------------------------------------------------: | :----------------------------------------------------------: |

> **期待結果**
> ターミナルに `Workspace 'workspace_asada' is now completely STATELESS!` と表示され、`ls keys/private.pem` でファイルが存在しないこと。

### 6-2. 認証ブリッジを起動し、スマートフォンから RAM 上へ鍵を展開する

**ターミナル A（Bridge 常駐用：`workspace_asada`）**

```powershell
# 新たにターミナルを開いた場合には、
# 検証 PC のローカル IP アドレスを設定（例: 192.168.1.141）
$env:MOBILE_AUTH_URL="http://<HOST_IP>:8008"

# ./case2
cd workspace_asada
./mobile_auth_bridge --unlimited
```

1. 新たに表示された **QR コード** をスマートフォンのカメラで読み取り、URL をブラウザで開きます。
2. ターミナルに表示された **4 桁の PIN** を入力すると、`.sig` 公証の水際検証を経て秘密鍵が PC の **RAM 上のみ** に展開されます。

| <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/IMG_20261017_114726_compressed.png" style="zoom:33%;" /> | <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/IMG_20261017_114749_compressed.png" style="zoom:33%;" /> |
| :----------------------------------------------------------: | :----------------------------------------------------------: |

> [!CAUTION]
> スマートフォンの QR リーダーは必ず標準カメラで URL を取得し、通常の Web ブラウザ（Safari / Chrome 等）で開いてください。閲覧ごとにストレージを消去する簡易インアプリブラウザでは、6-1 で格納した秘密鍵が保持されず認証できません。

### 6-3. RAM 経由の認証確認と、停止による即時消滅の確認

**ターミナル B（操作用：`workspace_asada`）**

```powershell
# ./case2
cd workspace_asada

# 1. ディスクに鍵がない状態で、Bridge (RAM) 経由の認証が通ることを確認
./mobile_auth_client keycase status

# 2. そのまま暗号封印も通常どおり実行できることを確認（任意）
./mobile_auth_client seal sample/secret.pdf --to uchida --no-purge
```

> **期待結果**
> * `mobile_auth_client../keycase status` が `In-Memory Only (Zero-Disk)` で成功し、ターミナル A 側に `[BRIDGE:DISPATCH]` の払い出しログがリアルタイム表示されること。
> * その後、ターミナル A で **`Ctrl+C`** を押して Bridge を停止し、もう一度 `mobile_auth_client../keycase status` を実行すると、RAM 上の鍵が即座に消滅しているため接続エラーで拒否されること。

---

## 7. 実践シナリオ（3）：E2EE-Attachment（安全配布 Egress）

クリーンな状態で検証する場合は、事前に `clean_case2` → 再初期化 → `migrate_to_mobile --mock` → `mobile_auth_bridge --mock --unlimited` を実行してください（シナリオ（2）のスマホ実機 Bridge をそのまま継続して利用することも可能です）。

### 7-1. 一時ゲスト KeyCase の発行と同時マルチキャスト封印

```powershell
cd ../workspace_asada

# 1. 社外ゲスト（kagami）の 24 時間有効 KeyCase を発行・一覧確認
./mobile_auth_client guest create kagami --force --reason "株式会社アシンクリプト 鏡様 閲覧用"
./mobile_auth_client guest list

# 2. 非 AKI ゲスト用の空フォルダへ KeyCase を配布し、非破壊監査
mkdir ../workspace_@kagami
cp kagami.keycase.seal ../workspace_@kagami/
./inspect_keycase ../workspace_@kagami/kagami.keycase.seal

# 3. 社内（uchida）と社外ゲスト（kagami）へ同時マルチキャスト封印・配布
./mobile_auth_client seal sample/secret.pdf --to uchida,kagami --with-auditor --no-purge --ttl 86400
cp sample/secret.pdf.seal ../workspace_uchida/sample/
cp sample/secret.pdf.seal ../workspace_@kagami/
```

### 7-2. 社内 CLI 復元 ＆ 社外ゲストのブラウザ閲覧（`/viewer`）

1. **社内（`uchida`）の復元**：`cd ../workspace_uchida && ./aki_app_client unseal sample/secret.pdf.seal` で原本と SHA-256 一致を確認。
2. **社外ゲスト（`kagami`）のブラウザ閲覧**：`http://localhost:8100/viewer` を開き、`workspace_@kagami/` の `secret.pdf.seal` と `kagami.keycase.seal` をドロップして **「インメモリ安全開封を実行」** をクリック。

| <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/167fbb383986d27c0f2b6b302b9059a2.png" style="zoom:33%;" /> | <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/46eb1e6acd5d611184a30700abd5b208.png" style="zoom:33%;" /> |
| :----------------------------------------------------------: | :----------------------------------------------------------: |

3. **PairLog 確認**：`cd ../workspace_asada && ./inspect_seal sample/secret.pdf.seal` で `GUEST_UNSEAL (via attachment_service)` が刻印されていることを確認。

### 7-3. 送信者キルスイッチによる即時遮断

```powershell
cd ../workspace_asada
./mobile_auth_client guest revoke kagami --reason "用件終了に伴う回収"
./inspect_keycase ../workspace_@kagami/kagami.keycase.seal
```

ブラウザをリロードして再度 2 ファイルをドロップすると、即座に HTTP 403 で閲覧が遮断されます。

<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/76d5bbc64a12f95769ee3d746e662a04.png" style="zoom:33%;" />

---

## 8. 実践シナリオ（4）：安全受領モデル（Ingress ＆ オープン監査）

### 8-1. 非 AKI ユーザーによるブラウザ提出（`/ingress`）とオープン監査（`/audit`）

1. ブラウザで `http://localhost:8100/ingress` を開き、`workspace_asada/sample/my_number_card.pdf` をドロップして **「水際暗号封印して提出」** をクリックします。表示された **Container AKID** を控え、必要に応じて **「控え暗号コンテナ（.seal）を保存」** をクリックします。

| <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/11/64a86709c167b36a566633730357fa05.png" /> | <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/11/dae9b756327444257530e61bb77bd370.png" /> |
| :----------------------------------------------------------: | :----------------------------------------------------------: |

2. ブラウザで `http://localhost:8100/audit` を開き、控えの `.seal` または Container AKID で受領・開封・廃棄のタイムラインを確認できます。

<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/11/8cceac489d199c0fc461ae8efed24212.png" style="zoom:50%;" />

### 8-2. 受領者（`uchida`）による取得・ワンタイム開封・事後免責監査

```powershell
cd ../workspace_uchida

# 1. Attachment Service から最新の提出 .seal を取得（submit/ へ保存）
./fetch_ingress

# 2. 1 回目の開封（成功） -> 2 回目の開封（上限超過で HTTP 403 ＆ ローカル .seal 物理シュレッド）
./aki_app_client unseal submit/ingress_my_number_card.pdf.seal
./aki_app_client unseal submit/ingress_my_number_card.pdf.seal

# 3. 物理ファイル消滅後の事後免責監査（取得時に表示された Container AKID を指定）
./inspect_seal <Container_AKID>
```

> **期待結果**
> 物理 `.seal` がディスクから完全に消滅した後でも、`inspect_seal <Container_AKID>` で `Physical Seal: [ N/A ] Queried via Container AKID (Post-Purge / Zero-Disk Audit)` および `SEAL → UNSEAL → QUOTA EXHAUSTED` のハッシュ連鎖を客観証明できること。仮に控えの `.seal` を別フォルダへ複製して開封を試みても、Reader により遮断され自律消滅します。



---

## 9. 発展応用：AKI 境界外（Gmail / SNS）での詐欺メール対策・身元保証アドオン（PoC）

Case 2 の Zero-Disk 認証基盤（`mobile_auth_bridge`）と運営側検証エッジ（`infra/identity_verifier_edge`）を組み合わせ、Web 版 Gmail や SNS（X 等）といった AKI 境界外の既存サービス上で **発信元の身元保証（`.sig`）**・**本文改ざん検知**・**AKID 失効時の即時遮断（Fail-Close）** を実現する Chrome 拡張機能（`chrome_extension_signer` / `chrome_extension_verifier`）を同梱しています。

* 評価者の OS やブラウザへ証明書・秘密鍵を一切インストールせずに導入・検証・削除が可能です。
* 企業・自治体の公式発信アカウントの縮図（BIMI 代替・補完）としての検証手順、および将来の **Case 8（SNS-DRM：`.sigx` 限定公開・遠隔失効）** への展望については、別紙 **[case2-usage-antiScam-PoC.md](./case2-usage-antiScam-PoC.md)** を参照してください。