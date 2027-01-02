# AKI: Asymmetric Key Infrastructure

> **English Overview for Paper Readers & Evaluators**
>
> Official evaluation binaries and verification documentation accompanying the technical paper:
> ***AKI: An Information-Centric Asymmetric Key Infrastructure for Self-Governance, Zero-Disk Sovereignty, and Privilege-Free Consensus***
>
> ### Release Status (Staged Release)
>
> | Case       | Domain                                                                 | Status               |
> | :--------- | :--------------------------------------------------------------------- | :------------------- |
> | **Case 1** | Enterprise Data Sovereignty (Post-Encrypted-ZIP Governance)            | Available (`v1.0.1`) |
> | **Case 2** | End-User Sovereignty (Zero-Disk Endpoints & Anti-Scam Mail PoC)        | Available (`v1.1.0`) |
> | **Case 3** | Digital Escrow (*Arca*)                                                | Available (`v1.0.0`) |
> | **Case 4** | Privilege-Free Electronic Voting (*e-Voting*)                          | Coming Soon          |
> | **Case 5** | Passwordless Encrypted Vault (*Safe Vault*)                            | Coming Soon          |
> | **Case 6** | Verifiable Permanent Archive (*Monumentum*, tentative)                 | Coming Soon          |
> | **Case 7** | Autonomous Digital Legacy Vault (*Arca Vault*: Safe Vault × Arca)      | Coming Soon          |
> 
> > **Note on Scope & Unreleased Cases:** 
>
> The published technical paper (Zenodo Version 1.0, DOI: `10.5281/zenodo.25509113`) covers Cases 1–4. Cases 4–7 are not yet publicly released; titles, specifications, and release order are subject to change based on ongoing verification.

### Documentation & Source Code Policy
- **Language:** To preserve architectural nuance and avoid misinterpretation, all detailed documentation and white papers in this repository are maintained in **Japanese as the canonical version**. Readers are encouraged to use AI translation tools as needed.
- **Distribution & Source Code:** This public repository provides **evaluation binaries only**. Source code is not publicly distributed; inquiries regarding source code access, technical evaluation, or collaboration are welcome (**Japanese correspondence preferred**) at `dev [at] to-digitalarts.net`.

### Technical Paper & Citation
>
> - **Version 1.0 (this paper):** https://doi.org/10.5281/zenodo.25509113
>- **Latest version (Concept DOI):** https://doi.org/10.5281/zenodo.25509112
> 
> Uehara, T. (2026). *AKI: An Information-Centric Asymmetric Key Infrastructure for Self-Governance, Zero-Disk Sovereignty, and Privilege-Free Consensus* (Version 1.0). Zenodo. https://doi.org/10.5281/zenodo.25509113
> 
>```bibtex
> @techreport{uehara2026aki,
>  author      = {Uehara, Toshiyuki},
>   title       = {AKI: An Information-Centric Asymmetric Key Infrastructure for Self-Governance, Zero-Disk Sovereignty, and Privilege-Free Consensus},
>   institution = {Independent Researcher},
>  year        = {2026},
>   version     = {1.0},
>  month       = dec,
>   doi         = {10.5281/zenodo.25509113},
>   url         = {https://doi.org/10.5281/zenodo.25509113}
> }
> ```

---

# AKI: Asymmetric Key Infrastructure（ゼロトラスト時代のデジタル認証基盤）

> **「サービス提供者を過信せず、受給側からも検証できる」**
>
> —— 役割中心から情報中心へのパラダイムシフト ——

---

## コンセプト

従来のデジタルシステムは「サービス提供者は過ちを犯さない」という前提のもと、管理者や認証局といった「役割」に信頼を集約してきました。しかし、単一の信頼点が侵害・悪用されれば、システム全体の健全性と機密性は一挙に崩壊します。

AKI は、提供者／受給者という役割ではなく、**「情報を作る人」「情報を読む人」「情報を持つ人」**という情報中心のモデルへと転換することで、役割の垣根を超えて参加者全員が相互検証できる**「情報システムのセルフガバナンス」**を実現します。（背景・思想の詳細はホワイトペーパーをご参照ください。なお、Zenodo 公開論文 v1.0 は Case 1〜4 を対象範囲としています）

---

## コアアーキテクチャと技術的到達点

AKI はコアアーキテクチャ（Control Plane / Data Plane）と可変のエッジ（Data Plane Edge / User Plane）を厳格に分離し、単一の暗号アーキテクチャで企業実務から個人主権、社会インフラまでを一貫してカバーします。

* **自己主権型暗号コンテナ (`.sig` / `.sigx`)**
  * **`.sig`（公開原本）**: 平文性を維持したまま作成者の電子署名と公証台帳（PairLog）への記録を打刻し、改ざん検知と出所証明を数学的に担保。
  * **`.sigx`（機密封印）**: DEK/KEK ハイブリッド構造による Zero-Duplication マルチキャスト E2EE と、コンプライアンス対応の監査官エスクロースロットを両立。
* **動的ライフサイクル統治と自律防衛**
  * **AKID Service（身元統治）** と **Reader Service（公証・PDP/PEP・PairLog）** の分離により、ファイル配布後も遠隔での動的延命（`renew`）、一時凍結（`freeze`）、物理シュレッド消去（`delete` / Kill-Switch）を執行。物理ファイル消滅後も Container AKID による事後免責監査が可能。
* **Zero-Disk & プラガブル認証器**
  * 端末ディスクから秘密鍵を物理消去し、スマートフォン等の外部認証器から揮発性メモリ（RAM）上のみへオンデマンド展開。
* **レガシーメディアへの回帰（SSS 秘密分散）**
  * Shamir's Secret Sharing（SSS）によってマスター鍵を「QR コード付き紙の証書」へ分割し、特権管理者を排除した合意形成（3-of-5 閾値復元と即時 RAM パージ）を実現。
* **AKITLS（相互 TLS の自動構築）**
  * バックチャネル通信をドメイン非依存の AKID ベース mTLS で保護しつつ、証明書ライフサイクルを自動化。

---

## 実証ユースケース（Case 1 〜 Case 7）

AKI プロジェクトでは、同一のコア基盤上に構築されたユースケース（PoC）と、それぞれの設計思想書・運用ガイドを順次公開しています（Case 7 で本シリーズのひと区切りを予定）。

| ケース                | テーマ / コンセプト                                          | 設計思想書                                                   | 運用ガイド                                                   | Windows 11 セットアップ                                      |
| :-------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- | :----------------------------------------------------------- |
| **Case 1**<br>`v1.0.1` | **業務データ主権と脱 PPAP**<br>「渡して終わり」から「手元で統治し続ける」マルチキャスト E2EE・監査エスクロー・自律防衛 | [case1-perspective.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case1/doc/case1-perspective.md) | [case1-usage.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case1/doc/case1-usage.md) | [case1-Windows11_setup.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case1/doc/case1-Windows11_setup.md) |
| **Case 2**<br>`v1.1.0` | **エンドユーザー主権と Zero-Disk**<br>「所有は相手に、主導権はあなたに」スマホ認証器・安全受領（Ingress）・事後免責監査・詐欺メール対策アドオン PoC | [case2-perspective.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case2/doc/case2-perspective.md) | [case2-usage.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case2/doc/case2-usage.md)<br>[case2-usage-antiScam-PoC.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case2/doc/case2-usage-antiScam-PoC.md) | [case2-Windows11_setup.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case2/doc/case2-Windows11_setup.md) |
| **Case 3**<br>`v1.0.0` | **デジタル・エスクロー（Arca）**<br>「一人の『秘密』を、みんなの『合意』でひらく。」SSS 秘密分散と紙の QR 証書によるデジタル遺産継承 | [case3-perspective.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case3/doc/case3-perspective.md) | [case3-usage.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case3/doc/case3-usage.md) | [case3-Windows11_setup.md](https://github.com/To-DigitalARTs/AKI-release/blob/main/case3/doc/case3-Windows11_setup.md) |
| **Case 4** | **特権なき電子投票（e-Voting）**<br>「多の『秘密』を集めて、全の『意思』を証明する。」選管特権の剥奪・二重投票キルスイッチ・レシートフリー監査 | （順次公開予定）                                             | 同左                                                         | 同左                                                         |
| **Case 5** | **暗号金庫（Safe Vault）**<br>パスワードレス＆使い捨て仮想ドライブ（WebDAV）で動く日常用暗号金庫 | （順次公開予定）                                             | 同左                                                         | 同左                                                         |
| **Case 6** | **来歴付き永久アーカイブ（仮称）**<br>外部インフラ非依存でオフライン検証可能な永久保存アーカイブ | （設計・検証中）                                             | 同左                                                         | 同左                                                         |
| **Case 7** | **聖櫃金庫（Arca Vault：Safe Vault × Arca）**<br>生存確認・Veto 猶予・3-of-5 合意による承継（Arca）とゼロ開示物理抹消（Nihil） | （順次公開予定）                                             | 同左                                                         | 同左                                                         |

> [!NOTE]
>
> * 技術論文（[Zenodo v1.0](https://doi.org/10.5281/zenodo.25509113) / [最新版](https://doi.org/10.5281/zenodo.25509112)）は Case 1〜4 を対象範囲としています。
> * Case 4 以降は現在未公開であり、名称・仕様・公開順は今後の検証結果により変更される場合があります。

---

## リポジトリ構成と公開ポリシー

AKI プロジェクトは用途別に以下の 3 リポジトリで構成されています（本 `README.md` および `LICENSE` は全リポジトリ共通です）。

| リポジトリ        | 用途・内容                                                   | 公開範囲                           |
| :---------------- | :----------------------------------------------------------- | :--------------------------------- |
| **`AKI-release`** | **一般公開検証用**<br>ビルド済みバイナリおよびドキュメント一式（Case 1 先行公開、Case 2 〜 7 順次公開予定） | **一般公開（Public）**             |
| **`AKI-bin`**     | **バイナリ配布・ステージング環境**<br>検証・個別評価向けのバイナリビルド環境 | **個別対応（お問い合わせベース）** |
| **`AKI`**         | **コアソースコード本体（Python）**<br>プロトコル実装、テストスイート（スモークテスト・全 19 フェーズ統合テスト） | **個別対応（お問い合わせベース）** |

> [!NOTE]
> `AKI`（ソースコード本体）および `AKI-bin` へのアクセス・技術評価・共同検証をご希望の方は、個別にお問い合わせください（日本語でのご連絡を希望します）。

---

## クイックスタート

### 1. 一般公開パッケージ（`AKI-release`）で検証する（Windows 11 向け / Python 導入不要）

* **前提条件**: Windows 11 (64-bit) / Docker Desktop
* **手順**: Windows 11 セットアップガイド（`case1-Windows11_setup.md`）に従って、各 Case の `.\platforms\windows\setup_platform.exe` を実行してください。

### 2. ビルド環境（`AKI-bin`）で検証する（Windows 11 向け / Python 導入不要）

* **前提条件**: Windows 11 (64-bit) / Docker Desktop
* **手順**: Windows 11 セットアップガイド（`case1-Windows11_setup.md`）に従って、各 Case の `.\platforms\windows\setup_platform.exe` を実行してください。

### 3. Python ソースコード（`AKI`：個別対応）から検証する（開発・評価者向け / macOS・Linux・WSL2）

* **前提条件**: Python 3.11 / Docker & Docker Compose (v2)
* **手順**: リポジトリ内の開発環境構築ガイド（`case1/doc/case1-python_setup.md`）に従って `.venv` 環境と依存ライブラリを構築し、各 Case の運用ガイド（`case*-usage.md`）へお進みください。

---

## ロードマップ

### 完了済みマイルストーン

* **基盤フェーズ（Core Protocol）**
  * ECC / AES-256-GCM ハイブリッド暗号、AKID / Reader マイクロサービス分離、PairLog ハッシュチェーン公証、AKITLS（自動 mTLS）の確立
* **実証フェーズ（Case 1 〜 Case 5, Case 7）**
  * **Case 1**: PPAP 撲滅・マルチキャスト E2EE・監査エスクロー・遠隔ライフサイクル統治
  * **Case 2**: モバイル認証器連携・Zero-Disk・安全受領（Ingress Proxy）・事後免責監査
  * **Case 3**: Shamir's Secret Sharing（SSS）秘密分散によるデジタル・エスクロー（Arca）
  * **Case 4**: 選管特権剥奪・公開監査ポータル・レシートフリー電子投票（e-Voting）
  * **Case 5**: パスワードレス＆使い捨て仮想ドライブ（Safe Vault）
  * **Case 7**: 生存確認・Veto 猶予・3-of-5 承継（Arca）＆ゼロ開示物理抹消（Nihil）の統合検証（Arca Vault）

### 今後の展開（Case 6 検証および商用化・社会実装に向けて）

* **Case 6（来歴付き永久アーカイブ）の設計・検証**: 外部インフラ非依存で長期検証可能な永久保存アーカイブの仕様確定と PoC 検証（名称・仕様は検証結果により調整予定）
* **OS カーネルレベルのメモリ保護と IPC 強化**: Unix Domain Socket / Windows Named Pipe による OS 認可付き IPC、カーネル保護キーストア（Linux Keyring / Windows LSA）、`mlock` / `VirtualLock` によるスワップ防止の実装
* **ハードウェア認証器・外部 IdP 連携**: FIDO2 トークン、マイナンバーカード、Azure AD / Okta 等のエンタープライズ IdP との接続アダプター拡張
* **クロスプラットフォーム検証の拡大**: Linux 実環境向けスタンドアロンバイナリの通し検証と配布自動化

---

## ライセンスおよび知的財産権

* **ライセンス**:
  本リポジトリ（`AKI-release`）では評価用バイナリおよびドキュメントを提供しています。ソフトウェアおよび仕様の評価・検証目的での利用範囲および禁止事項の詳細については、`LICENSE` ファイルをご参照ください。
* **知的財産権（Patented / Patent Pending）**:
  AKI におけるコアアーキテクチャおよび関連技術の一部は **特許登録済・出願中（Patented / Patent Pending；JP Patent Nos. 7100330, 7144020 / US Pub. No. US2022/0179999 A1 等）** です。実用化・製品化に向けた事業パートナー、共同研究開発、および知財活用・商用ライセンスのご相談を広く歓迎しております。
* 本リポジトリの公開および評価利用の許諾は、いかなる特許権の実施許諾（ライセンス付与）を意味するものではありません。商用利用やシステム組み込みをご検討の際は、別途お問い合わせください。

---

## お問い合わせ

`AKI`（コアソースコード本体）や `AKI-bin` へのアクセス、技術評価・共同検証、商用ライセンスに関するご相談は、以下までご連絡ください（日本語でのお問い合わせを希望します）。

* **Email**: `dev [at] to-digitalarts.net`
* **ブログフォーム**: https://www.to-digitalarts.net/contact/
