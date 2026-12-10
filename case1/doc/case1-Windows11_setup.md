# AKI Protocol (Case 1) Windows 11 セットアップガイド



本ドキュメントでは、Windows 11 環境において **AKI Case 1: PPAP Elimination Kit** を取得し、検証環境をセットアップする手順を解説します。



> [!NOTE]
>
> **【Linux ユーザーの方へ】**
>
> - 本ガイドおよび一連の利用手順書は、一般的な企業・業務環境での実証を主眼としているため、**Windows 11 (PowerShell) 環境に特化して記述**されています。
>   プロトコルのコアロジックや提供しているバイナリ群は Linux 環境でも動作するよう設計されていますが、パスの区切り文字やシェル固有のコマンド展開については、ご自身の環境（bash/zsh 等）に合わせて適宜読み替えて実行してください。
> - Linux環境についてはアーキテクチャレベルでのクロスプラットフォーム対応は実装済みですが、実環境での通し検証は現在未実施です。



---

## 1. 前提条件



- **OS**: Windows 11 (64-bit / x86_64)
- **推奨シェル**: PowerShell（Windows ターミナル）
- **管理者権限**: Git の導入方法によっては不要（ZIP 展開のみで検証可能）



---

## 2. パッケージの取得方法（2つの選択肢）



ご利用の環境・セキュリティポリシーに合わせて、いずれかの方法を選択してください。



### 方法 A: Git を使用して取得（推奨）



Git がインストールされている場合、またはコマンドラインで最新状態を追従したい場合の手順です。



#### 2-1. Git の導入（未導入の場合）



Windows 11 標準のパッケージマネージャー `winget` を使用すると、インストーラーを探す手間なくワンライナーで導入できます。PowerShell を開き、以下を実行します：

```powershell
winget install --id Git.Git -e --source winget
```
*(※ インストール完了後、PowerShell を一度閉じて開き直してください)*



#### 2-2. リポジトリのクローン



作業用ディレクトリ（例: `C:\dev` など）に移動し、リポジトリをクローンします。
```powershell
# パス長エラーを防止する設定（初回のみ推奨）
git config --global core.longpaths true

# クローンの実行
git clone https://github.com/To-DigitalARTs/AKI-release.git
cd AKI-release\case1
```



#### 2-3. リポジトリの更新

以下のコマンドでリポジトリを更新します。

```powershell
git fetch origin
git reset --hard origin/main
```



### 方法 B: ZIP アーカイブで手動取得（Git 不要）



社内セキュリティ制限等で Git コマンドが利用できない場合は、ブラウザから直接ダウンロードしてご利用いただけます。

1. GitHub リポジトリ（`https://github.com/To-DigitalARTs/AKI-release`）にアクセスします。
2. 緑色の **[ <> Code ]** ボタンをクリックし、**[ Download ZIP ]** を選択します。
3. ダウンロードした ZIP ファイルを任意のフォルダ（例: `C:\dev\AKI-release`）に展開します。
4. PowerShell を開き、展開先の `case1` フォルダに移動します：
   ```powershell
   cd C:\dev\AKI-release\case1
   ```



---

## 3. PoC実行環境の構築



### 3-1. プラットフォーム環境の初期化

展開した `case1` ディレクトリで、Windows 用の環境ブートストラップを実行します。これにより、必要なバイナリが `infra`・`tool`・`tool_integration` 配下にすべて正しく配置されます。

```powershell
# AKI-release/case1
.\platforms\windows\setup_platform.exe

======================================================================
 AKI Protocol: Setting up Hybrid Platform Environment
======================================================================
[*] Deploying host CLI tools (windows)...
  [+] Deployed: infra/add_account.exe
  [+] Deployed: infra/clean_case1.exe
  [+] Deployed: infra/clone_manifest.json
  [+] Deployed: infra/setup_tls_env.exe
  [+] Deployed: infra/setup_workspace.exe
  [+] Deployed: infra/workspace_config.json
  [+] Deployed: tool/aki_app_client.exe
  [+] Deployed: tool/aki_curl.exe
  [+] Deployed: tool/audit_escrow.exe
  [+] Deployed: tool/inspect_keycase.exe
  [+] Deployed: tool/inspect_seal.exe
  [+] Deployed: tool/sample
  [+] Deployed: tool_integration/case1_basic_tools.exe
[*] Deploying Linux microservices for Docker containers...
  [+] Deployed: akid_service/akid_server
  [+] Deployed: akid_service/Dockerfile
      - Prepared mount directories: akid_service/keys/, akid_service/data/
  [+] Deployed: attachment_service/attachment_server
  [+] Deployed: attachment_service/Dockerfile
      - Prepared mount directories: attachment_service/keys/, attachment_service/data/
  [+] Deployed: reader_service/Dockerfile
  [+] Deployed: reader_service/reader_server
      - Prepared mount directories: reader_service/keys/, reader_service/data/
  [+] Deployed: docker-compose.yml (binary container configuration)
======================================================================
 [PASS] Setup complete! You can now run:
        1. infra/setup_tls_env (to issue mTLS certificates)
        2. docker compose up -d (to start services)
======================================================================
```

Windows用のプログラムが導入され、検証が行える状態になりました。
以降は「`case1-usage.md`」の「2. サービス起動とネットワーク構築」以降を参考に環境構築を進めてください。



---

## 4. トラブルシューティング & FAQ



### Q1. 実行時にセキュリティの警告やブロック（SmartScreen・スマート アプリ コントロール等）が表示される



- **原因**: 
  本リポジトリで配布しているツール群は、導入のハードルを下げるために PyInstaller を用いて独自に単一バイナリ化（`.exe`）した「未署名」の実行ファイルです。そのため、Windows セキュリティ（SmartScreen / スマート アプリ コントロール）やサードパーティ製のセキュリティソフトによって「未知のプログラム」として検知・ブロックされる場合があります。
- **安全性について**: 
  昨今のソフトウェア・サプライチェーンを取り巻く情勢を鑑み、公開するバイナリについては開発環境の Windows セキュリティにて事前検査を実施しております。
- **対処法**:
  - **SmartScreen の警告ダイアログが出る場合**: 
    警告ダイアログの **「詳細情報」** をクリックし、表示された **「実行」** ボタンを押下してください。
  - **「アプリケーション制御ポリシーによってこのファイルがブロックされました」と出る場合（スマート アプリ コントロール）**: 
    新品やクリーンインストール直後の Windows 11 では、標準で **スマート アプリ コントロール** が「オン」になっており、未署名 `.exe` の実行が一律ブロックされます。
    1. スタートメニューから **「Windows セキュリティ」** を開きます。
    2. **「アプリとブラウザー コントロール」** → **「スマート アプリ コントロールの設定」** を開き、設定を **「オフ」** にしてから再実行してください。
    > [!WARNING]
    > スマート アプリ コントロールを一度「オフ」にすると、**Windows 11 を初期化（クリーンインストール）しない限り再び「オン」に戻すことができなくなってしまう場合もあります**。普段使いの PC で設定を変更したくない場合は、検証用の別端末や仮想マシン（VM）環境での実行を推奨します。
  - **その他セキュリティソフトの場合**: 
    任意の作業フォルダ（例: `C:\dev`）をスキャン除外リストに登録して実行してください。セキュリティポリシー上バイナリの実行が厳しい場合は、ソースコードから直接実行する Python スクリプト版の利用をご検討ください。



### Q2. PowerShell でスクリプト実行権限エラーが出る



本パッケージのバイナリ（`.exe`）は直接実行可能ですが、シェルスクリプト等を実行する際に権限エラーが出る場合は、現在のセッション限定で実行ポリシーを緩和してください：
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```



### Q3. ディレクトリパスが長すぎてエラーになる

Windows のデフォルトでは 260 文字を超えるパスでエラーが発生することがあります。浅いディレクトリ（`C:\AKI\` など）に配置するか、Git の `core.longpaths` を有効にしてください。



#### Q3-1：既存ディレクトリの削除と浅いパスへの再構築



Windows では、深すぎるパスにあるフォルダをエクスプローラー（GUI）の「ゴミ箱」で消そうとすると「パス名が長すぎます」と怒られて削除できないケースがあります。PowerShell またはコマンドプロンプトのコマンドで安全かつ確実に削除します。



##### Q3-1-1. 既存の深いディレクトリを完全削除する

PowerShell を開き、以下のいずれかで削除します。

```PowerShell
# パスが通常の長さであればこれで削除可能です
Remove-Item -Recurse -Force "C:\パス\が\長くて\深い\場所\AKI"

# もし「パスが長すぎます」等のエラーが出た場合の最強コマンド（cmd経由のrmdir）
cmd /c "rmdir /s /q `"C:\パス\が\長くて\深い\場所\AKI`""
```



##### Q3-1-2.  パス長制限の解除と、浅いパスへの再クローン

推奨配置場所として、ドライブ直下の浅いパス（例: `C:\dev` または `C:\Work` など）にディレクトリを作成します。

```PowerShell
# 1. Windows Git の 260文字制限をグローバルで解除（必須）
git config --global core.longpaths true

# 2. 改行コードの自動変換によるトラブルを防ぐ（LF推奨）
git config --global core.autocrlf false

# 3. 浅い作業フォルダを作成して移動（例: C:\dev）
New-Item -ItemType Directory -Path "C:\dev" -Force
Set-Location "C:\dev"

# 4. AKI-bin（本体）をクローン
git clone https://github.com/To-DigitalARTs/AKI-release.git
Set-Location "C:\dev\AKI-release"
```



### Q4. case1を初期状態に戻したい



以下のコマンドでレポジトリを初期状態に戻せます。

```powershell
# .\dev\AKI-release
git fetch origin main
git reset --hard origin/main
git clean -fdx
```

リポジトリ全体の削除と再クローンを行う場合は以下の手順となります。

```powershell
# 1. 一つ上の dev フォルダへ移動
cd ..

# 2. AKI-release フォルダを器ごと完全に削除
Remove-Item -Recurse -Force AKI-release
# （※ここでエラーが出る場合は、エクスプローラーからゴミ箱へ入れて削除してください）

# 3. まっさらな状態から再クローン
git clone https://github.com/To-DigitalARTs/AKI-release.git
```



### Q5. Dockerの環境を完全な初期状態に戻したい



```powershell
# 1. 既存コンテナとボリュームの完全破棄
docker compose down -v

# 2. BuildKit（ビルドキャッシュ）の強制削除
docker builder prune -a -f

# 3. 不要なイメージとネットワークの一掃
docker system prune -f

# 4. 完全新規のビルド＆起動
docker compose up -d --build --force-recreate
```

