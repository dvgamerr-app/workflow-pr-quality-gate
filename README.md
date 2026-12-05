# workflow-pr-quality-gate

Reusable GitHub workflow และ actions สำหรับทำ PR quality gate (Qlty check/smells/metrics, lint, format, test, coverage) พร้อมคอมเมนต์สรุปผลบน PR และ block merge อัตโนมัติ ใช้ซ้ำได้หลายโปรเจกต์ รองรับ Bun, Node.js, Go และ Python (`uv`/`pip`) — Go ใช้ `pr-quality.yml`/`pr-tester.yml` ส่วน Python ใช้ได้ครบทั้ง `pr-linter.yml`/`pr-quality.yml`/`pr-tester.yml`

## มีอะไรบ้าง

| Workflow/Action | ทำอะไร |
| --- | --- |
| `pr-linter.yml` | reusable workflow (`workflow_call`) รัน lint + format check เอง fail job ทันทีถ้าไม่ผ่าน และส่ง `checks`/`result` เป็น output ให้ `pr-report.yml` ไปรวม |
| `pr-quality.yml` | reusable workflow รัน Qlty check/smells/metrics + SARIF เอง fail job ทันทีถ้าไม่ผ่าน และส่ง `checks`/`result` เป็น output ให้ `pr-report.yml` ไปรวม (เดิมชื่อ `pr-check.yml`) |
| `pr-tester.yml` | reusable workflow รัน test + coverage เอง fail job ทันทีถ้าไม่ผ่าน และส่ง `checks`/`result` เป็น output ให้ `pr-report.yml` ไปรวม |
| `pr-report.yml` | reusable workflow ตัวสุดท้าย รับผล `checks` จาก `pr-linter`/`pr-quality`/`pr-tester` (ตัวไหนไม่ได้ใช้ก็เว้นว่างได้) มารวมกันแล้วคอมเมนต์สรุปผลเดียวบน PR — **ไม่ fail job เอง** เพราะแต่ละ workflow ต้นทาง fail ตัวเองอยู่แล้ว |
| `run-check` | รันคำสั่งใดๆ, เก็บ output ลงไฟล์, และ (ถ้าต้องการ) เขียนสรุปลง step summary |
| `pr-quality-report` | สร้าง/อัปเดตคอมเมนต์สรุปผล quality check บน PR จาก JSON ผลลัพธ์ |
| `enforce-quality-gate` | fail step (block merge) ถ้ามี check ใดไม่ผ่าน — ใช้อยู่ข้างใน `pr-linter`/`pr-quality`/`pr-tester` แต่ละตัว |
| `qlty-check.yml` | PR check ของ repo นี้เอง (`on: pull_request`) เรียก `pr-quality.yml` เพื่อรัน Qlty check/smells/metrics แล้วส่งผลให้ `pr-report.yml` คอมเมนต์สรุปบน PR และ block merge — ไม่เกี่ยวกับ workflow ด้านบนที่ repo อื่นเรียกใช้ |

> ต้องการ merge gate จริง (block merge) ให้ตั้ง branch protection ที่ required check ของ `pr-linter` / `pr-quality` / `pr-tester` (ตัวไหนที่เรียกใช้) — `pr-report` มีหน้าที่แค่คอมเมนต์สรุปผลรวม ไม่ใช่ required check

## ใช้งานเร็วๆ

### เรียกครบทั้ง 3 stage + report

```yaml
name: PR checks

on:
  pull_request:

permissions:
  contents: read
  pull-requests: write
  security-events: write   # จำเป็นถ้าเปิด sarif_upload ใน pr-quality (default: true)

jobs:
  linter:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-linter.yml@v1.0.2
    with:
      runtime: bun            # bun | node
      runtime_version: '1.3.14'

  quality:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-quality.yml@v1.0.2
    with:
      runtime: bun
      runtime_version: '1.3.14'

  tester:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-tester.yml@v1.0.2
    with:
      runtime: bun
      runtime_version: '1.3.14'

  report:
    needs: [linter, quality, tester]
    if: always()   # ต้องรันแม้ stage ก่อนหน้า fail ไปแล้ว ไม่งั้น comment จะไม่ขึ้น
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-report.yml@v1.0.2
    with:
      linter_checks: ${{ needs.linter.outputs.checks }}
      quality_checks: ${{ needs.quality.outputs.checks }}
      tester_checks: ${{ needs.tester.outputs.checks }}
```

ตัวอย่างสำหรับ repo ที่ใช้ Node.js + pnpm: ใส่ `runtime: node`, `runtime_version: '20'`, `package_manager: pnpm` ใน `with:` ของแต่ละ job ที่ต้องการ

### ตัวอย่างสำหรับ repo ที่ใช้ Go

Go ไม่มี `package.json`/script runner ให้เรียก จึงมีแค่ `pr-quality.yml` (Qlty ครอบ lint/format ผ่าน plugin `gofmt`/`golangci-lint` อยู่แล้ว) และ `pr-tester.yml` (`go test` + coverage) ที่รองรับ `runtime: go` — `pr-linter.yml` ไม่มี stage แยกสำหรับ Go เพราะซ้ำกับสิ่งที่ Qlty ทำอยู่แล้ว ส่วน `runner` ใช้ตั้งค่า self-hosted runner ได้ถ้า repo ปลายทางไม่ได้ใช้ GitHub-hosted runner:

```yaml
jobs:
  quality:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-quality.yml@v1.0.2
    with:
      runtime: go
      runner: ubuntu-latest     # ไม่ใส่ = ใช้ ubuntu-latest (GitHub-hosted)

  tester:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-tester.yml@v1.0.2
    with:
      runtime: go
      runner: ubuntu-latest

  report:
    needs: [quality, tester]
    if: always()
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-report.yml@v1.0.2
    with:
      quality_checks: ${{ needs.quality.outputs.checks }}
      tester_checks: ${{ needs.tester.outputs.checks }}
      runner: ubuntu-latest
```

`runtime: go` จะ `actions/setup-go` ให้อัตโนมัติ (อ่าน version จาก `go.mod` ถ้าไม่ใส่ `runtime_version`), default `install_command` เป็น `go mod download`, default `test_command`/`coverage_command` ของ `pr-tester.yml` เป็น `go test ./...` และ `go test -coverprofile=coverage.out -covermode=atomic ./... && go tool cover -func=coverage.out` ตามลำดับ พร้อมอัปโหลด `coverage.out` (ไม่ใช่โฟลเดอร์ `coverage/` แบบ Node) เป็น artifact ให้อัตโนมัติผ่าน `coverage_path`

`pr-report.yml` อ่าน output ของ Go โดยตรง: Tests สรุปจำนวน package ที่ผ่าน/ไม่ผ่าน/ไม่มี test file และ Coverage แสดง total statement coverage จาก `go tool cover -func`

### ตัวอย่างสำหรับ repo ที่ใช้ Python

Python รองรับ package manager สองแบบผ่าน `python_package_manager: auto | uv | pip`: ค่า `auto` จะเลือก `uv` เมื่อพบ `uv.lock` ไม่งั้นใช้ `pip` และเลือก `requirements_dev.txt` → `requirements-dev.txt` → `requirements.txt` ตามลำดับ ถ้าไม่พบ requirements file จะ fallback เป็น `python -m pip install -e '.[dev]'`

```yaml
jobs:
  linter:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-linter.yml@v1.0.2
    with:
      runtime: python
      runtime_version: '3.12'
      python_package_manager: uv

  quality:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-quality.yml@v1.0.2
    with:
      runtime: python
      runtime_version: '3.12'
      python_package_manager: uv

  tester:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-tester.yml@v1.0.2
    with:
      runtime: python
      runtime_version: '3.12'
      python_package_manager: uv

  report:
    needs: [linter, quality, tester]
    if: always()
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-report.yml@v1.0.2
    with:
      linter_checks: ${{ needs.linter.outputs.checks }}
      quality_checks: ${{ needs.quality.outputs.checks }}
      tester_checks: ${{ needs.tester.outputs.checks }}
```

Python defaults:

- `uv`: `uv sync --frozen`, `uv run ruff check .`, `uv run ruff format --check .`, `uv run pytest`
- `pip`: ติดตั้งจาก requirements file, `python -m flake8 .`, `python -m black --check .`, `python -m pytest`
- coverage: รัน Pytest ซ้ำด้วย pytest-cov และสร้าง `coverage.xml`; `pr-report` สรุป final Pytest result และ total statement coverage ให้อัตโนมัติ

### เรียกใช้แค่บาง stage — `pr-report` ยังต้องทำงานได้เสมอ

ถ้า repo ไหนอยากรันแค่ `pr-quality` (ไม่มี linter/tester) ก็ไม่ต้องเพิ่ม job `pr-linter`/`pr-tester` และไม่ต้องส่ง `linter_checks`/`tester_checks` (ค่า default เป็นค่าว่าง `pr-report` จะรวมเฉพาะที่ส่งมาจริง):

```yaml
jobs:
  quality:
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-quality.yml@v1.0.2
    with:
      runtime: bun

  report:
    needs: [quality]
    if: always()
    uses: dvgamerr-app/workflow-pr-quality-gate/.github/workflows/pr-report.yml@v1.0.2
    with:
      quality_checks: ${{ needs.quality.outputs.checks }}
```

> `if: always()` บน job `pr-report` จำเป็นเสมอ — ปกติ GitHub Actions จะ skip job ที่มี `needs` ถ้า job ก่อนหน้า fail ซึ่งจะทำให้ comment สรุปผลไม่ขึ้นเลยตอน check ไม่ผ่าน (กรณีที่ต้องเห็น comment มากที่สุด)

### เรียกใช้ action เดี่ยวๆ

```yaml
uses: dvgamerr-app/workflow-pr-quality-gate/.github/actions/run-check@v1.0.2
```

หรือถ้าเรียกจาก repo นี้โดยตรง:

```yaml
uses: ./.github/actions/run-check
```

## Inputs

### `pr-linter.yml`

| Input | Default | คำอธิบาย |
| --- | --- | --- |
| `runtime` | `bun` | `bun` \| `node` \| `python` (ไม่รองรับ `go` — ดูหมายเหตุด้านบน) |
| `runtime_version` | `''` (ใช้ `1.3.14` สำหรับ bun, `20` สำหรับ node หรือ `3.12` สำหรับ python) | เวอร์ชันของ runtime |
| `package_manager` | `npm` | `npm` \| `yarn` \| `pnpm` — มีผลเมื่อ `runtime: node` |
| `python_package_manager` | `auto` | `auto` \| `uv` \| `pip` — `auto` เลือกจากการมี `uv.lock` |
| `install_command` / `lint_command` / `format_command` | `''` | override คำสั่งแต่ละ step (ถ้าว่างจะเลือก default ตาม runtime/package manager ให้อัตโนมัติ) |
| `prepare_command` / `cleanup_command` | `''` | เตรียม/เก็บกวาด system dependencies หรือ project-specific setup; cleanup รันด้วย `always()` |
| `checkout_submodules` | `false` | checkout Git submodules; private submodule ส่ง secret `checkout_token` เพิ่ม |
| `runner` | `ubuntu-latest` | `runs-on` ของ job |

Outputs: `checks` (JSON array), `result` (`pass` \| `fail`)

### `pr-quality.yml`

| Input | Default | คำอธิบาย |
| --- | --- | --- |
| `runtime` | `bun` | `bun` \| `node` \| `go` \| `python` — setup runtime และ dependency defaults ให้ตามภาษา |
| `runtime_version` / `package_manager` / `python_package_manager` / `install_command` | เหมือน `pr-linter.yml` | ใช้ตอน install dependency ก่อนรัน Qlty — เมื่อ `runtime: go` และไม่ใส่ `runtime_version` จะอ่านเวอร์ชันจาก `go.mod` ให้อัตโนมัติ |
| `qlty_scan_scope` | `diff` | `diff` = สแกนเฉพาะโค้ดใหม่/ที่เปลี่ยนเทียบกับ PR base (`qlty ... --upstream=<base-sha>`), `all` = สแกนทั้ง repo (`qlty ... --all`) — ใช้กับ Qlty ทั้ง 3 คำสั่ง (check/smells/metrics) |
| `qlty_fail_level` | `''` (ใช้ default ของ Qlty คือ `fmt`) | `note` \| `fmt` \| `low` \| `medium` \| `high` — severity ต่ำสุดที่ทำให้ `qlty check` fail |
| `sarif_upload` | `true` | อัปโหลดผล `qlty check --sarif` ขึ้น GitHub code scanning (เฉพาะ PR จาก branch ใน repo เดียวกัน ไม่ใช่ fork — ต้องเปิด code scanning/GHAS ของ repo ปลายทางไว้ก่อน ไม่งั้น step นี้จะ fail) |
| `runner` | `ubuntu-latest` | `runs-on` ของ job — ใส่ label/group ของ self-hosted runner ได้ถ้า repo ปลายทางไม่ได้ใช้ GitHub-hosted runner |
| `prepare_command` / `cleanup_command` / `checkout_submodules` | เหมือน `pr-linter.yml` | รองรับ system dependencies, project-specific setup และ submodules; private submodule ส่ง secret `checkout_token` เพิ่ม |

Outputs: `checks` (JSON array), `result` (`pass` \| `fail`)

### `pr-tester.yml`

| Input | Default | คำอธิบาย |
| --- | --- | --- |
| `runtime` | `bun` | `bun` \| `node` \| `go` \| `python` |
| `runtime_version` / `package_manager` / `install_command` | เหมือน `pr-quality.yml` | |
| `python_package_manager` | `auto` | `auto` \| `uv` \| `pip` — มีผลเมื่อ `runtime: python` |
| `test_command` / `coverage_command` | `''` | override คำสั่งแต่ละ step — Go ใช้ `go test`; Python ใช้ Pytest/pytest-cov; ภาษาอื่นเลือก default ตาม runtime/package manager |
| `coverage_path` | `''` (ใช้ `coverage/` สำหรับ bun/node, `coverage.out` สำหรับ go หรือ `coverage.xml` สำหรับ python) | path ที่จะอัปโหลดเป็น coverage artifact |
| `runner` | `ubuntu-latest` | เหมือน `pr-quality.yml` |
| `prepare_command` / `cleanup_command` / `checkout_submodules` | เหมือน `pr-linter.yml` | รองรับ system dependencies, project-specific setup และ submodules; private submodule ส่ง secret `checkout_token` เพิ่ม |

Outputs: `checks` (JSON array), `result` (`pass` \| `fail`)

### `.github/actions/pr-tester`

ใช้เมื่อต้องการกำหนด `runs-on`, `services:`, job-level `env` หรือขั้นตอนอื่นใน consumer repo เอง โดยเรียก action เป็น step แล้ว map output จาก `steps.<id>` ขึ้นเป็น job output

Inputs เหมือน `pr-tester.yml` แต่ใช้ชื่อแบบ kebab-case เช่น `runtime-version`, `python-package-manager`, `test-command`, `coverage-command`, `coverage-path`, `prepare-command`, `cleanup-command` และ `checkout-submodules`; action ไม่มี `runner` เพราะ caller เป็นผู้กำหนด `runs-on` เอง นอกจากนี้มี `upload-coverage` (default `true`), `coverage-artifact-name` และ `checkout-token`

Outputs: `checks` (JSON array สำหรับ `pr-report.yml`), `result` (`pass` \| `fail`)

### `pr-report.yml`

| Input | Default | คำอธิบาย |
| --- | --- | --- |
| `linter_checks` | `''` | ส่งต่อจาก `needs.<pr-linter job>.outputs.checks` — เว้นว่างได้ถ้าไม่ได้ใช้ `pr-linter.yml` |
| `quality_checks` | `''` | ส่งต่อจาก `needs.<pr-quality job>.outputs.checks` — เว้นว่างได้ถ้าไม่ได้ใช้ `pr-quality.yml` |
| `tester_checks` | `''` | ส่งต่อจาก `needs.<tester job>.outputs.checks` — ใช้ได้ทั้ง output ของ `pr-tester.yml` และ job ที่ map output จาก `.github/actions/pr-tester` |
| `title` | `PR Quality Gate` | หัวข้อคอมเมนต์ |
| `runner` | `ubuntu-latest` | `runs-on` ของ job — job นี้ไม่ checkout/ไม่ใช้ toolchain ใดๆ (แค่เรียก GitHub API) แต่ยังปรับได้เผื่อ org ไม่อนุญาต GitHub-hosted runner เลย |

ไม่มี output `result` — `pr-report.yml` ไม่ enforce gate เอง (ดูหัวข้อ "สิ่งที่ runner ต้องมี" ด้านล่าง)

## Qlty ครอบคลุมอะไรบ้าง

`pr-quality.yml` รัน Qlty 3 คำสั่งแยกกัน (อ้างอิง [docs.qlty.sh/cli/commands/check](https://docs.qlty.sh/cli/commands/check)):

- **`qlty check`** — lint ✅ + security plugins ✅ + SAST plugins ✅ (Semgrep, Trivy, Gitleaks, OSV-Scanner, Checkov, Bandit, Trufflehog, Brakeman ฯลฯ) **ถ้าเปิดใช้งานใน `.qlty/qlty.toml` ของ repo ปลายทางเอง** ผ่าน `qlty plugins enable <plugin>` — พร้อมสร้างรายงาน SARIF ✅ แยกอีกรอบเพื่ออัปโหลดขึ้น GitHub code scanning
- **`qlty smells`** — duplication ✅ + complexity ✅
- **`qlty metrics`** — metrics ✅ (LOC, complexity, cohesion) เป็นรายงานอย่างเดียว ไม่บล็อกในเชิงตัวเลข แต่ยัง fail step ได้ถ้าตัว `qlty metrics` เอง error

ทั้ง 3 คำสั่งใช้ scope เดียวกันจาก `qlty_scan_scope` (diff/new-code scan ✅) และผลลัพธ์ทั้งหมดถูกรวมเข้า quality gate เดียวกัน (fail `pr-quality` job ✅) ผ่าน `enforce-quality-gate`

## checks JSON contract

`pr-linter.yml` / `pr-quality.yml` / `pr-tester.yml` แต่ละตัวสร้าง `checks` เป็น JSON array แบบนี้ (มี `output` เป็นเนื้อ log จริงฝังมาด้วย เพราะแต่ละ workflow รันคนละ job/runner กับ `pr-report.yml` เลยอ่านไฟล์ข้าม job ไม่ได้):

```json
[{ "name": "Lint", "outcome": "success", "output": "...", "fix": "Fix the reported lint errors." }]
```

`pr-report.yml` เอา array จากทั้ง 3 ตัว (ตัวไหนไม่ได้ส่งมาก็เป็น `[]`) มาต่อกันแล้วส่งให้ `pr-quality-report` สร้างคอมเมนต์เดียว — ถ้าเขียน workflow ที่รัน `run-check`/`enforce-quality-gate` เอง (ไม่ผ่าน 3 workflow นี้) ต้องประกอบ JSON รูปแบบเดียวกันเอง

`pr-quality-report` แสดงทุก check ในตาราง `## Check summary` พร้อม `Status` และ `Result` ที่สรุปจาก output ของแต่ละเครื่องมือ หาก output เปลี่ยนรูปแบบจนสรุปไม่ได้จะแสดง `See Details.` และแนบ output ของ check นั้นใน `## Details` แทน ส่วน `## Required fixes` และ Details ปกติยังแสดงเฉพาะ check ที่ fail

## สถานะ warning (ไม่มี test / ไม่มี coverage)

ถ้า `Tests` หรือ `Coverage` รันสำเร็จ (exit 0) แต่ output บอกว่าไม่มีอะไรให้รัน (เช่น `No tests found`, `no tests specified`, `No coverage report`) จะไม่นับเป็น ✅ แต่เป็น `outcome: "warning"`:

- รายงานแสดง ⚠️ `Warning` พร้อมข้อความใน `warn` และหัวรายงานเป็น `Passed with warnings ⚠️`
- **ไม่บล็อก merge** (`enforce-quality-gate` ถือว่า `warning` ผ่าน) แต่ถ้ามี check อื่น fail ก็ยัง fail ตามปกติ
- test ที่ fail จริงยังเป็น `failure` ไม่ถูกลดระดับเป็น warning
- ปรับรูปแบบข้อความได้ด้วย env `NO_TESTS_PATTERN` / `NO_COVERAGE_PATTERN` (regex แบบ `grep -E`, ไม่สนตัวพิมพ์เล็กใหญ่) ใน `scripts/build-checks.sh`

```json
{ "name": "Tests", "outcome": "warning", "output": "...", "warn": "No tests were found. Add tests so changes can be verified." }
```

## กฎ Semgrep ที่ใช้ร่วมกัน

`qlty` เรียก `semgrep --config .semgrep.yaml` จึงต้องมีไฟล์กฎใน repo ที่ตรวจ ที่นี่เก็บกฎไว้ที่เดียว (`semgrep/rules.yaml`) และ `pr-quality.yml` เรียก action `prepare-semgrep` ก่อน `qlty check` เพื่อคัดลอกเป็น `.semgrep.yaml` ใน workspace **เฉพาะเมื่อ repo นั้นยังไม่มี `.semgrep.yaml` ของตัวเอง** (repo override ได้)

- repo ปลายทางแค่เปิด `[[plugin]] name = "semgrep"` ใน `.qlty/qlty.toml` ไม่ต้อง commit `.semgrep.yaml` (ควรใส่ `.semgrep.yaml` ใน `.gitignore` และ `exclude_patterns` ของ `qlty.toml`)
- สร้างกฎใหม่: `bun scripts/generate-semgrep-rules.js` (ดึง registry packs `p/default`, `p/nodejs`, `p/typescript`, `p/secrets`, `p/owasp-top-ten` แล้วกรองภาษา) กฎเก่าตามเวลา ควร regenerate เป็นระยะ
- รันบนเครื่อง (lefthook) ไม่ต้องรัน semgrep: qlty ข้าม plugin ไม่ได้และรับ `--filter` ได้ครั้งเดียว จึงให้ hook วนเรียก `qlty check --filter <plugin>` ทีละตัวโดยไม่ใส่ semgrep ปล่อยให้ PR check ตรวจ semgrep

## สิ่งที่ runner ต้องมี

- `bash`, `jq`
- `pr-quality.yml` checkout ด้วย `fetch-depth: 0` (จำเป็นสำหรับ Qlty diff scan ที่เทียบกับ PR base) — `pr-linter.yml`/`pr-tester.yml` ใช้ shallow checkout ปกติ, `pr-report.yml` ไม่ checkout เลยเพราะแค่คอมเมนต์ผ่าน GitHub API
- runtime/tooling ของคำสั่งที่ระบุใน `command` (เช่น `bun`, `node`, `go`, `python`, `uv`, `qlty`) ต้องติดตั้งเองก่อนเรียก `run-check` (แต่ละ reusable workflow setup runtime/package manager ที่รองรับ + (เฉพาะ `pr-quality.yml`) Qlty ให้อัตโนมัติ)
- ถ้า repo ปลายทางไม่ได้ใช้ GitHub-hosted runner (เช่น ต้องรันบน self-hosted runner ตาม policy ของ org) ให้ตั้ง input `runner` ที่ทุก reusable workflow ที่เรียก ไม่งั้น job จะไปรันบน `ubuntu-latest` (default) ซึ่งอาจไม่มีอยู่จริงใน runner group ของ org นั้น

## ทดสอบ Bash ของ workflow

logic แบบ shared ที่ใช้ `shell: bash` ถูกเก็บเป็นไฟล์ใน `scripts/` และทดสอบแยกจาก GitHub Actions ได้ด้วย:

```bash
bun test
qlty check --all --no-progress
```

เทสต์ที่ต้องใช้ `jq` จะรันครบใน CI บน Ubuntu; ถ้าเครื่อง local ไม่มี `jq` จะถูก skip โดยอัตโนมัติ

## หมายเหตุ

- `run-check` รันคำสั่งผ่าน `eval` และ `prepare_command`/`cleanup_command` รันเป็น shell script — ใช้กับคำสั่งที่ผู้เขียน workflow กำหนดเองเท่านั้น อย่าส่งค่าจาก input ภายนอก/ไม่น่าเชื่อถือเข้ามาตรงๆ
- gate การ block merge จริงอยู่ที่ `pr-linter.yml` / `pr-quality.yml` / `pr-tester.yml` แต่ละตัว (ผ่าน `enforce-quality-gate` ข้างใน) — ตั้ง branch protection required check ที่ job เหล่านี้ ไม่ใช่ที่ `pr-report.yml`
- `pr-report.yml` ต้องใส่ `if: always()` เสมอที่ฝั่ง caller ไม่งั้น GitHub Actions จะ skip job นี้เมื่อ stage ก่อนหน้า fail และคอมเมนต์สรุปผลจะไม่ขึ้น
- อยากเปิด security/SAST plugins ของ Qlty ต้องไปเปิดที่ repo ปลายทางเอง เช่น `qlty plugins enable semgrep trivy gitleaks osv-scanner` แล้ว commit `.qlty/qlty.toml` — `pr-quality.yml` ไม่ได้เปิด plugin ให้อัตโนมัติ
- workflow ที่มี trigger `pull_request` (เช่น `qlty-check.yml`) ต้องมีอยู่บน default branch (`main`) ก่อน ถึงจะรันตอนเปิด/อัปเดต PR ได้ — ถ้าเพิ่งเพิ่มไฟล์ใหม่ใน PR แรกที่ยังไม่ merge จะยังไม่ trigger
- default command ของ `runtime: bun` ใน `pr-linter.yml`/`pr-tester.yml` ใช้ `bun run --bun <script>` (ไม่ใช่ `bun run <script>` เฉยๆ) เพื่อบังคับให้ dependency ที่ถูกเรียก (เช่น `.bin/eslint` ที่มี shebang `#!/usr/bin/env node`) รันผ่าน runtime ของ Bun เอง แทนที่จะไป resolve เจอ system `node` บน runner (พบปัญหานี้จริงบน self-hosted runner ที่มี node เก่ากว่าที่ ESLint ต้องการ ทำให้ lint step พังด้วย `SyntaxError`)
- ถ้า `qlty` ใช้งานไม่ได้บน self-hosted runner ด้วย error ทำนอง `GLIBC_2.33'/'GLIBC_2.34' not found` แปลว่า runner image เก่าเกินกว่า qlty binary ต้องการ — เป็นปัญหาของ runner image ไม่ใช่ของ workflow นี้ ต้องแจ้งทีมดูแล runner ให้อัปเดต image
