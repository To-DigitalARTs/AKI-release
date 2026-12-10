# AKI Protocol  開発環境の構築



本ドキュメントでは、**AKI Protocol** のソースコードから開発環境を構築し、テストスイートおよびバックエンドサービスを実行する標準的な手順を解説します。

> [!NOTE]
>
> 本ガイドのコマンド例は macOS (zsh) を前提として記載していますが、Ubuntu 等の Linux 環境や WSL2 でも同様に動作します。パッケージマネージャー（`brew` / `apt` など）や実行パスは、ご利用の環境に合わせて適宜読み替えてください。



---

## 前提条件



- **Python**: 3.11 系
- **コンテナ環境**: Docker & Docker Compose (v2)
- **シェル環境**: bash / zsh 等の標準的な POSIX シェル



---

## 設計思想：共通ライブラリ（common/）の境界設計



本リポジトリにおける各ワークスペース（`workspace_*`）は、実運用環境における「物理的に独立したアクター端末」を模擬した論理境界として設計されています。

スクリプト実行（PoC環境）においては、コードの重複排除と検証効率を最優先し、暗号基盤およびコアプロトコル実装（`common/`）を各ワークスペースの外部から直接参照する構成を採用しています。これは、各クライアント端末の OS 環境にあらかじめ共通 SDK（ライブラリ）が導入されている状態をシミュレーションしたものです。

端末間の完全な物理境界の分離（外部ディレクトリ非依存・自己完結動作）については、配布用バイナリ（`AKI-bin`）において全依存資産を実行ファイル内部へ静的バンドル（カプセル化）することで担保されます。そのため、本スクリプト構成における `common/` の共有参照は、検証容易性を担保するための開発・評価用アーキテクチャとしての位置づけとなります。



---

## 1. 依存ツールの準備



Python 3.11、Git、Docker Compose が利用可能な状態であることを確認します。

```bash
# macOS (Homebrew) の例
brew install git
brew install python@3.11

echo 'export PATH="/opt/homebrew/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc
```

> [!NOTE]
>
> 最新版のPythonをインストールすると参照ライブラリに不整合が起きてしまいます。
> Python導入バージョンは必ず3.11を指定して導入してください。



---

## 2. リポジトリ取得と仮想環境の作成



リポジトリをクローンし、Python 仮想環境`.venv`を構築して依存パッケージをインストールします。
本検証環境は必ずこの仮想環境を有効にしてから実行してください。

```bash
# ./AKI
source .venv/bin/activate
```

> [!NOTE]
>
> source .venv/bin/activate、この操作はターミナルを開くごとに必ず実行してください。
> 実行するとプロンプト前に「（.venv）」が表示される様になります。この状態でないとパッケージの導入や環境変数の引き継ぎなどができなくなり検証ができなくなります。



リポジトリの導入からの一連の流れを以下に紹介します。

```bash
# 1. クローンと移動
git clone https://github.com/To-DigitalARTs/AKI.git

# 2. 仮想環境の作成と有効化
cd  ./AKI
python3 -m venv .venv
# /opt/homebrew/opt/python@3.11/bin/python3.11 -m venv .venv

# パッケージの導入を有効にするため、仮想環境を有効にします。
source .venv/bin/activate

python --version
# Python 3.11.18
python3 -c "import ssl; print(ssl.OPENSSL_VERSION)"
# OpenSSL 3.5.9 29 Sep 2026

# 3. 依存ライブラリのインストール
pip install --upgrade pip
pip install -r ./requirements.txt
```

> [!NOTE]
>
> バージョン指定で仮想環境.venvを作成する場合は以下の様に記述します。
> ・/opt/homebrew/opt/python@3.11/bin/python3.11 -m venv .venv



---

## 3. テストライブラリ



リグレッションを防ぐ目的でテストツールを用意しています。テストツールを利用するにあたっては、事前に環境構築と各種サービスを起動しておいてください。テストライブラリはPython環境専用となっています。



### 3-1. スモークテスト



commonライブラリのリグレッションを防ぐために、スモークテストを用意しています。

```bash
# ./case1
# スモークテスト一式を実行
python3 test/test_common/run_smoke_tests.py

======================================================================
 AKI Protocol: Running All Common Smoke Tests (6 Engines)
======================================================================
--- 1. Testing AKICore & AKID (Full Coverage) ---
[+] 1. Key generation, serialization, and flexible loaders OK
[+] 2. Deterministic AKID derivation & validation OK (akid:65bd74ce16ea3e010eb...)
[+] 3. Low-level ECDSA sign & verify OK (Tamper detected)
[+] 4. Low-level ECIES encrypt & decrypt OK (Unauthorized key rejected)
[+] 5. High-level .sigx sign_and_encrypt & decrypt_and_verify OK
[+] 5-2. Dual-slot .sigx (Auditor compliance escrow slot) OK
[+] 5-3. Multicast E2EE (Multi-recipient simultaneous encryption) OK
[+] 6. High-level .sig sign_payload & unpack_and_verify (Format: SIG) OK
[+] 7. Auto-detection of .sigx format in unpack_and_verify (Format: SIGX) OK
[+] 8. Tamper resistance for both .sig and .sigx packages OK
[PASS] AKICore tests completed successfully with 100% feature coverage.

--- 2. Testing AKILog (PairLog Engine) ---
[+] Entry 1 appended with genesis hash.
[+] Entry 2 chained correctly to Entry 1.
[+] verify_receipt() validated authentic & rejected fake receipts.
[+] Entire log audit: Log verified successfully. Total valid records: 2
[+] Tamper detected correctly: Tampered content detected at seq 1: hash mismatch.
[PASS] AKILog tests completed successfully.

--- 3. Testing AKISeal Container ---
[+] create_seal_container() generated valid ZIP bytes.
[+] unpack_and_verify_seal() verified signature and contents.
[+] Corrupted container properly rejected: Invalid container structure: Bad offset for central directory
[PASS] AKISeal tests completed successfully.

--- 4. Testing AKIArchiver (Deterministic Archiving) ---
[+] Binary Transparency verified: SHA-256 = ba2f86bc42d9e6258a0e21e89c34db866e5f92e80a73331eaf1affd7c1dd1be1
[+] Extracted payload matched original dictionary perfectly.
[PASS] AKIArchiver tests completed successfully.

--- 5. Testing AKITLS (Certificates & mTLS Engine) ---
[+] generate_self_signed_ca() OK
[+] generate_end_entity_cert() [Server] OK
[+] generate_end_entity_cert() [Client] OK
[+] AKITLS.get_mtls_session() configured successfully.
[PASS] AKITLS tests completed successfully.

======================================================================
 AKI Protocol: Running Shamir's Secret Sharing (SSS) Smoke Tests
======================================================================
test_01_math_split_and_recover (__main__.TestAKISSS.test_01_math_split_and_recover)
[コア数学] 256bit整数の分割と閾値での復元テスト (3-of-5) ... ok
test_02_hybrid_payload_split_and_recover (__main__.TestAKISSS.test_02_hybrid_payload_split_and_recover)
[ハイブリッド] バイナリデータ(PEM相当)の分割と復元 (7-of-10) ... ok
test_03_insufficient_shares_failure (__main__.TestAKISSS.test_03_insufficient_shares_failure)
[セキュリティ] 閾値未満のピース数では復元に失敗することの証明 ... ok
test_04_tampered_share_failure (__main__.TestAKISSS.test_04_tampered_share_failure)
[セキュリティ] ピースが1ビットでも改ざんされた場合、AES-GCMによって弾かれることの証明 ... ok

----------------------------------------------------------------------
Ran 4 tests in 0.002s

OK
======================================================================
 [ALL PASS] All 6 Common libraries are healthy and production-ready.
======================================================================
```

### 3-2. 統合テスト



AKIの基本ツールとしての品質を保つために用意しました。



#### 3-2-1. コアテスト

```bash
python3 test/test_integration/basic_scenario.py 

===========================================================================
 AKI Protocol: Core Basic Scenario Test (19 Phases) [mTLS Secured]
 Working Directory     : case1
 Target AKID Service   : https://localhost:8080
 Target Reader Service : https://localhost:8090
===========================================================================

--- Test 1: KeyCase Status Verification ---
[PASS] All KeyCases verified active.

--- Test 2: Sealing by Asada (Target: Uchida) ---
[PASS] Documents (.sigx and .sig) sealed successfully with PairLog receipt stamped.

--- Test 3: Delivery and Zero-Knowledge Audit by Uchida ---
[PASS] Zero-knowledge audit & PairLog ledger integrity verified for both containers.

--- Test 4: Unsealing by Uchida ---
[PASS] Both .sigx and .sig restored. Default defense-action (DELETE) purged container upon exhaustion.

--- Test 5: RBAC Guard Test (HOLDER cannot seal) ---
[PASS] HOLDER role correctly blocked from sealing containers.

--- Test 6: CLI Validation Guard Test (Missing --to rejected) ---
[PASS] Seal without target user correctly rejected.

--- Test 7: Self-Inspection Test (--to self) ---
[PASS] Self-sealing (--to self) and self-unsealing succeeded.

--- Test 8: Compliance & Forensic Escrow Test (--with-auditor) ---
[+] Forensic auditor successfully audited container via escrow slot.
[PASS] --with-auditor container verified for both auditor inspection and recipient unseal.

--- Test 9: Autonomous Defense Test (Revoked/Unauthorized Actor) ---
[PASS] Autonomous defense successfully blocked unauthorized access.

--- Test 10: PairLog Ledger Cryptographic Integrity Verification ---

--- Test 11: Container Expiration & Dynamic Remote Renewal ---
[*] Waiting 5 seconds for container expiration...
[+] Autonomous defense successfully blocked expired container (HTTP 403) while retaining file.
[+] Asada remotely renewed container policy on Reader ledger.
[PASS] Dynamic remote renewal verified: Expired container unsealed without file re-distribution.

--- Test 12: Container Quota Dynamic Remote Renewal (--max-unseals & --defense-action freeze) ---
[+] Uchida successfully consumed initial quota (1/1).
[+] Asada remotely renewed quota to 2 unseals (count reset to 0) on Reader ledger.
[+] Uchida unsealed again under renewed quota (1/2).
[+] Uchida consumed renewed quota to limit (2/2).
[PASS] Remote quota renewal verified: Container quota extended without re-distribution, and retained upon exhaustion (Logical Revocation via FREEZE).

--- Test 13: Remote Lifecycle Revocation & Purge (Kill-Switch) ---
[+] Container successfully revoked to DELETED on Reader ledger.
[PASS] Remote lifecycle kill-switch verified: Container blocked and purged from recipient disk.

--- Test 14: Container Temporary Freeze & Unfreeze ---
[+] Container successfully transitioned to FROZEN on Reader ledger.
[+] Autonomous defense blocked frozen container without deleting local file.
[+] Container successfully restored to ACTIVE on Reader ledger.
[PASS] Reversible lifecycle freeze verified: Container blocked, retained, and unsealed upon unfreeze.

--- Test 15: Unauthorized Governance Guard Test ---
[+] HOLDER (Uchida) blocked from executing lifecycle commands (Client RBAC).
[+] Unrelated WRITER (Inoue) blocked from controlling Asada's container (Server PDP/PEP).
[PASS] Multi-layer governance protection verified: Only original writer can execute lifecycle actions.

--- Test 16: Misdirection Decryption Guard (Endou cannot decrypt Uchida's container) ---
[+] Envelope encryption integrity verified: Valid user (Endou) failed to decrypt Uchida-addressed container.
[PASS] Cryptographic misdirection guard strictly enforced via AES-GCM authentication tag.

--- Test 17: Canary KeyCase Self-Destruction & Teardown (Inoue) ---
[+] Inoue identity revoked (DELETED) on AKID Service.
[+] Autonomous defense successfully purged KeyCase anchor from disk.
[+] Teardown complete: Inoue identity reactivated and KeyCase anchor restored.

--- Test 18: Container Lifecycle Timeline & Post-Purge Audit ---
[+] Physical container lifecycle timeline successfully verified (SEAL -> FREEZE -> UNFREEZE -> ACTIVE).
[+] Post-purge action audit successfully verified via Container AKID (Proof of Revocation).
[PASS] Full lifecycle traceability and non-custodial post-purge audit 100% verified.

--- Test 19: KeyCase Container Inspection (Dual Phase) ---
[*] 19-A: Inspecting physical file (Strict Mode)...
    [PASS] File inspection correctly reported missing/pseudo Identity (Error Detection OK).
[*] 19-B: Inspecting authentic cryptographic AKID...
    [PASS] Online Authority correctly verified authentic AKID as ACTIVE.

[PASS] Successfully verified 9 PairLog records. Hash-chain continuity is 100% intact.

===========================================================================
 [ALL PASS] All 19 Basic Core Scenarios Completed Successfully!
===========================================================================
```



#### 3-2-2. case1：E2EEテスト

```bash
python3 test/test_integration/case1_scenario.py 

===========================================================================
 AKI Protocol Case 1: Integrated Scenario Test (Multicast E2EE & Forensic) [mTLS Secured]
 Working Directory     : case1
 Target Reader Service : https://localhost:8090
===========================================================================

--- Test 1: Multicast E2EE Sealing by Asada (To: Uchida, Endou) ---
[PASS] Multicast container sealed with DEK/KEK hybrid construction and auditor escrow slot.

--- Test 2: Unseal by Recipient A (Uchida) ---
[PASS] Recipient A (Uchida) successfully unsealed multicast container.

--- Test 3: Unseal by Recipient B (Endou) ---
[PASS] Recipient B (Endou) successfully unsealed the same container using own identity.

--- Test 4: Cryptographic Misdirection Guard (Inoue Rejected by InvalidTag) ---
[PASS] Cryptographic access control strictly enforced: Server granted authorization, but client E2EE decryption mathematically failed.

--- Test 5: Forensic Escrow In-Memory Audit by Auditor ---
[PASS] Forensic auditor decrypted DEK in RAM and detected compliance keywords with 0 disk writes.

--- Test 6: Container Zero-Duplication Storage Efficiency Check ---
[*] Single-recipient container size   : 1,924 bytes
[*] Dual-recipient container size     : 2,099 bytes
[*] Storage Delta for added recipient : +175 bytes
[PASS] Zero-Duplication confirmed: Adding recipients does not duplicate ciphertext payload.

===========================================================================
 [ALL PASS] All Case 1 Scenarios Passed with 100% Cryptographic Compliance!
===========================================================================
```



#### 3-2-3. case1：ゲストユーザーテスト

```bash
python3 test/test_integration/case1_guest_integration.py

===========================================================================
      AKI Protocol Case 1: Guest Integration & Kill-Switch Auto Test
===========================================================================
[+] Pre-flight Check: AKID (8080), Reader (8090), and Attachment (8100) are ONLINE (mTLS secured).

[1/6] Sponsor (Asada) issues Ephemeral KeyCase for Guest (kagami) ...
    [PASS] Guest 'kagami' KeyCase issued (Expires: 2026-11-28T09:53:18.773172+00:00)
    [PASS] Guest Immutability Guard: Re-registration without --force rejected.

[2/6] Asada seals sensitive document to Multicast slots [uchida, kagami] ...
    [PASS] Container sealed. Doc AKID: akid:doc:sec:d0e6c9e73f18892fe9f7bb8c3c37b1ea

[3/6] Uchida (internal recipient) unseals via local key ...
    [PASS] Uchida decrypted successfully (Exact SHA-256 match)

[4/6] Guest (kagami) unseals via Zero-Disk Web Gateway API ...
    [PASS] Zero-Disk API returned correct PDF stream to Kagami (HTTP 200 OK)

[5/6] Asada executes Remote Kill-Switch on kagami ...
    [PASS] Remote Kill-Switch executed. Identity moved to DELETED on AKID.

[6/6] Autonomous Defense check: kagami attempts unseal after revocation ...
    [PASS] Access blocked as expected (HTTP 403 Forbidden: Guest identity 'kagami' is EXPIRED or REVOKED by sponsor)

===========================================================================
      ALL INTEGRATION TESTS PASSED (100% PROTOCOL CONFORMANT)
===========================================================================
  ✓ Ephemeral Guest Lifecycle Management
  ✓ Multicast DEK Slot Distribution
  ✓ Zero-Disk Web Viewer Decryption
  ✓ Autonomous Defense Kill-Switch Enforcement
```

すべてのテストで `PASS` または正常終了ログが出力されれば、プロトコルエンジンの検証は完了です。



---

## 付録



### 付録１. macOSの設定メモ



Pythonは仮想環境上でないとパッケージの導入ができませんから、ターミナルを開く度に仮想環境を有効にして導入したパッケージを使える様にする必要があります。
私の環境専用なので修正が必要ですが、AKIフォルダに移動したら自動で仮想環境を有効にする設定スクリプトを備忘録として残しておきます。



##### `.zshrc`ファイル：

```zsh
export PATH="/opt/homebrew/bin:$PATH"

# ディレクトリ移動時に .venv を自動検出する安全な関数
chpwd() {
    # 1. 現在のディレクトリまたは親に .venv があり、まだ有効化されていない場合
    if [[ -z "$VIRTUAL_ENV" ]]; then
        local d="$PWD"
        while [[ "$d" != "/" && "$d" != "." ]]; do
            if [[ -d "$d/.venv" ]]; then
                source "$d/.venv/bin/activate"
                echo "(.venv) Auto-activated."
                break
            fi
            d="${d:h}" # zsh 標準の親ディレクトリ取得構文
        done
    fi
}

# 起動時にもチェック
chpwd
```



### 付録２. トレーシングとログ実装の設計思想



#### 1. トレース制御のコード実装設計



AKI Protocol では、ログの過剰な肥大化を防ぎつつ、第三者検証と監査に必要なクリティカルパス（要所）を確実に捉えるため、環境変数（`AKI_CRYPTO_TRACE=1`, `AKI_TLS_TRACE=1`）とコード上の明示的なスコープ制御（コンテキストマネージャ）を組み合わせた設計を採用しています。
現状のPoCでは、有効にすると、全てのAKI TLSのセッションでトレース情報が出力されます。

- **暗号・封印コア (`aki_core.py`, `aki_seal.py`)**: 処理の起終点に `AKICryptoTrace.scope` を配置し、トランザクション単位（`TX#...`）でステップごとの暗号学的証跡を記録します。
- **通信レイヤー (`aki_tls.py`)**: サーバー側の待ち受けおよびクライアント側のバックチャネル通信（`AKITracedSession`）において、使用証明書と信頼の起点（CA）をミリ秒単位のタイムスタンプ付きで一律フックします。



#### 2. クライアント側（`aki_app_client.py`）におけるトレース適用方針



すべての末端クライアント操作に常時重厚なログを強制するのではなく、**「データの出発点（封印・作成時）」**と**「終着点・検証点（リーダー機関・アタッチメント）」**という最も検証が必要な要所に絞ってトレースを組み込んでいます。現状のPoCでは、有効にすると、`.seal` 生成（`seal`）と復号・検証（`unseal`）にてトレース情報が出力されます。
-  `.seal` 生成（`seal`）や復号・検証（`unseal`）のプロセス以外については、必要に応じて `AKICryptoTrace` を組み込むことは可能です。



### 付録３. 実行境界における設定ファイル（aki_config.py / .json）の物理コピー運用について



AKI Protocolの検証環境において、各ワークスペースやサービス境界へ `aki_config.py` および `aki_config.json` を配置する際、シンボリックリンクを使用せず「物理ファイルのコピー」を行う開発ルールを採用しています。
これには以下のアーキテクチャおよびインフラ上の明確な理由があります。

1. **コンテナ・ポータビリティ（Docker互換性）**
   Dockerはビルドコンテキスト外へのシンボリックリンクを正しく追跡・マウントできない場合があり、各サービスのコンテナ起動が破綻する原因となります。
2. **マルチOS環境での安定稼働**
   macOSとWindowsではシンボリックリンクの仕様や作成に必要な管理者権限が異なるため、スクリプトのクロスプラットフォームな可搬性を損ないます。
3. **バイナリ化（PyInstaller等）時の解決リスク排除**
   将来的なスタンドアロンバイナリ生成（EXE化など）の際、パッケージャーがリンク先の実体を解決する過程で、意図しない上位のディレクトリ階層までビルドに巻き込んでしまうリスクを未然に防ぎます。
4. **ゼロトラストに基づく物理的境界の分離**
   各アクターのワークスペースが設定ファイルの実体を個別に保持することで、「外部のローカルディレクトリ階層に一切依存しない」というゼロトラストの境界独立性を物理的にも担保しています。

専用のコピーツールなどは設けず、初期化スクリプト（`setup_workspace.py`）による自動配布や、手動でのファイルコピーを前提としたシンプルな運用を標準としています。



### 付録４. AKI Protocol: アーキテクチャ＆ビルド知見 (Tips)



#### 1. 仮想空間と物理空間の境界問題（_MEIPASSの罠）

- **課題**: 
  PyInstallerでバイナリ化されたツール群は、実行時に生成される一時フォルダ（`_MEIPASS`）に自己展開される。
- **罠**:
   `setup_tls_env` や `setup_workspace` などのツールが、この一時フォルダをルートと誤認して鍵やデータを書き込むと、プロセス終了と同時に一時フォルダごとデータが揮発（消滅）してしまう。



#### 2. 実行空間とデータ空間の完全分離 (aki_config.py)

- **解決策**: 
  システム全体のパス解決を担う `aki_config.py` にて、用途に応じた2つの空間を定義し、各ツールに対して透過的にパスを供給する。

- **実行空間 (Execution Space)**: 
  
  - 役割: モジュールのインポート（`sys.path`）や初期設定ファイルの読み込み。
  - 実体: バイナリ実行時は一時フォルダ `_MEIPASS` を指す（`ROOT_DIR`, `COMMON_DIR`）。
    
  
- **データ空間 (Data Space)**: 
  - 役割: 鍵(keys)の生成、ワークスペースの作成、アカウントデータの保存などの永続化操作。
  - 実体: バイナリ実行時であっても `sys.executable` から逆算し、常に物理ディスク上のホスト環境（`AKI-bin/case1` 等）を指す（`CASE_DIR`, `TOOL_DIR`）。
  
  

#### 3. デプロイとブートストラップの明確な役割分担

- **deploy_bin.py (CI/CD デプロイメント)**:
  - 物理パスの泥臭い操作は行わず、「バイナリ専用の純粋な Dockerfile」を動的生成することに徹する。元のPythonソースコードへの依存を完全に断ち切る。
    
- **setup_platform.exe (ホスト側ブートストラッパー)**:
  - 環境をセットアップする全責任を負う。自身の配置パスからホスト環境を逆算し、Windows用のCLIツール展開に加え、Linux用のサーバーバイナリを各Dockerコンテキスト（サービスフォルダ）配下へ物理的に配置・展開する。
  
  

#### 4. 今後の開発・検証方針（ドッグフーディング）

- **手元検証のバイナリシフト**: 
  クライアント統合ツール等はバイナリ向けのみ提供し、システム結合検証は本番と同じ「バイナリ環境」に絞る。
- **メリット**: 
  スクリプト/バイナリの二重管理コストを削減し、環境依存のノイズを完全に排除。純粋なドメインロジックとアーキテクチャの検証に集中できる。
