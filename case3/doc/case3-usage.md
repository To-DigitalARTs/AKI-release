# AKI Case 3: デジタル・エスクロー（Arca）仕様書兼運用ガイド (`case3-usage.md`)

> **一人の『秘密』を、みんなの『合意』でひらく。**

## 1. 概要と Arca モデルの全体像

Case 3 では、Case 1 のデータ主権基盤に **Shamir's Secret Sharing（SSS：3-of-5 秘密分散）** と **合意形成ブリッジ（`arca_tickets_bridge`）** を加え、特定の管理者やクラウド事業者を信用せずに個人のデジタル資産・遺言を安全に継承・執行する仕組み（**Arca**）を実証します。

* **平時（封印と退場）**：所有者が自分宛てにデジタル遺産を封印し、秘密鍵を 5 枚の「QR コード付き PDF 証書（鍵ピース）」へ分割・配布した直後、PC から元の秘密鍵を物理シュレッド（STATELESS 化）します。
* **有事（合意による執行）**：関係者 3 名（閾値 3-of-5）が鍵ピースを Web Bridge へ持ち寄ると、マスターキーが PC の **RAM 上のみ** に一時復元されます。
* **ワンショット消滅**：復号クライアント（`open_arca_client`）が遺産を開封した瞬間、Bridge・クライアント双方の RAM からマスターキーが即座に完全消去（PURGE）されます。

> [!NOTE]
> 本書は Python 検証環境を基準に記載しています。Windows 評価バイナリ版ではコマンド例中の `python3 <script>.py` を `.\<script>.exe` へ読み替えて実行してください。

---

## 2. アーキテクチャ設計と環境変数

### 2-1. プレーン構成と境界分離

| プレーン          | サービス / ツール        | ポート / プロトコル      | 主な責務                                                     | 接続元                                                       |
| :---------------- | :----------------------- | :----------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- |
| **Control Plane** | AKID Service             | `8080` (HTTPS mTLS)      | 身元（Identity）の生成・ライフサイクル管理、公開鍵台帳の保持（Case 1 無改修） | Reader Service, 管理用 CLI                                   |
| **Data Plane**    | Reader Service           | `8090` (HTTPS mTLS)      | ポリシー評価（PDP/PEP）、原本封印押印、ゼロ知識監査、PairLog 記録（Case 1 無改修） | クライアント CLI (`aki_app_client`, `open_arca_client`) |
| **Relay Plane**   | Attachment Service       | `8100` (HTTP)            | 暗号化コンテナ（`.seal`）の一時中継・配布（Case 1 無改修）   | クライアント CLI                                             |
| **User Plane**    | `arca_tickets_bridge` | `8008` (HTTP / ローカル) | 鍵ピースの収集と、マスターキーのメモリ（RAM）上への一時復元・即時パージ | Web ブラウザ, `open_arca_client`                          |

### 2-2. 環境変数

| 環境変数           | 設定例 / 既定値            | 用途・説明                                                   |
| :----------------- | :------------------------- | :----------------------------------------------------------- |
| `AKID_URL`         | `https://localhost:8080`   | AKID サービス接続先                                          |
| `READER_URL`       | `https://localhost:8090`   | Reader サービス接続先                                        |
| `ATTACHMENT_URL`   | `http://localhost:8100`    | Attachment サービス接続先                                    |
| `AKI_CRYPTO_TRACE` | `0`（`1` / `true` で有効） | 暗号パイプライン可視化トレースを標準エラー出力（`stderr`）へ出力 |

---

## 3. 環境構築と動作テスト

### 3-1. 環境整備ツール一覧

| ツール               | 目的                                                         | 格納先   |
| :------------------- | :----------------------------------------------------------- | :------- |
| `clone_case1`     | Case 1 から共通基盤および標準ツール群を Case 3 へクローンします（Python 検証環境専用）。 | `infra/` |
| `setup_tls_env`   | mTLS 証明書および各サービスの識別鍵を自動構築します。        | `infra/` |
| `setup_workspace` | 検証シナリオ用の 9 アクターを一括登録し、KeyCase・ツール群を各ワークスペースへ配備します。 | `infra/` |
| `add_account`     | 追加アクターの単体登録ツール。                               | `infra/` |
| `clean_case3`     | Case 3 のワークスペースおよび一時生成物を消去し、初期状態へ復帰します。 | `infra/` |

### 3-2. 初回セットアップ手順

#### Step 1：Case 1 資産のクローン（Python 検証環境のみ）

> [!NOTE]
> Windows 評価バイナリ版では実行不要です。Step 2 へお進みください。

```powershell
# ./case3
infra/clone_case1
```

#### Step 2：mTLS 構築・バックエンド起動・アクター配備

```powershell
# ./case3
# 1. mTLS 証明書およびサービス識別鍵の自動構築
infra/setup_tls_env

# 2. バックエンドサービスの起動（Case 1 共通基盤）
docker compose down -v
docker compose up -d --build

# 3. アクター一括環境構築
infra/setup_workspace
```

##### アクターと役割一覧（9 アクター構成）

| アクター (ID)    | 表示名     | ロール   | Case 3 における役割                                          |
| :--------------- | :--------- | :------- | :----------------------------------------------------------- |
| **`asada`**      | 浅田       | `WRITER` | **遺言作成者**（生前に遺産を封印し、秘密鍵を 5 分割して STATELESS 化） |
| **`uchida`**     | 内田       | `HOLDER` | **公証人 / 正当受取人代表**（鍵ピース #1 保持者・復元実行者） |
| **`lawyer`**     | 顧問弁護士 | `HOLDER` | **顧問弁護士**（鍵ピース #2 保持者・合意立会人）             |
| **`endou`**      | 遠藤       | `HOLDER` | **親族 A / 正当受取人**（鍵ピース #3 保持者）                |
| **`ooyabu`**     | 大藪       | `HOLDER` | **親族 B / 非協力役**（鍵ピース #4 保持者）                  |
| **`inoue`**      | 井上       | `HOLDER` | **エスクローエージェント**（予備）                           |
| **`trust`**      | 信託機関   | `HOLDER` | **第三者機関**（予備）                                       |
| **`auditor`**    | 監査官     | `WRITER` | **統治・監査クライアント**                                   |
| **`attachment`** | 代行者     | `HOLDER` | **E2EE-attachment 専属代行プロキシ**                         |

### 3-3. 自動統合テスト（`case3_basic_tools`）

遺言コンテナ封印 → ターゲット指定書（Ticket）発行 → 3-of-5 鍵分割＆物理シュレッド → Bridge 経由の 3 鍵合意 → 原本復号と SHA-256 一致を一括で検証します。

```powershell
# ./case3
tool_integration/case3_basic_tools
```

> **期待結果サマリー**
> Step 1〜6 がすべて `PASS` し、`keys/private.pem` の物理不在確認および復元した `farewell_message.pdf` のバイト一致検証を経て、終了時に Bridge が自動停止すること。

> [!NOTE]
> 統合テスト実行後は `asada` の秘密鍵が分割・抹消された状態になります。第 5 章の手動シナリオを実施する前に、次節のクリーン＆再初期化を実行してください。

### 3-4. 環境の初期化（`clean_case3`）

```powershell
# ./case3
# 検証データのリセット（クローン済みソースやツール本体は保持）
infra/clean_case3

# 手動検証へ戻る場合の再初期化コマンド一式
infra/setup_tls_env
docker compose up -d
infra/setup_workspace
```

クローン資産を含めて完全初期化する場合（Python 検証環境専用）：

```powershell
# ./case3
infra/clean_case3 --unclone
```

---

## 4. Arca（エスクロー・秘密分散）ツール コマンド仕様

### 4-1. 秘密鍵の分割と物理シュレッド（`start_arca`）

対象者（遺言者）の秘密鍵を SSS（3-of-5）で分割し、QR コード付き PDF 証書（`Arca_KeyShare_*.pdf`）および JSON（`Arca_KeyShare_*.json`）を各関係者のワークスペースへ配布後、PC 上の `keys/private.pem` を物理シュレッド消去します。

```powershell
./start_arca [--target asada] [--shares uchida lawyer endou ooyabu]
```

* `--target <user_id>`：秘密鍵を分割・消去する対象アクター（既定：`asada`）
* `--shares <user_id ...>`：配布先アクター一覧（対象者本人の「自宅金庫枠」1 枚が自動追加され計 5 枚）

<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/Arca_KeyShare_asada_5_of_5.png" style="zoom:33%;" />

> [!NOTE]
> 本証書自体が暗号化・分散されているため、配布経路に特別な秘匿は不要です。QR コード内には座標データ `(x, y)` と暗号化ペイロードの JSON が格納されています。

### 4-2. 開封対象コンテナ指定証書の作成（`make_arca_ticket`）

遺言執行時に関係者が対象ファイルを迷わないよう、対象 `.seal` の Container AKID を QR コード化した PDF 証書（`Arca_Ticket_<ファイル名>.pdf`）を生成します。

```powershell
./make_arca_ticket <target_seal_path>
```

<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/Arca_Ticket_farewell_message.pdf.seal_.png" style="zoom:33%;" />

### 4-3. Web 合意形成ブリッジの起動（`arca_tickets_bridge`）

持ち寄られた鍵ピース（PDF または JSON）をブラウザ画面（`http://localhost:8008/`）から受け付け、閾値（3 枚）到達時に RAM 上のみへマスターキーを復元する常駐デーモンです（`Ctrl+C` で RAM を即消去）。

```powershell
./arca_tickets_bridge
```

> [!NOTE]
> PoC ではデモの直感性を高めるため、生成 PDF のメタデータにも鍵ピース JSON を埋め込んでおり、ブラウザへ PDF をそのままドラッグ＆ドロップできます（実運用では紙証書の QR コードをスキャナ等で読み取る想定です）。

### 4-4. Arca の復元・開封・事前監査（`open_arca_client`）

Bridge 上に復元されたマスターキーを受け取り、対象 `.seal` を復号・開封（または事前監査）する Read-Only クライアントです。開封実行と同時に Bridge・クライアント双方の RAM からマスターキーが即座に完全消去（PURGE）されます。

```powershell
# 復元・開封（成功後、OS 既定ビューアで自動表示＆RAM即時パージ）
./open_arca_client recover <target_seal_path>

# 事前監査（復号せずに履歴・状態を確認）
./open_arca_client audit <target_seal_path_or_akid>
```

---

## 5. 実践シナリオ：デジタル資産の封印と執行（リカバリ）

生前の浅田氏が遺言を封印して秘密鍵を消去（STATELESS 化）し、有事に公証人・弁護士・親族の 3 名が合意して開封する一連のフローを手検証します。

### 5-1. デジタル遺産の封印とターゲット指定書（Ticket）の発行

```powershell
# ./case3
mkdir workspace_asada/safe
mkdir workspace_uchida/safe
cp workspace_asada/sample/farewell_message.pdf workspace_asada/safe/

cd workspace_asada

# 1. 浅田氏が自分宛て (--to asada) にデジタル遺言を暗号封印（原本は自動シュレッド）
./aki_app_client seal safe/farewell_message.pdf --to asada

# 2. 自筆証書遺言へ添付するターゲット指定書 PDF を生成
./make_arca_ticket safe/farewell_message.pdf.seal

# 3. 封印済みコンテナ (.seal) を公証人 (uchida) へ預託
cp safe/farewell_message.pdf.seal ../workspace_uchida/safe/
```

> **期待結果**
> `safe/farewell_message.pdf.seal` と `safe/Arca_Ticket_farewell_message.pdf.seal.pdf` が生成され、元の平文 `safe/farewell_message.pdf` がディスクから消去されていること。生成された Ticket PDF の QR コードをスマホで読むと、コンテナの AKID が確認できます。

### 5-2. 秘密鍵の 3-of-5 分割と PC からの物理消去（STATELESS 化）

```powershell
# ./case3/workspace_asada
./start_arca
```

> **期待結果**
> * `uchida`・`lawyer`・`endou`・`ooyabu`・`asada` の 5 つのワークスペースへ `Arca_KeyShare_*.pdf` と `.json` が配布されること。
> * `workspace_asada/keys/private.pem` が物理シュレッド消去され、`asada` 単独では開封も新規封印もできなくなること（`ls keys/private.pem` や `aki_app_client../keycase status` で不在を確認できます）。

### 5-3. 関係者の合意形成（Bridge 起動 ＆ 鍵ピース 3 枚の持ち寄り）

有事の際、非協力的な大藪氏（#4）を除いた **遠藤（#3）・弁護士（#2）・公証人（#1）の 3 名** が鍵ピースを持ち寄ります。

**ターミナル A（Bridge 常駐用：`workspace_lawyer`）**

```powershell
# ./case3/workspace_asada
cd ../workspace_lawyer
./arca_tickets_bridge
```

1. ブラウザで `http://localhost:8008/` を開きます。
2. 以下の 3 つのワークスペースから PDF 証書（または JSON）を 1 枚ずつ画面のドロップゾーンへドラッグ＆ドロップします。
   * `workspace_endou/Arca_KeyShare_asada_3_of_5.pdf`
   * `workspace_lawyer/Arca_KeyShare_asada_2_of_5.pdf`
   * `workspace_uchida/Arca_KeyShare_asada_1_of_5.pdf`

| <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/f6e653b1368261197d3291c3fcbabab3.png" style="zoom:33%;" /> | <img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/6d878eff2427c5df213fba1c689a2ead.png" style="zoom:33%;" /> |
| :----------------------------------------------------------: | :----------------------------------------------------------: |

> **期待結果**
> 3 枚目をドロップした瞬間に画面が **「✓ マスターキー復元完了」** へ切り替わり、ターミナル A 側に `SUCCESS: Master Secret Key successfully restored in memory.` と表示されること。

### 5-4. 合意のもと封印を解除（リカバリ執行）とワンショット消滅の確認

**ターミナル B（執行用：`workspace_uchida`）**

```powershell
# ./case3
cd workspace_uchida

# 1. 合意形成済みの Bridge から鍵を取得し、デジタル遺言を復号・開封
./open_arca_client recover safe/farewell_message.pdf.seal

# 2. 直後にもう一度実行し、RAM 上の鍵が即座にパージ済みであることを確認
./open_arca_client recover safe/farewell_message.pdf.seal
```

> **期待結果**
> * 1 回目は `safe/farewell_message.pdf` が復元され、OS の標準ビューアで自動的に開くこと。
> * 2 回目は `Key not ready. Please drop enough shares into the Bridge Web UI first.` となり、1 回の執行で Bridge・クライアント双方の RAM から秘密鍵が完全に消滅していること。
> * 検証終了後、ターミナル A の `arca_tickets_bridge` は **`Ctrl+C`** で停止してください。

> [!NOTE]
> **Windows 評価バイナリ実行時の `[PYI-xxxx:WARNING]` について**
>
> `open_arca_client.exe recover` で復号された PDF が既定のビューア（ブラウザ等）で自動的に開いた直後、PowerShell 上に `[PYI-xxxx:WARNING] Failed to remove temporary directory: ...\Temp\_MEI...` と表示される場合があります。これは、ビューア側でファイルを開いたまま CUI プロセスが先に終了するために発生する PyInstaller 実行形式特有の終了時警告であり、**鍵の取得・復号・RAM 上の鍵パージといったプロトコル動作やセキュリティには一切影響ありません**。
>
> なお、同じファイルを開いたまま再度 `recover` を実行すると Windows のファイルロックにより上書きエラー（`Permission denied`）となるため、再検証時は開いている PDF を閉じてから実行してください。

---

## 6. 次のステップ：Case 4（特権なき電子投票）への展開

本ガイドで実証した「秘密鍵の SSS 分割と物理シュレッドによる特権剥奪」および「合意によるインメモリ復元と即時パージ」を社会規模の意思決定へ反転応用したユースケースについては、**Case 4 設計思想書（`case4-perspective.md`）** および **Case 4 運用ガイド（`case4-usage.md`）** をご参照ください。