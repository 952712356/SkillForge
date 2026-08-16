# Security Policy

## Sensitive data

- Never commit API keys, access tokens, passwords, personal workspace files, or generated Skills containing private data.
- Configure provider credentials only through the SkillForge desktop application.
- Revoke and rotate a credential immediately if it is accidentally exposed.
- Review generated scripts and commands before running them outside the application.

## Local credential storage

SkillForge stores provider configuration in Electron's application data directory. API keys use Electron `safeStorage` when it is available. If operating-system encryption is unavailable, the compatibility fallback must not be treated as strong encryption.

## Reporting a vulnerability

Please open a GitHub issue containing a minimal reproduction and impact description, but do not include credentials, personal data, or an actively exploitable secret. For reports that require confidential details, contact the repository owner privately before sharing the reproduction.
