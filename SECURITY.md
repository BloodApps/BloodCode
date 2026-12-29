# Security

## Report a problem

Please do not open a public issue, discussion or pull request for a security problem.

Use the private form instead: [Report a vulnerability](https://github.com/jonathansigg/BloodRunner/security/advisories/new). Only you and the maintainer can see it.

Please include:

- the version or commit, and your system
- what an attacker can do, and what they need for it
- the steps or a small example that shows it

BloodRunner is run by one person in spare time, so there is no guaranteed response time. You will get an answer as soon as possible. Please give us time to publish a fix before you write about the problem. If you like, the advisory will name you.

## Supported versions

| Version | Supported |
|---|---|
| Current `main` | Yes |
| Latest release | Yes, once there is one |
| Older releases | No |

There is no release yet. LocalMaxxer is a separate project. If a problem is also in LocalMaxxer, please tell that project too.

## What counts

These areas matter most:

- **Local API.** It listens on `127.0.0.1` only and refuses requests from web pages. A way to reach it from another computer or from a web page is a vulnerability.
- **Control socket.** `bloodrunner` and the app talk through it. Access by another user account of the same computer is a vulnerability.
- **Agent permissions.** Examples are an action without approval in **Ask first** mode, a file upload without approval in any mode, or a way for `bloodrunner` to change the permission mode or the agent's folder.
- **PC Runner.** Typing into password fields, or getting around the confirmation for risky steps that the engine checks.
- **Blood seal (app lock).** Reading encrypted chats or pulses without the PIN.
- **Model downloads.** Loading a downloaded model file that does not match its checksum.
- **Model files and documents.** A file that makes the app or the engine run code or write outside its memory.

## Known limits

These are known and are not vulnerabilities by themselves:

- In **Bypass** mode, which is the default when Tools are on, the AI edits files and runs commands without asking. The chat's folder is not a sandbox. A web page or a file that the AI reads can try to mislead it. Use **Ask first** when that matters.
- Any program that runs under your user account can use the local API and `bloodrunner`. There is no password.
- The local API keeps answering while the app is locked. It has no access to chats.
- A PIN has 4 to 8 digits. Someone with a copy of your disk can try all of them. Use disk encryption as well.
- The app's updater checks where an update comes from and its size, but not its SHA-256. The Linux installer file checks itself and macOS checks the signature. There is no such check on Windows yet. This has to change before the first release.
- Models can write wrong or harmful text.
