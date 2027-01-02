# AKI (Case 3) Windows 11 セットアップガイド

本ドキュメントでは、Windows 11 環境において AKI Case 3（デジタル・エスクロー / Arca）の検証環境をセットアップする手順を解説します。

---

## 1. 前提条件

* **OS**: Windows 11 (64-bit / x86_64)
* **コンテナ基盤**: Docker Desktop（バックエンドサービスの実行に必須）
* **推奨シェル**: PowerShell（Windows ターミナル）
* **リポジトリ配置**: `setup_platform.exe` は共通バックエンド（`akid_service` / `reader_service` / `attachment_service`）の Linux バイナリを **`../case1/platforms/linux/`** から自動コピーして配置します。`case3/` 単体ではなく、`case1` と `case3` が同一親ディレクトリ配下に並んだ状態（GitHub リポジトリ標準構成のまま）で実行してください。

---

## 2. パッケージの取得方法

「AKI (Case 1) Windows 11 セットアップガイド」をご参照ください。

---

## 3. PoC 実行環境の構築

### 3-1. プラットフォーム環境の構築

展開した `case3` ディレクトリで、Windows 用の環境ブートストラップを実行します。ホスト側 CLI ツール群に加え、共通バックエンド（`akid_service` / `reader_service` / `attachment_service` は `../case1/platforms/linux/` から自動継承）が配置されます。

```powershell
# ./case3
.\platforms\windows\setup_platform.exe

======================================================================
 AKI Protocol: Setting up Hybrid Platform Environment
======================================================================
[*] Deploying host CLI tools (windows)...
  [+] Deployed: infra/add_account.exe
  [+] Deployed: infra/clean_case3.exe
  [+] Deployed: infra/clone_manifest.json
  [+] Deployed: infra/setup_tls_env.exe
  [+] Deployed: infra/setup_workspace.exe
  [+] Deployed: infra/workspace_config.json
  [+] Deployed: tool/aki_app_client.exe
  [+] Deployed: tool/aki_curl.exe
  [+] Deployed: tool/arca_tickets_bridge.exe
  [+] Deployed: tool/audit_escrow.exe
  [+] Deployed: tool/inspect_keycase.exe
  [+] Deployed: tool/inspect_seal.exe
  [+] Deployed: tool/make_arca_ticket.exe
  [+] Deployed: tool/open_arca_client.exe
  [+] Deployed: tool/sample
  [+] Deployed: tool/start_arca.exe
  [+] Deployed: tool_integration/case1_basic_tools.exe
  [+] Deployed: tool_integration/case3_basic_tools.exe
[*] Deploying Linux microservices for Docker containers...
  [+] Deployed: akid_service/akid_server
  [+] Deployed: akid_service/Dockerfile
      - Inherited from case1 & prepared mounts: akid_service/keys/, akid_service/data/
  [+] Deployed: attachment_service/attachment_server
  [+] Deployed: attachment_service/Dockerfile
      - Inherited from case1 & prepared mounts: attachment_service/keys/, attachment_service/data/
  [+] Deployed: reader_service/Dockerfile
  [+] Deployed: reader_service/reader_server
      - Inherited from case1 & prepared mounts: reader_service/keys/, reader_service/data/
  [+] Deployed: docker-compose.yml (binary container configuration)
======================================================================
 [PASS] Setup complete! You can now run:
        1. .\infra\setup_tls_env.exe (to issue mTLS certificates)
        2. docker compose up -d (to start services)
======================================================================
```

> [!NOTE]
> * 上記のコンソール出力は構成例です。実際の配備一覧はお手元のビルド構成に合わせてご確認ください。
> * Windows 評価バイナリ版では、`case3-usage.md` の Step 1（`clone_case1`）は不要です。

Windows 用のプログラムが導入され、検証が行える状態になりました。以降は『`case3-usage.md`』の『**3-2. 初回セットアップ手順（Step 2 以降）**』を参考に環境構築を進めてください（コマンド例中の `python3 <script>.py` は、Windows 版では `.\<script>.exe` に読み替えて実行します）。

---

## 4. 検証終了後のクリーンアップ（Docker リソースの一掃）

検証データの初期化（`clean_case3.exe`）に加えて、本ケースでビルドした Docker イメージやボリュームまで一掃したい場合は、`case3` ディレクトリで以下を実行します。

```powershell
# ./case3
# 1. ワークスペースと検証データの初期化
.\infra\clean_case3.exe

# 2. Case 3 で生成したコンテナ・ローカルイメージ・ボリュームのみを安全に削除
docker compose down --rmi local --volumes --remove-orphans
```

> [!TIP]
> 複数ケースの検証で Docker のビルドキャッシュが溜まった場合は `docker builder prune` でキャッシュのみを安全に回収できます。
> なお、PC 内の他プロジェクトの未使用データも含めて完全に空にしたい場合のみ `docker system prune -a --volumes` を使用してください（停止中の別コンテナやボリュームも削除されるためご注意ください）。