# AKI  Case 1 仕様書兼運用ガイド  (`case1-usage.md`)



> **PPAP撲滅・データ主権管理**
>
> **「渡して終わり」から「手元で統治」し続ける。次世代オフィスDXと自律データ防衛**



Case 1 では、従来の 1 対 1 暗号化モデルからエンタープライズ実務要件（PPAP 撲滅・データ主権管理）に応えるため、以下の設計見直しを実施します。

本書はPythonによる検証を基に作成しています。Windows版へ添付される際にWindowsの仕様に合わせた調整をおこなっておりますが、一部はオリジナル（Python版）の仕様での記載のままとなっております。ご承知おきください。



---

## 1. アーキテクチャ設計と境界分離

| プレーン            | サービス           | 認証   | ポート | 主な責務                                                     | 接続元                                                       |
| ------------------- | ------------------ | ------ | ------ | ------------------------------------------------------------ | ------------------------------------------------------------ |
| **Control Plane**   | AKID Service       | `mTLS` | `8080` | 身元（Identity）の生成・ライフサイクル管理、公開鍵台帳の保持 | Reader Service, 管理用 CLI (`add_account.py`)                |
| **Data Plane**      | Reader Service     | `mTLS` | `8090` | ポリシー評価（PDP/PEP）、原本封印押印、ゼロ知識監査、ペアログ記録 | クライアント CLI (`aki_app_client.py`), 検証 CLI (`inspect_seal.py`) |
| **Data Plane Edge** | Attachment Service | `http` | `8100` | 社外ゲスト向け Web ビューア配信、RAM 完結ゼロディスク復号代行 | Web ブラウザ (Viewer)                                        |



### 1-1. Attachment Service 外部ユーザー向け Web ポータル



Attachment ServiceはAKIを導入していないユーザー向けにサポートサービスをWebベースで提供します。ブラウザで稼働しているAttachment ServiceのURLのエンドポイントにアクセスしてAKIを利用する事が出来ます。



#### 1-1-1. エンドポイント一覧

| **エンドポイント** | **メソッド** | **用途・機能説明**                                           |
| ------------------ | ------------ | ------------------------------------------------------------ |
| **`/viewer`**      | `GET`        | **【安全閲覧ビューア（Egress）】** サービサーから時限 KeyCase と暗号コンテナ（`.seal`）を受け取った社外ゲストが、専用アプリなしで安全に中身を閲覧・復元するためのWeb画面です。 |



### 1-2. クライアント環境の事前準備（Pythonライブラリの導入）



本PoCでは、サーバー側（Docker）とは別に、お手元のPC（Windows / Mac等）で直接クライアントCLIツール（`aki_app_client.py` など）を実行します。
実行にあたり、Python 3.11 の環境と、通信や暗号処理に必要な外部ライブラリのインストールが必要です。

プロジェクトのルートディレクトリに用意されている `requirements.txt` を使用して、以下のコマンドで一括インストールを行ってください。

**【Windows の場合（コマンドプロンプト / PowerShell）】**
`pip install -r requirements.txt`
（または `python -m pip install -r requirements.txt`）

**【Mac / Linux の場合（ターミナル）】**
`pip3 install -r requirements.txt`



> [!NOTE]
>
> **（参考）`requirements.txt` に含まれる主要なパッケージ**
>
> - `cryptography` : 堅牢な暗号化・復号・署名処理コア
> - `requests` : API 通信（AKID / Reader 局への問い合わせ）
> - `fastapi` / `uvicorn` : ローカル Web ブリッジ（Case 2, 3用）
> - `qrcode` / `Pillow` : QRコード証書の生成（Case 3用）
> - `reportlab` / `pypdf` : PDF証書の生成・メタデータ解析（Case 3用）



---

## 2. サービス起動とネットワーク構築



### 2-1.  mTLS 証明書の自動構築（AKITLS）



AKI のコア設計思想において、通信経路の暗号化やmTLS（相互TLS）それ自体が目的であるわけではありません。



> [!CAUTION]
>
> 運用上の注意：ワークスペース初期化（clean_case1.py）後の証明書再構築について
>
> 検証環境のリセットやクリーンアップのために `clean_case1.py` を実行した後は、**必ず再度 `setup_tls_env.py` を実行して mTLS 証明書および暗号環境を作り直す**必要があります。
>
> `clean_case1.py` は、開発・検証環境を完全にまっさらな初期状態に戻すため、各アクターのワークスペースやローカルに紐づく鍵ペア、検証データを一掃（パージ）します。これに伴い、バックエンドサービス（AKID / Reader / Attachment）と各クライアント間を結ぶ信頼の基点（自己署名CAおよびmTLS用エンドエンティティ証明書）もクリアされます。



#### 2-1-1. 設計思想：現実のインフラ協調と、SSLの呪縛からの解放



実運用や既存のネットワーク環境においては、依然としてインフラ側やセキュリティポリシーによってTLS/mTLSの導入が強制されるケースが多々あります。AKIは、そうした現実のシステム流儀やインフラ環境上でも何ら問題なく動作するよう柔軟に対応しています。

しかし本来、SSL/mTLSの証明書管理（自己署名CAの構築、個別証明書の発行・更新、パスの整合性維持など）は、開発や運用の現場において非常に煩雑で非本質的な負担となります。AKIでは、こうした「面倒なSSL設定」による導入のハードルを徹底的に排除するため、暗号基盤（`common/aki_tls.py`）および自動セットアップスクリプト（`setup_tls_env.py`）を用意し、**証明書の生成から配備までのライフサイクルを完全に自動化**しています。これにより、ユーザーは検証の負担を最小限に抑えて素早く環境を立ち上げることができます。



#### 2-1-2. 将来の拡張性と、非力なIoTへの適応（SSLレスE2EEの証明）



AKIのアーキテクチャには、さらに重要な位置づけがあります。

- **拡張性**: 
  将来的には、より強固で厳格なエンタープライズ向けSSL/mTLS要件にも完全対応できる柔軟性を備えています。
- **IoTへの適応（ゼロ・インフラ依存）**: 
  コアプロトコル層においてエンドツーエンド暗号化（E2EE）と強固なアイデンティティ検証（AKID）が完結しているため、**リソースの限られた非力なIoTデバイス環境などでは、重厚長大なSSL/mTLSレイヤーすら一切不要で、アプリケーション層の暗号化のみで完全なセキュリティが成立することの証明**でもあります。

複雑なインフラ要件への適応と、そこからの脱却（オーバーヘッドの排除）を両立する――それが AKITLS および自動化ツールの本質的な役割です。



#### 2-1-3. 自動セットアップの流れと仕組み



環境構築時に `setup_tls_env.py` を実行することで、裏側で以下のセキュアな暗号資産が自動的に生成・配置されます：

1. **自己署名プライベートCAの確立**: 
   通信の信頼の起点となるルート証明書と秘密鍵を自動生成します。
2. **エンドエンティティ証明書の発行**: 
   AKID、Reader、Attachment の各バックエンドサービス、および各クライアントワークスペースに必要なmTLS用証明書を動的に発行・配備します。
3. **mTLS コンテキストの統合**: 
   Python の `ssl` モジュールおよび `AKITLS` エンジンを介し、ピア証明書の相互検証を行うセキュアな暗号通信チャネルを構築します。

これにより、ユーザーは複雑な OpenSSL のコマンドや証明書管理の細部に悩まされることなく、ワンコマンドで完全なゼロトラスト・mTLS環境を立ち上げることができます。



#### 2-1-4. mTLS 証明書用の鍵セット



 `setup_tls_env.py` を実行することで各サービスに5個の鍵が作成されます。この鍵はmTLS接続の為の公開鍵情報ですからAKIが直接利用することはありません。

| 鍵の種類                   | ファイル名                                      | 役割・用途                                                   | 配置される場所            |
| -------------------------- | ----------------------------------------------- | :----------------------------------------------------------- | ------------------------- |
| ルートCA (信頼のアンカー)  | `ca_certificate.pem`                            | 自己署名の認証局。 すべての証明書の正当性を検証する大元。    | 各サービスの `keys/` 配下 |
| サーバー証明書＆秘密鍵     | `server_certificate.pem` / `server_private.pem` | サーバー自身（`akid_server`等）の身元を証明し、通信を暗号化する。 | 各サービスの `keys/` 配下 |
| クライアント証明書＆秘密鍵 | `client_certificate.pem` / `client_private.pem` | サーバーを叩く側（他のサービスや、管理ツール）が「私は許可されたクライアントです」とサーバーに証明するための鍵。 | 各サービスの `keys/` 配下 |



### 2-2. サービスの起動



#### 2-2-1. サービスの安全な起動

```bash
cd case1
docker compose down
docker compose build --no-cache
# => [attachment_service] resolving provenance for metadata file    0.0s
#    [+] build 3/3
#     ✔ Image case1-akid_service       Built                       14.5s
#     ✔ Image case1-reader_service     Built                       14.5s
#     ✔ Image case1-attachment_service Built                       14.5s

docker compose up -d
# => [+] up 4/4
#     ✔ Network case1_default              Created                 0.0s
#     ✔ Container case1_akid_service       Started                 1.1s
#     ✔ Container case1_reader_service     Started                 0.9s
#     ✔ Container case1_attachment_service Started                 0.6s
```



#### 2-2-2. サービスの再起動



以下のコマンドを実行すると、サービスを再起動できます。
鍵束の再取得などを行う場合に実行してください。

```bash
docker compose restart akid_service reader_service attachment_service
# => case1_akid_service
#    case1_reader_service
#    case1_attachment_service
```



#### 2-2-3. サービスをモニタリング



以下のコマンドを実行すると、サービス起動後の状態をリアルタイムで確認できます。
ターミナルを占有します。

```bash
docker compose logs -f
# => case1_attachment_service  | INFO:     Started server process [1]
#    case1_attachment_service  | INFO:     Waiting for application startup…
```



### 2-3. 環境変数設定

| 環境変数           | 設定値                        | 説明                                                         |
| ------------------ | ----------------------------- | ------------------------------------------------------------ |
| `AKID_URL`         | https\://xxx.xxx.xxx.xxx:8080 | ホストPCのIPのPort `8080`にAKIDサービスが割り当てられています。 |
| `READER_URL`       | https\://xxx.xxx.xxx.xxx:8090 | ホストPCのIPのPort `8090`に読み手サービスが割り当てられています。 |
| `ATTACHMENT_URL`   | https\://xxx.xxx.xxx.xxx:8100 | ホストPCのIPのPort `8100`にAttachmentサービスが割り当てられています。 |
| `AKI_CRYPTO_TRACE` | `1`（または `true`）          | 暗号パイプライン可視化トレースを標準エラー出力（`stderr`）に出力します。 |
| `AKI_TLS_TRACE`    | `1`（または `true`）          | AKITLS通信プロトコルの可視化トレースを標準エラー出力（`stderr`）に出力します。 |
| `WORKSPACE_ROOT`   | .（または `folder_path`）     | コンテナ内ワークスペースルート                               |



#### 2-3-1. Docker環境での環境変数について



Dockerコンテナ環境で `AKI_TLS_TRACE=1`（mTLS証明書トレース）や `AKI_CRYPTO_TRACE=1`（暗号化パイプライン可視化トレース）などの環境変数を有効にして起動・運用する場合、以下のいずれかの方法で各サービスコンテナに変数を伝播させます。



#####  フォアグラウンド起動による一括トレース出力（推奨）



リアルタイムにすべてのコンテナのログとトレースをコンソール上で確認しながら動作させるには、デーモンモード（`-d`）を付けずに、環境変数をインライン指定してフォアグラウンドで起動します。

```bash
AKI_TLS_TRACE=1 AKI_CRYPTO_TRACE=1 docker compose up
```

> **ヒント:** 終了時は、同一ターミナル上で `Ctrl + C` を入力することで、安全に全コンテナを停止・シャットダウンできます。



##### `docker-compose.yml` への常時設定



開発・検証フェーズにおいて特定のトレースを常に有効化しておきたい場合は、`docker-compose.yml` 内の各サービスの `environment` セクションに直接設定を追加することも可能です。

```yaml
services:
  akid_service:
    ...
    environment:
      - PYTHONUNBUFFERED=1
      - AKI_TLS_TRACE=1       # 必要に応じて有効化
      - AKI_CRYPTO_TRACE=1    # 必要に応じて有効化
```



---

## 3. 環境整備とアクター管理



ユースケース検討を支える 7 アクター構成を一括初期化・構築できます。



### 3-1. 環境整備

| ツール               | 目的                                                         |
| -------------------- | ------------------------------------------------------------ |
| `clean_case1.py`     | ワークスペース、サービス永続化台帳、および**鍵束（keys/）を完全にクリア**し初期状態へ巻き戻します。 |
| `setup_workspace.py` | 7名のアクターを一括登録し、KeyCase、クライアントバイナリ、アセットを完全同期します。 |
| `add_account.py`     | 検証用アクター（追加ユーザー等）の単体追加登録ツール。       |



#### 3-1-1 . アクター一括環境構築 (`setup_tls_env.py` / `setup_workspace.py`)



`setup_tls_env.py`にてmTLSの初期設定を行い、各サービスを起動します。その後に`setup_workspace.py`にて必要アカウント（アクター）を構築します。`infra/workspace_config.json`に構築に必要な情報が記載されています。

```bash
# ./case1
# 初回やリセット後は、必ずmTLS 証明書の自動構築を実行してください
python3 infra/setup_tls_env.py

===========================================================================
 AKI Protocol: Provisioning mTLS Certs & Service Identity Keys
 Target Case Dir: ./dev/AKI/case1
===========================================================================
[*] Generating Root CA (AKI Protocol Test Root CA)...
[*] Provisioning credentials for [akid_service]...
  [+] Generated service identity key pair: akid_private.pem / akid_public.pem
  [+] Deployed mTLS and identity keys to: akid_service/keys/
[*] Provisioning credentials for [reader_service]...
  [+] Generated service identity key pair: reader_private.pem / reader_public.pem
  [+] Deployed mTLS and identity keys to: reader_service/keys/
[*] Provisioning credentials for [attachment_service]...
  [+] Generated service identity key pair: attachment_private.pem / attachment_public.pem
  [+] Deployed mTLS and identity keys to: attachment_service/keys/
===========================================================================
 [PASS] All certificates and service keys successfully provisioned!
===========================================================================


# バックエンドを起動
docker compose down
docker compose up -d --build


# アクター一括環境構築
python3 infra/setup_workspace.py

===========================================================================
 AKI Protocol: Config-Driven Multi-Actor Setup
 Loading config: workspace_config.json
===========================================================================
[*] Setting up actor: auditor (監査官) as writer...
      [+] Provisioned: aki_config.py
      [+] Provisioned: aki_app_client.py
      [+] Provisioned: inspect_keycase.py
      [+] Provisioned: inspect_seal.py
      [+] Provisioned: audit_escrow.py
      [+] Provisioned: aki_curl.py
[+] User 'auditor' setup complete: akid:user:auditor:0a55cca3f8... (PairLog Seq 1)
    - Workspace: ./dev/AKI/case1/workspace_auditor
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem
[*] Setting up actor: attachment (代行者) as holder...
      [+] Provisioned: aki_config.py

　…　省略　…
　
[+] User 'ooyabu' setup complete: akid:user:ooyabu:fb2432032fc... (PairLog Seq 7)
    - Workspace: ./dev/AKI/case1/workspace_ooyabu
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem

[*] Applying disabled status to specified actors...
  [+] Set 'ooyabu' status to DISABLED.

[+] All actor workspaces initialized successfully.
```



##### 導入後の動作確認

環境構築が正常に終わったかをテストツールで確認できます。

```bash
# ./case1
# 簡易動作確認を行います。
python3 tool_integration/case1_basic_tools.py

======================================================================
 AKI Protocol: Tool Integration Verification (Case 1: Multicast E2EE)
======================================================================

[*] [STEP: 1. Inspect KeyCase (asada)] in workspace_asada
    Command: ./dev/AKI/.venv/bin/python3 ./dev/AKI/case1/tool/inspect_keycase.py asada.keycase.seal
[+] PASSED: 1. Inspect KeyCase (asada)

[*] [STEP: 2. Seal Document (asada -> uchida with auditor)] in workspace_asada
    Command: ./dev/AKI/.venv/bin/python3 ./dev/AKI/case1/tool/aki_app_client.py seal --to uchida --with-auditor --no-purge secret.pdf
[+] PASSED: 2. Seal Document (asada -> uchida with auditor)

[*] [STEP: 3. Inspect Seal Container (Zero-Knowledge Audit)] in workspace_asada
    Command: ./dev/AKI/.venv/bin/python3 ./dev/AKI/case1/tool/inspect_seal.py secret.pdf.seal
[+] PASSED: 3. Inspect Seal Container (Zero-Knowledge Audit)

[*] [STEP: 4. Unseal Document (uchida)] in workspace_uchida
    Command: ./dev/AKI/.venv/bin/python3 ./dev/AKI/case1/tool/aki_app_client.py unseal secret.pdf.seal
[+] PASSED: 4. Unseal Document (uchida)
    [+] Assertion Passed: secret.pdf successfully recovered and verified!

======================================================================
 [ALL PASS] All 5 Core Tool Operations Verified Successfully!
======================================================================
```



##### セットアップ後のフォルダー構成

セットアップで構築されるフォルダーやファイルを示します。

```text
AKI/case1/
.
├── aki_config.json
├── akid_service/
│   ├── aki_config.py
│   ├── akid_server.py
│   ├── data/
│   │   ├── akid_log.json            # 登録履歴などのシステムログ
│   │   └── registry.json            # AKID身元台帳データベース本体
│   ├── Dockerfile
│   └── keys/
│       ├── akid_private.pem         # AKI本体: akid_serviceの秘密鍵 (署名生成用)
│       ├── akid_public.pem          # AKI本体: akid_serviceの公開鍵
│       ├── ca_certificate.pem       # [mTLS] ルートCA証明書 (通信網全体の信頼アンカー)
│       ├── client_certificate.pem   # [mTLS] クライアント証明書 (他サービスへAPIを叩く際用)
│       ├── client_private.pem       # [mTLS] クライアント秘密鍵 (他サービスへAPIを叩く際用)
│       ├── server_certificate.pem   # [mTLS] サーバー証明書 (自身がHTTPSで待ち受ける用)
│       └── server_private.pem       # [mTLS] サーバー秘密鍵 (自身がHTTPSで待ち受け
├── attachment_service/
│   ├── aki_config.py
│   ├── attachment_server.py
│   ├── Dockerfile
│   └── keys/
│        ├── attachment_private.pem     # attachment_serviceの秘密鍵 (署名生成用)
│        ├── attachment_public.pem      # attachment_serviceの公開鍵
│        ├── ca_certificate.pem
│        ├── client_certificate.pem
│        ├── client_private.pem
│        ├── server_certificate.pem
│        └── server_private.pem
├── doc/
│   ├── case1-python_setup.md
│   ├── case1-Windows11_setup.md
│   ├── case1-perspective.md
│   └── case1-usage.md
├── docker-compose.yml
├── infra/
│   ├── add_account.py
│   ├── aki_config.py
│   ├── build_binaries.py
│   ├── clean_case1.py
│   ├── deploy_bin.py
│   ├── setup_platform.py
│   ├── setup_tls_env.py
│   ├── setup_workspace.py
│   ├── unify_aki_config.py              # aki_config.py 全同期用ローカルツール
│   ├── verify_sandbox.py                # バイナリ配布環境の動作を検証用ローカルツール
│   └── workspace_config.json
├── reader_service/
│   ├── aki_config.py
│   ├── data/
│   ├── Dockerfile
│   ├── keys/
│   │   ├── ca_certificate.pem
│   │   ├── client_certificate.pem
│   │   ├── client_private.pem
│   │   ├── reader_private.pem            # reader_serviceの秘密鍵 (署名生成用)
│   │   ├── reader_public.pem             # reader_serviceの公開鍵
│   │   ├── server_certificate.pem
│   │   └── server_private.pem
│   └── reader_server.py
├── test/*
├── tool/
│   ├── aki_app_client.py
│   ├── aki_config.py
│   ├── audit_escrow.py
│   ├── inspect_keycase.py
│   ├── inspect_seal.py
│   ├── aki_curl.py
│   └── sample/
│       ├── my_number_card.pdf
│       ├── secret.pdf
│       └── voucher.pdf
├── tool_integration/*
├── workspace_asada/
│   ├── aki_app_client.py
│   ├── aki_config.json
│   ├── aki_config.py
│   ├── asada.keycase.seal
│   ├── keys/
│   │   ├── auditor_public.pem       # 監査官の公開鍵 (統治・エスクロー暗号化指定用)
│   │   ├── ca_certificate.pem       # [mTLS] ルートCA証明書 (通信網の信頼アンカー)
│   │   ├── client_certificate.pem   # [mTLS] クライアント証明書 (API通信の身元証明用)
│   │   ├── client_private.pem       # [mTLS] クライアント秘密鍵 (API通信の身元証明用)
│   │   ├── gateway_public.pem       # attachment_service公開鍵 (プロキシ署名の検証用)
│   │   ├── reader_public.pem        # reader_service公開鍵 (公証・封印コンテナの検証用)
│   │   ├── private.pem              # 浅田氏の秘密鍵 (AKI本体: データの復号と署名用)
│   │   └── public.pem               # 浅田氏の公開鍵 (AKI本体: AKIDの基点・暗号化用)
│   ├── sample/
│   │   ├── my_number_card.pdf
│   │   ├── secret.pdf
│   │   └── voucher.pdf
│   └── user_info.json
├── workspace_endou/*
├── workspace_inoue/*
├── workspace_ooyabu/*
├── workspace_uchida/*
├── workspace_attachment/*
└── workspace_auditor/*
```



##### アクターと役割一覧

| アクター (ID) | 表示名 | ロール         | プロトコル上の役割・検証目的                                 |
| ------------- | ------ | -------------- | ------------------------------------------------------------ |
| **`auditor`** | 監査官 | `WRITER`       | **統治・監査クライアント**（KeyCase 保持、エスクロー検証・個別検査） |
| `attachment`  | 代行者 | `HOLDER`       | **E2EE-attachment 専属代行プロキシ**（Webでのセキュアな閲覧処理を代行） |
| **`asada`**   | 浅田   | `WRITER`       | **原本作成者**（コンテナ封印、指名 ACL 発行、遠隔失効・動的延命） |
| **`inoue`**   | 井上   | `WRITER`       | **共同作成・副署アクター**（複数 Writer による運用検証）     |
| **`uchida`**  | 内田   | `HOLDER`       | **正当受取人**（指名閲覧、原本復元、KeyCase 運用）           |
| **`endou`**   | 遠藤   | `VERIFIER`     | **一般閲覧・検証者**（回数制限・ワンタイム閲覧検証）         |
| **`ooyabu`**  | 大藪   | `REVOKED_TEST` | **非認可・失効アクター**（自律防衛による水際遮断・アクセス拒絶検証） |

##### 読み手サービス側アクターについて

読み手サービスに帰属するユーザーとしてauditorを用意しました。case1ではアクターとしての役回りは設定していません。

- **`reader_service` (Port 8090):** 
  公証台帳（PairLog）を管理し、コンテナ外殻にサーバー署名を施す**インフラデーモン**。
- **`workspace_auditor`**:
  独立した身元鍵と KeyCase を持ち、エスクロー開封や個別検査を行う**監査官クライアント**。



#### 3-1-2. 外部クライアントからアクセスする場合の注意



アクター一括環境構築 (`setup_workspace.py`)、AKIDサービス、読み手サービスが稼働しているホストPCでのみ利用可能です。



#### 3-1-3. 利用者登録（`add_account.py`）



`add_account.py` は、新規アクター（利用者）のアカウント登録および専用ワークスペース環境を完全自動でプロビジョニングする CLI ツールです。ネットワーク API（AKID / Reader）を介して身元登録・公開鍵配布を行うため、ローカルマシンだけでなくリモート端末や別 OS（Windows / Linux）環境からの動的アカウント追加にも対応します。

```bash
python3 infra/add_account.py  [OPTIONS]
```

- **引数・オプション:**
  - `user_id `（必須）：アカウント識別子（半角英数字、例: `satou`, `suzuki`）自動的に小文字化されます。
  - `--name  [display_name]`：アクターの表示名（氏名・所属等）（デフォルト：`user_id`追加検証アカウント）
  - `--role`：AKI プロトコル上の役割（デフォルト：holder）選択肢: `holder`（受取人・閲覧者）, `writer`（作成者・封印者）, `admin`（管理者）, `auditor`（監査人）
  - `--dir`： ワークスペース（`workspace_{user_id}`）を展開する親ディレクトリのパス（デフォルト：`case1` ルート）
  - `--force`：既に同名ワークスペースが存在する場合、既存環境を削除して強制再生成します。 （デフォルト：`false` ）



##### 自動プロビジョニング処理フロー



コマンド実行時、内部で以下の処理がシーケンシャルに実行されます。



1. **サービス死活監視:**
    `AKID_URL/health` および `READER_URL/health` へ疎通確認。
2. **ワークスペース生成:** 
   指定先直下に `workspace_{user_id}/keys/` を作成。
3. **ローカル鍵ペア生成:** 
   SECP256R1（または Ed25519）秘密鍵／公開鍵をメモリ生成し、`keys/` 配下に保存（秘密鍵は端末外へ送信されません）。
4. **AKID 身元登録（API）:** 
   `POST /users/register` を呼び出し、公開鍵・ロールを AKID 台帳に登録して `user_akid` と PairLog 領収書を取得。
5. **Reader 公証鍵取得（API）:**
    `GET /public-key` より公証公開鍵を取得し、`keys/gateway_public.pem` および `keys/reader_public.pem` として配備。
6. **Auditor 公開鍵取得（API）:** 
   `GET /users/auditor/pubkey` より監査人公開鍵を取得し、`keys/auditor_public.pem` として配備（エスクロー暗号化用）。
7. **KeyCase 封印コンテナ生成:** 
   自身の秘密鍵・身元属性を封入した `{user_id}.keycase.seal` をワークスペース直下に自己生成。
8. **メタデータ書き出し:** 
   `user_info.json`（ID、ロール、AKID）を生成。
9. **クライアント CLI 配備:** 
   `aki_app_client.py` をワークスペース直下に複製し、実行権限（`chmod +x`）を付与。
10. **検証アセット配備:**
     `sample/` ディレクトリ（サンプルファイル等）をワークスペース内へコピー。



##### 閲覧者（Holder）として「佐藤」を追加

```bash
# ./case1
python3 infra/add_account.py satou --name "佐藤（一般閲覧者）" --role holder

[+] User 'satou' setup complete: akid:user:satou:27428795a2b5... (PairLog Seq 9)
    - Workspace: ./dev/AKI/case1/workspace_satou
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem
```



##### 委託者（Writer）として強制再生成

```bash
# ./case1
python3 infra/add_account.py suzuki --name "鈴木 一郎" --role writer --force

[+] User 'suzuki' setup complete: akid:user:suzuki:5adad6c533a... (PairLog Seq 10)
    - Workspace: ./dev/AKI/case1/workspace_suzuki
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem
```



##### ワークスペースの作成先ディレクトリを明示指定

```bash
# ./case1
python3 infra/add_account.py guest_partner --role holder --dir /tmp/client_env

[+] User 'guest_partner' setup complete: akid:user:guest_partner:cea3... (PairLog Seq 11)
    - Workspace: /private/tmp/client_env/workspace_guest_partner
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem
```



##### リモート端末 / Windows（PowerShell）から Docker ホストへ接続して追加

```bash
# ./case1
export AKID_URL="https://xxx.xxx.xxx.xxx:8080"
export READER_URL="https://xxx.xxx.xxx.xxx:8090"

python3 infra/add_account.py tanaka --role writer

[+] User 'tanaka' setup complete: akid:user:tanaka:23b266c4502... (PairLog Seq 12)
    - Workspace: ./dev/AKI/case1/workspace_tanaka
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem
```



#### 3-1-4. 環境初期化（`clean_case1.py`）



検証環境をリセットします。初期化後はmTLS鍵セットのセットアップを忘れず行なってください。

```bash
# ./case1
python3 infra/clean_case1.py

======================================================================
   AKI Protocol: Manifest-Driven Workspace & Asset Purge
   Target Root: ./dev/AKI/case1
======================================================================
[*] Tearing down Docker containers...
[-] Purged dynamic (Dynamic User Workspaces): workspace_asada
[-] Purged dynamic (Dynamic User Workspaces): workspace_attachment
[-] Purged dynamic (Dynamic User Workspaces): workspace_auditor
[-] Purged dynamic (Dynamic User Workspaces): workspace_endou
[-] Purged dynamic (Dynamic User Workspaces): workspace_inoue
[-] Purged dynamic (Dynamic User Workspaces): workspace_ooyabu
[-] Purged dynamic (Dynamic User Workspaces): workspace_satou
[-] Purged dynamic (Dynamic User Workspaces): workspace_suzuki
[-] Purged dynamic (Dynamic User Workspaces): workspace_tanaka
[-] Purged dynamic (Dynamic User Workspaces): workspace_uchida
[-] Purged contents (retained dir): akid_service/data (AKID DB & Logs)
[-] Purged contents (retained dir): akid_service/keys (AKID Certs)
[-] Purged contents (retained dir): reader_service/data (Reader DB & Logs)
[-] Purged contents (retained dir): reader_service/keys (Reader Certs)
[-] Purged contents (retained dir): attachment_service/keys (Attachment Certs)
[-] Purged 1 __pycache__ directories
======================================================================
[+] Case 1 clean completed successfully.
======================================================================

# Dockerも自動で停止します。ご注意ください。

python3 infra/setup_tls_env.py
```



##### 初期化後のフォルダー構成

```text
AKI/case1/
├── aki_config.json
├── akid_service
│   ├── aki_config.py
│   ├── akid_server.py
│   ├── data/
│   ├── Dockerfile
│   └── keys/
├── attachment_service
│   ├── aki_config.py
│   ├── attachment_server.py
│   ├── Dockerfile
│   └── keys/
├── doc/
│   ├── case1-python_setup.md
│   ├── case1-Windows11_setup.md
│   ├── case1-perspective.md
│   └── case1-usage.md
├── docker-compose.yml
├── infra/
│   ├── add_account.py
│   ├── aki_config.py
│   ├── build_binaries.py
│   ├── clean_case1.py
│   ├── deploy_bin.py
│   ├── setup_platform.py
│   ├── setup_tls_env.py
│   ├── setup_workspace.py
│   └── workspace_config.json
├── reader_service/
│   ├── aki_config.py
│   ├── data/
│   ├── Dockerfile
│   ├── keys/
│   └── reader_server.py
├── test/
│   ├── test_common/
│   │   ├── aki_config.py
│   │   ├── run_smoke_tests.py
│   │   ├── test_common_archiver.py
│   │   ├── test_common_core.py
│   │   ├── test_common_log.py
│   │   ├── test_common_seal.py
│   │   ├── test_common_sss.py
│   │   └── test_common_tls.py
│   └── test_integration/
│       ├── aki_config.py
│       ├── basic_scenario.py
│       ├── case1_guest_integration.py
│       └── case1_scenario.py
├── tool/
│   ├── aki_app_client.py
│   ├── aki_config.py
│   ├── audit_escrow.py
│   ├── inspect_keycase.py
│   ├── inspect_seal.py
│   └── sample/
│       ├── my_number_card.pdf
│       ├── secret.pdf
│       └── voucher.pdf
└── tool_integration/
    └── aki_config.py
```

> [!NOTE]
>
> Windows版では一部提供致していないファイルがあります。



#### 3-1-5. AKIが使用する鍵セットについて



AKIはSSLの様に複雑な鍵セットではありません。相互に非対称鍵の片割れを持ち合うだけです。

| 鍵の分類                                        | ファイル名                                                   | 役割・用途                                                   | 配置される場所                                               |
| :---------------------------------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- |
| **自身の鍵ペア**<br>(アクター/オーソリティ共通) | `private.pem`<br>`public.pem`                                | AKIプロトコル上の身元（AKID）の基点。自身の署名生成と、自分宛てデータの復号に使用。※SSLのような証明書構造はなく、この公開鍵を相手と交換するだけのシンプルな設計。 | 各アクターのワークスペース、または各サービスの `keys/` 配下  |
| **他者の公開鍵**<br>(通信相手の片割れ)          | `reader_public.pem`<br>`auditor_public.pem`<br>`gateway_public.pem` 等 | 相互に持ち合った非対称鍵の片割れ。相手からの署名検証や、相手宛ての暗号化（SIGX生成）に使用する。 | 通信を行う各アクターのワークスペース `keys/` 配下            |
| **Ingress ゲートウェイ代行鍵**                  | `attachment_private.pem`<br>`attachment_public.pem`<br>(または `private.pem`) | 非AKIユーザーからのファイル提出（安全受領）時などに、水際で即時暗号化と署名（SIGX化）を代行するためのプロキシ専用鍵ペア。 | `attachment_service/keys/` 配下<br>または `workspace_attachment/keys/` |
| **ゲスト用一時鍵ペア**<br>(Ephemeral Key)       | (ファイル実体なし)                                           | 社外ゲスト等が「ゼロディスク・インメモリ」で一時的に復号を行うための使い捨て鍵ペア。スポンサーが発行し、遠隔破棄（キルスイッチ）の対象となる。 | 暗号化されて一時 KeyCase (`.keycase.seal`) に内包。復号時はRAM上のみ。 |



---

## 4. AKI CLIツール コマンド仕様 (`aki_app_client.py`)



すべての業務操作は、各作業スペース（`workspace_<user>`）から `aki_app_client.py` を介して実行します。   

| ツール              | 目的                                                         |
| ------------------- | ------------------------------------------------------------ |
| `aki_app_client.py` | `.seal`アーカイバーを作成し検証、展開を行うCLIアプリケーション |
| `inspect_seal.py`   | AKI PairLog  の動作確認を行うための支援ツール                |



### 4-1. 身元確認 (`keycase status`)



ローカル KeyCase をメモリ展開（Unlock）し、身元認証局（AKID）へのバックチャネル照会を経て現在のステータスを表示します。   

```bash
python3 aki_app_client.py keycase status [OPTIONS]
```

- **引数・オプション:**
  - `--user user_id `: 確認したいアクター、省略時は当該Workspaceのアクター。



###  4-2. 原本封印 (`seal`)



原本ファイルを暗号封印し、外殻に Reader の公証（PairReceipt）を刻んだ `.seal` コンテナを生成します。   Case1ではマルチキャスト E2EE 封印に対応し、複数の受取人を設定することができます。また、運営側に監査権限を許可することで、運営の責任の上で交換する情報のエスクロー監査などを行使できる仕組みを拡張しています。

```bash
python3 aki_app_client.py seal [OPTIONS]
```

- **引数・オプション:**
  - `<file_path>` (必須) : 
    封印対象となる原本ファイルのパス（例: `sample/secret.pdf`）
  - `--type (sigx/sig)` ：
    相互押印の形式を指定。 `sigx`-受取人限定の暗号化原本（E2EE）／`sig`-改ざん検知・公開告示原本（非暗号・平文署名）形式指定がない場合は`sigx`が選択されるので`--to [user_id]` オプションが必須となる。
  - `--to [user_id] `  (`sigx`時に必須)： 
     復元を許可する正当受取人（`self` または `me` 指定で自分宛ての自己封印となる）宛先ユーザー名をカンマ区切りで複数指定（例: `--to uchida,endou` や `--to uchida,kagami`）
  - `--user user_id`：
    封印を行う Writer アクター（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別（PoC仕様））
  - `--ttl [seconds]` ：
    現在時刻からの有効秒数（Reader 側で失効日時 `expires_at` を自動算出（デフォルト：無期限、`--expires-at` との同時使用はNG）
  - `--expires-at [UTC]` ：
    失効日時を UTC 形式（例: `2027-12-31T23:59:59Z`）で直接指定（デフォルト：無期限、`--ttl` との同時使用はNG）
  - `--max-unseals [count]`：
    許可する最大開封回数（指定回数到達後の開封試行で自律遮断）（デフォルト：無制限）
  - `--defense-action (delete/freeze)` ：
    回数超過または期限切れ発生時における受取先端末での自律防衛処理（`delete`: 物理削除／ `freeze`: 論理削除、遠隔 `renew` による再活性化を許容）（デフォルト：`delete`）
  - `--with-auditor`： 
    監査人エスクロー鍵スロットを追加（第三者監査・事後免責に対応）
  - `--no-purge`：
    封印成功後、送信者の手元にある原本平文ファイルの物理消去（Secure Shred）をスキップして残す（デフォルト：`False`）



### 4-3. ゼロ知識透過監査（`audit`）



コンテナを復号することなく、Reader 外殻署名の正当性、作成者の身元有効性、および PairLog 台帳の記録状態を即座に確認します。   

```bash
python3 aki_app_client.py audit [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス



### 4-4. 原本の開封と復元（`unseal`）



Reader に認可照会（開封カウント消費）を行い、内包されたペイロード種別（`SIGX` または `SIG`）を自律判定して原本ファイルを復元・検証します。 

```bash
python3 aki_app_client.py unseal  [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス
  - `--user user_id`: 
    復元を実行したいアクター、（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別）



### 4-5.  遠隔動的延命（`renew`）



期限切れ、または期限が迫ったコンテナのポリシーを、作成者（Writer）の権限で Reader 台帳上から動的に延長・再有効化します。**配布済みの `.seal` ファイルを再送・再配布する必要はありません。**

```bash
python3 aki_app_client.py renew [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス
  - `--user user_id`: 
    延長を実行したい作成者アクター、（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別）
  - `--ttl  [seconds]` ：
    現在時刻からの有効秒数（Reader 側で失効日時 `expires_at` を自動算出、（デフォルト：無期限、`--expires-at` との同時使用はNG）
  - `--expires-at [UTC]` ：
    失効日時を UTC 形式（例: `2027-12-31T23:59:59Z`）で直接指定（デフォルト：無期限、`--ttl` との同時使用はNG）
  - `--max-unseals [count]`：
    許可する最大開封回数（指定回数到達後の開封試行で自律遮断、デフォルト：無制限）



### 4-6. 遠隔ライフサイクル制御（`lifecycle`）



#### 4-6-1. 遠隔ライフサイクル制御・物理的削除（`lifecycle delete`）



作成者（Writer）の主権に基づき、配布済みコンテナのステータスを Reader 台帳上で破棄します。受取人が操作を試みたタイミングで受取人の端末上でコンテナが物理シュレッド消滅します。

```bash
python3 aki_app_client.py lifecycle delete  [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス
  - `--user user_id`：
    当該ファイルの遠隔削除を実行したい作成者アクター、（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別）
  - `--reason Message`：
    ペアログに削除理由を書き残します



#### 4-6-2. 遠隔ライフサイクル制御・凍結（`lifecycle freeze`）



作成者（Writer）の主権に基づき、配布済みコンテナのステータスを Reader 台帳上で一時凍結します。当該コンテナは論理的に凍結され、凍結解除されない限り復元できなくなります。

```bash
python3 aki_app_client.py lifecycle freeze [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス
  - `--user user_id`: 
    当該ファイルを遠隔凍結を実行したい作成者アクター、（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別）
  - `--reason Message`：
    ペアログに凍結理由を書き残します



#### 4-6-3. 遠隔ライフサイクル制御・凍結解除（`lifecycle unfreeze`）



作成者（Writer）の主権に基づき、配布済みコンテナのステータスを Reader 台帳上で凍結解除します。当該コンテナは凍結が解除され復元できるようになります。

```bash
python3 aki_app_client.py lifecycle unfreeze [OPTIONS]
```

- **引数・オプション:**
  - `target` (必須): 
    検査対象の `.seal` ファイルパス
  - `--user user_id`: 
    当該ファイルを遠隔で凍結解除を実行したい作成者アクター、（デフォルト：実行ターミナルの `workspace_` からアクター名を自動判別）
  - `--reason Message`：
    ペアログに凍結解除の理由を書き残します



### 4-7.一時ゲスト KeyCase 管理（`guest`）



送信者（Sponsor）が社外ゲスト向けに、時限付きクレデンシャルを発行・統治するサブコマンド群です。



#### 4-7-1. 一時ゲストKeyCaseの発行（`guest create`）



社外ゲスト向けに、時限付きクレデンシャルを発行します。

```bash
python3 aki_app_client.py guest create [OPTIONS]
```

- **引数・オプション:**

  - `guest_name`（必須）：
    ゲスト識別名
  - `--ttl  [seconds]` ：
    現在時刻からの有効秒数（Reader 側で失効日時 `expires_at` を自動算出、（デフォルト： `86400` = 24時間、`--expires-at` との同時使用はNG）
  - `--expires-at [UTC]` ：
    失効日時を UTC 形式（例: `2027-12-31T23:59:59Z`）で直接指定（デフォルト：２４時間後、`--ttl` との同時使用はNG）
  - `--reason Message`：
    「この鍵は何のためのものか（例: 閲覧用、XX社様共有用）」という**属性情報**。KeyCase のメタデータおよび AKID 台帳に恒久保持されます。 
  - `--force`:
     **再発行原則に基づく強制上書きフラグ**（既に登録済みのゲスト名であっても、新しい鍵ペアを生成して AKID 台帳を更新）
  - *生成物:* カレントディレクトリに `[guest_name].keycase.seal` が出力される
  
  

#### 4-7-2. 一時ゲストKeyCaseの抹消（`guest revoke`）



社外ゲスト向けに発行した時限付きクレデンシャルを、無効化し、抹消します。

```bash
python3 aki_app_client.py guest revoke [OPTIONS]
```

- **引数・オプション:**

  - `guest_name`：
    `guest create`で設定したゲスト識別名
  - `--reason Message `：
    抹消した理由など
  
  

#### 4-7-3. 一時ゲストKeyCaseの一覧（`guest list`）



自身（Sponsor）が発行した一時ゲストの AKID、有効期限、失効状態を一覧表示

```bash
python3 aki_app_client.py guest list
```

- **引数・オプション:**

  - なし

  

## 5.監査・フォレンジックツールのコマンド仕様



### 5-1. データコンテナ・生涯台帳監査（`inspect_seal.py`）



`.seal` ファイルの外殻完全性、PairLog 公証台帳のタイムライン、および事後免責（消滅後）監査を行う標準インスペクターです。

```bash
python3 tool/inspect_seal.py  [オプション]
```

- **引数・オプション:**
  - `target` (必須):
     検査対象の `.seal` ファイルパス、またはコンテナ AKID（例: `akid:doc:sec:...`）
  - `-k`, `--key <PATH> `:
     Reader 公証公開鍵（PEM）の明示パス（省略時はディレクトリ上位や Reader API から自動解決）
  - `-u`, `--reader-url <URL>`: 
    Reader Gateway の URL（デフォルト: 環境変数 `READER_URL` または `https://localhost:8090`） 
  - `--offline`: 
    Reader サービスへ通信せず、ローカルファイルの外殻署名検証のみを実行
  - `--json`: 
    監査結果を整形 JSON 形式で出力（CI/CD・ログ連携向け）
- **出力情報：**
  - **共通**:
    コンテナ種別、現在ステータス（ACTIVE / DELETED / FROZEN 等）、作成者身元、ポリシー属性、PairLog 全生涯タイムライン（ハッシュチェーン付き）
  
  - **`akid:key:...`（秘密鍵公証）指定時**: 
    プロビジョニング種別（`provision_type`）、移譲先デバイス種別（`device_target`）、およびプロビジョニング成立の法的・技術的公証証跡を専用フォーマットで表示   



### 5-2. 身元・クレデンシャル監査（`inspect_keycase.py`）



正規 KeyCase および時限付き一時 KeyCase の真正性、TTL（残存時間）、キルスイッチ（失効状態）を、秘密鍵を平文露出させずに診断します。

```bash
python3 tool/inspect_keycase.py  [オプション]
```

- **引数・オプション:**
  
  - `target` (必須): 
    `*.keycase.seal` ファイルパス、またはアクター/ゲストの AKID 文字列
  - `-a`, `--akid-url <URL>`: 
    AKID Authority の URL（デフォルト: 環境変数 `AKID_URL` または `https://localhost:8080`） 
  - `--offline`: 
    AKID へのオンライン照会を行わず、外殻署名と内殻メタデータのパースのみを実行
  - `--json`: 
    診断結果を整形 JSON 形式で出力
  
- **出力情報**

  - **ファイル指定時**:
    外殻電子署名の検証結果、内部メタデータ（ゲスト名、スポンサー、有効期限、TTL 残り時間）、キルスイッチ状態 
  
  - **AKID 指定時（Zero-Disk 監査）**:
    AKID 局から身元状態（ACTIVE / REVOKED / EXPIRED）、割り当てロール、最終判定（VERDICT）を即時表示



### 5-3. 法務・監査人向けインメモリ監査（`audit_escrow.py`）



`--with-auditor` で封印されたコンテナに対し、エスクロースロットを使ってディスクに一切平文を書き込まず（Zero-Disk）、メモリ上でキーワード検知と完全性監査を実行します。

```bash
python3 tool/audit_escrow.py <seal_file> --auditor-key  [オプション]
```

- **引数・オプション:**
  
  - `seal_file` (必須):
    検査対象の `.seal` ファイルパス
  - `--auditor-key ` (必須):
    監査人の秘密鍵 PEM パス（例: `workspace_auditor/keys/private.pem`）
  - `--keywords `:
    検知対象のキーワード（カンマ区切り、例: `--keywords 社外秘,極秘,MERCURY`）
  - `-u`, `--reader-url `:
    Reader サービス URL（デフォルト: `https://localhost:8090`）
  
  

### 5-4. サーバーAPIの直接叩きテストツール（`aki_curl.py`）



mTLS認証を通過して、AKIDサーバーへのリクエストが正常に処理されるかを確認します。

```
python3 aki_curl.py [オプション] 
```

- **引数・オプション:**

  - `GET`/`POST` (必須):
    RESTアクション
  
  - `Service-URL`:
     サービスのURL

Service-URLが`https`通信の場合はWorkspace直下の`keys`フォルダにある鍵を使ってmTLS認証を行います。URLが`http`リクエストであれば、そのままアクセスします。



---

## 6. 検証シナリオ



ターミナルを使って具体的な操作を行います。資料内のコマンドをコピーペーストしていく事で、比較的簡単にAKIプロトコルの検証実験が行えます。CUIコマンドとその応答が混在していますのでご注意ください。



### 6-1. マルチユーザー・オンボーディング確認



セットアップ済みの各アクターワークスペースで KeyCase のアクティブ状態を確認します。   

```bash
# ./case1
# アクター毎にWorkspaceが用意されています。ネットワーク境界と仮定してPoC検証を行います
# 浅田氏のworkspaceに移動（仮想的なログイン）して、AKIの登録状況を確認します
cd workspace_asada
python3 aki_app_client.py keycase status

=== AKI KeyCase Verified (Active) ===
User ID   : asada
Role      : WRITER
User AKID : akid:user:asada:4ab86cc8b68a9b44d58866e2c878df42
Key Case  : asada.keycase.seal
Storage   : In-Memory Only (Zero-Disk)


# 内田氏の登録状況を確認します。
cd ../workspace_uchida
python3 aki_app_client.py keycase status

=== AKI KeyCase Verified (Active) ===
User ID   : uchida
Role      : HOLDER
User AKID : akid:user:uchida:5ef89a7c548893a7ee84a269aafe087a
Key Case  : uchida.keycase.seal
Storage   : In-Memory Only (Zero-Disk)


# 大藪氏です。
cd ../workspace_ooyabu
python3 aki_app_client.py keycase status

[!] AUTONOMOUS DEFENSE (HTTP 403): Access Denied.
    - Identity 'ooyabu' is revoked or invalid.
[!] AUTONOMOUS DEFENSE [Delete]: Purging local anchor: ooyabu.keycase.seal
[+] Plaintext purged from disk: ooyabu.keycase.seal
```



### 6-2. 最小権限からの書き手（Writer）昇格



初期状態（Holder）のユーザーは封印権限を持たないため、Reader による承認を経て Writer へ昇格するフローを検証します。

```bash
# ./case1/workspace_ooyabu
# 検証のために未昇格アクター（佐藤氏）の作成（satou: holder）
cd ..
python3 infra/add_account.py satou --name "佐藤（一般閲覧者）" --role holder

      [+] Provisioned: aki_config.py
      [+] Provisioned: aki_app_client.py
      [+] Provisioned: inspect_keycase.py
      [+] Provisioned: inspect_seal.py
      [+] Provisioned: audit_escrow.py
      [+] Provisioned: aki_curl.py
[+] User 'satou' setup complete: akid:user:satou:5ebb75ec72c3... (PairLog Seq 9)
    - Workspace: ./dev/AKI/case1/workspace_satou
    - Keys: Deployed private.pem, public.pem, reader_public.pem, auditor_public.pem


# 未昇格時の封印拒否を確認（Holderは封印操作は行えません）
cd workspace_satou
python3 aki_app_client.py seal sample/secret.pdf --to uchida

[-] Permission Denied: User 'satou' has role 'HOLDER'.
[-] Only 'WRITER' can create containers.


# Reader サービス経由で Writer へ昇格
python3 aki_curl.py POST https://localhost:8090/users/satou/promote

[*] Sending POST request to https://localhost:8090/users/satou/promote ...
    -> mTLS parameters attached
[+] Status: 200
[+] Response:
{
  "status": "SUCCESS",
  "message": "User 'satou' promoted to WRITER successfully",
  "user_id": "satou",
  "new_role": "writer",
  "akid_receipt": {
    "seq": 10,
    "timestamp": "2026-11-15T13:39:52.244301+00:00",
    "action": "UPDATE_ROLE",
    "target_akid": "akid:user:satou:dcfc87e21fc7f7ef16f072cd3af975ad",
    "prev_hash": "62ab89579876a133608194dc7149d3d086da5d7b5d7e2a9ca1da487725059062",
    "curr_hash": "39f42e848de3bf09acc88353d7b7abc2183049acf4dfb1331e19092309665a74"
  },
  "reader_receipt": {
    "seq": 3,
    "timestamp": "2026-11-15T13:39:52.246824+00:00",
    "action": "PROMOTE_USER",
    "target_akid": "akid:user:satou:dcfc87e21fc7f7ef16f072cd3af975ad",
    "prev_hash": "0070b010f775a2e79e352f215cea5040c041ae9a591f63b0d3eddec80512c4b6",
    "curr_hash": "c0824d3a5cc1908a39c92da62e4e93695a5cd0242eb8a6ab6911041306263e5e"
  }
}


# 昇格状態の反映確認と封印実行
python3 aki_app_client.py keycase status

=== AKI KeyCase Verified (Active) ===
User ID   : satou
Role      : WRITER
User AKID : akid:user:satou:dcfc87e21fc7f7ef16f072cd3af975ad
Key Case  : satou.keycase.seal
Storage   : In-Memory Only (Zero-Disk)


# サンプルとして用意したPDFファイル
ls sample/

farewell_message.pdf	my_number_card.pdf	secret.pdf		voucher.pdf



# 内田氏宛にsecret.pdfを封印します
python3 aki_app_client.py seal sample/secret.pdf --to uchida

    - Resolved recipient 'uchida' via AKID (akid:user:uchida:d3aecc2f10349547ea7bd3724d40af08)
[*] Sealing 'secret.pdf' in MULTICAST E2EE mode (.sigx) for: [uchida]...
[+] Container sealed successfully: secret.pdf.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:79e4e4c9b1b7d929890c5993597ee183
    - Defense     : DELETE
    - PairLog Seq : 4
    - CurrHash    : 0cd56a61397cce441e982408...
[+] Plaintext purged from disk: secret.pdf


# 封印結果を確認します
ls sample/

farewell_message.pdf	my_number_card.pdf	secret.pdf.seal		voucher.pdf
#  secret.pdfが secret.pdf.sealに置き換わっている
```



### 6-3. 指名 ACL 配布と未認可アクターの水際遮断



```bash
# ./case1/workspace_satou
# 1. 浅田氏が内田氏宛てに暗号封印（原本は残す）
cd ../workspace_asada
python3 aki_app_client.py seal sample/secret.pdf --to uchida --no-purge
 
    - Resolved recipient 'uchida' via AKID (akid:user:uchida:d3aecc2f10349547ea7bd3724d40af08)
[*] Sealing 'secret.pdf' in MULTICAST E2EE mode (.sigx) for: [uchida]...
[+] Container sealed successfully: secret.pdf.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:fdf9822b9c5b942d70efb0c22e391abf
    - Defense     : DELETE
    - PairLog Seq : 5
    - CurrHash    : 6b7ea729919b8a2371ff7e97...
# 「akid:doc:sec:8445ee87b2d9412e2…」を利用してインスペクション監査が可能です


# 封印結果を確認します
ls sample/

farewell_message.pdf	my_number_card.pdf	secret.pdf		secret.pdf.seal		voucher.pdf
#  --no-purgeの効果でsecret.pdfが残っています


# 作成したファイルを内田氏と大藪氏に送付
cp sample/secret.pdf.seal ../workspace_uchida/sample/
cp sample/secret.pdf.seal ../workspace_ooyabu/sample/


# 大藪氏（非認可・失効者）による不正開封試行 -> 遮断
cd ../workspace_ooyabu
python3 aki_app_client.py unseal sample/secret.pdf.seal

[!] AUTONOMOUS DEFENSE (HTTP 403): Access Denied.
    - Identity 'ooyabu' is revoked or invalid.


# 大藪氏の KeyCase コンテナ自体が物理消滅したことを確認
ls ooyabu.keycase.seal

ls: ooyabu.keycase.seal: No such file or directory
# 大藪氏の認証情報が強制削除、一切の暗号処理は実行不能


# 内田氏（正当受取人）による開封 -> 成功
cd ../workspace_uchida
python3 aki_app_client.py unseal sample/secret.pdf.seal

[+] Reader Authorization Granted: unseal count 1/unlimited
    - Access PairLog Seq: #6
    - Access CurrHash   : b94d11b78fb70aeb40418a90...
[*] Verified writer 'asada' identity & resolved public key via AKID.
[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:ce7e41e26f2a60534477b28c727baf2b
[+] SUCCESS: Original payload restored to: secret.pdf
    - SHA-256: d1a2618f3aa37e622061ad3d8b308c2270d4f1e0f31b261f3affaa4deed9a59d
```



### 6-4. 回数制限（Quota）と上限到達後の自動消滅



ワンタイム閲覧を想定し、開封上限（1回）到達時にコンテナが自律消滅することを検証します。   

```bash
# ./case1/workspace_uchida
# 開封上限 1 回のコンテナを作成し遠藤氏へ配布（オプションがないので失効時に自動消滅）
cd ../workspace_asada
python3 aki_app_client.py seal sample/voucher.pdf --to endou --max-unseals 1

    - Resolved recipient 'endou' via AKID (akid:user:endou:45cc7a2ff5dc0c7d3b28bcd2423de1da)
[*] Sealing 'voucher.pdf' in MULTICAST E2EE mode (.sigx) for: [endou]...
[+] Container sealed successfully: voucher.pdf.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:0c05ac4f5a8d0464c6ec1fb9327bf686
    - Defense     : DELETE
    - PairLog Seq : 7
    - CurrHash    : ab26a579cb82aab85c578f5a...
[+] Plaintext purged from disk: voucher.pdf


# 作成した封印ファイルを遠藤氏へ送付
cp sample/voucher.pdf.seal ../workspace_endou/sample/


# 1 回目の開封（成功）
cd ../workspace_endou
python3 aki_app_client.py unseal sample/voucher.pdf.seal

[+] Reader Authorization Granted: unseal count 1/1
    - Access PairLog Seq: #8
    - Access CurrHash   : c6730d67903d74d9958890a0...
[*] Verified writer 'asada' identity & resolved public key via AKID.
[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:ce7e41e26f2a60534477b28c727baf2b
[+] SUCCESS: Original payload restored to: voucher.pdf
    - SHA-256: d1a2618f3aa37e622061ad3d8b308c2270d4f1e0f31b261f3affaa4deed9a59d


# 開封されたことを確認
ls sample

farewell_message.pdf	my_number_card.pdf	secret.pdf		voucher.pdf		voucher.pdf.seal
# voucher.pdfが上書き開封


# 2 回目の開封試行（上限超過 -> 自律消滅）
python3 aki_app_client.py unseal sample/voucher.pdf.seal

[!] AUTONOMOUS DEFENSE (403 Forbidden): Access blocked by Reader.
    - Detail: Unseal limit exceeded. Autonomous defense triggered: DELETED (Purge container).
[!] AUTONOMOUS DEFENSE [Permanent Purge]: Purging local container: voucher.pdf.seal
[+] Plaintext purged from disk: voucher.pdf.seal


# 自律消滅を確認
ls sample

farewell_message.pdf	my_number_card.pdf	secret.pdf		voucher.pdf
# voucher.pdf.sealが消滅
```



### 6-5.  時限性コンテナと遠隔動的延命（Renew）



原本を再配布することなく、Reader 台帳の有効期限を動的更新して復元アクセスを回復させる検証です。 

```bash
# ./case1/workspace_endou
# 検証用に一時的なテキストデーターを作成
cd ../workspace_asada
echo "Confidential time-limited data" > sample/ttl_doc.txt


# 浅田氏が 10 秒有効のコンテナを封印（失効時に凍結を指定）
python3 aki_app_client.py seal sample/ttl_doc.txt --to uchida --ttl 10 --defense-action freeze

    - Resolved recipient 'uchida' via AKID (akid:user:uchida:d3aecc2f10349547ea7bd3724d40af08)
[*] Sealing 'ttl_doc.txt' in MULTICAST E2EE mode (.sigx) for: [uchida]...
[+] Container sealed successfully: ttl_doc.txt.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:ef5f650251368c305e502a4e595b0883
    - Expires At  : 2026-11-16 09:51:13 JST
    - Defense     : FREEZE
    - PairLog Seq : 9
    - CurrHash    : 7150162a87cf651f5da14f7b...
[+] Plaintext purged from disk: ttl_doc.txt


# 作成した封印ファイルを内田氏へ送付
cp sample/ttl_doc.txt.seal ../workspace_uchida/sample

 
# 11 秒待機後、内田氏が開くと期限切れで遮断
sleep 11
cd ../workspace_uchida
python3 aki_app_client.py unseal sample/ttl_doc.txt.seal

[!] AUTONOMOUS DEFENSE (403 Forbidden): Access blocked by Reader.
    - Detail: Container expired at 2026-11-16T00:51:13.598946+00:00. Status: FROZEN (Retain on disk for renewal).
[*] Container retained on disk (Logical Revocation / Quota or Expiration Exhausted).
# 期限切れで凍結された事を確認


# 浅田氏が手元から遠隔で10分の延命（.sealファイルの再配布はしていない事を確認）
cd ../workspace_asada
python3 aki_app_client.py renew sample/ttl_doc.txt.seal --ttl 600

[*] Requesting remote renewal for container: akid:doc:sec:ef5f650251368c305e502a4e595b0883
====================================================================
            CONTAINER LIFECYCLE DYNAMICALLY RENEWED                 
====================================================================
  Container AKID : akid:doc:sec:ef5f650251368c305e502a4e595b0883
  New Expires At : 2026-11-16 10:02:28 JST
  PairLog Seq    : #10
====================================================================
[+] SUCCESS: Container policy updated on Reader ledger.


# 内田氏が手元の同じファイルを再開封 -> 復元成功
cd ../workspace_uchida
python3 aki_app_client.py unseal sample/ttl_doc.txt.seal

[+] Reader Authorization Granted: unseal count 1/unlimited
    - Access PairLog Seq: #11
    - Access CurrHash   : 077b1714379639556c033baf...
[*] Verified writer 'asada' identity & resolved public key via AKID.
[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:ce7e41e26f2a60534477b28c727baf2b
[+] SUCCESS: Original payload restored to: ttl_doc.txt
    - SHA-256: 34fb22f531f155f1477f83892973e65bd58e6f728e73eb0cd63e060b91b6c351
# 凍結解除され復元された


# 台帳連鎖（SEAL -> UNSEAL -> RENEW）の可視化
python3 inspect_seal.py sample/ttl_doc.txt.seal

==============================================================================
                 AKI Protocol Container Lifecycle Timeline                 
==============================================================================
[ Target Container Metadata ]
  Container AKID : akid:doc:sec:ef5f650251368c305e502a4e595b0883
  Container Type : Data Container (.seal)
  Current Status : ACTIVE
  Writer/Actor   : asada (ce7e41e2...)
  Identity State : ACTIVE (Queried via AKID Backchannel)
  Physical Seal  : [ VALID ] Outer shell intact (Key: Local Filesystem (./dev/AKI/case1/workspace_uchida/keys/gateway_public.pem))
  Active Policy  : max_unseals=unlimited, defense_action=FREEZE, expires_at=2026-11-16 10:02:28 JST
  Total Events   : 3 recorded on PairLog ledger

[ Event Chronology & Ledger Trail ]
  [1] Seq #9   [2026-11-16 09:51:03 JST] - ACTION: SEAL
      Actor   : asada (ce7e41e2...)
      Details : Mode: SIGX
      Hash    : 7150162a87cf651f5da14f7b...
        │
        ▼
  [2] Seq #10  [2026-11-16 09:52:28 JST] - ACTION: RENEW
      Actor   : asada (ce7e41e2...)
      Details : {"new_expires_at": "2026-11-16T01:02:28.408243+00:00"}
      Hash    : 2e78e001c4419df7aca4104c...
        │
        ▼
  [3] Seq #11  [2026-11-16 09:53:13 JST] - ACTION: UNSEAL
      Actor   : uchida (d3aecc2f...)
      Details : Unseal Count: 1 / unlimited
      Hash    : 077b1714379639556c033baf...
==============================================================================
[ Audit Conclusion & Operational State ]
  [*] STATUS: FULLY ACTIVE & VALID
    -> Ready for authorized holders to unseal.
==============================================================================


# 10分後に再開封
python3 aki_app_client.py unseal sample/ttl_doc.txt.seal

[!] AUTONOMOUS DEFENSE (403 Forbidden): Access blocked by Reader.
    - Detail: Container expired at 2026-11-16T01:02:28.408243+00:00. Status: FROZEN (Retain on disk for renewal).
[*] Container retained on disk (Logical Revocation / Quota or Expiration Exhausted).
# 期限切れで再凍結を確認

 
# 台帳連鎖の確認
python3 inspect_seal.py sample/ttl_doc.txt.seal

==============================================================================
                 AKI Protocol Container Lifecycle Timeline                 
==============================================================================
[ Target Container Metadata ]
  Container AKID : akid:doc:sec:ef5f650251368c305e502a4e595b0883
  Container Type : Data Container (.seal)
  Current Status : EXPIRED
  Writer/Actor   : asada (ce7e41e2...)
  Identity State : ACTIVE (Queried via AKID Backchannel)
  Physical Seal  : [ VALID ] Outer shell intact (Key: Local Filesystem (./dev/AKI/case1/workspace_uchida/keys/gateway_public.pem))
  Active Policy  : max_unseals=unlimited, defense_action=FREEZE, expires_at=2026-11-16 10:02:28 JST
  Total Events   : 3 recorded on PairLog ledger

[ Event Chronology & Ledger Trail ]
  [1] Seq #9   [2026-11-16 09:51:03 JST] - ACTION: SEAL
      Actor   : asada (ce7e41e2...)
      Details : Mode: SIGX
      Hash    : 7150162a87cf651f5da14f7b...
        │
        ▼
  [2] Seq #10  [2026-11-16 09:52:28 JST] - ACTION: RENEW
      Actor   : asada (ce7e41e2...)
      Details : {"new_expires_at": "2026-11-16T01:02:28.408243+00:00"}
      Hash    : 2e78e001c4419df7aca4104c...
        │
        ▼
  [3] Seq #11  [2026-11-16 09:53:13 JST] - ACTION: UNSEAL
      Actor   : uchida (d3aecc2f...)
      Details : Unseal Count: 1 / unlimited
      Hash    : 077b1714379639556c033baf...
==============================================================================
[ Audit Conclusion & Operational State ]
  [*] STATUS: TIME EXPIRED
    -> Container validity period has ended. Requires writer renewal.
==============================================================================
# 期間切れを確認
```



### 6-6. 階層 1 自律防衛（業務コンテナの遠隔失効と消滅）



作成者主権に基づき、配布済みコンテナを浅田氏が遠隔破棄（失効）させた際の、受取人端末における自律防衛（物理シュレッド）を検証します。
※ `secret.pdf`が無くなっていた場合は、事前に`tool/sample`フォルダよりコピーしておいてください。

```bash
# ./case1/workspace_uchida
# 浅田氏が内田氏宛てにコンテナを封印し配布（原本secret.pdfは消滅）
cd ../workspace_asada
python3 aki_app_client.py seal sample/secret.pdf --to uchida --no-purge

    - Resolved recipient 'uchida' via AKID (akid:user:uchida:d3aecc2f10349547ea7bd3724d40af08)
[*] Sealing 'secret.pdf' in MULTICAST E2EE mode (.sigx) for: [uchida]...
[+] Container sealed successfully: secret.pdf.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:b6f6616ed4fa99fac442dba11755e6b2
    - Defense     : DELETE
    - PairLog Seq : 12
    - CurrHash    : 2acf4f2e59b8f377378294c2...
    

# 作成したファイルを内田氏へ送付
cp sample/secret.pdf.seal ../workspace_uchida/sample/


# 浅田氏がコンテナを遠隔破棄（DELETED に設定）
python3 aki_app_client.py lifecycle delete sample/secret.pdf.seal --reason "Project canceled"

====================================================================
            CONTAINER LIFECYCLE: DELETE SUCCESS            
====================================================================
  Container AKID : akid:doc:sec:b6f6616ed4fa99fac442dba11755e6b2
  New Status     : DELETED
  PairLog Seq    : #13
====================================================================


# 内田氏がコンテナを開封しようと試みる
cd ../workspace_uchida
python3 aki_app_client.py unseal sample/secret.pdf.seal

[!] AUTONOMOUS DEFENSE (403 Forbidden): Access blocked by Reader.
    - Detail: Container has been revoked (DELETED). Access denied.
[!] AUTONOMOUS DEFENSE [Permanent Purge]: Purging local container: secret.pdf.seal
[+] Plaintext purged from disk: secret.pdf.seal


# 手元の原本コンテナが物理シュレッダー消去されたことを確認
ls sample/secret.pdf.seal

ls: sample/secret.pdf.seal: No such file or directory
```



### 6-7. 階層 2 自律防衛（身元剥奪と KeyCase 本体の自爆消滅）



アクターの退職や規約違反を想定し、AKID 側で身元ステータスが無効化（DELETED）された際、端末上の KeyCase 本体が即座に自爆消滅することを検証します。   

```bash
# ./case1/workspace_uchida
# 内田氏の KeyCase が存在し、アクティブであることを確認
cd ../workspace_uchida
ls uchida.keycase.seal

uchida.keycase.seal


# 内田氏の現状を確認
python3 aki_app_client.py keycase status

=== AKI KeyCase Verified (Active) ===
User ID   : uchida
Role      : HOLDER
User AKID : akid:user:uchida:d3aecc2f10349547ea7bd3724d40af08
Key Case  : uchida.keycase.seal
Storage   : In-Memory Only (Zero-Disk)


# AKID サービスへ内田氏の身元削除を要求（強制剥奪）
python3 aki_curl.py POST https://localhost:8080/users/uchida/status -d '{"status": "DELETED", "reason": "Administrative identity revocation"}'

'{"status": "DELETED", "reason": "Administrative identity revocation"}'
[*] Sending POST request to https://localhost:8080/users/uchida/status ...
    -> mTLS parameters attached
[+] Status: 200
[+] Response:
{
  "status": "SUCCESS",
  "user_id": "uchida",
  "new_status": "DELETED",
  "pair_receipt": {
    "seq": 19,
    "timestamp": "2026-11-16T01:33:15.975771+00:00",
    "action": "UPDATE_STATUS",
    "target_akid": "akid:user:uchida:7721aa8e9d6d6d4313866bd92bb7e152",
    "prev_hash": "f9d97e9542454f19690fbaf501bd348f0142337ecdc5896472300d69df901a24",
    "curr_hash": "19fcac62520962b74e8635bf3cb55f769d97b322ea1eda9ad4a953fbb8aa9c9f"
  }
}


# 3. 内田氏が業務または身元確認（Unlock 要求）を試行 -> 自律自爆発動
python3 aki_app_client.py keycase status

[!] AUTONOMOUS DEFENSE (HTTP 403): Access Denied.
    - Identity 'uchida' is revoked or invalid.
[!] AUTONOMOUS DEFENSE [Delete]: Purging local anchor: uchida.keycase.seal
[+] Plaintext purged from disk: uchida.keycase.seal


# 4. 手元の KeyCase コンテナ自体が物理消滅したことを確認
ls uchida.keycase.seal

ls: uchida.keycase.seal: No such file or directory
# 内田氏の認証情報が強制削除されて,以降、一切の暗号処理が実行不能となる
```



### 6-8. 専用インスペクション（`inspect_seal.py`）



Reader ゲートウェイ（`/pairlog/chain`）に直接問い合わせ、手元のコンテナが台帳のどのハッシュ連鎖に刻まれているかをローカル時刻（JST）で可視化・検証します。  
.seal作成時に振り出されるAKIDを使って検証することもできます。

```bash
# .sealファイルを使ってインスペクションを行う
python3 inspect_seal.py <file_path>

# AKIDを使ってインスペクションを行う（既に.sealファイルが廃棄されてしまっている場合）
python3 inspect_seal.py <AKID> 
```



### 6-9. 監査台帳（PairLog）の記録原則と DoS 防御設計



`inspect_seal.py` で出力されるタイムラインには、**「正当に成立した合意イベント（封印、認可開封、動的延命、ライフサイクル変更）」のみがハッシュチェーンとして永続化**されます。



#### 6-9-1.【設計上の要点】なぜ不正・失効時の 403 遮断試行は台帳に追記されないのか



- **ストレージ枯渇攻撃（Log-Spam / Storage DoS）の物理的排除:**  
   もし「権限のないアクターによる不正開封試行」や「期限切れ後のアクセス試行」までハッシュチェーンに都度追記した場合、悪意ある第三者がスクリプトで毎秒数千回の 403 リクエストを送りつけるだけで、公証台帳が無限肥大化しサービス全体が停止してしまいます。
- **正当な公証責任の境界分離:**  
   PairLog は「正当な契約・取引・アクセスがいつ執行されたか」を相互公証する台帳です。不正なアクセスや失効したアクセスは、Reader ゲートウェイの水際（PEP/PDP）で「HTTP 403」として遮断し、状態フラグ（`EXPIRED` や `EXHAUSTED`）を更新するのみに留めることで、台帳の純度とシステムの耐障害性を最高水準に保ちます。



### 6-10. 暗号パイプライン可視化トレース (`AKICryptoTrace`)



環境変数 `AKI_CRYPTO_TRACE=1` を設定することで、端末ローカルで実行されるハイブリッド暗号演算（ECDH 鍵合意、AES-GCM、ECDSA 署名）の内部挙動を、生バイナリのヘックスダンプとタイムスタンプ付きで `sys.stderr` にリアルタイム出力できます。

```bash
# ./case1/workspace_uchida
# トレース評価用にサンプルテキストを作ります
cd ../workspace_asada
echo "暗号パイプライン可視化トレース" > sample/CryptoTrace.txt


# トレースを有効化して暗号封印を実行
export AKI_CRYPTO_TRACE="1"


# サンプルファイルを封印します
python3 aki_app_client.py seal sample/CryptoTrace.txt --to inoue --no-purge

[2026-11-16 10:37:24.627] ┌── [START-TX#5d7c43] CLIENT:SEAL_DOCUMENT
    - Resolved recipient 'inoue' via AKID (akid:user:inoue:ab6821c3a8f7e08010c84d5895327463)
[*] Sealing 'CryptoTrace.txt' in MULTICAST E2EE mode (.sigx) for: [inoue]...
[2026-11-16 10:37:24.632]   ┌── [START-TX#5d7c43] CLIENT:SEAL_DOCUMENT::SIGX:MULTICAST_ENCRYPT
[2026-11-16 10:37:24.637]   [TX#5d7c43] [SIGX:MULTICAST_ENCRYPT] [1/3] Writer Signature (ECDSA-P256)
[2026-11-16 10:37:24.637]       ├── Signer AKID           : akid:user:asada:9cd9c5daa5d215ab743d7e3f6fc66d9f
[2026-11-16 10:37:24.637]       └── Signature (DER)       : 30 44 02 20 5c f1 e1 98 79 48 1a 15 ce 66 0d 9c ... (70 bytes)
[2026-11-16 10:37:24.637]   [TX#5d7c43] [SIGX:MULTICAST_ENCRYPT] [2/3] DEK AES-256-GCM Bulk Encrypt
[2026-11-16 10:37:24.637]       ├── DEK Fingerprint       : SHA256:7b96e7d0ca5337f8...
[2026-11-16 10:37:24.637]       ├── Body Nonce (96-b)     : e0 5a bc e5 0b 8e a7 44 aa cc a3 48 (12 bytes)
[2026-11-16 10:37:24.637]       └── Ciphertext Size       : 62 bytes
[2026-11-16 10:37:24.637]   [TX#5d7c43] [SIGX:MULTICAST_ENCRYPT] [3/3] ECIES & AES-GCM Encrypt
[2026-11-16 10:37:24.637]       ├── Plaintext Size        : 32 bytes
[2026-11-16 10:37:24.637]       ├── Ephemeral PubKey      : 04 eb 6a 20 01 dd ec 0e 22 1d 4e ba 10 4c 98 47 ... (65 bytes)
[2026-11-16 10:37:24.637]       ├── AES-Key Fingerprint   : SHA256:13f427e6f6dbafd6...
[2026-11-16 10:37:24.637]       ├── Nonce / IV (96-b)     : 8f 24 4b 73 4d 5f 36 82 fd 1a dc ae (12 bytes)
[2026-11-16 10:37:24.637]       └── Ciphertext (Head)     : 08 78 e9 0a 36 d3 2c d6 f4 13 c4 eb a5 66 db 1e ... (48 bytes)
[2026-11-16 10:37:24.637]   [TX#5d7c43] [SIGX:MULTICAST_ENCRYPT] [4/3] Recipient Slot #1 Encrypted
[2026-11-16 10:37:24.637]       ├── Target AKID           : akid:user:inoue:ab6821c3a8f7e08010c84d5895327463
[2026-11-16 10:37:24.637]       └── Encrypted DEK Size    : 48 bytes
[2026-11-16 10:37:24.637]   └── [END-TX#5d7c43] SIGX:MULTICAST_ENCRYPT -> SUCCESS
[2026-11-16 10:37:24.637] [TX#5d7c43] [CLIENT:SEAL_DOCUMENT] [1/2] Client Seal Finalized
[2026-11-16 10:37:24.637]     ├── Doc AKID              : akid:doc:sec:ae9a04919d678227a5df15f470614632
[2026-11-16 10:37:24.637]     └── Payload Mode          : SIGX
[2026-11-16 10:37:24.637] └── [END-TX#5d7c43] CLIENT:SEAL_DOCUMENT -> SUCCESS

[+] Container sealed successfully: CryptoTrace.txt.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:ae9a04919d678227a5df15f470614632
    - Defense     : DELETE
    - PairLog Seq : 14
    - CurrHash    : f199612113a39f5556c7fcfe...
# 封印に関わる暗号処理の状況が可視化できます


# 作成したファイルを送付します
cp sample/CryptoTrace.txt.seal ../workspace_inoue/sample


# 受取側（井上氏）で開封・復号トレースを確認
cd ../workspace_inoue
python3 aki_app_client.py unseal sample/CryptoTrace.txt.seal

[2026-11-16 10:38:13.711] ┌── [START-TX#559173] SEAL:VERIFY
[2026-11-16 10:38:13.720] [TX#559173] [SEAL:VERIFY] [1/2] Reader Outer Shell Signature Check
[2026-11-16 10:38:13.720]     ├── Container AKID        : akid:doc:sec:ae9a04919d678227a5df15f470614632
[2026-11-16 10:38:13.720]     ├── Outer Signature       : 30 45 02 21 00 ec f5 0b ef 73 94 11 d7 90 56 20 ... (71 bytes)
[2026-11-16 10:38:13.720]     └── Verify Result         : VALID (Authority Intact)
[2026-11-16 10:38:13.720] [TX#559173] [SEAL:VERIFY] [2/2] Handing Over Verified Inner Payload
[2026-11-16 10:38:13.720]     ├── Payload File          : content.sigx
[2026-11-16 10:38:13.720]     └── Payload Size          : 679 bytes
[2026-11-16 10:38:13.720] └── [END-TX#559173] SEAL:VERIFY -> SUCCESS

[+] Reader Authorization Granted: unseal count 1/unlimited
    - Access PairLog Seq: #15
    - Access CurrHash   : 0f317217598b8e76634a9fe7...
[*] Verified writer 'asada' identity & resolved public key via AKID.
[2026-11-16 10:38:13.734] ┌── [START-TX#45b326] CLIENT:UNSEAL_DOCUMENT
[2026-11-16 10:38:13.734]   ┌── [START-TX#45b326] CLIENT:UNSEAL_DOCUMENT::SIGX:DECRYPT
[2026-11-16 10:38:13.737]   [TX#45b326] [SIGX:DECRYPT] [1/2] ECIES & AES-GCM Decrypt
[2026-11-16 10:38:13.737]       ├── Ephemeral PubKey      : 04 eb 6a 20 01 dd ec 0e 22 1d 4e ba 10 4c 98 47 ... (65 bytes)
[2026-11-16 10:38:13.737]       ├── AES-Key Fingerprint   : SHA256:13f427e6f6dbafd6...
[2026-11-16 10:38:13.737]       ├── Nonce / IV (96-b)     : 8f 24 4b 73 4d 5f 36 82 fd 1a dc ae (12 bytes)
[2026-11-16 10:38:13.737]       └── Restored Plaintext    : 32 bytes
[2026-11-16 10:38:13.737]   [TX#45b326] [SIGX:DECRYPT] [2/2] Writer Signature Verified
[2026-11-16 10:38:13.737]       ├── Signer AKID           : akid:user:asada:9cd9c5daa5d215ab743d7e3f6fc66d9f
[2026-11-16 10:38:13.737]       └── Status                : VALID (Signature Intact)
[2026-11-16 10:38:13.737]   └── [END-TX#45b326] SIGX:DECRYPT -> SUCCESS
[2026-11-16 10:38:13.737] [TX#45b326] [CLIENT:UNSEAL_DOCUMENT] [1/2] Client Unseal & Verification Success
[2026-11-16 10:38:13.737]     ├── Container AKID        : akid:doc:sec:ae9a04919d678227a5df15f470614632
[2026-11-16 10:38:13.737]     └── Detected Mode         : SIGX (Multicast)
[2026-11-16 10:38:13.737] └── [END-TX#45b326] CLIENT:UNSEAL_DOCUMENT -> SUCCESS

[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:9cd9c5daa5d215ab743d7e3f6fc66d9f
[+] SUCCESS: Original payload restored to: CryptoTrace.txt
    - SHA-256: 2b1bec91228e1cca3a9966cdc804433c36fe14a7faa8a0ca924c16169433d190


# トレースの解除
unset AKI_CRYPTO_TRACE
```



#### 6-10-1. 鍵共有の客観的一致（Key Fingerprint）



- 封印時：`AES-Key Fingerprint : SHA256:13f427e6f6dbafd6...`

- 復号時：`AES-Key Fingerprint : SHA256:13f427e6f6dbafd6...`

  ➔ 生の鍵を 1 バイトも画面に出すことなく、「**受取人の ECDH 計算によって、送信者が生成した AES 共通鍵と 1 ビットの狂いもなく同一の鍵がローカルで復元されたこと**」がハッシュ値で証明されています。

  

#### 6-10-2. 通信・暗号パラメータの完全追跡



マルチキャストハイブリッド暗号を構成する「本文ペイロード」と「鍵スロット」の双方で、暗号パラメータとサイズ変化が正確に追跡できます。

* **本文ペイロード暗号化（DEK による AES-256-GCM 暗号化）**
  * `DEK Fingerprint`：`SHA256:7b96e7d0ca5337f8...`
  * `Body Nonce (96-b)`：`e0 5a bc e5...`（12 bytes）
  * **サイズ検証（46 bytes ➔ 62 bytes）**：サンプルファイル `CryptoTrace.txt` の平文（UTF-8 全角 15 文字＝45 bytes ＋ 改行コード LF 1 byte ＝計 **46 bytes**「macOS/Linux の UTF-8・LF 環境」）に対し、AES-256-GCM の改ざん検知用認証タグ（128-bit ＝ **16 bytes**）が正確に付与され、`Ciphertext Size` が **`62 bytes`** となっています。
* **鍵スロット暗号化（ECIES / KEK による DEK の保護）**
  * `Ephemeral PubKey`：`04 eb 6a 20...`（65 bytes）
  * `Nonce / IV (96-b)`：`8f 24 4b 73...`（12 bytes）
  * **サイズ検証（32 bytes ➔ 48 bytes）**：平文の 256-bit DEK（**`32 bytes`**）に対しても同様に AES-GCM 認証タグ（**16 bytes**）が付与され、`Encrypted DEK Size` が **`48 bytes`** となっています。

これら 2 層のパラメータが封印側と復号側で完全に一致し、改ざん耐性を含めて正しく繋がっていることが分かります。



#### 6-10-3.外殻検証から内殻復元へのハンドオーバー



`unseal` 側で、まず `[START-TX#559173] SEAL:VERIFY` によって Reader の外殻署名が検証され、その後 `[START-TX#45b326] CLIENT:UNSEAL_DOCUMENT::SIGX:DECRYPT` による内殻の `SIGX` ペイロード復号へとバトンタッチされる多層防衛の構造が可視化されています。



#### 6-10-4.  設計原則とセキュリティ境界防衛



- **生鍵の完全非公開（Zero Key Exposure）:**
   原本平文、秘密鍵、および共通鍵（DEK/KEK）の生値は出力しません。鍵の整合性は SHA-256 フィンガープリント（先頭 16 文字）によって照合します。
- **16 バイト厳格制限:** 
  公開値（Nonce/IV、公開鍵、暗号文先頭、認証タグ）のダンプは先頭最大 16 バイト（128-bit）に制限し、情報漏洩を防ぎます。
- **テスト・運用への影響ゼロ（Zero-Overhead & Isolation）:** 
  出力先を `sys.stderr` に隔離しているため、既存の CLI 出力パースや全 19 フェーズの自動回帰テストには影響ありません。
- **親子スコープ追跡:** 
  トランザクション ID（`TX#...`）と階層タグ（`SEAL:PACK::SIGX:ENCRYPT`）により、外殻公証と内殻暗号の入れ子構造を可視化します。



#### 6-10-5. トレース対応モジュール



トレース機能は、`aki_core.py`、`aki_seal.py`に実装しています。トレースを有効にすることで、内側の E2EE 暗号化からの外側の Reader 署名でラップ（外殻封緘）するフローを確認できます。

```text
[START-TX#7a2f1c] SEAL:CONTAINER_PACK          <-- aki_seal が宣言
  ├─ [1/2] Inner Payload Encryption (SIGX)
  │    └── [START-TX#7a2f1c] SIGX:ENCRYPT       <-- aki_core が実行
  │          ├─ AES-GCM Encrypt
  │          ├─ Ephemeral ECDH
  │          └─ Writer ECDSA Sign
  │        [END-TX#7a2f1c] SIGX:ENCRYPT -> SUCCESS
  │
  └─ [2/2] Outer Shell Reader Notarization      <-- aki_seal が実行
       ├─ Target: SHA256(manifest + receipt + payload)
       └─ Reader ECDSA Seal Signature
[END-TX#7a2f1c] SEAL:CONTAINER_PACK -> SUCCESS
```



###### その他のモジュールについての補足

**`common/aki_archiver.py`**

単なる決定論的 ZIP の圧縮・展開ライブラリです。暗号学的演算（鍵、ハッシュ、暗号文）を伴わないためトレース機能は組み込みません。

**`common/aki_log.py`**

台帳の JSON 追記処理です。PairLog の連鎖ハッシュは Reader の監査タイムライン側（`inspect_seal.py`）で追うべき関心事であるため、暗号パイプラインのトレースとは責務を分離しました。   

**`common/aki_tls.py`**

通信トランスポート層です。現段階でここをトレースすると、1 回の HTTP 通信ごとに無数の TLS レコードログが吐き出されて画面が埋め尽くされてしまいます。本PoCではAKITLSの通信の視点でのログとして可視化しました。



### 6-11. AKITLS通信プロトコルの可視化トレース



環境変数 `AKI_TLS_TRACE=1` をサーバーコンテナに設定することで、起動時やプラットフォーム構築時における AKITLS プロトコルの内部挙動（ドメインに依存しないAKIDベース証明書のバインド状況や、SSLコンテキストの構成）をDockerログとしてリアルタイムに出力できます。

```bash
# ./case1/workspace_inoue
# トレース評価用にサンプルテキストを作ります
cd ../workspace_asada
echo "AKITLS通信プロトコルの可視化トレース" > sample/TLS_Trace.txt


# トレースを有効化して暗号封印を実行
export AKI_TLS_TRACE="1"


# サンプルファイルを封印します
python3 aki_app_client.py seal sample/TLS_Trace.txt --to inoue --no-purge

[2026-11-18 08:20:45.041] [AKI-TLS] ⚡ mTLS Client Session Initialized
[2026-11-18 08:20:45.041] [AKI-TLS]    ├── Client Identity Cert: keys/client_certificate.pem
[2026-11-18 08:20:45.041] [AKI-TLS]    ├── Trust Anchor (CA) : keys/ca_certificate.pem
[2026-11-18 08:20:45.041] [AKI-TLS]    └── Verification Mode : Strict (Local CA)
[2026-11-18 08:20:45.041] [AKI-TLS] ⚡ Client Request [mTLS] -> GET https://localhost:8090/users/akid:user:asada:9d4d967c74ab22604eeb105d2d996f3e/status
[2026-11-18 08:20:45.041] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:20:45.041] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:20:45.041] [AKI-TLS]    └── Has Payload       : No
[2026-11-18 08:20:45.081] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 GET https://localhost:8090/users/akid:user:asada:9d4d967c74ab22604eeb105d2d996f3e/status
[2026-11-18 08:20:45.081] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:20:45.081] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:20:45.081] [AKI-TLS]    ├── Response Size     : 116 bytes
[2026-11-18 08:20:45.081] [AKI-TLS]    └── Roundtrip Time    : 40.72 ms
[2026-11-18 08:20:45.082] [AKI-TLS] ⚡ Client Request [mTLS] -> GET https://localhost:8080/users/inoue/pubkey
[2026-11-18 08:20:45.082] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:20:45.082] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:20:45.082] [AKI-TLS]    └── Has Payload       : No
[2026-11-18 08:20:45.102] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 GET https://localhost:8080/users/inoue/pubkey
[2026-11-18 08:20:45.102] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:20:45.102] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:20:45.102] [AKI-TLS]    ├── Response Size     : 302 bytes
[2026-11-18 08:20:45.102] [AKI-TLS]    └── Roundtrip Time    : 19.24 ms
    - Resolved recipient 'inoue' via AKID (akid:user:inoue:34d8b080b2c1884a0acd1893d32c6af1)
[*] Sealing 'TLS_Trace.txt' in MULTICAST E2EE mode (.sigx) for: [inoue]...
[2026-11-18 08:20:45.107] [AKI-TLS] ⚡ Client Request [mTLS] -> POST https://localhost:8090/containers/seal
[2026-11-18 08:20:45.107] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:20:45.107] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:20:45.107] [AKI-TLS]    ├── Has Payload       : Yes
[2026-11-18 08:20:45.107] [AKI-TLS]    ├── Format            : SIGX (Encrypted Envelope)
[2026-11-18 08:20:45.107] [AKI-TLS]    ├── writer_akid       : akid:user:asada:9d4d967c74ab22604eeb105d2d996f3e
[2026-11-18 08:20:45.107] [AKI-TLS]    └── target_akid       : akid:doc:sec:bb3d2e06ff7fd96e928ee77d47170d11
[2026-11-18 08:20:45.210] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 POST https://localhost:8090/containers/seal
[2026-11-18 08:20:45.210] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:20:45.210] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:20:45.210] [AKI-TLS]    ├── Response Size     : 2,537 bytes
[2026-11-18 08:20:45.210] [AKI-TLS]    └── Roundtrip Time    : 103.18 ms
[+] Container sealed successfully: TLS_Trace.txt.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:bb3d2e06ff7fd96e928ee77d47170d11
    - Defense     : DELETE
    - PairLog Seq : 4
    - CurrHash    : da5d39e5badaea3ea0c95a57...
# AKI TLSの状況が可視化できます


# 作成したファイルを送付します
cp sample/TLS_Trace.txt.seal ../workspace_inoue/sample


# 受取側（井上氏）で開封・復号トレースを確認
cd ../workspace_inoue
python3 aki_app_client.py unseal sample/TLS_Trace.txt.seal

[2026-11-18 08:24:21.981] [AKI-TLS] ⚡ mTLS Client Session Initialized
[2026-11-18 08:24:21.981] [AKI-TLS]    ├── Client Identity Cert: keys/client_certificate.pem
[2026-11-18 08:24:21.981] [AKI-TLS]    ├── Trust Anchor (CA) : keys/ca_certificate.pem
[2026-11-18 08:24:21.981] [AKI-TLS]    └── Verification Mode : Strict (Local CA)
[2026-11-18 08:24:21.981] [AKI-TLS] ⚡ Client Request [mTLS] -> GET https://localhost:8090/users/akid:user:inoue:34d8b080b2c1884a0acd1893d32c6af1/status
[2026-11-18 08:24:21.981] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:24:21.981] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:24:21.981] [AKI-TLS]    └── Has Payload       : No
[2026-11-18 08:24:22.047] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 GET https://localhost:8090/users/akid:user:inoue:34d8b080b2c1884a0acd1893d32c6af1/status
[2026-11-18 08:24:22.047] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:24:22.047] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:24:22.047] [AKI-TLS]    ├── Response Size     : 116 bytes
[2026-11-18 08:24:22.047] [AKI-TLS]    └── Roundtrip Time    : 66.15 ms
[2026-11-18 08:24:22.053] [AKI-TLS] ⚡ Client Request [mTLS] -> POST https://localhost:8090/containers/unseal
[2026-11-18 08:24:22.053] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:24:22.053] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:24:22.053] [AKI-TLS]    ├── Has Payload       : Yes
[2026-11-18 08:24:22.053] [AKI-TLS]    ├── Format            : JSON (Plain REST API)
[2026-11-18 08:24:22.053] [AKI-TLS]    ├── holder_akid       : akid:user:inoue:34d8b080b2c1884a0acd1893d32c6af1
[2026-11-18 08:24:22.053] [AKI-TLS]    └── container_akid    : akid:doc:sec:bb3d2e06ff7fd96e928ee77d47170d11
[2026-11-18 08:24:22.131] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 POST https://localhost:8090/containers/unseal
[2026-11-18 08:24:22.131] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:24:22.131] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:24:22.131] [AKI-TLS]    ├── Response Size     : 434 bytes
[2026-11-18 08:24:22.131] [AKI-TLS]    └── Roundtrip Time    : 77.13 ms
[+] Reader Authorization Granted: unseal count 1/unlimited
    - Access PairLog Seq: #5
    - Access CurrHash   : 290ddf001382ca8c71660c18...
[2026-11-18 08:24:22.131] [AKI-TLS] ⚡ Client Request [mTLS] -> GET https://localhost:8080/users/asada/pubkey
[2026-11-18 08:24:22.131] [AKI-TLS]    ├── Client Cert       : keys/client_certificate.pem
[2026-11-18 08:24:22.131] [AKI-TLS]    ├── Verify CA         : keys/ca_certificate.pem
[2026-11-18 08:24:22.131] [AKI-TLS]    └── Has Payload       : No
[2026-11-18 08:24:22.142] [AKI-TLS] ⚡ Client Response [mTLS] <- 200 GET https://localhost:8080/users/asada/pubkey
[2026-11-18 08:24:22.142] [AKI-TLS]    ├── Status Code       : 200
[2026-11-18 08:24:22.142] [AKI-TLS]    ├── Content-Type      : application/json
[2026-11-18 08:24:22.142] [AKI-TLS]    ├── Response Size     : 302 bytes
[2026-11-18 08:24:22.142] [AKI-TLS]    └── Roundtrip Time    : 11.24 ms
[*] Verified writer 'asada' identity & resolved public key via AKID.
[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:9d4d967c74ab22604eeb105d2d996f3e
[+] SUCCESS: Original payload restored to: TLS_Trace.txt
    - SHA-256: a0878d19f789046505cfaf0c22248620d6d38780a90d73a7ce4d122eeac6dd74


# トレースの解除
unset AKI_TLS_TRACE
```

> [!NOTE]
>
> **補足**: このトレースは、クライアント通信のパケットダンプではなく、**サーバー起動時にセキュアチャネル（mTLS/片方向TLS）がどのように構築・準備されるか**の暗号論的な証明を可視化するものです。



#### 6-11-1. トレースの有効化とログ確認手順



##### コマンドラインから一時的に有効化して起動（推奨）

 起動コマンドの先頭で環境変数を指定し、コンテナ群へ設定をパススルーします。

**【Linux / macOS (Bash) の場合】**

```bash
# トレースを有効にしてDockerコンテナ群を起動（バックグラウンド）
AKI_TLS_TRACE=1 docker compose up -d

# 対象サーバーのログを監視（例: AKIDサービスの場合）
docker compose logs -f akid_service
```



**【Windows (PowerShell) の場合】**

```powershell
# トレースを有効にしてDockerコンテナ群を起動（バックグラウンド）
$env:AKI_TLS_TRACE="1"
docker compose up -d

# 対象サーバーのログを監視（例: AKIDサービスの場合）
docker compose logs -f akid_service
```



#####  設定ファイル（.env）による常時有効化

検証環境などで常にトレースを出力させたい場合は、Dockerプロジェクトルートの `.env` ファイルに以下を追記してコンテナを起動します。Windowsでも書き方は同じです。

```text
AKI_TLS_TRACE=1
```

- **分離された制御:**
   `AKI_CRYPTO_TRACE` とは独立して ON/OFF が可能です。
- **証明書生成時のフック:** 
  CAルート証明書やエンドエンティティ証明書が生成された瞬間に、どの「Common Name（＝AKID）」で証明書が作られたかをダンプします。
- **コンテキストバインドのフック:** 
  通信確立の準備段階で、その通信チャネルが「mTLS」なのか「片方向」なのか、クライアント認証を要求するかどうかを明示します。これにより、「ドメインではなくAKIDベースの証明書で相互認証チャネルを確立している」事実をコンソール上で視覚的に証明できます。



---

## 7. 実践・手動検証シナリオ／E2EE-Attachment



クリーンな評価環境で本書を作成しています。「**6.  検証シナリオ**」から継続して評価する場合、一度、評価環境をクリーンアップすることをお勧めします。

```bash
# ./case1
python3 infra/clean_case1.py   # ハードリセット
python3 infra/setup_tls_env.py
docker compose up -d
python3 infra/setup_workspace.py
```



### 7-1. 招待と添付ファイルの配布



#### 7-1-1. ゲスト作成



新しい KeyCase コンテナ（`kagami.keycase.seal`）が（強制的に）生成され、有効期限が24時間に設定されます。

```bash
# ./case1
cd workspace_asada


# 強制上書き & デフォルト 24時間有効で発行
python3 aki_app_client.py guest create kagami --force --reason "株式会社アシンクリプト 鏡様 閲覧用"

[*] Generating Ephemeral KeyPair for Guest: 'kagami'...
[*] Registering guest identity to AKID Service (https://localhost:8080)...
======================================================================
        AKI Ephemeral Guest KeyCase Issued Successfully
======================================================================
  Guest Identifier : kagami
  Guest AKID       : akid:9aa59b0c6d9a8653dd63856ade92998c15586bb91f1c20f40c95e7c2d599dd59
  Issuer (Sponsor) : asada (akid:user:asada:...)
  TTL / Validity   : 86,400 seconds
  Expires At       : 2026-11-17 22:36:35 JST
  Reason / Memo    : 株式会社アシンクリプト 鏡様 閲覧用
  Output KeyCase   : ./dev/AKI/case1/workspace_asada/kagami.keycase.seal
======================================================================
  [*] Send both the target '.seal' and this '*.keycase.seal' to the guest.
  [*] The guest can decrypt and view in browser via Zero-Disk Web Viewer.
```



#### 7-1-2. 発行済みゲスト一覧の照会



鏡の作成責任は浅田氏にあることを確認。

```bash
# ./case1/workspace_asada
python3 aki_app_client.py guest list

[*] Issued Guest Identities for Sponsor: 'asada' (1 total)
--------------------------------------------------------------------------------
Guest Name     Status     Expires At (Local)         Memo
--------------------------------------------------------------------------------
kagami         ACTIVE     2026-11-17 22:36:35 JST    株式会社アシンクリプト 鏡様 閲覧用
--------------------------------------------------------------------------------
```



#### 7-1-3. 鏡へ事前に送付



現実運用では、浅田氏が作成したKeyCaseを鏡に送付している運用としている。

```bash
# ./case1/workspace_asada
# ゲストのワークスペースを用意、AKIは導入されていない空のフォルダ。
mkdir ../workspace_@kagami


# 作成した一時KeyCaseを送付
cp  kagami.keycase.seal ../workspace_@kagami
```

```bash
# ./case1/workspace_asada
# 鍵が正しく発行され、有効期限が設定されていることを非破壊監査
python3 inspect_keycase.py ../workspace_@kagami/kagami.keycase.seal

==============================================================================
               AKI Protocol KeyCase Credential Inspector                  
==============================================================================
[ Credential Container Metadata ]
  Target Source  : kagami.keycase.seal
  Container Type : GUEST_KEYCASE
  Container AKID : akid:seal:guest:kagami:9aaa5a14759c27b34f94bec575dfd0c6
  Target AKID    : akid:9aa59b0c6d9a8653dd63856ade92998c15586bb91f1c20f40c95e7c2d599dd59
  Issuer (Sponsor): akid:user:asada:0a59831421b6a3730377869a29be8963

[ Authenticity & Digital Signature ]
  Physical Seal  : [ VALID ] Verified by Issuer Authority signature

[ Governance & Lifecycle State (AKID Authority) ]
  Identity Status: [ ACTIVE / VALID ]
  Assigned Role  : HOLDER
  Status Detail  : OK

[ Ephemeral Validity (TTL) ]
  Guest Username : kagami
  Sponsor User   : asada
  Created At     : 2026-11-16 22:36:35 JST
  Expires At     : 2026-11-17 22:36:35 JST
  TTL Status     : 86,324 seconds remaining (23h 58m)
  Memo           : 株式会社アシンクリプト 鏡様 閲覧用
==============================================================================
[ Inspector Final Verdict ]
  [*] VERDICT: FULLY ACTIVE & READY FOR USE
==============================================================================
```



#### 7-1-4. 内田氏と鏡氏への同時マルチキャスト封印

```bash
# ./case1/workspace_asada
python3 aki_app_client.py seal sample/secret.pdf --to uchida,kagami --with-auditor --no-purge --ttl 86400

    - Resolved recipient 'uchida' via AKID (akid:user:uchida:58fe6f3fde323dadaf520f5308ebca5d)
    - Resolved recipient 'kagami' via AKID (akid:9aa59b0c6d9a8653dd63856ade92998c15586bb91f1c20f40c95e7c2d599dd59)
    - Governance & Audit: Auditor escrow key slot included (--with-auditor)
[*] Sealing 'secret.pdf' in MULTICAST E2EE mode (.sigx) for: [uchida, kagami]...
[+] Container sealed successfully: secret.pdf.seal
    - Mode        : SIGX
    - Doc AKID    : akid:doc:sec:d90468d8b736be892d6ca0cc9f76e9de
    - Defense     : DELETE
    - PairLog Seq : 1
    - CurrHash    : 2f51bd8c066eb377473dab0e...
```



#### 7-1-5. 配布

```bash
# ./case1/workspace_asada
cp  sample/secret.pdf.seal ../workspace_uchida/sample
cp  sample/secret.pdf.seal ../workspace_@kagami
```



### 7-2. 添付ファイルの復元



#### 7-2-1. 内田氏（社内）による復元



まずは内田氏のワークスペースで、暗号化バイナリ（PDF）が 1 バイトの狂いもなく復元できることを確認します。

```bash
# ./case1/workspace_asada
cd ../workspace_uchida
rm sample/secret.pdf

python3 aki_app_client.py unseal sample/secret.pdf.seal

[+] Reader Authorization Granted: unseal count 1/unlimited
    - Access PairLog Seq: #2
    - Access CurrHash   : d3f539591e343a3a0ca57a2e...
[*] Verified writer 'asada' identity & resolved public key via AKID.
[+] Detected Mode     : SIGX (Multicast)
[+] Signer Verified   : akid:user:asada:0a59831421b6a3730377869a29be8963
[+] SUCCESS: Original payload restored to: secret.pdf
    - SHA-256: d1a2618f3aa37e622061ad3d8b308c2270d4f1e0f31b261f3affaa4deed9a59d
    

# 原本との SHA-256 完全一致を確認
shasum -a 256 sample/secret.pdf

d1a2618f3aa37e622061ad3d8b308c2270d4f1e0f31b261f3affaa4deed9a59d  sample/secret.pdf


shasum -a 256 ../workspace_asada/sample/secret.pdf

d1a2618f3aa37e622061ad3d8b308c2270d4f1e0f31b261f3affaa4deed9a59d  ../workspace_asada/sample/secret.pdf
```



####  7-2-2. 鏡氏（社外ゲスト）によるブラウザ閲覧実証



ブラウザで以下の URL を開きます。

```text
http://localhost:8100/viewer
```

<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/1f3634ba2ccd0908b63f26ba1754ee62.png" style="zoom:33%;" />

鏡のワークスペースにある以下の **2 つのファイル** を選択し、画面のドロップ枠へドラッグ＆ドロップします。

- `workspace_@kagami/secret.pdf.seal`（対象コンテナ）

- `workspace_@kagami/kagami.keycase.seal`（一時 KeyCase）



**「インメモリ安全開封を実行」** ボタンをクリックします。



<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/82712e5645d75fa7ca1635c9770f3266.png" style="zoom:33%;" />



> **期待される結果:**
>
> ブラウザ内のプレビューフレームに、ディスク保存なしで PDF が直接描画されます。また、Reader のログに `GUEST_UNSEAL`（`actor_akid: kagami`）が刻印されます。

```bash
# ./case1/workspace_uchida
cd ../workspace_asada

python3 inspect_seal.py sample/secret.pdf.seal

==============================================================================
                 AKI Protocol Container Lifecycle Timeline                 
==============================================================================
[ Target Container Metadata ]
  Container AKID : akid:doc:sec:d90468d8b736be892d6ca0cc9f76e9de
  Container Type : Data Container (.seal)
  Current Status : ACTIVE
  Writer/Actor   : asada (0a598314...)
  Identity State : ACTIVE (Queried via AKID Backchannel)
  Physical Seal  : [ VALID ] Outer shell intact (Key: Local Filesystem (./dev/AKI/case1/workspace_uchida/keys/gateway_public.pem))
  Active Policy  : max_unseals=unlimited, defense_action=DELETE
  Total Events   : 3 recorded on PairLog ledger

[ Event Chronology & Ledger Trail ]
  [1] Seq #1   [2026-11-16 22:38:21 JST] - ACTION: SEAL
      Actor   : asada (0a598314...)
      Details : Mode: SIGX
      Hash    : 2f51bd8c066eb377473dab0e...
        │
        ▼
  [2] Seq #2   [2026-11-16 22:39:08 JST] - ACTION: UNSEAL
      Actor   : uchida (58fe6f3f...)
      Details : Unseal Count: 1 / unlimited
      Hash    : d3f539591e343a3a0ca57a2e...
        │
        ▼
  [3] Seq #3   [2026-11-16 22:39:58 JST] - ACTION: GUEST_UNSEAL (via attachment_service)
      Actor   : kagami [GUEST] (Sponsor: asada)
      Details : Guest: kagami, Sponsor: asada, Via: attachment_service, Proxy Role: Zero-Disk Ephemeral Proxy, Unseal Count: 2 / unlimited
      Hash    : 45a2164e84739e5b9abc320d...
==============================================================================
[ Audit Conclusion & Operational State ]
  [*] STATUS: FULLY ACTIVE & VALID
    -> Ready for authorized holders to unseal.
==============================================================================
```



### 7-3. 遠隔無効化



#### 7-3-1. 送信者キルスイッチの即時遮断実証



ブラウザで閲覧できた状態のまま、浅田氏の手元からキルスイッチを発動します。

```bash
# ./case1/workspace_asada
python3 aki_app_client.py guest revoke kagami --reason "用件終了に伴う回収"

[*] Executing Remote Kill-Switch on guest: 'kagami'...
======================================================================
         AKI Autonomous Defense: Guest Identity Revoked
======================================================================
  Target Guest : kagami
  Revoked By   : asada
  Reason       : 用件終了に伴う回収
  State on AKID: DELETED / REVOKED
======================================================================
  [*] Any future unseal attempt by this guest will be BLOCKED (HTTP 403).
```



その後、ブラウザをリロードしてもう一度同じ 2 つのファイルをドロップし、「インメモリ安全開封を実行」をクリックしてみてください。



<img src="https://www.to-digitalarts.net/wp-content/uploads/2026/10/61e99be6e1ab0950766972ad9b774d8d.png" style="zoom:33%;" />

> **期待される結果:**
>
> `[自律防衛 / 閲覧拒絶] Guest identity 'kagami' is EXPIRED or REVOKED by sponsor` というアラートが即座に表示され、**データが相手の手元にあっても開かせない（遠隔回収）** がブラウザ上でリアルに成立します。



#### 7-3-2. 遠隔無効化直後（「送信者キルスイッチの即時遮断実証」の後）



鏡氏の手元に残ったKeyCaseがどの様な状態になっているのかを、発行責任者である浅田氏は確認することができます。

```bash
# ./case1/workspace_asada
# キルスイッチ発動後、身元が DELETED / REVOKED に遷移したことを客観確認
python3 inspect_keycase.py ../workspace_@kagami/kagami.keycase.seal

==============================================================================
               AKI Protocol KeyCase Credential Inspector                  
==============================================================================
[ Credential Container Metadata ]
  Target Source  : kagami.keycase.seal
  Container Type : GUEST_KEYCASE
  Container AKID : akid:seal:guest:kagami:9aaa5a14759c27b34f94bec575dfd0c6
  Target AKID    : akid:9aa59b0c6d9a8653dd63856ade92998c15586bb91f1c20f40c95e7c2d599dd59
  Issuer (Sponsor): akid:user:asada:0a59831421b6a3730377869a29be8963

[ Authenticity & Digital Signature ]
  Physical Seal  : [ VALID ] Verified by Issuer Authority signature

[ Governance & Lifecycle State (AKID Authority) ]
  Identity Status: [ REVOKED / KILLED ] (DELETED)
  Assigned Role  : HOLDER
  Status Detail  : Identity status is DELETED

[ Ephemeral Validity (TTL) ]
  Guest Username : kagami
  Sponsor User   : asada
  Created At     : 2026-11-16 22:36:35 JST
  Expires At     : 2026-11-17 22:36:35 JST
  TTL Status     : 85,871 seconds remaining (23h 51m)
  Memo           : 株式会社アシンクリプト 鏡様 閲覧用
==============================================================================
[ Inspector Final Verdict ]
  [*] VERDICT: REVOKED (AUTONOMOUS DEFENSE KILL-SWITCH ACTIVE)
==============================================================================
```

発行したKeyCaseは無効化されているので、鏡氏は手元のデータを復元することができなくなります。`.seal`ファイルにもライフサイクル期間が24時間と設定されているので、期間経過後は論理的削除状態となります。



---

## 8. セキュリティ防衛とエラーコード体系



### 8-1. Fail-Fast エラーハンドリング



クライアントは暗号的境界エラーやアクセス拒否に直面した際、生のスタックトレースを抑止し、原因を明示して即座に安全終了（`sys.exit(1)`）します。   

| 検知事象                                                 | エラー表示メッセージ                                         | 終了ステータス |
| -------------------------------------------------------- | ------------------------------------------------------------ | -------------- |
| 宛先不一致 / 暗号文改ざん<br />  (InvalidTag)            | [-] DECRYPTION FAILED: Invalid authentication tag (InvalidTag)<br />     -> You are not the intended recipient of this container... | `sys.exit(1)`  |
| 作成者署名の改ざん <br /> (InvalidSignature)             | [-] SIGNATURE VERIFICATION FAILED: Writer signature mismatch<br />     -> The payload has been modified, or writer key is invalid | `sys.exit(1)`  |
| 開封上限超過 / 失効アクセス <br /> (Reader PEP/PDP 遮断) | [!] AUTONOMOUS DEFENSE (403 Forbidden): Access blocked<br />     -> Unseal limit exceeded. Container exhausted. | `sys.exit(1)`  |
| 外殻署名・コンテナ破損                                   | [-] Container integrity failed: ...                          | `sys.exit(1)`  |



### 8-2. PDP 判定エラーコード一覧

| **エラーコード**      | **HTTP** | **発生原因**                                            | **クライアント側の執行アクション**           |
| --------------------- | -------- | ------------------------------------------------------- | -------------------------------------------- |
| `IDENTITY_REVOKED`    | 403      | アクターの身元自体が Reader 台帳上で DELETED にされた   | 端末上の KeyCase を物理シュレッダー消滅      |
| `FORBIDDEN_HOLDER`    | 403      | コンテナの `allowed_holders` 指名リストに含まれていない | 原本を保護維持（未認可遮断）                 |
| `QUOTA_EXCEEDED`      | 403      | 開封許容回数（`max_unseals`）を使い切った               | 業務コンテナ原本を物理シュレッダー消去       |
| `REJECTED_REVOKED`    | 403      | 作成者によりコンテナが `delete` 執行された              | 業務コンテナ原本を物理シュレッダー消去       |
| `REJECTED_LOCKED`     | 403      | 作成者によりコンテナが `disable`（一時凍結）された      | 原本をロック維持（消去しない）               |
| `REJECTED_EXPIRED`    | 403      | 静的または動的な有効期限が切れた                        | プロパティ指定（Delete / Disable）に従い執行 |
| `SERVICE_MAINTENANCE` | 503      | Reader サービスが保守中                                 | 消去を抑止（安全にリトライ待機）             |



### 8-3. 日時指定（`--expires-at`）の書式補足

| **書式**           | **指定例**                  | **意味**                                  |
| ------------------ | --------------------------- | ----------------------------------------- |
| **UTC (`Z`)**      | `2026-12-31T14:59:59Z`      | 2026年大晦日の終わり（日本時間 23:59:59） |
| **JST オフセット** | `2026-12-31T23:59:59+09:00` | 日本時間 2026年12月31日 23時59分59秒      |

> 特殊文字（`+` や `:`）がシェルで誤認されないよう**ダブルクォートで囲む**のが安全です。



---

## 9. スキーマ設計と構造定義 (`aki_schema.py`)



AKI プロトコルでは、各マイクロサービス（Port 8080, 8090, 8100）およびクライアント CLI 間で流通するすべての電文構造・コンテナメタデータを、`aki_schema.py` を **Single Source of Truth（唯一の正）** として一元管理しています。



### 9-1. エンジニア向け設計方針



1. **暗黙の辞書（dict）の撲滅と型安全性の担保**
   - 文字列キーの手書き（`manifest["issuer_username"]` 等）によるタイポや定義漏れを防ぐため、Python 標準の `@dataclass` による厳格な型定義を採用しています。
   - 外部ライブラリ（Pydantic 等）に依存せず標準ライブラリのみで構成しているため、軽量かつランタイム依存関係ゼロで動作します。
2. **生きた仕様書（Living Specification）としての役割**
   - 暗号境界を越えてやり取りされる外殻マニフェスト、暗号ペイロード、公証ログの規格がすべて本ファイルに集約されており、ファイルを読むだけでプロトコルの入出力仕様を俯瞰できます。
3. **ゼロ知識プリフライト（事前検証）の構造分離**
   - 「外殻マニフェスト（公開・公証情報）」と「内殻ペイロード（暗号化・保護情報）」をクラスレベルで厳格に分離し、重い復号処理を行う前に身元や有効期限を安全にルーティングできるように設計されています。



### 9-2. 主要スキーマの体系

| カテゴリ               | スキーマ名                 | 主な責務・流通境界                                           |
| :--------------------- | :------------------------- | :----------------------------------------------------------- |
| **コンテナ統治**       | `ContainerPolicy`          | 開封上限、有効期限、自律防衛アクション（DELETE / FREEZE）の規定 |
| **外殻マニフェスト**   | `DataContainerManifest`    | 一般データコンテナの外殻公証メタデータ（非破壊監査対象）     |
| **外殻マニフェスト**   | `GuestKeyCaseManifest`     | 一時ゲスト KeyCase の外殻公証メタデータ（ルーティング用）    |
| **内部クレデンシャル** | `EphemeralKeyCasePayload`  | 一時 KeyCase の内殻構造（Sponsor 署名および秘密鍵のカプセル化） |
| **監査追跡**           | `UnsealAuditMetadata`      | Reader 認可および PairLog に刻む開封代行の追跡電文           |
| **監査追跡**           | `PairLogEntry`             | PairLog ハッシュチェーン台帳に記録される公証エントリ規格     |
| **将来拡張 / 連携**    | `IdentityVerifyRequest`    | 外部 IdP 連携・身元照会リクエスト規格                        |
| **将来拡張 / 連携**    | `IdentityVerifyResponse`   | 外部 IdP 連携・身元状態および失効事由レスポンス規格          |
| **マルチキャスト暗号** | `RecipientSlot`            | DEK/KEK ハイブリッド暗号における受取人個別鍵スロット         |
| **マルチキャスト暗号** | `MulticastPackageEnvelope` | 暗号化ペイロード本体と鍵スロット群を束ねるエンベロープ規格   |



### 9-3. 今後の使い方と拡張ガイドライン（Case 2, Case 3, 外部連携）



今後のユースケース拡張（Case 2: 非AKI環境との相互運用、Case 3: デジタル・エスクロー：**Arca**など）や、外部認証基盤（Azure AD / Okta / 分散型ID）との接続にあたっては、以下のガイドラインに従って実装を進めます。

1. **Schema-First の原則:**
   - 新しい電文やコンテナメタデータ（例: 遺言執行ステータス、知財エスクロー条件）を設計する場合、**必ず最初に `common/aki_schema.py` へデータクラスを定義・追加**します。各サービス側のコードに直接辞書を手書きしてはいけません。
2. **ファサード（`AKISchema`）の利用:**
   - インスタンス化の際は、`AKISchema.create_guest_keycase(...)` などのファクトリメソッドを経由することで、キーの過不足や生成ロジックの不整合を未然に防止します。
3. **外部連携アダプターの作成方針:**
   - 外部 IdP や SIEM と連携する際は、`IdentityVerifyResponse` や `PairLogEntry` のデータ構造を満たす薄いアダプター（Converter）を実装するだけで、AKI コアの暗号ロジックに手を加えることなく統合が可能です。
