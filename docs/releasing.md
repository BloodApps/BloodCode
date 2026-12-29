# Releasing

For the maintainer. No BloodRunner release exists yet. The first one will be 0.4.0.

## Before the first release

- The repository has to be public. The installers and the in-app update download from GitHub without signing in.
- Add two repository secrets under **Settings > Secrets and variables > Actions**. The macOS job stops without them.

| Secret | Content |
|---|---|
| `MAC_SIGN_P12` | The signing certificate as a `.p12` file, encoded with base64 |
| `MAC_SIGN_PASSWORD` | The password of that file |

- Use the same certificate for every release.
- Never commit the certificate or its password.

## 1. Prepare the version

In a pull request:

1. Set the version in `app/package.json`, `engine/Cargo.toml` and `VERSION` in `blood/engine/main.blood`. All must match.
2. Update the lock files: run `npm install --package-lock-only --ignore-scripts` in `app/` and `cargo update --workspace` in `engine/`. CI uses `--locked` and fails otherwise.
3. In [CHANGELOG.md](../CHANGELOG.md), turn `Unreleased` into a section with the version and the date, and put a new empty `Unreleased` above it.
4. Update the texts that say there is no release: the [README](../README.md), [FAQ](faq.md), [Building](building.md), [SECURITY.md](../SECURITY.md) and the website.
5. Use the title `chore: release 0.4.0`.

Merge it when CI is green.

## 2. Build for Windows

The release workflow does **not** build for Windows. On a Windows computer with Inno Setup 6, check out the merged commit and run:

```powershell
powershell -ep bypass -file scripts\package-windows.ps1
```

You need these four files from `release\`:

- `BloodRunner-windows-x64.zip` and `BloodRunner-windows-x64.zip.sha256`
- `BloodRunner-Win64-Setup.exe` and `BloodRunner-Win64-Setup.exe.sha256`

## 3. Publish

1. Create a draft release on GitHub with the new tag `v0.4.0` on `main`. The tag is `v` plus the version.
2. Copy the changelog section into the notes. The app shows the first 2,000 characters.
3. Upload the four Windows files.
4. Publish the release. This starts `.github/workflows/release.yml`, which builds and uploads the files for Linux and macOS.

Until the workflow is done, the Linux and macOS files are missing from the release. If a job fails, run it again. If you start the workflow by hand, choose the tag as the branch to run from. Otherwise it builds the current `main`:

```sh
gh workflow run release.yml --ref v0.4.0 -f tag=v0.4.0
```

## 4. Check

- All nine files are there: the four for Windows, `BloodRunner-linux-x64.run`, `BloodRunner-linux-x64.tar.gz` with its `.sha256`, and `BloodRunner-macos-arm64.dmg` with its `.sha256`. The names must be exact, because the installers and the update look for them.
- Install it on each system, open the app, load a model and run `bloodrunner doctor`.
- From the second release on: update an older version with **Settings > Version & Updates**.

## Versions

Versions follow [Semantic Versioning](https://semver.org/). Before 1.0.0, a breaking change raises the middle number.

## Files that are hosted elsewhere

Three helper files for DeepSeek are downloaded from the LocalMaxxer 0.3.0 release (`DEEPSEEK` in `app/src/main/downloads.ts`). If that release disappears, new DeepSeek downloads fail. To host them here, upload the same files to a release and change the address. The checksums stay the same.
